// ==========================================================
//
// SkyPanel
// app.js
//
// Beautiful dashboards, made simple.
//
// Author: Shawn Boyle
//
// ==========================================================

// ==========================================================
// SETTINGS
// ==========================================================

let userSettings = {
    onboardingComplete: false,
    location: {
        latitude: null,
        longitude: null,
        name: "",
        zip: ""
    },
    units: {},
    radar: {},
    dashboard: {},
    theme: {},
    alerts: {},
    night: {},
    radar: {}
};

// Read a setting like "alerts.enabled", with a default for
// settings saved before it existed.
function setting(path, fallback) {
    const [group, key] = path.split(".");
    const value = userSettings[group] && userSettings[group][key];
    return value === undefined || value === null ? fallback : value;
}

function setSetting(path, value) {
    const [group, key] = path.split(".");
    userSettings[group] = userSettings[group] || {};
    userSettings[group][key] = value;
    saveSettings();
}

function loadSettings() {

    const saved = localStorage.getItem("skyPanelSettings");

    if (!saved) return;

    try {

        const parsed = JSON.parse(saved);

        userSettings = {
            ...userSettings,
            ...parsed,
            // Deep-merge location so old saved settings
            // without a zip property keep working.
            location: {
                ...userSettings.location,
                ...(parsed.location || {})
            }
        };

    }

    catch (err) {

        console.error("Unable to load settings.", err);

    }

}

function saveSettings() {

    localStorage.setItem(
        "skyPanelSettings",
        JSON.stringify(userSettings)
    );

}

// ==========================================================
// GLOBAL VARIABLES
// ==========================================================

let showingWeek = false;

// Live forecasts
let hourlyForecast = [];
let weeklyForecast = [];

// Staged location while the location screen is open.
// The active userSettings.location is untouched until
// the user presses Continue.
let pendingLocation = null;

// Whether the location overlay is open for first-time
// onboarding or Settings → Change Location.
let locationScreenMode = "onboarding";

// Increases with every location search. A slow answer from
// an older search is ignored so it can't overwrite a newer
// choice (for example, a ZIP typed while waiting).
let locationRequestId = 0;

// ==========================================================
// UTILITY FUNCTIONS
// ==========================================================

// isDay is optional: pass Open-Meteo's is_day (1 day, 0 night).
// Left out (e.g. the 7-day forecast), it works as before.
function weatherDescription(code, isDay) {

  // Night versions of the "sunny" conditions.
  if (isDay === 0) {

    const night = {
      0: "🌙 Clear",
      1: "🌙 Mostly Clear",
      2: "☁️ Partly Cloudy",
      51: "🌧 Light Drizzle",
      80: "🌧 Light Rain Showers"
    };

    if (night[code]) return night[code];

  }

  const weather = {
    0: "☀️ Clear",
    1: "🌤 Mostly Clear",
    2: "⛅ Partly Cloudy",
    3: "☁️ Cloudy",

    45: "🌫 Fog",
    48: "🌫 Freezing Fog",

    51: "🌦 Light Drizzle",
    53: "🌦 Drizzle",
    55: "🌧 Heavy Drizzle",

    56: "🌧 Light Freezing Drizzle",
    57: "🌧 Freezing Drizzle",

    61: "🌧 Light Rain",
    63: "🌧 Moderate Rain",
    65: "🌧 Heavy Rain",

    66: "🌧 Light Freezing Rain",
    67: "🌧 Freezing Rain",

    71: "❄️ Light Snow",
    73: "❄️ Moderate Snow",
    75: "❄️ Heavy Snow",
    77: "❄️ Snow Grains",

    80: "🌦 Light Rain Showers",
    81: "🌧 Rain Showers",
    82: "🌧 Heavy Rain Showers",

    85: "🌨 Light Snow Showers",
    86: "🌨 Heavy Snow Showers",

    95: "⛈ Thunderstorm",
    96: "⛈ Thunderstorm with Light Hail",
    99: "⛈ Thunderstorm with Heavy Hail"
};

    return weather[code] || "Unknown";
}

// ==========================================================
// CLOCK
// ==========================================================

