"""Rebuild optional lookup fields from local data snapshots. No HTTP calls."""
from pathlib import Path
import csv, gzip, json, os, re, unicodedata as ud
from collections import Counter, defaultdict

root = Path(__file__).resolve().parents[1]
work = root / 'tmp' / 'pdf-vocab'
work.mkdir(exist_ok=True, parents=True)
for env in ('TMP', 'TEMP', 'TMPDIR'):
    os.environ[env] = str(work)
source = work / 'sources'
base = root / 'public' / 'dictionary'
for name in ('detail', 'ipa'):
    (base/name).mkdir(exist_ok=True)

def read(p):
    return Path(p).read_text(encoding='utf8')
def save(p, obj):
    text = json.dumps(obj, ensure_ascii=False, separators=(',',':'))
    p.write_bytes(gzip.compress(text.encode(), compresslevel=8, mtime=0))
def key(word):
    word = ' '.join(ud.normalize('NFKC',word).lower().split())
    return word.replace('’',"'").replace('‘',"'").translate(str.maketrans('‐‑‒–','----'))
def cleaned(text):
    return ' '.join(re.sub(r'<[^>]{1,40}>','',text or '').split())
def append(arr, val):
    if val and val not in arr: arr.append(val)
def label(tag):
    return {'a':'adj','s':'adj','j':'adj','r':'adv','p':'prep','phrv':'phr.v','pl':'n'}.get(tag, tag)
def pos_list(tags):
    out=[]
    for t in tags:
        t=label(t.lower().strip('. '))
        if t in {'n','v','vt','vi','adj','adv','prep','conj','pron','art','num','int','interj','aux','det','abbr','modal','phr.v','phrase','prefix','suffix'}: append(out,t)
    if 'vt' in out or 'vi' in out:
        out=[t for t in out if t!='v']
    return out

# Preserve separate dialect sources. Pronunciations for a lemma are never assigned to its inflection.
ipa=defaultdict(lambda:['',''])
for i, file in enumerate(('en_GB.txt','en_US.txt')):
    if not (source/file).is_file(): continue
    for line in read(source/file).splitlines():
        if not line or '\t' not in line: continue
        word, value=line.split('\t',1)
        k=key(word)
        ipa[k][i]=value.strip().strip('/').replace('/, /',' · ')
forms, roots, tags, english = {}, {}, {}, {}
with (source/'ecdict.csv').open(encoding='utf-8-sig',newline='') as f:
    for row in csv.DictReader(f):
        if not row['exchange'] and not row['definition']: continue
        k = key(row['word'])
        pairs = dict(pair.split(':',1) for pair in row['exchange'].split('/') if ':' in pair)
        lemma = key(pairs.get('0',''))
        if lemma and lemma!=k: roots[k]=lemma
        else:
            actual={code: pairs[code] for code in 's3pdrti' if pairs.get(code)}
            if actual: forms[k]=actual
        if row['definition']:
            parts=pos_list(re.findall(r'(?:^|\\n)([navsr])\.? ', row['definition']))
            if parts: english[k]=parts

samples,phones = {},{}
def example(k, en, zh, score, credit=''):
    group=samples.setdefault(k,[])
    if len(group)>=2 and group[-1][0] <= score:return
    if any(r[1].lower()==en.lower() for r in group):return
    group.append((score,en,zh,credit));group.sort(key=lambda s:s[0]);del group[2:]

def sentence(en, zh, word='', credit=''):
    if not (12<=len(en)<=148 and 2<=len(zh)<=115 and re.search('[\u4e00-\u9fff]',zh)):return
    if re.search(r'https?:|www\.|[{}<>]|\.{3}|[\u4e00-\u9fff]',en) or re.search(r'http|[{}<>]',zh):return
    tokens=re.findall("[a-zA-Z]+(?:['’-][a-zA-Z]+)*",en)
    if len(tokens)<4: return
    complete = en[0].isupper() and en[-1] in '.?!”"'
    if not complete or '(=' in en or ' yon ' in en or en.count('"')%2: return
    en=re.sub(r' +([.,;!?])',r'\1',en)
    score=abs(len(en)-52)/6 + (0 if zh[-1] in '。！？”!' else 3)
    words={key(t) for t in tokens}
    if word and ' ' in word and word in en.lower(): words.add(word)
    for k in words:
        if len(k)<2 or (k!=word and k not in english and k not in ipa and k not in roots):continue
        example(k,en,zh,score+(0 if k==word else 8 if credit else 12),credit)
        lemma=roots.get(k)
        if lemma and lemma not in words: example(lemma,en,zh,score+(4 if lemma==word else 16),credit)

for en,zh,credit in (json.loads(read(source/'pairs.json')) if (source/'pairs.json').is_file() else []):
    sentence(en,zh,credit=credit)
stats=Counter()
pair_credits=set()
ids=[f'{i:02x}' for i in range(128)]
for shard in ids:
    data=json.loads(gzip.decompress((base/(shard+'.json.gz')).read_bytes()))
    extra={};sounds={}
    for word, entry in data.items():
        zh = entry[0]
        raw=ipa.get(word,['',''])
        phon=phones.get(word,['',''])
        if any(raw):sounds[word]=raw
        uk,us=[p or q for p,q in zip(phon,raw)]
        stats['uk']+=int(bool(uk));stats['us']+=int(bool(us)); stats['both']+=int(bool(uk and us))
        stats['count']+=1
        if not re.search('[a-z]',word):continue
        obj={}
        if any(phon):obj['ipa']=phon
        if word in forms:obj['forms']=forms[word]
        p=pos_list(re.findall(r'(?:^|\n)([a-z]{1,7})\.',zh)) or pos_list(tags.get(word,[])) or pos_list(english.get(word,[]))
        if not p and ' ' in word: p=['phrase']
        if p:obj['pos']=p
        if word in samples:
            obj['examples']=[]
            for _,en,cn,credit in samples[word]:
                pair=[en,cn]
                if credit:pair.append(credit);pair_credits.add(credit)
                obj['examples'].append(pair)
        if obj:
            extra[word]=obj
            for field in obj:stats[field]+=1
            stats['pairs']+=len(obj.get('examples',[]))
    save(base/'detail'/(shard+'.json.gz'),extra)
    save(base/'ipa'/(shard+'.json.gz'),sounds)
meta={'source':'ECDICT',**stats}
(base/'meta.json').write_text(json.dumps(meta,ensure_ascii=False)+'\n',encoding='utf8')
print(meta, 'Tatoeba pairs:',len(pair_credits))

# Retain IPA attribution next to generated data; Tatoeba attribution remains on each pair.
import shutil
for name in ('IPA-NOTICE.txt','IPA-DICT-MIT.txt','GPL-3.0.txt','CMUDICT-IPA-MIT.txt','CMUDICT-LICENSE.txt','SYLLABIFY-MIT.txt'):
    shutil.copyfile(base/'licenses'/name,base/'ipa'/name)
