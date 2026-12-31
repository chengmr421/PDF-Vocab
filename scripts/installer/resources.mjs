// Checks and installs only public resources. All paths are relative to this source tree.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../../', import.meta.url));
const dict = join(root, 'public', 'dictionary');
const fonts = join(root, 'public', 'vendor', 'pdfjs', 'standard_fonts');
const inputs = join(root, 'tmp', 'pdf-vocab', 'sources');
const [task, kind] = process.argv.slice(2);
const ids = Array.from({length:128}, (_, i) => i.toString(16).padStart(2, '0') + '.json.gz');
const readMeta = folder => JSON.parse(readFileSync(join(dict, folder, 'meta.json'), 'utf8').replace(/^\uFEFF/, ''));

// Only read these 16 entries as bytes. Never let an archive create paths or links.
// SHA-256 of the concatenated files in this order from pdfjs-dist 6.5.438.
const names = [
  'FoxitDingbats.pfb', 'FoxitFixed.pfb', 'FoxitFixedBold.pfb', 'FoxitFixedBoldItalic.pfb',
  'FoxitFixedItalic.pfb', 'FoxitSerif.pfb', 'FoxitSerifBold.pfb', 'FoxitSerifBoldItalic.pfb',
  'FoxitSerifItalic.pfb', 'FoxitSymbol.pfb', 'LiberationSans-Bold.ttf',
  'LiberationSans-BoldItalic.ttf', 'LiberationSans-Italic.ttf', 'LiberationSans-Regular.ttf',
  'LICENSE_FOXIT', 'LICENSE_LIBERATION'
];
function validFonts(buffers) {
  return createHash('sha256').update(Buffer.concat(buffers)).digest('hex') ===
    '12516bae7b0cd9b3549a913ee47fc66614df00692202864f1e8d7c6e94896601';
}

function ready() {
  if (kind === 'fonts') return validFonts(names.map(name => readFileSync(join(fonts, name))));
  if (kind === 'delta') {
    const meta = readMeta('supplement');
    if (!/^v[0-9a-f]{24}$/.test(meta.generation) || meta.assistantSenses !== 5029 ||
        meta.sourceCsvSha256 !== '88fce01e0a30524192a62e363d47eeb036fa17820d5826121b3b419fd67a3996') return false;
    const hash = createHash('sha256');
    for (const id of ids) for (const folder of ['original', '']) {
      hash.update(readFileSync(join(dict, 'supplement', meta.generation, folder, id)));
    }
    return 'v' + hash.digest('hex').slice(0, 24) === meta.generation;
  }
  const open = kind === 'open';
  const meta = readMeta(open ? 'open' : '');
  if (open) {
    if (meta.version !== 'v2.0' || meta.count !== 84212 ||
        !['NOTICE.txt','CC-BY-SA-4.0.txt'].every(name => existsSync(join(dict, 'open', name)))) return false;
    const families = JSON.parse(gunzipSync(readFileSync(join(dict, 'open', 'families.json.gz')),
      {maxOutputLength: 4 * 1024 * 1024}));
    if (families.version !== 1 || families.seedRevision !== 2 ||
        families.source !== meta.source || families.license !== meta.license ||
        !Array.isArray(families.rows) || families.rows.length < 4800) return false;
  } else if (kind !== 'ecdict' || meta.count !== 769032) return false;
  // Verify the gzip checksums as well as the number of shards on a repair run.
  for (const folder of open ? ['open', 'open/index'] : ['']) {
    for (const id of ids) {
      const bytes = gunzipSync(readFileSync(join(dict, folder, id)), {maxOutputLength: 32 * 1024 * 1024});
      if (bytes[0] !== 123 || bytes.at(-1) !== 125 || bytes.length < 3) return false;
    }
  }
  return true;
}

function save(file, data) {
  const part = file + '.' + process.pid + '.part';
  writeFileSync(part, data, {flag:'wx'});
  renameSync(part, file);
}

if (task === 'check') {
  // Exit 10 means an optional resource is missing or damaged.
  try { if (!ready()) process.exitCode = 10; }
  catch { process.exitCode = 10; }
} else if (task === 'fonts') {
  const archive = join(inputs, 'pdfjs-dist-6.5.438.tgz');
  const tar = join(process.env.SystemRoot, 'System32', 'tar.exe');
  const buffers = names.map(name => execFileSync(tar,
    ['-xOf', archive, 'package/standard_fonts/' + name], {windowsHide:true, maxBuffer:512*1024}));
  if (!validFonts(buffers)) throw Error('PDF.js 6.5.438 标准字体或许可校验失败，请重新下载原包。');
  mkdirSync(fonts, {recursive:true});
  names.forEach((name, i) => save(join(fonts, name), buffers[i]));
} else if (task === 'metadata') {
  // A full installation may also have optional IPA / detail counters.
  let metadata = {};
  try { metadata = readMeta(''); } catch (e) {
    if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e;
  }
  if (metadata.count !== 769032) {
    save(join(dict, 'meta.json'), JSON.stringify({...metadata, source:'ECDICT', count:769032}) + '\n');
  }
} else throw Error('Unknown setup operation');
