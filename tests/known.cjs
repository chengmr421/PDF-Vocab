// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const fixture = require('./fixture.cjs');

module.exports = async function known({browser,origin,out}) {
  const app = await browser.newContext({locale:'zh-CN',baseURL:origin,viewport:{width:1360,height:850},serviceWorkers:'block'});
  app.setDefaultTimeout(9000);
  const errors = [];
  app.on('page',p => p.on('pageerror',e => errors.push(e.message)));
  await app.route('**/*',route => {
    const url = route.request().url();
    if (url.startsWith(origin+'/') || /^(data:|blob:)/.test(url)) return route.continue();
    errors.push(url);
    return route.abort();
  });
  const page = await app.newPage();
  const shot = name => page.screenshot({path:path.join(out,'known-'+name+'.png')});
  const words = () => page.locator('#known-rows th').allTextContents();
  const row = word => page.locator('#known-rows tr').filter({has:page.getByRole('rowheader',{name:word,exact:true})});
  const first = {name:'北方森林.pdf',mimeType:'application/pdf',buffer:fixture(6,true,[
    'Amber forests forests gleam.','Green trees move.','Pale moon shines.'])};
  const second = {name:'自然笔记.pdf',mimeType:'application/pdf',buffer:fixture(3,false,[
    'Forest green birds fly.','Only stars remain.'])};
  const saved = () => page.evaluate(async () => (await import('/storage.mjs')).records.all());
  async function open(file) {
    await page.setInputFiles('#pdf-input',file);
    await page.waitForSelector('#filename:text-is("'+file.name+'")');
    await page.waitForSelector('#file-kind:text-is("浏览器副本")');
  }
  async function ready() {
    await page.waitForFunction(() => document.querySelector('#known-count').textContent.endsWith('词') &&
      !document.querySelector('#recount-known').disabled);
  }
  async function pick(text) {
    const layer = page.locator('.pdf-page[data-page="1"] .textLayer span').filter({hasText:text}).first();
    const [x,y] = await layer.evaluate((el,word) => {
      const pos = el.textContent.indexOf(word), r = new Range();
      r.setStart(el.firstChild,pos);
      r.setEnd(el.firstChild,pos+word.length);
      const b = r.getBoundingClientRect();
      return [b.x+b.width/2,b.y+b.height/2];
    },text);
    await page.mouse.dblclick(x,y);
    await page.waitForSelector('#card #save:enabled');
    assert.equal(await page.inputValue('#word'),text);
  }
  try {
    await page.goto('/');
    await page.waitForSelector('#sample-badge');
    await open(first);
    await open(second);
    await page.click('#help');
    await page.click('#open-sample');
    await page.waitForSelector('#sample-badge');
    // Simulate a previous release. One book has filename-only records, one
    // has an id but no character anchor, and the viewer is on a third book.
    await page.evaluate(async () => {
      const {records} = await import('/storage.mjs');
      const {shelf} = await import('/reading-store.mjs');
      const id = (await shelf.list()).find(d => d.filename === '自然笔记.pdf').id;
      const data = [
        {filename:'北方森林.pdf',page:1,word:'gleam',sentence:'Amber forests forests gleam.'},
        {filename:'北方森林.pdf',page:1,word:'amber'},
        {filename:'北方森林.pdf',page:5,word:'through'},
        {filename:'自然笔记.pdf',bookId:id,page:1,word:'fly'},
        {filename:'旧文档.pdf',page:1,word:'green'},
        {word:'familiar',review:{rating:3,days:4,count:1,due:Date.now()+100000}}
      ];
      for (const item of data) await records.save({definition:'测试',...item});
    });
    const initial = await saved();
    await page.reload();
    await page.click('#open-known');
    await ready();
    await row('forest').waitFor();
    const list = await words();
    assert.ok(list.includes('bird') && list.includes('familiar') && list.includes('walk') && list.includes('we'),list);
    for (const term of ['amber','green','tree','gleam','through','fly','moon','star','forests']) assert.ok(!list.includes(term),term);
    assert.equal(await row('forest').locator('td').nth(1).textContent(),'3');
    assert.equal(await row('forest').locator('td').nth(2).textContent(),'2');
    assert.equal(await row('familiar').locator('td').first().textContent(),'复习确认');
    await shot('words');
    await page.check('#known-frequent');
    assert.deepEqual(await words(),['forest']);
    await page.click('#known-export');
    const [terms] = await Promise.all([page.waitForEvent('download'),page.click('#csv-terms')]);
    assert.equal(await fs.readFile(await terms.path(),'utf8'),'\ufeff"单词或短语"\r\n"forest"\r\n');
    await page.click('#known-export');
    const [download] = await Promise.all([page.waitForEvent('download'),page.click('#csv-full')]);
    const csv = await fs.readFile(await download.path(),'utf8');
    assert.equal(csv,'\ufeff单词,来源,出现次数,涉及书籍\r\nforest,阅读推定,3,2\r\n');
    await page.uncheck('#known-frequent');
    await page.click('#recount-known');
    await ready();
    await page.waitForSelector('#known-issues:has-text("旧文档.pdf")');
    const noOutline = page.locator('#known-sources details').filter({hasText:'自然笔记.pdf'});
    await noOutline.locator('summary').click();
    await noOutline.locator('input').fill('1, 4');
    await noOutline.getByText('按页分章').click();
    await noOutline.locator('[role=alert]:has-text("1 到 3")').waitFor();
    await noOutline.locator('input').fill('1，3');
    await noOutline.getByText('按页分章').click();
    await noOutline.locator('.known-chapter').nth(1).waitFor();
    assert.match(await noOutline.locator('summary').innerText(),/1 \/ 2/);
    await noOutline.locator('summary').click();
    const firstBook = page.locator('#known-sources details').filter({hasText:'北方森林.pdf'});
    await firstBook.locator('summary').click();
    await firstBook.locator('.known-chapter').first().waitFor();
    assert.equal(await firstBook.locator('.known-chapter').count(),3);
    assert.match(await firstBook.locator('.known-chapter').first().innerText(),/「gleam」/);
    assert.match(await firstBook.locator('.known-chapter').nth(1).innerText(),/暂无/);
    await shot('chapters');
    const section = firstBook.locator('.known-chapter').first();
    await section.getByText('本章已读完').click();
    await section.getByText('撤销读完').waitFor();
    await page.click('[data-view="words"]');
    await row('moon').waitFor();
    await page.click('[data-view="chapters"]');
    await section.getByText('排除本章').click();
    await section.getByText('恢复统计').waitFor();
    await page.click('[data-view="words"]');
    assert.ok(!(await words()).includes('moon'));
    assert.equal(await row('forest').locator('td').nth(1).textContent(),'1');
    await page.click('[data-view="chapters"]');
    await section.getByText('恢复统计').click();
    await section.getByText('撤销读完').click();
    await section.getByText('本章已读完').waitFor();
    await page.click('[data-view="words"]');
    assert.ok(!(await words()).includes('moon'));
    await row('bird').getByText('确认').click();
    await row('bird').getByText('手动确认').waitFor();
    await row('forest').getByText('排除').click();
    await row('forest').waitFor({state:'detached'});
    await page.reload();
    await page.click('#open-known');
    await ready();
    await row('bird').getByText('手动确认').waitFor();
    await page.click('[data-view="exclude"]');
    await row('forest').getByText('恢复').click();
    await row('forest').waitFor({state:'detached'});
    assert.deepEqual(await saved(),initial);
    console.log('PASS: historical PDFs across books, mixed old records, offline recount, chapter completion, undo, exclusions and manual settings');

    await page.keyboard.press('Escape');
    await open(first);
    await pick('moon');
    await page.click('#mark-known');
    await page.waitForSelector('#card',{state:'hidden'});
    assert.deepEqual(await saved(),initial);
    await page.click('#open-known');
    await row('moon').locator('td').nth(3).filter({hasText:'1'}).waitFor();
    await page.keyboard.press('Escape');
    await pick('move');
    await page.fill('#definition','移动');
    await page.click('#save');
    await page.waitForSelector('#count:text-is("7")');
    await page.click('#open-known');
    await row('tree').waitFor();
    await row('moon').getByText('手动确认').waitFor();
    assert.ok(!(await words()).includes('pale'));
    await page.click('[data-view="chapters"]');
    await page.getByText('关联当前 PDF',{exact:true}).click();
    await page.click('#confirm-action');
    await page.getByRole('button',{name:'解除关联'}).waitFor();
    await page.click('[data-view="words"]');
    await row('tree').waitFor();
    await page.click('[data-view="chapters"]');
    await page.getByRole('button',{name:'解除关联'}).click();
    await page.getByText('关联当前 PDF',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await pick('forests');
    await page.click('#lookup');
    await page.waitForSelector('#card #save:enabled');
    await page.fill('#definition','森林');
    await page.click('#save');
    await page.waitForSelector('#count:text-is("8")');
    await page.click('#open-known');
    await row('forest').waitFor({state:'detached'});
    await row('tree').waitFor();
    await ready();
    const vocabulary = await app.newPage();
    await vocabulary.goto('/vocab.html');
    await vocabulary.locator('.term:text-is("forest")').click();
    await vocabulary.waitForSelector('#reading-stats:has-text("主动查词 2 次")');
    assert.match(await vocabulary.textContent('#reading-stats'),/阅读遇见 3 次.*涉及 2 本书.*掌握后再收藏 1 次/);
    assert.equal((await saved()).at(-1).review,undefined);
    await vocabulary.close();
    console.log('PASS: reading frequency includes active words, lookup positions deduplicate, collecting a familiar word does not schedule a success');
    await page.setViewportSize({width:360,height:740});
    await shot('mobile');
    assert.ok(await page.locator('#known-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.click('[data-view="chapters"]');
    assert.ok(await page.locator('#known-chapters').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await shot('mobile-chapters');
    await page.setViewportSize({width:1360,height:850});
    await page.keyboard.press('Escape');
    await open({name:'旧文档.pdf',mimeType:'application/pdf',buffer:fixture(2,false,['Quartz green after.'])});
    await page.click('#open-known');
    await row('quartz').waitFor();
    assert.ok(!(await words()).includes('after'));
    await page.click('[data-view="chapters"]');
    assert.equal(await page.locator('#known-issues .known-warning').count(),0);
    await page.reload();
    await page.click('#open-known');
    await row('quartz').waitFor();
    await row('tree').waitFor();
    await page.click('[data-view="chapters"]');
    await page.locator('#known-sources details').filter({hasText:'自然笔记.pdf'}).locator('summary').click();
    await page.waitForSelector('#known-sources summary:has-text("1 / 2 章已统计")');
    assert.deepEqual(errors,[]);
    console.log('PASS: live selection advances only its own chapter, saved words override automatic mastery, narrow screen and no external requests');
  } catch (error) {
    await shot('error').catch(()=>{});
    console.error(await page.locator('#known').innerText({timeout:1000}).catch(()=>''));
    throw error;
  } finally { await app.close(); }
};
