// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
import assert from 'node:assert/strict';
import {addLookup,lookupRows,parseTags,appendExample,rotatingExample,confidence,spellingDiff,weekStart,trimLookupDates} from '../public/study-tools.mjs';
import {scanPreview,previewRecord} from '../public/preview.mjs';
import {examplePool} from '../public/learning.mjs';
import {localDay} from '../public/study.mjs';
import {keyOf} from '../public/core.mjs';

const base={term:'forest',book:'book',page:2,start:7},now=new Date(2026,11,31,13).getTime();
let entry=addLookup({...base,count:4},base,now-9*86400000);
entry=addLookup(entry,base,now);
assert.deepEqual(entry.days,{[localDay(now)]:1});
assert.equal(entry.count,6);
const [row]=lookupRows([entry,{...base,book:'other',count:2}],[],keyOf,null,now);
assert.equal(row.count,8);
assert.equal(row.recent,1);
assert.equal(row.books.size,2);
assert.equal(lookupRows([entry],[],keyOf,null,now+7*86400000)[0].recent,0);
const cutoff=weekStart(now);
const previous={...base,count:9,days:{[cutoff-86400000]:4},last:cutoff-1};
const mastered={word:'forest',review:{last:cutoff-2,count:3,rating:3}};
const expired=trimLookupDates(previous,cutoff,mastered.review);
assert.ok(!('last' in expired) && !('days' in expired));
const repeated=(place,card)=>lookupRows([place],[card],keyOf,null,now)[0].afterReview;
assert.equal(repeated(expired,mastered),true);
assert.equal(repeated(expired,{...mastered,review:{last:now,count:4,rating:3}}),false);
assert.equal(repeated({...previous,last:cutoff-3},mastered),false);
assert.equal(repeated({...base,count:7},mastered),true);
const nextLookup=addLookup(expired,base,now);
assert.equal(nextLookup.count,10);
assert.equal(nextLookup.reviewCount,undefined);
assert.deepEqual(nextLookup.days,{[localDay(now)]:1});
console.log('PASS: expired lookup times preserve the post-review filter, undated history and subsequent counts');
const old={word:'forest',definition:'森林',sentence:'A green forest.',review:{count:1}};
const card=appendExample(old,{sentence:'That forest.',page:10});
assert.deepEqual(card.review,old.review);
assert.equal(rotatingExample(card,1).sentence,'That forest.');
assert.equal(rotatingExample(card,2).sentence,'A green forest.');
assert.throws(()=>appendExample(card,{sentence:'That forest.',page:10}));
assert.deepEqual(parseTags('物理，单词, 物理、数学'),['物理','单词','数学']);
assert.equal(confidence({source:'reading',count:1,books:new Map()}),'低');
assert.equal(confidence({source:'reading',count:8,books:new Map([[1,4],[2,4]])}),'高');
for (const [word,reason] of [['forst','missing'],['forrest','extra'],['far est','wrong']]){
  assert.ok(spellingDiff(word,'forest').some(([type])=>type===reason));
}
const data=await scanPreview({book:{chapters:[{page:1,at:0,title:'chapter'}]},range:{start:{page:1,at:0},end:{page:3,at:0}},
  read:async n=>'Journal of History '+n+'\nWe saw Alice in London.\nCopyright '+n,
  root:keyOf,saved:new Map(),active:()=>true,progress:()=>{}});
assert.equal(data.rows.find(x=>x.word==='alice').nameCandidate,true);
assert.equal(data.rows.find(x=>x.word==='london').nameCandidate,true);
assert.equal(data.rows.find(x=>x.word==='journal').marginHits,2);
assert.equal(data.rows.find(x=>x.word==='copyright').marginHits,2);
assert.equal(data.rows.find(x=>x.word==='saw').marginHits,0);
const book = {id:'demo',filename:'Demo.pdf',chapters:[
  {page:1,at:0,title:'First'}, {page:2,at:0,title:'Second'}
]};
const examples = examplePool();
const mixed = await scanPreview({book,range:{start:{page:1,at:0},end:{page:3,at:0}},
  read:async n=>'Forest Journal '+n+'\n\n'+(n===1?'One day.':'We explored the forests.')+'\n\nPage '+n,
  root:w=>w==='forests'?'forest':w,saved:new Map([['forest',[old]]]),examples,active:()=>true,progress:()=>{}});
const forest = mixed.rows.find(r=>r.word==='forest');
assert.equal(forest.count-forest.marginHits,1);
const body = previewRecord(forest,book,true);
assert.deepEqual([body.page,body.chapter,body.sentence,body.surface],[2,'Second','We explored the forests.','forests']);
assert.equal(previewRecord(forest,book).sentence,'Forest Journal 1');
assert.deepEqual(examples.rows.filter(x=>!x.margin).map(x=>x.sentence),[body.sentence]);
assert.equal(appendExample(old,{...body,preview:true}).examples[0].preview,true);
console.log('PASS: lookup dates, legacy history, tag parsing, example rotation, confidence, letter edits, name and margin filters');
