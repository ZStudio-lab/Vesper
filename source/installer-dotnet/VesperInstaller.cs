using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Net;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace VesperInstaller
{
    public class InstallerForm : Form
    {
        private readonly System.Windows.Forms.Timer _animTimer;
        private float _angle = 0f;
        private float _progress = 0f; // 0..1
        private string _status = "Preparing Vesper...";
        private bool _dragging = false;
        private Point _dragStart;
        private readonly bool _previewMode;

        private const string FallbackUrl =
            "https://github.com/ZStudio-lab/Vesper/releases/download/v1.2.4/Vesper.Setup.1.2.4.exe";
        private const string LatestApiUrl =
            "https://api.github.com/repos/ZStudio-lab/Vesper/releases/latest";

        private static Icon CreateVesperIcon()
        {
            var bmp = new Bitmap(64, 64);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);
                using (var bgBrush = new SolidBrush(Color.FromArgb(20, 20, 19)))
                using (var path = new GraphicsPath())
                {
                    int r = 14;
                    path.AddArc(2, 2, r * 2, r * 2, 180, 90);
                    path.AddArc(62 - r * 2, 2, r * 2, r * 2, 270, 90);
                    path.AddArc(62 - r * 2, 62 - r * 2, r * 2, r * 2, 0, 90);
                    path.AddArc(2, 62 - r * 2, r * 2, r * 2, 90, 90);
                    path.CloseFigure();
                    g.FillPath(bgBrush, path);
                }
                g.TranslateTransform(32f, 32f);
                using (var coralBrush = new SolidBrush(Color.FromArgb(217, 119, 87)))
                using (var rayPen = new Pen(Color.FromArgb(217, 119, 87), 4.2f))
                {
                    rayPen.StartCap = LineCap.Round;
                    rayPen.EndCap = LineCap.Round;
                    for (int i = 0; i < 12; i++)
                    {
                        double theta = (Math.PI * 2.0 * i) / 12;
                        float outerR = (i % 2 == 0) ? 19f : 15.5f;
                        g.DrawLine(rayPen, 0f, 0f, (float)(Math.Cos(theta) * outerR), (float)(Math.Sin(theta) * outerR));
                    }
                    g.FillEllipse(coralBrush, -7f, -7f, 14f, 14f);
                }
            }
            return Icon.FromHandle(bmp.GetHicon());
        }

        public InstallerForm(bool previewMode)
        {
            _previewMode = previewMode;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(380, 350);
            BackColor = Color.FromArgb(245, 242, 233); // Warm cream (#F5F2E9)
            DoubleBuffered = true;
            ShowInTaskbar = true;
            Icon = CreateVesperIcon();
            Text = "Vesper Installer";

            _animTimer = new System.Windows.Forms.Timer { Interval = 16 }; // ~60fps
            _animTimer.Tick += (s, e) =>
            {
                _angle = (_angle + 2.2f) % 360f;
                Invalidate();
            };
            _animTimer.Start();

            MouseDown += (s, e) =>
            {
                if (e.Button == MouseButtons.Left)
                {
                    _dragging = true;
                    _dragStart = e.Location;
                }
            };
            MouseMove += (s, e) =>
            {
                if (_dragging)
                {
                    Location = new Point(Left + e.X - _dragStart.X, Top + e.Y - _dragStart.Y);
                }
            };
            MouseUp += (s, e) => _dragging = false;
            KeyPreview = true;
            KeyDown += (s, e) =>
            {
                if (e.KeyCode == Keys.Escape) Application.Exit();
            };

            Shown += async (s, e) => await RunInstallFlowAsync();
        }

        private void SetStatus(string text, float progress)
        {
            if (InvokeRequired)
            {
                BeginInvoke((Action)(() => SetStatus(text, progress)));
                return;
            }
            _status = text;
            _progress = Math.Max(0f, Math.Min(1f, progress));
            Invalidate();
        }

        private async Task RunInstallFlowAsync()
        {
            if (_previewMode)
            {
                for (int i = 0; i <= 100; i += 5)
                {
                    SetStatus(string.Format("Downloading Vesper... {0}% ({1} of 115 MB)", i, (int)(115 * i / 100.0)), i / 100f);
                    await Task.Delay(80);
                }
                Close();
                return;
            }

            try
            {
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls;
                ServicePointManager.DefaultConnectionLimit = 8;
                ServicePointManager.Expect100Continue = false;
                string downloadUrl = FallbackUrl;

                SetStatus("Checking latest Vesper release...", 0.03f);
                try
                {
                    var req = (HttpWebRequest)WebRequest.Create(LatestApiUrl);
                    req.UserAgent = "Vesper-Installer";
                    req.Timeout = 3000;
                    using (var resp = (HttpWebResponse)await req.GetResponseAsync())
                    using (var reader = new StreamReader(resp.GetResponseStream()))
                    {
                        string json = await reader.ReadToEndAsync();
                        var m = Regex.Match(json, @"""browser_download_url""\s*:\s*""(https://github\.com/ZStudio-lab/Vesper/releases/download/[^""]+/Vesper\.Setup\.[^""]+\.exe)""", RegexOptions.IgnoreCase);
                        if (m.Success) downloadUrl = m.Groups[1].Value;
                    }
                }
                catch
                {
                    // Use fallback URL immediately
                }

                string tempExe = Path.Combine(Path.GetTempPath(), "VesperSetup-" + DateTime.UtcNow.Ticks + ".exe");
                var dlReq = (HttpWebRequest)WebRequest.Create(downloadUrl);
                dlReq.UserAgent = "Vesper-Installer";
                dlReq.AllowAutoRedirect = true;
                dlReq.ReadWriteTimeout = 30000;

                using (var dlResp = (HttpWebResponse)await dlReq.GetResponseAsync())
                using (var netStream = dlResp.GetResponseStream())
                using (var fileStream = new FileStream(tempExe, FileMode.Create, FileAccess.Write, FileShare.None, 262144, true))
                {
                    long totalBytes = dlResp.ContentLength > 0 ? dlResp.ContentLength : 115L * 1024 * 1024;
                    byte[] buffer = new byte[262144];
                    long readTotal = 0;
                    int read;
                    long lastUiTick = 0;
                    while ((read = await netStream.ReadAsync(buffer, 0, buffer.Length)) > 0)
                    {
                        await fileStream.WriteAsync(buffer, 0, read);
                        readTotal += read;
                        long nowTick = Environment.TickCount;
                        if (nowTick - lastUiTick >= 80 || readTotal >= totalBytes)
                        {
                            lastUiTick = nowTick;
                            float frac = Math.Min(0.88f, (float)readTotal / totalBytes * 0.88f);
                            int pct = Math.Min(100, (int)Math.Round((double)readTotal / totalBytes * 100));
                            double mbRead = readTotal / (1024.0 * 1024.0);
                            double mbTotal = totalBytes / (1024.0 * 1024.0);
                            SetStatus(string.Format("Downloading Vesper... {0}% ({1:0} of {2:0} MB)", pct, mbRead, mbTotal), frac);
                        }
                    }
                }

                SetStatus("Installing Vesper...", 0.92f);
                await Task.Run(() =>
                {
                    var psi = new ProcessStartInfo
                    {
                        FileName = tempExe,
                        Arguments = "/S",
                        UseShellExecute = false,
                        CreateNoWindow = true
                    };
                    using (var proc = Process.Start(psi))
                    {
                        proc.WaitForExit();
                    }
                });

                try { File.Delete(tempExe); } catch { }

                SetStatus("Launching Vesper...", 1.0f);
                string installedExe = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Programs", "Vesper", "Vesper.exe"
                );
                if (File.Exists(installedExe))
                {
                    Process.Start(new ProcessStartInfo { FileName = installedExe, UseShellExecute = true });
                }
                await Task.Delay(400);
                Application.Exit();
            }
            catch (Exception ex)
            {
                MessageBox.Show("Installation failed: " + ex.Message, "Vesper Installer", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Application.Exit();
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            // Subtle outer border
            using (var borderPen = new Pen(Color.FromArgb(224, 219, 206), 1f))
            {
                g.DrawRectangle(borderPen, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
            }

            // Centered rotating coral starburst + "Vesper" serif wordmark
            float cx = ClientSize.Width / 2f - 66f;
            float cy = ClientSize.Height / 2f - 18f;

            var state = g.Save();
            g.TranslateTransform(cx, cy);
            g.RotateTransform(_angle);

            using (var coralBrush = new SolidBrush(Color.FromArgb(217, 119, 87)))
            using (var rayPen = new Pen(Color.FromArgb(217, 119, 87), 3.6f))
            {
                rayPen.StartCap = LineCap.Round;
                rayPen.EndCap = LineCap.Round;
                int rays = 12;
                for (int i = 0; i < rays; i++)
                {
                    double theta = (Math.PI * 2.0 * i) / rays;
                    float outerR = (i % 2 == 0) ? 18.5f : 15.5f;
                    float x2 = (float)(Math.Cos(theta) * outerR);
                    float y2 = (float)(Math.Sin(theta) * outerR);
                    g.DrawLine(rayPen, 0f, 0f, x2, y2);
                }
                g.FillEllipse(coralBrush, -6.5f, -6.5f, 13f, 13f);
            }
            g.Restore(state);

            using (var wordFont = new Font("Georgia", 28f, FontStyle.Regular, GraphicsUnit.Point))
            using (var inkBrush = new SolidBrush(Color.FromArgb(20, 20, 19)))
            {
                g.DrawString("Vesper", wordFont, inkBrush, cx + 26f, cy - 23f);
            }

            // Bottom status text
            using (var statusFont = new Font("Segoe UI", 9.5f, FontStyle.Regular, GraphicsUnit.Point))
            using (var statusBrush = new SolidBrush(Color.FromArgb(30, 30, 28)))
            using (var sf = new StringFormat { Alignment = StringAlignment.Center })
            {
                g.DrawString(_status, statusFont, statusBrush, new RectangleF(20, ClientSize.Height - 54, ClientSize.Width - 40, 22), sf);
            }

            // Bottom progress bar
            int barX = 24;
            int barY = ClientSize.Height - 24;
            int barW = ClientSize.Width - 48;
            int barH = 4;

            using (var trackBrush = new SolidBrush(Color.FromArgb(216, 211, 198)))
            {
                g.FillRectangle(trackBrush, barX, barY, barW, barH);
            }
            int fillW = (int)Math.Round(barW * _progress);
            if (fillW > 0)
            {
                using (var fillBrush = new SolidBrush(Color.FromArgb(20, 20, 19)))
                {
                    g.FillRectangle(fillBrush, barX, barY, fillW, barH);
                }
            }
        }

        [STAThread]
        public static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool preview = args.Length > 0 && args[0] == "--preview";
            Application.Run(new InstallerForm(preview));
        }
    }
}
