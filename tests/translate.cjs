// Start the real server with an in-memory stand-in for the external provider.
// No provider credentials or external connection are used.
const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const temp = path.join(root,'tmp','pdf-vocab');
fs.mkdirSync(temp,{recursive:true});
for (const key of ['TMP','TEMP','TMPDIR']) process.env[key] = temp;
for (const key of ['XDG_CACHE_HOME','NODE_COMPILE_CACHE','PLAYWRIGHT_BROWSERS_PATH']) process.env[key]=path.join(temp,key);
const {chromium} = require('playwright-core');
const out = fs.mkdtempSync(path.join(temp,'translation-'));
const origin = 'http://localhost:8765';
const savedFetch = global.fetch;
const sent = [];
const fake = require('node:crypto').randomUUID() + ':fx';
let context;
async function test() {
  if (await savedFetch(origin + '/api/status').then(()=>true,()=>false)) throw Error('请先停止本地服务。');
  process.env.DEEPL_AUTH_KEY = fake;
  global.fetch = async (url, options) => {
    sent.push({url, body:JSON.parse(options.body), auth: options.headers.Authorization === 'DeepL-Auth-Key ' + fake});
    return Response.json({translations:[{text:'模拟译文'}]});
  };
  await import('../server.mjs');
  const executablePath = process.env.APP_BROWSER || [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  ].find(f=>fs.existsSync(f));
  context = await chromium.launchPersistentContext(path.join(out,'profile'), {
    executablePath,headless:true,viewport:{width:1440,height:900},
    downloadsPath:path.join(out,'downloads'), artifactsDir:path.join(out,'artifacts'),
    tracesDir:path.join(out,'traces'), args:['--no-proxy-server','--disable-breakpad',
      '--disable-background-networking','--disable-crash-reporter',
      '--disk-cache-dir='+path.join(out,'cache'),'--crash-dumps-dir='+path.join(out,'dumps')]
  });
  await context.route('**/*', route => route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
  const page = context.pages()[0];
  page.setDefaultTimeout(7000);
  await page.goto(origin);
  await page.waitForSelector('.pdf-page[data-page="1"][data-rendered="true"] .textLayer span:has-text("forest")');
  const visible = await page.evaluate(async()=>await (await fetch('/api/status')).json());
  assert.deepEqual(visible,{online:true});
  const box=await page.locator('.pdf-page').first().boundingBox();
  await page.mouse.dblclick(box.x+221,box.y+375);
  await page.waitForSelector('.choice');
  await page.fill('#sentence','This field must not leave the browser.');
  await page.fill('#definition','保留我的修改');
  assert.equal(sent.length,0);
  assert.match(await page.innerText('#online-notice'),/发送给 DeepL.*个人信息/);
  assert.equal(await page.getAttribute('#online-notice a','href'),'https://www.deepl.com/en/privacy');
  assert.equal(await page.getAttribute('#online-notice a','rel'),'noopener noreferrer');
  await page.click('#online');
  await page.waitForSelector('.choice:has-text("模拟译文")');
  assert.deepEqual(sent,[{url:'https://api-free.deepl.com/v2/translate',auth:true,
    body:{text:['forest'],source_lang:'EN',target_lang:'ZH-HANS'}}]);
  assert.equal(await page.inputValue('#definition'),'保留我的修改');
  assert.ok(!(await page.content()).includes(fake));
  console.log('PASS: simulated DeepL, explicit click, only selection, server-side credentials, manual edit preserved');
}
test().then(()=>0, e=>{ console.error(e);return 1; }).then(async code=>{
  if(context) await context.close();
  process.exit(code);
});
