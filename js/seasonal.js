/* ==========================================================
   SKYPANEL SEASONAL LAYOUT

   Fills the Seasonal layout from the same weather data the
   Classic layout uses (see js/weather.js). The season (and its
   colors, background, "seasonal conditions" card and message)
   follows the month at the location:
     Dec–Feb winter · Mar–May spring · Jun–Aug summer · Sep–Nov fall
   For testing, ?season=summer (etc.) in the address overrides it.

   Uses weatherDescription() from app.js for the icons, so the
   icons match the Classic layout exactly.
   ========================================================== */

(function () {
"use strict";

const $ = (id) => document.getElementById(id);

const SEASONS = {
    winter: {
        name: "Winter",
        icon: "❄️",
        message: "Calm days. Clearer tomorrows."
    },
    spring: {
        name: "Spring",
        icon: "🌱",
        message: "Spring brings longer days and new beginnings."
    },
    summer: {
        name: "Summer",
        icon: "☀️",
        message: "Longer days. Warmer weather. Summer is in full swing."
    },
    fall: {
        name: "Fall",
        icon: "🍂",
        message: "Crisp air. Colorful days. Brighter tomorrows."
    }
};

function seasonForMonth(month) {     // month 1-12
    if (month === 12 || month <= 2) return "winter";
    if (month <= 5) return "spring";
    if (month <= 8) return "summer";
    return "fall";
}

function currentSeason() {
    const wanted = new URLSearchParams(location.search).get("season");
    if (SEASONS[wanted]) return wanted;
    return seasonForMonth(new Date().getMonth() + 1);
}

// ----------------------------------------------------------
// Small helpers
// ----------------------------------------------------------

function deg(n) {
    return (n === null || n === undefined) ? "--°" : n + "°";
}

function pct(n) {
    return (n === null || n === undefined) ? "--" : n + "%";
}

function icon(code, isDay) {
    return weatherDescription(code, isDay).split(" ")[0];
}

function words(code, isDay) {
    const text = weatherDescription(code, isDay);
    return text.slice(text.indexOf(" ") + 1);
}

function uvLevel(uv) {
    if (uv === null || uv === undefined) return { text: "--", color: "" };
    if (uv <= 2) return { text: "Low", color: "#5fd38d" };
    if (uv <= 5) return { text: "Moderate", color: "#f5c542" };
    if (uv <= 7) return { text: "High", color: "#f59a3c" };
    if (uv <= 10) return { text: "Very High", color: "#ef5b4c" };
    return { text: "Extreme", color: "#b56cf0" };
}

function daylightText(minutes) {
    if (!minutes && minutes !== 0) return "--";
    return Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}

function frostRisk(low) {
    if (low === null || low === undefined) return { text: "--", level: 0 };
    if (low <= 32) return { text: "Likely", level: 0.9 };
    if (low <= 36) return { text: "Possible", level: 0.55 };
    return { text: "Low", level: 0.15 };
}

// First day in the 7-day forecast with snow, e.g. "Thu".
function nextSnowDay(daily) {
    const snowCodes = [71, 73, 75, 77, 85, 86];
    const day = daily.find(d => snowCodes.indexOf(d.code) !== -1);
    return day ? day.time : "None this week";
}

// ----------------------------------------------------------
// "Seasonal conditions": what each season highlights.
// Only free, reliable data (NWS, EPA). Allergy and air
// quality have their own "Coming soon" card.
// ----------------------------------------------------------

function seasonalStat(season, data, uv) {

    const c = data.current;
    const t = data.today;
    const tonightLow = data.daily[0] ? data.daily[0].low : null;
    const uvInfo = uvLevel(uv);

    if (season === "summer") {
        const feels = c.feelsLike !== null ? c.feelsLike : c.temp;
        return {
            // Heat index only means something at 80°F and up.
            label: c.temp !== null && c.temp >= 80 ? "Heat Index" : "Feels Like",
            value: deg(feels),
            level: Math.min(Math.max((feels - 70) / 40, 0.05), 1),
            rows: [
                ["UV Index", uv !== null ? uv + " · " + uvInfo.text : "--"],
                ["Rain Chance", pct(t.pop)],
                ["Humidity", pct(c.humidity)],
                ["Sunset", data.sunset]
            ]
        };
    }

    if (season === "winter") {
        const feels = c.feelsLike !== null ? c.feelsLike : c.temp;
        return {
            // Wind chill only applies at 50°F or below with some wind.
            label: c.temp !== null && c.temp <= 50 && c.wind > 3 ? "Wind Chill" : "Feels Like",
            value: deg(feels),
            level: Math.min(Math.max((40 - feels) / 50, 0.05), 1),
            rows: [
                ["Tonight's Low", deg(tonightLow)],
                ["Next Snow", nextSnowDay(data.daily)],
                ["Wind", (c.wind !== null ? c.wind + " mph " : "--") + (c.windDir || "")],
                ["Daylight", daylightText(data.daylightMinutes)]
            ]
        };
    }

    if (season === "spring") {
        const frost = frostRisk(tonightLow);
        return {
            label: "Rain Chance",
            value: pct(t.pop),
            level: Math.min(Math.max((t.pop || 0) / 100, 0.05), 1),
            rows: [
                ["UV Index", uv !== null ? uv + " · " + uvInfo.text : "--"],
                ["Frost Tonight", frost.text],
                ["Tonight's Low", deg(tonightLow)],
                ["Daylight", daylightText(data.daylightMinutes)]
            ]
        };
    }

    // Fall
    const frost = frostRisk(tonightLow);
    return {
        label: "Frost Risk Tonight",
        value: frost.text,
        level: frost.level,
        rows: [
            ["Tonight's Low", deg(tonightLow)],
            ["Rain Chance", pct(t.pop)],
            ["Wind", (c.wind !== null ? c.wind + " mph " : "--") + (c.windDir || "")],
            ["Daylight", daylightText(data.daylightMinutes)]
        ]
    };
}

// ----------------------------------------------------------
// Allergy card: a link + QR code to the local forecast at
// Pollen.com (a plain link to their public page).
// ----------------------------------------------------------

const isEcho = navigator.userAgent.toLowerCase().indexOf("silk") !== -1;
let allergyFor = null;          // "lat,lon" the card was last built for
const zipCache = {};            // "lat,lon" -> ZIP

// Saved ZIP, or the nearest ZIP for "current location" users
// (BigDataCloud, the same free lookup used for location names).
async function zipFor(place) {

    if (place && /^\d{5}$/.test(place.zip || "")) return place.zip;
    if (!place || place.latitude === null || place.latitude === undefined) return null;

    const key = Number(place.latitude).toFixed(3) + "," + Number(place.longitude).toFixed(3);
    if (zipCache[key] !== undefined) return zipCache[key];

    try {
        const response = await fetch(
            "https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en" +
            "&latitude=" + place.latitude + "&longitude=" + place.longitude
        );
        const data = await response.json();
        const zip = /^\d{5}$/.test(data.postcode || "") ? data.postcode : null;
        zipCache[key] = zip;
        return zip;
    } catch (e) {
        return null;
    }
}

async function updateAllergy(place) {

    const key = place ? place.latitude + "," + place.longitude : "none";
    if (key === allergyFor) return;           // already built for this place

    const zip = await zipFor(place);
    const url = zip
        ? "https://www.pollen.com/forecast/current/pollen/" + zip
        : "https://www.pollen.com/";

    const card = $("s-allergy");
    $("s-allergy-zip").textContent = zip ? "ZIP " + zip : "";

    // On the Echo, opening a link would leave SkyPanel, so it's
    // scan-only there. Tablets and computers can also tap.
    if (isEcho) {
        card.removeAttribute("href");
        $("s-allergy-scan").textContent = "Scan for today's pollen";
    } else {
        card.href = url;
        $("s-allergy-scan").textContent = "Scan or tap for today's pollen";
    }

    // QR code, drawn on the device (js/vendor/qrcode.js).
    try {
        // Low error correction = fewer, bigger squares (easier to scan on a
        // small screen); this is a clean on-screen code, not a printed one.
        const qr = window.qrcode(0, "L");
        qr.addData(url);
        qr.make();
        $("s-qr").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
    } catch (e) {
        $("s-qr").textContent = "";
    }

    allergyFor = key;
}

// ----------------------------------------------------------
// Drawing
// ----------------------------------------------------------

let lastSeason = null;

function applySeason() {
    const season = currentSeason();
    if (season === lastSeason) return season;

    const root = $("seasonal");
    Object.keys(SEASONS).forEach(s => root.classList.remove("season-" + s));
    root.classList.add("season-" + season);

    $("s-season-icon").textContent = SEASONS[season].icon;
    $("s-season-name").textContent = SEASONS[season].name.toUpperCase();
    $("s-message").textContent = SEASONS[season].message;

    lastSeason = season;
    return season;
}

function fillRow(containerId, items, makeItem) {
    const box = $(containerId);
    box.replaceChildren();
    items.forEach(item => box.appendChild(makeItem(item)));
}

function forecastCell(top, emoji, main, bottom, bottomClass) {
    const cell = document.createElement("div");
    cell.className = "s-cell";
    [["s-cell-top", top], ["s-cell-icon", emoji], ["s-cell-main", main],
     ["s-cell-bottom " + (bottomClass || ""), bottom]].forEach(pair => {
        const el = document.createElement("div");
        el.className = pair[0];
        el.textContent = pair[1];
        cell.appendChild(el);
    });
    return cell;
}

function update(data, uv, locationName, place) {

    const season = applySeason();

    updateAllergy(place);
    const c = data.current;

    // Right now
    $("s-location").textContent = locationName || "";
    $("s-now-icon").textContent = icon(c.code, c.isDay);
    $("s-now-temp").textContent = deg(c.temp);
    $("s-now-cond").textContent =
        c.label && c.label.length <= 18 ? c.label : words(c.code, c.isDay);
    $("s-now-feels").textContent = "Feels like " + deg(c.feelsLike);
    $("s-high").textContent = deg(data.today.high);
    $("s-low").textContent = deg(data.today.low);

    // Seasonal conditions
    const stat = seasonalStat(season, data, uv);
    $("s-stat-label").textContent = stat.label;
    $("s-stat-value").textContent = stat.value;
    $("s-stat-bar").style.width = Math.round(stat.level * 100) + "%";
    fillRow("s-stat-rows", stat.rows, row => {
        const el = document.createElement("div");
        el.className = "s-stat-row";
        const a = document.createElement("span");
        const b = document.createElement("span");
        a.textContent = row[0];
        b.textContent = row[1];
        el.append(a, b);
        return el;
    });

    // Details
    const uvInfo = uvLevel(uv);
    $("s-humidity").textContent = pct(c.humidity);
    $("s-wind").textContent =
        (c.wind !== null ? c.wind + " mph" : "--") + (c.windDir ? " " + c.windDir : "");
    $("s-rain").textContent = pct(data.today.pop);
    $("s-uv").textContent = uv !== null ? uv : "--";
    $("s-uv").style.color = uvInfo.color;
    $("s-uv-text").textContent = uvInfo.text;
    $("s-sunrise").textContent = data.sunrise;
    $("s-sunset").textContent = data.sunset;

    // Next 7 hours
    fillRow("s-hours", data.hourly, h =>
        forecastCell(h.time, icon(h.code, h.isDay), deg(h.temp), pct(h.pop), "s-pop")
    );

    // 7 days
    fillRow("s-days", data.daily, d =>
        forecastCell(d.time, icon(d.code, d.isDay === 0 ? 0 : undefined),
                     deg(d.high), d.low !== null ? d.low + "°" : "–", "s-low")
    );
}

// Clock and date (called every second by app.js).
function tick() {
    const now = new Date();
    const time = now.toLocaleTimeString([], {
        hour: "numeric", minute: "2-digit", hour12: true
    }).split(" ");
    $("s-clock-time").textContent = time[0];
    $("s-clock-ampm").textContent = time[1] || "";
    $("s-date").textContent = now.toLocaleDateString([], {
        weekday: "long", month: "long", day: "numeric", year: "numeric"
    });
    // A new season can start while the screen is running.
    if (now.getSeconds() === 0) applySeason();
}

window.SkySeasonal = {
    update: update,
    tick: tick,
    applySeason: applySeason,
    seasonForMonth: seasonForMonth
};

})();
