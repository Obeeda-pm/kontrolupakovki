using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

// Only the signed tuple below selects a package. A release cannot supply a
// command, a local path, a signing key or a URL.
internal sealed class OnlineUpdate {
    public class Manifest {
        public string release {get;set;}
        public string sha256 {get;set;}
        public string signature {get;set;}
        public int version {get;set;}
        public int bytes {get;set;}
    }
    readonly Manifest info;
    OnlineUpdate(Manifest value){info=value;}
    public int Number {get{return info.version;}}
    public string Label {get{return info.release+":"+Number;}}
    const string Package="Kontur-Update.exe";
    const int MaxPackage=32*1024*1024;
    static Exception Invalid(){
        return new InvalidDataException("Проверка обновления не пройдена. Установка отменена.");
    }
    public static OnlineUpdate Parse(string json){
        try {
            var m=new JavaScriptSerializer {MaxJsonLength=16384}.Deserialize<Manifest>(json);
            if(m==null || m.version<=0 || m.version>65534 || m.bytes<=0 || m.bytes>MaxPackage ||
               !Regex.IsMatch(m.release,@"\A[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}\z") ||
               !Regex.IsMatch(m.sha256,@"\A[A-F0-9]{64}\z"))throw Invalid();
            string value=String.Format(CultureInfo.InvariantCulture,"{0}|{1}|{2}|{3}|{4}",Package,m.release,m.version,m.bytes,m.sha256);
            using(var key=typeof(OnlineUpdate).Assembly.GetManifestResourceStream("update-public.xml"))
            using(var reader=new StreamReader(key))
            using(var rsa=new RSACryptoServiceProvider(new CspParameters(24))){
                rsa.PersistKeyInCsp=false;
                rsa.FromXmlString(reader.ReadToEnd());
                if(!rsa.VerifyData(Encoding.ASCII.GetBytes(value),"SHA256",Convert.FromBase64String(m.signature)))throw Invalid();
            }
            return new OnlineUpdate(m);
        }catch(Exception){throw Invalid();}
    }
    public void Verify(byte[] data){
        using(var sha=SHA256.Create()){
            if(data.Length!=info.bytes || BitConverter.ToString(sha.ComputeHash(data)).Replace("-","")!=info.sha256)
                throw Invalid();
        }
    }
    static byte[] Download(string url,int limit,Action<int> progress){
        ServicePointManager.SecurityProtocol|=SecurityProtocolType.Tls12;
        Uri uri=new Uri(url);
        for(int hops=0;hops<6;hops++){
            if(uri.Scheme!="https" || !uri.IsDefaultPort || uri.UserInfo!="" ||
                (uri.Host!="github.com" && uri.Host!="release-assets.githubusercontent.com" &&
                 uri.Host!="objects.githubusercontent.com" && uri.Host!="github-releases.githubusercontent.com"))throw Invalid();
            var request=(HttpWebRequest)WebRequest.Create(uri);
            request.AllowAutoRedirect=false;
            request.UserAgent="Kontur-Server/"+Release.Number;
            request.Timeout=20000;request.ReadWriteTimeout=20000;
            request.CachePolicy=new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
            using(var response=(HttpWebResponse)request.GetResponse()){
                if((int)response.StatusCode>=300 && (int)response.StatusCode<400){
                    uri=new Uri(uri,response.Headers["Location"]);continue;
                }
                if(response.StatusCode!=HttpStatusCode.OK || response.ContentLength>limit)throw Invalid();
                using(var input=response.GetResponseStream())
                using(var output=new MemoryStream()){
                    byte[] buf=new byte[65536];int count,previous=-1;
                    while((count=input.Read(buf,0,buf.Length))>0){
                        if(output.Length+count>limit)throw Invalid();
                        output.Write(buf,0,count);
                        int percent=(int)(output.Length*100/limit);
                        if(progress!=null && previous!=percent){progress(percent);previous=percent;}
                    }
                    return output.ToArray();
                }
            }
        }
        throw Invalid();
    }
    public static OnlineUpdate Latest(){
        var data=Download(Common.Repo+"/releases/latest/download/Kontur-Update.json",16384,null);
        return Parse(Encoding.UTF8.GetString(data));
    }
    public byte[] GetPackage(Action<int> progress){
        string tag="v"+info.release+"-"+Number;
        var data=Download(Common.Repo+"/releases/download/"+tag+"/"+Package,info.bytes,progress);
        Verify(data);return data;
    }
    public static bool Elevated {
        get{return new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);}
    }
    public void Install(Action<int> progress){
        if(!Elevated || Number<=Release.Number)throw Invalid();
        var data=GetPackage(progress);
        // Stage only verified bytes in Program Files. Never run from a user's
        // download cache or accept a path from the unelevated panel.
        string root=Path.Combine(Common.PathOf(Environment.SpecialFolder.ProgramFiles),"KonturPacking");
        if(!Directory.Exists(root) || (File.GetAttributes(root)&FileAttributes.ReparsePoint)!=0)throw Invalid();
        string exe=Path.Combine(root,"Update-"+Guid.NewGuid().ToString("N")+".exe");
        bool created=false;
        try {
            using(var file=new FileStream(exe,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                created=true;
                file.Write(data,0,data.Length);
            }
            if(Common.Sha(exe)!=info.sha256 || FileVersionInfo.GetVersionInfo(exe).ProductVersion!=Label)throw Invalid();
            using(var p=Process.Start(new ProcessStartInfo(exe,"/auto"){UseShellExecute=false,WorkingDirectory=root})){
                p.WaitForExit();
                if(p.ExitCode!=0)throw new Exception("Обновление не завершено. Проверьте сообщение установщика.");
            }
        } finally {try{if(created)File.Delete(exe);}catch(IOException){}}
    }
}
