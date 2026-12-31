import {spellingDiff,rotatingExample} from './study-tools.mjs';
import {keyOf} from './core.mjs';
import {studyStore,RecordConflict,DailyLimit} from './storage.mjs';
import {renderPhonetics} from './phonetics.mjs';
import {dailyPlan,dueCounter,isDue,reviewQueue,mixedMode,ratings,judgments,schedule,modes,defaults,isLeech,intervalLabel} from './study.mjs';
import {createPlanPanel} from './plan-panel.mjs';
import {fingerprint,prefs as displayPrefs} from './reading-store.mjs';
import {readingMetrics,rankNew} from './learning.mjs';
import {collectContexts,receiveChapter,prepareContexts,contextBlank,compareExamples} from './context-review.mjs';
import {wordForms, cloze} from './word-matches.mjs';
import {createSourceFilter,sourceLabel} from './source-filter.mjs';

const $ = id => document.getElementById(id);
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);

function nextTime(items,now) {
  const next = items.reduce((time,item) => Math.min(time,item.review?.due ?? Infinity),Infinity);
  if (!Number.isFinite(next)) return '';
  const date = new Date(next);
  const today = date.toDateString() === new Date(now).toDateString();
  const label = today ? '今天 ' + date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})
    : date.toLocaleDateString('zh-CN',{month:'long',day:'numeric'});
  return '下次复习在' + label + '。';
}

