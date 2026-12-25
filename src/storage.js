'use strict';
/* Persistence adapters. Completion means a committed transaction, not just a successful put request. */
(() => {
  /* A browser refuses one stored value above about 130 MB, and a day of raw log text comes close on its own. Long texts are
     therefore stored as Blobs, which are kept outside the value, and turned back into text when read. */
  const LONG_TEXT = 4e6, PACKED = '__saillensText';
  const plain = v => v && typeof v === 'object' && !ArrayBuffer.isView(v) && (Array.isArray(v) || Object.prototype.toString.call(v) === '[object Object]');
  function packText(value, depth = 0) {
    if (typeof value === 'string') return value.length > LONG_TEXT ? { [PACKED]: new Blob([value]) } : value;
    if (depth > 4 || !plain(value)) return value;
    let copy = null;
    for (const key of Object.keys(value)) { const next = packText(value[key], depth + 1); if (next !== value[key]) { copy ||= Array.isArray(value) ? value.slice() : { ...value }; copy[key] = next; } }
    return copy || value;
  }
  async function unpackText(value, depth = 0) {
    if (depth > 5 || !plain(value)) return value;
    if (value[PACKED]) return value[PACKED].text();
    for (const key of Object.keys(value)) if (plain(value[key])) value[key] = await unpackText(value[key], depth + 1);
    return value;
  }
  function createStore(factory) {
    let opening;
    const open = () => opening || (opening = new Promise((resolve, reject) => {
      const request = factory.open('saillens', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('kv');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Browser storage unavailable.'));
    }).catch(error => { opening = null; throw error; }));
    return {
      async get(key) { const db = await open(); return new Promise((resolve, reject) => {
        const tx = db.transaction('kv'), request = tx.objectStore('kv').get(key);
        tx.oncomplete = () => resolve(unpackText(request.result));
        tx.onabort = tx.onerror = () => reject(tx.error || request.error || new Error('Browser storage read failed.'));
      }); },
      async set(key, value) { return this.setMany([[key, value]]); },
      async getOrSet(key, initial) { const db = await open(), packed = packText(initial); return new Promise((resolve, reject) => {
        const tx = db.transaction('kv','readwrite'), store = tx.objectStore('kv'), read = store.get(key);
        let result;
        read.onsuccess = () => {
          result = read.result;
          if (result === undefined) { result = initial; store.put(packed,key); }
        };
        tx.oncomplete = () => resolve(unpackText(result));
        tx.onabort = tx.onerror = () => reject(tx.error || new Error('de browser kon de gegevens niet wegschrijven.'));
      }); },
      async setMany(entries) { const db = await open(); return new Promise((resolve, reject) => {
        const tx = db.transaction('kv', 'readwrite');
        tx.oncomplete = () => resolve(true);
        tx.onabort = tx.onerror = () => reject(tx.error || new Error('de browser kon de gegevens niet wegschrijven.'));
        for (const [key, value] of entries) tx.objectStore('kv').put(packText(value), key);
      }); }
    };
  }
  function serialWriter(write) {
    let tail = Promise.resolve();
    return value => { const result = tail.then(() => write(value)); tail = result.catch(() => {}); return result; };
  }
  Object.assign(SL, { packText, unpackText, createStore, serialWriter });
})();
