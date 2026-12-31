import {createKnownIndex} from './known-index.mjs';
import {records,studyStore} from './storage.mjs';
import {keyOf} from './core.mjs';
import {familyIndex,familyProgress} from './families.mjs';
import {el,button,memberList,relationTree,recap} from './family-ui.mjs';

const $ = id=>document.getElementById(id);
const list = $('family-list'), container = $('family-members'), pageSize = 30;
const search = $('family-search'), sort = $('family-sort'), scope = $('family-scope');
const changes = typeof BroadcastChannel==='function' ? new BroadcastChannel('pdf-vocab-sync') : null;
const known = createKnownIndex({current:{}},onState,status);
let index, state, progress, items, lookups, groups, filtered, selected, page = 0, tree = false;
let revision = 0, notification, selection = new Set(), missing = '';
let destination = readDestination();
const narrow = matchMedia('(max-width: 760px)');

function toast(message,error) {
  clearTimeout(notification);
  $('toast').textContent = message;
  $('toast').hidden = false;
  $('toast').classList.toggle('error',!!error);
  notification = setTimeout(()=>$('toast').hidden=true,3000);
}
function status(text) {
  const partial = state?.issues.length || state?.books.some(b=>b.warning || b.skipped?.length);
  $('family-loading').textContent = text || [partial?'部分书籍的统计不完整':'',
    index?.limited?'未加载完整索引，仅显示内置家族':''].filter(Boolean).join(' · ');
}
async function refresh() {
  const id = ++revision;
  try {
    const result = await Promise.all([familyIndex(),records.all(),studyStore.lookups()]);
    if (id!==revision) return;
    [index,items,lookups] = result;
    known.update(items);
  } catch { status('无法读取词库，请检查本地存储权限后刷新。'); }
}
async function updated() {
  changes?.postMessage('change');
  await refresh();
}
function onState(next) {
  const first = !state;
  state = next;
  progress = familyProgress(state,items,lookups);
  groups = index.groups.map(progress.describe);
  $('family-total').textContent = groups.length.toLocaleString()+' 组 · '+index.byWord.size.toLocaleString()+' 个词';
  if (first) route();
  else {
    selected = groups.find(g=>g.root===selected?.root);
    filter(true);
  }
}

function readDestination() {
  const [raw,mode] = location.hash.slice(1).split('?');
  tree = mode==='tree';
  if (/^card=\d+$/.test(raw)) return {card:Number(raw.slice(5))};
  if (/^group=[sf]\d+$/.test(raw)) return {group:raw.slice(6)};
  // Remove legacy #word links before waiting on the dictionary or storage.
  if (location.hash) history.replaceState(null,'',location.pathname);
  try { return {word:decodeURIComponent(raw)}; } catch { return {}; }
}
function route() {
  if (!state) return;
  const {card,group,word} = destination;
  const term = card!=null ? items.find(item=>item.id===card)?.word : word;
  const id = group || (term && index.find(term,state.root)?.id);
  selected = groups.find(g=>g.id===id);
  missing = '';
  if (!selected) {
    if (term) missing = '暂未收录「'+term+'」的家族，可在列表中搜索其他词。';
    else if (card!=null) missing = '本机找不到这条生词，可能已被移除。';
    else if (group) missing = '当前家族索引没有这组词，请在列表中重新搜索。';
  }
  if (word) {
    destination = {};
    updateAddress();
  }
  selection = new Set();
  search.value = '';
  scope.value = 'all';
  document.body.classList.toggle('with-detail',!!selected || !!missing);
  filter(true);
}

