using System;
using System.Collections.Generic;
using System.Drawing;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

public partial class ScannerModule : Form, IMessageFilter {
    [StructLayout(LayoutKind.Sequential)] struct Registration { public ushort page, usage; public uint flags; public IntPtr target; }
    [DllImport("user32.dll",SetLastError=true)] static extern bool RegisterRawInputDevices(Registration[] devices,uint count,uint size);
    [DllImport("user32.dll")] static extern uint GetRawInputData(IntPtr input,uint command,IntPtr data,ref uint size,uint header);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern uint GetRawInputDeviceInfo(IntPtr device,uint command,StringBuilder data,ref uint size);
    [DllImport("user32.dll")] static extern int ToUnicodeEx(uint key,uint scan,byte[] state,[Out] StringBuilder text,int capacity,uint flags,IntPtr layout);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr LoadKeyboardLayout(string name,uint flags);
    class Source {
        public string key,user,shift; public bool bound; public int row,number; public byte[] keys=new byte[256];
        public StringBuilder buffer=new StringBuilder(); public DateTime last=DateTime.MinValue;
    }
    class Job { public Source source; public string code,eventId,run; public PendingScan pending; }
    readonly Dictionary<IntPtr,Source> sources=new Dictionary<IntPtr,Source>();
    readonly Queue<Job> queue=new Queue<Job>(); readonly object gate=new object();
    readonly DataGridView devices=new DataGridView(), history=new DataGridView();
    readonly TextBox address=new TextBox(), token=new TextBox(); readonly Label status=new Label();
    readonly Button connect=new Button(), toggle=new Button();
    readonly string config=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"KontrolUpakovki","scanner-module.dat");
    readonly IntPtr english=LoadKeyboardLayout("00000409",0);
    string baseUrl,stationToken,runId; volatile bool connected,capturing; bool working; volatile bool closing;
    static string Hash(string s) { using(var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(s))).Replace("-","").ToLowerInvariant(); }
    static string Value(Dictionary<string,object> d,string key) { object v;return d.TryGetValue(key,out v)&&v!=null?Convert.ToString(v):""; }
    static void Grid(DataGridView g) { g.Dock=DockStyle.Fill;g.ReadOnly=true;g.AllowUserToAddRows=false;g.AllowUserToDeleteRows=false;g.RowHeadersVisible=false;g.AutoSizeColumnsMode=DataGridViewAutoSizeColumnsMode.Fill;g.BackgroundColor=Color.White;g.RowTemplate.Height=32;g.SelectionMode=DataGridViewSelectionMode.FullRowSelect; }
    public ScannerModule() {
        Text="Сканеры — Контроль упаковки";Width=1150;Height=780;MinimumSize=new Size(900,650);StartPosition=FormStartPosition.CenterScreen;
        Font=new Font("Segoe UI",10);BackColor=Color.FromArgb(245,246,247);
        var layout=new TableLayoutPanel { Dock=DockStyle.Fill,ColumnCount=1,RowCount=7,Padding=new Padding(16) };
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute,75));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,48));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,48));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent,38));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,42));layout.RowStyles.Add(new RowStyle(SizeType.Percent,62));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,50));Controls.Add(layout);
        layout.Controls.Add(new Label { Dock=DockStyle.Fill,Text="Сначала личный QR → проверьте имя и отдел → сканируйте товары.\nСборщики открывают страницу http://127.0.0.1:8790 без имени и пароля. Модуль работает в фоне.\nЛисты, смены, журнал и статистика остаются в основной программе." },0,0);
        var settings=new FlowLayoutPanel { Dock=DockStyle.Fill };settings.Controls.Add(new Label { Text="Имя главного ПК:",AutoSize=true,Padding=new Padding(0,7,0,0) });
        var configured=Environment.GetEnvironmentVariable("PACKING_SERVER_URL");
        address.Text=PackingServer.Device(configured??"localhost");address.Width=210;settings.Controls.Add(address);
        settings.Controls.Add(new Label { Text="Ключ ПК:",AutoSize=true,Padding=new Padding(0,7,0,0) });token.Width=300;token.UseSystemPasswordChar=true;settings.Controls.Add(token);
        connect.Text="Подключить";connect.AutoSize=true;connect.Click+=delegate { Connect(); };settings.Controls.Add(connect);layout.Controls.Add(settings,0,1);
        var actions=new FlowLayoutPanel { Dock=DockStyle.Fill };toggle.Text="Начать работу";toggle.AutoSize=true;toggle.Enabled=false;toggle.Click+=delegate { SetCapture(!capturing); };actions.Controls.Add(toggle);
        var setup=new Button { Text="Подключить ПК через кабинет руководителя",AutoSize=true };setup.Click+=delegate { OpenServerPage("/?manager=1&scanners=1"); };actions.Controls.Add(setup);layout.Controls.Add(actions,0,2);
        Grid(devices);devices.Columns.Add("device","Сканер");devices.Columns.Add("employee","Сотрудник");devices.Columns.Add("department","Отдел");devices.Columns.Add("status","Состояние");layout.Controls.Add(devices,0,3);
        layout.Controls.Add(new Label { Dock=DockStyle.Fill,Text="Последние действия (новые сверху). При ошибке связи проверьте журнал перед повторным сканированием.",Padding=new Padding(0,10,0,0) },0,4);
        Grid(history);history.Columns.Add("time","Время");history.Columns.Add("scanner","Сканер");history.Columns.Add("employee","Сотрудник");history.Columns.Add("result","Результат");history.Columns["result"].FillWeight=260;layout.Controls.Add(history,0,5);
        status.Dock=DockStyle.Fill;status.Text="Запустите сервер программы. Получите ключ ПК в разделе «Настройка и печать личных QR».";layout.Controls.Add(status,0,6);
        Application.AddMessageFilter(this);Deactivate+=delegate { if(capturing) SetCapture(false); };
        FormClosing+=delegate(object sender,FormClosingEventArgs e) { lock(gate) { if(working) { SetCapture(false); e.Cancel=true; status.Text="Дождитесь завершения отправки сканов перед закрытием окна."; } } };
        FormClosed+=delegate { closing=true; if(browserServer!=null)browserServer.Stop(); if(tray!=null)tray.Dispose(); Application.RemoveMessageFilter(this); };
        try { if(File.Exists(config)) { var plain=ProtectedData.Unprotect(File.ReadAllBytes(config),null,DataProtectionScope.CurrentUser);var parts=Encoding.UTF8.GetString(plain).Split('\n');if(parts.Length==2&&(configured==null||PackingServer.Matches(parts[0],configured))){address.Text=PackingServer.Device(parts[0]);token.Text=parts[1];} } } catch { status.Text="Не удалось прочитать сохранённый ключ. Введите имя главного ПК и ключ заново."; }
        address.TextChanged+=delegate {
            if(connected)return;
            token.Clear();
            configurationOrigin=null;
        };
    }
    protected override void OnShown(EventArgs e) {
        base.OnShown(e);StartBrowserStation();
        if(token.Text.Trim().Length==64)Connect(false);
        if(connected||Environment.GetEnvironmentVariable("KONTUR_CLIENT")!="1")Hide();
        else status.Text="Введите ключ из раздела «Сканеры и сотрудники» или подключите этот ПК из кабинета руководителя.";
        if(connected&&Environment.GetEnvironmentVariable("KONTUR_CLIENT")=="1")OpenStation();
    }
    string ServerAddress() { return PackingServer.Origin(address.Text); }
    void OpenServerPage(string path) {
        try {
            string target=connected?baseUrl:ServerAddress();
            configurationOrigin=target;
            Process.Start(new ProcessStartInfo(target+path){UseShellExecute=true});
        } catch(Exception ex) { MessageBox.Show(ex.Message,"Контур"); }
    }
    void Connect(bool openPage=true) {
        lock(gate) { if(working) { MessageBox.Show("Дождитесь обработки очереди сканов.");return; } }
        SetCapture(false);connected=false;toggle.Enabled=false;
        try {
            baseUrl=ServerAddress();configurationOrigin=baseUrl;stationToken=token.Text.Trim();
            if(stationToken.Length!=64)throw new Exception("Вставьте ключ ПК из страницы настройки сканеров.");
            runId=Guid.NewGuid().ToString();var result=Send("/api/scanners/begin",new { runId=runId });
            if(result.ContainsKey("error"))throw new Exception(Value(result,"error"));
            sources.Clear();devices.Rows.Clear();connected=true;toggle.Enabled=true;
            Directory.CreateDirectory(Path.GetDirectoryName(config));File.WriteAllBytes(config,ProtectedData.Protect(Encoding.UTF8.GetBytes(baseUrl+"\n"+stationToken),null,DataProtectionScope.CurrentUser));
            if(Environment.GetEnvironmentVariable("KONTUR_CLIENT")=="1")Common.SaveText(Path.Combine(Path.GetDirectoryName(config),"packing-server.txt"),baseUrl);
            browserFault=false;status.Text="Готово. Отсканируйте личный QR своим сканером.";Reconcile();UpdateBrowserState();if(openPage){OpenStation();Hide();}
        } catch(Exception ex) { connected=false;toggle.Enabled=false;browserFault=true;status.Text=ex.Message;if(openPage)MessageBox.Show(ex.Message,"Подключение");UpdateBrowserState(); }
    }
    Dictionary<string,object> Send(string path,object payload) {
        var serializer=new JavaScriptSerializer();var bytes=Encoding.UTF8.GetBytes(serializer.Serialize(payload));
        var req=(HttpWebRequest)WebRequest.Create(baseUrl+path);req.Proxy=null;req.Method="POST";req.ContentType="application/json";req.Headers["Authorization"]="Bearer "+stationToken;
        req.Timeout=15000;req.ReadWriteTimeout=15000;req.AllowAutoRedirect=false;req.ContentLength=bytes.Length;
        using(var stream=req.GetRequestStream())stream.Write(bytes,0,bytes.Length);
        HttpWebResponse response;
        try { response=(HttpWebResponse)req.GetResponse(); }
        catch(WebException ex) { if(ex.Response==null)throw new Exception("Связь прервана. Результат не подтверждён. Проверьте журнал упаковки. Автоматического повтора нет.");response=(HttpWebResponse)ex.Response; }
        using(response) using(var reader=new StreamReader(response.GetResponseStream(),Encoding.UTF8)) {
            var text=reader.ReadToEnd();Dictionary<string,object> parsed;
            try { parsed=serializer.Deserialize<Dictionary<string,object>>(text); } catch { throw new Exception("Сервер вернул неизвестный ответ. Проверьте журнал упаковки."); }
            if(parsed==null)throw new Exception("Пустой ответ сервера. Проверьте журнал упаковки.");
            if((int)response.StatusCode>=300)throw new Exception(Value(parsed,"error").Length>0?Value(parsed,"error"):"Ошибка HTTP "+(int)response.StatusCode);
            if((int)response.StatusCode>=300 && !parsed.ContainsKey("error"))throw new Exception("Ошибка HTTP "+(int)response.StatusCode);
            return parsed;
        }
    }
    void SetCapture(bool enable) {
        capturing=enable&&connected;toggle.Text=capturing?"Приостановить":"Начать работу";address.Enabled=!capturing;token.Enabled=!capturing;connect.Enabled=!capturing;
        foreach(Source s in sources.Values){s.buffer.Clear();Array.Clear(s.keys,0,s.keys.Length);s.last=DateTime.MinValue;}
        if(capturing) { devices.Focus();status.Text="Готово. Считайте личный QR своим сканером и проверьте имя на экране."; }
        else if(connected) status.Text="Пауза. Ожидающие сканы завершают обработку. Для продолжения нажмите «Начать работу».";
    }
    public bool PreFilterMessage(ref Message m) { return capturing&&Form.ActiveForm==this&&m.Msg>=0x100&&m.Msg<=0x109; }
    protected override void OnHandleCreated(EventArgs e) {
        base.OnHandleCreated(e);var r=new Registration {page=1,usage=6,flags=0x2100,target=Handle};
        if(!RegisterRawInputDevices(new Registration[]{r},1,(uint)Marshal.SizeOf(typeof(Registration))))throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    }
    Source GetSource(IntPtr handle) {
        Source s;if(sources.TryGetValue(handle,out s))return s;
        uint size=0;GetRawInputDeviceInfo(handle,0x20000007,null,ref size);var name=new StringBuilder((int)size+1);
        if(size==0||GetRawInputDeviceInfo(handle,0x20000007,name,ref size)==uint.MaxValue||name.Length==0)throw new Exception("Не удалось определить сканер. Проверьте подключение непосредственно к этому ПК.");
        s=new Source {key=Hash(name.ToString()),number=devices.Rows.Count+1};s.row=devices.Rows.Add("Сканер "+s.number,"Не назначен","","Считайте личный QR");sources.Add(handle,s);
        // Never inherit a binding when a handle is discovered or reconnected.
        Enqueue(s,"PK1:RESET");return s;
    }
    void Enqueue(Source s,string code) {
        if(!connected)return;
        if(!s.bound && !code.StartsWith("PK1:",StringComparison.OrdinalIgnoreCase)) {
            devices.Rows[s.row].Cells[3].Value="Сначала отсканируйте личный QR сотрудника.";UpdateBrowserState();return;
        }
        lock(gate) {
            if(queue.Count>=100){browserFault=true;SetCapture(false);status.Text="Очередь заполнена. Дождитесь обработки; последний код не отправлен.";return;}
            if(browserFault)return;
            if(code.StartsWith("PK1:",StringComparison.OrdinalIgnoreCase))s.bound=false;
            var job=new Job {source=s,code=code,eventId=Guid.NewGuid().ToString(),run=runId};
            job.pending=Remember(job);
            queue.Enqueue(job);
            if(working)return;working=true;
        }
        ThreadPool.QueueUserWorkItem(delegate { Drain(); });
    }
    void UI(Action action) { if(!closing&&!IsDisposed)try{BeginInvoke(action);}catch(InvalidOperationException){} }
    void Drain() {
        while(true) {
            Job job;lock(gate){if(queue.Count==0||closing){working=false;return;}job=queue.Dequeue();}
            try {
                var result=Submit(job);
                UI(delegate { ShowResult(job,result); });
            } catch(Exception ex) {
                lock(gate){
                    browserFault=true;
                    // Every product is already persisted. No QR codes are kept after a disconnect.
                    while(queue.Count>0)queue.Dequeue();
                    working=false;
                }
                string message=ex.Message;
                UI(delegate { browserFault=true;SetCapture(false);status.Text=message+" Незавершённые сканы сохранены. Подключитесь для сверки.";history.Rows.Insert(0,DateTime.Now.ToString("HH:mm:ss"),"Сканер "+job.source.number,"—",status.Text); });return;
            }
        }
    }
    void ShowResult(Job job,Dictionary<string,object> result) {
        if(job.run!=runId)return;
        string employee="",department="",state=Value(result,"status"),note=Value(result,"note"),error=Value(result,"error");
        object value;Dictionary<string,object> who=null;if(result.TryGetValue("employee",out value))who=value as Dictionary<string,object>;
        if(state=="bound"&&who!=null){job.source.bound=true;job.source.user=Value(who,"id");job.source.shift=Value(result,"shiftId");}
        if(state=="unbound"||(error.Length>0&&job.code.StartsWith("PK1:",StringComparison.OrdinalIgnoreCase)))job.source.bound=false;
        if(who!=null){employee=Value(who,"fullName");department=Value(who,"department");devices.Rows[job.source.row].Cells[1].Value=employee;devices.Rows[job.source.row].Cells[2].Value=department;}
        else if(state=="unbound"||job.code.StartsWith("PK1:",StringComparison.OrdinalIgnoreCase)){devices.Rows[job.source.row].Cells[1].Value="Не назначен";devices.Rows[job.source.row].Cells[2].Value="";}
        string label=error.Length>0?error:state=="bound"?"Назначен: "+employee:state=="packed"?"Упаковано":state=="packed_debt"?"Долг закрыт":state=="review"?"На проверку: "+note:note;
        object itemValue;Dictionary<string,object> item=null;if(result.TryGetValue("item",out itemValue))item=itemValue as Dictionary<string,object>;
        if(item!=null&&(state=="packed"||state=="packed_debt"))label+=" · "+Value(item,"department")+" · "+Value(item,"sku")+" · "+Value(item,"shipment");
        devices.Rows[job.source.row].Cells[3].Value=label;devices.Rows[job.source.row].DefaultCellStyle.BackColor=state=="packed"||state=="packed_debt"||state=="bound"?Color.FromArgb(232,245,236):Color.FromArgb(255,244,225);
        if(job.code!="PK1:RESET")history.Rows.Insert(0,DateTime.Now.ToString("HH:mm:ss"),"Сканер "+job.source.number,employee.Length>0?employee:"—",label);
        if(history.Rows.Count>200)history.Rows.RemoveAt(history.Rows.Count-1);
        status.Text=label;UpdateBrowserState();
    }
    void Receive(IntPtr input) {
        if(!CanReadScanner())return;
        uint header=(uint)(8+2*IntPtr.Size),size=0;
        if(GetRawInputData(input,0x10000003,IntPtr.Zero,ref size,header)==uint.MaxValue||size<header+16||size>4096)return;
        IntPtr data=Marshal.AllocHGlobal((int)size);
        try {
            if(GetRawInputData(input,0x10000003,data,ref size,header)==uint.MaxValue||Marshal.ReadInt32(data)!=1)return;
            IntPtr handle=Marshal.ReadIntPtr(data,8);if(handle==IntPtr.Zero)throw new Exception("Windows не передал источник. Используйте сканеры непосредственно на этом ПК, без перенаправления RDP.");
            Source s=GetSource(handle);int offset=(int)header;ushort scan=(ushort)Marshal.ReadInt16(data,offset),flags=(ushort)Marshal.ReadInt16(data,offset+2),key=(ushort)Marshal.ReadInt16(data,offset+6);
            if(key>=255)return;bool up=(flags&1)!=0;int k=key;if(k==16)k=scan==0x36?161:160;
            s.keys[k]=(byte)(up?0:128);s.keys[16]=(byte)(s.keys[160]|s.keys[161]);
            if(up||key==16||key==17||key==18||key==20)return;
            DateTime time=DateTime.Now;if((time-s.last).TotalSeconds>2)s.buffer.Clear();s.last=time;
            if(key==13||key==9){if(s.buffer.Length>0){string code=s.buffer.ToString();s.buffer.Clear();Enqueue(s,code);}return;}
            if(key==8){if(s.buffer.Length>0)s.buffer.Length--;return;}
            if(s.buffer.Length>=512){s.buffer.Clear();throw new Exception("Слишком длинный код. Скан не отправлен.");}
            var state=(byte[])s.keys.Clone();state[17]=state[18]=state[20]=state[162]=state[163]=state[164]=state[165]=0;
            var text=new StringBuilder(16);int n=ToUnicodeEx(key,scan,state,text,16,4,english);
            if(n>0){s.buffer.Append(text.ToString(0,Math.Min(n,text.Length)));devices.Rows[s.row].Cells[3].Value="Получено "+s.buffer.Length+" симв.; ожидание Enter";}
        } finally {Marshal.FreeHGlobal(data);}
    }
    protected override void WndProc(ref Message m) {
        try {
            if(m.Msg==0xFF)Receive(m.LParam);
            if(m.Msg==0xFE&&m.WParam.ToInt32()==2){Source s;if(sources.TryGetValue(m.LParam,out s)){s.buffer.Clear();s.bound=false;Enqueue(s,"PK1:RESET");devices.Rows[s.row].Cells[1].Value="Не назначен";devices.Rows[s.row].Cells[3].Value="Отключён. После подключения считайте личный QR.";sources.Remove(m.LParam);}}
        } catch(Exception ex){browserFault=true;SetCapture(false);status.Text=ex.Message;UpdateBrowserState();}
        base.WndProc(ref m);
    }
    [STAThread] public static void Main() {
        bool first;using(var mutex=new Mutex(true,"Local\\KontrolUpakovkiScannerModule",out first)) {
            if(!first){MessageBox.Show("Модуль сканеров уже открыт.");return;}
            try { Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new ScannerModule()); }
            finally { mutex.ReleaseMutex(); }
        }
    }
}
