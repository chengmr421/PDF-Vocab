// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
const assert = require('node:assert/strict');
const fixture = require('./fixture.cjs');

// Reuse the real server and the isolated browser profile from e2e.cjs.
module.exports = async function readingTests({page, restart, shot}) {
  function pdf(n, outline=false, name='同名书.pdf') {
    return {name, mimeType:'application/pdf',buffer:fixture(n,outline)};
  }
  async function waitPage(n) {
    await page.waitForFunction(num => {
      const slot = document.querySelector('.pdf-page[data-page="'+num+'"]');
      return document.getElementById('page').value === String(num) &&
        slot?.dataset.rendered === 'true' && slot.getBoundingClientRect().top < innerHeight &&
        slot.getBoundingClientRect().bottom > document.getElementById('viewport').getBoundingClientRect().top;
    },n);
  }
  async function waitBook(total, n, kind = '浏览器副本') {
    await page.waitForFunction(({total,kind})=>document.querySelectorAll('.pdf-page').length===total &&
      document.getElementById('file-kind').textContent === kind,{total,kind});
    await waitPage(n);
  }
  async function jump(n) {
    await page.fill('#page',String(n));
    await page.press('#page','Enter');
    await waitPage(n);
  }
  async function frame(n) {
    return page.locator('.pdf-page[data-page="'+n+'"]').boundingBox();
  }
  async function samePosition(n,expected) {
    await waitPage(n);
    await page.waitForTimeout(140);
    const value = await frame(n);
    for (const key of ['x','y','width','height']) assert.ok(Math.abs(expected[key]-value[key])<2,
      'page '+n+' '+key+' from '+expected[key]+' to '+value[key]);
  }
  async function activeSource() {
    return page.evaluate(async()=>{
      const {shelf,prefs} = await import('/reading-store.mjs');
      const source = await shelf.source(prefs.get('last'));
      return source instanceof Blob ? 'copy' : source?.kind || 'empty';
    });
  }

  await page.setInputFiles('#pdf-input',pdf(65,true));
  await waitBook(65,1);
  await page.selectOption('#zoom','150%');
  await jump(49);
  await page.waitForTimeout(160);
  await page.locator('#viewport').evaluate(el => { el.scrollTop += 213; el.scrollLeft += 46; });
  await page.waitForTimeout(100);
  const point = await frame(49);
  assert.ok(point.y<0);
  assert.equal(await activeSource(),'copy');
  await page.click('#bookmarks');
  assert.equal(await page.getAttribute('#tab-outline','aria-pressed'),'true');
  await page.click('#tab-mine');
  await page.fill('#mark-name','例题与分析');
  await page.press('#mark-name','Enter');
  await page.waitForSelector('.mark-open:has-text("例题与分析")');
  await page.click('.mark-edit');
  await page.fill('#mark-name','第二章 · 例题');
  await page.click('#mark-save');
  await page.waitForSelector('.mark-open:has-text("第二章 · 例题")');
  await shot('bookmarks');
  await page.reload();
  await waitBook(65,49);
  await samePosition(49,point);
  assert.equal(await page.textContent('#percent'),'150%');
  page = await restart(49);
  await waitBook(65,49);
  await samePosition(49,point);
  console.log('PASS: exact horizontal, vertical and zoom restore on reload and full browser restart');
  await page.selectOption('#zoom','75%');
  await jump(3);
  await page.waitForTimeout(150);
  await page.click('#bookmarks');
  assert.equal(await page.isVisible('#outline-pane'),true);
  await page.click('#tab-mine');
  await page.click('.mark-open:has-text("第二章 · 例题")');
  await samePosition(49,point);
  await page.click('#bookmarks');
  assert.equal(await page.getAttribute('#tab-outline','aria-pressed'),'true');
  assert.equal(await page.isVisible('#mine-pane'),false);
  await page.waitForFunction(()=>document.querySelectorAll('.outline-page:not(:empty)').length===3);
  assert.deepEqual(await page.locator('.outline-open').evaluateAll(links=>links.map(b=>
    [b.querySelector('.outline-title').textContent,b.querySelector('.outline-page')?.textContent || ''])),
    [['Introduction','第 1 页'],['Methods','第 3 页'],['Appendix','第 5 页'],['Website','']]);
  assert.equal(await page.locator('.outline-open:has-text("Website")').isDisabled(),true);
  await shot('outline');
  await page.fill('#outline-filter','methods');
  await page.waitForSelector('.outline-open:has-text("Appendix")',{state:'detached'});
  await page.waitForSelector('.outline-open:has-text("Methods") .outline-page:has-text("第 3 页")');
  await page.click('.outline-open:has-text("Methods") .outline-page');
  await waitPage(3);
  const offset = await page.evaluate(()=>{
    const el=document.querySelector('.pdf-page[data-page="3"]');
    return (document.getElementById('viewport').scrollTop + parseFloat(getComputedStyle(document.getElementById('paper')).paddingTop)-el.offsetTop)/el.offsetHeight;
  });
  assert.ok(Math.abs(offset - 178/690) < .005, 'XYZ outline position: '+offset);
  await page.click('#bookmarks');
  await page.fill('#outline-filter','');
  await page.click('.outline-open:has-text("Appendix")');
  await waitPage(5);
  console.log('PASS: default outline, numbered nested, XYZ and named destinations, filter, bookmarks and external action ignored');

  await page.setInputFiles('#pdf-input',pdf(10));
  await waitBook(10,1);
  await page.click('#bookmarks');
  await page.waitForSelector('#mark-count:has-text("0")');
  assert.equal(await page.getAttribute('#tab-outline','aria-pressed'),'true');
  await page.waitForSelector('#outline-list:has-text("没有内置目录")');
  await page.click('#hide-marks');
  await jump(4);
  await page.click('#recent');
  await page.waitForSelector('.recent-open:has-text("/ 65 页")');
  await shot('recent');
  await page.click('.recent-open:has-text("/ 65 页")');
  await waitBook(65,5);
  await page.click('#bookmarks');
  await page.click('#tab-mine');
  await page.click('.mark-open:has-text("第二章 · 例题")');
  await samePosition(49,point);
  await page.setInputFiles('#pdf-input',pdf(65,true,'已改名.pdf'));
  await page.waitForSelector('#filename:has-text("已改名")');
  await waitBook(65,49);
  await samePosition(49,point);
  await page.click('#bookmarks');
  await page.click('#tab-mine');
  await page.click('.mark-remove');
  await page.click('#confirm-action');
  await page.waitForSelector('#mark-count:has-text("0")');
  await page.reload();
  await waitBook(65,49);
  await page.click('#bookmarks');
  await page.waitForSelector('#mark-count:has-text("0")');
  await page.click('#hide-marks');
  await page.click('#recent');
  assert.equal(await page.locator('.recent-open:has-text("/ 65 页")').count(),1);
  await page.click('.recent-open:has-text("/ 10 页")');
  await waitBook(10,4);
  await page.click('#recent');
  await page.locator('.recent-row.is-current .recent-remove').click();
  await page.click('#confirm-action');
  await page.waitForSelector('.recent-open:has-text("/ 10 页")',{state:'detached'});
  await page.click('#history [data-close]');
  await page.waitForSelector('#sample-badge');
  await page.reload();
  await page.waitForSelector('#sample-badge');
  assert.equal(await page.textContent('#count'),'1');
  console.log('PASS: independent same-name PDFs, rename, per-document progress, mark removal, history removal leaves vocabulary intact');

  await page.click('#bookmarks');
  assert.equal(await page.getAttribute('#tab-outline','aria-pressed'),'true');
  await page.waitForSelector('.outline-open:has-text("Beneath the Surface")');
  assert.equal(await page.locator('.outline-open').count(),6);
  await shot('sample-outline');
  await page.click('.outline-open:has-text("Beneath the Surface")');
  await waitPage(2);
  await page.click('#bookmarks');
  await page.click('#tab-mine');
  await page.click('#mark-save');
  await page.waitForSelector('.mark-open:has-text("页首")');
  await shot('sample-mark');
  await page.click('#hide-marks');
  // Use a real FileSystemFileHandle within this test profile only. Substitute
  // the chooser, not the storage, byte-reading or resume implementation.
  await page.uncheck('#keep-copy');
  await page.evaluate(async data => {
    const dir = await navigator.storage.getDirectory();
    const handle = await dir.getFileHandle('关联.pdf',{create:true});
    const output = await handle.createWritable();
    await output.write(new Uint8Array(data));
    await output.close();
    window.showOpenFilePicker = async()=>[handle];
  },[...fixture(12)]);
  await page.click('#open');
  await waitBook(12,1,'关联原文件');
  assert.equal(await activeSource(),'file');
  await jump(7);
  await page.reload();
  await waitBook(12,7,'关联原文件');
  assert.equal(await page.isChecked('#keep-copy'),false);
  await page.addInitScript(()=>{
    // Simulate an expired read grant and a subsequent explicit user grant.
    FileSystemHandle.prototype.queryPermission = async()=> 'prompt';
    FileSystemHandle.prototype.requestPermission = async()=> 'granted';
  });
  await page.reload();
  await page.waitForSelector('#grant');
  assert.match(await page.textContent('#resume-file'),/第 7 页/);
  await page.click('#grant');
  await waitBook(12,7,'关联原文件');
  await page.evaluate(async()=>{ const dir = await navigator.storage.getDirectory(); await dir.removeEntry('关联.pdf'); });
  await page.reload();
  await page.click('#grant');
  await page.waitForSelector('#resume-help:has-text("移动")');
  await page.click('#reconnect [data-close]');
  await page.check('#keep-copy');
  console.log('PASS: real file handle storage without a copy, simulated chooser and reauthorization, missing source prompt');
  for (const width of [390,865,1080,1280]) {
    await page.setViewportSize({width,height:800});
    await page.waitForTimeout(180);
    await page.click('#bookmarks');
    await page.waitForSelector('#marks-panel');
    const geometry = await page.evaluate(()=>Object.fromEntries(['.top','.toolbar','#marks-panel'].map(sel=>{
      const node = document.querySelector(sel);
      return [sel,[node.scrollWidth-node.clientWidth, node.getBoundingClientRect().right - innerWidth]];
    })));
    for (const [sel,[overflow,right]] of Object.entries(geometry)) {
      assert.ok(overflow<=1 && right<=1,sel+' at '+width+': '+JSON.stringify(geometry));
    }
    if (width===390) await shot('mobile');
    await page.click('#hide-marks');
  }
  console.log('PASS: reader controls fit 390, 865, 1080 and 1280 px viewports');
  for (const [width,height] of [[1280,720],[390,800],[390,560]]) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(180);
    if (width<850) await page.click('#show-notes');
    await page.click('#manual');
    await page.fill('#word','obsession');
    await page.waitForSelector('.od-sense');
    const sizes = await page.evaluate(()=>['#card','#form-body','#lookup-body'].map(sel=>{
      const el=document.querySelector(sel);
      return [sel,el.scrollWidth-el.clientWidth,el.getBoundingClientRect().right-innerWidth];
    }));
    for (const [sel,overflow,right] of sizes) assert.ok(overflow<=1 && right<=1,sel+' at '+width+' '+JSON.stringify(sizes));
    await page.click('#show-pairs');
    await page.locator('.od-choice').nth(2).click();
    assert.match(await page.inputValue('#definition'),/令人沉迷的事物/);
    const editor = await page.locator('#definition').boundingBox();
    const save = await page.locator('#save').boundingBox();
    assert.ok(editor.y + editor.height <= save.y, 'editor stays above save on '+width+'x'+height);
    await shot('dictionary-'+width+'x'+height);
    await page.click('#dismiss');
    if (width<850) await page.click('#hide-notes');
  }
  console.log('PASS: card and editor fit laptop and compact viewports');
};
