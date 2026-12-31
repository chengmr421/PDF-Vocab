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
    const ignored = () => page.evaluate(async () => (await (await import('/storage.mjs')).studyStore.ignored()) || []);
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
    await page.evaluate(async bookId=>{
      const {studyStore} = await import('/storage.mjs');
      await studyStore.lookup('notebook',{bookId});
      await studyStore.lookup('personal phrase',{bookId});
      await studyStore.ignore(['notebook','gleam','personal phrase','orphan'],true);
      localStorage.setItem('pdf-vocab:reading:skipped:'+bookId,JSON.stringify(['notebook']));
    },b);
    await page.locator('.recent-row.is-current .recent-remove').click();
    assert.equal(await page.isChecked('#confirm-extra'),false);
    await page.check('#confirm-extra');
    await page.click('#confirm-action');
    await until(async () => !(await stats(b)).book);
    assert.deepEqual(await page.evaluate(key=>window.statsFor(key),b),{book:false,linked:0});
    assert.ok((await page.evaluate(key=>window.statsFor(key),a)).book);
    assert.deepEqual((await history()).map(e=>e.book).sort(),['',a]);
    assert.deepEqual(await ignored(),['gleam','personal phrase','orphan']);
    assert.equal(await page.evaluate(id=>localStorage.getItem('pdf-vocab:reading:skipped:'+id),b),null);
    assert.deepEqual(await page.evaluate(async key=>{
      const {shelf}=await import('/reading-store.mjs');
      return [!!await shelf.source(key),!!await shelf.get(key),(await (await import('/storage.mjs')).records.all()).length];
    },b),[false,false,2]);
    await page.locator('.recent-row .recent-remove').click();
    await page.click('#confirm-action');
    await page.waitForSelector('.recent-row',hidden);
    assert.ok((await page.evaluate(key=>window.statsFor(key),a)).book);
    assert.ok((await history()).some(e=>e.book===a));
    assert.deepEqual(await ignored(),['gleam','personal phrase','orphan']);
    await page.click('#clear-removed');
    await page.waitForSelector('#confirm-extra',hidden);
    await page.click('#confirm-action');
    await until(async () => !(await stats(a)).book);
    assert.deepEqual((await history()).map(e=>e.term),['personal phrase']);
    assert.deepEqual(await ignored(),['personal phrase']);
    const before = await history();
    await page.click('#clear-ignored');
    await page.keyboard.press('Escape');
    assert.deepEqual(await ignored(),['personal phrase']);
    await page.click('#clear-ignored');
    await page.click('#confirm-action');
    await until(async()=>!(await ignored()).length);
    assert.deepEqual(await history(),before);
    await page.evaluate(async()=> (await import('/storage.mjs')).studyStore.ignore(['personal phrase'],true));
    console.log('PASS: scoped ignores, shared and manual terms, orphan cleanup and separate reset with cancellation');
    await page.click('#clear-lookups');
    await page.click('#confirm-action');
    await until(async()=>!(await history()).length);
    await page.click('#history [data-close]');
    await page.reload();
    await page.waitForSelector('#count:text-is("2")');
    assert.deepEqual(await history(),[]);
    assert.deepEqual(await ignored(),[]);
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
    console.log('PASS: terms-only CSV on both pages and filtered lists, no filenames, context, definitions or external requests');

    await page.click('.term:text-is("personal phrase")');
    const href = await page.getAttribute('#detail-family','href');
    assert.match(href,/^\.\/families\.html#card=\d+$/);
    const [family] = await Promise.all([page.waitForEvent('popup'),page.click('#detail-family')]);
    await family.waitForSelector('#family-empty:has-text("personal phrase")');
    assert.equal(family.url(),new URL(href,origin).href);
    await family.reload();
    await family.waitForSelector('#family-empty:has-text("personal phrase")');
    await family.goto('/families.html#card=999999');
    await family.waitForSelector('#family-empty:has-text("找不到")');
    await family.goto('/families.html#personal%20phrase');
    await family.waitForSelector('#family-empty:has-text("personal phrase")');
    assert.equal(family.url(),origin+'/families.html');
    await family.close();
    assert.deepEqual(await history(),[]);
    console.log('PASS: card ID navigation, reload, missing cards and removal of legacy words from URLs');

    const {day,cutoff,old} = await page.evaluate(async()=>{
      const {weekStart} = await import('/study-tools.mjs');
      const {localDay} = await import('/study.mjs');
      const day = localDay(Date.now()), cutoff = weekStart(day), old = cutoff-60*86400000;
      await new Promise((resolve,reject)=>{
        const request = indexedDB.open('pdf-vocab');
        request.onsuccess = ()=>{
          const db=request.result, tx=db.transaction('lookups','readwrite'), store=tx.objectStore('lookups');
          const place={term:'gleam',book:'archived',page:7,start:33,end:38,count:12};
          store.put({...place,last:old+100,days:{[old]:2}});
          store.put({...place,book:'',start:-1,last:cutoff,days:{[old]:3,[cutoff]:1}});
          store.put({...place,term:'legacy'});
          tx.oncomplete=()=>{db.close();resolve();};
          tx.onabort=()=>reject(tx.error);
        };
      });
      return {day,cutoff,old};
    });
    const raw = ()=>page.evaluate(()=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('pdf-vocab');
      request.onsuccess=()=>{
        const db=request.result, get=db.transaction('lookups').objectStore('lookups').getAll();
        get.onsuccess=()=>{db.close();resolve(get.result);};
        get.onerror=()=>reject(get.error);
      };
    }));
    assert.ok(JSON.stringify(await raw()).includes(String(old)));
    await page.reload();
    await page.waitForSelector('.term');
    await until(async()=>!(await raw()).some(r=>r.days?.[old]));
    const [manual,archived,legacy] = await raw();
    assert.equal(manual.last,cutoff);
    assert.deepEqual(manual.days,{[cutoff]:1});
    assert.deepEqual(archived,{term:'gleam',book:'archived',page:7,start:33,end:38,count:12,reviewCount:0});
    assert.deepEqual(legacy,{term:'legacy',book:'archived',page:7,start:33,end:38,count:12});
    await page.evaluate(day=>{
      const tomorrow = new Date(day);
      tomorrow.setDate(tomorrow.getDate()+1);
      Date.now = ()=>tomorrow.getTime()+3600000;
      document.dispatchEvent(new Event('visibilitychange'));
    },day);
    await until(async()=>!(await raw()).some(r=>r.days || r.last));
    assert.deepEqual((await raw()).map(r=>r.count),[12,12,12]);
    assert.deepEqual(errors,[]);
    console.log('PASS: startup and rollover remove raw lookup dates without re-querying, preserving legacy counts and anchors');
  } finally { await context.close(); }
};
