using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("PDF 生词本安装向导")]
[assembly: AssemblyProduct("PDF 生词本")]
[assembly: AssemblyVersion("1.3.0.0")]
[assembly: AssemblyInformationalVersion("1.3.0")]
[assembly: AssemblyCopyright("Copyright (c) 2026 chengmr421")]

namespace PdfVocab {
    public sealed class Window : Form {
        static readonly Color Ink = Color.FromArgb(32,46,50), Muted = Color.FromArgb(77,100,102),
            Green = Color.FromArgb(8,124,100), Line = Color.FromArgb(215,227,224),
            Mint = Color.FromArgb(234,247,241);
        readonly Panel options, activity;
        readonly TextBox folder, details;
        readonly CheckBox basic, extra, fonts, shortcut;
        readonly Label summary, heading, stage, elapsed;
        readonly Button primary, secondary;
        readonly ProgressBar bar;
        CancellationTokenSource cancel;
        string target;
        bool done, retry;

        static Font Face(float size, bool bold = false) {
            return new Font("Microsoft YaHei UI", size, bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Point);
        }
        static T Put<T>(Control parent, T item, int x, int y, int w, int h) where T:Control {
            item.SetBounds(x, y, w, h);
            parent.Controls.Add(item);
            return item;
        }
        static Label Note(Control parent, string text, int x, int y, int w, int h, float size, Color color, bool bold = false) {
            return Put(parent, new Label {Text=text, ForeColor=color, Font=Face(size,bold),
                TextAlign=ContentAlignment.MiddleLeft, UseMnemonic=false}, x,y,w,h);
        }
        static Button ActionButton(Control parent, string text, int x, int y, int w, int h, bool accent = false) {
            var b = Put(parent, new Button {Text=text, FlatStyle=FlatStyle.Flat, Cursor=Cursors.Hand,
                BackColor=accent ? Green : Color.White, ForeColor=accent ? Color.White : Ink,
                Font=Face(10,accent), UseVisualStyleBackColor=false},x,y,w,h);
            b.FlatAppearance.BorderSize = accent ? 0 : 1;
            b.FlatAppearance.BorderColor = Line;
            b.FlatAppearance.MouseOverBackColor = accent ? Color.FromArgb(8,104,84) : Mint;
            return b;
        }
        CheckBox Choice(int y, string name, string description) {
            var box = Put(options, new CheckBox { Text="  " + name, Checked=true,
                Cursor=Cursors.Hand, Font=Face(10)}, 34,y,174,30);
            Note(options, description,211,y,382,30,9.5f,Muted);
            return box;
        }

