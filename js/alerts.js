/* ==========================================================
   SkyPanel weather alerts (National Weather Service)

   Checks api.weather.gov for active alerts at the saved
   location every 3 minutes and shows the most important one
   as a colored banner on every layout. Tapping the banner
   shows the full NWS text for every active alert.

   NWS alerts are free for any use (public domain), US only.

   Testing: add ?alerts=test to the address to show sample
   alerts (a Tornado Warning and a Winter Weather Advisory) for
   5 minutes.
   ========================================================== */
(function () {

    "use strict";

    const CHECK_EVERY_MS = 3 * 60 * 1000;

    // Warnings that bring the radar up (if that setting is on):
    // storms you'd want to watch move in.
    const RADAR_EVENTS = [
        "Tornado Warning",
        "Severe Thunderstorm Warning",
        "Flash Flood Warning",
        "Snow Squall Warning",
        "Blizzard Warning",
        "Winter Storm Warning",
        "Ice Storm Warning",
        "Hurricane Warning",
        "Tropical Storm Warning",
        "Extreme Wind Warning",
        "Dust Storm Warning"
    ];

    const SEVERITY_RANK = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1 };

    let alerts = [];
    let getPlace = () => null;
    let enabled = () => true;
    let changeListeners = [];
    let nextCheckAt = 0;
    let checking = false;
    let lastKey = "";

    // Test mode lasts 5 minutes, and the address is cleaned right
    // away so the browser never reopens or autocompletes the
    // test page later.
    const TEST_MS = 5 * 60 * 1000;
    const testStarted = /[?&]alerts=test/.test((window.SKYPANEL_ORIGINAL_SEARCH || location.search)) ? Date.now() : 0;
    const inTest = () => testStarted && Date.now() - testStarted < TEST_MS;

    // ------------------------------------------------------
    // Kind of alert: decides the color and the order.
    // ------------------------------------------------------
    function kindOf(event) {
        if (/warning/i.test(event)) return "warning";
        if (/watch/i.test(event)) return "watch";
        if (/advisory/i.test(event)) return "advisory";
        return "statement";
    }

    const KIND_RANK = { warning: 3, watch: 2, advisory: 1, statement: 0 };

    function rank(a) {
        return KIND_RANK[a.kind] * 10 + (SEVERITY_RANK[a.severity] || 0);
    }

    function untilText(iso) {
        if (!iso) return "";
        const end = new Date(iso);
        if (isNaN(end)) return "";
        const now = new Date();
        const time = end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
            .replace(":00", "");
        const sameDay = end.toDateString() === now.toDateString();
        const day = sameDay ? "" : " " + end.toLocaleDateString([], { weekday: "short" });
        return "until " + time + day;
    }

    function fromNws(feature) {
        const p = feature.properties || {};
        return {
            id: p.id || feature.id || p.event,
            event: p.event || "Weather Alert",
            kind: kindOf(p.event || ""),
            severity: p.severity || "",
            ends: p.ends || p.expires || "",
            headline: p.headline || "",
            description: p.description || "",
            instruction: p.instruction || "",
            sender: p.senderName || "National Weather Service",
            area: p.areaDesc || ""
        };
    }

    function sampleAlerts() {
        const inHours = h => new Date(Date.now() + h * 3600000).toISOString();
        return [
            {
                id: "test-1", event: "Tornado Warning", kind: "warning", severity: "Extreme",
                ends: inHours(0.75), sender: "NWS Binghamton NY (SAMPLE)", area: "Steuben County",
                headline: "SAMPLE ONLY: this is a test of SkyPanel's alert display.",
                description: "SAMPLE ONLY. This is not a real alert.\n\nAt 4:30 AM, a severe thunderstorm capable of producing a tornado was located near Corning, moving east at 35 mph.",
                instruction: "SAMPLE ONLY. In a real Tornado Warning: move to a basement or an interior room on the lowest floor of a sturdy building. Avoid windows."
            },
            {
                id: "test-2", event: "Winter Weather Advisory", kind: "advisory", severity: "Minor",
                ends: inHours(14), sender: "NWS Binghamton NY (SAMPLE)", area: "Steuben County",
                headline: "SAMPLE ONLY: Winter Weather Advisory.",
                description: "SAMPLE ONLY. Snow expected. Total snow accumulations of 2 to 4 inches.",
                instruction: "SAMPLE ONLY. Slow down and use caution while traveling."
            }
        ];
    }

    // ------------------------------------------------------
    // Fetch
    // ------------------------------------------------------
    async function check() {

        if (checking) return;
        checking = true;
        nextCheckAt = Date.now() + CHECK_EVERY_MS;

        try {

            if (!enabled()) {
                setAlerts([]);
                return;
            }

            if (inTest()) {
                setAlerts(sampleAlerts());
                // Come back when the test ends.
                nextCheckAt = testStarted + TEST_MS;
                return;
            }

            const place = getPlace();
            if (!place || !isFinite(place.latitude) || !isFinite(place.longitude)) return;

            const url = "https://api.weather.gov/alerts/active?point=" +
                Number(place.latitude).toFixed(4) + "," + Number(place.longitude).toFixed(4);

            const response = await fetch(url, { headers: { Accept: "application/geo+json" } });

            // Outside the US the NWS has no alerts: show none.
            if (response.status === 400 || response.status === 404) {
                setAlerts([]);
                return;
            }
            if (!response.ok) throw new Error("NWS alerts " + response.status);

            const data = await response.json();
            const now = Date.now();

            const list = (data.features || [])
                .filter(f => f.properties &&
                    f.properties.status === "Actual" &&
                    f.properties.messageType !== "Cancel")
                .map(fromNws)
                .filter(a => !a.ends || new Date(a.ends).getTime() > now);

            // The same event can be issued more than once (several
            // zones); keep one of each.
            const seen = {};
            setAlerts(list.filter(a => {
                const key = a.event + "|" + a.ends;
                if (seen[key]) return false;
                seen[key] = true;
                return true;
            }));
        }

        catch (err) {
            // Keep showing what we had; try again next round.
            console.log("Weather alerts unavailable:", err);
            nextCheckAt = Date.now() + 60 * 1000;
        }

        finally {
            checking = false;
        }
    }

    function setAlerts(list) {

        list.sort((a, b) => rank(b) - rank(a));

        // Drop alerts whose time has passed between checks.
        const now = Date.now();
        alerts = list.filter(a => !a.ends || new Date(a.ends).getTime() > now);

        render();

        const key = alerts.map(a => a.id).join(",");
        if (key !== lastKey) {
            lastKey = key;
            changeListeners.forEach(fn => { try { fn(alerts); } catch (e) { console.log(e); } });
        }
    }

    // ------------------------------------------------------
    // Display
    // ------------------------------------------------------
    const banner = document.getElementById("alert-banner");
    const detail = document.getElementById("alert-detail");
    const detailList = document.getElementById("alert-detail-list");

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function render() {

        if (!banner) return;

        document.body.classList.toggle("has-alert", alerts.length > 0);

        if (!alerts.length) {
            banner.hidden = true;
            if (detail) detail.hidden = true;
            return;
        }

        const top = alerts[0];
        banner.hidden = false;
        banner.className = "alert-banner alert-" + top.kind;

        banner.textContent = "";
        banner.appendChild(el("span", "alert-icon", top.kind === "warning" ? "⚠️" : top.kind === "watch" ? "👁" : "ℹ️"));
        banner.appendChild(el("span", "alert-event", top.event));
        const until = untilText(top.ends);
        if (until) banner.appendChild(el("span", "alert-until", until));
        if (alerts.length > 1) banner.appendChild(el("span", "alert-more", "+" + (alerts.length - 1) + " more"));

        if (detail && !detail.hidden) renderDetail();
    }

    function renderDetail() {

        if (!detailList) return;
        detailList.textContent = "";

        alerts.forEach(a => {
            const card = el("div", "alert-card alert-" + a.kind);
            card.appendChild(el("div", "alert-card-title", a.event));
            card.appendChild(el("div", "alert-card-meta",
                [untilText(a.ends), a.sender].filter(Boolean).join(" · ")));
            if (a.area) card.appendChild(el("div", "alert-card-area", a.area));
            if (a.description) card.appendChild(el("div", "alert-card-text", a.description));
            if (a.instruction) {
                card.appendChild(el("div", "alert-card-label", "WHAT TO DO"));
                card.appendChild(el("div", "alert-card-text", a.instruction));
            }
            detailList.appendChild(card);
        });
    }

    if (banner) {
        banner.addEventListener("click", (event) => {
            event.stopPropagation();
            if (!detail) return;
            renderDetail();
            detail.hidden = false;
        });
    }

    const closeBtn = document.getElementById("alert-detail-close");
    if (closeBtn) {
        closeBtn.addEventListener("click", (event) => {
            event.stopPropagation();
            detail.hidden = true;
        });
    }

    // ------------------------------------------------------
    // Timer: checks the wall clock every 20 seconds, so a
    // dropped timer on the Echo can't stop the checks.
    // ------------------------------------------------------
    setInterval(() => {
        if (Date.now() >= nextCheckAt) check();
        else if (alerts.length) setAlerts(alerts.slice());  // expire old ones
    }, 20 * 1000);

    window.SkyAlerts = {

        // getPlaceFn returns {latitude, longitude}; isEnabledFn
        // returns false when alerts are turned off in Settings.
        start(getPlaceFn, isEnabledFn) {
            getPlace = getPlaceFn || getPlace;
            enabled = isEnabledFn || enabled;
            check();
        },

        // Check now (location changed, or alerts turned on/off).
        refresh() {
            nextCheckAt = 0;
            check();
        },

        onChange(fn) {
            changeListeners.push(fn);
        },

        list() {
            return alerts.slice();
        },

        // A warning is active that's worth showing the radar for.
        stormActive() {
            return alerts.some(a => RADAR_EVENTS.includes(a.event));
        }
    };

})();
