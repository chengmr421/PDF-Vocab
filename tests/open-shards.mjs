// Run with --source for a row-by-row comparison to the v2.0 distribution.
import assert from 'node:assert/strict';
import {createReadStream, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
import {gunzipSync, createGunzip} from 'node:zlib';
import {keyOf, shardOf} from '../public/core.mjs';

const dir = new URL('../public/dictionary/open/', import.meta.url);
const meta = JSON.parse(readFileSync(new URL('meta.json', dir)));
const expected = new Map(), verifySource = process.argv.includes('--source');
function fingerprint(row) {
  // Include source ordering, complete bilingual pairs and their parent sense.
  const fields = [row.entry_id,row.headword,row.study_notes,...row.pos_groups.map(g=>[
    g.pos,g.etymology_id,g.proper_name,g.usage_note,g.forms,g.pronunciations,g.meanings,
    g.relations.filter(r=>['synonym','antonym'].includes(r.type))
  ])];
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}
if (verifySource) {
  const file = new URL('../tmp/pdf-vocab/sources/distribution.jsonl.gz',import.meta.url);
  const stream = createReadStream(file).pipe(createGunzip());
  const raw = createHash('sha256');
  stream.on('data', chunk=>raw.update(chunk));
  for await (const line of createInterface({input:stream, crlfDelay:Infinity})) {
    const row = JSON.parse(line), key = keyOf(row.headword);
    if (!expected.has(key)) expected.set(key,[]);
    expected.get(key).push(fingerprint(row));
  }
  assert.equal(raw.digest('hex'),meta.sha256['distribution.jsonl']);
}
const totals = {count:0,keys:0,senses:0,core:0,common:0,rare:0,pairs:0};
const links = new Map();
function expectLink(word, headword) {
  if (!links.has(word)) links.set(word, new Set());
  links.get(word).add(headword);
}
assert.equal(meta.shards,128);
for (let i=0; i<128; i++) {
  const id = i.toString(16).padStart(2,'0');
  const shard = JSON.parse(gunzipSync(readFileSync(new URL(id+'.json.gz', dir))));
  for (const [key,entries] of Object.entries(shard)) {
    assert.equal(shardOf(key),id);
    totals.keys++;
    expectLink(key,key);
    if (verifySource) {
      assert.deepEqual(entries.map(fingerprint),expected.get(key),key);
      expected.delete(key);
    }
    for (const entry of entries) {
      assert.equal(keyOf(entry.headword),key);
      totals.count++;
      for (const g of entry.pos_groups) {
        assert.ok(g.pos && g.etymology_id && g.meanings.length);
        for (const f of g.forms) {
          const form = keyOf(f.text);
          if (/\p{L}/u.test(form)) expectLink(form,key);
        }
        assert.ok(g.relations.every(r=>['synonym','antonym'].includes(r.type)));
        for (const m of g.meanings) {
          assert.ok(m.sense_id && m.learner_explanation.trim());
          assert.ok(['core','common','rare'].includes(m.priority));
          totals[m.priority]++;
          totals.senses++;
          totals.pairs += m.examples.length;
          assert.ok(m.examples.every(pair=>pair.text.trim() && pair.translation.trim()));
        }
      }
    }
  }
}
assert.equal(expected.size,0);
assert.deepEqual(totals,{count:84212,keys:84206,senses:241427,core:102902,common:66106,rare:72419,pairs:241974});
for (const [k,v] of Object.entries(totals)) assert.equal(meta[k],v);
let forms = 0;
for (let i=0; i<meta.shards; i++) {
  const id = i.toString(16).padStart(2,'0');
  const index = JSON.parse(gunzipSync(readFileSync(new URL('index/'+id+'.json.gz',dir))));
  for (const [word,keys] of Object.entries(index)) {
    assert.equal(shardOf(word),id);
    const expectedKeys = links.get(word);
    assert.ok(expectedKeys,word);
    assert.equal(keys.length,expectedKeys.size,word);
    assert.deepEqual(new Set(keys),expectedKeys,word);
    if (expectedKeys.has(word)) assert.equal(keys[0],word);
    if (keys.some(key => key !== word)) forms++;
    links.delete(word);
  }
}
assert.equal(links.size,0);
assert.equal(forms,94770);
assert.equal(forms,meta.forms);
console.log('PASS: all direct headwords and',forms,'distinct inflections match the source groups.');
console.log('PASS: Open Dictionary v2.0, 128 shards, 84212 entries, 241427 senses, 241974 bilingual pairs' +
  (verifySource ? ', all retained fields matched the source distribution.' : '.'));
