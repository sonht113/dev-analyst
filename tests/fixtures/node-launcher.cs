// Windows equivalent of a Node shebang for owned test executables.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;

class NodeLauncher
{
    static int Main()
    {
        string executable = Assembly.GetExecutingAssembly().Location;
        string command = Environment.CommandLine;
        // Preserve the original argument quoting, including empty arguments.
        int end = command[0] == '"' ? command.IndexOf('"', 1) + 1 : command.IndexOf(' ');
        string arguments = end < 0 ? "" : command.Substring(end);
        var start = new ProcessStartInfo {
            FileName = File.ReadAllText(executable + ".node"),
            Arguments = "\"" + executable + ".mjs\"" + arguments,
            UseShellExecute = false
        };
        using (var child = Process.Start(start)) {
            child.WaitForExit();
            return child.ExitCode;
        }
    }
}
