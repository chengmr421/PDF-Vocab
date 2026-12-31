// Synthetic documents and invented lookup strings, no actual user data.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {createHash} = require('node:crypto');
const fixture = require('./fixture.cjs');

module.exports = async function privacy({browser,origin}) {
  const context = await browser.newContext({baseURL:origin,acceptDownloads:true,
    viewport:{width:1360,height:860},serviceWorkers:'block'});
  const errors = [];
  await context.route('**/*',route => {
    const url = route.request().url();
    if (/^(blob:|data:)/.test(url) || (url.startsWith(origin+'/') && !url.includes('/api/translate'))) return route.continue();
    errors.push('unexpected network request');
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror',e => errors.push(e.message));
  const hidden = {state:'hidden'};
  try {
    await page.addInitScript(() => {
      window.statsFor = key => new Promise((resolve,reject) => {
        const req = indexedDB.open('pdf-vocab-known');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result, tx = db.transaction(['books','settings']);
          const book = tx.objectStore('books').get(key), prefs = tx.objectStore('settings').getAll();
          tx.oncomplete = () => {
            resolve({book:!!book.result,linked:prefs.result.filter(r=>r.key[1]===key || r.value===key).length});
            db.close();
          };
        };
      });
    });
    await page.goto('/');
    await page.waitForSelector('#sample-badge');
    const history = () => page.evaluate(async () => (await import('/storage.mjs')).studyStore.lookups());
    async function until(check) {
      for (let remaining=100;remaining>0;remaining--) {
        if (await check()) return;
        await page.waitForTimeout(75);
      }
      assert.fail('Timed out waiting for storage change: '+check);
    }
    const stats = id => page.evaluate(key=>window.statsFor(key),id);
    async function draft(word) {
      await page.click('#manual');
      await page.fill('#word',word);
      await page.waitForSelector('#save:enabled');
    }
    await draft('privatedraft');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#card',hidden);
    assert.deepEqual(await history(),[]);
    await draft('personal phrase');
    await page.fill('#definition','私密释义');
    await page.fill('#sentence','This is private.');
    await page.click('#save');
    await page.waitForSelector('#count:text-is("1")');
    assert.deepEqual((await history()).map(e => e.term),['personal phrase']);
    console.log('PASS: cancelling a manual draft discards automatic lookups, saving counts once');

    async function open(pages) {
      const buffer = fixture(pages,true,['Amber forests gleam.','Green trees move.','Pale moon shines.']);
      const id = createHash('sha256').update(buffer).digest('hex');
      await page.setInputFiles('#pdf-input',{name:'confidential.pdf',mimeType:'application/pdf',buffer});
      await page.waitForFunction(n => document.querySelectorAll('.pdf-page').length === n &&
        document.getElementById('file-kind').textContent === '浏览器副本',pages);
      await page.evaluate(async key => {
        const {studyStore} = await import('/storage.mjs');
        await studyStore.lookup('gleam',{bookId:key,page:1,anchor:{start:14}});
      },id);
      await until(async () => (await stats(id)).book);
      return id;
    }
    const a = await open(6), b = await open(7);
    await page.evaluate(async id => {
      const {records} = await import('/storage.mjs');
      await records.save({word:'gleam',definition:'举例',filename:'confidential.pdf',page:1,
        bookId:id,sentence:'Amber forests gleam.'});
      await new Promise((resolve,reject) => {
        const req=indexedDB.open('pdf-vocab-known');
        req.onsuccess=()=>{
          const db=req.result,tx=db.transaction('settings','readwrite'),store=tx.objectStore('settings');
          for(const [key,value] of [[['pages',id],[2]],[['link','old.pdf'],id],[['chapter',id,'one'],{ignored:true}]]) {
            store.put({key,value},key);
          }
          tx.oncomplete=()=>{db.close();resolve()};
          tx.onabort=()=>reject(tx.error);
        };
      });
    },b);
    await page.reload();
    await page.waitForSelector('#count:text-is("2")');
    await page.waitForSelector('#filename:text-is("confidential.pdf")');
    await page.waitForFunction(()=>document.querySelectorAll('.pdf-page').length === 7);
    assert.deepEqual(await stats(b),{book:true,linked:3});
    await page.click('#recent');
    await page.locator('.recent-row.is-current .recent-remove').click();
    await page.waitForSelector('#confirm-extra');
    assert.equal(await page.isChecked('#confirm-extra'),false);
    await page.check('#confirm-extra');
    await page.keyboard.press('Escape');
    assert.equal((await history()).length,3);
    await page.locator('.recent-row.is-current .recent-remove').click();
    assert.equal(await page.isChecked('#confirm-extra'),false);
    await page.check('#confirm-extra');
    await page.click('#confirm-action');
    await until(async () => !(await stats(b)).book);
    assert.deepEqual(await page.evaluate(key=>window.statsFor(key),b),{book:false,linked:0});
    assert.ok((await page.evaluate(key=>window.statsFor(key),a)).book);
    assert.deepEqual((await history()).map(e=>e.book).sort(),['',a]);
    assert.deepEqual(await page.evaluate(async key=>{
      const {shelf}=await import('/reading-store.mjs');
      return [!!await shelf.source(key),!!await shelf.get(key),(await (await import('/storage.mjs')).records.all()).length];
    },b),[false,false,2]);
    await page.locator('.recent-row .recent-remove').click();
    await page.click('#confirm-action');
    await page.waitForSelector('.recent-row',hidden);
    assert.ok((await page.evaluate(key=>window.statsFor(key),a)).book);
    assert.ok((await history()).some(e=>e.book===a));
    await page.click('#clear-removed');
    await page.waitForSelector('#confirm-extra',hidden);
    await page.click('#confirm-action');
    await until(async () => !(await stats(a)).book);
    assert.deepEqual((await history()).map(e=>e.term),['personal phrase']);
    await page.click('#clear-lookups');
    await page.click('#confirm-action');
    await until(async()=>!(await history()).length);
    await page.click('#history [data-close]');
    await page.reload();
    await page.waitForSelector('#count:text-is("2")');
    assert.deepEqual(await history(),[]);
    console.log('PASS: optional per-book cleanup isolates same-name books, clears orphan statistics and manual history, keeps saved cards');

    async function terms(tab,button) {
      await tab.click(button);
      await tab.waitForSelector('#csv-terms');
      assert.equal(await tab.evaluate(()=>document.activeElement.id),'csv-terms');
      const [file] = await Promise.all([tab.waitForEvent('download'),tab.click('#csv-terms')]);
      return fs.readFile(await file.path(),'utf8');
    }
    await page.click('#export');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.csv-options',{state:'detached'});
    const all = await terms(page,'#export');
    assert.deepEqual(all.trim().split('\r\n').sort(),['"单词或短语"','"gleam"','"personal phrase"'].sort());
    await page.fill('#search','gleam');
    assert.equal(await terms(page,'#export-filtered'),'\ufeff"单词或短语"\r\n"gleam"\r\n');
    await page.goto('/vocab.html');
    await page.fill('#find-word','personal');
    assert.equal(await terms(page,'#export-filtered'),'\ufeff"单词或短语"\r\n"personal phrase"\r\n');
    assert.deepEqual((await terms(page,'#export-words')).trim().split('\r\n').sort(),all.trim().split('\r\n').sort());
    assert.deepEqual(errors,[]);
    console.log('PASS: terms-only CSV on both pages and filtered lists, no filenames, context, definitions or external requests');
  } finally { await context.close(); }
};
