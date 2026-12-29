'use strict';
/* Everything beside the sessions that belongs on every computer: boat profiles, season days and regatta reports.
   Each one is an online record of its own; the shared list says which there are and what their content hashes to. No DOM. */
(() => {
  const TYPE = 'cloud-doc', AT_ONCE = 4;
  // When something was last stored is not content: storing the same day again changes nothing for the others.
  const STAMPS = ['added', 'updated'];
  const plain = v => v && typeof v === 'object' && !Array.isArray(v);
  const sorted = (key, v) => plain(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v;
  function docText(data) { const bare = {...data}; for (const k of STAMPS) delete bare[k]; return JSON.stringify(bare, sorted); }
  async function docHash(text) {
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(n => n.toString(16).padStart(2, '0')).join('');
  }
  function readDoc(payload, key) {
    if (payload?.type !== TYPE || payload.version !== 1 || payload.key !== key || typeof payload.text !== 'string') throw new Error('De online gegevens zijn niet leesbaar.');
    const data = JSON.parse(payload.text, (k, v) => { if (['__proto__', 'constructor', 'prototype'].includes(k)) throw new Error('De online gegevens zijn niet leesbaar.'); return v; });
    if (!plain(data)) throw new Error('De online gegevens zijn niet leesbaar.');
    return data;
  }
  /* A profile changed on two computers: keep both changes. Where both changed the same setting, the later edit counts. */
  function mergeBoat(ours, theirs, base) {
    const eq = (a, b) => JSON.stringify(a, sorted) === JSON.stringify(b, sorted), later = (ours.updated || 0) > (theirs.updated || 0) ? ours : theirs, out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(ours)])) {
      const pick = eq(ours[k], theirs[k]) || (base && eq(ours[k], base[k])) ? theirs : base && eq(theirs[k], base[k]) ? ours : later;
      if (pick[k] !== undefined) out[k] = pick[k];
    }
    // Applied corrections are a history: neither side's entries may disappear.
    out.calibrationHistory = [...new Map([...(theirs.calibrationHistory || []), ...(ours.calibrationHistory || [])].map(v => [JSON.stringify(v, sorted), v])).values()].sort((a, b) => (a.at || 0) - (b.at || 0));
    out.updated = later.updated; out.revision = Math.max(ours.revision || 1, theirs.revision || 1);
    return out;
  }
  async function eachOf(list, fn) {
    let next = 0, failed = null; // After a failure, let what is under way finish: its result must reach the list.
    await Promise.all(Array.from({length: Math.min(AT_ONCE, list.length)}, async () => {
      while (next < list.length && !failed) try { await fn(list[next++]); } catch (err) { failed ||= err; }
    }));
    if (failed) throw failed;
  }
  /* base: what this computer and the site last had in common, per key. h: hash, n: removals counted, skip: a revision that does
     not fit here, v: the content itself where a merge needs it.
     entries(), setEntries(list): the shared list. fail(text): something that will not succeed by trying again. */
  async function syncDocs({docs, base, entries, setEntries, fail, say}) {
    const kept = (key, data) => docs.keepBase(key) ? JSON.parse(JSON.stringify(data)) : undefined; // A copy: the profile itself is edited in place.
    const dropped = docs.dropped(), local = new Map();
    for (const {key, data} of await docs.list()) { const text = docText(data); local.set(key, {data, text, hash: await docHash(text)}); }
    const online = new Map(entries().map(e => [e.id, e])), removed = [];
    for (const key of dropped) {
      const e = online.get(key);
      if (!e || e.removed || local.has(key)) continue;
      const next = {...e, removed: true, n: e.n + 1}; removed.push(next); online.set(key, next); base.set(key, {h: e.hash, n: next.n});
    }
    if (removed.length) await setEntries(removed);
    docs.clearDropped(dropped);
    const push = [], pull = [], changes = [];
    for (const key of new Set([...local.keys(), ...online.keys()])) {
      const l = local.get(key), e = online.get(key), b = base.get(key);
      if (!e) push.push(key);
      else if (e.removed) {
        if (!l) base.set(key, {h: e.hash, n: e.n});
        // Added again here after the removal, or changed here since: then it stays.
        else if (b?.n === e.n || l.hash !== (b ? b.h : e.hash)) push.push(key);
        else changes.push({key, data: null, was: l.text, base: {h: e.hash, n: e.n}});
      }
      else if (!l) { if (!b || b.skip !== e.rev) pull.push(key); }
      else if (l.hash === e.hash) base.set(key, {h: e.hash, n: e.n, v: kept(key, l.data)});
      else if (b && b.h === e.hash) push.push(key);
      else pull.push(key);
    }
    let again = false, done = 0; const fresh = [];
    const count = () => { if (push.length + pull.length > 1) say(`Boten, seizoen en rapporten bijwerken: ${++done} van ${push.length + pull.length}`); };
    const lasting = err => err.status && ![429, 503, 507].includes(err.status);
    async function read(e) {
      const result = await SL.cloudPull(e.remote), data = readDoc(result.payload, e.id);
      return {data, entry: {...e, rev: result.revision, hash: await docHash(docText(data))}};
    }
    try {
      await eachOf(pull, async key => {
        count(); const l = local.get(key), b = base.get(key);
        let got;
        try { got = await read(online.get(key)); }
        catch (err) { if (!lasting(err) && !/niet leesbaar|JSON/.test(err.message)) throw err; fail(docs.label(key) + ': ' + err.message); return; }
        const {data, entry} = got, own = l && l.hash !== entry.hash && l.hash !== b?.h;
        if (entry.rev !== online.get(key).rev || entry.hash !== online.get(key).hash) fresh.push(entry);
        const result = own ? docs.merge(key, l.data, data, b?.v) : {data};
        if (own) again = true;
        changes.push({key, data: result.data, copy: result.copy, was: l ? l.text : null, base: {h: entry.hash, n: entry.n, rev: entry.rev, v: kept(key, data)}});
      });
    } finally { if (fresh.length) await setEntries(fresh.splice(0)); }
    let waiting = false;
    if (changes.length) {
      const result = await docs.apply(changes, key => base.has(key) || online.has(key));
      for (const c of changes) {
        if (result.applied.has(c.key)) { const {rev, ...common} = c.base; base.set(c.key, common); }
        else if (result.unfit.has(c.key)) base.set(c.key, {...c.base, skip: c.base.rev});
        else waiting = true; // Someone is typing in it; try again later.
      }
      // Something that did not fit may fit now.
      if (changes.some(c => c.data === null && result.applied.has(c.key))) for (const [key, b] of base) if (b.skip) { base.delete(key); again = true; }
    }
    // First what the others did: a day that is already online must not be sent a second time under another name.
    if (push.length && changes.length && !waiting) return {again: true, waiting};
    try {
      await eachOf(push, async key => {
        count(); const e = online.get(key), data = local.get(key).data, text = JSON.stringify(data), hash = await docHash(docText(JSON.parse(text)));
        const remote = e?.remote || SL.newCloudRemote();
        try {
          if (!e) await SL.cloudCreate(remote);
          const {revision} = await SL.cloudPush(remote, {app: 'SailLens', type: TYPE, version: 1, key, text}, e?.rev || 0);
          const entry = {id: key, remote, rev: revision, n: e ? e.n + (e.removed ? 1 : 0) : 0, removed: false, hash};
          fresh.push(entry); base.set(key, {h: hash, n: entry.n, v: docs.keepBase(key) ? JSON.parse(text) : undefined});
        } catch (err) {
          if (err.status === 409) { fresh.push((await read(e)).entry); again = true; } // Changed elsewhere, but not yet in the list.
          else if (lasting(err)) fail(docs.label(key) + ': ' + err.message);
          else throw err;
        }
      });
    } finally { if (fresh.length) await setEntries(fresh); }
    return {again: again && !waiting, waiting};
  }
  Object.assign(SL, {docText, docHash, mergeBoat, syncDocs});
})();
