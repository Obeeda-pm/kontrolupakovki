using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
// The outbox contains product scans only. Never persist personal QR codes or station credentials.
public partial class ScannerModule {
    public sealed class PendingScan {
        public string id,run,device,server,station,employee,shift,caption,code,at;
    }
    readonly List<string> reconciliation=new List<string>();
    string PendingDir {get{return Path.Combine(Path.GetDirectoryName(config),"pending");}}
    string PendingPath(string id){return Path.Combine(PendingDir,Guid.Parse(id).ToString("D")+".dat");}
    static byte[] EncodePending(PendingScan scan){
        string data=new JavaScriptSerializer().Serialize(scan);
        return ProtectedData.Protect(Encoding.UTF8.GetBytes(data),null,DataProtectionScope.CurrentUser);
    }
    static PendingScan DecodePending(byte[] bytes){
        var json=Encoding.UTF8.GetString(ProtectedData.Unprotect(bytes,null,DataProtectionScope.CurrentUser));
        return new JavaScriptSerializer().Deserialize<PendingScan>(json);
    }
    PendingScan Remember(Job job) {
        if(job.code.StartsWith("PK1:",StringComparison.OrdinalIgnoreCase))return null;
        var pending=new PendingScan {id=job.eventId,run=job.run,device=job.source.key,server=baseUrl,station=Hash(stationToken),
          employee=job.source.user,shift=job.source.shift,caption=Convert.ToString(devices.Rows[job.source.row].Cells[1].Value),
          code=job.code,at=DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")};
        var bytes=EncodePending(pending);
        Directory.CreateDirectory(PendingDir);
        var dest=PendingPath(job.eventId);
        using(var file=new FileStream(dest+".tmp",FileMode.CreateNew,FileAccess.Write,FileShare.None)){
            file.Write(bytes,0,bytes.Length);file.Flush(true);
        }
        File.Move(dest+".tmp",dest);
        return pending;
    }
    Dictionary<string,object> Submit(Job job){
        var p=job.pending;
        var request=new {runId=job.run,eventId=job.eventId,deviceKey=job.source.key,code=job.code,
            expectedUser=p==null?null:p.employee,expectedShift=p==null?null:p.shift};
        Dictionary<string,object> response;
        try { response=Send("/api/scanners/event",request); }
        catch(Exception) {
            if(p==null||String.IsNullOrEmpty(p.employee)||String.IsNullOrEmpty(p.shift)||p.shift=="0")throw;
            // Keep the original operation id. The server verifies run, device, user and shift.
            Thread.Sleep(500);
            response=Send("/api/scanners/event",request);
        }
        if(p!=null){
            if(!ConfirmedProduct(response,p.code))
                throw new Exception(Value(response,"error")+" Проверьте незавершённый скан.");
            File.Delete(PendingPath(job.eventId));
        }
        return response;
    }
    // An explicit rejection affects just this scanner. A missing or ambiguous
    // result must leave the encrypted product on disk for reconciliation.
    static bool ConfirmedProduct(Dictionary<string,object> response,string code){
        string state=Value(response,"status");
        if(state=="unbound" && Value(response,"error").Length>0)
            response["error"]="Не зачтено: "+code+". "+Value(response,"error");
        else if(state=="undone" || state=="resolved")
            response["error"]="Не зачтено: "+code+". "+Value(response,"note");
        else return state=="packed" || state=="packed_debt" || state=="review";
        return true;
    }
    void ShowPending(){
        reconciliation.Clear();
        if(!Directory.Exists(PendingDir))return;
        foreach(var file in Directory.GetFiles(PendingDir,"*.dat")){
            var p=DecodePending(File.ReadAllBytes(file));
            reconciliation.Add(p.at+" · "+p.caption+" · смена "+p.shift+" · "+p.code);
        }
        reconciliation.Sort();
    }
    void Reconcile(){
        ShowPending();
        if(reconciliation.Count==0)return;
        browserFault=true;
        status.Text="Проверяем сохранённые события…";
        lock(gate){working=true;}
        ThreadPool.QueueUserWorkItem(delegate {
            int accepted=0;
            string failure="";
            try{
                foreach(var file in Directory.GetFiles(PendingDir,"*.dat")){
                    var p=DecodePending(File.ReadAllBytes(file));
                    if(p.server!=baseUrl||p.station!=Hash(stationToken))continue;
                    var receipt=Send("/api/scanners/receipt",new {runId=runId,eventId=p.id});
                    var state=Value(receipt,"status");
                    if(state=="packed"||state=="packed_debt"||state=="review"){
                        File.Delete(file);accepted++;
                    }
                }
            }catch(Exception ex){failure=ex.Message;}
            UI(delegate {
                lock(gate){working=false;}
                try{
                    ShowPending();
                    browserFault=reconciliation.Count>0;
                    status.Text=failure+" Найдено в журнале: "+accepted+". Требуют ручной сверки: "+reconciliation.Count+".";
                    UpdateBrowserState();
                }catch(Exception ex){browserFault=true;status.Text=ex.Message;}
            });
        });
    }
    void MarkChecked(){
        lock(gate){if(working||!browserFault||reconciliation.Count==0)return;}
        string folder=Path.Combine(PendingDir,"reviewed");
        Directory.CreateDirectory(folder);
        foreach(var file in Directory.GetFiles(PendingDir,"*.dat")){
            File.Move(file,Path.Combine(folder,Path.GetFileName(file)));
        }
        reconciliation.Clear();Connect(false);
    }
}
