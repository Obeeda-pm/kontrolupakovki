using System;
using System.IO;
using System.Net;
using System.Text;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Security.Cryptography;
using System.Collections.Generic;
using System.Reflection;

internal static class Common {
    public static readonly string ThisExe=Assembly.GetExecutingAssembly().Location;
    public const string Repo="https://github.com/Obeeda-pm/kontrolupakovki";
    public static void Open(string target,string args=""){
        Process.Start(new ProcessStartInfo(target,args){UseShellExecute=true});
    }
    public static string Sha(string file){
        using(var sha=SHA256.Create())using(var f=File.OpenRead(file))
            return BitConverter.ToString(sha.ComputeHash(f)).Replace("-","");
    }
    public class VersionInfo {
        public int Number;
        public string Label;
    }
    public static int ServerVersion(string url,int timeout=5000){return ServerInfo(url,timeout).Number;}
    public static VersionInfo ServerInfo(string url,int timeout=5000) {
        var request=(HttpWebRequest)WebRequest.Create(url+"/api/program-version");
        request.Timeout=timeout;request.ReadWriteTimeout=timeout;request.AllowAutoRedirect=false;request.Proxy=null;
        using(var response=(HttpWebResponse)request.GetResponse())using(var reader=new StreamReader(response.GetResponseStream())){
            if(response.StatusCode!=HttpStatusCode.OK)throw new Exception("Сервер не ответил.");
            var info=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(reader.ReadToEnd());
            int number=Convert.ToInt32(info["version"]);
            string label=info.ContainsKey("displayVersion")?Convert.ToString(info["displayVersion"]):"";
            if(!System.Text.RegularExpressions.Regex.IsMatch(label,@"\A[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}:"+number+@"\z"))
                label=number.ToString();
            return new VersionInfo{Number=number,Label=label};
        }
    }
    public static void Shortcut(string folder,string name,string path,string args=""){
        Directory.CreateDirectory(folder);
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link=shell.CreateShortcut(Path.Combine(folder,name+".lnk"));
        link.TargetPath=path;link.WorkingDirectory=Path.GetDirectoryName(path);link.Arguments=args;
        link.IconLocation=path+",0";link.Save();
    }
    public static void SaveText(string path,string value){
        string temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        File.WriteAllText(temp,value,new UTF8Encoding(false));
        if(File.Exists(path))File.Replace(temp,path,null);else File.Move(temp,path);
    }
    public static void Error(Exception e){MessageBox.Show(e.Message,"Контур",MessageBoxButtons.OK,MessageBoxIcon.Warning);}
    public static string PathOf(Environment.SpecialFolder folder){return Environment.GetFolderPath(folder);}
}
internal class Wizard : Form {
    protected Color navy=Color.FromArgb(22,45,73);
    protected Color orange=Color.FromArgb(255,154,73);
    public Wizard(string title,string category,int height){
        Text=title+"  ·  Контур "+Release.Label;
        AutoScaleDimensions=new SizeF(96,96);AutoScaleMode=AutoScaleMode.Dpi;
        ClientSize=new Size(584,height);Font=new Font("Segoe UI",10);BackColor=Color.FromArgb(245,248,251);ForeColor=navy;
        FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;
        Icon=Icon.ExtractAssociatedIcon(Common.ThisExe);
        var head=new Panel{Bounds=new Rectangle(0,0,584,98),BackColor=navy};
        head.Controls.Add(new Label{Text="КОНТУР     /     "+category+"     ·     "+Release.Label,ForeColor=orange,Font=new Font("Segoe UI",9,FontStyle.Bold),Bounds=new Rectangle(27,17,530,23)});
        head.Controls.Add(new Label{Text=title,ForeColor=Color.White,Font=new Font("Segoe UI",18,FontStyle.Bold),Bounds=new Rectangle(24,41,550,48)});
        Controls.Add(head);
    }
    protected Label Note(string text,int top,int height=28,bool bold=false){
        var c=new Label{Text=text,UseMnemonic=false,Bounds=new Rectangle(26,top,532,height),Font=new Font("Segoe UI",10,bold?FontStyle.Bold:FontStyle.Regular)};
        Controls.Add(c);return c;
    }
    protected TextBox Field(int y,int width=529,bool secret=false,int x=27){
        var c=new TextBox{UseSystemPasswordChar=secret,Bounds=new Rectangle(x,y,width,30),Font=new Font("Segoe UI",11)};
        Controls.Add(c);return c;
    }
    protected Button ActionButton(string caption,int x,int y,int width,bool primary,EventHandler click){
        var c=new Button{Text=caption,Bounds=new Rectangle(x,y,width,42),BackColor=primary?orange:Color.FromArgb(223,231,242),ForeColor=navy,FlatStyle=FlatStyle.Flat,Font=new Font("Segoe UI",10,FontStyle.Bold)};
        c.FlatAppearance.BorderSize=0;c.Click+=click;Controls.Add(c);return c;
    }
}