function updateClock() {

    const now = new Date();

    const clock = now.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
        hour12: true
    });

    const [timePart, ampm] = clock.split(" ");

    const date = now.toLocaleDateString([], {
        weekday: "long",
        month: "long",
        day: "numeric"
    });

    document.getElementById("clock-time").textContent = timePart;
    document.getElementById("clock-ampm").textContent = ampm;

    let dateElement = document.getElementById("date");

    if (!dateElement) {

        dateElement = document.createElement("div");

        dateElement.id = "date";

        document.querySelector(".clock").appendChild(dateElement);

    }

    dateElement.textContent = date;

}

// ==========================================================
// LOCATION
// ==========================================================

function updateLocationDisplay() {

    updateRadarOverlayPlace();

    const locationElement =
        document.getElementById("location");

    if (!locationElement) return;

    if (userSettings.location.name) {

        locationElement.textContent =
            userSettings.location.name;

    }

}

function enableContinueButton() {

    const continueButton =
        document.getElementById("get-started-btn");

    if (continueButton) {
        continueButton.disabled = false;
    }

}

// BigDataCloud free client-side lookup.
// With coordinates: turns them into a town name.
// Without coordinates: estimates the location from the
// internet connection (used when the device can't say).
const PLACE_LOOKUP_URL =
    "https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en";

// Builds "Corning, NY" from a BigDataCloud answer.
function placeNameFrom(data) {

    const town = data.city || data.locality || "";

    // principalSubdivisionCode looks like "US-NY".
    const region =
        data.countryCode === "US" && data.principalSubdivisionCode
            ? data.principalSubdivisionCode.replace("US-", "")
            : data.countryCode || "";

    if (town && region) return `${town}, ${region}`;

    return town || region || "";

}

function geolocateUser() {

    const status = document.getElementById("location-status");

    if (!status) return;

    const requestId = ++locationRequestId;

    status.textContent = "Finding your location...";

    // No browser location support: go straight to the
    // internet-based estimate.
    if (!navigator.geolocation) {
        findApproximateLocation(status, requestId);
        return;
    }

    navigator.geolocation.getCurrentPosition(

        async function(position) {

            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;

            // Look up the town name. If that fails, the
            // coordinates still work for weather and radar.
            let name = "";

            try {

                const response = await fetch(
                    `${PLACE_LOOKUP_URL}&latitude=${latitude}&longitude=${longitude}`
                );

                if (response.ok) {
                    name = placeNameFrom(await response.json());
                }

            }

            catch (error) {

                console.error("Place name lookup failed:", error);

            }

            // A newer search started while we waited.
            if (requestId !== locationRequestId) return;

            // Stage the location. The active saved
            // location is not changed until Continue.
            pendingLocation = {
                latitude: latitude,
                longitude: longitude,
                name: name || "Current Location",
                // Geolocation is not ZIP-based; clear
                // any stale ZIP.
                zip: ""
            };

            status.textContent = `📍 ${pendingLocation.name}`;
            enableContinueButton();

        },

        function(error) {

            console.error(
                "Geolocation failed:",
                error
            );

            if (requestId !== locationRequestId) return;

            // Common on Echo Show: the device can't give a
            // location. Estimate it from the connection.
            findApproximateLocation(status, requestId);

        },

        {
            // Never wait forever.
            timeout: 10000,
            // A location from the last 10 minutes is fine.
            maximumAge: 10 * 60 * 1000
        }

    );

}

// Estimates the location from the internet connection.
// Accurate to roughly the nearest town, so the user is
// told it's approximate and can still enter a ZIP.
async function findApproximateLocation(status, requestId) {

    try {

        const response = await fetch(PLACE_LOOKUP_URL);

        if (!response.ok) {
            throw new Error("Approximate location request failed: " + response.status);
        }

        const data = await response.json();

        if (requestId !== locationRequestId) return;

        const latitude = Number(data.latitude);
        const longitude = Number(data.longitude);
        const name = placeNameFrom(data);

        if (!name || !isFinite(latitude) || !isFinite(longitude)) {
            throw new Error("Approximate location was incomplete.");
        }

        pendingLocation = {
            latitude: latitude,
            longitude: longitude,
            name: name,
            zip: ""
        };

        status.textContent =
            `📍 Near ${name}. Or enter your ZIP to be exact.`;

        enableContinueButton();

    }

    catch (error) {

        console.error("Approximate location failed:", error);

        if (requestId !== locationRequestId) return;

        status.textContent =
            "Unable to find your location. Please enter your ZIP code.";

    }

}

