/* ==========================================================
   SKYPANEL WEATHER SOURCES

   Every weather source returns the same shape, so the rest of
   SkyPanel (icons, layout, night icons) never needs to change:

   {
     source:  "nws" | "open-meteo",
     current: { temp, code, isDay, label, wind, humidity },
     hourly:  [ { time: "11 AM", code, isDay, temp } x 7 ],
     daily:   [ { time: "Fri", code, isDay, high, low } x 7 ],
     sunrise: "7:20 AM"
   }

   temp/high/low in °F (numbers; low may be null), wind in mph,
   humidity in %, code = SkyPanel's weather codes (the ones in
   weatherDescription), isDay = 1 day / 0 night.

   Everything runs inside its own function so no names clash
   with browser globals (Silk on the Echo is strict about that).
   ========================================================== */

(function () {
"use strict";

// ----------------------------------------------------------
// Shared helpers
// ----------------------------------------------------------

// "2026-12-04T15:00:00-05:00" or "2026-12-04T15:00" -> "3 PM"
// Uses the hour as written, i.e. the LOCATION's local time.
function hourLabel(localIso) {
    const h = Number(String(localIso).slice(11, 13));
    return (h % 12 || 12) + (h < 12 ? " AM" : " PM");
}

// "2026-12-04" -> "Fri"
function dayLabel(dateText) {
    return new Date(dateText + "T12:00:00").toLocaleDateString([], {
        weekday: "short"
    });
}

function round(n) {
    return (n === null || n === undefined || isNaN(n)) ? null : Math.round(n);
}

async function getJson(url) {
    const response = await fetch(url, {
        headers: { Accept: "application/geo+json, application/json" }
    });
    if (!response.ok) {
        const error = new Error(url.split("?")[0] + " -> HTTP " + response.status);
        error.status = response.status;
        throw error;
    }
    return response.json();
}

// ----------------------------------------------------------
// Sunrise, calculated (NOAA / "sunrise equation").
// Accurate to about a minute; NWS doesn't provide sunrise.
// ----------------------------------------------------------

function sunriseDate(year, month, day, latitude, longitude) {

    const rad = Math.PI / 180;
    const jd = Date.UTC(year, month - 1, day, 12) / 86400000 + 2440587.5;
    const n = Math.ceil(jd - 2451545.0 + 0.0008);
    const jStar = n - longitude / 360;
    const m = (357.5291 + 0.98560028 * jStar) % 360;
    const c = 1.9148 * Math.sin(m * rad) + 0.02 * Math.sin(2 * m * rad) +
              0.0003 * Math.sin(3 * m * rad);
    const lambda = (m + c + 180 + 102.9372) % 360;
    const jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(m * rad) -
                     0.0069 * Math.sin(2 * lambda * rad);
    const decl = Math.asin(Math.sin(lambda * rad) * Math.sin(23.4397 * rad));
    const cosW = (Math.sin(-0.833 * rad) - Math.sin(latitude * rad) * Math.sin(decl)) /
                 (Math.cos(latitude * rad) * Math.cos(decl));

    if (cosW < -1 || cosW > 1) return null;   // polar day / night

    const jRise = jTransit - Math.acos(cosW) / rad / 360;
    return new Date((jRise - 2440587.5) * 86400000);
}

// ==========================================================
// NATIONAL WEATHER SERVICE (api.weather.gov)
// Free for any use, no key. US locations only.
// ==========================================================

// NWS conditions (from its icon addresses) -> SkyPanel codes.
const NWS_CODES = {
    skc: 0, few: 1, sct: 2, bkn: 3, ovc: 3,
    wind_skc: 0, wind_few: 1, wind_sct: 2, wind_bkn: 3, wind_ovc: 3,
    rain: 63, rain_showers: 80, rain_showers_hi: 80,
    tsra: 95, tsra_sct: 95, tsra_hi: 95,
    snow: 73, blizzard: 75,
    rain_snow: 85, rain_sleet: 85, snow_sleet: 85, sleet: 85,
    fzra: 67, rain_fzra: 67, snow_fzra: 67,
    fog: 45, haze: 45, smoke: 45, dust: 45,
    hot: 0, cold: 0,
    tornado: 95, hurricane: 95, tropical_storm: 95
};

// ".../icons/land/night/rain_showers,40/tsra,60?size=small"
//   -> { code: 95, isDay: 0 }   (picks the likelier condition)
function nwsIcon(iconUrl) {

    const result = { code: null, isDay: null };
    if (!iconUrl) return result;

    const path = String(iconUrl).split("?")[0];
    const match = path.match(/\/icons\/land\/(day|night)\/(.+)$/);
    if (!match) return result;

    result.isDay = match[1] === "day" ? 1 : 0;

    let best = null;
    match[2].split("/").forEach(part => {
        const bits = part.split(",");
        const name = bits[0];
        const chance = Number(bits[1] || 0);
        if (NWS_CODES[name] === undefined) return;
        if (!best || chance > best.chance) best = { name: name, chance: chance };
    });

    result.code = best ? NWS_CODES[best.name] : 3;
    return result;
}

// One "points" lookup per location tells us which NWS forecast
// grid and weather stations to use. It never changes, so it is
// remembered on the device (one less request per refresh).
const POINTS_KEY = "skyPanelNwsPoints";

async function nwsPoints(latitude, longitude) {

    const key = latitude.toFixed(4) + "," + longitude.toFixed(4);

    try {
        const saved = JSON.parse(localStorage.getItem(POINTS_KEY) || "null");
        if (saved && saved.key === key && Date.now() - saved.savedAt < 7 * 86400000) {
            return saved.data;
        }
    } catch (e) {}

    const p = (await getJson("https://api.weather.gov/points/" + key)).properties;

    let station = null;
    try {
        const stations = await getJson(p.observationStations);
        station = stations.features[0].properties.stationIdentifier;
    } catch (e) {
        // No station: "right now" will come from the hourly forecast.
    }

    const data = {
        hourly: p.forecastHourly,
        daily: p.forecast,
        station: station,
        timeZone: p.timeZone
    };

    try {
        localStorage.setItem(POINTS_KEY, JSON.stringify({
            key: key, savedAt: Date.now(), data: data
        }));
    } catch (e) {}

    return data;
}

// The 7-day forecast changes a few times a day; keep it an hour.
let nwsDailyCache = null;   // { url, at, data }

async function nwsDaily(url) {
    if (nwsDailyCache && nwsDailyCache.url === url &&
        Date.now() - nwsDailyCache.at < 60 * 60000) {
        return nwsDailyCache.data;
    }
    const data = await getJson(url);
    nwsDailyCache = { url: url, at: Date.now(), data: data };
    return data;
}

const nws = {

    id: "nws",
    name: "National Weather Service",

    async get(latitude, longitude) {

        const points = await nwsPoints(latitude, longitude);

        const [hourlyData, dailyData, obs] = await Promise.all([
            getJson(points.hourly),
            nwsDaily(points.daily),
            points.station
                ? getJson("https://api.weather.gov/stations/" + points.station +
                          "/observations/latest").then(d => d.properties).catch(() => null)
                : Promise.resolve(null)
        ]);

        const periods = hourlyData.properties.periods;
        const now = Date.now();

        // The hour we're in now.
        let nowIndex = periods.findIndex(p =>
            Date.parse(p.startTime) <= now && now < Date.parse(p.endTime)
        );
        if (nowIndex === -1) nowIndex = 0;

        const nowPeriod = periods[nowIndex];
        const nowIcon = nwsIcon(nowPeriod.icon);

        // ---- Right now: weather station if it reported in the
        //      last 90 minutes, otherwise this hour's forecast ----
        const fresh = obs && obs.timestamp &&
            now - Date.parse(obs.timestamp) < 90 * 60000 &&
            obs.temperature && obs.temperature.value !== null;

        let current;

        if (fresh) {
            const obsIcon = nwsIcon(obs.icon);
            current = {
                temp: round(obs.temperature.value * 9 / 5 + 32),
                code: obsIcon.code !== null ? obsIcon.code : nowIcon.code,
                isDay: obsIcon.isDay !== null ? obsIcon.isDay : (nowPeriod.isDaytime ? 1 : 0),
                label: obs.textDescription || "",
                // km/h -> mph; fall back to the forecast if missing
                wind: obs.windSpeed && obs.windSpeed.value !== null
                    ? round(obs.windSpeed.value * 0.621371)
                    : round(parseFloat(nowPeriod.windSpeed)),
                humidity: obs.relativeHumidity && obs.relativeHumidity.value !== null
                    ? round(obs.relativeHumidity.value)
                    : round(nowPeriod.relativeHumidity && nowPeriod.relativeHumidity.value)
            };
        } else {
            current = {
                temp: round(nowPeriod.temperature),
                code: nowIcon.code,
                isDay: nowPeriod.isDaytime ? 1 : 0,
                label: nowPeriod.shortForecast || "",
                wind: round(parseFloat(nowPeriod.windSpeed)),
                humidity: round(nowPeriod.relativeHumidity && nowPeriod.relativeHumidity.value)
            };
        }

        // ---- Next 7 hours ----
        const hourly = periods.slice(nowIndex + 1, nowIndex + 8).map(p => {
            const icon = nwsIcon(p.icon);
            return {
                time: hourLabel(p.startTime),
                code: icon.code,
                isDay: p.isDaytime ? 1 : 0,
                temp: round(p.temperature)
            };
        });

        // ---- 7 days: NWS gives "Friday" (high) + "Friday Night" (low) ----
        const todayText = nowPeriod.startTime.slice(0, 10);
        const days = [];
        const byDate = {};

        dailyData.properties.periods.forEach(p => {
            const date = p.startTime.slice(0, 10);
            let day = byDate[date];
            if (!day) {
                day = byDate[date] = { date: date, high: null, low: null, code: null, isDay: 1 };
                days.push(day);
            }
            const icon = nwsIcon(p.icon);
            if (p.isDaytime) {
                day.high = round(p.temperature);
                day.code = icon.code;
            } else {
                day.low = round(p.temperature);
                if (day.code === null) {
                    // Evening: only "Tonight" is left for today.
                    day.code = icon.code;
                    day.isDay = 0;
                }
            }
        });

        // Today after the daytime period: use the rest of today's hours.
        days.forEach(day => {
            if (day.high === null && day.date === todayText) {
                const temps = periods
                    .filter(p => p.startTime.slice(0, 10) === todayText)
                    .map(p => p.temperature)
                    .concat(current.temp !== null ? [current.temp] : []);
                day.high = temps.length ? round(Math.max.apply(null, temps)) : null;
            }
        });

        const daily = days.slice(0, 7).map(d => ({
            time: dayLabel(d.date),
            code: d.code !== null ? d.code : 3,
            isDay: d.isDay,
            high: d.high,
            low: d.low
        }));

        // ---- Sunrise today, shown in the location's time ----
        const ymd = todayText.split("-").map(Number);
        const rise = sunriseDate(ymd[0], ymd[1], ymd[2], latitude, longitude);
        let sunrise = "--";
        if (rise) {
            try {
                sunrise = rise.toLocaleTimeString([], {
                    hour: "numeric", minute: "2-digit", timeZone: points.timeZone
                });
            } catch (e) {
                sunrise = rise.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
            }
        }

        return {
            source: "nws",
            current: current,
            hourly: hourly,
            daily: daily,
            sunrise: sunrise
        };
    }
};

// ==========================================================
// OPEN-METEO (kept for comparison; free tier is
// non-commercial only)
// ==========================================================

const openMeteo = {

    id: "open-meteo",
    name: "Open-Meteo",

    async get(latitude, longitude) {

        const data = await getJson(
            "https://api.open-meteo.com/v1/forecast?latitude=" + latitude +
            "&longitude=" + longitude +
            "&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,is_day" +
            "&hourly=temperature_2m,weather_code,is_day" +
            "&daily=sunrise,weather_code,temperature_2m_max,temperature_2m_min" +
            "&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto"
        );

        // Current hour in the location's time zone.
        let startIndex = data.hourly.time.indexOf(
            String(data.current.time).slice(0, 13) + ":00"
        );
        if (startIndex === -1) {
            const currentHour = new Date().getHours();
            startIndex = data.hourly.time.findIndex(t => new Date(t).getHours() === currentHour);
        }

        const hourly = [];
        for (let i = 1; i <= 7; i++) {
            const index = startIndex + i;
            hourly.push({
                time: hourLabel(data.hourly.time[index]),
                code: data.hourly.weather_code[index],
                isDay: data.hourly.is_day[index],
                temp: round(data.hourly.temperature_2m[index])
            });
        }

        const daily = [];
        for (let i = 0; i < 7; i++) {
            daily.push({
                time: dayLabel(data.daily.time[i]),
                code: data.daily.weather_code[i],
                isDay: 1,
                high: round(data.daily.temperature_2m_max[i]),
                low: round(data.daily.temperature_2m_min[i])
            });
        }

        return {
            source: "open-meteo",
            current: {
                temp: round(data.current.temperature_2m),
                code: data.current.weather_code,
                isDay: data.current.is_day,
                label: "",
                wind: round(data.current.wind_speed_10m),
                humidity: round(data.current.relative_humidity_2m)
            },
            hourly: hourly,
            daily: daily,
            sunrise: new Date(data.daily.sunrise[0]).toLocaleTimeString([], {
                hour: "numeric", minute: "2-digit"
            })
        };
    }
};

// ----------------------------------------------------------
// What app.js uses
// ----------------------------------------------------------

window.SkyWeather = {
    sources: { nws: nws, "open-meteo": openMeteo },
    // For testing in the browser console.
    _sunriseDate: sunriseDate,
    _nwsIcon: nwsIcon
};

})();
