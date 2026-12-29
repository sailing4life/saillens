const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const fs = require('node:fs/promises');
const net = require('node:net');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {JSDOM, VirtualConsole} = require('jsdom');
const {IDBFactory} = require('fake-indexeddb');

const root = path.resolve(__dirname, '..');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, description) {
  const end = Date.now() + 12000;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await pause(40);
  }
  throw new Error('Timed out waiting for ' + description);
}
async function server(t, password = '') {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'saillens-cloud-test-'));
  const env = {...process.env, PORT: String(port), SAILLENS_DATA_DIR: dataDir, SAILLENS_PASSWORD: password};
  delete env.RAILWAY_PROJECT_ID;
  delete env.RAILWAY_ENVIRONMENT_ID;
  const app = spawn('python3', ['server.py'], {cwd: root, env, stdio: ['ignore', 'ignore', 'pipe']});
  let output = '';
  app.stderr.on('data', bytes => { output = (output + bytes.toString()).slice(-1500); });
  t.after(async () => {
    if (app.exitCode === null && app.signalCode === null) {
      const end = once(app, 'exit'); app.kill(); await end;
    }
    await fs.rm(dataDir, {recursive: true, force: true});
  });
  const origin = 'http://127.0.0.1:' + port;
  await until(async () => {
    if (app.exitCode !== null) throw new Error('Test server exited: ' + output);
    return fetch(origin + '/api/health').then(r => r.json()).then(info => info.ok, () => false);
  }, 'SQLite session server');
  return origin;
}
async function browser(t, url, store = new IDBFactory()) {
  const origin = new URL(url).origin;
  const html = await new Promise((resolve, reject) => {
    http.get(origin, response => {
      response.setEncoding('utf8');
      let text = '';
      response.on('data', part => { text += part; });
      response.on('end', () => resolve(text));
      response.on('error', reject);
    }).on('error', reject);
  });
  const env = {offline: false, requests: [], errors: [], clipboard: ''};
  const console = new VirtualConsole();
  console.on('jsdomError', error => env.errors.push(error.message));
  const dom = new JSDOM(html, {url, runScripts: 'dangerously', pretendToBeVisual: true,
    virtualConsole: console, beforeParse(w) {
      w.indexedDB = store;
      for (const key of ['structuredClone','TextEncoder','TextDecoder','Float64Array','Uint8Array',
        'Uint32Array','Int8Array','Int16Array','Int32Array','ArrayBuffer','Blob','CompressionStream',
        'DecompressionStream','Response','Headers','ReadableStream','Request','AbortController']) w[key] = globalThis[key];
      Object.defineProperty(w, 'crypto', {value: require('node:crypto').webcrypto});
      Object.defineProperty(w.navigator, 'clipboard', {value: {writeText: value => {env.clipboard = value; return Promise.resolve();}}});
      w.matchMedia = () => ({matches: false, addEventListener() {}});
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({measureText: t => ({width: String(t).length * 7})},
        {get: (target, key) => target[key] || (() => {}), set: (target, k, v) => (target[k] = v, true)});
      w.fetch = async (input, options = {}) => {
        const requestUrl = new URL(typeof input === 'string' ? input : input.url || String(input), origin);
        const item = {url: requestUrl, method: options.method || 'GET'};
        env.requests.push(item);
        if (env.offline) throw new TypeError('offline');
        const response = await fetch(requestUrl, options);
        item.status = response.status;
        return response;
      };
    }});
  const w = dom.window, $ = selector => w.document.querySelector(selector);
  t.after(() => w.close());
  const run = expr => w.eval(expr);
  const button = label => [...w.document.querySelectorAll('button')].find(
    b => b.textContent.trim() === label && !b.disabled && !b.closest('[hidden]'));
  async function click(label) { (await until(() => button(label), 'button ' + label)).click(); }
  function fill(selector, text) {
    const input = $(selector); assert.ok(input, selector);
    input.value = text; input.dispatchEvent(new w.Event('input', {bubbles: true}));
  }
  async function onlineDialog() {
    if (!$('[data-cloud-dialog]')) {
      (await until(() => [...w.document.querySelectorAll('.sl-cloud-open')].find(b => !b.closest('[hidden]')), 'Online sessie')).click();
    }
    await until(() => $('[data-cloud-dialog]'), 'online dialog');
  }
  await until(() => run("typeof WF !== 'undefined'"), 'app initialization');
  return {$, w, run, click, button, fill, onlineDialog, env, store};
}

