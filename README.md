# Poolup Live

Real-time carpooling and ride booking for Bengaluru. Node.js backend (built-in `http` plus server-sent events, zero dependencies), Uber-style web client.

## Run (no install needed)
Requires Node.js 18 or newer (https://nodejs.org). There are no npm packages to install.
```
cp .env.example .env     # optional: add Google keys
node server.js           # or: npm start      → http://localhost:3000
node test/smoke.js       # optional: starts its own server on port 3099 and runs 20 end-to-end checks
```
Without keys it still runs: places come from a built-in list of 114 Bengaluru areas (plus pin-on-map for any lane), the map uses OpenStreetMap (needs internet), and traffic comes from a time-of-day model. Open the page in two browser windows and sign in as different users to try rider and host together.

## Turn on Google Maps (smooth autocomplete, real roads, live traffic)
1. Google Cloud → create a project and enable billing, then enable: **Maps JavaScript API**, **Places API (New)**, **Routes API**, **Geocoding API**.
2. Create two keys in `.env`:
   - `GOOGLE_SERVER_KEY`: used only by the Node server for Places, Routes and Geocoding. Restrict it to your server IP.
   - `GOOGLE_BROWSER_KEY`: used by the page for the map. Restrict it to your site's HTTP referrer and to Maps JavaScript API.
3. Restart. Search results, route polylines, trip durations and the surge-pricing delay now come from Google. Set a budget alert on the project.

## How it works
- `server.js`: REST API, a live event stream per user (`/api/stream`), 1-second engine that moves vehicles, sends live `loc` events, auto-accepts simulated drivers, expires unanswered requests and settles trips.
- `lib/places.js`: Places (New) autocomplete with session tokens, 10-minute cache, local fallback. `lib/routing.js`: Routes API with traffic-aware durations, encoded polylines, fallback estimate. `lib/traffic.js`: corridor health. `lib/pricing.js`: fare = (fuel × km + delay rate × delay minutes) × surge, surge capped at 1.8×. `lib/store.js`: atomic JSON persistence in `data/db.json`.
- Auth: SMS one-time codes (set `SMS_WEBHOOK` to a Twilio/MSG91 bridge; without it, development mode shows the code on screen), HMAC-signed 30-day tokens, per-IP rate limits, input validation.
- Drivers: published rides from real users are matched first. If none fit, a simulated driver is dispatched so the app is always usable. Real hosts can share live GPS from the Drive tab.
- Limits: single server instance, file-based storage (swap `lib/store.js` for Postgres to scale), no real payment gateway.
