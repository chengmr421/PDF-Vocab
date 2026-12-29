# PDF 生词本

在 Windows 浏览器里读英文 PDF，双击查词，连同原句一起收藏。支持从文件夹选读、全文搜索、回到原文、按书籍和章节筛选、生词高亮和智能复习。装好词库后可以离线使用，无需注册、API 密钥或 npm。

## Windows 一键安装

**[查看稳定版下载](https://github.com/chengmr421/PDF-Vocab/releases/latest)**　·　**[下载 main 源码 ZIP](https://github.com/chengmr421/PDF-Vocab/archive/refs/heads/main.zip)**

1. **打开安装向导。** 如果发布页有 `PDF-Vocab-Setup.exe`，直接双击即可。下载源码 ZIP 时，请先全部解压到可写目录，再双击 **`install.cmd`**。v1.1.0 及更早的稳定包不含向导，可用[手动安装](#windows-启动)。`main` 可能包含尚未发布的改动。
2. **点击「一键安装」。** 默认准备两套离线词典、5,029 条中文补译、PDF 标准字体和桌面快捷方式。只想阅读和手动收藏，可以取消词典和字体选项。
3. **点击「立即启动」。** 保留服务窗口，在浏览器中双击示例正文的 **forest** 验证查词。下次从桌面快捷方式或安装目录的 **`start.cmd`** 打开。关闭服务窗口即可退出。

适用于 64 位 Windows 10 / 11，建议使用新版 Edge 或 Chrome。向导使用系统的 .NET Framework 4.8 和 `tar.exe`。独立 EXE 默认安装到 `%LOCALAPPDATA%\PDF-Vocab`，也可以选空文件夹。源码版直接安装到当前解压目录。无需管理员权限。

<details>
<summary>下载内容、重试、清理与卸载</summary>

- 默认资源约 227 MB，建议预留 2 GB 用于本机构建。向导优先使用已有 Node.js，阅读和基础词典需要 22 或更高版本，补译需要 24 或更高版本。不满足时会另从 [Node.js 官方发行目录](https://nodejs.org/download/release/v24.24.0/) 下载 x64 或 ARM64 便携包，核对 SHA-256，只提取运行程序和许可到 `runtime/`，不修改系统 PATH。
- Open Dictionary、ECDICT、PDF.js 字体和许可均从上游获取。向导使用与本版兼容的 [v1.1.0 公开增量](https://github.com/chengmr421/PDF-Vocab/releases/tag/v1.1.0)，校验后在本机合并。不会向翻译服务发送内容。双语例句和分地区音标可按[扩展资料说明](#双语例句和英美音标)另装。
- 下载失败时先检查网络，点击「返回设置」重试。也可以按下文把上游原件放进 `tmp/pdf-vocab/sources/`，补译增量及配套许可放在 `start.cmd` 旁，再运行 `install.cmd`。若提示校验不符，请移走提示的文件再重试。取消安装时，已启动的词库构建会先安全结束。
- 再次运行向导会复用校验通过的资源。取消勾选不会删除已有词库。安装成功并关闭程序后，可删除 `tmp/pdf-vocab/` 节省空间。请保留 `runtime/`、`public/` 和其他程序文件。
- 更新时先关闭旧服务，将新版装到空文件夹。重新使用原浏览器、原用户配置和 [同一个本机地址](http://localhost:8765/)。若桌面已有同名快捷方式，向导会保留旧目标，请用新目录的 `start.cmd` 启动。
- 卸载时先关闭服务，备份自行放入的文件，然后删除程序目录和对应的快捷方式。生词、阅读进度和书签保存在原浏览器的站点数据中。不要清理这些站点数据。

</details>

**词库方面，Release 只提供 [ChatGPT 补译增量](#安装-chatgpt-补译增量)。** 词库来源和许可见[资源与许可](THIRD_PARTY.md)。原创应用代码采用 [MIT](LICENSE)，示例文章、插画及图标见 [CC0 1.0 声明](public/assets/NOTICE.md)，补译新增部分采用 MIT。

<details>
<summary>复制给 AI 的安装与验证指令</summary>

```text
请帮我在 Windows 上安装、启动并验证「PDF 生词本」。先检查我提供的项目目录或 ZIP。如果我给了 GitHub 仓库链接，请下载 Releases 的程序包，或下载仓库源码。如果我还没提供文件或链接，请向我要其中一个。保留原目录结构，解压到我有写权限的目录，确认根目录有 start.cmd、server.mjs，public/vendor/pdfjs/ 中有 PDF.js 运行资源。如果已解压，直接用现有目录。

如果有 install.cmd，先运行它，用安装向导完成推荐安装，然后跳到启动验证。已有便携版时，可用 .\runtime\node.exe 运行命令。仅在没有向导或需要手动安装时，运行 node -v 检查 Node.js 版本。日常使用需要 22 或更高版本，安装 ChatGPT 补译增量建议直接用 Node.js 24。如果缺失或版本太旧，请使用 https://nodejs.org/ 的官方安装包。需要我批准安装或操作系统弹窗时，请告诉我需要完成的具体一步，然后继续验证。日常使用直接运行 start.cmd，不需要 npm install、DeepL 密钥。

检查 public/dictionary/open/meta.json 和 public/dictionary/meta.json。若基础词库尚未安装，按本文件「从上游安装离线词库」章节从 Open Dictionary 和 ECDICT 的官方地址取得原始数据、核对 SHA-256 并在本机生成离线分片。Open Dictionary 用 .\scripts\build-open-dictionary.cmd --download，ECDICT 下载指定快照的 ecdict.csv 到 tmp\pdf-vocab\sources\，再执行该章节的 PowerShell 命令。安装阶段需要联网，生成分片后可断网查词。已有可用词库时直接复用。

两套基础词库装好后，如有同版本 Release 附件 ECDICT-ChatGPT-delta.json.gz，请下载到 start.cmd 所在目录，对照 SHA256SUMS.txt 校验，按「安装 ChatGPT 补译增量」使用 Node.js 24 执行 node .\scripts\complete-ecdict.mjs install-delta。脚本从 ECDICT 官方下载或复用 stardict.7z，在本机合并，无需在线翻译。若附件缺失，继续验证基础查词并说明此次未安装补译。安装成功后断网查 viable、deplored 和 abacate，核对词典来源、原形和中文短译。

检查 public/vendor/pdfjs/standard_fonts/。缺少标准字体时，按本文件「从上游安装标准字体和扩展词库」章节从 PDF.js 官方包提取。用户需要双语例句或英美音标时，使用该章节的上游链接在本机构建。已有资源时直接复用。

从项目根目录运行 .\start.cmd，保持服务窗口开启，在 Edge 或 Chrome 中访问 http://localhost:8765/。先打开示例 PDF，双击正文中的 forest 查看中文释义。如果有浏览器操作能力，请在独立测试配置中收藏一条、刷新核对仍在、打开「全部生词」并确认能导出 CSV。如果不能控制浏览器，请至少验证本机服务和词库文件可访问，再告诉我怎样用这几个按钮检查。随后告诉我怎样打开自己的 PDF、划词收藏和导出。

如果我已有旧版数据，沿用原浏览器、原用户配置和同一网址。请保留现有的 PDF、浏览器站点数据、生词和自定义词库。安装和验证阶段只用示例 PDF，保持在线翻译关闭。完成后给出安装路径、启动命令、本机网址、关闭方法和实际验证结果。确实需要我操作时，再指出卡住的位置和下一步。
```

</details>

## Windows 启动

以下步骤供手动安装或排查问题时使用。已用向导安装的用户可直接双击 `start.cmd`。

1. 将整个压缩包解压到可写文件夹。如果已在项目目录中，可直接使用现有文件。
2. 确认电脑已安装 Node.js。建议使用 [Node.js](https://nodejs.org/) 22 或更高版本及新版 Edge 或 Chrome。可在终端输入 `node -v` 检查。压缩包未附 Node.js 安装程序。
3. 按[从上游安装标准字体和扩展词库](#从上游安装标准字体和扩展词库)准备缺少的 PDF.js 标准字体。需要自动查词时，先按[从上游安装离线词库](#从上游安装离线词库)生成基础词库。然后双击根目录的 **`start.cmd`**。保持命令窗口开启，浏览器会打开 [http://localhost:8765/](http://localhost:8765/)。若浏览器未自动打开，手动访问同一个地址即可。
4. 安装词库后，可双击示例正文第一行的 **forest** 查看中文释义。也可手动输入释义再点击「加入生词本」。按 F5 刷新，记录仍在右侧。
5. 在启动的 CMD 窗口按 **Ctrl+C** 或点击右上角 **×**，本地服务退出。只关网页时，服务继续运行。

如需自行选择浏览器，在项目根目录打开 PowerShell，运行 `.\start.cmd --no-open`，再用选定的浏览器打开上述地址。服务仅监听本机回环地址。不要直接双击 `public/index.html`。如果端口被占用，先检查本应用是否已运行，或关闭占用端口的程序。

### 从旧版更新

先关闭旧服务，再解压新版并启动。升级后请重启本地服务、刷新原浏览器标签页，并用原浏览器的同一用户配置访问相同的 `http://localhost:8765/`。原有生词、复习进度、两列自定义词库和阅读数据会继续显示。无需重新导入，也不要清理浏览器站点数据。若曾配置在线翻译，可自行保留原来的本机密钥文件。

此前已保存的 PDF 副本、文件关联、阅读位置、缩放和书签会继续使用。更新内置词库不会重写已收藏的释义和原句。

## 从上游安装离线词库

公开版从原作者地址获取数据。首次下载需要联网，生成分片后可断网使用。先关闭本地服务，在 `start.cmd` 所在目录打开 PowerShell。两套基础词库可各自安装，按下列步骤安装两套可获得完整的基础查词覆盖。

### 安装 Open Dictionary v2.0

运行 `.\scripts\build-open-dictionary.cmd --download`。脚本会从 v2.0 官方发布页下载 `distribution.jsonl.gz` 和 `SHA256SUMS.txt`，核对版本及哈希，在 `public/dictionary/open/` 生成词条和词形索引。也可从发布页手动下载这两个文件，放入 `tmp/pdf-vocab/sources/`，再运行同一命令并去掉 `--download`。[Open Dictionary v2.0 官方发布页](https://github.com/ahpxex/open-dictionary/releases/tag/v2.0)

### 安装 ECDICT 基础词库

下载固定版本的 `ecdict.csv`，文件名保留为 `ecdict.csv`，放在项目的 `tmp/pdf-vocab/sources/` 下。目录不存在时可先创建。下面的命令会校验文件、生成查词分片，并在首次构建时写入词库状态。[从 ECDICT 官方仓库下载 `ecdict.csv`](https://raw.githubusercontent.com/skywind3000/ECDICT/39cfb9672c0906b63569e0453c2e6abfb9ab182a/ecdict.csv)

```powershell
$csv = '.\tmp\pdf-vocab\sources\ecdict.csv'
$expected = 'd1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc'
if (-not (Test-Path -LiteralPath $csv -PathType Leaf)) {
    throw '请先将官方 ecdict.csv 放到 tmp/pdf-vocab/sources/。'
}
if ((Get-FileHash -LiteralPath $csv -Algorithm SHA256).Hash -ne $expected) {
    throw 'ECDICT SHA-256 不符，请重新下载指定版本。'
}
$buildOutput = node .\scripts\build-dictionary.mjs $csv
if ($LASTEXITCODE -ne 0 -or ($buildOutput -join "`n") -notmatch '^(?<entries>\d+) entries in 128 shards$') {
    throw 'ECDICT 基础词库构建失败。'
}
$entryCount = [int]$Matches.entries
$metadata = '.\public\dictionary\meta.json'
if (-not (Test-Path -LiteralPath $metadata)) {
    @{ source = 'ECDICT'; count = $entryCount } | ConvertTo-Json -Compress |
        Set-Content -LiteralPath $metadata -Encoding ASCII
}
$buildOutput
```

完成后启动程序，打开「词典管理」确认两套词库的状态。可在示例 PDF 中划词验证 Open Dictionary，也可在查询框查 `bioluminescence` 验证 ECDICT 回退。基础安装提供上游原有释义。需要补译时继续下面的步骤。

## 安装 ChatGPT 补译增量

先装好上面的两套基础词库。ECDICT 的 `ecdict.csv` 用于基础查词，另一个文件 `stardict.7z` 是官方完整版，供脚本在本机合并补译时使用。只用基础查词可以跳过本节。

1. 在本项目同版本的 GitHub Release 下载 **`ECDICT-ChatGPT-delta.json.gz`** 和 `SHA256SUMS.txt`，放到与 `start.cmd` 同级的目录。增量文件无需解压。下载仓库源码时也需单独取得此附件。
2. 关闭本地服务，在项目根目录打开 PowerShell，使用 Node.js 24 和 Windows 自带的 `tar.exe`。运行下列命令核对附件并合并。

```powershell
$file = 'ECDICT-ChatGPT-delta.json.gz'
$hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256 -ErrorAction Stop).Hash
if (-not (Select-String -LiteralPath '.\SHA256SUMS.txt' -Pattern "^$hash\s+\*?ECDICT-ChatGPT-delta\.json\.gz$" -Quiet -ErrorAction Stop)) {
    throw '增量校验失败，请重新下载同一版本的附件。'
}
node .\scripts\complete-ecdict.mjs install-delta
```

脚本会从 [ECDICT 官方固定版本](https://github.com/skywind3000/ECDICT/blob/39cfb9672c0906b63569e0453c2e6abfb9ab182a/stardict.7z) 下载并校验原库。手动下载时，将 `stardict.7z` 放入 `tmp/pdf-vocab/sources/` 再运行命令。已有对应的 `stardict.csv` 也可直接复用。扫描进度单独保存在 `tmp/pdf-vocab/ecdict-install/`，中断后可重跑同一命令。脚本不会改写原始 CSV 或浏览器收藏，无需 API 密钥。

生成的 `public/dictionary/supplement/` 留在本机。重新启动程序并刷新页面后，可断网查 **viable**（优先用 Open Dictionary）、**deplored**（还原为 **deplore**，含「强烈反对、谴责」）、**abacate**（显示 ChatGPT 补译）、**adlayers**（还原为 **adlayer**，显示「吸附层」）和 **ponens**（保留原词，显示逻辑学用法）。若遇到补译分片读取失败，重跑同一条 `install-delta` 命令即可逐文件核验并修复缺失或损坏的分片。修复后重新查词即可重试。

## 从上游安装标准字体和扩展词库

公开程序包通过上游链接提供 PDF.js 标准字体、双语例句和英美 IPA。下载并在本机安装后可离线使用。PDF 的可选文字、查词短译和已有收藏由程序及已安装的基础词库提供。额外例句和分地区音标可按需安装。未安装时，查词卡可能提示「扩展音标暂时不可用」，不影响基础释义、补译和收藏。

### PDF.js 标准字体

将 `pdfjs-dist-6.5.438.tgz` 放入项目的 `tmp/pdf-vocab/sources/`。在 `start.cmd` 所在目录打开 PowerShell，运行下面的命令，将原包内的 `standard_fonts/` 和随附许可提取到 `public/vendor/pdfjs/standard_fonts/`。[PDF.js 官方发行包](https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz) · [版本发布页](https://github.com/mozilla/pdf.js/releases/tag/v6.5.438)

```powershell
tar.exe -xf .\tmp\pdf-vocab\sources\pdfjs-dist-6.5.438.tgz `
    -C .\public\vendor\pdfjs --strip-components 1 package/standard_fonts
if ($LASTEXITCODE -ne 0) { throw 'PDF.js 标准字体提取失败。' }
```

### 双语例句和英美音标

需要扩展资料时，将以下文件放到 `tmp/pdf-vocab/sources/`。IPA 的固定快照与本地构建脚本配套，使用条件见[资源与许可](THIRD_PARTY.md)。

| 放在本机的文件 | 上游下载 |
| --- | --- |
| `en_GB.txt` | 从 [ipa-dict 下载 `en_UK.txt`](https://raw.githubusercontent.com/open-dict-data/ipa-dict/972cd67dd5f96bc5660e28070cde26e3928abcd7/data/en_UK.txt)，保存为 `en_GB.txt`。 |
| `en_US.txt` | 从 [ipa-dict 下载 `en_US.txt`](https://raw.githubusercontent.com/open-dict-data/ipa-dict/972cd67dd5f96bc5660e28070cde26e3928abcd7/data/en_US.txt)。 |
| `cmn.txt` | 解压 [ManyThings 的 Tatoeba 英汉句对 `cmn-eng.zip`](https://www.manythings.org/anki/cmn-eng.zip)，保留原文件的逐句署名。 |
| `opencc/package/` | 将 [opencc-js 1.4.2](https://registry.npmjs.org/opencc-js/-/opencc-js-1.4.2.tgz) 解压到 `opencc/`，保留包内的 `package/`。 |

保留基础安装的 `ecdict.csv`，先关闭本地服务，再从项目根目录执行 `node .\scripts\prepare-examples.cjs` 和 `python -B .\scripts\build-details.py`。Python 需要 3.10 或更新版本。脚本会生成 `public/dictionary/detail/` 和 `public/dictionary/ipa/`，重新启动程序即可使用。

## 自动续读与最近阅读

点击「打开 PDF」或把文件拖入阅读区。关闭前无需手动保存。刷新网页或重启本地服务和浏览器后，应用将尝试打开上次阅读的 PDF，并恢复页码、页内上下位置、横向位置和缩放方式。选择「适合宽度」等自适应方式时，比例会按新窗口尺寸重新计算。

- **从文件夹选读**。点击顶栏「打开文件夹」（窄窗口显示文件夹图标），选择本机文件夹。列表会包含子文件夹里的 PDF，可按文件名或子文件夹名搜索。点击文件即可阅读，只有一条搜索结果时也可以按回车打开。支持文件夹拖放的浏览器还可以直接把文件夹拖入阅读区。
- **在同一文件夹里换书**。再次点击文件夹按钮即可返回列表。点击刷新图标可更新列表，若没有刷新图标，可用「更换文件夹」重新选择目录。文件夹列表只保留在当前页面，刷新网页后需重新选择。浏览列表不会上传文件，只有实际打开的文档才会加入最近阅读，并按下方设置保存。
- **默认在浏览器保存副本**。每份成功打开的 PDF 保留一份本机快照。刷新和重启时直接读副本，原文件移动或删除后仍可阅读。原文件之后有更新时，请再次打开更新后的文件。副本会占用当前浏览器的站点存储空间，不会传给本地服务，也不会写入项目或临时目录。
- **只关联原文件**。如果不希望保留副本，请在打开文件前取消勾选「在浏览器保存副本」。窄窗口下可以在「最近阅读」里调整。支持文件关联的 Chrome 和 Edge 可保存只读文件句柄。如果授权过期，点击「允许读取并继续」并在浏览器中确认。若浏览器无法提供文件关联，界面会标为「仅记位置」。此时或原文件被移动后，需重新选择文件以恢复进度。
- **切换和移除**。点击「最近阅读」选择文件。垃圾桶按钮在确认后会移除这份文档在当前浏览器里的副本或关联、进度和个人书签。不会删除磁盘原件或生词。切换保存方式只影响之后打开的文件。重新选择同一份文件可更新其保存方式。
- 在其他标签页仍打开的已移除文档可以继续阅读和使用 PDF 目录，但这些页面不再保存进度和个人书签。重新打开同一文件会建立新的阅读记录。
- **文件识别**。根据 PDF 完整内容的 SHA-256 摘要关联进度和书签。同名但内容不同的文档各自独立，内容完全相同的文件即使改名也会沿用同一份记录。修改 PDF 内容后将按新文档处理。加密 PDF 每次打开仍需输入密码，程序不会记住密码。
- **存储限制**。保存期间会显示「保存中…」。大型文档请等它变为「浏览器副本」或「关联原文件」后再关闭页面。浏览器存储被禁用或空间不足时会有提示，文档仍可在当次阅读。浏览器副本不能用作原文件的长期备份。

## 按书签定位

在阅读工具栏点击「目录与书签」，每次打开都会先显示「PDF 目录」。窄屏下这个按钮显示为列表图标。

- **我的书签**。滚动到要记住的位置，输入名称并点击「添加书签」或按回车。留空时按页内位置命名。同一页可标记多处。点击书签会恢复当时的位置和缩放。可用铅笔重命名，也可以单独删除。个人书签保存在浏览器中，不会修改原 PDF。
- **PDF 目录**。读取 PDF 自带的章节书签，可展开、折叠和搜索。右侧显示与阅读工具栏一致的页码。点击标题或页码可跳转到对应页或段落，保留当前缩放比例。没有文档内目标的目录项不标页码。没有内置书签时仍可添加个人书签。目录中的外部链接不执行。
- 在「使用帮助」里点击「打开示例 PDF」，可直接试用六个内置目录项。切换到示例后，之前的 PDF 仍能从「最近阅读」打开。

## 全文搜索和原文跳转

- 在阅读区按 **Ctrl+F** 或点击阅读工具栏的放大镜，输入单词或短语。刚划完词时按 **Ctrl+F** 可直接查找选文。默认忽略大小写、匹配完整英文单词。取消「全词匹配」后，搜索 `forest` 也会找到 `forests`。
- 点击匹配计数可展开结果列表，查看页码和上下文。点击任一结果可定位该处。搜索框内按 **Enter** 跳到下一处，**Shift+Enter** 回到上一处，首尾可循环。按 **Esc** 先收起列表，再关闭搜索。
- 搜索按页读取整本 PDF 的文字层，包括还没翻到的页。读取期间会显示进度，可以先查看已有结果。搜索只在当前浏览器中进行，换书时清除文字缓存。扫描页需要先做 OCR，跨页短语无法作为一次匹配。
- 点击侧栏或「全部生词」中的来源即可打开对应的 PDF。窄屏时链接在单词下方。已有阅读页可用时直接在那里定位，否则会打开新的阅读页。**蓝色标出原句，橙色标出所选文字**。按 **Esc** 清除定位。关闭「生词高亮」不影响原文跳转或搜索。
- 新划词收藏会保留文档标识、页码和文字位置。同页有重复原句、收藏时保存了单词原形、后来修改了例句或文件改名，仍可回到原位置。手动改动来源文件或页码会清除原有文字位置。旧收藏会尝试匹配原句或唯一的原词，无法确定时只跳到来源页。
- 找不到副本或读取权限过期时，按提示重新授权或选择原文件。带文档标识的记录会核对文件内容。仅有文件名的旧记录遇到多本同名 PDF 时，需要自行选择对应版本。

## 按书籍和章节筛选

在阅读侧栏、「全部生词」或「智能复习」中先选书籍，再选章节。选择上级章节会包含所有子章节。生词列表可同时按单词或释义搜索。选择「全部书籍」可取消书籍和章节筛选，导出 CSV 仍包含完整生词本。

划词时按 PDF 内置目录和所选文字的位置填写章节，可在卡片底部修改。无目录的 PDF 也可以手动填写章节。对于有文档标识但缺少章节字段的旧记录，选书时会尝试根据当前文档或浏览器副本的目录和页码分组，不改写收藏。遇到同页多个章节、没有可用目录等情况，可按未分章的页码筛选，或编辑生词补充章节。

## 阅读和收藏

- 用鼠标滚轮或触控板上下滚动即可连续阅读。工具栏页码随滚动更新。可用箭头按钮或键盘 ← / → 定位相邻页，输入页码后按回车可直接跳转。长文档优先渲染可见页和相邻页，支持横竖页混排。用 − / + 缩放，点击百分比可选适合宽度、整页或固定比例。按 Esc 退出专注阅读。
- 双击单词或拖选短语，点击词典候选项就能填入释义。可以改词、改释义、补充原句，也可以手填未收录的内容。卡片中的查询按钮可重新查询。两页同时可见时，以选中文字所在的页面为准。跨页选区取起始页码，原句栏先填选中文字。单页原句依照文字层和英文句界提取，分栏、缩写、跨页、特殊断行或不准确的 PDF 文本层可能需要手动校正。
- **划词默认选中「收藏全部释义」**。有多个义项时，自动填入当前词条的全部中文短译，每种词性一行，译法之间用逗号分隔。自定义译文优先，折叠的生僻义也会收录。同一词性下按常用程度分组并去重，只有解释的义项会略过。点击任一义项可改选单条，或点击已选中的「收藏全部释义」切换到推荐义项。也可手动编辑，临时全选后再点一次会还原此前的编辑内容。
- 划词后按 **↑ / ↓** 循环切换义项，按 **1–9** 选择按显示顺序排列的前九个可选义项，**0** 恢复全部短译。折叠的生僻义会在选中时自动展开。在文本框里输入时，方向键和数字保留正常用途。
- 核对后点击「加入生词本」或按 **Ctrl+Enter** 收藏，按 **Esc** 取消。释义中不附详细解释、例句和用法说明。手动添加时仍推荐单条，编辑已有生词时保留原来的释义和原句，点击「保存修改」或按 **Ctrl+Enter** 更新。
- 如果其他标签页已修改或删除同一条生词，保存时会保留当前草稿并提示冲突。可以选择「转为新增，保留草稿」，核对后再点「加入生词本」。原记录仍在时，也可选「放弃草稿，载入最新版本」后继续编辑。
- 调整窗口大小会保留正在填写的卡片。改查其他词时，先前词典选项和翻译请求会清除，手写内容会保留。关闭卡片会丢弃未保存的草稿。
- 没有可选文字的页面会照常显示并提示 OCR。应用不内置 OCR，可先用其他工具为扫描 PDF 添加可搜索文字层，或点击「手动添加」自行录入。手动添加时可修改来源信息。
- 点击右上角的「隐藏生词本」可让 PDF 阅读区占满窗口宽度，仍可划词查词和收藏。点击同一位置的「显示生词本」即可恢复侧栏。浏览器会记住这个选择。窄窗口下点顶栏的书签图标打开生词本，点「×」或按 Esc 收起，不会改变宽窗口的设置。
- 在右侧搜索英文或中文。点击已收藏的单词或铅笔图标可以查看词典详情并编辑，垃圾桶图标用于删除。点击来源可[跳转到原文](#全文搜索和原文跳转)。

## 阅读时自动高亮

阅读工具栏上的荧光笔按钮可以一键开关「生词高亮」。默认开启，适用于带文字层的 PDF。所有文档共用同一本生词本。新增、修改、删除收藏或在另一页完成复习时，高亮会同步更新。原 PDF 文件不会改变。

- **黄色表示学习中**，包括未复习的新词。**橙色表示需巩固**，对应最近一次的「不认识」或「模糊」。**绿色表示已掌握**，对应「熟练」或选「认识」后复习间隔达到 7 天及以上。
- 点击荧光笔旁的下拉箭头，可单独隐藏已掌握的单词，或关闭词典变形匹配。浏览器会记住这几项选择。
- 按完整单词或短语匹配，忽略大小写，重叠时优先显示较长短语。新版划词收藏会保留选中的词形。安装 Open Dictionary 后还可匹配词库中的变形，例如收藏 **child** 后会标出 **children**。变形匹配不判断上下文，遇到 **leaves** 等多义词形仍需结合原句核对。
- 只处理当前阅读位置附近已渲染的页面。扫描件、跨页短语或文字层顺序异常的 PDF 可能无法匹配。请使用新版 Chrome 或 Edge。

## 智能复习

从阅读页侧栏底部打开「今日复习」，或在「全部生词」页点击「智能复习」。待复习数包括已到期的记录和未复习的新词。旧收藏直接可用，无需重新导入。更新后请重启本地服务并刷新已打开的标签页。

1. 选择「今日待复习」或「自由练习」。前者优先安排到期最早的词，再按最近收藏顺序加入新词。后者随机抽取已选范围内的词，评分仅用于本轮小结，不改变复习时间和高亮颜色。
2. 可按来源 PDF 和章节筛选。带文档标识的记录按书籍内容分组，仅有文件名的旧记录按文件名分组。手动添加且未填写文件名的记录归到「无来源」。默认每轮 20 条，可改为 10 条、50 条或全部。
3. 「英译中」和「中译英」先回想再显示答案。「拼写测试」根据中文释义输入英文。「原句填空」按收藏时的原句拼写，可查看中文提示。比如收藏的是 **excuse**，原句用了 **excused**，填空就写 **excused**。有多个空时填第一处。原句缺失或无法定位时改为拼写题。按回车核对输入，忽略大小写和多余空格。
4. 对照答案后点击评分按钮，或按数字键 **1–4**。每题评分立即保存在当前浏览器。可以随时退出，未评分的词仍留在计划中。点击「全部生词」里的单词，可查看复习次数和下次复习时间。

| 快捷键 | 自评 | 首次安排 | 后续安排 |
| --- | --- | --- | --- |
| 1 | 不认识 | 10 分钟后 | 10 分钟后重试，重置长间隔 |
| 2 | 模糊 | 明天 | 上次间隔的 60%，向上取整，至少 1 天 |
| 3 | 认识 | 2 天后 | 上次间隔的 2.2 倍，四舍五入，至少 2 天 |
| 4 | 熟练 | 4 天后 | 上次间隔的 3 倍，至少 4 天 |

按天安排的复习以本地日期为准，目标日零点到期，距上次评分至少 1 小时，最长间隔为 365 天。按钮会预告下次间隔。修改释义、原句或来源会保留复习进度，改成其他单词会重新开始。同一单词的多条收藏各自安排复习。

## 在独立页面复习生词

点击阅读页右侧生词本底部的「全部生词」，在新标签页查看所有单词、短语和收藏时确认的释义。也可在服务运行时直接打开 [全部生词](http://localhost:8765/vocab.html)。窄窗口下先点顶栏的书签图标打开侧栏。

- 阅读页侧栏和「全部生词」都会在单词下方显示词库收录的音标。若词库未区分英美读音，则只显示「音标」。只有拼读提示或缺少音标时，会查找本机已安装的补充音标资料。没有可用音标时留空。已有收藏在滚动到相应行时按需读取，无需重新收藏。
- 点击单词或短语，可查看本地词典的全部义项和来源。与收藏内容相同的义项会标为「已收藏」，手写或修改过的释义会另外列出。点击右上角的关闭按钮或按 Esc 返回当前列表，隐藏中文释义的设置保持不变。查看详情不会改写收藏，也不会调用翻译服务。
- 列表默认按最近添加排序，也可按最早添加或字母顺序排列。大词表仅渲染当前查看位置附近的行。请用页面内的搜索框查找全部记录中的英文或中文，浏览器自带的查找只能匹配已显示的内容。较宽的窗口会同时显示来源文件及页码。
- 点击「隐藏中文释义」即可开始自测。点击某行的「查看释义」只会显示这一条，点击答案旁的眼睛图标可再次收起。「显示中文释义」会显示所有答案。
- 当前浏览器会记住整体显示偏好。单独查看的答案在刷新后会重新隐藏。这个偏好只影响独立页面，阅读页的查词和收藏功能照常可用。
- 两页共用同一份生词记录。阅读页的新增、编辑和删除会同步到复习页。点击「返回阅读」可回到原来的 PDF 标签页，原标签页已关闭时会打开阅读首页。
- 即使隐藏了释义或正在搜索，「导出 CSV」也会导出全部记录和完整释义。

## 离线查词

划词后优先显示**自定义释义**。内置词库先按原词和词形索引查 **Open Dictionary v2.0**。如果索引未收录这个变形，且 **ECDICT** 明确标出原形和变形关系，会再用该原形查 Open Dictionary。有适用普通义项时优先使用 Open Dictionary。Open Dictionary 只有专名时，仍可查询 ECDICT 中的同形普通义项。回退到 **ECDICT** 时，卡片合并已有中文和新增短译，并标注补译来源。没有收录的内容可以手填。

- **查变形**。索引覆盖 94,770 种不同的词形，包括复数、第三人称单数、过去式、现在分词、过去分词、比较级和最高级。划选 **excused** 时，查询框保留所选拼写，释义上方单独显示「原形 **excuse**」和词形变化。点击「加入生词本（excuse）」后，生词本和 CSV 都保存 **excuse**，列表显示原形的音标。PDF 原句中的 **excused** 保持不变。
- **切换词条**。新查询优先匹配常用原形。一个词形可能对应多个词条，程序不会根据上下文自动判定义项。比如 **leaves** 可以选择 **leaf** 或 **leave**，也可点击「原词」保留独立用法。请按原句核对保存按钮上的单词。全选只合并当前词条的短译和对应的自定义译文。没有识别出原形时按输入的拼写保存。已有记录不会批量改名。

- Open Dictionary v2.0 含 84,212 个词条、241,427 个义项和 241,974 组双语例句。卡片保留词性分组和组内顺序。核心、常用义项默认展开，点击「生僻义」可查看其余义项。只有生僻义的词会直接展开。
- 可用上方词性按钮跳到各组。英文小写词如 **forest** 同时有专名和普通用法时，先定位普通用法，仍可查看专有名词。词条的英美音标、其他读音、词形、用法、搭配、例句及近反义词按实际收录显示。未区分英美的音标单独标注。点击「收起例句」可同时浏览更多释义。
- 短释义下面是完整中文解释。「用法与搭配」和双语例句均在对应义项下。「用法总览」和近反义词属于相应词性分组。手动点选单条时也只填入词性和中文短译，例如 `adj 可行的`。没有短译时可以手填。查词卡和「全部生词」的词条详情保留完整解释。选择释义不会改写「PDF 原句」。
- ECDICT 的基础词库含 769,032 个英汉词条，部分附带音标、词性、例句和词形。基于上游大库的中文补充独立存放，划词时按需加载。借用原形例句时会标出原形。
- 重新打开旧收藏时，卡片会查询当前词库并保留已保存的释义和原句。只有主动编辑并点击「保存修改」才会更新记录。自定义词库导入、查词、取消编辑或更新程序都不会批量修改生词。

| 本机生成的运行词库 | 原词库 | 本项目处理 |
| --- | --- | --- |
| `public/dictionary/open/` | [Open Dictionary v2.0](https://github.com/ahpxex/open-dictionary/releases/tag/v2.0)，源自 English Wiktionary | 保留查词所需字段、压缩分片并添加词形反查索引。数据继续采用 CC BY-SA 4.0。 |
| `public/dictionary/` 下的基础分片 | [ECDICT 的 `ecdict.csv`](https://github.com/skywind3000/ECDICT/tree/39cfb9672c0906b63569e0453c2e6abfb9ab182a) | 筛选有中文释义的记录、规范化词键并分片。遵循随附的 MIT 许可。 |
| ECDICT 中文补充库 | [ECDICT 官方完整版 `stardict.7z`](https://github.com/skywind3000/ECDICT/blob/39cfb9672c0906b63569e0453c2e6abfb9ab182a/stardict.7z) 中的 `stardict.csv` | 扫描全表并排除 Open Dictionary 已覆盖的普通义项。依据英文原义补齐缺失的简体中文短译，可靠的屈折变形共用原形补译。 |

例如，**viable** 使用 Open Dictionary 的释义。在装有项目中文补充库的本地环境，**deplore** 卡片可查看「深感遗憾、痛惜」和「强烈反对、谴责」等义项。划选 **deplored** 时会显示原形 **deplore**，收藏也按原形保存。

基础分片可按[从上游安装离线词库](#从上游安装离线词库)在本机生成。当前中文补充库收录 **5,030 个新增义项**，其中 **5,029 个**由 ChatGPT 根据 ECDICT 英文义项、缩写全称、词形关系及其他核对资料整理，**1 个**经原义核对。上游原有的中文释义仍可查询。补译覆盖的标签和外文残片不再单列为释义。待复核项留在本地清单。其余扩展资料见[从上游安装标准字体和扩展词库](#从上游安装标准字体和扩展词库)。

此前为 **173 个原本查不到释义的词形**补了 215 条短译。166 个词形按原形查询，另外 7 个单列词头，避免把独立用法还原成错误或过窄的含义。标有「原库误形」「疑似脱字」的条目用于识别原文，请按说明核对拼写。

另有 **303 个词形**原先只能查到标签、外文或零碎字符。此次为对应的 **300 个词头**补入 **321 条中文释义**。例如，`trapanned` 和 `trapanning` 共用 `trapan` 的释义。部分学名和专名保留原库拼写以便查找，常用拼写或异名附在释义中。

[补译增量](#安装-chatgpt-补译增量)只含 ChatGPT 短译、定位义项所需的编号和标记、跳转修正以及来源与许可信息。「原义核对」的 1 个义项由本地脚本生成。原库、合并后的全量 CSV 和运行分片均不随项目发布。[资源与许可](THIRD_PARTY.md)

### 实测词条 obsession

名词，英 /əbˈsɛʃən/，美 /əbˈsɛʃən/，复数 **obsessions**。下表列出查词卡的短释义和全部双语例句。卡片还会显示各义项的完整解释及用法。此条没有明确收录近义词或反义词。

| 义项 | 短释义 | 英文例句 | 例句翻译 |
| --- | --- | --- | --- |
| 1 · 核心 | 执着状态 | His obsession with fitness began to affect his work. | 他对健身的执着开始影响工作。 |
| 1 · 核心 | 执着状态 | The search for perfection became an obsession. | 追求完美变成了一种挥之不去的执着。 |
| 2 · 核心 | 挥之不去的念头 | For years, the fear of failure was an obsession that he could not escape. | 多年来，对失败的恐惧一直是他无法摆脱的执念。 |
| 2 · 核心 | 挥之不去的念头 | Checking the door repeatedly became an obsession. | 反复检查门锁变成了一个挥之不去的念头。 |
| 3 · 常用 | 令人沉迷的事物 | Cooking has become her latest obsession. | 做饭成了她最近痴迷的事情。 |
| 4 · 生僻 | 邪灵的外在影响 | 未收录 | — |

以上词典摘录来自 ahpxex 的 [Open Dictionary v2.0](https://github.com/ahpxex/open-dictionary/releases/tag/v2.0)，源自 English Wiktionary 贡献者，经 Wiktextract 提取并由上游扩写。摘录按义项排版，采用 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 许可。见[完整署名](scripts/open-dictionary/NOTICE.txt)。

## 数据与导出

私人收藏、导出留在本机；若公开分享含词典受保护内容的 CSV 或例句，需按相应来源保留署名和许可。详见 THIRD_PARTY.md。

| 内容 | 存放位置与清理方式 |
| --- | --- |
| 生词、复习进度和导入的词库 | 当前浏览器、当前用户配置、`http://localhost:8765` 站点的 IndexedDB。数据库为 `pdf-vocab`，包含 `words` 和 `entries` 两个对象存储。复习进度随生词一起保存，CSV 不含复习进度。 |
| PDF 副本或关联、个人书签 | 当前站点的 IndexedDB 数据库 `pdf-vocab-reading`，与生词本独立，可从「最近阅读」按文档移除。 |
| 上次打开的文档标识、阅读位置和保存偏好 | 当前站点的 `localStorage`，键以 `pdf-vocab:reading:` 开头。 |
| 内置词库和 PDF.js | `public/dictionary/` 和 `public/vendor/pdfjs/`，属于运行资源，请保留。 |
| 主动导出的 CSV | 使用浏览器正常的下载位置或保存对话框。 |
| 项目临时文件 | 项目根目录下的 `tmp/pdf-vocab/`，可整目录清理。 |

请一直使用同一浏览器、同一用户配置和同一网址。不同浏览器或用户配置之间不会共享记录。不要使用无痕窗口长期保存数据。清除该网站的数据、重置浏览器或删除浏览器配置可能丢失记录，请定期导出。

点击「导出 CSV」会下载全部记录，无论当前是否正在搜索、筛选或隐藏释义。五列依次为单词或短语、释义、原句、PDF 文件名、页码，不含复习进度和章节字段。采用带 BOM 的 UTF-8、英文逗号分隔和 CRLF 行尾。字段统一加双引号，字段内的双引号成对转义，并保留换行。对可能被表格软件识别为公式的字段会在开头加单引号。若本机 Excel 的区域设置使用其他分隔符，可在「数据 → 从文本/CSV」中选择 UTF-8 和逗号。

## 导入自定义英汉词典

进入「词典管理」，可下载模板或选择 UTF-8 编码的 CSV 文件。原有两列表头可以直接使用。

```csv
word,definition
canopy,林冠层
at first glance,乍一看
look up,"查阅, 查找"
```

如需补充更多资料，在前两列之后添加所需的可选列即可。

```csv
word,definition,uk,us,pos,example,translation,forms,synonyms,antonyms
canopy,林冠层,ˈkænəpi,ˈkænəpi,n,Light came through the canopy.,阳光穿过林冠层。,复数 canopies,,
```

`uk` 和 `us` 分别是英式和美式音标。`pos` 可写 `n`、`vt`、`adj` 等。`example` 和 `translation` 需成对填写。可重复同一单词添加多组例句。`forms` 可填带说明的词形列表。`synonyms` 和 `antonyms` 是可选的同义词和反义词，多项可用竖线 `|` 隔开。含英文逗号或换行的字段须用双引号包裹，其中的双引号写两次。

词库匹配会忽略英文大小写和多余空格。同一文件里同词的不同释义会一起保留。中文相同、词性不同的义项也会分别保留，例如 `n 记录` 和 `v 记录`。旧版导入时已合并的词性需用原始 CSV 重新导入才能恢复。再次导入同词时，新数据替换该词之前的自定义释义，其他自定义词、内置释义和已收藏记录均不受影响。校验失败时整份导入取消。词库导入格式与五列生词导出格式不同。

## 可选的 DeepL 在线翻译

默认关闭。仅需要翻译离线词库未收录的短语或句子时再配置。使用 DeepL 自己的 API 密钥，服务商可能有额度或费用限制。

1. 在 `start.cmd` 旁创建纯文本文件 `deepl.key`，仅写入一行 API 密钥并保存为 UTF-8。请在资源管理器里显示扩展名，避免误命名为 `deepl.key.txt`。也可使用服务端环境变量 `DEEPL_AUTH_KEY`，其优先级高于文件。
2. 重新启动服务，刷新页面。在「词典管理」中检查配置状态。密钥由本地 Node.js 服务读取，网页只收到是否已配置的状态。密钥文件是本机明文文件，请限制读取权限，不要放进 `public/`，也不要随项目分享。
3. 选中内容，主动点击「用 DeepL 翻译选文」。本地服务通过 HTTPS 向 DeepL 发送最初选中的文本，指定英文到简体中文。不会附带 PDF、文件名、页码、原句栏或生词本。每次最多 5,000 个字符。仅划词、查询、收藏或导出均不会触发在线请求。
4. 移除密钥文件和相关环境变量，再重启服务即可关闭。断网时仍可使用本地词典或手填。

## 临时文件

`start.cmd` 和本地服务会自动创建 `tmp/pdf-vocab/`。启动脚本对当前进程树设置 `TMP`、`TEMP`、`TMPDIR`、`XDG_CACHE_HOME` 和 `NODE_COMPILE_CACHE`。本地静态资源使用 `Cache-Control: no-store`。普通浏览器的持久配置、浏览历史和 IndexedDB 由浏览器管理。应用不会把用户的浏览器配置指向临时目录。

开发和测试使用同一个临时根目录，包含下载的构建输入、工具缓存、测试浏览器配置、日志、转换中间文件、截图和测试导出的 CSV。测试使用的临时浏览器与用户日常浏览器配置隔离。

**关闭应用、本地服务以及测试进程后，可以直接删除整个 `tmp/pdf-vocab/` 目录。下次启动会自动重新创建。** 这不会删除正常浏览器里的 PDF 副本、文件关联、阅读进度、个人书签、生词或自定义词库。请勿把想保留的个人文件放入这个目录。

## 版本更新日志

### main（尚未发布）

- 新增「打开文件夹」，支持拖入文件夹、搜索子目录中的 PDF、刷新列表和切换文档。已打开的 PDF 沿用原有的续读和书签设置。

### v1.1.0

- 新增 PDF 全文搜索，支持 Ctrl+F 带入选文、全词匹配、结果上下文、Enter / Shift+Enter 循环跳转及 Esc 关闭。
- 新增生词原文精准定位，跨标签页打开对应 PDF，以蓝色标出原句、橙色标出选文，并兼容旧收藏、同名文件和同页重复句。
- 新增阅读侧栏、全部生词和智能复习的书籍及章节筛选，支持父子章节、手填章节和旧记录只读分组。
- 新增生词自动高亮，黄色表示学习中、橙色表示需巩固、绿色表示已掌握，支持长短语优先和 Open Dictionary 词形匹配。
- 新增智能间隔复习，提供今日待复习、自由练习、英译中、中译英、拼写测试和原句填空，保存 1–4 评分与后续安排。
- 修复 Windows Git 自动换行可能改变 PDF、WebAssembly、BCMap 和 ICC 二进制文件的问题；仓库保留示例 PDF 原始字节。
- 修复未安装 Open Dictionary 时词典管理面板两个许可链接的 404；仅为 NOTICE 和 CC BY-SA 4.0 文本提供固定回退，不开放脚本目录。

### v1.0.0

- 首个公开稳定版，提供 PDF 阅读、离线查词、生词收藏、书签、精确续读、完整五列 CSV 导出、补译安装和可选 DeepL 手动翻译。

## 开发与复测

### 构建 Windows 安装向导

`install.cmd` 用系统自带的 C# 编译器把向导编译到项目的临时目录。生成独立 EXE 时，在 Windows 的干净公开仓库中运行以下命令。仅使用已审核的公开 Git 提交，禁止把工作目录、运行词库或个人文件直接压缩进安装包。

```powershell
New-Item -ItemType Directory -Path .\tmp\pdf-vocab\dist -Force | Out-Null
git -c core.autocrlf=false archive --format=zip --output=tmp/pdf-vocab/dist/PDF-Vocab.zip HEAD
if ($LASTEXITCODE) { throw '打包失败' }
.\scripts\installer\build.cmd .\tmp\pdf-vocab\dist\PDF-Vocab.zip .\tmp\pdf-vocab\dist\PDF-Vocab-Setup.exe
if ($LASTEXITCODE) { throw '编译失败' }
node .\tests\installer.mjs .\tmp\pdf-vocab\dist\PDF-Vocab-Setup.exe
```

独立向导只内嵌这份公开程序 ZIP 和图标。测试使用临时目录，检查安装、重复运行、用户文件保护和错误处理，不创建桌面快捷方式。更新上游资源或补译时，应同步核对安装器的来源、文件校验值和实际构建结果。

### 阅读器与词库

- 浏览器代码在 `public/`，本地服务在 `server.mjs`。服务提供公开静态资源、词形索引，以及可选 DeepL 的配置状态和手动翻译接口。首次需要变形匹配时，本地服务从已安装的 Open Dictionary 索引生成压缩的词形表，仅缓存在内存。高亮和复习不会向服务发送 PDF 内容或个人生词。原创应用代码采用 MIT；第三方许可适用于对应文件和数据，见[资源与许可](THIRD_PARTY.md)。
- `tests/study.mjs` 和 `tests/study.cjs` 随常规测试执行，覆盖跨天调度、变形和短语匹配、四种题型、跨页高亮、跨标签页评分冲突与进度保存。
- `tests/server.mjs` 在隔离目录验证两个许可文件的缺失回退、安装后优先读取及脚本目录访问限制。核心测试核对示例 PDF 的固定 SHA-256，浏览器测试实际渲染全部三页。
- `tests/folder.cjs` 覆盖文件夹选读、子目录与同名文件、搜索和切换、列表刷新、空目录、文件移除、文件夹拖入、窄屏布局、兼容选择器及副本和原文件关联。
- 运行测试前先停止占用 8765 端口的服务。测试需要 Node.js、Chrome 或 Edge 和 `playwright-core`。已提供该测试依赖时，运行 `.\scripts\test.cmd`。如需安装，仅首次在联网环境运行 `.\scripts\test.cmd --install`，它会将 npm 依赖与缓存放在 `tmp/pdf-vocab/`。清理临时目录后，只有重新运行测试才需要重新准备测试依赖。
- `tests/sources.cjs` 使用隔离的浏览器配置和测试 PDF，检查快捷键、同名文件与同页重复原句、跨标签页跳转、章节筛选、旧收藏只读分组、缺失副本重选、全文搜索和窄屏显示。已并入上述完整测试。
- 可用环境变量 `APP_BROWSER` 指定 Chrome 或 Edge 的可执行文件绝对路径。自动测试在 `tmp/pdf-vocab/e2e-*/` 下生成测试 PDF、浏览器配置、截图和 CSV。测试期间阻止网页访问非本地地址。覆盖刷新与重启后的精确续读、同名文档隔离、个人书签、PDF 目录跳转，以及独立生词页的同步、隐藏释义、单个查看和完整导出。原文件模式使用隔离测试配置中的真实文件句柄，模拟系统选择器和重新授权步骤。DeepL 测试使用模拟响应。
- 测试会在真实 PDF 中划选 **obsession**、自定义的 **look up** 和只有 ECDICT 命中的 **bioluminescence**，核对按需请求及例句归属。断网测试在隔离的浏览器配置中启用离线模式，仅允许从真实的 `localhost:8765` 服务读取文件，验证重新加载、划词、编辑收藏、取消修改、隐藏释义和下载 CSV。
- `tests/regressions.cjs` 随常规测试执行，覆盖跨标签页的编辑冲突和阅读记录移除、草稿保护、迟到的翻译、自定义词性与页码同步。搜索测试会生成 5,001 条临时记录，输出各次输入处理和同步布局的耗时，并检查滚动、排序、隐藏释义和完整导出。
- 可选的离线安装复测需要 Node.js 24、本机已安装的两套基础词库、根目录增量文件和 `tmp/pdf-vocab/sources/stardict.csv`。运行 `node tests/install-delta.mjs`，在临时副本内验证首次安装、173 个词形的词头及中文释义、损坏修复和同版本重装。此测试不会修改正在使用的词库。

## 重建 Open Dictionary v2.0

首次安装见[从上游安装离线词库](#从上游安装离线词库)。构建后的 `public/dictionary/open/` 共 **80,478,586 字节（76.75 MiB）**，含 128 个词条分片、128 个词形索引分片、统计文件、署名和许可。索引位于 `open/index/`，构建时从各词性分组的 `forms` 反向关联到词头，保留同形词对应的多个词头。查词时按需读取索引和词条，无需加载整套词库。

只需 Node.js 22 或更新版本。在项目根目录打开 PowerShell。关闭本地服务后，按以下任一方式运行。

- 已有 `tmp/pdf-vocab/sources/distribution.jsonl.gz` 和 `SHA256SUMS.txt` 时，运行 `.\scripts\build-open-dictionary.cmd`，全程离线。
- 输入文件已清理或首次从交付包重建时，联网运行 `.\scripts\build-open-dictionary.cmd --download`，从 [v2.0 官方发布页](https://github.com/ahpxex/open-dictionary/releases/tag/v2.0) 下载缺失文件并构建。也可手动下载这两个文件到 `tmp/pdf-vocab/sources/`，再执行离线命令。校验不通过时，重新下载报错的文件。

脚本先核对官方校验清单和固定版本哈希，再按 [distribution_entry_v5](https://github.com/ahpxex/open-dictionary/blob/v2.0/docs/export_contracts.md) 流式解压、解码、逐行整理。它复用 `public/core.mjs` 的 `keyOf` 和 `shardOf`，对同键词目保留全部记录。压缩包和解压数据流的 SHA-256 均通过后才发布分片。只有 Open Dictionary 子目录会更新。构建缓存与中间文件都在 `tmp/pdf-vocab/sources/`，无需在磁盘上保存一份完整的未压缩 JSONL。

如需核对原包和成品的每个保留字段，保留压缩包，运行以下命令。

```powershell
$src = Join-Path $PWD 'tmp\pdf-vocab\sources'
$env:TEMP = $env:TMP = $env:TMPDIR = $src
$env:NODE_COMPILE_CACHE = Join-Path $src 'node-cache'
$env:XDG_CACHE_HOME = Join-Path $src 'cache'
node .\tests\open-shards.mjs --source
```

## ECDICT 补译安装与故障恢复

请按[安装 ChatGPT 补译增量](#安装-chatgpt-补译增量)安装。同版本安装器校验原库、在本机合并、修复分片；不会替换已有收藏。若缺少增量，可仅使用基础词库。

## 单独重建 ECDICT 和扩展资料

下列步骤需要 Node.js 和 Python 3.10 或更新版本，和重建 Open Dictionary 相互独立。这里重建的是 ECDICT 基础词库和可选扩展资料。仅需上游基础词库时，可按[从上游安装离线词库](#从上游安装离线词库)构建。补译统计由增量安装器生成。

如需重建，请按 [资源和许可](THIRD_PARTY.md) 中的版本准备 `tmp/pdf-vocab/sources/` 下的输入文件，保留原有子目录结构。

| 输入文件 | 来源 |
| --- | --- |
| `ecdict.csv` | ECDICT 仓库中的同名文件 |
| `en_GB.txt` 和 `en_US.txt` | ipa-dict 的 `data/en_UK.txt` 和 `data/en_US.txt`，前者重命名为 `en_GB.txt` |
| `cmn.txt` | ManyThings 提供的 `cmn-eng.zip` 解压内容 |
| `opencc/package/` | 将 [opencc-js 1.4.2](https://registry.npmjs.org/opencc-js/-/opencc-js-1.4.2.tgz) 解压到 `opencc/` 后得到的目录 |

在项目根目录运行 PowerShell。第一步重建基本词典，随后生成简体中文例句、详情分片与覆盖统计。执行结束后可清理输入文件。

```powershell
$work = Join-Path $PWD 'tmp\pdf-vocab'
New-Item -ItemType Directory -Force $work | Out-Null
$env:TEMP = $env:TMP = $env:TMPDIR = $work
$env:NODE_COMPILE_CACHE = Join-Path $work 'node-cache'
$env:XDG_CACHE_HOME = Join-Path $work 'cache'
$env:PYTHONDONTWRITEBYTECODE = '1'
node .\scripts\build-dictionary.mjs .\tmp\pdf-vocab\sources\ecdict.csv
node .\scripts\prepare-examples.cjs
python -B .\scripts\build-details.py
node .\tests\core.mjs
```
