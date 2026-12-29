'use strict';
/* The shared list of this site. It is an ordinary online record that lists the sessions, boats, season days
   and regatta reports with their keys. Whoever is logged in works with all of them, on every computer. The server gives its key in exchange for the team password; the browser keeps the key, not the password. */
(() => {
  const KEY = 'cloud:library', TYPE = 'cloud-library', MAX = 5000, ROOM = 400e6;
  const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
  const count = v => Number.isSafeInteger(v) && v >= 0;
  // Everyone who is logged in can write the index: keep only fields with the expected shape.
  function readIndex(payload) {
    if (payload === null) return {entries: [], docs: []};
    // Version 1 held only sessions. A page that still knows only that version must not write over the rest.
    if (payload?.type !== TYPE || ![1, 2].includes(payload.version) || !Array.isArray(payload.entries) || payload.entries.length > MAX ||
        (payload.docs !== undefined && (!Array.isArray(payload.docs) || payload.docs.length > MAX)))
      throw new Error('De online sessielijst is niet leesbaar.');
    const text = v => typeof v === 'string' ? v.slice(0, 200) : '';
    const common = (e, longest) => {
      if (!e || typeof e.id !== 'string' || !e.id || e.id.length > longest || !idPattern.test(e.remote?.id) ||
          !/^[A-Za-z0-9_-]{43}$/.test(e.remote?.token) || !count(e.rev) || !count(e.n)) throw new Error('De online sessielijst is beschadigd.');
      return {id: e.id, remote: {id: e.remote.id, token: e.remote.token}, rev: e.rev, n: e.n, removed: e.removed === true};
    };
    const docs = (payload.docs || []).map(e => {
      if (!/^[0-9a-f]{64}$/.test(e?.hash) || !/^(boat|day|report):./.test(e.id)) throw new Error('De online sessielijst is beschadigd.');
      return {...common(e, 400), hash: e.hash};
    });
    const entries = payload.entries.map(e => {
      // gone: deleted everywhere. Only removed: taken off the list, while computers that have it keep it.
      return {...common(e, 100), gone: e.removed === true && e.gone === true,
        name: text(e.name), boat: text(e.boat), start: Number.isFinite(e.start) && Math.abs(e.start) < 8e15 ? e.start : null,
        duration: Number.isFinite(e.duration) && e.duration > 0 ? e.duration : 0};
    });
    return {entries, docs};
  }
  // n counts removals and restores; rev is the session revision on the server. Neither depends on a computer's clock.
  function mergeIndex(ours, theirs) {
    const all = new Map(theirs.map(e => [e.id, e]));
    for (const e of ours) {
      const other = all.get(e.id);
      if (!other || e.n > other.n || (e.n === other.n && e.rev > other.rev)) all.set(e.id, e);
    }
    return [...all.values()];
  }
  const same = (a, b) => {
    const key = list => JSON.stringify([...list].sort((x, y) => x.id < y.id ? -1 : 1)
      .map(e => [e.id, e.remote.id, e.rev, e.n, e.removed, !!e.gone, e.name, e.boat, e.start, e.duration, e.hash]));
    return key(a) === key(b);
  };
  function createCloudLibrary({db, cloud, docs, sessions, boats, currentId, forget, flushLocal, changed, progress}) {
    // base is kept per tab: a tab with older data must not mistake that for an edit.
    let base = new Map(), baseList = '', settled = false, pending = false, room = true;
    const removing = new Set();
    let state = null, chain = Promise.resolve(), timer, message = '', running = false, failures = [];
    const online = location.protocol === 'https:' || location.protocol === 'http:', hosted = () => online;
    const say = text => { message = text; progress?.(); };
    function locked(fn) {
      const next = chain.catch(() => {}).then(() => {
        const run = async () => { state = await db.get(KEY) || null; if (state) state.docs ||= []; return fn(); };
        return globalThis.navigator?.locks ? navigator.locks.request('saillens:library', run) : run();
      });
      chain = next; return next;
    }
    async function save(next) { await db.set(KEY, next); state = next; }
    const live = () => (state?.remote ? state.entries : []).filter(e => !e.removed);
    const entry = id => state?.remote && state.entries.find(e => e.id === id);
    const mine = s => !s.demo && s.duration > 0;
    const wanted = () => sessions().filter(s => mine(s) && !entry(s.id)?.removed && !removing.has(s.id));
    async function login(password) {
      const response = await fetch('/api/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({password}),
        cache: 'no-store', credentials: 'omit', redirect: 'error'});
      const reply = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof reply?.error === 'string' ? reply.error : 'Inloggen lukt nu niet.');
      if (!idPattern.test(reply?.id) || !/^[A-Za-z0-9_-]{43}$/.test(reply?.token)) throw new Error('De online sessielijst is niet leesbaar.');
      const remote = {id: reply.id, token: reply.token};
      await locked(async () => {
        const known = state?.listId === remote.id;
        await save({remote, listId: remote.id, revision: 0, entries: known ? state.entries : [], docs: known ? state.docs : [], base: known ? state.base : {}, waiting: false});
      });
      // Ask the browser not to clear this site's storage when the disk fills up.
      globalThis.navigator?.storage?.persist?.().catch(() => {});
      pending = true; say(''); changed?.(); await sync();
    }
    async function logout() {
      clearTimeout(timer);
      await locked(async () => { if (state) await save({...state, remote: null, listId: '', revision: 0, entries: [], docs: [], base: {}, waiting: false}); });
      failures = []; say(''); changed?.();
    }
    async function pull() {
      const latest = await SL.cloudVersion(state.remote);
      if (latest.revision <= state.revision) return;
      const result = await SL.cloudPull(state.remote), index = readIndex(result.payload);
      const entries = mergeIndex(state.entries, index.entries), list = mergeIndex(state.docs, index.docs), news = !same(entries, state.entries);
      if (!same(list, state.docs)) settled = false;
      await save({...state, revision: result.revision, entries, docs: list, waiting: !same(entries, index.entries) || !same(list, index.docs)});
      if (news) changed?.();
    }
    async function push() {
      for (let attempt = 0; state.waiting; attempt++) {
        try {
          const payload = {app: 'SailLens', type: TYPE, version: 2, entries: state.entries, docs: state.docs};
          const result = await SL.cloudPush(state.remote, payload, state.revision);
          await save({...state, revision: result.revision, waiting: false});
        } catch (err) {
          if (err.status !== 409 || attempt >= 5) throw err;
          await pull(); // Another computer added a session at the same moment.
        }
      }
    }
    async function setEntries(changes) {
      const entries = mergeIndex(changes, state.entries);
      if (same(entries, state.entries)) return;
      await save({...state, entries, waiting: true}); changed?.();
    }
    async function setDocs(changes) {
      const list = mergeIndex(changes, state.docs);
      if (!same(list, state.docs)) await save({...state, docs: list, waiting: true});
    }
    async function syncDocs() {
      if (baseList !== state.listId) { base = new Map(Object.entries(state.base || {})); baseList = state.listId; settled = false; }
      if (settled) return;
      settled = true; // An edit during the rounds below clears it again.
      let result = {again: true};
      try {
        for (let round = 0; result.again && round < 4; round++) {
          result = await SL.syncDocs({docs, base, entries: () => state.docs, setEntries: setDocs, fail: text => failures.push(text), say});
        }
      } catch (err) { settled = false; throw err; }
      finally { await save({...state, base: Object.fromEntries(base)}); }
      if (result.waiting || result.again || failures.length) settled = false;
      await push();
    }
    const keepAway = err => !err.status || [429, 503, 507].includes(err.status);
    /* Sessions deleted elsewhere leave this computer too, unless something here was never sent. */
    async function clearGone() {
      for (const e of state.entries) {
        if (!e.gone || currentId() === e.id || !sessions().some(s => s.id === e.id)) continue;
        const record = await cloud.record(e.id);
        if (record?.remote.id === e.remote.id && cloud.clean(e.id, record)) { await forget(e.id); changed?.(); }
      }
    }
    /* Keep a copy of every session here, so that the work goes on without a connection. */
    async function download() {
      if (globalThis.navigator?.connection?.saveData) return;
      const list = [];
      for (const e of live()) {
        if (removing.has(e.id) || currentId() === e.id) continue;
        if (!sessions().some(s => s.id === e.id)) { list.push(e); continue; }
        const record = await cloud.record(e.id);
        if (record?.remote.id === e.remote.id && record.revision < e.rev && cloud.clean(e.id, record)) list.push(e);
      }
      list.sort((a, b) => (b.start || 0) - (a.start || 0)); room = true;
      for (const [i, e] of list.entries()) {
        if (removing.has(e.id)) continue;
        const space = await globalThis.navigator?.storage?.estimate?.().catch(() => null);
        if (space?.quota && space.quota - space.usage < ROOM) { room = false; return; }
        say(`Sessie ${i + 1} van ${list.length} ophalen: ${e.name}`);
        try { if (await cloud.fetchQuietly(e.id, e.remote)) changed?.(); }
        catch (err) {
          if (err.name === 'QuotaExceededError') { room = false; return; }
          failures.push(e.name + ': ' + err.message); if (keepAway(err)) throw err;
        }
      }
    }
    function sync() {
      clearTimeout(timer);
      return locked(async () => {
        if (!state?.remote || !hosted()) return;
        running = true; pending = false; failures = [];
        try {
          await pull(); await push();
          await flushLocal?.();
          await syncDocs();
          const list = wanted(); let at = 0;
          for (const s of list) {
            at++;
            let record = await cloud.record(s.id);
            if (!record || cloud.waiting(s.id, record)) {
              say(`Sessie ${at} van ${list.length} online zetten: ${s.name}`);
              try { record = await cloud.share(s.id); }
              catch (err) {
                failures.push(s.name + ': ' + err.message);
                // Without a connection or space the next session will not succeed either.
                if (keepAway(err)) throw err;
                continue;
              }
            }
            if (!record?.revision || !sessions().some(x => x.id === s.id)) continue; // Deleted while it was being sent.
            const old = entry(s.id);
            const row = sessions().find(x => x.id === s.id) || s;
            const next = {id: s.id, remote: record.remote, rev: record.revision, n: old?.n || 0, removed: false, gone: false, name: row.name,
              boat: boats().find(b => b.id === row.boatId)?.name || '', start: row.start ?? null, duration: row.duration};
            if (!old || next.rev > old.rev) { await setEntries([next]); await push(); }
          }
          await clearGone(); await download();
          if (!settled) pending = true;
          say(room ? '' : 'Er is weinig ruimte in deze browser. Oudere sessies blijven op de site en worden opgehaald als je ze opent.');
        } catch (err) {
          if (err.status === 401 || err.status === 404) { // The team password was changed.
            await save({...state, remote: null}); say('Log opnieuw in met het teamwachtwoord.'); changed?.(); return;
          }
          pending = true; say('Synchronisatie uitgesteld. ' + (err.message || 'Controleer je verbinding.'));
          if (!err.status || err.status === 429 || err.status >= 500) schedule(err.status === 507 ? 600000 : 60000);
          throw err;
        } finally { running = false; progress?.(); }
      });
    }
    function schedule(delay = 3000) { if (!state?.remote || !hosted()) return; clearTimeout(timer); timer = setTimeout(() => sync().catch(() => {}), delay); }
    /* gone: delete it everywhere instead of only taking it off the list. */
    async function setRemoved(id, removed, gone = false) {
      if (removed) removing.add(id);
      try {
        await locked(async () => {
          const old = entry(id); if (!old || old.removed === removed) return;
          await setEntries([{...old, removed, gone: removed && gone, n: old.n + 1}]);
          // A session that is put back brings its season day along.
          const day = state.docs.find(e => e.id === 'day:' + id);
          if (!removed && old.gone && day?.removed) { base.delete(day.id); settled = false; await setDocs([{...day, removed: false, n: day.n + 1}]); }
        });
      } finally { removing.delete(id); }
      await sync();
    }
    // Boats, season days or reports changed here.
    const dayRemoved = id => !!state?.remote && state.docs.some(e => e.id === 'day:' + id && e.removed);
    function noticed() { settled = false; if (state?.remote && hosted()) { pending = true; schedule(); progress?.(); } }
    async function init() {
      state = await db.get(KEY) || null; if (state) state.docs ||= [];
      if (!hosted()) return;
      const revisit = () => { if (state?.remote && !running && !document.hidden && navigator.onLine !== false) schedule(500); };
      window.addEventListener('online', revisit); window.addEventListener('focus', revisit);
      window.setInterval(revisit, 60000);
      pending = !!state?.remote; if (pending) changed?.();
      if (navigator.onLine !== false) await sync().catch(() => {});
    }
    return {init, login, logout, sync, setRemoved, noticed, dayRemoved, entry, entries: live, hosted,
      committed(id) { const s = sessions().find(x => x.id === id); if (s && mine(s) && state?.remote) { pending = true; schedule(); } },
      uploaded() { if (state?.remote && !running) schedule(500); },
      info: () => ({active: !!state?.remote, online: live().length, removed: (state?.remote ? state.entries : []).filter(e => e.removed),
        running, pending, message, failures})};
  }
  Object.assign(SL, {createCloudLibrary, mergeLibraryIndex: mergeIndex, readLibraryIndex: readIndex});
})();
