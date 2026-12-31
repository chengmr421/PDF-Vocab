import {keyOf, lookupKey, shardOf} from './core.mjs';
import {inflectionRoot, listsForm, ordinaryGroup, properGroup, wordKeys} from './dictionary-matching.mjs';
import {preferences,today,tomorrow,dailyQuota,schedule,localDay} from './study.mjs';
import {termKey} from './learning.mjs';
import {dictionaryIndex} from './word-matches.mjs';
import {addLookup,weekStart,hasOldDates,trimLookupDates,reviewTotals} from './study-tools.mjs';

let database;
function openDatabase() {
  if (database) return database;
  database = new Promise((resolve, reject) => {
    const request = indexedDB.open('pdf-vocab', 2);
    request.onupgradeneeded = event => {
      const db = request.result;
      if (event.oldVersion < 1) {
        db.createObjectStore('words', {keyPath: 'id', autoIncrement: true});
        db.createObjectStore('entries', {keyPath: 'word'});
      }
      request.transaction.objectStore('words').createIndex('due','review.due');
      db.createObjectStore('study');
      const log = db.createObjectStore('reviewLog',{autoIncrement:true});
      log.createIndex('card','card');
      log.createIndex('term','term');
      const activity = db.createObjectStore('lookups',{keyPath:['term','book','page','start']});
      activity.createIndex('term','term');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = null; };
      resolve(db);
      maintainLookupDates();
    };
    request.onerror = () => reject(request.error);
  });
  database.catch(() => { database = null; });
  return database;
}

// Resolve on transaction completion, including all rows of a dictionary import.
async function run(storeName, mode, work) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    tx.onabort = () => reject(tx.error || Error('事务已取消'));
    try {
      const request = work(...[storeName].flat().map(name => tx.objectStore(name)));
      tx.oncomplete = () => resolve(request?.result);
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}
async function pruneLookupDates(cutoff) {
  const rows = await run('lookups','readonly',store=>store.getAll());
  const stale = rows.filter(entry=>hasOldDates(entry,cutoff));
  if (!stale.length) return;
  const {root} = await dictionaryIndex();
  // Re-read in the write transaction. A concurrent lookup or deletion
  // during dictionary loading must never be overwritten by an old snapshot.
  await run(['lookups','words'],'readwrite',(store,words)=>{
    const cards = words.getAll();
    cards.onsuccess = () => {
      const reviews = reviewTotals(cards.result,root);
      for (const {term,book,page,start} of stale) {
        const read = store.get([term,book,page,start]);
        read.onsuccess = () => {
          const entry = read.result;
          if (entry && hasOldDates(entry,cutoff)) {
            store.put(trimLookupDates(entry,cutoff,reviews.get(termKey(term,root))));
          }
        };
      }
    };
  });
}

let maintenance, maintenanceDay, midnight;
function maintainLookupDates() {
  const now = Date.now(), day = localDay(now);
  if (maintenanceDay===day) return maintenance;
  maintenanceDay = day;
  clearTimeout(midnight);
  midnight = setTimeout(maintainLookupDates,tomorrow(now)-now+50);
  maintenance = pruneLookupDates(weekStart(now)).catch(()=>{
    // A failed cleanup must not block reading or recording new queries.
    maintenanceDay = undefined;
  });
  return maintenance;
}
if (typeof document!=='undefined') document.addEventListener('visibilitychange',()=>{
  if (database && !document.hidden) maintainLookupDates();
});

export class RecordConflict extends Error {
  constructor(latest) {
    super(latest ? '这条生词已在其他页面修改。' : '这条生词已在其他页面删除。');
    this.latest = latest;
  }
}

