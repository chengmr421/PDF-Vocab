// FSRS-6, default 21 parameters. The UI stores grades 0..3 (FSRS G-1).
// https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm#fsrs-6
const w = [0.212,1.2931,2.3065,8.2956,6.4133,0.8334,3.0194,0.001,1.8722,0.1666,
  0.796,1.4835,0.0614,0.2629,1.6483,0.6014,1.8729,0.5425,0.0912,0.0658,0.1542];
const factor = .9 ** (-1 / w[20]) - 1;
const initialD = rating => w[4] - Math.exp(w[5] * rating) + 1;
const clampD = d => Math.max(1,Math.min(10,d));

// Bootstrap old schedules only at review time. An interval is an estimate
// of S at 90% retention, never a replacement for an existing memory state.
export function memory(review,now = Date.now()) {
  if (!review) return null;
  const rating = review.rating ?? 2;
  const stability = review.stability || review.days || w[rating];
  const difficulty = review.difficulty || clampD(initialD(rating));
  const elapsed = Number.isFinite(review.last) ? Math.max(0,(now-review.last)/86400000) : review.days || 0;
  const retrievability = (1 + factor * elapsed / stability) ** -w[20];
  return {stability,difficulty,elapsed,retrievability};
}

export function advance(state,rating) {
  if (!state) return {stability:w[rating],difficulty:clampD(initialD(rating))};
  const {stability:s,difficulty:d,elapsed,retrievability:r} = state;
  const delta = -w[6] * (rating-2) * (10-d) / 9;
  const difficulty = clampD(w[7]*initialD(3) + (1-w[7])*(d+delta));
  let stability;
  if (elapsed < 1) {
    const change = Math.exp(w[17]*(rating-2+w[18])) * s ** -w[19];
    stability = s * (rating ? Math.max(1,change) : change);
  } else if (rating === 0) {
    const lapse = w[11] * d ** -w[12] * ((s+1) ** w[13] - 1) * Math.exp(w[14]*(1-r));
    stability = Math.min(lapse,s / Math.exp(w[17]*w[18]));
  } else {
    const scale = rating === 1 ? w[15] : rating === 3 ? w[16] : 1;
    stability = s * (1 + Math.exp(w[8]) * (11-d) * s ** -w[9] * Math.expm1(w[10]*(1-r)) * scale);
  }
  return {difficulty,stability:Math.max(.001,stability)};
}

export function interval(stability,retention) {
  return Math.max(1,Math.min(365,Math.round(stability * (retention ** (-1/w[20])-1) / factor)));
}
