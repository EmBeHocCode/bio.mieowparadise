/* Hide bundled identity artwork until the owner configuration has been checked. */
(() => {
    'use strict';
    const root = document.documentElement, key = 'bio_owner_images_v1';
    root.classList.add('owner-images-pending');
    let cached = null, completed = false, completing = false;
    const safe = value => {
        if (!value) return '';
        const u = new URL(value, document.baseURI);
        const local = u.protocol === 'http:' && (u.origin === location.origin || ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname));
        if (u.username || u.password || !(u.protocol === 'https:' || local || u.protocol === 'file:' && location.protocol === 'file:')) throw new Error('Invalid image');
        return u.href;
    };
    function snapshot(p) {
        const result = { avatar: safe(p.avatar), frame: safe(p.frame), focusAvatar: safe(p.focusAvatar) };
        if (!result.avatar || !result.focusAvatar) throw new Error('Missing image');
        return result;
    }
    try { cached = snapshot(JSON.parse(localStorage.getItem(key))); } catch { /* First visit uses the API or bundled fallback. */ }
    function applyCached() {
        if (!cached) return;
        const avatar = document.querySelector('img.avatar');
        if (avatar) { avatar.parentElement.querySelectorAll('source').forEach(source => source.remove()); avatar.src = cached.avatar; }
        const frame = document.querySelector('img.avatar-frame');
        if (frame) { frame.hidden = !cached.frame; if (cached.frame) frame.src = cached.frame; }
        const focus = document.querySelector('.discord-avatar'); if (focus) focus.src = cached.focusAvatar;
    }
    function reveal() {
        if (completed) return; completed = true; clearTimeout(failsafe);
        root.classList.remove('owner-images-pending');
        document.dispatchEvent(new Event('bio:ownerimagesready'));
    }
    function complete() {
        if (completed || completing) return;
        completing = true;
        document.querySelectorAll('img[data-owner-default-src]').forEach(img => {
            if (!img.hidden && !img.getAttribute('src')) img.src = img.dataset.ownerDefaultSrc;
        });
        const images = [...document.querySelectorAll('img.avatar, img.avatar-frame, .discord-avatar')].filter(img => !img.hidden);
        images.forEach(img => {
            if (img.complete && img.naturalWidth > 0) return;
            img.style.visibility = 'hidden';
            const loaded = () => { img.style.removeProperty('visibility'); img.removeEventListener('load', loaded); img.removeEventListener('error', loaded); };
            img.addEventListener('load', loaded); img.addEventListener('error', loaded);
        });
        const timeout = setTimeout(reveal, 1800);
        Promise.allSettled(images.map(img => img.decode?.())).finally(() => { clearTimeout(timeout); reveal(); });
    }
    const failsafe = setTimeout(() => {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', complete, { once: true }); else complete();
    }, 5500);
    window.MeowOwnerImages = {
        complete,
        remember(profile) { try { cached = snapshot(profile); localStorage.setItem(key, JSON.stringify(cached)); } catch { /* Storage is optional. */ } }
    };
    document.addEventListener('DOMContentLoaded', () => { applyCached(); if (cached || !window.MeowLiveContent) complete(); }, { once: true });
    window.addEventListener('pagehide', reveal, { once: true });
})();