// Read and compare inside the same write transaction. A record is a plain
// snapshot of strings/numbers and IPA fields, including for legacy entries.
async function changeRecord(id, expected, write, clearLog = false) {
  const conflict = await run(['words','reviewLog'],'readwrite',(store,log) => {
    const outcome = {};
    const request = store.get(id);
    request.onsuccess = () => {
      const latest = request.result;
      if (expected && (!latest || JSON.stringify(latest) !== JSON.stringify(expected))) {
        outcome.result = new RecordConflict(latest);
        return;
      }
      write(store);
      if (clearLog) {
        const cursor = log.index('card').openCursor(id);
        cursor.onsuccess = () => {
          if (!cursor.result) return;
          cursor.result.delete();
          cursor.result.continue();
        };
      }
    };
    return outcome;
  });
  if (conflict) throw conflict;
  return id;
}
export const records = {
  all: () => run('words', 'readonly', s => s.getAll()),
  get: id => run('words', 'readonly', s => s.get(id)),
  // Check the latest saved spellings inside the same transaction. Two
  // simultaneous previews must not add a duplicate or overwrite a review.
  addPreview: (entries,savedKeys) => records.addUnseen(entries.map(r=>({...r,preview:true})),savedKeys),
  addUnseen: (entries,savedKeys) => run('words','readwrite',store => {
    const result = {result:[]};
    const current = store.getAll();
    current.onsuccess = () => {
      const saved = savedKeys(current.result);
      for (const entry of entries) {
        if (saved.has(entry.word)) continue;
        store.add(entry);
        saved.add(entry.word);
        result.result.push(entry.word);
      }
    };
    return result;
  }),
  save: (r, original) => r.id == null
    ? run('words', 'readwrite', s => s.add(r))
    : changeRecord(r.id,original,s => s.put(r),keyOf(original.word) !== keyOf(r.word)),
  async remove(id,original) {
    const item=original||await records.get(id);
    if(item)await records.batch([item],'trash');
  },
  // Keep this on the existing schema. Archive a card and its review events
  // together, so an undo, edit or review in another tab cannot split them.
  trash: () => run('study','readonly',s=>s.getAll(IDBKeyRange.bound(['trash',0],['trash',Infinity]))),
  async batch(rows,action,changes=[]) {
    if (!rows.length) return;
    if (!['edit','trash','restore','purge'].includes(action)) throw Error('未知操作');
    const conflict = await run(['words','reviewLog','study'],'readwrite',(words,log,study)=>{
      const outcome={};
      const archived=action==='restore'||action==='purge';
      const reads=rows.map(r=>archived ? study.get(['trash',r.card.id]) : words.get(r.id));
      reads.at(-1).onsuccess=()=>{
        for(const [i,r] of reads.entries()) {
          if(!r.result || JSON.stringify(r.result)!==JSON.stringify(rows[i])) {
            outcome.result=new RecordConflict(r.result);
            return;
          }
        }
        for(const [i,row] of rows.entries()) {
          const item=archived ? row.card : row, key=['trash',item.id];
          if(action==='edit') { words.put({...item,...changes[i]}); continue; }
          if(archived) {
            if(action==='restore') {
              words.add(item);
              for(const [id,event] of row.history) log.add(event,id);
            }
            study.delete(key);
            continue;
          }
          words.delete(item.id);
          const range=log.index('card'), keys=range.getAllKeys(item.id), events=range.getAll(item.id);
          events.onsuccess=()=>{
            const history=keys.result.map((id,j)=>[id,events.result[j]]);
            study.add({card:item,history,at:Date.now()},key);
            for(const id of keys.result) log.delete(id);
          };
        }
      };
      return outcome;
    });
    if(conflict) throw conflict;
  }
};

