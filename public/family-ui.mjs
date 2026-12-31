import {custom,lookup,records,studyStore} from './storage.mjs';
import {renderEntries} from './open-dictionary.mjs';
import {phonetics,renderPhonetics} from './phonetics.mjs';
import {savedWords} from './preview.mjs';
import {spelling} from './known-words.mjs';
import {familyIndex,familyProgress,labels} from './families.mjs';

export function el(tag,cls,text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
export function button(text,action,cls='text-btn') {
  const b = el('button',cls,text);
  b.type = 'button';
  b.onclick = action;
  return b;
}
export function familyLink(word,label) {
  const link = el('a','family-link',label);
  link.href = './families.html#' + encodeURIComponent(word);
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

function modal(title) {
  const dialog = el('dialog','sheet family-dialog');
  dialog.setAttribute('aria-label',title);
  const heading = el('div','sheet-heading');
  const close = button('×',()=>dialog.close(),'icon');
  close.setAttribute('aria-label','关闭');
  heading.append(el('h2','',title),close);
  const content = el('div','family-dialog-body');
  dialog.append(heading,content);
  document.body.append(dialog);
  dialog.onclose = ()=>dialog.remove();
  dialog.showModal();
  return {dialog,content};
}

async function details(member) {
  const {word,pos,gloss,entries} = member;
  const {dialog,content} = modal(word);
  const ipa = el('div','phonetics');
  content.append(ipa);
  for (const item of entries || []) content.append(el('p','family-saved','已收藏 · ' + item.definition));
  const wait = el('p','family-wait','正在查询本地词典…');
  content.append(wait);
  try {
    const result = await lookup(word,word);
    if (!dialog.open) return;
    renderPhonetics(ipa,phonetics(result,word));
    for (const choice of result.choices) content.append(el('p','family-meaning',choice.definition));
    if (result.entries?.length) renderEntries(content,result,word);
    if (result.entries?.length || result.choices.length) return wait.remove();
  } catch { /* The family index still has a short gloss. */ }
  wait.textContent = pos + '. ' + gloss + ' · 暂无更多本地释义';
}

export function recap(group) {
  const {dialog,content} = modal('家族速览 · ' + group.root);
  let i = 0;
  function show() {
    const member = group.members[i];
    const word = el('h3','',member.word);
    const definition = el('p','',member.pos + '. ' + member.gloss);
    definition.hidden = true;
    const reveal = button('显示释义',()=>{
      definition.hidden = false;
      reveal.hidden = true;
      next.focus();
    },'secondary');
    const previous = button('上一个',()=>{ i--; show(); });
    previous.disabled = i===0;
    const last = i===group.members.length-1;
    const next = button(last?'完成':'下一个',()=>{ if (last) dialog.close(); else { i++; show(); } },'primary');
    const nav = el('div','family-batch');
    nav.append(previous,el('small','',(i+1)+' / '+group.members.length),next);
    const face = el('div','family-face');
    face.append(word,reveal,definition);
    content.replaceChildren(face,nav,el('p','family-wait','仅回顾词义，不计入复习进度。'));
    reveal.focus();
  }
  show();
}

export function statusTag(member) {
  const tag = el('span','family-status ' + member.status,labels[member.status]);
  if (member.status==='mastered') tag.title = member.source==='manual'?'手动确认':'复习已掌握';
  return tag;
}

function history(member,progress) {
  const sources = progress.sources(member);
  if (!sources.length) return;
  const more = el('details','family-books');
  more.append(el('summary','',sources.length+' 本书'+(member.hits?' · 出现 '+member.hits+' 次':'')));
  for (const {title,n,pages} of sources) {
    const page = pages.size ? ' · 第 '+[...pages].join('、')+' 页' : '';
    more.append(el('p','',title+(n?' · '+n+' 次':'')+page));
  }
  return more;
}

export function memberList(box,group,{state,progress,confirm,updated,toast,current,selection}) {
  const rows = el('div','family-rows');
  const batch = el('div','family-batch');
  const all = el('input');
  all.type = 'checkbox';
  const label = el('label');
  label.append(all,' 全选未学');
  const count = el('small');
  const add = button('加入生词本',()=>save([...selection]),'primary');
  const mark = button('标为已掌握',()=>save([...selection],true),'text-btn');
  const checks = new Map();
  const fresh = [];
  function sync() {
    for (const [member,input] of checks) input.checked = selection.has(member.word);
    const checked = fresh.filter(m=>selection.has(m.word)).length;
    all.disabled = !fresh.length;
    all.checked = !!checked && checked===fresh.length;
    all.indeterminate = !!checked && checked!==fresh.length;
    add.disabled = mark.disabled = !selection.size;
    count.textContent = '已选 '+selection.size;
  }
  all.onchange = ()=>{
    for (const m of fresh) {
      if (all.checked) selection.add(m.word);
      else selection.delete(m.word);
    }
    sync();
  };
  async function save(words,manual=false) {
    if (!words.length || box.inert) return;
    box.inert = true;
    try {
      let message;
      if (manual) {
        await confirm(words);
        message = '已确认 '+words.length+' 个熟词';
      } else {
        const entries = await Promise.all(words.map(async word=>{
          const m = group.members.find(item=>item.word===word);
          const own = await custom.get(word);
          return {word,definition:own?.definitions?.[0] || m.pos+'. '+m.gloss,sentence:'',filename:'',page:''};
        }));
        const added = await records.addUnseen(entries,latest=>new Set(savedWords(latest,state.root).keys()));
        message = '已加入生词本 '+added.length+' 词'+(added.length<words.length?'，已跳过重复词':'');
      }
      for (const word of words) selection.delete(word);
      sync();
      if (!manual) await updated();
      toast(message);
    } catch {
      toast('未能更新词库，请检查本地存储权限和空间。',true);
    } finally { box.inert = false; }
  }
  batch.append(label,count,mark,add);
  for (const member of group.members) {
    const {word,pos,gloss,entries,status} = member;
    const row = el('div','family-row');
    row.dataset.word = word;
    const check = el('input');
    check.type = 'checkbox';
    check.setAttribute('aria-label','选择 '+word);
    const usable = !entries && word!==current && status!=='mastered';
    if (usable) {
      checks.set(member,check);
      if (status==='fresh') fresh.push(member);
      check.onchange = ()=>{
        if (check.checked) selection.add(word);
        else selection.delete(word);
        sync();
      };
    } else {
      check.disabled = true;
      selection.delete(word);
    }
    const body = el('div','family-term');
    const term = button(word,()=>details(member),'family-word');
    term.lang = 'en';
    term.title = '查看 '+word+' 的完整释义';
    body.append(term,el('div','family-gloss',pos+'. '+gloss));
    const books = history(member,progress);
    if (books) body.append(books);
    row.append(check,body,statusTag(member));
    if (word===current) row.append(el('small','family-current','当前词'));
    else if (usable) {
      const quick = button('＋ 收藏',()=>save([word]),'family-quick');
      quick.setAttribute('aria-label','收藏 '+word);
      row.append(quick);
    }
    rows.append(row);
  }
  sync();
  box.replaceChildren(rows);
  if (checks.size) box.append(batch);
}

export function relationTree(box,group,progress) {
  const members = new Map(group.members.map(m=>[m.word,m]));
  function branch(node) {
    const member = members.get(node.word);
    const item = el('li');
    const link = button('',()=>details(member),'family-node');
    if (member.parent) {
      const label = member.formation || '同族词';
      link.append(el('small','family-affix',label));
      link.title = member.parent+' → '+member.word+' · '+label;
    }
    link.append(el('strong','',member.word),el('span','family-gloss',member.pos+'. '+member.gloss),statusTag(member));
    item.append(link);
    const books = history(member,progress);
    if (books) item.append(books);
    if (node.children.length) {
      const children = el('ul');
      children.append(...node.children.map(branch));
      item.append(children);
    }
    return item;
  }
  const tree = el('ul','family-tree');
  tree.append(branch(group.tree));
  box.replaceChildren(tree);
}
export function createCardFamily({known,items,updated,toast}) {
  const panel = document.getElementById('card-family');
  const body = panel.querySelector('.family-card-body');
  const caption = panel.querySelector('summary');
  let term, ticket=0, selection;
  function setWord(value='') {
    ++ticket;
    term = spelling(value);
    panel.hidden = !term;
    panel.open = false;
    caption.textContent = '词汇家族';
    body.replaceChildren();
    selection = new Set();
  }
  async function sync() {
    if (!term || !panel.open) return;
    const id = ++ticket;
    if (!body.children.length) body.textContent = '正在读取本地词汇家族…';
    try {
      const [index,lookups] = await Promise.all([familyIndex(),studyStore.lookups()]);
      if (id!==ticket || !panel.open) return;
      const state = known.state;
      if (!state) {
        body.textContent = '掌握状态尚未就绪，请稍后重试。';
        return;
      }
      const match = index.find(term,state.root);
      const header = el('div','family-card-heading');
      header.append(el('span','',match ? match.root+' · '+match.members.length+' 词':'暂未收录这个词的家族'),
        familyLink(match?.root || '','查看全部家族 ↗'));
      if (!match) { body.replaceChildren(header); return; }
      const progress = familyProgress(state,items(),lookups);
      const group = progress.describe(match);
      const current = index.byWord.has(term)?term:state.root(term);
      caption.textContent = '词汇家族 · 已掌握 '+group.mastered+' / '+group.members.length;
      header.lastChild.textContent = '查看构词图 ↗';
      header.lastChild.href += '?tree';
      const box = el('div');
      memberList(box,group,{state,progress,confirm:known.confirm,updated,toast,current,selection});
      body.replaceChildren(header,box);
    } catch {
      if (id===ticket) body.textContent = '暂时无法读取家族，请重新展开。';
    }
  }
  panel.ontoggle = sync;
  return {setWord,sync};
}
