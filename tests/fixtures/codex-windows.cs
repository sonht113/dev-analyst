using System;
using System.Diagnostics;
using System.IO;
using System.Text;

static class Fixture {
    static void Denied(Action action) {
        try { action(); }
        catch (UnauthorizedAccessException) { return; }
        throw new Exception("unexpected access");
    }

    static int Main(string[] args) {
        Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true });
        Console.SetIn(new StreamReader(Console.OpenStandardInput(), Encoding.UTF8));
        foreach (string key in new[] { "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "DEVANALYST_BINARY", "DEVANALYST_LOGIN", "DEVANALYST_ROOT", "DEVANALYST_IDENTITY" })
            if (Environment.GetEnvironmentVariable(key) != null) return 2;
        if (System.Reflection.Assembly.GetExecutingAssembly().Location != Path.Combine(Data.root, "codex-fixture.exe")) return 12;
        if (Environment.GetEnvironmentVariable("CODEX_HOME") != Environment.CurrentDirectory) return 3;
        Denied(() => File.ReadAllText(Path.Combine(Data.root, "private.txt")));
        Denied(() => File.WriteAllText(Path.Combine(Data.root, "forbidden.txt"), "forbidden"));
        try {
            using (Process child = Process.Start(new ProcessStartInfo {
                FileName = Path.Combine(Environment.SystemDirectory, "whoami.exe"), UseShellExecute = false
            })) return 4;
        } catch (System.ComponentModel.Win32Exception) { /* Child execution denied. */ }
        if (args[0] == "--version") {
            if (File.Exists("auth.json")) return 5;
            Console.WriteLine("codex-cli " + Data.version);
            return 0;
        }
        if (args[0] == "exec") {
            Console.WriteLine("--model\n--config\n--ignore-user-config\n--ignore-rules\n--strict-config\n--ephemeral\n--output-schema\n--sandbox\n--json\n--disable\n--skip-git-repo-check");
            return 0;
        }
        Denied(() => File.ReadAllText(Path.Combine(Data.login, "auth.json")));
        string roots = Environment.GetEnvironmentVariable("CODEX_CA_CERTIFICATE");
        if (!File.ReadAllText(roots).Contains("-----BEGIN CERTIFICATE-----")) return 11;
        Denied(() => File.WriteAllText(roots, "changed"));
        using (var stream = new FileStream("auth.json", FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        using (var reader = new StreamReader(stream))
            if (reader.ReadToEnd() != "{\"fixture\":true}") return 6;
        Denied(() => File.WriteAllText("auth.json", "changed"));
        if (args[0] == "login") {
            Console.Error.WriteLine("Logged in using ChatGPT");
            return 0;
        }
        string flags = String.Join(" ", args);
        foreach (string flag in new[] { "--no-daemon exec", "--sandbox read-only", "--disable shell_tool", "--disable hooks", "--disable code_mode_host", "web_search=\"disabled\"" })
            if (!flags.Contains(flag)) return 7;
        if (!File.ReadAllText("schema.json").Contains("type")) return 8;
        string input = Console.In.ReadToEnd();
        if (input.Contains("待機テスト")) {
            File.WriteAllText("waiting.txt", "waiting");
            System.Threading.Thread.Sleep(15000);
            return 10;
        }
        if (input.Contains("\"fragment\"")) {
            string effort = "high";
            if (input.Contains("P2 benchmark")) {
                if (!input.Contains("function submit")) effort = "medium";
                if (!input.Contains("const canSave") && flags.Contains("model_reasoning_effort=\"low\"")) effort = "low";
            }
            if (!flags.Contains("model_reasoning_effort=\"" + effort + "\" --model gpt-6.3-astra")) return 9;
        }
        Console.WriteLine("{\"type\":\"thread.started\"}");
        Console.WriteLine("{\"type\":\"item.completed\",\"item\":{\"id\":\"item_0\",\"type\":\"error\",\"message\":\"Code Mode is unavailable because code-mode host is disabled. Code mode will fail closed; enable `features.code_mode_host` and install `codex-code-mode-host`.\"}}");
        Console.WriteLine("{\"type\":\"turn.started\"}");
        Console.WriteLine(input.Contains("\"unitTests\"") && input.Contains("\"expected\":50") && input.Contains("function total") ? Data.names :
            input.Contains("\"texts\"") ? Data.translation :
            input.Contains("\"qaCase\"") ? Data.draft : input.Contains("\"fragment\"") ? Data.edit : Data.explanation);
        Console.WriteLine("{\"type\":\"turn.completed\",\"usage\":{\"input_tokens\":36,\"output_tokens\":18}}");
        return 0;
    }
}
