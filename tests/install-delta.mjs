// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
// Optional offline integration test. Uses a disposable copy of the inputs,
// never the live progress database or published dictionary as an output.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {shardOf} from '../public/core.mjs';
import {checkWordForms} from './supplement-forms.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const temp = join(root,'tmp','pdf-vocab');
mkdirSync(temp,{recursive:true});
const copy = mkdtempSync(join(temp,'test-install-'));
const ids = Array.from({length:128},(_,i)=>i.toString(16).padStart(2,'0')+'.json.gz');
function input(name) {
  const dest = join(copy,name);
  mkdirSync(dirname(dest),{recursive:true});
  copyFileSync(join(root,name),dest);
}
const target = join(copy,'public','dictionary','supplement');
const args = ['scripts/complete-ecdict.mjs','install-delta'];
function install() {
  execFileSync(process.execPath,args,{cwd:copy,stdio:'inherit',windowsHide:true});
  const meta = JSON.parse(readFileSync(join(target,'meta.json')));
  assert.match(meta.generation,/^v[a-f0-9]{24}$/);
  const hash = createHash('sha256');
  for (const id of ids) for (const folder of ['original','']) {
    hash.update(readFileSync(join(target,meta.generation,folder,id)));
  }
  assert.equal('v'+hash.digest('hex').slice(0,24),meta.generation);
  return meta;
}
try {
  for (const name of ['scripts/complete-ecdict.mjs','scripts/ecdict-senses.mjs',
    'public/core.mjs','public/dictionary-matching.mjs','public/dictionary/meta.json',
    'public/dictionary/open/meta.json','tmp/pdf-vocab/sources/stardict.csv','ECDICT-ChatGPT-delta.json.gz']) input(name);
  for (const id of ids) for (const folder of ['','open/','open/index/']) input('public/dictionary/'+folder+id);
  const meta = install();
  const delta = JSON.parse(gunzipSync(readFileSync(join(copy,'ECDICT-ChatGPT-delta.json.gz'))));
  assert.equal(meta.sourceCsvSha256,delta.input.csv);
  assert.deepEqual(meta.credits,{assistant:delta.additions.length,hy:0,approved:1});
  assert.equal(meta.supplementSenses,delta.additions.length+1);
  const dir = join(target,meta.generation);
  checkWordForms(dir);
  const healthy = join(dir,ids[5]), modified = statSync(healthy).mtimeMs;
  renameSync(join(dir,shardOf('abacate')+'.json.gz'),join(copy,'held.gz'));
  const original = join(dir,'original',ids[1]);
  const bytes = readFileSync(original);
  bytes[bytes.length-1] ^= 1;
  writeFileSync(original,bytes);
  writeFileSync(join(dir,ids[3]),'truncated');
  assert.deepEqual(install(),meta);
  assert.deepEqual(install(),meta);
  assert.equal(statSync(healthy).mtimeMs,modified);
  console.log('PASS: fresh install, missing, corrupt and truncated shards, unchanged reinstall, all 256 files verified');
  // A directory in place of a shard cannot safely be repaired. Refuse to
  // publish on failure without removing the obstruction or the old manifest.
  const manifest = join(target,'meta.json'), published = statSync(manifest).mtimeMs;
  const blocked = join(dir,ids[7]);
  renameSync(blocked,join(copy,'blocked.gz'));
  mkdirSync(blocked);
  assert.throws(() => execFileSync(process.execPath,args,{cwd:copy,stdio:'pipe',windowsHide:true}),
    error => error.status !== 0 && String(error.stderr).includes('补译分片路径被占用'));
  assert.ok(statSync(blocked).isDirectory());
  assert.equal(statSync(manifest).mtimeMs,published);
  assert.deepEqual(JSON.parse(readFileSync(manifest)),meta);
  console.log('PASS: blocked repair fails without publishing or removing the conflicting directory');
} finally {
  assert.equal(dirname(realpathSync.native(copy)),realpathSync.native(temp));
  rmSync(copy,{recursive:true,force:true});
}
