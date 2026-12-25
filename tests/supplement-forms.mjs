// Dictionary excerpts/expected values: Open Dictionary v2.0 (ahpxex), English Wiktionary contributors via Wiktextract; CC BY-SA 4.0, selected/reformatted for tests. See scripts/open-dictionary/NOTICE.txt and CC-BY-SA-4.0.txt. ECDICT excerpts: Copyright (c) 2025 Linwei, MIT (public/dictionary/LICENSE). Supplement excerpts: MIT (ChatGPT additions, chengmr421). Test code is separately MIT.
// Offline regression set for the 173 lookups that had no usable sense.
// Entries are query=expected headword. Standalone queries must not redirect.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {shardOf} from '../public/core.mjs';

const forms = `
adlayers=adlayer|afkacs=afkac|akawaios=akawaio|alaskan pipelines=alaskan pipeline
alderdices=alderdice|amanaties=amanaty|american fries=american fried potatoes|ammounts=ammount
apuans=apuan|auntients=auntient|autogenicss=autogenics|batelles=batelle|batuss=batus|bcabs=bcab
beigeys=beigey|bejeezuss=bejeezus|belauans=belauan|binzuke=bintsuke|blammoes=blammo|bleughs=bleugh
boipatongs=boipatong|bolti=bolty|bouyants=bouyant|breastshots=breastshot|brettices=brettice
bridgettines=bridgettine|brithers=brither|broecks=broeck|bucalemo=bucalemu|bufuss=bufus
buggerations=buggeration|castenadas=castenada|castratrices=castratrix|ccops=ccop|cdpas=cdpa
challows=challow|chimarikoes=chimariko|chories=chory|ciarraighe=ciarraige|clannies=clanny|claviest
condries=condry|cracows=cracow|crapnesses=crapness|creaunces=creaunce|crosers=croser|croutes=croute
dataterms=dataterm|datecs=datec|dicops=dicop|diff-locks=diff-lock|doots=doot|drawnes=drawne
ectas=ecta|eglafs=eglaf|elite guard|epyxes=epyx|eytans=eytan|fednets=fednet
flabergastation=flabbergastation|fordices=fordice|fro-ings=fro-ing|fuddies=fuddy|gedans=gedan
giannas=gianna|gobblas=gobbla|googlability=googleability|gregarians=gregarian|gurbirs=gurbir
guuss=guus|head-bangs=head-bang|hepatitis delta virus=delta virus|hlaos=hlao|hoages=hoage
homonculuss=homonculus|hostiers=hostier|houes=houe|howfields=howfield|iamcrs=iamcr
interunions=interunion|isqls=isql|kashoggis=kashoggi|kasls=kasl|kerpows=kerpow|kerrangs=kerrang
kouses=kouse|ladylands=ladyland|laithes=laithe|leetles=leetle|leukocyto-=leucocyt-|linguss=lingus
loughts=lought|magdelenes=magdelene|mechitar=mkhitar|merdles=merdle|mnages=mnage|moanies=moany
modcomps=modcomp|mribs=mrib|muthafuckas=muthafucka|mytilids=mytilid|nahers=naher
nationauxes=nationaux|niggahs=niggah|nignogs=nignog|of-ings=of-ing|panorpoids=panorpoid|patars=patar
phalsas=phalsa|phasianids=phasianid|piggledies=piggledy|poites=poite|ponens|pooeys=pooey
pooftas=poofta|premeals=premeal|pulfords=pulford|qayyums=qayyum|ranhs=ranh|raznjatovics=raznjatovic
regalians=regalian|ruderies=rudery|rysbracks=rysbrack|salkevers=salkever|scheiss=scheisse
schlongs=schlong|schnitkes=schnitke|seneschalships=seneschalship|sgses-s|shankweilers=shankweiler
shunamites=shunamite|similias=similia|sloches=sloch|snsosts-s|sospsts-s|sowbanes=sowbane
sphecoids=sphecoid|starfuckers=starfucker|stsesns-s|substitions=substition|surtseyans=surtseyan
tartinesses=tartiness|theodoms=theodom|thrupennies=thrupenny|thruppennies=thruppenny
timonise=timonize|torygraphs=torygraph|triffics=triffic|tripperies=trippery|troffs=troff
turnixes=turnix|twitchets=twitchet|ukpoes=ukpo|unicomps=unicomp|unistars=unistar|urrghs=urrgh
vernages=vernage|volids=volid|voulds=vould|watirs=watir|whaddyas=whaddya|wheers=wheer|whooos=whooo
whoooshes=whooosh|whoopies=whoopie|wodehousians=wodehousian|wolches=wolch|worties=worty
ximenas=ximena|yankies=yankie|ysterbossie=ysterbos|zardaris=zardari|zubizarettas=zubizaretta
`.trim().split(/\||\r?\n/).map(pair=>pair.split('='));

export function checkWordForms(dir) {
  assert.equal(new Set(forms.map(([term])=>term)).size,173);
  const shards = new Map();
  function read(word) {
    const id = shardOf(word);
    if (!shards.has(id)) shards.set(id,JSON.parse(gunzipSync(readFileSync(join(dir,id+'.json.gz')))));
    return shards.get(id)[word];
  }
  for (const [form,lemma] of forms) {
    assert.equal(read(form)?.lemma,lemma,form);
    const key = lemma || form;
    const entry = read(key);
    assert.ok(entry?.add?.length,key);
    assert.ok(!entry.lemma,key);
    for (const [part,,gloss,source] of entry.add) {
      assert.ok(part && /\p{Script=Han}/u.test(gloss),key);
      assert.equal(source,'assistant',key);
    }
  }
  assert.match(read('adlayer').add[0][2],/吸附层/);
  assert.match(read('ponens').add[0][2],/肯定前件/);
  assert.match(read('claviest').add[0][1],/误形/);
  assert.match(read('mnage').add[0][1],/疑似/);
  assert.deepEqual(read('elite guard').add.map(s=>s[1]),['','历史']);
  console.log('PASS: all 173 previously empty word forms resolve to their expected Chinese entries');
}
