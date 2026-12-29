// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
const assert = require('node:assert/strict');
const path = require('node:path');
const fixture = require('./fixture.cjs');

module.exports = async function sources({browser,origin,out}) {
  const context = await browser.newContext({baseURL:origin,locale:'zh-CN',viewport:{width:1320,height:800},serviceWorkers:'block'});
  context.setDefaultTimeout(9000);
  const errors = [];
  context.on('page',page => page.on('pageerror',err => errors.push(err.message)));
  await context.route('**/*',route => {
    const url = route.request().url();
    if (url.startsWith(origin+'/') || /^(data:|blob:)/.test(url)) return route.continue();
    errors.push(url);
    return route.abort();
  });
  const page = await context.newPage();
  const shot = (name,tab=page) => tab.screenshot({path:path.join(out,'source-'+name+'.png')});
  const pdf = buffer => ({name:'同名读物.pdf',mimeType:'application/pdf',buffer});
  const line = 'The forest is quiet.';
  const a = pdf(fixture(16,true,[line,'Forests are vast.','Please look up the meaning of this',
    'word before you leave.','One.','Two.','Three.','Four.','Five.',line]));
  const b = pdf(fixture(9));
  const saved = () => page.evaluate(async () => (await import('/storage.mjs')).records.all());
  async function book(n,tab=page) {
    await tab.waitForFunction(n => document.querySelectorAll('.pdf-page').length === n &&
      document.getElementById('file-kind').textContent === '浏览器副本',n);
  }
  async function jump(n) {
    await page.fill('#page',String(n));
    await page.press('#page','Enter');
    await page.waitForSelector('.pdf-page[data-page="'+n+'"][data-rendered=true]');
  }
  async function choose(n,part,occurrence=0) {
    const span = page.locator('.pdf-page[data-page="'+n+'"] .textLayer span').filter({hasText:part}).nth(occurrence);
    await span.scrollIntoViewIfNeeded();
    const box = await span.evaluate(el => {
      const start = el.textContent.indexOf('forest');
      const range = new Range();
      range.setStart(el.firstChild,start);
      range.setEnd(el.firstChild,start+6);
      const r = range.getBoundingClientRect();
      return {x:r.x+r.width/2,y:r.y+r.height/2};
    });
    await page.mouse.dblclick(box.x,box.y);
    await page.waitForSelector('#card');
  }
  async function save(count) {
    await page.keyboard.press('Control+Enter');
    await page.waitForSelector('#card',{state:'hidden'});
    await page.waitForSelector('#count:text-is("'+count+'")');
  }
  async function highlighted(n,tab=page,group='pdf-source') {
    await tab.waitForFunction(([n,group])=>{
      const range = [...CSS.highlights.get(group)][0];
      return range?.startContainer.parentElement.closest('.pdf-page')?.dataset.page === String(n);
    },[n,group]);
    return tab.evaluate(group => [...CSS.highlights.get(group)].map(r => {
      const range = new Range();
      range.setStart(r.startContainer,r.startOffset);
      range.setEnd(r.endContainer,r.endOffset);
      const rect = range.getBoundingClientRect();
      const v = document.querySelector('#viewport').getBoundingClientRect();
      const layer = r.startContainer.parentElement.closest('.textLayer');
      return {value:range.toString(),visible:rect.top >= v.top && rect.bottom <= v.bottom &&
        rect.left >= v.left && rect.right <= v.right,run:[...layer.querySelectorAll('span')].indexOf(r.startContainer.parentElement)};
    }),group);
  }
  try {
    await page.goto('/');
    await page.waitForSelector('.textLayer span');
    await page.setInputFiles('#pdf-input',a);
    await book(16);
    await choose(1,line,1);
    await page.waitForSelector('#save:enabled');
    assert.equal(await page.inputValue('#word'),'forest');
    assert.equal(await page.inputValue('#sentence'),line);
    assert.equal(await page.inputValue('#source-chapter'),'Introduction');
    const definitions = await page.locator('button.choice').evaluateAll(list => list.map(b=>b.definition));
    assert.ok(definitions.length > 2);
    const all = await page.inputValue('#definition');
    for (const [key,value] of [['ArrowDown',definitions[0]],['ArrowDown',definitions[1]],
         ['ArrowUp',definitions[0]],['3',definitions[2]],['0',all],['2',definitions[1]]]) {
      await page.keyboard.press(key);
      assert.equal(await page.inputValue('#definition'),value,key);
    }
    await page.fill('#sentence','Edited example');
    await page.press('#sentence','ArrowDown');
    await page.press('#sentence','1');
    assert.equal(await page.inputValue('#definition'),definitions[1]);
    await save(1);
    const [first] = await saved();
    assert.equal(first.anchor.quote,'forest');
    assert.equal(first.chapter,'Introduction');
    await jump(4);
    await choose(4,'forest');
    await save(2);
    assert.equal((await saved())[1].chapter,'Introduction › Methods');
    await jump(14);
    await choose(14,'forest');
    await save(3);
    assert.equal((await saved())[2].chapter,'Appendix');
    await page.setInputFiles('#pdf-input',b);
    await book(9);
    await choose(1,'forest',1);
    await page.fill('#source-chapter','自选章节');
    await save(4);
    const second = (await saved())[3];
    assert.notEqual(second.bookId,first.bookId);
    await page.selectOption('#book-filter','id:'+first.bookId);
    assert.equal(await page.locator('.entry').count(),3);
    await page.selectOption('#chapter-filter',{label:'Introduction'});
    assert.equal(await page.locator('.entry').count(),2);
    await page.selectOption('#chapter-filter',{label:'Introduction › Methods'});
    assert.equal(await page.locator('.entry').count(),1);
    await page.fill('#search','no-match');
    await page.click('#reset-search');
    assert.equal(await page.locator('.entry').count(),4);
    await page.reload();
    await book(9);
    await page.click('#toggle-highlights');
    await page.locator('.entry .origin').last().click();
    await book(16);
    const [source] = await highlighted(1);
    assert.equal(source.value,line);
    assert.ok(source.run >= 9 && source.visible);
    assert.equal((await highlighted(1,page,'pdf-current'))[0].value,'forest');
    await shot('original');
    await page.click('#plus');
    assert.equal((await highlighted(1))[0].run,source.run);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>CSS.highlights.get('pdf-source').size),0);
    console.log('PASS: shortcut choices, typing guards, immediate saves, nested chapters, exact second sentence across same-name books, reload and zoom');

    await choose(1,line,1);
    await page.keyboard.press('Control+f');
    assert.equal(await page.inputValue('#pdf-query'),'forest');
    await page.fill('#pdf-query','FOREST');
    await page.waitForSelector('#find-count span:text-is("1 / 16")');
    assert.match(await page.textContent('#find-status'),/1 页无文字/);
    await page.keyboard.press('Enter');
    assert.equal((await highlighted(1,page,'pdf-current'))[0].run,source.run);
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.press('Shift+Enter');
    assert.ok((await highlighted(16,page,'pdf-current'))[0].visible);
    assert.ok(await page.locator('.pdf-page canvas').count() < 6);
    await page.click('#find-count');
    assert.equal(await page.locator('#find-results button').count(),16);
    await shot('search');
    await page.locator('#find-results button').nth(9).click();
    await highlighted(10,page,'pdf-current');
    await page.uncheck('#find-whole');
    await page.waitForSelector('#find-count span:text-is("1 / 17")');
    await page.fill('#pdf-query','nonexistent');
    await page.waitForSelector('#find-status:has-text("未找到")');
    await page.fill('#pdf-query','forest');
    await page.fill('#pdf-query','walked');
    await page.waitForSelector('#find-count span:text-is("1 / 14")');
    await page.setViewportSize({width:360,height:740});
    await page.waitForTimeout(180);
    assert.ok((await highlighted(3,page,'pdf-current'))[0].visible);
    await page.click('#find-count');
    await shot('mobile');
    assert.ok(await page.locator('#pdf-find').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await page.click('#find-close');
    assert.equal(await page.evaluate(()=>CSS.highlights.get('pdf-match').size),0);
    await page.setViewportSize({width:1320,height:800});
    await page.waitForTimeout(180);
    console.log('PASS: full PDF text search includes distant mixed-size pages, ignores image-only pages, wraps, filters, replaces and clears matches');

    const [words] = await Promise.all([context.waitForEvent('page'),page.click('#all-words')]);
    await words.waitForSelector('.term');
    await words.selectOption('#book-filter','id:'+second.bookId);
    await words.selectOption('#chapter-filter',{label:'自选章节'});
    assert.equal(await words.locator('.term').count(),1);
    await words.click('.source-link:visible');
    await book(9);
    assert.match((await highlighted(1))[0].value,/We walked/);
    await words.bringToFront();
    await words.selectOption('#book-filter','id:'+first.bookId);
    await words.selectOption('#chapter-filter',{label:'Appendix'});
    await shot('filtered',words);
    await words.click('#open-review');
    await words.selectOption('#review-source','id:'+first.bookId);
    await words.selectOption('#review-chapter',{label:'Introduction › Methods'});
    assert.equal(await words.textContent('#scheduled-count'),'1');
    await words.click('#close-review');
    await words.setViewportSize({width:360,height:740});
    await words.click('.mobile-source');
    await book(16);
    assert.ok((await highlighted(14))[0].visible);
    const direct = await context.newPage();
    await direct.goto('/#source='+second.id);
    await book(9,direct);
    await highlighted(1,direct);
    await direct.evaluate(async id => {
      const {shelf} = await import('/reading-store.mjs');
      await shelf.remove(await shelf.get(id));
    },first.bookId);
    await direct.goto('/#source='+first.id);
    await direct.waitForSelector('#reconnect[open]');
    async function locate(file) {
      const [picker] = await Promise.all([direct.waitForEvent('filechooser'),direct.click('#locate')]);
      await picker.setFiles(file);
    }
    await locate(b);
    await direct.waitForSelector('#resume-help:has-text("内容与收藏时不同")');
    await locate({...a,name:'新文件名.pdf'});
    await book(16,direct);
    assert.equal((await highlighted(1,direct))[0].run,source.run);
    const legacy = await direct.evaluate(async ([first,second]) => {
      const {records} = await import('/storage.mjs');
      const ids = [];
      for (const [book,page] of [[first,4],[second,3]]) {
        ids.push(await records.save({bookId:book.bookId,filename:book.filename,page,word:'walked',
          definition:'过去式',sentence:'We walked through the forest.'}));
      }
      return Promise.all(ids.map(id => records.get(id)));
    },[first,second]);
    const table = await context.newPage();
    await table.goto('/vocab.html');
    await table.waitForSelector('.term');
    await table.selectOption('#book-filter','id:'+first.bookId);
    await table.selectOption('#chapter-filter',{label:'Introduction › Methods'});
    assert.equal(await table.locator('.term').count(),2);
    await table.selectOption('#book-filter','id:'+second.bookId);
    await table.selectOption('#chapter-filter','page:3');
    assert.equal(await table.textContent('.term'),'walked');
    assert.deepEqual((await saved()).slice(-2),legacy);
    await direct.goto('/#source='+legacy[0].id);
    assert.equal((await highlighted(4,direct)).map(h=>h.value).join(''),'We walked through the forest.');
    await direct.setInputFiles('#pdf-input',pdf(fixture(95)));
    await book(95,direct);
    await direct.click('#find-toggle');
    await direct.fill('#pdf-query','forest');
    await direct.waitForSelector('#find-count span:text-is("1 / 95")');
    await direct.click('#find-count');
    assert.equal(await direct.locator('#find-results button').count(),60);
    await direct.locator('#find-results').evaluate(el => { el.scrollTop = el.scrollHeight; });
    await direct.locator('#find-results button').nth(94).click();
    assert.ok((await highlighted(95,direct,'pdf-current'))[0].visible);
    await direct.setInputFiles('#pdf-input',b);
    await book(9,direct);
    assert.equal(await direct.isVisible('#pdf-find'),false);
    assert.equal(await direct.evaluate(()=>CSS.highlights.get('pdf-match').size),0);
    await direct.setViewportSize({width:1440,height:900});
    await direct.waitForSelector('#find-toggle span');
    await direct.uncheck('#keep-copy');
    await direct.evaluate(async data => {
      const dir = await navigator.storage.getDirectory();
      const file = await dir.getFileHandle('链接读物.pdf',{create:true});
      const writer = await file.createWritable();
      await writer.write(new Uint8Array(data));
      await writer.close();
      window.showOpenFilePicker = async () => [file];
    },[...fixture(8,true)]);
    await direct.click('#open');
    await direct.waitForSelector('#file-kind:text-is("关联原文件")');
    const linked = await direct.evaluate(async () => {
      const {records} = await import('/storage.mjs');
      const {prefs} = await import('/reading-store.mjs');
      FileSystemHandle.prototype.queryPermission = async () => 'prompt';
      FileSystemHandle.prototype.requestPermission = async () => 'granted';
      return records.save({word:'walked',definition:'过去式',sentence:'We walked through the forest.',
        page:7,filename:'链接读物.pdf',bookId:prefs.get('last')});
    });
    await direct.click('#help');
    await direct.click('#open-sample');
    await direct.waitForSelector('#sample-badge');
    await direct.goto('/#source='+linked);
    await direct.waitForSelector('#grant');
    assert.match(await direct.textContent('#resume-file'),/第 7 页/);
    await direct.click('#grant');
    assert.ok((await highlighted(7,direct,'pdf-current'))[0].visible);
    await shot('linked',direct);
    assert.deepEqual(errors,[]);
    console.log('PASS: read-only legacy outline lookup, chapterless page filters, old sentence jump, batched results and document change');
    console.log('PASS: vocabulary and review chapter filters, original reader and standalone source links, missing copy, wrong file refusal, renamed original and linked-file reauthorization');
  } catch (error) {
    await shot('error').catch(()=>{});
    throw error;
  } finally { await context.close(); }
};
