'use strict';
/* SailLens tabs (part 2): calibration, ML, season database, report, boot. */
const withScope = (s, fn) => { const sv = A.scope; A.scope = s; try { return fn(); } finally { A.scope = sv; } };
const pm = (v, se, d = 1) => f1(v, d) + (fin(se) ? ' ± ' + f1(se, d) : '');

/* ---------------- Calibration ---------------- */
function calAll(ps, mv) { const bsp = SL.calBsp({ magVar: mv || 0 }, ps), wind = SL.calWind(ps), awa = SL.calAwa(ps), cur = SL.calCurrent(ps, mv || 0); return { bsp, wind, awa, cur, score: SL.calScore(bsp, wind, awa) }; }
function calFindings(r, logMagVar, mv) {
  const out = [], { bsp, wind, awa } = r;
  if (!bsp.err) {
    const pct = (bsp.k - 1) * 100, sure = bsp.kLo > 1 || bsp.kHi < 1;
    out.push([sure && Math.abs(pct) > 0.7 ? 'warn' : 'good', sure && Math.abs(pct) > 0.7 ? `BSP wijst ${f1(Math.abs(pct))}% te ${pct > 0 ? 'laag' : 'hoog'} aan ten opzichte van GPS. Vermenigvuldig de BSP-kalibratie met ${bsp.k.toFixed(3)} (90%-marge ${bsp.kLo.toFixed(3)}–${bsp.kHi.toFixed(3)}).` : `BSP klopt met GPS: factor ${bsp.k.toFixed(3)} (90%-marge ${bsp.kLo.toFixed(3)}–${bsp.kHi.toFixed(3)}), stroom apart berekend.`]);
    const dsure = bsp.dLo > 0 || bsp.dHi < 0;
    if (dsure && Math.abs(bsp.delta) > 1) { let t = `Het kompas wijst ${f1(Math.abs(bsp.delta))}° te ${bsp.delta > 0 ? 'laag' : 'hoog'} aan ten opzichte van GPS (90%-marge ${f1(bsp.dLo)}° tot ${f1(bsp.dHi)}°).`; if (logMagVar != null && Math.abs(bsp.delta - (logMagVar - (mv || 0))) < 1) t += ` Dat past bij de gelogde magnetische variatie (${f1(logMagVar)}°): HDG lijkt magnetisch. Zet Magnetische variatie bij Log op ${f1(logMagVar)}.`; else t += ` Tel ${f1(bsp.delta)}° op bij de kompasoffset.`; out.push(['warn', t]); }
    else out.push(['good', `Het kompas klopt met GPS binnen ${f1(Math.max(Math.abs(bsp.dLo), Math.abs(bsp.dHi)))}°.`]);
    const tp = bsp.byTack.find(x => x.k === 'Port'), ts = bsp.byTack.find(x => x.k === 'Stbd');
    if (tp && ts && Math.abs(tp.r - ts.r) > 0.012) out.push(['warn', `BSP wijst op ${tp.r > ts.r ? 'bakboord' : 'stuurboord'} ${f1(Math.abs(tp.r - ts.r) * 100)}% lager aan dan op ${tp.r > ts.r ? 'stuurboord' : 'bakboord'}. Mogelijke oorzaak: een logwiel uit het midden of de hellingcorrectie.`]);
    if (bsp.drift) out.push(['bad', `BSP veranderde ${f1(-bsp.drift.d * 100)}% ten opzichte van GPS vanaf ongeveer ${tstr(bsp.drift.at)} en bleef zo. Controleer het logwiel op wier of aangroei.`]);
  }
  const cur = r.cur;
  if (cur && !cur.err) {
    const lsure = cur.hasLee && (cur.lLo > 1 || cur.lHi < 1) && Math.abs(cur.lam - 1) > 0.15;
    out.push([cur.rms0 > 0.2 ? 'warn' : 'good', `De stroom voor en na een manoeuvre verschilt gemiddeld ${f1(cur.rms0, 2)} kn over ${cur.n} manoeuvres` + (cur.rms0 - cur.rms1 > 0.04 ? `; met de gevonden correcties wordt dat ${f1(cur.rms1, 2)} kn.` : ', en geen correctie op BSP, kompas of leeway maakt dat duidelijk kleiner.')]);
    if (lsure) out.push(['warn', `De gelogde leeway lijkt te ${cur.lam < 1 ? 'groot' : 'klein'}. De stroom sluit over manoeuvres het best aan bij ${f1(cur.lam * 100, 0)}% ervan (90%-marge ${f1(cur.lLo * 100, 0)}–${f1(cur.lHi * 100, 0)}%).`]);
  }
  if (!wind.err) {
    for (const b of wind.bins) if (Math.abs(b.e) > 1 && Math.abs(b.e) > 2 * b.se) out.push(['warn', `${b.mode} bij ${b.band} kn: TWD springt ${f1(Math.abs(2 * b.e))}° tussen de boegen. Corrigeer TWA met ${b.e > 0 ? '+' : '−'}${f1(Math.abs(b.e))}° in die windband (±${f1(b.se)}°).`]);
    if (!wind.bins.some(b => Math.abs(b.e) > 1 && Math.abs(b.e) > 2 * b.se)) out.push(['good', 'TWD is op beide boegen gelijk in elke windband met genoeg data.']);
    if (wind.twsDn && Math.abs(wind.twsDn.pct) > 3 && Math.abs(wind.twsDn.pct) > 2 * wind.twsDn.se) out.push(['warn', `TWS is voor de wind ${f1(Math.abs(wind.twsDn.pct))}% ${wind.twsDn.pct > 0 ? 'hoger' : 'lager'} dan aan de wind (±${f1(wind.twsDn.se)}%). Een voordewindse TWS-correctie van ${f1(-wind.twsDn.pct, 0)}% trekt dat gelijk.`]);
  }
  if (!awa.err) {
    const agree = fin(awa.fromTws) && awa.fromTws * awa.read > 0 && Math.abs(awa.fromTws) < 3 * Math.abs(awa.read) + 0.5;
    if (Math.abs(awa.read) > 0.5 && Math.abs(awa.read) > 2 * awa.se) out.push([agree ? 'warn' : '', `Aan de wind is |AWA| op ${awa.read > 0 ? 'stuurboord' : 'bakboord'} ${f1(Math.abs(2 * awa.read))}° groter dan op ${awa.read > 0 ? 'bakboord' : 'stuurboord'}: de masttopunit lijkt ${f1(Math.abs(awa.read))}° naar ${awa.read > 0 ? 'stuurboord' : 'bakboord'} te staan (±${f1(awa.se)}°). ` + (agree ? `Het TWS-verschil tussen de boegen wijst dezelfde kant op; probeer een AWA-offset van ${f1(-awa.read)}°.` : `Het TWS-verschil tussen de boegen bevestigt dit niet. Controleer eerst op een andere dag.`)]);
    else out.push(['good', `Masttopunit: |AWA| is aan de wind op beide boegen gelijk binnen ${f1(Math.abs(awa.read) + 2 * awa.se)}°.`]);
  }
  return out;
}
function blkCalModel(c, r, o) {
  o = o || {}; const { bsp, wind, awa } = r, cl = (v, a, b) => !fin(v) ? '' : Math.abs(v) <= a ? 'good' : Math.abs(v) <= b ? 'warn' : 'bad';
  const up = wind.err ? [] : wind.bins.filter(b => b.mode === 'Upwind'), wmax = wind.err || !wind.bins.length ? NaN : wind.bins.reduce((a, b) => Math.abs(b.e) > Math.abs(a.e) ? b : a).e;
  c.append(h('div', { class: 'kpis' }, kpi('Kalibratiescore', f1(r.score, 0), fin(r.score) ? '/100' : '', fin(r.score) ? 'ruwe totaalscore' : 'te weinig data', !fin(r.score) ? '' : r.score >= 85 ? 'good' : r.score >= 65 ? 'warn' : 'bad'),
    kpi('BSP factor', bsp.err ? '–' : bsp.k.toFixed(3), '', bsp.err ? 'te weinig data' : `marge ${bsp.kLo.toFixed(3)}–${bsp.kHi.toFixed(3)}`, bsp.err ? '' : cl((bsp.k - 1) * 100, 1, 2.5)),
    kpi('Kompas t.o.v. GPS', bsp.err ? '–' : f1(bsp.delta), '°', bsp.err ? '' : `marge ${f1(bsp.dLo)} tot ${f1(bsp.dHi)}`, bsp.err ? '' : cl(bsp.delta, 1.5, 3)),
    kpi('Masttopoffset', awa.err ? '–' : f1(awa.read), '°', awa.err ? 'te weinig data' : '± ' + f1(awa.se) + ' · + is naar stuurboord', awa.err ? '' : cl(awa.read, 0.7, 1.5)),
    kpi('Grootste TWA-fout', fin(wmax) ? f1(wmax) : '–', '°', 'TWD-sprong ÷ 2', cl(wmax, 1.5, 3)),
    kpi('TWS voor / aan de wind', wind.err || !wind.twsDn ? '–' : (wind.twsDn.pct > 0 ? '+' : '') + f1(wind.twsDn.pct), '%', wind.err || !wind.twsDn ? '' : '± ' + f1(wind.twsDn.se), wind.err || !wind.twsDn ? '' : cl(wind.twsDn.pct, 3, 7))));
  const fnd = calFindings(r, o.logMagVar, o.mv);
  if (fnd.length) c.append(h('ul', { class: 'insight' }, fnd.map(([k, t]) => h('li', {}, h('span', { class: 'verdict ' + k }, k === 'good' ? 'In orde · ' : k === 'bad' ? 'Controleren · ' : k === 'warn' ? 'Aanpassen · ' : 'Let op · '), t))));
  if (o.compact) return;
  if (o.after) o.after();
  // boat speed card
  const s1 = card(['BSP, kompas en stroom ', mlTag()]); c.append(s1);
  if (bsp.err) s1.append(h('p', { class: 'muted' }, bsp.err)); else {
    s1.append(h('p', { class: 'muted' }, `Eén model over ${bsp.nPh} fases in ${bsp.nWin} kwartieren met beide boegen: GPS-snelheid = factor × BSP, gedraaid met een kompasoffset, plus stroom per kwartier. De marges komen uit 200 herhalingen.`));
    const cv = h('canvas'), xs = bsp.ratio.map((x, i) => i), ys = bsp.ratio.map(x => (x.r - 1) * 100), lim = Math.max(4, SL.quant(ys.map(Math.abs), 0.97) * 1.2);
    s1.append(legend([[css('--port'), 'Bakboord'], [css('--stbd'), 'Stuurboord']]), h('div', {}, cv));
    const p = plot(cv, { xr: [0, xs.length], yr: [-lim, lim], h: 230, yl: 'GPS-snelheid − BSP (%)', ysuf: '%', xl: 'fases op tijdvolgorde', noX: true }); p.zero(0); p.note('BSP te laag', true); p.note('BSP te hoog', false);
    bsp.ratio.forEach((x, i) => p.dot(i, ys[i], css(x.p.tack === 'Port' ? '--port' : '--stbd'), ptip(x.p, 'GPS-snelheid ligt ' + f1(Math.abs(ys[i])) + '% ' + (ys[i] > 0 ? 'boven' : 'onder') + ' BSP'), x.p, x.p.tack === 'Stbd', 3));
    p.line(SL.loess(xs, ys, 0.4, 40), css('--ink'), 2); if (bsp.drift) { const X = p.X(bsp.drift.c); p.c.strokeStyle = css('--bad'); p.c.setLineDash([5, 4]); p.c.beginPath(); p.c.moveTo(X, p.pt); p.c.lineTo(X, p.H - p.pb); p.c.stroke(); p.c.setLineDash([]); p.label('sprong ' + tstr(bsp.drift.at), bsp.drift.c, lim * 0.8, css('--bad')); }
    const gt = (title, rows) => h('div', {}, h('h4', {}, title), table(['', 'Fases', 'GPS ÷ BSP'], rows.map(x => [{ t: x.k, c: 'b' }, x.n, { t: (x.r * 100).toFixed(1) + '%', s: heat(x.r * 100, scale('BSPpol%', [])) }]), 'num'));
    s1.append(h('div', { class: 'cols' }, gt('Per boeg', bsp.byTack), gt('Per snelheid', bsp.bySpeed), gt('Per vaarmodus', bsp.byMode)));
    if (bsp.cur.length <= 40) s1.append(h('h4', {}, 'Gevonden stroom'), table(['Vanaf', 'Fases', 'Sterkte (kn)', 'Richting'], bsp.cur.map(x => [o.season ? new Date(x.t).toISOString().slice(0, 16).replace('T', ' ') : tstr(x.t), x.n, f1(x.rate, 2), f1(x.dir, 0) + '°']), 'num'));
  }
  // current across tacks
  const cur = r.cur, sc0 = card(['Stroom voor en na elke manoeuvre ', mlTag()]); c.append(sc0);
  if (!cur || cur.err) sc0.append(h('p', { class: 'muted' }, cur ? cur.err : '')); else {
    sc0.append(h('p', { class: 'muted' }, `De stroom vlak voor en vlak na een manoeuvre hoort gelijk te zijn. Het verschil komt van BSP, kompas of leeway. Het model zoekt de combinatie die over ${cur.n} manoeuvres (${cur.nTack} tacks, ${cur.n - cur.nTack} gijpen) het best past.`),
      h('div', { class: 'kpis' }, kpi('Verschil gelogd', f1(cur.rms0, 2), 'kn', 'stroom na − voor'), kpi('Na correctie', f1(cur.rms1, 2), 'kn', cur.rms0 > 0 ? f1((1 - cur.rms1 / cur.rms0) * 100, 0) + '% kleiner' : '', cur.rms1 < cur.rms0 * 0.75 ? 'good' : ''), kpi('BSP factor', cur.k.toFixed(3), '', `marge ${cur.kLo.toFixed(3)}–${cur.kHi.toFixed(3)}`), kpi('Kompas', f1(cur.delta), '°', `marge ${f1(cur.dLo)} tot ${f1(cur.dHi)}`), kpi('Leeway', cur.hasLee ? f1(cur.lam * 100, 0) : '–', cur.hasLee ? '% van gelogd' : '', cur.hasLee ? `marge ${f1(cur.lLo * 100, 0)}–${f1(cur.lHi * 100, 0)}%` : 'geen leeway in het log')));
    const cv = h('canvas'), lim = Math.max(0.3, SL.quant(cur.rows.flatMap(x => [Math.abs(x.d0[0]), Math.abs(x.d0[1])]), 0.97) * 1.25); sc0.append(legend([[css('--muted'), 'gelogd'], [css('--accent'), 'na correctie']]), h('div', { style: 'max-width:460px' }, cv));
    const p = plot(cv, { xr: [-lim, lim], yr: [-lim, lim], h: 380, xl: 'stroomverschil, oost (kn)', yl: 'noord (kn)' }); p.zero(0); p.c.strokeStyle = css('--ink2'); p.c.beginPath(); p.c.moveTo(p.X(0), p.pt); p.c.lineTo(p.X(0), p.H - p.pb); p.c.stroke();
    cur.rows.forEach(x => { p.c.strokeStyle = css('--line'); p.c.beginPath(); p.c.moveTo(p.X(x.d0[0]), p.Y(x.d0[1])); p.c.lineTo(p.X(x.d1[0]), p.Y(x.d1[1])); p.c.stroke(); });
    cur.rows.forEach(x => { const tip = `<b>${ptime(x.q)}</b> ${x.type}<br>stroom ervoor ${f1(x.bef.rate, 2)} kn naar ${f1(x.bef.dir, 0)}°, erna ${f1(x.aft.rate, 2)} kn naar ${f1(x.aft.dir, 0)}°<br>verschil ${f1(x.mis0, 2)} kn gelogd, ${f1(x.mis1, 2)} kn na correctie`; p.dot(x.d0[0], x.d0[1], css('--muted'), tip, x.q, false, 4); p.dot(x.d1[0], x.d1[1], css('--accent'), tip, x.q, false, 4); });
    sc0.append(h('p', { class: 'muted' }, 'Grijs is het stroomverschil zoals gelogd, blauw na correctie. Hoe dichter bij het midden, hoe beter.'));
    const sm = scale('ΔX', [0.3]); sc0.append(table(['Tijd', 'Type', 'TWS', 'Voor kn', 'Voor richting', 'Na kn', 'Na richting', 'Verschil', 'Na correctie'], cur.rows.slice(0, 40).map(x => { const row = [ptime(x.q), x.type, f1(x.tws), f1(x.bef.rate, 2), f1(x.bef.dir, 0) + '°', f1(x.aft.rate, 2), f1(x.aft.dir, 0) + '°', { t: f1(x.mis0, 2), s: heat(x.mis0, sm) }, { t: f1(x.mis1, 2), s: heat(x.mis1, sm) }]; if (x.q.i != null) row._attrs = { class: 'click', onclick: () => { A.cur = x.q.i; show('chart'); } }; return row; }), 'num'));
    sc0.append(h('p', { class: 'muted' }, 'Dit model controleert het model hierboven: het vergelijkt alleen de fases rond een manoeuvre en rekent ook leeway mee. Als beide hetzelfde aangeven, kun je de correctie toepassen.'));
  }
  // wind card
  const s2 = card(['Windhoek en windsnelheid ', mlTag()]); c.append(s2);
  if (wind.err) s2.append(h('p', { class: 'muted' }, wind.err)); else {
    s2.append(h('p', { class: 'muted' }, `De ware windrichting hoort op beide boegen gelijk te zijn. Het model volgt de wind door ${wind.n} fases${wind.days > 1 ? ' op ' + wind.days + ' dagen' : ''} en meet per windband de sprong tussen de boegen. De helft daarvan is de TWA-correctie.`));
    s2.append(table(['Vaarmodus', 'TWS-band', 'Fases'].concat(wind.days > 1 ? ['Dagen'] : [], ['TWA-correctie', 'Oordeel']), wind.bins.map(b => { const sig = Math.abs(b.e) > 1 && Math.abs(b.e) > 2 * b.se; return [{ t: b.mode, c: 'b' }, b.band + ' kn', b.n].concat(wind.days > 1 ? [b.days] : [], [{ t: pm(b.e, b.se) + '°', c: 'b' }, { t: sig ? 'aanpassen' : Math.abs(b.e) > 1 ? 'nog onzeker' : 'in orde', c: 'verdict ' + (sig ? 'warn' : Math.abs(b.e) > 1 ? '' : 'good') }]); }), 'num'));
    const cv = h('canvas'); s2.append(legend([[css('--s1'), 'Upwind'], [css('--s2'), 'Downwind']]), h('div', { style: 'max-width:720px' }, cv)); const lim = Math.max(3, ...wind.bins.map(b => Math.abs(b.e) + b.se)) * 1.15, tx = wind.bins.map(b => b.tws);
    const p = plot(cv, { xr: [Math.min(...tx) - 1.5, Math.max(...tx) + 1.5], yr: [-lim, lim], h: 240, xl: 'TWS (kn)', yl: 'TWA-correctie (°)', ysuf: '°' }); p.zero(0);
    for (const [m, col] of [['Upwind', css('--s1')], ['Downwind', css('--s2')]]) { const g = wind.bins.filter(b => b.mode === m); p.line(g.map(b => [b.tws, b.e]), col, 2); for (const b of g) { p.c.strokeStyle = col; p.c.lineWidth = 1.5; p.c.beginPath(); p.c.moveTo(p.X(b.tws), p.Y(b.e - b.se)); p.c.lineTo(p.X(b.tws), p.Y(b.e + b.se)); p.c.stroke(); p.dot(b.tws, b.e, col, `${m} · ${b.band} kn<br>TWA-correctie ${pm(b.e, b.se)}°<br>${b.n} fases`, null, false, 5); } }
    s2.append(h('p', { class: 'muted' }, [wind.twsDn ? `TWS voor de wind t.o.v. aan de wind: ${wind.twsDn.pct > 0 ? '+' : ''}${pm(wind.twsDn.pct, wind.twsDn.se)}%. ` : '', wind.twsTack ? `TWS stuurboord t.o.v. bakboord: ${wind.twsTack.pct > 0 ? '+' : ''}${pm(wind.twsTack.pct, wind.twsTack.se)}%.` : ''].join('')));
  }
  const s3 = card(['Offset masttopunit ', mlTag()]); c.append(s3);
  if (awa.err) s3.append(h('p', { class: 'muted' }, awa.err)); else s3.append(h('p', { class: 'muted' }, `Een regressie op ${awa.nP} bakboord- en ${awa.nS} stuurboordfases aan de wind verklaart |AWA| uit AWS, BSP en helling. Wat tussen de boegen overblijft, is de scheefstand van de masttopunit.`),
    table(['Schatting', 'Offset naar stuurboord'], [['Regressie (gelijke wind, snelheid en helling)', { t: pm(awa.read, awa.se) + '°', c: 'b' }], ['Verschil tussen de boegen ÷ 2', f1(awa.raw) + '°'], ['Volgens het TWS-verschil tussen de boegen', f1(awa.fromTws) + '°']], 'num'));
}
R.cal = () => {
  const c = pane('cal'), st = A.cal = A.cal || { off: 0 }, ps = phases(), mv = season() ? 0 : A.D.magVar, r = calAll(ps, mv);
  c.append(bar(filterBar(() => R.cal())));
  blkCalModel(c, r, { logMagVar: season() ? null : A.D.logMagVar, mv, season: season(), after: season() ? null : () => blkCalib(c, r) });
  if (!season()) { const b = h('div'), inp = h('input', { type: 'number', id: 'cal-off', step: 0.1, value: st.off, onchange: e => { st.off = +e.target.value || 0; b.textContent = ''; blkCal(b, st.off); } });
    c.append(card('Tabellen en proef', bar(field('AWA-offset proberen (°)', inp), !r.awa.err && Math.abs(r.awa.read) > 0.3 ? h('button', { onclick: () => { st.off = Math.round(-r.awa.read * 10) / 10; R.cal(); } }, 'Probeer ' + f1(-r.awa.read) + '°') : null), b)); blkCal(b, st.off); }
  else c.append(h('p', { class: 'muted' }, 'De tabellen per dag staan bij Kalibratie van de dag zelf.'));
};

