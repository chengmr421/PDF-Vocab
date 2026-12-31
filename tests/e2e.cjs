// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
// Run with Node 22+, Playwright Core, and a locally installed Chrome or Edge.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const root = path.resolve(__dirname, '..');
const temp = path.join(root, 'tmp', 'pdf-vocab');
fs.mkdirSync(temp, {recursive:true});
for (const key of ['TEMP','TMP','TMPDIR']) process.env[key] = temp;
for (const key of ['XDG_CACHE_HOME','NODE_COMPILE_CACHE','PLAYWRIGHT_BROWSERS_PATH','npm_config_cache']) {
  process.env[key] = path.join(temp, key);
}
const {chromium} = require('playwright-core');
const out = fs.mkdtempSync(path.join(temp, 'e2e-'));
const origin = 'http://localhost:8765';
const pdfName = '野外笔记,第 1 章.pdf';
const local = path.join(out, pdfName);
const executablePath = process.env.APP_BROWSER || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
].find(f => fs.existsSync(f));
const faults = [], remote = [];
let app, page, server;
fs.writeFileSync(local, require('./fixture.cjs')());
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));

async function launch(expected = 1) {
  app = await chromium.launchPersistentContext(path.join(out, 'profile'), {
    executablePath, headless:true, locale:'zh-CN', viewport:{width:1440,height:900},
    acceptDownloads:true, downloadsPath:path.join(out,'downloads'), artifactsDir:path.join(out,'artifacts'),
    tracesDir:path.join(out,'traces'), serviceWorkers:'block',
    args:['--no-proxy-server','--disable-background-networking','--disable-breakpad','--disable-crash-reporter',
      '--disk-cache-dir=' + path.join(out,'cache'),'--crash-dumps-dir=' + path.join(out,'dumps')]
  });
  await app.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(origin + '/') || /^(data:|blob:)/.test(url)) return route.continue();
    remote.push(url);
    return route.abort();
  });
  page = app.pages()[0] || await app.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', err => { console.log('page error:',err.message); faults.push(err.message); });
  page.on('console', msg => { if (msg.type() === 'error') faults.push(msg.text()); });
  page.on('response', r => { if (r.status() >= 400) faults.push(r.status() + ' ' + r.url()); });
  await page.goto(origin + '/');
  await page.waitForSelector('.pdf-page[data-page="'+expected+'"][data-rendered="true"] .textLayer span:has-text("forest")');
  await page.waitForFunction(n=>document.getElementById('page').value===String(n),expected);
}
async function shot(label) { await page.screenshot({path:path.join(out, label+'.png')}); }
async function count(n) { await page.waitForFunction(num => document.querySelector('#count').textContent === String(num), n); }
async function selectLine(offset, length, baseline) {
  // Drive the mouse using the PDF's own coordinates, independent of the HTML text layer.
  const b = await page.locator('.pdf-page').first().boundingBox();
  const k = b.width / 576;
  const x = b.x + (45 + offset * 9.6) * k;
  const y = b.y + (baseline - 5) * k;
  await page.mouse.move(x+1, y);
  await page.mouse.down();
  await page.mouse.move(x+length*9.6*k-1, y, {steps:16});
  await page.mouse.up();
  await page.waitForSelector('#card');
  await page.waitForFunction(() => !document.querySelector('#dictionary-result').textContent.includes('正在查询'));
}
async function run() {
  const {parseCsv} = await import('../public/core.mjs');
  if (process.argv.includes('--reuse-server')) {
    const localJS = fs.readFileSync(path.join(root,'public/reader.mjs'),'utf8');
    assert.equal(await (await fetch(origin + '/reader.mjs')).text(),localJS);
  } else {
    if (await fetch(origin + '/api/status').then(()=>true,()=>false)) throw Error('请先停止占用 8765 端口的服务，或指定 --reuse-server 测试已启动的同一项目。');
    const env = {...process.env};
    delete env.DEEPL_AUTH_KEY;
    server = spawn(process.execPath, ['server.mjs'], {cwd:root, env, windowsHide:true, stdio:['ignore','pipe','inherit']});
    for(let i=0; i<60; i++) {
      if (server.exitCode !== null) throw Error('本地服务未能启动');
      if(await fetch(origin + '/api/status').then(r=>r.ok,()=>false)) break;
      await wait(100);
    }
  }
  assert.equal((await fetch(origin + '/deepl.key')).status,404);
  assert.equal((await fetch(origin + '/server.mjs')).status,404);
  assert.equal((await fetch(origin + '/api/translate',{method:'POST',headers:{Origin:'https://example.invalid'}})).status,403);
  console.log('Output:',out);
  await launch();
  console.log('Browser:',app.browser().version(),executablePath);
  if (process.argv.includes('--privacy-only')) return await require('./privacy.cjs')({browser:app.browser(),origin});
  if (process.argv.includes('--families-only')) return await require('./families.cjs')({browser:app.browser(),origin,out});
  if (process.argv.includes('--learning-only')) return await require('./learning.cjs')({browser:app.browser(),origin,out});
  if (process.argv.includes('--fsrs-only')) return await require('./fsrs.cjs')({browser:app.browser(),origin,out});
  if (process.argv.includes('--difficulty-only')) return await require('./difficulty.cjs')({browser:app.browser(),origin,out});
  if (!process.argv.some(flag => ['--study-only','--sources-only','--known-only','--preview-only'].includes(flag))) {
    await require('./folder.cjs')({browser:app.browser(),origin,out});
    if (process.argv.includes('--folder-only')) return;
  }
  if (!process.argv.some(flag => ['--study-only','--sources-only','--known-only'].includes(flag))) {
    await require('./preview.cjs')({browser:app.browser(),origin,out});
    if (process.argv.includes('--preview-only')) return;
    await require('./difficulty.cjs')({browser:app.browser(),origin,out});
  }
  if (!process.argv.includes('--study-only') && !process.argv.includes('--sources-only')) {
    await require('./known.cjs')({browser:app.browser(),origin,out});
    if (process.argv.includes('--known-only')) return;
  }
  if (!process.argv.includes('--study-only')) await require('./sources.cjs')({browser:app.browser(),origin,out});
  if (process.argv.includes('--sources-only')) return;
  await require('./study.cjs')({browser:app.browser(),origin,out});
  await require('./fsrs.cjs')({browser:app.browser(),origin,out});
  if (process.argv.includes('--study-only')) return;
  await require('./extensions.cjs')(app.browser(),out);
  await require('./families.cjs')({browser:app.browser(),origin,out});
  await require('./learning.cjs')({browser:app.browser(),origin,out});
  await require('./privacy.cjs')({browser:app.browser(),origin});
  assert.equal(await page.locator('.pdf-page').count(),3);
  for (const n of [1,2,3]) {
    const selector = '.pdf-page[data-page="'+n+'"]';
    await page.locator(selector).scrollIntoViewIfNeeded();
    await page.waitForSelector(selector+'[data-rendered="true"] canvas');
    assert.ok(await page.locator(selector+' canvas').evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      for (let i=0; i<pixels.length; i+=4000) {
        if (pixels[i]<240 || pixels[i+1]<240 || pixels[i+2]<240) return true;
      }
      return false;
    }),'sample PDF page '+n+' must render non-blank content');
  }
  await page.locator('.pdf-page').first().scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.getElementById('page').value==='1');
  console.log('PASS: all three original sample PDF pages render non-blank canvases');
  await shot('start');
  const sample = await page.locator('.pdf-page').first().boundingBox();
  await page.mouse.dblclick(sample.x+221, sample.y+375);
  await page.waitForSelector('.choice');
  assert.equal(await page.inputValue('#word'),'forest');
  assert.match(await page.inputValue('#definition'),/森林/);
  assert.equal(await page.inputValue('#sentence'),'At first glance, a forest seems like a quiet place.');
  const noun = page.locator('.od-group[data-pos="noun"]').first();
  assert.match(await noun.locator('.od-head').innerText(),/英[\s\S]*fɒɹɪst[\s\S]*美[\s\S]*fɔɹəst/);
  assert.match(await page.textContent('#dictionary-result'),/Open Dictionary v2.0/);
  assert.match(await noun.locator('.od-head').textContent(),/名词.*forests/);
  assert.match(await noun.locator('.od-example').first().textContent(),/forest[\s\S]*森林/);
  assert.match(await noun.locator('.od-related').first().innerText(),/woodland/);
  assert.doesNotMatch(await noun.textContent(),/反义词/);
  await shot('sample-lookup');
  await page.locator('#od-nav button').first().click();
  assert.equal(await page.locator('#lookup-body').evaluate(n=>n.scrollTop),0);
  await page.locator('#od-nav button').nth(1).click();
  assert.ok(await page.locator('#lookup-body').evaluate(n=>n.scrollTop)>0);
  await page.click('#show-pairs');
  assert.equal(await page.locator('.od-example:visible').count(),0);
  await page.click('#show-pairs');
  assert.ok(await page.locator('.od-example:visible').count()>1);
  assert.equal(await page.inputValue('#sentence'),'At first glance, a forest seems like a quiet place.');
  await page.click('#dismiss');
  await page.waitForSelector('.pdf-page[data-page="2"] .textLayer span');
  await page.mouse.move(sample.x+150, sample.y+180);
  await page.mouse.wheel(0,770);
  await page.waitForFunction(()=>document.getElementById('viewport').scrollTop>720);
  const pages = await page.locator('.pdf-page').evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect().toJSON()));
  assert.ok(pages[0].bottom>140 && pages[1].top<650 && pages[1].top>pages[0].bottom);
  await shot('continuous');
  await page.locator('#viewport').evaluate(v => {v.scrollTop=620});
  await page.waitForFunction(()=>document.querySelector('#page').value==='1');
  const partiallyVisible = await page.locator('.pdf-page[data-page="2"]').boundingBox();
  await page.mouse.dblclick(partiallyVisible.x+145,partiallyVisible.y+104);
  await page.waitForSelector('#card');
  assert.match(await page.textContent('#source-note'),/第 2 页/);
  assert.equal(await page.inputValue('#page'),'1');
  await page.fill('#definition','跨页测试');
  await page.click('#save');
  await count(1);
  assert.match(await page.textContent('.entry .origin'),/第 2 页/);
  await page.click('.remove');
  await page.click('#confirm-action');
  await count(0);
  await page.mouse.move(sample.x+180,sample.y+160);
  await page.mouse.wheel(0,490);
  await page.waitForFunction(()=>document.querySelector('#page').value==='2');
  await page.waitForTimeout(160);
  const second = await page.locator('.pdf-page[data-page="2"]').boundingBox();
  await page.mouse.dblclick(second.x+135,second.y+375);
  await page.waitForSelector('#card');
  assert.match(await page.textContent('#source-note'),/第 2 页/);
  await page.click('#dismiss');
  console.log('PASS: continuous mouse wheel scroll across page boundary, source page 2, bilingual details');
  const chooser = page.waitForEvent('filechooser');
  await page.click('#open');
  await (await chooser).setFiles(local);
  await page.waitForSelector('.textLayer span:has-text("We walked")');
  assert.equal(await page.textContent('#filename'),pdfName);
  await page.click('#plus');
  await page.waitForFunction(()=>document.querySelector('#percent').textContent==='110%');
  await page.waitForSelector('.pdf-page[data-page="1"] .textLayer span:has-text("We walked")');
  const notesToggle = page.locator('#show-notes');
  const readerWidth = () => page.locator('#reader').evaluate(el => el.clientWidth);
  const splitWidth = await readerWidth();
  assert.equal(await notesToggle.innerText(),'隐藏生词本');
  await notesToggle.click();
  assert.equal(await notesToggle.getAttribute('aria-expanded'),'false');
  assert.equal(await page.isVisible('#notes'),false);
  assert.equal(await page.isVisible('#shade'),false);
  assert.equal(await readerWidth(),page.viewportSize().width);
  await selectLine(20,6,116);
  assert.equal(await page.inputValue('#word'),'forest');
  assert.equal(await page.inputValue('#sentence'),'We walked through a forest at dawn.');
  assert.match(await page.inputValue('#definition'),/森林/);
  console.log('PASS: real PDF chooser, zoom, mouse selection, offline dictionary, second matching sentence');
  await noun.locator('.choice').nth(1).click();
  assert.match(await page.inputValue('#definition'),/密集的一大片/);
  await noun.locator('.choice').first().click();
  const definition='n. 森林, 林区\n又称 "林地"';
  const sentence='We walked through a forest at dawn.\nHe said, "Look!"';
  await page.fill('#definition', definition);
  await page.fill('#sentence', sentence);
  await page.click('#save');
  await count(1);
  await page.reload();
  await count(1);
  assert.equal(await page.isVisible('#notes'),false);
  assert.equal(await notesToggle.innerText(),'显示生词本');
  await page.click('#focus');
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#notes'),false);
  await notesToggle.press('Enter');
  assert.equal(await notesToggle.getAttribute('aria-expanded'),'true');
  assert.equal(await page.isVisible('#notes'),true);
  assert.equal(await readerWidth(),splitWidth);
  console.log('PASS: hide sidebar, save while hidden, preserve preference across reload and focus mode, restore width');
  assert.equal(await page.textContent('.entry h3'),'forest');
  assert.equal(await page.textContent('.entry .meaning'),definition);
  assert.equal(await page.textContent('.entry .example'),sentence);
  assert.equal(await page.textContent('.entry .origin'),pdfName+' · 第 1 页');
  await page.waitForSelector('.pdf-page[data-page="1"][data-rendered="true"] .textLayer span:has-text("forest")');
  assert.equal(await page.textContent('#filename'),pdfName);
  assert.equal(await page.textContent('#percent'),'110%');
  await shot('after-reload');
  await page.click('.reopen');
  await page.waitForSelector('.od-example:has-text("forest")');
  assert.equal(await page.inputValue('#definition'), definition);
  assert.equal(await page.inputValue('#sentence'), sentence);
  await page.click('#dismiss');
  const event = page.waitForEvent('download');
  await page.click('#export');
  await page.click('#csv-full');
  const file = await event;
  await file.saveAs(path.join(out, 'export.csv'));
  const buf = fs.readFileSync(path.join(out, 'export.csv'));
  assert.equal(buf.subarray(0,3).toString('hex'),'efbbbf');
  const rows = [...parseCsv(buf.toString('utf8'))];
  assert.deepEqual(rows,[['单词或短语','释义','原句','PDF 文件名','页码'],['forest',definition,sentence,pdfName,'1']]);
  console.log('PASS: save, reload, CSV download, BOM and five exact fields',buf.length,'bytes');
  await require('./vocab.cjs')({page,out,faults,expected:buf,definition});
  await app.close();
  await launch();
  await count(1);
  assert.equal(await page.textContent('.entry .meaning'),definition);
  await page.click('.modify');
  await page.fill('#definition','森林，林区（修改）');
  await page.click('#save');
  await page.waitForSelector('.meaning:has-text("修改")');
  await page.fill('#search','xyz');
  await page.waitForSelector('#no-results');
  await page.click('#reset-search');
  await page.click('.remove');
  await page.click('#confirm-action');
  await count(0);
  await page.reload();
  await page.waitForSelector('.pdf-page[data-page="1"][data-rendered="true"] .textLayer span:has-text("forest")');
  await count(0);
  const direct = await app.newPage();
  direct.setDefaultTimeout(6000);
  await direct.goto(origin+'/vocab.html');
  await direct.waitForSelector('#empty-words:has-text("还没有收藏的生词")');
  assert.equal(await direct.isDisabled('#export-words'),true);
  await direct.click('#reader-link');
  await direct.waitForSelector('#reader');
  assert.equal(direct.url(),origin+'/');
  await direct.close();
  console.log('PASS: browser restart with same profile, edit, search, delete, reload and empty review page');
  await page.click('#manage');
  await page.setInputFiles('#csv-input', {name:'bad.csv',mimeType:'text/csv',buffer:Buffer.from('word,definition\nhello,你好\nbad,')});
  await page.waitForSelector('#import-status.error');
  assert.equal(await page.textContent('#custom-total'),'0 词条');
  await page.setInputFiles('#csv-input', {name:'ok.csv',mimeType:'text/csv',buffer:Buffer.from('\ufeffword,definition\r\nlook up,"查询, 查阅"\r\npalebluesky,"蓝天\n""浅蓝"""')});
  await page.waitForSelector('#import-status:has-text("已导入 2")');
  await page.click('#settings [data-close]');
  await page.reload();
  await page.waitForSelector('.pdf-page[data-page="1"][data-rendered="true"] .textLayer span:has-text("forest")');
  // The same file is now already open after refresh. Wait for a genuinely
  // new document before interacting with the text of the dropped file.
  const oldFrame = await page.locator('.pdf-page').first().elementHandle();
  await page.evaluate(({name, data})=>{
    const dt=new DataTransfer();
    dt.items.add(new File([new Uint8Array(data)],name,{type:'application/pdf'}));
    for (const action of ['dragover','drop']) document.dispatchEvent(new DragEvent(action,{bubbles:true,cancelable:true,dataTransfer:dt}));
  }, {name:pdfName, data:[...fs.readFileSync(local)]});
  await page.waitForFunction(frame => !frame.isConnected, oldFrame);
  await page.waitForSelector('.textLayer span:has-text("We walked")');
  await require('./open-dictionary.cjs')({app,page,out,shot,origin,pdfName,selectLine,count});
  await selectLine(7,7,154);
  assert.equal(await page.inputValue('#word'),'look up');
  assert.equal(await page.inputValue('#definition'),'查询, 查阅\nv 抬头看,情况好转,重新联系,查找信息');
  assert.equal(await page.inputValue('#sentence'),'Please look up the meaning of this word before you leave.');
  await page.click('#dismiss');
  await selectLine(5,11,214);
  assert.equal(await page.inputValue('#word'),'palebluesky');
  assert.equal(await page.inputValue('#definition'),'蓝天\n"浅蓝"');
  await page.click('#dismiss');
  await page.click('#next');
  await page.waitForSelector('#notice:has-text("OCR")');
  await page.waitForSelector('.pdf-page[data-page="2"] canvas');
  const rgb=await page.locator('.pdf-page[data-page="2"] canvas').evaluate(c=>[...c.getContext('2d').getImageData(c.width*.2,c.height*.2,1,1).data]);
  assert.ok(rgb[1]>rgb[0] && rgb[1]<248, 'bitmap was painted');
  await shot('scan');
  await page.click('#manual');
  assert.equal(await page.inputValue('#source-page'),'2');
  await page.fill('#word','manual phrase');
  await page.fill('#definition','手动录入');
  await page.click('#save');
  await count(1);
  assert.match(await page.textContent('.origin'),/第 2 页/);
  await page.fill('#page','1'); await page.press('#page','Enter');
  await page.waitForSelector('.pdf-page[data-page="1"] .textLayer span');
  await page.waitForFunction(()=>document.querySelector('#page').value==='1' && document.querySelector('#notice').hidden);
  await page.click('.origin');
  await page.waitForFunction(()=>document.querySelector('#page').value==='2' && !document.querySelector('#notice').hidden);
  console.log('PASS: drag-and-drop, CSV validation/import, phrase and multiline context, scanned bitmap, OCR hint, manual entry, page jump');
  await page.click('#manual');
  await page.fill('#word','happy');
  await page.waitForSelector('.od-related:has-text("sad")');
  const adjective = page.locator('.od-group[data-pos="adj"]').first();
  assert.match(await adjective.locator('.od-forms').innerText(),/happier/);
  assert.match(await adjective.innerText(),/近义词[\s\S]*cheerful/);
  assert.match(await adjective.innerText(),/反义词[\s\S]*unhappy/);
  await shot('happy');
  await page.fill('#word','ran');
  await page.waitForSelector('#od-matches button[aria-pressed=true] strong:text-is("run")');
  assert.match(await page.inputValue('#definition'),/奔跑/);
  await page.click('#od-matches button:has(strong:text-is("ran"))');
  await page.waitForSelector('.od-gloss:has-text("run 的过去式")');
  assert.equal(await page.inputValue('#definition'),'v run 的过去式');
  assert.equal(await page.locator('.od-related').count(),0);
  await page.fill('#word','because');
  const adv = page.locator('.od-group[data-pos="adv"]');
  await adv.locator('.od-rare > summary').click();
  await adv.locator('.od-choice').nth(1).click();
  assert.equal(await page.inputValue('#definition'),'adv 因为；由于');
  assert.equal(await page.locator('.od-choice[aria-pressed="true"]').count(),1);
  await page.click('#collect-all');
  await page.click('#collect-all');
  assert.equal(await adv.locator('.od-choice').nth(1).getAttribute('aria-pressed'),'true');
  await page.click('#dismiss');
  await page.click('#manual');
  await page.fill('#word','evening');
  await page.waitForSelector('.od-gloss:has-text("傍晚")');
  await page.click('.od-rare > summary');
  await page.waitForSelector('.od-caption:has-text("暂无短译")');
  assert.equal(await page.locator('.od-rare button.od-choice').count(),0);
  assert.equal(await page.inputValue('#definition'),'n 傍晚；晚上');
  await page.fill('#word','run');
  await page.waitForSelector('.od-group[data-pos="verb"] .od-forms:has-text("running")',{state:'attached'});
  assert.match(await page.locator('.od-group[data-pos="verb"] .od-forms').first().textContent(),/过去式[\s\S]*ran/);
  await page.click('#dismiss');
  await page.click('#manage');
  const csvExtra='word,definition,uk,us,pos,example,translation,forms\r\n'+
    'tidenote,潮汐笔记,taɪdnəʊt,taɪdnoʊt,n,This is my tidenote.,这是我的潮汐笔记。,复数 tidenotes';
  await page.setInputFiles('#csv-input',{name:'extra.csv',mimeType:'text/csv',buffer:Buffer.from(csvExtra)});
  await page.waitForSelector('#import-status:has-text("已导入 1")');
  await page.click('#settings [data-close]');
  await page.click('#manual');
  await page.fill('#word','tidenote');
  await page.waitForSelector('#example-en:has-text("tidenote")');
  assert.match(await page.innerText('#example-zh'),/我的潮汐笔记/);
  assert.match(await page.innerText('#word-forms'),/tidenotes/);
  assert.match(await page.innerText('#pronunciations'),/taɪdnəʊt/);
  assert.equal(await page.textContent('#related-words'),'');
  assert.equal(await page.isVisible('#collect-all'),false);
  assert.equal(await page.inputValue('#definition'),'n 潮汐笔记');
  await page.click('#save');
  await count(2);
  const tide = page.locator('.entry').first();
  assert.equal(await tide.locator('.phonetics').textContent(),'英/taɪdnəʊt/美/taɪdnoʊt/');
  await tide.locator('.remove').click();
  await page.click('#confirm-action');
  await count(1);
  console.log('PASS: native relations only, lemma, comparative, extended custom CSV and saved custom IPA');
  await page.setInputFiles('#pdf-input',{name:'Long.pdf',mimeType:'application/pdf',buffer:require('./fixture.cjs')(120)});
  await page.waitForFunction(()=>document.querySelectorAll('.pdf-page').length===120);
  async function jump(n) {
    await page.fill('#page',String(n));
    await page.press('#page','Enter');
  }
  async function rendered(n) {
    await page.waitForFunction(i => {
      const slot=document.querySelector('.pdf-page[data-page="'+i+'"]');
      return slot?.dataset.rendered === 'true' && slot.getBoundingClientRect().top<300 &&
        slot.getBoundingClientRect().bottom>125 && document.querySelector('#page').value === String(i);
    },n);
  }
  await jump(96); await rendered(96);
  await page.waitForTimeout(170);
  const wide = await page.locator('.pdf-page[data-page="96"]').boundingBox();
  assert.ok(wide.width > wide.height);
  await page.click('#plus');
  await rendered(96);
  await page.waitForTimeout(200);
  assert.equal(await page.inputValue('#page'),'96');
  await shot('mixed');
  await jump(8); await jump(89); await jump(50);
  await rendered(50);
  await page.waitForSelector('.pdf-page[data-page="50"] .textLayer span');
  assert.match(await page.textContent('.pdf-page[data-page="50"] .textLayer'),/Page 50/);
  assert.ok(await page.locator('.pdf-page canvas').count() <= 6);
  await jump(1);await rendered(1);
  await page.waitForSelector('.pdf-page[data-page="1"] .textLayer span:has-text("We walked")');
  assert.equal(await page.locator('.pdf-page[data-page="50"] canvas').count(),0);
  await page.selectOption('#zoom','50%');
  await page.click('#minus');
  await jump(120);
  await page.waitForSelector('.pdf-page[data-page="120"][data-rendered="true"]');
  await page.click('#prev');
  await page.waitForFunction(()=>document.querySelector('#page').value === '119');
  await page.click('#next');
  await page.waitForFunction(()=>document.querySelector('#page').value === '120');
  console.log('PASS: 120 mixed-size pages, fast jumps, zoom anchoring, eviction, rerender and last-page navigation');
  await require('./reading.cjs')({page,shot,restart: async n => {
    await app.close();
    await launch(n);
    return page;
  }});
  await require('./ecdict-supplement.cjs')({app,page,origin,selectLine,count});
  await require('./regressions.cjs')({browser:app.browser(),origin});
  assert.deepEqual(faults,[]);
  assert.deepEqual(remote,[]);
  console.log('PASS: no outside browser requests, no page errors');
}
run().catch(async error => {
  console.error(error);
  if (page && !page.isClosed()) {
    console.error(await page.locator('body').innerText().catch(()=>'')); await shot('failure').catch(()=>{});
  }
  process.exitCode=1;
}).finally(async()=>{
  if (app) await app.close().catch(()=>{});
  if (server && server.exitCode === null) {
    const done = once(server,'exit'); server.kill(); await done;
  }
});
