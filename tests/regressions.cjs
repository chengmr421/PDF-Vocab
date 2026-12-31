// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
// Exercise actual IndexedDB transactions and separate pages in an empty,
// disposable context. Never depend on the contents of a personal profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fixture = require('./fixture.cjs');
const desktop = {width:1440,height:900};

async function open(app, path = '/') {
  const page = await app.newPage();
  await page.goto(path);
  if (path === '/') await page.waitForSelector('.pdf-page[data-rendered=true] .textLayer span');
  return page;
}
async function lookup(page,word) {
  await page.fill('#word',word);
  await page.click('#lookup');
  await page.waitForSelector('#save:enabled');
}
async function add(page,word) {
  await page.click('#manual');
  await lookup(page,word);
}
const records = page => page.evaluate(async () => (await import('/storage.mjs')).records.all());

async function edits(app) {
  const a = await open(app);
  await add(a,'forest');
  await a.fill('#definition','第一张卡');
  await a.fill('#sentence','A forest.');
  const resize = async width => {
    const old = await a.locator('.pdf-page').first().evaluate(el => el.offsetWidth);
    await a.setViewportSize({width,height:desktop.height});
    await a.waitForFunction(old => document.querySelector('.pdf-page').offsetWidth !== old,old);
    assert.ok(await a.isVisible('#card'));
  };
  await resize(1050);
  assert.equal(await a.inputValue('#definition'),'第一张卡');
  assert.equal(await a.inputValue('#sentence'),'A forest.');

  // Queue the first save behind a real write transaction, then immediately
  // start the next draft. A watchdog also releases the lock if a step fails.
  await a.evaluate(() => new Promise((resolve,reject) => {
    const r = indexedDB.open('pdf-vocab');
    r.onerror = () => reject(r.error);
    r.onsuccess = () => {
      const db = r.result, tx = db.transaction('words','readwrite');
      tx.oncomplete = () => db.close();
      const store = tx.objectStore('words'), start = performance.now();
      const hold = () => {
        if (!window.releaseSave && performance.now() - start < 6000) store.get(1).onsuccess = hold;
      };
      hold();
      resolve();
    };
  }));
  await a.click('#save');
  await a.click('#manual');
  await a.fill('#word','ocean');
  await a.fill('#definition','另一张卡的草稿');
  assert.equal(await a.textContent('#count'),'0');
  await a.evaluate(() => { window.releaseSave = true; });
  await a.waitForSelector('.meaning:has-text("第一张卡")');
  await a.waitForSelector('#save:enabled');
  assert.equal(await a.inputValue('#word'),'ocean');
  assert.equal(await a.inputValue('#definition'),'另一张卡的草稿');
  await a.click('#dismiss');
  console.log('PASS: new card survives a pending save, manual draft survives PDF relayout');

  const v = await open(app,'/vocab.html'), b = await open(app);
  const edit = async page => {
    await page.click('.modify');
    await page.waitForSelector('#save:enabled');
  };
  const change = async text => {
    await edit(b);
    await b.fill('#definition',text);
    await b.click('#save');
    await a.waitForSelector('.meaning:has-text("' + text + '")');
    await v.waitForSelector('#saved-meaning:has-text("' + text + '")');
  };
  await v.click('.term');
  await v.waitForSelector('#sense-list li');
  const [original] = await records(a);
  await edit(a);
  await a.fill('#sentence','My draft.');
  await resize(desktop.width);
  assert.equal(await a.inputValue('#sentence'),'My draft.');
  await change('另一页的修改');
  await a.click('#save');
  await a.waitForSelector('#edit-conflict:has-text("修改")');
  assert.equal((await records(a))[0].definition,'另一页的修改');
  assert.equal(await a.inputValue('#sentence'),'My draft.');
  await change('再次更新');
  await a.click('#reload-record');
  await a.waitForSelector('#save:enabled');
  assert.equal(await a.inputValue('#definition'),'再次更新');
  assert.equal(await a.inputValue('#sentence'),'A forest.');
  const button = await a.locator('#save').boundingBox();
  assert.ok(button.y + button.height <= desktop.height);
  await b.click('.remove');
  await b.click('#confirm-action');
  await v.waitForSelector('#word-detail',{state:'hidden'});
  await a.waitForSelector('.entry',{state:'detached'});
  await a.fill('#sentence','Deleted in another tab.');
  await a.click('#save');
  await a.waitForSelector('#edit-conflict:has-text("删除")');
  assert.ok(await a.isHidden('#reload-record'));
  await a.click('#keep-draft');
  assert.deepEqual(await records(a),[]);
  await a.click('#save');
  await a.waitForSelector('.example:has-text("Deleted in another tab.")');
  const [saved] = await records(a);
  assert.notEqual(original.id,saved.id);
  assert.equal(saved.definition,'再次更新');
  await v.close();
  await a.click('.remove');
  await edit(b);
  await b.fill('#definition','删除确认期间再次修改');
  await b.click('#save');
  await a.waitForSelector('.meaning:has-text("删除确认期间再次修改")',{state:'attached'});
  await a.click('#confirm-action');
  await a.waitForSelector('#toast:has-text("已在其他页面修改")');
  assert.equal((await records(a))[0].definition,'删除确认期间再次修改');
  await b.close();
  console.log('PASS: stale edits cannot overwrite or resurrect, latest reload, explicit copy, live details, resized edit');

  // Simulate a result already in flight when the selection changes. This
  // mock deliberately ignores AbortSignal to test the response guard too.
  await a.route('**/api/status',route=>route.fulfill({json:{online:true}}));
  await a.addInitScript(() => {
    const fetchOriginal = window.fetch;
    window.fetch = (url,options) => {
      if (new URL(url,location.href).pathname !== '/api/translate') return fetchOriginal(url,options);
      window.sent = JSON.parse(options.body);
      window.signal = options.signal;
      return new Promise(resolve => {
        window.deliver = () => resolve(Response.json({translation:'森林（过期的译文）'}));
      });
    };
  });
  await a.reload();
  await a.waitForSelector('.pdf-page[data-rendered=true] .textLayer span');
  await a.waitForSelector('#online-status:has-text("已配置")',{state:'attached'});
  const box = await a.locator('.pdf-page').first().boundingBox();
  await a.mouse.dblclick(box.x+221,box.y+375);
  await a.waitForSelector('.choice');
  await a.click('#online');
  assert.deepEqual(await a.evaluate(()=>window.sent),{text:'forest'});
  await lookup(a,'ocean');
  const ocean = await a.inputValue('#definition');
  assert.match(ocean,/海洋/);
  assert.ok(await a.isHidden('#online'));
  assert.ok(await a.evaluate(() => window.signal.aborted));
  await a.evaluate(() => window.deliver());
  await a.waitForFunction(() => !document.querySelector('#online').disabled);
  assert.equal(await a.inputValue('#definition'),ocean);
  assert.doesNotMatch(await a.textContent('#choices'),/过期/);
  await a.click('#save');
  await a.waitForSelector('.reopen:has-text("ocean")');
  assert.equal((await records(a)).at(-1).definition,ocean);

  await add(a,'forest');
  await a.locator('.od-group[data-pos=noun] button.od-choice').first().click();
  await lookup(a,'ocean');
  assert.match(await a.inputValue('#definition'),/海洋/);
  await a.fill('#definition','自己写的');
  await a.click('#collect-all');
  await a.click('#collect-all');
  await lookup(a,'forest');
  assert.equal(await a.inputValue('#definition'),'自己写的');
  await a.click('#dismiss');
  console.log('PASS: late translation ignored, picked senses reset on word change, manual text retained');

  await a.click('#manage');
  await a.setInputFiles('#csv-input',{name:'pos.csv',mimeType:'text/csv',
    buffer:Buffer.from('word,definition,pos\ncustomrecord,记录,n\ncustomrecord,记录,v\ncustomrecord,录音,n')});
  await a.waitForSelector('#import-status:has-text("已导入")');
  await a.click('#settings [data-close]');
  await add(a,'customrecord');
  const choices = a.locator('#choices .choice');
  assert.equal(await choices.count(),3);
  assert.match(await choices.nth(0).innerText(),/n 记录/);
  assert.match(await choices.nth(1).innerText(),/v 记录/);
  await a.click('#collect-all');
  await a.click('#save');
  await a.waitForSelector('.reopen:has-text("customrecord")');
  assert.equal((await records(a)).at(-1).definition,'n 记录,录音\nv 记录');
  console.log('PASS: CSV gloss shared between noun and verb retained through lookup and save');
  if (fs.existsSync(path.join(__dirname,'../public/dictionary/supplement/meta.json'))) {
    const {shardOf} = await import('../public/core.mjs');
    const pattern = '**/dictionary/supplement/*/'+shardOf('abacate')+'.json.gz';
    await a.route(pattern,r => r.fulfill({status:404,body:''}));
    await a.reload();
    await a.waitForSelector('#status-text:has-text("已就绪")');
    await add(a,'abacate');
    assert.match(await a.textContent('#dictionary-result'),/补充词库分片/);
    assert.equal(await a.textContent('#status-text'),'部分词典可用');
    await a.unroute(pattern);
    await a.click('#lookup');
    await a.waitForSelector('#save:enabled');
    assert.match(await a.inputValue('#definition'),/鳄梨|牛油果/);
    assert.equal(await a.textContent('#status-text'),'离线词典已就绪');
    console.log('PASS: missing supplement flags partial availability, retry restores ready status');
  }
  await a.close();
}