/* ---------------- ML ---------------- */
const TRIM = ['Forestay', 'Trim', 'Vang', 'Trav', 'Main', 'BackStay', 'Cunningham', 'Outhaul', 'Rake', 'MastButt', 'Downhaul', 'Boom', 'Twist', 'Heave', 'WvSigHt', 'Load S', 'Load P', 'RunnerS', 'RunnerP', 'JibH', 'MainH'];
function mlModel(mode) {
  const key = A.scope + '|' + mode + '|' + JSON.stringify([A.filt,WF.session?.analysisFilter,WF.session?.selections.analysis]) + '|' + pool().length; A.ml = A.ml || {}; if (A.ml[key]) return A.ml[key];
  const ps = phases(mode); ps.forEach(p => { p.v['Stbd tack'] = p.tack === 'Stbd' ? 1 : 0; });
  const feats = ['TWS', 'absTWA', 'abs_heel', 'abs_rudder', 'Stbd tack'].concat(TRIM, manualKeys()).filter(k => k === 'Stbd tack' || hasVar(k));
  return A.ml[key] = SL.driverModel(ps, mode === 'Reaching' ? 'BSPpol%' : 'VMG%', feats);
}
const COND = { TWS: 1, 'Stbd tack': 1 };
function mlInsights(m) {
  const out = []; if (m.err || m.cvR2 <= 0.08) return out;
  for (const im of m.imp.slice(0, 5)) { if (im.v < 0.04) continue; const g = m.pd(im.f), best = g.reduce((a, b) => b[1] > a[1] ? b : a), worst = g.reduce((a, b) => b[1] < a[1] ? b : a), gain = best[1] - worst[1]; if (gain < 0.3) continue;
    if (im.f === 'Stbd tack') out.push(`Boegverschil: het model verwacht op stuurboord ${f1(Math.abs(g[g.length - 1][1] - g[0][1]))} punten ${g[g.length - 1][1] > g[0][1] ? 'meer' : 'minder'} ${m.target} dan op bakboord onder gelijke omstandigheden. Controleer eerst de kalibratie.`);
    else if (im.f === 'TWS') out.push(`Windsnelheid: ${m.target} is het hoogst rond ${f1(best[0])} kn en het laagst rond ${f1(worst[0])} kn (${f1(gain)} punten verschil). Vaak zijn de targets dan in een deel van het bereik te hoog of te laag.`);
    else out.push(`${im.f}: ${m.target} het hoogst rond ${f1(best[0], 1)}, het laagst rond ${f1(worst[0], 1)} (${f1(gain)} punten verschil).`); }
  return out;
}
function blkML(c, mode, compact) {
  const m = mlModel(mode); if (m.err) { c.append(h('p', { class: 'muted' }, m.err)); return m; }
  const q = m.cvR2 > 0.5 ? 'sterk' : m.cvR2 > 0.25 ? 'redelijk' : m.cvR2 > 0.08 ? 'zwak' : 'niet betrouwbaar';
  c.append(h('p', {}, h('b', { class: 'verdict ' + (m.cvR2 > 0.25 ? 'good' : m.cvR2 > 0.08 ? 'warn' : 'bad') }, `Modelkwaliteit: ${q}. `), `Het model verklaart ${Math.max(0, m.cvR2 * 100).toFixed(0)}% van de variatie in ${m.target} op fases die het niet eerder zag (${m.n} fases). ` + (m.cvR2 <= 0.08 ? 'Gebruik de grafieken hieronder nog niet: er is te weinig verband.' : m.n < 150 ? 'Met zo weinig fases zijn dit aanwijzingen, geen conclusies.' : '')));
  const ins = mlInsights(m); if (ins.length) c.append(h('ul', { class: 'insight' }, ins.map(t => h('li', {}, t))));
  const cv = h('canvas'), top = m.imp.slice(0, 8), g = h('div', { class: 'grid2' }); c.append(h('h4', {}, 'Invloed op ' + m.target), h('div', { style: 'max-width:560px' }, cv));
  const p = plot(cv, { xr: [0, Math.max(0.05, top[0].v) * 1.15], yr: [0, top.length], h: 26 * top.length + 40, pl: 96, xl: 'aandeel in het model', xfmt: v => (v * 100).toFixed(0) + '%' }); const x = p.c;
  x.fillStyle = css('--surface'); x.fillRect(0, 0, p.pl - 1, p.H - p.pb);
  top.forEach((im, i) => { const y = p.Y(top.length - i) + 5, hh = p.Y(top.length - i - 1) - y - 5; x.fillStyle = COND[im.f] ? css('--muted') : css('--s1'); x.beginPath(); x.roundRect(p.pl, y, Math.max(1, p.X(im.v) - p.pl), hh, [0, 4, 4, 0]); x.fill(); x.fillStyle = css('--ink'); x.textAlign = 'right'; x.textBaseline = 'middle'; x.fillText(im.f, p.pl - 6, y + hh / 2); x.textAlign = 'left'; x.fillText((im.v * 100).toFixed(0) + '%', p.X(im.v) + 5, y + hh / 2); cv._hits.push([p.X(im.v), y + hh / 2, `${im.f}: ${(im.v * 100).toFixed(0)}% aandeel`]); });
  c.append(h('p', { class: 'muted' }, 'Aandeel in de voorspelling. Grijs zijn omstandigheden die je niet kunt trimmen.'));
  if (compact) return m;
  c.append(h('h4', {}, 'Effect per kanaal op ' + m.target), g); const jobs = [];
  for (const im of m.imp.slice(0, 4)) { const pd = m.pd(im.f), cv2 = h('canvas'); g.append(h('div', {}, cv2)); jobs.push(() => { const ys = pd.map(d => d[1]), lo = Math.min(...ys), hi = Math.max(...ys), sp = Math.max(1, hi - lo); const p2 = plot(cv2, { xr: [pd[0][0], pd[pd.length - 1][0]], yr: [lo - sp * 0.25, hi + sp * 0.25], xl: im.f, yl: 'verwachte ' + m.target, h: 200, title: im.f }); p2.line(pd, css('--s1'), 2); const b = pd.reduce((a, d) => d[1] > a[1] ? d : a); p2.dot(b[0], b[1], css('--s1'), `hoogst rond ${f1(b[0], 1)}: ${f1(b[1])}`, null, false, 5); pd.forEach(d => cv2._hits.push([p2.X(d[0]), p2.Y(d[1]), `${im.f} ${f1(d[0], 2)} → ${m.target} ${f1(d[1])}`])); }); }
  jobs.forEach(j => j());
  return m;
}
function allMans() { if (!season()) return A.D.mans.filter(m => !WF.session || (SL.performanceAllowed(SL.objectRange(A.D, m, 'manoeuvre'), WF.session.reviews) && (!WF.session.selections.analysis || (iT(m.i) >= WF.session.selections.analysis.start && iT(m.i) < WF.session.selections.analysis.end)))).map(m => ({ ...m, t: iT(m.i), lab: tstr(iT(m.i)) })); const out = []; for (const d of A.S.days) { if (A.sOff.has(d.id) || (A.filt.day && d.date !== A.filt.day)) continue; for (const m of d.mans || []) out.push({ ...m, i: null, lab: d.date + ' ' + new Date(m.t + (d.off || 0) * 36e5).toISOString().slice(11, 19) }); } return out; }
R.ml = () => {
  const c = pane('ml'), st = A.mst = A.mst || { mode: 'Upwind' }, go = p => p.i != null ? { class: 'click', onclick: () => { A.cur = p.i; show('chart'); } } : {};
  const {mode,picker}=chartMode('ml-mode',st,()=>R.ml());
  const b1 = h('div'), s1 = card(['Wat bepaalt de prestatie ', mlTag()], bar(picker, filterBar(() => R.ml())), h('p', { class: 'muted' }, `Voorspelt VMG% (op een reach BSPpol%) uit wind, hoek en trim, getraind op de fases van ${season() ? 'het seizoen' : 'deze dag'}.`), b1);
  c.append(s1); const m = blkML(b1, mode);
  if (!m.err) c.append(card(['Onverklaard langzame fases (' + m.anomalies.length + ') ', mlTag()], h('p', { class: 'muted' }, `Fases waarin ${m.target} ver onder de verwachting lag voor die wind, hoek en trim. Denk aan vuile wind, wier of golven.` + (season() ? '' : ' Klik om de plek te zien.')), m.anomalies.length ? table(['Tijd', 'Rak', 'Zeilen', 'TWS', 'TWA', 'Gevaren', 'Verwacht', 'Verschil'], m.anomalies.slice(0, 15).map(a => { const r = [ptime(a.p), a.p.raceLeg, a.p.sails, f1(a.p.v.TWS), f1(a.p.v.absTWA), f1(a.actual), f1(a.expected), { t: f1(a.actual - a.expected), c: 'b' }]; r._attrs = go(a.p); return r; }), 'num') : h('p', {}, 'Geen gevonden.')));
  const up = mode !== 'Downwind' ? 'Upwind' : 'Downwind', cl = SL.modeClusters(phases(), up), s3 = card(['Vaarstijlen (' + up.toLowerCase() + ') ', mlTag()]); c.append(s3);
  if (cl) { const cols = [css('--s1'), css('--s2'), css('--s3')], names = cl.cl.map(x => x.name); s3.append(h('p', { class: 'muted' }, 'Fases gegroepeerd op hoek en snelheid ten opzichte van de target.'), legend(cl.cl.map((x, i) => [cols[i], x.name])));
    const cv = h('canvas'); s3.append(h('div', { style: 'max-width:760px' }, cv)); const xs = cl.ps.map(p => p.v['ΔTWA']), ys = cl.ps.map(p => p.v['BSP_trg%']); const p = plot(cv, { xr: [SL.quant(xs, 0.01) - 1, SL.quant(xs, 0.99) + 1], yr: [SL.quant(ys, 0.01) - 2, SL.quant(ys, 0.99) + 2], xl: 'ΔTWA t.o.v. target (°)  ·  ' + (up === 'Upwind' ? 'links = hoger, rechts = lager' : 'links = hoger, rechts = dieper'), yl: 'BSP_trg%', h: 300 }); p.zero(100);
    cl.ps.forEach((ph, i) => { const k = cl.cl.findIndex(x => x.c === cl.lab[i]); p.dot(ph.v['ΔTWA'], ph.v['BSP_trg%'], cols[k], ptip(ph, names[k] + ' · VMG% ' + f1(ph.v['VMG%'])), ph, ph.tack === 'Stbd', 3); });
    const best = cl.cl.reduce((a, b) => b.vmgPct > a.vmgPct ? b : a); s3.append(table(['Stijl', 'Fases', 'ΔTWA', 'BSP_trg%', 'VMG%', '|Heel|', 'TWS'], cl.cl.map(x => [{ t: x.name, c: 'b' }, x.n, f1(x.dTwa), f1(x.bspTrg), { t: f1(x.vmgPct), c: x === best ? 'b hl' : '' }, f1(x.heel), f1(x.tws)]), 'num'), h('p', { class: 'insight' }, `${best.name} gaf de hoogste VMG% (${f1(best.vmgPct)}) over ${best.n} fases.`)); }
  else s3.append(h('p', { class: 'muted' }, 'Minstens 30 fases met targets nodig.'));
  const lt = SL.learnTargets(phases()), s4 = card('Targets uit je beste fases');
  if (lt.length) s4.append(h('p', { class: 'muted' }, 'Per windband: mediaan van het kwart fases met de hoogste VMG, naast de huidige target.'), table(['Vaarmodus', 'TWS', 'Fases', 'Beste TWA', 'Target TWA', 'Δ', 'Beste BSP', 'Target BSP', 'Δ', '|Heel|'], lt.map(r => [r.mode, { t: r.tws, c: 'b' }, r.n, f1(r.twa), f1(r.tTwa), { t: f1(r.twa - r.tTwa), c: 'b' }, f1(r.bsp, 2), f1(r.tBsp, 2), { t: f1(r.bsp - r.tBsp, 2), c: 'b' }, f1(r.heel)]), 'num'), bar(h('button', { onclick: () => dl('learned_polar.txt', SL.polarText(SL.learnPolar(phases(), 0.7))) }, 'Geschatte polar exporteren (Expedition)'), A.SP.length ? h('button', { onclick: () => SeasonLab.open('targets') }, 'Targetvoorstel uit het seizoen') : null), h('p', { class: 'muted' }, season() ? 'Op basis van alle gekozen seizoensdagen.' : 'Eén dag is te weinig om een polar aan te passen. Vergelijk ook met het seizoen.'));
  else s4.append(h('p', { class: 'muted' }, 'Minstens 10 fases in dezelfde windband van 2 kn nodig.'));
  c.append(s4);
  if (!season()) { const gl = SL.glitches(A.D).filter(x => x.n); c.append(card('Uitschieters per sensor', gl.length ? table(['Kanaal', 'Losse uitschieters'], gl.map(x => [x.k, x.n]), 'num') : h('p', {}, 'Geen losse uitschieters in BSP, wind, heading, heel of rudder.'))); }
};

