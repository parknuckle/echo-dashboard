/* ==========================================================
   SkyPanel night mode

   Between the hours chosen in Settings, the screen turns into
   a dim clock with the current temperature on black: easy on
   the eyes in a dark bedroom, and kinder to old screens.

   - Tap the night screen to see the full dashboard for a
     minute; it then goes back to the night screen.
   - The clock drifts slowly so no pixels stay lit in one spot.
   - Weather alerts still show on top of the night screen.

   Testing: ?night=1 shows the night screen for 5 minutes.
   ========================================================== */
(function () {

    "use strict";

    const PEEK_MS = 60 * 1000;
    const DRIFT_EVERY_MS = 2 * 60 * 1000;

    const screen = document.getElementById("night");
    // ?night=1 previews night mode for 5 minutes.
    const forcedAt = /[?&]night=1/.test((window.SKYPANEL_ORIGINAL_SEARCH || location.search)) ? Date.now() : 0;
    const isForced = () => forcedAt && Date.now() - forcedAt < 5 * 60 * 1000;

    let settings = () => ({ enabled: false, start: 22, end: 6 });
    let suspended = () => false;
    let peekUntil = 0;
    let nextDriftAt = 0;
    let active = false;

    function hourLabel(hour) {
        const h = ((hour % 24) + 24) % 24;
        const suffix = h < 12 ? "AM" : "PM";
        const twelve = h % 12 === 0 ? 12 : h % 12;
        return twelve + " " + suffix;
    }

    // Is this hour inside the night window? Handles windows
    // that run past midnight (10 PM to 6 AM).
    function inWindow(date, start, end) {
        const hour = date.getHours();
        if (start === end) return false;
        return start < end
            ? hour >= start && hour < end
            : hour >= start || hour < end;
    }

    function shouldShow(now) {
        if (Date.now() < peekUntil) return false;
        if (suspended()) return false;
        if (isForced()) return true;
        const s = settings();
        return !!(s && s.enabled && inWindow(now, Number(s.start), Number(s.end)));
    }

    function drift() {
        const box = document.getElementById("night-box");
        if (!box) return;
        // Up to about 8% of the screen in any direction.
        const x = Math.round((Math.random() * 2 - 1) * 8);
        const y = Math.round((Math.random() * 2 - 1) * 8);
        box.style.transform = "translate(" + x + "vw, " + y + "vh)";
    }

    function tick() {

        if (!screen) return;

        const now = new Date();
        const show = shouldShow(now);

        if (show !== active) {
            active = show;
            screen.hidden = !show;
            document.body.classList.toggle("night-on", show);
            if (show) nextDriftAt = 0;
        }

        if (!show) return;

        const clock = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true });
        const parts = clock.split(" ");
        const t = document.getElementById("night-time");
        const a = document.getElementById("night-ampm");
        if (t) t.textContent = parts[0];
        if (a) a.textContent = parts[1] || "";

        const d = document.getElementById("night-date");
        if (d) d.textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });

        if (Date.now() >= nextDriftAt) {
            nextDriftAt = Date.now() + DRIFT_EVERY_MS;
            drift();
        }
    }

    // Tap: show the dashboard for a minute.
    if (screen) {
        screen.addEventListener("click", () => {
            peekUntil = Date.now() + PEEK_MS;
            tick();
        });
    }

    window.SkyNight = {

        // settingsFn returns {enabled, start, end};
        // suspendFn returns true while night mode should step
        // aside (a storm warning is showing the radar).
        start(settingsFn, suspendFn) {
            settings = settingsFn || settings;
            suspended = suspendFn || suspended;
            tick();
        },

        tick,

        update(data) {
            const temp = document.getElementById("night-temp");
            const icon = document.getElementById("night-icon");
            if (!temp || !data || !data.current) return;
            temp.textContent = data.current.temp !== null && data.current.temp !== undefined
                ? Math.round(data.current.temp) + "°" : "--°";
            if (icon && window.SkyNightIcon) icon.textContent = window.SkyNightIcon(data.current);
            const low = document.getElementById("night-low");
            if (low) low.textContent = data.today && data.today.low !== null && data.today.low !== undefined
                ? "Low " + Math.round(data.today.low) + "°" : "";
        },

        hourLabel,
        isActive: () => active
    };

})();