function score(g) {
  switch (sort.value) {
    case 'low': return g.rate;
    case 'high': return -g.rate;
    case 'size': return -g.members.length;
    case 'hits': return -g.hits;
    case 'az': return 0;
    default: return g.learning ? -4 : g.mastered ? -3 : g.inferred ? -2 : g.hits ? -1 : g.root==='help' ? -0.5 : 0;
  }
}
function filter(keep=false) {
  if (!state) return;
  const query = keyOf(search.value);
  const match = index.find(query,state.root);
  filtered = groups.filter(g=>{
    if (scope.value==='own' && !g.learning && !g.mastered && !g.inferred && !g.hits) return false;
    if (scope.value==='basis' && !(g.fresh && (g.mastered || g.inferred))) return false;
    if (scope.value==='finished' && g.rate!==100) return false;
    return !query || match?.root===g.root || g.members.some(m=>m.word.includes(query)||m.gloss.includes(query));
  });
  filtered.sort((a,b)=>Number(match?.root===b.root)-Number(match?.root===a.root) ||
    score(a)-score(b) || a.root.localeCompare(b.root,'en'));
  if (!keep) {
    missing = '';
    choose(filtered[0],false);
  }
  if (keep && !missing && !filtered.includes(selected)) choose(filtered[0],false);
  page = Math.max(0,Math.floor(filtered.indexOf(selected)/pageSize));
  drawList();
  drawSelected();
}
function drawList() {
  const offset = page*pageSize;
  list.replaceChildren();
  for (const group of filtered.slice(offset,offset+pageSize)) {
    const row = button('',()=>choose(group,true),'family-option');
    row.dataset.root = group.root;
    row.setAttribute('aria-pressed',String(selected===group));
    const heading = el('strong','',group.root);
    const query = keyOf(search.value);
    const hit = query && group.members.find(m=>m.word.includes(query)||m.gloss.includes(query));
    if (hit && hit.word!==group.root) heading.append(el('small','family-match',' · '+hit.word));
    row.append(heading,el('span','family-rate',group.rate+'%'));
    const text = el('span','family-small',group.members.length+' 词 · 已掌握 '+group.mastered+' · 学习中 '+group.learning+' · 未学 '+group.fresh);
    if (group.inferred) text.append(' · 推定 '+group.inferred);
    row.append(text,el('span','family-hits',group.hits+' 次'));
    const bar = el('progress');
    bar.max = group.members.length;
    bar.value = group.mastered;
    bar.setAttribute('aria-label','掌握率');
    row.append(bar);
    list.append(row);
  }
  if (!filtered.length) list.append(el('p','family-wait','没有匹配的家族，试试其他单词或范围。'));
  $('family-prev').disabled = !page;
  $('family-next').disabled = offset+pageSize>=filtered.length;
  $('family-range').textContent = filtered.length ? (offset+1)+'–'+Math.min(offset+pageSize,filtered.length)+' / '+filtered.length : '0 组';
  list.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
}
function updateAddress() {
  const fragment = selected ? '#group='+selected.id+(tree?'?tree':'') : '';
  history.replaceState(null,'',location.pathname+fragment);
}
function choose(group,show) {
  if (selected!==group) selection = new Set();
  selected = group;
  missing = '';
  updateAddress();
  if (!show) return;
  document.body.classList.add('with-detail');
  for (const row of list.querySelectorAll('button')) row.setAttribute('aria-pressed',String(row.dataset.root===group.root));
  drawSelected();
  container.scrollTop = 0;
  if (narrow.matches) $('family-back').focus();
}
function drawSelected() {
  const g = selected;
  $('family-empty').hidden = !!g;
  $('family-detail-content').hidden = !g;
  if (!g) {
    $('family-empty').textContent = missing || '没有符合条件的词汇家族。';
    return;
  }
  $('family-name').textContent = g.root;
  $('family-subtitle').textContent = g.members.length+' 个成员 · 阅读中出现 '+g.hits+' 次';
  $('family-stats').replaceChildren(...[
    ['掌握率',g.rate+'%'],['已掌握',g.mastered],['学习中',g.learning],['未学',g.fresh],['阅读推定',g.inferred]
  ].map(([label,value])=>{
    const stat = el('div');
    stat.append(el('strong','',value),el('span','',label));
    return stat;
  }));
  $('family-table').setAttribute('aria-pressed',String(!tree));
  $('family-graph').setAttribute('aria-pressed',String(tree));
  $('family-help').textContent = tree ? '沿分支查看前后缀与同族关系':'每个词单独收藏和复习';
  if (tree) relationTree(container,g,progress);
  else memberList(container,g,{state,progress,confirm:words=>known.setMany(words.map(w=>['word',w]),'manual'),
    updated,toast,selection});
}
$('family-prev').onclick = ()=>{ page--; list.scrollTop=0; drawList(); };
$('family-next').onclick = ()=>{ page++; list.scrollTop=0; drawList(); };
$('family-recap').onclick = ()=>recap(selected);
$('family-back').onclick = ()=>{
  document.body.classList.remove('with-detail');
  list.querySelector('[aria-pressed=true]')?.focus();
};
$('family-table').onclick = $('family-graph').onclick = event=>{
  tree = event.currentTarget.id==='family-graph';
  updateAddress();
  drawSelected();
  container.scrollTop = 0;
};
search.oninput = scope.onchange = sort.onchange = ()=>{ list.scrollTop = 0; filter(); };
window.addEventListener('hashchange',()=>{ destination = readDestination(); route(); });
changes?.addEventListener('message',refresh);
window.addEventListener('pageshow',event=>{ if (event.persisted) refresh(); });
document.addEventListener('visibilitychange',()=>{ if (!document.hidden) refresh(); });
refresh();
