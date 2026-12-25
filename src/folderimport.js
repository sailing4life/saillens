'use strict';
/* Load a whole season in one go: choose a folder, get one session per sailing day. */
(() => {
  const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  const nextDay = d => new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
  /* Expedition writes log-2026May11.csv. RaceReplay adds .proc; other endings are extracts or tests. */
  function logName(name) {
    const m = /^log-?(\d{4})([a-z]{3})(\d{2})(.*)\.(csv|log)$/i.exec(name), month = m && MONTHS.indexOf(m[2].toLowerCase());
    if (!m || month < 0) return null;
    const rest = m[4].toLowerCase();
    return {day: m[1] + '-' + String(month + 1).padStart(2, '0') + '-' + m[3], rank: rest === '' ? 0 : rest === '.proc' ? 1 : /normed|changed|postcal/.test(rest) ? 2 : 3};
  }
  /* logs: {name,size}; events: {name,size,day,days:{day:count},turns}. One session per day; a race through the night becomes one session. */
  function planLogDays(logs, events) {
    const byDay = new Map(), skipped = [];
    for (const file of logs) {
      const n = logName(file.name);
      if (n) (byDay.get(n.day) || byDay.set(n.day, []).get(n.day)).push({file, rank: n.rank}); else skipped.push(file);
    }
    // The fullest event file of a day wins from copies and first drafts.
    const best = new Map();
    for (const e of events) if (e.day && (!best.has(e.day) || e.turns + e.count > best.get(e.day).turns + best.get(e.day).count)) best.set(e.day, e);
    const days = [...byDay.keys()].sort(), used = new Set(), plan = [];
    for (const day of days) {
      if (used.has(day)) continue;
      const choices = list => list.sort((a, b) => a.rank - b.rank || b.file.size - a.file.size).map(x => x.file);
      const row = {day, logs: [choices(byDay.get(day))], events: best.get(day) || null, until: day};
      const next = nextDay(day);
      if (row.events && row.events.days[next] >= 3 && byDay.has(next) && !best.has(next)) { row.logs.push(choices(byDay.get(next))); row.until = next; used.add(next); }
      plan.push(row);
    }
    return {days: plan, skipped, eventsWithoutLog: [...best.keys()].filter(d => !byDay.has(d)).sort()};
  }
  async function readFolder(files) {
    const logs = [], events = [];
    for (const f of files) {
      if (/\.(csv|log)$/i.test(f.name) && f.size > 1000) { if (/^log/i.test(f.name)) logs.push(f); }
      else if (/\.xml$/i.test(f.name) && f.size < 8e6) {
        const text = await f.text(); if (!/<daysail|<events[\s>]/.test(text.slice(0, 20000))) continue;
        let ev; try { ev = SL.parseEvents(text); ev.xml = text; } catch { continue; }
        const days = {}; for (const e of ev.events) { const d = new Date(e.tl).toISOString().slice(0, 10); days[d] = (days[d] || 0) + 1; }
        events.push({file: f, name: f.name, size: f.size, days, day: /^\d{4}-\d\d-\d\d$/.test(ev.meta.date) ? ev.meta.date : Object.keys(days).sort()[0], count: ev.events.length, turns: SL.fileTurns(ev).length, boat: ev.meta.boat});
      }
    }
    return {...planLogDays(logs, events), boat: events.find(e => e.boat)?.boat || ''};
  }
  Object.assign(SL, {planLogDays, readFolder, logName});
})();
