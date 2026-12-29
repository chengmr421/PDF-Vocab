import http from 'node:http';
import { mkdirSync, readFileSync, createReadStream } from 'node:fs';
import { stat, readFile } from 'node:fs/promises';
import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = fileURLToPath(new URL('.', import.meta.url));
const files = join(root, 'public');
const temp = join(root, 'tmp', 'pdf-vocab');
mkdirSync(temp, {recursive: true});
for (const name of ['TMP', 'TEMP', 'TMPDIR']) process.env[name] = temp;
process.env.XDG_CACHE_HOME = join(temp, 'cache');
process.env.NODE_COMPILE_CACHE = join(temp, 'node-cache');

// The CMD console owns this server.
for (const event of ['SIGINT','SIGBREAK','SIGHUP','SIGTERM']) process.on(event, () => process.exit(0));

// Some Windows launchers inherit "ignore CTRL_C_EVENT". In an interactive
// CMD also accept the actual Ctrl+C keystroke (ETX). Leave redirected stdin
// alone. Restore the mode if the caller keeps the console after we exit.
function listenForCtrlC() {
  if (process.platform !== 'win32' || !process.stdin.isTTY) return;
  const input = process.stdin;
  const originalMode = input.isRaw;
  try {
    input.setRawMode(true);
    input.on('data', bytes => { if (bytes.includes(3)) process.exit(0); });
    process.once('exit', () => { try { input.setRawMode(originalMode); } catch {} });
  } catch { /* A detached console may no longer have an input handle. */ }
}

const port = 8765;
const host = 'localhost:' + port;
const origin = 'http://' + host;
const mime = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', gz: 'application/json; charset=utf-8',
  svg: 'image/svg+xml', pdf: 'application/pdf', wasm: 'application/wasm',
  ttf: 'font/ttf', bcmap: 'application/octet-stream', pfb: 'application/octet-stream',
  icc: 'application/octet-stream', txt: 'text/plain; charset=utf-8'
};
const licenseFallbacks = new Map([
  ['/dictionary/open/NOTICE.txt', 'NOTICE.txt'],
  ['/dictionary/open/CC-BY-SA-4.0.txt', 'CC-BY-SA-4.0.txt']
]);
const csp = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:", "img-src 'self' data: blob:", "connect-src 'self' blob:",
  "font-src 'self' data: blob:", "frame-ancestors 'none'", "form-action 'none'", "base-uri 'none'"
].join('; ');

function getKey() {
  if (process.env.DEEPL_AUTH_KEY?.trim()) return process.env.DEEPL_AUTH_KEY.trim();
  try {
    return readFileSync(join(root, 'deepl.key'), 'utf8').trim();
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('无法读取 deepl.key，在线翻译已关闭。');
    return '';
  }
}
const key = getKey();
delete process.env.DEEPL_AUTH_KEY;

function reply(res, code, data) {
  res.writeHead(code, {'Content-Type': mime.json});
  res.end(JSON.stringify(data));
}

// Reverse the small, installed form index once, without reading definitions
// or sending any PDF text or saved vocabulary to the server.
const unzip = promisify(gunzip), zip = promisify(gzip);
let formData;
async function collectForms() {
  const folder = join(files,'dictionary','open','index');
  const forms = Object.create(null);
  for (let i = 0; i < 128; i++) {
    const id = i.toString(16).padStart(2,'0');
    const bytes = await readFile(join(folder,id + '.json.gz'));
    const index = JSON.parse(await unzip(bytes));
    for (const [form, roots] of Object.entries(index)) {
      for (const root of roots) {
        if (form !== root) (forms[root] ||= []).push(form);
      }
    }
  }
  return zip(JSON.stringify(forms));
}

async function wordForms(res) {
  // An optional dictionary may not be installed yet. Allow the next page
  // load to retry after installation. Exact matches work independently.
  formData ||= collectForms().catch(() => { formData = null; return null; });
  const data = await formData;
  if (!data) return reply(res,200,{});
  res.writeHead(200, {'Content-Type':mime.json,'Content-Encoding':'gzip','Content-Length':data.length});
  res.end(data);
}

function localPost(req) {
  return req.method === 'POST' && req.headers.origin === origin &&
    req.headers['content-type']?.split(';')[0] === 'application/json';
}

