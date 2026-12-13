if (+process.versions.node.split('.')[0] < 18) { console.error('Poolup needs Node 18 or newer. You have ' + process.version + '. Download the current LTS from https://nodejs.org'); process.exit(1); }
const fs = require('fs'), path = require('path'), crypto = require('crypto'), http = require('http');
try { for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*([^#]*?)\s*(#.*)?$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2]; } } catch (e) {}
const { db, save } = require('./lib/store'), geo = require('./lib/geo'), places = require('./lib/places'), routing = require('./lib/routing'), traffic = require('./lib/traffic'), pricing = require('./lib/pricing');
const PROD = process.env.NODE_ENV === 'production', SPEED = +process.env.SIM_SPEED || 25, PORT = process.env.PORT || 3000;
const DOMAINS = (process.env.CORP_DOMAINS || 'infosys.com,cisco.com,google.com,wipro.com,tcs.com').split(',').map(s => s.trim());
const app_routes = [], app = { get: (p, h) => app_routes.push({ m: 'GET', re: new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), h }), post: (p, h) => app_routes.push({ m: 'POST', re: new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), h }) };
const PUB = path.join(__dirname, 'public'), MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const clients = new Map(), push = (p, ev, d) => { const set = clients.get(p); if (!set) return; const m = `event: ${ev}\ndata: ${JSON.stringify(d === undefined ? null : d)}\n\n`; for (const r of set) r.write(m); };
const io = { to(a) { const t = [a], o = { to(b) { t.push(b); return o; }, emit(ev, d) { t.forEach(r => push(r.slice(2), ev, d)); } }; return o; }, emit(ev, d) { for (const p of clients.keys()) push(p, ev, d); } };
setInterval(() => clients.forEach(set => set.forEach(r => r.write(': ping\n\n'))), 25000);
const readBody = req => new Promise((ok, no) => { let d = '', n = 0; req.on('data', c => { n += c.length; if (n > 2e4) { no(Object.assign(new Error('Request too large'), { code: 413 })); req.destroy(); } else d += c; }); req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { no(Object.assign(new Error('Invalid JSON'), { code: 400 })); } }); req.on('error', no); });
function stream(req, res, u) {
  const p = verify(u.searchParams.get('token')); if (!p || !db.users[p]) { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end('{"error":"Please sign in again."}'); }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }); res.write('retry: 3000\n\n');
  if (!clients.has(p)) clients.set(p, new Set()); clients.get(p).add(res);
  req.on('close', () => { const set = clients.get(p); if (set) { set.delete(res); if (!set.size) clients.delete(p); } });
}
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin');
    if (u.pathname === '/api/stream') return stream(req, res, u);
    if (u.pathname.startsWith('/api/')) {
      let code = 200, hit = null, params = {};
      for (const r of app_routes) { if (r.m !== req.method) continue; const m = r.re.exec(u.pathname); if (m) { hit = r; params = m.groups || {}; break; } }
      const send = j => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(j)); };
      if (!hit) { code = 404; return send({ error: 'Not found' }); }
      const s = { status: c => { code = c; return s; }, json: send }; let body = {};
      if (req.method === 'POST') { try { body = await readBody(req); } catch (e) { code = e.code || 400; return send({ error: e.message }); } }
      return hit.h({ headers: req.headers, body, query: Object.fromEntries(u.searchParams), params, ip: req.socket.remoteAddress }, s);
    }
    let f = path.join(PUB, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname)); if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end('Not found'); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(d); });
  } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Set PORT=3001 in .env or stop the other process.` : e.message); process.exit(1); });

// ---------- helpers
const E = (m, c = 400) => Object.assign(new Error(m), { code: c });
const wrap = f => (q, s) => Promise.resolve().then(() => f(q, s)).then(r => { if (r !== undefined) s.json(r); }).catch(e => { if (!e.code) console.error(e); s.status(e.code || 500).json({ error: e.code ? e.message : 'Something went wrong. Please try again.' }); });
const hash = c => crypto.createHash('sha256').update(c + db.secret).digest('hex');
const sign = p => { const b = Buffer.from(JSON.stringify({ p, e: Date.now() + 30 * 864e5 })).toString('base64url'); return b + '.' + crypto.createHmac('sha256', db.secret).update(b).digest('base64url'); };
const verify = t => { try { const [b, s] = String(t).split('.'), ok = crypto.timingSafeEqual(Buffer.from(s), Buffer.from(crypto.createHmac('sha256', db.secret).update(b).digest('base64url'))), o = JSON.parse(Buffer.from(b, 'base64url')); return ok && o.e > Date.now() ? o.p : null; } catch (e) { return null; } };
const U = q => { const p = verify((q.headers.authorization || '').slice(7)), u = p && db.users[p]; if (!u) throw E('Please sign in again.', 401); return u; };
const hits = new Map();
const rl = (q, k, n, ms) => { const id = k + (q.ip || ''), now = Date.now(), a = (hits.get(id) || []).filter(t => now - t < ms); if (a.length >= n) throw E('Too many requests. Please slow down.', 429); a.push(now); hits.set(id, a); };
const okLL = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && v[0] > 12 && v[0] < 14 && v[1] > 77 && v[1] < 78.2;
const place = p => { if (!p || !okLL(p.ll)) throw E('That location is outside Bengaluru.'); return { n: String(p.n || 'Pinned location').slice(0, 120), ll: p.ll.map(Number) }; };
const notify = ps => [...new Set(ps)].forEach(p => p && io.to('u:' + p).emit('dirty'));
const rnd = a => a[Math.floor(Math.random() * a.length)];
const NAMES = ['Suresh B.', 'Lakshmi V.', 'Imran K.', 'Pooja R.', 'Arun T.', 'Sneha G.', 'Kiran H.', 'Farah M.'], CARS = ['Maruti Swift', 'Hyundai i20', 'Tata Tiago', 'Toyota Etios', 'Honda Amaze'], EVS = ['Tata Nexon EV', 'MG ZS EV', 'Tata Tigor EV', 'Mahindra XUV400'];
const LV = [['Commuter', 0], ['Pooler', 50], ['Green Rider', 150], ['Namma Hero', 400], ['Pool Legend', 1000]];
const day = () => new Date().toDateString(), yday = () => new Date(Date.now() - 864e5).toDateString();
const ACTIVE = ['requested', 'accepted', 'ongoing'];
const bks = () => Object.values(db.bookings);

function view(u) {
  let i = 0; LV.forEach((l, j) => { if (u.pts >= l[1]) i = j; }); const n = LV[i + 1];
  return { phone: u.p, name: u.n, corp: u.corp, pts: u.pts, rating: u.rt, contacts: u.ct, level: { i, name: LV[i][0], pct: n ? Math.round((u.pts - LV[i][1]) / (n[1] - LV[i][1]) * 100) : 100, next: n ? n[1] - u.pts : 0, nn: n ? n[0] : '' },
    streak: u.ld === day() || u.ld === yday() ? u.st : 0, saved: Math.round(u.sv), co2: +u.co2.toFixed(1), rides: u.rides, shared: u.sh, daily: u.bd === day() };
}
function bview(b, who) {
  const r = db.rides[b.rid] || {};
  return { id: b.id, rid: b.rid, st: b.st, prod: b.prod, seats: b.seats, fare: b.fare, eb: b.eb, gp: b.gp, km: +b.km.toFixed(1), q: b.q, pk: b.pk, dr: b.dr, poly: b.poly, pname: (db.users[b.p] || {}).n, pin: who === 'p' && b.st === 'accepted' ? b.pin : undefined,
    log: b.log, chat: b.chat.slice(-20), vote: b.vote, rated: b.rated, co: b.co, eta: b.eta, tp: b.tp, ap: b.ap, pos: b.pos, start: b.start, sv: b.sv, t: b.t, driver: { name: r.hn, veh: r.veh, plate: r.plate, rating: r.rt, ev: r.ev, sim: !!r.sim } };
}

// ---------- auth
app.get('/api/config', (q, s) => s.json({ gkey: process.env.GOOGLE_BROWSER_KEY || '', server: !!process.env.GOOGLE_SERVER_KEY, dev: !PROD, domains: DOMAINS }));
const sendCode = (phone, code) => { if (process.env.SMS_WEBHOOK) fetch(process.env.SMS_WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, text: `Your Poolup code is ${code}` }) }).catch(() => {}); return !PROD && !process.env.SMS_WEBHOOK ? code : undefined; };
app.post('/api/auth/otp', wrap(q => {
  rl(q, 'otp', 5, 6e4); const phone = String(q.body.phone || ''), name = String(q.body.name || '').trim().slice(0, 40);
  if (!/^\d{10}$/.test(phone) || !name) throw E('Enter your name and a 10-digit mobile number.');
  const code = String(crypto.randomInt(100000, 1000000)); db.otps[phone] = { h: hash(code), exp: Date.now() + 3e5, tries: 0, name }; save();
  return { sent: true, devCode: sendCode(phone, code) };
}));
app.post('/api/auth/verify', wrap(q => {
  rl(q, 'ver', 10, 6e4); const phone = String(q.body.phone || ''), o = db.otps[phone];
  if (!o || o.exp < Date.now()) throw E('Code expired. Request a new one.');
  if (++o.tries > 5) { delete db.otps[phone]; throw E('Too many attempts. Request a new code.', 429); }
  if (o.h !== hash(String(q.body.code || ''))) throw E('That code doesn’t match.');
  delete db.otps[phone]; const u = db.users[phone] = db.users[phone] || { p: phone, n: o.name, corp: null, pts: 0, ct: [], rt: 5, nr: 0, st: 0, sv: 0, co2: 0, rides: 0, sh: 0, t: Date.now() };
  save(); return { token: sign(phone), me: view(u) };
}));
app.post('/api/corp/otp', wrap(q => {
  const u = U(q); rl(q, 'corp', 5, 6e4); const e = String(q.body.email || '').toLowerCase().trim(), d = e.split('@')[1];
  if (!/^[^@\s]+@[^@\s]+$/.test(e) || !DOMAINS.includes(d)) throw E('Use a work email from: ' + DOMAINS.join(', '));
  const code = String(crypto.randomInt(100000, 1000000)); u.cotp = { h: hash(code), d, exp: Date.now() + 6e5 }; save();
  if (process.env.SMS_WEBHOOK) sendCode(u.p, code); return { sent: true, devCode: !PROD && !process.env.SMS_WEBHOOK ? code : undefined };
}));
app.post('/api/corp/verify', wrap(q => { const u = U(q); rl(q, 'cver', 8, 6e4); if (!u.cotp || u.cotp.exp < Date.now() || u.cotp.h !== hash(String(q.body.code || ''))) throw E('That code doesn’t match.'); u.corp = u.cotp.d; delete u.cotp; save(); return { me: view(u) }; }));
app.post('/api/me/contacts', wrap(q => { const u = U(q), c = String(q.body.phone || ''); if (!/^\d{10}$/.test(c)) throw E('Enter a 10-digit number.'); if (u.ct.length >= 5) throw E('You can save up to 5 contacts.'); if (!u.ct.includes(c)) u.ct.push(c); save(); return { me: view(u) }; }));

// ---------- places and routing
app.get('/api/places/autocomplete', wrap(async q => { U(q); rl(q, 'ac', 90, 6e4); return { items: await places.autocomplete(q.query.q, String(q.query.sid || '').slice(0, 64)) }; }));
app.get('/api/places/details', wrap(async q => { U(q); rl(q, 'pd', 60, 6e4); return await places.details(String(q.query.id || ''), String(q.query.sid || '').slice(0, 64)); }));
app.get('/api/places/reverse', wrap(async q => { U(q); rl(q, 'rv', 60, 6e4); const la = +q.query.lat, ln = +q.query.lng; if (!okLL([la, ln])) throw E('Outside Bengaluru.'); return await places.reverse(la, ln); }));

// ---------- quoting, matching, dispatch
async function computeQuote(u, pk, dr, seats, record) {
  const r = await routing.route(pk.ll, dr.ll), now = Date.now(); db.searches = db.searches.filter(s => now - s.t < 9e5);
  if (record && !db.searches.some(s => s.u === u.p && now - s.t < 12e4 && geo.hav(s.ll, pk.ll) < .5)) db.searches.push({ u: u.p, ll: pk.ll, t: now });
  const demand = db.searches.filter(s => geo.hav(s.ll, pk.ll) < 3).length, supply = 2 + Object.values(db.rides).filter(x => x.st === 'open' && !x.sim && geo.hav(x.o.ll, pk.ll) < 3).reduce((a, x) => a + x.seats, 0);
  const q = pricing.fare(r.km, Math.max(0, Math.round(r.dt - r.dur)), demand, supply, seats), go = pricing.privateFare(q);
  return { route: r, q, go, ev: Math.round(go * .93), demand, supply };
}
function matches(u, pk, dr, seats, corpOnly) {
  return Object.values(db.rides).filter(r => r.st === 'open' && !r.sim && r.h !== u.p && r.seats >= seats && Date.now() - r.t < 216e5 && (!(corpOnly || r.co) || (u.corp && r.corp === u.corp)))
    .map(r => { const a = geo.roadKm(r.o.ll, pk.ll), b = geo.roadKm(r.d.ll, dr.ll); return { r, a, b, score: 100 - a * 6 - b * 5 }; }).filter(x => x.a < 6 && x.b < 7 && x.score > 0).sort((x, y) => y.score - x.score);
}
function spawnSim(pk, dr, ev, prv) {
  const id = 'R' + db.seq++, o = [pk.ll[0] + (Math.random() - .5) * .035, pk.ll[1] + (Math.random() - .5) * .035];
  return db.rides[id] = { id, h: 'sim', hn: rnd(NAMES), veh: rnd(ev ? EVS : CARS), plate: `KA 0${1 + crypto.randomInt(9)} ${rnd(['MN', 'HK', 'EQ', 'JD'])} ${crypto.randomInt(1000, 9999)}`, ev, rt: +(4.4 + Math.random() * .5).toFixed(1), o: { n: 'Near ' + pk.n, ll: o }, d: dr, seats: prv ? 1 : 3, st: 'open', sim: 1, prv: !!prv, t: Date.now() };
}
app.post('/api/quote', wrap(async q => {
  const u = U(q); rl(q, 'quote', 40, 6e4); const pk = place(q.body.pickup), dr = place(q.body.drop), seats = Math.min(3, Math.max(1, +q.body.seats || 1));
  if (geo.hav(pk.ll, dr.ll) < .2) throw E('Pickup and drop are too close.');
  const Q = await computeQuote(u, pk, dr, seats, true), m = matches(u, pk, dr, seats, !!q.body.colleagues); save();
  return { route: { poly: Q.route.poly, km: +Q.route.km.toFixed(1), dur: Math.round(Q.route.dur), dt: Math.round(Q.route.dt), live: Q.route.live }, q: Q.q, demand: Q.demand, supply: Q.supply,
    products: { share: { price: Q.q.f, save: Math.max(0, Q.go - Q.q.f) }, go: { price: Q.go }, ev: { price: Q.ev } }, co2: +(Q.route.km * .12 * seats).toFixed(1),
    matches: m.slice(0, 3).map(x => ({ name: x.r.hn, veh: x.r.veh, rating: x.r.rt, seats: x.r.seats, ev: x.r.ev, eta: Math.round(x.a / 22 * 60) + 2 })) };
}));

// ---------- rides (host) and bookings
app.post('/api/rides', wrap(q => {
  const u = U(q); rl(q, 'ride', 10, 6e4); const o = place(q.body.origin), d = place(q.body.destination);
  if (geo.hav(o.ll, d.ll) < .3) throw E('Pick two different places.');
  if (Object.values(db.rides).some(r => r.h === u.p && ['open', 'active'].includes(r.st))) throw E('You already have an open ride. Finish or cancel it first.', 409);
  const id = 'R' + db.seq++; db.rides[id] = { id, h: u.p, hn: u.n, veh: String(q.body.vehicle || 'Hatchback').slice(0, 40), plate: String(q.body.plate || '—').slice(0, 14), ev: !!q.body.ev, rt: u.rt, corp: u.corp, co: !!q.body.corpOnly && !!u.corp, o, d, seats: Math.min(6, Math.max(1, +q.body.seats || 3)), st: 'open', t: Date.now() };
  save(); notify([u.p]); return { id };
}));
app.post('/api/rides/:id/cancel', wrap(q => {
  const u = U(q), r = db.rides[q.params.id]; if (!r || r.h !== u.p) throw E('Ride not found.', 404); r.st = 'cancelled';
  bks().filter(b => b.rid === r.id && ['requested', 'accepted'].includes(b.st)).forEach(b => { b.st = 'cancelled'; b.log.push('The host cancelled this ride.'); notify([b.p]); }); save(); notify([u.p]); return { ok: true };
}));
app.post('/api/bookings', wrap(async q => {
  const u = U(q); rl(q, 'book', 10, 6e4); const prod = String(q.body.product), pk = place(q.body.pickup), dr = place(q.body.drop);
  if (!['share', 'go', 'ev'].includes(prod)) throw E('Choose a ride type.');
  if (bks().some(b => b.p === u.p && ACTIVE.includes(b.st))) throw E('You already have an active ride.', 409);
  const seats = prod === 'share' ? Math.min(3, Math.max(1, +q.body.seats || 1)) : 1, Q = await computeQuote(u, pk, dr, seats, false);
  const price = prod === 'share' ? Q.q.f : prod === 'go' ? Q.go : Q.ev, m = prod === 'share' ? matches(u, pk, dr, seats, !!q.body.colleagues)[0] : null;
  const r = m ? m.r : spawnSim(pk, dr, prod === 'ev', prod !== 'share'), id = 'B' + db.seq++, etaTotal = Math.max(2, geo.roadKm(r.o.ll, pk.ll) / 22 * 60);
  db.bookings[id] = { id, rid: r.id, p: u.p, prod, seats, fare: price, eb: r.ev ? +(price * .15).toFixed(2) : 0, gp: Q.q.gp, km: Q.route.km, q: Q.q, sv: prod === 'share' ? Math.max(0, Q.go - price) : 0, pk, dr, poly: Q.route.poly, tripMin: Math.max(3, Q.route.dt),
    pin: String(crypto.randomInt(1000, 10000)), st: 'requested', t: Date.now(), ap: 0, tp: 0, start: r.o.ll, etaTotal, eta: Math.ceil(etaTotal), pos: r.sim ? r.o.ll : null, log: [r.sim ? 'Finding a driver for you…' : `Request sent to ${r.hn}.`], chat: [], rated: 0, co: prod === 'share' && r.sim ? [rnd(NAMES) + ' · ' + rnd(places.PL).n] : [] };
  save(); notify([u.p, r.h]); return bview(db.bookings[id], 'p');
}));
const getB = (q, who) => {
  const u = U(q), b = db.bookings[q.params.id], r = b && db.rides[b.rid]; if (!b || !r) throw E('Booking not found.', 404);
  if (who === 'p' && b.p !== u.p) throw E('Not your booking.', 403); if (who === 'h' && r.h !== u.p) throw E('Not your ride.', 403); if (!who && b.p !== u.p && r.h !== u.p) throw E('Not your booking.', 403); return { u, b, r };
};
function accept(b, r) { if (r.seats < b.seats) { b.st = 'rejected'; b.log = [`${r.hn} has no seats left.`]; } else { b.st = 'accepted'; r.seats -= b.seats; b.log = [`${r.hn} accepted and is on the way.`]; } notify([b.p, r.h]); }
app.post('/api/bookings/:id/respond', wrap(q => { const { b, r } = getB(q, 'h'); if (b.st !== 'requested') throw E('Already handled.'); if (q.body.accept) accept(b, r); else { b.st = 'rejected'; b.log = [`${r.hn} can’t take this trip. Try another ride.`]; notify([b.p, r.h]); } save(); return { ok: true }; }));
app.post('/api/bookings/:id/start', wrap(q => { rl(q, 'pin', 12, 6e4); const { b, r } = getB(q, 'h'); if (b.st !== 'accepted') throw E('Booking is not ready to start.'); if (String(q.body.pin) !== b.pin) throw E('Wrong PIN. Ask the rider to read it from their app.'); b.st = 'ongoing'; b.pos = b.pk.ll; r.st = 'active'; b.log.push('PIN verified. Trip started.'); save(); notify([b.p, r.h]); return { ok: true }; }));
app.post('/api/bookings/:id/cancel', wrap(q => { const { b, r } = getB(q); if (!['requested', 'accepted'].includes(b.st)) throw E('This ride can’t be cancelled now.'); if (b.st === 'accepted') r.seats += b.seats; b.st = 'cancelled'; b.log.push('Ride cancelled.'); save(); notify([b.p, r.h]); return { ok: true }; }));
app.post('/api/bookings/:id/complete', wrap(q => { const { b, r } = getB(q, 'h'); if (b.st !== 'ongoing') throw E('Trip is not in progress.'); finish(b); return { ok: true }; }));
app.post('/api/bookings/:id/rate', wrap(q => { const { b, r } = getB(q, 'p'), n = Math.round(+q.body.n); if (b.st !== 'completed' || b.rated || !(n >= 1 && n <= 5)) throw E('Can’t rate this ride.'); b.rated = n; const h = db.users[r.h]; if (h) { h.rt = +((h.rt * h.nr + n) / (h.nr + 1)).toFixed(1); h.nr++; } save(); notify([b.p]); return { ok: true }; }));
app.post('/api/bookings/:id/vote', wrap(q => { const { b } = getB(q, 'p'), v = String(q.body.v || ''); if (!['Brahmin’s Coffee Bar', 'Vidyarthi Bhavan', 'Third Wave Coffee'].includes(v)) throw E('Unknown stop.'); b.vote = v; save(); notify([b.p]); return { ok: true }; }));
function finish(b) {
  const r = db.rides[b.rid], u = db.users[b.p], h = db.users[r.h]; b.st = 'completed'; b.tp = 1; b.done = Date.now(); b.eta = 0; b.pos = b.dr.ll;
  u.pts += b.gp; if (u.ld !== day()) { u.st = u.ld === yday() ? u.st + 1 : 1; u.ld = day(); } if (b.prod === 'share' && u.bd !== day()) { u.pts += 20; u.bd = day(); }
  u.rides++; if (b.prod === 'share') u.sh++; u.sv += b.sv; u.co2 += b.km * .12 * b.seats; if (h) { h.co2 += b.km * .12 * b.seats; h.pts += Math.floor(b.km); }
  db.ledger.unshift({ t: Date.now(), h: r.h, p: b.p, bid: b.id, amt: b.fare, eb: b.eb }); db.ledger = db.ledger.slice(0, 2000);
  b.log.push(`Trip complete. ₹${b.fare} settled via UPI. +${b.gp} NammaGreen points.`);
  if (!bks().some(x => x.rid === r.id && ACTIVE.includes(x.st))) r.st = 'done'; PATHS.delete(b.id); save(); notify([b.p, r.h]);
}
app.get('/api/state', wrap(q => {
  const u = U(q), all = bks(), act = all.find(b => b.p === u.p && ACTIVE.includes(b.st)), last = all.filter(b => b.p === u.p && b.st === 'completed' && Date.now() - b.done < 36e5).sort((a, b) => b.done - a.done)[0];
  const rides = Object.values(db.rides).filter(r => r.h === u.p && r.st !== 'cancelled').sort((a, b) => b.t - a.t).slice(0, 4).map(r => ({ id: r.id, o: r.o, d: r.d, st: r.st, seats: r.seats, veh: r.veh, ev: r.ev, requests: all.filter(b => b.rid === r.id && b.st !== 'cancelled').map(b => bview(b, 'h')) }));
  const mine = db.ledger.filter(l => l.h === u.p);
  return { me: view(u), active: act ? bview(act, 'p') : null, last: last ? bview(last, 'p') : null, host: { rides, earned: Math.round(mine.reduce((a, l) => a + l.amt + l.eb, 0)), trips: mine.length }, traffic: traffic.get(), dev: !PROD };
}));
app.post('/api/sos', wrap(q => {
  const u = U(q), b = bks().find(x => x.p === u.p && x.st === 'ongoing'), ll = okLL(q.body.ll) ? q.body.ll : (b && b.pos) || [12.9716, 77.5946];
  const text = `SOS from Poolup. ${u.n} needs help. Live location: https://maps.google.com/?q=${ll[0].toFixed(5)},${ll[1].toFixed(5)}.${b ? ` Ride: ${db.rides[b.rid].hn}, ${db.rides[b.rid].veh} ${db.rides[b.rid].plate}, ${b.pk.n} to ${b.dr.n}.` : ''} Police 112.`, enc = encodeURIComponent(text);
  db.sos.push({ t: Date.now(), p: u.p, ll, bid: b && b.id }); db.sos = db.sos.slice(-200); save();
  return { wa: 'https://wa.me/?text=' + enc, contacts: u.ct.map(c => ({ phone: c, link: `https://wa.me/91${c}?text=${enc}` })), police: 'tel:112', traffic: 'tel:103', ll };
}));
if (!PROD) {
  app.post('/api/dev/incident', wrap(async q => { await traffic.setIncident(!!q.body.on); io.emit('traffic', traffic.get()); return { ok: true }; }));
  app.post('/api/dev/rush', wrap(q => { const ll = okLL(q.body.ll) ? q.body.ll : [12.9352, 77.6245]; for (let i = 0; i < 9; i++) db.searches.push({ u: 'dev' + i, ll, t: Date.now() }); save(); return { ok: true }; }));
}