async function reading(app) {
  const a = await open(app);
  const file = {name:'阅读测试.pdf',mimeType:'application/pdf',buffer:fixture(40,true)};
  const load = async () => {
    await a.setInputFiles('#pdf-input',file);
    await a.waitForSelector('#file-kind:has-text("浏览器副本")');
    await a.waitForSelector('.pdf-page[data-page="1"][data-rendered=true]');
  };
  const state = page => page.evaluate(async () => {
    const {shelf,prefs,getPosition} = await import('/reading-store.mjs');
    const id = prefs.get('last');
    return id && {id,meta:await shelf.get(id),pos:getPosition(id),marks:await shelf.marks(id)};
  });
  const jump = async (page,n) => {
    await page.fill('#page',String(n));
    await page.press('#page','Enter');
    await page.waitForSelector('.pdf-page[data-page="' + n + '"][data-rendered=true]');
    assert.equal(await page.inputValue('#page'),String(n));
  };
  await load();
  await a.focus('#page');
  await a.mouse.move(350,490);
  await a.mouse.wheel(0,3240);
  await a.waitForFunction(async () => {
    const {prefs,getPosition} = await import('/reading-store.mjs');
    return getPosition(prefs.get('last'))?.page > 1;
  });
  assert.equal(await a.evaluate(()=>document.activeElement.id),'page');
  await a.press('#page','Tab');
  const scrolled = (await state(a)).pos.page;
  assert.ok(scrolled > 1);
  assert.equal(await a.inputValue('#page'),String(scrolled));
  await a.click('#next');
  assert.equal(await a.inputValue('#page'),String(scrolled+1));
  await a.fill('#page','8');
  await a.press('#page','Escape');
  assert.equal(await a.inputValue('#page'),String(scrolled+1));
  await jump(a,12);
  console.log('PASS: page field after scroll and blur, Next, Escape and Enter');

  const b = await open(app);
  await b.waitForSelector('#file-kind:has-text("浏览器副本")');
  assert.equal(await b.inputValue('#page'),'12');
  await b.click('#bookmarks');
  await b.click('#tab-mine');
  await b.fill('#mark-name','原有书签');
  await b.click('#mark-save');
  await b.click('.mark-edit');
  const old = await state(b);
  assert.equal(old.marks.length,1);
  await a.click('#recent');
  await a.click('.recent-row.is-current .recent-remove');
  await a.click('#confirm-action');
  await a.waitForSelector('#sample-badge');
  await a.waitForSelector('.recent-row',{state:'detached'});
  await a.click('#history [data-close]');
  await b.waitForSelector('#file-kind:has-text("已移除")');
  assert.ok(await b.isHidden('#marks-panel'));
  await b.click('#bookmarks');
  assert.ok(await b.isDisabled('#tab-mine'));
  await b.waitForSelector('.outline-open:has-text("Methods")');
  await b.click('#hide-marks');
  await jump(b,15);
  await b.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
  assert.equal(await state(b),null);
  assert.deepEqual(await b.evaluate(async id => {
    const {shelf,getPosition} = await import('/reading-store.mjs');
    return [getPosition(id),!!await shelf.get(id),await shelf.marks(id)];
  },old.id),[null,false,[]]);

  await load();
  const fresh = await state(a);
  assert.equal(fresh.id,old.id);
  assert.notEqual(fresh.meta.lifetime,old.meta.lifetime);
  assert.equal(fresh.pos.page,1);
  assert.deepEqual(fresh.marks,[]);
  // Replaying queued actions must also be safe before notifications arrive.
  assert.deepEqual(await b.evaluate(async ({meta,marks}) => {
    const {shelf} = await import('/reading-store.mjs');
    return [await shelf.saveMark(marks[0],meta.lifetime,true),
      await shelf.saveMark(marks[0],meta.lifetime,false),await shelf.remove(meta)];
  },old),[false,false,false]);
  await jump(b,20);
  await b.close();
  assert.equal((await state(a)).pos.page,1);
  await a.click('#bookmarks');
  await a.click('#tab-mine');
  await a.fill('#mark-name','新书签');
  await a.click('#mark-save');
  await a.waitForSelector('.mark-open:has-text("新书签")');
  assert.deepEqual((await state(a)).marks.map(m=>m.title),['新书签']);
  await a.close();
  console.log('PASS: removal invalidates stale bookmarks, scroll, pagehide and queued writes after identical PDF reopen');
}

