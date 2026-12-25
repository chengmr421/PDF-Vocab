// Reading data has its own database. Opening it never upgrades the vocabulary database.
let connection;
async function database() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const req = indexedDB.open('pdf-vocab-reading', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('documents', {keyPath: 'id'});
        db.createObjectStore('sources');
        const marks = db.createObjectStore('bookmarks', {keyPath: 'key'});
        marks.createIndex('book', 'book');
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); connection = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
    connection.catch(() => { connection = null; });
  }
  return connection;
}

async function transaction(stores, mode, fn) {
  const db = await database();
  return new Promise((resolve,reject) => {
    const tx = db.transaction(stores,mode);
    tx.onabort = () => reject(tx.error || Error('无法保存阅读数据'));
    try {
      const request = fn(...stores.map(name => tx.objectStore(name)));
      tx.oncomplete = () => resolve(request?.result);
    } catch (error) { tx.abort(); reject(error); }
  });
}

// Keep one lifetime across ordinary reopens and renames. Removing and then
// reopening the same bytes must never revive an older tab's write permission.
export const lifetime = meta => meta?.lifetime || 'legacy';
export const shelf = {
  list: () => transaction(['documents'],'readonly',s=>s.getAll()),
  get: id => transaction(['documents'],'readonly',s=>s.get(id)),
  source: id => transaction(['sources'],'readonly',s=>s.get(id)),
  put: (meta,source) => transaction(['documents','sources'],'readwrite',(docs,files)=>{
    const previous = docs.get(meta.id);
    const saved = {};
    previous.onsuccess = () => {
      saved.result = previous.result ? lifetime(previous.result) : crypto.randomUUID();
      docs.put({...meta,lifetime:saved.result});
    };
    if (source) files.put(source,meta.id);
    else files.delete(meta.id);
    return saved;
  }),
  touch: (meta,opened) => transaction(['documents'],'readwrite',s=>{
    const req = s.get(meta.id);
    const saved = {};
    req.onsuccess = () => {
      if (!req.result || lifetime(req.result) !== lifetime(meta)) return;
      saved.result = lifetime(req.result);
      s.put({...req.result, opened});
    };
    return saved;
  }),
  remove: meta => transaction(['documents','sources','bookmarks'],'readwrite',(docs,files,marks)=>{
    const {id} = meta, removed = {result:false};
    const current = docs.get(id);
    current.onsuccess = () => {
      if (!current.result || lifetime(current.result) !== lifetime(meta)) return;
      docs.delete(id);
      files.delete(id);
      const keys = marks.index('book').getAllKeys(id);
      keys.onsuccess = () => { for (const key of keys.result) marks.delete(key); };
      removed.result = true;
    };
    return removed;
  }),
  marks: id => transaction(['bookmarks'],'readonly',s=>s.index('book').getAll(id)),
  saveMark: (mark,expected,renaming) => transaction(['documents','bookmarks'],'readwrite',(docs,marks)=>{
    const saved = {result:false};
    function save() {
      if (!renaming) {
        marks.add(mark);
        saved.result = true;
        return;
      }
      const old = marks.get(mark.key);
      old.onsuccess = () => {
        if (old.result?.book !== mark.book) return;
        marks.put({...old.result,title:mark.title});
        saved.result = true;
      };
    }
    if (mark.book === 'sample') save();
    else {
      const doc = docs.get(mark.book);
      doc.onsuccess = () => {
        if (doc.result && lifetime(doc.result) === expected) save();
      };
    }
    return saved;
  }),
  removeMark: key => transaction(['bookmarks'],'readwrite',s=>s.delete(key))
};

// Small view states are synchronous so a last scroll can be saved even on pagehide.
// The keys contain a full content digest, never a filename or an absolute path.
const prefix = 'pdf-vocab:reading:';
export const prefs = {
  get(key) {
    try { return JSON.parse(localStorage.getItem(prefix + key)); } catch { return null; }
  },
  set(key, value) {
    try {
      if (value == null) localStorage.removeItem(prefix + key);
      else localStorage.setItem(prefix + key, JSON.stringify(value));
      return true;
    } catch { return false; }
  }
};
export function getPosition(id) {
  const p = prefs.get('position:' + id);
  if (!p || !Number.isInteger(p.page) || p.page < 1 ||
      !Number.isFinite(p.offset) || !Number.isFinite(p.x)) return null;
  return p;
}
// A tab can be suspended between deleting a document and clearing local
// storage. Check the document before restoring a saved position on reopen.
export async function resumePosition(id) {
  const point = getPosition(id);
  if (!point || id === 'sample') return point;
  const meta = await shelf.get(id).catch(() => null);
  return meta && lifetime(meta) === lifetime(point) ? point : null;
}
export function onPositionRemoved(callback) {
  const start = prefix + 'position:';
  window.addEventListener('storage', e => {
    if (e.key?.startsWith(start) && e.newValue === null) {
      const id = e.key.slice(start.length);
      let previous;
      try { previous = JSON.parse(e.oldValue); } catch { return; }
      callback(id,lifetime(previous));
    }
  });
}
export async function fingerprint(data) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
