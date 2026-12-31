// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
import assert from 'node:assert/strict';
import {spelling,wordRoots,locateWord,countWords,groupSources,library,chapterPages,readingEvidence} from '../public/known-words.mjs';
import {scanBook} from '../public/known-scan.mjs';

const root = wordRoots({develop:['develops','developing','developed'],leaf:['leaves'],leave:['leaves'],child:['children']});
const tokens = new Map();
countWords("A child's CHILDREN grew to-\ngether. I can't count 99b x2 中 false_id ﬁrst.",tokens);
assert.deepEqual([...tokens.keys()],['a','child','children','grew','together','i',"can't",'count','first']);
assert.equal(spelling('中文'),'');
const partial = new Map();
countWords('a library',partial,0,5);
assert.deepEqual([...partial.keys()],['a']);
countWords('a library',partial,5);
assert.deepEqual([...partial.keys()],['a','library']);
assert.equal(root('leaves'),'leaves');
assert.equal(root('developed'),'develop');
assert.equal(root('developer'),'developer');
const common = wordRoots({ah:['we'],olds:['old'],be:['is','was'],wa:['was'],it:['them'],bake:['book'],book:['books'],cats:['cat']});
assert.deepEqual(['we','old','is','was','them','book','books','cat'].map(common),['we','old','be','be','them','book','book','cat']);
const distinct = wordRoots({numb:['number'],number:['numbers','numbering'],los:['loss'],loss:['losses']});
assert.deepEqual(['number','numbers','loss','losses'].map(distinct),['number','number','loss','loss']);
assert.equal(locateWord('two children',{word:'child'},root),4);
assert.equal(locateWord('the child and the child',{word:'child',sentence:'the child'},root),null);
assert.equal(locateWord('the child and the child',{word:'child',sentence:'the child and'},root),4);
assert.equal(locateWord('a child, a child',{word:'child',anchor:{quote:'child',start:11,end:16}},root),11);
const docs = new Map([['x',{id:'x',filename:'old.pdf'}],['y',{id:'y',filename:'old.pdf'}]]);
const old = [{filename:'old.pdf',word:'learn',page:1}];
assert.equal(groupSources(old,docs,new Map()).unresolved.size,1);
assert.deepEqual(groupSources(old,docs,new Map([['old.pdf','x']])).books.get('x'),old);
docs.delete('y');
assert.deepEqual(groupSources(old,docs,new Map()).books.get('x'),old);

// Two chapter headings share a page. The third is on the following page.
const pages = [['first develops child','unread'],['skip entirely','middle children stop','after'],['final last tail']];
const doc = {
  numPages:pages.length,
  getPage:async n => ({
    view:[0,0,500,100],
    getViewport:() => ({width:500,height:100,convertToViewportPoint:(x,y) => [x,100-y]}),
    getTextContent:async () => ({items:pages[n-1].map((str,i) => ({str,transform:[0,0,0,0,0,90-20*i],height:10,width:10}))})
  })
};
const outline = [[1,100,'One'],[2,100,'Two'],[2,80,'Two › Section'],[3,100,'Three']]
  .map(([n,top,path]) => ({n,dest:[n-1,{name:'XYZ'},0,top],path}));
const items = [{id:1,page:2,word:'stop'},{id:2,page:1,word:'child'},{id:3,page:1,word:'first'}];
const opts = {doc,outline,items,rules:new Map(),root,check(){},progress(){}};
const scanned = await scanBook(opts);
// Multiple positions on one card must not share a scan-cache key. An active
// reading example can also be appended to an otherwise preview-only card.
const multi = {id:23,word:'child',bookId:'x',page:1,examples:[
  {bookId:'x',page:2,surface:'children',sentence:'middle children stop'},
  {bookId:'y',page:1},{bookId:'z',page:1,preview:true}
]};
const grouped = groupSources([multi],docs,new Map()).books;
assert.deepEqual([...grouped.keys()],['x','y']);
assert.equal(new Set(grouped.get('x').map(r=>r.id)).size,2);
const withExamples = await scanBook({...opts,items:grouped.get('x')});
assert.deepEqual(withExamples.chapters.map(c=>!!c.until),[true,false,true,false]);
const without = await scanBook({...opts,items:[{...multi,examples:[]}],previous:withExamples});
assert.deepEqual(without.chapters.map(c=>!!c.until),[true,false,false,false]);
assert.equal(groupSources([{...multi,preview:true}],docs,new Map()).books.get('x').length,1);
assert.equal(multi.examples[0].id,undefined);
assert.deepEqual(scanned.chapters.map(c=>c.counts),[[['first',1],['develops',1]],[],[['middle',1],['children',1]],[]]);
const chapterKey = scanned.chapters[2].key;
const rules = new Map([[chapterKey,{complete:true}]]);
const full = await scanBook({...opts,rules,previous:scanned});
assert.deepEqual(full.chapters[2].counts,[['middle',1],['children',1],['stop',1],['after',1]]);
assert.deepEqual((await scanBook({...opts,previous:full})).chapters,scanned.chapters);
const grown = await scanBook({...opts,items:[...items,{id:4,page:2,word:'after'}],previous:scanned});
assert.deepEqual(grown.chapters[2].counts,[['middle',1],['children',1],['stop',1]]);
const shrunk = await scanBook({...opts,items:items.slice(1),previous:grown});
assert.deepEqual(shrunk.chapters[2].counts,[]);
const single = await scanBook({...opts,outline:[],items:[{id:1,page:3,word:'last'}]});
assert.equal(single.chapters.length,1);
assert.ok(single.chapters[0].counts.some(([word]) => word === 'entirely'));
assert.deepEqual(chapterPages('1，3, 2 2',3),[2,3]);
assert.equal(chapterPages('1,9',3),null);
const divided = await scanBook({...opts,outline:[],splits:[2,3],items:[{id:1,page:3,word:'last'}]});
assert.deepEqual(divided.chapters.map(c => c.counts),[[],[],[['final',1]]]);
const books = [{...full,id:'a'},{...full,id:'b'}];
const review = {rating:3,days:5};
const known = library([...items,{word:'elsewhere',review},{word:'child',review}],books,
  new Map([['middle','manual'],['after','exclude'],['stop','manual']]),root);
assert.equal(known.words.has('child'),false);
assert.equal(known.words.has('stop'),false);
assert.equal(known.words.get('develop').count,2);
assert.equal(known.words.get('develop').books.size,2);
assert.deepEqual(known.totals,{reading:1,manual:1,review:1,exclude:1});
assert.equal(known.total,3);
const chapters = new Map([['a',[
  {page:1,at:0,counts:[['develops',2]],until:{page:1,at:50},lastWord:'develop'},
  {page:2,at:0,counts:[['develop',5]],ignored:true,until:{page:3,at:0}}
]]]);
assert.deepEqual(readingEvidence('develop',chapters,[
  {book:'a',page:1,start:50,count:3},{book:'a',page:1,start:58,count:1},
  {book:'a',page:2,start:0,count:1},{book:'b',page:1,start:0,count:2},
  {book:'',page:0,start:-1,count:1}
],root),{count:5,books:2,queries:8});
console.log('PASS: known-word boundaries, backward saves, chapter completion and undo, ambiguous files, inflections and global exclusions');
