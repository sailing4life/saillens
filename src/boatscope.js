'use strict';
/* Which data belongs to which boat. Sessions point at a boat profile; season days, regatta reports and online sessions only
   carry a name. A profile remembers its earlier names, so a renamed or differently spelled boat stays one boat. No DOM. */
(() => {
  const boatKey = name => String(name || 'Boat').trim().toLowerCase();
  /* A current name wins from an earlier one. */
  function boatResolver(boats) {
    const names = new Map();
    for (const b of boats) for (const n of b.aliases || []) names.set(boatKey(n), b);
    for (const b of boats) names.set(boatKey(b.name), b);
    return name => names.get(boatKey(name)) || null;
  }
  /* Everything one can choose: the profiles, one entry per name, and names that have data here or online but no profile yet. */
  function boatGroups({boats = [], days = [], entries = []}) {
    const find = boatResolver(boats), groups = new Map();
    const at = (name, boat) => { const key = boatKey(name); if (!groups.has(key)) groups.set(key, {key, name, ids: [], example: !!boat?.example, days: 0, online: 0}); return groups.get(key); };
    for (const b of boats) at(b.name, b).ids.push(b.id);
    for (const d of days) at(find(d.boat)?.name || d.boat || 'Boat').days++;
    for (const e of entries) at(find(e.boat)?.name || e.boat || 'Boat').online++;
    return [...groups.values()].sort((a, b) => a.example - b.example || a.name.localeCompare(b.name));
  }
  /* Gives season days the current name of their boat. Returns how many changed. */
  function nameDays(days, boats) {
    const find = boatResolver(boats); let n = 0;
    for (const d of days) { const b = find(d.boat); if (b && d.boat !== b.name) { d.boat = b.name; n++; } }
    return n;
  }
  function addAlias(boat, name) {
    const key = boatKey(name); if (!String(name || '').trim()) return;
    boat.aliases = (boat.aliases || []).filter(n => ![key, boatKey(boat.name)].includes(boatKey(n)));
    if (key !== boatKey(boat.name)) boat.aliases = [...boat.aliases, String(name).trim()].slice(-20);
  }
  Object.assign(SL, {boatKey, boatResolver, boatGroups, nameDays, addAlias});
})();
