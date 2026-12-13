const { speedNow } = require('./geo'), { route } = require('./routing');
const COR = [{ n: 'Silk Board → Electronic City', a: [12.9177, 77.6233], b: [12.8452, 77.6602], km: 18 }, { n: 'ORR: Marathahalli → Hebbal', a: [12.9591, 77.6974], b: [13.0358, 77.597], km: 22 },
  { n: 'Old Airport Rd: Indiranagar → Whitefield', a: [12.9784, 77.6408], b: [12.9698, 77.75], km: 16 }, { n: 'Ballari Rd: Hebbal → Manyata', a: [13.0358, 77.597], b: [13.0475, 77.62], km: 7 }];
let state = [], incident = null, lastReal = 0;
async function refresh() {
  const real = !!process.env.GOOGLE_SERVER_KEY && Date.now() - lastReal > 18e4; if (real) lastReal = Date.now();
  const prev = Object.fromEntries(state.map(s => [s.n, s]));
  state = await Promise.all(COR.map(async c => {
    let d, sp, live = false;
    if (real) { try { const r = await route(c.a, c.b); d = r.dt - r.dur; sp = c.km / r.dt * 60; live = r.live; } catch (e) {} }
    if (d === undefined && prev[c.n] && prev[c.n].live && !real) { d = prev[c.n].base; sp = prev[c.n].s; live = true; }
    if (d === undefined) { sp = Math.max(8, speedNow() * (.9 + Math.random() * .2)); d = c.km / sp * 60 - c.km / 40 * 60; }
    const base = d; if (incident && incident.c === c.n) d += incident.x;
    d = Math.max(0, Math.round(d));
    return { ...c, d, base, s: Math.round(sp), m: Math.min(2.5, +(1 + d / 30).toFixed(2)), live };
  }));
  return state;
}
module.exports = { refresh, get: () => state, worst: () => state.reduce((a, b) => Math.max(a, b.d), 0), setIncident: (on, x = 40) => { incident = on ? { c: COR[0].n, x } : null; return refresh(); } };
