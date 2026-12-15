// Kontur: Windows service that runs the packing server (node.exe launcher.mjs) without a console window.
// - starts with Windows (delayed automatic start), restarts the server if it exits;
// - keeps the whole process tree (node -> wrangler -> workerd) in a Job Object, so stopping the
//   service, or the service itself crashing, always closes every server process and frees the port;
// - writes the server output to <data>\KontrolUpakovki\logs\server.log (rotated at 10 MB).
// Written for the .NET Framework 4 compiler that ships with Windows (C# 5): no newer syntax.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.ServiceProcess;
using System.Text;
using System.Threading;

public class KonturService : ServiceBase
{
    public const string Name = "KonturUpakovki";

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref ExtendedLimits info, int length);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool TerminateJobObject(IntPtr job, uint exitCode);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool CloseHandle(IntPtr handle);

    [StructLayout(LayoutKind.Sequential)]
    struct BasicLimits
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct IoCounters
    {
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct ExtendedLimits
    {
        public BasicLimits Basic;
        public IoCounters Io;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }
    const int JobObjectExtendedLimitInformation = 9;
    const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;

    readonly object gate = new object();
    readonly ManualResetEvent stopSignal = new ManualResetEvent(false);
    volatile bool stopping;
    Thread worker;
    Process child;
    IntPtr job = IntPtr.Zero;
    string root, logPath;
    Dictionary<string, string> config = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

    public KonturService()
    {
        ServiceName = Name;
        CanStop = true;
        CanShutdown = true;
        AutoLog = true;
    }

    public static void Main()
    {
        ServiceBase.Run(new KonturService());
    }

    protected override void OnStart(string[] args)
    {
        root = AppDomain.CurrentDomain.BaseDirectory;
        // The service exe lives in <program>\server\service\ ; the program root is two levels up.
        root = Path.GetFullPath(Path.Combine(root, "..", ".."));
        ReadConfig(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "KonturService.config"));
        string dataBase = Get("LOCALAPPDATA", "");
        if (dataBase.Length == 0) throw new InvalidOperationException("KonturService.config: LOCALAPPDATA is not set");
        string logs = Path.Combine(dataBase, "KontrolUpakovki", "logs");
        Directory.CreateDirectory(logs);
        logPath = Path.Combine(logs, "server.log");
        Log("=== Служба запущена. Программа: " + root);
        worker = new Thread(Run);
        worker.IsBackground = true;
        worker.Start();
    }

    protected override void OnStop()
    {
        StopAll("остановка службы");
    }

    protected override void OnShutdown()
    {
        StopAll("выключение Windows");
    }

    void StopAll(string reason)
    {
        stopping = true;
        stopSignal.Set();
        try { RequestAdditionalTime(20000); } catch { }
        Log("Остановка: " + reason);
        KillTree();
        if (worker != null) worker.Join(15000);
        Log("=== Служба остановлена");
    }

    void ReadConfig(string path)
    {
        if (!File.Exists(path)) return;
        foreach (string raw in File.ReadAllLines(path, Encoding.UTF8))
        {
            string line = raw.Trim();
            if (line.Length == 0 || line.StartsWith("#")) continue;
            int eq = line.IndexOf('=');
            if (eq <= 0) continue;
            config[line.Substring(0, eq).Trim()] = line.Substring(eq + 1).Trim();
        }
    }

    string Get(string key, string fallback)
    {
        string value;
        return config.TryGetValue(key, out value) && value.Length > 0 ? value : fallback;
    }

    void Run()
    {
        int delay = 5;
        while (!stopping)
        {
            DateTime started = DateTime.UtcNow;
            try
            {
                StartChild();
                // WaitForExit(ms) does not wait for the output pipes, which leftover child
                // processes could keep open; the job kill below closes them.
                while (!child.WaitForExit(1000)) { if (stopping) break; }
                if (!stopping && child.HasExited) Log("Сервер завершился с кодом " + child.ExitCode + ".");
            }
            catch (Exception ex)
            {
                Log("Ошибка запуска сервера: " + ex.Message);
            }
            KillTree();
            if (stopping) break;
            // Restart: quickly after a long run, with a growing pause if it keeps failing.
            delay = (DateTime.UtcNow - started).TotalMinutes > 5 ? 5 : Math.Min(delay * 2, 120);
            Log("Перезапуск через " + delay + " с.");
            if (stopSignal.WaitOne(delay * 1000)) break;
        }
    }

    void StartChild()
    {
        string node = Path.Combine(root, "node.exe");
        string launcher = Path.Combine(root, "launcher.mjs");
        if (!File.Exists(node) || !File.Exists(launcher)) throw new FileNotFoundException("Не найден node.exe или launcher.mjs в " + root);

        ProcessStartInfo info = new ProcessStartInfo(node, "\"" + launcher + "\"");
        info.WorkingDirectory = root;
        info.UseShellExecute = false;
        info.CreateNoWindow = true;
        info.RedirectStandardInput = true;
        info.RedirectStandardOutput = true;
        info.RedirectStandardError = true;
        info.StandardOutputEncoding = Encoding.UTF8;
        info.StandardErrorEncoding = Encoding.UTF8;
        info.EnvironmentVariables["LOCALAPPDATA"] = Get("LOCALAPPDATA", "");
        info.EnvironmentVariables["KONTUR_SERVICE"] = "1";
        info.EnvironmentVariables["CI"] = "true";
        info.EnvironmentVariables["NO_COLOR"] = "1";
        info.EnvironmentVariables["FORCE_COLOR"] = "0";
        info.EnvironmentVariables["WRANGLER_SEND_METRICS"] = "false";
        string port = Get("PACKING_PORT", "");
        if (port.Length > 0) info.EnvironmentVariables["PACKING_PORT"] = port;

        lock (gate)
        {
            if (job != IntPtr.Zero) { CloseHandle(job); job = IntPtr.Zero; }
            job = CreateJobObject(IntPtr.Zero, null);
            if (job != IntPtr.Zero)
            {
                ExtendedLimits limits = new ExtendedLimits();
                limits.Basic.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, ref limits, Marshal.SizeOf(typeof(ExtendedLimits))))
                    Log("Предупреждение: не удалось настроить группу процессов (код " + Marshal.GetLastWin32Error() + ").");
            }
            child = new Process();
            child.StartInfo = info;
            child.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { if (e.Data != null) Log(e.Data); };
            child.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e) { if (e.Data != null) Log(e.Data); };
            child.Start();
            if (job != IntPtr.Zero && !AssignProcessToJobObject(job, child.Handle))
                Log("Предупреждение: процесс сервера не добавлен в группу (код " + Marshal.GetLastWin32Error() + ").");
        }
        child.StandardInput.Close(); // никаких вопросов в консоли: служба не может на них ответить
        child.BeginOutputReadLine();
        child.BeginErrorReadLine();
        Log("Сервер запущен (PID " + child.Id + ").");
    }

    void KillTree()
    {
        lock (gate)
        {
            try
            {
                if (job != IntPtr.Zero)
                {
                    TerminateJobObject(job, 1);
                    CloseHandle(job);
                    job = IntPtr.Zero;
                }
                else if (child != null && !child.HasExited)
                {
                    child.Kill();
                }
            }
            catch (Exception ex)
            {
                Log("Не удалось закрыть процессы сервера: " + ex.Message);
            }
        }
    }

    readonly object logGate = new object();
    void Log(string message)
    {
        if (logPath == null) return;
        lock (logGate)
        {
            try
            {
                FileInfo file = new FileInfo(logPath);
                if (file.Exists && file.Length > 10 * 1024 * 1024)
                {
                    string old = logPath + ".1";
                    if (File.Exists(old)) File.Delete(old);
                    File.Move(logPath, old);
                }
                File.AppendAllText(logPath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + message + Environment.NewLine, Encoding.UTF8);
            }
            catch { }
        }
    }
}