test('an existing log syncs between two independent browsers and both offline edits survive a conflict', async t => {
  const origin = await server(t);
  const a = await browser(t, origin);
  await until(() => a.$('#new-boat-name'), 'local boat list');
  a.fill('#new-boat-name', 'J/109');
  await a.click('Boot toevoegen');
  await until(() => a.run('Boolean(WF.session)'), 'local session');
  const csv = ['Time,BSP,TWA,TWS', ...Array.from({length: 30}, (_,i) =>
    [new Date(Date.UTC(2026,10,22,10,0,i)).toISOString(), 6.2, -44, 12].join(','))].join('\n');
  a.w.testLog = {name: 'regatta.csv', text: async () => csv};
  await a.run('WF.importFiles([testLog])');
  a.run("A.events=SL.parseEvents('2026-11-22T10:00:04Z,MiscEvent,,Windshift'); WF.applyCalibration({...A.calib,bspK:1.02}, 'BSP meting')");
  await a.run("WF.session.name='Ochtend'; WF.touch(); WF.persist()");
  await a.onlineDialog();
  await a.click('Sessie online zetten');
  await until(() => a.button('Privélink kopiëren'), 'first upload');
  await a.click('Privélink kopiëren');
  const link = new URL(await until(() => a.env.clipboard || a.$('[data-cloud-link]')?.value, 'hand-off link'));
  assert.equal(link.origin, origin);
  assert.equal(link.pathname, '/');
  assert.equal(link.search, '');
  const [, id, token] = /^#session=([\da-f-]{36})\.([\w-]{43})$/.exec(link.hash);
  const pathName = '/api/sessions/' + id;
  assert.ok([401, 403, 404].includes((await fetch(origin + pathName)).status));

  const b = await browser(t, link.href);
  await until(() => b.run("WF.session?.name === 'Ochtend'"), 'opening shared session');
  assert.equal(b.w.location.hash, '');
  assert.equal(b.run('WF.session.sources[0].text'), csv);
  assert.equal(b.run('A.raw.ch.BSP instanceof Float64Array && A.raw.ch.BSP[0]'), 6.2);
  assert.equal(b.run('WF.session.profile.name'), 'J/109');
  assert.equal(b.run('A.calib.bspK'), 1.02);
  assert.equal(b.run('A.events.events[0].comments'), 'Windshift');
  // Inspection is local to the viewer and must not create a competing revision.
  const revision = async () => (await (await fetch(origin + pathName, {
    headers: {Authorization: 'Bearer ' + token}
  })).json()).revision;
  const originalRevision = await revision();
  await b.run("show('events'); A.cur=10; show('review'); show('setup'); WF.persist()");
  await b.onlineDialog();
  const preceding = b.env.requests.length;
  await b.click('Nu synchroniseren');
  await until(() => b.env.requests.slice(preceding).some(r => r.url.pathname === pathName && r.status === 200),
    'navigation-only sync check');
  assert.equal(await revision(), originalRevision, 'changing tab and cursor does not write a cloud revision');

  await a.run("A.cur=3; WF.touch(); WF.persist()");
  await b.run("WF.session.name='Middag'; WF.touch(); WF.persist()");
  await until(() => b.env.requests.some(r => r.url.pathname === pathName && r.method === 'PUT' && r.status === 200),
    'automatic upload of edit from second computer');
  await a.onlineDialog();
  await a.click('Nu synchroniseren');
  await until(() => a.run("WF.session.name === 'Middag'"), 'first computer receiving second edit');
  assert.equal(a.run('A.cur'),3,'receiving another computer’s edit preserves the local cursor');

  b.env.offline = true;
  await b.run("WF.session.name='Mijn offline versie'; WF.touch(); WF.persist()");
  assert.equal(b.run('WF.session.name'), 'Mijn offline versie');
  const putCount = a.env.requests.filter(r => r.url.pathname === pathName && r.method === 'PUT' && r.status === 200).length;
  await a.run("WF.session.name='Mijn online versie'; WF.touch(); WF.persist()");
  await until(() => a.env.requests.filter(r => r.url.pathname === pathName && r.method === 'PUT' && r.status === 200).length > putCount,
    'online edit persisted while other computer offline');
  b.env.offline = false;
  await b.onlineDialog();
  await b.click('Nu synchroniseren');
  await until(() => b.env.requests.some(r => r.url.pathname === pathName && r.status === 409), 'stale upload refused');
  assert.equal(b.run('WF.session.name'), 'Mijn offline versie');
  await b.click('Online versie ophalen en lokale kopie bewaren');
  await until(() => b.run("WF.session?.name === 'Mijn online versie'"), 'newer online version restored');
  assert.ok(b.run("WF.library.sessions.some(s => s.id !== WF.session.id && s.name.includes('Mijn offline versie'))"),
    'offline session kept as a separate local copy');
  assert.equal(b.run('WF.session.sources[0].text'), csv);
  const reopened = await browser(t, origin, b.store);
  await until(() => reopened.run("WF.session?.name === 'Mijn online versie'"), 'reopening saved cloud session');
  await reopened.onlineDialog();
  await until(() => reopened.$('[data-cloud-link]')?.value === link.href, 'recovering link on paired computer');
  const repeatVisit = await browser(t, link.href, b.store);
  await until(() => repeatVisit.run("WF.session?.name === 'Mijn online versie' && A.tab !== 'home'"), 'opening a known link directly in the session');
  assert.ok([...a.env.requests, ...b.env.requests, ...reopened.env.requests].every(r => !r.url.href.includes(token)), 'token stays out of HTTP URLs');
  assert.deepEqual(a.env.errors.concat(b.env.errors, reopened.env.errors), []);
});

