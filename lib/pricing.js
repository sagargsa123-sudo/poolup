const surge = (d, s) => { const r = d / Math.max(s, 1); return r <= 1.5 ? 1 : Math.min(1.8, +(1 + (r - 1.5) * .4).toFixed(2)); };
// Fare = (fuel rate x km + delay rate x delay minutes) x surge. Surge applies to the whole fare.
function fare(km, dl, d, s, seats = 1) {
  const sg = surge(d, s), fu = +(4.5 * km).toFixed(2), tc = +(1.2 * dl).toFixed(2), sub = fu + tc, ps = Math.ceil(sub * sg - 1e-9);
  return { km: +km.toFixed(1), dl, sg, fu, tc, sb: +(ps - sub).toFixed(2), ps, f: ps * seats, gp: Math.floor(km * (dl > 15 ? 2 : 1)) * seats, d, s };
}
const privateFare = q => Math.round((50 + q.fu * 2 + q.tc * 1.5) * q.sg);
module.exports = { surge, fare, privateFare };
