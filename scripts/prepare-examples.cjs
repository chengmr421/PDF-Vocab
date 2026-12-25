// Build input for build-details.py. Only needed to recreate the offline dictionary.
const fs = require('node:fs');
const path = require('node:path');
const tmp = path.resolve(__dirname, '../tmp/pdf-vocab');
fs.mkdirSync(tmp, {recursive: true});
for (const key of ['TMP','TEMP','TMPDIR']) process.env[key] = tmp;
const dir = path.join(tmp, 'sources');
const OpenCC = require(path.join(dir, 'opencc/package'));
const convert = OpenCC.Converter({from:'tw', to:'cn'});
const corpus = fs.readFileSync(path.join(dir, 'cmn.txt'), 'utf8').trim().split(/\r?\n/);
const pairs = corpus.map(line => {
  const [en,zh,credit] = line.split('\t');
  if (!credit || !en || !zh) throw Error('Missing attribution or text in cmn.txt');
  return [en,convert(zh),credit];
});
fs.writeFileSync(path.join(dir, 'pairs.json'), JSON.stringify(pairs));
console.log(pairs.length, 'bilingual examples prepared.');
