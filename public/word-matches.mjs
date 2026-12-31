import {keyOf, tidyText} from './core.mjs';
import {studyState} from './study.mjs';
import {wordRoots} from './known-words.mjs';

let loading;
export function wordForms() {
  return loading ||= fetch('./api/word-forms').then(response => {
    if (!response.ok) throw Error();
    return response.json();
  }).catch(() => ({}));
}

let dictionary;
export async function dictionaryIndex() {
  const forms = await wordForms();
  return dictionary ||= {root:wordRoots(forms),hasForms:!!Object.keys(forms).length};
}

// Keep offsets in the original UTF-16 string. Only normalize the keys, so a
// ligature, curly apostrophe or hyphenated line break cannot shift a range.
function tokens(text) {
  const pattern = /[\p{L}\p{M}\p{N}_\u00ad]+(?:['‘’‐‑‒-](?:\r?\n[ \t]*)?[\p{L}\p{M}\p{N}_\u00ad]+)*|[^\s]/gu;
  const result = [];
  let end = 0;
  for (const {0:raw, index:start} of text.matchAll(pattern)) {
    const gap = text.slice(end,start);
    end = start + raw.length;
    result.push({start,end,key:keyOf(raw),gap:gap.includes('\n\n') ? 'block' : gap ? ' ' : ''});
  }
  return result;
}

// A prefix tree avoids a separate scan of each page for each saved word.
// Prefer the longest phrase, then a literal spelling, then the weaker state
// when two saved senses of a word have different review histories.
export function wordMatcher(records, forms = {}, showMastered = true,includeWord = false) {
  const root = new Map();
  const rank = {difficult:3, learning:2, mastered:1};
  function insert(text, state, exact, word) {
    if (!text || !/[\p{L}\p{N}]/u.test(text)) return;
    const priority = rank[state] + (exact ? 3 : 0);
    let children = root, node;
    for (const token of tokens(text)) {
      const key = (node ? token.gap : '') + token.key;
      if (!children.has(key)) children.set(key,{children:new Map()});
      node = children.get(key);
      children = node.children;
    }
    if (node && !(node.priority >= priority)) {
      node.state = state;
      node.priority = priority;
      node.word = word;
    }
  }
  for (const item of records) {
    const state = studyState(item);
    if (!showMastered && state === 'mastered') continue;
    const key = keyOf(item.word);
    insert(key,state,true,key);
    insert(item.surface,state,true,key);
    if (key.length < 2 || !Object.hasOwn(forms,key)) continue;
    for (const form of forms[key]) {
      // Avoid absorbing unrelated modifiers or a bare contraction fragment.
      if (form.startsWith("'") || form.includes(' ') !== key.includes(' ')) continue;
      insert(form,state,false,key);
    }
  }
  return text => {
    if (!root.size) return [];
    const parts = tokens(text), matches = [];
    for (let i = 0; i < parts.length; i++) {
      let children = root, best;
      for (let j = i; j < parts.length; j++) {
        const token = parts[j];
        if (j !== i && token.gap === 'block') break;
        const node = children.get((j === i ? '' : token.gap) + token.key);
        if (!node) break;
        if (node.state) best = {state:node.state, last:j, word:node.word};
        children = node.children;
      }
      if (!best) continue;
      const found={start:parts[i].start,end:parts[best.last].end,state:best.state};
      if(includeWord) found.word=best.word;
      matches.push(found);
      i = best.last;
    }
    return matches;
  };
}

export function cloze(item, forms) {
  const text = item.sentence || '';
  if (!text.trim()) return null;
  const hits = wordMatcher([item],forms)(text);
  if (!hits.length) return null;
  const chunks = [];
  let end = 0;
  for (const hit of hits) {
    chunks.push(text.slice(end,hit.start));
    end = hit.end;
  }
  chunks.push(text.slice(end));
  if (!chunks.some(part => /\p{L}/u.test(part))) return null;
  // Conceal repeated occurrences too, but ask for only the first blank.
  return {prompt:chunks.join('______'), answer:tidyText(text.slice(hits[0].start,hits[0].end))};
}
