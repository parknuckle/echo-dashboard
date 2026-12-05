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