async function lookupZip() {

    const zipInput = document.getElementById("zip-input");
    const status = document.getElementById("location-status");

    if (!zipInput || !status) return;

    const zip = zipInput.value.trim();

    if (zip.length !== 5 || isNaN(zip)) {
        status.textContent = "Please enter a valid 5-digit ZIP code.";
        return;
    }

    // Cancel any location search still waiting.
    const requestId = ++locationRequestId;

    status.textContent = "Searching...";

    try {

        const response = await fetch(
            `https://api.zippopotam.us/us/${zip}`
        );

        if (!response.ok) {
            throw new Error("ZIP code not found");
        }

        const data = await response.json();
        const place = data.places[0];

        // A newer search started while we waited.
        if (requestId !== locationRequestId) return;

        // Stage the location. The active saved
        // location is not changed until Continue.
        pendingLocation = {
            latitude: parseFloat(place.latitude),
            longitude: parseFloat(place.longitude),
            name: `${place["place name"]}, ${place["state abbreviation"]}`,
            zip: zip
        };

        status.textContent =
            `📍 ${pendingLocation.name}`;

        enableContinueButton();

    }

    catch (error) {

        console.error("ZIP lookup failed:", error);

        if (requestId !== locationRequestId) return;

        status.textContent =
            "ZIP code not found. Please try again.";

    }

}

// ==========================================================
// WEATHER
// ==========================================================

// Which weather source to use: CONFIG.weatherSource ("nws" or
// "open-meteo"), or ?weather=open-meteo in the address for testing.
function weatherSource() {

    const fromAddress = new URLSearchParams(location.search).get("weather");
    const wanted = fromAddress || CONFIG.weatherSource || "nws";

    return window.SkyWeather.sources[wanted] || window.SkyWeather.sources.nws;
}

let weatherRetryTimer = null;