export class DailyLimit extends Error {}
export const studyStore = {
  // Keep the word list light even after years of reviews. Load individual
  // logs only for the detail view, across all saved senses of the term.
  history: word => run('reviewLog','readonly',s => s.index('term').getAll(keyOf(word))),
  snapshot: () => run(['words','study'],'readonly',(words,study) => {
    const list = words.getAll(), settings = study.get('settings'), totals = study.get('totals');
    return {get result() {
      return {items:list.result.reverse(),settings:preferences(settings.result),totals:totals.result};
    }};
  }),
  configure: values => run('study','readwrite',s => s.put(preferences(values),'settings')),
  // Check both the card and the collection-wide budget under the same lock.
  // The log, daily totals and next deadline must either all commit or all fail.
  async grade(item,answer,now = Date.now()) {
    const outcome = await run(['words','study','reviewLog'],'readwrite',(words,study,log) => {
      const result = {};
      const current = words.get(item.id);
      const config = study.get('settings'), saved = study.get('totals');
      const pending = !item.review && !answer.practice
        ? words.index('due').count(IDBKeyRange.upperBound(tomorrow(now),true)) : null;
      (pending || saved).onsuccess = () => {
        if (JSON.stringify(current.result) !== JSON.stringify(item)) {
          result.result = new RecordConflict(current.result);
          return;
        }
        const settings = preferences(config.result);
        const totals = {...today(saved.result,now)};
        if (pending && totals.learned >= dailyQuota(settings,totals,pending.result)) {
          result.result = new DailyLimit('今天的新词名额已用完。');
          return;
        }
        const entry = {...answer,at:now,card:item.id,term:keyOf(item.word)};
        let review = item.review;
        if (!answer.practice) {
          // The v1 snapshot is the only historical evidence for a legacy
          // card. Retain it once, separately from measured review events.
          if (item.review && !item.review.fsrs) entry.legacy = item.review;
          review = schedule(item.review,answer.rating,now,settings.retention);
          words.put({...item,review});
          entry.first = !item.review;
          entry.days = review.days;
          entry.due = review.due;
          entry.retention = review.retention;
          entry.stability = review.stability;
          entry.difficulty = review.difficulty;
          if (entry.first) totals.learned++;
          else totals.reviewed++;
          // A long pause should not dominate the ETA. Keep the original
          // measured time in the log and out of the scheduler.
          const sample = Math.max(1000,Math.min(120000,answer.answerMs));
          totals.meanMs += (sample-totals.meanMs)/10;
          study.put(totals,'totals');
        }
        // Keep one reversible operation in the open round, never in the card.
        // The auto-generated key distinguishes even identical same-ms answers.
        const undo = {before:structuredClone(item),after:{...item},totals:saved.result,
          expected:answer.practice ? saved.result : totals};
        if (!answer.practice) undo.after.review = review;
        const insert = log.add(entry);
        insert.onsuccess = () => { undo.key = insert.result; };
        result.result = {review,settings,totals,undo};
      };
      return result;
    });
    if (outcome instanceof Error) throw outcome;
    return outcome;
  },
  async undo({key,before,after,totals,expected}) {
    const restored = await run(['words','study','reviewLog'],'readwrite',(words,study,log) => {
      const status = {result:false};
      const current = words.get(before.id), progress = study.get('totals');
      const last = log.openCursor(null,'prev');
      last.onsuccess = () => {
        const latest = last.result;
        if (latest?.key !== key || latest.value.card !== before.id ||
            JSON.stringify(current.result) !== JSON.stringify(after) ||
            JSON.stringify(progress.result) !== JSON.stringify(expected)) return;
        if (!latest.value.practice) {
          words.put(before);
          if (totals) study.put(totals,'totals');
          else study.delete('totals');
        }
        latest.delete();
        status.result = true;
      };
      return status;
    });
    if (!restored) throw new RecordConflict(after);
  },
  lookup(term,{bookId:book = '',page = 0,anchor} = {}) {
    const start = anchor?.start ?? -1;
    return run('lookups','readwrite',store => {
      const request = store.get([term,book,page,start]);
      request.onsuccess = () => store.put(addLookup(request.result,{term,book,page,start,...(anchor&&!anchor.endPage?{end:anchor.end}:{})},Date.now()));
    });
  },
  async lookups(term) {
    await maintainLookupDates();
    return run('lookups','readonly',s => term ? s.index('term').getAll(term) : s.getAll());
  },
  ignored: () => run('study','readonly',s=>s.get('lookup-ignore')),
  clearIgnored: () => run('study','readwrite',s=>s.delete('lookup-ignore')),
  ignore(words,enabled) {
    return run('study','readwrite',s=>{
      const read=s.get('lookup-ignore');
      read.onsuccess=()=>{
        const hidden=new Set(read.result);
        for(const word of words) enabled ? hidden.add(word) : hidden.delete(word);
        s.put([...hidden],'lookup-ignore');
      };
    });
  },
  clearLookups(matchesBook,normalize=term=>term,{pruneOrphans=false}={}) {
    return run(['lookups','study'],'readwrite',(store,study) => {
      if (!matchesBook) {study.delete('lookup-ignore');return store.clear();}
      // The history panel groups inflections. Keep its global preference if
      // another book or a manual search still has a record for the same word.
      const removed = new Map(), kept = new Set();
      const ignored = study.get('lookup-ignore');
      const scan = store.openCursor();
      scan.onsuccess = () => {
        const cursor = scan.result;
        if (!cursor) {
          if (!ignored.result) return;
          const next = ignored.result.filter(word=>kept.has(word) || (!pruneOrphans && !removed.has(word)));
          if (!next.length) study.delete('lookup-ignore');
          else if (next.length!==ignored.result.length) study.put(next,'lookup-ignore');
          return;
        }
        const {book,term,count} = cursor.value;
        const word = normalize(term);
        if (book && matchesBook(book)) {
          removed.set(word,(removed.get(word) || 0) + count);
          cursor.delete();
        } else kept.add(word);
        cursor.continue();
      };
      return {result:removed};
    });
  }
};
export const custom = {
  get: key => run('entries', 'readonly', s => s.get(key)),
  count: () => run('entries', 'readonly', s => s.count()),
  add: entries => run('entries', 'readwrite', s => { for (const e of entries) s.put(e); }),
  clear: () => run('entries', 'readwrite', s => s.clear())
};

