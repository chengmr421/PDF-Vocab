import {keyOf} from './core.mjs';
import {studyState,localDay} from './study.mjs';
import {termKey} from './learning.mjs';

export const stateLabel = item => ({learning:'学习中',difficult:'需巩固',mastered:'已掌握'})[studyState(item)];
export function weekStart(now) {
  const day = new Date(localDay(now));
  return day.setDate(day.getDate()-6);
}
export function hasOldDates(entry,cutoff) {
  return entry.last < cutoff || Object.keys(entry.days || {}).some(day=>+day<cutoff);
}
// Once an exact time expires, keep only the review count needed to tell
// whether a term was queried again after its most recent review.
export function reviewTotals(items,root) {
  const totals = new Map();
  for (const item of items) {
    if (!item.review) continue;
    const key = termKey(item.word,root);
    const stats = totals.get(key) || {last:0,count:0};
    stats.last = Math.max(stats.last,item.review.last || 0);
    stats.count += item.review.count || 0;
    totals.set(key,stats);
  }
  return totals;
}
export function trimLookupDates(entry,cutoff,review) {
  const next = {...entry};
  if (entry.last < cutoff) {
    next.reviewCount = entry.last > (review?.last || 0) ? (review?.count || 0) : -1;
    delete next.last;
  }
  if (entry.days) {
    next.days = Object.fromEntries(Object.entries(entry.days).filter(([day])=>+day>=cutoff));
    if (!Object.keys(next.days).length) delete next.days;
  }
  return next;
}
// Older installations have cumulative counts but no timestamps.
export function addLookup(old,position,now) {
  const cutoff = weekStart(now), days = Object.fromEntries(Object.entries(old?.days || {}).filter(([day])=>+day>=cutoff));
  const key = localDay(now);
  days[key] = (days[key] || 0)+1;
  return {...position,count:(old?.count || 0)+1,days,last:now};
}
export function lookupRows(entries,items,root,library,now=Date.now()) {
  const cutoff = weekStart(now), rows = new Map(), reviews = reviewTotals(items,root);
  for (const entry of entries) {
    const word = termKey(entry.term,root);
    const place = hasOldDates(entry,cutoff) ? trimLookupDates(entry,cutoff,reviews.get(word)) : entry;
    if (!rows.has(word)) rows.set(word,{word,count:0,recent:0,last:0,books:new Set(),places:[],cards:[],
      source:library?.words.get(word)?.source});
    const row = rows.get(word);
    row.count += entry.count;
    row.last = Math.max(row.last,place.last || 0);
    for (const [day,n] of Object.entries(place.days || {})) if (+day<=now) row.recent+=n;
    if (entry.book) row.books.add(entry.book);
    row.places.push(place);
  }
  for (const item of items) rows.get(termKey(item.word,root))?.cards.push(item);
  for (const row of rows.values()) {
    row.places.sort((a,b)=>(b.last||0)-(a.last||0));
    const review = reviews.get(row.word);
    const expired = row.places.filter(p=>p.reviewCount!=null);
    row.afterReview = row.last ? row.last>(review?.last || 0)
      : !expired.length || expired.some(p=>p.reviewCount===(review?.count || 0));
    row.mastered = row.cards.length>0 && row.cards.every(item=>studyState(item)==='mastered');
    row.label = row.cards.length ? row.mastered ? '复习已掌握' : row.cards.some(c=>studyState(c)==='difficult') ? '需巩固' : '学习中'
      : ({reading:'推定掌握',manual:'已确认',exclude:'已排除'})[row.source] || '未收藏';
  }
  return [...rows.values()];
}
export function confidence(row,queries=0) {
  if (row.source!=='reading') return '';
  return queries>=3 || row.count<=1 ? '低' : row.books.size>=2 && row.count>=4 && !queries ? '高' : '中';
}
export function parseTags(value) {
  return [...new Set(value.split(/[,，、;\n；]/).map(x=>x.trim()).filter(Boolean))];
}
export function contexts(item) {
  return [item,...(item.examples || [])].filter(x=>x.sentence?.trim());
}
export function appendExample(item,record) {
  const {sentence,bookId,filename,page,chapter,anchor,surface,offset}=record;
  if (!sentence?.trim()) throw Error('请先填写要追加的原句。');
  if (contexts(item).some(x=>keyOf(x.sentence)===keyOf(sentence) &&
    (x.bookId || x.filename || '')===(bookId || filename || '') && (x.page||0)===(page||0))) {
    throw Error('这条例句已经在该义项中。');
  }
  const example=Object.fromEntries(Object.entries({sentence:sentence.trim(),bookId,filename,page,chapter,anchor,surface,offset}).filter(([,v])=>v!=null));
  if (record.preview) example.preview = true;
  return {...item,examples:[...(item.examples || []),example]};
}
export function rotatingExample(item,turn) {
  if (item.studySentence) return {sentence:item.studySentence};
  const pool = contexts(item);
  return pool.length ? pool[turn%pool.length] : item;
}

// Minimum edit alignment. Keep input and expected characters distinct for screen readers.
export function spellingDiff(input,answer) {
  const a = [...keyOf(input)], b = [...keyOf(answer)];
  if (a.length>512 || b.length>512) return [];
  const d = Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for (let i=0;i<=a.length;i++) d[i][0]=i;
  for (let j=0;j<=b.length;j++) d[0][j]=j;
  for (let i=1;i<=a.length;i++) for (let j=1;j<=b.length;j++) {
    d[i][j] = Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+Number(a[i-1]!==b[j-1]));
  }
  const edits=[];
  let i=a.length,j=b.length;
  while(i||j) {
    if(i && j && a[i-1]===b[j-1]) edits.push(['same',a[--i],b[--j]]);
    else if(i && j && d[i][j]===d[i-1][j-1]+1) edits.push(['wrong',a[--i],b[--j]]);
    else if(i && d[i][j]===d[i-1][j]+1) edits.push(['extra',a[--i],'']);
    else edits.push(['missing','',b[--j]]);
  }
  return edits.reverse();
}
