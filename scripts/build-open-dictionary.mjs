// Open Dictionary v2.0 (distribution_entry_v5). No npm dependencies.
import {createHash} from 'node:crypto';
import {appendFileSync, copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync,
  mkdtempSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
import {createGunzip, gzipSync} from 'node:zlib';
import {keyOf, shardOf} from '../public/core.mjs';
import {familyBuilder} from './family-index.mjs';

const familiesOnly = process.argv.includes('--families-only');
const families = familyBuilder();
const root = fileURLToPath(new URL('../', import.meta.url));
const src = join(root, 'tmp', 'pdf-vocab', 'sources');
const dest = join(root, 'public', 'dictionary', 'open');
mkdirSync(src, {recursive:true});
for (const name of ['TEMP','TMP','TMPDIR']) process.env[name] = src;
const release = 'https://github.com/ahpxex/open-dictionary/releases/download/v2.0/';
const download = process.argv.includes('--download');
const archive = 'distribution.jsonl.gz';
const checksums = 'SHA256SUMS.txt';
const pins = {
  [archive]: '69af69cdc685b5dce465613d1cc8fffb598eb46714f57cf73bd6606c2ceb7e43',
  'distribution.jsonl': '95026a4b78aa83f1f32481e8ff30ea3f7d942b648b3d6e66ef64ca3a194cb66e'
};
async function input(name) {
  const file = join(src, name);
  if (existsSync(file)) return file;
  if (!download) throw Error('缺少 ' + file + '，请从 v2.0 发布页下载或运行构建命令并加上 --download。');
  console.log('下载 ' + name);
  const response = await fetch(release + name);
  if (!response.ok) throw Error(name + ' 下载失败，HTTP ' + response.status);
  await pipeline(response.body, createWriteStream(file + '.download'));
  renameSync(file + '.download', file);
  return file;
}
const manifest = readFileSync(await input(checksums), 'utf8').trim().split(/\r?\n/);
for (const [name, sha] of Object.entries(pins)) {
  if (!manifest.some(line => line.split(/\s+/).join(' ') === sha + ' ' + name)) {
    throw Error('校验清单不符合 Open Dictionary v2.0 发布值，已停止。');
  }
}
const file = await input(archive);
const compressed = createHash('sha256');
for await (const chunk of createReadStream(file)) compressed.update(chunk);
if (compressed.digest('hex') !== pins[archive]) throw Error(archive + ' SHA-256 不符，请重新下载。');
console.log('压缩包 SHA-256 通过，开始流式分片。');

const stage = mkdtempSync(join(src, 'open-'));
const meta = {
  source:'Open Dictionary', version:'v2.0', schema:'distribution_entry_v5', language:'zh-Hans',
  license:'CC BY-SA 4.0', sha256:pins, count:0, keys:0, shards:128, senses:0,
  core:0, common:0, rare:0, pairs:0
};
// Keep the original nested arrays, even when sense IDs repeat across groups.
// Rich lookup cards keep only synonym and antonym edges. The family index is a separate projection.
function project(row) {
  const {entry_id, headword, study_notes, pos_groups} = row;
  if (row.schema_version !== meta.schema || row.headword_language.code !== 'en' ||
      row.definition_language.code !== meta.language || !pos_groups.length ||
      !keyOf(headword) || keyOf(headword) !== keyOf(row.normalized_headword)) {
    throw Error('词条格式或语言不符，第 ' + (meta.count + 1) + ' 条');
  }
  const groups = pos_groups.map(group => {
    const {pos, etymology_id, proper_name, usage_note, forms, pronunciations, meanings} = group;
    const relations = group.relations.filter(r => r.type === 'synonym' || r.type === 'antonym');
    for (const m of meanings) {
      if (!m.learner_explanation || !['core','common','rare'].includes(m.priority) ||
          m.examples.some(e => !e.text || !e.translation)) throw Error('义项格式异常 ' + headword);
      meta[m.priority]++;
      meta.senses++;
      meta.pairs += m.examples.length;
    }
    return {pos, etymology_id, proper_name, usage_note, forms, pronunciations, relations, meanings};
  });
  meta.count++;
  return {entry_id, headword, study_notes, pos_groups:groups};
}

// A small routing index lets the reader fetch only the relevant rich shard.
// Keep every attested headword, including homographs (leaves → leaf / leave).
// Lower ranks win. Repeated past / participle forms create a single link.
const index = new Map();
function indexEntry({headword, pos_groups}) {
  const key = keyOf(headword);
  function link(text, rank) {
    if (!index.has(text)) index.set(text, new Map());
    const matches = index.get(text);
    if (!matches.has(key) || matches.get(key) > rank) matches.set(key, rank);
  }
  link(key, 0);
  for (const group of pos_groups) {
    const rank = group.proper_name ? 3 : group.meanings.every(m => m.priority === 'rare') ? 2 : 1;
    for (const {text} of group.forms) {
      const form = keyOf(text);
      if (form !== key && /\p{L}/u.test(form)) link(form, rank);
    }
  }
}

// One bounded buffer per bucket. All raw lines, intermediate files and staged
// gzip files stay under sources until BOTH checksums have been confirmed.
const bins = new Map();
function splitLine(line) {
  const row = JSON.parse(line);
  families.add(row);
  const entry = project(row);
  if (familiesOnly) return;
  indexEntry(entry);
  const id = shardOf(keyOf(entry.headword));
  if (!bins.has(id)) bins.set(id, {file:join(stage, id + '.jsonl'), buffer:''});
  const bin = bins.get(id);
  bin.buffer += JSON.stringify(entry) + '\n';
  if (bin.buffer.length >= 32768) {
    appendFileSync(bin.file, bin.buffer);
    bin.buffer = '';
  }
}
const raw = createHash('sha256');
await pipeline(createReadStream(file), createGunzip({chunkSize:131072}), async stream => {
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let tail = '';
  for await (const chunk of stream) {
    raw.update(chunk);
    const lines = (tail + decoder.decode(chunk, {stream:true})).split('\n');
    tail = lines.pop();
    for (const line of lines) splitLine(line);
  }
  tail += decoder.decode();
  if (tail) splitLine(tail);
});
if (raw.digest('hex') !== pins['distribution.jsonl']) throw Error('解压数据 SHA-256 不符，未发布。');
if ((!familiesOnly && bins.size !== meta.shards) || meta.count !== 84212) throw Error('分片或记录数量异常，未发布。');
const rows = families.finish();
const familyName = 'families.json.gz';
writeFileSync(join(stage,familyName),gzipSync(JSON.stringify({
  version:1,source:meta.source,license:meta.license,
  supplement:'PDF Vocab / ECDICT (MIT, Copyright (c) 2025 Linwei). See NOTICE.txt and ../LICENSE.',
  seedRevision:2,rows
}),{level:9}));
console.log('词汇家族',rows.filter(row=>!row[1]).length,'组，成员',rows.length,'个');
function copyNotices() {
  for (const filename of ['NOTICE.txt','CC-BY-SA-4.0.txt']) {
    copyFileSync(join(root,'scripts','open-dictionary',filename),join(dest,filename));
  }
}
if (familiesOnly) {
  mkdirSync(dest,{recursive:true});
  copyNotices();
  renameSync(join(stage,familyName),join(dest,familyName));
  rmdirSync(stage);
  process.exit(0);
}
console.log('解压数据 SHA-256 通过，压缩 ' + bins.size + ' 个分片。');
let bytes = 0;
for (const [id, bin] of bins) {
  appendFileSync(bin.file, bin.buffer);
  bin.buffer = '';
  const data = Object.create(null);
  for (const line of readFileSync(bin.file,'utf8').trimEnd().split('\n')) {
    const entry = JSON.parse(line);
    const key = keyOf(entry.headword);
    // NFKC and case folding can merge distinct headwords. Never overwrite one.
    (data[key] ||= []).push(entry);
  }
  meta.keys += Object.keys(data).length;
  const packed = gzipSync(JSON.stringify(data), {level:9});
  bytes += packed.length;
  writeFileSync(join(stage, id + '.json.gz'), packed);
  unlinkSync(bin.file);
}
const routes = new Map([...bins.keys()].map(id => [id, Object.create(null)]));
meta.forms = 0;
for (const [word, matches] of index) {
  const keys = [...matches.keys()].sort((a,b) => matches.get(a) - matches.get(b));
  if (keys.some(k => k !== word)) meta.forms++;
  routes.get(shardOf(word))[word] = keys;
}
mkdirSync(join(stage,'index'));
for (const [id, data] of routes) {
  const packed = gzipSync(JSON.stringify(data), {level:9});
  bytes += packed.length;
  writeFileSync(join(stage,'index',id + '.json.gz'), packed);
}
writeFileSync(join(stage,'meta.json'), JSON.stringify(meta, null, 2) + '\n');
mkdirSync(join(dest,'index'), {recursive:true});
copyNotices();
// All output is deterministic for a fixed Node/zlib version. Publish metadata last.
for (const id of bins.keys()) {
  const filename = id + '.json.gz';
  renameSync(join(stage,filename), join(dest,filename));
  renameSync(join(stage,'index',filename), join(dest,'index',filename));
}
rmdirSync(join(stage,'index'));
renameSync(join(stage,familyName),join(dest,familyName));
renameSync(join(stage,'meta.json'), join(dest,'meta.json'));
rmdirSync(stage);
console.log(JSON.stringify(meta, null, 2), '\n分片字节数', bytes);