// The Open Dictionary shards carry the full bilingual examples. Bound their
// cache separately so a long reading session doesn't retain the whole dictionary.
const cache = new Map(), openCache = new Map();
// Metadata can be intact even when an individual shard is missing. Report
// failures as they are encountered, and clear each one on a successful retry.
const failedShards = new Set();
export const dictionaryHealth = new EventTarget();
function shardRead(id,ok) {
  const previous = failedShards.size;
  if (ok) failedShards.delete(id);
  else failedShards.add(id);
  if (!!previous !== !!failedShards.size) {
    dictionaryHealth.dispatchEvent(new CustomEvent('change',{detail:failedShards.size > 0}));
  }
}
let extensionAvailability;
function hasExtensions() {
  extensionAvailability ||= fetch('./dictionary/meta.json').then(async r => {
    if (!r.ok) return false;
    const meta = await r.json();
    return Object.hasOwn(meta,'both') && Object.hasOwn(meta,'uk') && Object.hasOwn(meta,'us');
  }).catch(() => false);
  return extensionAvailability;
}
async function builtIn(word, folder = '') {
  if (['detail/','ipa/'].includes(folder) && !await hasExtensions()) return undefined;
  const rich = folder === 'open/' || folder.endsWith('/original/');
  const store = rich ? openCache : cache;
  if (!word || word.length > 300) return;
  const id = folder + shardOf(word);
  if (!store.has(id)) {
    const pending = fetch('./dictionary/' + id + '.json.gz').then(r => {
      if (!r.ok) throw Error('词库文件读取失败');
      return r.json();
    });
    store.set(id, pending);
    pending.then(() => shardRead(id,true), () => {
      if (store.get(id) === pending) store.delete(id);
      shardRead(id,false);
    });
    if (store.size > (rich ? 6 : 30)) store.delete(store.keys().next().value);
  }
  const shard = await store.get(id);
  if (Object.hasOwn(shard, word)) return shard[word];
}

