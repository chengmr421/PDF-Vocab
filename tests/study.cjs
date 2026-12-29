// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
const assert = require('node:assert/strict');
const path = require('node:path');
const fixture = require('./fixture.cjs');

module.exports = async function study({browser,origin,out}) {
  const app = await browser.newContext({locale:'zh-CN',viewport:{width:1440,height:880},baseURL:origin,serviceWorkers:'block'});
  app.setDefaultTimeout(8000);
  const errors = [];
  app.on('page',tab=>tab.on('pageerror',e=>errors.push(e.message)));
  await app.route('**/*',route=>{
    const url = route.request().url();
    if (url.startsWith(origin+'/') || /^(data:|blob:)/.test(url)) return route.continue();
    errors.push(url);
    return route.abort();
  });
  const reader = await app.newPage();
  const shot = (tab,name) => tab.screenshot({path:path.join(out,'study-'+name+'.png')});
  const saved = () => reader.evaluate(async () => (await import('/storage.mjs')).records.all());
  const group = state => reader.evaluate(state => [...CSS.highlights.get('vocab-'+state)].map(range =>
    range.startContainer.data.slice(range.startOffset,range.endOffset)),state);
  const waitColor = (state,word) => reader.waitForFunction(([state,word]) =>
    [...CSS.highlights.get('vocab-'+state)].some(r=>r.startContainer.data.slice(r.startOffset,r.endOffset)===word),[state,word]);
  let words;
  try {
    await reader.goto('/');
    await reader.waitForSelector('.textLayer span');
    const file = {name:'课程.pdf',mimeType:'application/pdf',buffer:fixture(16)};
    await reader.setInputFiles('#pdf-input',file);
    await reader.waitForSelector('.textLayer span:has-text("We walked")');
    await reader.waitForSelector('#file-kind:has-text("浏览器副本")');
    await reader.evaluate(async () => {
      const {records} = await import('/storage.mjs');
      const examples = [
        ['forest','森林','We walked through a forest at dawn.','树木.pdf'],
        ['look up','查找','','用法.pdf'],
        ['excuse','原谅','The teacher excused his absence.','课程.pdf'],
        ['child','孩子','The children picked up leaves.','课程.pdf']
      ];
      for (const [word,definition,sentence,filename] of examples) await records.save({word,definition,sentence,filename,page:1});
    });
    await reader.reload();
    await waitColor('learning','children');
    const colored = await group('learning');
    assert.equal(colored.filter(x=>x==='forest').length,2);
    assert.ok(colored.includes('look up') && colored.includes('excused'));
    await reader.click('#highlight-menu');
    await reader.uncheck('#highlight-forms');
    assert.deepEqual(await group('learning'),['forest','forest','look up']);
    await reader.check('#highlight-forms');
    await reader.keyboard.press('Escape');
    await reader.click('#toggle-highlights');
    assert.deepEqual(await group('learning'),[]);
    await reader.reload();
    await reader.waitForSelector('.textLayer span:has-text("We walked")');
    assert.equal(await reader.getAttribute('#toggle-highlights','aria-pressed'),'false');
    await reader.click('#toggle-highlights');
    await waitColor('learning','children');
    await reader.click('#plus');
    await waitColor('learning','children');
    const box = await reader.locator('.pdf-page').first().boundingBox();
    const scale = box.width/576;
    await reader.mouse.dblclick(box.x+(45+23*9.6)*scale,box.y+111*scale);
    await reader.waitForSelector('#card');
    assert.equal(await reader.inputValue('#word'),'forest');
    assert.equal(await reader.inputValue('#sentence'),'We walked through a forest at dawn.');
    await reader.click('#dismiss');
    await reader.fill('#page','12');
    await reader.press('#page','Enter');
    await reader.waitForSelector('.pdf-page[data-page="12"] .textLayer span');
    await reader.waitForFunction(()=>[...CSS.highlights.get('vocab-learning')].every(r =>
      r.startContainer.isConnected && r.startContainer.parentElement.closest('.pdf-page').dataset.page !== '1'));
    await reader.fill('#page','1');
    await reader.press('#page','Enter');
    await waitColor('learning','excused');
    console.log('PASS: saved phrases, legacy inflections, settings persisted, PDF selection on a highlight, zoom and page eviction');

    const popup = reader.waitForEvent('popup');
    await reader.click('#today-review');
    words = await popup;
    await words.waitForSelector('#review-setup');
    assert.equal(await words.textContent('#scheduled-count'),'4');
    await words.selectOption('#review-source',{label:'课程.pdf'});
    assert.equal(await words.textContent('#scheduled-count'),'2');
    await words.check('[name=review-mode][value=cloze]');
    await shot(words,'settings');
    await words.click('#begin-review');
    await words.waitForSelector('#show-hint');
    assert.ok(await words.isHidden('#word-rows'),'the list behind the modal must not reveal answers');
    assert.equal(await words.textContent('#question'),'The ______ picked up leaves.');
    assert.doesNotMatch(await words.innerText('#review-card'),/children|孩子/);
    await words.click('#show-hint');
    assert.equal(await words.textContent('#meaning-hint'),'孩子');
    await words.fill('#review-input','CHILDREN');
    await words.press('#review-input','Enter');
    await words.waitForSelector('#review-verdict.correct');
    assert.match(await words.textContent('#review-verdict'),/children/);
    assert.equal(await words.textContent('#answer-word'),'child');
    await shot(words,'cloze');
    await words.keyboard.press('4');
    await waitColor('mastered','children');
    await words.waitForSelector('#question:has-text("teacher")');
    await words.fill('#review-input','excusd');
    await words.click('#reveal-answer');
    assert.match(await words.textContent('#review-verdict'),/不一致.*excused/);
    await words.locator('#rates button').first().click();
    await words.waitForSelector('#review-result');
    await waitColor('difficult','excused');
    await shot(words,'result');
    assert.ok((await saved())[2].review.due > Date.now());
    await reader.click('#highlight-menu');
    await shot(reader,'colors');
    await reader.uncheck('#highlight-mastered');
    assert.deepEqual(await group('mastered'),[]);
    await reader.keyboard.press('Escape');
    await reader.reload();
    await waitColor('difficult','excused');
    assert.deepEqual(await group('mastered'),[]);
    await words.reload();
    await words.waitForSelector('#review-count:text-is("2")');
    await words.click('#open-review');
    await words.selectOption('#review-source',{label:'用法.pdf'});
    await words.check('[name=review-mode][value=cloze]');
    await words.click('#begin-review');
    await words.waitForSelector('#review-input');
    assert.match(await words.textContent('#question-label'),/没有可用原句/);
    await words.fill('#review-input','look   up');
    await words.click('#reveal-answer');
    await words.waitForSelector('#review-verdict.correct');
    await words.locator('#rates button').nth(1).click();
    await words.waitForSelector('#review-result');
    await waitColor('difficult','look up');
    await words.click('#end-review');
    assert.ok(await words.isVisible('#word-rows'));
    console.log('PASS: per-PDF cloze, typed answer, fallback, cross-tab colors, mastery filter and reload');
    const before = await saved();
    for (const mode of ['en','zh','spell']) {
      await words.click('#open-review');
      await words.selectOption('#review-source',{label:'树木.pdf'});
      await words.click('#practice');
      await words.check('[name=review-mode][value='+mode+']');
      await words.click('#begin-review');
      assert.equal(await words.textContent('#question'),mode==='en'?'forest':'森林');
      if (mode==='spell') await words.fill('#review-input','forest');
      await words.click('#reveal-answer');
      if (mode==='spell') await words.waitForSelector('#review-verdict.correct');
      assert.match(await words.innerText('#review-answer'),mode==='en'?/森林/:/forest/);
      await words.locator('#rates button').nth(2).click();
      await words.waitForSelector('#review-result');
      await words.click('#end-review');
    }
    assert.deepEqual(await saved(),before);
    for (const width of [320,375,650,865,1080,1380]) {
      await reader.setViewportSize({width,height:740});
      const fits = await reader.evaluate(()=> {
        const tool = document.querySelector('.toolbar');
        return tool.scrollWidth <= tool.clientWidth+1 && tool.clientHeight < 90;
      });
      assert.ok(fits,'reader width '+width);
    }
    await words.setViewportSize({width:320,height:580});
    await words.click('#open-review');
    await words.selectOption('#review-source',{label:'树木.pdf'});
    await words.check('[name=review-mode][value=en]');
    await shot(words,'mobile');
    await words.click('#begin-review');
    await words.click('#reveal-answer');
    await shot(words,'mobile-card');
    assert.ok(await words.locator('#review-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await words.keyboard.press('3');
    await words.waitForSelector('#review-result');
    const graded = (await saved())[0];
    assert.equal(graded.review.rating,2);
    await words.click('#end-review');
    await words.waitForSelector('#review-count:text-is("0")');
    await reader.setViewportSize({width:1440,height:900});
    await reader.locator('.entry:has(.reopen:text-is("forest")) .modify').click();
    await reader.fill('#definition','森林，林区');
    await reader.click('#save');
    await reader.waitForSelector('.entry .meaning:has-text("森林，林区")');
    assert.deepEqual((await saved())[0].review,graded.review);
    await reader.locator('.entry:has(.reopen:text-is("forest")) .remove').click();
    await reader.click('#confirm-action');
    await reader.waitForSelector('#count:text-is("3")');
    assert.ok(!(await group('learning')).includes('forest'));
    await words.locator('.term:text-is("child")').click();
    assert.match(await words.textContent('#detail-review'),/已掌握.*已复习 1 次/);
    await words.click('#close-detail');
    await reader.click('#manual');
    await reader.fill('#word','viable');
    await reader.fill('#definition','可行的');
    await reader.click('#save');
    await waitColor('learning','viable');
    await words.waitForSelector('#review-count:text-is("1")');
    await words.click('#open-review');
    await words.selectOption('#review-source','');
    await words.click('#begin-review');
    await words.click('#reveal-answer');
    const other = await app.newPage();
    await other.goto('/vocab.html#review');
    await other.click('#begin-review');
    await other.click('#reveal-answer');
    await other.keyboard.press('4');
    await other.waitForSelector('#review-result');
    await words.keyboard.press('1');
    await words.waitForSelector('#review-error:has-text("未写入")');
    assert.equal((await saved()).at(-1).review.rating,3);
    await other.close();
    await words.click('#end-review');
    await reader.locator('.entry:has(.reopen:text-is("viable")) .modify').click();
    await reader.fill('#word','obsession');
    await reader.fill('#definition','执着');
    await reader.click('#save');
    await waitColor('learning','obsessions');
    assert.equal((await saved()).at(-1).review,undefined);
    console.log('PASS: simultaneous reviews never overwrite newer grades, changing a headword starts fresh');
    assert.deepEqual(errors,[]);
    console.log('PASS: free practice leaves scheduling intact, translation modes, spelling, mobile layout, edit and delete');
  } catch (err) {
    await shot(reader,'reader-error').catch(()=>{});
    if (words) await shot(words,'review-error').catch(()=>{});
    throw err;
  } finally { await app.close(); }
};
