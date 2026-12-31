import {advance,interval,memory} from './fsrs.mjs';

export const ratings = ['忘记','困难','认识','熟练'];
export const judgments = ['没想起或看答案才想起','费力但独立想起','正常回忆出来','几乎不用思考'];
export const modes = {en:'英译中',zh:'中译英',spell:'拼写测试',cloze:'原句填空'};

// Rotate the prompt even in a round consisting entirely of first-time cards.
// Weaker cards start with recognition, stronger ones with productive recall.
export function mixedMode(item,index) {
  const cycle = studyState(item) === 'mastered' ? ['cloze','spell','zh','cloze']
    : studyState(item) === 'difficult' ? ['en','zh','en','cloze']
    : ['en','spell','cloze','zh'];
  return cycle[(index + (item.review?.count || 0)) % cycle.length];
}
export const defaults = Object.freeze({retention:.9,newLimit:20,goal:50,threshold:8,reduce:true});

export function preferences(values = {}) {
  const number = (key,min,max) => Number.isInteger(values[key]) && values[key] >= min && values[key] <= max
    ? values[key] : defaults[key];
  return {
    retention:[.8,.85,.9,.95,.97].includes(values.retention) ? values.retention : defaults.retention,
    newLimit:number('newLimit',0,9999), goal:number('goal',1,9999), threshold:number('threshold',1,999),
    reduce:values.reduce !== false
  };
}

export function schedule(previous,rating,now = Date.now(),retention = defaults.retention) {
  if (!Number.isInteger(rating) || rating < 0 || rating > 3) throw RangeError('无效评分');
  const state = advance(memory(previous,now),rating);
  const days = rating === 0 ? 0 : interval(state.stability,retention);
  // Preserve the reader's local day boundary and its short relearning step.
  const next = new Date(now);
  if (days) {
    next.setDate(next.getDate() + days);
    next.setHours(0, 0, 0, 0);
    if (next.getTime() < now + 3600000) next.setTime(now + 3600000);
  } else next.setTime(now + 10 * 60000);
  return {rating,days,due:next.getTime(),last:now,count:(previous?.count || 0)+1,
    ...state,retention,fsrs:6,misses:(previous?.misses || 0) + Number(rating === 0),
    lapses:(previous?.lapses || 0) + Number(rating === 0 && previous?.days > 0)};
}

export const isLeech = (item,settings = defaults) => (item.review?.lapses || 0) >= settings.threshold;
export const intervalLabel = days => days ? days + ' 天' : '10 分钟';

export function studyState({review}) {
  if (!review) return 'learning';
  if (review.rating < 2) return 'difficult';
  // Changing the desired retention alone must not turn a new word green.
  return review.rating === 3 || (review.stability ?? review.days) >= 7 ? 'mastered' : 'learning';
}

export function isDue(item, now = Date.now()) {
  return !item.review || item.review.due <= now;
}

export function localDay(now) {
  const date = new Date(now);
  return date.setHours(0,0,0,0);
}
function after(day,n) {
  const date = new Date(day);
  return date.setDate(date.getDate()+n);
}

export function today(totals,now) {
  const day = localDay(now);
  return totals?.day === day ? totals : {day,learned:0,reviewed:0,meanMs:totals?.meanMs || 10000};
}

export function tomorrow(now) {
  return after(localDay(now),1);
}
export function dailyQuota(settings,progress,remaining) {
  const excess = Math.max(0,progress.reviewed+remaining-settings.goal);
  return Math.max(0,settings.newLimit-(settings.reduce ? excess : 0));
}

// The budget belongs to the whole collection, even in a one-chapter round.
// Count completed reviews too so finishing a backlog doesn't silently add
// another batch of new cards on an already busy day.
export function dailyPlan(items,settings = defaults,totals,now = Date.now()) {
  const progress = today(totals,now);
  const end = tomorrow(now);
  let fresh = 0, due = 0, later = 0, next = end;
  for (const {review} of items) {
    if (!review) fresh++;
    else if (review.due <= now) due++;
    else if (review.due < end) {
      later++;
      next = Math.min(next,review.due);
    }
  }
  const quota = dailyQuota(settings,progress,due+later);
  const available = Math.max(0,quota-progress.learned);
  const newCount = Math.min(fresh,available);
  const count = due + newCount;
  const seconds = Math.ceil((count+later)*progress.meanMs/1000);
  return {...progress,available,quota,newCount,fresh,due,later,count,next,seconds,minutes:Math.ceil(seconds/60)};
}

// Only count actual next deadlines. Repeated attempts and cards not yet
// introduced would require guesses about the reader's future answers.
export function forecast(items,now = Date.now()) {
  const day = localDay(now);
  const counts = new Map(Array.from({length:30},(_,i) => [after(day,i+1),0]));
  for (const {review} of items) {
    if (!review) continue;
    const date = localDay(review.due);
    if (counts.has(date)) counts.set(date,counts.get(date)+1);
  }
  return [...counts].map(([date,count]) => ({date,count}));
}

export function reviewQueue(items,practice,limit,now = Date.now(),available) {
  if (!practice && available == null) available = dailyPlan(items,defaults,undefined,now).available;
  const list = practice ? items.slice() : items.filter(item => item.review ? isDue(item,now) : available-- > 0);
  if (practice) {
    for (let i = list.length - 1; i > 0; --i) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i],list[j]] = [list[j],list[i]];
    }
  } else {
    // Overdue reviews come before new words. Keep the list's newest-first
    // order for items with no review history, including all legacy records.
    list.sort((a,b) => (a.review?.due ?? Infinity) - (b.review?.due ?? Infinity));
  }
  return list.slice(0,limit || list.length);
}

// Keep both tabs current even if they stay open overnight or during a retry.
export function dueCounter(onUpdate) {
  let timer;
  return function update(items,settings = defaults,totals) {
    clearTimeout(timer);
    const now = Date.now();
    const workload = dailyPlan(items,settings,totals,now);
    timer = setTimeout(() => update(items,settings,totals),workload.next-now+50);
    onUpdate(workload.count,workload);
  };
}
