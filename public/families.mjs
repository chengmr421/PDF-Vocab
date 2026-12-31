import {seedRows} from './family-seed.mjs';
import {spelling} from './known-words.mjs';
import {savedWords,wordStatus} from './preview.mjs';
import {readingMetrics} from './learning.mjs';

export function indexFamilies(rows,limited = false) {
  const members = new Map(), groups = [], byWord = new Map();
  for (const [word,parent,pos,gloss,formation] of rows) {
    if (members.has(word) || !word || !gloss) throw Error('词汇家族数据异常');
    members.set(word,{word,parent,pos,gloss,formation,children:[]});
  }
  for (const member of members.values()) {
    if (member.parent) members.get(member.parent).children.push(member);
    // Use the catalog order, never the user's search text or progress order.
    // The built-in and downloaded catalogs have different numbering.
    else groups.push({id:(limited?'s':'f')+(groups.length+1),root:member.word,tree:member,members:[]});
  }
  function visit(group,member) {
    byWord.set(member.word,group);
    group.members.push(member);
    for (const child of member.children) visit(group,child);
  }
  for (const group of groups) visit(group,group.tree);
  if (!groups.length || byWord.size !== members.size) throw Error('家族关系不完整');
  return {groups,byWord,limited,find(term,root = word=>word) {
    const word = spelling(term);
    return byWord.get(word) || byWord.get(root(word));
  }};
}

let loading;
export function familyIndex() {
  return loading ||= fetch('./dictionary/open/families.json.gz').then(async response=>{
    if (!response.ok) throw Error('缺少索引');
    const data = await response.json();
    if (data.version !== 1) throw Error('索引版本不匹配');
    return indexFamilies(data.rows);
  }).catch(()=>indexFamilies(seedRows(),true));
}

export function relatedBasis(index,word,library) {
  const group = index.byWord.get(word);
  if (!group) return;
  const parent = group.members.find(m=>m.word===word).parent;
  let best;
  for (const member of group.members) {
    if (member.word === word) continue;
    const source = library.words.get(member.word)?.source;
    if (!source || source === 'exclude') continue;
    const direct = member.parent === word || parent === member.word;
    const rank = (source === 'reading' ? 0 : 2) + Number(direct);
    if (!best || rank > best.rank) best = {groupId:group.id,word:member.word,inferred:source === 'reading',rank};
  }
  return best;
}

export const labels = {mastered:'已掌握',inferred:'阅读推定',learning:'学习中',difficult:'需巩固',fresh:'未学'};

export function familyProgress(state,items,lookups) {
  const {root,library,documents,books} = state;
  const saved = savedWords(items,root);
  const chapters = new Map(books.map(b=>[b.id,b.chapters]));
  const metrics = readingMetrics({chapters,root},lookups);
  function describe(group) {
    const counts = {mastered:0,inferred:0,learning:0,fresh:0,hits:0};
    const members = group.members.map(member=>{
      const {word} = member;
      const entries = saved.get(word);
      const metric = metrics.get(word);
      const known = library.words.get(word);
      const status = wordStatus(entries,known);
      const hits = metric?.hits || 0;
      counts.hits += hits;
      counts[status==='difficult'?'learning':status]++;
      return {...member,status,hits,entries,metric,source:known?.source};
    });
    // A reading inference is shown separately until explicitly confirmed.
    const rate = Math.round(counts.mastered * 100 / members.length);
    return {...group,...counts,rate,members};
  }
  function sources(member) {
    const list = new Map();
    for (const [id,n] of member.metric?.books || []) {
      const title = documents.get(id)?.filename || '历史文档';
      list.set(id,{title,n,pages:new Set()});
    }
    for (const entry of member.entries || []) {
      if (!entry.filename) continue;
      const id = entry.bookId || entry.filename;
      if (!list.has(id)) list.set(id,{title:entry.filename,n:0,pages:new Set()});
      if (entry.page) list.get(id).pages.add(entry.page);
    }
    return [...list.values()];
  }
  return {describe,sources,saved};
}
