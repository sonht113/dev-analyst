// Compiled for x64 by the system .NET Framework compiler. One launcher per CLI process.
// No shell, permanent accounts or permission changes to installed files.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using Microsoft.Win32.SafeHandles;

static class CodexWindows {
    [StructLayout(LayoutKind.Sequential)]
    struct StartupInfoEx {
        public int Size;
        public IntPtr Reserved, Desktop, Title;
        public int X, Y, Width, Height, Columns, Rows, Fill, Flags;
        public short Show, Extra;
        public IntPtr Reserved2, Input, Output, Error, Attributes;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInfo {
        public IntPtr Process, Thread;
        public int ProcessId, ThreadId;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct SidAndAttributes {
        public IntPtr Sid;
        public int Attributes;
    }
    [StructLayout(LayoutKind.Explicit, Size = 144)] // JOBOBJECT_EXTENDED_LIMIT_INFORMATION, x64
    struct JobLimits {
        [FieldOffset(16)] public int Flags;
        [FieldOffset(40)] public int ActiveProcesses;
    }
    [DllImport("advapi32.dll")]
    static extern bool CreateRestrictedToken(IntPtr original, int flags, int disabled, IntPtr disabledSids,
        int privileges, IntPtr removed, int count, SidAndAttributes[] restrictions, out IntPtr token);
    [DllImport("advapi32.dll")]
    static extern bool SetTokenInformation(IntPtr token, int type, ref SidAndAttributes label, int size);
    [DllImport("advapi32.dll")]
    static extern bool GetTokenInformation(IntPtr token, int type, IntPtr buffer, int size, out int used);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
    static extern bool ConvertStringSecurityDescriptorToSecurityDescriptor(string text, int version, out IntPtr descriptor, IntPtr size);
    [DllImport("advapi32.dll")]
    static extern bool GetSecurityDescriptorSacl(IntPtr descriptor, out bool present, out IntPtr sacl, out bool defaulted);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
    static extern int SetNamedSecurityInfo(string path, int kind, int info, IntPtr owner, IntPtr group, IntPtr dacl, IntPtr sacl);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
    static extern bool ConvertStringSidToSid(string value, out IntPtr sid);
    [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int handle);
    [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr security, IntPtr name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int kind, ref JobLimits limits, int size);
    [DllImport("kernel32.dll")] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
    [DllImport("kernel32.dll")] static extern bool UpdateProcThreadAttribute(IntPtr list, int flags, IntPtr key, IntPtr data, IntPtr size, IntPtr old, IntPtr returned);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
    static extern bool CreateProcessAsUser(IntPtr token, string binary, StringBuilder command, IntPtr processSecurity, IntPtr threadSecurity,
        bool inherit, int flags, IntPtr env, string cwd, ref StartupInfoEx info, out ProcessInfo child);
    [DllImport("kernel32.dll")] static extern int WaitForSingleObject(IntPtr process, int timeout);
    [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process, out int result);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFile(string name, int access, int share,
        IntPtr security, int mode, int flags, IntPtr template);

    [StructLayout(LayoutKind.Sequential)]
    struct FileInfoByHandle {
        public uint Attributes, CreationLow, CreationHigh, AccessLow, AccessHigh, WriteLow, WriteHigh;
        public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct BasicInfo {
        public long Created, Accessed, Modified, Changed;
        public uint Attributes;
    }
    [DllImport("kernel32.dll")] static extern bool GetFileInformationByHandle(SafeFileHandle file, out FileInfoByHandle info);
    [DllImport("kernel32.dll")] static extern bool GetFileInformationByHandleEx(SafeFileHandle file, int kind, out BasicInfo info, int size);

    static ulong Combine(uint high, uint low) { return ((ulong)high << 32) | low; }
    static long UnixNs(long ticks) { return checked((ticks - 116444736000000000L) * 100); }

    // Pin each directory against rename, then hold the file without write/delete sharing.
    // Compare the actual handle with the identity Node checked, not another path lookup.
    sealed class PinnedFile : IDisposable {
        readonly List<SafeFileHandle> handles = new List<SafeFileHandle>();
        public readonly SafeFileHandle File;
        public readonly string Identity;
        public PinnedFile(string path, bool login) {
            try {
                Require(path.Length > 3 && path[1] == ':' && path[2] == '\\' && path == Path.GetFullPath(path));
                for (int i = 3; i <= path.Length; i++) {
                    bool last = i == path.Length;
                    if (!last && path[i] != '\\') continue;
                    // OPEN_REPARSE_POINT. Directories need BACKUP_SEMANTICS.
                    SafeFileHandle h = CreateFile(path.Substring(0,i), last ? unchecked((int)0x80000000) : 128,
                        last ? 1 : 3, IntPtr.Zero, 3, last ? 0x200000 : 0x2200000, IntPtr.Zero);
                    handles.Add(h);
                    FileInfoByHandle info;
                    Require(!h.IsInvalid);
                    Require(GetFileInformationByHandle(h, out info));
                    Require((info.Attributes & 0x400) == 0);
                    if (!last) continue;
                    Require((info.Attributes & 16) == 0 && (!login || info.Links == 1));
                    BasicInfo basic;
                    Require(GetFileInformationByHandleEx(h, 0, out basic, Marshal.SizeOf(typeof(BasicInfo))));
                    File = h;
                    Identity = String.Format(CultureInfo.InvariantCulture, "{0}:{1}:{2}:{3}:{4}",
                        info.Volume, Combine(info.IndexHigh, info.IndexLow), Combine(info.SizeHigh, info.SizeLow),
                        UnixNs(basic.Modified), UnixNs(basic.Changed));
                }
            } catch { Dispose(); throw; }
        }
        public void Dispose() { foreach (var handle in handles) handle.Dispose(); }
    }

    // Reject publicly readable projects or login files, including on permissive volumes.
    static void RequirePrivate(IntPtr token, string path) {
        using (WindowsIdentity.Impersonate(token))
        using (var file = CreateFile(path, 1, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero))
            Require(file.IsInvalid && Marshal.GetLastWin32Error() == 5);
    }

    static void Require(bool ok) {
        if (!ok) throw new InvalidOperationException();
    }

    // Attributes and native handles live until this single-use launcher exits.
    static IntPtr Native(object value) {
        IntPtr data = Marshal.AllocHGlobal(Marshal.SizeOf(value));
        Marshal.StructureToPtr(value, data, false);
        return data;
    }
    static void Attribute(IntPtr list, int key, IntPtr data, int size) {
        Require(UpdateProcThreadAttribute(list, 0, new IntPtr(key), data, new IntPtr(size), IntPtr.Zero, IntPtr.Zero));
    }

    static SidAndAttributes Sid(string name) {
        IntPtr value;
        Require(ConvertStringSidToSid(name, out value));
        return new SidAndAttributes { Sid = value };
    }

    static IntPtr Restricted(SidAndAttributes sandbox) {
        // Both the normal user and this second SID list must pass every access check.
        // The DNS client needs the logon SID. TokenLogonSid is a single TOKEN_GROUPS
        // entry with the first SID pointer at offset 8 on x64.
        using (var identity = WindowsIdentity.GetCurrent()) {
            int used;
            IntPtr groups = Marshal.AllocHGlobal(256);
            Require(GetTokenInformation(identity.Token, 28, groups, 256, out used) &&
                used >= 24 && Marshal.ReadInt32(groups) == 1);
            var logon = new SidAndAttributes { Sid = Marshal.ReadIntPtr(groups, 8) };
            // RESTRICTED, Users and Everyone provide Windows DLL and volume access.
            var restrictions = new[] { sandbox, logon, Sid("S-1-5-12"), Sid("S-1-5-32-545"), Sid("S-1-1-0") };
            IntPtr token;
            Require(CreateRestrictedToken(identity.Token, 1, 0, IntPtr.Zero, 0,
                IntPtr.Zero, restrictions.Length, restrictions, out token)); // DISABLE_MAX_PRIVILEGE
            var low = Sid("S-1-16-4096");
            low.Attributes = 0x20; // SE_GROUP_INTEGRITY
            Require(SetTokenInformation(token, 25, ref low, Marshal.SizeOf(low) + 12));
            return token;
        }
    }

    static void AllowLowIntegrity(string home) {
        IntPtr descriptor, sacl;
        bool present, defaulted;
        Require(ConvertStringSecurityDescriptorToSecurityDescriptor("S:(ML;OICI;NW;;;LW)", 1, out descriptor, IntPtr.Zero));
        Require(GetSecurityDescriptorSacl(descriptor, out present, out sacl, out defaulted) && present);
        Require(SetNamedSecurityInfo(home, 1, 16, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, sacl) == 0);
    }

    static int Run(string binary, string home, IntPtr token) {
        // Attach at creation so even killing the launcher cannot orphan the CLI.
        IntPtr job = CreateJobObject(IntPtr.Zero, IntPtr.Zero);
        var limits = new JobLimits { Flags = 0x2000 | 8, ActiveProcesses = 1 }; // KILL_ON_JOB_CLOSE | ACTIVE_PROCESS
        Require(job != IntPtr.Zero && SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(limits)));
        var info = new StartupInfoEx {
            Size = Marshal.SizeOf(typeof(StartupInfoEx)), Flags = 0x100,
            Input = GetStdHandle(-10), Output = GetStdHandle(-11), Error = GetStdHandle(-12)
        };
        IntPtr size = IntPtr.Zero;
        InitializeProcThreadAttributeList(IntPtr.Zero, 3, 0, ref size);
        info.Attributes = Marshal.AllocHGlobal(size);
        Require(InitializeProcThreadAttributeList(info.Attributes, 3, 0, ref size));
        Attribute(info.Attributes, 0x2000e, Native(1), 4); // restrict child processes
        Attribute(info.Attributes, 0x2000d, Native(job), IntPtr.Size);
        IntPtr handles = Marshal.AllocHGlobal(3 * IntPtr.Size);
        Marshal.Copy(new[] { info.Input, info.Output, info.Error }, 0, handles, 3);
        Attribute(info.Attributes, 0x20002, handles, 3 * IntPtr.Size);

        // Preserve Node's Windows quoting of every argument after argv[0].
        string line = Environment.CommandLine;
        int end = line[0] == '"' ? line.IndexOf('"', 1) + 1 : line.IndexOf(' ');
        Require(end > 0);
        var command = new StringBuilder("\"" + binary + "\"" + line.Substring(end));
        ProcessInfo child;
        using (var image = new PinnedFile(binary, false)) {
            Require(image.Identity == Take("DEVANALYST_IDENTITY"));
            Require(CreateProcessAsUser(token, binary, command, IntPtr.Zero, IntPtr.Zero, true, 0x00080008,
                IntPtr.Zero, home, ref info, out child)); // DETACHED_PROCESS | EXTENDED_STARTUPINFO_PRESENT
        }
        Require(WaitForSingleObject(child.Process, -1) == 0);
        int result;
        Require(GetExitCodeProcess(child.Process, out result));
        return result;
    }

    static FileSecurity Access(SecurityIdentifier container, FileSystemRights rights) {
        var acl = new FileSecurity();
        acl.SetAccessRuleProtection(true, false);
        acl.AddAccessRule(new FileSystemAccessRule(WindowsIdentity.GetCurrent().User, FileSystemRights.FullControl, AccessControlType.Allow));
        acl.AddAccessRule(new FileSystemAccessRule(container, rights, AccessControlType.Allow));
        return acl;
    }

    static string Take(string key) {
        string value = Environment.GetEnvironmentVariable(key);
        Environment.SetEnvironmentVariable(key, null);
        return value;
    }

    static int Main(string[] args) {
        try {
            string binary = Take("DEVANALYST_BINARY"), login = Take("DEVANALYST_LOGIN");
            byte[] random = Guid.NewGuid().ToByteArray();
            var sandbox = Sid(String.Format("S-1-5-21-{0}-{1}-{2}-{3}", BitConverter.ToUInt32(random,0),
                BitConverter.ToUInt32(random,4), BitConverter.ToUInt32(random,8), BitConverter.ToUInt32(random,12)));
            var container = new SecurityIdentifier(sandbox.Sid);
            IntPtr token = Restricted(sandbox);
            string workspace = Take("DEVANALYST_ROOT");
            RequirePrivate(token, workspace);
            RequirePrivate(token, Environment.CurrentDirectory);
            var acl = new DirectorySecurity();
            acl.SetAccessRuleProtection(true, false);
            foreach (SecurityIdentifier account in new[] { WindowsIdentity.GetCurrent().User, container })
                acl.AddAccessRule(new FileSystemAccessRule(account,
                    account == container ? FileSystemRights.Modify : FileSystemRights.FullControl,
                    InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
                    PropagationFlags.None, AccessControlType.Allow));
            string home = Directory.CreateDirectory(Guid.NewGuid().ToString("N"), acl).FullName;
            AllowLowIntegrity(home);
            foreach (string key in new[] { "HOME", "USERPROFILE", "CODEX_HOME", "TEMP", "TMP", "APPDATA", "LOCALAPPDATA" })
                Environment.SetEnvironmentVariable(key, home);

            if (args[0] == "--no-daemon") {
                // A private project root does not guarantee private ACLs on individual files.
                foreach (string relative in File.ReadAllLines("sources.txt")) {
                    string path = Path.GetFullPath(Path.Combine(workspace, relative));
                    Require(path.StartsWith(workspace + "\\", StringComparison.OrdinalIgnoreCase));
                    RequirePrivate(token, path);
                }
                File.Copy("schema.json", Path.Combine(home, "schema.json"));
            }
            if (args[0] != "login" && args[0] != "--no-daemon")
                return Run(binary, home, token);

            if (!File.Exists(login)) return 126;
            string roots = Path.GetFullPath("roots.pem");
            File.SetAccessControl(roots, Access(container, FileSystemRights.Read));
            Environment.SetEnvironmentVariable("CODEX_CA_CERTIFICATE", roots);
            // Keep the original out of the container. Delete the private snapshot even on termination.
            using (var snapshot = new FileStream(Path.Combine(home, "auth.json"), FileMode.CreateNew,
                FileSystemRights.Write | FileSystemRights.Delete, FileShare.Read | FileShare.Delete,
                4096, FileOptions.DeleteOnClose, Access(container, FileSystemRights.Read))) {
                using (var pinned = new PinnedFile(login, true))
                using (var file = new FileStream(pinned.File, FileAccess.Read)) {
                    RequirePrivate(token, login);
                    // Pin the detected account to this request, including retries.
                    if (args[0] == "login") File.WriteAllText("login.id", pinned.Identity);
                    else if (File.ReadAllText("login.id") != pinned.Identity) return 126;
                    Require(file.Length <= 65536);
                    // Some releases report a ChatGPT login even for an empty object.
                    if (!HasLoginObject(file)) return 126;
                    file.Position = 0;
                    file.CopyTo(snapshot);
                }
                snapshot.Flush();
                return Run(binary, home, token);
            }
        } catch (Exception) {
            return 125; // Never print paths, user input, CLI data or native error details.
        }
    }

    static bool HasLoginObject(Stream file) {
        using (var reader = new StreamReader(file, Encoding.UTF8, true, 1024, true)) {
            bool started = false;
            int c;
            while ((c = reader.Read()) != -1) {
                if (Char.IsWhiteSpace((char)c)) continue;
                if (started) return c == '"';
                if (c != '{') return false;
                started = true;
            }
            return false;
        }
    }
}