async function search(app) {
  const a = await open(app);
  await add(a,'forest');
  await a.fill('#definition','第一张卡');
  await a.click('#save');
  await a.waitForSelector('.entry');
  await a.evaluate(() => new Promise((resolve,reject) => {
    const r = indexedDB.open('pdf-vocab');
    r.onerror = () => reject(r.error);
    r.onsuccess = () => {
      const db = r.result, tx = db.transaction('words','readwrite');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore('words');
      for (let i=1;i<=5000;i++) store.add({word:'forest '+i,definition:'n 森林，林地\nv 植树',
        sentence:'The forest is beautiful.',filename:'阅读测试.pdf',page:(i%200)+1,
        phonetics:{uk:'ˈfɒɹɪst',us:'ˈfɔɹəst'}});
    };
  }));
  const v = await open(app,'/vocab.html');
  await v.waitForSelector('#word-table[aria-rowcount="5002"]');
  const stats = await v.evaluate(() => {
    const result = [];
    for (const query of ['f','fo','for','fore','forest','forest 11','']) {
      const field = document.querySelector('#find-word'), start = performance.now();
      field.value = query;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      const rows = document.querySelector('#word-rows');
      const height = rows.offsetHeight; // include synchronous layout, as in the original reproduction
      const ms = Math.round((performance.now()-start)*10)/10;
      result.push([query,ms,Number(document.querySelector('#word-table').getAttribute('aria-rowcount'))-1,
        rows.childElementCount,height]);
    }
    return result;
  });
  assert.deepEqual(stats.map(s=>s[2]),[5001,5001,5001,5001,5001,111,5001]);
  assert.ok(stats.every(s => s[3] <= 128 && s[4] > 0));
  console.log('SEARCH [query,ms,matches,rendered,px]',JSON.stringify(stats));
  const at = async ratio => v.locator('#word-scroll').evaluate(async (el,ratio) => {
    el.scrollTop = ratio * (el.scrollHeight - el.clientHeight);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  },ratio);
  const visible = () => v.evaluate(() => {
    const y = document.querySelector('thead th').getBoundingClientRect().bottom+2;
    const tr = [...document.querySelectorAll('#word-rows tr')].find(row=>{
      const box = row.getBoundingClientRect();
      return box.top <= y && box.bottom > y;
    });
    return tr && Number(tr.querySelector('.index').textContent);
  });
  await at(1);
  assert.equal(await v.locator('#word-rows .index').last().textContent(),'5001');
  assert.equal(await v.locator('.term').last().textContent(),'forest');
  await at(.5);
  const middle = await visible();
  assert.ok(middle > 2400 && middle < 2600);
  await v.click('#toggle-definitions');
  assert.equal(await visible(),middle);
  assert.equal(await v.locator('#word-rows .definition').count(),0);
  const peek = v.locator('#word-rows tr[aria-rowindex="'+(middle+3)+'"] .peek');
  await peek.click();
  await at(0);
  assert.equal(await visible(),1);
  await at(.5);
  assert.equal(await peek.getAttribute('aria-expanded'),'true');
  await v.fill('#find-word','植树');
  assert.equal(await v.textContent('#matches'),'找到 5000 条');
  assert.equal(await v.locator('#word-rows .definition').count(),0);
  await v.selectOption('#word-order','az');
  assert.equal(await v.locator('.term').first().textContent(),'forest 1');
  await at(1);
  assert.equal(await v.locator('.term').last().textContent(),'forest 5000');
  await v.fill('#find-word','ＦＯＲＥＳＴ 11');
  assert.equal(await v.textContent('#matches'),'找到 111 条');
  assert.equal(await v.locator('.term').first().textContent(),'forest 11');
  const [file] = await Promise.all([v.waitForEvent('download'),v.click('#export-words').then(() => v.click('#csv-full'))]);
  const {parseCsv} = await import('../public/core.mjs');
  const output = [...parseCsv(fs.readFileSync(await file.path(),'utf8'))];
  assert.equal(output.length,5002);
  assert.equal(new Set(output.slice(1).map(row=>row[0])).size,5001);
  assert.deepEqual(output[1].slice(0,2),['forest 5000','n 森林，林地\nv 植树']);
  assert.equal(output.at(-1)[0],'forest');
  await v.fill('#find-word','no-results-here');
  await v.click('#reset-filter');
  await v.selectOption('#word-order','old');
  assert.equal(await v.locator('.term').first().textContent(),'forest');
  await v.setViewportSize({width:390,height:780});
  await v.click('#toggle-definitions');
  await at(.7);
  assert.ok(await visible());
  assert.ok(await v.evaluate(() => {
    const table = document.querySelector('#word-table').getBoundingClientRect();
    const meaning = document.querySelector('.meaning-cell').getBoundingClientRect();
    return Math.abs(meaning.right-table.right) <= 1;
  }),'the spacer must not add a fourth column on narrow screens');
  await at(1);
  assert.equal(await v.locator('.term').last().textContent(),'forest 5000');
  await at(0);
  assert.equal(await visible(),1);
  await a.reload();
  await a.waitForSelector('#count:text-is("5001")');
  await a.fill('#search','FOREST 11');
  assert.equal(await a.locator('.entry').count(),80);
  await a.locator('#list').evaluate(el=>{ el.scrollTop = el.scrollHeight; });
  await a.waitForSelector('.entry:nth-child(111)');
  await a.fill('#search','第一张卡');
  assert.equal(await a.locator('.entry').count(),1);
  assert.equal(await a.textContent('.reopen'),'forest');
  console.log('PASS: 5,001 records, scroll jumps, mask, peek, sort, normalized filters, narrow table, sidebar, full CSV');
}

