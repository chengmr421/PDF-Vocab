import {el,action} from './collections.mjs';
import {keyOf} from './core.mjs';
import {contexts,stateLabel} from './study-tools.mjs';
import {sourceLabel} from './source-filter.mjs';

function exampleLine(row,link) {
  const line=el('div',null,'sense-example');
  if(row.sentence) line.append(el('p',row.sentence));
  if(row.bookId||row.filename) line.append(link(row));
  return line;
}
export function priorSenses(box,items,session,word,edit,follow) {
  const matches=items.filter(r=>keyOf(r.word)===keyOf(word));
  box.replaceChildren();
  box.hidden=!matches.length;
  const editing=session.kind==='edit';
  if(box.hidden)return;
  const panel=el('details'), total=matches.reduce((n,item)=>n+1+(item.examples?.length||0),0);
  const summary=el('summary','已收藏 '+total+' 次 · '+matches.length+' 张卡 · '+stateLabel(matches[0]));
  panel.append(summary);
  panel.open=!editing&&matches.length<=2;
  const target=el('select');
  target.setAttribute('aria-label','本次收藏方式');
  target.add(new Option('新增义项，独立复习','sense'));
  target.add(new Option('单独建卡，不归入义项组','separate'));
  for(const [i,r] of matches.entries()) {
    const block=el('div',null,'sense-entry');
    const line=el('b',(r.standalone?'独立卡':'义项 '+(i+1))+' · '+stateLabel(r)+' · '+r.definition);
    block.append(line);
    for(const row of [r,...(r.examples||[])]) {
      const line=exampleLine(row,x=>action(sourceLabel(x),()=>follow({...x,word:r.word})));
      if(editing&&r.id===session.record.id&&row!==r) {
        const index=r.examples.indexOf(row);
        session.dropExamples??=new Set();
        const drop=action('移除此例句',()=>{
          const removed=session.dropExamples.has(index);
          if(removed)session.dropExamples.delete(index);
          else session.dropExamples.add(index);
          indicate();
        });
        function indicate(){
          const selected=session.dropExamples.has(index);
          drop.textContent=selected?'撤销移除（保存后生效）':'移除此例句';
          line.classList.toggle('dropping',selected);
        }
        indicate();
        line.append(drop);
      }
      block.append(line);
    }
    if(editing&&session.record.id!==r.id)block.append(action('编辑这张卡',()=>edit(r)));
    panel.append(block);
    target.add(new Option('追加原句至 '+(i+1)+' · '+r.definition.slice(0,45),String(r.id)));
  }
  box.append(panel);
  if(editing)return;
  const note=el('small');
  target.onchange=()=>{
    session.appendTo=matches.find(r=>String(r.id)===target.value);
    session.standalone=target.value==='separate';
    document.getElementById('definition').required=!session.appendTo;
    note.textContent=session.appendTo?'只追加原句和来源，保留原释义和复习进度。':'';
    document.querySelector('#save span').textContent=session.appendTo?'追加原句':session.standalone?'单独建卡':'新增义项';
  };
  box.append(target,note);
}
export function senseGroup(box,item,items,show,link) {
  const related=items.filter(r=>keyOf(r.word)===keyOf(item.word)&&(!r.standalone||r.id===item.id));
  box.hidden=(!item.examples?.length&&(item.standalone||related.length<2))&&!item.tags?.length;
  box.replaceChildren();
  if(box.hidden)return;
  if(item.tags?.length)box.append(el('small',item.tags.map(t=>'#'+t).join(' · ')));
  if(!item.standalone)box.append(el('strong','同词义项 · '+related.length+' 张卡'));
  for(const r of item.standalone?[item]:related) {
    const block=el('div',null,'sense-entry');
    const label=stateLabel(r)+' · '+r.definition+'（'+contexts(r).length+' 例）';
    block.append(r.id===item.id?el('b',label):action(label,()=>show(r)));
    if(r.id===item.id)for(const [index,row] of (r.examples||[]).entries()) {
      block.append(exampleLine(row,x=>link({...x,id:r.id,exampleIndex:index})));
    }
    box.append(block);
  }
}
