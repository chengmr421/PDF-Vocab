import {keyOf,tidyText,sentenceAt} from './core.mjs';
import {spelling,wordTokens} from './known-words.mjs';
import {separator} from './chapters.mjs';
import {studyState} from './study.mjs';
import {wordMatcher} from './word-matches.mjs';

// The reading index stores disjoint sections. A chapter preview includes
// every contiguous descendant, even if the first child shares its heading.
export function previewRanges({chapters,total}) {
  const ranges = [], stack = [];
  const end = {page:total+1,at:0};
  for (const [i,start] of chapters.entries()) {
    const parts = start.title.split(separator);
    const parent = parts.slice(0,-1);
    let depth = 0;
    while (depth < parent.length && stack[depth]?.name === parent[depth]) depth++;
    stack.length = depth;
    for (; depth < parts.length; depth++) {
      const range = {title:parts.slice(0,depth+1).join(separator),name:parts[depth],start,depth};
      stack.push(range);
      ranges.push(range);
    }
    for (const range of stack) range.end = chapters[i+1] || end;
  }
  return ranges;
}

export function savedWords(items,root) {
  const saved = new Map();
  for (const item of items) {
    const keys = new Set();
    for (const value of [item.word,item.surface || item.anchor?.quote]) {
      if (!value) continue;
      const word = spelling(value);
      if (word) keys.add(root(word));
      else if (value.includes(' ')) keys.add(keyOf(value));
    }
    for (const key of keys) {
      if (!saved.has(key)) saved.set(key,[]);
      saved.get(key).push(item);
    }
  }
  return saved;
}

// Preview and difficulty must recommend exactly the same new words. A single
// weak saved sense takes precedence over mastery of the same head elsewhere.
export function wordStatus(entries,known) {
  if (!entries) {
    if (!known || known.source === 'exclude') return 'fresh';
    return known.source === 'reading' ? 'inferred' : 'mastered';
  }
  let state = 'mastered';
  for (const item of entries) {
    const value = studyState(item);
    if (value === 'difficult') return value;
    if (value === 'learning') state = value;
  }
  return state;
}

export function splitPreview(rows,saved,library) {
  const fresh = [], review = [];
  let known = 0;
  for (const row of rows) {
    const entries = saved.get(row.word);
    const state = wordStatus(entries,library.words.get(row.word));
    if (entries) {
      const definition = [...new Set(entries.map(item => item.definition))].join('\n');
      review.push({...row,definition,state});
      continue;
    }
    if (row.phrase) continue;
    if (state === 'fresh') fresh.push(row);
    else known++;
  }
  const rank = {difficult:0,learning:1,mastered:2};
  review.sort((a,b) => rank[a.state] - rank[b.state] || b.count - a.count);
  return {fresh,review,known};
}

export function previewSource(row,hideMargins) {
  return hideMargins && row.bodySource ? row.bodySource : row;
}

export function previewRecord(row,book,hideMargins = false) {
  const {context,anchor,chapter,page} = previewSource(row,hideMargins);
  const start = anchor.start - context.offset;
  const record = {word:row.word,definition:row.definition,bookId:book.id,filename:book.filename,
    chapter,page,anchor,
    sentence:sentenceAt(context.text,start,start+anchor.end-anchor.start)};
  if (keyOf(anchor.quote) !== row.word) record.surface = anchor.quote;
  if (row.dictionaryKey) record.dictionaryKey = row.dictionaryKey;
  if (row.phonetics) record.phonetics = row.phonetics;
  return record;
}