async function seededReader(app,rows) {
  const page = await open(app,'/api/status');
  await page.evaluate(async list => {
    const {records} = await import('/storage.mjs');
    for (const row of list) await records.save({sentence:'',filename:'',page:'',...row});
  },rows);
  await page.goto('/');
  await page.waitForSelector('.pdf-page .textLayer span');
  return page;
}

async function retryRename(app) {
  const r = await seededReader(app,[{word:'forest',surface:'forests',definition:'森林',sentence:'We protect the forests.'}]);
  const v = await open(app,'/vocab.html');
  await v.click('#open-review');
  await v.check('[name=review-mode][value=cloze]');
  await v.click('#begin-review');
  await v.fill('#review-input','mistake');
  await v.click('#reveal-answer');
  await v.locator('#rates button').first().click();
  await v.waitForSelector('#retry-missed');
  await r.click('.modify');
  await r.waitForSelector('#save:enabled');
  await r.fill('#word','ocean');
  await r.fill('#definition','海洋');
  await r.fill('#sentence','We sailed the ocean.');
  await r.click('#save:enabled');
  await v.waitForSelector('#word-rows .term:text-is("ocean")');
  assert.ok(await v.isHidden('#retry-missed'));
  assert.deepEqual(await v.evaluate(async ()=>(await import('/storage.mjs')).studyStore.history('ocean')),[]);
  console.log('PASS: a renamed card cannot receive a retry of the old word');
}