// ---------- realtime
app.post('/api/chat', wrap(q => {
  const u = U(q); rl(q, 'chat', 40, 6e4); const m = q.body, b = db.bookings[m.bid], r = b && db.rides[b.rid], t = String(m.text || '').trim().slice(0, 300);
  if (!b || !t || ![b.p, r.h].includes(u.p) || !['accepted', 'ongoing'].includes(b.st)) throw E('Chat is available during an active ride.');
  const msg = { w: u.p === b.p ? 'p' : 'h', t, at: Date.now() }; b.chat.push(msg); b.chat = b.chat.slice(-50); save(); io.to('u:' + b.p).to('u:' + r.h).emit('chat', { bid: b.id, ...msg });
  if (r.sim && msg.w === 'p') setTimeout(() => { const x = { w: 'h', t: `Got it. Reaching ${b.pk.n} soon.`, at: Date.now() }; b.chat.push(x); io.to('u:' + b.p).emit('chat', { bid: b.id, ...x }); }, 1400);
  return { ok: true };
}));
app.post('/api/driver/loc', wrap(q => {
  const u = U(q); rl(q, 'loc', 120, 6e4); const m = q.body; if (!okLL(m.ll)) throw E('Bad location.');
  for (const b of bks()) { const r = db.rides[b.rid]; if (!r || r.h !== u.p || r.sim || !['accepted', 'ongoing'].includes(b.st)) continue; b.gps = Date.now(); b.pos = m.ll; b.eta = Math.ceil(geo.roadKm(m.ll, b.st === 'ongoing' ? b.dr.ll : b.pk.ll) / 28 * 60);
    io.to('u:' + b.p).emit('loc', { bid: b.id, pos: b.pos, tp: b.tp, ap: b.ap, eta: b.eta, st: b.st }); if (b.st === 'ongoing' && geo.hav(m.ll, b.dr.ll) < .25) finish(b); }
  return { ok: true };
}));
const PATHS = new Map(), pathOf = b => { let P = PATHS.get(b.id); if (!P) { P = geo.prep(geo.decode(b.poly)); PATHS.set(b.id, P); } return P; };
setInterval(() => {
  const now = Date.now();
  for (const b of bks()) {
    if (!ACTIVE.includes(b.st)) continue; const r = db.rides[b.rid]; if (!r || r.st === 'cancelled') { b.st = 'cancelled'; continue; }
    if (b.st === 'requested') { if (r.sim && now - b.t > 2500) accept(b, r); else if (!r.sim && now - b.t > 18e4) { b.st = 'rejected'; b.log = [`${r.hn} didn’t respond in time. Try another ride.`]; notify([b.p, r.h]); } continue; }
    const live = b.gps && now - b.gps < 8000;
    if (b.st === 'accepted' && r.sim) { b.ap = Math.min(1, b.ap + SPEED / (b.etaTotal * 60)); b.pos = [b.start[0] + (b.pk.ll[0] - b.start[0]) * b.ap, b.start[1] + (b.pk.ll[1] - b.start[1]) * b.ap]; b.eta = Math.max(1, Math.ceil(b.etaTotal * (1 - b.ap)));
      if (b.ap >= 1) { b.st = 'ongoing'; b.pos = b.pk.ll; r.st = 'active'; b.log.push('Driver arrived. PIN verified. Trip started.'); save(); notify([b.p, r.h]); } }
    else if (b.st === 'ongoing' && !live) { const slow = 1 / (1 + traffic.worst() / 90); b.tp = Math.min(1, b.tp + SPEED * slow / (b.tripMin * 60)); b.pos = geo.along(pathOf(b), b.tp); b.eta = Math.max(0, Math.ceil(b.tripMin * (1 - b.tp))); if (b.tp >= 1) { finish(b); continue; } }
    if (b.pos) io.to('u:' + b.p).to('u:' + r.h).emit('loc', { bid: b.id, pos: b.pos, tp: b.tp, ap: b.ap, eta: b.eta, st: b.st });
  }
}, 1000);
setInterval(() => { const now = Date.now(); for (const [k, o] of Object.entries(db.otps)) if (o.exp < now) delete db.otps[k]; for (const [k, r] of Object.entries(db.rides)) if (now - r.t > 36e5 * (r.sim ? 1 : 12) && !bks().some(b => b.rid === k && ACTIVE.includes(b.st))) delete db.rides[k]; save(); }, 6e4);
setInterval(() => traffic.refresh().then(t => io.emit('traffic', t)).catch(() => {}), 2e4);
traffic.refresh().finally(() => server.listen(PORT, () => console.log(`Poolup live on http://localhost:${PORT}  (maps: ${process.env.GOOGLE_SERVER_KEY ? 'Google' : 'built-in gazetteer'}, sim speed x${SPEED})`)));
