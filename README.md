# Daily Value

A Cronometer-style nutrition, fasting and biometrics tracker that installs on an Android phone as a
progressive web app (PWA). It works offline, and everything you log stays on the phone.

## Features

- **Diary**: log foods into four meals (names are editable). It shows energy eaten against your target,
  protein, carbs and fat progress, and the calorie split. Exercise, biometrics, notes and a one-tap glass
  of water go in the same day view. You can copy a meal to another day.
- **Full nutrient label** for every day, and for every food before you add it: over 50 nutrients, covering
  vitamins, minerals, fatty acids and essential amino acids. Each shows a % of target, with clear marks
  for "target reached" and "over the upper limit".
- **Food database**: about 13,000 USDA foods built in (SR Legacy plus FNDDS "as eaten" foods), so search
  works offline. Packaged foods come from Open Food Facts, searched online or scanned by barcode with
  the camera.
- **Your own foods and recipes**: enter foods from a Nutrition Facts label, or build recipes from
  ingredients and log them by the serving.
- **Intermittent fasting**: a live timer with a goal track and rough stage markers (fat burning, ketosis
  and so on). You can start a fast now or backdate it, and see history, streaks, averages and a 14-day
  chart. If you log food during a fast, the app asks whether to end the fast. It can notify you when you
  reach your goal.
- **Biometrics**: weight, body fat, waist, blood pressure, resting heart rate, blood glucose
  (mg/dL or mmol/L), blood ketones and sleep.
- **Trends**: energy, average macros, weight with a 7-day average, any nutrient, and any biometric over
  7, 30 or 90 days or a year. There's also a daily-average nutrient report.
- **Targets**: energy comes from the Mifflin–St Jeor equation, your activity level and your goal
  (lose, maintain or gain). Micronutrient targets follow the US/Canada Dietary Reference Intakes for your
  age and sex. Macro presets include balanced, high protein, low carb and keto, and you can track net
  carbs. Every target can be overridden.
- **Data**: JSON backup and restore, and CSV export of the diary. Light and dark themes. Metric or
  imperial units.

## Put it on your phone

The app is a static website, but a phone can only install it from an **HTTPS** address.

### Option A: GitHub Pages (free, recommended)

1. Create a GitHub repository and push this folder to its `main` branch.
2. In the repository, go to **Settings → Pages → Build and deployment** and set the source to **GitHub Actions**.
3. The included workflow (`.github/workflows/pages.yml`) publishes the `app/` folder on every push.
   Your URL will be `https://<your-user>.github.io/<repo-name>/`.
4. On your phone, open that URL in **Chrome**. Then use **⋮ → Add to Home screen → Install**.

The code is public on GitHub Pages, but your diary is not: it lives only in the phone's browser storage.

### Option B: any static host

Upload the contents of `app/` to any HTTPS static host (for example Netlify, Cloudflare Pages or your
own server). No build step is needed.

### Updating

After changing files in `app/`, run `python tools/stamp_sw.py` (the GitHub workflow does this for
you). The installed app shows **"A new version is ready. Reload"** the next time it starts.

## Run it on your computer

```bash
cd app
python -m http.server 8000
# open http://localhost:8000
```

`localhost` counts as secure, so offline mode and installation work there too.

## Project layout

```
app/                      the whole app (this folder is what gets deployed)
  index.html, sw.js, manifest.webmanifest
  css/app.css
  js/main.js              routing, tab bar, startup, update + notification wiring
  js/db.js                IndexedDB storage, backup/restore
  js/store.js             profile/targets context and data hooks
  js/nutrients.js         nutrient definitions and math
  js/profile.js           BMR/energy plan, DRI targets, biometric units
  js/foods.js             USDA search, Open Food Facts, recipes
  js/charts.js            SVG charts
  js/ui.js                sheets, dialogs, toasts, form controls, icons
  js/views/*.js           diary, add food, fasting, trends, biometrics, my foods, more/settings
  js/vendor/preact-htm.js Preact + htm (no build step needed)
  data/foods.json         generated food database
tools/
  build_food_db.py        downloads USDA FoodData Central and builds data/foods.json
  stamp_sw.py             refreshes the service worker's cache list and version
  make_icons.py           draws the app icons (needs Pillow)
```

To rebuild the food database (it downloads about 10 MB from USDA the first time):

```bash
python tools/build_food_db.py
```

## Limits worth knowing

- **Data lives on one device.** Clearing Chrome's site data or uninstalling the app erases it. Use
  **More → Settings and backup → Download backup** regularly.
- **Fasting notifications** fire while the app is open or still running in the background. Android may
  suspend a web app that has been closed for a while; the timer itself is always right when you reopen it.
- **Barcode scanning** uses Chrome's built-in barcode detector. Where that isn't available, you can type
  the number instead.
- **Open Food Facts** entries are crowd-sourced and often list only the label nutrients.
- Numbers are estimates, not medical advice.

## Credits

- Food data: USDA FoodData Central (public domain); Open Food Facts (Open Database License).
- Typeface: Archivo by Omnibus-Type (SIL Open Font License).
- UI library: Preact and htm (MIT).