export async function scanPreview({book,range,read,root,saved,active,progress,examples,onlySaved = false}) {
  const words = new Map(), margins = new Map(), edgeExamples = new Map();
  const phrases = [...saved.keys()].filter(key => key.includes(' ')).map(word => ({word}));
  const findPhrases = phrases.length ? wordMatcher(phrases) : null;
  const {start,end} = range;
  const last = end.page - (end.at ? 0 : 1);
  let chapter = 0, empty = 0;
  for (let page = start.page; page <= last; ++page) {
    if (!active()) return;
    progress(page-start.page+1,last-start.page+1);
    const text = await read(page);
    if (!active()) return;
    const lo = page === start.page ? start.at : 0, hi = page === end.page ? end.at : text.length;
    if (!text.trim()) empty++;
    const edges=[];
    if(!onlySaved) {
      const lines=[...text.matchAll(/[^\n\r]+/g)].filter(x=>x[0].trim());
      for(const line of new Set([lines[0],lines.at(-1)])){
        if(!line||lines.length<2||line[0].length>110)continue;
        const key=keyOf(line[0]).replace(/\d+/g,'#');
        if(!margins.has(key))margins.set(key,new Set());
        margins.get(key).add(page);
        edges.push({start:line.index,end:line.index+line[0].length,key});
      }
    }
    function add(word,at,until,phrase = false) {
      if (onlySaved && !saved.has(word)) return;
      const quote = tidyText(text.slice(at,until));
      const edge = edges.find(x=>at>=x.start && until<=x.end)?.key;
      let row = words.get(word);
      // A first/last line is only a margin once it repeats on a later page.
      // Keep one candidate per possible edge until we reach ordinary text.
      const candidates = row?.candidates;
      const alternative = candidates && !candidates.has(null) &&
        (!edge || (!candidates.has(edge) && margins.get(edge).size === 1));
      if (!row || alternative || (examples && saved.has(word))) {
        while (chapter + 1 < book.chapters.length) {
          const next = book.chapters[chapter+1];
          if (next.page > page || next.page === page && next.at > at) break;
          chapter++;
        }
        const title = book.chapters[chapter].title;
        const collect = examples && saved.has(word) && examples.wants(word,book.id,title);
        if (!row || collect || alternative) {
          const offset = Math.max(0,at-320);
          const source = {page,chapter:title,
            anchor:{start:at,end:until,quote},context:{offset,text:text.slice(offset,until+320)}};
          if (collect) {
            const example = examples.add(previewRecord({word,...source},book));
            if (edge && example) edgeExamples.set(example,edge);
          }
          if (!row) {
            row = {word,count:0,forms:new Set(),phrase,...source};
            if (edge) row.candidates = new Map([[edge,source]]);
            words.set(word,row);
          } else if (alternative) candidates.set(edge || null,source);
        }
      }
      row.count++;
      row.forms.add(keyOf(quote));
      if(!onlySaved) {
        if(!/^[A-Z][a-z]/.test(quote)) row.hasCommon=true;
        else if(!/(?:^|[.?!]\s*|\n\s*)$/.test(text.slice(Math.max(0,at-32),at))) row.capital=true;
        if(edge) (row.edges??=[]).push(edge);
      }
    }
    // Merge the two streams in reading order so section names reflect the
    // actual first occurrence, including phrases on pages with two headings.
    const hits = findPhrases ? findPhrases(text).filter(h => h.start >= lo && h.end <= hi) : [];
    let i = 0;
    function phrasesThrough(position) {
      while (i < hits.length && hits[i].start <= position) {
        const hit = hits[i++];
        add(keyOf(text.slice(hit.start,hit.end)),hit.start,hit.end,true);
      }
    }
    for (const token of wordTokens(text,lo,hi)) {
      phrasesThrough(token.start);
      add(root(token.word),token.start,token.end);
    }
    phrasesThrough(hi);
    if (page % 8 === 0) await new Promise(resolve => setTimeout(resolve,0));
  }
  const repeated = key => margins.get(key).size >= 2;
  for (const [example,key] of edgeExamples) if (repeated(key)) example.margin = true;
  if(!onlySaved)for(const row of words.values()) {
    row.nameCandidate=!!row.capital&&!row.hasCommon;
    row.marginHits=row.edges?.filter(repeated).length||0;
    if (row.candidates) {
      for (const [key,source] of row.candidates) {
        if (key && repeated(key)) continue;
        if (source.anchor !== row.anchor) row.bodySource = source;
        break;
      }
      delete row.candidates;
    }
    delete row.edges;
  }
  return {rows:[...words.values()],empty};
}
