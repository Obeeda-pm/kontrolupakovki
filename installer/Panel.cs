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
    public PanelWindow():base("Управление сервером","КОНТРОЛЬ УПАКОВКИ",521) {
        var label=Note("Проверяем сервер…",117,30,true);
        Shown+=async delegate{
            try{int v=await Task.Run(()=>Common.ServerVersion(Home));label.Text="●   Сервер работает    ·    Версия "+v;}
            catch{label.Text="Сервер не отвечает. Проверьте службу KonturUpakovki.";}
        };
        Note("Адрес для сборщиц в браузере на других компьютерах",153,25,true);
        var urls=NetworkInterface.GetAllNetworkInterfaces().Where(n=>n.OperationalStatus==OperationalStatus.Up&&n.NetworkInterfaceType!=NetworkInterfaceType.Loopback)
            .SelectMany(n=>n.GetIPProperties().UnicastAddresses)
            .Where(a=>a.Address.AddressFamily==AddressFamily.InterNetwork&&!a.Address.ToString().StartsWith("169.254."))
            .Select(a=>"http://"+a.Address+":8787").Distinct().ToList();
        urls.Add("http://"+Environment.MachineName+":8787");
        var list=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Left=27,Top=186,Width=356};
        Controls.Add(list);foreach(var addr in urls)list.Items.Add(addr);list.SelectedIndex=0;
        ActionButton("Копировать",396,177,160,false,delegate{Clipboard.SetText(list.Text);});
        Note("Выберите адрес рабочей сети. На главной странице установите модуль сканеров и зарегистрируйте каждый ПК один раз.",232,53);
        ActionButton("Кабинет руководителя",27,291,257,true,delegate{Common.Open(Home+"/?manager=1");});
        ActionButton("Открыть табло",299,291,257,false,delegate{Common.Open(Home+"/board");});
        ActionButton("Создать копию",27,348,257,false,delegate{Backup("Создать резервную копию");});
        ActionButton("Состояние копий",299,348,257,false,delegate{Backup("Состояние резервных копий");});
        ActionButton("Проверить восстановление",27,405,257,false,delegate{Backup("Проверить восстановление");});
        ActionButton("Вторая папка",299,405,257,false,delegate{Backup("Настроить вторую копию");});
        ActionButton("Обновить через GitHub",27,462,257,false,delegate{Updates();});
        ActionButton("Инструкция",299,462,257,false,delegate{Common.Open(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Инструкция.txt"));});
    }
    static void Backup(string name){
        try{
            Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"cmd.exe"),"/d /c \"\""+Path.Combine(AppDomain.CurrentDomain.BaseDirectory,name+".cmd")+"\"\""){UseShellExecute=true,Verb="runas"});
        }catch(Exception ex){Common.Error(ex);}
    }
    static void Updates(){
        if(MessageBox.Show("Установлена версия "+Release.Number+". Войдите в GitHub с доступом к закрытому репозиторию. Если вышла новая версия, скачайте Kontur-Server-Setup.exe и запустите после завершения сборки.\n\nОткрыть последний выпуск?","Обновление сервера",MessageBoxButtons.OKCancel,MessageBoxIcon.Information)==DialogResult.OK)
            Common.Open(Common.Repo+"/releases/latest");
    }
    [STAThread] public static void Main(string[] args){
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        try{
            if(args.Length==1&&args[0]=="/updates")Updates();else Application.Run(new PanelWindow());
        }catch(Exception e){Common.Error(e);}
    }
}
