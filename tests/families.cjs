// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
const assert = require('node:assert/strict');
const path = require('node:path');
const fixture = require('./fixture.cjs');

module.exports = async function families({browser,origin,out}) {
  const app = await browser.newContext({baseURL:origin,locale:'zh-CN',viewport:{width:1390,height:900},serviceWorkers:'block'});
  app.setDefaultTimeout(9000);
  const errors = [];
  app.on('page',tab=>tab.on('pageerror',e=>{ errors.push(e.stack); console.log(e.stack); }));
  await app.route('**/*',route=>{
    const url = route.request().url();
    if (url.startsWith(origin+'/') && !url.includes('/translate') || /^(blob:|data:)/.test(url)) return route.continue();
    errors.push(url);
    return route.abort();
  });
  const page = await app.newPage();
  const shot = (tab,name)=>tab.screenshot({path:path.join(out,'family-'+name+'.png')});
  const saved = ()=>page.evaluate(async ()=>(await import('/storage.mjs')).records.all());
  const row = word=>'.family-row[data-word="'+word+'"]';
  const popup = async (tab,selector)=>{
    const [next] = await Promise.all([app.waitForEvent('page'),tab.click(selector)]);
    await next.waitForSelector('#family-name');
    return next;
  };
  try {
    await page.goto('/');
    await page.waitForSelector('.textLayer span');
    await page.setViewportSize({width:390,height:560});
    await page.click('#show-notes');
    await page.click('#manual');
    await page.fill('#word','obsession');
    await page.waitForSelector('.od-sense');
    await page.click('#show-pairs');
    await page.locator('.od-choice').nth(2).click();
    const editor = await page.locator('#definition').boundingBox();
    const save = await page.locator('#save').boundingBox();
    assert.ok(editor.y+editor.height<=save.y,'small-screen editor remains above save actions');
    await shot(page,'small-editor');
    await page.fill('#word','apply');
    await page.waitForSelector('#card-family:not([hidden])');
    await page.click('#card-family > summary');
    await page.waitForSelector(row('application'));
    await page.check(row('application')+' input');
    assert.ok(await page.evaluate(()=>['#card','.family-card-body','.family-batch'].every(sel=>{
      const el=document.querySelector(sel); return el.scrollWidth<=el.clientWidth+1;
    })));
    await shot(page,'small-card');
    await page.click('#dismiss');
    await page.click('#hide-notes');
    await page.setViewportSize({width:1390,height:900});
    const lines = ['We help the applicant today.','The application looks helpful.','She checks productivity and derivation.'];
    await page.setInputFiles('#pdf-input',{name:'Family.pdf',mimeType:'application/pdf',buffer:fixture(5,true,lines)});
    await page.waitForSelector('#filename:text-is("Family.pdf")');
    await page.waitForSelector('#file-kind:text-is("浏览器副本")');
    const layer = page.locator('.pdf-page[data-page="1"][data-rendered="true"] .textLayer span').filter({hasText:'help'}).first();
    await layer.waitFor({state:'visible'});
    const [x,y] = await layer.evaluate(async el=>{
      await document.fonts.ready;
      const offset = el.textContent.indexOf('help');
      const r = new Range(); r.setStart(el.firstChild,offset); r.setEnd(el.firstChild,offset+4);
      const b = r.getBoundingClientRect();
      return [b.x+b.width/2,b.y+b.height/2];
    });
    assert.ok(x>0 && y>120,'fixture text has been laid out in the viewport');
    await page.mouse.dblclick(x,y);
    await page.waitForSelector('#card #save:enabled');
    assert.equal(await page.inputValue('#word'),'help');
    if (await page.isVisible('#compact-result')) await page.click('#compact-toggle');
    assert.equal(await page.locator('#card-family').evaluate(el=>el.open),false);
    await page.fill('#definition','原文中的帮助');
    await page.click('#card-family > summary');
    await page.waitForSelector(row('helpful'));
    assert.ok(await page.isDisabled(row('help')+' input'));
    await page.click(row('helpful')+' .family-word');
    await page.waitForSelector('.family-dialog .od-example');
    await page.keyboard.press('Escape');
    assert.equal(await page.inputValue('#definition'),'原文中的帮助');
    await page.evaluate(async ()=>{
      const {custom} = await import('/storage.mjs');
      await custom.add([{word:'helpless',definitions:['我的自定义释义']}]);
    });
    await page.check(row('helpful')+' input');
    await page.check(row('helpless')+' input');
    await shot(page,'card');
    await page.click('#card-family .family-batch .primary');
    await page.waitForSelector('#count:text-is("2")');
    await page.waitForSelector(row('helpless')+' .learning');
    assert.deepEqual((await saved()).map(item=>item.word),['helpful','helpless']);
    assert.equal((await saved()).find(item=>item.word==='helpless').definition,'我的自定义释义');
    assert.ok((await saved()).every(item=>!item.review && !item.filename && !item.bookId));
    await page.click('#save');
    await page.waitForSelector('#count:text-is("3")');
    const original = (await saved()).find(item=>item.word==='help');
    assert.ok(original.anchor && original.filename==='Family.pdf' && original.definition==='原文中的帮助');
    console.log('PASS: family lookup, member details, batch save and preservation of the original PDF draft');

    const tab = await popup(page,'#open-families');
    await tab.fill('#family-search','helpfulness');
    await tab.waitForSelector('#family-name:text-is("help")');
    await tab.waitForSelector(row('help')+' .family-books');
    await tab.click(row('help')+' summary');
    assert.match(await tab.innerText(row('help')),/Family\.pdf/);
    await shot(tab,'list');
    await tab.click('#family-graph');
    assert.ok(await tab.isVisible('.family-tree ul ul .family-node:has-text("helpfulness")'));
    assert.match(await tab.innerText('.family-tree'),/-ful/);
    await shot(tab,'tree');
    const baseline = await saved();
    await tab.click('#family-recap');
    await tab.getByRole('button',{name:'显示释义'}).click();
    await tab.getByRole('button',{name:'下一个'}).click();
    await tab.keyboard.press('Escape');
    assert.deepEqual(await saved(),baseline);
    await tab.click('#family-table');
    await tab.fill('#family-search','申请人');
    await tab.waitForSelector(row('apply'));
    await tab.check(row('apply')+' input');
    await tab.click('.family-batch .text-btn');
    await tab.waitForSelector(row('apply')+' .mastered');
    await tab.click(row('applicability')+' .family-quick');
    await tab.waitForSelector(row('applicability')+' .learning');
    await page.waitForSelector('#count:text-is("4")');
    assert.deepEqual((await saved()).find(item=>item.word==='help'),original);
    await tab.fill('#family-search','');
    for (const value of ['high','low','size','hits','az']) {
      await tab.selectOption('#family-sort',value);
      assert.ok(await tab.locator('.family-option').count()>0);
    }
    await tab.selectOption('#family-scope','basis');
    await tab.waitForSelector('[data-root="apply"]');
    await tab.selectOption('#family-scope','all');
    await tab.click('#family-next');
    await tab.click('#family-prev');
    await tab.setViewportSize({width:360,height:720});
    await tab.fill('#family-search','help');
    await tab.click('[data-root="help"]');
    await tab.waitForSelector(row('help'));
    await shot(tab,'mobile');
    await tab.click('#family-graph');
    assert.ok(await tab.evaluate(()=>['.family-main','#family-members','.family-detail'].every(sel=>{
      const el=document.querySelector(sel); return el.scrollWidth<=el.clientWidth+1;
    })));
    await tab.click('#family-back');
    await tab.waitForSelector('#family-search');
    console.log('PASS: family page, tree, sources, recap, membership, search, sorting, navigation and narrow layout');

    await page.click('#open-preview');
    await page.waitForSelector('#preview-body:not([hidden])');
    const filter = '#preview-foundation';
    await page.waitForSelector(filter+':enabled');
    await page.check(filter);
    const basis = page.locator('.preview-row').filter({has:page.locator('strong:text-is("application")')});
    await basis.waitFor();
    assert.match(await basis.innerText(),/已掌握 · apply/);
    assert.equal(await page.locator('.preview-row strong:text-is("today")').count(),0);
    await shot(page,'preview');
    const graph = await popup(page,'.preview-row:has(strong:text-is("application")) .family-link');
    await graph.waitForSelector('.family-tree');
    assert.equal(await graph.innerText('#family-name'),'apply');
    await graph.close();
    await basis.locator('input').check();
    await page.click('#preview-add');
    await page.waitForSelector('#count:text-is("5")');
    const application = (await saved()).find(item=>item.word==='application');
    assert.ok(application.preview && application.anchor && application.filename==='Family.pdf');
    const limited = await app.newPage();
    await limited.route('**/families.json.gz',request=>request.fulfill({status:404,body:''}));
    await limited.goto('/families.html#application?tree');
    await limited.waitForSelector('#family-loading:has-text("仅显示内置家族")');
    assert.equal(await limited.innerText('#family-name'),'apply');
    await limited.waitForSelector('.family-tree');
    await limited.close();
    const additions = await page.evaluate(async ()=>{
      const {records} = await import('/storage.mjs');
      const add = ()=>records.addUnseen([{word:'help',definition:'不要覆盖原文'},{word:'useful',definition:'有用的'}],
        items=>new Set(items.map(item=>item.word)));
      return Promise.all([add(),add()]);
    });
    assert.deepEqual(additions.flat(),['useful']);
    assert.deepEqual((await saved()).find(item=>item.word==='help'),original);
    assert.deepEqual(errors,[]);
    console.log('PASS: chapter foundation filter, family deep link, preview source anchors and offline operation');
  } catch (error) {
    for (const [i,tab] of app.pages().entries()) await shot(tab,'error-'+i).catch(()=>{});
    throw error;
  } finally { await app.close(); }
};
