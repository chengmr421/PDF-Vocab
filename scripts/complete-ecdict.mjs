import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {gunzipSync, gzipSync} from 'node:zlib';
import {keyOf, parseCsv, shardOf} from '../public/core.mjs';
import {inflectionRoot, ordinaryGroup, listsForm, wordKeys} from '../public/dictionary-matching.mjs';
import {chineseSenses, chineseTokens, commonEvidence, englishDomain, englishKey, englishSenses, hasHan, headingPart, linesOf, overlapsChinese,
  posFamily, references, technical, uninformativeEnglish} from './ecdict-senses.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const base = join(root,'tmp','pdf-vocab');
const sourceDir = join(base,'sources');
const sourceFile = join(sourceDir,'stardict.csv');
const dict = join(root,'public','dictionary');
const {positionals:[command], values:options} = parseArgs({allowPositionals:true,options:{
  csv:{type:'string',default:sourceFile}
}});
const deltaMode = command === 'install-delta';
const deltaFile = join(root,'ECDICT-ChatGPT-delta.json.gz');
const work = join(base,deltaMode ? 'ecdict-install' : 'ecdict-completion');
if (!['source','scan','report','install-delta'].includes(command)) {
  throw Error('用法：node scripts/complete-ecdict.mjs source|scan|report|install-delta');
}
const ids = Array.from({length:128}, (_,i) => i.toString(16).padStart(2,'0'));
const commit = '39cfb9672c0906b63569e0453c2e6abfb9ab182a';
const sourceRef = 'https://github.com/skywind3000/ECDICT/blob/'+commit+'/stardict.7z';
const archiveHash = 'f370a0ecb58ada758d9dfe739db1667fd4ed87ed3055a4a7cb6c7054ecdf83d6';
const csvHash = '88fce01e0a30524192a62e363d47eeb036fa17820d5826121b3b419fd67a3996';
const readShard = (folder,id) => JSON.parse(gunzipSync(readFileSync(join(dict,folder,id+'.json.gz'))));
const now = () => new Date().toISOString();
mkdirSync(work,{recursive:true});
for (const name of ['TMP','TEMP','TMPDIR']) process.env[name] = work;
process.env.XDG_CACHE_HOME = join(work,'cache');

