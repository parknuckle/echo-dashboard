// ==========================================================
// Everything runs inside its own function so none of these
// names (e.g. "chrome", "map") can clash with globals the
// browser defines. Silk on the Echo Show refused to run this
// script at all when it declared a top-level "chrome".
// ==========================================================
(function () {
"use strict";

// ==========================================================
// SkyPanel Echo Check
// Can this device run a MapLibre map with an animated
// IEM radar loop? Results show on screen.
// ==========================================================

const LAT = 42.1429, LON = -77.0547;   // Corning, NY
const FRAMES = 8;                        // radar times in the loop
const STEP_MS = 700;                     // time per frame
// NOAA MRMS quality-controlled base reflectivity (the source
// radar.weather.gov uses). Public domain US government data.
const NOAA_WMS = "https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows";
const TEST_SECONDS = 30;                 // animation test length

const rows = document.getElementById("rows");
const verdictEl = document.getElementById("verdict");
const frameLabel = document.getElementById("frameLabel");
const results = {};

// ---------- Stage tracking (shows where it gets stuck) ----------
let stage = "starting";
let finished = false;
const pageStart = Date.now();
const errors = [];

function setStage(name) {
    stage = name;
    const el = document.getElementById("row-stage");
    if (el) el.children[1].textContent = name;
}

// Any error anywhere on the page gets shown on screen.
window.addEventListener("error", e => {
    errors.push((e.message || "error") + (e.filename ? " @ " + e.filename.split("/").pop() + ":" + e.lineno : ""));
    showErrors();
});
window.addEventListener("unhandledrejection", e => {
    errors.push("promise: " + (e.reason && e.reason.message || e.reason));
    showErrors();
});

function showErrors() {
    let el = document.getElementById("errors");
    if (!el) {
        el = document.createElement("div");
        el.id = "errors";
        el.style.cssText = "margin-top:12px;font-size:15px;color:#ffb4a8;white-space:pre-wrap;";
        document.getElementById("results").appendChild(el);
    }
    el.textContent = "Errors:\n" + errors.slice(-6).join("\n");
}

// Watchdog: if nothing finishes in 60 s, say where it stopped.
setInterval(() => {
    if (finished) return;
    const secs = Math.round((Date.now() - pageStart) / 1000);
    if (secs >= 60) {
        verdictEl.textContent = "⏳ Stuck at: " + stage + " (" + secs + " s). Please send a photo of this screen.";
    }
}, 2000);

function setRow(key, label, value) {
    results[key] = value;
    let el = document.getElementById("row-" + key);
    if (!el) {
        el = document.createElement("div");
        el.className = "row";
        el.id = "row-" + key;
        el.innerHTML = "<span></span><span></span>";
        rows.appendChild(el);
    }
    el.children[0].textContent = label;
    el.children[1].textContent = value;
}

function fail(message) {
    finished = true;
    verdictEl.textContent = "❌ " + message;
}

// ---------- 1. Device ----------
const ua = navigator.userAgent;
const silk = ua.match(/Silk\/([\d.]+)/);
const chromeVer = ua.match(/Chrome\/([\d.]+)/);
setRow("browser", "Browser",
    (silk ? "Silk " + silk[1] : "Not Silk") +
    (chromeVer ? " · Chrome " + chromeVer[1].split(".")[0] : ""));
setRow("screen", "Screen",
    innerWidth + "×" + innerHeight + " @" + devicePixelRatio + "x");
setRow("stage", "Current step", "starting");

// ---------- 2. Graphics (WebGL) ----------
function glInfo(type) {
    try {
        const c = document.createElement("canvas");
        const gl = c.getContext(type);
        if (!gl) return null;
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        return {
            renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "unknown",
            maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE)
        };
    } catch (e) {
        return null;
    }
}

const gl1 = glInfo("webgl") || glInfo("experimental-webgl");
const gl2 = glInfo("webgl2");

setRow("webgl", "WebGL", gl1 ? "✅ yes" : "❌ no");
setRow("webgl2", "WebGL 2 (map needs this)", gl2 ? "✅ yes" : "❌ no");
if (gl2 || gl1) setRow("gpu", "Graphics chip", (gl2 || gl1).renderer);

// ---------- 3. Map + radar ----------
let map;
const t0 = performance.now();

let started = false;

function startMapTest() {

    if (started) return;
    started = true;
    setStage("starting map");

    if (typeof maplibregl === "undefined") {
        setRow("maplib", "Map library", "❌ didn't load");
        fail("The map library didn't load. Check the internet connection and reload.");
        return;
    }

    if (!gl2) {
        setRow("maplib", "Map library", "⚠️ needs WebGL 2");
        fail("This device lacks WebGL 2. The map library can't run here, so the radar needs a different, lighter approach.");
        return;
    }

    try {
        map = new maplibregl.Map({
            container: "map",
            style: "https://tiles.openfreemap.org/styles/dark",
            center: [LON, LAT],
            zoom: 7,
            interactive: false,
            attributionControl: false,
            fadeDuration: 0
        });
    } catch (e) {
        setRow("maplib", "Map library", "❌ " + e.message);
        fail("The map couldn't start: " + e.message);
        return;
    }

    setStage("drawing map (waiting for it to load)");

    // Show map problems (style, tiles, graphics) on screen.
    map.on("error", e => {
        const msg = e && e.error && (e.error.message || e.error.status) || "unknown";
        errors.push("map: " + msg);
        showErrors();
    });

    map.on("load", async () => {

        setRow("maplib", "Map loaded",
            "✅ " + ((performance.now() - t0) / 1000).toFixed(1) + " s");

        // Get the list of available radar times.
        setStage("getting radar list");
        let scans;
        try {
            // NOAA lists every available radar time (about every
            // 2 minutes, 2 hours back) in its WMS capabilities.
            const r = await fetch(NOAA_WMS +
                "?service=WMS&request=GetCapabilities&version=1.3.0");
            const xml = await r.text();
            const dim = xml.match(/<Dimension[^>]*name="time"[^>]*>([^<]*)</i);
            const all = dim[1].trim().split(",");

            // Pick FRAMES times, at least 8 minutes apart,
            // ending with the newest.
            scans = [];
            for (let i = all.length - 1; i >= 0 && scans.length < FRAMES; i--) {
                const t = new Date(all[i]).getTime();
                const prev = scans.length ? new Date(scans[0]).getTime() : Infinity;
                if (prev - t >= 8 * 60000) scans.unshift(all[i]);
            }
            const ageMin = Math.round((Date.now() - new Date(scans[scans.length - 1])) / 60000);
            setRow("list", "Radar time list", "✅ " + scans.length + " times, newest " + ageMin + " min old");
        } catch (e) {
            setRow("list", "Radar time list", "❌ " + e.message);
            fail("Couldn't get the radar time list from NOAA.");
            return;
        }

        setStage("loading radar images");

        // One layer per radar time. Each loads once; the loop
        // only changes which layer is visible.
        const tLayers = performance.now();
        scans.forEach((ts, i) => {
            map.addSource("radar" + i, {
                type: "raster",
                tiles: [NOAA_WMS +
                    "?service=WMS&request=GetMap&version=1.3.0" +
                    "&layers=conus_bref_qcd&styles=&format=image/png&transparent=true" +
                    "&crs=EPSG:3857&width=256&height=256" +
                    "&bbox={bbox-epsg-3857}&time=" + encodeURIComponent(ts)],
                tileSize: 256
            });
            map.addLayer({
                id: "radar" + i,
                type: "raster",
                source: "radar" + i,
                paint: {
                    "raster-opacity": i === scans.length - 1 ? 0.85 : 0,
                    "raster-fade-duration": 0
                }
            });
        });

        // Wait until every radar image has arrived.
        await new Promise(resolve => {
            const check = () => {
                const ready = scans.every((_, i) => map.isSourceLoaded("radar" + i));
                if (ready) resolve(); else setTimeout(check, 200);
            };
            check();
            setTimeout(resolve, 20000);   // don't wait forever
        });

        const allLoaded = scans.every((_, i) => map.isSourceLoaded("radar" + i));
        setRow("frames", "Radar images loaded",
            (allLoaded ? "✅ " : "⚠️ partly, ") +
            ((performance.now() - tLayers) / 1000).toFixed(1) + " s");

        setStage("animation test (30 s)");
        runAnimationTest(scans);
    });
}

// ---------- 4. Animation smoothness ----------
function runAnimationTest(scans) {

    let frame = scans.length - 1;
    let ticks = 0, lateTicks = 0;
    let last = performance.now();

    // Screen refresh rate while animating (information only:
    // some browsers slow this down when a page is in the
    // background, even if it looks visible).
    let rafCount = 0;
    let measuring = true;
    function raf() {
        rafCount++;
        if (measuring) requestAnimationFrame(raf);
    }
    requestAnimationFrame(raf);

    // Freeze detector: a 100 ms timer. If the page is busy
    // (e.g. struggling to draw the map), the timer runs late.
    let worstGap = 0, lastBeat = performance.now();
    const heartbeat = setInterval(() => {
        const now = performance.now();
        worstGap = Math.max(worstGap, now - lastBeat - 100);
        lastBeat = now;
    }, 100);

    const startTest = performance.now();

    // Browsers slow down pages that aren't on screen, which would
    // make the smoothness numbers meaningless.
    let wasHidden = document.hidden;
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) wasHidden = true;
    });

    const timer = setInterval(() => {

        const now = performance.now();
        if (now - last > STEP_MS * 1.5) lateTicks++;
        last = now;
        ticks++;

        map.setPaintProperty("radar" + frame, "raster-opacity", 0);
        frame = (frame + 1) % scans.length;
        map.setPaintProperty("radar" + frame, "raster-opacity", 0.85);

        const d = new Date(scans[frame]);
        frameLabel.textContent = d.toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});

        const left = Math.ceil(TEST_SECONDS - (now - startTest) / 1000);
        verdictEl.textContent = "Testing animation… " + Math.max(left, 0) + " s";

        if (now - startTest >= TEST_SECONDS * 1000) {
            clearInterval(timer);
            clearInterval(heartbeat);
            measuring = false;
            finish(ticks, lateTicks, rafCount / TEST_SECONDS, worstGap, wasHidden);
        }

    }, STEP_MS);
}