// The rich dictionary can omit grammatical uses of a word entirely.
// Read just the compact ECDICT lines for the preview's function words.
export async function grammarGloss(word) {
  const entry = await builtIn(word);
  return entry?.[0].split('\n').filter(line => /^(prep|conj|pron|aux)\.\s*[^\s\[]/i.test(line))
    .map(line => line.replace('.','').trim()).join('\n');
}

let supplementFolder;
function currentSupplement() {
  supplementFolder ||= fetch('./dictionary/supplement/meta.json').then(async response => {
    if (response.status === 404) return '';
    if (!response.ok) throw Error('无法读取 ECDICT 补充词库。');
    const {version,generation,credits} = await response.json();
    if (!credits || credits.hy !== 0 || !Number.isSafeInteger(credits.assistant) || credits.assistant < 1 || !Number.isSafeInteger(credits.approved) || credits.approved < 0) throw Error('补译来源不符合公开版，请重新安装同版本增量。');
    if (version !== 1 || !/^v[a-f0-9]{24}$/u.test(generation)) throw Error('ECDICT 补充词库版本有误。');
    return 'supplement/' + generation + '/';
  });
  supplementFolder.catch(() => { supplementFolder = null; });
  return supplementFolder;
}

// Supplement a saved word with IPA only. A spelling-based pronunciation
// from Open Dictionary is not necessarily an IPA transcription.
export async function supplementalIPA(text) {
  const key = lookupKey(text);
  const [info, ipa] = await Promise.all([builtIn(key, 'detail/'), builtIn(key, 'ipa/')]);
  const uk = info?.ipa?.[0] || ipa?.[0], us = info?.ipa?.[1] || ipa?.[1];
  if (uk || us) return {uk, us};
  const generic = (await builtIn(key))?.[1];
  if (generic) return {generic};
}

// When a spelling is also a headword, use the frequency of the specific
// group listing it. Don't turn "book" into a dialectal past of "bake".
function formPriority(entries, headword, word) {
  if (headword.length < 2 || (headword.includes(' ') && !word.includes(' '))) return 0;
  let priority = 0;
  for (const {pos_groups} of entries) for (const group of pos_groups) {
    if (!ordinaryGroup(group) || !listsForm(group,word,true)) continue;
    if (group.meanings.some(m => m.priority === 'core')) return 2;
    if (group.meanings.some(m => m.priority === 'common')) priority = 1;
  }
  return priority;
}

export async function lookup(text, preferredKey, {preferLemma = false} = {}) {
  const exact = keyOf(text);
  const plain = lookupKey(text);
  const choices = [], seen = new Set();
  let warning = '', exactInfo, rootInfo;
  function add(definition, source, parts, compact) {
    definition = definition.trim();
    const identity = JSON.stringify([definition,parts || []]);
    if (!definition || seen.has(identity)) return;
    seen.add(identity);
    choices.push({definition, source, parts, ...compact});
  }
  const keys = wordKeys(text);
  const readCustom = key => custom.get(key).catch(() => { warning = '无法读取自定义词库，请检查浏览器存储权限。'; });
  const user = (await Promise.all(keys.map(readCustom))).find(Boolean);
  function addCustom(entry, source) {
    entry?.definitions.forEach((v,i) =>
      add(v,source,entry.definitionParts ? entry.definitionParts[i] : entry.detail?.pos));
  }
  addCustom(user,'自定义');

  // The index includes direct entries and every headword listing this form.
  // Keep competing matches separate so that saving
  // all senses of e.g. "leaf" cannot silently include those of "leave".
  const openIndex = key => builtIn(key, 'open/index/').catch(() => {
    warning = '无法读取词形索引，已按词头查询。';
    return [key]; // The original rich shards also work without the index.
  });
  async function fromOpen(key, matches) {
    if (!matches?.length) return;
    const readOpen = k => builtIn(k, 'open/').catch(() => { warning = '无法读取 Open Dictionary 分片。'; });
    let first = preferredKey;
    if ((preferLemma || preferredKey) && matches.length > 1 && matches.includes(key)) {
      const roots = [];
      for (const k of matches) {
        if (k === key) continue;
        const priority = formPriority(await readOpen(k) || [],k,key);
        if (priority || k === preferredKey) {
          // Standard auxiliary verbs take precedence over variants like "hav".
          roots.push({key:k, priority:priority && ['be','do','have'].includes(k) ? 3 : priority});
        }
      }
      roots.sort((a,b) => b.priority - a.priority);
      matches = [key,...roots.map(r => r.key)];
      if (preferLemma && !matches.includes(first) && roots.length) {
        first = roots[0].key;
        // Protect independent nouns such as "news" and "evening".
        if (roots[0].priority < 2 || key.endsWith('ing')) {
          const groups = (await readOpen(key) || []).flatMap(e => e.pos_groups);
          if (groups.some(g => g.pos === 'noun' && g.meanings.some(m => m.priority === 'core')) &&
              !groups.some(g => g.pos === 'verb' && g.meanings.some(m => m.priority !== 'rare'))) first = key;
        }
      }
    }
    const candidates = matches.includes(first) ? [first, ...matches.filter(k => k !== first)] : matches;
    let found;
    for (const headword of candidates) {
      const entries = await readOpen(headword);
      if (!entries?.length) continue;
      // "children" has a direct surname entry. Prefer "child" for lowercase
      // text while still offering the exact name, and respect an explicit pick.
      const match = {word:key, headword, matches};
      if (headword !== preferredKey && text === text.toLowerCase() &&
          entries.every(e => e.pos_groups.every(properGroup))) {
        found ||= {entries, match};
        continue;
      }
      found = {entries, match};
      break;
    }
    return found;
  }
  async function openResult(found) {
    const {headword,word} = found.match;
    const lemma = headword !== word ? headword : undefined;
    if (lemma) addCustom(await readCustom(lemma), '自定义 · 原形 ' + lemma);
    return {choices, ...found, lemma, warning, detail:user?.detail || {}};
  }
  function onlyNames(found) {
    return found.entries.every(e => e.pos_groups.every(properGroup));
  }
  let nameResult;
  for (const key of keys) {
    const result = await fromOpen(key, await openIndex(key));
    if (!result) continue;
    if (!onlyNames(result) || result.match.headword === preferredKey) return openResult(result);
    nameResult ||= result;
  }

  const readLocal = key => builtIn(key).catch(() => { warning = '无法读取 ECDICT，请检查本地服务。'; });
  const folder = await currentSupplement().catch(error => { warning = error.message; });
  const readExtra = (key,subfolder = '') => folder ? builtIn(key,folder+subfolder).catch(() => {
    warning = '无法读取 ECDICT 补充词库分片。';
  }) : undefined;
  const known = new Map();
  function dataFor(key) {
    if (!known.has(key)) known.set(key,Promise.all([
      readLocal(key), readExtra(key), readExtra(key,'original/')
    ]).then(([local,supplement,original])=>({local,supplement,original})));
    return known.get(key);
  }
  const available = data => !!(data.local || data.original || data.supplement?.add?.length);
  let localKey = exact;
  let data = await dataFor(localKey);
  if (!available(data) && !data.supplement?.lemma && plain !== exact) {
    localKey = plain;
    data = await dataFor(localKey);
  }
  const {local,supplement} = data;
  const base = supplement?.lemma || (!supplement?.add?.length && inflectionRoot(local));
  if (nameResult && !supplement?.common && !(base && !supplement?.spelling)) return openResult(nameResult);
  if (base && (await openIndex(base))?.includes(base)) {
    const result = await fromOpen(localKey, [base]);
    if (result && !onlyNames(result)) return openResult(result);
  }
  // Exact words and contractions such as "she's" take precedence.
  if (!available(data) && /^[a-z][a-z-]+'s$/.test(plain)) {
    const result = await fromOpen(plain, await openIndex(plain.slice(0,-2)));
    if (result) return openResult(result);
  }

  function addPacked(senses, source, allowUncredited = false) {
    for (const [part,domain,translation,credit] of senses || []) {
      const gloss = (domain ? '【'+domain+'】' : '') + translation;
      const label = (part ? part+'. ' : '') + gloss;
      const credits = {approved:'原义核对',assistant:'ChatGPT'};
      if (!Object.hasOwn(credits,credit) && !(allowUncredited && credit === undefined)) continue;
      const tag = credits[credit] ? ' · ' + credits[credit] : '';
      add(label,source+tag,undefined,{part,gloss});
    }
  }
  async function read(key, lemma = false) {
    const {local:entry,supplement,original} = await dataFor(key);
    const personal = lemma ? await readCustom(key) : user;
    if (lemma) addCustom(personal,'自定义 · 原形 ' + key);
    if (!entry && !original && !supplement?.add?.length && !personal) return;
    const [info, ipa] = entry ? await Promise.all([
      builtIn(key, 'detail/').catch(() => { warning = '词典详情暂时不可用。'; }),
      builtIn(key, 'ipa/').catch(() => { warning = '扩展音标暂时不可用。'; })
    ]) : [];
    const [zh, generic, root] = entry || [];
    const extra = personal?.detail;
    const value = {
      ...info, ...extra, key,
      uk: extra?.uk || info?.ipa?.[0] || ipa?.[0],
      us: extra?.us || info?.ipa?.[1] || ipa?.[1], generic
    };
    if (lemma) rootInfo = value;
    else exactInfo = value;
    const source = lemma ? 'ECDICT · 原形 ' + key : 'ECDICT';
    if (supplement?.base) addPacked(supplement.base,source,true);
    else if (zh) for (const line of zh.split('\n')) {
      add(line,source,info?.pos?.length === 1 ? info.pos : undefined);
    }
    if (!supplement?.base && original) {
      for (const line of original[0].split('\n')) add(line,'ECDICT 完整版');
    }
    addPacked(supplement?.add,'ECDICT 补译');
    return root;
  }
  let confirmed;
  if (base && keys.length) {
    const seen = new Set(keys);
    let key = base;
    while (key && seen.size < 9 && !seen.has(key)) {
      seen.add(key);
      const candidate = await dataFor(key);
      const next = candidate.supplement?.lemma;
      if (!next && available(candidate)) { confirmed = key; break; }
      if (next) {
        const result = await fromOpen(localKey,[next]);
        if (result && !onlyNames(result)) return openResult(result);
      }
      key = next;
    }
  }
  if (exact) {
    if (confirmed) {
      await read(confirmed,true);
      if (!choices.length) await read(localKey);
    } else {
      const root = await read(localKey);
      if (root && root !== base && !supplement?.add?.length) await read(root,true);
    }
    if (!choices.length && /^[a-z]+(?:'s|s|ed|ing)$/.test(plain)) {
      const stem = plain.replace(/('s|s|ed|ing)$/, '');
      for (const candidate of new Set([stem, stem + 'e', stem.replace(/i$/, 'y'), stem.replace(/(.)\1$/, '$1')])) {
        if (candidate.length > 1) await read(candidate, true);
        if (choices.length) break;
      }
    }
  }
  if (nameResult && !choices.length) return openResult(nameResult);
  const shown = exactInfo || {};
  const useRootExample = !shown.examples?.length && !!rootInfo?.examples?.length;
  return {choices, warning, lemma:confirmed || (!available(data) && !user ? rootInfo?.key : undefined), detail: {
    ...shown, root: rootInfo?.key, pos: shown.pos || rootInfo?.pos,
    examples: useRootExample ? rootInfo.examples : shown.examples,
    exampleRoot: useRootExample ? rootInfo.key : '',
    forms: shown.forms || rootInfo?.forms
  }};
}
