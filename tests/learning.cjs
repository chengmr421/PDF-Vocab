// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const fixture = require('./fixture.cjs');

module.exports = async function learning({browser,origin,out}) {
  const context = await browser.newContext({baseURL:origin,locale:'zh-CN',viewport:{width:1380,height:850},
    serviceWorkers:'block',acceptDownloads:true});
  const errors = [];
  context.setDefaultTimeout(11000);
  context.on('page',tab => tab.on('pageerror',e => errors.push(e.message)));
  await context.route('**/*',route => {
    const url = route.request().url();
    if (url.startsWith(origin+'/') && !url.includes('/translate') || /^(blob:|data:)/.test(url)) return route.continue();
    errors.push(url);
    return route.abort();
  });
  const page = await context.newPage();
  const shot = (tab,name) => tab.screenshot({path:path.join(out,'learning-'+name+'.png')});
  const snapshot = tab => tab.evaluate(async () => (await import('/storage.mjs')).studyStore.snapshot());
  const history = tab => tab.evaluate(async () => (await import('/storage.mjs')).studyStore.history('forest'));
  async function open(name,lines) {
    await page.setInputFiles('#pdf-input',{name,mimeType:'application/pdf',buffer:Buffer.from(fixture(5,true,lines).toString().replaceAll('through the forest','through the garden'))});
    await page.waitForSelector('#filename:text-is("'+name+'")');
    await page.waitForSelector('#file-kind:text-is("浏览器副本")');
    await page.waitForSelector('.textLayer span:has-text("'+lines[0].split(' ')[1]+'")');
  }
  async function pick(word) {
    const layer = page.locator('.pdf-page[data-page="1"] .textLayer span').filter({hasText:word}).first();
    const [x,y] = await layer.evaluate((el,word) => {
      const pos = el.textContent.indexOf(word), range = new Range();
      range.setStart(el.firstChild,pos);
      range.setEnd(el.firstChild,pos+word.length);
      const r = range.getBoundingClientRect();
      return [r.x+r.width/2,r.y+r.height/2];
    },word);
    await page.mouse.dblclick(x,y);
    await page.waitForSelector('#card #save:enabled');
    assert.equal(await page.inputValue('#word'),word);
  }
  async function exportOne(tab) {
    const [download] = await Promise.all([tab.waitForEvent('download'),tab.click('#export-filtered').then(() => tab.click('#csv-full'))]);
    const csv = await fs.readFile(await download.path(),'utf8');
    assert.match(csv,/forest/);
    assert.doesNotMatch(csv,/"plan"/);
    assert.match(csv,/森林/);
  }
  try {
    await page.goto('/');
    await page.waitForSelector('#sample-badge');
    await open('A.pdf',['A viable forest is growing.','The plan will last.']);
    await pick('forest');
    const original = await page.inputValue('#definition');
    await page.click('#compact-toggle');
    assert.ok(await page.isVisible('#compact-result'));
    assert.ok(!await page.isVisible('#lookup-body'));
    assert.match(await page.innerText('#compact-gloss'),/森林/);
    assert.match(await page.innerText('#compact-ipa'),/f/);
    await shot(page,'compact');
    await page.click('#save');
    await page.waitForSelector('#count:text-is("1")');
    assert.equal((await snapshot(page)).items[0].definition,original);
    await pick('plan');
    assert.ok(await page.isVisible('#compact-result'));
    await page.click('#compact-toggle');
    await page.click('#save');
    await page.waitForSelector('#count:text-is("2")');
    await page.fill('#search','forest');
    await exportOne(page);
    await page.fill('#search','');
    await page.click('#appearance-toggle');
    await page.click('#theme-options [data-theme="warm"]');
    assert.equal(await page.inputValue('#page-color'),'#f5ebd4');
    await page.click('#theme-options [data-theme="night"]');
    await page.fill('#page-color','#253232');
    await page.locator('#page-brightness').press('ArrowLeft');
    await shot(page,'night');
    await page.reload();
    await page.waitForSelector('body[data-theme="night"] #paper.reverse-ink .textLayer span');
    await page.click('#appearance-toggle');
    assert.equal(await page.inputValue('#page-color'),'#253232');
    assert.equal(await page.inputValue('#page-brightness'),'80');
    await page.check('#page-original');
    assert.ok(!await page.locator('#paper').evaluate(e=>e.classList.contains('adjusted')));
    await page.uncheck('#page-original');
    await page.keyboard.press('Escape');
    await pick('viable');
    await shot(page,'night-card');
    await page.click('#dismiss');
    await page.click('#appearance-toggle');
    await page.click('#reset-appearance');
    await page.keyboard.press('Escape');
    console.log('PASS: compact dictionary preserves full saved text, reader export and night mode preferences');

    await page.evaluate(async () => {
      const {studyStore} = await import('/storage.mjs');
      for (const word of ['viable','viable','forest','forest','forest','forest']) await studyStore.lookup(word);
    });
    await page.click('#open-known');
    await page.waitForSelector('#recount-known:enabled');
    await page.click('[data-view="suspect"]');
    await page.waitForSelector('#known-rows th:text-is("viable")');
    await shot(page,'suspect');
    await page.click('#quiz-start');
    assert.equal(await page.innerText('#quiz-word'),'viable');
    await page.click('#quiz-reveal');
    await page.waitForSelector('#quiz-miss:visible');
    assert.match(await page.innerText('#quiz-answer'),/可行/);
    await page.click('#quiz-miss');
    await page.waitForFunction(()=>document.querySelector('#quiz-word').textContent!=='viable');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#known-rows td span:text-is("未通过")');
    await page.click('#known-rows button:text-is("自测")');
    await page.click('#quiz-reveal');
    await page.click('#quiz-pass');
    await page.click('#quiz-finish');
    await page.waitForSelector('#suspect-count:text-is("0")');
    await page.keyboard.press('Escape');
    await page.reload();
    await page.waitForSelector('.textLayer span');
    await page.click('#open-known');
    await page.click('[data-view="suspect"]');
    await page.waitForSelector('#recount-known:enabled');
    assert.equal(await page.innerText('#suspect-count'),'0');
    await page.keyboard.press('Escape');
    console.log('PASS: detecting repeated lookups, first quiz, exclusion, retesting and persistence');

    await open('B.pdf',['Silent forests cover the hills.','Water reaches the valley.']);
    await page.click('#open-preview');
    await page.waitForSelector('#preview-practice:enabled');
    await page.fill('#preview-query','forest');
    const [v] = await Promise.all([page.waitForEvent('popup'),page.click('#preview-practice')]);
    await v.waitForSelector('#review-input:visible');
    assert.match(await v.innerText('#question'),/Silent ______ cover/);
    await v.fill('#review-input','forests');
    await v.click('#reveal-answer');
    assert.match(await v.innerText('#review-verdict'),/回答正确/);
    assert.match(await v.innerText('#answer-source'),/B.pdf/);
    await v.click('#contrast summary');
    assert.match(await v.innerText('#contrast'),/A.pdf/);
    await shot(v,'chapter');
    const before = await snapshot(v);
    await v.click('#rates button:nth-child(3)');
    await v.waitForSelector('#review-result:visible');
    assert.deepEqual(await snapshot(v),before);
    assert.equal((await history(v)).length,1);
    assert.equal((await history(v))[0].cross,true);
    await v.click('#undo-grade');
    await v.waitForSelector('#review-input:visible');
    assert.equal((await history(v)).length,0);
    assert.match(await v.innerText('#question'),/Silent ______ cover/);
    await v.click('#change-review');
    await v.click('#scan-context');
    await v.waitForSelector('#scan-context:enabled');
    const id = await v.locator('#review-source option').filter({hasText:'B.pdf'}).getAttribute('value');
    await v.selectOption('#review-source',id);
    await v.selectOption('#review-chapter','chapter:Introduction');
    await v.click('#begin-review');
    await v.waitForSelector('#review-input:visible');
    assert.match(await v.innerText('#question'),/Silent ______ cover/);
    await v.click('#close-review');
    await v.fill('#find-word','forest');
    await v.click('#toggle-definitions');
    await exportOne(v);
    await v.fill('#find-word','');
    console.log('PASS: one-click practice from B with cards saved in A, surface forms, comparison, history undo, chapter filter, masked export');

    await v.click('#open-review');
    await v.click('#edit-plan');
    assert.ok(!await v.isVisible('#new-order-field'));
    assert.ok(!await v.isVisible('#begin-review'));
    await v.click('#cancel-plan');
    await v.selectOption('#new-order','queries');
    await v.check('[value="mixed"]');
    await shot(v,'setup');
    await v.click('#begin-review');
    assert.equal(await v.innerText('#question'),'forest');
    await v.click('#reveal-answer');
    await v.click('#rates button:nth-child(4)');
    await v.waitForSelector('#review-input:visible');
    assert.match(await v.innerText('#review-kind'),/拼写测试/);
    assert.equal((await snapshot(v)).totals.learned,1);
    await v.click('#undo-grade');
    await v.waitForSelector('#question:text-is("forest")');
    assert.deepEqual(await snapshot(v),before);
    assert.equal((await history(v)).length,0);
    await v.click('#reveal-answer');
    await v.click('#rates button:nth-child(3)');
    await v.waitForSelector('#review-input:visible');
    const afterFirst = await snapshot(v);
    await v.click('#reveal-answer');
    await v.click('#rates button:nth-child(1)');
    await v.waitForSelector('#review-result:visible');
    await v.click('#undo-grade');
    await v.waitForSelector('#review-input:visible');
    assert.deepEqual(await snapshot(v),afterFirst);
    await v.click('#reveal-answer');
    await v.click('#rates button:nth-child(2)');
    await v.waitForSelector('#review-result:visible');
    await page.evaluate(async () => {
      const {studyStore} = await import('/storage.mjs');
      const {items} = await studyStore.snapshot();
      await studyStore.grade(items[1],{rating:2,practice:true,mode:'en',answerMs:120});
    });
    await v.click('#undo-grade');
    await v.waitForSelector('#review-error:visible');
    assert.match(await v.innerText('#review-error'),/无法撤销/);
    assert.equal((await snapshot(v)).totals.learned,2);
    await v.click('#close-review');
    console.log('PASS: mixed modes, lookup order, undo after first and last scheduled grade, progress restoration and concurrent conflict');

    await page.keyboard.press('Escape');
    for (const width of [1024,865,680,390,360,320]) {
      await page.setViewportSize({width,height:760});
      assert.ok(await page.locator('.toolbar').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'toolbar overflow at '+width);
    }
    await page.setViewportSize({width:375,height:740});
    await page.click('#show-notes');
    await page.click('#open-known');
    await page.click('[data-view="suspect"]');
    await shot(page,'narrow');
    await v.setViewportSize({width:375,height:740});
    await v.click('#open-review');
    assert.equal(await v.inputValue('#new-order'),'queries');
    await shot(v,'narrow-setup');
    assert.ok(await v.locator('#review-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await v.click('#cross-practice');
    await v.click('#scheduled');
    await v.waitForSelector('#new-order:visible');
    await v.click('#cross-practice');
    await v.waitForSelector('#scan-context:enabled');
    assert.match(await v.innerText('#context-progress'),/原句/);
    await v.click('#close-review');
    assert.deepEqual(errors,[]);
    console.log('PASS: narrow layouts and local-only communication');
  } catch (error) {
    console.error(errors);
    for (const [i,tab] of context.pages().entries()) {
      console.error((await tab.locator('body').innerText().catch(()=>'' )).slice(-850));
      await shot(tab,'failure-'+i).catch(()=>{});
    }
    throw error;
  } finally { await context.close(); }
};
