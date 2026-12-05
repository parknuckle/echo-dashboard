/* ==========================================================
   SkyPanel: automatic updates

   A screen left on for weeks keeps running the code it loaded.
   Every 30 minutes this checks whether skypanel.net has a newer
   version (it reads the "Version x.y.z" label from a fresh copy
   of the page), and if so reloads quietly when it's a good time:

   - nobody has touched the screen for 2 minutes,
   - Settings, a setup screen or an alert's details aren't open,
   - and, if the screen is in fullscreen (which a reload ends on
     an Echo until it's tapped), only between 2 and 5 AM, or once
     the update has been waiting a full day.

   The same version is never retried more than once an hour, so
   a slow-to-update server can't cause a reload loop.
   ========================================================== */
(function () {

    "use strict";

    const CHECK_EVERY_MS = 30 * 60 * 1000;
    const IDLE_MS = 2 * 60 * 1000;
    const TRIED_KEY = "skyPanelUpdateTried";

    let nextCheckAt = Date.now() + 60 * 1000;   // first check after a minute
    let lastTouch = Date.now();
    let available = null;        // newer version waiting, e.g. "1.7.1"
    let availableSince = 0;
    let lastChecked = 0;

    function runningVersion() {
        const labels = document.querySelectorAll(".settings-value");
        for (const el of labels) {
            const m = /Version (\d+\.\d+\.\d+)/.exec(el.textContent);
            if (m) return m[1];
        }
        return null;
    }

    // 1 if a is newer than b, -1 if older, 0 if the same.
    function compare(a, b) {
        const pa = a.split(".").map(Number);
        const pb = b.split(".").map(Number);
        for (let i = 0; i < 3; i++) {
            if ((pa[i] || 0) > (pb[i] || 0)) return 1;
            if ((pa[i] || 0) < (pb[i] || 0)) return -1;
        }
        return 0;
    }

    async function check() {

        nextCheckAt = Date.now() + CHECK_EVERY_MS;

        const running = runningVersion();
        if (!running) return;

        try {
            const response = await fetch(location.pathname + "?update-check=" + Date.now(), {
                cache: "no-store"
            });
            if (!response.ok) return;
            const page = await response.text();
            const m = /Version (\d+\.\d+\.\d+)/.exec(page);
            lastChecked = Date.now();
            if (!m) return;

            if (compare(m[1], running) > 0) {
                if (available !== m[1]) {
                    available = m[1];
                    availableSince = Date.now();
                }
            } else {
                available = null;
            }
        } catch (err) {
            // Offline for a moment; try again next round.
        }

        showStatus();
    }

    function busy() {
        const open = id => {
            const el = document.getElementById(id);
            return el && el.style.display && el.style.display !== "none";
        };
        const detail = document.getElementById("alert-detail");
        return open("settings-overlay") ||
            open("welcome-overlay") ||
            (detail && !detail.hidden);
    }

    function goodTime() {
        if (Date.now() - lastTouch < IDLE_MS) return false;
        if (busy()) return false;
        if (!document.fullscreenElement) return true;
        const hour = new Date().getHours();
        return (hour >= 2 && hour < 5) ||
            Date.now() - availableSince > 24 * 60 * 60 * 1000;
    }

    function triedRecently(version) {
        try {
            const tried = JSON.parse(localStorage.getItem(TRIED_KEY) || "null");
            return tried && tried.version === version &&
                Date.now() - tried.at < 60 * 60 * 1000;
        } catch (e) {
            return false;
        }
    }

    function maybeReload() {
        if (!available || triedRecently(available) || !goodTime()) return;
        try {
            localStorage.setItem(TRIED_KEY, JSON.stringify({ version: available, at: Date.now() }));
        } catch (e) {}
        location.reload();
    }

    function showStatus() {
        const el = document.getElementById("update-status");
        if (!el) return;
        if (available) {
            el.textContent = "Version " + available + " ready, installs soon";
        } else if (lastChecked) {
            el.textContent = "Automatic (checked " + new Date(lastChecked)
                .toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + ")";
        } else {
            el.textContent = "Automatic";
        }
    }

    ["pointerdown", "keydown"].forEach(type =>
        document.addEventListener(type, () => { lastTouch = Date.now(); }, true));

    // Wall-clock timer, so a dropped timer on the Echo can't stop it.
    setInterval(() => {
        if (Date.now() >= nextCheckAt) check();
        maybeReload();
    }, 30 * 1000);

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") nextCheckAt = 0;
    });

    showStatus();

    window.SkyUpdate = {
        check,
        compare,
        status: () => ({ running: runningVersion(), available, availableSince, lastChecked })
    };

})();
