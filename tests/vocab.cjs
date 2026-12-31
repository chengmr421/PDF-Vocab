// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
const assert = require('node:assert/strict');
const path = require('node:path'), fs = require('node:fs');

// The parent test launches an isolated, persistent profile inside tmp/pdf-vocab.
module.exports = async function checkWords({page, out, faults, expected, definition}) {
  await page.locator('#viewport').evaluate(v=>{ v.scrollTop = 162; });
  const before = await page.locator('#viewport').evaluate(v=>[v.scrollTop,v.scrollLeft]);
  assert.ok(before[0] > 0);
  const popup = page.waitForEvent('popup');
  await page.click('#all-words');
  const words = await popup;
  words.setDefaultTimeout(6000);
  words.on('pageerror',e=>faults.push(e.message));
  words.on('response',r=>{ if (r.status()>=400) faults.push(r.status()+' '+r.url()); });
  const shot = name=>words.screenshot({path:path.join(out,name+'.png')});
  const waitForRows = n => words.waitForFunction(value=>document.querySelectorAll('#word-rows tr').length===value,n);
  try {
    await waitForRows(1);
    assert.equal(new URL(words.url()).pathname,'/vocab.html');
    assert.equal(await words.textContent('.term'),'forest');
    assert.equal(await words.textContent('.definition'),definition);
    await words.waitForSelector('tbody .phonetics > span');
    assert.match(await words.textContent('tbody .phonetics'),/英.*美/);
    await words.click('.term');
    await words.waitForSelector('#sense-list li');
    assert.equal(await words.textContent('#saved-meaning'),definition);
    assert.ok(await words.locator('.sense-text').count() > 2);
    await words.click('#close-detail');
    assert.equal(await words.textContent('.definition'),definition);
    await words.click('#toggle-definitions');
    assert.equal(await words.locator('.definition').count(),0);
    assert.doesNotMatch(await words.textContent('#word-rows'),/森林/);
    await words.reload();
    await words.waitForSelector('.peek');
    assert.equal(await words.locator('.definition').count(),0);
    const event=words.waitForEvent('download');
    await words.click('#export-words');
    await words.click('#csv-full');
    const file=await event;
    const dest=path.join(out,'review.csv');
    await file.saveAs(dest);
    assert.deepEqual(fs.readFileSync(dest),expected);
    await page.click('#manual');
    await page.fill('#word','canopy');
    await page.fill('#definition','林冠，树冠');
    await page.click('#save');
    await waitForRows(2);
    await words.locator('.peek').first().click();
    assert.equal(await words.locator('.definition').count(),1);
    assert.equal(await words.textContent('.definition'),'林冠，树冠');
    assert.doesNotMatch(await words.textContent('#word-rows'),/森林/);
    await words.locator('.peek.visible').click();
    assert.equal(await words.locator('.definition').count(),0);
    await words.click('#toggle-definitions');
    await page.locator('.entry').first().locator('.modify').click();
    await page.fill('#definition','树冠层');
    await page.click('#save');
    await words.waitForSelector('.definition:has-text("树冠层")');
    await page.locator('.entry').first().locator('.remove').click();
    await page.click('#confirm-action');
    await waitForRows(1);
    assert.equal(await words.textContent('.definition'),definition);
    console.log('PASS: separate page, live create/edit/delete, hide, reload, single answer and unchanged full CSV');

    const added = await words.evaluate(async()=>{
      const {records}=await import('/storage.mjs');
      const examples = [
        ['underneath','prep. 在……下面'],['at first glance','乍一看，初看起来'],['dappled','adj. 有斑点的，斑驳的'],
        ['resilient','adj. 能迅速恢复的，适应力强的'],['beneath','prep. 在……之下'],['underground','adj. 地下的；adv. 在地下'],
        ['canopy','n. 林冠，树冠'],['exchange','n. 交流，交换；v. 交换'],['remarkable','adj. 非凡的，引人注目的']
      ];
      const more = Array.from({length:96},(_,i)=>['word '+(i+1),'释义 '+(i+1)]);
      for (let i=75;i<90;i+=2) more[i][1] += '\n第二行\n第三行\n第四行';
      more[0]=['<b>literal</b>','<img src="x" onerror="throw 1">'];
      more[1]=['book','书'];
      more[2]=['reading','阅读'];
      more[3]=['happy','开心'];
      more[4]=['bioluminescence','生物发光'];
      return Promise.all(more.concat(examples).map(([word,definition],i)=>records.save({
        word,definition,sentence:'',filename:'The Language of Trees.pdf',page:i%3+1
      })));
    });
    await words.reload();
    await waitForRows(106);
    assert.equal(await words.locator('#word-rows img, #word-rows b').count(),0);
    assert.equal(await words.locator('.term').last().textContent(),'forest');
    await words.waitForSelector('tr:has(.term:text-is("canopy")) .phonetics span');
    assert.equal(await words.evaluate(async()=>{
      const {records}=await import('/storage.mjs');
      return (await records.all()).find(r=>r.word==='canopy').phonetics;
    }),undefined);
    await shot('vocab');
    await words.selectOption('#word-order','old');
    assert.equal(await words.locator('.term').first().textContent(),'forest');
    await words.selectOption('#word-order','az');
    const terms = await words.locator('.term').allTextContents();
    assert.ok(terms.indexOf('canopy') < terms.indexOf('forest'));
    await words.fill('#find-word','树冠');
    await waitForRows(1);
    assert.equal(await words.textContent('.term'),'canopy');
    await words.fill('#find-word','AT first');
    await waitForRows(1);
    assert.equal(await words.textContent('.term'),'at first glance');
    const {shardOf} = await import('../public/core.mjs');
    const {gunzipSync} = require('node:zlib');
    const dictionary = path.join(__dirname,'../public/dictionary');
    const shard = (folder,word) => {
      const file = path.join(dictionary,folder,shardOf(word)+'.json.gz');
      return fs.existsSync(file) ? JSON.parse(gunzipSync(fs.readFileSync(file)))[word] : undefined;
    };
    const soundText = (tag,sound) => sound ? tag + (/^\/.*\/$|^\[.*\]$/.test(sound) ? sound : '/'+sound+'/') : '';
    const expectedFallback = word => {
      const detail = shard('detail',word), ipa = shard('ipa',word);
      const regions = soundText('英',detail?.ipa?.[0] || ipa?.[0]) + soundText('美',detail?.ipa?.[1] || ipa?.[1]);
      return regions || soundText('音标',shard('',word)?.[1]);
    };
    for (const [term,sounds] of [['book',expectedFallback('book')],['reading',expectedFallback('reading')],['happy','音标/ˈhæp.i/']]) {
      await words.fill('#find-word',term);
      await waitForRows(1);
      await words.waitForSelector('tr .phonetics > span');
      assert.equal(await words.textContent('tr .phonetics'),sounds);
      await words.click('.term');
      await words.waitForSelector('#sense-list li');
      assert.equal(await words.textContent('#detail-phonetics'),sounds);
      await words.click('#close-detail');
    }
    await words.fill('#find-word','bioluminescence');
    await words.waitForSelector('tr .phonetics > span');
    await words.click('.term');
    await words.waitForSelector('#sense-list li');
    assert.match(await words.textContent('#sense-status'),/ECDICT/);
    assert.match(await words.textContent('#sense-list'),/生物.*发光/);
    assert.equal(await words.textContent('#detail-phonetics'),await words.textContent('tr .phonetics'));
    await words.click('#close-detail');
    console.log('PASS: legacy IPA read-only, UK and US, generic IPA, supplementary IPA, ECDICT detail');
    await words.fill('#find-word','literal');
    await waitForRows(1);
    await words.click('.term');
    await words.waitForSelector('#sense-status:has-text("未收录")');
    assert.equal(await words.textContent('#detail-term'),'<b>literal</b>');
    assert.equal(await words.locator('#word-detail img, #word-detail b').count(),0);
    await words.click('#close-detail');
    await words.fill('#find-word','nomatcheszzz');
    await words.click('#reset-filter');
    await waitForRows(106);
    await words.selectOption('#word-order','new');
    await words.locator('#word-scroll').evaluate(v=>{ v.scrollTop=2000; });
    const anchor = () => words.locator('#word-scroll').evaluate(v=>{
      const top=v.getBoundingClientRect().top + v.querySelector('thead').offsetHeight;
      return [...v.querySelectorAll('tbody tr')].find(row=>row.getBoundingClientRect().bottom > top+2).dataset.id;
    });
    const previous = await anchor();
    await words.click('#toggle-definitions');
    assert.equal(await anchor(),previous);
    await words.locator('#word-scroll').evaluate(v=>{ v.scrollTop = 0; });
    await words.locator('.peek').nth(1).click();
    await shot('vocab-masked');
    await words.setViewportSize({width:375,height:790});
    await shot('vocab-mobile');
    await words.locator('.term').first().press('Enter');
    await words.waitForSelector('.sense-text');
    await shot('vocab-mobile-detail');
    assert.equal(await words.locator('#detail-scroll').evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);
    await words.click('#close-detail');
    await words.setViewportSize({width:320,height:640});
    for(const width of [320,390,690,1024]) {
      await words.setViewportSize({width,height:740});
      const sizes = await words.evaluate(()=>['.top','main','.filters','#word-scroll'].map(s=>{
        const node=document.querySelector(s);
        return [s,node.scrollWidth-node.clientWidth,node.getBoundingClientRect().right-innerWidth];
      }));
      for (const [selector,diff,right] of sizes) assert.ok(diff<=1 && right<=1,selector+' width '+width+' '+JSON.stringify(sizes));
    }
    await words.click('#toggle-definitions');
    await words.evaluate(async ids=>{
      const {records}=await import('/storage.mjs');
      await Promise.all(ids.map(id=>records.remove(id)));
    },added);
    await words.reload();
    await waitForRows(1);
    const close = words.waitForEvent('close');
    await words.click('#reader-link');
    await close;
    assert.deepEqual(await page.locator('#viewport').evaluate(v=>[v.scrollTop,v.scrollLeft]),before);
    assert.equal(await page.textContent('#percent'),'110%');
    console.log('PASS: all 106 entries, multiline and special text, search, sorting, narrow screens and return to original position');
  } catch (e) {
    if (!words.isClosed()) await shot('vocab-error');
    throw e;
  }
};
