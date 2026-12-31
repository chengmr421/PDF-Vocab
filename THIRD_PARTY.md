# 资源和许可

公开版资源许可按类别列出。原创代码采用 MIT（Copyright (c) 2026 chengmr421），指定 AI 示范素材 CC0 1.0，ChatGPT 补译新增部分 MIT。上游数据各自许可保留。公开包只包含运行程序及许可信息；原始词库、运行分片、标准字体、例句和 IPA 输入由用户自行在本机取得/生成。

## Mozilla PDF.js 6.5.438

来源为 [Mozilla PDF.js](https://github.com/mozilla/pdf.js/releases/tag/v6.5.438) 和 [pdfjs-dist 6.5.438](https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz)。发布包的 SHA-512 完整性值已在提取时核验。

项目使用 `public/vendor/pdfjs/` 下的预构建模块、Worker、CMap、标准字体、ICC 和 WebAssembly 解码文件。`public/style.css` 中的文字层样式基于该版本的 `web/pdf_viewer.css` 适配。PDF.js 使用 Apache License 2.0，完整文本见 `public/vendor/pdfjs/LICENSE`。CMap、字体、色彩和图像解码资源各自的许可及版权信息保留在对应目录下的 `LICENSE*` 文件中。

- `cmaps/` 保留 Adobe 版权和再分发条件，`iccs/` 随附 CC0 文本。`standard_fonts/` 的 Foxit 字体和 `wasm/` 的 JBIG2、OpenJPEG、QCMS、QuickJS 使用各自子目录的许可文件。保留原来的许可和版权信息，也保留 PDF.js 文字层样式的修改标记。[改编的文字层](public/style.css) 保留[上游样式](https://github.com/mozilla/pdf.js/blob/v6.5.438/web/text_layer_builder.css)的 Copyright 2014 Mozilla Foundation 声明和 Apache 2.0 许可头，注明本项目对文字布局和选择样式的修改。v1.1.0 和 v1.2.0 中该文件曾遗漏原版权头，v1.2.1 已恢复。[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- 标准字体及其许可由用户从该版 PDF.js 官方包提取。其 `LiberationSans-*.ttf` 属于 Liberation Sans **1.07.4**，适用 GPL v2 和字体例外。若今后公开分发这些 TTF，请按 GPL v2 第 3 条提供对应源码。上游分别提供 TTF 二进制包和 SFD 源码包。[Mozilla 字体核对](https://github.com/mozilla/pdf.js/commit/4315a4be3168373e6c674fbf6723a20c50994f80) · [Liberation 1.07 系列下载](https://github.com/liberationfonts/liberation-1.7-fonts) · [GPL v2 第 3 条](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html)

## Open Dictionary v2.0 英汉词典

[Open Dictionary v2.0](https://github.com/ahpxex/open-dictionary/releases/tag/v2.0) 由 ahpxex 发布。数据来自 [English Wiktionary](https://en.wiktionary.org/) 贡献者（CC BY-SA 4.0 / GFDL），由 [Wiktextract](https://github.com/tatuylonen/wiktextract) 提取。上游进行了词频筛选、结构重组和基于原释义的机器生成扩写。学习内容可能有误，请结合原句判断。

本项目从 [distribution.jsonl.gz](https://github.com/ahpxex/open-dictionary/releases/download/v2.0/distribution.jsonl.gz) 中按[导出约定](https://github.com/ahpxex/open-dictionary/blob/v2.0/docs/export_contracts.md)选取英译简体中文的查词字段，规范化词键、分片压缩，保留源义项顺序、常用程度和例句归属。按词头和各词性分组中列出的词形建立反查索引。查词分片仅选取原有的近义词和反义词关系。另从派生词及相关词关系中筛选符合构词规则的组合，结合常用词补充表、中文短译和构词标签，生成独立的词汇家族索引。`public/dictionary/open/` 内的衍生词库（含词汇家族索引）及 README、测试中引用的该词典内容均按[知识共享署名–相同方式共享 4.0 国际许可协议](https://creativecommons.org/licenses/by-sa/4.0/)提供。分发时保留[署名和改动说明](scripts/open-dictionary/NOTICE.txt)以及[许可全文](scripts/open-dictionary/CC-BY-SA-4.0.txt)。其他词库授权另列如下。

以下 SHA-256 来自官方 [SHA256SUMS.txt](https://github.com/ahpxex/open-dictionary/releases/download/v2.0/SHA256SUMS.txt)。

| 文件 | SHA-256 |
| --- | --- |
| `distribution.jsonl.gz` | `69af69cdc685b5dce465613d1cc8fffb598eb46714f57cf73bd6606c2ceb7e43` |
| `distribution.jsonl` | `95026a4b78aa83f1f32481e8ff30ea3f7d942b648b3d6e66ef64ca3a194cb66e` |

### 随程序提供的常用词汇家族补充表

[family-seed.mjs](public/family-seed.mjs) 单独包含 287 个常用成员，供完整索引不可用时查询。英文词形、词性及分支沿用本项目 [v1.2.0 的补充表](https://github.com/chengmr421/PDF-Vocab/blob/v1.2.0/public/family-seed.mjs)。v1.2.1 对照下文固定提交的 ECDICT，重新选择常用中文义项，并对部分短译做了精简、改写或语境补充。保留 ECDICT 的 MIT 许可及署名（Copyright (c) 2025 Linwei），见 [许可全文](public/dictionary/LICENSE)。

公开版单独的补充表及编排修改按 MIT 提供。将其与 Open Dictionary 的派生关系合并生成的家族索引，按 CC BY-SA 4.0 分发，同时保留 ECDICT 的署名及许可。重新分发索引请附上上述许可、来源与改动说明。

## ECDICT 英汉词典

来源为 [skywind3000/ECDICT](https://github.com/skywind3000/ECDICT/tree/39cfb9672c0906b63569e0453c2e6abfb9ab182a) 的 `ecdict.csv`。源文件 SHA-256 为 `d1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc`。

词典使用 MIT License，Copyright (c) 2025 Linwei。授权全文随附于 `public/dictionary/LICENSE`。本项目筛选含中文释义的记录，规范化词形并按键合并，保留中文释义、音标和可用的原形信息，共 769,032 个词条。数据分成 128 个 gzip 压缩的 JSON 文件，按需在本机读取。原词库中的释义可能有歧义或错误，请结合上下文确认。

基础运行分片的来源是 `ecdict.csv`。用户在本机构建中文补充库时使用上游 [完整 `stardict.7z`](https://github.com/skywind3000/ECDICT/blob/39cfb9672c0906b63569e0453c2e6abfb9ab182a/stardict.7z) 解压的 `stardict.csv`。补译时按项目现有词形规则判断 Open Dictionary 的覆盖范围。中文短译以 ECDICT 原有英文义项、缩写全称和词形关系为依据。对原文残缺、异拼和专名等情况，另参考词典、机构及专业资料核对用法并自行撰写短译。对中文空白和已有中文的漏义补充简体短译，保留原有记录并单列待复核项。发布补译增量时须保留 ECDICT 版权和许可，注明输入快照与中文字段改动，并核查新增来源及其授权。如果实际产物从 Wiktionary 或 Open Dictionary 取用了可受保护的内容，应保留对应署名和 CC BY-SA 条件。如果使用模型生成，适用的输出条款另见下文。[ECDICT 快照许可](https://github.com/skywind3000/ECDICT/blob/39cfb9672c0906b63569e0453c2e6abfb9ab182a/LICENSE) · [Open Dictionary 数据许可](https://github.com/ahpxex/open-dictionary/blob/main/LICENSE-DATA.md)

公开补译增量包含 **5,029** 个 ChatGPT 中文短译及 376 处跳转修正，另在安装时生成 1 个原义核对义项。只发布增量附件 `ECDICT-ChatGPT-delta.json.gz`，不发布原始/合并词库或运行分片。ECDICT 上游 MIT 许可仍随增量；新增短译及修正采用 MIT（Copyright (c) 2026 chengmr421），完整文本另见 Release 附件及增量内 additionalLicense 字段。AI 输出权利在适用法律允许范围内由权利人授权，第三方权利不因此改变。[OpenAI 使用条款](https://openai.com/policies/terms-of-use/)

## 词性、词形与双语例句

`public/dictionary/detail/` 中的词形、部分词性与原形信息由上述 ECDICT 的 `exchange`、释义和其他标注整理而成。

公开版不使用缺少独立明确数据授权的第三方词书，只使用 ECDICT、合法双语句对和 IPA。用户可导入自己有权使用的自定义词典。

部分例句来自 [ManyThings.org](https://www.manythings.org/anki/) 整理的 [Tatoeba](https://tatoeba.org/) 英汉句对（`cmn-eng.zip`，2026-02-13）。按 [CC BY 2.0 France](https://creativecommons.org/licenses/by/2.0/fr/) 标注来源。项目保留该来源入选句对的作者署名与句子编号，可在对应例句下展开「例句来源」查看。修改包括使用 [opencc-js](https://github.com/nk2028/opencc-js) 转简体、整理空格以及按单词和原形建立索引。opencc-js 1.4.2 采用 MIT AND Apache-2.0（含 OpenCC 数据），仅在本机构建使用，发布包不附 npm 包，下载时保留包内许可、第三方通知。[npm](https://www.npmjs.com/package/opencc-js)[opencc-js 许可](https://github.com/nk2028/opencc-js/blob/main/LICENSE)

公开包没有扩展词库原件或分片，按 README 在本机安装。

## 分地区音标

英美读音补充来源为 [open-dict-data/ipa-dict](https://github.com/open-dict-data/ipa-dict/tree/972cd67dd5f96bc5660e28070cde26e3928abcd7)，版权声明和 MIT 许可见 `public/dictionary/licenses/IPA-DICT-MIT.txt`。项目对词键、分隔符和读音标识做了规范化，只保留能匹配本地词条的记录。生成的音标数据独立存放在 `public/dictionary/ipa/`。

- 美式英语数据源自 [cmudict-ipa](https://github.com/lingz/cmudict-ipa)、CMUdict 以及 [syllabify](https://github.com/kylebgorman/syllabify)。随附 IPA-NOTICE.txt、CMUDICT-IPA-MIT.txt、CMUDICT-LICENSE.txt 和 SYLLABIFY-MIT.txt，及 ipa-dict 顶层 MIT。
- 英式英语数据源自 @leoboiko 的 [ipacards](https://github.com/leoboiko/ipacards)，适用 GPL 3.0，随附[许可全文](public/dictionary/licenses/GPL-3.0.txt)及 [IPA 来源与修改说明](public/dictionary/licenses/IPA-NOTICE.txt)。原始英国读音数据 **不随公开仓库或程序 ZIP 分发**。需要时，按 [README 的扩展词库安装说明](README.md#从上游安装标准字体和扩展词库)，从固定版本 ipa-dict 下载 [data/en_UK.txt](https://raw.githubusercontent.com/open-dict-data/ipa-dict/972cd67dd5f96bc5660e28070cde26e3928abcd7/data/en_UK.txt)，在本机保存为 `tmp/pdf-vocab/sources/en_GB.txt`，使用 `scripts/build-details.py` 生成音标分片。本机生成的英国读音字段保留 GPL 3.0 许可，与其他数据的独立许可区分；若日后分发该数据或衍生分片，应遵循 GPL 3.0 对版权、许可通知及相应源码的要求。[GPL 3.0 第 5、6 条](https://www.gnu.org/licenses/gpl-3.0.html)

## 复习算法

智能复习依照 [FSRS-6 的公开公式和默认参数](https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm#fsrs-6) 在本机计算记忆稳定性、难度与复习间隔。实现见 [fsrs.mjs](public/fsrs.mjs)。

## 其他

- `public/assets/` 指定示例文章、插画及 SVG 由项目使用 AI 生成并整理，权利人确认按 CC0 1.0 Universal 提供，详见 [素材声明](public/assets/NOTICE.md) 和随附 CC0 全文。PDF 不嵌入标准字体。
- 原创代码采用 [MIT](LICENSE)，Copyright (c) 2026 chengmr421。第三方素材、代码和数据适用其原许可，不由顶层 MIT 替代。
- 可选在线服务采用 [DeepL 文本翻译接口](https://developers.deepl.com/api-reference/translate/request-translation)，密钥和服务额度由使用者自备。Node.js、Playwright Core、浏览器和 Python 均由使用者单独安装或配置。Open Dictionary 的上游构建工具 Wiktextract 也不随项目重新分发。若将来随安装包附带这些组件，需核对实际分发版本的许可和通知文件。

## Windows 安装向导

安装窗口和桌面快捷方式的图标 `scripts/installer/mark.ico` 是由 [mark.svg](public/assets/mark.svg) 转换的多尺寸副本，沿用[素材声明](public/assets/NOTICE.md)。向导源码采用项目 MIT 许可。需要便携运行环境时，向导从 [Node.js 官方发行目录](https://nodejs.org/download/release/v24.24.0/) 下载对应 Windows 版本，并保留包内的 LICENSE。程序包不附带 Node.js、原始词库或标准字体。
