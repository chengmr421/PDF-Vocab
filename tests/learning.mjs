// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
import assert from 'node:assert/strict';
import {contextGroups,examplePool,isSuspect,pickExample,quizWords,rankNew,readingMetrics} from '../public/learning.mjs';
import {mixedMode,reviewQueue} from '../public/study.mjs';
import {savedWords,scanPreview} from '../public/preview.mjs';
import {contextBlank} from '../public/context-review.mjs';

const root = word => word === 'forests' ? 'forest' : word;
const chapters = new Map([
  ['A',[{page:1,at:0,until:{page:2,at:12},counts:[['forests',4],['plan',3]],lastWord:'tree'}]],
  ['B',[{page:1,at:0,until:{page:2,at:0},counts:[['plan',1]]}]],
  ['C',[{page:1,at:0,until:{page:3,at:0},ignored:true,counts:[['plan',99]]}]]
]);
const queries = [
  {term:'forests',book:'A',page:1,start:0,count:2},
  {term:'tree',book:'A',page:2,start:12,count:3},
  {term:'forest',book:'A',page:2,start:25,count:1},
  {term:'tree',book:'',page:0,start:-1,count:2},
  {term:'plan',book:'C',page:1,start:2,count:1}
];
const stats = readingMetrics({chapters,root},queries);
assert.equal(stats.get('forest').hits,5);
assert.equal(stats.get('forest').queries,3);
assert.equal(stats.get('plan').hits,4);
assert.equal(stats.get('plan').books.size,2);
assert.equal(stats.get('tree').hits,1);
assert.equal(stats.get('tree').queries,5);
const items = ['tree','plan','forest','new','old'].map((word,id)=>({id,word}));
items[4].review = {due:0,count:7,days:2,rating:1};
for (const [order,word] of [['recent','tree'],['hits','forest'],['queries','tree'],['books','plan']]) {
  assert.deepEqual(reviewQueue(rankNew(items,order,stats,root),false,0,10,1).map(i=>i.word),['old',word]);
}
assert.deepEqual(items.map(i=>i.id),[0,1,2,3,4]);
assert.deepEqual(items.slice(0,4).map(mixedMode),['en','spell','cloze','zh']);
assert.equal(mixedMode({review:{rating:3,count:1}},0),'spell');
assert.equal(mixedMode({review:{rating:1,count:2}},0),'en');

const rows = ['manual','reading','review','exclude','reading'].map((source,i)=>({source,word:items[i].word}));
assert.equal(isSuspect(rows[0],2),false);
assert.equal(isSuspect(rows[1],3),true);
assert.equal(isSuspect(rows[2],4),true);
assert.equal(isSuspect(rows[2],6,{queries:4}),false);
assert.equal(isSuspect(rows[2],7,{queries:4}),true);
assert.equal(isSuspect(rows[3],4),false);
assert.equal(isSuspect(rows[3],4,{failed:true}),true);
const checks = new Map([['old',{day:2}]]);
assert.deepEqual(quizWords(rows,new Set(['tree']),checks,2,10).map(r=>r.word),['tree','plan']);
assert.equal(quizWords(rows,new Set(),checks,3,10).length,2);

const saved = savedWords([{id:1,bookId:'A',word:'forest'},{id:2,word:'look up'}],root);
const examples = examplePool();
const book = {id:'B',filename:'B.pdf',total:1,chapters:[{page:1,at:0,title:'One'},{page:1,at:22,title:'Two'}]};
const text = 'Forests grow quickly. We look up forest trails. The forest is green.';
await scanPreview({book,read:async()=>text,range:{start:{page:1,at:0},end:{page:2,at:0}},
  root,saved,active:()=>true,progress:()=>{},examples,onlySaved:true});
const groups = contextGroups(examples.rows,saved);
assert.equal(groups.size,2);
assert.equal(groups.get(1).examples.length,3);
assert.equal(groups.get(2).examples[0].chapter,'Two');
const first = groups.get(1).examples[0];
assert.equal(contextBlank(groups.get(1).cards[0],first,{}).answer,'Forests');
assert.equal(contextBlank(groups.get(2).cards[0],groups.get(2).examples[0],{}).answer,'look up');
assert.notEqual(pickExample(groups.get(1),first.sentence).sentence,first.sentence);
examples.add(first);
assert.equal(examples.rows.length,4);
assert.equal(pickExample({cards:[{bookId:'A'}],examples:[{bookId:'A',sentence:'Other.'},first]}),first);
console.log('PASS: reading, lookup and book rankings before quota, mixed prompts, quiz baselines and cross-book inflections, phrases and distinct examples');
