const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const fixture = require('./fixture.cjs');

module.exports = async function folder({browser,origin,out}) {
  const app = await browser.newContext({locale:'zh-CN',baseURL:origin,viewport:{width:1400,height:880},serviceWorkers:'block'});
  app.setDefaultTimeout(9000);
  const errors = [];
  await app.route('**/*',route => {
    const url = route.request().url();
    if (url.startsWith(origin+'/') || /^(data:|blob:)/.test(url)) return route.continue();
    errors.push(url);
    return route.abort();
  });
  const page = await app.newPage();
  page.on('pageerror',e => errors.push(e.message));
  const rows = page.locator('#folder-list .folder-open');
  const names = () => rows.locator('.folder-name').allTextContents();
  const recent = () => page.evaluate(async () => {
    const {shelf} = await import('/reading-store.mjs');
    return Promise.all((await shelf.list()).map(async doc => {
      const source = await shelf.source(doc.id);
      return [doc.filename,source instanceof Blob ? 'copy' : source?.kind];
    }));
  });
  async function read(name,total,kind = '浏览器副本') {
    await page.waitForSelector('#filename:text-is("'+name+'")');
    await page.waitForSelector('#pages:text-is("'+total+'")');
    await page.waitForSelector('#file-kind:text-is("'+kind+'")');
    await page.waitForSelector('.pdf-page[data-page="1"][data-rendered="true"] .textLayer span');
  }
  try {
    await page.goto('/');
    await page.waitForSelector('#sample-badge');
    // Only substitute the native chooser. Exercise real file handles, PDF decoding and storage.
    await page.evaluate(async ([first,second,third]) => {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle('阅读',{create:true});
      const nested = await dir.getDirectoryHandle('教材',{create:true});
      async function write(parent,name,bytes) {
        const file = await parent.getFileHandle(name,{create:true});
        const stream = await file.createWritable();
        await stream.write(new Uint8Array(bytes));
        await stream.close();
      }
      await write(dir,'笔记.pdf',first);
      await write(dir,'说明.pdf.txt',first);
      await write(nested,'笔记.pdf',second);
      await write(nested,'Unit 2.PDF',third);
      window.showDirectoryPicker = async () => dir;
    },[[...fixture(3)],[...fixture(5)],[...fixture(6)]]);
    await page.click('#open-folder');
    await rows.nth(2).waitFor();
    assert.deepEqual((await names()).sort(),['Unit 2.PDF','笔记.pdf','笔记.pdf']);
    assert.deepEqual(await recent(),[]);
    await page.screenshot({path:path.join(out,'folder.png')});
    await page.evaluate(() => {
      window.showDirectoryPicker = async () => { throw new DOMException('Cancelled','AbortError'); };
    });
    await page.click('#change-folder');
    await page.fill('#folder-query','教材');
    assert.deepEqual((await names()).sort(),['Unit 2.PDF','笔记.pdf']);
    const nested = rows.filter({hasText:'笔记.pdf'});
    assert.match(await nested.locator('.folder-path').textContent(),/教材/);
    await nested.click();
    await read('笔记.pdf',5);
    assert.deepEqual(await recent(),[['笔记.pdf','copy']]);
    await page.uncheck('#keep-copy');
    await page.click('#open-folder');
    assert.equal(await rows.locator('.folder-current:visible').count(),1);
    assert.match(await page.textContent('.folder-open[aria-current] .folder-path'),/教材/);
    await page.fill('#folder-query','unit');
    await rows.click();
    await read('Unit 2.PDF',6,'关联原文件');
    assert.deepEqual((await recent()).sort(),[['Unit 2.PDF','file'],['笔记.pdf','copy']]);
    console.log('PASS: folder filtering, duplicate names, cancelled picker, search and per-file copy/link modes');

    await page.check('#keep-copy');
    await page.click('#open-folder');
    await page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('阅读');
      await dir.removeEntry('笔记.pdf');
    });
    await rows.first().click();
    await page.waitForSelector('#folder-status:has-text("无法读取")');
    assert.equal(await page.textContent('#filename'),'Unit 2.PDF');
    await page.fill('#folder-query','missing');
    assert.equal(await page.textContent('#folder-status'),'');
    assert.equal(await rows.count(),0);
    await page.click('#refresh-folder');
    await rows.filter({hasText:'Unit 2.PDF'}).waitFor();
    assert.equal(await rows.count(),2);
    await page.setViewportSize({width:390,height:620});
    assert.ok(await page.evaluate(() => ['.top','#folder-dialog','#folder-list'].every(sel => {
      const node = document.querySelector(sel);
      return node.scrollWidth <= node.clientWidth + 1;
    })));
    await page.setViewportSize({width:1400,height:880});
    await page.evaluate(() => {
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('空目录',{create:true});
    });
    await page.click('#change-folder');
    await page.locator('#folder-dialog').getByText(/没有|未找到|暂无/).first().waitFor();
    assert.equal(await rows.count(),0);
    assert.equal(await page.textContent('#filename'),'Unit 2.PDF');
    await page.click('#folder-dialog [data-close]');
    await page.reload();
    await read('Unit 2.PDF',6,'关联原文件');
    console.log('PASS: missing file, refresh, narrow layout and empty folder preserve the current PDF');

    const dir = path.join(out,'兼容模式');
    await fs.mkdir(path.join(dir,'子目录'),{recursive:true});
    await fs.writeFile(path.join(dir,'说明.txt'),'test');
    await fs.writeFile(path.join(dir,'子目录','练习.PDF'),fixture(4));
    // Drag a real test directory through Chromium, including its native file handles.
    const session = await app.newCDPSession(page);
    for (const type of ['dragEnter','dragOver','drop']) {
      await session.send('Input.dispatchDragEvent',{type,x:200,y:250,data:{items:[],files:[dir],dragOperationsMask:1}});
    }
    await session.detach();
    await rows.filter({hasText:'练习.PDF'}).waitFor();
    assert.deepEqual(await names(),['练习.PDF']);
    await page.press('#folder-query','Enter');
    await read('练习.PDF',4);
    console.log('PASS: drag a local directory and open the only PDF with Enter');

    await fs.writeFile(path.join(dir,'子目录','第 2 课.pdf'),fixture(7));
    await page.addInitScript(() => { delete window.showDirectoryPicker; });
    await page.reload();
    await read('练习.PDF',4);
    const [picker] = await Promise.all([page.waitForEvent('filechooser'),page.click('#open-folder')]);
    assert.equal(await picker.element().getAttribute('id'),'folder-input');
    await picker.setFiles(dir);
    await rows.nth(1).waitFor();
    assert.deepEqual((await names()).sort(),['第 2 课.pdf','练习.PDF']);
    const lesson = rows.filter({hasText:'第 2 课.pdf'});
    assert.match(await lesson.locator('.folder-path').textContent(),/子目录/);
    await lesson.click();
    await read('第 2 课.pdf',7);
    assert.deepEqual(errors,[]);
    console.log('PASS: webkitdirectory opens nested local files');
  } catch (e) {
    await page.screenshot({path:path.join(out,'folder-error.png')}).catch(()=>{});
    console.error(errors);
    throw e;
  } finally { await app.close(); }
};
