// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {gunzipSync} = require('node:zlib');

module.exports = async function checkSupplement({app,page,origin,selectLine,count}) {
  const {keyOf,lookupKey,shardOf} = await import('../public/core.mjs');
  const dict = path.join(__dirname,'../public/dictionary');
  const manifest = path.join(dict,'supplement','meta.json');
  if (!fs.existsSync(manifest)) return;
  const meta = JSON.parse(fs.readFileSync(manifest));
  const data = (folder,word) => JSON.parse(gunzipSync(fs.readFileSync(path.join(dict,folder,shardOf(word)+'.json.gz'))))[word];
  const supplement = word => data('supplement/'+meta.generation,word);
  assert.equal(supplement('viable'),undefined);
  assert.equal(supplement('deplored').lemma,'deplore');
  assert.equal(supplement('deplore').add.length,1);
  assert.ok(!data('open/index','abacate'));
  assert.ok(!data('','abacate'));
  assert.ok(supplement('abacate').add.length);
  const form = "rankin'";
  const proper = data('open/index',form) || data('open/index',lookupKey(form));
  assert.ok(proper?.length);
  assert.ok(proper.every(key => data('open',key).every(entry =>
    entry.pos_groups.every(group => group.proper_name || group.pos === 'name'))));
  assert.equal(supplement(form).common,true);

  const lines = ['The plan is viable.','They deplored the decision.','We bought abacate at the market.',
    "They said it was rankin' tonight.",'He was known as a swiller.',
    'The adlayers formed on the surface.','They used modus ponens.',
    'The shoes were called cracows.','Check the spelling of claviest.'];
  const direct = supplement('swiller')?.add?.some(s=>s[3] === 'assistant');
  if (direct) {
    const {checkWordForms} = await import('./supplement-forms.mjs');
    checkWordForms(path.join(dict,'supplement',meta.generation));
  }
  const filename = 'ECDICT 离线验证.pdf';
  const records = () => page.evaluate(async () => (await import('/storage.mjs')).records.all());
  const previous = await records();
  await page.setInputFiles('#pdf-input',{name:filename,mimeType:'application/pdf',
    buffer:require('./fixture.cjs')(2,false,lines)});
  const ready = () => page.waitForSelector('.textLayer span:has-text("They deplored")');
  await ready();
  const pattern = origin+'/**';
  const local = async route => {
    assert.equal(new URL(route.request().url()).origin,origin);
    await route.fulfill({response:await route.fetch({maxRedirects:0,maxRetries:2})});
  };
  await app.route(pattern,local);
  await app.setOffline(true);
  async function select(row,word) {
    await selectLine(lines[row].indexOf(word),word.length,78+38*row);
    assert.equal(keyOf(await page.inputValue('#word')),keyOf(word));
  }
  try {
    await page.reload();
    await ready();
    assert.equal(await page.evaluate(()=>navigator.onLine),false);
    for (const route of ['/api/local-model','/api/local-model/start','/api/local-model/stop','/api/local-model/translate']) {
      const response = await page.request.fetch(origin+route,{method:route.endsWith('local-model')?'GET':'POST'});
      assert.equal(response.status(),404);
    }
    await select(0,'viable');
    assert.match(await page.textContent('#dictionary-result'),/Open Dictionary v2\.0/);
    assert.doesNotMatch(await page.textContent('#dictionary-result'),/ECDICT 补译/);
    await page.click('#dismiss');
    await select(1,'deplored');
    assert.equal(await page.textContent('#od-matches strong'),'deplore');
    assert.equal(await page.getAttribute('#collect-all','aria-pressed'),'true');
    const all = await page.inputValue('#definition');
    assert.equal(all,'vt 悲悼、哀叹、深感遗憾、痛惜,强烈反对、谴责');
    await page.getByRole('button',{name:/原义核对.*强烈反对/}).click();
    assert.equal(await page.inputValue('#definition'),'vt 强烈反对、谴责');
    await page.click('#save');
    await count(previous.length+1);
    await select(1,'deplored');
    assert.equal(await page.inputValue('#definition'),all);
    await page.click('#save');
    await count(previous.length+2);
    await select(2,'abacate');
    const abacateCredit = 'ChatGPT';
    assert.equal(supplement('abacate').add[0][3],'assistant');
    assert.ok((await page.textContent('#choices')).includes('ECDICT 补译 · '+abacateCredit));
    assert.match(await page.inputValue('#definition'),/^(?:n )?(?:鳄梨|牛油果)$/u);
    await page.click('#save');
    await count(previous.length+3);
    await select(3,form);
    assert.match(await page.textContent('#choices'),/ChatGPT.*棒/u);
    assert.equal(await page.locator('.od-group').count(),0);
    await page.click('#dismiss');
    if (direct) {
      await select(4,'swiller');
      assert.match(await page.textContent('#choices'),/ChatGPT.*豪饮者/u);
      await page.getByRole('button',{name:/ChatGPT.*豪饮者/u}).click();
      assert.equal(await page.inputValue('#definition'),'n 豪饮者；痛饮者');
      await page.click('#save');
      await count(previous.length+4);
      await select(5,'adlayers');
      assert.equal(await page.textContent('#od-matches strong'),'adlayer');
      assert.match(await page.inputValue('#definition'),/【表面化学】吸附层/u);
      await page.click('#save');
      await count(previous.length+5);
      await select(6,'ponens');
      assert.equal(await page.textContent('#od-matches strong'),'ponens');
      assert.match(await page.inputValue('#definition'),/肯定前件/u);
      await page.click('#save');
      await count(previous.length+6);
      await select(7,'cracows');
      assert.match(await page.inputValue('#definition'),/克拉科夫/u);
      await page.getByRole('button',{name:/ChatGPT.*长尖头鞋/u}).click();
      assert.doesNotMatch(await page.inputValue('#definition'),/克拉科夫/u);
      await page.click('#save');
      await count(previous.length+7);
      await select(8,'claviest');
      assert.match(await page.inputValue('#definition'),/原库误形.*壁炉架/u);
      await page.click('#dismiss');
    }
    await page.reload();
    await ready();
    const saved = await records();
    assert.deepEqual(saved.slice(0,previous.length),previous);
    assert.deepEqual(saved.slice(previous.length).map(r=>r.word),
      ['deplore','deplore','abacate',...(direct ? ['swiller','adlayer','ponens','cracow'] : [])]);
    if (direct) {
      assert.match(saved.at(-3).definition,/吸附层/u);
      assert.match(saved.at(-2).definition,/肯定前件/u);
      assert.match(saved.at(-1).definition,/长尖头鞋/u);
      assert.doesNotMatch(saved.at(-1).definition,/克拉科夫/u);
    }
    assert.ok(saved.slice(previous.length).every(r=>r.filename === filename && r.page === 1));
    assert.deepEqual(saved.slice(previous.length,previous.length+2).map(r=>r.definition),['vt 强烈反对、谴责',all]);
    console.log('PASS: offline PDF supplements, Open Dictionary priority, proper-name homograph, both short-gloss saving modes, and earlier cards survived reload');
  } finally {
    await app.setOffline(false);
    await app.unroute(pattern,local);
  }
};
