import {keyOf,tidyText} from './core.mjs';
import {wordForms} from './word-matches.mjs';
import {findMatches} from './pdf-text.mjs';
import {el,action} from './collections.mjs';

let reverse;
export async function searchTerms(term,include) {
  const query=keyOf(term);
  if(!include||!query)return [query];
  const index=await wordForms();
  if(!reverse) {
    reverse=new Map();
    for(const [head,words] of Object.entries(index))for(const w of words) {
      if(w.startsWith("'"))continue;
      if(!reverse.has(w))reverse.set(w,[]);
      reverse.get(w).push(head);
    }
  }
  const result=new Set([query]);
  for(const head of [query,...(reverse.get(query)||[])]) {
    result.add(head);
    if(Object.hasOwn(index,head))for(const w of index[head])if(!w.startsWith("'"))result.add(w);
  }
  return [...result];
}
export function matchesFor(text,terms,exact) {
  if(!text)return [];
  if(terms.length===1)return findMatches(text,terms[0],exact);
  const all=terms.flatMap(t=>findMatches(text,t,exact)).sort((a,b)=>a.start-b.start||b.end-a.end);
  const result=[];
  for(const hit of all)if(!result.length||hit.start>=result.at(-1).end)result.push(hit);
  return result;
}
export function bookSearch(reader,books) {
  const query=document.getElementById('pdf-query');
  const box=el('dialog',null,'sheet collection'),title=el('h2','跨书搜索'),header=el('div',null,'sheet-heading');
  box.setAttribute('aria-label','跨书搜索');
  box.id='shelf-hits';
  const note=el('p','','collection-note'),data=el('div',null,'collection-list'),footer=el('div',null,'collection-pager');
  const prev=action('上一页',()=>{page--;draw();}),next=action('下一页',()=>{page++;draw();});
  const count=el('span');
  let page=0,ticket=0,hits=[],found=0;
  const stop=action('停止搜索',()=>{ticket++;stop.hidden=true;note.textContent='已停止，保留当前结果。';});
  footer.append(count,prev,next);
  header.append(title,stop,action('关闭',()=>box.close()));
  box.append(header,note,data,footer);
  document.body.append(box);
  box.onclose=()=>{ticket++;hits=[];data.replaceChildren();};
  const size=40;
  function draw(keep=false){
    const top=keep?data.scrollTop:0;
    data.replaceChildren();
    for(const h of hits.slice(page*size,page*size+size)){
      const open=action('',()=>{box.close();books.follow(h.target);},'shelf-match');
      const title=el('small',h.target.filename+' · 第 '+h.target.page+' 页');
      open.append(title,h.before,el('mark',h.target.anchor.quote),h.after);
      data.append(open);
    }
    data.scrollTop=top;
    count.textContent=hits.length+' 处 · '+found+' 本 · 第 '+(page+1)+' 页';
    prev.disabled=!page;next.disabled=(page+1)*size>=hits.length;
  }
  document.getElementById('find-shelf').onclick=async()=>{
    const term=query.value.trim();
    if(!term){query.focus();return;}
    const token=++ticket,active=()=>box.open&&token===ticket;
    page=found=0;hits=[];draw();stop.hidden=false;
    const exact=document.getElementById('find-whole').checked;
    title.textContent='跨书搜索 · '+term;
    note.textContent='正在读取本机书籍…';
    box.showModal();
    try{
      const {visitDocuments}=await import('./known-index.mjs');
      const terms=await searchTerms(term,document.getElementById('find-forms').checked);
      const skipped=await visitDocuments(active,msg=>{if(active())note.textContent=msg;},async(book,read,report)=>{
        let matched=false;
        for(let i=1;i<=book.total&&active();i++){
          const text=await read(i);
          if(!active())return;
          const matches=matchesFor(text,terms,exact);
          if(matches.length&&!matched){matched=true;found++;}
          for(const h of matches){
            const quote=tidyText(text.slice(h.start,h.end));
            hits.push({before:text.slice(Math.max(0,h.start-54),h.start),after:text.slice(h.end,h.end+54),
              target:{bookId:book.id,filename:book.filename,word:quote,page:i,anchor:{...h,quote}}});
          }
          if(i%8===0||i===book.total){
            report(i,book.total);draw(true);
            await new Promise(resolve=>setTimeout(resolve,0));
          }
        }
      },reader);
      if(!active())return;
      draw(true);
      note.textContent=(hits.length?'点击结果打开原文。':'未找到匹配内容。')+
        (skipped.length?'跳过 '+skipped.length+' 本。'+skipped.slice(0,2).join('；'):'');
    }catch(e){if(active())note.textContent='读取失败。'+e.message;}
    finally{if(active())stop.hidden=true;}
  };
}