/* ---------------- Season database ---------------- */
const idb = SL.createStore(indexedDB);
async function writeLinked(handle, text) {
  if (!handle) return false;
  const writer = await handle.createWritable();
  try { await writer.write(text); await writer.close(); return true; }
  catch (error) { try { await writer.abort(); } catch (_) {} throw error; }
}
const persistSeason = SL.serialWriter(async job => {
  let browserOK = false, fileOK = false, failure = '';
  try { browserOK = await idb.set('season', job.snapshot); } catch (error) { failure = 'Opslaan in de browser mislukte: ' + error.message; }
  if (job.handle) { try { fileOK = await writeLinked(job.handle, job.text); } catch (error) { failure += (failure ? ' ' : '') + 'Opslaan in het bestand mislukte: ' + error.message; } }
  A.sBrowser = browserOK;
  if (job.rev !== A.sRev) return;
  A.sDirty = job.handle ? !fileOK : !browserOK;
  A.sSaved = [browserOK ? 'Opgeslagen in deze browser.' : '', fileOK ? 'Opgeslagen in ' + job.handle.name + '.' : '', failure, !job.handle && browserOK ? 'Sla het seizoen ook op als bestand voor een back-up.' : ''].filter(Boolean).join(' ');
  const element = $('#s-saved'); if (element) element.textContent = A.sSaved;
  if (failure) banner(A.sSaved, true);
});
function saveSeasonSnapshot() {
  const text = JSON.stringify(A.S), rev = A.sRev = (A.sRev || 0) + 1;
  A.sDirty = true; A.sSaved = 'Opslaan…'; WF.noticed();
  return persistSeason({ rev, text, snapshot: JSON.parse(text), handle: A.fh });
}
function seasonChanged(save) {
  SL.nameDays(A.S.days, WF.library.boats); const own = Boats.days();
  A.sOff = A.sOff || new Set(); A.SP = SL.seasonPool({ days: own.filter(d => !A.sOff.has(d.id)) }); A.SK = new Set(); own.forEach(d => { if (!A.sOff.has(d.id)) d.keys.forEach(k => A.SK.add(k)); }); if (A.SK.has('AWA')) A.SK.add('absAWA'); A.ml = {}; A.dayCal = new Map();
  if (save !== false) saveSeasonSnapshot();
}
/* A phase table does not name its boat. */
const seasonBoat = () => Boats.name() || 'Boat';
function seasonImport(text, name) {
  if (!/^\uFEFF?\s*\{/.test(text.slice(0, 50)) && /DistanceLost_m/.test(text.slice(0, 3000).split('\n')[0])) { const r = SL.seasonMergeMans(A.S, SL.seasonFromTackCsv(text), Boats.days()); seasonChanged(); banner(`${name}: ${r.n} manoeuvres toegevoegd aan het seizoen` + (r.miss ? `; ${r.miss} overgeslagen omdat hun dag nog niet in het seizoen staat; importeer eerst de fases.` : '.'), !r.n); return; }
  let days, importedName; if (/^\s*\{/.test(text.replace(/^\uFEFF/, ''))) { const o = JSON.parse(text.replace(/^\uFEFF/, '')); if (o.app !== 'SailLens' || !Array.isArray(o.days) || (o.version != null && ![1, 2].includes(o.version))) throw new Error('Dit seizoensbestand wordt niet ondersteund.'); days = o.days; importedName = o.name; } else days = SL.seasonFromPhaseCsv(text);
  const r = SL.seasonMerge(A.S, Boats.canon(days)); if (importedName && (!A.S.days.length || A.S.name === 'Season')) A.S.name = importedName; seasonChanged(); banner(`${name}: ${r.add} sessies toegevoegd${r.same ? ', ' + r.same + ' stonden er al in' : ''}. Het seizoen van ${Boats.name()} heeft nu ${Boats.days().length} sessies en ${Boats.days().reduce((s, d) => s + d.phases.length, 0)} fases.${looseNote()}${days.some(d => d.unknownModes) ? " Fases zonder vaarmodus tellen niet mee in de aandewindse en voordewindse analyses." : ""}`);
}
/* Imported days can carry a name that no boat here has. */
const looseNote = () => { const l = Boats.loose(); return l.length ? ' Let op: dagen van ' + l.map(g => g.name).join(' en ') + ' horen nog bij geen boot. Koppel ze bij Home.' : ''; };
function dayOfSession() {
  const data = {...A.D, phases: A.D.phases.filter(WF.phaseMatches)};
  if (WF.session && !data.phases.length) return null;
  const r = withScope('day', () => calAll(data.phases, data.magVar));
  const rec = SL.dayRecord(data, meta(), { polar: A.files.polar || (data.polarSrc === 'log' ? 'Expedition targets' : data.polarSrc), files: A.files, calibration: A.calib, events: A.events, cal: { score: r.score, k: r.bsp.err ? null : r.bsp.k, delta: r.bsp.err ? null : r.bsp.delta, awa: r.awa.err ? null : r.awa.read } });
  const build = WF.session?.phaseBuild;
  if (build?.rules?.method === 'normalized' || build?.quality) {
    rec.recipe.phaseRules = SL.copy(build.rules || {});
    rec.recipe.phaseQuality = SL.copy(build.quality || {});
  }
  if (WF.session) {
    rec.session = WF.session.id; rec.boat = Boats.nameOf(WF.session.boatId) || rec.boat;
    // The same log can be kept for two boats, for example after restoring a backup.
    // Once told apart they stay apart: regatta reports refer to the id.
    const mark = '|' + WF.session.boatId;
    if (A.S.days.some(d => d.session === rec.session ? d.id.endsWith(mark) : d.id === rec.id && SL.boatKey(d.boat) !== SL.boatKey(rec.boat))) rec.id += mark;
  }
  return rec;
}
function addDay() {
  if (!A.D) return; if (A.demo) { banner('Dit is voorbeelddata. Laad eerst je eigen log.', true); return; }
  if (WF.session && !A.D.phases.length) { banner('Deze sessie heeft nog geen fases. Open eerst Analyse of maak ze bij Fases; daarna kun je de dag toevoegen.', true); return; }
  const rec = dayOfSession();
  if (!rec) { banner('Geen enkele fase voldoet aan de kwaliteitsfilters. Pas ze aan bij Fases voordat je de dag toevoegt.', true); return; }
  if (rec.session) A.S.days = A.S.days.filter(d => d.session !== rec.session);
  try { const res = SL.seasonMerge(A.S, [rec]); seasonChanged(); banner(`${rec.date}: ${res.same ? 'stond al in het seizoen' : 'toegevoegd aan het seizoen'} (${rec.phases.length} fases, ${rec.mans.length} manoeuvres).`); } catch (error) { banner(error.message, true); }
}
/* several days at once: logs, with the event file that belongs to each (matched on date) */
/* The season follows the sessions: every new version of a day replaces the previous one. A day the user took out stays out. */
function seasonSync() {
  const s = WF.session; if (!s || !A.D || A.demo || !A.D.phases.length || WF.library.seasonSkip?.includes(s.id) || WF.dayRemoved(s.id)) return false;
  try {
    const rec = dayOfSession(); if (!rec) return false;
    const next = { ...A.S, days: A.S.days.filter(d => d.session !== s.id && d.id !== rec.id) };
    SL.seasonMerge(next, [rec]); WF.dropDays(A.S.days.filter(d => d.id === rec.id && d.session !== s.id)); A.S.days = next.days; seasonChanged(); return true;
  } catch { return false; } // The same hours are already there from another source, such as a RaceReplay database.
}
async function addDays(files) {
  const logs = [], evs = []; let polar = A.polar, pname = A.files.polar || '', bad = [];
  for (const f of files) { const text = await f.text(), head = text.slice(0, 3000), l0 = head.split('\n')[0];
    try { if (/<daysail|<events[\s>]/.test(text.slice(0, 20000))) { const e = SL.parseEvents(text); e.xml = text; e.sails = SL.parseSailList(text); evs.push(e); }
      else if (/^\uFEFF?!boat/i.test(text) || /(^|[,;\t])\s*"?(utc|time|bsp|timestamp)"?\s*([,;\t]|$)/i.test(l0)) logs.push({ name: f.name, raw: SL.parseLog(text) });
      else if (/\.(txt|pol)$/i.test(f.name)) { polar = SL.makePolar(SL.parsePolar(text), 'file'); pname = f.name; } else bad.push(f.name); } catch (e) { bad.push(f.name + ' (' + e.message + ')'); } }
  if (!logs.length) { banner('Er zit geen logbestand bij de gekozen bestanden.', true); return; }
  let added = 0, noEv = 0; const out = [];
  for (const lg of logs) { const mid = lg.raw.t0 + lg.raw.n * 500, ev = evs.find(e => e.meta.date && new Date(mid + (e.evOff - e.logOff) * 36e5).toISOString().slice(0, 10) === e.meta.date) || null; if (!ev) noEv++;
    const logOff = ev ? SL.eventLogOffset(lg.raw, ev) : A.cfg.logOff;
    const cfg = { ...A.cfg, tStart: null, tEnd: null, evOff: ev ? ev.evOff : A.cfg.evOff, logOff, dispOff: ev ? ev.evOff - logOff : A.cfg.dispOff };
    try { const D = SL.analyse(lg.raw, { events: ev, polar, cfg, calib: A.calib }), r = calAll(D.phases, D.magVar), m = (ev && ev.meta) || {};
      const rec = SL.dayRecord(D, { ...m, boat: m.boat ? SL.boatResolver(WF.library.boats)(m.boat)?.name || m.boat : seasonBoat() }, { polar: pname || (D.polarSrc === 'log' ? 'Expedition targets' : D.polarSrc), cal: { score: r.score, k: r.bsp.err ? null : r.bsp.k, delta: r.bsp.err ? null : r.bsp.delta, awa: r.awa.err ? null : r.awa.read } });
      SL.seasonMerge(A.S, [rec]); added++; out.push(`${rec.date}${rec.boat !== Boats.name() ? ' voor ' + rec.boat : ''} (${rec.phases.length} fases${ev ? '' : ', geen eventbestand'})`); } catch (e) { bad.push(lg.name + ' (' + e.message + ')'); } }
  seasonChanged(); banner(`${added} dagen toegevoegd: ${out.join(', ')}.${looseNote()}` + (bad.length ? ' Niet gebruikt: ' + bad.join(', ') + '.' : ''), !added);
}
async function openSeasonFile() { if (window.showOpenFilePicker) { try { const [fh] = await window.showOpenFilePicker({ types: [{ description: 'SailLens season or RaceReplay phase export', accept: { 'application/json': ['.json'], 'text/csv': ['.csv', '.txt'], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] }); const f = await fh.getFile(), t = await SL.readSeasonFile(f, seasonBoat()); seasonImport(t, f.name); show('season'); } catch (e) { if (e.name !== 'AbortError') banner(e.message, true); } } else $('#s-file').click(); }
async function saveSeasonFile() { const name = (A.S.name || 'season').replace(/[^\w-]+/g, '_') + '.saillens.json'; if (window.showSaveFilePicker) { try { A.fh = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'SailLens season', accept: { 'application/json': ['.json'] } }] }); await saveSeasonSnapshot(); show('season'); } catch (e) { if (e.name !== 'AbortError') banner(e.message, true); } } else dl(name, JSON.stringify(A.S)); }
function dayCal(d) { A.dayCal = A.dayCal || new Map(); if (!A.dayCal.has(d.id)) A.dayCal.set(d.id, calAll(SL.seasonPool({ days: [d] }), d.magVar || 0)); return A.dayCal.get(d.id); }
R.season = () => {
  const c = pane('season'), S = A.S, st = A.sst = A.sst || { binVar: 'BSPpol%', xmode: 'Upwind', clear: false }, days = Boats.days(), others = S.days.length - days.length, on = days.filter(d => !A.sOff.has(d.id)), nPh = on.reduce((s, d) => s + d.phases.length, 0);
  const fin0 = h('input', { type: 'file', id: 's-file', hidden: '', accept: '.json,.csv,.txt,.xlsx', onchange: async e => { const f = e.target.files[0]; if (f) { try { seasonImport(await SL.readSeasonFile(f, seasonBoat()), f.name); } catch (x) { banner(x.message, true); } show('season'); } } });
  c.append(h('div', { class: 'kpis' }, kpi('Sessies', on.length, '', days.length !== on.length ? days.length + ' in totaal' : (days.length ? days[0].date + ' → ' + days[days.length - 1].date : 'leeg')), kpi('Fases', nPh.toLocaleString('nl-NL')), kpi('VMG aan de wind', f1(SL.mean(A.SP.filter(p => p.mode === 'Upwind').map(p => p.v['VMG%']))), '%'), kpi('VMG voor de wind', f1(SL.mean(A.SP.filter(p => p.mode === 'Downwind').map(p => p.v['VMG%']))), '%'), kpi('Manoeuvres', on.reduce((s, d) => s + (d.mans || []).length, 0))));
  c.append(h('div', { class: 'page-head' }, h('h2', {}, ['Seizoen', Boats.name()].filter(Boolean).join(' · '))));
  const file = h('details', { class: 'card', id: 'season-file', style: 'order:9' }, h('summary', {}, 'Seizoensbestand en import'),
    h('div', { class: 'bar' }, field('Seizoensnaam', h('input', { type: 'text', id: 's-name', value: S.name, style: 'width:220px', onchange: e => { S.name = e.target.value; seasonChanged(); } })),
      h('button', { class: 'primary', disabled: !A.D || A.demo ? '' : null, onclick: () => { addDay(); show('season'); } }, A.D && !A.demo ? `Voeg ${dstr(A.D.sum.t0).slice(0, 10)} toe` : 'Huidige dag toevoegen'), h('button', { onclick: () => $('#s-batch').click() }, 'Meerdere dagen toevoegen…'), h('input', { type: 'file', id: 's-batch', hidden: '', multiple: '', accept: '.csv,.xml,.txt,.log,.pol', onchange: async e => { const fs = [...e.target.files]; if (fs.length) { banner(fs.length + ' bestanden verwerken…'); await addDays(fs); show('season'); } } }), h('button', { onclick: openSeasonFile }, 'Seizoen of RaceReplay-import openen…'), h('button', { onclick: saveSeasonFile }, A.fh ? 'Opslaan als…' : 'Seizoen opslaan…'), fin0,
      h('button', { class: 'danger', onclick: () => { if (!st.clear) { st.clear = true; show('season'); return; } st.clear = false; A.S.days = A.S.days.filter(d => !days.includes(d)); WF.dropDays(days); A.fh = null; seasonChanged(); show('season'); } }, st.clear ? 'Nogmaals klikken om ' + days.length + ' dagen van ' + Boats.name() + ' te wissen' + (WF.synced() ? ', ook op je andere computers' : '') : 'Seizoen van deze boot wissen')),
    h('p', { class: 'muted', id: 's-saved' }, A.sSaved || ''), others ? h('p', { class: 'muted' }, 'Een opgeslagen seizoensbestand bevat ook de ' + others + (others === 1 ? ' dag' : ' dagen') + ' van je andere boten.') : null,
    h('p', { class: 'muted' }, 'RaceReplay-import: de fasetabel (.xlsx, .csv of .txt) of T_Phase uit Access als CSV. Bewaar je ruwe logs zelf voor herberekening.'));
  c.append(file); c.firstChild.before(c.querySelector('.page-head')); WF.seasonTodo(c);
  if (!days.length) { c.append(card(null, h('p', { class: 'muted' }, 'Je sessies komen hier vanzelf in zodra je ze opent. Een RaceReplay-database lees je in bij Seizoensbestand en import.'))); return; }
  // days
  c.append(card('Sessies', table(['Gebruik', 'Datum', 'Beschrijving', 'Locatie', 'Fases', 'TWS', 'Zeilen', 'Polar', ''], days.map(d => [h('input', { type: 'checkbox', 'aria-label': 'Gebruik ' + d.date, checked: A.sOff.has(d.id) ? null : '', onchange: e => { e.target.checked ? A.sOff.delete(d.id) : A.sOff.add(d.id); seasonChanged(false); show('season'); } }), { t: d.date, c: 'b' }, d.desc || '', /^notset$/i.test(d.location || '') ? '' : d.location || '', d.phases.length, d.sum && fin(d.sum.tws) ? `${f1(d.sum.twsMin, 0)}–${f1(d.sum.twsMax, 0)} kn` : '', (d.sum && d.sum.sails || []).join(', '), d.polar || d.src || '', h('button', { class: 'mini danger', onclick: () => { S.days.splice(S.days.indexOf(d), 1); WF.dropDays([d]); if (d.session) { (WF.library.seasonSkip ||= []).push(d.session); WF.touch(); } seasonChanged(); show('season'); } }, 'Verwijderen')]), 'num')));
  if (!on.length) return;
  withScope('season', () => {
    // trend
    const s2 = card('Trend per dag'), cv = h('canvas'); c.append(s2); s2.append(legend([[css('--s1'), 'VMG% aan de wind'], [css('--s2'), 'VMG% voor de wind']]), h('div', {}, cv));
    const per = on.map(d => { const ps = A.SP.filter(p => p.sessionId === d.id), m = (md, k) => SL.mean(ps.filter(p => p.mode === md).map(p => p.v[k])), tk = (d.mans || []).filter(x => x.type === 'Tack' && fin(x.loss)), gy = (d.mans || []).filter(x => x.type === 'Gybe' && fin(x.loss)); return { d, up: m('Upwind', 'VMG%'), dn: m('Downwind', 'VMG%'), nUp: ps.filter(p => p.mode === 'Upwind').length, nDn: ps.filter(p => p.mode === 'Downwind').length, tack: SL.median(tk.map(x => x.loss)), gybe: SL.median(gy.map(x => x.loss)), nT: tk.length, nG: gy.length }; });
    const vals = per.flatMap(x => [x.up, x.dn]).filter(fin), p = plot(cv, { xr: [-0.5, per.length - 0.5], yr: [Math.min(92, ...vals) - 1, Math.max(102, ...vals) + 1], h: 250, yl: 'gemiddelde VMG%', ysuf: '%', xfmt: v => Number.isInteger(v) && per[v] ? per[v].d.date.slice(5) : '' }); p.zero(100);
    for (const [k, col, nk] of [['up', css('--s1'), 'nUp'], ['dn', css('--s2'), 'nDn']]) { p.line(per.map((x, i) => [i, x[k]]), col, 2); per.forEach((x, i) => p.dot(i, x[k], col, `<b>${x.d.date}</b> ${x.d.desc || ''}<br>${k === 'up' ? 'Upwind' : 'Downwind'} VMG% ${f1(x[k])} over ${x[nk]} fases`, null, false, 5)); }
    s2.append(h('h4', {}, 'Kalibratie en manoeuvres per dag'), table(['Dag', 'Kalibratiescore', 'BSP-factor', 'Kompas °', 'Masttop °', 'TWA aan °', 'TWA voor °', 'TWS voor %', 'Tackverlies m', 'Gijpverlies m'], per.map(x => { const r = dayCal(x.d), wb = m => r.wind.err ? NaN : SL.mean(r.wind.bins.filter(b => b.mode === m).map(b => b.e)), sc = scale('ΔTWD', [3]); return [{ t: x.d.date, c: 'b' }, { t: f1(r.score, 0), c: 'b verdict ' + (!fin(r.score) ? '' : r.score >= 85 ? 'good' : r.score >= 65 ? 'warn' : 'bad') }, r.bsp.err ? '–' : r.bsp.k.toFixed(3), r.bsp.err ? '–' : { t: f1(r.bsp.delta), s: heat(r.bsp.delta, sc) }, r.awa.err ? '–' : { t: f1(r.awa.read), s: heat(r.awa.read * 2, sc) }, { t: f1(wb('Upwind')), s: heat(wb('Upwind'), sc) }, { t: f1(wb('Downwind')), s: heat(wb('Downwind'), sc) }, r.wind.err || !r.wind.twsDn ? '–' : f1(r.wind.twsDn.pct), x.nT ? f1(x.tack, 0) + ' (' + x.nT + ')' : '–', x.nG ? f1(x.gybe, 0) + ' (' + x.nG + ')' : '–']; }), 'num'),
      h('p', { class: 'muted' }, 'Dezelfde afwijking op elke dag wijst op een instrumentoffset. Een wisselende afwijking komt eerder door windgradiënt, stroom of ruis.'));
    // crossover
    const s3 = card(['Zeilcrossover ', mlTag()], bar(field('Vaarmodus', sel('x-mode', ['Upwind', 'Downwind', 'Reaching'], st.xmode, v => { st.xmode = v; R.season(); }))));
    c.append(s3); const yk = st.xmode === 'Reaching' ? 'BSPpol%' : 'VMG%', co = SL.crossover(A.SP, st.xmode, yk);
    if (co.curves.length) { const cv2 = h('canvas'), ci = catInfo('Sails'), colOf = s => ci.all.includes(s) ? ci.col(s) : css('--muted'); s3.append(h('p', { class: 'muted' }, `${yk} tegen windsnelheid per zeilcombinatie met minstens 12 fases. Waar twee trends kruisen, ligt de crossover.`), legend(co.curves.map(x => [colOf(x.sail), `${x.sail} (${x.n})`])), h('div', {}, cv2));
      const ys = co.ps.map(q => q.v[yk]), xs = co.ps.map(q => q.v.TWS), p2 = plot(cv2, { xr: [SL.quant(xs, 0.005) - 0.5, SL.quant(xs, 0.995) + 0.5], yr: [SL.quant(ys, 0.02) - 1, SL.quant(ys, 0.98) + 1], h: 320, xl: 'TWS (kn)', yl: yk, ysuf: '%' }); p2.zero(100);
      co.ps.forEach(q => { if (co.curves.some(x => x.sail === q.sails)) p2.dot(q.v.TWS, q.v[yk], alpha(colOf(q.sails), 0.55), ptip(q, yk + ' ' + f1(q.v[yk])), q, q.tack === 'Stbd', 2.5); });
      co.curves.forEach(x => { p2.line(x.pts.filter(q => q[0] >= x.lo && q[0] <= x.hi), colOf(x.sail), 2.5); const mid = x.pts[Math.floor(x.pts.length / 2)]; if (mid) p2.label(x.sail, mid[0], mid[1], colOf(x.sail), 'center'); });
      for (const x of co.cross) { const X = p2.X(x.tws); p2.c.strokeStyle = css('--ink'); p2.c.setLineDash([5, 4]); p2.c.beginPath(); p2.c.moveTo(X, p2.pt); p2.c.lineTo(X, p2.H - p2.pb); p2.c.stroke(); p2.c.setLineDash([]); }
      s3.append(co.cross.length ? h('ul', { class: 'insight' }, co.cross.map(x => h('li', {}, `${x.below} is sneller onder ongeveer ${f1(x.tws)} kn, ${x.above} daarboven.`))) : h('p', { class: 'muted' }, co.curves.length > 1 ? 'Geen duidelijke crossover in het windbereik dat de zeilen delen.' : 'Maar één zeilcombinatie heeft genoeg fases in deze vaarmodus.')); }
    else s3.append(h('p', { class: 'muted' }, 'Minstens 12 fases per zeilcombinatie nodig. De zeilen komen uit de zeilwissels bij Events.'));
    const s4 = card('Gemiddelden per wind en hoek'), b4 = h('div'), rb = () => withScope('season', () => { b4.textContent = ''; blkBins(b4, st.binVar); });
    s4.append(bar(filterBar(() => R.season()), field('Gemiddelde van', sel('s-bin-var', varList(), st.binVar, v => { st.binVar = v; rb(); }))), b4); c.append(s4); rb();
  });
};

