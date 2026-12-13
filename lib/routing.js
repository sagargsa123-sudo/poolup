const { roadKm, curve, encode, speedNow, memo } = require('./geo');
const KEY = () => process.env.GOOGLE_SERVER_KEY;
let failUntil = 0;
async function route(a, b) {
  return memo('rt:' + [...a, ...b].map(x => x.toFixed(3)).join(), 12e4, async () => {
    if (KEY() && Date.now() > failUntil) {
      try {
        const ll = p => ({ location: { latLng: { latitude: p[0], longitude: p[1] } } });
        const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', { method: 'POST', signal: AbortSignal.timeout(5000),
          headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': KEY(), 'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters,routes.polyline.encodedPolyline' },
          body: JSON.stringify({ origin: ll(a), destination: ll(b), travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE', polylineQuality: 'OVERVIEW' }) });
        if (!r.ok) throw new Error('routes ' + r.status);
        const x = (await r.json()).routes[0], s = v => parseInt(v, 10) / 60;
        return { km: x.distanceMeters / 1000, dur: s(x.staticDuration), dt: s(x.duration), poly: x.polyline.encodedPolyline, live: true };
      } catch (e) { failUntil = Date.now() + 6e4; }
    }
    const km = roadKm(a, b);
    return { km, dur: km / 40 * 60, dt: km / Math.max(8, speedNow()) * 60, poly: encode(curve(a, b)), live: false };
  });
}
module.exports = { route };
