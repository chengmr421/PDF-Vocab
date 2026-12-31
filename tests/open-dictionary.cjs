// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {gunzipSync} = require('node:zlib');

// A fresh temporary profile has imported the look up override before this test.
// Use real PDF selections for the editor. Check extra forms in the same browser.
module.exports = async function checkOpen({app,page,out,shot,origin,pdfName,selectLine,count}) {
  const {shardOf,parseCsv} = await import('../public/core.mjs');
  const open = word => JSON.parse(gunzipSync(fs.readFileSync(
    path.join(__dirname,'../public/dictionary/open/',shardOf(word)+'.json.gz'))))[word];
  const word = 'obsession', [entry] = open(word);
  const source = entry.pos_groups[0].meanings;
  assert.deepEqual(source.map(m=>[m.short_gloss,m.priority,m.examples.length]),[
    ['执着状态','core',2],['挥之不去的念头','core',2],['令人沉迷的事物','common',1],['邪灵的外在影响','rare',0]
  ]);
  const requests = [];
  function log(req) {
    const url = new URL(req.url());
    if (url.pathname.endsWith('.json.gz')) requests.push(url.pathname);
  }
  page.on('request', log);
  const status = () => page.textContent('#dictionary-result');
  const lemma = () => page.textContent('#od-matches');
  const pick = async word => {
    await page.click('#od-matches button:has(strong:text-is("'+word+'"))');
    await page.waitForSelector('#od-matches button[aria-pressed=true] strong:text-is("'+word+'")');
  };
  const openFiles = (query, headword = query) => [
    '/dictionary/open/index/'+shardOf(query)+'.json.gz',
    '/dictionary/open/'+shardOf(headword)+'.json.gz'
  ];
  const customAll = '查询, 查阅\nv 抬头看,情况好转,重新联系,查找信息';
  async function selectWord() {
    requests.length = 0;
    await selectLine(4,word.length,252);
    assert.equal(await page.inputValue('#word'),word);
    assert.equal(await page.locator('#lookup-body').evaluate(n=>n.scrollTop),0);
    assert.match(await status(),/Open Dictionary v2.0/);
    assert.deepEqual(requests,openFiles(word));
    assert.equal(await page.inputValue('#sentence'),'His obsession began in July.');
    assert.equal(await page.locator('.od-sense:visible').count(),3);
    assert.equal(await page.locator('.od-example:visible').count(),5);
  }
  await selectWord();
  assert.equal(await page.locator('.od-related').count(),0);
  assert.match(await page.textContent('.od-head'),/名词.*英\/əbˈsɛʃən\/.*美\/əbˈsɛʃən\/.*复数obsessions/);
  const senses = page.locator('.od-sense');
  assert.equal(await senses.count(),4);
  const actual = await senses.evaluateAll(nodes=>nodes.map(n=>({
    sense_id:n.dataset.sense, priority:n.dataset.priority,
    short_gloss:n.querySelector('.od-gloss').textContent,
    learner_explanation:n.querySelector('.od-main').textContent,
    usage_note:n.querySelector('.od-usage p')?.textContent,
    examples:[...n.querySelectorAll('.od-example')].map(p=>({text:p.firstChild.textContent,translation:p.lastChild.textContent}))
  })));
  assert.deepEqual(actual, source.map(({labels,topics,...rest})=>rest));
  const all = 'n 执着状态,挥之不去的念头,令人沉迷的事物,邪灵的外在影响';
  const single = 'n 执着状态';
  assert.equal(await page.inputValue('#definition'),all);
  assert.equal(await page.getAttribute('#collect-all','aria-pressed'),'true');
  assert.equal(await page.inputValue('#sentence'),'His obsession began in July.');
  assert.equal(await page.isVisible('.od-sense[data-priority="rare"]'),false);
  await shot('collect-all');
  await page.click('#collect-all');
  assert.equal(await page.inputValue('#definition'),single);
  await shot('obsession');
  await page.fill('#definition','我正在编辑的释义');
  await page.click('#collect-all');
  await page.click('#collect-all');
  assert.equal(await page.inputValue('#definition'),'我正在编辑的释义');
  await page.click('#collect-all');
  await page.click('.od-usage summary');
  assert.match(await page.innerText('.od-usage[open]'),/an obsession with/);
  await page.click('.od-rare summary');
  assert.equal(await page.locator('.od-sense:visible').count(),4);
  await senses.nth(3).locator('button').click();
  assert.equal(await page.inputValue('#definition'),'n 邪灵的外在影响');
  assert.equal(await page.inputValue('#sentence'),'His obsession began in July.');
  assert.equal(await page.getAttribute('#collect-all','aria-pressed'),'false');
  await shot('obsession-rare');
  await page.click('#dismiss');
  requests.length = 0;
  await selectLine(7,7,154);
  assert.match(await status(),/自定义.*Open Dictionary/);
  assert.equal(await page.inputValue('#definition'),customAll);
  const first = page.locator('.choice').first();
  assert.match(await first.textContent(),/自定义/);
  assert.equal(await page.locator('#lookup-body').evaluate(n=>n.scrollTop),0);
  assert.ok(await first.evaluate(n=>n.getBoundingClientRect().top >= n.closest('#lookup-body').getBoundingClientRect().top));
  assert.deepEqual(requests,openFiles('look up'));
  assert.ok(await page.locator('.od-choice').count()>1);
  await shot('custom');
  await page.click('#collect-all');
  assert.equal(await page.inputValue('#definition'),'查询, 查阅');
  await page.click('#dismiss');
  const fallback = 'bioluminescence';
  const detailFile = path.join(__dirname,'../public/dictionary/detail/',shardOf(fallback)+'.json.gz');
  const fallbackDetail = fs.existsSync(detailFile) ? JSON.parse(gunzipSync(fs.readFileSync(detailFile)))[fallback] : undefined;
  const hasNoun = fallbackDetail?.pos?.length === 1 && fallbackDetail.pos[0] === 'n';
  const fallbackAll = hasNoun ? 'n 生物(性)发光,生物发光' : 'n 生物(性)发光\n生物发光';
  assert.equal(open(fallback),undefined);
  requests.length = 0;
  await selectLine(7,fallback.length,290);
  assert.equal(await page.inputValue('#word'),fallback);
  assert.match(await status(),/ECDICT/);
  assert.equal(await lemma(),'原形 bioluminescence');
  assert.equal(await page.locator('.od-group').count(),0);
  assert.match(await page.inputValue('#definition'),/生物.*发光/);
  const folders = ['open/index/',''];
  if (fs.existsSync(path.join(__dirname,'../public/dictionary/ipa/',shardOf(fallback)+'.json.gz'))) folders.push('ipa/','detail/');
  const originalFiles = folders.map(p=>'/dictionary/'+p+shardOf(fallback)+'.json.gz');
  assert.deepEqual(requests.filter(file => !file.startsWith('/dictionary/supplement/')).sort(),originalFiles.sort());
  assert.ok(requests.filter(file => file.startsWith('/dictionary/supplement/')).every(file =>
    file.endsWith('/'+shardOf(fallback)+'.json.gz')));
  assert.equal(await page.inputValue('#definition'),fallbackAll);
  assert.equal(await page.getAttribute('#collect-all','aria-pressed'),'true');
  await page.locator('#choices button').nth(1).click();
  assert.equal(await page.inputValue('#definition'),hasNoun ? 'n 生物发光' : '生物发光');
  await shot('ecdict');
  await page.click('#collect-all');
  assert.equal(await page.inputValue('#definition'),fallbackAll);
  await page.click('#dismiss');
  await selectLine(4,'adjectives'.length,328);
  assert.match(await status(),/Open Dictionary/);
  assert.equal(await page.textContent('#od-matches [aria-pressed=true] strong'),'adjective');
  await pick('adjectives');
  assert.ok(await page.isVisible('.od-sense[data-priority="rare"]'));
  assert.equal(await page.inputValue('#definition'),'v 使成为形容词');
  await page.click('.od-rare summary');
  assert.equal(await page.isVisible('.od-sense[data-priority="rare"]'),false);
  await page.click('#dismiss');
  // Both forms have ECDICT entries. Only the OD route and the source
  // headword should be fetched, with past / participle duplicates removed.
  requests.length = 0;
  await selectLine(3,9,404);
  assert.equal(await page.inputValue('#word'),'diagnosed');
  assert.match(await status(),/Open Dictionary/);
  assert.match(await lemma(),/原形 diagnose.*过去式.*过去分词/);
  assert.deepEqual(requests,openFiles('diagnosed','diagnose'));
  assert.equal(await page.locator('.od-sense').count(),2);
  assert.equal(await page.inputValue('#definition'),'v 诊断疾病,查明问题原因');
  assert.equal(await page.getAttribute('#collect-all','aria-pressed'),'true');
  assert.equal(await page.inputValue('#sentence'),'We diagnosed his obsessions.');
  await shot('form-past');
  await page.click('#dismiss');
  requests.length = 0;
  await selectLine(17,10,404);
  assert.equal(await page.inputValue('#word'),'obsessions');
  assert.match(await lemma(),/原形 obsession.*复数/);
  assert.ok(requests.every(file => file.startsWith('/dictionary/open/')));
  assert.equal(await page.inputValue('#definition'),all);
  assert.equal(await page.locator('.od-example:visible').count(),5);
  assert.equal(await page.textContent('#count'),'0');
  await page.click('#dismiss');
  await selectLine(4,8,442);
  assert.match(await lemma(),/原形 child.*复数/);
  assert.match(await page.inputValue('#definition'),/孩子；儿童/);
  await pick('children');
  assert.equal(await page.inputValue('#definition'),'prop.n 姓氏');
  await page.click('#dismiss');
  console.log('PASS: PDF past tense, past participle, plural, exact surname switch, default short translations and no ECDICT requests');
  const lookupCases = async words => page.evaluate(async words => {
    const {lookup} = await import('/storage.mjs');
    const {dictionarySenses,formKinds} = await import('/open-dictionary.mjs');
    const results = [];
    for (const word of words) {
      const data = await lookup(word,undefined,{preferLemma:true});
      const sources = dictionarySenses(data).map(s => s.source);
      results.push({word, headword:data.match?.headword, lemma:data.lemma, kinds:formKinds(data), sources:[...new Set(sources)], warning:data.warning});
    }
    return results;
  },words);
  requests.length = 0;
  const forms = [
    ['“CITIES,”','city','复数'], ['‘obsessions’','obsession','复数'], ['conquers','conquer','第三人称单数'],
    ['wept','weep','过去式'], ['swum','swim','过去分词'], ['enlarging','enlarge','现在分词'],
    ['merrier','merry','比较级'], ['cleverest','clever','最高级'], ['more viable','viable','比较级'],
    ['looked up','look up','过去式'], ['marveling','marvel','现在分词'], ['marvelling','marvel','现在分词']
  ];
  const results = await lookupCases(forms.map(([word])=>word));
  for (const [i,r] of results.entries()) {
    assert.equal(r.headword,forms[i][1],r.word);
    assert.equal(r.warning,'');
    assert.equal(r.lemma,forms[i][1],r.word);
    assert.ok(r.sources.some(s=>s.includes('Open Dictionary')) && r.kinds.includes(forms[i][2]),r.word);
    assert.ok(!r.sources.some(s=>s.includes('ECDICT')),r.word);
  }
  assert.match(results.find(r=>r.word==='looked up').sources[0],/自定义.*原形 look up/);
  assert.ok(requests.every(file => file.startsWith('/dictionary/open/')));
  const homographs = await lookupCases(['went','ran','running','books','children','better','has','is','run','book','cut','deplored','news','evening']);
  assert.deepEqual(homographs.map(r => r.lemma || r.word),['go','run','run','book','child','good','have','be','run','book','cut','deplore','news','evening']);
  assert.equal(homographs[0].kinds,'过去式');
  const extra = await lookupCases(['stagecoaches','relaid','forest’s','backhander','she’s']);
  assert.deepEqual(extra.map(r=>r.headword),[undefined,'relay','forest',undefined,undefined]);
  assert.equal(extra[0].lemma,'stagecoach');
  assert.ok(extra[0].sources.some(s=>s.startsWith('ECDICT')));
  for (const r of extra.slice(3)) assert.ok(r.sources.some(s=>s.startsWith('ECDICT')),r.word);
  console.log('PASS: irregular and regional inflections, compounds, punctuation, labelled roots, possessives and independent ECDICT meanings');
  await selectLine(12,7,480);
  assert.equal(await page.inputValue('#word'),'excused');
  assert.match(await lemma(),/^原形 excuse.*过去式 \/ 过去分词$/);
  assert.ok(await page.evaluate(() => document.querySelector('#od-matches').getBoundingClientRect().bottom <=
    document.querySelector('#lookup-body').getBoundingClientRect().top));
  assert.equal(await page.locator('.od-sense').count(),7);
  const excuseGloss = await page.inputValue('#definition');
  assert.match(excuseGloss,/^n 借口；辩解理由.*\nv 原谅；宽恕/);
  assert.match(await page.textContent('#save'),/（excuse）/);
  await shot('excused');
  await page.click('#save');
  await count(1);
  assert.equal(await page.textContent('.reopen'),'excuse');
  assert.equal(await page.textContent('.meaning'),excuseGloss);
  assert.equal(await page.textContent('.example'),'The teacher excused his absence.');
  assert.deepEqual(await page.locator('.entry .phonetics > span').allTextContents(),['英/ɪkˈskjuːs/','美/ɪksˈkjus/']);
  const file = page.waitForEvent('download');
  await page.click('#export');
  await page.click('#csv-full');
  const exportPath = path.join(out,'lemma.csv');
  await (await file).saveAs(exportPath);
  assert.deepEqual([...parseCsv(fs.readFileSync(exportPath,'utf8'))][1],
    ['excuse',excuseGloss,'The teacher excused his absence.',pdfName,'1']);
  await page.click('.remove');
  await page.click('#confirm-action');
  await count(0);
  console.log('PASS: excused → excuse before definitions, 7 senses, saved lemma, lemma IPA, original sentence and CSV');
  console.log('PASS: obsession 4 ordered senses, 5 bilingual pairs, UK/US and forms, custom look up, ECDICT-only bioluminescence, rare-only adjectives, lazy requests');

  // Emulate a machine with no internet while retaining the loopback service.
  // The context is offline. Only actual responses from this origin may cross
  // this test proxy (no fixtures, cache, external hosts or redirects).
  const loopback = origin + '/**';
  const allowLocal = async route => {
    const request = route.request();
    assert.equal(new URL(request.url()).origin, origin);
    const response = await route.fetch({maxRedirects:0,maxRetries:2});
    await route.fulfill({response});
  };
  await app.route(loopback, allowLocal);
  await app.setOffline(true);
  const reload = async () => {
    await page.reload();
    await page.waitForSelector('.pdf-page[data-page="1"][data-rendered="true"] .textLayer span:has-text("His obsession")');
    assert.equal(await page.evaluate(()=>navigator.onLine),false);
  };
  try {
    await reload();
    await selectLine(7,7,154);
    assert.equal(await page.inputValue('#definition'),customAll);
    await page.click('#dismiss');
    await selectLine(7,fallback.length,290);
    assert.match(await status(),/ECDICT/);
    assert.match(await page.inputValue('#definition'),/生物.*发光/);
    await page.click('#dismiss');
    await selectWord();
    await senses.nth(2).locator('button').click();
    const picked = await page.inputValue('#definition');
    assert.equal(picked,'n 令人沉迷的事物');
    const edited = picked + '\n随记，“我的爱好”';
    await page.fill('#definition',edited);
    await page.click('#save');
    await count(1);
    await reload();
    await count(1);
    assert.equal(await page.textContent('.meaning'),edited);
    const ipa = ['英/əbˈsɛʃən/','美/əbˈsɛʃən/'];
    assert.deepEqual(await page.locator('.entry .phonetics > span').allTextContents(),ipa);
    await shot('sidebar-ipa');
    await page.click('.reopen');
    await page.waitForSelector('.od-sense');
    assert.equal(await page.inputValue('#definition'),edited);
    await senses.nth(0).locator('button').click();
    await page.click('#dismiss');
    assert.equal(await page.textContent('.meaning'),edited);
    const popup = page.waitForEvent('popup');
    await page.click('#all-words');
    const review = await popup;
    review.setDefaultTimeout(6000);
    await review.waitForSelector('.term:has-text("obsession")');
    assert.equal(await review.evaluate(()=>navigator.onLine),false);
    assert.equal(await review.textContent('.definition'),edited);
    await review.click('#toggle-definitions');
    await review.reload();
    await review.waitForSelector('.peek');
    assert.equal(await review.locator('.definition').count(),0);
    assert.deepEqual(await review.locator('tr .phonetics > span').allTextContents(),ipa);
    await review.click('.term');
    await review.waitForSelector('#sense-list li:nth-child(4)');
    assert.equal(await review.textContent('#saved-meaning'),edited);
    assert.deepEqual(await review.locator('.sense-text').allTextContents(),
      source.map(m=>m.short_gloss+'　'+m.learner_explanation));
    assert.deepEqual(await review.locator('.sense-label').allTextContents(),
      ['名词 · 核心','名词 · 核心','名词 · 常用','名词 · 生僻']);
    assert.equal(await review.locator('.definition').count(),0);
    await review.screenshot({path:path.join(out,'review-meanings.png')});
    await review.keyboard.press('Escape');
    await review.waitForSelector('#sense-list li',{state:'detached'});
    assert.equal(await review.isVisible('.peek'),true);
    assert.doesNotMatch(await review.textContent('body'),/执着状态|我的爱好/);
    const event = review.waitForEvent('download');
    await review.click('#export-words');
    await review.click('#csv-full');
    const csv = path.join(out,'offline-obsession.csv');
    await (await event).saveAs(csv);
    const bytes = fs.readFileSync(csv);
    assert.equal(bytes.subarray(0,3).toString('hex'),'efbbbf');
    assert.deepEqual([...parseCsv(bytes.toString('utf8'))][1],[word,edited,'His obsession began in July.',pdfName,'1']);
    await review.click('#toggle-definitions');
    await page.bringToFront();
    await page.click('.reopen');
    await page.click('#collect-all');
    await page.click('#save');
    await review.waitForFunction(all=>document.querySelector('.definition')?.textContent===all,all);
    await reload();
    await count(1);
    assert.equal(await page.textContent('.meaning'),all);
    assert.equal(await page.textContent('.example'),'His obsession began in July.');
    await review.click('.term');
    await review.waitForSelector('#sense-status:has-text("已全部收藏")');
    assert.equal(await review.isVisible('#saved-section'),false);
    await review.click('#close-detail');
    const multi = review.waitForEvent('download');
    await review.click('#export-words');
    await review.click('#csv-full');
    const allCsv = path.join(out,'all-meanings.csv');
    await (await multi).saveAs(allCsv);
    assert.deepEqual([...parseCsv(fs.readFileSync(allCsv,'utf8'))][1],[word,all,'His obsession began in July.',pdfName,'1']);
    const viable = 'adj 能存活的,能生存并发育的,可行的,能成功运作的\nn 可存活并发育的生物体';
    await selectLine(12,6,366);
    assert.equal(await page.inputValue('#word'),'viable');
    assert.equal(await page.locator('.od-sense').count(),5);
    assert.equal(await page.inputValue('#definition'),viable);
    assert.equal(await page.getAttribute('#collect-all','aria-pressed'),'true');
    assert.equal(await page.locator('.od-choice[aria-pressed="true"]').count(),0);
    assert.equal(await page.inputValue('#sentence'),'The plan is viable.');
    await shot('viable-short');
    await page.click('#collect-all');
    assert.equal(await page.inputValue('#definition'),'adj 可行的');
    assert.match(await page.textContent('.od-choice[aria-pressed="true"]'),/指某个想法/);
    await page.click('#collect-all');
    await page.click('#save');
    await count(2);
    await reload();
    await count(2);
    assert.equal(await page.locator('.meaning').first().textContent(),viable);
    await review.waitForSelector('.term:text-is("viable")');
    assert.equal(await review.locator('.definition').first().textContent(),viable);
    await review.locator('.term:text-is("viable")').click();
    await review.waitForSelector('#sense-status:has-text("已全部收藏")');
    assert.equal(await review.locator('.sense-text').count(),5);
    assert.match(await review.textContent('#sense-list'),/指某个想法/);
    await review.click('#close-detail');
    const download = review.waitForEvent('download');
    await review.click('#export-words');
    await review.click('#csv-full');
    const viableCsv = path.join(out,'viable.csv');
    await (await download).saveAs(viableCsv);
    const data = [...parseCsv(fs.readFileSync(viableCsv,'utf8'))];
    assert.deepEqual(data[1],['viable',viable,'The plan is viable.',pdfName,'1']);
    assert.equal(data[2][1],all);

    // Replace the all-senses record with a single rare noun by explicit edit.
    await page.locator('.entry .reopen').first().click();
    await page.waitForSelector('.od-sense');
    assert.equal(await page.inputValue('#definition'),viable);
    await page.click('.od-rare summary');
    await page.click('.od-group[data-pos="noun"] .od-choice');
    const noun = 'n 可存活并发育的生物体';
    assert.equal(await page.inputValue('#definition'),noun);
    assert.equal(await page.getAttribute('#collect-all','aria-pressed'),'false');
    await shot('viable-noun');
    await page.click('#save');
    await review.waitForFunction(v=>document.querySelector('.definition')?.textContent===v,noun);
    await reload();
    await count(2);
    assert.equal(await page.locator('.entry .meaning').first().textContent(),noun);
    await review.reload();
    await review.locator('.term:text-is("viable")').click();
    await review.waitForSelector('.sense-label:has-text("名词 · 生僻 · 已收藏")');
    assert.equal(await review.locator('.sense-text').count(),5);
    assert.match(await review.locator('.sense-text').last().textContent(),/指具有继续生存/);
    assert.equal(await review.isVisible('#saved-section'),false);
    await review.click('#close-detail');
    const singleDownload = review.waitForEvent('download');
    await review.click('#export-words');
    await review.click('#csv-full');
    const singleCsv = path.join(out,'viable-single.csv');
    await (await singleDownload).saveAs(singleCsv);
    assert.deepEqual([...parseCsv(fs.readFileSync(singleCsv,'utf8'))][1],
      ['viable',noun,'The plan is viable.',pdfName,'1']);
    await page.bringToFront();
    await selectLine(23,6,442);
    assert.equal(await page.inputValue('#word'),'leaves');
    await pick('leave');
    assert.match(await page.textContent('#save'),/（leave）/);
    assert.match(await page.inputValue('#definition'),/离开某人/);
    await pick('leaf');
    assert.match(await page.textContent('#save'),/（leaf）/);
    const leaf = await page.inputValue('#definition');
    assert.match(leaf,/叶子；叶片/);
    assert.doesNotMatch(leaf,/离开某人|leave 的复数/);
    assert.equal(await page.getAttribute('#collect-all','aria-pressed'),'true');
    await shot('form-leaves');
    await page.click('#save');
    await count(3);
    await reload();
    await count(3);
    assert.equal(await page.locator('.entry .reopen').first().textContent(),'leaf');
    assert.equal(await page.locator('.entry .example').first().textContent(),'The children picked up leaves.');
    await page.locator('.entry .reopen').first().click();
    await page.waitForSelector('#od-matches strong:text-is("leaf")');
    assert.equal(await page.inputValue('#word'),'leaf');
    assert.equal(await page.inputValue('#definition'),leaf);
    await page.click('#dismiss');
    await review.bringToFront();
    await review.locator('.term:text-is("leaf")').click();
    await review.waitForSelector('#sense-status:has-text("已全部收藏")');
    assert.equal(await review.textContent('#detail-lemma'),'原形 leaf');
    assert.match(await review.textContent('#sense-list'),/叶子；叶片/);
    await review.click('#close-detail');
    await page.bringToFront();
    await page.locator('.entry .remove').first().click();
    await page.click('#confirm-action');
    await count(2);
    console.log('PASS: independent leaf and leave senses, selected lemma and original sentence on edit, reload and review');
    await review.close();
    console.log('PASS: all compact glosses by default, single rare choice, full review labels, unchanged sentence, reload and CSV');
    await page.locator('.entry').first().locator('.remove').click();
    await page.click('#confirm-action');
    await count(1);
    console.log('PASS: viable saved as two short POS lines including rare noun, full lookup unchanged, refresh and CSV');
    console.log('PASS: IPA, manual undo, save all senses including rare, masked detail, unchanged original and multiline CSV');
    await page.click('.remove');
    await page.click('#confirm-action');
    await count(0);
    console.log('PASS: offline cold reload, PDF selection, edited save, refresh, cancel without overwrite, separate review, hidden definition and five-column BOM export');
  } finally {
    page.off('request',log);
    await app.setOffline(false);
    await app.unroute(loopback,allowLocal);
  }
};