async function loadWeather() {

    const latitude =
        Number(userSettings.location.latitude ?? CONFIG.latitude);

    const longitude =
        Number(userSettings.location.longitude ?? CONFIG.longitude);

    clearTimeout(weatherRetryTimer);

    try {

        // Every source returns the same shape (see js/weather.js),
        // with SkyPanel's own weather codes, so the icons and
        // layout below don't depend on which source is used.
        const data = await weatherSource().get(latitude, longitude);

        // Next seven hours
        hourlyForecast = data.hourly.map(hour => ({
            time: hour.time,
            icon: weatherDescription(hour.code, hour.isDay).split(" ")[0],
            temp: hour.temp + "°"
        }));

        if (!showingWeek) {
            displayForecast(hourlyForecast);
        }

        // Seven days ("–" when a low isn't available yet)
        weeklyForecast = data.daily.map(day => ({
            time: day.time,
            icon: weatherDescription(day.code, day.isDay === 0 ? 0 : undefined).split(" ")[0],
            temp: (day.high !== null ? day.high : "–") + "°",
            low: (day.low !== null ? day.low + "°" : "–")
        }));

        if (showingWeek) {
            displayForecast(weeklyForecast);
        }

        // Temperature
        document.getElementById("temp").textContent =
            data.current.temp + "°";

        // Conditions: our icon, plus the source's own short wording
        // when it has one that fits on the card ("Mostly Cloudy").
        const ours = weatherDescription(data.current.code, data.current.isDay);
        const icon = ours.split(" ")[0];
        const words = data.current.label && data.current.label.length <= 18
            ? data.current.label
            : ours.slice(icon.length + 1);

        document.getElementById("conditions").textContent =
            icon + " " + words;

        // Wind
        document.getElementById("wind").textContent =
            "💨 Wind " + (data.current.wind !== null ? data.current.wind : "--") + " mph";

        // Humidity
        document.getElementById("humidity").textContent =
            "💧 Humidity " + (data.current.humidity !== null ? data.current.humidity : "--") + "%";

        // Sunrise
        document.getElementById("sunrise").textContent =
            "🌅 Sunrise " + data.sunrise;

        // Settings → About: where the temperature comes from.
        const sourceEl = document.getElementById("temp-source");
        const src = data.current && data.current.source;
        if (sourceEl && src) {
            if (src.kind === "station") {
                const at = new Date(src.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
                sourceEl.textContent = src.name + ", " + at;
            } else {
                sourceEl.textContent = "NWS hourly forecast (" + src.why + ")";
            }
        }

        // Radar layout's small weather panel, and night mode.
        updateRadarOverlayWeather(data);
        if (window.SkyNight) window.SkyNight.update(data);

        // Seasonal layout (also kept up to date while hidden, so
        // switching layouts shows current weather right away).
        if (window.SkySeasonal) {
            const uv = await window.SkyWeather.getUV(userSettings.location);
            window.SkySeasonal.update(
                data, uv, userSettings.location.name || CONFIG.city,
                userSettings.location.latitude !== null
                    ? userSettings.location
                    : { latitude: CONFIG.latitude, longitude: CONFIG.longitude, zip: "" }
            );
        }

    }

    catch (error) {

        console.log("Weather update failed:", error);

        // NWS covers US locations only.
        if (error.status === 404 && weatherSource().id === "nws") {
            document.getElementById("conditions").textContent =
                "Weather available for US locations only";
            return;
        }

        // Otherwise keep the last good numbers on screen and try
        // again in a minute instead of waiting for the next refresh.
        weatherRetryTimer = setTimeout(loadWeather, 60 * 1000);

    }

}

// ==========================================================
// FORECAST
// ==========================================================

function displayForecast(data) {

    for (let i = 1; i <= 7; i++) {

        document.getElementById(`hour${i}-time`).textContent =
            data[i - 1].time;

        document.getElementById(`hour${i}-icon`).textContent =
            data[i - 1].icon;

        document.getElementById(`hour${i}-temp`).textContent =
            data[i - 1].temp;

        document.getElementById(`hour${i}-low`).textContent =
            data[i - 1].low || "";

        const item = document.querySelectorAll(".forecast-item")[i - 1];

        item.classList.remove("week-panel");

        if (data[i - 1].low) {

            item.classList.add("week-panel");

        }

    }

}

function fadeForecast(data) {

    const strip = document.querySelector(".forecast-strip");

    strip.style.opacity = 0;

    setTimeout(() => {

        displayForecast(data);

        strip.style.opacity = 1;

    }, 600);

}

// ==========================================================
// RADAR
// ==========================================================
// Settings → Radar View. One fixed zoom each, so the radar only
// redraws once when the view changes.
const RADAR_ZOOMS = { close: 8.5, regional: 7, wide: 5.5 };

function radarView() {
    const v = setting("radar.view", "regional");
    return RADAR_ZOOMS[v] ? v : "regional";
}

function radarZoom() {
    return RADAR_ZOOMS[radarView()] || CONFIG.radarZoom || 7;
}

function radarSource() {
    const fromUrl = new URLSearchParams(location.search).get("radar");
    const source = fromUrl || CONFIG.radarSource || "noaa";
    return source === "rainviewer" ? "rainviewer" : "noaa";
}

// The radar frame for the current layout: the window in Classic,
// the whole screen in Radar, none in Seasonal.
function activeRadarFrame() {
    const layout = currentLayout();
    if (layout === "classic") return document.getElementById("radarFrame");
    if (layout === "radar") return document.getElementById("radarFrameFull");
    return null;
}

function loadRadar() {

    const radarFrame = activeRadarFrame();
    if (!radarFrame) return;

    const latitude =
        userSettings.location.latitude ?? CONFIG.latitude;

    const longitude =
        userSettings.location.longitude ?? CONFIG.longitude;

    const lat = Number(latitude).toFixed(4);
    const lon = Number(longitude).toFixed(4);

    // ------------------------------------------------------
    // SkyPanel Radar (NOAA), from the separate Radar Lab build.
    // ------------------------------------------------------
    if (radarSource() === "noaa") {

        const zoom = radarZoom();
        const base = CONFIG.radarUrl || "https://radar.skypanel.net/";
        const where = lat + "," + lon + "," + zoom;

        radarFrame.classList.add("radar-noaa");

        // Already showing SkyPanel Radar: just move the map, which
        // keeps the radar running instead of reloading it.
        if (radarFrame.dataset.source === "noaa" && radarFrame.contentWindow) {
            if (radarFrame.dataset.where !== where) {
                radarFrame.contentWindow.postMessage({
                    type: "skypanel-radar-location",
                    lat: Number(lat), lon: Number(lon), zoom: zoom
                }, "*");
                radarFrame.dataset.where = where;
            }
            return;
        }

        // In Classic the NOW box covers the bottom-left corner,
        // so the radar's time label goes top right there.
        const timeCorner = radarFrame.id === "radarFrame" ? "&time=tr" : "";
        radarFrame.src = base + "?embed=1&lat=" + lat + "&lon=" + lon + "&zoom=" + zoom + timeCorner;
        radarFrame.dataset.source = "noaa";
        radarFrame.dataset.where = where;
        return;
    }

    // ------------------------------------------------------
    // RainViewer (fallback).
    // ------------------------------------------------------
    radarFrame.classList.remove("radar-noaa");

    {

        const rainViewerUrl =
            "https://www.rainviewer.com/map.html" +
            "?loc=" +
            Number(latitude).toFixed(4) + "," +
            Number(longitude).toFixed(4) + ",8" +
            "&oFa=1&oC=1&oU=0&oCS=1&oF=0&oAP=1" +
            "&c=3&o=83&lm=1&layer=radar&sm=1&sn=1";

        // Only reload the iframe if the location changed.
        if (radarFrame.src !== rainViewerUrl) {
            radarFrame.src = rainViewerUrl;
        }
        radarFrame.dataset.source = "rainviewer";

    }

}

// Stop a radar frame (layout switched away) so the Echo isn't
// downloading radar it can't show.
function unloadRadar(frame) {
    if (!frame || !frame.getAttribute("src")) return;
    frame.removeAttribute("src");
    delete frame.dataset.source;
    delete frame.dataset.where;
}

// ==========================================================
// SCREEN ROTATION
// ==========================================================

function rotateHeader() {

    if (showingWeek) {

        fadeForecast(hourlyForecast);

    } else {

        fadeForecast(weeklyForecast);

    }

    showingWeek = !showingWeek;

}

// ==========================================================
// ONBOARDING / LOCATION SCREEN
// Single step: Choose Your Location.
// Also reused for Settings → Change Location.
// ==========================================================

const welcomeButton = document.getElementById("get-started-btn");
const welcomeOverlay = document.getElementById("welcome-overlay");

function openLocationScreen(mode) {

    locationScreenMode = mode;
    pendingLocation = null;

    // Ignore any search still running from last time.
    locationRequestId++;

    const status = document.getElementById("location-status");
    const zipInput = document.getElementById("zip-input");

    // Reset the location screen state.
    if (status) status.textContent = "";
    if (zipInput) zipInput.value = "";

    // Pre-fill the saved ZIP for Change Location,
    // but never auto-search or auto-submit it.
    if (mode === "change-location" && zipInput && userSettings.location.zip) {
        zipInput.value = userSettings.location.zip;
    }

    if (welcomeButton) welcomeButton.disabled = true;

    if (welcomeOverlay) {
        welcomeOverlay.style.display = "flex";
        welcomeOverlay.style.opacity = "1";
    }

}

// Called directly from the Continue button's click
// handler. Commits the staged location.
function finishLocationScreen() {

    // Safety: nothing selected yet.
    if (!pendingLocation) return;

    // Commit the staged location as the active location.
    userSettings.location = {
        ...pendingLocation
    };
    pendingLocation = null;

    saveSettings();

    if (locationScreenMode === "onboarding") {

        userSettings.onboardingComplete = true;
        saveSettings();

        hideLocationOverlay(() => {
            startDashboard();
        });

        // Fullscreen attempt is made synchronously here,
        // inside the user gesture (no setTimeout).
        requestFullscreenIfPossible();

    } else {

        // Change Location: onboarding stays complete.
        hideLocationOverlay(() => {

            // Reuse the existing update/load functions
            // for the newly selected location.
            updateLocationDisplay();
            loadWeather();
            loadRadar();
            if (window.SkyAlerts) window.SkyAlerts.refresh();

        });

    }

}

function hideLocationOverlay(callback) {

    if (!welcomeOverlay) {
        if (callback) callback();
        return;
    }

    welcomeOverlay.style.transition = "opacity 0.3s ease";
    welcomeOverlay.style.opacity = "0";

    setTimeout(() => {
        welcomeOverlay.style.display = "none";
        if (callback) callback();
    }, 300);

}

// Event Listeners
if (welcomeButton) {
    welcomeButton.addEventListener("click", () => {
        finishLocationScreen();
    });
}

// ==========================================================
// SETTINGS
// ==========================================================

const settingsOverlay = document.getElementById("settings-overlay");
const settingsGear = document.getElementById("settings-gear");
const settingsCloseBtn = document.getElementById("settings-close-btn");
const changeLocationBtn = document.getElementById("change-location-btn");

if (settingsGear) {
    settingsGear.addEventListener("click", () => {
        if (settingsOverlay) {
            syncSettingsControls();
            settingsOverlay.style.display = "flex";
        }
    });
}

if (settingsCloseBtn) {
    settingsCloseBtn.addEventListener("click", () => {
        if (settingsOverlay) {
            settingsOverlay.style.display = "none";
        }
    });
}

if (changeLocationBtn) {
    changeLocationBtn.addEventListener("click", () => {

        // Close Settings, then reuse the existing
        // location screen. No second location system.
        if (settingsOverlay) {
            settingsOverlay.style.display = "none";
        }

        openLocationScreen("change-location");

    });
}

// ==========================================================
// LAYOUT (Settings → Layout): "classic", "seasonal" or "radar"
// ==========================================================

const LAYOUTS = ["classic", "seasonal", "radar"];

// The layout chosen in Settings.
function savedLayout() {
    const chosen = userSettings.dashboard && userSettings.dashboard.layout;
    return LAYOUTS.includes(chosen) ? chosen : "classic";
}

// A storm warning is on and "Show Radar During Storms" is on.
function stormRadarOn() {
    return !!(window.SkyAlerts &&
        setting("alerts.enabled", true) &&
        setting("alerts.autoRadar", true) &&
        window.SkyAlerts.stormActive());
}

// The layout on screen: the saved one, or Radar during storms.
function currentLayout() {
    return stormRadarOn() ? "radar" : savedLayout();
}

function applyLayout() {

    const layout = currentLayout();
    const seasonal = layout === "seasonal";
    const radar = layout === "radar";

    document.body.dataset.layout = layout;
    syncSettingsControls();
    document.body.classList.toggle("layout-seasonal", seasonal);
    document.body.classList.toggle("layout-radar", radar);

    const seasonalEl = document.getElementById("seasonal");
    if (seasonalEl) seasonalEl.hidden = !seasonal;

    const radarLayoutEl = document.getElementById("radar-layout");
    if (radarLayoutEl) radarLayoutEl.hidden = !radar;

    // Highlight the chosen button in Settings.
    document.querySelectorAll(".layout-btn[data-layout]").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.layout === savedLayout());
    });
    document.querySelectorAll(".zoom-btn").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.zoom === radarView());
    });

    // Only the radar for this layout runs (none in Seasonal),
    // which saves the Echo some work.
    if (layout !== "classic") unloadRadar(document.getElementById("radarFrame"));
    if (layout !== "radar") unloadRadar(document.getElementById("radarFrameFull"));
    if (layout !== "seasonal" && userSettings.onboardingComplete) loadRadar();
    if (radar) updateRadarOverlayClock();

    if (seasonal && window.SkySeasonal) {
        window.SkySeasonal.applySeason();
        window.SkySeasonal.tick();
    }
}

