# SkyPanel

An always-on weather dashboard that runs in the browser. It turns an Amazon Echo Show, an older tablet, or any spare screen into a dedicated weather display, with nothing to install.

Live at **[skypanel.net](https://skypanel.net)**.

Originally built as *Echo Dashboard* for the Echo Show 8.

## What it shows

- Large clock and date
- Current conditions (NOW card)
- Next 7 hours, alternating with the 7-day forecast
- Animated radar for the chosen location
- Wind, humidity, and sunrise

## Setup

Open the page, enter a ZIP code or tap **Use My Current Location**, and press **Continue**. The location is saved on the device. Change it any time from the ⚙️ Settings gear.

On an Echo Show, say *"Alexa, open Silk"*, go to skypanel.net, and tap the screen once to go fullscreen.

## Project layout

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `css/style.css` | Styling (dark frosted-glass design) |
| `js/config.js` | Default location (Corning, NY) |
| `js/app.js` | Settings, location, weather, radar, clock, fullscreen |
| `js/keep.js` + `js/media.mp3` | Keeps the Echo Show's Silk browser open (based on [Keep Silk Open](https://gitlab.com/DaGammla/keep-silk-open) by DaGammla, MIT) |
| `assets/skypanel-logo.png` | Logo |
| `CNAME` | Custom domain for GitHub Pages |

## Releasing a change

Every time a CSS or JS file changes, bump the `?v=` number on **all** the links in `index.html` and both "Version" labels. Devices then download the new files instead of using old saved copies.

## Data sources

- Weather: [National Weather Service](https://www.weather.gov/documentation/services-web-api) (default, US only) or [Open-Meteo](https://open-meteo.com) (non-commercial free tier), chosen in `js/config.js`
- Radar: [RainViewer](https://www.rainviewer.com)
- ZIP lookup: [Zippopotam.us](https://zippopotam.us)
- Approximate location: [BigDataCloud](https://www.bigdatacloud.com)

Created by ParkKnuckle.
