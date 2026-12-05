# SkyPanel

An always-on weather display that runs in the browser. It turns an old tablet, an Amazon Echo Show, or any spare screen into a dedicated weather station, with nothing to install.

*Making old screens useful again.*

Live at **[skypanel.net](https://skypanel.net)** · Setup guide at **[skypanel.net/setup](https://skypanel.net/setup)**

Originally built as *Echo Dashboard* for the Echo Show 8.

## Features

- Large clock, current conditions, next 7 hours and 7-day forecast
- Live NOAA radar (SkyPanel Radar, from the separate [Radar Lab](https://github.com/parknuckle/skypanel-radar-lab) build at radar.skypanel.net)
- **Severe weather alerts** from the National Weather Service, as a colored banner on every layout; tap for the full alert
- **Show Radar During Storms:** switches to the full-screen radar during tornado, severe thunderstorm, flood, winter storm and similar warnings, and back afterwards
- **Night mode:** a dim clock with the temperature between chosen hours; tap to see the dashboard for a minute
- **Keep screen on:** asks tablets to keep their screens on while SkyPanel shows
- **Home-screen app:** can be added to a tablet's home screen and opens full screen
- Allergy forecast link (QR code to Pollen.com) and UV index on the Seasonal layout

## Layouts

Choose in ⚙️ Settings → Layout:

- **Classic:** clock, hourly / 7-day strip, radar window, current conditions
- **Seasonal:** frosted panels over a seasonal photo (winter, spring, summer, fall), with a season-specific highlight (frost risk, rain chance, heat index, wind chill)
- **Radar:** full-screen radar with a small clock / temperature / location panel

## Testing addresses

These last 5 minutes and are removed from the address bar at once, so they never stick:

- `?alerts=test`: sample Tornado Warning and Winter Weather Advisory
- `?night=1`: preview night mode

Also: `?season=fall` (etc.) previews a season, `?radar=rainviewer` switches to the old radar, `?weather=open-meteo` switches the weather source.

## Project layout

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `css/style.css` | Styling |
| `js/config.js` | Defaults (Corning, NY), weather and radar sources |
| `js/app.js` | Settings, location, layouts, weather, radar, clock, fullscreen |
| `js/weather.js` | Weather (NWS, Open-Meteo) and EPA UV, one shared data format |
| `js/seasonal.js` | Seasonal layout |
| `js/alerts.js` | NWS weather alerts, banner, storm radar |
| `js/night.js` | Night mode |
| `js/wake.js` | Keep the screen on |
| `js/update.js` | Automatic updates: checks every 30 minutes and reloads quietly when a newer version is out |
| `js/keep.js` + `js/media.mp3` | Keeps the Echo Show's Silk browser open (based on [Keep Silk Open](https://gitlab.com/DaGammla/keep-silk-open) by DaGammla, MIT) |
| `js/vendor/qrcode.js` | QR codes (qrcode-generator, MIT) |
| `setup/index.html` | Setup guide (skypanel.net/setup) |
| `manifest.webmanifest`, `assets/icons/` | Home-screen app and icons |
| `assets/seasons/` | Seasonal background photos |
| `lab/` | Diagnostic pages (`lab/echo-check.html`) |
| `CNAME` | Custom domain for GitHub Pages |

## Releasing a change

Every time a CSS or JS file changes, bump the `?v=` number on **all** the links in `index.html` and both "Version" labels. Devices then download the new files instead of using old saved copies.

The "Version" label is also how screens that are already running find out about an update (`js/update.js`), so always raise it for a release.

## Data sources

All free for commercial use unless noted.

- Weather and alerts: [National Weather Service](https://www.weather.gov/documentation/services-web-api) (US only). Open-Meteo remains available but its free tier is non-commercial.
- Radar: NOAA MRMS through SkyPanel Radar; map by [OpenFreeMap](https://openfreemap.org) / OpenStreetMap
- UV index: [EPA Envirofacts](https://www.epa.gov/enviro/web-services)
- ZIP lookup: [Zippopotam.us](https://zippopotam.us)
- Approximate location: [BigDataCloud](https://www.bigdatacloud.com)
- Allergy forecast: link to [Pollen.com](https://www.pollen.com)

## Roadmap

**Next**
1. Test on old tablets (Fire, iPad, Android) and fix what turns up: older browsers, portrait screens, a fallback radar for devices that can't run the map.
2. **Pre-set setup link:** a family member enters a ZIP code and layout and gets a link (like `skypanel.net/?zip=14830`) or QR code; the tablet that opens it is set up with no typing. Useful before the paid version exists.
3. **"Share with family" button** in Settings: a QR code to set up another screen the same way.
4. Holiday themes (Christmas, Halloween, Fourth of July and more), swapped in by date.
5. Auto-rotate between layouts.
6. **Future radar:** after the last real radar frame, the loop continues a few hours into the NOAA HRRR model forecast (free, updated hourly, about 18 hours ahead), clearly labelled **FORECAST** so it isn't mistaken for real radar. Built and tested in Radar Lab first, then added to SkyPanel (a good SkyPanel Plus extra).

**Paid version (planned, built after tablet testing)**

- **Free trial:** everything free for 14–30 days on each device. No sign-up, no card.
- **After the trial, free forever:** Classic layout and weather alerts (alerts stay free for safety), with gentle reminders:
  - a small "SkyPanel Free" tag in a corner (tap for the unlock code)
  - a friendly unlock card about once an hour for ~15 seconds, closable
  - locked extras shown with a lock icon in Settings
- **SkyPanel Plus, one-time $4.99:** Seasonal, Radar layout, night mode, holiday themes, future radar and future extras.
- **One price, every room:** a purchase unlocks up to 5 screens in the home (kitchen, bedroom, Grandma's room). No per-device costs, so this is pure goodwill.
- **Gifts:**
  - *Buy as a gift:* the buyer pays on their phone and gets a gift code instead of unlocking their own device.
  - *Printable gift card:* QR code plus a short message ("Your new weather station. Scan me.") to tuck in a card or tape to the tablet.
  - *Pre-set gift link:* the giver enters the recipient's ZIP and layout, so the gift opens fully set up and already unlocked.
  - Pitch: *"Give an old tablet a new job. A $5 gift that shows Grandma's weather, radar and storm alerts all day, with nothing for her to set up."* Promote around the holidays, birthdays and Grandparents Day.
- **Unlock flow:** the device shows a QR code and short code; the buyer pays on their phone; the device unlocks itself. No license key typing on an Echo.
- **Behind the scenes:**
  - a small Cloudflare Worker (free plan) records purchases and unlocks devices
  - a payment company that handles sales tax (Paddle, Polar or Creem; Lemon Squeezy is shutting down)
  - the code moves to a private repo with Cloudflare hosting before charging
- **Needed from the owner:** Cloudflare account, payment company account, Terms / Privacy / Refund pages (drafted, then reviewed by someone qualified).

**Marketing (when ready):** short demo videos (YouTube Shorts, TikTok, Reels), Echo Show and Fire tablet Facebook groups, Reddit as the maker (follow each community's rules), tech writers who cover uses for old tablets, Product Hunt. Launch before spring storm season. Early users get SkyPanel Plus free for life. Needs first: tablet testing, a front page with screenshots, a demo video. Skip paid ads at first.

**Later ideas:** air quality (AirNow, needs a free key and the Worker), estimated allergy risk.

## License

All rights reserved; see [LICENSE](LICENSE). Third-party parts keep their own licenses, listed there.

Created by ParkKnuckle.
