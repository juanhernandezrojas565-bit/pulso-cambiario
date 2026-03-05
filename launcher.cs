using System;
using System.Diagnostics;
using System.IO;

namespace PulsoCambiarioLauncher
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string vbsPath = Path.Combine(baseDir, "abrir_pulso_sin_consola.vbs");
            string batPath = Path.Combine(baseDir, "abrir_pulso.bat");

            try
            {
                if (File.Exists(vbsPath))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = "wscript.exe",
                        Arguments = "\"" + vbsPath + "\"",
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        WindowStyle = ProcessWindowStyle.Hidden
                    });
                    return;
                }

                if (File.Exists(batPath))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = batPath,
                        WorkingDirectory = baseDir,
                        UseShellExecute = true,
                        WindowStyle = ProcessWindowStyle.Normal
                    });
                }
            }
            catch
            {
                // Salida silenciosa: este ejecutable solo actúa como launcher.
            }
        }
    }
}