const db = new DatabaseSync(join(work,'progress.sqlite'));
db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 15000;
  CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS source (
    id INTEGER PRIMARY KEY, key TEXT NOT NULL, shard TEXT NOT NULL, word TEXT NOT NULL,
    en TEXT NOT NULL, zh TEXT NOT NULL, old TEXT NOT NULL, pos TEXT NOT NULL,
    base TEXT NOT NULL, ref TEXT NOT NULL, category TEXT NOT NULL,
    proper INTEGER NOT NULL, common INTEGER NOT NULL, priority INTEGER NOT NULL,
    canonical TEXT NOT NULL DEFAULT '', alias INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS sense (
    row_id INTEGER NOT NULL, no INTEGER NOT NULL, part TEXT NOT NULL, domain TEXT NOT NULL,
    en TEXT NOT NULL, cache_key TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL, zh TEXT NOT NULL DEFAULT '',
    origin TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (row_id,no)
  );
  CREATE TABLE IF NOT EXISTS translation (
    key TEXT PRIMARY KEY, zh TEXT NOT NULL, error TEXT NOT NULL DEFAULT ''
  );`);
const getState = key => JSON.parse(db.prepare('SELECT value FROM state WHERE key=?').get(key)?.value || 'null');
const setState = (key,value) => db.prepare('INSERT OR REPLACE INTO state VALUES (?,?)').run(key,JSON.stringify(value));
function transaction(task) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = task(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}
const writeJson = (file,value) => {
  writeFileSync(file+'.part',JSON.stringify(value,null,2)+'\n');
  renameSync(file+'.part',file);
};
async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function prepareSource() {
  if (existsSync(sourceFile)) {
    if (await digest(sourceFile) !== csvHash) throw Error('已有 stardict.csv 与固定版校验值不同。');
    console.log('已核验并复用本地 stardict.csv');
    return;
  }
  mkdirSync(dirname(sourceFile),{recursive:true});
  const archive = join(sourceDir,'stardict.7z');
  const download = 'https://raw.githubusercontent.com/skywind3000/ECDICT/'+commit+'/stardict.7z';
  if (!existsSync(archive)) {
    const response = await fetch(download,{signal:AbortSignal.timeout(300000)});
    if (!response.ok) throw Error('ECDICT 下载失败，HTTP '+response.status);
    await pipeline(response.body,createWriteStream(archive+'.part'));
    if (await digest(archive+'.part') !== archiveHash) throw Error('下载包的 SHA-256 不匹配。');
    renameSync(archive+'.part',archive);
  }
  if (await digest(archive) !== archiveHash) throw Error('已有 stardict.7z 与固定版校验值不同。');
  const tar = spawn(process.platform === 'win32' ? 'tar.exe' : 'bsdtar',
    ['-xOf',archive,'stardict.csv'],{windowsHide:true,stdio:['ignore','pipe','inherit']});
  const closed = once(tar,'close');
  const [[code]] = await Promise.all([closed,pipeline(tar.stdout,createWriteStream(sourceFile+'.part'))]);
  if (code !== 0 || await digest(sourceFile+'.part') !== csvHash) throw Error('解压后的 stardict.csv 校验失败。');
  renameSync(sourceFile+'.part',sourceFile);
  console.log('已核验并解压 stardict.csv');
}

function dictionaries() {
  const heads = new Map(), indexes = new Map(), old = new Map();
  for (const id of ids) {
    for (const [key,entries] of Object.entries(readShard('open',id))) {
      const groups = entries.flatMap(entry => entry.pos_groups);
      const forms = new Set();
      for (const group of groups) if (ordinaryGroup(group)) for (const form of group.forms) {
        const word = keyOf(form.text);
        if (listsForm(group,word)) forms.add(word);
      }
      heads.set(key,{ordinary:groups.some(ordinaryGroup), forms});
    }
    for (const [key,roots] of Object.entries(readShard('open/index',id))) indexes.set(key,roots);
    for (const [key,entry] of Object.entries(readShard('',id))) old.set(key,entry);
  }
  return {heads,indexes,old};
}

function openCoverage(keys,{heads,indexes}) {
  let properOnly = false;
  let covered = '';
  for (const key of keys) for (const head of indexes.get(key) || []) {
    const info = heads.get(head);
    if (head === key && info.ordinary) return 'head';
    if (info.forms.has(key)) covered = 'form';
    else if (!info.ordinary) properOnly = true;
  }
  return covered || (properOnly ? 'proper' : '');
}

const focal = new Set(['viable','deplorable','deplore','deplored','deplores','deploring','guy code','aether','colbert','absotively','aikona','aibohphobia','asociality','bingeable','bioluminescence']);
async function scan() {
  const file = resolve(options.csv);
  const hash = await digest(file);
  if (file === resolve(sourceFile) && hash !== csvHash) throw Error('stardict.csv 与固定版校验值不同。');
  const fingerprint = {csv:hash, open:JSON.parse(readFileSync(join(dict,'open','meta.json'))).sha256,
    version:1};
  const previous = getState('input');
  if (previous && JSON.stringify(previous) !== JSON.stringify(fingerprint)) throw Error('输入词库与续跑记录不一致。');
  if (getState('scanDone')) { console.log('扫描已完成，复用进度。'); return; }
  setState('input',fingerprint);
  const lexicon = dictionaries();
  const progress = getState('scan') || {scanned:0, odHead:0, odForm:0, odRoot:0, properOnly:0,
    sourceEnglishAndChinese:0, sourceEnglishOnly:0, sourceChineseOnly:0, sourceNeither:0, examples:{}};
  const insert = db.prepare('INSERT INTO source (id,key,shard,word,en,zh,old,pos,base,ref,category,proper,common,priority) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const skipped = progress.scanned;
  let id = 0, fields, columns;
  let buffer = [];
  const commit = () => transaction(() => {
    for (const entry of buffer) insert.run(...entry);
    setState('scan',progress);
    buffer = [];
  });
  for (const row of parseCsv(readFileSync(file,'utf8'))) {
    if (!fields) {
      fields = Object.fromEntries(row.map((name,i) => [name,i]));
      columns = row.length;
      for (const field of ['word','definition','translation','exchange','pos','frq','bnc']) {
        if (!Object.hasOwn(fields,field)) throw Error('缺少 CSV 字段 '+field);
      }
      continue;
    }
    if (row.length !== columns) throw Error('CSV 记录列数异常：'+(id+1));
    if (++id <= skipped) continue;
    progress.scanned = id;
    const word = row[fields.word], keys = wordKeys(word), key = keys[0];
    const en = row[fields.definition].trim(), zh = row[fields.translation].trim();
    const exchange = row[fields.exchange], pos = row[fields.pos];
    let open = openCoverage(keys,lexicon);
    if (open === 'head' || open === 'form') {
      progress[open === 'head' ? 'odHead' : 'odForm']++;
      if (focal.has(key)) progress.examples[key] = {row:id, open, en, zh};
    } else {
      const old = lexicon.old.get(key);
      const extras = en || exchange.includes('0:') || /^[（(=＝]|(^|\s)(?:comb.form|suf\.)\s*=/iu.test(zh)
        ? references(key,en,zh,exchange) : {};
      const root = extras.englishForm || (!en && extras.chineseForm) || inflectionRoot(old);
      // If an English definition has an independent part of speech, don't
      // discard it on the strength of a form note in the Chinese field.
      const useRoot = root && (extras.englishForm || !en || extras.chineseForm && !/^(?:adj|adv|n)\./iu.test(en));
      if (useRoot && lexicon.heads.get(root)?.ordinary) {
        open = 'root';
        progress.odRoot++;
        if (focal.has(key)) progress.examples[key] = {row:id, open, root, en, zh};
      } else {
        const proper = open === 'proper';
        if (proper) progress.properOnly++;
        const chinese = hasHan(zh);
        const category = en ? (chinese ? 'bilingual' : 'blank') : (chinese ? 'chinese' : 'missing');
        progress[{bilingual:'sourceEnglishAndChinese',blank:'sourceEnglishOnly',chinese:'sourceChineseOnly',missing:'sourceNeither'}[category]]++;
        if (focal.has(key)) progress.examples[key] = {row:id, open, en, zh, candidate:extras.candidate, category};
        const oldZh = old?.[0] || '';
        if (key && (category !== 'chinese' || zh.replace(/\\n/gu,'\n') !== oldZh || extras.candidate || proper)) {
          const common = proper && commonEvidence(word,englishSenses(key,en,pos),zh);
          const rank = (focal.has(key) ? 1000000 : 0) + (Number(row[fields.frq]) || 0) +
            (Number(row[fields.bnc]) || 0) + Number(word === key);
          buffer.push([id,key,shardOf(key),word,en,zh,oldZh,pos,extras.candidate || '',extras.pointer || '',
            category,Number(proper),Number(common),rank]);
        }
      }
    }
    if (id % 25000 === 0) commit();
    if (id % 500000 === 0) console.log(now(), '已扫描', id);
  }
  commit();
  db.exec('CREATE INDEX IF NOT EXISTS source_key ON source(key); CREATE INDEX IF NOT EXISTS source_shard ON source(shard,key);');
  setState('scanDone',true);
  const {examples,...counts} = progress;
  console.log(JSON.stringify(counts));
}

function prepareSenses() {
  if (getState('prepared')) return;
  const lexicon = dictionaries();
  const related = db.prepare('SELECT * FROM source WHERE key=? ORDER BY priority DESC,id');
  const fromRow = db.prepare("SELECT * FROM source WHERE id>? AND (en<>'' OR base<>'' OR ref<>'' OR category='missing') ORDER BY id LIMIT 2048");
  const mark = db.prepare('UPDATE source SET canonical=?,alias=?,note=? WHERE id=?');
  const add = db.prepare('INSERT OR IGNORE INTO sense(row_id,no,part,domain,en,cache_key,status,reason,zh) VALUES(?,?,?,?,?,?,?,?,?)');
  const exists = key => lexicon.heads.get(key)?.ordinary || lexicon.old.has(key) ||
    related.all(key).some(row => row.en || hasHan(row.zh));
  let last = getState('preparedThrough') || 0;
  function resolveAlias(row,senses,ref) {
    if (row.base && exists(row.base)) {
      if (ref.englishForm || (!senses.length && ref.chineseForm)) return [row.base,1];
      const parent = related.all(row.base).flatMap(item => englishSenses(item.key,item.en,item.pos));
      if (senses.length && parent.length && senses.every(s => parent.some(p =>
        englishKey(s.en) === englishKey(p.en) && (!s.part || !p.part || posFamily(s.part) === posFamily(p.part))))) {
        return [row.base,1];
      }
    }
    if (row.ref && !senses.length && exists(row.ref) && chineseSenses(row.zh).length === 0) return [row.ref,2];
    return [];
  }
  for (;;) {
    const rows = fromRow.all(last);
    if (!rows.length) break;
    transaction(() => {
      for (const row of rows) {
        last = row.id;
        const rawSenses = englishSenses(row.key,row.en,row.pos);
        const ref = references(row.key,row.en,row.zh,'');
        const [target,kind] = resolveAlias(row,rawSenses,ref);
        if (target) { mark.run(target,kind,'',row.id); continue; }
        if (!rawSenses.length) {
          if (!chineseSenses(row.zh).length) mark.run('',0,row.base || row.ref ? '未找到可用的原形或跳转目标' : '中英文均无可用义项',row.id);
          continue;
        }
        const risks = [];
        if (rawSenses.length > 1) risks.push('多义或义项边界待核');
        if (technical(row.en,row.zh) || rawSenses.some(s => s.domain)) risks.push('专业义项待核');
        for (const [i,s] of rawSenses.entries()) {
          let state = 'queued', reason = risks.join('；'), zh = '';
          if (s.en.length > 430) { state = 'review'; reason = [reason,'英文过长，需核对义项边界'].filter(Boolean).join('；'); }
          if (row.key === 'deplore' && /^express strong disapproval of$/iu.test(s.en)) {
            state = 'approved'; zh = '强烈反对、谴责'; reason = '用户指定，按原英文义项核对';
            s.part = 'vt';
          }
          if (row.key === 'deplore' && /^regret strongly$/iu.test(s.en)) {
            state = 'covered'; reason = '已有悲悼、哀叹、深感遗憾，屈折条目也列有痛惜';
          }
          add.run(row.id,i+1,s.part,s.domain,s.en,JSON.stringify([s.part,s.domain,s.en]),state,reason,zh);
        }
      }
      setState('preparedThrough',last);
    });
  }
  db.exec('CREATE INDEX IF NOT EXISTS sense_queue ON sense(status,row_id,no);');
  setState('prepared',true);
  console.log(now(),'义项准备完成',db.prepare('SELECT status,COUNT(*) AS count FROM sense GROUP BY status').all());
}

function stats() {
  const progress = getState('scan');
  const statuses = Object.fromEntries(db.prepare('SELECT status,COUNT(*) AS n FROM sense GROUP BY status').all().map(row=>[row.status,row.n]));
  const assistant = Object.fromEntries(db.prepare("SELECT status,COUNT(*) AS n FROM sense WHERE origin='assistant' GROUP BY status")
    .all().map(row=>[row.status,row.n]));
  const added = Object.fromEntries(db.prepare(`SELECT category,COUNT(DISTINCT source.id) AS n
    FROM source JOIN sense ON source.id=sense.row_id WHERE status IN ('added','approved') GROUP BY category`)
    .all().map(row=>[row.category,row.n]));
  const blankFilled = db.prepare(`SELECT COUNT(DISTINCT source.id) AS n FROM source JOIN sense ON source.id=sense.row_id
    WHERE status IN ('added','approved') AND category='blank' AND TRIM(source.zh)=''`).get().n;
  const review = db.prepare(`SELECT COUNT(DISTINCT row_id) AS n FROM sense WHERE status='review'`).get().n;
  const missing = db.prepare("SELECT COUNT(*) AS n FROM source WHERE note<>''").get().n;
  const aliases = db.prepare('SELECT COUNT(*) AS n FROM source WHERE alias<>0').get().n;
  const properCommon = db.prepare('SELECT COUNT(*) AS n FROM source WHERE proper AND common').get().n;
  const examples = Object.fromEntries(Object.entries(progress.examples).map(([key,row])=>[key,{...row,en:row.en.slice(0,300)}]));
  return {...progress, examples, skipped:progress.odHead+progress.odForm+progress.odRoot,
    added, blankFilled, statuses, assistant, review, missing, aliases, properCommon};
}

function report() {
  const progress = stats();
  writeJson(join(work,'summary.json'),progress);
  const review = db.prepare(`SELECT source.id AS row,word,key,source.zh AS original,sense.no AS number,part,domain,
    sense.en,sense.zh AS suggested,status,reason,origin FROM sense JOIN source ON source.id=sense.row_id
    WHERE status IN ('review','queued') ORDER BY source.id,no`);
  const missing = db.prepare("SELECT id AS row,word,key,en,zh,base,ref,note FROM source WHERE note<>'' ORDER BY id");
  for (const [name,query] of [['review.jsonl',review],['missing.jsonl',missing]]) {
    const path = join(work,name);
    const chunks = [];
    writeFileSync(path+'.part','');
    for (const row of query.iterate()) {
      chunks.push(JSON.stringify(row)+'\n');
      if (chunks.length === 4096) {
        writeFileSync(path+'.part',chunks.join(''),{flag:'a'}); chunks.length = 0;
      }
    }
    if (chunks.length) writeFileSync(path+'.part',chunks.join(''),{flag:'a'});
    renameSync(path+'.part',path);
  }
  console.log(JSON.stringify(progress));
}

// The scan deliberately skips rows already present in the base dictionary.
// A label such as [网络] can be the only Chinese text in such a row.
function labelOnly(value) {
  const label = /^\[[^\]\n]+\]/u.exec(value);
  return !!label && !hasHan(value.slice(label[0].length));
}

function restoreBaseTargets(missing,targets) {
  if (!missing.size) return;
  // Recover the exact row IDs from the pinned CSV, including when reusing
  // an older scan. These temporary source rows roll back after installation.
  const insert = db.prepare("INSERT INTO source (id,key,shard,word,en,zh,old,pos,base,ref,category,proper,common,priority) VALUES (?,?,?,?,'',?,?,?,'','','chinese',0,0,?)");
  const byShard = new Map();
  let fields, id = 0;
  for (const row of parseCsv(readFileSync(sourceFile,'utf8'))) {
    if (!fields) {
      fields = Object.fromEntries(row.map((name,i)=>[name,i]));
      continue;
    }
    if (!missing.has(++id)) continue;
    const word = row[fields.word], key = wordKeys(word)[0];
    const zh = row[fields.translation].trim();
    if (!targets.has(key) || row[fields.definition].trim() || !labelOnly(zh))
      throw Error('增量义项未对应可补译的基础词头：'+id);
    const shard = shardOf(key);
    const rank = (Number(row[fields.frq]) || 0) + (Number(row[fields.bnc]) || 0) + Number(word === key);
    if (!byShard.has(shard)) byShard.set(shard,[]);
    byShard.get(shard).push({id,key,word,zh,pos:row[fields.pos],rank});
    missing.delete(id);
    if (!missing.size) break;
  }
  if (missing.size) throw Error('增量义项的原库记录不存在。');
  for (const [shard,rows] of byShard) {
    const local = readShard('',shard);
    for (const {id,key,word,zh,pos,rank} of rows) {
      const old = local[key]?.[0];
      if (old !== zh.replace(/\\n/gu,'\n')) throw Error('基础词库与补译词头不符：'+word);
      insert.run(id,key,shard,word,zh,old,pos,rank);
    }
  }
}

function installDelta(delta) {
  if (delta.format !== 1 || JSON.stringify(delta.input) !== JSON.stringify(getState('input')) ||
      !Array.isArray(delta.additions) || !delta.additions.length || !Array.isArray(delta.redirects))
    throw Error('增量与当前词库不匹配，请下载同版本附件。');
  const link = db.prepare('UPDATE source SET alias=?,canonical=? WHERE id=?');
  const find = db.prepare('SELECT 1 FROM source WHERE id=?');
  const seen = new Set();
  for (const {id,alias,canonical} of delta.redirects) {
    if (!Number.isSafeInteger(id) || seen.has(id) || ![0,1,2].includes(alias) ||
        typeof canonical !== 'string' || !!alias !== !!canonical || !link.run(alias,canonical,id).changes)
      throw Error('增量跳转记录无效。');
    seen.add(id);
  }
  const missing = new Set();
  const additions = delta.additions.map(({row_id,no,part,domain,zh}) => {
    const key = row_id+'-'+no;
    if (!Number.isSafeInteger(row_id) || row_id<1 || !Number.isSafeInteger(no) || no<1 || seen.has(key) ||
        ![part,domain,zh].every(s=>typeof s==='string') || !hasHan(zh))
      throw Error('增量义项无效或重复：'+key);
    if (!find.get(row_id)) missing.add(row_id);
    seen.add(key);
    return {row_id,no,part,domain,zh,origin:'assistant'};
  });
  publish(additions,missing);
}

// A matching directory name only identifies the intended generation. Files
// may have gone missing or changed since the last successful installation.
function installShards(stage,location) {
  if (!existsSync(location)) return renameSync(stage,location);
  mkdirSync(join(location,'original'),{recursive:true});
  let repaired = 0;
  for (const id of ids) for (const folder of ['original','']) {
    const name = join(folder,id+'.json.gz');
    const source = join(stage,name), dest = join(location,name);
    const expected = readFileSync(source);
    const matches = () => {
      const file = statSync(dest,{throwIfNoEntry:false});
      if (file && !file.isFile()) throw Error('补译分片路径被占用，请检查 ' + dest);
      return file?.size === expected.length && readFileSync(dest).equals(expected);
    };
    if (matches()) continue;
    // Same-volume replacement keeps every other shard usable on failure.
    renameSync(source,dest);
    if (!matches()) throw Error('补译分片修复校验失败：'+name);
    repaired++;
  }
  rmSync(stage,{recursive:true});
  if (repaired) console.log('已修复并校验',repaired,'个补译分片。');
}

function publish(delta,missing = new Set()) {
  if (!Array.isArray(delta) || !delta.length || db.prepare("SELECT 1 FROM sense WHERE status='added' AND origin<>'assistant' LIMIT 1").get())
    throw Error('补译来源不符合公开版。');

  const targets = new Set(Array.from(db.prepare('SELECT DISTINCT canonical FROM source WHERE alias<>0').iterate(),r=>r.canonical));
  restoreBaseTargets(missing,targets);
  const summary = stats();
  const select = db.prepare('SELECT * FROM source WHERE shard=? ORDER BY key,priority DESC,id');
  const additions = db.prepare("SELECT * FROM sense WHERE status='approved' ORDER BY row_id,no");
  const byRow = new Map();
  for (const sense of [...additions.iterate(), ...delta || []]) {
    if (!byRow.has(sense.row_id)) byRow.set(sense.row_id,[]);
    byRow.get(sense.row_id).push(sense);
  }
  const target = join(dict,'supplement');
  const stage = mkdtempSync(join(work,'shards-'));
  const hash = createHash('sha256');
  const published = {originalEntries:0, supplementEntries:0, supplementSenses:0, redirects:0, originalBytes:0, supplementBytes:0};
  const credits = {assistant:0,hy:0,approved:0};
  mkdirSync(join(stage,'original'),{recursive:true});
  function save(folder,id,rows) {
    const file = id+'.json.gz';
    const data = gzipSync(JSON.stringify(rows),{level:5});
    writeFileSync(join(stage,folder,file),data);
    hash.update(data);
    return data.length;
  }
  for (const id of ids) {
    const original = Object.create(null), supplement = Object.create(null);
    for (const row of select.iterate(id)) {
      const {key} = row;
      // When multiple records share the spelling, keep additional ordinary
      // senses in the supplement and prefer an ordinary original entry.
      if (hasHan(row.zh) && chineseSenses(row.zh).length && row.zh.replace(/\\n/gu,'\n') !== row.old && !original[key]) {
        original[key] = [linesOf(row.zh).join('\n')];
      }
      const changes = (byRow.get(row.id) || []).sort((a,b) => Number(!!a.domain)-Number(!!b.domain));
      const entry = supplement[key] || {};
      const ordinaryChinese = row.proper && row.word === key && technical('',row.zh) &&
        !/(?:人名|地名|姓氏|[一座个]城市)/u.test(row.zh);
      if (row.common || row.proper && changes.length || ordinaryChinese) entry.common = true;
      if (row.alias && !entry.lemma && !entry.add?.length) {
        entry.lemma = row.canonical;
        if (row.alias === 2) entry.spelling = true;
      }
      for (const s of changes) {
        // An independent sense for the same spelling wins over a redirect.
        delete entry.lemma;
        delete entry.spelling;
        const credit = s.origin === 'assistant' ? 'assistant' : s.status === 'approved' ? 'approved' : null;
        if (!credit) throw Error('不允许的补译来源。');
        const sense = [s.part || headingPart(key,row.en),s.domain,s.zh,credit];
        const list = entry.add ||= [];
        if (!list.some(existing => existing[0] === sense[0] && existing[1] === sense[1] &&
            overlapsChinese(sense[2],[{part:existing[0],zh:existing[2]}],sense[0]))) list.push(sense);
      }
      // The reviewed gloss supersedes a label and a fragment, e.g. "[网络] ies".
      // An explicit empty base keeps the raw row intact but out of saved cards.
      if (changes.length && targets.has(key) && labelOnly(row.old)) entry.base = [];
      if (key === 'deplore' && entry.add?.some(s => s[3] === 'approved')) {
        entry.base = [['vt','','悲悼、哀叹、深感遗憾、痛惜']];
      }
      if (Object.keys(entry).length) supplement[key] = entry;
    }
    published.originalEntries += Object.keys(original).length;
    for (const entry of Object.values(supplement)) {
      if (entry.lemma) published.redirects++;
      if (!entry.add?.length) continue;
      published.supplementEntries++;
      published.supplementSenses += entry.add.length;
      for (const sense of entry.add) credits[sense[3]]++;
    }
    published.originalBytes += save('original',id,original);
    published.supplementBytes += save('',id,supplement);
  }
  if (delta && (credits.hy || credits.assistant !== delta.length))
    throw Error('补译来源或数量核对失败，保留原有安装。');
  const generation = 'v'+hash.digest('hex').slice(0,24);
  mkdirSync(target,{recursive:true});
  const location = join(target,generation);
  installShards(stage,location);
  const input = getState('input');
  const models = [];
  if (credits.assistant) models.push('ChatGPT');
  const meta = {version:1,generation,shards:ids.length,source:sourceRef,sourceCsvSha256:input.csv,
    model:models.join(', '),assistantSenses:credits.assistant,credits,
    ...published};
  writeJson(join(target,'meta.json'),meta);
  writeJson(join(work,'published.json'),{...summary, ...meta});
  console.log(JSON.stringify(meta));
}

try {
  if (deltaMode) {
    if (resolve(options.csv) !== resolve(sourceFile)) throw Error('增量仅适用于指定版本的官方原库。');
    if (!existsSync(join(dict,'open','meta.json')) || !existsSync(join(dict,'meta.json')))
      throw Error('请先按 README 安装两套基础词库。');
    if (command === 'install-delta' && !existsSync(deltaFile)) throw Error('请把 ECDICT-ChatGPT-delta.json.gz 放在项目根目录。');
    await prepareSource();
    await scan();
    prepareSenses();
    {
      const delta = JSON.parse(gunzipSync(readFileSync(deltaFile),{maxOutputLength:32*1024*1024}));
      db.exec('BEGIN');
      try { installDelta(delta); } finally { db.exec('ROLLBACK'); }
    }
  }
  else if (command === 'source') await prepareSource();
  else if (command === 'scan') { await scan(); prepareSenses(); }
  else {
    if (!getState('scanDone')) throw Error('请先完成整个 CSV 的扫描。');
    if (command === 'report') report();
  }
} finally {
  db.close();
}
