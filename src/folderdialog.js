'use strict';
const FolderImport = (() => {
  let busy = false;
  const mb = n => (n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace('.', ',') + ' MB';
  const dayLabel = d => new Date(d + 'T00:00:00Z').toLocaleDateString('nl-NL', {timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long', year: 'numeric'});
  function pick() {
    const input = h('input', {type: 'file', webkitdirectory: '', multiple: '', hidden: ''});
    input.onchange = () => { input.remove(); if (input.files.length) review([...input.files]).catch(e => banner(e.message, true)); };
    document.body.append(input); input.click();
  }
  async function review(files) {
    if (busy) return; busy = true;
    const status = h('p', {role: 'status'}, 'Bestanden bekijken…'), body = h('div', {class: 'folder-days'});
    const start = h('button', {type: 'button', class: 'primary', disabled: ''}, 'Dagen laden'), close = h('button', {type: 'button'}, 'Sluiten');
    const boatName = h('input', {id: 'folder-boat', 'aria-label': 'Boot', list: 'folder-boats'});
    const dlg = h('dialog', {class: 'desk-dialog folder-dialog', 'aria-label': 'Map laden'}, h('div', {class: 'bar'}, h('h3', {}, 'Map laden'), close),
      status, h('div', {class: 'form'}, field('Boot', boatName), h('datalist', {id: 'folder-boats'}, WF.library.boats.map(b => h('option', {value: b.name})))), body, h('div', {class: 'bar'}, start));
    let running = false, stop = false, rows;
    const finish = () => { if (running) { stop = true; status.textContent = 'Stopt na deze dag…'; return; } dlg.remove(); busy = false; banner(''); show(rows?.some(r => r.done) ? 'home' : A.tab); };
    close.onclick = finish; dlg.addEventListener('cancel', e => { e.preventDefault(); finish(); });
    document.body.append(dlg); if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    let plan;
    try { plan = await SL.readFolder(files); }
    catch (e) { status.textContent = 'De map kan niet worden gelezen. ' + e.message; return; }
    const own = WF.library.boats.filter(b => !b.example);
    boatName.value = SL.boatResolver(own)(plan.boat || ' ')?.name || (Boats.active()?.example ? '' : Boats.name()) || plan.boat;
    if (!plan.days.length) { status.textContent = 'Geen logs gevonden met een naam als log-2026May11.csv. Losse logs laad je bij een sessie.'; return; }
    rows = plan.days.map(d => ({...d, box: h('input', {type: 'checkbox', 'aria-label': dayLabel(d.day)}), note: h('span')}));
    const known = () => { const boat = own.find(b => b.name.trim().toLowerCase() === boatName.value.trim().toLowerCase()); return WF.knownDays(boat?.id, boatName.value); };
    function mark() {
      const days = known();
      for (const r of rows) if (!r.done) { const has = days.has(r.day) || days.has(r.until); r.box.checked = !has; r.note.textContent = has ? 'Staat er al' : r.events ? '' : 'Zonder events'; }
      count();
    }
    const count = () => { const n = rows.filter(r => r.box.checked && !r.done).length; start.disabled = running || !n; start.textContent = n === 1 ? '1 dag laden' : n + ' dagen laden'; };
    body.append(table(['', 'Dag', 'Log', 'Events', ''], rows.map(r => { r.box.onchange = count; return [r.box, dayLabel(r.day) + (r.until !== r.day ? ' (door de nacht)' : ''),
      r.logs.map(l => l[0].name + ' · ' + mb(l[0].size)).join(' + '), r.events?.name || '–', r.note]; })));
    if (plan.skipped.length) body.append(h('details', {}, h('summary', {}, plan.skipped.length + ' logs zonder datum in de naam, niet gebruikt'), h('p', {class: 'muted'}, plan.skipped.map(f => f.name).join(' · '))));
    if (plan.eventsWithoutLog.length) body.append(h('p', {class: 'muted'}, 'Events zonder log: ' + plan.eventsWithoutLog.join(' · ')));
    status.textContent = plan.days.length + ' vaardagen gevonden. Elke dag wordt een sessie.' + (plan.boat && SL.boatKey(plan.boat) !== SL.boatKey(boatName.value) ? ' De eventbestanden noemen de boot ' + plan.boat + '.' : '');
    boatName.oninput = mark; mark();
    start.onclick = async () => {
      if (!boatName.value.trim()) { status.textContent = 'Vul de naam van de boot in.'; boatName.focus(); return; }
      running = true; stop = false; boatName.disabled = true; count(); close.textContent = 'Stoppen';
      const todo = rows.filter(r => r.box.checked && !r.done); let ok = 0, failed = 0;
      for (const r of todo) {
        if (stop) break;
        status.textContent = `Dag ${ok + failed + 1} van ${todo.length}: ${dayLabel(r.day)}`; r.note.textContent = 'Bezig…';
        const error = await WF.importDay(boatName.value.trim(), r.logs, r.events?.file).catch(e => e.message);
        if (error) { failed++; r.note.textContent = 'Niet geladen: ' + error; } else { ok++; r.done = true; r.box.checked = false; r.box.disabled = true; r.note.textContent = 'Geladen'; }
      }
      running = false; boatName.disabled = false; close.textContent = 'Sluiten'; count();
      status.textContent = `${ok} ${ok === 1 ? 'dag' : 'dagen'} geladen` + (failed ? `, ${failed} niet gelukt` : '') + '.' + (WF.onlineBoat(boatName.value) ? ' Ze worden nu op de site gezet; houd dit venster open.' : '');
    };
  }
  return {pick, review};
})();
