import assert from 'node:assert/strict';
import {isDue, reviewQueue, schedule, studyState} from '../public/study.mjs';
import {cloze, wordMatcher} from '../public/word-matches.mjs';

const now = new Date(2026,11,31,23,55).getTime();
const first = [0,1,2,3].map(i => schedule(undefined,i,now));
assert.equal(first[0].due,now + 600000);
assert.equal(first[1].due,now + 3600000);
assert.equal(schedule(null,1,new Date(2026,11,31,12).getTime()).due,new Date(2027,0,1).getTime());
for (const [index,day] of [[2,2],[3,4]]) {
  assert.equal(first[index].due,new Date(2027,0,day).getTime());
}
assert.deepEqual(first.map(review => studyState({review})),['difficult','difficult','learning','mastered']);
assert.equal(studyState({}),'learning');
const next = schedule(first[2],2,first[2].due);
assert.equal(next.count,2);
assert.ok(next.days > first[2].days);
assert.ok(schedule(next,1).days < next.days);
assert.equal(schedule(next,0).days,0);
assert.equal(schedule({days:320,count:12},3).days,365);
const due = {id:1,review:first[0]}, future = {id:2,review:first[1]}, fresh = {id:3};
assert.ok(!isDue(due,first[0].due-1));
assert.ok(isDue(due,first[0].due));
const list = [fresh,future,due];
assert.deepEqual(reviewQueue(list,false,0,first[0].due),[due,fresh]);
assert.deepEqual(reviewQueue(list,false,1,first[0].due),[due]);
assert.equal(reviewQueue(list,true,0,now).length,3);
assert.deepEqual(list,[fresh,future,due]);

const forms = {look:['looked'], 'look up':['looked up'], leaf:['leaves'], good:['better'], run:['ran']};
const words = [{word:'forest'}, {word:'look'}, {word:'look up',review:first[3]}, {word:'leaf',review:first[0]},
  {word:"don't"}, {word:'good'}, {word:'office'}, {word:'run'},{word:'x-ray'}];
const match = wordMatcher(words,forms);
function results(text, find = match) {
  return find(text).map(hit => [text.slice(hit.start,hit.end), hit.state]);
}
assert.deepEqual(results('reforest forestry Forest. LOOK\nup! looked up, Leaves; don’t do better.'),[
  ['Forest','learning'],['LOOK\nup','mastered'],['looked up','mastered'],['Leaves','difficult'],
  ['don’t','learning'],['better','learning']
]);
assert.deepEqual(results('look, up. Look\n\nup.'),[['look','learning'],['Look','learning']]);
assert.deepEqual(results('🌳 ofﬁce FOR-\nest ran x‑ray'),[
  ['ofﬁce','learning'],['FOR-\nest','learning'],['ran','learning'],['x‑ray','learning']
]);
assert.deepEqual(results('leaf leaves',wordMatcher(words)),[['leaf','difficult']]);
assert.deepEqual(results('looked up',wordMatcher([words[2]],forms,false)),[]);
assert.deepEqual(results('leaves',wordMatcher([...words,{word:'leaves'}],forms)),[['leaves','learning']]);
assert.deepEqual(results('leaf',wordMatcher([...words,{word:'leaf',review:first[3]}],forms)),[['leaf','difficult']]);
assert.deepEqual(cloze({word:'leaf',sentence:'Leaves and leaves.'},forms),{prompt:'______ and ______.',answer:'Leaves'});
assert.deepEqual(cloze({word:'excuse',surface:'excused',sentence:'The teacher excused him.'},{}),
  {prompt:'The teacher ______ him.',answer:'excused'});
assert.equal(cloze({word:'art',sentence:'We start soon.'},forms),null);
assert.equal(cloze({word:'abc',sentence:'abc!'},forms),null);
assert.equal(cloze({word:'abc'},forms),null);
console.log('PASS: scheduled intervals, queue order, legacy words, whole words, inflections, phrase boundaries and cloze');
