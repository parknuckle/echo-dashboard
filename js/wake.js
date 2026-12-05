/* ==========================================================
   SkyPanel: keep the screen on

   Asks the device to keep its screen on while SkyPanel is
   showing (the browser's Screen Wake Lock feature), so tablets
   don't go to sleep. The device lets go automatically when the
   page is hidden, so we ask again when SkyPanel comes back.

   Works in current Chrome, Edge, Silk, Samsung Internet and
   Safari (iOS/iPadOS 16.4 and newer). Older devices just
   ignore it; the setup page covers their screen settings.
   ========================================================== */
(function () {

    "use strict";

    if (!("wakeLock" in navigator)) return;

    let lock = null;

    async function keepOn() {
        if (lock || document.visibilityState !== "visible") return;
        try {
            lock = await navigator.wakeLock.request("screen");
            lock.addEventListener("release", () => { lock = null; });
        } catch (err) {
            // Not allowed right now (battery saver, or some browsers
            // want a tap first). The next tap or return tries again.
            lock = null;
        }
    }

    keepOn();
    document.addEventListener("visibilitychange", keepOn);
    document.addEventListener("click", keepOn);
    // Safety net: some devices drop the lock without telling us.
    setInterval(keepOn, 60 * 1000);

    window.SkyWake = { isOn: () => !!lock };

})();
