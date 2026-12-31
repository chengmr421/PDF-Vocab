// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {familyBuilder} from '../scripts/family-index.mjs';
import {familyProgress,indexFamilies,relatedBasis} from '../public/families.mjs';
import {seedRows} from '../public/family-seed.mjs';
import {wordRoots,library} from '../public/known-words.mjs';

const data = JSON.parse(gunzipSync(readFileSync(new URL('../public/dictionary/open/families.json.gz', import.meta.url))));
assert.equal(data.version,1);
assert.equal(data.seedRevision,2);
assert.match(data.supplement,/ECDICT.*MIT.*Linwei/);
assert.equal(new Set(seedRows().map(row => row[0])).size,287);
const generated = new Map(data.rows.map(row=>[row[0],row.slice(0,4)]));
for (const row of seedRows()) assert.deepEqual(generated.get(row[0]),row);
const index = indexFamilies(data.rows);
assert.ok(index.groups.length>1900 && index.byWord.size>4800);
assert.ok(index.groups.every(g=>g.members.length>1));
const root = wordRoots({apply:['applies','applied','applying'],application:['applications']});
for (const [term,head] of [['Applications','apply'],['applied','apply'],['applicability','apply'],
    ['helpfulness','help'],['productivity','produce'],['derivation','derive'],['unsuccessful','succeed']]) {
  assert.equal(index.find(term,root)?.root,head);
}
assert.equal(index.find('applies'),undefined);
assert.equal(index.find('apply for'),undefined);
assert.ok(!index.find('help').members.some(m=>m.word==='helping' || m.word==='helpline'));
for (const [base,other] of [['aft','after'],['show','shower'],['fine','final'],['count','county'],['badge','badger']]) {
  assert.ok(!index.find(base)?.members.some(m=>m.word===other));
}
// Every family word must retain its own identity when saved. This also
// catches a newly accepted inflection of a completely unrelated headword.
const forms = Object.create(null);
for (let i=0;i<128;i++) {
  const name = i.toString(16).padStart(2,'0')+'.json.gz';
  const shard = JSON.parse(gunzipSync(readFileSync(new URL('../public/dictionary/open/index/'+name,import.meta.url))));
  for (const [form,roots] of Object.entries(shard)) {
    for (const head of roots) if (head!==form) (forms[head] ||= []).push(form);
  }
}
const actualRoot = wordRoots(forms);
for (const word of index.byWord.keys()) assert.equal(actualRoot(word),word);
const starter = indexFamilies(seedRows(),true);
assert.ok(starter.limited && starter.find('creative').root==='create');
assert.throws(()=>indexFamilies([['a','b','n','a'],['b','a','n','b']]));
const builder = familyBuilder();
function add(headword,pos,relations=[],forms=[]) {
  builder.add({headword,pos_groups:[{pos,forms:forms.map(text=>({text})),
    meanings:[{priority:'common',short_gloss:'释义'}],relations:relations.map(([type,word])=>({type,word}))}]});
}
add('quiet','adj',[['synonym','silence'],['related_term','noise'],['derived_term','quietly'],['derived_term','quieter']],['quieter']);
add('quietly','adv');
add('quieter','noun');
add('quietness','noun');
add('noise','noun');
add('silence','noun');
assert.deepEqual(indexFamilies(builder.finish()).find('quiet').members.map(m=>m.word),['quiet','quietly']);

const items = [
  {word:'applications',filename:'A.pdf',page:2,bookId:'a',review:{rating:3}},
  {word:'application',filename:'B.pdf',page:3,bookId:'b',review:{rating:1}},
  {word:'applicant'}
];
const books = [{id:'a',chapters:[{page:1,at:0,until:{page:2,at:4},counts:[['applications',2],['applicable',1]]}]}];
const choices = new Map([['apply','manual'],['applicant','manual'],['inapplicable','exclude']]);
const known = library(items,books,choices,root);
const state = {root,library:known,books,documents:new Map([['a',{filename:'A.pdf'}]])};
const progress = familyProgress(state,items,[]);
const group = progress.describe(index.find('apply'));
assert.equal(group.mastered,1);
assert.equal(group.learning,2);
assert.equal(group.inferred,1);
assert.equal(group.mastered + group.inferred + group.learning + group.fresh,group.members.length);
const member = group.members.find(m=>m.word==='application');
assert.equal(member.status,'difficult');
assert.equal(member.hits,2);
assert.deepEqual(progress.sources(member).map(s=>s.title),['A.pdf','B.pdf']);
assert.equal(relatedBasis(index,'application',known).word,'apply');
assert.equal(relatedBasis(index,'apply',known).inferred,true);
assert.equal(relatedBasis(index,'applicability',{words:new Map([['applicable',{source:'exclude'}]])}),undefined);
console.log('PASS: family index, inflections, explicit relations, reading history, independent progress and preview suggestions');