async function linkedSenses(app) {
  const r = await seededReader(app,[
    {word:'spring',definition:'泉水',sentence:'A fresh spring.'},
    {word:'spring',definition:'春天',sentence:'It is spring.',examples:[
      {filename:'A.pdf',page:1,sentence:'Spring is here.'}
    ]}
  ]);
  const v = await open(app,'/vocab.html');
  await v.click('#word-rows tr[data-id="2"] .term');
  const linked = v.locator('#detail-senses .sense-entry button');
  await linked.waitFor();
  const oldUrl = await v.locator('#detail-senses .source-link').evaluate(a=>a.href);
  await v.click('#edit-example');
  await v.fill('#example-text','My unsaved spring draft.');
  await r.locator('#entries .remove').last().click();
  await r.click('#confirm-action');
  await v.waitForSelector('#word-rows tr[data-id="1"]',{state:'detached'});
  assert.equal(await linked.count(),0);
  assert.equal(await v.locator('#example-options option[value="A fresh spring."]').count(),0);
  assert.equal(await v.inputValue('#example-text'),'My unsaved spring draft.');
  await v.close();
  await r.click('.modify');
  await r.click('#prior-senses summary');
  await r.getByRole('button',{name:'移除此例句'}).click();
  await r.click('#save:enabled');
  await r.waitForSelector('#card',{state:'hidden'});
  assert.equal((await records(r))[0].examples.length,0);
  const fallback = await open(app,oldUrl);
  await fallback.waitForSelector('.pdf-page[data-rendered=true] .textLayer span');
  assert.match(await fallback.textContent('#toast'),/例句已变动/);
  assert.equal((await records(fallback)).length,1);
  console.log('PASS: peer removal updates senses and example choices, keeps drafts and handles obsolete links');
}