/* ---------------- Report ---------------- */
R.report = () => withScope('day', () => {
  const c = pane('report'), D = A.D, m = meta(), st = A.rst = A.rst || { notes: {} }, W = 760;
  const note = k => h('textarea', { class: 'note', id: 'note-' + k, placeholder: 'Notes…', rows: 2, oninput: e => { st.notes[k] = e.target.value; e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; } }, st.notes[k] || '');
  const page = h('div', { class: 'report', style: 'width:' + W + 'px' });
  const sec = (title, k, fill) => { const s = h('section', { class: 'rsec' }, h('h2', {}, title)); page.append(s); fill(s); s.append(note(k)); };
  c.append(bar(h('button', { class: 'primary', onclick: () => window.print() }, 'Print / save as PDF'), h('span', { class: 'muted' }, 'Uses the filters and settings from the other tabs. Type notes under each section before printing.')), h('div', { class: 'scroll' }, page));
  page.append(h('header', {}, h('h1', { contenteditable: 'true' }, 'Performance Report'), h('p', { contenteditable: 'true' }, [m.boat, dstr(D.sum.t0).slice(0, 10), m.desc, m.daytype].filter(Boolean).join(' · '))));
  sec('Day summary', 'sum', s => blkSummary(s));
  sec('Bin report', 'bin', s => blkBins(s, 'BSPpol%'));
  sec('Race track: BSPpol%', 'map', s => { const cv = h('canvas'); s.append(cv); drawMap(cv, { v: 'BSPpol%', w: W, h: 470, barbs: true }); });
  if (D.ch.TWD) sec('Race track: TWD', 'map2', s => { const cv = h('canvas'); s.append(cv); drawMap(cv, { v: 'TWD', w: W, h: 470 }); });
  sec('Leg averages', 'legs', s => blkLegs(s));
  for (const md of ['Upwind', 'Downwind']) { if (D.phases.filter(p => p.mode === md).length < 5) continue;
    sec(md + ' distribution', 'dist' + md, s => blkDist(s, md));
    sec(md + ' performance', 'perf' + md, s => blkPerf(s, md, 'Tack'));
    sec(md + ' XY graphs', 'xy' + md, s => { for (const x of ['abs_heel', 'absTWA', 'Rudder_norm']) if (D.ch[x]) blkXY(s, { x, y: 'VMG%', mode: md, by: 'Tack', h: 260, title: `VMG% vs ${x} (${md.toLowerCase()})` }); }); }
  if (!SL.chartEmpty(A.chart)) sec('Sail chart', 'sails', s => { const st = SL.chartStats(A.chart, D.phases.filter(p => SL.sailTokens(p.sails).length)), tot = st.on + st.off; s.append(h('p', {}, tot ? `${f1(st.on / tot * 100, 0)}% of the ${tot} phases on the chart were sailed with sails the chart allows there (${A.chart.name || 'sail chart'}).` : 'No phases fell in charted cells.')); if (st.rows.length) s.append(table(['TWS', 'TWA', 'Chart allows', 'Sails used', 'Phases', 'Used %', 'To chart %'], st.rows.slice(0, 12).map(r => [r.tws + ' kn', r.twa + '°', r.chart, r.used, r.n, f1(r.perf), f1(r.perfChart)]), 'num')); });
  sec('Calibration', 'cal', s => { if (D.calibrated) s.append(h('p', { class: 'b' }, 'Calibration file applied: ' + (A.calib.name || 'unnamed') + '.')); blkCalModel(s, calAll(WF.session ? SL.calibrationPhases(D, WF.session.reviews, WF.session.phaseBuild?.quality) : phases(), D.magVar), { compact: true, logMagVar: D.logMagVar, mv: D.magVar }); if (!WF.session) blkCal(s, (A.cal && A.cal.off) || 0); });
  sec('Model findings (upwind)', 'ml', s => blkML(s, 'Upwind', true));
});