const team = 'samen zeilen 2026';
const log = (day, bsp, seconds = 30) => ['Time,BSP,TWA,TWS', ...Array.from({length: seconds}, (_, i) =>
  [new Date(Date.UTC(2026, 4, day, 10, 0, i)).toISOString(), bsp, -44, 12].join(','))].join('\n');
async function add(b, day, bsp) {
  b.w.testLog = {name: day + '.csv', text: async () => log(day, bsp)};
  await b.run('WF.importFiles([testLog])'); await b.run(`WF.session.name='Dag ${day}'; WF.touch(); WF.persist()`);
}
async function login(b, text = team) {
  await until(() => b.run("Boolean(R.manage && $('.tabpane:not([hidden])')?.textContent)"), 'start'); b.run("show('manage')"); await until(() => b.$('#team-password'), 'login'); b.fill('#team-password', text); await b.click('Inloggen');
}
const listed = b => { b.run("show('sessions')"); return [...b.w.document.querySelectorAll('.session-list tbody tr:not(.month)')].map(r => r.textContent); };
// Returning to the window looks for news, as it does for a person who switches computers.
const visit = (b, check, what) => until(async () => { b.w.dispatchEvent(new b.w.Event('focus')); await pause(650); return check(); }, what);
const saved = b => until(() => { b.run("show('manage')"); return /Alles is bijgewerkt/.test(b.$('#shared-status')?.textContent); }, 'everything online');
async function newBoat(b, name) {
  await until(() => b.$('#new-boat-name'), 'boat list'); b.fill('#new-boat-name', name); await b.click('Boot toevoegen');
  await until(() => b.run('Boolean(WF.session)'), 'session');
}
const day = (date, session, bsp = 6) => { const t = Date.parse(date + 'T10:00:00Z'); return {id: 'Testboot|' + date + '|' + session, boat: 'Testboot', date, start: t, end: t + 36e5, session,
  keys: ['BSP', 'TWS', 'VMG%'], phases: [{t, d: 60, m: 0, k: 1, s: 'Main', r: 0, l: 0, x: 0, v: [bsp, 12, 98]}], mans: [], added: t}; };
