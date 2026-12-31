// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
import assert from 'node:assert/strict';
import {scanDifficulty,analyzeDifficulty} from '../public/difficulty.mjs';
import {savedWords,scanPreview,previewRanges} from '../public/preview.mjs';
import {library,wordRoots} from '../public/known-words.mjs';

const root = wordRoots({tree:['trees'],child:['children']});
const pages = ['Tree trees river. CHILDREN river delta delta. Delta child river.',
  'Delta delta. Park tree park river.', '中文 123', '   ', 'Tree. Child park delta.'];
const book = {total:pages.length,chapters:[
  {page:1,at:0,title:'Part › One'},
  {page:1,at:pages[0].indexOf('CHILDREN'),title:'Part › Two'},
  {page:1,at:pages[0].indexOf('Delta child'),title:'Tail'},
  {page:5,at:0,title:'Last'}
]};
const reads = [], progress = [];
const options = {book,root,active:()=>true,progress:(i,total)=>progress.push([i,total]),
  read:async n => { reads.push(n); return pages[n-1]; }};
const data = await scanDifficulty(options);
assert.deepEqual(reads,[1,2,3,4,5]);
assert.deepEqual(progress,reads.map(i=>[i,5]));

const items = [
  {word:'tree',review:{rating:3,days:4}},
  {word:'child',review:{rating:2,days:8}},
  {word:'children',review:{rating:1,days:1}},
  {word:'river delta'}
];
const history = [{id:'old',chapters:[{counts:[['river',1],['child',2],['delta',2]]}]}];
const known = library(items,history,new Map([['park','manual'],['delta','exclude']]),root);
const saved = savedWords(items,root);
const {whole,chapters} = analyzeDifficulty(data,saved,known);
assert.deepEqual(whole,{
  tokens:20,heads:5,known:3,learning:1,fresh:1,knownTokens:11,learningTokens:3,freshTokens:6,
  inferredTokens:4,pages:5,englishPages:3,emptyPages:1,perPage:1,top:[{word:'delta',count:6}]
});
assert.deepEqual(chapters.map(c=>c.range),previewRanges(book));
assert.deepEqual(chapters.map(c=>[c.tokens,c.knownTokens,c.learningTokens,c.freshTokens]),[
  [7,4,1,2],[3,3,0,0],[4,1,1,2],[9,5,1,3],[4,2,1,1]
]);
assert.deepEqual(chapters.map(c=>[c.pages,c.englishPages,c.emptyPages]),[
  [1,1,0],[1,1,0],[1,1,0],[4,2,1],[1,1,0]
]);

// Reclassify with no vocabulary. The same head in sibling sections on the
// same page counts once in their parent and once again on each later page.
const emptyLibrary = {words:new Map()};
const allFresh = analyzeDifficulty(data,new Map(),emptyLibrary);
assert.equal(allFresh.whole.perPage,4);
assert.deepEqual(allFresh.chapters.map(c=>c.perPage),[4,2,3,3.5,4]);
assert.deepEqual(allFresh.whole.top.map(t=>[t.word,t.count]),
  [['delta',6],['tree',4],['river',4],['child',3],['park',3]]);
assert.equal(reads.length,5);
for (const {range,top} of allFresh.chapters) {
  const {rows} = await scanPreview({book,range,root,read:async n=>pages[n-1],
    active:()=>true,progress(){},saved:new Map()});
  assert.deepEqual(top,rows.map(({word,count})=>({word,count})).sort((a,b)=>b.count-a.count));
}

async function single(text) {
  const book = {total:1,chapters:[{page:1,at:0,title:'全文（无目录）'}]};
  return analyzeDifficulty(await scanDifficulty({...options,book,read:async()=>text}),new Map(),emptyLibrary);
}
const blank = await single('');
assert.equal(blank.whole.emptyPages,1);
assert.equal(blank.whole.perPage,0);
assert.equal(blank.chapters[0].tokens,0);
const many = Array.from({length:60},(_,i)=>'word'+String.fromCharCode(97+Math.floor(i/26),97+i%26));
const long = await single(many.join(' ')+' '+many.at(-1));
assert.equal(long.whole.heads,60);
assert.equal(long.whole.top.length,50);
assert.deepEqual(long.whole.top[0],{word:many.at(-1),count:2});
assert.equal(long.whole.top.at(-1).word,many[48]);

let live = true;
assert.equal(await scanDifficulty({...options,active:()=>live,read:async n=>{
  assert.equal(n,1);
  live = false;
  return pages[0];
}}),undefined);
await assert.rejects(scanDifficulty({...options,read:async()=>{throw Error('read failed');}}),/read failed/);
console.log('PASS: personalized word coverage, overlapping chapters, per-page deduplication, reclassification, top 50 and cancellation');
