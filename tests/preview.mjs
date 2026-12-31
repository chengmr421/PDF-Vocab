// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
import assert from 'node:assert/strict';
import {previewRanges,previewRecord,scanPreview,savedWords,splitPreview} from '../public/preview.mjs';
import {groupSources,wordRoots,library} from '../public/known-words.mjs';

const text = 'A bright morning. The children look up. Children walked. End.';
const book = {id:'b',filename:'Book.pdf',total:1,chapters:[
  {page:1,at:0,title:'One'}, {page:1,at:text.indexOf('The'),title:'One › First'},
  {page:1,at:text.indexOf('Children'),title:'One › Second'}, {page:1,at:text.indexOf('End'),title:'Two'}
]};
const ranges = previewRanges(book);
assert.equal(ranges[0].end.at,text.indexOf('End'));
assert.equal(ranges[1].end.at,text.indexOf('Children'));
assert.equal(ranges[3].end.page,2);
const shared = previewRanges({...book,chapters:book.chapters.slice(1)});
assert.equal(shared[0].title,'One');
assert.equal(shared[0].start,shared[1].start);
const root = wordRoots({child:['children'],walk:['walked']});
const items = [{word:'child',definition:'孩子',review:{rating:3,days:4}},
  {word:'child',definition:'小孩',review:{rating:1,days:1}},{word:'look up',definition:'查阅'}];
const saved = savedWords(items,root);
const options = {book,root,saved,read:async () => text,progress(){},active:() => true};
const {rows} = await scanPreview({...options,range:ranges[0]});
const oldBook = {id:'old',chapters:[{counts:[['morning',2],['walked',1]]}]};
const known = library(items,[oldBook],new Map([['bright','manual'],['walk','exclude']]),root);
const groups = splitPreview(rows,saved,known);
assert.equal(groups.known,2);
assert.deepEqual(groups.review.map(r=>r.word),['child','look up']);
assert.equal(groups.review[0].count,2);
assert.equal(groups.review[0].state,'difficult');
assert.equal(groups.review[0].definition,'孩子\n小孩');
assert.deepEqual(groups.fresh.map(r=>r.word),['a','the','look','up','walk']);
const walk = previewRecord(groups.fresh.at(-1),book);
assert.equal(walk.chapter,'One › Second');
assert.equal(walk.sentence,'Children walked.');
assert.equal(walk.surface,'walked');
assert.equal(text.slice(walk.anchor.start,walk.anchor.end),'walked');
assert.equal(groupSources([{...walk,preview:true}],new Map(),new Map()).books.size,0);
const sub = await scanPreview({...options,range:ranges[1]});
assert.deepEqual(sub.rows.map(r => r.word),['the','child','look up','look','up']);
const limited = await scanPreview({...options,range:ranges[3]});
assert.deepEqual(limited.rows.map(r => r.word),['end']);
assert.equal(await scanPreview({...options,range:ranges[0],active:()=>false}),undefined);
console.log('PASS: preview subtrees, same-page chapters, saved phrases, weak senses, original anchors, cancellation and independent reading progress');
