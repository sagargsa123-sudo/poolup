const R = Math.PI / 180;
const hav = (a, b) => { const x = Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
const roadKm = (a, b) => hav(a, b) * 1.3;
function decode(str) {
  let i = 0, lat = 0, lng = 0; const out = [];
  while (i < str.length) {
    for (let k = 0; k < 2; k++) { let s = 0, r = 0, b; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32); const d = r & 1 ? ~(r >> 1) : r >> 1; if (k) lng += d; else lat += d; }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}
function encode(path) {
  let pl = 0, pg = 0, o = ''; const e = v => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { o += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } o += String.fromCharCode(v + 63); };
  for (const [la, lg] of path) { const a = Math.round(la * 1e5), b = Math.round(lg * 1e5); e(a - pl); e(b - pg); pl = a; pg = b; }
  return o;
}
function curve(a, b, n = 28) { const mx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * .08, my = (a[1] + b[1]) / 2 + (b[0] - a[0]) * .08, o = []; for (let i = 0; i <= n; i++) { const t = i / n; o.push([(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * mx + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * my + t * t * b[1]]); } return o; }
function prep(path) { const c = [0]; for (let i = 1; i < path.length; i++) c.push(c[i - 1] + hav(path[i - 1], path[i])); return { path, c, len: c[c.length - 1] || 1e-6 }; }
function along(P, f) { const t = Math.min(1, Math.max(0, f)) * P.len; let i = 1; while (i < P.c.length - 1 && P.c[i] < t) i++; const a = P.path[i - 1], b = P.path[i], u = (t - P.c[i - 1]) / ((P.c[i] - P.c[i - 1]) || 1e-9); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; }
const MX = [[8.5, 11.5, 14], [17, 21, 13], [11.5, 17, 24], [21, 24, 34], [0, 8.5, 38]];
function speedNow() { const t = new Date(Date.now() + 19800000), h = t.getUTCHours() + t.getUTCMinutes() / 60; return (MX.find(m => h >= m[0] && h < m[1]) || MX[4])[2]; }
const cache = new Map();
async function memo(k, ttl, fn) { const c = cache.get(k); if (c && c.t > Date.now()) return c.v; const v = await fn(); cache.set(k, { v, t: Date.now() + ttl }); if (cache.size > 3000) cache.delete(cache.keys().next().value); return v; }
module.exports = { hav, roadKm, decode, encode, curve, prep, along, speedNow, memo };
