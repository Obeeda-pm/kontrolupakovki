using System;
using System.IO;
using System.Net;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using System.Threading.Tasks;

internal class Workplace : Wizard {
    static readonly string folder=Path.Combine(Common.PathOf(Environment.SpecialFolder.LocalApplicationData),"KontrolUpakovki");
    static readonly string settings=Path.Combine(folder,"packing-server.txt");
    static readonly string program=Path.Combine(folder,"Workplace","Kontur-"+Release.Number+".exe");
    static string Saved(){return File.Exists(settings)?File.ReadAllText(settings).Trim():"";}
    readonly TextBox address;readonly Label status;readonly Button install;
    static string FromName(string name){
        var m=Regex.Match(name,@"^Kontur-Workplace-\d+--(https?)--([a-z0-9.-]+)--(\d{1,5})(?: \(\d+\))?\.exe$",RegexOptions.IgnoreCase);
        return m.Success ? m.Groups[1].Value+"://"+m.Groups[2].Value+":"+m.Groups[3].Value:"";
    }
    static string Normal(string value){
        value=value.Trim();
        if(!value.Contains("://"))value="http://"+value;
        Uri uri;
        if(!Uri.TryCreate(value,UriKind.Absolute,out uri)||(uri.Scheme!="http"&&uri.Scheme!="https")||uri.UserInfo!=""||uri.Query!=""||uri.Fragment!=""||uri.AbsolutePath!="/"||uri.Host.Length==0)
            throw new Exception("Укажите имя или IP главного компьютера без пути к странице.");
        var b=new UriBuilder(uri);
        if(uri.Scheme=="http"&&uri.IsDefaultPort&&!value.TrimEnd('/').EndsWith(":80"))b.Port=8787;
        return b.Uri.GetLeftPart(UriPartial.Authority);
    }
    public Workplace():base("Установка рабочего места","СБОРКА",368){
        Note("Сверьте адрес с открытой страницей «Контур». Для работы нужен доступ к серверу в локальной сети.",116,52);
        Note("Адрес сервера упаковки",172,25,true);
        address=Field(199);
        string hint=FromName(Path.GetFileName(Common.ThisExe));
        address.Text=hint.Length>0?hint:Saved();
        status=Note("Например, SKLAD или 192.168.1.15. Порт по умолчанию 8787.",239,51);
        ActionButton("Отмена",27,302,135,false,delegate{Close();});
        install=ActionButton("Установить",372,302,184,true,Install);
        AcceptButton=install;
    }
    static bool Active(){
        Mutex opened;
        if(!Mutex.TryOpenExisting(@"Local\KontrolUpakovkiScannerModule",out opened))return false;
        opened.Dispose();return true;
    }
    async void Install(object sender,EventArgs args){
        try {
            string target=Normal(address.Text);
            if(Active())throw new Exception("Завершите модуль сканеров через значок в трее и повторите установку.");
            install.Enabled=address.Enabled=ControlBox=false;
            status.Text="Проверяем связь с главным компьютером…";
            int version=await Task.Run(()=>Common.ServerVersion(target));
            if(version!=Release.Number)throw new Exception("На сервере версия "+version+". Скачайте соответствующий модуль с его страницы /install.");
            Directory.CreateDirectory(Path.GetDirectoryName(program));
            if(!String.Equals(program,Common.ThisExe,StringComparison.OrdinalIgnoreCase)){
                var temp=program+"."+Guid.NewGuid().ToString("N")+".tmp";
                File.Copy(Common.ThisExe,temp,false);
                if(Common.Sha(Common.ThisExe)!=Common.Sha(temp))throw new Exception("Ошибка проверки копии. Скачайте файл повторно.");
                if(File.Exists(program))File.Replace(temp,program,null);else File.Move(temp,program);
            }
            Common.SaveText(settings,target);
            Common.Shortcut(Common.PathOf(Environment.SpecialFolder.DesktopDirectory),"Контур — сборка",program,"/start");
            var menu=Path.Combine(Common.PathOf(Environment.SpecialFolder.Programs),"Контур");
            Common.Shortcut(menu,"Контур — сборка",program,"/start");
            Common.Shortcut(menu,"Изменить сервер сборки",program,"/configure");
            Common.Open(program,"/start");Close();
        } catch(Exception e){status.Text="Не удалось подключиться. Проверьте адрес и убедитесь, что сервер запущен.";Common.Error(e);}
        finally{if(!IsDisposed)install.Enabled=address.Enabled=ControlBox=true;}
    }
    [STAThread] public static int Main(string[] args){
        try {
            if(args.Length==1&&args[0]=="/start"&&Saved()!=""){
                var url=Normal(Saved());
                int version;
                try{version=Common.ServerVersion(url);}
                catch {throw new Exception("Сервер "+url+" недоступен. Проверьте сеть. Для смены адреса откройте «Изменить сервер сборки» в меню «Пуск».");}
                if(version>Release.Number){
                    MessageBox.Show("На сервере вышла версия "+version+". Скачайте обновление с открывшейся страницы. Ваш ключ ПК сохранится.","Контур");
                    Common.Open(url+"/install");return 0;
                }
                if(version!=Release.Number)throw new Exception("Версии рабочего места и сервера различаются. Скачайте модуль с "+url+"/install.");
                if(Active()){Common.Open(ScannerModule.StationUrl);return 0;}
                Environment.SetEnvironmentVariable("PACKING_SERVER_URL",url);
                Environment.SetEnvironmentVariable("KONTUR_CLIENT","1");
                ScannerModule.Main();return 0;
            }
            Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new Workplace());return 0;
        }catch(Exception e){Common.Error(e);return 1;}
    }
}
