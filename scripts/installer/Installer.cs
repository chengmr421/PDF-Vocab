using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

namespace PdfVocab {
    // The UI and the integration tests run this same installer.
    public sealed class Installer {
        const string OpenUrl = "https://github.com/ahpxex/open-dictionary/releases/download/v2.0/";
        const string EcdictUrl = "https://raw.githubusercontent.com/skywind3000/ECDICT/39cfb9672c0906b63569e0453c2e6abfb9ab182a/";
        const string BlobUrl = "https://api.github.com/repos/skywind3000/ECDICT/git/blobs/";
        const string Release = "https://github.com/chengmr421/PDF-Vocab/releases/download/v1.3.0/";
        const string Check = @"scripts\installer\resources.mjs ";
        public static bool InPlace {
            get {
#if IN_PLACE
                return true;
#else
                return false;
#endif
            }
        }
        public readonly string Root;
        readonly bool fonts, basic, extra;
        readonly string temp, sources;
        string node;
        int position, steps;
        public Action<int,string> Progress = delegate {};
        public CancellationToken Stop;

        public Installer(string path, bool fonts, bool basic, bool extra) {
            if (String.IsNullOrWhiteSpace(path) || !Path.IsPathRooted(path) ||
                path.StartsWith(@"\") || path.Length < 3 || path[2] != '\\')
                throw new IOException("请选择本机上的完整文件夹路径。");
            Root = Path.GetFullPath(path).TrimEnd('\\');
            if (Root.Length < 4 || Root.IndexOf(':', 2) >= 0)
                throw new IOException("请选用独立文件夹，不要直接安装在磁盘根目录。");
            if (Root.Length > 145)
                throw new IOException("安装路径太长，请换到较短的目录，例如 D:\\PDF-Vocab。");
            this.fonts = fonts;
            this.basic = basic;
            this.extra = basic && extra;
            temp = Path.Combine(Root, @"tmp\pdf-vocab");
            sources = Path.Combine(temp, "sources");
        }

        static string Digest(Stream input) {
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").ToLowerInvariant();
        }
        static bool Matches(string file, string sha) {
            using (var f = File.OpenRead(file)) return Digest(f) == sha;
        }
        static void Regular(string path) {
            if ((File.Exists(path) || Directory.Exists(path)) &&
                (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("安装位置含有链接或目录联接，请换用普通文件夹。\n" + path);
        }
        string Local(string name) {
            string file = Path.GetFullPath(Path.Combine(Root, name));
            if (!file.StartsWith(Root + "\\", StringComparison.OrdinalIgnoreCase) || file.IndexOf(':', 2) >= 0)
                throw new InvalidDataException("安装路径超出目标目录。");
            for (string p = file; !String.Equals(p, Root, StringComparison.OrdinalIgnoreCase); p = Path.GetDirectoryName(p)) Regular(p);
            return file;
        }

        void PlaceApp() {
            Regular(Root);
            if (!InPlace) {
                using (var payload = typeof(Installer).Assembly.GetManifestResourceStream("PDF-Vocab.zip")) {
                    if (payload == null) throw new InvalidDataException("缺少内置程序包。");
                    var stamp = Local(".pdf-vocab-setup");
                    string version = Digest(payload);
                    payload.Position = 0;
                    using (var zip = new ZipArchive(payload, ZipArchiveMode.Read)) {
                        if (zip.GetEntry("start.cmd") == null || zip.GetEntry("scripts/installer/resources.mjs") == null)
                            throw new InvalidDataException("程序包与安装向导不匹配。");
                        Directory.CreateDirectory(Root);
                        if (Directory.EnumerateFileSystemEntries(Root).Any()) {
                            if (!File.Exists(stamp) || File.ReadAllText(stamp) != version)
                                throw new IOException("此文件夹已有其他内容。请选择空文件夹，以免覆盖已有文件。");
                        } else {
                            using (var output = new StreamWriter(File.Open(stamp, FileMode.CreateNew)))
                                output.Write(version);
                        }
                        foreach (var entry in zip.Entries) {
                            if (entry.Name.Length == 0) continue;
                            string file = Local(entry.FullName);
                            Directory.CreateDirectory(Path.GetDirectoryName(file));
                            if (File.Exists(file)) {
                                using (var stream = entry.Open())
                                    if (!Matches(file, Digest(stream)))
                                        throw new IOException("已有文件被修改，已保留。请选择新文件夹。\n" + entry.FullName);
                            } else {
                                var staging = file + "." + Guid.NewGuid().ToString("N") + ".part";
                                entry.ExtractToFile(staging);
                                File.Move(staging, file);
                            }
                        }
                    }
                }
            }
            foreach (var file in new [] {"start.cmd", "server.mjs", @"public\index.html",
                @"public\vendor\pdfjs\build\pdf.min.mjs", @"scripts\installer\resources.mjs"})
                if (!File.Exists(Local(file))) throw new IOException("缺少 " + file + "，请完整解压程序包。");
            foreach (string dir in new [] {@"tmp\pdf-vocab\sources", @"tmp\pdf-vocab\ecdict-install",
                @"public\vendor\pdfjs\standard_fonts", @"public\dictionary\open\index",
                @"public\dictionary\supplement", "runtime"}) Local(dir);
            Directory.CreateDirectory(sources);
        }

        void Step(string text) {
            Stop.ThrowIfCancellationRequested();
            Progress(100 * position++ / steps, text);
        }
        void Status(string text) {
            Stop.ThrowIfCancellationRequested();
            Progress(100 * (position-1) / steps, text);
        }

        void Transfer(string url, string target) {
            var request = WebRequest.CreateHttp(url);
            request.UserAgent = "PDF-Vocab-Setup/1.3.0";
            request.Accept = url.StartsWith(BlobUrl) ? "application/vnd.github.raw+json" : "*/*";
            request.Timeout = 30000;
            request.ReadWriteTimeout = 60000;
            using (Stop.Register(request.Abort))
            using (var response = (HttpWebResponse)request.GetResponse()) {
                if (response.ResponseUri.Scheme != "https" || response.StatusCode != HttpStatusCode.OK)
                    throw new IOException("未获得完整的 HTTPS 下载响应。");
                using (var input = response.GetResponseStream())
                using (var output = File.Open(target, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                    long total = response.ContentLength;
                    const int mb = 1024 * 1024;
                    byte[] buffer = new byte[81920];
                    int n;
                    var timer = Stopwatch.StartNew();
                    while ((n = input.Read(buffer, 0, buffer.Length)) > 0) {
                        Stop.ThrowIfCancellationRequested();
                        output.Write(buffer, 0, n);
                        if (output.Length > 150L * mb) throw new IOException("下载大小异常。");
                        if (timer.ElapsedMilliseconds < 200) continue;
                        var amount = (output.Length / (double)mb).ToString("F1");
                        if (total > 0) amount += " / " + (total / (double)mb).ToString("F1");
                        Status("正在下载 " + Path.GetFileNameWithoutExtension(target) + "   " + amount + " MB");
                        timer.Restart();
                    }
                    if (output.Length == 0 || (total >= 0 && output.Length != total))
                        throw new IOException("网络中断，文件不完整。");
                }
            }
        }

        // Retain a verified download on retry. Never replace a mismatched user file.
        string Fetch(string name, string baseUrl, string sha, string alternate = null, bool atRoot = false) {
            string file = Local(atRoot ? name : Path.Combine(@"tmp\pdf-vocab\sources", name));
            Status("正在核对 " + name);
            if (File.Exists(file)) {
                if (sha == null || Matches(file, sha)) return file;
                throw new IOException("现有文件校验不符。请先移走这个文件，再重试。\n" + file);
            }
            string part = Local(file + ".part");
            if (File.Exists(part)) throw new IOException("请先移走未完成的下载，再重试。\n" + part);
            Exception last = null;
            foreach (string url in new [] {baseUrl + name, alternate ?? baseUrl + name}) {
                try {
                    Status("正在下载 " + name + "  ·  " + new Uri(url).Host);
                    Transfer(url, part);
                    if (sha != null && !Matches(part, sha)) throw new InvalidDataException("SHA-256 校验不符");
                    File.Move(part, file);
                    return file;
                } catch (Exception ex) {
                    last = ex;
                    if (File.Exists(part)) File.Delete(part);
                    Stop.ThrowIfCancellationRequested();
                }
            }
            throw new IOException("无法下载 " + name + "。请检查网络后重试，或按 README 手动放入文件。\n"
                + baseUrl + name + "\n" + last.Message, last);
        }

        string Runtime() {
            bool arm = String.Equals(Environment.GetEnvironmentVariable("PROCESSOR_ARCHITEW6432") ??
                         Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE"), "ARM64",
                         StringComparison.OrdinalIgnoreCase);
            string portable = Local(@"runtime\node.exe");
            string exeHash = arm ? "d195496fd982b3eb399836039a4e94a110c887aa500d33ac3e4c0a4f347de096"
                                 : "48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e";
            if (File.Exists(portable)) {
                if (!Matches(portable, exeHash)) throw new IOException("便携版 Node.js 校验不符，请先移走 runtime 文件夹。");
                return portable;
            }
            foreach (string item in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) {
                string dir = item.Trim().Trim('"');
                if (dir.Length < 3 || dir[1] != ':' || dir[2] != '\\' || dir.IndexOfAny(Path.GetInvalidPathChars()) >= 0) continue;
                string candidate = Path.Combine(dir, "node.exe");
                if (!File.Exists(candidate)) continue;
                if (FileVersionInfo.GetVersionInfo(candidate).FileMajorPart >= (extra ? 24 : 22)) return candidate;
                break; // start.cmd would resolve this older version first.
            }

            string name = "node-v24.24.0-win-" + (arm ? "arm64" : "x64");
            // nodejs.org/download/release/v24.24.0/SHASUMS256.txt
            string zipPath = Fetch(name + ".zip", "https://nodejs.org/download/release/v24.24.0/",
                arm ? "e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f"
                    : "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc");
            Status("正在准备便携版 Node.js 24");
            Directory.CreateDirectory(Path.GetDirectoryName(portable));
            using (var zip = ZipFile.OpenRead(zipPath)) {
                var license = Local(@"runtime\LICENSE");
                if (!File.Exists(license)) zip.GetEntry(name + "/LICENSE").ExtractToFile(license);
                string staging = Local(@"runtime\node." + Guid.NewGuid().ToString("N") + ".part");
                zip.GetEntry(name + "/node.exe").ExtractToFile(staging);
                if (!Matches(staging, exeHash)) throw new InvalidDataException("Node.js 可执行文件校验不符。");
                File.Move(staging, portable);
            }
            return portable;
        }

        bool Run(string args, string expected = null) {
            Stop.ThrowIfCancellationRequested();
            var start = new ProcessStartInfo(node, args) {
                UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Root,
                RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
            };
            foreach (string key in new [] {"TEMP", "TMP", "TMPDIR"}) start.EnvironmentVariables[key] = temp;
            start.EnvironmentVariables["NODE_COMPILE_CACHE"] = Path.Combine(temp, "node-cache");
            start.EnvironmentVariables.Remove("NODE_OPTIONS");
            start.EnvironmentVariables.Remove("DEEPL_AUTH_KEY");
            using (var child = Process.Start(start)) {
                var output = child.StandardOutput.ReadToEndAsync();
                var errors = child.StandardError.ReadToEndAsync();
                // Let a running builder finish its current publication before honouring Cancel.
                child.WaitForExit();
                string text = output.Result.Trim(), detail = errors.Result.Trim();
                Stop.ThrowIfCancellationRequested();
                if (args.StartsWith(Check + "check ") && child.ExitCode == 10) return false;
                if (child.ExitCode != 0 || (expected != null && text != expected)) {
                    if (detail.Length == 0) detail = text;
                    if (detail.Length > 900) detail = detail.Substring(0, 900);
                    throw new IOException("未能完成 " + args + "\n" + detail);
                }
                return true;
            }
        }

        void Fonts() {
            Step("检查 PDF 标准字体");
            if (Run(Check + "check fonts")) return;
            Fetch("pdfjs-dist-6.5.438.tgz", "https://registry.npmjs.org/pdfjs-dist/-/", null);
            Status("提取并校验 14 款标准字体和 2 份许可");
            Run(Check + "fonts");
        }

        void Dictionaries() {
            Step("检查 Open Dictionary 词典、词形和词汇家族索引");
            if (!Run(Check + "check open")) {
                Fetch("SHA256SUMS.txt", OpenUrl, "2ad836dce493452d0b73262491363c32ae07afe4ec8f624f65b4ec4613bb63c4");
                Fetch("distribution.jsonl.gz", OpenUrl, "69af69cdc685b5dce465613d1cc8fffb598eb46714f57cf73bd6606c2ceb7e43");
                Status("构建 Open Dictionary 词典、词形和词汇家族索引");
                Run(@"scripts\build-open-dictionary.mjs");
            }
            Step("检查 ECDICT 基础词库");
            if (!Run(Check + "check ecdict")) {
                Fetch("ecdict.csv", EcdictUrl, "d1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc",
                      BlobUrl + "0e527e22e0e0d22f012b0ed251a8dddd5891773b");
                Status("构建 ECDICT 基础词库");
                Run(@"scripts\build-dictionary.mjs tmp\pdf-vocab\sources\ecdict.csv", "769032 entries in 128 shards");
                Run(Check + "metadata");
            }
        }

        void Supplement() {
            Step("检查中文补译");
            if (Run(Check + "check delta")) return;
            Fetch("ECDICT-ChatGPT-delta-LICENSE.txt", Release,
                "25ea29c29e52ffe87577738847ea92aee23188835fdc08498d5f28fda0c41bb2", null, true);
            Fetch("ECDICT-ChatGPT-delta.json.gz", Release,
                "6439579e2d49d587f882b09a162334c1b1965f072fb750478b6e6db722c838d8", null, true);
            if (!File.Exists(Local(@"tmp\pdf-vocab\sources\stardict.csv"))) {
                Fetch("stardict.7z", EcdictUrl, "f370a0ecb58ada758d9dfe739db1667fd4ed87ed3055a4a7cb6c7054ecdf83d6",
                      BlobUrl + "825ea5d78c73c96d4df52571180801a428094de2");
            }
            Status("合并 5,029 条补译，首次处理可能需要几分钟");
            Run(@"scripts\complete-ecdict.mjs install-delta");
        }

        public void Install() {
            using (var mutex = new Mutex(false, @"Local\PDF-Vocab-Setup")) {
                try {
                    if (!mutex.WaitOne(0)) throw new IOException("另一个安装向导正在运行，请等待它结束。");
                } catch (AbandonedMutexException) { /* previous setup was interrupted */ }
                try {
                    if (!Environment.Is64BitOperatingSystem) throw new IOException("需要 64 位 Windows。");
                    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                    position = 0;
                    steps = 3 + (fonts ? 1 : 0) + (basic ? 2 : 0) + (extra ? 1 : 0);
                    Step("准备程序文件");
                    PlaceApp();
                    Step("检查 Node.js 运行环境");
                    node = Runtime();
                    Run("--check server.mjs");
                    if (fonts) Fonts();
                    if (basic) Dictionaries();
                    if (extra) Supplement();
                    Step("校验安装结果");
                    foreach (string kind in new [] {fonts ? "fonts":null, basic ? "open":null,
                        basic ? "ecdict":null, extra ? "delta":null}) {
                        if (kind != null && !Run(Check + "check " + kind))
                            throw new InvalidDataException("安装后校验失败，请重试。 (" + kind + ")");
                    }
                    Progress(100, "安装完成");
                } finally { mutex.ReleaseMutex(); }
            }
        }
    }
}
