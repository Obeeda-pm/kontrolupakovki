using System;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Diagnostics;
using System.Linq;
using System.Windows.Forms;
using System.Threading.Tasks;

internal class PanelWindow : Wizard {
    const string Home="http://localhost:8787";
    readonly Button update;
    readonly Label updateStatus;
    public PanelWindow(bool check):base("Управление сервером","КОНТРОЛЬ УПАКОВКИ",570) {
        var label=Note("Проверяем сервер…",117,30,true);
        Shown+=async delegate{
            if(check)Updates();
            try{var v=await Task.Run(()=>Common.ServerInfo(Home));label.Text="●   Сервер работает    ·    Версия "+v.Label;}
            catch{label.Text="Сервер не отвечает. Проверьте службу KonturUpakovki.";}
        };
        Note("Адрес для сборщиц в браузере на других компьютерах",153,25,true);
        var urls=NetworkInterface.GetAllNetworkInterfaces().Where(n=>n.OperationalStatus==OperationalStatus.Up&&n.NetworkInterfaceType!=NetworkInterfaceType.Loopback)
            .SelectMany(n=>n.GetIPProperties().UnicastAddresses)
            .Where(a=>a.Address.AddressFamily==AddressFamily.InterNetwork&&!a.Address.ToString().StartsWith("169.254."))
            .Select(a=>"http://"+a.Address+":8787").Distinct().ToList();
        urls.Insert(0,"http://"+Environment.MachineName+":8787");
        var list=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Left=27,Top=186,Width=356};
        Controls.Add(list);foreach(var addr in urls)list.Items.Add(addr);list.SelectedIndex=0;
        ActionButton("Копировать",396,177,160,false,delegate{Clipboard.SetText(list.Text);});
        Note("В модуле введите имя устройства «"+Environment.MachineName+"». Для браузера скопируйте адрес выше.",232,53);
        ActionButton("Кабинет руководителя",27,291,257,true,delegate{Common.Open(Home+"/?manager=1");});
        ActionButton("Открыть табло",299,291,257,false,delegate{Common.Open(Home+"/board");});
        ActionButton("Создать копию",27,348,257,false,delegate{Backup("Создать резервную копию");});
        ActionButton("Состояние копий",299,348,257,false,delegate{Backup("Состояние резервных копий");});
        ActionButton("Проверить восстановление",27,405,257,false,delegate{Backup("Проверить восстановление");});
        ActionButton("Вторая папка",299,405,257,false,delegate{Backup("Настроить вторую копию");});
        update=ActionButton("Обновить",27,462,257,false,delegate{Updates();});
        ActionButton("Инструкция",299,462,257,false,delegate{Common.Open(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Инструкция.txt"));});
        updateStatus=Note("Завершите сканирование перед обновлением. При установке новой версии сервер ненадолго остановится.",514,52);
        FormClosing+=delegate(object o,FormClosingEventArgs e){if(!Enabled)e.Cancel=true;};
    }
    static void Backup(string name){
        try{
            Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"cmd.exe"),"/d /c \"\""+Path.Combine(AppDomain.CurrentDomain.BaseDirectory,name+".cmd")+"\"\""){UseShellExecute=true,Verb="runas"});
        }catch(Exception ex){Common.Error(ex);}
    }
    async void Updates(){
        if(!update.Enabled)return;
        update.Enabled=false;
        updateStatus.Text="Проверяем обновления…";
        try {
            var next=await Task.Run(()=>OnlineUpdate.Latest());
            if(IsDisposed)return;
            if(next.Number<=Release.Number){
                updateStatus.Text="Установлена актуальная версия "+Release.Label+".";
                return;
            }
            if(!OnlineUpdate.Elevated){
                updateStatus.Text="Доступна версия "+next.Label+". Подтвердите запрос Windows.";
                // Only elevate the installed panel. It verifies the feed again.
                Process.Start(new ProcessStartInfo(Common.ThisExe,"/updates"){UseShellExecute=true,Verb="runas"});
            }else{
                ControlBox=false;Enabled=false;
                IProgress<int> progress=new Progress<int>(value=>{
                    updateStatus.Text=value<100?"Скачиваем "+next.Label+"   ·   "+value+" %":"Проверяем файл и запускаем установку "+next.Label+"…";
                });
                updateStatus.Text="Скачиваем обновление "+next.Label+"…";
                await Task.Run(()=>next.Install(progress.Report));
                Enabled=true;
            }
            Close();
        }catch(System.ComponentModel.Win32Exception e) {
            updateStatus.Text=e.NativeErrorCode==1223?"Обновление отменено.":"Не удалось запустить обновление. "+e.Message;
        }catch(WebException) {
            updateStatus.Text="Не удалось скачать обновление. Проверьте интернет или используйте автономный файл Kontur-Update.exe.";
        }catch(Exception e){
            updateStatus.Text="Обновление не завершено.";Common.Error(e);
        }finally{
            if(!IsDisposed)ControlBox=Enabled=update.Enabled=true;
        }
    }
    [STAThread] public static void Main(string[] args){
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        try{
            Application.Run(new PanelWindow(args.Length==1&&args[0]=="/updates"));
        }catch(Exception e){Common.Error(e);}
    }
}