document.querySelectorAll(".layout-btn[data-layout]").forEach(btn => {
    btn.addEventListener("click", () => {
        userSettings.dashboard = userSettings.dashboard || {};
        userSettings.dashboard.layout = btn.dataset.layout;
        saveSettings();
        applyLayout();
    });
});

// Radar View: Close / Regional / Wide. Moves the radar that's
// showing to the new zoom without reloading it.
document.querySelectorAll(".zoom-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        setSetting("radar.view", btn.dataset.zoom);
        document.querySelectorAll(".zoom-btn").forEach(b =>
            b.classList.toggle("active", b === btn));
        loadRadar();
    });
});

// ==========================================================
// SETTINGS: alerts and night mode switches
// ==========================================================

function showToggle(btn) {
    const on = setting(btn.dataset.setting, btn.dataset.default === "on");
    btn.textContent = on ? "On" : "Off";
    btn.classList.toggle("on", !!on);
}

// Show the saved choices (called once settings are loaded and
// whenever Settings opens).
function syncSettingsControls() {
    drawHelpQr();
    const wake = document.getElementById("wake-status");
    if (wake) {
        wake.textContent = !("wakeLock" in navigator) ? "Not supported (see setup)"
            : window.SkyWake && window.SkyWake.isOn() ? "On"
            : "Not allowed here (see setup)";
    }
    document.querySelectorAll(".toggle-btn").forEach(showToggle);
    const start = document.getElementById("night-start");
    const end = document.getElementById("night-end");
    if (start) start.value = String(setting("night.start", 22));
    if (end) end.value = String(setting("night.end", 6));
}

