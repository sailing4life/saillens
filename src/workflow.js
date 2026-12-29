'use strict';
/* The boat-first workspace. Legacy specialist plots remain available inside Analyse. */
const WF = (() => {
  let library = SL.freshWorkspace(), session = null, timer, dirty = false, revision = 0, savedRevision = 0, loading = false;
  const db = SL.createStore(indexedDB), write = SL.serialWriter(entries => db.setMany(entries));
  let saveMessage = 'Opslag wordt geopend…', analysisMode = 'Overzicht', reviewMode = 'Fases', mobileView = 'Beide', selectedKey = null;
  const analysisTabs = new Set(['analysis', 'summary', 'perf', 'xy', 'man', 'wind', 'polar', 'sails', 'ml']);
  const boat = () => library.boats.find(b => b.id === session?.boatId) || Boats.profile();
  const btn = (label, fn, primary = false, attrs = {}) => h('button', { type: 'button', class: primary ? 'primary' : '', onclick: fn, ...attrs }, label);
  const help = text => h('p', { class: 'muted' }, text);
  const notice = text => h('div', { class: 'wf-notice', role: 'status' }, text);
  const safe = fn => async (...args) => { try { return await fn(...args); } catch (e) { banner(e.message, true); } };
  let savedContent, sentBoats;
  const cloud = SL.createCloudSessions({
    db, currentId: () => session?.id, editStamp: () => revision, isDirty: () => dirty,
    flushLocal: async () => { if (dirty) await persist(); },
    localTime: id => library.sessions.find(s => s.id === id)?.updated,
    async readPayload(id) {
      const [stored, workspace] = await Promise.all([db.get('session:' + id), db.get('workspace')]);
      if (!stored) throw new Error('Sessie ontbreekt op deze computer.');
      const profile = workspace?.boats.find(b => b.id === stored.boatId) || stored.profile;
      // Older project backups can lack the edit time and optional formulas.
      stored.updated ??= stored.created || 0;
      profile.formulas ??= [];
      stored.profile.formulas ??= [];
      return {app:'SailLens', type:'cloud-session', version:1, session:stored, boat:profile};
    },
    applyRemote: receiveSession, storeRemote: keepSession, openLocal: open, notify: (text, bad) => banner(text, bad),
    uploaded: () => shared.uploaded()
  });
  const shared = SL.createCloudLibrary({
    db, cloud, docs: teamDocs(), sessions: () => library.sessions, boats: () => library.boats, currentId: () => session?.id, forget: id => persist(() => forget(id)),
    flushLocal: async () => { if (dirty) await persist(); },
    changed: () => {
      // Do not rebuild the page under someone who is typing in it.
      if ((['home','sessions','manage'].includes(A.tab) || A.tab==='season' && !Regatta.state.id) && !typing()) show(A.tab);
      else { sharedStatus(); if (Boats.active()) STUDIO.chrome(); }
    },
    progress: () => sharedStatus()
  });
  const typing = () => !!document.activeElement?.matches('#panes input,#panes select,#panes textarea,#panes [contenteditable="true"]') || !!document.querySelector('dialog[open]');
  /* What the site keeps beside the sessions. The keys say what something is: a boat, the season day of a session, or a regatta report. */
  function teamDocs() {
    const dayKey = d => 'day:' + (d.session || d.id), idOf = key => key.slice(key.indexOf(':') + 1), kind = key => key.slice(0, key.indexOf(':'));
    const rows = () => library.boats.filter(b => !b.example);
    const span = d => [d.start ?? Math.min(...d.phases.map(p => p.t)), d.end ?? Math.max(...d.phases.map(p => p.t + p.d * 1000))];
    const clash = (a, b) => { const [s, e] = span(a), [t, f] = span(b); return a.id === b.id || (SL.boatKey(a.boat) === SL.boatKey(b.boat) && s < f && e > t); };
    function checkBoat(b, id) {
      if (b.id !== id || !String(b.name || '').trim() || !['formulas', 'channels', 'sails', 'calibrationHistory'].every(k => Array.isArray(b[k])) || !b.cfg) throw new Error('Ongeldig bootprofiel.');
      SL.compileFormulas(b.formulas); return b;
    }
    function applyBoats(list, out) {
      if (A.tab === 'boat' || !list.length) return; // The form there writes into the profile it shows.
      for (const c of list) {
        const i = library.boats.findIndex(b => b.id === idOf(c.key)), now = i < 0 ? null : SL.docText(library.boats[i]);
        if (now !== c.was) continue;
        if (!c.data) { out.applied.add(c.key); continue; } // A boat cannot be deleted here.
        let b; try { b = checkBoat(c.data, idOf(c.key)); } catch { out.unfit.add(c.key); continue; }
        if (i < 0) library.boats.push(b); else library.boats[i] = b;
        out.applied.add(c.key);
      }
      if (session) savedContent = contentKey(snapshot(false), boat()); // The session itself did not change.
      if (SL.nameDays(A.S.days, library.boats)) out.season = true;
      seasonChanged(false);
    }
    function applyDays(list, out, onSite) {
      if (A.seasonFailed || !list.length) return;
      let days = A.S.days.slice();
      for (const c of [...list].sort((a, b) => !!a.data - !!b.data)) {
        const i = days.findIndex(d => dayKey(d) === c.key), old = days[i];
        if ((old ? SL.docText(old) : null) !== c.was) continue;
        if (!c.data) {
          // Taken out of the season elsewhere: opening the session here must not bring it back.
          if (old.session && library.sessions.some(s => s.id === old.session) && !entryGone(old.session)) library.seasonSkip = [...new Set([...library.seasonSkip || [], old.session])];
          days.splice(i, 1); out.applied.add(c.key); continue;
        }
        const d = c.data;
        try { SL.seasonMerge({ days: [] }, [d]); if (dayKey(d) !== c.key) throw new Error(); } catch { out.unfit.add(c.key); continue; }
        SL.nameDays([d], library.boats);
        const others = days.filter(x => x !== old && clash(x, d));
        // The same hours twice: what the site already has stays, a day that is only here gives way.
        if (others.some(x => onSite(dayKey(x)))) { out.unfit.add(c.key); continue; }
        days = days.filter(x => x !== old && !others.includes(x)); days.push(d); out.applied.add(c.key);
      }
      const next = { ...A.S, days: [] }; SL.seasonMerge(next, days); A.S.days = next.days; out.season = true;
    }
    async function applyReports(list, out) {
      const entries = [];
      for (const c of list) {
        const id = idOf(c.key), old = library.regattas?.some(x => x.id === id) ? SL.regattaDoc(await db.get('regatta:' + id)) : null;
        if ((old ? SL.docText(old) : null) !== c.was) continue;
        if (c.data && SL.regattaDoc(c.data)?.id !== id) { out.unfit.add(c.key); continue; }
        if (!Regatta.adopt(id, c.data && SL.regattaDoc(c.data))) continue;
        const keep = doc => { regattas.put(doc); entries.push(['regatta:' + doc.id, doc]); };
        if (c.data) keep(SL.regattaDoc(c.data)); else { library.regattas = regattas.list().filter(x => x.id !== id); entries.push(['regatta:' + id, null]); }
        if (c.copy) { keep(c.copy); banner('Het regattarapport ' + old.title + ' is ook op een andere computer aangepast. Jouw versie staat er als kopie naast.'); }
        out.applied.add(c.key);
      }
      return entries;
    }
    const entryGone = id => !!shared.entry(id)?.gone;
    return {
      async list() {
        const reports = (await Promise.all(regattas.list().map(r => regattas.read(r.id)))).map(SL.regattaDoc).filter(Boolean);
        return [...rows().map(b => ({ key: 'boat:' + b.id, data: b })), ...(A.seasonFailed ? [] : A.S.days.map(d => ({ key: dayKey(d), data: d }))), ...reports.map(r => ({ key: 'report:' + r.id, data: r }))];
      },
      keepBase: key => kind(key) === 'boat',
      label: key => kind(key) === 'boat' ? 'Boot ' + (Boats.nameOf(idOf(key)) || '') : kind(key) === 'day' ? 'Seizoensdag ' + (A.S.days.find(d => dayKey(d) === key)?.date || '') : 'Regattarapport ' + (regattas.list().find(r => r.id === idOf(key))?.title || ''),
      merge(key, ours, theirs, base) {
        if (kind(key) === 'boat') return { data: SL.mergeBoat(ours, theirs, base) };
        if (kind(key) === 'day') return { data: (ours.added || 0) > (theirs.added || 0) ? SL.copy(ours) : theirs }; // Worked out from the session: the latest counts.
        return { data: theirs, copy: { ...SL.copy(ours), id: SL.uid(), title: ours.title + ' (lokale kopie)' } };
      },
      dropped: () => [...library.cloudDrops || []],
      clearDropped(keys) { if (keys.length) { library.cloudDrops = (library.cloudDrops || []).filter(k => !keys.includes(k)); touch(); } },
      /* Changes from other computers. Whatever was edited here in the meantime is left for the next time. */
      apply: async (changes, onSite) => { if (dirty) await persist(); return persist(async () => {
        const out = { applied: new Set(), unfit: new Set(), season: false };
        if (dirty || typing()) return out;
        const of = k => changes.filter(c => kind(c.key) === k);
        const entries = await applyReports(of('report'), out);
        if (dirty) return { applied: new Set(), unfit: new Set() };
        applyBoats(of('boat'), out); applyDays(of('day'), out, onSite);
        await write([...entries, ['workspace', SL.copy(library)]]);
        if (out.season) { seasonChanged(false); await saveSeasonSnapshot(); if (!A.sBrowser) throw new Error(A.sSaved); }
        if (['home', 'sessions', 'manage', 'season'].includes(A.tab)) show(A.tab); else STUDIO.chrome();
        return out;
      }); }
    };
  }
  /* A day or report that was taken out here has to go everywhere. */
  function dropDoc(...keys) { if (!shared.info().active || !keys.length) return; library.cloudDrops = [...new Set([...library.cloudDrops || [], ...keys])]; touch(); shared.noticed(); }
  const dropDays = days => dropDoc(...days.map(d => 'day:' + (d.session || d.id)));
  function sharedStatus() {
    status(); const e = $('#shared-status'); if (!e) return;
    const v = shared.info();
    e.textContent = v.message || (v.active ? v.online + (v.online === 1 ? ' sessie' : ' sessies') + ' op de site' + (v.pending || v.running ? '. Wijzigingen worden verstuurd.' : '. Alles is bijgewerkt.') : 'Niet ingelogd: alles staat alleen in deze browser.');
    const bad = $('#shared-failures'); bad.textContent = v.failures.join(' · '); bad.hidden = !v.failures.length;
  }
  // View state is saved on each device. Moving the cursor or opening a tab
  // should not advance a shared revision and conflict with an edit elsewhere.
  const deviceView = ['tab','ui','cur','view','stage','viewport','viewportPairKey','deskMap',
    'deskEvent','deskList','mapNumbers','mapTiles','mapPhases','rawTrack','playSpeed','pairTraceMode',
    'activePairKey','reviewPage','plotVariable','distVariable','distBasis','dayChannels','replayPanel','replayChannels','replayOrder','replayType','replayRace','xyReplay','replayLayout','compareChannel'];
  function contentKey(s, b) {
    const {raw, sources, analysisVersions, updated, staleReviews, phaseDraft, ...data} = s;
    for (const key of deviceView) delete data[key];
    // Imported event IDs can be allocated lazily when opening the event editor.
    const events = data.events || {meta:{boat:s.cfg.boat || ''}, evOff:s.cfg.evOff || 0, logOff:s.cfg.logOff || 0, events:[], sails:[]};
    data.events = {...events, events:(events.events || []).map(({id, ...event}) => event), sails:events.sails || []};
    const rules = {...SL.phaseDefaults(s.cfg),scope:s.cfg.racingOnly?'racing':'all',...(phaseDraft || s.phaseBuild?.rules)};
    return JSON.stringify([b, data, rules, sources.map(({text, ...source}) => source),
      (analysisVersions || []).map(({input, ...version}) => version)]);
  }
  // Opening the pair inspector should not create a new analysis revision.
  // Leave suggestions in the working set, and only persist them after an edit.
  const pairPreviews=new WeakMap();
  function pairForReview(D,m){
    const pairs=session.manoeuvrePairs||={},key=SL.pairKey(D,m);
    if(!pairs[key]){
      const pair=RaceTools.suggest(D,m,session);
      pairPreviews.set(pair,JSON.stringify(pair));
      pairs[key]=pair;
    }
    return pairs[key];
  }
  function snapshot(clone=true) {
    if (!session) return null;
    const s = { ...session, raw: A.raw, events: A.events, polar: A.polar ? { rows: A.polar.rows, src: A.polar.src } : null, chart: A.chart,
      cfg: A.cfg, calib: A.calib || SL.CAL0, files: A.files, cur: A.cur, view: A.view,
      tab: GLOBAL_TABS.includes(A.tab) ? (session.tab || 'setup') : A.tab, demo: A.demo,
      ui: { filt: A.filt, cst: A.cst, xst: A.xst, st: A.st, fst: A.fst, pvst: A.pvst, mnst: A.mnst, rst: A.rst, est: A.est, pol: A.pol, analysisMode, reviewMode, mobileView, selectedKey, sheets: Sheets.dump() }, updated: Date.now() };
    const common=Sheets.common();if(common){s.analysisFilter=common.filter||{};s.selections={...s.selections,analysis:common.range||null};}
    if(s.manoeuvrePairs)s.manoeuvrePairs=Object.fromEntries(Object.entries(s.manoeuvrePairs).filter(([,p])=>
      !pairPreviews.has(p)||pairPreviews.get(p)!==JSON.stringify(p)));
    return clone ? structuredClone(s) : s;
  }
  function status() {
    const e = $('#wf-save'), v = shared.info(), stored = !dirty && v.active && saveMessage === 'Opgeslagen in deze browser';
    const text = !stored ? saveMessage : v.running ? 'Opgeslagen · synchroniseren…' : v.pending || v.failures.length ? 'Opgeslagen · nog niet alles online' : 'Opgeslagen en online';
    if (e) { e.textContent = text; e.title=stored && v.message || text; e.dataset.state=/^Niet opgeslagen|niet beschikbaar/.test(saveMessage)?'error':dirty?'busy':'ok'; e.className = dirty ? 'chip dirty' : 'chip'; }
    if ($('#dirty')) $('#dirty').hidden = true;
  }
  function touch() {
    if (loading) return; revision++; dirty = true; saveMessage = 'Wijzigingen opslaan…'; status(); clearTimeout(timer);
    timer = setTimeout(() => persist().catch(() => {}), 500);
  }
  /* Give it a job to run that job between two saves. */
  const persist = SL.serialWriter(async job => {
    if (job) return job();
    clearTimeout(timer); const rev = revision, s = snapshot(), next = SL.copy(library);
    const key = s && contentKey(s, boat());
    const changed = !!s && key !== savedContent;
    if (s) s.updated = changed ? Math.max(Date.now(), (session.updated || 0) + 1) : session.updated;
    if (s) { const item = SL.sessionSummary(s), i = next.sessions.findIndex(x => x.id === s.id); if (i >= 0) next.sessions[i] = item; else next.sessions.push(item); next.lastSession = s.id; }
    try {
      await write([['workspace', next], ...(s ? [['session:' + s.id, s]] : [])]);
      if (s && session?.id === s.id) {
        savedContent = key; session.updated = s.updated;
      }
      // Newer edits may have arrived while this transaction was writing.
      if (rev === revision) { library.sessions = next.sessions; library.lastSession = next.lastSession; savedRevision = rev; dirty = false; saveMessage = 'Opgeslagen in deze browser'; A.evDirty = false; }
      if (changed) { cloud.committed(s.id, s.updated); shared.committed(s.id); }
      const boats = JSON.stringify(next.boats); if (boats !== sentBoats) { sentBoats = boats; shared.noticed(); }
      status(); return true;
    } catch (e) { dirty = true; saveMessage = 'Niet opgeslagen — maak een projectbackup'; status(); banner('Opslaan mislukt: ' + e.message + '. Je kunt het project nog exporteren en opnieuw proberen.', true); throw e; }
  });
  function process(s, calib = s.calib, raw = s.raw, cfg = s.cfg) {
    if (!raw) return null;
    const mapped = SL.mappedRaw(raw, s.profile.channels || []);
    const rules=s.phaseBuild?.rules;
    if(rules)cfg={...cfg,...Object.fromEntries(SL.phaseKeys.filter(k=>rules[k]!==undefined).map(k=>[k,rules[k]]))};
    return SL.analyse(mapped, { cfg, skipPhases: s.phaseBuild && (!s.phaseBuild.generated || Array.isArray(s.phaseBuild.ranges)), turnEdits:s.turnEdits, phaseBuild:s.phaseBuild, phaseRules:s.phaseBuild?.rules, events: s.events, polar: s.polar ? SL.makePolar(s.polar.rows, s.polar.src || 'file') : null, calib,
      formulas: s.profile.formulas || [], originalChannels: raw.ch, invalidRanges: Object.values(s.reviews).filter(r => r.invalid) });
  }
  function recompute(processed) {
    if (!session || !A.raw) return true;
    try {
      const next = processed || process(snapshot(false)); A.D = next; A.cur = Math.max(next.i0, Math.min(next.i1 - 1, A.cur)); A.view ||= { z: 1, x: 0, y: 0 }; A.ml = {};
      const keys = new Set(objects(next).map(x => x.key));
      session.staleReviews = Object.values(session.reviews).filter(r => r.kind !== 'interval' && !keys.has(SL.reviewKey(r))).length;
      banner(next.warn.join(' ')); touch(); return true;
    } catch (e) { banner('Berekening mislukt; het laatste resultaat blijft zichtbaar. ' + e.message, true); return false; }
  }
  function adopt(s, D) {
    for(const input of [s,...(s.analysisVersions||[]).map(v=>v.input)]){
      const build=input.phaseBuild;
      if(!build?.sourceKey)continue;
      try{
        const stored=JSON.parse(build.sourceKey);
        if(!Array.isArray(stored.events)){
          stored.events=(stored.events?.events||[]).filter(e=>e.type!=='MiscEvent').map(({type,tl,attr})=>[type,tl,attr]);
          build.sourceKey=JSON.stringify(stored);
        }
      }catch{ /* An unreadable signature still requires regeneration. */ }
    }
    const switched = session?.id !== s.id;
    Sheets.before();
    session = s;
    if (library.boats.some(b => b.id === s.boatId)) (library.lastByBoat ||= {})[s.boatId] = s.id;
    Object.assign(A, { raw: s.raw, events: s.events, polar: s.polar ? SL.makePolar(s.polar.rows, s.polar.src) : null, chart: s.chart || SL.newChart(), cfg: s.cfg,
      calib: s.calib, files: s.files, cur: s.cur || 0, view: s.view || { z: 1, x: 0, y: 0 }, D: D || null, demo: !!s.demo, scope: 'day', ml: {}, evDirty: false,
      filt: { sails: '', leg: '', tack: '', day: '' }, cst: undefined, xst: undefined, st: undefined, fst: undefined, pvst: undefined, mnst: undefined, rst: undefined, est: undefined, pol: undefined });
    for (const k of ['filt', 'cst', 'xst', 'st', 'fst', 'pvst', 'mnst', 'rst', 'est', 'pol']) if (s.ui?.[k]) A[k] = s.ui[k];
    Sheets.load(s.ui?.sheets);
    analysisMode = s.ui?.analysisMode || 'Overzicht'; reviewMode = s.ui?.reviewMode || 'Fases'; mobileView = s.ui?.mobileView || 'Beide'; selectedKey = s.ui?.selectedKey || null;
    if (switched) savedContent = contentKey(snapshot(false), boat());
    Boats.follow(s.boatId);
  }
  // Leave no log, polar or correction of the previous boat behind.
  function closeSession() {
    clearTimeout(timer); Sheets.before(); session = null; dirty = false; selectedKey = null;
    Object.assign(A, { raw: null, D: null, events: null, polar: null, cfg: { ...SL.DEF, dispOff: 0 }, calib: SL.copy(SL.CAL0), chart: SL.newChart(), files: {}, demo: false, scope: 'day', cur: 0, ml: {}, evDirty: false });
  }
  /* Another boat: put its last session ready and stay on a screen that both boats have. */
  async function switchBoat(key, tab = GLOBAL_TABS.includes(A.tab) ? A.tab : 'home') {
    if (dirty) await persist();
    const group = Boats.list().find(g => g.key === key); if (!group) return;
    const own = library.sessions.filter(s => group.ids.includes(s.boatId));
    const id = group.ids.map(b => library.lastByBoat?.[b]).find(id => own.some(s => s.id === id)) || latest(own)[0]?.id;
    let failed = '';
    closeSession(); library.lastSession = null; Boats.choose(key);
    if (id) {
      banner('Laatste sessie van ' + group.name + ' openen…'); await new Promise(r => setTimeout(r, 0));
      loading = true;
      try { const s = SL.validateSession(await db.get('session:' + id)), D = process(s); adopt(s, D); library.lastSession = id; }
      catch (e) { closeSession(); failed = 'De laatste sessie van ' + group.name + ' kon niet worden geopend: ' + e.message; }
      finally { loading = false; }
    }
    show(tab); if (failed) banner(failed, true); else banner('');
    await write([['workspace', SL.copy(library)]]);
  }
  async function receiveSession(payload, {preserveCopy, expectedLocalId, stillCurrent, openFromLink, metaEntry}) {
    if (payload?.type !== 'cloud-session' || payload.app !== 'SailLens' || payload.version !== 1)
      throw new Error('Deze link bevat geen ondersteunde SailLens-sessie.');
    const incoming = SL.validateSession(payload.session), b = payload.boat;
    if (!b || !b.name || b.id !== incoming.boatId || incoming.profile.id !== b.id ||
        !Array.isArray(b.formulas) || !Number.isFinite(incoming.updated) ||
        (expectedLocalId && incoming.id !== expectedLocalId)) throw new Error('Ongeldige online sessie of boot.');
    SL.compileFormulas(b.formulas);
    const data = process(incoming), existing = await db.get('session:' + incoming.id);
    if (!stillCurrent()) return false;
    if (existing && expectedLocalId) {
      // Keep the map position, time cursor and open tab on this computer.
      for (const key of deviceView) {
        if (Object.hasOwn(existing,key)) incoming[key] = existing[key];
        else delete incoming[key];
      }
      if (data) incoming.cur = Math.max(data.i0,Math.min(data.i1 - 1,incoming.cur || 0));
    }
    const next = SL.copy(library), entries = [], index = next.boats.findIndex(row => row.id === b.id);
    if (index < 0) next.boats.push(b);
    else {
      const local = next.boats[index], versionDifference = (b.revision || 0) - (local.revision || 0);
      // Appending log data may update the boat's polar or sails within its current profile revision.
      // Logged in, boats travel by themselves and the copy inside a session can be older.
      if (!shared.info().active && (versionDifference > 0 || (versionDifference === 0 &&
          ((b.updated || 0) > (local.updated || 0) || (expectedLocalId && b.updated === local.updated))))) next.boats[index] = b;
    }
    if (existing && (preserveCopy || !expectedLocalId)) {
      const fork = {...existing, id:SL.uid(), name:existing.name + ' (lokale kopie)'};
      for (const v of fork.analysisVersions || []) v.input.id = fork.id;
      next.sessions.push(SL.sessionSummary(fork));
      entries.push(['session:' + fork.id, fork]);
    }
    next.sessions = next.sessions.filter(row => row.id !== incoming.id);
    next.sessions.push(SL.sessionSummary(incoming)); next.lastSession = incoming.id;
    entries.push(['workspace',next], ['session:' + incoming.id,incoming], metaEntry);
    // Enqueue the local session and its matching remote revision atomically.
    // Keep the UI stable until the transaction commits.
    const main = $('#panes'), nav = $('#session-bar'), toolbar = $('.topbar'), flow = $('#wf-flow');
    const panels = [main,nav,toolbar,flow,...document.querySelectorAll('dialog[open]:not([data-cloud-dialog])')].filter(Boolean);
    panels.forEach(el => el.inert = true);
    try {
      await write(entries);
      const stayOnTab = expectedLocalId && session?.id === incoming.id &&
        !(openFromLink && GLOBAL_TABS.includes(A.tab));
      const target = stayOnTab ? A.tab : incoming.tab;
      library = next; loading = true;
      adopt(incoming,data); savedContent = contentKey(snapshot(false),boat());
      dirty = false; saveMessage = 'Opgeslagen in deze browser';
      show(target && Object.hasOwn(R,target) ? target : 'setup');
    } finally { loading = false; panels.forEach(el => el.inert = false); }
    return true;
  }
  /* Keep a session of another computer here without opening it. */
  function keepSession(payload, {id, free, metaEntry}) {
    if (payload?.type !== 'cloud-session' || payload.app !== 'SailLens' || payload.version !== 1) throw new Error('Deze sessie is met een andere versie van SailLens gemaakt.');
    const s = SL.validateSession(payload.session), b = payload.boat;
    if (!b?.name || s.id !== id || b.id !== s.boatId || s.profile.id !== b.id || !Array.isArray(b.formulas) || !Number.isFinite(s.updated)) throw new Error('Ongeldige online sessie of boot.');
    return persist(async () => {
      if (!free()) return false;
      const existing = library.sessions.some(x => x.id === id) ? await db.get('session:' + id) : null;
      if (existing) for (const key of deviceView) if (Object.hasOwn(existing, key)) s[key] = existing[key]; else delete s[key];
      const add = lib => { if (!lib.boats.some(x => x.id === b.id)) lib.boats.push(b); lib.sessions = [...lib.sessions.filter(x => x.id !== id), SL.sessionSummary(s)]; return lib; };
      if (!free()) return false;
      await write([['workspace', add(SL.copy(library))], ['session:' + id, s], metaEntry]);
      add(library); return true;
    });
  }
  async function open(id) {
    if (dirty) await persist();
    const s = SL.validateSession(await db.get('session:' + id)), D = process(s);
    loading = true;
    try { adopt(s, D); if (!D) show('setup'); else if (STUDIO.current() || STUDIO.blocked()) show('analysis'); }
    finally { loading = false; }
    if (D && A.tab !== 'analysis') await STUDIO.openAnalysis('analysis');
  }
  async function openVersion(number) {
    const version=session.analysisVersions.find(v=>v.number===number);
    if(!version)return;
    await persist();
    const copy=SL.copy(version.input);
    copy.id=SL.uid();
    copy.name=session.name+' · kopie v'+number;
    copy.analysisVersions=[SL.copy(version)];
    copy.analysisVersions[0].input.id=copy.id;
    copy.analysisVersions[0].input.name=copy.name;
    copy.reportItems=[];copy.tab='analysis';copy.stage='analysis';
    const next=SL.copy(library);
    next.sessions.push(SL.sessionSummary(copy));
    next.lastSession=copy.id;
    const data=process(copy);
    await write([['workspace',next],['session:'+copy.id,copy]]);
    library=next;adopt(copy,data);show('analysis');
  }
  const dayText = (t, timeZone) => new Date(t).toLocaleDateString('nl-NL', timeZone ? { timeZone } : {});
  const defaultName = t => 'Training ' + dayText(t ?? Date.now());
  async function create(boatId, demo = false) {
    if (dirty) await persist();
    const b = library.boats.find(x => x.id === boatId); if (!b) throw new Error('Kies eerst een boot.');
    const s = SL.newSession(b, demo ? 'Voorbeeldtraining' : defaultName());
    if(!demo&&b.polarName&&b.polar)s.files.polar=b.polarName;
    if (demo) { const d = SL.demo(); Object.assign(s, { raw: d.raw, events: d.events, polar: { rows: d.polar.rows, src: 'file' }, demo: true }); s.cfg.evOff = 2; s.cfg.dispOff = 2; s.files.log = 'Synthetische voorbeelddata'; }
    loading = true; adopt(s, process(s)); loading = false; touch(); await persist(); show(demo?'replay':'setup');
  }
  function resetZoom(){
    session.viewport=null;session.viewportPairKey=null;session.replayRace='';
    session.deskMap={z:1,x:0,y:0,bearing:session.deskMap?.bearing};
    A.view={z:1,x:0,y:0};
  }
  function resetTime(){
    session.selections.analysis=null;selectedKey=null;A.ml={};resetZoom();
  }
  function resolve(tab) {
    if(session?.viewportPairKey&&tab!=='pairreview'){
      resetZoom();
      if(session.selections.analysis){
        const [lo,hi]=rangeIndices();
        if(A.cur<lo||A.cur>=hi)A.cur=lo;
      }
    }
    if(tab==='chart') { selectedKey=null; if(A.D) session.viewport=[Math.max(A.D.i0,A.cur-90),Math.min(A.D.i1,A.cur+120)]; tab=session?.stage==='analysis'?'daycharts':'events'; }
    if(tab==='phases')tab='review';
    return typeof STUDIO!=='undefined'?STUDIO.route(tab):tab;
  }
  function rangeIndices(range = session?.selections.analysis, D = A.D) {
    return range ? [Math.max(D.i0, Math.floor((range.start - D.raw.t0) / 1000)), Math.min(D.i1, Math.ceil((range.end - D.raw.t0) / 1000))] : [D.i0, D.i1];
  }
  function phaseMatches(p) { return SL.phaseMatchesQuality(p,session?.phaseBuild?.quality); }
  function filteredPhases(ps, purpose = 'performance') {
    if (!session || season()) return ps;
    if (purpose === 'calibration') return SL.calibrationReferences(A.D,session).phases;
    const r = session.selections.analysis, {mode,twsMin,twsMax,...filters}=session.analysisFilter||{};
    return ps.filter(p => phaseMatches(p) && (!mode||p.mode===mode) && (!twsMin||p.v.TWS>=+twsMin) && (!twsMax||p.v.TWS<=+twsMax) && SL.sampleMatches(A.D,p.i,filters) && SL.performanceAllowed({ start: p.t, end: iT(p.i1) }, session.reviews) && (!r || (p.t >= r.start && iT(p.i1) <= r.end)));
  }
  function objects(D = A.D) {
    if (!D) return [];
    return D.phases.map(p => ({ kind: 'phase', obj: p, label: p.mode + ' · ' + p.tack, range: SL.objectRange(D, p, 'phase') })).concat(D.mans.map(m => ({ kind: 'manoeuvre', obj: m, label: m.type + ' → ' + m.to, range: SL.objectRange(D, m, 'manoeuvre') }))).map(x => ({ ...x, key: SL.reviewKey(x.range) }));
  }
  function setReview(item, changes) {
    const prev = session.reviews[item.key] || { ...item.range, calibration: false, performance: true, invalid: false, reason: '' };
    session.reviews[item.key] = { ...prev, ...changes, updated: Date.now() };
    if (changes.invalid !== undefined && !recompute()) { session.reviews[item.key] = prev; return; }
    touch(); show('review');
  }
  async function hash(text) { const out = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)); return [...new Uint8Array(out)].map(n => n.toString(16).padStart(2, '0')).join(''); }
  function kindOf(name, text) {
    const head = text.slice(0, 3000), first = head.split('\n')[0];
    if (/^\s*\{/.test(head)) { const o = JSON.parse(text); return o.type === 'project' ? 'project' : o.type === 'calibration' ? 'calib' : o.type === 'sailchart' ? 'chart' : 'season'; }
    if (/DistanceLost_m|StartDateTime/.test(first)) return 'season';
    if (/<daysail|<events[\s>]/.test(text.slice(0, 20000))) return 'ev';
    if (/^\s*</.test(head)) return 'chart';
    if (/^!boat/i.test(head) || /(^|[,;\t])\s*"?(utc|time|timestamp|datetime|date_time|date|isodatetime)"?\s*([,;\t]|$)/i.test(first)) return 'log';
    return 'polar';
  }
  async function usePolar({rows,name}){
    const working=snapshot(false);
    const polar=SL.makePolar(rows,'file');
    const data=process({...working,polar:{rows,src:'file'}});
    A.polar=polar;A.files.polar=name;A.pol=undefined;
    session.polar={rows:polar.rows,src:'file'};
    if(data)recompute(data);
    touch();await persist();
    show(A.tab==='home'?'home':data?'replay':'setup');
    banner('Sessiepolar bijgewerkt · '+name);
  }
  async function importFiles(files, forced) {
    if (!files.length) return;
    try {
      const items = [];
      for (const f of files) { const text = (await SL.readSeasonFile(f, seasonBoat())).replace(/^\uFEFF/, ''); items.push({ name: f.name, text, hash: await hash(text), kind: forced || kindOf(f.name, text) }); }
      if (items.some(x => ['project', 'season'].includes(x.kind))) {
        if (items.length !== 1) throw new Error('Importeer een project- of seizoensbestand apart van logbestanden.');
        if (items[0].kind === 'project') await importProject(items[0].text); else { seasonImport(items[0].text, items[0].name); show('season'); } return;
      }
      if (!session) throw new Error('Maak eerst een boot en een nieuwe sessie aan.');
      const staged = snapshot(); let duplicates = 0;
      if (staged.demo && items.some(x => x.kind === 'log')) throw new Error('Maak een nieuwe sessie voor je eigen log. Deze sessie bevat voorbeelddata.');
      const logParts = staged.raw ? [staged.raw] : [];
      // The log decides which clock the events follow, so read it first.
      items.sort((a, b) => (b.kind === 'log') - (a.kind === 'log'));
      let merged, clockSet = false, clockMoved = 0;
      const allLogs = () => merged ||= logParts.length ? SL.mergeLogs(logParts) : null;
      for (const item of items) {
        if (staged.sources.some(x => x.hash === item.hash)) { duplicates++; continue; }
        const source = { ...item, size: new TextEncoder().encode(item.text).length };
        if (item.kind === 'log') { const r = SL.parseLog(item.text); logParts.push(r); source.start = r.t0; source.end = r.t0 + r.n * 1000; source.channels = Object.keys(r.ch); }
        else if (item.kind === 'ev') { const ev = SL.parseEvents(item.text); ev.sails = SL.parseSailList(item.text); ev.xml = item.text;
          const logOff = SL.eventLogOffset(allLogs(), ev); clockMoved = ev.logOff - logOff;
          if (staged.sources.some(x=>x.kind==='ev') && staged.events && (staged.events.evOff !== ev.evOff || staged.events.logOff !== ev.logOff)) throw new Error('Eventbestanden hebben verschillende klokinstellingen. Importeer ze als aparte sessies.');
          if (staged.events) {
            // Manually placed events may precede the first import with a declared UTC offset.
            const old=staged.events;
            const prior=staged.raw?SL.logOffset(staged.raw,staged.cfg):((clockSet?staged.cfg.logOff:old.logOff)||0);
            const next=staged.raw?SL.logOffset(staged.raw,{...staged.cfg,logOff}):logOff;
            const shift=(ev.evOff-(old.evOff||0)+prior-next)*36e5;
            const existing=old.events.map(e=>({...e,tl:e.tl+shift})), key=e=>JSON.stringify([e.tl,e.type,e.attr,e.comments]), counts=new Map();
            for(const e of existing)counts.set(key(e),(counts.get(key(e))||0)+1);
            for(const e of ev.events){const k=key(e);if(counts.get(k))counts.set(k,counts.get(k)-1);else existing.push(e);}
            ev.events=existing.sort((a,b)=>a.tl-b.tl);ev.sails=[...new Map([...staged.events.sails||[],...ev.sails].map(s=>[s.name,s])).values()]; }
          staged.eventUndo=[];staged.events = ev; staged.cfg.evOff = ev.evOff; staged.cfg.logOff = logOff; clockSet = true;
        } else if (item.kind === 'polar') staged.polar = { rows: SL.parsePolar(item.text), src: 'file' };
        else if (item.kind === 'chart') staged.chart = SL.parseSailChart(item.text, item.name);
        else if (item.kind === 'calib') { staged.draft = validateCalib(JSON.parse(item.text)); }
        staged.files[item.kind] = item.name; staged.sources.push(source);
      }
      if (!clockSet && !staged.raw && logParts.length && staged.events?.xml) {
        const stated = staged.cfg.logOff || 0; staged.cfg.logOff = SL.eventLogOffset(allLogs(), staged.events, staged.cfg); clockMoved = stated - staged.cfg.logOff;
      }
      if (logParts.length) staged.raw = allLogs();
      if (staged.raw && staged.name === defaultName(staged.created)) staged.name = (staged.events?.events.some(e => /RaceStartGun/.test(e.type)) ? 'Wedstrijd ' : 'Training ') + dayText(staged.raw.t0, 'UTC');
      if (staged.raw) { staged.cfg.logOff = SL.logOffset(staged.raw, staged.cfg); staged.cfg.dispOff = (staged.cfg.evOff || 0) - staged.cfg.logOff; }
      const D = process(staged);
      if (staged.sources.slice(session.sources.length).some(x=>x.kind==='polar')) {
        const b=library.boats.find(x=>x.id===staged.boatId);
        b.polar=SL.copy(staged.polar);b.polarName=staged.files.polar;
      }
      if (staged.events?.sails?.length) {
        const b=library.boats.find(x=>x.id===staged.boatId);
        b.sails=[...new Map([...(b.sails||[]),...staged.events.sails].map(v=>[v.name,v])).values()];
        staged.profile.sails=SL.copy(b.sails);
      }
      adopt(staged, D);
      if (D && items.some(x=>x.kind==='log') && !session.cur) A.cur = SL.replayBlocks(D)[0]?.lo ?? D.i0; // Start where the sailing starts.
      touch(); await persist();
      if (D && items.some(x=>x.kind==='log') || D && A.tab!=='events' && items.some(x=>['ev','polar'].includes(x.kind))) await STUDIO.openAnalysis('analysis'); else show(D && A.tab==='events' ? 'events' : 'setup');
      const message = (`${items.length - duplicates} bestand(en) toegevoegd${duplicates ? '; ' + duplicates + ' duplicaten overgeslagen' : ''}.${clockMoved ? ` De klok in het eventbestand klopt niet met het log: de events zijn ${String(Math.abs(clockMoved)).replace('.', ',')} uur ${clockMoved < 0 ? 'later' : 'eerder'} gezet, zodat de draaien uit RaceReplay samenvallen met het log. Aanpassen kan bij Gegevens.` : ''}`);
      banner(message);
      return '';
    } catch (e) { banner(e.message, true); return e.message; }
  }
  function knownDays(boatId, name) {
    const day = t => new Date(t).toISOString().slice(0, 10), key = name.trim().toLowerCase();
    return new Set([...library.sessions.filter(s => s.boatId === boatId && !s.demo && s.start != null).flatMap(s => [day(s.start), day(s.start + s.duration * 1000)]),
      ...shared.entries().filter(e => e.start != null && e.boat.trim().toLowerCase() === key).flatMap(e => [day(e.start), day(e.start + e.duration * 1000)])]);
  }
  // Remove a session from this browser. The online copy, if there is one, is not touched.
  async function forget(id) {
    const next = SL.copy(library); next.sessions = next.sessions.filter(s => s.id !== id);
    if (next.lastSession === id) next.lastSession = null;
    if (session?.id === id) closeSession();
    await write([['workspace', next], ['session:' + id, null]]); library = next;
    if (A.S.days.some(d => d.session === id)) { dropDays(A.S.days.filter(d => d.session === id)); A.S.days = A.S.days.filter(d => d.session !== id); seasonChanged(); }
  }
  function confirmForget(s) {
    const shown = shared.info().active && shared.entry(s.id), listed = shown && !shown.removed;
    const dlg = PrepDesk.dialog('Sessie verwijderen', h('div', {}, h('p', {}, h('strong', {}, s.name), ' met log, events, fases, notities en rapport verdwijnt ' + (listed ? 'van al je computers' : 'uit deze browser') + ' en uit het seizoen.'),
      help(listed ? 'Terugzetten kan via Beheer, bij Online sessies onder Lijst beheren.' : 'Dit is de enige kopie die SailLens kent. Dit kan niet ongedaan worden gemaakt.'),
      bar(btn('Sessie verwijderen', safe(async () => { if (dirty) await persist(); const off = listed ? shared.setRemoved(s.id, true, true) : null; off?.catch(() => {}); await forget(s.id); dlg.remove(); show('home'); banner(s.name + ' is verwijderd.'); await off; }), false, { class: 'danger' }))));
  }
  // Sessions that were saved before the season followed them.
  function seasonMissing() {
    const days = Boats.days(), have = new Set(days.map(d => d.session)), dates = new Set(days.map(d => d.date));
    return Boats.sessions().filter(s => !s.demo && s.duration > 0 && s.start != null && !have.has(s.id) && !dates.has(new Date(s.start).toISOString().slice(0, 10)) && !library.seasonSkip?.includes(s.id) && !shared.dayRemoved(s.id));
  }
  function addMissing(list, back) {
    const add = btn(list.length === 1 ? 'Toevoegen' : 'Alles toevoegen', safe(async () => {
      add.disabled = true; let n = 0;
      for (const [i, s] of list.entries()) { banner(`Sessie ${i + 1} van ${list.length} verwerken: ${s.name}`); await open(s.id); if (seasonSync()) n++; }
      show(back); banner(n + (n === 1 ? ' sessie' : ' sessies') + ' toegevoegd' + (n < list.length ? '. ' + (list.length - n) + ' niet: open die sessie om te zien wat er ontbreekt.' : '.'));
    }), true);
    return add;
  }
  function seasonTodo(c) {
    const list = seasonMissing(); if (!list.length) return;
    const text = h('span', { role: 'status' }, list.length === 1 ? '1 sessie staat nog niet in het seizoen.' : list.length + ' sessies staan nog niet in het seizoen.');
    c.querySelector('.page-head').after(h('section', { class: 'card todo' }, h('div', {}, text, addMissing(list, 'season'))));
  }
  // Load one day of a folder. Each entry of logs lists the same recording, best version first.
  async function importDay(name, logs, events) {
    let b = library.boats.filter(x => !x.example && SL.boatKey(x.name) === SL.boatKey(name)).sort((x, y) => (y.id === Boats.profile()?.id) - (x.id === Boats.profile()?.id))[0] || SL.boatResolver(library.boats.filter(x => !x.example))(name);
    if (!b) { b = SL.newBoat(name); library.boats.push(b); touch(); }
    if (!session || session.boatId !== b.id || session.raw || session.sources.length || session.demo) await create(b.id);
    const id = session.id;
    let error = '';
    for (const [i, versions] of logs.entries()) {
      const extra = events && i === logs.length - 1 ? [events] : [];
      for (const file of versions) { error = await importFiles([file, ...extra]); if (!error) break; }
      if (error) break;
    }
    if (error) { // Leave no half-filled day behind.
      if (dirty) await persist();
      await forget(id);
      return error;
    }
    if (dirty) await persist();
    return '';
  }
  /* Regatta reports are kept beside the sessions; the workspace only lists them. */
  const regattas = {
    list: () => library.regattas ||= [],
    read: id => db.get('regatta:' + id),
    put(doc) { const { id, title, boat, from, to, races, updated } = doc, row = { id, title, boat, from, to, races, updated }, list = regattas.list(), i = list.findIndex(x => x.id === id); if (i < 0) list.push(row); else list[i] = row; },
    async save(doc) { regattas.put(doc); await write([['regatta:' + doc.id, doc], ['workspace', SL.copy(library)]]); shared.noticed(); },
    async remove(id) { library.regattas = regattas.list().filter(x => x.id !== id); await write([['regatta:' + id, null], ['workspace', SL.copy(library)]]); dropDoc('report:' + id); },
    /* The starts of a day that was stored before the season kept them, worked out from its session. */
    async starts(id) { if (!library.sessions.some(x => x.id === id)) return null; const s = id === session?.id ? null : await db.get('session:' + id), D = s ? process(s) : id === session?.id ? A.D : null; return D ? SL.dayStarts(D) : null; }
  };
  async function exportProject() {
    const sessions = [];
    for (const x of library.sessions) { const s = x.id === session?.id ? snapshot() : await db.get('session:' + x.id); if (s) sessions.push(s); }
    if (session && !sessions.some(x => x.id === session.id)) sessions.push(snapshot());
    const reports = (await Promise.all(regattas.list().map(r => regattas.read(r.id)))).filter(Boolean);
    dl('SailLens-project.json', SL.encodeProject({ app: 'SailLens', type: 'project', version: 1, exported: new Date().toISOString(), boats: library.boats, sessions, season: A.S, regattas: reports }));
  }
  async function importProject(text) {
    const incoming = SL.decodeProject(text); if (dirty) await persist();
    const next = SL.copy(library), entries = [], boatMap = new Map();
    // Restore as new boats/sessions so an old backup cannot silently overwrite newer work.
    const find = SL.boatResolver(incoming.boats), names = new Map(), taken = new Set(next.boats.map(b => SL.boatKey(b.name))), sessionMap = new Map(), dayMap = new Map();
    for (const b of incoming.boats) {
      const id = SL.uid(); let name = b.name + ' (import)'; for (let i = 2; taken.has(SL.boatKey(name)); i++) name = b.name + ' (import ' + i + ')';
      boatMap.set(b.id, id); next.boats.push({ ...b, id, name, aliases: [] }); names.set(b.id, name); taken.add(SL.boatKey(name));
    }
    for (const old of incoming.sessions) { const s = { ...old, id: SL.uid(), boatId: boatMap.get(old.boatId) }; s.profile.id = s.boatId; sessionMap.set(old.id, s.id);
      const signatures=new Map();for(const v of s.analysisVersions||[]){const previous=v.signature;v.input.id=s.id;v.input.boatId=s.boatId;v.input.profile.id=s.boatId;v.signature=SL.preparationKey(v.input);signatures.set(previous,v.signature);}
      for(const item of [...(s.reportItems||[]),...(s.reportTrash||[])])for(const state of [item,...(item.history||[])])if(signatures.has(state.signature))state.signature=signatures.get(state.signature);
      process(s); entries.push(['session:' + s.id, s]); next.sessions.push(SL.sessionSummary(s)); }
    // The days go with the restored boat, beside the days of the original.
    const boatName = name => { const b = find(name); return b ? names.get(b.id) : name; }, dayId = id => dayMap.get(id) || id;
    let restoredSeason = null;
    if (incoming.season) {
      const there = new Set(A.S.days.map(d => d.id)), days = incoming.season.days.map(d => {
        const b = find(d.boat); if (!b) return d;
        const id = there.has(d.id) ? d.id + '|' + boatMap.get(b.id) : d.id; dayMap.set(d.id, id);
        return { ...d, id, boat: names.get(b.id), ...(d.session ? { session: sessionMap.get(d.session) } : {}) };
      });
      restoredSeason = SL.copy(A.S); SL.seasonMerge(restoredSeason, days); entries.push(['season', restoredSeason]);
    }
    for (const old of Array.isArray(incoming.regattas) ? incoming.regattas : []) {
      const doc = SL.regattaDoc(old); if (!doc) continue;
      doc.id = SL.uid(); doc.boat = boatName(doc.boat); doc.days = doc.days.map(dayId); doc.firsts = Object.fromEntries(Object.entries(doc.firsts || {}).map(([id, n]) => [dayId(id), n]));
      if (doc.opts?.before?.days) doc.opts.before.days = doc.opts.before.days.map(dayId);
      entries.push(['regatta:' + doc.id, doc]); (next.regattas ||= []).push({ id: doc.id, title: doc.title, boat: doc.boat, from: doc.from, to: doc.to, races: doc.races, updated: doc.updated });
    }
    await write([['workspace', next], ...entries]); library = next; if (restoredSeason) A.S = restoredSeason; seasonChanged(false); shared.noticed(); show('home'); banner('Project hersteld als aparte boten: ' + [...names.values()].join(', ') + '. Kies ze links bovenaan; je bestaande sessies blijven beschikbaar.');
  }
  const seasonTried = new Set();
  function afterShow() {
    if (session && !GLOBAL_TABS.includes(A.tab)) session.tab=A.tab;
    $('#status').textContent=session?session.name+(A.demo?' · voorbeeld':''):'';
    // A session from another computer arrives with its analysis; only the season here does not know it yet.
    if (session && A.tab === 'analysis' && !seasonTried.has(session.id) && STUDIO.current() && !A.S.days.some(d => d.session === session.id)) { seasonTried.add(session.id); seasonSync(); }
    STUDIO.chrome(); status(); cloud.sessionChanged(); if(!loading&&session)touch();
  }
  function selectionBar() {
    const D = A.D, selected = session.selections.analysis, [i0, i1] = rangeIndices();
    const local = t => new Date(t + A.cfg.dispOff * 36e5).toISOString().slice(0, 19);
    const from = h('input', { type: 'datetime-local', step: 1, value: local(iT(i0)), id: 'range-from' });
    const to = h('input', { type: 'datetime-local', step: 1, value: local(iT(i1)), id: 'range-to' });
    const info=help(''),error=h('p',{class:'range-error',role:'alert'});
    function readRange(){
      const start=Date.parse(from.value+'Z')-A.cfg.dispOff*36e5;
      const end=Date.parse(to.value+'Z')-A.cfg.dispOff*36e5;
      if(!fin(start)||!fin(end)||end<=start||start<iT(D.i0)||end>iT(D.i1)||
          !Number.isInteger((start-D.raw.t0)/1000)||!Number.isInteger((end-D.raw.t0)/1000))return null;
      return {start,end};
    }
    function preview(){
      const range=readRange();
      info.textContent=range?dur((range.end-range.start)/1000)+' · Eindtijd valt buiten de selectie.':'';
      error.textContent='';
    }
    function save(key){
      const range=readRange();
      if(!range){
        error.textContent='Kies een begin en een latere eindtijd binnen '+dstr(iT(D.i0))+' – '+dstr(iT(D.i1))+' in hele seconden.';
        return;
      }
      session.selections[key]=range;
      if(key==='analysis'){
        A.cur=(range.start-D.raw.t0)/1000;selectedKey=null;A.ml={};
        const [lo,hi]=rangeIndices(range),vp=session.viewport;
        if(vp&&(lo<vp[0]||hi>vp[1]))resetZoom();
      }
      touch();show(A.tab);
    }
    for(const input of [from,to]){
      input.min=local(iT(D.i0));input.max=local(iT(D.i1));
      input.addEventListener('input',preview);
    }
    preview();
    return h('div',{class:'wf-selection noprint'},bar(h('b',{},selected?'Actieve selectie':'Hele sessie'),
      field('Van',from),field('Tot',to),btn('Selecteer',()=>save('analysis'),true),
      btn('Hele sessie',()=>{resetTime();show(A.tab);}),
      ['A','B'].map(k=>btn('Bewaar als '+k,()=>save(k)))),error,info);
  }
  function timePanel(container, withMap = true) {
    if (!A.D) return;
    const D = A.D, map = h('canvas', { class: 'wf-map', 'aria-label': 'Track van de boot' }), strip = h('canvas', { class: 'wf-strip', 'aria-label': 'Tijdreeks. Sleep om een tijdvak te selecteren.' });
    const vars = varList(), key = session.plotVariable && vars.includes(session.plotVariable) ? session.plotVariable : 'BSP', vp = session.viewport || [D.i0, D.i1];
    const viewControls = bar(withMap ? ['Kaart', 'Grafieken', 'Beide'].map(name => btn(name, () => { mobileView = name; show(A.tab); }, mobileView === name)) : null, field('Variabele', sel('wf-variable', vars, key, v => { session.plotVariable = v; show(A.tab); })), btn('+ Variabele', () => show('boat')));
    const mapBox = h('div', { class: 'wf-mapbox', hidden: !withMap || mobileView === 'Grafieken' }, map);
    const graphBox = h('div', { class: 'wf-graphbox', hidden: withMap && mobileView === 'Kaart' }, strip);
    const box = card(withMap ? 'Track & tijdreeks' : 'Verloop door de dag', viewControls, h('div', { class: 'wf-timeviews' }, mapBox, graphBox)); container.append(box);
    let geo, p, drag, mapDrag;
    const overview=['analysis','daycharts'].includes(A.tab);
    const [lo,hi]=overview?Workbench.extent(D,key,session.selections.analysis?rangeIndices():null):vp;
    let bounds;
    if(overview){
      const geoData=mapGeom(D),bx=[Infinity,-Infinity],by=[Infinity,-Infinity];
      if(geoData)for(let i=lo;i<hi;i++){
        const x=geoData.x[i],y=geoData.y[i];if(!fin(x)||!fin(y))continue;
        bx[0]=Math.min(bx[0],x);bx[1]=Math.max(bx[1],x);
        by[0]=Math.min(by[0],y);by[1]=Math.max(by[1],y);
      }
      if(fin(bx[0]))bounds={bx,by};
      if(A.cur<lo||A.cur>=hi||!fin(D.ch[key]?.[A.cur]))A.cur=lo;
    }
    const trace=SL.timeTrace(D,key,lo,hi);
    const limits=session.selections.analysis?rangeIndices():null;
    const cursor = h('input', { type: 'range', min: lo, max: hi - 1, value: A.cur, 'aria-label': 'Tijdcursor', oninput: e => { A.cur = +e.target.value; draw(); } });
    const readout = h('span');
    function draw() {
      if (!mapBox.hidden) {
        geo=drawMap(map,{data:D,v:key,cur:A.cur,view:A.view,h:300,range:[lo,hi],bounds,selection:overview?null:limits});
      }
      if (!graphBox.hidden) {
        p=plot(strip,{xr:[lo,hi],yr:trace.yr,h:300,yl:key,xfmt:i=>tstr(iT(i)),xTickGap:110,pb:30});
        for (const r of Object.values(session.reviews).filter(r => r.invalid)) { p.c.fillStyle = alpha(css('--bad'), .18); p.c.fillRect(p.X((r.start - A.raw.t0) / 1000), p.pt, (r.end - r.start) / 1000 * (p.W - p.pl - p.pr) / (hi - lo), p.H - p.pt - p.pb); }
        if(A.tab==='pairreview' && session.activePairKey){const q=session.manoeuvrePairs?.[session.activePairKey];for(const [r,col]of [[q?.before,'--s1'],[q?.after,'--s3']])if(r){p.c.fillStyle=alpha(css(col),.15);p.c.fillRect(p.X((r.start-A.raw.t0)/1000),p.pt,(r.end-r.start)/1000*(p.W-p.pl-p.pr)/(hi-lo),p.H-p.pt-p.pb);}}
        if (!overview&&session.selections.analysis) { const [a, b] = rangeIndices(); p.c.fillStyle = alpha(css('--accent'), .16); p.c.fillRect(p.X(a), p.pt, p.X(b) - p.X(a), p.H - p.pt - p.pb); }
        if(fin(trace.min))p.line(trace.pts,css('--s1'),1.5);
        else p.note('Geen geldige waarden in dit tijdvak',true);
        p.c.strokeStyle = css('--ink'); p.c.beginPath(); p.c.moveTo(p.X(A.cur), p.pt); p.c.lineTo(p.X(A.cur), p.H - p.pb); p.c.stroke();
      }
      readout.textContent = tstr(iT(A.cur)) + ' · ' + key + ' ' + f1(D.ch[key]?.[A.cur], 2); cursor.value = A.cur;
    }
    box.append(cursor, bar(readout, overview?btn('Open in Replay',()=>Workbench.openInterval(lo,hi)):btn('Zoom op selectie', () => { session.viewport = rangeIndices(); show(A.tab); }), btn('Volledig beeld', () => { session.viewport = null; A.view = { z: 1, x: 0, y: 0 }; show(A.tab); }), withMap && btn('Kaart +', () => { A.view.z = Math.min(80, A.view.z * 1.4); draw(); touch(); }), withMap && btn('Kaart −', () => { A.view.z = Math.max(.5, A.view.z / 1.4); draw(); touch(); })), help('Klik voor de tijdcursor; sleep in de grafiek voor een selectie. Versleep de kaart om te pannen. De selectie is ook met de tijdvelden instelbaar.'));
    const at = e => Math.max(p.xr[0], Math.min(p.xr[1], Math.round(p.xr[0] + (e.offsetX - p.pl) / (p.W - p.pl - p.pr) * (p.xr[1] - p.xr[0]))));
    strip.addEventListener('pointerdown', e => { if (!p) return; drag = at(e); strip.setPointerCapture?.(e.pointerId); });
    strip.addEventListener('pointerup', e => { if (drag == null) return; const end = at(e); A.cur=Math.min(p.xr[1]-1,end);
      if(Math.abs(end-drag)>2){
        const lo=Math.min(end,drag),hi=Math.max(end,drag);
        session.selections.analysis={start:iT(lo),end:iT(hi)};A.cur=Math.min(hi-1,end);A.ml={};
      } drag = null; selectedKey = null; show(A.tab); });
    strip.addEventListener('pointercancel',()=>{drag=null;});
    map.addEventListener('pointercancel',()=>{mapDrag=null;});
    map.addEventListener('pointerdown', e => { mapDrag = { x: e.offsetX, y: e.offsetY, vx: A.view.x, vy: A.view.y }; map.setPointerCapture?.(e.pointerId); });
    map.addEventListener('pointermove', e => { if (!mapDrag) return; const dx = e.offsetX - mapDrag.x, dy = e.offsetY - mapDrag.y; if (Math.abs(dx) + Math.abs(dy) > 5) { mapDrag.moved = true; A.view.x = mapDrag.vx - dx / A.view.z; A.view.y = mapDrag.vy - dy / A.view.z; draw(); } });
    map.addEventListener('pointerup', e => { if (geo && !mapDrag?.moved) { let best = -1, dist = 900; for (let i = lo; i < hi; i++) { const d = (geo.X(i) - e.offsetX) ** 2 + (geo.Y(i) - e.offsetY) ** 2; if (d < dist) { best = i; dist = d; } } if (best >= 0) A.cur = best; } mapDrag = null; draw(); touch(); });
    DeskUI.observe(box.querySelector('.wf-timeviews'),draw);
  }
  const latest = list => [...list].sort((a,b)=>(b.start??b.created??0)-(a.start??a.created??0));
  const seasonDay = id => A.S.days.find(d=>d.session===id);
  const dayMean = (d,key,mode) => { const k=d?.keys.indexOf(key)??-1; return k<0?NaN:SL.mean(d.phases.filter(p=>!mode||p.m===SL.MODES.indexOf(mode)).map(p=>p.v[k]).filter(fin)); };
  const pct = v => fin(v)?h('span',{class:v>=100?'good':''},f1(v,0)+'%'):'–';
  const wind = d => fin(dayMean(d,'TWS'))?f1(dayMean(d,'TWS'),0)+' kn':'–';
  const shortDate = t => t!=null?new Date(t).toLocaleDateString('nl-NL',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'}):'–';
  const onlineOnly = entries => entries.filter(e=>!library.sessions.some(s=>s.id===e.id));
  const plural = (n,one,many) => n+' '+(n===1?one:many);
  // Every session of the active boat, here or only on the site.
  const boatSessions = () => latest([...Boats.sessions(),...onlineOnly(Boats.entries()).map(e=>({...e,online:e}))]);
  /* The profile of the active boat. Data that came in under a bare name gets a profile the first time one is needed. */
  function ownProfile() {
    const known=Boats.profile(); if(known)return known;
    const name=Boats.name(); if(!name)throw new Error('Voeg eerst een boot toe.');
    const b=SL.newBoat(name);library.boats.push(b);library.activeBoat=b.id;touch();return b;
  }
  const newSession = () => btn('Nieuwe sessie',safe(()=>create(ownProfile().id)),true,{id:'new-session'});
  const loadFolder = (label='Map laden',primary=false) => btn(label,()=>FolderImport.pick(),primary,{title:'Kies een map met logs en eventbestanden; elke vaardag wordt een sessie'});
  function sessionTable(items,brief=false) {
    const withSite=!brief&&shared.info().active,month=t=>t==null?'Nog geen log':new Date(t).toLocaleDateString('nl-NL',{timeZone:'UTC',month:'long',year:'numeric'});
    const rows=items.map(s=>{
      const d=seasonDay(s.id),listed=shared.entry(s.id),go=safe(()=>s.online?cloud.join(s.online.remote):open(s.id));
      const row=[h('button',{type:'button',class:'open-session',onclick:go,title:s.online?'Haalt de sessie op en bewaart een kopie in deze browser':'Open '+s.name},s.name),
        shortDate(s.start),...(brief?[]:[s.duration?dur(s.duration).slice(0,5):'–']),wind(d),pct(dayMean(d,'VMG%','Upwind')),pct(dayMean(d,'VMG%','Downwind')),
        ...(withSite?[h('span',{class:'where'},s.online?'Nog niet opgehaald':listed&&!listed.removed?'Gesynchroniseerd':'Alleen hier')]:[]),
        ...(brief?[]:[s.online?btn('Ophalen en openen',go,false,{title:'Haalt de sessie op en bewaart een kopie in deze browser'}):s.duration?btn('Replay',safe(async()=>{await open(s.id);show('replay');})):btn('Log toevoegen',go)])];
      row._attrs={'data-month':month(s.start),'data-id':s.id,onclick:e=>{if(!e.target.closest('button'))go();}};
      return row;
    });
    const grid=table(['Sessie','Dag',...(brief?[]:['Duur']),'Wind','VMG aan de wind','VMG voor de wind',...(withSite?['Opslag']:[]),...(brief?[]:[''])],rows);
    for(const row of grid.querySelectorAll('tbody tr'))if(row.dataset.id===session?.id)row.classList.add('current-session');
    return grid;
  }
  function sessionsPage() {
    const c=pane('sessions'),items=boatSessions(),online=onlineOnly(Boats.entries()),grid=sessionTable(items),columns=grid.querySelectorAll('th').length;
    for(const row of [...grid.querySelectorAll('tbody tr')]){
      if(row.dataset.month!==row.previousElementSibling?.dataset.month)row.before(h('tr',{class:'month','data-month':row.dataset.month},h('td',{colspan:columns},row.dataset.month)));
    }
    const empty=help('Geen sessies gevonden.');empty.hidden=true;
    const search=h('input',{id:'session-search',type:'search',placeholder:'Sessies zoeken',title:'Zoek sessie of datum','aria-label':'Sessies zoeken'});
    search.oninput=()=>{
      let count=0;
      const text=search.value.trim().toLowerCase(),months=new Set();
      for(const row of grid.querySelectorAll('tbody tr:not(.month)')){
        row.hidden=!(row.textContent+' '+row.dataset.month).toLowerCase().includes(text);
        if(!row.hidden){count++;months.add(row.dataset.month);}
      }
      for(const row of grid.querySelectorAll('tr.month'))row.hidden=!months.has(row.dataset.month);
      empty.hidden=count!==0;
    };
    const fetchAll=online.length>1?btn('Alle '+online.length+' ophalen',safe(async()=>{
      for(const [i,e] of online.entries()){banner(`Sessie ${i+1} van ${online.length} ophalen: ${e.name}`);await cloud.join(e.remote);}
      show('sessions');banner(online.length+' sessies opgehaald.');
    }),false,{title:'Bewaart van elke sessie een kopie in deze browser, zodat het seizoen hier compleet is'}):null;
    const named=Boats.name();
    c.append(h('div',{class:'page-head'},h('h2',{},['Sessies',named].filter(Boolean).join(' · ')),items.length>5?search:null,fetchAll,...(named?[loadFolder(),newSession()]:[btn('Boot toevoegen',()=>show('home'),true)])),
      items.length?h('section',{class:'card session-list'},grid,empty):h('section',{class:'card'},help(named?'Nog geen sessies van '+named+'. Laad een map met logs of begin een nieuwe sessie.':'Voeg eerst een boot toe.')));
  }
  function trackPreview() {
    // The loaded log, or a deterministic training dataset without creating a session.
    const demo=A.D?null:SL.demo();
    const D=A.D||SL.analyse(demo.raw,{events:demo.events,polar:demo.polar,cfg:{...SL.DEF,evOff:2,dispOff:2},skipPhases:true});
    const map=h('canvas',{'aria-label':'GPS-track met bootsnelheid'}),box=h('div',{class:'preview-canvas'},map);
    return {D,demo,box,draw:()=>drawMap(map,{data:D,v:'BSP',w:box.clientWidth||520,h:box.clientHeight||290})};
  }
  const example = () => btn('Bekijk voorbeeld',safe(async()=>{
    let b=library.boats.find(b=>b.example);
    if(!b){b=SL.newBoat('Voorbeeldboot');b.example=true;library.boats.push(b);}
    await create(b.id,true);
  }));
  /* Before there is a boat: how to begin. */
  function welcome(c) {
    const name=h('input',{id:'new-boat-name',placeholder:'Bijvoorbeeld Cape 31','aria-label':'Nieuwe bootnaam'});
    const upload=h('input',{id:'first-files',type:'file',multiple:'',accept:'.csv,.log,.xml,.pol,.txt','aria-label':'Log, events of polar'});
    const drop=h('div',{class:'wf-drop initial-files'},DeskUI.icon('setup'),h('b',{},'Eén dag'),help('Log, events en polar. Sleep ze hierheen of kies ze.'),upload);
    let queued=[];
    upload.onchange=()=>{queued=[...upload.files];};
    drop.ondrop=e=>{
      e.stopPropagation();e.preventDefault();document.body.classList.remove('drop');
      queued=[...e.dataTransfer.files];
      const remove=btn('Wissen',()=>{queued=[];upload.value='';upload.hidden=false;listing.remove();});
      const listing=bar(h('span',{},queued.map(f=>f.name).join(' · ')),remove);
      drop.querySelector('.bar')?.remove();drop.append(listing);upload.hidden=true;
    };
    const start=card('Begin met je eigen data',h('div',{class:'start-choices'},
      h('div',{class:'start-choice'},DeskUI.icon('sessions'),h('b',{},'Een heel seizoen'),help('Kies de map met je logs en eventbestanden. SailLens zoekt ze per dag bij elkaar.'),loadFolder('Map kiezen',true)),
      h('div',{class:'start-choice'},drop,bar(field('Boot',name),addBoat(name,()=>queued)))));
    const {demo,D,box,draw}=trackPreview(),metric=(label,v)=>h('div',{},h('small',{},label),h('strong',{},v)),stats=SL.replayStats(D,SL.replayMask(D,{}),D.i0,D.i1);
    c.append(h('div',{class:'session-library'},h('div',{class:'page-head'},h('h2',{},'Welkom bij SailLens')),start,siteCard(),backupCard(false)),
      h('section',{class:'session-preview','aria-label':'Sessievoorbeeld'},
        h('header',{},h('div',{},h('small',{},'Voorbeeld'),h('h3',{},demo?demo.events.meta.location+' · '+demo.events.meta.date:session.name)),example()),
        h('div',{class:'preview-values'},metric('Duur',dur(D.i1-D.i0)),metric('Ø BSP · kn',f1(stats.values.BSP,2)),metric('Ø TWS · kn',f1(stats.values.TWS,1)),metric('Manoeuvres',D.mans.length)),box));
    sharedStatus();DeskUI.observe(box,draw);
  }
  /* Season days under a name that no boat has: say which boat sailed them. */
  function looseDays() {
    return Boats.loose().map(g=>{
      const own=library.boats.filter(b=>!b.example),pick=h('select',{'aria-label':'Boot voor de dagen van '+g.name},own.map(b=>h('option',{value:b.id},b.name)));
      if(own.some(b=>b.id===Boats.profile()?.id))pick.value=Boats.profile().id;
      return h('div',{class:'loose-days'},h('span',{},plural(g.days,'dag','dagen')+' van “'+g.name+'” '+(g.days===1?'hoort':'horen')+' nog bij geen boot'),pick,
        btn('Koppelen',()=>{const to=Boats.nameOf(pick.value);Boats.link(g.name,pick.value);show(A.tab);banner('De dagen van '+g.name+' horen nu bij '+to+'.');}));
    });
  }
  /* What is left to do for this boat. Each line has the button that does it. */
  function todoList() {
    const missing=seasonMissing(),events=Regatta.todo(),b=Boats.profile(),drafts=(A.demo?[]:session?.reportItems||[]).filter(i=>i.noteState==='draft').length,line=(text,...go)=>h('div',{},h('span',{},text),...go);
    return [
      shared.hosted()&&!shared.info().active?line('Je gegevens staan alleen in deze browser',btn('Inloggen om te synchroniseren',()=>{show('manage');$('#team-password')?.focus();})):null,
      ...looseDays(),
      missing.length?line(missing.length===1?'1 sessie staat nog niet in het seizoen':missing.length+' sessies staan nog niet in het seizoen',addMissing(missing,'home')):null,
      session&&!session.raw?line(session.name+' heeft nog geen log',btn('Log toevoegen',()=>show('setup'))):null,
      drafts?line(plural(drafts,'tekst','teksten')+' in het rapport van '+session.name+' nakijken',btn('Openen',()=>show('report'))):null,
      events.length?line(events.length===1?events[0].name+' heeft nog geen regattarapport':events.length+' evenementen hebben nog geen regattarapport',btn(events.length===1?'Maken':'Bekijken',()=>{SeasonLab.open('report');if(events.length===1)Regatta.dialog(events[0]);})):null,
      b&&!b.example&&!b.polar?line('Deze boot heeft nog geen polar',btn('Toevoegen',()=>Workbench.polarDialog(b))):null
    ].filter(Boolean);
  }
  function home() {
    const c=pane('home'),boatNow=Boats.active();
    if(!boatNow){welcome(c);return;}
    const items=boatSessions(),days=Boats.days(),more=(label,go)=>h('button',{type:'button',class:'more',onclick:go},label),part=(title,link,...kids)=>h('section',{class:'home-part'},h('header',{},h('h3',{},title),link),...kids);
    const sailed=[...items.map(s=>s.start).filter(t=>t!=null),...days.map(d=>Date.parse(d.date))],last=sailed.length?new Date(Math.max(...sailed)).toLocaleDateString('nl-NL',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'}):'';
    const head=h('div',{class:'home-head'},h('div',{},h('h2',{},boatNow.name),help([plural(items.length,'sessie','sessies'),last&&'laatst gevaren op '+last].filter(Boolean).join(' · '))),loadFolder(),newSession());
    let draw=null;
    const metric=(label,v)=>h('div',{},h('small',{},label),h('strong',{},v));
    const resume=()=>{
      if(session&&A.D){
        const D=A.D,d=seasonDay(session.id),stats=SL.replayStats(D,SL.replayMask(D,session.reviews),D.i0,D.i1),preview=trackPreview(),legs=SL.replayBlocks(D).filter(b=>b.race),races=new Set(legs.map(l=>l.race)).size;draw=preview.draw;
        const up=dayMean(d,'VMG%','Upwind'),down=dayMean(d,'VMG%','Downwind');
        const links=legs.length?h('nav',{class:'home-legs','aria-label':'Open een rak in Replay'},h('b',{},'Naar rak'),legs.map(leg=>btn('R'+leg.race+'.'+leg.leg,()=>Workbench.openInterval(leg.lo,leg.hi,leg.race),false,
          {'data-course':leg.mode,title:leg.mode+' · '+tstr(iT(leg.lo))+' – '+tstr(iT(leg.hi))}))):null;
        return part('Verder waar je was',null,h('div',{class:'home-resume'},preview.box,h('div',{},h('h4',{},session.name),help([dstr(iT(D.i0)).slice(0,10),races?plural(races,'race','races'):''].filter(Boolean).join(' · ')),
          h('div',{class:'home-values'},fin(up)?metric('VMG aan de wind',f1(up,0)+'%'):metric('Ø BSP',f1(stats.values.BSP,1)+' kn'),fin(down)?metric('VMG voor de wind',f1(down,0)+'%'):metric('Manoeuvres',D.mans.length),metric('Wind',f1(stats.values.TWS,0)+' kn'),metric('Duur',dur(D.i1-D.i0).slice(0,5))),
          bar(btn('Overzicht',()=>STUDIO.openAnalysis('analysis'),true,{title:'Open het overzicht van deze sessie'}),btn('Replay',()=>show('replay')),btn('Rapport',()=>show('report'))))),links);
      }
      return part(items.length?'Kies een sessie':'Begin met deze boot',null,help(items.length?'Open een sessie uit de lijst hieronder om verder te gaan.':'Laad een map met logs en eventbestanden, of begin een sessie voor één dag.'));
    };
    const todo=todoList(),trend=h('canvas',{'aria-label':'VMG% per dag'}),points=days.map(d=>({d,up:dayMean(d,'VMG%','Upwind'),dn:dayMean(d,'VMG%','Downwind')})).filter(x=>fin(x.up)||fin(x.dn)).slice(-12);
    c.append(h('div',{class:'boat-home'},head,
      h('div',{class:'home-row'},resume(),part('Nog te doen',null,h('div',{class:'home-todo'},todo.length?todo:help('Alles is bijgewerkt.')))),
      h('div',{class:'home-row'},part('Laatste sessies',items.length?more('Alle sessies',()=>show('sessions')):null,items.length?h('div',{class:'session-list'},sessionTable(items.slice(0,6),true)):help('Nog geen sessies.')),
        part('Seizoen',days.length?more('Open seizoen',()=>SeasonLab.open('overview')):null,points.length>1?[legend([[css('--s1'),'VMG% aan de wind'],[css('--s2'),'VMG% voor de wind']]),h('div',{class:'home-trend'},trend)]:help(days.length?'De trend verschijnt vanaf twee dagen met targets.':'Sessies komen vanzelf in het seizoen zodra je ze opent.')))));
    const chart=()=>{
      const vals=points.flatMap(x=>[x.up,x.dn]).filter(fin),p=plot(trend,{xr:[-.4,points.length-.6],yr:[Math.min(98,...vals)-1,Math.max(101,...vals)+1],h:190,ysuf:'%',xfmt:v=>Number.isInteger(v)&&points[v]?SL.shortDay(points[v].d.date,'nl'):''});p.zero(100);
      for(const [k,col,name]of [['up',css('--s1'),'aan de wind'],['dn',css('--s2'),'voor de wind']]){p.line(points.map((x,i)=>[i,x[k]]),col,2);points.forEach((x,i)=>p.dot(i,x[k],col,x.d.date+' · '+f1(x[k])+'% '+name,null,false,4));}
    };
    DeskUI.observe(c.firstElementChild,()=>{draw?.();if(points.length>1)chart();});
  }
  function addBoat(name,queued=()=>[]) {
    const add=btn('Boot toevoegen',safe(async()=>{
      add.disabled=true;
      try{
        if(library.boats.some(b=>SL.boatKey(b.name)===SL.boatKey(name.value)))throw new Error('Er is al een boot met deze naam.');
        const b=SL.newBoat(name.value);library.boats.push(b);touch();await persist();await create(b.id);
        if(queued().length)await importFiles(queued());
      }finally{add.disabled=false;}
    }),true);
    name.onkeydown=e=>{if(e.key==='Enter')add.click();};
    return add;
  }
  function siteCard() {
    if(!shared.hosted())return null;
    const password=h('input',{id:'team-password',type:'password',autocomplete:'current-password',required:'','aria-label':'Teamwachtwoord'}),site=shared.info();
    // Typing the password is not a change to the sailing session.
    for(const type of ['input','change'])password.addEventListener(type,e=>e.stopPropagation());
    const loginButton=h('button',{type:'submit',class:'primary'},'Inloggen');
    const body=site.active?[
      help('Sessies, boten met hun polars, seizoensdagen en regattarapporten staan vanzelf op elke computer waar je bent ingelogd. Iedereen met het teamwachtwoord kan ze openen, bewerken en verwijderen.'),
      bar(btn('Nu bijwerken',safe(()=>shared.sync())),btn('Uitloggen',safe(()=>shared.logout()))),
      site.online||site.removed.length?h('details',{},h('summary',{},'Lijst beheren'),
        help('Van de lijst halen verwijdert geen gegevens. Een sessie die al in een browser staat, blijft daar.'),
        table(['Sessie','Start log',''],[...shared.entries(),...site.removed].map(e=>[(e.boat?e.boat+' · ':'')+e.name,
          e.start!=null?new Date(e.start).toISOString().slice(0,16).replace('T',' '):'–',
          btn(e.removed?'Terugzetten':'Van de lijst halen',safe(()=>shared.setRemoved(e.id,!e.removed)))]))):null
    ]:[help('Log in om met dezelfde sessies, boten, polars, seizoensdagen en regattarapporten te werken op elke computer. Alles wat hier staat gaat dan vanzelf naar de site, voor iedereen met het teamwachtwoord.'),h('form',{class:'bar',onsubmit:safe(async e=>{
      e.preventDefault();loginButton.disabled=true;
      const text=password.value;password.value='';password.blur();
      try{await shared.login(text);}finally{loginButton.disabled=false;}
    })},field('Teamwachtwoord',password),loginButton)];
    return card('Online sessies',h('p',{id:'shared-status',role:'status'}),h('p',{id:'shared-failures',class:'range-error',hidden:''}),...body);
  }
  function backupCard(withExample) {
    const file=h('input',{type:'file',accept:'.json',hidden:'',onchange:e=>e.target.files[0]&&importFiles([e.target.files[0]])});
    return card(withExample?'Backup en voorbeeld':'Backup',help('Een backup bevat alle boten. Een import voegt aparte kopieën van de boten en sessies toe.'),
      bar(btn('Projectbackup',safe(exportProject)),btn('Project importeren',()=>file.click()),file,btn('Opslaan opnieuw proberen',safe(() => persist())),withExample?example():null));
  }
  function manage() {
    const c=pane('manage'),name=h('input',{id:'new-boat-name',placeholder:'Bijvoorbeeld Cape 31','aria-label':'Nieuwe bootnaam'}),now=Boats.active(),loose=looseDays();
    const boats=Boats.list().map(g=>[h('span',{class:g.key===now?.key?'b':''},g.name),library.sessions.filter(s=>g.ids.includes(s.boatId)).length,g.days,
      g.key===now?.key?h('span',{class:'muted'},'Actief'):btn('Kiezen',safe(()=>switchBoat(g.key,'home')))]);
    c.append(h('div',{class:'page-head'},h('h2',{},'Beheer')),
      card('Boten',boats.length?table(['Boot','Sessies','Dagen in seizoen',''],boats):null,loose.length?h('div',{class:'home-todo'},loose):null,bar(field('Nieuwe boot',name),addBoat(name))),
      ...[siteCard(),backupCard(true)].filter(Boolean));
    sharedStatus();
  }
  let clockOpen = false, overviewObserver;
  function setup() {
    const c = pane('setup'); if (!session) { c.append(card('Start een sessie', help('Open een sessie of begin een nieuwe.'), btn('Naar de sessies', () => show('sessions'), true))); return; }
    const file = h('input', { type: 'file', multiple: '', id: 'session-files', accept: '.csv,.xml,.txt,.log,.pol,.json,.xlsx', onchange: e => importFiles([...e.target.files]) });
    c.append(h('div', { class: 'wf-pagehead' }, h('div', {}, h('h1', {}, 'Gegevens van deze sessie'))),
      card('Sessiedetails', h('div', { class: 'form' }, field('Naam', h('input', { id: 'session-name', value: session.name, oninput: e => { session.name = e.target.value.trim() || 'Training'; $('#status').textContent=session.name+(A.demo?' · voorbeeld':''); touch(); } })), field('Kalibratie aan boord / context', h('input', { id: 'session-baseline', value: session.baseline, placeholder: 'Bijv. H5000, MHU +1,5° sinds 12 november', oninput: e => { session.baseline = e.target.value; touch(); } })),
        field('Instrumentinstelling tijdens de sessie gewijzigd', h('input', { type: 'checkbox', checked: session.calibrationChanged, onchange: e => { session.calibrationChanged = e.target.checked; touch(); } }))),
        help('Geloggede waarden kunnen al door de instrumenten zijn gekalibreerd. SailLens bewaart ze en past alleen jouw extra sessiecorrectie toe.')),
      card('Log & bestanden', h('div', { class: 'wf-drop' }, h('b', {}, 'Sleep je log, events en polar hierheen'), help('Meerdere bestanden mogen samen. De app herkent het type en controleert overlap.'), file),
        session.sources.length ? table(['Bestand', 'Type', 'Tijdsbereik in log', ''], session.sources.map(s => [s.name, { log: 'Log', ev: 'Events', polar: 'Polar', calib: 'Kalibratievoorstel', chart: 'Zeilkaart' }[s.kind] || s.kind, s.start ? dstr(s.start) + ' – ' + dstr(s.end) : '—', Math.round(s.size / 1024) + ' kB'])) : help(A.demo ? 'Synthetische voorbeeldtraining geladen.' : 'Voeg bestanden toe aan deze sessie.')));
    const sources=c.lastElementChild,details=c.children[1];
    sources.querySelector('.wf-drop').prepend(DeskUI.icon('setup'));
    sources.append(h('div',{class:'source-row'},DeskUI.icon('polar'),h('strong',{},'Polar'),h('span',{},Workbench.polarSource()),
      btn(A.polar?'Bekijk targets':'Polar toevoegen',()=>Workbench.polarDialog())));
    sources.append(help('Een polar bij de logimport wordt ook de bootstandaard. De polarknop hierboven wijzigt alleen deze sessie.'));
    c.append(h('div',{class:'import-grid'},sources,details));
    if(A.D)c.querySelector('.wf-pagehead').append(btn('Naar overzicht',()=>STUDIO.openAnalysis('analysis'),true));
    if (A.raw) {
      const clock = (k, label, step = .5) => field(label, h('input', { type: 'number', step, value: A.cfg[k] || 0, onchange: e => { const old = A.cfg[k]; A.cfg[k] = +e.target.value; if (!recompute()) A.cfg[k] = old; clockOpen = true; show('setup'); clockOpen = false; } }));
      const badClock = !!A.D?.warn.length, section = (title, open, ...kids) => { const d = h('details', { class: 'card' }, h('summary', {}, title), kids); d.open = open; return d; };
      if (badClock) c.append(notice(A.D.warn.join(' ')));
      c.append(section('Tijd en datakwaliteit', badClock || clockOpen, help(`Bronklok: ${A.raw.timeBasis === 'utc' ? 'UTC (tijdzone uit bestand verwerkt)' : 'lokale klok zonder tijdzone'}. Analyse op 1 seconde; de originele bestanden blijven in het project bewaard.`),
        h('div', { class: 'form' }, clock('logOff', 'Logklok UTC + (uur)'), clock('evOff', 'Eventklok UTC + (uur)'), clock('dispOff', 'Weergave t.o.v. logklok (uur)'), clock('evShiftSec', 'Events extra verschuiven (seconden)', 1), clock('magVar', 'Magnetische variatie °O')),
        help('De logoffset wordt alleen gebruikt voor tijdstempels zonder tijdzone. Wijzig de weergave om labels te verschuiven; dit verandert geen meettijd.'),
        h('details', {}, h('summary', {}, Object.keys(A.raw.ch).length + ' kanalen — bekijk dekking'), table(['Kanaal', 'Gemeten', 'Kort aangehouden', 'Ontbreekt'], Object.keys(A.raw.ch).map(k => { const q = A.raw.diagnostics?.channels[k]; return [k, q?.observed ?? A.raw.n, q?.held || 0, q?.missing || 0]; }))),
        A.D?.notes?.length ? help(A.D.notes.join(' ')) : null, bar(btn('Events & zeilwissels', () => show('events')), btn('Kanaaltoewijzing', () => show('boat')))));
      c.append(section('Alleen een deel van het log gebruiken', !!session.selections.analysis, selectionBar(), bar(btn('Selectie als sessievenster', () => { if (!session.selections.analysis) return banner('Selecteer eerst een tijdvak.', true); const old = { ...A.cfg }; A.cfg.tStart = session.selections.analysis.start; A.cfg.tEnd = session.selections.analysis.end; if (!recompute()) A.cfg = old; show('setup'); }), btn('Volledig log verwerken', () => { A.cfg.tStart = A.cfg.tEnd = null; session.viewport = null; session.selections.analysis = null; recompute(); show('setup'); }))));
    }
    if (!session.demo || library.sessions.some(x => x.id === session.id)) c.append(bar(btn('Sessie verwijderen…', () => confirmForget(library.sessions.find(x => x.id === session.id) || session), false, { class: 'danger' })));
  }
  function review() {
    const c = pane('review'); if (!A.D) return;
    reviewMode = 'Fases';
    const reviewVar = session.reviewVariable || 'VMG%';
    const candidates = objects().filter(x => x.kind === 'phase');
    const list = candidates.filter(x => WF.phaseMatches(x.obj));
    const numbers = new Map(candidates.map((x,i) => [x.key,i+1]));
    if (selectedKey && candidates.some(x=>x.key===selectedKey) && !list.some(x=>x.key===selectedKey)) {
      selectedKey=null;session.viewport=null;
    }
    const detail = session.selections.analysis ? null : list.find(x => x.key === selectedKey);
    function focusPhase(x){
      selectedKey=x.key;A.cur=x.obj.i;session.selections.analysis=null;
      session.deskMap={...session.deskMap,z:1,x:0,y:0};session.reviewPage=Math.floor(list.indexOf(x)/40);
      session.viewport=[Math.max(A.D.i0,x.obj.i-90),Math.min(A.D.i1,x.obj.i1+120)];
    }
    const {side,toolbar}=PrepDesk.mount(c,'Fases',{phase:detail?.range,selectPhase:p=>{
      const x=list.find(x=>x.obj===p);if(x){focusPhase(x);show('review');}
    }});
    toolbar.append(btn('Manoeuvres →',()=>show('pairreview')));
    if (session.staleReviews) side.append(notice(`${session.staleReviews} eerdere beoordelingen hebben gewijzigde grenzen. Ze worden niet als kalibratiereferentie gebruikt; beoordeel de nieuwe fases opnieuw.`));
    const range = session.selections.analysis;
    if (detail || range) {
      const item = detail || { key: SL.reviewKey({ kind: 'interval', ...range }), range: { kind: 'interval', ...range }, label: 'Geselecteerd tijdvak' };
      const r = session.reviews[item.key] || {}, reason = h('input', { id: 'review-reason', value: r.reason || '', placeholder: 'Bijv. windshift, vuile sensor of slechte uitvoering' });
      side.append(card(item.label, help([dstr(item.range.start)+' – '+tstr(item.range.end),detail?.obj.raceLeg,detail?.obj.sails].filter(Boolean).join(' · ')), field('Reden / notitie', reason),
        bar(btn(r.calibration ? 'Kalibratie: goedgekeurd ✓' : 'Goedkeuren voor kalibratie', () => setReview(item, { calibration: !r.calibration, reason: reason.value }), !!r.calibration),
          detail&&list.indexOf(detail)<list.length-1?btn('Goedkeuren & volgende',()=>{focusPhase(list[list.indexOf(detail)+1]);setReview(item,{calibration:true,reason:reason.value});},true,{disabled:!!r.invalid}):null,
          btn('Buiten kalibratie houden', () => { if (!reason.value.trim()) return banner('Vul een reden in, zodat je deze keuze later kunt volgen.', true); setReview(item, { calibration: false, reason: reason.value }); }),
          btn(r.performance === false ? 'Weer in performance' : 'Buiten performance houden', () => { if (!reason.value.trim()) return banner('Vul een reden in.', true); setReview(item, { performance: r.performance === false, reason: reason.value }); }),
          btn(r.invalid ? 'Meting weer geldig' : 'Meting ongeldig', () => { if (!reason.value.trim()) return banner('Geef aan waarom de meting ongeldig is.', true); setReview(item, { invalid: !r.invalid, calibration: false, reason: reason.value }); })),
        help('“Meting ongeldig” sluit dit tijdvak uit voor alle berekeningen. Alleen een slechte manoeuvre? Houd die in performance en sluit hem uit voor kalibratie.')));
    }
    const page = Math.min(session.reviewPage || 0, Math.max(0, Math.ceil(list.length / 40) - 1));
    const shown = list.slice(page * 40, (page + 1) * 40);
    const rangeLabel = shown.length ? (page*40+1)+'–'+(page*40+shown.length)+' van '+list.length : '0 fases';
    const approved = SL.calibrationPhases(A.D,session.reviews,session.phaseBuild?.quality).length;
    const metricColumns = [
      ['BSP (kn)','BSP',2],['SD HDG (°)','HDG',1,true],['SD BSP (kn)','BSP',2,true],
      ['SD TWA (°)','TWA',1,true],['SD TWS (kn)','TWS',2,true],
      ['BSP/polar (%)','BSPpol%',1],['VMG%','VMG%',1]
    ];
    if (!metricColumns.some(([,key,,spread])=>!spread&&key===reviewVar)) metricColumns.push([reviewVar,reviewVar,2]);
    const rows=shown.map(x=>{
      const p=x.obj,r=session.reviews[x.key];
      const state=r?.invalid?'Ongeldig':r?.calibration?'Goedgekeurd':r?.reason?'Uitgesloten':'Te beoordelen';
      const label='F'+numbers.get(x.key)+' · '+tstr(x.range.anchor || x.range.start);
      const open=btn(label,()=>{focusPhase(x);show('review');},false,{class:'phase-open',title:'Bekijk '+label});
      return [open,p.mode,p.tack,
        ...metricColumns.map(([,key,decimals,spread])=>{
          const value=spread?p.spread?.[key]:p.v?.[key];
          if(!fin(value))return '—';
          const coverage=p.coverage?.[key];
          if(fin(coverage)&&coverage<.95)return h('span',{title:'Geldige metingen voor '+Math.round(coverage*100)+'% van deze fase.'},'—');
          return f1(value,decimals);
        }),state];
    });
    side.append(card('Fasetabel',
      bar(h('strong',{id:'phase-match-count',role:'status'},list.length+' van '+candidates.length+' fases'),
        h('span',{class:'chip'},approved+' fases goedgekeurd voor kalibratie')),
      bar(field('Extra variabele',sel('review-variable',varList(),reviewVar,v=>{session.reviewVariable=v;show('review');})),
        btn('Fases CSV',()=>dl('SailLens-fases.csv',phasesCsv(list.map(x=>x.obj))),false,{disabled:!list.length}),
        btn(list.length===1?'Deze fase goedkeuren':'Alle '+list.length+' fases goedkeuren',()=>{
          for(const x of list){
            const r=session.reviews[x.key];
            if(!r?.invalid) session.reviews[x.key]={...x.range,...r,calibration:true,performance:r?.performance!==false,reason:r?.reason||'Handmatig goedgekeurd',updated:Date.now()};
          }
          touch();show('review');
        },false,{id:'approve-phases',disabled:!list.length,title:'Keurt alle fases goed die aan de filters voldoen, ook op de volgende pagina’s. Ongeldige metingen blijven uitgesloten.'})),
      rows.length?table(['Fase · tijd','Vaarmodus','Boeg',...metricColumns.map(([name])=>name),'Status'],rows,'phase-results'):null,
      !list.length?help(candidates.length?'Geen fases voldoen aan deze filters. Verruim een grens of kies Filters wissen.':session.phaseBuild?.generated?'Geen fases binnen deze basisinstellingen. Controleer het tijdvak, de faseduur en de manoeuvremarges.':'Kies Fases maken om het log in vaste vensters te verdelen.'):null,
      bar(btn('Vorige',()=>{session.reviewPage=Math.max(0,page-1);show('review');},false,{disabled:page===0}),
        h('span',{id:'phase-page-count'},rangeLabel),
        btn('Volgende',()=>{session.reviewPage=page+1;show('review');},false,{disabled:(page+1)*40>=list.length}))));
    const exclusions = Object.entries(session.reviews).filter(([k, r]) => r.invalid || r.performance === false || (!r.calibration && r.reason));
    if (exclusions.length) side.append(card('Bewaarde uitsluitingen', table(['Tijdvak', 'Reden', 'Gebruik', ''], exclusions.map(([key, r]) => [tstr(r.start) + '–' + tstr(r.end), r.reason, r.invalid ? 'Meting ongeldig' : r.performance === false ? 'Buiten performance' : 'Buiten kalibratie', btn('Uitsluiting herstellen', () => { delete session.reviews[key]; recompute(); show('review'); })]))));

  }
  function validateCalib(value) {
    const c = { ...SL.copy(SL.CAL0), ...value };
    for (const [k, lo, hi] of [['bspK', .2, 3], ['awsK', .2, 3], ['hdgOff', -180, 180], ['awaOff', -180, 180], ['heelOff', -90, 90], ['rudOff', -90, 90], ['leewayGain', 0, 5], ['twsDnPct', -90, 100]]) if (!fin(c[k]) || c[k] < lo || c[k] > hi) throw new Error('Ongeldige correctie: ' + k);
    if (!Array.isArray(c.twa) || c.twa.length > 100 || c.twa.some(r => !fin(r.tws) || r.tws <= 0 || !fin(r.up) || !fin(r.dn) || Math.abs(r.up) > 90 || Math.abs(r.dn) > 90) || new Set(c.twa.map(r => r.tws)).size !== c.twa.length) throw new Error('Ongeldige TWA-tabel: unieke positieve TWS en eindige correcties nodig.');
    SL.checkSpeedos(c.speedos,A.D.raw.ch);
    return c;
  }
  function watchDraft(container,draft,refresh,pending){
    let previous=JSON.stringify(draft),timer;
    const signal=windListeners.signal;
    function changed(){
      const key=JSON.stringify(draft);
      if(key===previous)return;
      previous=key;clearTimeout(timer);pending();
      timer=setTimeout(()=>{if(!signal.aborted && A.tab==='cal' && container.isConnected)refresh();},150);
    }
    for(const name of ['input','change'])container.addEventListener(name,changed,{signal});
    signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  }

  function windTableGroups(pairs){
    const groups=new Map();
    for(const pair of pairs){
      if(!pair.tableEligible||!fin(pair.proposed.TWD)||!fin(pair.active.TWD))continue;
      const band=SL.BANDS.findIndex(([lo,hi])=>pair.tws>=lo&&pair.tws<hi);
      if(band<0)continue;
      const key=band+pair.mode;
      if(!groups.has(key))groups.set(key,{band,mode:pair.mode,old:[],next:[],speed:[]});
      const g=groups.get(key);
      g.old.push(pair.active.TWD);g.next.push(pair.proposed.TWD);g.speed.push(pair.proposed.TWS);
    }
    return [...groups.values()].sort((a,b)=>a.band-b.band||a.mode.localeCompare(b.mode)).map(g=>{
      const extra=SL.median(g.next)/2;
      return {...g,extra,tws:BAND_TWS[g.band],usable:g.next.length>=3&&Math.abs(extra)>=.05};
    });
  }
  function addWindGroup(draft,g){
    const knots=draft.twa.length?draft.twa:BAND_TWS.map(tws=>({tws,up:0,dn:0}));
    draft.twa=SL.addTableResidual(knots,g.tws,g.mode,g.extra);
  }
  function windAngleReview(host,c,refs,draft,kind,getProposal){
    const plots=h('div'),evidence=h('section',{class:'card'}),message=h('p',{role:'status',class:'muted'});
    const tackCheck=kind==='twa'?h('div',{id:'tack-angle-check'}):null;
    const view=(session.windPlotViews||={})[kind]||={};
    const referenceWindows=[...refs.phases,...(refs.validationPairs||[]).flatMap(r=>[r.before,r.after])];
    let signature,tackAngles;
    host.append(plots);
    if(tackCheck)host.append(tackCheck);
    host.append(evidence,message);
    function openPair(key){
      const pair=session.manoeuvrePairs[key];if(!pair)return;
      session.activePairKey=key;session.pairType='Alle';
      const i=Math.round((pair.anchor-A.raw.t0)/1000);
      if(!A.D.L.race[i])session.pairRaceOnly=false;
      A.cur=i;session.viewport=[Math.max(A.D.i0,i-150),Math.min(A.D.i1,i+150)];session.selections.analysis=null;show('pairreview');
    }
    const deg=v=>fin(v)?f1(v,1)+'°':'–';
    const applyChange=fn=>safe(()=>{
      if(signature!==JSON.stringify(draft))return;
      const next=SL.copy(draft);fn(next);
      session.draft=validateCalib(next);session.preview=false;touch();show('cal');
    });
    function explain({pairs,sail,visiblePairs,series,tackMode}){
      if(tackCheck){
        tackCheck.hidden=!tackMode;
        evidence.hidden=tackMode;
        if(tackMode)SL.renderTackAngles(tackCheck,tackAngles,{series,visiblePairs},openPair);
      }
      evidence.replaceChildren();
      if(kind==='mhu'){
        const residuals=pairs.map(p=>p.proposed.mhuResidual).filter(fin),delta=SL.median(residuals);
        evidence.append(h('h4',{},'MHU-offset uit aandewindse tacks'),
          table(['Bruikbare tackparen','Extra offset bij actieve waarden','Extra offset bij voorstel'],[[residuals.length,deg(SL.median(pairs.map(p=>p.active.mhuResidual))),deg(delta)]]),
          btn('MHU-restfout naar voorstel',applyChange(next=>{next.awaOff=Math.round(10*(next.awaOff+delta))/10;}),false,{disabled:residuals.length<3||!fin(delta)||Math.abs(delta)<.05}),
          help('De extra offset is de mediaan van de halve AWA-verschillen uit vergelijkbare tackparen. Overnemen kan vanaf drie paren.'));
      }else{
        const rows=windTableGroups(pairs).map(g=>{
          return [SL.BANDS[g.band][2]+' kn · '+(g.mode==='up'?'aandewinds':'voor de wind'),g.next.length,deg(SL.median(g.old)),deg(SL.median(g.next)),deg(SL.quant(g.next,.25))+' / '+deg(SL.quant(g.next,.75)),f1(SL.median(g.speed),2),deg(g.extra),
            btn('Naar tabel bij '+g.tws+' kn',applyChange(next=>addWindGroup(next,g)),false,{disabled:!g.usable})];
        });
        evidence.append(h('h4',{},'TWA-tabel uit de TWD-sprong'),rows.length?
          table(['TWS · koers','Paren','Δ TWD actief','Δ TWD voorstel','P25 / P75','Δ TWS (kn)','Extra TWA',''],rows):
          help('Geen geschikte paren in deze selectie. Beide zijden moeten bij een tack maximaal 60° TWA of bij een gijp minimaal 120° TWA varen.'),
          help('Een tabelwijziging werkt op de sessie. '+(sail?'De schatting gebruikt alleen de gekozen zeilset. ':'')+'Overnemen kan vanaf drie paren per windband en koers.'));
      }
    }
    function refresh(){
      try{
        const cfg=validateCalib(draft),same=JSON.stringify(cfg)===JSON.stringify(A.calib);
        const proposed=same||!referenceWindows.length?A.D:SL.windPlotPreview(A.D,referenceWindows,cfg,!!tackCheck)||getProposal();
        const data=SL.windPlotData(A.D,refs,proposed);
        if(tackCheck)tackAngles=SL.tackAngleData(A.D,refs,proposed,data);
        signature=JSON.stringify(draft);plots.replaceChildren();message.textContent='';
        WindPlots.render(plots,{...data,kind,hasTackAngles:!!tackCheck},view,openPair,explain);
        if(!referenceWindows.length)message.append(btn('Manoeuvres beoordelen',()=>show('pairreview')));
      }catch(e){plots.replaceChildren();tackCheck?.replaceChildren();evidence.replaceChildren();message.textContent=e.message;}
    }
    refresh();watchDraft(c,draft,refresh,()=>{message.textContent='Voorstel wordt doorgerekend…';});
  }

  function windSpeedReview(c,refs,draft,getProposal){
    const result=card('TWS aandewinds en voor de wind'),message=h('p',{role:'status'});
    c.append(result,message);
    function refresh(){
      try{
        const D=getProposal(),values=refs.phases.map(p=>D===A.D?p:SL.windowPhase(D,{start:p.t,end:iT(p.i1)},2));
        const extremes=values.filter(p=>p&&(p.mode==='Upwind'&&Math.abs(p.v.TWA)<=60||p.mode==='Downwind'&&Math.abs(p.v.TWA)>=120));
        const fit=SL.calWind(extremes).twsDn;
        result.replaceChildren(h('h3',{},'TWS aandewinds en voor de wind'));
        message.textContent='';
        if(!fit){result.append(help('Keur aandewindse en voor-de-windse vensters op beide boegen goed om TWS te vergelijken.'));return;}
        const signature=JSON.stringify(draft),qualified=fin(fit.pct)&&fit.pct>-100&&Math.abs(fit.pct)>Math.max(3,2*fit.se);
        result.append(help('Geschat verschil voor de wind t.o.v. aandewinds bij het voorstel: '+f1(fit.pct,1)+'% (standaardfout '+f1(fit.se,1)+'%).'),
          btn('TWS downwind naar voorstel',safe(()=>{
            if(JSON.stringify(draft)!==signature)return;
            const next=SL.copy(draft);next.twsDnPct=Math.round(1000*((1+(next.twsDnPct||0)/100)/(1+fit.pct/100)-1))/10;
            session.draft=validateCalib(next);session.preview=false;touch();show('cal');
          }),false,{disabled:!qualified}));
      }catch(e){result.replaceChildren();message.textContent=e.message;}
    }
    refresh();watchDraft(c,draft,refresh,()=>{message.textContent='Voorstel wordt doorgerekend…';});
  }
  let windListeners;
  function speedoEditor(draft, phases, bspModel) {
    const ch=A.D.raw.ch, settings=SL.speedoConfig(ch,draft.speedos || session.profile.speedoLayout);
    const report=h('div',{'aria-live':'polite'}), controls=h('div', {class:'form'});
    const box=card('BSP per fysieke sensor',controls,report);
    const config=h('div',{class:'form'});
    function changed(key,value) {
      settings[key]=value;
      draft.speedos={...settings};
      session.preview=false;touch();refresh();
    }
    const mode=h('input',{type:'checkbox',checked:settings.enabled,onchange:e=>changed('enabled',e.target.checked)});
    controls.append(field('Gebruik twee BSP-sensoren',mode));
    function choose(key,label) {
      const select=h('select',{'aria-label':label,onchange:e=>changed(key,e.target.value)},
        h('option',{value:''},'Kies kanaal'),Object.keys(ch).sort().map(k=>h('option',{value:k,selected:k===settings[key]},k)));
      return field(label,select);
    }
    function number(key,label,step) {
      return field(label,h('input',{type:'number',id:'draft-'+key,step,value:settings[key],
        oninput:e=>changed(key,e.target.value===''?null:e.target.valueAsNumber)}));
    }
    config.append(choose('selector','Actieve sensor behouden uit'),choose('port','Bakboordsensor (kn)'),number('portCode','Code BB',1),number('portK','Factor BB',.001),
      choose('starboard','Stuurboordsensor (kn)'),number('starboardCode','Code SB',1),number('starboardK','Factor SB',.001));
    box.insertBefore(config,report);
    const ranges=phases.length?phases.map(p=>[p.i,p.i1]):[[A.D.i0,A.D.i1]];
    const seconds=new Uint8Array(A.D.n);
    for(const [lo,hi] of ranges) seconds.fill(1,lo,hi);
    const measured=(key,i)=>A.D.invalid?.[i] || (A.D.raw.age?.[key]?.[i]??0)>A.D.cfg.maxHold ? NaN : ch[key]?.[i];
    function refresh(){
      config.hidden=!settings.enabled;
      if(!settings.enabled){
        report.replaceChildren(help(settings.port&&settings.starboard?'Twee sensorkanalen gevonden: '+settings.port+' en '+settings.starboard+'. Het actieve voorstel gebruikt de gelogde BSP.':'Het voorstel gebruikt de gelogde BSP en de globale factor.'));return;
      }
      try{SL.checkSpeedos(settings,ch);}catch(e){report.replaceChildren(notice(e.message));return;}
      const rows=[],fitRows=[],matched=new Uint8Array(A.D.n);
      for(const [side,label] of [['port','Bakboord'],['starboard','Stuurboord']]){
        const source=settings[side],code=settings[side+'Code'],samples=[],proposed=[],delta=[];
        for(let i=A.D.i0;i<A.D.i1;i++){
          if(!seconds[i]||measured(settings.selector,i)!==code)continue;
          const v=measured(source,i);if(!fin(v)||v<0)continue;
          matched[i]=1;samples.push(v);
          const corrected=v*settings[side+'K']*draft.bspK;proposed.push(corrected);
          const original=measured('BSP',i);if(fin(original))delta.push(corrected-original);
        }
        const residuals=[];
        for(const {p,r} of bspModel.ratio||[]){
          let sum=0,count=0;
          for(let i=p.i;i<p.i1;i++){
            const v=measured(source,i);
            if(measured(settings.selector,i)===code&&fin(v)&&v>0){sum+=v;count++;}
          }
          // Exclude windows spanning a source change or a sensor outage.
          if(count===p.i1-p.i && count){
            const reference=r*p.v.BSP;
            residuals.push(reference-sum/count*settings[side+'K']*draft.bspK);
          }
        }
        fitRows.push([label,residuals.length,f1(SL.median(residuals),2)]);
        rows.push([label,source,samples.length,f1(SL.median(samples),2),f1(SL.median(proposed),2),f1(SL.median(delta),2)]);
      }
      let other=0,missing=0;
      for(let i=A.D.i0;i<A.D.i1;i++)if(seconds[i]&&!matched[i]){if(fin(measured('BSP',i)))other++;else missing++;}
      report.replaceChildren(help(phases.length?'Goedgekeurde referenties, gegroepeerd op de actieve sensor.':'Hele sessie, inclusief stilliggen. Keur fases goed om de vergelijking tot referenties te beperken.'),
        table(['Sensor','Logkanaal','Actief (s)','Ruw (kn)','Voorstel (kn)','Verschil met log (kn)'],rows),
        table(['Sensor','Referenties met stroomschatting','Restfout (kn)'],fitRows),
        help('Restfout = snelheid uit GPS en het actieve stroommodel minus het voorstel. Een positieve waarde betekent dat de sensor te laag leest. Elk venster telt één keer en moet volledig door dezelfde sensor zijn gedekt.'),
        help('Medianen per sensor. Bij onbekende selectie of ontbrekende sensordata gebruikt het voorstel de gelogde BSP ('+other+' s). Geen bruikbare BSP: '+missing+' s.'));
    }
    box.addEventListener('bsp-factor',refresh);
    config.append(btn('Kanaalkeuze bij boot bewaren',safe(async()=>{
      SL.checkSpeedos({...settings,enabled:true},ch);
      const {port,starboard,selector,portCode,starboardCode}=settings;
      const layout={port,starboard,selector,portCode,starboardCode};
      boat().speedoLayout=layout;session.profile.speedoLayout={...layout};touch();await persist();banner('Sensorkanalen en codes opgeslagen bij de boot.');
    })));
    refresh();return box;
  }
  function residualPanel(c,kind,phases,bspModel,draft,getProposal){
    const options=session.diagnosticCurrent ||= {mode:'model',set:null,drift:null};
    const views=session.diagnosticViews ||= {};
    const view=views[kind] ||= {};
    const source=h('select',{id:'cal-current-source'},[
      ['model','Geschat per kwartier'],['logged','Gelogde Set / Drift'],['manual','Handmatige set en drift']
    ].map(([value,label])=>h('option',{value,selected:value===options.mode},label)));
    const manual=h('div',{class:'form'});
    function number(key,label,max){
      const input=h('input',{type:'number',id:'cal-current-'+key,step:'any',min:0,max,value:options[key]??''});
      input.oninput=()=>{options[key]=fin(input.valueAsNumber)?input.valueAsNumber:null;touch();render();};
      return field(label,input);
    }
    manual.append(number('set','Stroom naar (° waar)',360),number('drift','Stroomsnelheid (kn)'));
    const output=h('div'),status=h('span',{role:'status'}),controls=bar(field('Stroombron',source));
    const panel=card('Stroomcorrectie',controls,manual,output);
    c.append(panel);
    let data=A.D,windows=phases,displayedCal=A.calib,signature=null;
    function plotDraft(){
      try{
        const cfg=validateCalib(draft);
        const quick=kind==='speed'&&SL.speedPlotPreview(A.D,phases,cfg);
        const next=quick?quick.data:getProposal();
        const fixed=quick?quick.windows:phases.map(p=>{
          const w=SL.windowPhase(next,{start:iT(p.i),end:iT(p.i1)},2);
          return w && {...p,v:w.v,coverage:w.coverage};
        }).filter(Boolean);
        data=next;windows=fixed;displayedCal=SL.copy(draft);signature=JSON.stringify(draft);render();
      }catch(e){
        output.replaceChildren();signature=undefined;
        drawActive.hidden=false;status.textContent=e.message;
      }
    }
    const drawProposal=btn('Teken voorstel',plotDraft,false,{disabled:!phases.length});
    const drawActive=btn('Toon actieve kalibratie',()=>{
      data=A.D;windows=phases;displayedCal=A.calib;signature=null;render();
    });
    controls.append(drawProposal,drawActive,status);
    function sensorAt(row,layout){
      const {ch,age}=data.raw;
      if(!ch[layout.selector]||!ch[layout.port]||!ch[layout.starboard])return null;
      const first=ch[layout.selector][row.i];
      const side=first===layout.portCode?'port':first===layout.starboardCode?'starboard':null;
      if(side)for(let i=row.i;i<row.i1;i++){
        const sensor=layout[side];
        if(ch[layout.selector][i]!==first||!fin(ch[sensor][i])||ch[sensor][i]<0||data.invalid?.[i]||
            age?.[layout.selector]?.[i]>data.cfg.maxHold||age?.[sensor]?.[i]>data.cfg.maxHold)return 'Onbekend / wissel';
      }
      return side==='port'?'Bakboord':side==='starboard'?'Stuurboord':'Onbekend / wissel';
    }
    function updateStatus(){
      drawActive.hidden=signature===null;
      status.textContent=signature===null?'Grafiek met actieve kalibratie':signature===JSON.stringify(draft)?'Grafiek met voorstel':'Voorstel gewijzigd. Kies Teken voorstel om de grafiek bij te werken.';
    }
    function render(){
      manual.hidden=options.mode!=='manual';
      const diagnostic=SL.calibrationResiduals(data,windows,bspModel,kind,options);
      if(kind==='speed'){
        const layout=SL.speedoConfig(data.raw.ch,displayedCal?.speedos||session.profile.speedoLayout);
        for(const row of diagnostic.rows)row.sensor=sensorAt(row,layout);
      }
      output.replaceChildren();
      CalibrationPlots.render(output,diagnostic,view);
      updateStatus();
    }
    source.onchange=()=>{options.mode=source.value;touch();render();};
    if(phases.length)watchDraft(c,draft,plotDraft,()=>{status.textContent='Voorstel gewijzigd. Grafieken worden bijgewerkt…';});
    if(phases.length&&JSON.stringify(draft)!==JSON.stringify(A.calib))plotDraft();else render();
  }
  function calibration() {
    const c = pane('cal'); if (!session || !A.D) return;
    windListeners?.abort();windListeners=new AbortController();
    const refs=SL.calibrationReferences(A.D,session), ps = refs.phases, draft = session.draft ||= SL.copy(A.calib || SL.CAL0);
    const approvedMans = A.D.mans.filter(m => SL.allowed(SL.reviewed(A.D, m, 'manoeuvre', session.reviews), 'calibration'));
    const pairAllowed = (a, b) => approvedMans.some(m => iT(m.i) > a.t && iT(m.i) < b.t);
    const fitModels=(D,phases,pairs)=>({bsp:SL.calBsp(D,phases),wind:SL.calWind(phases),awa:SL.calAwa(phases),
      cur:SL.calCurrent(phases,D.magVar,pairAllowed,pairs)});
    const model=fitModels(A.D,ps,refs.pairs);model.score=SL.calScore(model.bsp,model.wind,model.awa);
    c.append(h('div', { class: 'wf-pagehead' }, h('div', {}, h('h1', {}, 'Instrumentcorrecties · v'+session.calibrationHistory.length), help(`${ps.length} goedgekeurde fases · ${refs.pairs.length} goedgekeurde vensterparen. Alle correcties zijn ten opzichte van het oorspronkelijke log.`)), btn('Sessie opslaan & analyseren', safe(()=>STUDIO.publish()), true)));
    if (!ps.length) c.append(notice('Keur eerst stabiele fases goed bij Fases. Je kunt al een handmatig voorstel bekijken; de modellen wachten op referenties.'), btn('Referenties beoordelen', () => show('review')));
    if (session.calibrationChanged) c.append(notice('De instrumentkalibratie is tijdens deze sessie gewijzigd. Eén correctie voor de hele sessie is dan niet betrouwbaar. Maak aparte sessies met een constant instrumentprofiel; toepassen is hier geblokkeerd.'));
    const steps=['BSP-sensoren','Kompas & leeway','AWA / MHU','TWA / TWD','TWS','Afronden'];
    const index=Math.max(0,steps.indexOf(session.calibrationStep));
    function go(i){session.calibrationStep=steps[i];show('cal');}
    c.append(h('nav',{'aria-label':'Kalibratieonderdelen',class:'bar calibration-tabs'},steps.map((name,i)=>btn(name,()=>go(i),i===index,{'aria-current':i===index?'step':null}))));
    const form=h('div',{class:'form'}), editor=card(steps[index],form);
    c.append(editor);
    const fields=[
      [['bspK','Globale BSP-factor ×',.001]],
      [['hdgOff','Heading-offset °',.1],['leewayGain','Leeway-factor ×',.05],['heelOff','Helling-offset °',.1],['rudOff','Roer-offset °',.1]],
      [['awaOff','AWA / MHU-offset °',.1]],[],[['awsK','AWS-factor ×',.001],['twsDnPct','TWS downwind %',.1]],[]];
    for(const [k,label,step] of fields[index]) form.append(field(label,h('input',{id:'draft-'+k,type:'number',step,value:draft[k],oninput:e=>{
      draft[k]=e.target.value===''?null:e.target.valueAsNumber;session.preview=false;touch();speedBox?.dispatchEvent(new Event('bsp-factor'));
    }})));
    const speedBox=index===0?speedoEditor(draft,ps,model.bsp):null;if(speedBox)c.append(speedBox);
    let cachedProposal,cachedKey;
    function getProposal(){
      const cfg=validateCalib(draft),key=JSON.stringify(cfg);
      if(key!==cachedKey){
        cachedProposal=key===JSON.stringify(A.calib)?A.D:process(snapshot(false),cfg);
        cachedKey=key;
      }
      return cachedProposal;
    }
    if(index<2)residualPanel(c,index===0?'speed':'heading',ps,model.bsp,draft,getProposal);
    if(index===1)editor.append(help('Heading en leeway veranderen samen de geschatte stroom. Controleer de fit op goedgekeurde rakken over beide boegen.'),
      table(['Referentie','Uitkomst'],[['Goedgekeurde fases',ps.length],['Heading-offset uit BSP/stroom-fit',model.bsp.err?'Onvoldoende dekking':f1(model.bsp.delta,1)+'°']]));
    if(index===2)editor.append(help('Een positieve offset wordt opgeteld bij de gesigneerde AWA. Gebruik stabiele vensters rond aandewindse tacks.'));
    if(index===4)editor.append(help('Controleer de AWS-schaal met een onafhankelijke referentie en vergelijk TWS aandewinds en voor de wind.'));
    if(index===3){
      const cell=(r,key)=>h('input',{type:'number',step:.1,value:r[key],'aria-label':'TWA '+key+' bij '+r.tws,oninput:e=>{r[key]=e.target.value===''?null:e.target.valueAsNumber;session.preview=false;touch();}});
      editor.append(help('Vul de extra correctie op de gelogde windhoek in. Bij +2° gaat |TWA| van 43° naar 45°. TWD draait dan 2° terug op BB en 2° vooruit op SB. Tussen de opgegeven windsnelheden interpoleert SailLens de correctie.'),
        table(['TWS (kn)','Correctie upwind (°)','Correctie downwind (°)',''],draft.twa.map((r,i)=>[cell(r,'tws'),cell(r,'up'),cell(r,'dn'),btn('Verwijder',()=>{draft.twa.splice(i,1);session.preview=false;show('cal');})])),
        btn('TWA-rij toevoegen',()=>{draft.twa.push({tws:(draft.twa.at(-1)?.tws||4)+2,up:0,dn:0});session.preview=false;show('cal');}));
    }
    if(index===2||index===3){
      const host=h('div',{class:'windplot-workspace'}),layout=h('div',{class:'windcal-layout'});
      c.append(layout);layout.append(editor,host);
      windAngleReview(host,c,refs,draft,index===2?'mhu':'twa',getProposal);
    }
    if(index===4)windSpeedReview(c,refs,draft,getProposal);
    if(index===5)editor.append(table(['Instelling','Actief','Voorstel'],fields.flat().map(([k,label])=>[label,A.calib[k],draft[k]])),
      help('Vergelijk de instellingen op dezelfde tijdvakken. Pas het voorstel toe om de sessie met deze correcties te analyseren.'));
    if(index===5 && (A.calib.speedos?.enabled || draft.speedos?.enabled)){
      const status=(cfg,side)=>cfg.speedos?.enabled?cfg.speedos[side]+' × '+cfg.speedos[side+'K']:'Gelogde BSP';
      editor.append(table(['Sensor','Actief','Voorstel'],[['port','Bakboord'],['starboard','Stuurboord']].map(([side,label])=>[label,status(A.calib,side),status(draft,side)])));
    }
    c.append(bar(index>0?btn('Vorige',()=>go(index-1)):null,index<5?btn('Volgende',()=>go(index+1),true):null,
        btn('Modelsuggesties naar voorstel', safe(() => {
          const proposed=validateCalib(SL.copy(draft)),D=getProposal();
          let fit=model;
          if(D!==A.D){
            const fixed=p=>SL.windowPhase(D,{start:p.t,end:iT(p.i1)},2);
            const pairs=refs.pairs.map(p=>({...p,before:fixed(p.before),after:fixed(p.after)})).filter(p=>p.before&&p.after);
            fit=fitModels(D,ps.map(fixed).filter(Boolean),pairs);
          }
          const found=calibSuggest(fit,proposed,A.calib);
          const editedTable=JSON.stringify(proposed.twa)!==JSON.stringify(A.calib.twa);
          if(!editedTable && refs.pairs.length>=3){
            const windows=refs.pairs.flatMap(p=>[p.before,p.after]);
            const corrected=found.length ? SL.windPlotPreview(A.D,windows,proposed)||process(snapshot(false),proposed) : D;
            const data=SL.windPlotData(A.D,{pairs:refs.pairs},corrected);
            const groups=windTableGroups(data.pairs).filter(g=>g.usable);
            // Insert missing knots on the original curve before changing adjacent bands.
            for(const g of groups)if(proposed.twa.length && !proposed.twa.some(r=>r.tws===g.tws)){
              proposed.twa=SL.addTableResidual(proposed.twa,g.tws,g.mode,0);
            }
            for(const g of groups){
              addWindGroup(proposed,g);found.push('TWA '+(g.mode==='up'?'aandewinds':'voor de wind')+' bij '+g.tws+' kn');
            }
          }
          validateCalib(proposed);
          if(found.length){session.draft=proposed;session.preview=false;touch();show('cal');}
          const note=editedTable?' Bekijk de restfout van je bewerkte tabel bij TWA / TWD.':'';
          banner((found.length?found.join(' · '):'Geen nieuwe onderbouwde correctie voor de ongewijzigde velden.')+note);
        }),false,{title:'Vult ongewijzigde velden aan. TWA gebruikt minimaal drie goedgekeurde manoeuvreparen per windband en koers.'}),
        btn('Voorstel vergelijken', safe(() => { validateCalib(draft); session.preview = true; show('cal'); }), true),
        btn('Voorstel toepassen', safe(() => applyCalibration(draft)), false, { disabled: session.calibrationChanged }),
        btn('Voorstel wissen', () => { session.draft = SL.copy(SL.CAL0); session.preview = false; show('cal'); })));
    if (session.preview) {
      try { const s = snapshot(false), original = process(s, null), proposed = getProposal();
        const references = ps.length ? ps.map(p => [p.i, p.i1]) : [[A.D.i0, A.D.i1]];
        const avg = (D, k) => { const values = []; for (const [lo, hi] of references) for (let i = lo; i < hi; i++) values.push(D.ch[k]?.[i]); return (SL.ANG.test(k) ? SL.cmean : SL.mean)(values); };
        c.append(card('Gelogd · actief · voorstel', help(ps.length ? 'Exact dezelfde goedgekeurde tijdvakken voor alle drie de berekeningen.' : 'Geen goedgekeurde referenties: dit zijn alleen beschrijvende sessiegemiddelden.'), table(['Variabele', 'Gelogd', 'Actief', 'Voorstel'], ['BSP', 'AWA', 'TWA', 'TWS', 'TWD', 'VMG', ...s.profile.formulas.map(d => d.name)].map(k => [k, f1(avg(original, k), 2), f1(avg(A.D, k), 2), f1(avg(proposed, k), 2)]))));
        const cv = h('canvas'); c.append(card('Dezelfde referenties, dezelfde schaal · BSP', cv));
        const vals = references.map(([a, b]) => [a, SL.mean(original.ch.BSP.subarray(a, b)), SL.mean(A.D.ch.BSP.subarray(a, b)), SL.mean(proposed.ch.BSP.subarray(a, b))]);
        const vv = vals.flatMap(x => x.slice(1)).filter(fin), lo = SL.quant(vv, 0), hi = SL.quant(vv, 1); const p = plot(cv, { xr: [0, Math.max(1, vals.length - 1)], yr: fin(lo) ? [lo - .2, hi + .2] : [0, 1], h: 230, yl: 'BSP kn', xl: 'Vaste referenties' });
        [1, 2, 3].forEach((j, i) => p.line(vals.map((v, k) => [k, v[j]]), [css('--muted'), css('--s1'), css('--s2')][i])); c.append(legend([[css('--muted'), 'Gelogd'], [css('--s1'), 'Actief'], [css('--s2'), 'Voorstel']]));
      } catch (e) { c.append(notice(e.message)); }
    }
    if(index===0||index===3)RaceTools.calibration(c,model,session,index===0?'speed':'wind');
    if(index!==5)return;
    const modelBox=h('details',{},h('summary',{},'Modeluitkomsten'));c.append(modelBox);blkCalModel(modelBox,model,{logMagVar:A.D.logMagVar,mv:A.D.magVar});
    const historyRows = session.calibrationHistory.map((v, i) => [
      'v' + (i + 1), new Date(v.at).toLocaleString('nl-NL'), v.note,
      btn('Terugzetten', safe(() => applyCalibration(v.value, 'Terug naar v' + (i + 1))), false, { disabled: session.calibrationChanged })
    ]);
    const history = card('Kalibratiegeschiedenis', help('Terugzetten maakt een nieuwe versie. De originele data blijft altijd beschikbaar.'), table(['Versie', 'Moment', 'Notitie', ''], historyRows));
    history.append(bar(
      btn('Terug naar gelogd', safe(() => applyCalibration(SL.CAL0, 'Terug naar gelogde waarden')), false, { disabled: session.calibrationChanged }),
      btn('Bewaar in bootgeschiedenis', safe(async () => {
        const b = boat(); b.calibrationHistory.push({ at: Date.now(), sessionId: session.id, baseline: session.baseline, value: SL.copy(A.calib) });
        touch(); await persist(); banner('Opgeslagen bij de boot. Nieuwe logs starten met nul extra correctie om dubbele kalibratie te voorkomen.');
      })),
      btn('Kalibratie exporteren', () => dl('SailLens.calibration.json', JSON.stringify({ app: 'SailLens', type: 'calibration', ...A.calib }, null, 2)))
    ));
    c.append(history);
  }
  function applyCalibration(value, note = 'Handmatig toegepast') {
    if (session.calibrationChanged) throw new Error('Splits eerst de sessie op instrumentinstelling.');
    const cal = validateCalib(value), s = snapshot(), D = process(s, cal);
    session.calibrationHistory.push({ at: Date.now(), value: SL.copy(cal), previous: SL.copy(A.calib), note, manoeuvrePairs:SL.copy(session.manoeuvrePairs||{}), references: Object.values(session.reviews).filter(r => r.calibration).map(r => SL.copy(r)), profileRevision: session.profile.revision });
    A.calib = cal; session.calib = cal; session.draft = SL.copy(cal); A.D = D; session.preview = false; recompute(); show('cal');
  }
  function analyse(comparisonData=A.D) {
    const c = pane('analysis'); if (!A.D) return;
    const threshold = session.slowThreshold || 95, stats = SL.slowStats(comparisonData, session.reviews, session.selections.analysis, threshold, session.analysisFilter);
    const ps = WF.filteredPhases(A.D.phases), avg = (list, k) => SL.mean(list.map(p => p.v[k]).filter(fin));
    const tone = v => !fin(v) ? '' : v >= 100 ? 'good' : v < threshold ? 'low' : '';
    const course = (label, mode) => {
      const list = ps.filter(p => p.mode === mode), v = avg(list, 'VMG%'), bb = avg(list.filter(p => p.tack === 'Port'), 'VMG%'), sb = avg(list.filter(p => p.tack === 'Stbd'), 'VMG%');
      return kpi(label, f1(v, 1), fin(v) ? '%' : '', fin(v) ? 'BB ' + f1(bb, 1) + ' · SB ' + f1(sb, 1) + ' · ' + list.length + ' fases' : stats.target ? 'geen fases' : 'polar nodig', tone(v));
    };
    const turns = type => { const all = A.D.mans.filter(m => m.type === type), loss = all.map(m => m.loss).filter(fin); return [all.length, loss.length ? SL.quant(loss, .5) : NaN]; };
    const [tacks, tackLoss] = turns('Tack'), [gybes, gybeLoss] = turns('Gybe'), lost = v => !fin(v) ? 'geen verlies berekend' : Math.abs(v) < .5 ? 'mediaan zonder verlies' : 'mediaan ' + f1(Math.abs(v), 0) + (v > 0 ? ' m verlies' : ' m winst');
    const wind = A.D.ch.TWS ? SL.channelStats(A.D.ch.TWS, SL.replayMask(A.D, session.reviews), A.D.i0, A.D.i1, false).avg : NaN;
    const windPhases = ps.map(p => p.v.TWS).filter(fin);
    c.append(h('div', { class: 'kpis' }, course('VMG aan de wind', 'Upwind'), course('VMG voor de wind', 'Downwind'),
      kpi('Wind', f1(windPhases.length ? SL.mean(windPhases) : wind, 1), ' kn', windPhases.length ? f1(SL.quant(windPhases, .05), 0) + ' tot ' + f1(SL.quant(windPhases, .95), 0) + ' kn' : ''),
      kpi('Tacks', tacks, '', lost(tackLoss)), kpi('Gijpen', gybes, '', lost(gybeLoss)), kpi('Vaartijd', dur(stats.valid).slice(0, 5), ' uur', stats.target ? f1(stats.percent, 0) + '% onder ' + threshold + '% polar' : '')));
    // What is missing decides what can be trusted; say it before the numbers are read.
    c.querySelector('.kpis').append(h('div', { class: 'kpi-action noprint' }, btn('Dagrapport maken', () => DayReport.dialog(), true)));
    const todo = [];
    if (!A.events?.events?.length) todo.push(['Geen events: races, rakken en zeilen ontbreken.', 'Events toevoegen', () => show('events')]);
    if (!stats.target) todo.push(['Geen polar: percentages en targets ontbreken.', 'Polar toevoegen', () => Workbench.polarDialog()]);
    if (A.D.warn?.length) todo.push([A.D.warn.join(' '), 'Naar Gegevens', () => show('setup')]);
    if (todo.length) c.append(h('section', { class: 'card todo' }, todo.map(([text, label, go]) => h('div', {}, h('span', {}, text), btn(label, go)))));
    const track = h('canvas', { 'aria-label': 'Track van de sessie, gekleurd op bootsnelheid' }), trackBox = h('div', { class: 'track-box' }, track);
    const trackCard = card('Track', trackBox); trackCard.classList.add('overview-track');
    const right = h('div', { class: 'overview-right' }, Workbench.legOverview(comparisonData, A.D, session, threshold)); c.append(h('div', { class: 'overview-main' }, trackCard, right));
    timePanel(right, false);
    const more = h('div', { class: 'overview-more' }); c.append(more); more.append(card('Waar ging snelheid verloren', stats.target ? help(`${dur(stats.slow)} onder ${threshold}% van de polar: ${dur(stats.manoeuvre)} rond manoeuvres en ${dur(stats.straight)} rechtuit.`) : help('Voeg een polar toe om te zien waar je onder de polarsnelheid voer.'),
      table(['Langzaam tijdvak', 'Duur', ''], stats.slowRanges.filter(x => x.seconds >= 10).sort((a, b) => b.seconds - a.seconds).slice(0, 8).map(r => [tstr(r.start) + ' – ' + tstr(r.end), dur(r.seconds), btn('Onderzoek', () => RaceTools.compareSlow(r))])),
      h('details', {}, h('summary', {}, 'Drempel en berekening'), bar(field('Drempel polar %', h('input', { type: 'number', min: 1, max: 150, value: threshold, onchange: e => { session.slowThreshold = Math.max(1, Math.min(150, +e.target.value || 95)); show('analysis'); } }))),
        help(`BSP gedeeld door polarsnelheid. Telt alle geldige vaartijd met een polar of gelogde target, ook buiten de stabiele fases. Vaartijd: race actief, of TWS ≥ 2 kn, |TWA| ≥ 25° en BSP ≥ 0,2 kn. Manoeuvre: ${A.cfg.manBefore} s ervoor tot ${A.cfg.manAfter} s erna. Zonder target: ${dur(stats.unknown)}. Ongeldig: ${stats.invalid} s, buiten performance gehouden: ${stats.excluded} s. Polarbron: ${A.D.polarSrc}.`))));
    comparison(more, comparisonData); notes(more);
    const data = A.D;
    const resize = () => { const w = trackBox.clientWidth || 600, H = trackBox.clientHeight || 340; drawMap(track, { data, v: 'BSP', w, h: H, bar: H > 0 && w > 700 }); };
    resize(); if (window.ResizeObserver) { overviewObserver?.disconnect(); overviewObserver = new ResizeObserver(() => { if (A.tab === 'analysis' && track.isConnected) resize(); }); overviewObserver.observe(trackBox); }
  }
  function comparison(c,data=A.D) {
    if (!session||!data) return;
    const ranges = ['A', 'B'].map(k => session.selections[k]);
    const mask=SL.replayMask(data,session.reviews);
    if(Object.values(session.analysisFilter||{}).some(Boolean)){
      for(let i=data.i0;i<data.i1;i++)if(!SL.sampleMatches(data,i,session.analysisFilter))mask[i]=1;
    }
    const keys=['BSP','TWS','TWD','absTWA','VMG','VMG%','Heel','Rudder',...session.profile.formulas.map(x=>x.name)];
    const differences={};
    const rows=keys.filter(k=>data.ch[k]).map(k=>{
      const formula=session.profile.formulas.find(x=>x.name===k);
      const circular=SL.ANG.test(k)||formula?.type==='angle';
      const unit=formula?.unit||replayUnit(k);
      const [a,b]=ranges.map(r=>{
        if(!r)return {avg:NaN,n:null};
        const [lo,hi]=rangeIndices(r,data);
        return SL.channelStats(data.ch[k],mask,lo,hi,circular);
      });
      const d=differences[k]=circular?SL.w180(b.avg-a.avg):b.avg-a.avg;
      const name=k==='absTWA'?'|TWA|':k;
      return [name+(unit&&!name.endsWith(unit)?' · '+unit:''),f1(a.avg,2),f1(b.avg,2),
        (d>0?'+':'')+f1(d,2),a.n??'–',b.n??'–'];
    });
    const label=(k,r)=>r?k+' · '+tstr(r.start)+' – '+tstr(r.end):k+' niet gekozen';
    const comparisonCard=card('Vergelijk A / B',
      help('Beide tijdvakken gebruiken dezelfde analysefilters. n telt de geldige seconden per kanaal.'),
      table(['Gemiddelde',label('A',ranges[0]),label('B',ranges[1]),'B − A','n A','n B'],rows,'num'),
      bar(['A','B'].map((k,i)=>btn('Bekijk '+k,()=>{
        session.selections.analysis={...ranges[i]};session.viewport=rangeIndices(ranges[i]);
        A.cur=session.viewport[0];A.ml={};show('analysis');
        document.querySelector('#t-analysis .wf-map')?.scrollIntoView?.({block:'center'});
      },false,{disabled:!ranges[i]}))),
      ranges.every(Boolean)&&(Math.abs(differences.TWS)>2||Math.abs(differences.absTWA)>10)?
        notice('Wind of vaarhoek verschilt tussen A en B. Het verschil in snelheid kan ook door de omstandigheden komen.'):null);
    comparisonCard.classList.add('compare-reference');c.append(comparisonCard);
  }
  function notes(c) {
    const text = h('textarea', { rows: 3, class: 'note', id: 'debrief-note', placeholder: 'Wat viel op? Wat wil je de volgende sessie testen?' });
    c.append(card('Notities voor de debrief', text, btn('Notitie bewaren bij selectie', () => { if (!text.value.trim()) return; session.notes.push({ id: SL.uid(), text: text.value.trim(), range: SL.copy(session.selections.analysis), at: Date.now(), calibrationVersion: session.calibrationHistory.length, profileRevision: session.profile.revision }); touch(); show(A.tab); }), session.notes.map(n => h('article', { class: 'wf-note' }, h('b', {}, n.range ? tstr(n.range.start) + ' – ' + tstr(n.range.end) : 'Hele sessie'), h('p', {}, n.text), help('Profiel v' + n.profileRevision + ' · kalibratie v' + n.calibrationVersion)))));
  }
  function boatSettings() {
    const c = pane('boat'), b = Boats.profile(); if (!b) { c.append(card('Bootprofiel', Boats.name() ? [help(Boats.name() + ' heeft hier nog geen profiel voor polar, kanalen en formules.'), btn('Profiel maken', () => { ownProfile(); show('boat'); }, true)] : btn('Boot toevoegen', () => show('home'), true))); return; }
    let oldName = b.name;
    WF.editBoatId = b.id;
    const changed = () => { b.revision++; b.updated = Date.now(); touch(); };
    c.append(h('div', { class: 'page-head' }, h('h2', {}, 'Bootinstellingen · ' + b.name)),
      card('Vaste instellingen', h('div', { class: 'form' }, field('Bootnaam', h('input', { value: b.name, oninput: e => { if (e.target.value.trim()) { b.name = e.target.value.trim(); changed(); } }, onchange: () => { Boats.rename(b, oldName); oldName = b.name; c.querySelector('.page-head h2').textContent = 'Bootinstellingen · ' + b.name; STUDIO.chrome(); } })), field('Instrumenten / uitgangskalibratie', h('input', { value: b.baseline, oninput: e => { b.baseline = e.target.value; changed(); } }))),
        help(`Profiel v${b.revision}. Nieuwe sessies nemen deze instellingen over. Bestaande sessies behouden hun eigen versie.`),
        session?.boatId === b.id ? bar(btn('Profiel toepassen op deze sessie', safe(() => { const old = session.profile, oldCfg = A.cfg; session.profile = SL.copy(b); A.cfg = { ...A.cfg, boat: b.name }; if (!recompute()) { session.profile = old; A.cfg = oldCfg; return; } touch(); show('boat'); banner('Bootprofiel overgenomen; variabelen opnieuw berekend.'); }), true), btn('Huidige detectie als bootstandaard', () => { b.cfg = { ...SL.copy(A.cfg), tStart: null, tEnd: null }; b.chart = SL.copy(A.chart); changed(); show('boat'); })) : null));
    c.append(card('Polar & targets',bar(btn(b.polar?'Bootpolar bekijken':'Polar toevoegen',()=>Workbench.polarDialog(b),true),
      h('span',{},b.polar?(b.polarName||'Bootpolar')+' · '+b.polar.rows.length+' windsnelheden':'Nog geen bootpolar'),
        A.SP.length?btn('Targets voorstellen',()=>SeasonLab.open('targets')):null,
        b.polarHistory?.length?btn('Vorige polar terugzetten',safe(async()=>{const old=b.polarHistory.at(-1);b.polarHistory=b.polarHistory.slice(0,-1);b.polar={rows:SL.copy(old.rows),src:'file'};b.polarName=old.name;changed();await persist();show('boat');banner('Polar teruggezet: '+old.name);})):null),
      help('Standaard voor nieuwe sessies. Gebruik Polar in de bovenbalk om alleen de geopende sessie te wijzigen.')));
    const mappings = b.channels || (b.channels = []);
    c.append(card('Kanalen & eenheden', help('Selecteer de bron en de canonieke naam. Standaard: knopen en graden; stuurboord positieve AWA/TWA. Gebruik factor −1 voor een omgekeerd teken, 1,943844 voor m/s → kn of 57,29578 voor rad → deg.'),
      table(['Bronkanaal', 'Gebruik als', 'Factor', 'Offset', ''], mappings.map((m, i) => [h('input', { value: m.source, 'aria-label': 'Bronkanaal', oninput: e => { m.source = e.target.value; changed(); } }), h('input', { value: m.target, 'aria-label': 'Doelkanaal', oninput: e => { m.target = e.target.value; changed(); } }), h('input', { type: 'number', step: 'any', value: m.factor, 'aria-label': 'Kanaalfactor', oninput: e => { m.factor = +e.target.value; changed(); } }), h('input', { type: 'number', step: 'any', value: m.offset, 'aria-label': 'Kanaaloffset', oninput: e => { m.offset = +e.target.value; changed(); } }), btn('Verwijder', () => { mappings.splice(i, 1); changed(); show('boat'); })])),
      btn('Kanaaltoewijzing toevoegen', () => { mappings.push({ source: 'BSP', target: 'BSP', factor: 1, offset: 0 }); changed(); show('boat'); }),
      help(A.raw ? 'Beschikbare bronkanalen: ' + Object.keys(A.raw.ch).join(', ') : 'Open een sessie om de beschikbare bronkanalen te zien.')));
    const edit = WF.formulaEdit || { name: '', expression: '', unit: '', type: 'number', description: '' };
    const input = (key, id, placeholder) => h('input', { id, value: edit[key], placeholder, oninput: e => { edit[key] = e.target.value; WF.formulaEdit = edit; } });
    const preview = h('div', { id: 'formula-preview', role: 'status' });
    const candidate = () => { const defs = SL.copy(b.formulas); const idx = defs.findIndex(x => x.name === (edit.originalName || edit.name)); const d = { name: edit.name.trim(), expression: edit.expression, unit: edit.unit.trim(), type: edit.type, description: edit.description, version: idx >= 0 ? (defs[idx].version || 1) + 1 : 1 }; if (idx >= 0) defs[idx] = d; else defs.push(d); const reserved = A.D ? Object.keys(A.D.ch).filter(k => !(session?.profile.formulas || []).some(d => d.name === k)) : ['BSP', 'TWA', 'TWS', 'TWD', 'AWA', 'AWS', 'SOG', 'HDG', 'VMG']; SL.compileFormulas(defs, reserved); return defs; };
    c.append(card('Variabelen & formules', help('Formules horen bij deze boot. Ze gebruiken de actieve gekalibreerde kanalen. raw.BSP gebruikt het oorspronkelijke logkanaal; [VMG%] verwijst naar een naam met speciale tekens.'),
      table(['Naam', 'Formule', 'Eenheid', 'Versie', ''], b.formulas.map(d => [d.name, d.expression, d.unit, d.version, bar(btn('Bewerk', () => { WF.formulaEdit = { ...d, originalName: d.name }; show('boat'); }), btn('Verwijder', safe(() => { const next = b.formulas.filter(x => x.name !== d.name); if (next.some(x => SL.expression(x.expression).refs.includes(d.name))) throw new Error('Een andere formule gebruikt deze variabele. Pas die eerst aan.'); b.formulas = next; changed(); show('boat'); })))])),
      h('div', { class: 'form' }, field('Naam', input('name', 'formula-name', 'VMG_signed')), field('Formule', input('expression', 'formula-expression', 'BSP * cosD(TWA)')), field('Eenheid', input('unit', 'formula-unit', 'kn')), field('Type', sel('formula-type', ['number', 'angle', 'boolean'], edit.type, v => { edit.type = v; WF.formulaEdit = edit; })), field('Beschrijving', input('description', 'formula-description', 'Wat beschrijft deze variabele?'))),
      bar(btn('Voorbeeld berekenen', safe(() => { const defs = candidate(); if (!A.raw || session.boatId !== b.id) throw new Error('Open een sessie van deze boot om een voorbeeld te berekenen.'); const s = snapshot(); s.profile.formulas = defs; const D = process(s); const q = D.formulaDiagnostics.find(x => x.name === edit.name); const arr = Array.from(D.ch[edit.name]).filter(fin); preview.textContent = q.missing.length ? 'Ontbreekt: ' + q.missing.join(', ') : `${q.valid} geldige waarden · gemiddelde ${f1(SL.mean(arr), 3)} ${edit.unit} · ${q.invalid} ontbrekend/ongeldig`; })),
        btn('Formule opslaan bij boot', safe(() => { b.formulas = candidate(); changed(); WF.formulaEdit = null; show('boat'); banner('Formule opgeslagen. Pas het profiel expliciet toe om ook deze sessie opnieuw te berekenen.'); }), true), btn('Nieuw', () => { WF.formulaEdit = null; show('boat'); })), preview,
      h('details', {}, h('summary', {}, 'Functies & rekenregels'), help('+, −, *, /, ^, vergelijkingen, && en ||. abs, sqrt, min, max, clamp, sinD, cosD, tanD, atan2D, wrap180, wrap360, angleDiff, if en coalesce. Hoekfuncties gebruiken graden. Ontbrekende waarden en delen door nul blijven ontbrekend. Eenheden worden vastgelegd; controleer zelf de dimensies van je formule.'))));
    c.append(card('Referenties van de boot', help((b.polar ? 'Polar opgeslagen · ' : 'Nog geen polar · ') + b.sails.length + ' zeilen · ' + b.calibrationHistory.length + ' kalibraties'),
      b.calibrationHistory.length ? table(['Datum', 'Context', 'BSP factor', 'MHU offset'], b.calibrationHistory.map(v => [new Date(v.at).toLocaleString('nl-NL'), v.baseline || '—', f1(v.value.bspK, 3), f1(v.value.awaOff)])) : null,
      help('Een opgeslagen kalibratie is geschiedenis en context. Een nieuw log begint met nul extra correctie; zo pas je een reeds aan boord ingevoerde correctie niet dubbel toe.')));
  }
  async function init() {
    const extra = [['boat', 'Bootinstellingen'], ['review', 'Beoordelen'], ['analysis', 'Analyse']];
    for (const [id, title] of extra) { TITLE[id] = title; $('#panes').append(h('div', { id: 't-' + id, class: 'tabpane', hidden: '' })); }
    TITLE.home = 'Home'; TITLE.setup = 'Gegevens'; TITLE.cal = 'Kalibratie'; ANY.add('boat'); DAYONLY.add('review'); DAYONLY.add('analysis');
    TITLE.season='Seizoen';
    $('.topbar').append(h('span', { id: 'wf-save', class: 'chip', role: 'status', 'aria-live': 'polite' }));
    cloud.mount($('.topbar'));
    R.home = home; R.sessions = sessionsPage; R.manage = manage; R.setup = setup; R.boat = boatSettings; R.review = review; R.cal = calibration; R.analysis = analyse;
    const oldReport = R.report; R.report = () => { oldReport(); if (!session) return; const c = $('#t-report .report') || $('#t-report'); c.prepend(h('section', { class: 'rsec' }, h('h2', {}, session.name + ' · debrief'), help('Boot: ' + session.profile.name + ' · profiel v' + session.profile.revision + ' · kalibratie v' + session.calibrationHistory.length), help(session.baseline || 'Geen instrumentcontext ingevuld.'), help('Samenvatting en track tonen de volledige sessie. Fasegrafieken en eigen variabelen volgen de actieve selectie en beoordelingen. ' + (session.selections.analysis ? dstr(session.selections.analysis.start) + ' – ' + dstr(session.selections.analysis.end) : 'Geen tijdselectie.')), session.notes.map(n => h('p', {}, (n.range ? tstr(n.range.start) + '–' + tstr(n.range.end) + ': ' : '') + n.text)))); if (session.profile.formulas.length) c.append(card('Eigen variabelen', table(['Naam', 'Formule', 'Eenheid', 'Versie', 'Fasegemiddelde'], session.profile.formulas.map(d => [d.name, d.expression, d.unit, d.version, f1((d.type === 'angle' ? SL.cmean : SL.mean)(filteredPhases(A.D.phases).map(p => p.v[d.name])), 3)])))); };
    STUDIO.init();SeasonLab.init();
    document.addEventListener('change', () => { if (session) touch(); });
    document.addEventListener('input', e => { if (session && e.target.matches('textarea.note,input,select')) touch(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && dirty) persist().catch(() => {}); });
    try { const saved = await db.get('workspace'); if (saved?.version === 1 && saved.type === 'workspace') library = saved; saveMessage = 'Opgeslagen in deze browser'; }
    catch (e) { saveMessage = 'Opslag niet beschikbaar'; banner(e.message + '. Gebruik projectexport om je werk te bewaren.', true); }
    loading = true;
    if (library.lastSession) { try { const s = SL.validateSession(await db.get('session:' + library.lastSession)); adopt(s, process(s)); } catch (e) { banner('Laatste sessie kon niet worden geopend: ' + e.message, true); } }
    seasonChanged(SL.nameDays(A.S.days, library.boats) > 0); show('home'); loading = false; status(); sentBoats = JSON.stringify(library.boats); await cloud.init(); await shared.init();
  }
  return { regattas, confirmForget, switchBoat, onlineEntries: () => shared.entries(), importDay, knownDays, forget, seasonTodo, seasonMissing, synced: () => shared.info().active, noticed: () => shared.noticed(), dayRemoved: id => shared.dayRemoved(id), dropDays, usePolar, selectionBar, pairForReview, resetTime, timePanel, notes, comparison, openVersion, open, create, init, resolve, afterShow, touch, persist, importFiles, filteredPhases, phaseMatches, rangeIndices, exportProject, importProject, get session() { return session; }, get library() { return library; }, get dirty() { return dirty; }, recompute, process, snapshot, applyCalibration, objects, comparison, editBoatId: null, formulaEdit: null };
})();
