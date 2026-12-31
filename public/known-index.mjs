import {sentenceAt,tidyText} from './core.mjs';
import {fingerprint,shelf,prefs as readingPrefs} from './reading-store.mjs';
import {sampleName,pdfTask,readChapters} from './pdf-document.mjs';
import {wordForms} from './word-matches.mjs';
import {wordRoots,groupSources,library,readingEvidence} from './known-words.mjs';
import {scanBook,pages,boundaries} from './known-scan.mjs';
import {studyStore} from './storage.mjs';
import {termKey} from './learning.mjs';

// Separate stores keep derived counts and user decisions independent. No
// upgrade, rewrite or deletion of the original vocabulary/reading DBs.
let connection;
async function access(store,mode,run) {
  const db = await (connection ||= new Promise((resolve,reject) => {
    const req = indexedDB.open('pdf-vocab-known',1);
    req.onupgradeneeded = () => {
      for (const name of ['books','settings']) req.result.createObjectStore(name);
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); connection = null; };
      resolve(db);
    };
  }).catch(error => { connection = null; throw error; }));
  return new Promise((resolve,reject) => {
    const tx = db.transaction(store,mode);
    const req = run(...[store].flat().map(name => tx.objectStore(name)));
    tx.oncomplete = () => resolve(req?.result);
    tx.onabort = () => reject(tx.error);
  });
}

async function settings() {
  const values = await access('settings','readonly',s => s.getAll());
  const choices = new Map(), bindings = new Map(), rules = new Map(), divisions = new Map(), checks = new Map();
  for (const {key:[kind,id,section],value} of values) {
    if (kind === 'word') choices.set(id,value);
    if (kind === 'check') checks.set(id,value);
    if (kind === 'link') bindings.set(id,value);
    if (kind === 'pages') divisions.set(id,value);
    if (kind === 'chapter') {
      if (!rules.has(id)) rules.set(id,new Map());
      rules.get(id).set(section,value);
    }
  }
  return {choices,bindings,rules,divisions,checks};
}

async function openSource(id,reader,check) {
  if (id === reader.current.id && reader.document) return {doc:reader.document};
  let file = id === 'sample' ? await fetch('./assets/sample.pdf').then(r => r.blob()) : await shelf.source(id);
  const linked = !!file?.getFile;
  if (linked) {
    if (await file.queryPermission({mode:'read'}) !== 'granted') throw Error('需要重新授权读取原文件。');
    file = await file.getFile();
  }
  if (!(file instanceof Blob)) throw Error('需要重新打开原 PDF。');
  const data = await file.arrayBuffer();
  if (linked && await fingerprint(data) !== id) throw Error('关联文件已发生变化，请打开原版本。');
  check();
  const task = pdfTask(data);
  try { return {doc:await task.promise,task}; }
  catch (error) {
    await task.destroy();
    throw Error(error.name === 'PasswordException' ? '请在阅读页解锁 PDF。' : '无法读取 PDF，请重新打开原件。');
  }
}