document.querySelectorAll(".toggle-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        const on = !setting(btn.dataset.setting, btn.dataset.default === "on");
        setSetting(btn.dataset.setting, on);
        showToggle(btn);
        if (btn.dataset.setting.startsWith("alerts.") && window.SkyAlerts) {
            window.SkyAlerts.refresh();
            applyLayout();
        }
        if (window.SkyNight) window.SkyNight.tick();
    });
});

["night-start", "night-end"].forEach(id => {
    const select = document.getElementById(id);
    if (!select) return;
    const key = id === "night-start" ? "night.start" : "night.end";
    for (let hour = 0; hour < 24; hour++) {
        const option = document.createElement("option");
        option.value = String(hour);
        option.textContent = window.SkyNight ? window.SkyNight.hourLabel(hour) : String(hour);
        select.appendChild(option);
    }
    select.addEventListener("change", () => {
        setSetting(key, Number(select.value));
        if (window.SkyNight) window.SkyNight.tick();
    });
});

// Settings → Setup Help: QR code to skypanel.net/setup, drawn
// the first time Settings opens.
function drawHelpQr() {
    const box = document.getElementById("help-qr");
    if (!box || box.dataset.drawn || typeof qrcode !== "function") return;
    try {
        const qr = qrcode(0, "M");
        qr.addData("https://skypanel.net/setup");
        qr.make();
        box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 6, scalable: true });
        box.dataset.drawn = "1";
    } catch (err) {
        console.log("Help QR code failed:", err);
    }
}