const report = {id: 'rapport-1', title: 'Voorjaarscup', boat: 'Testboot', from: '2026-05-01', to: '2026-05-02', place: '', races: 2, days: [], firsts: {}, opts: {}, items: [], trash: [], stamp: '', updated: 5};

test('after the team login every computer has the same sessions by itself', async t => {
  const origin = await server(t, team), a = await browser(t, origin);
  await newBoat(a, 'Testboot'); await add(a, 11, 6);
  await a.run('WF.create(WF.library.boats[0].id)'); await add(a, 12, 7);
  a.run("show('home')"); assert.ok(a.button('Inloggen om te synchroniseren'), 'the home page says that this is only stored here');
  await login(a, 'verkeerd wachtwoord');
  await until(() => /klopt niet/.test(a.$('#banner').textContent), 'refused password');
  assert.ok(!a.env.requests.some(r => /blobs/.test(r.url.pathname)), 'nothing leaves this browser before the login');
  await login(a); await until(() => /^2 sessies op de site/.test(a.$('#shared-status')?.textContent), 'both sessions online');
  await saved(a);

  const b = await browser(t, origin);
  assert.ok(!/Dag 1/.test(b.$('#t-home').textContent), 'nothing is listed before logging in');
  await login(b);
  await until(() => listed(b).length === 2 && listed(b).every(r => /Gesynchroniseerd/.test(r)), 'both sessions on the second computer');
  assert.equal(b.run('WF.session'), null, 'nothing is opened by itself');
  // The copy works without a connection.
  await saved(b); b.env.offline = true;
  const id = b.run("WF.library.sessions.find(s=>s.name==='Dag 11').id"); await b.run(`WF.open('${id}')`);
  assert.equal(b.run('A.raw.ch.BSP[5]'), 6); b.env.offline = false;

  await b.run('WF.create(WF.library.boats[0].id)'); await add(b, 13, 8);
  await a.run("WF.session.name='Dag 12 finale'; WF.touch(); WF.persist()");
  await visit(a, () => listed(a).some(r => /Dag 13.*Gesynchroniseerd/.test(r)), 'new session on the first computer');
  await visit(b, () => listed(b).some(r => /Dag 12 finale/.test(r)) && b.run("WF.library.sessions.some(s=>s.name==='Dag 12 finale')"), 'renamed session on the second computer');

  // Taken off the list: every computer keeps what it has.
  a.run("show('manage')"); [...a.w.document.querySelectorAll('details tbody tr')].find(r => /Dag 11/.test(r.textContent)).querySelector('button').click();
  await visit(b, () => listed(b).some(r => /Dag 11.*Alleen hier/.test(r)), 'removal from the list');
  // Deleted: gone everywhere, and it does not come back.
  await a.run("WF.open(WF.library.sessions.find(s=>s.name==='Dag 13').id)"); await a.run("WF.open(WF.library.sessions.find(s=>s.name==='Dag 12 finale').id)");
  await b.run("WF.open(WF.library.sessions.find(s=>s.name==='Dag 12 finale').id)");
  a.run("WF.confirmForget(WF.library.sessions.find(s=>s.name==='Dag 13'))");
  assert.match(a.$('dialog').textContent, /van al je computers/); await a.click('Sessie verwijderen');
  await visit(b, () => !listed(b).some(r => /Dag 13/.test(r)), 'deleted on the second computer');
  await saved(a); await saved(b); assert.ok(!listed(a).some(r => /Dag 13/.test(r)));
  a.run("show('manage')"); [...a.w.document.querySelectorAll('details tbody tr')].find(r => /Dag 13/.test(r.textContent)).querySelector('button').click();
  await until(() => listed(a).some(r => /Dag 13.*Gesynchroniseerd/.test(r)), 'put back');

  // Deleted elsewhere while this computer has work that never got through: that work stays.
  await visit(b, () => b.run("WF.library.sessions.some(s=>s.name==='Dag 13')"), 'put back on the second computer');
  await b.run("WF.open(WF.library.sessions.find(s=>s.name==='Dag 13').id)"); b.env.offline = true;
  await b.run("WF.session.name='Dag 13 van B'; WF.touch(); WF.persist()");
  await a.run("WF.open(WF.library.sessions.find(s=>s.name==='Dag 13').id)"); await a.run("WF.session.name='Dag 13 van A'; WF.touch(); WF.persist()"); await saved(a);
  b.env.offline = false; await b.onlineDialog(); await b.click('Nu synchroniseren');
  await until(() => b.button('Online versie ophalen en lokale kopie bewaren'), 'conflict'); await b.click('Sluiten');
  await a.run("WF.open(WF.library.sessions.find(s=>s.name==='Dag 12 finale').id)"); await b.run("WF.open(WF.library.sessions.find(s=>s.name==='Dag 12 finale').id)");
  a.run("WF.confirmForget(WF.library.sessions.find(s=>s.name==='Dag 13 van A'))"); await a.click('Sessie verwijderen');
  await visit(b, () => listed(b).some(r => /Dag 13 van B.*Alleen hier/.test(r)), 'the deletion arriving'); await pause(1500);
  assert.ok(listed(b).some(r => /Dag 13 van B/.test(r)), 'unsent work is not deleted');

  b.run("show('manage')"); await b.click('Uitloggen');
  await until(() => b.$('#team-password'), 'logged out');
  assert.ok(listed(b).some(r => /Dag 11/.test(r)), 'local sessions stay');
  assert.deepEqual(a.env.errors, []); assert.deepEqual(b.env.errors, []);
});

