// Short retries use elapsed time. Use local calendar days for longer intervals,
// with at least one hour of separation when reviewing just before midnight.
export const ratings = ['不认识', '模糊', '认识', '熟练'];

export function schedule(previous, rating, now = Date.now()) {
  const interval = previous?.days || 0;
  const days = Math.min(365, [
    0,
    Math.max(1, Math.ceil(interval * .6)),
    Math.max(2, Math.round(interval * 2.2)),
    Math.max(4, interval * 3)
  ][rating]);
  const next = new Date(now);
  if (days) {
    next.setDate(next.getDate() + days);
    next.setHours(0, 0, 0, 0);
    if (next.getTime() < now + 3600000) next.setTime(now + 3600000);
  } else next.setTime(now + 10 * 60000);
  return {rating, days, due: next.getTime(), last: now, count: (previous?.count || 0) + 1};
}

export function studyState({review}) {
  if (!review) return 'learning';
  if (review.rating < 2) return 'difficult';
  return review.rating === 3 || review.days >= 7 ? 'mastered' : 'learning';
}

export function isDue(item, now = Date.now()) {
  return !item.review || item.review.due <= now;
}

export function reviewQueue(items, practice, limit, now = Date.now()) {
  const list = practice ? items.slice() : items.filter(item => isDue(item,now));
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
  return function update(items) {
    clearTimeout(timer);
    const now = Date.now();
    let count = 0, next = Infinity;
    for (const item of items) {
      if (isDue(item,now)) count++;
      else next = Math.min(next,item.review.due);
    }
    if (Number.isFinite(next)) {
      timer = setTimeout(() => update(items), Math.min(86400000, next - now + 50));
    }
    onUpdate(count);
  };
}