        public Window() {
            SuspendLayout();
            Text = "PDF 生词本 v1.3.0 · 安装向导";
            Font = Face(10);
            ForeColor = Ink;
            BackColor = Color.White;
            FormBorderStyle = FormBorderStyle.FixedSingle;
            StartPosition = FormStartPosition.CenterScreen;
            MaximizeBox = false;
            AutoScaleDimensions = new SizeF(96,96);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(616,534);
            Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
            var top = Put(this,new Panel {BackColor=Mint},0,0,616,100);
            using (var image = Assembly.GetExecutingAssembly().GetManifestResourceStream("mark.ico"))
            using (var icon = new Icon(image,64,64)) {
                var logo = new Bitmap(64,64);
                using (var drawing = Graphics.FromImage(logo))
                    drawing.DrawIcon(icon, new Rectangle(0,0,64,64));
                Put(top,new PictureBox {Image=logo,SizeMode=PictureBoxSizeMode.Zoom},32,22,56,56);
            }
            Note(top,"PDF 生词本",104,16,430,40,18,Ink,true);
            Note(top,"在电脑上阅读 PDF、离线查词和复习生词",106,54,490,26,10,Muted);

            options = Put(this,new Panel(),0,100,616,356);
            Note(options,"安装位置",30,15,175,28,10.5f,Ink,true);
            Note(options,Installer.InPlace ? "直接在解压目录中安装" : "请选择空文件夹或本向导已安装的目录",
                 197,15,389,28,9.25f,Muted).TextAlign = ContentAlignment.MiddleRight;
            folder = Put(options,new TextBox {ReadOnly=Installer.InPlace, TabStop=!Installer.InPlace, Font=Face(10), AccessibleName="安装位置",
                Text=Installer.InPlace ? Environment.CurrentDirectory :
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PDF-Vocab")},
                34,50,Installer.InPlace ? 548:448,30);
            var choose = ActionButton(options,"浏览…",494,46,88,34);
            choose.Visible = !Installer.InPlace;
            choose.Click += delegate {
                using (var picker = new FolderBrowserDialog {Description="选择安装目录，将在此目录下创建 PDF-Vocab 文件夹"}) {
                    if (picker.ShowDialog(this) == DialogResult.OK)
                        folder.Text = Path.GetFileName(picker.SelectedPath).Equals("PDF-Vocab", StringComparison.OrdinalIgnoreCase)
                            ? picker.SelectedPath : Path.Combine(picker.SelectedPath,"PDF-Vocab");
                }
            };
            Note(options,"安装选项",30,95,165,30,10.5f,Ink,true);
            basic = Choice(130,"离线英汉词典","Open Dictionary 和 ECDICT 两套词库");
            extra = Choice(165,"补充中文释义","增加 5,029 条短译，首次合并需要几分钟");
            fonts = Choice(200,"PDF 标准字体","用于未嵌入标准字体的 PDF 文件");
            shortcut = Choice(235,"桌面快捷方式","下次从桌面打开 PDF 生词本");
            Put(options,new Panel {BackColor=Line},34,277,548,1);
            summary = Note(options,"",30,285,558,27,9.5f,Green,true);
            Note(options,"缺少 Node.js 时自动下载便携版，保存在安装目录内。",30,312,566,27,9.5f,Muted);
            basic.CheckedChanged += delegate { extra.Enabled = basic.Checked; Estimate(); };
            extra.CheckedChanged += delegate { Estimate(); };
            fonts.CheckedChanged += delegate { Estimate(); };
            Estimate();

            activity = Put(this,new Panel {Visible=false},0,100,616,356);
            heading = Note(activity,"正在安装",30,29,395,42,15,Ink,true);
            elapsed = Note(activity,"",429,29,157,42,10,Muted);
            elapsed.TextAlign = ContentAlignment.MiddleRight;
            stage = Note(activity,"",31,82,554,45,10,Muted);
            bar = Put(activity,new ProgressBar {Maximum=100},34,143,548,13);
            details = Put(activity,new TextBox {ReadOnly=true, Multiline=true, BorderStyle=BorderStyle.None,
                ScrollBars=ScrollBars.Vertical, BackColor=Color.White, ForeColor=Muted,
                TabStop=false, Font=Face(10)},34,185,551,156);
            Put(this,new Panel {BackColor=Line},0,456,616,1);
            primary = ActionButton(this,"一键安装",440,474,142,41,true);
            secondary = ActionButton(this,"取消",306,474,121,41);
            primary.Click += delegate { if (done) Launch(); else BeginInstallation(); };
            secondary.Click += delegate {
                if (done) {
                    try { Process.Start(new ProcessStartInfo(target) {UseShellExecute=true}); }
                    catch (Exception ex) { MessageBox.Show(this,ex.Message,Text); }
                } else if (cancel != null) RequestCancel();
                else Close();
            };
            AcceptButton = primary;
            Shown += delegate { primary.Focus(); };
            FormClosing += delegate(object sender, FormClosingEventArgs e) {
                if (cancel != null) {e.Cancel=true; RequestCancel();}
            };
            ResumeLayout(true);
        }

        void Estimate() {
            int mb = (fonts.Checked ? 11 : 0) + (basic.Checked ? 164 : 0) +
                (basic.Checked && extra.Checked ? 52 : 0);
            summary.Text = (mb == 0 ? "仅安装阅读器" : "首次下载约 " + mb + " MB") +
                "    ·    建议预留 " + (basic.Checked && extra.Checked ? "2 GB" : basic.Checked ? "1 GB" : "250 MB") +
                "    ·    无需管理员权限";
        }

        void RequestCancel() {
            cancel.Cancel();
            secondary.Enabled = false;
            stage.Text = "正在停止。若词库正在生成，将等本步骤完成后退出。";
        }

        async void BeginInstallation() {
            if (cancel != null) return;
            if (retry) {
                retry = false;
                activity.Hide();
                options.Show();
                primary.Text = "一键安装";
                return;
            }
            options.Hide();
            activity.Show();
            heading.Text = "正在安装";
            heading.ForeColor = Ink;
            stage.Text = "准备文件";
            bar.Value = 0;
            details.Text = "请保持此窗口开启。\r\n\r\n资源来自项目发布页与各自的上游。安装完成后，阅读、查词和复习均可在本机进行。";
            primary.Visible = false;
            secondary.Text = "取消安装";
            cancel = new CancellationTokenSource();
            var clock = Stopwatch.StartNew();
            var timer = new System.Windows.Forms.Timer { Interval=1000 };
            elapsed.Text = "用时 00:00";
            timer.Tick += delegate { elapsed.Text = "用时 " + clock.Elapsed.ToString(@"mm\:ss"); };
            timer.Start();
            try {
                var setup = new Installer(folder.Text.Trim(), fonts.Checked, basic.Checked, extra.Checked);
                target = setup.Root;
                setup.Stop = cancel.Token;
                setup.Progress = (value, text) => BeginInvoke(new Action(() => {
                    if (cancel != null && !cancel.IsCancellationRequested) {
                        bar.Value = value;
                        stage.Text = text;
                    }
                }));
                await Task.Run((Action)setup.Install);
                done = true;
                heading.Text = "安装完成";
                heading.ForeColor = Green;
                stage.Text = "准备好了。打开示例 PDF，双击正文中的 forest " +
                             (basic.Checked ? "查看释义。" : "并手动填写释义。");
                bar.Value = 100;
                details.Text = (shortcut.Checked ? MakeShortcut(target) + "\r\n" : "") +
                    "安装目录  " + target + "\r\n\r\n" +
                    "启动时请保持服务窗口开启。阅读结束后，关闭服务窗口即可退出。";
                primary.Text = "立即启动";
                secondary.Text = "打开文件夹";
            } catch (Exception ex) {
                retry = true;
                bool stopped = cancel.IsCancellationRequested;
                heading.Text = stopped ? "安装已停止" : "安装未完成";
                heading.ForeColor = Color.FromArgb(164,67,46);
                stage.Text = "可返回设置后重试，或取消勾选暂不需要的项目。";
                details.Text = stopped ? "已下载的完整文件会保留，稍后可从同一目录继续安装。" : ex.Message;
                secondary.Text = "关闭";
                primary.Text = "返回设置";
            } finally {
                timer.Dispose();
                cancel.Dispose();
                cancel = null;
                secondary.Enabled = true;
                primary.Visible = true;
                primary.Focus();
            }
        }

        public static string MakeShortcut(string root) {
            try {
                var desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                if (String.IsNullOrEmpty(desktop)) throw new DirectoryNotFoundException();
                var link = Path.Combine(desktop,"PDF 生词本.lnk");
                if (File.Exists(link)) return "已保留桌面上的同名快捷方式。";
                dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                dynamic item = shell.CreateShortcut(link);
                item.TargetPath = Path.Combine(root,"start.cmd");
                item.WorkingDirectory = root;
                item.IconLocation = Path.Combine(root,@"scripts\installer\mark.ico") + ",0";
                item.Description = "PDF 生词本";
                item.Save();
                return "已创建桌面快捷方式。";
            } catch (Exception) {
                return "未能创建快捷方式，可双击安装目录下的 start.cmd 启动。";
            }
        }

        void Launch() {
            try {
                if (IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(ep => ep.Port == 8765)) {
                    MessageBox.Show(this, "端口 8765 正在使用。请先关闭旧服务，再点「立即启动」。",
                        Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                Process.Start(new ProcessStartInfo(Path.Combine(target,"start.cmd")) {
                    UseShellExecute=true, WorkingDirectory=target
                });
                Close();
            } catch (Exception ex) {
                MessageBox.Show(this, "请双击安装目录中的 start.cmd 启动。\n" + ex.Message,Text);
            }
        }

        [STAThread]
        static void Main() {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Window());
        }
    }
}
