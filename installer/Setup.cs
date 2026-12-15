using System;
using System.IO;
using System.Threading;
using System.Diagnostics;
using System.Windows.Forms;
using System.Security.Principal;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

internal class Setup : Wizard {
    readonly TextBox name,pass,confirm;
    readonly CheckBox lan;
    readonly Label status;
    readonly ComboBox mode;
    readonly Button go,cancel;
    readonly bool existing,legacy;
    bool busy;
    public Setup():base("Сервер упаковки","УСТАНОВКА И ОБНОВЛЕНИЕ",551){
        string old=Engine.Installed();
        existing=Directory.Exists(Engine.State)||old!=null;
        legacy=Directory.Exists(Path.Combine(Engine.Legacy,@"KontrolUpakovki\state"));
        Note("База данных",114,25,true);
        mode=new ComboBox{Left=27,Top=140,Width=529,DropDownStyle=ComboBoxStyle.DropDownList};
        Controls.Add(mode);
        if(existing)mode.Items.Add("Обновить сервер с сохранением рабочей базы");
        else{
            mode.Items.Add("Создать новую базу");
            mode.Items.Add("Перенести базу из резервной копии");
            if(legacy)mode.Items.Add("Перенести прежнюю базу из этого профиля Windows");
        }
        Note("Фамилия и имя руководителя",185,27,true);name=Field(211);name.MaxLength=100;
        Note("Пароль от 10 символов                         Ещё раз",254,26,true);
        pass=Field(282,250,true);confirm=Field(282,260,true,296);pass.MaxLength=confirm.MaxLength=128;
        lan=new CheckBox{Left=27,Top=324,Width=530,Height=48,Checked=true,Text="Разрешить доступ из локальной подсети по TCP 8787\r\nдля частной и доменной сети Windows"};
        Controls.Add(lan);
        Note("Данные сервера сохраняются в "+Engine.Data,383,51);
        status=Note("",434,48,true);
        mode.SelectedIndexChanged+=delegate{
            bool fresh=!existing&&mode.SelectedIndex==0;name.Enabled=pass.Enabled=confirm.Enabled=fresh;
            status.Text=existing?"Завершите сборку на всех ПК. На время обновления сервер остановится. Будет создана резервная копия.":fresh?"Создаётся первый руководитель. Вводите его данные только здесь.":"Сохранятся ваши прежние учётные записи и смены.";
        };
        mode.SelectedIndex=!existing&&legacy?2:0;
        cancel=ActionButton("Отмена",27,489,135,false,delegate{Close();});
        go=ActionButton(existing?"Обновить":"Установить",365,489,190,true,Begin);
        FormClosing+=delegate(object o,FormClosingEventArgs e){if(busy)e.Cancel=true;};
    }
    async void Begin(object sender,EventArgs args){
        if(busy)return;
        try{
            foreach(var dll in new[]{"MSVCP140.dll","VCRUNTIME140.dll","VCRUNTIME140_1.dll"}){
                if(File.Exists(Path.Combine(Environment.SystemDirectory,dll)))continue;
                if(MessageBox.Show("На сервере отсутствует "+dll+". Нужен Microsoft Visual C++ v14 x64. Установите пакет Microsoft и снова нажмите кнопку установки. Рабочим местам этот пакет не требуется.\n\nОткрыть загрузку с сайта Microsoft?","Компоненты Windows",MessageBoxButtons.YesNo,MessageBoxIcon.Information)==DialogResult.Yes)
                    Common.Open("https://aka.ms/vc14/vc_redist.x64.exe");
                return;
            }
            string from="",user="",secret="";
            if(!existing&&mode.SelectedIndex==0){
                user=name.Text.Trim();secret=pass.Text;
                if(!Regex.IsMatch(user,@"^\S+\s+\S+(\s+\S+)*$"))throw new Exception("Введите фамилию и имя через пробел.");
                if(secret.Length<10||secret!=confirm.Text)throw new Exception("Проверьте длину и совпадение паролей.");
                if(legacy&&MessageBox.Show("На этом ПК найдены прежние данные. Создать отдельную пустую базу?","Контур",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
            }else if(!existing&&mode.SelectedIndex==1){
                using(var dialog=new OpenFileDialog{Title="Выберите manifest.json рядом с kontur.sqlite",Filter="Паспорт резервной копии|manifest.json"}){
                    if(dialog.ShowDialog()!=DialogResult.OK)return;
                    from=Path.GetDirectoryName(dialog.FileName);
                }
            }else if(!existing)from="--legacy";
            if(existing&&MessageBox.Show("Все рабочие места закончили сканирование? Сервер остановится для обновления.","Обновить Контур",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
            busy=true;go.Enabled=cancel.Enabled=mode.Enabled=lan.Enabled=name.Enabled=pass.Enabled=confirm.Enabled=false;
            bool allow=lan.Checked;
            var progress=new Progress<string>(text=>status.Text=text);
            var warnings=await Task.Run(()=>Engine.Install(from,user,secret,allow,((IProgress<string>)progress).Report));
            pass.Clear();confirm.Clear();
            if(warnings!="")MessageBox.Show(warnings,"Сервер запущен с замечаниями",MessageBoxButtons.OK,MessageBoxIcon.Warning);
            busy=false;
            Common.Open(Path.Combine(Engine.Installed(),"Kontur.exe"));
            Close();
        }catch(Exception e){
            busy=false;go.Enabled=cancel.Enabled=mode.Enabled=lan.Enabled=true;
            name.Enabled=pass.Enabled=confirm.Enabled=!existing&&mode.SelectedIndex==0;
            status.Text="Установка не завершена. Проверьте сообщение программы.";
            Common.Error(e);
        }
    }
    [STAThread] public static int Main(string[] args){
        try {
            if(args.Length==2&&args[0]=="/verify"){
                var folder=Path.GetFullPath(args[1]);
                if(!Path.GetFileName(folder).StartsWith("Kontur-Check-")||Directory.Exists(folder))return 7;
                Engine.Unpack(folder);return 0;
            }
            if(!Environment.Is64BitOperatingSystem)throw new Exception("Требуется 64-разрядная Windows.");
            if(!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator)){
                Process.Start(new ProcessStartInfo(Common.ThisExe){UseShellExecute=true,Verb="runas"});return 0;
            }
            bool first;
            using(var gate=new Mutex(true,@"Global\KonturPacking-Setup",out first)){
                if(!first)throw new Exception("Установка «Контур» уже запущена.");
                Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new Setup());
            }
            return 0;
        }catch(Exception e){
            if(args.Length>0&&args[0]=="/verify"){Console.Error.WriteLine(e.Message);return 8;}
            Common.Error(e);return 1;
        }
    }
}
