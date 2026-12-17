using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

public partial class ScannerModule {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr window,StringBuilder text,int count);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint processId);
    TcpListener browserServer; NotifyIcon tray; System.Windows.Forms.Timer browserTimer;
    readonly string viewKey=NewViewKey(); readonly string browserTitle=Guid.NewGuid().ToString("N").Substring(0,10);
    volatile string browserJson="{\"status\":\"Запуск модуля…\",\"fault\":false,\"devices\":[],\"history\":[]}";
    volatile string configurationOrigin;
    DateTime nextUpdateCheck;
    string updateServer;
    int availableVersion;
    string availableLabel;
    volatile bool browserFault,browserPageActive; long browserPulseTicks; bool inputWasActive;
    public static string StationDirectory=AppDomain.CurrentDomain.BaseDirectory;
    public const string StationUrl="http://127.0.0.1:8790/";
    static string NewViewKey() { var b=new byte[32];using(var r=RandomNumberGenerator.Create())r.GetBytes(b);return BitConverter.ToString(b).Replace("-",""); }
    // Значок «Контура» (kontur-tray.ico рядом с модулем); если файла нет или он не читается — стандартный значок Windows.
    static System.Drawing.Icon KonturIcon(Size size) {
        try {
            using(var stream=typeof(ScannerModule).Assembly.GetManifestResourceStream("Tray.ico")) return new System.Drawing.Icon(stream,size);

        } catch { return null; }
    }
    void OpenStation() { Process.Start(new ProcessStartInfo(StationUrl) {UseShellExecute=true}); }
    public static bool ForegroundMatches(string title,string process,string marker) {
        return title.Contains(marker) && (process=="chrome"||process=="msedge"||process=="browser"||process=="firefox"||process=="opera"||process=="vivaldi"||process=="brave");
    }
    bool CanReadScanner() {
        if(!connected||browserFault)return false;
        if(capturing&&Form.ActiveForm==this)return true;
        if(!browserPageActive || DateTime.UtcNow.Ticks-Interlocked.Read(ref browserPulseTicks)>1500L*TimeSpan.TicksPerMillisecond)return false;
        var window=GetForegroundWindow();var title=new StringBuilder(1024);GetWindowText(window,title,title.Capacity);uint id;GetWindowThreadProcessId(window,out id);
        try { using(var process=Process.GetProcessById((int)id))return ForegroundMatches(title.ToString(),process.ProcessName.ToLowerInvariant(),browserTitle); }catch {return false;}
    }
    void StartBrowserStation() {
        configurationOrigin=ServerAddress();
        browserServer=new TcpListener(IPAddress.Loopback,8790);browserServer.Start();
        System.Drawing.Icon konturSmall=KonturIcon(SystemInformation.SmallIconSize),konturBig=KonturIcon(new Size(32,32));if(konturBig!=null)this.Icon=konturBig;
        tray=new NotifyIcon {Icon=konturSmall??SystemIcons.Application,Text="Контроль упаковки — сканеры",Visible=true};
        tray.BalloonTipClicked+=delegate {if(availableVersion>Release.Number)OpenServerPage("/install");};
        var menu=new ContextMenuStrip();menu.Items.Add("Обновить рабочее место",null,delegate {OpenServerPage("/install");});menu.Items.Add("Открыть экран сборки",null,delegate {OpenStation();});menu.Items.Add("Сканеры и сотрудники",null,delegate {OpenServerPage("/?manager=1&scanners=1");});menu.Items.Add("Завершить модуль",null,delegate {Close();});tray.ContextMenuStrip=menu;tray.DoubleClick+=delegate {OpenStation();};
        browserTimer=new System.Windows.Forms.Timer {Interval=200};browserTimer.Tick+=delegate {UpdateBrowserState();};browserTimer.Start();
        ThreadPool.QueueUserWorkItem(delegate {
            while(!closing)try {var client=browserServer.AcceptTcpClient();ThreadPool.QueueUserWorkItem(delegate {ServeBrowser(client);});} catch(SocketException){if(closing)return;} catch(ObjectDisposedException){return;}
        });
        UpdateBrowserState();
    }
    // The local server supplies both the program version and the matching EXE.
    // No requests to GitHub from workstations and no changes to the scan queue.
    void CheckForUpdate() {
        string target=configurationOrigin;
        if(target!=updateServer) {
            availableVersion=0;updateServer=target;nextUpdateCheck=DateTime.MinValue;
            tray.Text="Контроль упаковки — сканеры";
        }
        if(String.IsNullOrEmpty(target)||DateTime.UtcNow<nextUpdateCheck)return;
        nextUpdateCheck=DateTime.UtcNow.AddMinutes(1);
        ThreadPool.QueueUserWorkItem(delegate {
            Common.VersionInfo current;
            try {current=Common.ServerInfo(target,5000);}
            catch {return;} // Unreachable during an update. Retry at the next check.
            UI(delegate {
                int version=current.Number;
                if(target!=configurationOrigin||closing||version<1)return;
                availableLabel=current.Label;
                int previous=availableVersion;
                availableVersion=version>Release.Number?version:0;
                tray.Text=availableVersion>0?"Контур — обновите модуль до версии "+current.Label:"Контроль упаковки — сканеры";
                if(availableVersion>previous)
                    tray.ShowBalloonTip(10000,"Контур — обновите модуль сканеров",
                        "Доступна версия "+current.Label+". Завершите сканирование и откройте страницу обновления.",ToolTipIcon.Info);
            });
        });
    }
    void UpdateBrowserState() {
        if(tray!=null&&!closing)CheckForUpdate();
        bool active=CanReadScanner();
        if(inputWasActive&&!active)foreach(Source s in sources.Values){s.buffer.Clear();Array.Clear(s.keys,0,s.keys.Length);s.last=DateTime.MinValue;}
        inputWasActive=active;
        var list=new List<object>();
        foreach(DataGridViewRow row in devices.Rows)list.Add(new {scanner=Convert.ToString(row.Cells[0].Value),employee=Convert.ToString(row.Cells[1].Value),department=Convert.ToString(row.Cells[2].Value),result=Convert.ToString(row.Cells[3].Value),good=row.DefaultCellStyle.BackColor==Color.FromArgb(232,245,236)});
        var recent=new List<string[]>();int count=0;
        foreach(DataGridViewRow row in history.Rows){if(count++>=50)break;recent.Add(new string[]{Convert.ToString(row.Cells[0].Value),Convert.ToString(row.Cells[1].Value),Convert.ToString(row.Cells[2].Value),Convert.ToString(row.Cells[3].Value)});}
        string message=!connected?"ПК ещё не подключён. Руководитель: войдите в аккаунт → Сканеры и сотрудники → Подключить этот ПК.":browserFault?status.Text:"Готово. Считайте личный QR своим сканером. Перед упаковкой проверьте имя. Сканировать можно товары всех отделов.";
        bool busy;lock(gate){busy=working;}
        browserJson=new JavaScriptSerializer().Serialize(new {status=message,fault=browserFault,connected=connected,devices=list,history=recent,pending=reconciliation,busy=busy,updateVersion=availableVersion,updateLabel=availableLabel});
    }
    public static bool BrowserRequestAllowed(string host,string origin,string suppliedKey,string expectedKey) {
        return (host=="127.0.0.1:8790"||host=="localhost:8790") &&
            (origin==""||origin=="http://127.0.0.1:8790"||origin=="http://localhost:8790") && suppliedKey==expectedKey;
    }
    void Reply(Stream stream,int statusCode,string contentType,string content,string extra) {
        var bytes=Encoding.UTF8.GetBytes(content);var header=Encoding.ASCII.GetBytes("HTTP/1.1 "+statusCode+" "+(statusCode==200?"OK":"Error")+"\r\nContent-Type: "+contentType+"\r\nContent-Length: "+bytes.Length+"\r\nCache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n"+extra+"\r\n");stream.Write(header,0,header.Length);stream.Write(bytes,0,bytes.Length);
    }
    void ServeBrowser(TcpClient client) {
        using(client)try {
            client.ReceiveTimeout=2000;client.SendTimeout=2000;using(var stream=client.GetStream()) {
                // Read only bounded HTTP headers; these endpoints accept no request body.
                var bytes=new List<byte>();int next;while(bytes.Count<16384&&(next=stream.ReadByte())>=0){bytes.Add((byte)next);int n=bytes.Count;if(n>=4&&bytes[n-4]==13&&bytes[n-3]==10&&bytes[n-2]==13&&bytes[n-1]==10)break;}
                if(bytes.Count>=16384)return;var lines=Encoding.ASCII.GetString(bytes.ToArray()).Split(new string[]{"\r\n"},StringSplitOptions.None);if(lines.Length==0)return;
                var first=lines[0].Split(' ');if(first.Length!=3)return;string method=first[0],path=first[1];var headers=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
                for(int i=1;i<lines.Length;i++){int colon=lines[i].IndexOf(':');if(colon>0)headers[lines[i].Substring(0,colon)]=lines[i].Substring(colon+1).Trim();}
                string host=Value(headers,"Host"),origin=Value(headers,"Origin");
                if(host!="127.0.0.1:8790"&&host!="localhost:8790"){Reply(stream,403,"text/plain","Forbidden","");return;}
                string allowedOrigin=configurationOrigin;
                if(ServeFolder72(stream,method,path,headers,origin,allowedOrigin))return;
                if(path=="/api/configure") {
                    string cors="Access-Control-Allow-Origin: "+allowedOrigin+"\r\nVary: Origin\r\nAccess-Control-Allow-Methods: POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\n";
                    if(origin!=allowedOrigin){Reply(stream,403,"text/plain","Forbidden","");return;}
                    if(method=="OPTIONS"){Reply(stream,200,"text/plain","",cors);return;}
                    int length;if(method!="POST"||!int.TryParse(Value(headers,"Content-Length"),out length)||length<1||length>2048||!Value(headers,"Content-Type").StartsWith("application/json",StringComparison.OrdinalIgnoreCase)){Reply(stream,400,"text/plain","Bad request",cors);return;}
                    var body=new byte[length];int got=0;while(got<length){int read=stream.Read(body,got,length-got);if(read<=0)return;got+=read;}
                    var data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(body));string newToken=Value(data,"token");
                    if(!System.Text.RegularExpressions.Regex.IsMatch(newToken,"\\A[a-f0-9]{64}\\z")){Reply(stream,400,"application/json","{\"error\":\"Invalid token\"}",cors);return;}
                    bool success=false;string error="";
                    Invoke((Action)delegate {lock(gate){if(working){error="Дождитесь завершения сканирования.";return;}} token.Text=newToken;Connect(false);success=connected;if(!success)error=status.Text;else {Hide();OpenStation();}});
                    Reply(stream,success?200:400,"application/json; charset=utf-8",new JavaScriptSerializer().Serialize(new {ok=success,error=error}),cors);return;
                }
                if(method=="OPTIONS"&&path=="/health"&&origin==allowedOrigin){Reply(stream,200,"text/plain","","Access-Control-Allow-Origin: "+allowedOrigin+"\r\nAccess-Control-Allow-Methods: GET, OPTIONS\r\nAccess-Control-Allow-Private-Network: true\r\n");return;}
                if(method=="GET"&&path=="/health"){Reply(stream,200,"application/json",new JavaScriptSerializer().Serialize(new {app="packing-scanners",ready=connected,version=Release.Number,other=(origin!=""&&origin!=allowedOrigin)}),"Access-Control-Allow-Origin: *\r\n");return;}
                if(method=="GET"&&path=="/") {
                    if(origin!=""&&origin!="http://127.0.0.1:8790"&&origin!="http://localhost:8790"){Reply(stream,403,"text/plain","Forbidden","");return;}
                    string source; using(var input=new StreamReader(typeof(ScannerModule).Assembly.GetManifestResourceStream("Station.html"),Encoding.UTF8))source=input.ReadToEnd();
                    string server=connected?baseUrl:allowedOrigin;
                    if(string.IsNullOrEmpty(server)){Reply(stream,400,"text/plain; charset=utf-8","Введите имя главного ПК.","");return;}
                    string manager=server+"/?manager=1";
                    var html=source.Replace("__KEY__",viewKey).Replace("__TITLE__",browserTitle).Replace("__HOME__",SecurityElement.Escape(new Uri(new Uri(manager),"/").ToString())).Replace("__MANAGER__",SecurityElement.Escape(manager)).Replace("__WORKSPACE__",SecurityElement.Escape(server+"/packing-workspace?release="+Release.Number+"&view="+browserTitle));
                    Reply(stream,200,"text/html; charset=utf-8",html,"Content-Security-Policy: default-src 'self'; img-src 'self' data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src "+server+"; frame-ancestors 'none'; base-uri 'none'; form-action 'none'\r\n");return;
                }
                if(!BrowserRequestAllowed(host,origin,Value(headers,"X-View-Key"),viewKey)){Reply(stream,403,"text/plain","Forbidden","");return;}
                if(method=="GET"&&(path=="/api/state?active=1"||path=="/api/state?active=0")) {
                    browserPageActive=path.EndsWith("=1",StringComparison.Ordinal);Interlocked.Exchange(ref browserPulseTicks,DateTime.UtcNow.Ticks);
                    Reply(stream,200,"application/json; charset=utf-8",browserJson,"");return;
                }
                if(method=="POST"&&path=="/api/checked") {UI(delegate {try {MarkChecked();}catch(Exception e){status.Text=e.Message;}});Reply(stream,200,"application/json","{}","");return;}
                if(method=="POST"&&path=="/api/resume") {UI(delegate {Connect(false);});Reply(stream,200,"application/json","{\"ok\":true}","");return;}
                Reply(stream,404,"text/plain","Not found","");
            }
        }catch(IOException){}catch(SocketException){}catch(Exception ex){UI(delegate {status.Text="Локальная страница: "+ex.Message;});}
    }
    static string Value(Dictionary<string,string> d,string key) {string v;return d.TryGetValue(key,out v)?v:"";}
    public static string SheetPath(string directory,string file) {
        string prefix=directory.TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar;
        if(!file.StartsWith(prefix,StringComparison.OrdinalIgnoreCase))throw new IOException("Файл вне выбранной папки.");
        return new DirectoryInfo(directory).Name+"/"+file.Substring(prefix.Length).Replace(Path.DirectorySeparatorChar,'/');
    }
    class FolderLease72 { public string root; public List<FileInfo> files; public DateTime expires; }
    Dictionary<string,FolderLease72> folderLeases72;
    void FolderReply72(Stream stream,int code,object value,string cors){Reply(stream,code,"application/json; charset=utf-8",new JavaScriptSerializer().Serialize(value),cors);}
    bool ServeFolder72(Stream stream,string method,string path,Dictionary<string,string> headers,string origin,string allowedOrigin){
        if(path!="/api/folder-list"&&path!="/api/folder-file")return false;
        string cors="Access-Control-Allow-Origin: "+allowedOrigin+"\r\nVary: Origin\r\nAccess-Control-Allow-Methods: POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\n";
        if(origin!=allowedOrigin){Reply(stream,403,"text/plain","Forbidden","");return true;}
        if(method=="OPTIONS"){Reply(stream,200,"text/plain","",cors);return true;}
        try{
            int length;if(method!="POST"||!int.TryParse(Value(headers,"Content-Length"),out length)||length<1||length>8192||!Value(headers,"Content-Type").StartsWith("application/json",StringComparison.OrdinalIgnoreCase)){FolderReply72(stream,400,new{error="Некорректный запрос"},cors);return true;}
            var bytes=new byte[length];int got=0;while(got<length){int n=stream.Read(bytes,got,length-got);if(n<=0)return true;got+=n;}var data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(bytes));
            if(path=="/api/folder-list"){
                string ticket=Value(data,"ticket");if(!System.Text.RegularExpressions.Regex.IsMatch(ticket,"\\A[a-f0-9]{64}\\z")){FolderReply72(stream,403,new{error="Нет разрешения на чтение папки"},cors);return true;}
                var target=new Uri(new Uri(allowedOrigin),"/api/folder-import/verify");var req=(HttpWebRequest)WebRequest.Create(target);req.Proxy=null;req.Method="POST";req.ContentType="application/json";req.Timeout=15000;req.AllowAutoRedirect=false;var payload=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(new{ticket=ticket}));req.ContentLength=payload.Length;using(var output=req.GetRequestStream())output.Write(payload,0,payload.Length);Dictionary<string,object> grant;
                try{using(var response=req.GetResponse())using(var reader=new StreamReader(response.GetResponseStream()))grant=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(reader.ReadToEnd());}catch(WebException){FolderReply72(stream,403,new{error="Разрешение не подтверждено. Проверьте вход, полномочия и адрес сервера; повторите загрузку."},cors);return true;}
                string directory=Value(grant,"path");if(!Path.IsPathRooted(directory))throw new IOException("Укажите полный путь: C:\\... или \\\\сервер\\папка");directory=Path.GetFullPath(directory);if(!Directory.Exists(directory))throw new IOException("Папка не найдена или недоступна на этом ПК.");if((File.GetAttributes(directory)&FileAttributes.ReparsePoint)!=0)throw new IOException("Укажите исходную папку, а не ссылку на неё.");
                bool recursive=grant.ContainsKey("recursive")&&Convert.ToBoolean(grant["recursive"]);var files=new List<FileInfo>();var dirs=new Queue<string>();dirs.Enqueue(directory);int visited=0;while(dirs.Count>0){if(++visited>2000)throw new IOException("Слишком много подпапок. Укажите более точный путь.");string dir=dirs.Dequeue();foreach(string file in Directory.GetFiles(dir)){if(!System.Text.RegularExpressions.Regex.IsMatch(file,@"\.(xlsx|xls|csv|tsv|pdf)$",System.Text.RegularExpressions.RegexOptions.IgnoreCase)||Path.GetFileName(file).StartsWith("~$"))continue;var info=new FileInfo(file);if((info.Attributes&FileAttributes.ReparsePoint)!=0)continue;files.Add(info);if(files.Count>500)throw new IOException("В папке больше 500 листов. Разделите загрузку.");}if(recursive)foreach(string sub in Directory.GetDirectories(dir))if((File.GetAttributes(sub)&FileAttributes.ReparsePoint)==0)dirs.Enqueue(sub);}
                files.Sort(delegate(FileInfo a,FileInfo b){return StringComparer.OrdinalIgnoreCase.Compare(a.FullName,b.FullName);});string lease=NewViewKey();lock(typeof(ScannerModule)){if(folderLeases72==null)folderLeases72=new Dictionary<string,FolderLease72>();var expired=new List<string>();foreach(var pair in folderLeases72)if(pair.Value.expires<DateTime.UtcNow)expired.Add(pair.Key);foreach(string k in expired)folderLeases72.Remove(k);if(folderLeases72.Count>=20)throw new IOException("Слишком много открытых загрузок. Повторите позднее.");folderLeases72[lease]=new FolderLease72{root=directory,files=files,expires=DateTime.UtcNow.AddMinutes(30)};}
                var entries=new List<object>();
                for(int i=0;i<files.Count;i++)entries.Add(new{id=i,name=files[i].Name,size=files[i].Length,relativePath=SheetPath(directory,files[i].FullName)});
                FolderReply72(stream,200,new{lease=lease,files=entries},cors);return true;
            }
            string key=Value(data,"lease");int index;if(!int.TryParse(Value(data,"index"),out index)){FolderReply72(stream,400,new{error="Не выбран файл"},cors);return true;}FolderLease72 session;lock(typeof(ScannerModule)){if(folderLeases72==null||!folderLeases72.TryGetValue(key,out session)||session.expires<DateTime.UtcNow){FolderReply72(stream,403,new{error="Загрузка папки истекла. Укажите папку снова."},cors);return true;}}
            if(index<0||index>=session.files.Count){FolderReply72(stream,404,new{error="Файл не найден"},cors);return true;}var original=session.files[index];var current=new FileInfo(original.FullName);if(!current.Exists||current.Length!=original.Length||current.LastWriteTimeUtc!=original.LastWriteTimeUtc)throw new IOException("Файл изменился во время загрузки. Повторите загрузку папки.");if(current.Length>12*1024*1024)throw new IOException("Файл превышает 12 МБ.");string parent=current.DirectoryName;while(parent!=null){if((File.GetAttributes(parent)&FileAttributes.ReparsePoint)!=0)throw new IOException("Папка заменена ссылкой. Повторите загрузку.");if(String.Equals(parent,session.root,StringComparison.OrdinalIgnoreCase))break;parent=Path.GetDirectoryName(parent);}if((current.Attributes&FileAttributes.ReparsePoint)!=0)throw new IOException("Файл заменён ссылкой.");
            byte[] fileBytes;using(var input=new FileStream(current.FullName,FileMode.Open,FileAccess.Read,FileShare.Read)){if(input.Length>12*1024*1024)throw new IOException("Файл превышает 12 МБ.");fileBytes=new byte[(int)input.Length];int read=0;while(read<fileBytes.Length){int n=input.Read(fileBytes,read,fileBytes.Length-read);if(n<=0)throw new IOException("Файл не удалось прочитать полностью.");read+=n;}}
            var head=Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: "+fileBytes.Length+"\r\nCache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n"+cors+"\r\n");stream.Write(head,0,head.Length);stream.Write(fileBytes,0,fileBytes.Length);return true;
        }catch(UnauthorizedAccessException){FolderReply72(stream,400,new{error="Нет доступа к папке. Проверьте права Windows на этом ПК."},cors);return true;}catch(IOException e){FolderReply72(stream,400,new{error=e.Message},cors);return true;}catch(Exception){FolderReply72(stream,400,new{error="Не удалось прочитать папку или файл. Проверьте путь и доступ к сети."},cors);return true;}
    }

}