/* ---------------- boot ---------------- */
async function boot() {
  initTips();
  DeskUI.init(); Sheets.init();
  for (const [,items] of TABS) for (const [id] of items) $('#panes').append(h('div',{id:'t-'+id,class:'tabpane',hidden:''}));
  document.querySelectorAll('#scope button').forEach(b => b.addEventListener('click', () => { A.scope = b.dataset.scope; show(A.tab); }));
  const themes = ['auto', 'light', 'dark']; let th = 'light'; try { th = localStorage.getItem('saillens-theme') || 'light'; } catch (e) { /* storage unavailable */ }
  const setTheme = () => { if (th === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', th); DeskUI.theme(th); };
  setTheme(); $('#theme').addEventListener('click', () => { th = themes[(themes.indexOf(th) + 1) % 3]; try { localStorage.setItem('saillens-theme', th); } catch (e) { /* ignore */ } setTheme(); show(A.tab); });
  window.addEventListener('dragover', e => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); document.body.classList.add('drop'); });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
  window.addEventListener('drop', async e => { e.preventDefault(); document.body.classList.remove('drop'); if (!e.dataTransfer.files.length) return; await WF.importFiles([...e.dataTransfer.files]); });
  window.addEventListener('beforeunload', e => { if (WF.dirty || A.sDirty) { e.preventDefault(); e.returnValue = ''; } });
  // The replay, preview and time panels resize their own canvases in place.
  const work=$('.work'),selfSizing=new Set(['home','sessions','manage','setup','boat','report','events','review','pairreview','replay','analysis']);
  let rt,lastWidth=work.clientWidth,lastHeight=work.clientHeight;
  function fitCharts(){
    const taller=LABS.has(A.tab)||A.tab==='season'?Math.abs(lastHeight-work.clientHeight)>8:false;
    if(lastWidth===work.clientWidth&&!taller)return;
    lastWidth=work.clientWidth;lastHeight=work.clientHeight;
    clearTimeout(rt);
    const tab=A.tab;
    if(!tab||selfSizing.has(tab))return;
    rt=setTimeout(()=>{
      if(A.tab!==tab||document.querySelector('dialog[open]')||document.activeElement?.matches('input,textarea,select'))return;
      show(tab);
    },200);
  }
  if(window.ResizeObserver)new ResizeObserver(fitCharts).observe(work);
  else window.addEventListener('resize',fitCharts);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {if(th==='auto')show(A.tab);});
  A.chart = store.get('saillens-chart'); if (!A.chart || A.chart.type !== 'sailchart') A.chart = SL.newChart(); A.chart.shapes = A.chart.shapes || []; A.chart.cells = A.chart.cells || {};
  A.S = SL.newSeason(); A.sOff = new Set(); try { const saved = await idb.get('season'); if (saved) { if (saved.app !== 'SailLens' || !Array.isArray(saved.days) || (saved.version != null && ![1, 2].includes(saved.version))) throw new Error('Unsupported season format'); SL.seasonMerge(A.S, saved.days); A.S.name = saved.name || 'Season'; A.sSaved = 'Loaded from this browser.'; } } catch (error) { A.seasonFailed = true; A.sSaved = 'Could not restore browser data: ' + error.message; } seasonChanged(false);
  await WF.init();
}
document.addEventListener('DOMContentLoaded', boot);