// Radar layout: small clock / temperature / location panel.
function updateRadarOverlayClock() {
    const t = document.getElementById("r-time");
    if (!t) return;
    const clock = new Date().toLocaleTimeString([], {
        hour: "numeric", minute: "2-digit", hour12: true
    });
    const [timePart, ampm] = clock.split(" ");
    t.textContent = timePart;
    const a = document.getElementById("r-ampm");
    if (a) a.textContent = ampm || "";
}

function updateRadarOverlayWeather(data) {
    const icon = document.getElementById("r-icon");
    const temp = document.getElementById("r-temp");
    if (!icon || !temp || !data || !data.current) return;
    icon.textContent = weatherDescription(data.current.code, data.current.isDay).split(" ")[0];
    temp.textContent = data.current.temp !== null && data.current.temp !== undefined
        ? Math.round(data.current.temp) + "°" : "--°";
}

function updateRadarOverlayPlace() {
    const place = document.getElementById("r-place");
    if (place) place.textContent = userSettings.location.name || CONFIG.city;
}

// The Seasonal and Radar layouts' gear buttons open the same
// Settings. In Radar, tapping the clock panel does too (a bigger
// target over the map).
document.querySelectorAll(".s-gear, .r-info").forEach(btn => {
    btn.addEventListener("click", () => {
        syncSettingsControls();
        if (settingsOverlay) settingsOverlay.style.display = "flex";
    });
});

// ==========================================================
// FULLSCREEN
// ==========================================================