export function createReview({notify, refresh}) {
  const dialog = $('review'), setup = $('review-setup'), card = $('review-card'), result = $('review-result');
  const source = $('review-source'), limit = $('review-limit'), input = $('review-input');
  const begin = $('begin-review'), reveal = $('reveal-answer'), error = $('review-error');
  let items = [], byId = new Map(), session, practice = false, special = false, busy = false;
  let prefs = defaults, totals, changed = false;
  const panel = createPlanPanel(() => { notify(); return refresh(); });
  let direct = location.hash === '#review';
  let chapterLink = location.hash === '#chapter-review';
  let cross = false, scanning = false, generation = 0, contexts, groups = new Map();
  const previousExamples = new Map();
  const order = $('new-order'), undo = $('undo-grade');
  let ranking, rankingToken = 0, rankingBusy = false;
  order.value = displayPrefs.get('newOrder') || 'recent';
  if (!order.value) order.value = 'recent';
  async function loadRanking() {
    const token = ++rankingToken;
    rankingBusy = !practice && order.value !== 'recent';
    ranking = null;
    const note = $('order-note');
    note.textContent = rankingBusy ? '正在读取统计…' : '';
    plan();
    if (!rankingBusy) return;
    try {
      const {readingSnapshot} = await import('./known-index.mjs');
      const [snapshot,queries] = await Promise.all([readingSnapshot(items),studyStore.lookups()]);
      if (token !== rankingToken) return;
      ranking = {metrics:readingMetrics(snapshot,queries),root:snapshot.root};
      note.textContent = snapshot.partial ? '部分文档待回溯，同分按收藏时间排序' : '同分按收藏时间排序';
    } catch {
      if (token === rankingToken) note.textContent = '暂无统计，本轮按最近收藏排序';
    } finally {
      if (token === rankingToken) { rankingBusy = false; plan(); }
    }
  }
  order.onchange = () => {
    displayPrefs.set('newOrder',order.value);
    loadRanking();
  };
  const updateDue = dueCounter((count,workload) => {
    $('review-count').textContent = count;
    $('open-review').title = workload.due + ' 条到期，今天还可学 ' + workload.newCount + ' 条新词';
    $('open-review').disabled = !items.length;
    if (!dialog.open) return;
    if (!setup.hidden) plan();
    if (!result.hidden) summary();
  });

  const sources = createSourceFilter(source,$('review-chapter'),plan,{all:'全部生词'});
  const practiceTurns=new Map();
  const retry=$('retry-missed');
  const scope = () => cross ? [...groups.values()].map(g => g.cards[0]) : sources.filter(items);
  const practiceName = () => cross ? '跨书语境' : special ? '顽固专项' : '自由练习';
  const load = now => dailyPlan(items,prefs,totals,now);
  const queueFor = (list,now,limit = 0) => {
    if (special) list = list.filter(i => isLeech(i,prefs));
    if (!practice && ranking) list = rankNew(list,order.value,ranking.metrics,ranking.root);
    return reviewQueue(list,practice,limit,now,load(now).available);
  };
  const mode = () => cross ? 'cloze' : dialog.querySelector('[name="review-mode"]:checked').value;
  function plan() {
    if (cross) groups = contexts ? prepareContexts(contexts,items,sources,previousExamples) : new Map();
    const list = scope(), now = Date.now();
    const workload = load(now);
    panel.render(items,prefs,workload);
    const due = list.filter(item => item.review && isDue(item,now)).length;
    const fresh = list.filter(item => !item.review).length;
    const scheduled = due + Math.min(workload.available,fresh);
    const stubborn = list.filter(item => isLeech(item,prefs)).length;
    const count = special ? stubborn : practice ? list.length : scheduled;
    $('scheduled-count').textContent = cross ? '' : scheduled;
    $('special-count').textContent = cross ? '' : stubborn;
    $('scheduled').setAttribute('aria-pressed',String(!practice));
    $('practice').setAttribute('aria-pressed',String(practice && !special && !cross));
    $('leech-practice').setAttribute('aria-pressed',String(special));
    $('cross-practice').setAttribute('aria-pressed',String(cross));
    $('context-note').hidden = !cross;
    $('review-source-label').textContent = cross ? '原句所在书籍' : '来源';
    $('new-order-field').hidden = practice;
    $('review-modes').hidden = cross;
    $('plan-note').textContent = cross
      ? '按原句出现位置筛选，共 '+count+' 个词。优先选用其他书里的句子，仅记加练历史。'
      : special
      ? '正式复习遗忘满 ' + prefs.threshold + ' 次的词会自动加入。专项练习只记历史，不改计划。'
      : practice ? '随机练习所选范围内的 ' + count + ' 条生词，只记历史，不改计划。'
      : count ? '本范围到期 ' + due + ' 条，新学 ' + (scheduled-due) + ' 条。先复习到期词，再学新词。'
      : fresh ? '今天的新词名额已用完，另有 ' + fresh + ' 条等待学习。' + nextTime(list,now)
      : list.length ? '当前没有到期的词。' + nextTime(list,now) : '还没有收藏的生词。';
    $('cloze-info').hidden = !['cloze','mixed'].includes(mode());
    begin.disabled = !count || busy || scanning || (!practice && rankingBusy);
    begin.textContent = count ? (practice ? '开始练习' : '开始复习') + ' · ' + Math.min(count,Number(limit.value) || count) + ' 条'
      : cross ? scanning ? '正在收集原句…' : '未找到匹配的原句'
      : special ? '本范围暂无顽固生词' : list.length ? '暂无待复习的生词' : '暂无生词';
  }
  function stage(section) {
    for (const node of [setup,card,result]) node.hidden = node !== section;
    $('change-review').hidden = section !== card;
    undo.hidden = !session?.undo;
    error.hidden = true;
    $('review-body').scrollTop = 0;
  }
  function settings() {
    session = null;
    clearAnswer();
    $('question').textContent = '';
    stage(setup);
    sources.update(cross ? contexts?.rows || [] : items);
    loadRanking();
    if (!dialog.open) dialog.showModal();
    (begin.disabled ? $('practice') : begin).focus({preventScroll:true});
  }
  $('open-review').onclick = () => { practice = special = cross = false; settings(); };
  $('close-review').onclick = $('end-review').onclick = () => dialog.close();
  $('change-review').onclick = settings;
  dialog.onclose = () => {
    if (dialog.open) return;
    session = null;
    generation++;
    rankingToken++;
    if (cross) {
      sources.update(items);
      sources.reset();
    }
    scanning = cross = false;
    contexts = ranking = null;
    groups.clear();
    $('context-progress').textContent = $('context-progress').title = '';
    previousExamples.clear();
    panel.close();
    clearAnswer();
    $('question').textContent = '';
    if (changed) { changed = false; refresh(); }
  };
  function switchPlan(free,leeches) {
    generation++;
    if (cross) { sources.update(items); sources.reset(); }
    cross = scanning = false;
    contexts = null;
    groups.clear();
    practice = free;
    special = leeches;
    loadRanking();
  }
  $('practice').onclick = () => switchPlan(true,false);
  $('scheduled').onclick = () => switchPlan(false,false);
  $('leech-practice').onclick = () => switchPlan(true,true);
  async function scan(chapter = false) {
    const token = ++generation;
    const active = () => generation === token && dialog.open && cross;
    const note = $('context-progress');
    const button = $('scan-context');
    button.textContent = '重新收集';
    practice = cross = scanning = true;
    special = false;
    contexts = null;
    note.textContent = chapter ? '正在接收本章原句…' : '正在读取最近阅读的本机 PDF…';
    note.title = '';
    button.disabled = true;
    sources.update([]);
    loadRanking();
    try {
      const data = chapter ? await receiveChapter() : await collectContexts(items,active,
        text => { if (active()) note.textContent = '正在收集 '+text; });
      if (!active()) return;
      contexts = data;
      sources.update(data.rows);
      sources.reset();
      note.textContent = (chapter ? '来自章节预习' : '最近阅读与收藏')+' · '+data.rows.length+' 条原句'+
        (data.skipped.length ? ' · '+data.skipped.length+' 份 PDF 无法读取，请重新打开原件' : '');
      note.title = data.skipped.join('\n');
      button.textContent = chapter ? '收集全部书籍' : '重新收集';
    } catch {
      if (active()) note.textContent = '无法读取原句，请重新打开 PDF 或重试。';
    } finally {
      if (active()) {
        scanning = button.disabled = false;
        plan();
        if (chapter && groups.size) start(null,true);
      }
    }
  }
  $('cross-practice').onclick = $('scan-context').onclick = () => scan();
  setup.onchange = event => {
    if (!event.target.matches('#review-source,#review-chapter')) plan();
  };

  function start(one,wholeChapter = false) {
    if (scanning || busy || (!practice && rankingBusy)) return;
    if (cross) plan();
    const queue = one ? [one] : queueFor(scope(),Date.now(),wholeChapter ? 0 : Number(limit.value));
    if (!queue.length) return plan();
    panel.close();
    session = {queue:queue.map(item => item.id),mode:one ? 'cloze' : mode(),one:!!one,groups:cross ? groups : null,
      missed:[],index:0,grades:[0,0,0,0],skipped:0,deferred:0,leeches:[]};
    next();
  }
  begin.onclick = () => start();
  // An edit can reuse the card id for a different word. A retry belongs to
  // the original term, even if the edit arrived between two retry questions.
  function retryItems() {
    return session.missed.filter(m => {
      const card = byId.get(m.id);
      return card && keyOf(card.word) === m.term;
    });
  }
  retry.onclick=()=>{
    if(!session?.missed.length||busy)return;
    const missed=retryItems();
    if(!missed.length)return summary();
    practice=true;
    session={queue:missed.map(m=>m.id),mode:session.mode,groups:session.groups,redo:missed,
      missed:[],index:0,grades:[0,0,0,0],skipped:0,deferred:0,leeches:[]};
    next();
  };

  function report(message) {
    error.textContent = message;
    error.hidden = false;
  }
  function clearAnswer() {
    $('spelling-diff').replaceChildren();
    $('review-answer').hidden = $('grading').hidden = true;
    for (const id of ['review-verdict','answer-word','answer-meaning','answer-sentence','answer-source',
      'answer-sounds','question-sounds','meaning-hint']) $(id).replaceChildren();
    $('meaning-hint').hidden = true;
    $('contrast').hidden = true;
    $('contrast').open = false;
    $('contrast').querySelector('div').replaceChildren();
    input.value = '';
    input.readOnly = false;
    reveal.hidden = false;
  }
  async function next() {
    const s = session;
    clearAnswer();
    // Re-read later cards from the live snapshot, skipping any already
    // reviewed or removed in another tab since this round started.
    let item, available;
    while (s.index < s.queue.length) {
      item = byId.get(s.queue[s.index]);
      const original = s.groups?.get(item?.id)?.cards[0];
      const term = s.redo?.[s.index]?.term ?? (original && keyOf(original.word));
      if (item && term != null && term !== keyOf(item.word)) item = null;
      if (item && (practice || (item.review ? isDue(item) : (available ??= load(Date.now()).available)))) break;
      s.index++;
      if (item && !item.review) s.deferred++;
      else s.skipped++;
    }
    if (s.index === s.queue.length) {
      stage(result);
      summary();
      $('more-review').focus({preventScroll:true});
      return;
    }
    stage(card);
    s.item = item;
    s.revealed = false;
    $('review-position').textContent = (s.index+1) + ' / ' + s.queue.length;
    $('review-progress').max = s.queue.length;
    $('review-progress').value = s.index + 1;
    $('question').textContent = '';
    $('question-label').textContent = '正在准备题目…';
    input.hidden = $('show-hint').hidden = reveal.hidden = true;
    const redo=s.redo?.[s.index];
    const questionMode = redo?.mode || (s.mode === 'mixed' ? mixedMode(item,s.index) : s.mode);
    const group = s.groups?.get(item.id);
    const example=s.example=redo?.example||group?.example||rotatingExample(item,(item.review?.count||0)+(practice?(practiceTurns.get(item.id)||0):0));
    const sentence = example.sentence;
    s.sentence = sentence;
    const blank = questionMode !== 'cloze' || !sentence ? null : group
      ? contextBlank(item,group.example,await wordForms()) : cloze({...item,sentence,surface:example.surface||item.surface},await wordForms());
    if (s !== session || !dialog.open || s.item !== item) return;
    s.actualMode = questionMode === 'cloze' && !blank ? 'spell' : questionMode;
    $('review-kind').textContent = (s.redo ? '错题重练' : s.one ? '专项练习' : practice ? practiceName() : '今日复习') + ' · ' + modes[s.actualMode];
    const typed = s.actualMode === 'spell' || s.actualMode === 'cloze';
    s.expected = blank?.answer || item.word;
    const english = s.actualMode === 'en';
    $('question-label').textContent = blank ? (blank.prompt.split('______').length > 2 ? '填入第一处空缺的原词' : '填入原句中缺少的词')
      : questionMode === 'cloze' ? '没有可用原句，请根据释义拼写' : english ? '回想中文释义' : typed ? '根据释义拼写英文' : '回想对应的英文';
    $('question').textContent = blank?.prompt || (english ? item.word : item.definition);
    $('question').className = blank ? 'sentence' : english ? 'english' : 'chinese';
    if (english) renderPhonetics($('question-sounds'),item.phonetics);
    $('show-hint').hidden = !blank;
    input.hidden = !typed;
    reveal.hidden = false;
    reveal.textContent = '显示答案';
    s.started = performance.now();
    s.hinted = false;
    s.correct = null;
    (typed ? input : reveal).focus({preventScroll:true});
  }
  $('show-hint').onclick = () => {
    session.hinted = true;
    $('meaning-hint').textContent = session.item.definition;
    $('meaning-hint').hidden = false;
    $('show-hint').hidden = true;
    input.focus();
  };
  input.oninput = () => { reveal.textContent = input.value.trim() ? '核对答案' : '显示答案'; };
  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      if (!event.repeat) reveal.click();
    }
  };

  const buttons = ratings.map((name,index) => {
    const button = document.createElement('button');
    const hint = document.createElement('small');
    hint.className = 'judgment';
    hint.textContent = judgments[index];
    button.append(name,hint,document.createElement('small'));
    button.title = '快捷键 ' + (index + 1) + ' · ' + judgments[index];
    button.onclick = () => grade(index);
    $('rates').append(button);
    return button;
  });
  reveal.onclick = () => {
    const s = session;
    if (!s || s.revealed || reveal.hidden) return;
    const {item,expected} = s;
    s.answerMs = Math.round(performance.now()-s.started);
    s.revealed = true;
    reveal.hidden = $('show-hint').hidden = $('meaning-hint').hidden = true;
    input.readOnly = true;
    const verdict = $('review-verdict');
    if (!input.hidden) {
      const correct = keyOf(input.value) === keyOf(expected);
      s.correct = correct;
      if(!correct&&input.value.trim()){
        const diff=$('spelling-diff'),legend=document.createElement('small');
        const changes=spellingDiff(input.value,expected);
        for(const [type,given,want] of changes){
          const mark=document.createElement('span');
          mark.className=type;
          mark.textContent=type==='wrong'?given+'→'+want:type==='missing'?want:given;
          mark.title=({extra:'多写',wrong:'错写',missing:'漏写',same:'正确'})[type];
          diff.append(mark);
        }
        if(changes.length){
          legend.textContent='蓝色下划线为漏写 · 橙色删除线为多写 · 红色箭头为错写及修正';
          diff.append(legend);
        }
      }
      verdict.className = correct ? 'correct' : 'missed';
      verdict.textContent = (correct ? '回答正确' : input.value.trim() ? '拼写不一致' : '参考答案') +
        (keyOf(expected) !== keyOf(item.word) ? ' · 原句用词 ' + expected : '');
    }
    if (s.actualMode !== 'en') {
      $('answer-word').textContent = item.word;
      renderPhonetics($('answer-sounds'),item.phonetics);
    }
    const group = s.groups?.get(item.id);
    if (s.actualMode === 'en' || s.actualMode === 'cloze') $('answer-meaning').textContent =
      group ? '收藏释义（请结合语境辨别） · '+item.definition : item.definition;
    $('answer-sentence').textContent = s.sentence || '';
    $('answer-source').textContent = group ? sourceLabel(group.example)
      : item.studySentence ? item.studyCredit || '复习例句' : sourceLabel(s.example);
    if (group) compareExamples($('contrast'),group);
    $('grade-label').textContent = practice ? '仅记录练习历史 · 按 1–4 选择' : '独立想起才选「困难」及以上 · 按 1–4 选择';
    buttons.forEach((button,i) => {
      button.lastChild.textContent = practice ? '' : intervalLabel(schedule(item.review,i,Date.now(),prefs.retention).days) + '后';
    });
    $('review-answer').hidden = $('grading').hidden = false;
    $('review-answer').focus({preventScroll:true});
    $('review-answer').scrollIntoView({block:'nearest'});
  };

  async function grade(rating) {
    const s = session;
    if (!s?.revealed || busy || card.hidden) return;
    const item = s.item;
    busy = true;
    undo.disabled = true;
    $('change-review').disabled = true;
    buttons.forEach(button => button.disabled = true);
    error.hidden = true;
    let conflict = '';
    try {
      const now = Date.now();
      const answer = {rating,practice,mode:s.actualMode,answerMs:s.answerMs,hinted:s.hinted,correct:s.correct};
      if (s.groups) answer.cross = true;
      if (s.actualMode === 'cloze') {
        answer.context = await fingerprint(new TextEncoder().encode(keyOf(s.sentence)));
      }
      const saved = await studyStore.grade(item,answer,now);
      s.undo = {missed:s.missed.length,receipt:saved.undo,index:s.index,rating,skipped:s.skipped,deferred:s.deferred,leeches:s.leeches.length};
      if(practice&&!s.groups&&!s.redo&&item.examples?.length)practiceTurns.set(item.id,(practiceTurns.get(item.id)||0)+1);
      if(rating===0||s.correct===false)s.missed.push({id:item.id,term:keyOf(item.word),mode:s.actualMode,example:s.example});
      if (s.groups) previousExamples.set(item.id,s.sentence);
      if (!answer.practice) {
        const {review,settings} = saved;
        if (!isLeech(item,settings) && isLeech({review},settings)) s.leeches.push(item.word);
        const latest = byId.get(item.id);
        if (same(latest,item)) latest.review = review;
        prefs = settings;
        totals = saved.totals;
        changed = true;
        updateDue(items,prefs,totals);
        notify();
        if (!dialog.open) await refresh();
      }
      s.grades[rating]++;
    } catch (err) {
      if (!(err instanceof RecordConflict || err instanceof DailyLimit)) {
        report('保存失败，请检查浏览器存储空间后重新评分。');
        return;
      }
      conflict = err instanceof DailyLimit ? err.message : '刚才的记录已在其他页面修改或删除，本次评分未写入。';
      if (err instanceof DailyLimit) s.deferred++;
      else s.skipped++;
      await refresh();
    } finally {
      busy = false;
      undo.disabled = false;
      $('change-review').disabled = false;
      buttons.forEach(button => button.disabled = false);
      if (!setup.hidden) plan();
    }
    if (s !== session || !dialog.open) return;
    s.index++;
    await next();
    if (conflict && s === session) report(conflict);
  }
  undo.onclick = async () => {
    const s = session;
    if (!s?.undo || busy) return;
    const action = s.undo;
    busy = undo.disabled = $('change-review').disabled = $('more-review').disabled = true;
    card.inert = true;
    try {
      await studyStore.undo(action.receipt);
      notify();
      await refresh();
      if (s !== session || !dialog.open) return;
      s.undo = null;
      s.grades[action.rating]--;
      s.index = action.index;
      s.skipped = action.skipped;
      s.deferred = action.deferred;
      s.leeches.length = action.leeches;
      s.missed.length=action.missed;
      const id=action.receipt.before.id;
      if(practice&&!s.groups&&!s.redo&&action.receipt.before.examples?.length)practiceTurns.set(id,Math.max(0,(practiceTurns.get(id)||1)-1));
      card.inert = false;
      await next();
    } catch (err) {
      if (s !== session) return;
      if (err instanceof RecordConflict) {
        s.undo = null;
        undo.hidden = true;
        report('另一个页面已评分或修改记录，无法撤销。');
        await refresh();
      } else report('撤销失败，请检查本地存储后重试。');
    } finally {
      card.inert = busy = undo.disabled = $('change-review').disabled = $('more-review').disabled = false;
    }
  };
  dialog.addEventListener('keydown',event => {
    if (!session?.revealed || card.hidden || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!/^[1-4]$/.test(event.key)) return;
    event.preventDefault();
    if (!event.repeat) buttons[Number(event.key)-1].click();
  });
  function summary() {
    const {grades,skipped,deferred} = session;
    const list = scope(), now = Date.now();
    const left = practice ? 0 : queueFor(list,now).length;
    const total = grades.reduce((sum,n) => sum+n,0);
    $('result-title').textContent = '本轮' + (practice ? '练习' : '复习') + '完成';
    $('result-summary').textContent = '已练习 ' + total + ' 条。' + (skipped ? '另有 ' + skipped + ' 条已变更，自动跳过。' : '') +
      (deferred ? '今日名额已满，' + deferred + ' 条新词留待以后学习。' : '') +
      (practice ? '复习计划保持不变。' : left ? '还有 ' + left + ' 条待复习。' : nextTime(list,now));
    $('result-grades').replaceChildren(...grades.map((n,i) => {
      const cell = document.createElement('div'), label = document.createElement('small');
      label.textContent = ratings[i];
      cell.append(String(n),label);
      return cell;
    }));
    $('leech-notice').hidden = !session.leeches.length;
    $('leech-notice').textContent = session.leeches.join('、') + ' 已加入顽固生词本，仍按计划复习。';
    const missed = retryItems().length;
    retry.hidden = !missed;
    retry.textContent='重练本轮错题 · '+missed+' 条';
    const more = $('more-review');
    more.textContent = !practice && left ? '继续复习' : '选择练习';
    more.onclick = !practice && left ? () => start() : settings;
  }
  function update(list,settingsValue = defaults,progress) {
    items = list;
    prefs = settingsValue;
    totals = progress;
    byId = new Map(items.map(item => [item.id,item]));
    if (dialog.open && !setup.hidden) {
      sources.update(cross ? contexts?.rows || [] : items);
      if (!practice && order.value !== 'recent') loadRanking();
    }
    updateDue(items,prefs,totals);
    if (direct || chapterLink) {
      direct = false;
      history.replaceState(null,'',location.pathname + location.search);
      settings();
      if (chapterLink) { chapterLink = false; scan(true); }
    }
  }
  return {update,practiceOne(item) {
    practice = true;
    cross = special = false;
    sources.update(items);
    dialog.showModal();
    start(item);
  }};
}
