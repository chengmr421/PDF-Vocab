// Common text and CSV routines, shared with the dictionary builder and tests.
export function tidyText(value) {
  return value.replace(/\u00ad/g, '').replace(/([a-z])-\s*\n\s*([a-z])/gi, '$1$2')
    .replace(/\s+/gu, ' ').trim();
}
export function keyOf(value) {
  return tidyText(value.normalize('NFKC')).toLowerCase()
    .replace(/[‘’]/g, "'").replace(/[‐‑‒–]/g, '-');
}
export function lookupKey(value) {
  const key = keyOf(value);
  const plain = key.replace(/^[“"(\[{]+|[.,;:!?…'”")\]}]+$/g, '').trim();
  // A pair of single quotes can surround a word selected in a PDF.
  return (key.startsWith("'") && key.lastIndexOf("'") > 0 ? plain.slice(1) : plain) || key;
}

// Build search text once per snapshot. Keep it out of saved records and CSV.
export function wordFilter(items) {
  const text = new Map(items.map(item => [item, keyOf([item.word,item.definition,...(item.tags||[])].join(' '))]));
  return (query, ordered = items) => query ? ordered.filter(item => text.get(item).includes(query)) : ordered;
}
// Require at least two English words. Contractions and hyphenated words
// count as one. Avoid translating URLs, email addresses and other scripts.
export function isEnglishSelection(value) {
  const text = value.normalize('NFKC').trim();
  if (!text || /https?:\/\/|www\.|@/i.test(text) || /[^\x00-\x7f\p{Script=Latin}\p{P}\p{S}\s]/u.test(text)) return false;
  const words = text.match(/\p{Script=Latin}+(?:['’‐‑-]\p{Script=Latin}+)*/gu);
  return !!words && words.length >= 2 && words.some(word => word.length >= 2) && /\s/.test(text);
}
export function shardOf(word) {
  let hash = 0;
  for (let i = 0; i < word.length; i++) hash = (hash * 31 + word.charCodeAt(i)) | 0;
  return (hash & 127).toString(16).padStart(2, '0');
}

// Parse records, including quoted newlines, without splitting the input into lines.
export function* parseCsv(source) {
  let row = [], cell = '', quoted = false, closed = false;
  let n = 1;
  const invalid = () => new Error('CSV 第 ' + n + ' 条记录的引号格式不正确。');
  for (let i = source.charCodeAt(0) === 0xfeff ? 1 : 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (source[i + 1] === '"') { cell += '"'; i++; }
      else { quoted = false; closed = true; }
      continue;
    }
    if (ch === ',' || ch === '\r' || ch === '\n') {
      row.push(cell);
      cell = ''; closed = false;
      if (ch !== ',') {
        if (ch === '\r' && source[i + 1] === '\n') i++;
        yield row;
        row = []; n++;
      }
    } else if (closed) {
      if (!/[ \t]/.test(ch)) throw invalid();
    } else if (ch === '"') {
      if (cell.length) throw invalid();
      quoted = true;
    } else cell += ch;
  }
  if (quoted) throw invalid();
  if (cell.length || row.length || closed) yield [...row, cell];
}

export function dictionaryRows(text) {
  const entries = new Map();
  const optional = ['uk','us','pos','example','translation','forms','synonyms','antonyms'];
  const split = value => value.split(/[;；,，|]/).map(x=>x.trim()).filter(Boolean);
  let n = 0, header;
  for (const row of parseCsv(text)) {
    n++;
    if (row.length === 1 && !row[0].trim()) continue;
    if (!header) {
      header = row.map(x => x.trim().toLowerCase());
      if (header[0] !== 'word' || header[1] !== 'definition' ||
          header.slice(2).some(k => !optional.includes(k)) || new Set(header).size !== header.length) {
        throw new Error('CSV 前两列应为 word,definition，其他列请参照模板。');
      }
      continue;
    }
    const word = keyOf(row[0]);
    const meaning = row[1]?.trim();
    if (row.length !== header.length || !word || !meaning) {
      throw new Error('CSV 第 ' + n + ' 条记录的列数不符，或单词和释义有空缺。');
    }
    const entry = entries.get(word) || {word, definitions: []};
    if (header.length === 2) {
      if (!entry.definitions.includes(meaning)) entry.definitions.push(meaning);
      entries.set(word,entry);
      continue;
    }
    const fields = Object.fromEntries(header.map((h,i) => [h, row[i].trim()]));
    const parts = split(fields.pos || '');
    const duplicate = entry.definitions.some((value,i) => value === meaning &&
      (entry.definitionParts?.[i] || entry.detail?.pos || []).join('|') === parts.join('|'));
    if (!duplicate) {
      if (header.includes('pos') && entry.definitions.length) {
        entry.definitionParts ||= [entry.detail.pos || []];
        entry.definitionParts.push(parts);
      }
      entry.definitions.push(meaning);
    }
    if (!!fields.example !== !!fields.translation) throw new Error('CSV 第 ' + n + ' 条记录的例句和译文需成对填写。');
    const detail = entry.detail ||= {};
    for (const k of ['uk','us','forms']) if (fields[k]) detail[k] = fields[k];
    if (parts.length) detail.pos = [...new Set([...(detail.pos || []), ...parts])];
    if (fields.synonyms) detail.syn = split(fields.synonyms);
    if (fields.antonyms) detail.ant = split(fields.antonyms);
    if (fields.example) (detail.examples ||= []).push([fields.example,fields.translation]);
    entries.set(word,entry);
  }
  if (!entries.size) throw new Error('文件里没有可以导入的词条。');
  return [...entries.values()];
}

export function recordsCsv(records, wordsOnly = false) {
  function quote(raw) {
    let value = String(raw ?? '');
    // A quoted cell can still be a formula when opened by a spreadsheet.
    if (/^\s*[=+@-]/.test(value)) value = "'" + value;
    return '"' + value.replace(/"/g, '""') + '"';
  }
  const rows = [wordsOnly ? ['单词或短语'] : ['单词或短语', '释义', '原句', 'PDF 文件名', '页码']];
  for (const r of records) rows.push(wordsOnly ? [r.word] : [r.word, r.definition, r.sentence, r.filename, r.page]);
  return '\ufeff' + rows.map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
}

export function sentenceBounds(text, start, end) {
  // Limit segmentation work on large pages. Never cross a paragraph or title boundary.
  const before = text.slice(Math.max(0, start - 1600), start).split('\n\n').at(-1);
  const after = text.slice(end, end + 1600).split('\n\n')[0];
  const part = text.slice(start, end);
  const context = before + part + after;
  const offset = before.length;
  const right = offset + part.length;
  const sentences = new Intl.Segmenter('en', {granularity: 'sentence'}).segment(context.replace(/\n/g, ' '));
  const first = sentences.containing(offset);
  const last = sentences.containing(Math.max(offset, right - 1));
  if (first && last) {
    const base = start - offset;
    start = base + first.index;
    end = base + last.index + last.segment.length;
  }
  while (start < end && /\s/.test(text[start])) ++start;
  while (end > start && /\s/.test(text[end - 1])) --end;
  return {start,end};
}
export function sentenceAt(text, start, end) {
  const bounds = sentenceBounds(text,start,end);
  return tidyText(text.slice(bounds.start,bounds.end));
}