function finish(ticks, lateTicks, fps, worstGap, wasHidden) {

    finished = true;
    setStage("done");

    setRow("late", "Late radar steps", lateTicks + " of " + ticks);

    if (wasHidden) {
        setRow("fps", "Smoothness", "not measured (screen hidden)");
        verdictEl.textContent =
            lateTicks <= ticks * 0.1
                ? "✅ Radar works. The page wasn't on screen for the whole test, so smoothness wasn't measured. Reload with the page showing to measure it."
                : "⚠️ Radar loaded, but the page wasn't on screen during the test. Reload with the page showing.";
        console.log("Echo check results", results);
        return;
    }

    setRow("jank", "Longest freeze", Math.round(worstGap) + " ms");
    setRow("fps", "Screen refresh (info)", Math.round(fps) + " fps");

    if (performance.memory) {
        setRow("mem", "Memory used",
            Math.round(performance.memory.usedJSHeapSize / 1048576) + " MB");
    }

    const smooth = lateTicks <= ticks * 0.1 && worstGap < 400;
    const ok = lateTicks <= ticks * 0.3 && worstGap < 1500;

    verdictEl.textContent = smooth
        ? "✅ PASS: this device runs the map and radar loop smoothly."
        : ok
            ? "⚠️ WORKS, BUT SLOW: usable, but we should lighten it (fewer frames, slower loop)."
            : "❌ TOO SLOW: this device needs a lighter radar approach.";

    console.log("Echo check results", results);
}

// ---------- Load the map library (hosted on skypanel.net) ----------
// Loaded AFTER the test code has started, so a slow or failed
// download can't stop the page from reporting what happened.
const LIB = "vendor/maplibre-gl-5.24.1/";

function mapLibraryFailed(reason) {
    if (started) return;
    started = true;
    setRow("maplib", "Map library", "❌ " + reason);
    fail("The map library couldn't be downloaded: " + reason + ".");
}

setStage("downloading map library");
const libStart = performance.now();

const css = document.createElement("link");
css.rel = "stylesheet";
css.href = LIB + "maplibre-gl.css";
document.head.appendChild(css);

const lib = document.createElement("script");
lib.src = LIB + "maplibre-gl.js";
lib.onload = () => {
    setRow("libdl", "Map library download",
        "✅ " + ((performance.now() - libStart) / 1000).toFixed(1) + " s");
    startMapTest();
};
lib.onerror = () => mapLibraryFailed("download error");
document.body.appendChild(lib);

setTimeout(() => {
    if (typeof maplibregl === "undefined") mapLibraryFailed("still not downloaded after 45 s");
}, 45000);

})();
