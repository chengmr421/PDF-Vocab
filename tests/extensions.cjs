// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
// Run against a local test server with Playwright Core. No real user profile or network access.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const fixture=require('./fixture.cjs');
const origin='http://localhost:8765';
const exe=process.env.APP_BROWSER||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(f=>fs.existsSync(f));
async function run(browser,out){
  const errors=[];
  const ctx=await browser.newContext({locale:'zh-CN',baseURL:origin,viewport:{width:1360,height:860},serviceWorkers:'block'});
  try {
    await exercise(ctx,out,errors);
  } catch (error) {
    for (const p of ctx.pages()) {
      const name=p.url().includes('vocab.html')?'vocab':'reader';
      await p.screenshot({path:path.join(out,'failure-extensions-'+name+'.png')}).catch(()=>{});
    }
    throw error;
  } finally {
    await ctx.close();
  }
}
async function exercise(ctx,out,errors){
  ctx.setDefaultTimeout(7500);
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  await ctx.route('**/*',r=>{
    const url=r.request().url();
    if(url.startsWith(origin+'/')&&!url.includes('/translate')||url.startsWith('blob:')||url.startsWith('data:'))return r.continue();
    errors.push(url);
    return r.abort();
  });
  const p=await ctx.newPage();
  const snap=(page,name)=>page.screenshot({path:path.join(out,'extensions-'+name+'.png')});
  const get=()=>p.evaluate(async()=>await (await import('/storage.mjs')).records.all());
  const open=async(name,lines)=>{
    await p.setInputFiles('#pdf-input',{name,mimeType:'application/pdf',buffer:fixture(5,true,lines)});
    await p.waitForSelector('#filename:text-is("'+name+'")');
    await p.waitForSelector('#file-kind:text-is("浏览器副本")');
    await p.waitForSelector('.textLayer span:has-text("forest")');
  };
  await p.goto('/');
  await p.waitForSelector('.textLayer span:has-text("forest")');
  await open('First.pdf',['The forest is far away.','We saw Alice in London.','The forests are green.']);
  const pick=async(offset,line=0)=>{
    const b=await p.locator('.pdf-page').first().boundingBox(),k=b.width/576;
    await p.mouse.dblclick(b.x+(45+offset*9.6)*k,b.y+(73+line*38)*k);
    await p.waitForSelector('#card:not([hidden]) #save:enabled');
    await p.waitForTimeout(180);
  };
  await pick(6);
  await p.fill('#definition','森林');await p.click('#save');
  await p.waitForSelector('#count:text-is("1")');
  await pick(6,2);
  await p.waitForSelector('#prior-senses select');
  await snap(p,'prior');
  await p.selectOption('#prior-senses select','1');
  await p.click('#save');
  await p.waitForSelector('#card',{state:'hidden'});
  let list=await get();
  assert.equal(list.length,1);
  assert.match(list[0].examples[0].sentence,/forests/);
  assert.equal(list[0].definition,'森林');
  await pick(6);
  await p.fill('#definition','林立的一片');
  await p.fill('#word-tags','小说,文学');
  await p.click('#save');
  await p.waitForSelector('#count:text-is("2")');
  assert.equal((await get()).length,2);
  await p.click('#highlight-menu');await p.check('#hover-meaning');
  await p.click('#highlight-menu');
  const b=await p.locator('.pdf-page').first().boundingBox();
  await p.mouse.move(b.x+100*b.width/576,b.y+73*b.width/576);
  await p.waitForSelector('#word-tooltip:has-text("森林")');await snap(p,'hover');
  console.log('PASS: duplicate hints, new sense, anchored plural example, tag editor, hover');
  await pick(8,1);await p.keyboard.press('Escape');
  await p.click('#open-lookups');
  await p.waitForSelector('.collection-row:has-text("forest")');
  await snap(p,'lookups');
  await p.selectOption('#lookup-history select:first-of-type','miss');
  await p.waitForSelector('#lookup-history .collection-row');
  await p.check('#lookup-history .collection-row input');
  await p.click('#lookup-history .collection-actions button:text-is("忽略")');
  await p.selectOption('#lookup-history select:first-of-type','hidden');
  await p.waitForSelector('#lookup-history .collection-row');
  await p.check('#lookup-history .collection-row input');
  await p.click('#lookup-history .collection-actions button:text-is("恢复显示")');
  await p.selectOption('#lookup-history select:first-of-type','week');
  await p.waitForSelector('#lookup-history .collection-row:has-text("7 天")');
  await p.selectOption('#lookup-history select:first-of-type','miss');
  await p.locator('#lookup-history .collection-word').first().click();
  await p.waitForSelector('#card');
  assert.match(await p.inputValue('#sentence'),/Alice/);
  await p.keyboard.press('Escape');
  await p.click('#open-preview');
  await p.waitForSelector('#preview-body');
  await p.check('#preview-names');
  await p.waitForSelector('.preview-row');
  const first=await p.locator('.preview-row strong').first().textContent();
  await p.locator('.preview-row input[type=checkbox]').first().check();
  await p.click('#ignore-selected');
  assert.equal(await p.locator('.preview-row strong:text-is("'+first+'")').count(),0);
  p.once('dialog',d=>d.accept(''));await p.click('#restore-ignored');
  await p.waitForSelector('.preview-row strong:text-is("'+first+'")');
  await p.keyboard.press('Escape');
  console.log('PASS: lookup filters, ignore and restore, preview exclusions');
  await p.click('#next');await p.waitForFunction(()=>document.querySelector('#page').value==='2');
  await p.click('#jump-back');await p.waitForFunction(()=>document.querySelector('#page').value==='1');
  await p.click('#jump-forward');await p.waitForFunction(()=>document.querySelector('#page').value==='2');
  await open('Second.pdf',['A forest again.','These forests are big.']);
  await p.click('#find-toggle');await p.fill('#pdf-query','forest');await p.check('#find-forms');
  await p.waitForFunction(()=>document.querySelector('#find-count').textContent.includes('/ 5'));
  await p.click('#find-shelf');
  await p.waitForSelector('#shelf-hits .shelf-match:has-text("First.pdf")');
  await snap(p,'cross-book');
  await p.locator('#shelf-hits .shelf-match:has-text("First.pdf")').first().click();
  await p.waitForSelector('#filename:text-is("First.pdf")');
  await p.click('#jump-back');await p.waitForSelector('#filename:text-is("Second.pdf")');
  await p.click('#jump-forward');await p.waitForSelector('#filename:text-is("First.pdf")');
  console.log('PASS: search variants and across books, back/forward and exact source navigation');
  const v=await ctx.newPage();
  await v.goto('/vocab.html');await v.waitForSelector('#open-review:enabled');
  await v.click('#open-review');await v.click('#practice');
  assert.deepEqual(await v.locator('[name=review-mode]').evaluateAll(nodes=>nodes.map(n=>n.value)),['en','zh','spell','cloze','mixed']);
  await v.check('[name=review-mode][value=spell]');await v.click('#begin-review');
  await v.fill('#review-input','forst');await v.click('#reveal-answer');
  await v.waitForSelector('#spelling-diff .missing');
  await snap(v,'typo');
  await v.locator('#rates button').first().click();
  await v.fill('#review-input','forest');await v.click('#reveal-answer');
  await v.locator('#rates button').nth(2).click();
  await v.waitForSelector('#retry-missed:has-text("1 条")');
  await v.click('#retry-missed');
  await v.waitForSelector('#review-position:text-is("1 / 1")');
  await v.fill('#review-input','forest');await v.click('#reveal-answer');await v.locator('#rates button').nth(2).click();
  await v.waitForSelector('#review-result');assert.ok(await v.isHidden('#retry-missed'));
  await v.click('#end-review');
  assert.ok((await get()).every(x=>!x.review));
  console.log('PASS: spelling difference and isolated retry preserve schedule');
  await v.click('#manage');
  const manager=v.locator('#manage-words');
  const all=manager.locator('.collection-pager input');
  await all.check();
  await manager.locator('.collection-actions input').fill('自然');
  v.once('dialog',d=>d.accept());await manager.getByRole('button',{name:'应用'}).click();
  await v.waitForSelector('.collection-row:has-text("#自然")');
  assert.ok((await get()).every(r=>r.tags.includes('自然')));
  await snap(v,'bulk');
  const logs=()=>v.evaluate(async()=>(await import('/storage.mjs')).studyStore.history('forest'));
  const old=await logs();
  await all.check();v.once('dialog',d=>d.accept());await manager.getByRole('button',{name:'移入回收站'}).click();
  await v.waitForSelector('.collection-list:has-text("没有符合条件")');
  assert.equal((await get()).length,0);assert.equal((await logs()).length,0);
  await manager.locator('select').first().selectOption('bin');
  await v.waitForSelector('.collection-row');
  await all.check();v.once('dialog',d=>d.accept());await manager.getByRole('button',{name:'恢复',exact:true}).click();
  await v.waitForSelector('.collection-list:has-text("没有符合条件")');
  assert.equal((await get()).length,2);assert.deepEqual(await logs(),old);
  console.log('PASS: bulk tags, recycling and exact review event restoration');
  assert.deepEqual(errors,[]);
}
module.exports=run;
if(require.main===module)(async()=>{
  const temp=path.resolve(__dirname,'../tmp/pdf-vocab');
  fs.mkdirSync(temp,{recursive:true});
  const out=fs.mkdtempSync(path.join(temp,'extensions-'));
  console.log(out);
  const browser=await chromium.launch({executablePath:exe,headless:true});
  try{await run(browser,out);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