async function loadPdf(p,name,buffer) {
  await p.setInputFiles('#pdf-input',{name,buffer,mimeType:'application/pdf'});
  await p.waitForFunction(n=>document.querySelector('#filename').textContent===n &&
    document.querySelector('.pdf-page[data-rendered=true] .textLayer span') &&
    document.querySelector('#file-kind').textContent!=='保存中…',name);
}

async function margins(app) {
  const p = await open(app);
  await loadPdf(p,'Margins.pdf',fixture(2,false,
    ['Forest Journal 1','The story starts here.','Page 1'],
    ['Forest Journal 2','We hiked through the forest.','Page 2']));
  await p.click('#open-preview');
  await p.waitForSelector('#preview-body');
  await p.fill('#preview-to','2');
  await p.click('#preview-pages button');
  await p.waitForSelector('#preview-body');
  await p.fill('#preview-query','forest');
  const row = p.locator('.preview-row').filter({has:p.locator('strong:text-is("forest")')});
  await row.locator('.preview-gloss').click();
  await row.locator('textarea').fill('自定义森林');
  await row.locator('input').check();
  await p.check('#preview-margins');
  assert.match(await row.innerText(),/1 次 · 第 2 页/);
  assert.equal(await row.locator('p').innerText(),'We hiked through the forest.');
  await p.uncheck('#preview-margins');
  assert.equal(await row.locator('p').innerText(),'Forest Journal 1');
  await p.check('#preview-margins');
  await p.click('#preview-add');
  await p.waitForSelector('.preview-saved-row strong:text-is("forest")');
  const [card] = await records(p);
  assert.deepEqual([card.page,card.sentence,card.anchor.quote,card.definition],
    [2,'We hiked through the forest.','forest','自定义森林']);
  console.log('PASS: toggling margin filtering preserves edits and saves the first body occurrence');
}

