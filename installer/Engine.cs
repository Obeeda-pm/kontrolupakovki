using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Reflection;
using System.Security.AccessControl;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32;

internal static class Engine {
    public const string Service="KonturUpakovki";
    public static readonly string Root=Path.Combine(Common.PathOf(Environment.SpecialFolder.ProgramFiles),"KonturPacking");
    public static readonly string DataBase=Path.Combine(Common.PathOf(Environment.SpecialFolder.CommonApplicationData),"KonturPacking");
    public static readonly string Data=Path.Combine(DataBase,"KontrolUpakovki");
    public static readonly string State=Path.Combine(Data,"state");
    public static readonly string Legacy=Common.PathOf(Environment.SpecialFolder.LocalApplicationData);
    public static string ServiceBinary(string dir){return Path.Combine(dir,@"server\service\KonturService.exe");}
    static string Quoted(string arg){return "\""+arg.Replace("\"","\\\"")+"\"";}
    static void CheckFolder(string path){
        if(Directory.Exists(path)&&(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
            throw new Exception("Папка не должна быть ссылкой. "+path);
    }
    static void PrivateData(){
        CheckFolder(DataBase);
        var acl=new DirectorySecurity();
        acl.SetAccessRuleProtection(true,false);
        foreach(var type in new[]{WellKnownSidType.BuiltinAdministratorsSid,WellKnownSidType.LocalSystemSid}){
            var sid=new SecurityIdentifier(type,null);
            acl.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
        }
        if(!Directory.Exists(DataBase))Directory.CreateDirectory(DataBase,acl);
        else Directory.SetAccessControl(DataBase,acl);
        CheckFolder(Data);CheckFolder(State);Directory.CreateDirectory(Data);
    }
    static string Tool(string name,string arguments){
        var info=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,name),arguments){
            UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true
        };
        using(var p=Process.Start(info)){
            var output=p.StandardOutput.ReadToEnd();p.WaitForExit();
            if(p.ExitCode!=0)throw new Exception(name+" ("+p.ExitCode+") "+output.Trim());
            return output;
        }
    }
    public static string Installed(){
        using(var key=Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\"+Service)){
            if(key==null)return null;
            var image=Convert.ToString(key.GetValue("ImagePath")).Trim().Trim('"');
            if(!image.StartsWith(Root+@"\",StringComparison.OrdinalIgnoreCase)||!File.Exists(image))
                throw new Exception("Обнаружена прежняя служба «Контур». Создайте резервную копию и удалите старую службу её штатной командой. Затем запустите установщик снова.");
            var dir=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(image),"..",".."));
            if(!String.Equals(ServiceBinary(dir),image,StringComparison.OrdinalIgnoreCase)||!File.Exists(Path.Combine(dir,"version.txt")))
                throw new Exception("Не удалось определить версию прежней службы.");
            return dir;
        }
    }
    static bool Stop(){
        using(var service=new ServiceController(Service)){
            if(service.Status==ServiceControllerStatus.Stopped)return false;
            if(service.Status!=ServiceControllerStatus.StopPending)service.Stop();
            service.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(55));return true;
        }
    }
    static void Start(){
        using(var s=new ServiceController(Service)){s.Start();s.WaitForStatus(ServiceControllerStatus.Running,TimeSpan.FromSeconds(40));}
    }
    static void Bind(string folder,bool create){
        string args=(create?"create ":"config ")+Service+" binPath= "+Quoted(Quoted(ServiceBinary(folder)))+" start= delayed-auto";
        if(create)args+=" DisplayName= "+Quoted("Контур — сервер упаковки");
        Tool("sc.exe",args);
    }
    static void CheckPort(){
        var listener=new TcpListener(IPAddress.Any,8787);
        try{listener.ExclusiveAddressUse=true;listener.Start();}
        catch(SocketException){throw new Exception("Порт 8787 уже занят. Закройте запущенный вручную сервер и повторите установку.");}
        finally{listener.Stop();}
    }
    static void Extract(string resource,string to,string digest){
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(resource)){
            using(var sha=System.Security.Cryptography.SHA256.Create()){
                if(BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","")!=digest)throw new InvalidDataException("Установочный файл повреждён. Скачайте его заново.");
            }
            stream.Position=0;
            using(var zip=new ZipArchive(stream,ZipArchiveMode.Read,false,Encoding.UTF8)){
                var prefix=Path.GetFullPath(to)+Path.DirectorySeparatorChar;
                foreach(var e in zip.Entries){
                    if(e.FullName.Contains(":"))throw new InvalidDataException("Некорректный архив.");
                    string dest=Path.GetFullPath(Path.Combine(to,e.FullName));
                    if(!dest.StartsWith(prefix,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException("Некорректный путь в архиве.");
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    using(var input=e.Open())using(var output=new FileStream(dest,FileMode.CreateNew,FileAccess.Write,FileShare.None))input.CopyTo(output);
                }
            }
        }
    }
#if UPDATE_ONLY
    // Reuse only the exact runtime files from the original release archive.
    // In particular, never copy the old application's state, scripts or config.
    static void CopyRuntime(string previous,string dir){
        if(String.IsNullOrEmpty(previous))throw new Exception("Сервер не установлен. Используйте Kontur-Server-Setup.exe.");
        CheckFolder(previous);
        using(var reader=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("runtime.sha256"),Encoding.UTF8)){
            string line;
            while((line=reader.ReadLine())!=null){
                if(line.Length<67||line.Substring(64,2)!="  ")throw new InvalidDataException("Повреждён список компонентов.");
                string path=line.Substring(66);
                if((path!="node.exe"&&!path.StartsWith("node_modules/",StringComparison.Ordinal))||
                    path.Contains(":")||path.Contains("\\")||path.Split('/').Any(s=>s==""||s=="."||s==".."))
                    throw new InvalidDataException("Некорректное имя компонента.");
                string source=Path.Combine(previous,path),dest=Path.Combine(dir,path);
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                if(!File.Exists(source))throw new InvalidDataException("Не найден компонент "+path+". Запустите полный Kontur-Server-Setup.exe.");
                using(var input=File.OpenRead(source))
                using(var output=new FileStream(dest,FileMode.CreateNew,FileAccess.Write,FileShare.None))
                    input.CopyTo(output);
                if(Common.Sha(dest)!=line.Substring(0,64))
                    throw new InvalidDataException("Версия компонента "+path+" отличается. Запустите полный Kontur-Server-Setup.exe.");
            }
        }
    }
#endif
    public static void Unpack(string dir,string previous=null){
        if(Directory.Exists(dir))throw new Exception("Папка версии уже существует.");
        Directory.CreateDirectory(dir);
#if UPDATE_ONLY
        CopyRuntime(previous,dir);
#else
        Extract("runtime.zip",dir,Release.RuntimeHash);
#endif
        Extract("application.zip",dir,Release.AppHash);
        foreach(string name in new[]{"node.exe","version.txt","launcher.mjs","Kontur.exe","server-only.flag",@"server\service\KonturService.exe",@"client\downloads\Kontur-Workplace-"+Release.Number+".exe"}){
            if(!File.Exists(Path.Combine(dir,name)))throw new Exception("Установка неполная. Отсутствует "+name);
        }
    }
    public static void Prepare(string app,string home,string job,string from,string name,string pass){
        var info=new ProcessStartInfo(Path.Combine(app,"node.exe"),@"--no-warnings local\prepare.mjs "+job+(from.Length>0?" "+Quoted(from):"")){
            UseShellExecute=false,WorkingDirectory=app,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
            StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
        };
        info.EnvironmentVariables["LOCALAPPDATA"]=home;
        info.EnvironmentVariables["KONTUR_LEGACY_BASE"]=Legacy;
        info.EnvironmentVariables["WRANGLER_SEND_METRICS"]="false";
        info.EnvironmentVariables["CI"]="true";
        var text=new StringBuilder();
        using(var p=new Process{StartInfo=info}){
            DataReceivedEventHandler record=delegate(object o,DataReceivedEventArgs e){if(e.Data!=null)lock(text)text.AppendLine(e.Data);};
            p.OutputDataReceived+=record;p.ErrorDataReceived+=record;
            p.Start();p.BeginOutputReadLine();p.BeginErrorReadLine();
            string payload=new JavaScriptSerializer().Serialize(new{name=name,password=pass});
            p.StandardInput.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(payload)));p.StandardInput.Close();
            p.WaitForExit();
            File.WriteAllText(Path.Combine(home,"setup-"+job+".log"),text.ToString(),Encoding.UTF8);
            if(p.ExitCode!=0)throw new Exception("Не удалось подготовить базу. Проверьте копию и журнал установки в "+Path.Combine(home,"setup-"+job+".log"));
        }
    }
    public static string Prepared(string home,string job){
        return Path.Combine(home,"KontrolUpakovki","staging-"+job,"KontrolUpakovki","state");
    }
    static void Ready(){
        var until=DateTime.UtcNow.AddMinutes(3);
        while(DateTime.UtcNow<until){
            Thread.Sleep(1500);
            try{if(Common.ServerVersion("http://127.0.0.1:8787",2500)==Release.Number)return;}catch{}
        }
        throw new Exception("Новая служба не ответила за три минуты. Проверьте журнал "+Path.Combine(Data,@"logs\server.log"));
    }
    static void Network(){
        const string rule="Kontur-Packing-LAN-8787";
        string detail=" dir=in action=allow protocol=TCP localport=8787 remoteip=LocalSubnet profile=private,domain enable=yes";
        try{Tool("netsh.exe","advfirewall firewall set rule name="+rule+" new"+detail);}
        catch{Tool("netsh.exe","advfirewall firewall add rule name="+rule+detail);}
    }
    public static string Install(string source,string name,string password,bool lan,Action<string> progress){
        CheckFolder(Root);Directory.CreateDirectory(Root);
        string previous=Installed();
#if UPDATE_ONLY
        if(previous==null||!Directory.Exists(State))throw new Exception("Сервер или рабочая база не найдены. Проверьте установку.");
        if(int.Parse(File.ReadAllText(Path.Combine(previous,"version.txt")))>=Release.Number)
            throw new Exception("Уже установлена эта или более новая версия.");
#endif
        if(previous!=null&&int.Parse(File.ReadAllText(Path.Combine(previous,"version.txt")))>Release.Number)
            throw new Exception("Уже установлена более новая версия. Установка старой версии запрещена.");
        if(previous!=null&&!Directory.Exists(State))throw new Exception("База прежней службы не найдена. Проверьте данные перед переустановкой.");
        PrivateData();
        bool hadState=Directory.Exists(State);
        string job=Guid.NewGuid().ToString("N"),dest=Path.Combine(Root,"v"+Release.Number+"-"+job.Substring(0,8));
        string oldState=Path.Combine(Data,"previous-"+job);
        progress("Проверяем и распаковываем компоненты Windows…");
        Unpack(dest,previous);
        File.WriteAllText(Path.Combine(dest,@"server\service\KonturService.config"),"LOCALAPPDATA="+DataBase+Environment.NewLine,new UTF8Encoding(false));
        bool stopped=false,switched=false,movedOld=false,registered=false;
        try{
            if(previous!=null){progress("Останавливаем прежнюю службу…");stopped=Stop();}
            CheckPort();
            progress(hadState?"Копируем и проверяем базу перед обновлением…":"Подготавливаем базу и проверяем таблицы…");
            Prepare(dest,DataBase,job,source,name,password);
            progress("Подключаем проверенную базу…");
            if(hadState){Directory.Move(State,oldState);movedOld=true;}
            Directory.Move(Prepared(DataBase,job),State);switched=true;
            progress("Запускаем службу и проверяем ответ сервера…");
            Bind(dest,previous==null);registered=true;Start();Ready();
        }catch(Exception failure){
            progress("Возвращаем предыдущую конфигурацию…");
            try{
                if(registered)Stop();
                if(switched)Directory.Move(State,Path.Combine(Data,"failed-"+job));
                if(movedOld)Directory.Move(oldState,State);
                if(registered){if(previous==null)Tool("sc.exe","delete "+Service);else Bind(previous,false);}
                if(stopped)Start();
            }catch(Exception recovery){throw new Exception(failure.Message+"\nОшибка возврата. "+recovery.Message+"\nПроверьте "+Data+" и службу перед запуском.");}
            throw;
        }
        string issues="";
        try{
            Tool("sc.exe","failure "+Service+" reset= 86400 actions= restart/10000/restart/30000/restart/60000");
        }catch(Exception e){issues+="Не настроен перезапуск службы. "+e.Message+"\n";}
        if(lan)try{Network();}catch(Exception e){issues+="Проверьте входящий TCP 8787 для локальной подсети. "+e.Message+"\n";}
        try{
            var app=Path.Combine(dest,"Kontur.exe");
            Common.Shortcut(Common.PathOf(Environment.SpecialFolder.CommonDesktopDirectory),"Контур — сервер",app);
            var menu=Path.Combine(Common.PathOf(Environment.SpecialFolder.CommonPrograms),"Контур");
            Common.Shortcut(menu,"Контур — сервер",app);
            Common.Shortcut(menu,"Обновить Контур",app,"/updates");
        }catch(Exception e){issues+="Не удалось добавить ярлыки. "+e.Message+"\n";}
        return issues;
    }
}