async function readSelection(req, res) {
  let size = 0;
  const parts = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32768) return reply(res, 413, {error: '选文过长，请缩短后重试。'});
    parts.push(chunk);
  }
  let text;
  try { text = JSON.parse(Buffer.concat(parts).toString('utf8')).text; } catch {}
  if (typeof text !== 'string' || !text.trim() || text.length > 5000) {
    return reply(res, 400, {error: '请选择 1 至 5000 个字符。'});
  }
  return text;
}

async function translate(req, res) {
  if (!localPost(req)) return reply(res,403,{error:'仅接受本地页面的翻译请求。'});
  if (!key) return reply(res, 503, {error: '未配置在线翻译。'});
  const text = await readSelection(req,res);
  if (!text) return;
  const domain = key.endsWith(':fx') ? 'api-free.deepl.com' : 'api.deepl.com';
  try {
    const result = await fetch('https://' + domain + '/v2/translate', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: {'Authorization': 'DeepL-Auth-Key ' + key, 'Content-Type': 'application/json'},
      body: JSON.stringify({text: [text], source_lang: 'EN', target_lang: 'ZH-HANS'})
    });
    if (result.status === 403) return reply(res, 502, {error: '请检查服务端的 DeepL 密钥。'});
    if ([429, 456].includes(result.status)) return reply(res, 502, {error: 'DeepL 请求过多或额度不足。'});
    if (!result.ok) throw Error();
    const output = (await result.json()).translations?.[0]?.text;
    if (typeof output !== 'string' || !output.trim()) throw Error();
    reply(res, 200, {translation: output});
  } catch {
    reply(res, 502, {error: '在线翻译失败，请检查网络或手动填写释义。'});
  }
}

async function serve(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (req.headers.host?.toLowerCase() !== host || (req.headers.origin && req.headers.origin !== origin)) {
    return reply(res, 403, {error: '请使用 ' + origin + '/'});
  }
  const route = req.url.split('?')[0];
  if (route.startsWith('/api/') && !['/api/status','/api/translate','/api/word-forms'].includes(route)) return reply(res,404,{});
  if (route === '/api/translate') return translate(req, res);
  if (!['GET', 'HEAD'].includes(req.method)) return reply(res, 405, {});
  if (route === '/api/status') return reply(res, 200, {online: Boolean(key)});
  if (route === '/api/word-forms') return wordForms(res);
  const pathname = route === '/' ? '/index.html' : route;
  const type = pathname.split('.').pop();
  // Only ordinary public paths and two fixed license fallbacks are served.
  if (!/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+(?:\.[a-z0-9_-]+)+$/i.test(pathname) ||
      !Object.hasOwn(mime, type)) return reply(res, 404, {});
  let filename = join(files, pathname);
  let info;
  try { info = await stat(filename); }
  catch (error) {
    const fallback = licenseFallbacks.get(pathname);
    if (!fallback || error.code !== 'ENOENT') throw error;
    filename = join(root, 'scripts', 'open-dictionary', fallback);
    info = await stat(filename);
  }
  if (!info.isFile()) return reply(res, 404, {});
  res.setHeader('Content-Type', mime[type]);
  res.setHeader('Content-Length', info.size);
  if (type === 'gz') res.setHeader('Content-Encoding', 'gzip');
  if (req.method === 'HEAD') return res.end();
  createReadStream(filename).on('error', () => res.destroy()).pipe(res);
}

const server = http.createServer((req, res) => {
  serve(req, res).catch(error => {
    if (res.headersSent) return res.destroy();
    reply(res, error.code === 'ENOENT' ? 404 : 500, {});
  });
});
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? '端口 8765 已在使用。如果已启动本应用，请访问 ' + origin + '/，否则请先释放端口。'
    : '启动失败，请检查本机端口和目录权限。');
  process.exitCode = error.code === 'EADDRINUSE' ? 2 : 1;
});
server.listen(port, '127.0.0.1', () => {
  // A failed bind must not leave an active TTY reader keeping Node alive.
  listenForCtrlC();
  console.log('\n  PDF 生词本    ' + origin + '/\n  请保持本窗口开启。按 Ctrl+C 停止服务。\n');
  if (process.argv.includes('--open') && process.platform === 'win32') {
    const open = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', origin + '/'], {
      windowsHide: true, stdio: 'ignore'
    });
    open.on('error', () => console.log('请在浏览器中手动打开上方地址。'));
    open.unref();
  }
});
