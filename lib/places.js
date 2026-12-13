const fs = require('fs'), path = require('path'), { hav, memo } = require('./geo');
const PL = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'places.json'), 'utf8'));
const KEY = () => process.env.GOOGLE_SERVER_KEY;
const BOX = { rectangle: { low: { latitude: 12.75, longitude: 77.38 }, high: { latitude: 13.25, longitude: 77.85 } } };
const T = ms => AbortSignal.timeout(ms), err = (m, c) => Object.assign(new Error(m), { code: c });
function local(q) {
  const s = q.toLowerCase().trim(), words = s.split(/\s+/);
  return PL.map((p, i) => { const n = p.n.toLowerCase(); return { p, i, sc: n.startsWith(s) ? 3 : n.includes(s) ? 2 : words.every(w => n.includes(w)) ? 1 : 0 }; })
    .filter(x => x.sc).sort((a, b) => b.sc - a.sc).slice(0, 6).map(x => ({ id: 'L:' + x.i, main: x.p.n, sec: 'Bengaluru', src: 'local' }));
}
async function autocomplete(q, sid) {
  q = String(q || '').trim().slice(0, 100); if (q.length < 2) return [];
  return memo('ac:' + q.toLowerCase(), 6e5, async () => {
    const loc = local(q); if (!KEY()) return loc;
    try {
      const r = await fetch('https://places.googleapis.com/v1/places:autocomplete', { method: 'POST', signal: T(3500), headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': KEY() },
        body: JSON.stringify({ input: q, sessionToken: sid || undefined, includedRegionCodes: ['in'], locationRestriction: BOX, languageCode: 'en' }) });
      if (!r.ok) throw new Error('places ' + r.status);
      const j = await r.json(), out = (j.suggestions || []).filter(s => s.placePrediction).slice(0, 6).map(s => { const p = s.placePrediction, f = p.structuredFormat || {}; return { id: p.placeId, main: (f.mainText && f.mainText.text) || p.text.text, sec: ((f.secondaryText && f.secondaryText.text) || '').replace(/, India$/, ''), src: 'google' }; });
      const seen = new Set(out.map(o => o.main.toLowerCase())); for (const l of loc) if (out.length < 5 && !seen.has(l.main.toLowerCase())) out.push(l);
      return out;
    } catch (e) { return loc; }
  });
}
async function details(id, sid) {
  if (String(id).startsWith('L:')) { const p = PL[+id.slice(2)]; if (!p) throw err('Unknown place', 404); return { n: p.n, addr: 'Bengaluru', ll: p.ll }; }
  if (!KEY()) throw err('Place lookup needs GOOGLE_SERVER_KEY', 400);
  const r = await fetch('https://places.googleapis.com/v1/places/' + encodeURIComponent(id) + (sid ? '?sessionToken=' + encodeURIComponent(sid) : ''), { signal: T(4000), headers: { 'X-Goog-Api-Key': KEY(), 'X-Goog-FieldMask': 'id,displayName,formattedAddress,location' } });
  if (!r.ok) throw err('Could not load that place', 502);
  const j = await r.json(); return { n: j.displayName ? j.displayName.text : j.formattedAddress, addr: j.formattedAddress, ll: [j.location.latitude, j.location.longitude] };
}
async function reverse(lat, lng) {
  const near = () => { let b = PL[0], d = 1e9; for (const p of PL) { const x = hav(p.ll, [lat, lng]); if (x < d) { d = x; b = p; } } return { n: 'Pinned near ' + b.n, addr: 'Bengaluru', ll: [lat, lng] }; };
  if (!KEY()) return near();
  try { const r = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${KEY()}`, { signal: T(3500) }); const j = await r.json(), a = j.results && j.results[0]; if (a) return { n: a.formatted_address.split(',').slice(0, 2).join(','), addr: a.formatted_address, ll: [lat, lng] }; } catch (e) {}
  return near();
}
module.exports = { autocomplete, details, reverse, PL };
