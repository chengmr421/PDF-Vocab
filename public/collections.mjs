import {studyStore,records,lookup} from './storage.mjs';
import {keyOf} from './core.mjs';
import {dictionarySenses,formatSense} from './open-dictionary.mjs';
import {termKey} from './learning.mjs';
import {lookupRows,parseTags,stateLabel} from './study-tools.mjs';

export function el(tag,text,cls) {
  const node=document.createElement(tag);
  if(text!=null) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
export function action(title,fn,cls='text-btn') {
  const b=el('button',title,cls);
  b.type='button';
  b.onclick=fn;
  return b;
}
function select(entries) {
  const menu=el('select');
  for(const [k,label] of entries) menu.add(new Option(label,k));
  return menu;
}
function collection(id,title) {
  const dialog=el('dialog',null,'sheet collection');
  dialog.id=id;
  dialog.setAttribute('aria-label',title);
  const header=el('header',null,'sheet-heading'), tools=el('div',null,'collection-tools');
  header.append(el('h2',title),action('关闭',()=>dialog.close()));
  const query=el('input'), note=el('p','','collection-note'), result=el('div',null,'collection-list');
  query.type='search';
  query.placeholder='搜索单词';
  query.setAttribute('aria-label',title+'搜索');
  note.setAttribute('role','status');
  const all=el('input'), label=el('label'), pager=el('div',null,'collection-pager');
  all.type='checkbox';
  label.append(all,' 全选筛选结果');
  const count=el('span'), back=action('上一页',()=>{page--; draw();}), forward=action('下一页',()=>{page++; draw();});
  pager.append(label,count,back,forward);
  const footer=el('div',null,'collection-actions');
  tools.append(query);
  dialog.append(header,tools,note,result,pager,footer);
  document.body.append(dialog);
  let page=0,rows=[],matching=[],busy=false;
  const checked=new Set();
  const ui={dialog,tools,query,note,footer,checked,draw,reset,submit,
    onSelect:()=>{},open(){query.value=''; if(!dialog.open)dialog.showModal();},
    load(list){rows=list;reset();},
    get selected(){return matching.filter(r=>checked.has(r));}};
  function reset(){checked.clear(); page=0;draw();}
  function update(){
    all.checked=!!matching.length && matching.length===checked.size;
    all.indeterminate=!!checked.size && !all.checked;
    all.disabled=!matching.length;
    count.textContent='已选 '+checked.size+' / '+matching.length+' · '+(page+1)+' / '+Math.max(1,Math.ceil(matching.length/30))+' 页';
    back.disabled=!page;
    forward.disabled=(page+1)*30>=matching.length;
    ui.onSelect(checked.size);
  }
  function draw(){
    matching=ui.filter(rows,keyOf(query.value));
    result.replaceChildren();
    result.scrollTop=0;
    for(const row of matching.slice(page*30,page*30+30)){
      const cell=el('div',null,'collection-row'), box=el('input');
      box.type='checkbox';
      box.checked=checked.has(row);
      box.setAttribute('aria-label','选择 '+(row.word||row.card.word));
      box.onchange=()=>{box.checked ? checked.add(row) : checked.delete(row);update();};
      cell.append(box);
      ui.row(row,cell);
      result.append(cell);
    }
    if(!matching.length) result.append(el('p','没有符合条件的记录','collection-note'));
    update();
  }
  query.oninput=reset;
  all.onchange=()=>{checked.clear();if(all.checked)for(const r of matching)checked.add(r);draw();};
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  async function submit(fn){
    if(busy)return;
    busy=true;
    for(const part of [tools,header,result,pager,footer])part.inert=true;
    try{await fn();}
    catch(e){note.textContent=e.message+' 请重新打开后核对。';}
    finally{busy=false;for(const part of [tools,header,result,pager,footer])part.inert=false;}
  }
  return ui;
}
export function historyPanel({known,updated,items,follow,manual,reader}) {
  const ui=collection('lookup-history','查词历史与漏词');
  const filter=select([['all','全部查词'],['miss','查过未收藏'],['books','查过至少两本书'],['again','已复习掌握且反复查'],['week','近 7 天排行'],['hidden','已忽略']]);
  filter.setAttribute('aria-label','查词范围');
  const order=select([['latest','最近查询'],['count','查词次数'],['books','书籍数量']]);
  order.setAttribute('aria-label','查词排序');
  ui.tools.append(filter,order);
  let hidden,root,documents;
  const add=action('加入生词本',()=>apply('add'),'primary'),confirm=action('确认掌握',()=>apply('known'),'secondary');
  const ignore=action('忽略',()=>apply('hide'),'secondary');
  ui.footer.append(ignore,confirm,add);
  ui.onSelect=n=>{for (const b of [ignore,confirm,add]) b.disabled=!n;};
  filter.onchange=()=>{
    order.disabled=filter.value==='week';
    ignore.textContent=filter.value==='hidden'?'恢复显示':'忽略';
    ui.reset();
  };
  order.onchange=ui.reset;
  ui.filter=(rows,q)=>{
    const type=filter.value, field=type==='week'?'recent':order.value;
    const val=r=>field==='books'?r.books.size:field==='latest'?r.last:r[field];
    return rows.filter(r=>hidden.has(r.word)===(type==='hidden') && r.word.includes(q) &&
      (type==='miss'?!r.cards.length:type==='books'?r.books.size>=2:type==='again'?r.mastered&&r.count>=3&&(!r.last||r.last>Math.max(...r.cards.map(x=>x.review?.last||0))):
      type==='week'?r.recent>0:true)).sort((a,b)=>val(b)-val(a)||b.count-a.count);
  };
  async function recover(rows) {
    const {recoverLookups}=await import('./known-index.mjs');
    return recoverLookups(rows,reader,known.state);
  }
  ui.row=(r,cell)=>{
    const data=el('div'),word=action(r.word,()=>ui.submit(async()=>{
      const records=await recover([r]);
      ui.dialog.close();manual({word:r.word,...records.get(r),fromHistory:true});
    }),'collection-word');
    const meta=el('small',r.label+' · '+r.books.size+' 本书 · '+(r.last ? new Date(r.last).toLocaleString('zh-CN',{hour12:false}) : '旧记录，无日期'));
    data.append(word,meta);
    const places=r.places.filter(x=>x.book);
    if (places.length) {
      const list=el('details');
      list.append(el('summary','查看 '+places.length+' 处来源'));
      list.ontoggle=()=>{
        if(!list.open||list.children.length>1)return;
        for (const p of places) {
          const filename=documents.get(p.book)?.filename || '已移除的文档';
          list.append(action(filename+' · 第 '+p.page+' 页 · '+p.count+' 次',()=>{
            ui.submit(async()=>{
              const x={...r,places:[p]},records=await recover([x]);
              ui.dialog.close();
              follow({word:p.term,bookId:p.book,filename,page:p.page,...records.get(x)});
            });
          }));
        }
      };
      data.append(list);
    }
    cell.append(data,el('strong',filter.value==='week'?r.recent+' 次 / 7 天':r.count+' 次'));
  };
  async function load(message=''){
    const state=known.state;
    if(!state) throw Error('正在读取词库，请稍后再试。');
    const [lookups,ignoreList]=await Promise.all([studyStore.lookups(),studyStore.ignored()]);
    hidden=new Set(ignoreList);
    root=state.root; documents=state.documents;
    ui.load(lookupRows(lookups,items(),root,state.library));
    ui.note.textContent=message||'点击单词核对释义。旧记录计入累计次数，近 7 天仅统计升级后的查询。反复查指累计至少 3 次，有日期时还要求掌握后查过。';
  }
  function apply(kind){
    const rows=ui.selected;
    ui.submit(async()=>{
      let message='';
      if(kind==='hide') {
        await studyStore.ignore(rows.map(r=>r.word),filter.value!=='hidden');
        message='已更新 '+rows.length+' 个词的显示设置。';
      } else if(kind==='known'){
        const words=rows.filter(r=>!r.cards.length&&/^[a-z]+(?:['-][a-z]+)*$/.test(r.word)).map(r=>r.word);
        if(words.length)await known.confirm(words);
        message='已确认 '+words.length+' 个单词，跳过 '+(rows.length-words.length)+' 条短语或已有复习卡的词。';
      } else {
        ui.note.textContent='正在提取本机原句与释义…';
        const examples=await recover(rows.filter(r=>!r.cards.length));
        const entries=[],missing=[];
        for(const row of rows) {
          if(row.cards.length)continue;
          const {word}=row;
          const senses=dictionarySenses(await lookup(word));
          const sense=senses.find(s=>s.gloss&&s.part!=='name')||senses.find(s=>s.gloss);
          const definition=sense&&formatSense(sense);
          if(!definition){missing.push(word); continue;}
          entries.push({word,definition,...examples.get(row)});
        }
        const added=await records.addUnseen(entries,all=>new Set(all.map(x=>termKey(x.word,root))));
        message='按词典首个普通义项收藏 '+added.length+' 条，跳过已有 '+(rows.length-added.length-missing.length)+' 条。'+
          (missing.length?'请点词手动补释义（'+missing.slice(0,6).join('、')+'）。':'');
      }
      await updated();
      await load(message);
    });
  }
  return ()=>{ui.open();ui.submit(()=>load());};
}

export function managePanel(source,refresh) {
  const ui=collection('manage-words','批量编辑与回收站');
  const mode=select([['live','当前列表'],['bin','回收站']]), tag=select([]);
  mode.setAttribute('aria-label','管理范围');tag.setAttribute('aria-label','按标签筛选');
  ui.tools.append(mode,tag);
  ui.query.placeholder='单词、释义或标签';
  const tags=el('input'), operation=select([['add','添加标签'],['remove','移除标签'],['set','替换标签'],['chapter','修改章节'],['meaning','修改释义']]);
  tags.placeholder='多个标签用逗号分隔';
  tags.setAttribute('aria-label','批量修改内容');
  operation.setAttribute('aria-label','编辑方式');
  operation.onchange=()=>{tags.value=''; tags.placeholder=operation.value==='chapter'?'新章节名':operation.value==='meaning'?'统一的新释义':'多个标签用逗号分隔';};
  const apply=action('应用',()=>submit('edit'),'primary'),trash=action('移入回收站',()=>submit('trash'),'secondary danger');
  const restore=action('恢复',()=>submit('restore'),'primary'),purge=action('永久删除',()=>submit('purge'),'secondary danger');
  ui.footer.append(operation,tags,apply,trash,restore,purge);
  const archived=()=>mode.value==='bin';
  const card=r=>r.card || r;
  ui.filter=(rows,q)=>rows.filter(r=>{
    const item=card(r);
    return (!tag.value||item.tags?.includes(tag.value))&&keyOf([item.word,item.definition,...(item.tags||[])].join(' ')).includes(q);
  });
  ui.row=(r,cell)=>{
    const item=card(r),data=el('div');
    data.append(el('b',item.word),el('small',item.definition),el('small',[item.chapter,...(item.tags||[]).map(t=>'#'+t)].filter(Boolean).join(' · ')));
    cell.append(data,el('small',r.card?new Date(r.at).toLocaleDateString():stateLabel(item)));
  };
  ui.onSelect=n=>{for(const btn of [apply,trash,restore,purge])btn.disabled=!n;};
  tag.onchange=ui.reset;
  async function load(message){
    const bin=archived(),rows=bin?(await records.trash()).sort((a,b)=>b.at-a.at):source();
    for(const b of [operation,tags,apply,trash])b.hidden=bin;
    restore.hidden=purge.hidden=!bin;
    tag.replaceChildren(new Option('全部标签',''));
    for(const t of new Set(rows.flatMap(r=>card(r).tags||[])))tag.add(new Option(t,t));
    ui.note.textContent=message||(bin?'恢复时会一并还原原句、复习进度和历史。永久删除无法撤销。':'沿用全部生词页的筛选。只修改勾选的条目。');
    ui.load(rows);
  }
  function submit(action){
    const rows=ui.selected,op=operation.value,value=tags.value.trim(),list=parseTags(value);
    if(!rows.length)return;
    if(action==='edit'&&!value&&op!=='set'){ui.note.textContent='请先填写新的内容。';return;}
    const label={trash:'移入回收站',purge:'永久删除（无法撤销）',restore:'恢复',edit:operation.selectedOptions[0].textContent}[action];
    if(!window.confirm('确定对所选 '+rows.length+' 条生词执行「'+label+'」吗？'+(op==='set'&&!value&&action==='edit'?'将清空标签。':'')))return;
    ui.submit(async()=>{
      const edits=rows.map(x=>op==='meaning'?{definition:value}:op==='chapter'?{chapter:value}:
        {tags:op==='set'?list:op==='remove'?(x.tags||[]).filter(t=>!list.includes(t)):[...new Set([...(x.tags||[]),...list])]});
      await records.batch(rows,action,edits);
      await refresh();
      tags.value='';
      await load('已处理 '+rows.length+' 条。');
    });
  }
  mode.onchange=()=>ui.submit(()=>load());
  return ()=>{ui.open();mode.value='live';tags.value='';ui.submit(()=>load());};
}
