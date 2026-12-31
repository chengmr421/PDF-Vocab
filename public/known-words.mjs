import {keyOf,tidyText} from './core.mjs';
import {findMatches} from './pdf-text.mjs';
import {studyState} from './study.mjs';

// Store frequencies by original spelling. Installing the optional form index
// or changing the vocabulary can then reclassify a word without reading PDFs.
const english = /^[a-z]+(?:['-][a-z]+)*$/;
export function spelling(value) {
  const word = keyOf(value || '').replace(/'s$/, '');
  return english.test(word) && (word.length > 1 || word === 'a' || word === 'i') ? word : '';
}

export function* wordTokens(text, from = 0, until = text.length) {
  const tokens = /[\p{L}\p{N}\p{M}_\u00ad]+(?:['‘’‐‑‒-](?:\r?\n[ \t]*)?[\p{L}\p{N}\p{M}_\u00ad]+)*/gu;
  for (const {0:raw,index} of text.matchAll(tokens)) {
    // Attribute a word to the interval containing its end. A partial
    // selection never creates a fragment when extending a cached prefix.
    if (index + raw.length <= from) continue;
    if (index + raw.length > until) break;
    const word = spelling(raw);
    if (word) yield {word,start:index,end:index + raw.length};
  }
}

export function countWords(text, counts, from = 0, until = text.length) {
  for (const {word} of wordTokens(text,from,until)) counts.set(word,(counts.get(word) || 0) + 1);
}

export function wordRoots(forms) {
  const roots = new Map();
  for (const [base,variants] of Object.entries(forms)) {
    if (base.length < 2 || !english.test(base)) continue;
    for (const variant of variants) {
      if (!english.test(variant) || variant === base) continue;
      // Keep ambiguous forms such as leaves separate from both leaf and leave.
      if (roots.has(variant) && roots.get(variant) !== base) roots.set(variant,null);
      else roots.set(variant,base);
    }
  }
  // Some entries list dialectal forms (book → bake) or even the singular of
  // a plural headword (cat → cats). Avoid guessing from unrelated spellings.
  for (const [variant,base] of roots) {
    if (!base || variant.length <= base.length || base[0] !== variant[0] ||
        !/(?:s|ed|ing|er|est|en)$/.test(variant) || variant.endsWith('ss') ||
        // A word with a verb paradigm of its own can be a distinct headword
        // (number → numbering). Do not file it under an adjective like numb.
        forms[variant]?.some(form => form.endsWith('ing') && !form.includes(' '))) roots.delete(variant);
  }
  // A few common function words also occur as plurals of rare nouns.
  for (const word of ['this','his','its','ours','hers','theirs','these','those','them','yes','old','news','run']) roots.delete(word);
  const common = {
    be:['is','am','are','was','were','been','being'], have:['has','had','having'],
    do:['did','does','done','doing'], go:['went','gone'], come:['came'], get:['got'],
    man:['men'],woman:['women'],foot:['feet'],tooth:['teeth'],mouse:['mice'],goose:['geese'],
    take:['took','taken'],give:['gave','given'],write:['wrote','written'],make:['made'],
    speak:['spoke','spoken'],know:['knew','known'],run:['ran'],eat:['ate','eaten'],see:['seen'],
    say:['said'],tell:['told'],think:['thought'],bring:['brought'],buy:['bought'],teach:['taught']
  };
  for (const [base,variants] of Object.entries(common)) {
    for (const word of variants) {
      if (forms[base]?.includes(word)) roots.set(word,base);
    }
  }
  // A word displayed in the library must keep its identity when clicked.
  return word => {
    const base = roots.get(word);
    return base && !roots.has(base) ? base : word;
  };
}

// With no PDF outline the reader can provide actual chapter starts. Do not
// infer page boundaries from the date or order of manually labelled cards.
export function chapterPages(text,total) {
  const parts = text.trim().split(/[，,、\s]+/u).filter(Boolean);
  if (parts.some(part => !/^\d+$/.test(part) || +part < 1 || +part > total)) return null;
  return [...new Set(parts.map(Number))].filter(n => n > 1).sort((a,b) => a-b);
}

// A sentence alone is not a safe end position. The word must be unambiguous
// within that sentence, or unique on the page when no context is available.
export function locateWord(text, item, root) {
  const a = item.anchor;
  if (a && Number.isInteger(a.start) && a.start >= 0 && a.start < text.length) {
    if (a.endPage > item.page) return a.start;
    if (a.end > a.start && a.end <= text.length && tidyText(text.slice(a.start,a.end)) === a.quote) return a.start;
  }
  const sentences = findMatches(text,item.sentence || '');
  if (sentences.length > 1) return null;
  const inContext = hit => !sentences.length || hit.start >= sentences[0].start && hit.end <= sentences[0].end;
  const hits = findMatches(text,item.surface || item.word,true).filter(inContext);
  if (hits.length) return hits.length === 1 ? hits[0].start : null;
  const needle = spelling(item.word);
  if (!needle) return null;
  const matches = [];
  for (const {index,0:raw} of text.matchAll(/[\p{L}\p{N}_'’‐‑-]+/gu)) {
    if (root(spelling(raw)) === root(needle) && inContext({start:index,end:index+raw.length})) matches.push(index);
  }
  return matches.length === 1 ? matches[0] : null;
}

// The scan needs independent positions for each example, including multiple
// chapters in one PDF. These string keys exist only in the derived index.
function* readingSources(items) {
  for (const item of items) {
    if (!item.preview) yield item;
    for (const [i,example] of (item.examples || []).entries()) {
      if (example.preview || (!example.bookId && !example.filename)) continue;
      yield {...example,word:item.word,id:item.id + ':example:' + i};
    }
  }
}

export function groupSources(items, documents, bindings) {
  const books = new Map(), unresolved = new Map();
  const names = new Map();
  const sources = [...readingSources(items)];
  for (const {id,filename} of documents.values()) {
    if (!names.has(filename)) names.set(filename,new Set());
    names.get(filename).add(id);
  }
  for (const item of sources) {
    if (item.bookId && item.filename) {
      if (!names.has(item.filename)) names.set(item.filename,new Set());
      names.get(item.filename).add(item.bookId);
    }
  }
  for (const item of sources) {
    if (!item.bookId && !item.filename) continue;
    const candidates = names.get(item.filename);
    const id = item.bookId || bindings.get(item.filename) || (candidates?.size === 1 && [...candidates][0]);
    if (!id) {
      unresolved.set(item.filename,candidates?.size > 1 ? '有多本同名 PDF，请指定原件。' : '未找到原 PDF。');
      continue;
    }
    if (!books.has(id)) books.set(id,[]);
    books.get(id).push(item);
  }
  return {books,unresolved};
}

// Chapter counts end just *before* the last saved word. Include that
// boundary once, plus distinct selections outside the counted prefix.
// Repeated searches at the same position are queries, not more text.
export function readingEvidence(term,books,lookups,root) {
  const word = root(spelling(term));
  const byBook = new Map();
  let queries = 0;
  const add = (id,n) => byBook.set(id,(byBook.get(id) || 0)+n);
  const reaches = (point,page,at) => point.page > page || point.page === page && point.at >= at;
  for (const [id,chapters] of books) {
    for (const chapter of chapters) {
      if (!word || chapter.ignored || !chapter.until) continue;
      for (const [raw,n] of chapter.counts) if (root(raw) === word) add(id,n);
      if (root(spelling(chapter.lastWord)) === word) add(id,1);
    }
  }
  for (const {count,book,page,start} of lookups) {
    queries += count;
    if (!book || start < 0) continue;
    const chapter = books.get(book)?.findLast(c => c.page < page || c.page === page && c.at <= start);
    if (chapter?.ignored) continue;
    if (word && chapter?.until && reaches(chapter.until,page,start)) continue;
    add(book,1);
  }
  return {count:[...byBook.values()].reduce((a,b) => a+b,0),books:byBook.size,queries};
}

export function library(items, books, choices, root) {
  const words = new Map(), blocked = new Set();
  function entry(word) {
    if (!words.has(word)) words.set(word,{word, count:0, books:new Map(), source:'reading'});
    return words.get(word);
  }
  for (const book of books) {
    for (const chapter of book.chapters) {
      if (chapter.ignored) continue;
      for (const [raw,n] of chapter.counts) {
        const row = entry(root(raw));
        row.count += n;
        row.books.set(book.id, (row.books.get(book.id) || 0) + n);
      }
    }
  }
  for (const [raw,mode] of choices) {
    const word = root(raw);
    if (mode === 'manual') entry(word).source = 'manual';
    if (mode === 'exclude' || mode === 'exclude-manual') entry(word).source = 'exclude';
  }
  // An actively studied sense in any book wins over all other evidence.
  // Never edit review intervals, source records or saved meanings here.
  for (const item of items) {
    const word = root(spelling(item.word));
    const surface = root(spelling(item.surface || item.anchor?.quote));
    if (surface && surface !== word) blocked.add(surface);
    if (!word) continue;
    if (studyState(item) === 'mastered') entry(word).source = 'review';
    else blocked.add(word);
  }
  for (const word of blocked) words.delete(word);
  const totals = {reading:0,review:0,manual:0,exclude:0};
  for (const row of words.values()) totals[row.source]++;
  return {words,blocked,totals,total:words.size - totals.exclude};
}