async function appendedReading(app) {
  const p = await seededReader(app,[{word:'forest',definition:'森林',tags:['旧标签'],
    sentence:'A forest in winter.',review:{rating:2,count:2,days:5,due:12345678}}]);
  const [original] = await records(p);
  await loadPdf(p,'Other.pdf',fixture(2,false,['We explored a forest yesterday.']));
  const b = await p.locator('.pdf-page').first().boundingBox(), scale = b.width/576;
  await p.mouse.dblclick(b.x+(45+9.6*17)*scale,b.y+73*scale);
  await p.selectOption('#prior-senses select','1');
  await p.click('#save:enabled');
  await p.waitForSelector('#card',{state:'hidden'});
  const [{examples,...unchanged}] = await records(p);
  assert.deepEqual(unchanged,original);
  assert.equal(examples[0].anchor.quote,'forest');
  await p.click('#open-known');
  await p.click('[data-view="chapters"]');
  const chapter = p.locator('#known-sources details:has-text("Other.pdf") .known-chapter');
  await chapter.filter({hasText:'3 个熟词'}).waitFor();
  await p.click('#recount-known');
  await p.waitForSelector('#recount-known:enabled');
  assert.match(await chapter.innerText(),/统计至第 1 页「forest」 · 3 个熟词/);
  console.log('PASS: appended sources participate in chapter scans without rewriting the original card');
}

async function reselectHistory(app) {
  const p = await open(app), first = fixture(5), second = fixture(6);
  await p.uncheck('#keep-copy');
  await loadPdf(p,'First.pdf',first);
  await p.waitForSelector('#file-kind:text-is("仅记位置")');
  await p.selectOption('#zoom',{label:'150%'});
  await p.click('#next');
  await p.waitForFunction(()=>document.querySelector('#page').value==='2');
  await p.check('#keep-copy');
  await loadPdf(p,'Second.pdf',second);
  await p.click('#jump-back');
  await p.waitForSelector('#reconnect[open]');
  await p.keyboard.press('Escape');
  assert.equal(await p.innerText('#filename'),'Second.pdf');
  assert.ok(await p.isDisabled('#jump-forward'));
  await p.click('#jump-back');
  async function select(buffer) {
    const chooser = p.waitForEvent('filechooser');
    await p.click('#locate');
    await (await chooser).setFiles({name:'First.pdf',mimeType:'application/pdf',buffer});
  }
  await select(second);
  await p.waitForSelector('#resume-help:has-text("文件内容与收藏时不同")');
  assert.equal(await p.innerText('#filename'),'Second.pdf');
  await select(first);
  await p.waitForFunction(()=>document.querySelector('#filename').textContent==='First.pdf' &&
    document.querySelector('#page').value==='2' && document.querySelector('#file-kind').textContent==='浏览器副本');
  assert.equal(await p.inputValue('#zoom'),'150%');
  await p.click('#jump-forward:enabled');
  await p.waitForSelector('#filename:text-is("Second.pdf")');
  await p.click('#jump-back:enabled');
  await p.waitForSelector('#filename:text-is("First.pdf")');
  await p.click('#jump-back:enabled');
  await p.waitForFunction(()=>document.querySelector('#page').value==='1');
  assert.equal(await p.innerText('#filename'),'First.pdf');
  console.log('PASS: cancel, mismatched file and valid reselection preserve zoom and both navigation stacks');
}

module.exports = async function regressions({browser,origin}) {
  for (const run of [edits,reading,search,retryRename,linkedSenses,margins,appendedReading,reselectHistory]) {
    const app = await browser.newContext({locale:'zh-CN',viewport:desktop,baseURL:origin,serviceWorkers:'block'});
    app.setDefaultTimeout(10000);
    const errors = [];
    app.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
    await app.route('**/*',route=>{
      const url = route.request().url();
      if (url.startsWith(origin+'/') || /^(data:|blob:)/.test(url)) return route.continue();
      errors.push(url);
      return route.abort();
    });
    try {
      await run(app);
      assert.deepEqual(errors,[]);
    } finally { await app.close(); }
  }
};
