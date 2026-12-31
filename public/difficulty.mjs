import {wordTokens} from './known-words.mjs';
import {previewRanges,wordStatus} from './preview.mjs';

function scope(range) {
  return {range,words:new Map(),englishPages:0,lastPage:0};
}

// Tokens arrive in reading order. A last-page marker counts a head only once
// per page, even if it occurs in two subchapters on that page.
function count(group,word,page) {
  if (group.lastPage !== page) {
    group.englishPages++;
    group.lastPage = page;
  }
  let row = group.words.get(word);
  if (!row) {
    row = {count:0,pages:0,lastPage:0};
    group.words.set(word,row);
  }
  row.count++;
  if (row.lastPage !== page) {
    row.pages++;
    row.lastPage = page;
  }
}

// Read each page once. Keep only frequencies, not the text, source anchors or
// current mastery, so the panel can refresh after a vocabulary change.
export async function scanDifficulty({book,read,root,active,progress}) {
  const whole = scope(), chapters = previewRanges(book).map(scope);
  const stack = [whole], empty = [0];
  let next = 0;
  for (let page = 1; page <= book.total; page++) {
    if (!active()) return;
    progress(page,book.total);
    const text = await read(page);
    if (!active()) return;
    empty.push(empty[page-1] + Number(!text.trim()));
    for (const token of wordTokens(text)) {
      // A heading opens its parent(s) too. Like wordTokens(from,until), put
      // a word straddling a chapter boundary in the section containing its end.
      while (next < chapters.length) {
        const group = chapters[next];
        const {start,depth} = group.range;
        if (start.page > page || (start.page === page && start.at >= token.end)) break;
        stack.length = depth+1;
        stack.push(group);
        next++;
      }
      const word = root(token.word);
      for (const group of stack) count(group,word,page);
    }
    if (page % 8 === 0) await new Promise(resolve => setTimeout(resolve,0));
  }
  if (!active()) return;
  whole.pages = book.total;
  whole.emptyPages = empty[book.total];
  for (const group of chapters) {
    const {start,end} = group.range;
    const last = end.page - (end.at ? 0 : 1);
    group.pages = last - start.page + 1;
    group.emptyPages = empty[last] - empty[start.page-1];
  }
  return {whole,chapters};
}

function summarize({range,words,pages,englishPages,emptyPages},saved,library) {
  const stats = {tokens:0,heads:words.size,known:0,learning:0,fresh:0,
    knownTokens:0,learningTokens:0,freshTokens:0,inferredTokens:0,pages,englishPages,emptyPages};
  if (range) stats.range = range;
  const fresh = [];
  let pageHits = 0;
  for (const [word,row] of words) {
    const {count} = row;
    stats.tokens += count;
    const status = wordStatus(saved.get(word),library.words.get(word));
    if (status === 'learning' || status === 'difficult') {
      stats.learning++;
      stats.learningTokens += count;
    } else if (status === 'mastered' || status === 'inferred') {
      stats.known++;
      stats.knownTokens += count;
      if (status === 'inferred') stats.inferredTokens += count;
    } else {
      stats.fresh++;
      stats.freshTokens += count;
      pageHits += row.pages;
      fresh.push({word,count});
    }
  }
  stats.perPage = englishPages ? pageHits / englishPages : 0;
  // Map insertion order plus stable sort preserves first appearance for ties.
  stats.top = fresh.sort((a,b) => b.count-a.count).slice(0,50);
  return stats;
}

export function analyzeDifficulty(data,saved,library) {
  return {
    whole:summarize(data.whole,saved,library),
    chapters:data.chapters.map(group => summarize(group,saved,library))
  };
}
