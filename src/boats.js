'use strict';
/* The boat one is working with. Every screen outside a session shows only its data. */
const GLOBAL_TABS = ['home', 'sessions', 'season', 'boat', 'manage'];
const Boats = (() => {
  const lib = () => WF.library, all = () => A.S?.days || [];
  const list = () => SL.boatGroups({boats: lib().boats, days: all(), entries: WF.onlineEntries()});
  const nameOf = id => lib().boats.find(b => b.id === id)?.name;
  function active() {
    const groups = list(), want = lib().activeBoat; if (!groups.length) return null;
    const chosen = groups.find(g => g.ids.includes(want) || 'name:' + g.key === want); if (chosen) return chosen;
    // Nothing chosen yet: continue with the boat that sailed last.
    const recent = lib().sessions.filter(s => !s.demo).sort((a, b) => (b.start ?? b.created ?? 0) - (a.start ?? a.created ?? 0))[0];
    const last = [...all()].sort((a, b) => b.date.localeCompare(a.date))[0], find = SL.boatResolver(lib().boats);
    return groups.find(g => recent && g.ids.includes(recent.boatId)) || groups.find(g => last && g.key === SL.boatKey(find(last.boat)?.name || last.boat)) || groups[0];
  }
  function profile() {
    const g = active(), own = lib().boats.filter(b => g?.ids.includes(b.id));
    return own.find(b => b.id === lib().activeBoat) || own.sort((a, b) => (b.updated || 0) - (a.updated || 0))[0] || null;
  }
  const name = () => active()?.name || '';
  function mine() { const g = active(), find = SL.boatResolver(lib().boats); return boat => !!g && SL.boatKey(find(boat)?.name || boat) === g.key; }
  const days = () => { const own = mine(); return all().filter(d => own(d.boat)); };
  const sessions = () => { const g = active(); return lib().sessions.filter(s => g?.ids.includes(s.boatId)); };
  const entries = () => { const own = mine(); return WF.onlineEntries().filter(e => own(e.boat)); };
  const reports = () => { const own = mine(); return WF.regattas.list().filter(r => own(r.boat)); };
  /* Names in the season without a profile, while there are profiles they could belong to. */
  const loose = () => lib().boats.some(b => !b.example) ? list().filter(g => !g.ids.length && g.days) : [];
  /* Days that are about to be stored, under the current name of their boat. */
  const canon = list => { SL.nameDays(list, lib().boats); return list; };
  /* Settings that belong to the boat one was looking at. */
  function reset() {
    SeasonLab.state.filter = {steady: true}; SeasonLab.state.polar = 'day'; SeasonLab.state.tg = null; Regatta.leave();
    WF.editBoatId = null; WF.formulaEdit = null; seasonChanged(false);
  }
  /* The boat follows the session that is opened. */
  function follow(boatId) { const before = active()?.key; lib().activeBoat = boatId; if (active()?.key !== before) reset(); }
  function choose(key) { const g = list().find(g => g.key === key); if (!g) return; lib().activeBoat = g.ids[0] || 'name:' + g.key; reset(); }
  /* Data under another name belongs to this boat as well. */
  function link(from, boatId) {
    const b = lib().boats.find(b => b.id === boatId); if (!b) return;
    const was = active()?.key; SL.addAlias(b, from); b.updated = Date.now(); seasonChanged();
    if (was === SL.boatKey(from)) { lib().activeBoat = b.id; reset(); }
    WF.touch();
  }
  function rename(b, old) { if (SL.boatKey(old) !== SL.boatKey(b.name)) SL.addAlias(b, old); seasonChanged(); WF.touch(); }
  return {list, active, profile, name, nameOf, mine, days, sessions, entries, reports, loose, canon, follow, choose, link, rename};
})();
