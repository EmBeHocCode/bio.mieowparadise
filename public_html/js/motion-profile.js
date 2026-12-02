/* Mobile defaults to quiet decoration; functional player/deck motion stays available. */
(() => {
    const mobile = matchMedia('(max-width: 767px), (pointer: coarse)');
    window.MeowMotionProfile = Object.freeze({ get lite() { return mobile.matches; } });
    function apply() {
        document.documentElement.dataset.motionProfile = mobile.matches ? 'lite' : 'full';
        document.dispatchEvent(new CustomEvent('bio:motionprofilechange', { detail: { lite: mobile.matches } }));
    }
    mobile.addEventListener('change', apply);
    apply();
})();