test('boats, polars, season days and regatta reports are the same on every computer', async t => {
  const origin = await server(t, team), a = await browser(t, origin);
  await newBoat(a, 'Testboot');
  a.w.days = [day('2026-05-01', 's1'), day('2026-05-02', 's2')]; a.w.report = report;
  await a.run("SL.seasonMerge(A.S,days); seasonChanged(); WF.library.boats[0].polar={rows:[{tws:10,pts:[[45,6]]}],src:'file'}; WF.library.boats[0].polarName='orc.pol'; WF.touch(); WF.regattas.save(report)");
  await login(a); await saved(a);
  const b = await browser(t, origin); await login(b);
  await until(() => b.run("A.S.days.length===2 && WF.library.boats[0]?.polarName==='orc.pol' && WF.regattas.list().length===1"), 'everything on the second computer');
  assert.equal(b.run('Boats.name()'), 'Testboot'); assert.equal(b.run('A.SP.length'), 2);
  assert.equal((await b.run("WF.regattas.read('rapport-1')")).title, 'Voorjaarscup');
  await saved(b);

  // The same things looked at again are not a change.
  const writes = env => env.requests.filter(r => r.method === 'PUT').length, before = writes(b.env);
  b.run("A.S.days[0].added=Date.now(); seasonChanged(); show('season')"); await saved(b); assert.equal(writes(b.env), before);

  // Edits of one boat on two computers at once are both kept.
  b.env.offline = true;
  b.run("Object.assign(WF.library.boats[0],{baseline:'H5000 van B',updated:Date.now()}); WF.touch()"); await b.run('WF.persist()');
  a.run("Object.assign(WF.library.boats[0],{polarName:'nieuw.pol',updated:Date.now()}); WF.touch()"); await a.run('WF.persist()'); await saved(a);
  b.env.offline = false;
  await visit(b, () => b.run("WF.library.boats[0].polarName==='nieuw.pol' && WF.library.boats[0].baseline==='H5000 van B'"), 'both edits on the second computer');
  await saved(b); await visit(a, () => a.run("WF.library.boats[0].baseline==='H5000 van B' && WF.library.boats[0].polarName==='nieuw.pol'"), 'both edits on the first computer');

  // One report edited twice: the online text wins, the other stays as a copy.
  b.env.offline = true;
  await b.run("WF.regattas.read('rapport-1').then(d=>WF.regattas.save({...d,title:'Versie B'}))");
  await a.run("WF.regattas.read('rapport-1').then(d=>WF.regattas.save({...d,title:'Versie A'}))"); await saved(a); b.env.offline = false;
  await visit(b, () => b.run("WF.regattas.list().map(r=>r.title).sort().join()") === 'Versie A,Versie B (lokale kopie)', 'both reports');
  await saved(b); await visit(a, () => a.run('WF.regattas.list().length') === 2, 'the copy on the first computer');

  // Removing goes everywhere; days that were only out of sight do not come back or disappear.
  b.run("show('season'); const d=A.S.days[0]; A.S.days=A.S.days.filter(x=>x!==d); WF.dropDays([d]); seasonChanged()"); await b.run("WF.regattas.remove('rapport-1')"); await saved(b);
  await visit(a, () => a.run("A.S.days.map(d=>d.session).join()") === 's2' && a.run('WF.regattas.list().length') === 1, 'removals on the first computer');
  a.run('A.S.days=[]; WF.touch(); WF.noticed()');
  await visit(a, () => a.run('A.S.days.length') === 1, 'a day lost here without being removed returns');
  await saved(a); assert.equal(b.run('A.S.days.length'), 1);

  assert.equal(a.run("WF.dayRemoved('s1')"), true);
  // A new browser gets everything from the site.
  const c = await browser(t, origin); await login(c);
  await until(() => c.run("A.S.days.length===1 && WF.library.boats[0]?.baseline==='H5000 van B' && WF.regattas.list().length===1"), 'a third computer');
  assert.equal(c.run("WF.dayRemoved('s1')"), true, 'opening the session there does not bring the removed day back');
  for (const x of [a, b, c]) assert.deepEqual(x.env.errors, []);
});

