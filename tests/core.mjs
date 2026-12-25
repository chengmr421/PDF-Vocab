// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {readFileSync,existsSync} from 'node:fs';
import {dictionarySenses, formatSense, formatSenses} from '../public/open-dictionary.mjs';
import {dictionaryRows, recordsCsv, parseCsv, sentenceAt, tidyText, shardOf, isEnglishSelection, keyOf, wordFilter} from '../public/core.mjs';

const searchItems = [{word:'Reader’s ‐ guide',definition:'读者\n指南'}, {word:'Guide',definition:'指引'}];
const search = wordFilter(searchItems);
assert.deepEqual(search(keyOf("ＲＥＡＤＥＲ'S - guide")),[searchItems[0]]);
assert.deepEqual(search(keyOf('读者 指南')),[searchItems[0]]);
assert.deepEqual(search('guide',searchItems.slice().reverse()),[searchItems[1],searchItems[0]]);
assert.deepEqual(search(''),searchItems);
assert.deepEqual(search('not-in-list'),[]);

for (const s of ['We went home.', 'a quiet morning', "they're leaving", 'a well-known town']) {
  assert.equal(isEnglishSelection(s),true,s);
}
for (const s of ['', 'obsession', "they're", 'well-known', '123 + 456', 'A 1', 'This is 中文', 'https://site.example/help me']) {
  assert.equal(isEnglishSelection(s),false,s);
}

const multiple = dictionaryRows('word,definition,pos\nnote,便条,n\nnote,记录,v\nnote,音符,n')[0];
assert.deepEqual(multiple.definitionParts,[['n'],['v'],['n']]);
const repeated = dictionaryRows('word,definition,pos,example,translation\ncustomrecord,记录,n,My record.,我的记录。\ncustomrecord,记录,v,,\ncustomrecord,录音,n,,\ncustomrecord,记录,n,New record.,新记录。')[0];
assert.deepEqual(repeated.definitions,['记录','记录','录音']);
assert.deepEqual(repeated.definitionParts,[['n'],['v'],['n']]);
assert.deepEqual(repeated.detail.pos,['n','v']);
assert.equal(repeated.detail.examples.length,2);
assert.deepEqual(dictionaryRows('word,definition,pos\nnote,记录,\nnote,记录,n\nnote,记录,')[0].definitionParts,[[],['n']]);
assert.equal(formatSenses(dictionarySenses({choices:multiple.definitions.map((definition,i)=>
  ({definition,source:'自定义',parts:multiple.definitionParts[i]}))})), 'n 便条,音符\nv 记录');
const short = dictionarySenses({choices:[], entries:[{pos_groups:[
  {pos:'noun',meanings:[{short_gloss:'笔记',learner_explanation:'详细解释',priority:'common'}]},
  {pos:'verb',meanings:[{short_gloss:'记录',learner_explanation:'另一解释',priority:'core'}]},
  {pos:'noun',meanings:[{short_gloss:'笔记',learner_explanation:'近似的意思',priority:'rare'},
    {short_gloss:null,learner_explanation:'仅有解释',priority:'rare'},{short_gloss:'便条',learner_explanation:'字条的说明',priority:'rare'}]}
]}]});
assert.equal(formatSenses(short),'n 笔记,便条\nv 记录');
assert.equal(short[3].definition,'仅有解释');
assert.deepEqual(short.map(formatSense),['n 笔记','v 记录','n 笔记','','n 便条']);
for (const sense of short) assert.equal(formatSense(sense),formatSenses([sense]));

const sample = {word:'a "test", word', definition:'引号 "A", 中文\n第二行', sentence:'First.\r\nSecond.', filename:'中,英.pdf', page:2};
const csv = recordsCsv([sample]);
assert.equal(Buffer.from(csv).subarray(0,3).toString('hex'), 'efbbbf');
assert.deepEqual([...parseCsv(csv)][1], [sample.word, sample.definition, sample.sentence, sample.filename, '2']);
assert.equal([...parseCsv(recordsCsv([{...sample,word:'=1+2'}]))][1][0], "'=1+2");
assert.deepEqual(dictionaryRows('\ufeffword,definition\r\n"look up","查, 询"\r\nLook UP,"用""引号""\n多行"\n'),
  [{word:'look up', definitions:['查, 询','用"引号"\n多行']}]);
assert.throws(() => dictionaryRows('term,definition\nok,a'));
assert.throws(() => dictionaryRows('word,definition\nok,a\nno,'));
assert.throws(() => dictionaryRows('word,definition\n"a,broken'));
assert.throws(() => dictionaryRows('word,definition,uk,uk\nword,词,x,y'));
assert.throws(() => dictionaryRows('word,definition,example\nok,可以,That is OK.'));
assert.throws(() => dictionaryRows('word,definition,translation\nok,可以,没问题。'));
assert.deepEqual(dictionaryRows('word,definition,pos,example,translation,forms\nread,读,v|n,I read a book.,我读了一本书。,reading'),
  [{word:'read', definitions:['读'], detail:{pos:['v','n'],examples:[['I read a book.','我读了一本书。']],forms:'reading'}}]);
assert.equal(tidyText('some-\nthing  new'), 'something new');
const text = 'First sentence with forest. Next forest\nis quiet. Another one.';
assert.equal(sentenceAt(text, text.lastIndexOf('forest'), text.lastIndexOf('forest')+6), 'Next forest is quiet.');
const dir = new URL('../public/dictionary/', import.meta.url);
const stats = {source:'ECDICT',count:0,both:0,uk:0,us:0,pairs:0};
function increment(field) { stats[field] = (stats[field] || 0) + 1; }
for (let i=0;i<128;i++) {
  const id = i.toString(16).padStart(2,'0');
  const read = folder => { const file = new URL(folder + id + '.json.gz',dir); return folder && !existsSync(file) ? {} : JSON.parse(gunzipSync(readFileSync(file))); };
  const data = read(''), detail = read('detail/'), ipa = read('ipa/');
  for (const dictionary of [detail, ipa]) {
    for (const key of Object.keys(dictionary)) assert.ok(Object.hasOwn(data,key));
  }
  for (const [word, [zh]] of Object.entries(data)) {
    assert.equal(shardOf(word), id);
    assert.ok(zh.trim());
    stats.count++;
    const extra = Object.hasOwn(detail,word) ? detail[word] : {};
    const sounds = Object.hasOwn(ipa,word) ? ipa[word] : [];
    const uk = extra.ipa?.[0] || sounds[0], us = extra.ipa?.[1] || sounds[1];
    if (uk) stats.uk++;
    if (us) stats.us++;
    if (uk && us) stats.both++;
    for (const prop of Object.keys(extra)) increment(prop);
    for (const [en,cn,credit] of extra.examples || []) {
      assert.ok(en.trim() && cn.trim());
      if (credit) assert.match(credit,/tatoeba.org/);
      stats.pairs++;
    }
    for (const related of extra.syn || []) assert.ok(!extra.ant?.includes(related));
  }
}
const meta = JSON.parse(readFileSync(new URL('meta.json',dir)));
if (existsSync(new URL('detail/00.json.gz',dir)) || existsSync(new URL('ipa/00.json.gz',dir))) assert.deepEqual(stats,meta);
else { assert.equal(meta.source,stats.source); assert.equal(meta.count,stats.count); }
console.log('PASS: CSV, sentence extraction,', stats.count, 'dictionary entries,', stats.both, 'dual pronunciations and', stats.pairs, 'example pairs.');
