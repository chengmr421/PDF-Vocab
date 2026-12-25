// First rebuild step. Finish with prepare-examples.cjs and build-details.py (see README).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { keyOf, shardOf, parseCsv } from '../public/core.mjs';
const out = new URL('../public/dictionary/', import.meta.url);
mkdirSync(out, {recursive:true});
const bins = new Map();
let count = 0;
for (const row of parseCsv(readFileSync(process.argv[2], 'utf8'))) {
  const key = keyOf(row[0]);
  const zh = row[3]?.trim();
  if (!key || !zh || !/\p{Script=Han}/u.test(zh)) continue;
  const id = shardOf(key);
  if (!bins.has(id)) bins.set(id, Object.create(null));
  const bin = bins.get(id);
  // Prefer the ordinary lowercase entry over a duplicate proper name.
  if (Object.hasOwn(bin, key)) {
    if (row[0] !== key) continue;
  } else count++;
  const root = row[10]?.match(/(?:^|\/)0:([^/]+)/)?.[1];
  const entry = [zh.replace(/\\n/g, '\n'), row[1]?.trim() || ''];
  if (root && keyOf(root) !== key) entry.push(keyOf(root));
  bin[key] = entry;
}
if (bins.size !== 128 || count < 10000) throw Error('Unexpected ECDICT format');
for (const [id, bin] of bins) {
  const data = gzipSync(JSON.stringify(bin), {level: 9});
  writeFileSync(new URL(id + '.json.gz', out), data);
}
// build-details.py writes the combined counts after generating the remaining shards.
console.log(count, 'entries in', bins.size, 'shards');