// Recover a sentence only on demand from a verified local book. The query
// store contains offsets and counts, never a copy of surrounding PDF text.
export async function recoverLookups(rows,reader,state) {
  const byBook=new Map(),saved=new Map();
  for(const row of rows) {
    const pos=row.places.find(p=>p.book&&p.start>=0&&state.documents.has(p.book));
    if(!pos)continue;
    if(!byBook.has(pos.book))byBook.set(pos.book,[]);
    byBook.get(pos.book).push([row,pos]);
  }
  for(const [id,group] of byBook) {
    let task;
    const filename=state.documents.get(id).filename;
    for(const [row,p] of group)saved.set(row,{bookId:id,filename,page:p.page,preview:true});
    try{
      const source=await openSource(id,reader,()=>{});
      task=source.task;
      const read=pages(source.doc,()=>{});
      for(const [row,p] of group) {
        const {text}=await read(p.page);
        const start=p.start;
        const end=p.end??(start+(/^[a-zA-Z'-]+/.exec(text.slice(start))?.[0].length||0));
        if(end<=start||end>text.length)continue;
        const quote=tidyText(text.slice(start,end));
        if(!quote||(!p.end&&termKey(quote,state.root)!==termKey(p.term,state.root)))continue;
        const chapter=state.books.find(b=>b.id===id)?.chapters.findLast(c=>c.page<p.page||c.page===p.page&&c.at<=start)?.title;
        saved.set(row,{...saved.get(row),chapter,anchor:{start,end,quote},surface:quote,sentence:sentenceAt(text,start,end)});
      }
    }catch{ /* A missing or locked original can still be linked by page. */ }
    finally{if(task)await task.destroy();}
  }
  return saved;
}

async function signature(items,rules,hasForms,splits) {
  // Reviews, definitions, renames and presentation labels do not change the
  // reading boundary. Never persist a second copy of a sentence or selection.
  const locations = items.map(item => [item.id,item.page,item.anchor,
    ...(!item.anchor ? [item.word,item.surface,item.sentence] : [])]);
  const finished = [...rules].filter(([,rule]) => rule.complete).map(([key]) => key);
  return fingerprint(new TextEncoder().encode(JSON.stringify([3,hasForms,locations,finished,splits])));
}

async function analyze({id,reader,items,rules,root,hasForms,force,check,progress,splits}) {
  const stamp = await signature(items,rules,hasForms,splits);
  const previous = await access('books','readonly',s => s.get(id));
  check();
  if (!force && previous?.stamp === stamp) return previous;
  let task;
  try {
    const source = await openSource(id,reader,check);
    task = source.task;
    const doc = source.doc;
    const reuse = !force && previous?.splits?.join() === splits.join() ? previous : undefined;
    const outline = reuse ? null : task ? await readChapters(doc,() => { check(); return true; }) : await reader.outlineIndex();
    check();
    const data = await scanBook({doc,outline,items,rules,root,previous:reuse,check,progress,splits});
    check();
    // An open tab may finish a scan after another tab removed this PDF.
    // Keep the current view usable, but don't recreate a removed cache.
    if (id === 'sample' || await shelf.get(id)) {
      check();
      await access('books','readwrite',s => s.put({...data,stamp},id));
    }
    return data;
  } catch (error) {
    check();
    // A failed retry must not destroy valid results or credit a removed
    // anchor. Only reuse a cache for the exact same set of source records.
    if (previous?.stamp === stamp) return {...previous,warning:'暂时无法重读，保留上次统计。'};
    throw error;
  } finally {
    if (task) await task.destroy();
  }
}

let dictionary;
async function dictionaryIndex() {
  const forms = await wordForms();
  return dictionary ||= {root:wordRoots(forms),hasForms:!!Object.keys(forms).length};
}

function decorateChapters(data,items,rules) {
  const byId = new Map(items.map(item => [item.id,item]));
  for (const chapter of data.chapters) {
    chapter.ignored = !!rules.get(chapter.key)?.ignored;
    const limit = byId.get(chapter.until?.id);
    chapter.lastWord = limit?.anchor?.quote || limit?.surface || limit?.word;
  }
}

// A book cleanup is scoped by document fingerprint, never by filename.
// With no predicate, clear only the lookup history (including manual searches).
export async function clearHistory(matchesBook) {
  const removed = new Map();
  if (matchesBook) {
    const {root} = await dictionaryIndex();
    const counts = await studyStore.clearLookups(matchesBook);
    try{
      const prefix='pdf-vocab:reading:skipped:';
      for(const key of Object.keys(localStorage)){
        if(key.startsWith(prefix)&&matchesBook(key.slice(prefix.length)))readingPrefs.set('skipped:'+key.slice(prefix.length),null);
      }
    }catch{ /* Local storage may be disabled. */ }
    for (const [term,n] of counts) {
      const key = termKey(term,root);
      removed.set(key,(removed.get(key) || 0) + n);
    }
  } else await studyStore.clearLookups();
  await access(['settings','books'],'readwrite',(settings,books) => {
    if (matchesBook) {
      const keys = books.getAllKeys();
      keys.onsuccess = () => {
        for (const id of keys.result) if (matchesBook(id)) books.delete(id);
      };
    }
    const scan = settings.openCursor();
    scan.onsuccess = () => {
      const cursor = scan.result;
      if (!cursor) return;
      const {key,value} = cursor.value;
      const [kind,id] = key;
      if (kind === 'check') {
        // Keep quiz dates and results, but don't charge future queries
        // against a baseline that includes deleted history.
        const queries = matchesBook ? Math.max(0,value.queries - (removed.get(id) || 0)) : 0;
        if (value.queries && value.queries !== queries) cursor.update({key,value:{...value,queries}});
      } else if (matchesBook && (kind === 'link' ? matchesBook(value) :
        (kind === 'pages' || kind === 'chapter') && matchesBook(id))) cursor.delete();
      cursor.continue();
    };
  });
}

// The vocabulary tab uses the same verified cache as the reader. Do not
// ask for file grants or read a PDF just to open a card's review history.
export async function readingSnapshot(items) {
  const [saved,prefs,{root,hasForms}] = await Promise.all([shelf.list(),settings(),dictionaryIndex()]);
  const documents = new Map(saved.map(doc => [doc.id,doc]));
  documents.set('sample',{id:'sample',filename:sampleName});
  const {books,unresolved} = groupSources(items,documents,prefs.bindings);
  const chapters = new Map();
  let partial = !!unresolved.size;
  for (const id of new Set([...books.keys(),...prefs.rules.keys()])) {
    const list = books.get(id) || [];
    const rules = prefs.rules.get(id) || new Map();
    const data = await access('books','readonly',store => store.get(id));
    const stamp = await signature(list,rules,hasForms,prefs.divisions.get(id) || []);
    if (data?.stamp !== stamp) { partial = true; continue; }
    decorateChapters(data,list,rules);
    chapters.set(id,data.chapters);
  }
  return {chapters,root,partial};
}
export async function cachedReading(term,items,lookups) {
  const {chapters,root,partial} = await readingSnapshot(items);
  return {...readingEvidence(term,chapters,lookups,root),partial};
}

// Read on explicit request only, one local PDF at a time. The caller retains
// short examples for this round. Do not extend any reading boundaries.
export async function visitDocuments(active,progress,visit,reader) {
  const [docs,prefs] = await Promise.all([shelf.list(),settings()]);
  if(reader?.current.id&&!docs.some(x=>x.id===reader.current.id))docs.unshift(reader.current);
  const check = () => { if (!active()) throw Error('已停止'); };
  const skipped = [];
  for (const [i,meta] of docs.entries()) {
    if (!active()) break;
    let task;
    try {
      const report = (n,total) => progress((i+1)+' / '+docs.length+' · '+meta.filename+
        (n ? ' · '+n+' / '+total+' 页' : ''));
      report();
      const source = await openSource(meta.id,reader||{current:{}},check);
      task = source.task;
      const doc = source.doc, read = pages(doc,check);
      if(reader) {
        await visit({id:meta.id,filename:meta.filename,total:doc.numPages},async n=>(await read(n)).text,report);
        continue;
      }
      const outline = await readChapters(doc,active);
      const chapters = await boundaries(doc,outline,read,check,prefs.divisions.get(meta.id) || []);
      const book = {id:meta.id,filename:meta.filename,total:doc.numPages,chapters};
      await visit(book,async n => (await read(n)).text,report);
    } catch (error) {
      if (active()) skipped.push(meta.filename+' · '+error.message);
    } finally { if (task) await task.destroy(); }
  }
  return skipped;
}

export function createKnownIndex(reader,render,status) {
  const changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel('pdf-vocab-known') : null;
  let items, revision = 0, timer, state;
  const cancelled = Symbol('superseded');
  function publish() {
    state.library = library(items,state.books,state.choices,state.root);
    render(state);
  }
  async function collect(ticket,force) {
    const check = () => { if (revision !== ticket) throw cancelled; };
    const current = reader.current;
    const [saved,prefs,dict] = await Promise.all([shelf.list(),settings(),dictionaryIndex()]);
    check();
    const documents = new Map(saved.map(doc => [doc.id,doc]));
    documents.set('sample',{id:'sample',filename:sampleName});
    if (current.id) documents.set(current.id,current);
    const {bindings,rules,divisions} = prefs;
    const {books,unresolved} = groupSources(items,documents,bindings);
    const ids = new Set([current.id,...books.keys(),...rules.keys(),...divisions.keys()].filter(Boolean));
    const results = [], issues = [];
    if (!state) {
      // Manual confirmation and reviewed words are usable even while the
      // first historical scan is reading a large document in the background.
      state = {...dict,...prefs,books:[],issues:[],documents};
      publish();
    }
    for (const [filename,reason] of unresolved) issues.push({filename,reason});
    let index = 0;
    for (const id of ids) {
      check();
      index++;
      const list = books.get(id) || [];
      const filename = documents.get(id)?.filename || list[0]?.filename || '已移除的文档';
      const controls = rules.get(id) || new Map();
      const progress = (n,total) => status('正在回溯 ' + index + ' / ' + ids.size + ' · ' + filename +
        (n ? ' · 第 ' + n + ' / ' + total + ' 页' : ''),true);
      progress();
      try {
        const splits = divisions.get(id) || [];
        const data = await analyze({id,reader,items:list,rules:controls,...dict,force,check,progress,splits});
        check();
        decorateChapters(data,list,controls);
        const missed = new Set(data.missed);
        const skipped = list.filter(item => missed.has(item.id));
        results.push({id,filename,chapters:data.chapters,skipped,warning:data.warning,total:data.total,splits,hasOutline:data.hasOutline});
      } catch (error) {
        check();
        issues.push({id,filename,item:list[0],reason:error.message || '无法统计，请重新打开原件。'});
      }
    }
    check();
    state = {...dict,...prefs,books:results,issues,documents};
    publish();
    status('',false);
  }
  function refresh(force = false) {
    if (!items) return;
    const ticket = ++revision;
    clearTimeout(timer);
    timer = setTimeout(() => collect(ticket,force).catch(error => {
      if (ticket === revision && error !== cancelled) status('无法读取已掌握词库，请检查浏览器存储权限或可用空间。',false);
    }),force ? 0 : 120);
  }
  changes?.addEventListener('message',() => refresh());
  return {
    update(list) {
      items = list;
      if (state) publish();
      refresh();
    },
    refresh,
    setMany(keys,value) { return this.write(keys.map(key => [key,value])); },
    async write(entries) {
      await access('settings','readwrite',store => {
        for (const [key,value] of entries) {
          if (value) store.put({key,value},key);
          else store.delete(key);
        }
        return {};
      });
      changes?.postMessage('change');
      if (state && entries.every(([[kind]]) => ['word','check'].includes(kind))) {
        for (const [[kind,id],value] of entries) {
          const map = kind === 'check' ? state.checks : state.choices;
          if (value) map.set(id,value);
          else map.delete(id);
        }
        publish();
      }
      refresh();
    }
  };
}
