import {keyOf} from './core.mjs';
import {examplePool,termKey,contextGroups,pickExample} from './learning.mjs';
import {scanPreview,savedWords} from './preview.mjs';
import {wordRoots} from './known-words.mjs';
import {wordForms,cloze} from './word-matches.mjs';
import {sourceLabel} from './source-filter.mjs';

export async function collectContexts(items,active,progress) {
  const {visitDocuments} = await import('./known-index.mjs');
  const forms = await wordForms(), root = wordRoots(forms);
  const saved = savedWords(items,root);
  const examples = examplePool();
  const skipped = await visitDocuments(active,progress,async (book,read,report) => {
    const range = {start:{page:1,at:0},end:{page:book.total+1,at:0}};
    await scanPreview({book,range,read,root,saved,active,progress:report,examples,onlySaved:true});
  });
  // Saved contexts remain usable when files have moved or need a password.
  for (const item of items) {
    const word = termKey(item.word,root);
    for(const row of item.examples||[]){
      if(saved.has(word)&&examples.wants(word,row.bookId||row.filename,row.chapter))examples.add({...row,word});
    }
    if (item.sentence && saved.has(word) && examples.wants(word,item.bookId || item.filename,item.chapter)) {
      examples.add({...item,word});
    }
  }
  return {rows:examples.rows,root,skipped};
}

export async function receiveChapter() {
  if (!window.opener || window.opener.closed) throw Error('阅读页已关闭。');
  const rows = await new Promise((resolve,reject) => {
    const done = () => {
      window.removeEventListener('message',receive);
      clearTimeout(timer);
    };
    function receive(event) {
      if (event.origin !== location.origin || event.source !== window.opener ||
          event.data?.type !== 'chapter-examples') return;
      done();
      resolve(event.data.examples);
    }
    const timer = setTimeout(() => { done(); reject(Error('请从章节预习重新打开。')); },8000);
    window.addEventListener('message',receive);
    window.opener.postMessage('chapter-ready',location.origin);
  });
  return {rows,root:wordRoots(await wordForms()),skipped:[],chapter:true};
}

export function prepareContexts(data,items,sources,previous) {
  const saved = savedWords(items,data.root);
  const groups = contextGroups(sources.filter(data.rows),saved);
  const all = contextGroups(data.rows,saved);
  const choices = new Map();
  for (const [id,group] of groups) {
    const example = pickExample(group,previous.get(id));
    choices.set(id,{...all.get(id),example});
  }
  return choices;
}

export function contextBlank(item,example,forms) {
  // The scanner already resolved this particular surface to its headword.
  return cloze({...item,sentence:example.sentence,surface:example.surface || example.word},forms);
}

export function compareExamples(box,group) {
  const list = box.querySelector('div');
  list.replaceChildren();
  const seen = new Set([keyOf(group.example.sentence)]);
  const append = (row,definition) => {
    const text = keyOf(row.sentence || '');
    if (!definition && (!text || seen.has(text))) return;
    const p = document.createElement('p'), small = document.createElement('small');
    small.textContent = sourceLabel(row) || '手动收藏';
    p.append(small);
    if (definition) {
      const line = document.createElement('strong');
      line.textContent = definition;
      p.append(line);
    }
    if (!seen.has(text) && text) p.append(row.sentence);
    list.append(p);
    seen.add(text);
  };
  const definitions = new Set([group.cards[0].definition]);
  for (const card of group.cards) {
    append(card,definitions.has(card.definition) ? '' : card.definition);
    definitions.add(card.definition);
  }
  // Show one example per other book first, before filling with more contexts.
  const books = new Set([group.example.bookId]);
  for (const row of group.examples) {
    if (books.has(row.bookId) || seen.has(keyOf(row.sentence))) continue;
    append(row);
    books.add(row.bookId);
    if (books.size >= 6) break;
  }
  for (const row of group.examples) {
    if (seen.size >= 7) break;
    append(row);
  }
  box.hidden = !list.childElementCount;
}
