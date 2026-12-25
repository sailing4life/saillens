'use strict';
/* The shared session list of this site. It is an ordinary online record that lists the sessions and
   their keys. The server gives its key in exchange for the team password; the browser keeps the key, not the password. */
(() => {
  const KEY = 'cloud:library', TYPE = 'cloud-library', MAX = 5000;
  const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
  const count = v => Number.isSafeInteger(v) && v >= 0;
  // Everyone who is logged in can write the index: keep only fields with the expected shape.
  function readIndex(payload) {
    if (payload === null) return {entries: []};
    if (payload?.type !== TYPE || payload.version !== 1 || !Array.isArray(payload.entries) || payload.entries.length > MAX)
      throw new Error('De online sessielijst is niet leesbaar.');
    const text = v => typeof v === 'string' ? v.slice(0, 200) : '';
    const entries = payload.entries.map(e => {
      if (!e || typeof e.id !== 'string' || !e.id || e.id.length > 100 || !idPattern.test(e.remote?.id) ||
          !/^[A-Za-z0-9_-]{43}$/.test(e.remote?.token) || !count(e.rev) || !count(e.n)) throw new Error('De online sessielijst is beschadigd.');
      return {id: e.id, remote: {id: e.remote.id, token: e.remote.token}, rev: e.rev, n: e.n, removed: e.removed === true,
        name: text(e.name), boat: text(e.boat), start: Number.isFinite(e.start) && Math.abs(e.start) < 8e15 ? e.start : null,
        duration: Number.isFinite(e.duration) && e.duration > 0 ? e.duration : 0};
    });
    return {entries};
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
      .map(e => [e.id, e.remote.id, e.rev, e.n, e.removed, e.name, e.boat, e.start, e.duration]));
    return key(a) === key(b);
  };
  function createCloudLibrary({db, cloud, sessions, boats, flushLocal, changed, progress}) {
    let state = null, chain = Promise.resolve(), timer, message = '', running = false, failures = [];
    const online = location.protocol === 'https:' || location.protocol === 'http:', hosted = () => online;
    const say = text => { message = text; progress?.(); };
    function locked(fn) {
      const next = chain.catch(() => {}).then(() => {
        const run = async () => { state = await db.get(KEY) || null; return fn(); };
        return globalThis.navigator?.locks ? navigator.locks.request('saillens:library', run) : run();
      });
      chain = next; return next;
    }
    async function save(next) { await db.set(KEY, next); state = next; }
    const live = () => (state?.remote ? state.entries : []).filter(e => !e.removed);
    const entry = id => state?.remote && state.entries.find(e => e.id === id);
    // A boat chosen here, or one that already has sessions on the site under the same name.
    const nameOf = boatId => (boats().find(b => b.id === boatId)?.name || '').trim().toLowerCase();
    const linked = boatId => !!state?.remote && (state.boatIds.includes(boatId) ||
      (!!nameOf(boatId) && live().some(e => e.boat.trim().toLowerCase() === nameOf(boatId))));
    const wanted = () => sessions().filter(s => !s.demo && s.duration > 0 && linked(s.boatId) && !entry(s.id)?.removed);
    async function login(password) {
      const response = await fetch('/api/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({password}),
        cache: 'no-store', credentials: 'omit', redirect: 'error'});
      const reply = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof reply?.error === 'string' ? reply.error : 'Inloggen lukt nu niet.');
      if (!idPattern.test(reply?.id) || !/^[A-Za-z0-9_-]{43}$/.test(reply?.token)) throw new Error('De online sessielijst is niet leesbaar.');
      const remote = {id: reply.id, token: reply.token};
      await locked(async () => {
        const known = state?.listId === remote.id;
        await save({remote, listId: remote.id, revision: 0, boatIds: state?.boatIds || [], entries: known ? state.entries : [], waiting: false});
      });
      say(''); changed?.(); await sync();
    }
    async function logout() {
      clearTimeout(timer);
      await locked(async () => { if (state) await save({...state, remote: null, listId: '', revision: 0, entries: [], waiting: false}); });
      failures = []; say(''); changed?.();
    }
    async function pull() {
      const latest = await SL.cloudVersion(state.remote);
      if (latest.revision <= state.revision) return;
      const result = await SL.cloudPull(state.remote), index = readIndex(result.payload);
      const entries = mergeIndex(state.entries, index.entries), news = !same(entries, state.entries);
      await save({...state, revision: result.revision, entries, waiting: !same(entries, index.entries)});
      if (news) changed?.();
    }
    async function push() {
      for (let attempt = 0; state.waiting; attempt++) {
        try {
          const payload = {app: 'SailLens', type: TYPE, version: 1, entries: state.entries};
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
    function sync() {
      clearTimeout(timer);
      return locked(async () => {
        if (!state?.remote || !hosted()) return;
        running = true; failures = [];
        try {
          await pull(); await push();
          await flushLocal?.();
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
                if (!err.status || [429, 503, 507].includes(err.status)) throw err;
                continue;
              }
            }
            if (!record?.revision) continue;
            const old = entry(s.id);
            const row = sessions().find(x => x.id === s.id) || s;
            const next = {id: s.id, remote: record.remote, rev: record.revision, n: old?.n || 0, removed: false, name: row.name,
              boat: boats().find(b => b.id === row.boatId)?.name || '', start: row.start ?? null, duration: row.duration};
            if (!old || next.rev > old.rev) { await setEntries([next]); await push(); }
          }
          say('');
        } catch (err) {
          if (err.status === 401 || err.status === 404) { // The team password was changed.
            await save({...state, remote: null}); say('Log opnieuw in met het teamwachtwoord.'); changed?.(); return;
          }
          say('Synchronisatie uitgesteld. ' + (err.message || 'Controleer je verbinding.'));
          if (!err.status || err.status === 429 || err.status >= 500) schedule(err.status === 507 ? 600000 : 60000);
          throw err;
        } finally { running = false; progress?.(); }
      });
    }
    function schedule(delay = 3000) { clearTimeout(timer); timer = setTimeout(() => sync().catch(() => {}), delay); }
    async function addBoat(boatId) {
      await locked(async () => { if (state && !state.boatIds.includes(boatId)) await save({...state, boatIds: [...state.boatIds, boatId]}); });
      changed?.(); await sync();
    }
    async function setRemoved(id, removed) {
      await locked(async () => {
        const old = entry(id); if (!old || old.removed === removed) return;
        await setEntries([{...old, removed, n: old.n + 1}]);
      });
      await sync();
    }
    async function init() {
      state = await db.get(KEY) || null;
      if (!hosted()) return;
      const revisit = () => { if (state?.remote && !running && !document.hidden && navigator.onLine !== false) schedule(500); };
      window.addEventListener('online', revisit); window.addEventListener('focus', revisit);
      window.setInterval(revisit, 60000);
      if (state?.remote) changed?.();
      if (navigator.onLine !== false) await sync().catch(() => {});
    }
    return {init, login, logout, sync, addBoat, setRemoved, linked, entry, entries: live, hosted,
      committed(id) { const s = sessions().find(x => x.id === id); if (s && !s.demo && linked(s.boatId)) schedule(); },
      uploaded() { if (state?.remote && !running) schedule(500); },
      info: () => ({active: !!state?.remote, online: live().length, removed: (state?.remote ? state.entries : []).filter(e => e.removed),
        running, message, failures})};
  }
  Object.assign(SL, {createCloudLibrary, mergeLibraryIndex: mergeIndex, readLibraryIndex: readIndex});
})();
