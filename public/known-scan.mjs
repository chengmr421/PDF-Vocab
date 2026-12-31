import {destinationPoint} from './chapters.mjs';
import {pageText} from './pdf-text.mjs';
import {countWords,locateWord} from './known-words.mjs';

const compare = (a,b) => a.page - b.page || a.at - b.at;

// Use the same run offsets as selection and search. Only a handful of pages
// are retained while working, and no full text is kept in the statistics DB.
export function pages(doc,check) {
  const cache = new Map();
  return async function read(n) {
    check();
    if (cache.has(n)) return cache.get(n);
    const sheet = await doc.getPage(n);
    const items = (await sheet.getTextContent()).items.filter(item => typeof item.str === 'string');
    const {text,offsets} = pageText(items,items);
    const viewport = sheet.getViewport({scale:1});
    const page = {text, cut(offset) {
      if (offset === 0) return 0;
      for (const item of items) {
        if (!item.str.trim()) continue;
        const [,y] = viewport.convertToViewportPoint(item.transform[4],item.transform[5]);
        if (y / viewport.height + .002 >= offset) return offsets.get(item);
      }
      return text.length;
    }};
    if (cache.size >= 5) cache.delete(cache.keys().next().value);
    cache.set(n,page);
    return page;
  };
}

export async function boundaries(doc,outline,read,check,splits) {
  if (!outline.length && splits.length) {
    return [1,...splits].map((page,i) => ({
      page,at:0,offset:0,title:'第 ' + (i+1) + ' 章',key:'pages:' + page + '-' + (splits[i] || doc.numPages+1)
    }));
  }
  const starts = [{page:1,at:0,offset:0,title:outline.length ? '目录前正文' : '全文（无目录）'}];
  for (const {n,dest,path} of outline) {
    check();
    const sheet = await doc.getPage(n);
    const {offset} = destinationPoint(sheet,dest);
    const at = offset ? (await read(n)).cut(offset) : 0;
    starts.push({page:n,at,offset,title:path});
  }
  starts.sort(compare);
  // Nested outlines often point a parent and its first child at the same
  // heading. Count this text once, with the more specific destination.
  return starts.filter((start,i) => !starts[i+1] || compare(start,starts[i+1]) !== 0)
    .map(start => ({...start,key:start.page + ':' + start.at}));
}

// Saved ids are insertion order, not reading order. Locate each point in the
// document before comparing it with the farthest point of its own chapter.
export async function scanBook({doc,outline,items,rules,root,previous,check,progress,splits=[]}) {
  const read = pages(doc,check);
  const starts = previous?.starts || await boundaries(doc,outline,read,check,splits);
  const farthest = new Map(), positions = new Map(), missed = [];
  let lastYield = performance.now();
  for (const item of items.slice().sort((a,b) => a.page - b.page)) {
    const page = Number(item.page);
    if (performance.now() - lastYield > 40) {
      if (page > 0) progress(page,doc.numPages);
      await new Promise(resolve => setTimeout(resolve,0));
      check();
      lastYield = performance.now();
    }
    let at = null;
    if (Number.isInteger(page) && page >= 1 && page <= doc.numPages) {
      const old = previous?.positions.get(item.id);
      if (item.anchor && old?.page === page && old.at === item.anchor.start) at = old.at;
      else at = locateWord((await read(page)).text,item,root);
    }
    if (at === null) { missed.push(item.id); continue; }
    const point = {page,at,id:item.id};
    positions.set(item.id,point);
    const start = starts.findLast(section => compare(section,point) <= 0);
    const last = farthest.get(start.key);
    if (!last || compare(last,point) < 0) farthest.set(start.key,point);
  }
  const chapters = [];
  for (const [index,start] of starts.entries()) {
    check();
    const complete = rules.get(start.key)?.complete || false;
    const next = starts[index+1] || {page:doc.numPages+1,at:0};
    const until = complete ? {page:next.page,at:next.at} : farthest.get(start.key);
    const old = previous?.chapters[index];
    const section = {...start,complete,until,counts:[],emptyPages:0};
    chapters.push(section);
    if (!until) continue;
    // Extension only needs the new suffix. Regressing after an edit, deletion
    // or undo re-reads this one chapter and cannot retain a stale tail.
    const extend = old?.until && compare(old.until,until) <= 0;
    if (extend && compare(old.until,until) === 0) {
      section.counts = old.counts;
      section.emptyPages = old.emptyPages;
      continue;
    }
    const from = extend ? old.until : start;
    const counts = new Map(extend ? old.counts : []);
    if (extend) section.emptyPages = old.emptyPages;
    const end = until.page - (until.at === 0 ? 1 : 0);
    for (let n = from.page; n <= end; n++) {
      progress(n,doc.numPages);
      const {text} = await read(n);
      if (!text.trim()) section.emptyPages++;
      const lo = n === from.page ? from.at : 0, hi = n === until.page ? until.at : text.length;
      countWords(text,counts,lo,hi);
      if (n % 12 === 0) await new Promise(resolve => setTimeout(resolve,0));
    }
    section.counts = [...counts];
  }
  return {starts,chapters,positions,missed,total:doc.numPages,splits,hasOutline:previous?.hasOutline ?? !!outline.length};
}
