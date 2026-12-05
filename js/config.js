const CONFIG = {
    latitude: 42.1429,
    longitude: -77.0547,
    city: "Corning, NY",

    // Weather source (see js/weather.js):
    //   "nws"        National Weather Service: free for any use, US only
    //   "open-meteo" Open-Meteo: free tier is non-commercial only
    weatherSource: "nws",

    // Radar source:
    //   "noaa"       SkyPanel Radar (radar.skypanel.net): NOAA radar,
    //                free for any use, US only
    //   "rainviewer" RainViewer map (the old radar, kept as a fallback)
    // Can also be switched for testing with ?radar=rainviewer
    radarSource: "noaa",
    radarUrl: "https://radar.skypanel.net/",
    radarZoom: 7
};

// Test addresses (?alerts=test, ?night=1) are one-time: take them
// out of the address bar straight away, so the browser doesn't
// reopen or autocomplete the test page later. The original
// address is kept for alerts.js and night.js, which load later.
(function () {
    var original = location.search;
    window.SKYPANEL_ORIGINAL_SEARCH = original;
    if (!/[?&](alerts|night)=/.test(original) || !window.history || !history.replaceState) return;
    var kept = original.replace(/^\?/, "").split("&").filter(function (part) {
        return part && !/^(alerts|night)=/.test(part);
    }).join("&");
    try {
        history.replaceState(null, "", location.pathname + (kept ? "?" + kept : "") + location.hash);
    } catch (e) { /* leave the address as it is */ }
})();
