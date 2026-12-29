// PDF destinations have bottom-left coordinates. Reuse the viewport transform
// so a rotated or cropped page uses the same coordinates as a selection.
export function destinationPoint(sheet,dest) {
  const viewport = sheet.getViewport({scale:1});
  const style = dest[1]?.name;
  const top = style === 'XYZ' ? dest[3] : style === 'FitR' ? dest[5]
    : style === 'FitH' || style === 'FitBH' ? dest[2] : null;
  const left = style === 'XYZ' || style === 'FitR' || style === 'FitV' || style === 'FitBV' ? dest[2] : null;
  const [x,y] = viewport.convertToViewportPoint(Number.isFinite(left) ? left : sheet.view[0],
    Number.isFinite(top) ? top : sheet.view[3]);
  return {
    offset:Number.isFinite(top) ? Math.max(0,Math.min(.99,y / viewport.height)) : 0,
    left:Number.isFinite(left) ? x / viewport.width : null
  };
}

export const separator = ' › ';

export async function chapterIndex(outline,resolve,active) {
  const entries = [];
  function visit(items,prefix,depth) {
    if (!items || depth > 60) return;
    for (const item of items) {
      const title = item.title?.trim();
      const path = title ? (prefix ? prefix + separator : '') + title : prefix;
      if (title && item.dest) entries.push({path,dest:item.dest});
      visit(item.items,path,depth + 1);
    }
  }
  visit(await outline,'',0);
  let next = 0;
  async function worker() {
    while (next < entries.length && active()) {
      const entry = entries[next++];
      try { Object.assign(entry,await resolve(entry.dest)); }
      catch { /* Broken destinations do not invalidate other chapters. */ }
    }
  }
  await Promise.all(Array.from({length:Math.min(6,entries.length)},worker));
  return entries.filter(entry => entry.n).sort((a,b) => a.n - b.n);
}

export function chapterAt(index,n,offset,sheet) {
  let path = '', nearest = -1;
  for (const entry of index) {
    if (entry.n > n) break;
    if (entry.n < n) path = entry.path;
    else {
      const point = destinationPoint(sheet,entry.dest);
      if (point.offset <= offset + .002 && point.offset >= nearest) {
        path = entry.path;
        nearest = point.offset;
      }
    }
  }
  return path;
}
