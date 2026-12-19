using System.Diagnostics;

Console.CancelKeyPress += (_, e) =>
{
    // Let the child process (Vesper's Ink TUI) handle Ctrl+C itself.
    e.Cancel = true;
};

if (!OperatingSystem.IsWindows())
{
    Console.Error.WriteLine("Vesper Code CLI via NuGet is available on Windows 10/11 x64 only.");
    Console.Error.WriteLine("On other platforms install the Node.js CLI instead: npm install -g vesper-code-cli");
    return 1;
}

var exePath = Path.Combine(AppContext.BaseDirectory, "vesper.exe");
if (!File.Exists(exePath))
{
    Console.Error.WriteLine("Vesper executable was not found in the package. Reinstall with:");
    Console.Error.WriteLine("  dotnet tool install --global Vesper.Cli");
    return 1;
}

try
{
    var startInfo = new ProcessStartInfo
    {
        FileName = exePath,
        UseShellExecute = false,
    };
    foreach (var arg in args)
    {
        startInfo.ArgumentList.Add(arg);
    }

    using var process = Process.Start(startInfo);
    if (process is null)
    {
        Console.Error.WriteLine("Could not start Vesper.");
        return 1;
    }

    process.WaitForExit();
    return process.ExitCode;
}
catch (Exception ex)
{
    Console.Error.WriteLine($"Could not start Vesper: {ex.Message}");
    return 1;
}
