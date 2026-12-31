import {lookupKey,keyOf} from './core.mjs';
import {spelling} from './known-words.mjs';

export const termKey = (term,root) => root(spelling(term)) || lookupKey(term);

// Build the whole ranking in one pass, rather than re-opening the reading
// database once per new card. A re-query at one anchor is not a new encounter.
export function readingMetrics({chapters,root},lookups) {
  const metrics = new Map();
  function entry(word) {
    if (!metrics.has(word)) metrics.set(word,{hits:0,queries:0,books:new Map()});
    return metrics.get(word);
  }
  function seen(word,id,n) {
    const row = entry(word);
    row.hits += n;
    row.books.set(id,(row.books.get(id) || 0)+n);
  }
  for (const [id,sections] of chapters) {
    for (const section of sections) {
      if (section.ignored || !section.until) continue;
      for (const [word,n] of section.counts) seen(root(word),id,n);
      const last = spelling(section.lastWord);
      if (last) seen(root(last),id,1);
    }
  }
  for (const {term,count,book,page,start} of lookups) {
    const word = termKey(term,root);
    entry(word).queries += count;
    if (!book || start < 0) continue;
    const section = chapters.get(book)?.findLast(c => c.page < page || c.page === page && c.at <= start);
    const end = section?.until;
    if (section?.ignored || (spelling(word) && end && (end.page > page ||
        end.page === page && end.at >= start))) continue;
    seen(word,book,1);
  }
  return metrics;
}

export function rankNew(items,order,metrics,root) {
  if (!metrics || order === 'recent') return items;
  const score = item => {
    const row = metrics.get(termKey(item.word,root));
    return row ? (order === 'books' ? row.books.size : row[order]) : 0;
  };
  const scores = new Map(items.filter(item => !item.review).map(item => [item,score(item)]));
  // reviewQueue applies the global quota in input order, then puts due
  // cards first. Equal scores preserve the existing newest-first order.
  return items.slice().sort((a,b) => (scores.get(b) || 0) - (scores.get(a) || 0));
}

export function isSuspect(row,queries,check) {
  return !!check?.failed || (row.source !== 'exclude' && queries - (check?.queries || 0) >= 3);
}

export function quizWords(rows,suspects,checks,day,limit) {
  const eligible = rows.filter(row => checks.get(row.word)?.day !== day &&
    (row.source === 'reading' || suspects.has(row.word)));
  for (let i = eligible.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i+1));
    [eligible[i],eligible[j]] = [eligible[j],eligible[i]];
  }
  return eligible.sort((a,b) => Number(suspects.has(b.word)) - Number(suspects.has(a.word))).slice(0,limit);
}

// Retain only short, distinct examples. Preserve the occurrence's book and
// chapter independently of the card that will receive the practice log.
export function examplePool() {
  const rows = [], groups = new Map();
  const group = (word,book,title) => JSON.stringify([word,book,title]);
  return {
    rows,
    wants(word,book,title) { return (groups.get(group(word,book,title))?.size || 0) < 3; },
    add({word,bookId,filename,chapter,page,sentence,surface}) {
      if (!sentence || sentence.length > 2000) return;
      const label = group(word,bookId || filename,chapter);
      if (!groups.has(label)) groups.set(label,new Set());
      const set = groups.get(label), text = keyOf(sentence);
      if (set.has(text) || set.size >= 3) return;
      set.add(text);
      const row = {word,bookId,filename,chapter,page,sentence,surface};
      rows.push(row);
      return row;
    }
  };
}

export function contextGroups(examples,saved) {
  const groups = new Map();
  for (const example of examples) {
    const cards = saved.get(example.word);
    if (!cards?.length) continue;
    const id = cards[0].id;
    if (!groups.has(id)) groups.set(id,{cards,examples:[]});
    groups.get(id).examples.push(example);
  }
  return groups;
}

export function pickExample(group,previous) {
  const {cards,examples} = group;
  const alternatives = examples.filter(e => e.sentence !== previous);
  const choices = alternatives.length ? alternatives : examples;
  const other = choices.filter(e => e.bookId && e.bookId !== cards[0].bookId);
  const pool = other.length ? other : choices;
  return pool[Math.floor(Math.random()*pool.length)];
}
