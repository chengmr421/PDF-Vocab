import assert from 'node:assert/strict';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

const root = fileURLToPath(new URL('..',import.meta.url));
const temp = join(root,'tmp','pdf-vocab');
mkdirSync(temp,{recursive:true});
const sandbox = mkdtempSync(join(temp,'server-license-'));
const licenses = ['NOTICE.txt','CC-BY-SA-4.0.txt'];
mkdirSync(join(sandbox,'scripts','open-dictionary'),{recursive:true});
copyFileSync(join(root,'server.mjs'),join(sandbox,'server.mjs'));
for (const name of licenses) {
  copyFileSync(join(root,'scripts','open-dictionary',name),join(sandbox,'scripts','open-dictionary',name));
}
const origin = 'http://localhost:8765';
let child;
async function start() {
  const env = {...process.env};
  delete env.DEEPL_AUTH_KEY;
  child = spawn(process.execPath,['server.mjs'],{cwd:sandbox,env,windowsHide:true,stdio:['ignore','ignore','inherit']});
  for (let i=0; i<60; i++) {
    if (child.exitCode !== null) throw Error('license test server failed to start');
    if (await fetch(origin+'/api/status').then(r=>r.ok,()=>false)) return;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('license test server did not become ready');
}
async function stop() {
  if (child && child.exitCode === null) {
    const exited = once(child,'exit');
    child.kill();
    await exited;
  }
  child = null;
}
try {
  if (await fetch(origin+'/api/status').then(()=>true,()=>false)) throw Error('stop the service on port 8765 before testing');
  await start();
  for (const name of licenses) {
    const path = '/dictionary/open/'+name;
    const response = await fetch(origin+path);
    assert.equal(response.status,200);
    assert.equal(await response.text(),readFileSync(join(sandbox,'scripts','open-dictionary',name),'utf8'));
    assert.equal((await fetch(origin+path,{method:'HEAD'})).status,200);
  }
  for (const path of ['/scripts/open-dictionary/NOTICE.txt','/scripts/open-dictionary/CC-BY-SA-4.0.txt','/dictionary/open/other.txt']) {
    assert.equal((await fetch(origin+path)).status,404);
  }
  await stop();
  mkdirSync(join(sandbox,'public','dictionary','open'),{recursive:true});
  for (const name of licenses) {
    const installed = readFileSync(join(sandbox,'scripts','open-dictionary',name),'utf8')+'\nInstalled test copy.\n';
    writeFileSync(join(sandbox,'public','dictionary','open',name),installed);
  }
  await start();
  for (const name of licenses) {
    const response = await fetch(origin+'/dictionary/open/'+name);
    assert.equal(response.status,200);
    assert.equal(await response.text(),readFileSync(join(sandbox,'public','dictionary','open',name),'utf8'));
  }
  console.log('PASS: both license links use fixed safe fallbacks when absent and installed copies when present');
} finally {
  await stop();
}
