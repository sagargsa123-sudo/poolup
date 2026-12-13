# Get the APK (3 steps)

1. **Host the server** (the app is a shell around it). Push this folder to a GitHub repo, then on render.com choose
   New > Blueprint > pick the repo. Add GOOGLE_SERVER_KEY / GOOGLE_BROWSER_KEY in the dashboard. You get a URL like
   https://poolup.onrender.com. (Free plans reset data/db.json on restart; use a paid disk or Postgres for real use.)
2. **Make sure `public/` (index.html etc.) is in the repo.** It was missing from the zip you sent.
3. **GitHub > Actions > "Build Android APK" > Run workflow**, paste your server URL. In ~5 minutes download
   `poolup-apk` > `app-debug.apk` and install it on your phone (allow "install unknown apps").

Or locally with Android Studio: open `android/`, set SERVER_URL in gradle.properties, Build > Build APK.