test('two computers that already had the same day keep one of it, and unreadable data stops nothing else', async t => {
  const origin = await server(t, team), a = await browser(t, origin), b = await browser(t, origin);
  for (const [x, session, bsp] of [[a, 'a1', 6], [b, 'b1', 7]]) {
    await newBoat(x, 'Testboot'); x.w.days = [day('2026-05-01', session, bsp), day(session === 'a1' ? '2026-05-03' : '2026-05-04', session + 'x')];
    x.run('SL.seasonMerge(A.S,days); seasonChanged()');
  }
  await login(a); await saved(a); await login(b); await saved(b);
  assert.equal(b.run('A.S.days.map(d=>d.session).join()'), 'a1,a1x,b1x');
  await visit(a, () => a.run('A.S.days.map(d=>d.session).join()') === 'a1,a1x,b1x', 'the same season');
  assert.equal(a.run('Boats.list().length'), 1, 'boats of the same name are one boat');
  b.w.days = [{...day('2026-05-09', 'bad'), date: 'nonsense'}]; b.run('A.S.days.push(days[0]); WF.noticed()');
  b.run("A.S.days.push({...A.S.days[0],id:'q',session:'good',date:'2026-05-08',start:1,end:2}); WF.noticed()"); await pause(3500);
  await visit(a, () => a.run("A.S.days.some(d=>d.session==='good')"), 'the good day'); assert.ok(a.run("!A.S.days.some(d=>d.session==='bad')")); await saved(a);
});