const fsButton = document.getElementById("fullscreen-btn");

async function requestFullscreenIfPossible() {

    try {

        if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
            if (fsButton) fsButton.style.display = "none";
        }

    }

    catch (err) {
        // Fullscreen not permitted/supported.
        // The fullscreen button remains as the fallback.
        console.log("Fullscreen not permitted:", err);
    }

}

if (fsButton) {

    fsButton.addEventListener("click", async () => {

        try {

            if (!document.fullscreenElement) {

                await document.documentElement.requestFullscreen();

                fsButton.style.display = "none";

            }

        }

        catch (err) {

            alert("Fullscreen isn't supported on this device.");

            console.log(err);

        }

    });

}

// Touch screens (Echo Show, tablets): any tap on the page
// turns fullscreen back on. Browsers only allow fullscreen
// during a tap, so after Silk reopens or the page reloads,
// one touch anywhere restores the full display.
// Mouse clicks on a computer are left alone.
let lastPointerType = "";

document.addEventListener("pointerdown", (event) => {
    lastPointerType = event.pointerType || "";
});

document.addEventListener("click", () => {

    const isTouch =
        lastPointerType === "touch" ||
        navigator.userAgent.toLowerCase().includes("silk");

    if (!isTouch) return;
    if (document.fullscreenElement) return;
    if (!document.documentElement.requestFullscreen) return;

    document.documentElement.requestFullscreen()
        .then(() => {
            if (fsButton) fsButton.style.display = "none";
        })
        .catch(() => {
            // Not allowed here; the Full Screen button stays.
        });

});

// If fullscreen is exited (swipe, back button), bring the
// Full Screen button back so it's clear how to return.
document.addEventListener("fullscreenchange", () => {
    if (fsButton) {
        fsButton.style.display =
            document.fullscreenElement ? "none" : "";
    }
});

// ==========================================================
// EVENT LISTENERS
// ==========================================================

const useLocationButton =
    document.getElementById("use-location-btn");

if (useLocationButton) {

    useLocationButton.addEventListener(
        "click",
        geolocateUser
    );

}

const zipSearchButton =
    document.getElementById("zip-search-btn");

if (zipSearchButton) {

    zipSearchButton.addEventListener(
        "click",
        lookupZip
    );

}

// ==========================================================
// APPLICATION STARTUP
// ==========================================================

function startDashboard() {

    applyLayout();

    updateClock();
    setInterval(() => {
        updateClock();
        if (window.SkySeasonal && currentLayout() === "seasonal") {
            window.SkySeasonal.tick();
        }
        if (currentLayout() === "radar") updateRadarOverlayClock();
        if (window.SkyNight) window.SkyNight.tick();
    }, 1000);

    // Weather alerts: check now, then every few minutes. When a
    // storm warning starts or ends, switch to or from the radar.
    if (window.SkyAlerts) {
        window.SkyAlerts.onChange(() => {
            if (currentLayout() !== document.body.dataset.layout) applyLayout();
        });
        window.SkyAlerts.start(
            () => ({
                latitude: userSettings.location.latitude ?? CONFIG.latitude,
                longitude: userSettings.location.longitude ?? CONFIG.longitude
            }),
            () => setting("alerts.enabled", true)
        );
    }

    // Night mode steps aside while a storm brings up the radar.
    if (window.SkyNight) {
        window.SkyNightIcon = current =>
            weatherDescription(current.code, current.isDay).split(" ")[0];
        window.SkyNight.start(
            () => ({
                enabled: setting("night.enabled", false),
                start: setting("night.start", 22),
                end: setting("night.end", 6)
            }),
            stormRadarOn
        );
    }

    updateLocationDisplay();
    loadWeather();
    updateRadarOverlayPlace();
    loadRadar();
    setInterval(loadWeather, 10 * 60 * 1000);

    setInterval(rotateHeader, 45000);

}

loadSettings();

// Returning users with completed onboarding and a valid
// saved location go straight to the dashboard.
if (
    userSettings.onboardingComplete &&
    userSettings.location.latitude !== null &&
    userSettings.location.longitude !== null
) {

    startDashboard();

} else {

    // First-time user: go directly to Choose Your Location.
    openLocationScreen("onboarding");

}
