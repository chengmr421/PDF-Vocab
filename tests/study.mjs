import assert from 'node:assert/strict';
import {isDue,reviewQueue,schedule,studyState,ratings,isLeech,preferences,dailyPlan,forecast,localDay,tomorrow} from '../public/study.mjs';
import {memory,interval} from '../public/fsrs.mjs';
import {cloze, wordMatcher} from '../public/word-matches.mjs';

const now = new Date(2026,11,31,23,55).getTime();
const first = [0,1,2,3].map(i => schedule(undefined,i,now));
assert.equal(first[0].due,now + 600000);
assert.equal(first[1].due,now + 3600000);
assert.equal(schedule(null,1,new Date(2026,11,31,12).getTime()).due,new Date(2027,0,1).getTime());
for (const [index,day] of [[2,2],[3,8]]) {
  assert.equal(first[index].due,new Date(2027,0,day).getTime());
}
assert.deepEqual(first.map(review => studyState({review})),['difficult','difficult','learning','mastered']);
assert.equal(studyState({}),'learning');
const next = schedule(first[2],2,first[2].due);
assert.equal(next.count,2);
assert.ok(next.days > first[2].days);
assert.ok(schedule(next,1,next.due).days < schedule(next,2,next.due).days);
assert.equal(schedule(next,0,next.due).days,0);
assert.equal(schedule({days:320,count:12},3).days,365);
assert.deepEqual(ratings,['忘记','困难','认识','熟练']);
assert.deepEqual(first.map(r=>r.stability),[.212,1.2931,2.3065,8.2956]);
assert.deepEqual(first.map(r=>r.lapses),[0,0,0,0]);
assert.equal(first[0].misses,1);
assert.equal(studyState({review:schedule(null,2,now,.8)}),'learning');
const dayMs = 86400000;
const legacy = {rating:2,days:10,last:now-10*dayMs,count:10,due:now};
const onTime = schedule(legacy,2,now), late = schedule(legacy,2,now+20*dayMs);
assert.equal(onTime.count,11);
assert.equal(legacy.stability,undefined);
assert.ok(Math.abs(onTime.stability-42.6065201883052)<1e-8);
assert.ok(Math.abs(memory(legacy,now).retrievability-.9)<1e-8);
assert.ok(late.days > onTime.days);
assert.ok(memory(legacy,now+dayMs).retrievability < .9);
const easy = {...legacy,stability:10,difficulty:2};
const hard = {...legacy,stability:10,difficulty:9,lapses:7,count:20};
assert.ok(schedule(easy,2,now).days > schedule(hard,2,now).days);
assert.equal(interval(30,.9),30);
assert.ok(interval(30,.97)<interval(30,.95) && interval(30,.95)<30 && interval(30,.85)>30);
const forgotten = schedule(hard,0,now);
assert.equal(forgotten.due,now+600000);
assert.equal(forgotten.lapses,8);
assert.ok(isLeech({review:forgotten}));
assert.ok(!isLeech({review:forgotten},{threshold:9}));
const retry = schedule(forgotten,0,forgotten.due);
assert.equal(retry.lapses,8);
assert.equal(retry.misses,2);
assert.equal(schedule(forgotten,1,forgotten.due).lapses,8);
const mature = schedule({...legacy,stability:180,last:now-180*dayMs},0,now);
assert.ok(mature.stability < 180 && mature.stability > first[0].stability);
assert.ok(schedule(mature,2,mature.due).days > schedule(first[0],2,first[0].due).days);
for (let i=0,review; i<500; ++i) {
  review = schedule(review,i%4,review?.due || now,.97);
  assert.ok(review.stability > 0 && Number.isFinite(review.stability));
  assert.ok(review.difficulty >= 1 && review.difficulty <= 10);
  assert.ok(review.due > review.last && review.days <= 365);
}
const due = {id:1,review:first[0]}, future = {id:2,review:first[1]}, fresh = {id:3};
assert.ok(!isDue(due,first[0].due-1));
assert.ok(isDue(due,first[0].due));
const list = [fresh,future,due];
assert.deepEqual(reviewQueue(list,false,0,first[0].due),[due,fresh]);
assert.deepEqual(reviewQueue(list,false,1,first[0].due),[due]);
assert.equal(reviewQueue(list,true,0,now).length,3);
assert.deepEqual(list,[fresh,future,due]);

const config = preferences({newLimit:3,goal:2});
const progress = {day:localDay(now),learned:1,reviewed:1,meanMs:12000};
const cards = [fresh,{id:4},{id:5},{id:6},{id:7,review:{due:now-60000}},{id:8,review:{due:now}}];
const load = dailyPlan(cards,config,progress,now);
assert.equal(load.count,3);
assert.equal(load.available,1);
assert.deepEqual(reviewQueue(cards,false,0,now,load.available).map(c=>c.id),[7,8,3]);
assert.equal(dailyPlan(cards,{...config,reduce:false},progress,now).available,2);
assert.equal(dailyPlan(cards,{...config,newLimit:0},progress,now).count,2);
assert.equal(dailyPlan([],config,progress,tomorrow(now)).available,3);
assert.equal(dailyPlan([],config,progress,tomorrow(now)).reviewed,0);
assert.equal(dailyPlan(list,config,progress,now).next,tomorrow(now));
const projected = forecast([...list,{review:{due:new Date(2027,0,7).getTime()}},
  {review:{due:new Date(2027,0,30).getTime()}},{review:{due:new Date(2027,0,31).getTime()}}],now);
assert.deepEqual(projected.filter(row=>row.count).map(row=>row.count),[2,1,1]);
assert.equal(projected[29].date,new Date(2027,0,30).getTime());
console.log('PASS: FSRS-6, retention, delayed recall, relearning, lapse threshold, daily budget and calendar forecast');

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
