// Windows integration check for an EXE built from the public source ZIP.
// No desktop changes, network calls, pre-existing install, or listening port needed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

assert.equal(process.platform, 'win32', 'Windows required');
assert.ok(process.argv[2], 'node tests/installer.mjs path/to/PDF-Vocab-Setup.exe');
const exe = resolve(process.argv[2]);
assert.ok(existsSync(exe));
const root = fileURLToPath(new URL('../', import.meta.url));
const temp = join(root, 'tmp', 'pdf-vocab');
mkdirSync(temp, {recursive:true});
const dir = mkdtempSync(join(temp, 'setup-'));
const app = join(dir, '中文 测试');
const env = {...process.env, SETUP_EXE:exe, TEMP:dir, TMP:dir};
env.Path = dirname(process.execPath) + ';' + process.env.Path;
const shell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
function run(target, options = {}) {
  const check = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-Command', `
    $ErrorActionPreference='Stop'
    [Console]::OutputEncoding=[Text.Encoding]::UTF8
    $null=[Reflection.Assembly]::LoadFrom($env:SETUP_EXE)
    if ([PdfVocab.Installer]::InPlace) { throw 'Expected a standalone installer' }
    $window=[PdfVocab.Window]::new()
    $window.Dispose()
    $job=[PdfVocab.Installer]::new($env:SETUP_TEST, $false, ($env:SETUP_DICT -eq '1'), $false)
    $job.Install()
  `], {cwd:dir, windowsHide:true, encoding:'utf8', timeout:30000,
    env:{...env, SETUP_TEST:target, SETUP_DICT:options.badInput ? '1':'0'}});
  assert.ifError(check.error);
  if (options.error) {
    assert.notEqual(check.status, 0);
    assert.match(check.stderr, options.error);
  } else assert.equal(check.status, 0, check.stderr);
}

const occupied = join(dir, 'occupied');
mkdirSync(occupied);
writeFileSync(join(occupied,'keep'), 'untouched');
run(occupied, {error:/空文件夹/});
assert.equal(readFileSync(join(occupied,'keep'),'utf8'), 'untouched');
assert.equal(existsSync(join(occupied,'start.cmd')), false);
console.log('PASS: refused to overwrite a nonempty folder');

run(app);
for (const path of ['start.cmd','install.cmd','public/assets/sample.pdf','scripts/installer/mark.ico']) {
  assert.deepEqual(readFileSync(join(app,path)),readFileSync(join(root,path)));
}
const server = base => readFileSync(join(base,'server.mjs'),'utf8').replace(/\r\n/g,'\n');
assert.equal(server(app),server(root));
for (const path of ['runtime/node.exe','public/dictionary/meta.json','public/vendor/pdfjs/standard_fonts','deepl.key']) {
  assert.equal(existsSync(join(app,path)),false);
}
writeFileSync(join(app,'my-notes.txt'), 'keep');
run(app);
assert.equal(readFileSync(join(app,'my-notes.txt'),'utf8'), 'keep');
console.log('PASS: reader-only install, Chinese path with spaces, binary integrity and reinstall');

const broken = join(app,'tmp','pdf-vocab','sources','SHA256SUMS.txt');
writeFileSync(broken, 'invalid');
run(app, {badInput:true, error:/校验不符/});
assert.equal(readFileSync(broken,'utf8'), 'invalid');
assert.equal(existsSync(join(app,'public/dictionary/open/meta.json')),false);
writeFileSync(join(app,'start.cmd'), 'user edits');
run(app, {error:/已有文件被修改/});
assert.equal(readFileSync(join(app,'start.cmd'),'utf8'), 'user edits');
console.log('PASS: rejected a bad checksum, retained modified files');
