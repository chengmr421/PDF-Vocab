// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
const assert = require('node:assert/strict');
const path = require('node:path');
const fixture = require('./fixture.cjs');

module.exports = async function difficulty({browser,origin,out}) {
  const app = await browser.newContext({locale:'zh-CN',baseURL:origin,viewport:{width:1400,height:880},serviceWorkers:'block'});
  app.setDefaultTimeout(12000);
  const errors = [];
  app.on('page',p => p.on('pageerror',e => errors.push(e.message)));
  await app.route('**/*',route => {
    const url = route.request().url();
    if ((url.startsWith(origin+'/') && !url.includes('/translate')) || /^(data:|blob:)/.test(url)) return route.continue();
    errors.push(url);
    return route.abort();
  });
  const page = await app.newPage();
  const shot = label => page.screenshot({path:path.join(out,'difficulty-'+label+'.png')});
  const saved = () => page.evaluate(async () => {
    const {studyStore} = await import('/storage.mjs');
    return [await studyStore.snapshot(),await studyStore.lookups()];
  });
  async function open(name,buffer) {
    await page.setInputFiles('#pdf-input',{name,mimeType:'application/pdf',buffer});
    await page.waitForSelector('#filename:text-is("'+name+'")');
    await page.waitForSelector('#file-kind:text-is("浏览器副本")');
    await page.click('#open-difficulty');
  }
  async function stats(tokens,heads,known,learning,fresh,coverage) {
    await page.waitForSelector('#difficulty-body');
    const fields = ['tokens','heads','known','learning','fresh','coverage'];
    const actual = await page.evaluate(keys => keys.map(key =>
      document.getElementById('difficulty-'+key).textContent.trim()),fields);
    assert.deepEqual(actual,[tokens,heads,known,learning,fresh,coverage].map(String));
  }
  try {
    await page.goto('/');
    await page.waitForSelector('.textLayer span');
    await page.click('#open-difficulty');
    await page.waitForSelector('#difficulty-body');
    assert.equal(await page.textContent('#difficulty-level'),'待校准');
    assert.equal(await page.textContent('#difficulty-known'),'0');
    assert.match(await page.textContent('#difficulty-note'),/标为已掌握/);
    assert.equal(await page.locator('#difficulty-top li').count(),50);
    await page.selectOption('#difficulty-limit','10');
    const recommended = await page.locator('#difficulty-top li span').allTextContents();
    assert.equal(recommended.length,10);
    const hits = (await page.locator('#difficulty-top small').allTextContents()).reduce((n,t)=>n+parseInt(t,10),0);
    const tokens = Number((await page.textContent('#difficulty-tokens')).replaceAll(',',''));
    assert.equal(await page.textContent('#difficulty-gain strong'),(100*hits/tokens).toFixed(1)+'%');
    await shot('sample');
    await page.click('#difficulty-start');
    await page.waitForSelector('#preview-list input:checked');
    assert.equal(await page.inputValue('#preview-chapter'),'whole');
    assert.deepEqual(await page.locator('.preview-row:has(input:checked) strong').allTextContents(),recommended);
    await page.keyboard.press('Escape');
    assert.equal((await saved())[0].items.length,0);
    console.log('PASS: sample PDF, new user calibration, frequency selection, forecast and exact whole-book preview');
    await page.evaluate(async () => {
      const {records} = await import('/storage.mjs');
      const {schedule} = await import('/study.mjs');
      for (const word of ['forest','we','walk','through','the']) {
        await records.save({word,definition:'熟词',review:schedule(null,3)});
      }
      await records.save({word:'plan',definition:'计划',review:schedule(null,0)});
      await records.save({word:'look up',definition:'查阅'});
    });
    await page.reload();
    await page.waitForSelector('#count:text-is("7")');
    const before = await saved();
    // The image on page 2 has no text. Each of pages 3–7 adds six words
    // (five known). The phrase on page 1 must not add a third token.
    await open('难度分析.pdf',fixture(7,true,['Forest forests. Plan plan.','Look up. Dawn dawn dawn.']));
    await stats(39,10,5,1,4,'69.2%');
    assert.match(await page.innerText('#difficulty-top'),/\bpage\b/i);
    assert.doesNotMatch(await page.innerText('#difficulty-top'),/\b(forest|plan)\b/i);
    const chapters = page.locator('#difficulty-chapters button[data-index]');
    assert.equal(await chapters.count(),3);
    await shot('desktop');
    await page.setViewportSize({width:360,height:740});
    for (const selector of ['#difficulty','#difficulty-body','#difficulty-chapters','#difficulty-top']) {
      assert.ok(await page.locator(selector).evaluate(e=>e.scrollWidth<=e.clientWidth+1),selector);
    }
    await shot('narrow');
    await page.setViewportSize({width:1400,height:880});
    // The Methods destination is below the line on page 3. Its parent
    // includes the subsection's page 4, while Appendix begins on page 5.
    await chapters.nth(0).click();
    await stats(21,10,5,1,4,'57.1%');
    await chapters.nth(1).click();
    await stats(6,6,5,0,1,'83.3%');
    await page.click('#difficulty-whole');
    await stats(39,10,5,1,4,'69.2%');
    await chapters.nth(2).click();
    await stats(18,6,5,0,1,'83.3%');
    await page.click('#difficulty-start');
    await page.waitForSelector('#preview-list input:checked');
    assert.match(await page.locator('#preview-chapter option:checked').innerText(),/Appendix/);
    assert.equal(await page.textContent('#preview-count'),'1');
    assert.equal(await page.textContent('.preview-row strong'),'page');
    assert.deepEqual(await saved(),before);
    assert.equal(await page.textContent('#known-count'),'5 词');
    await page.click('#preview-known');
    await page.waitForSelector('#known-count:text-is("6 词")',{state:'attached'});
    await page.keyboard.press('Escape');
    await page.click('#open-difficulty');
    await stats(39,10,6,1,3,'82.1%');
    assert.doesNotMatch(await page.innerText('#difficulty-top'),/\bpage\b/i);
    await page.click('#difficulty-close');
    console.log('PASS: personalized token coverage, nested ranges, narrow layout, read-only analysis, preview and reclassification');

    await open('无目录.pdf',fixture(2,false,['Forest forest forest plan. Dawn.']));
    await stats(5,3,1,1,1,'60.0%');
    await page.click('#difficulty-start');
    await page.waitForSelector('#preview-list input:checked');
    assert.equal(await page.textContent('.preview-row strong'),'dawn');
    await page.keyboard.press('Escape');
    // The PDF itself is unchanged. A manual split invalidates the cached
    // ranges, and finishing a chapter adds inferred coverage only.
    await page.click('#open-known');
    await page.click('[data-view="chapters"]');
    const directory = page.locator('#known-sources details').filter({hasText:'无目录.pdf'});
    await directory.locator('input').fill('1,2');
    await directory.getByText('按页分章').click();
    await directory.locator('.known-chapter').nth(1).waitFor();
    const first = directory.locator('.known-chapter').first();
    await first.getByText('本章已读完').click();
    await first.getByText('撤销读完').waitFor();
    await page.keyboard.press('Escape');
    await page.click('#open-difficulty');
    await stats(5,3,2,1,0,'80.0%');
    assert.equal(await chapters.count(),2);
    assert.ok(await chapters.nth(1).isDisabled());
    assert.match(await page.textContent('#difficulty-note'),/1 词次来自阅读推定.*60.0%/);
    await page.click('#difficulty-close');
    await open('没有英文.pdf',fixture(2,false,['123 456']));
    await page.waitForSelector('#difficulty-empty:has-text("未提取到英文单词")');
    assert.equal(await page.isVisible('#difficulty-body'),false);
    await page.click('#difficulty-close');
    for (const [unknown,grade] of [[10,'较难'],[5,'适中'],[2,'轻松'],[0,'轻松']]) {
      const words = Array.from({length:100},(_,i)=>i < unknown ? 'new' : 'forest');
      const lines = Array.from({length:13},(_,i)=>words.slice(i*8,i*8+8).join(' '));
      await open(grade+unknown+'.pdf',fixture(2,false,lines));
      await stats(100,unknown ? 2 : 1,1,0,Number(unknown>0),(100-unknown).toFixed(1)+'%');
      assert.equal(await page.textContent('#difficulty-level'),grade);
      assert.equal(await page.isVisible('#difficulty-start'),unknown>0);
      await page.click('#difficulty-close');
    }
    assert.deepEqual(await saved(),before);
    assert.deepEqual(errors,[]);
    console.log('PASS: no-outline preview, no-English PDF, switching documents, no edits to cards or lookup history');
  } catch (error) {
    console.error((await page.locator('dialog[open]').first().innerText({timeout:500}).catch(()=>'')).slice(0,1400),errors);
    await shot('error').catch(()=>{});
    throw error;
  } finally { await app.close(); }
};
