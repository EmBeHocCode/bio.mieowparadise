/* The same profile moves between a centered overview and the existing sidebar. */
(() => {
    const root = document.documentElement;
    const sectionIds = new Set(['about', 'services', 'skills', 'focus', 'experience', 'connect']);
    let detailed = false, musicHidden = true, musicLayout = 'album', profileCollapsed = false;
    root.dataset.profileView = detailed ? 'details' : 'overview';
    root.dataset.overviewMusic = musicHidden ? 'hidden' : 'shown';
    root.dataset.musicLayout = musicLayout;
    root.dataset.overviewProfile = 'shown';
    const events = new AbortController(), reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const animations = new Set();
    let profile, main, deck, revision = 0;
    const on = (target, name, fn, options = {}) => target.addEventListener(name, fn, { ...options, signal: events.signal });
    const animate = (node, frames, options) => {
        const animation = node.animate(frames, options); animations.add(animation);
        animation.finished.catch(() => {}).finally(() => { animations.delete(animation); animation.cancel(); });
        return animation;
    };
    const cancel = () => { deck?.cancel(); animations.forEach(a => a.cancel()); animations.clear(); root.classList.remove('profile-layout-moving'); };
    function labels() {
        document.getElementById('overview-music')?.setAttribute('aria-label', root.lang.startsWith('en') ? 'Compact music player' : 'Trình phát nhạc gọn');
        document.querySelectorAll('.nav-menu .nav-link').forEach(link => {
            const label = link.textContent.replace(/\s+/g, ' ').trim();
            link.dataset.navLabel = label;
            link.setAttribute('aria-label', label);
            link.removeAttribute('title');
        });
        document.querySelectorAll('.profile-view-toggle').forEach(button => button.setAttribute('aria-expanded', String(detailed)));
        const english = root.lang.startsWith('en');
        document.querySelectorAll('.profile-card-grip').forEach(grip => {
            const toMusic = grip.dataset.cardTarget === 'music';
            const label = english ? (toMusic ? 'Drag up or click for Now Playing' : 'Drag down or click for Profile') : (toMusic ? 'Kéo lên hoặc bấm để xem nhạc' : 'Kéo xuống hoặc bấm để xem hồ sơ');
            grip.setAttribute('aria-label', label); grip.dataset.gripLabel = label;
        });
        const focusMusic = document.querySelector('.profile-focus-music');
        if (focusMusic) {
            const label = english ? 'Collapse profile, focus on music' : 'Thu gọn hồ sơ, chỉ xem nhạc';
            focusMusic.setAttribute('aria-label', label); focusMusic.title = label;
            focusMusic.setAttribute('aria-expanded', String(!profileCollapsed));
        }
        const restoreProfile = document.querySelector('.profile-restore');
        if (restoreProfile) {
            const label = english ? 'Show profile' : 'Hiện hồ sơ';
            restoreProfile.querySelector('span').textContent = label;
            restoreProfile.setAttribute('aria-label', label); restoreProfile.title = label;
            restoreProfile.setAttribute('aria-expanded', String(!profileCollapsed));
        }
        document.querySelectorAll('.profile-music-toggle').forEach(button => {
            const hiding = button.dataset.musicAction === 'hide';
            const label = english ? (hiding ? 'Hide music' : 'Show music') : (hiding ? 'Ẩn nhạc' : 'Hiện nhạc');
            button.querySelector('span').textContent = label;
            button.setAttribute('aria-label', label);
            button.setAttribute('aria-expanded', String(!musicHidden));
        });
        document.querySelectorAll('.profile-music-layout-toggle').forEach(button => {
            const label = english ? (musicLayout === 'album' ? 'Compact' : 'Artwork') : (musicLayout === 'album' ? 'Dạng gọn' : 'Bìa lớn');
            button.querySelector('span').textContent = label;
            button.setAttribute('aria-label', label);
            button.setAttribute('aria-pressed', String(musicLayout === 'album'));
            button.querySelector('i').className = musicLayout === 'album' ? 'fas fa-compress' : 'fas fa-record-vinyl';
        });
        const span = document.querySelector('.profile-view-label');
        if (span) {
            span.dataset.vi = detailed ? 'Thu gọn hồ sơ' : 'Xem chi tiết';
            span.dataset.en = detailed ? 'Compact profile' : 'View details';
            span.textContent = root.lang.startsWith('en') ? span.dataset.en : span.dataset.vi;
            span.nextElementSibling.className = detailed ? 'fas fa-compress' : 'fas fa-arrow-up-right-from-square';
        }
        document.querySelectorAll('.profile-actions button, .overview-music-actions button').forEach(button => {
            const label = button.matches('.profile-view-toggle') ? button.textContent.replace(/\s+/g, ' ').trim() : button.getAttribute('aria-label');
            if (label) { button.dataset.controlLabel = label; button.setAttribute('aria-label', label); }
            button.removeAttribute('title');
        });
    }
    function reflect() {
        root.dataset.profileView = detailed ? 'details' : 'overview';
        root.dataset.overviewMusic = musicHidden ? 'hidden' : 'shown';
        root.dataset.musicLayout = musicLayout;
        root.dataset.overviewProfile = profileCollapsed ? 'hidden' : 'shown';
        if (profile) { profile.hidden = !detailed && profileCollapsed; profile.inert = profile.hidden; profile.setAttribute('aria-hidden', String(profile.hidden)); }
        if (main) { main.hidden = !detailed; main.inert = !detailed; }
        const player = document.getElementById('overview-music');
        if (player) { player.hidden = detailed || musicHidden; player.inert = detailed || musicHidden; player.setAttribute('aria-hidden', String(player.hidden)); }
        const restore = document.querySelector('.profile-actions .profile-music-toggle');
        if (restore) restore.hidden = detailed || !musicHidden;
        const focusMusic = document.querySelector('.profile-focus-music');
        if (focusMusic) focusMusic.hidden = detailed;
        const restoreProfile = document.querySelector('.profile-restore');
        if (restoreProfile) restoreProfile.hidden = detailed || !profileCollapsed;
        labels();
        deck?.sync();
    }
    async function changeLayout(update, { target = null, motion = true, focus = null } = {}) {
        if (!profile || !main) return;
        const token = ++revision, old = profile.getBoundingClientRect();
        const player = document.getElementById('overview-music');
        const oldPlayer = player && !player.hidden ? player.getBoundingClientRect() : null;
        const before = `${detailed}/${musicHidden}/${musicLayout}/${profileCollapsed}`;
        cancel(); update();
        profileCollapsed = !detailed && !musicHidden;
        const changed = before !== `${detailed}/${musicHidden}/${musicLayout}/${profileCollapsed}`;
        if (changed) window.scrollTo({ top: 0, behavior: 'instant' });
        reflect(); profile.classList.add('in-view');
        document.dispatchEvent(new CustomEvent('bio:profileviewchange', { detail: { detailed, musicHidden, musicLayout, profileCollapsed } }));
        if (focus) document.querySelector(focus)?.focus({ preventScroll: true });
        if (target && typeof window.expandSectionById === 'function') window.expandSectionById(target);
        if (changed && motion && !reduced.matches) {
            const pending = [];
            const box = profile.getBoundingClientRect();
            root.classList.add('profile-layout-moving');
            if (box.width && box.height) {
                const from = old.width && old.height && old.bottom > 0 && old.top < innerHeight ?
                    `translate(${old.x - box.x}px,${old.y - box.y}px) scale(${old.width / box.width},${old.height / box.height})` : 'translateY(10px) scale(.98)';
                const movement = animate(profile, [
                    { transform: from, transformOrigin: '0 0' },
                    { transform: 'none', transformOrigin: '0 0' }
                ], { duration: 560, easing: 'cubic-bezier(.22,1,.36,1)' });
                for (const child of profile.children) animate(child, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 100, fill: 'backwards', easing: 'ease-out' });
                pending.push(movement.finished.catch(() => {}));
            }
            const incoming = detailed ? main : player;
            if (incoming && !incoming.hidden) {
                const next = incoming.getBoundingClientRect();
                const from = !detailed && oldPlayer?.width && next.width ?
                    `translate(${oldPlayer.x - next.x}px,${oldPlayer.y - next.y}px) scale(${oldPlayer.width / next.width},${oldPlayer.height / next.height})` : 'translateY(10px)';
                const movement = animate(incoming, [{ opacity: .35, transform: from, transformOrigin: '0 0' }, { opacity: 1, transform: 'none', transformOrigin: '0 0' }], { duration: 460, easing: 'cubic-bezier(.22,1,.36,1)' });
                pending.push(movement.finished.catch(() => {}));
            }
            await Promise.all(pending);
        }
        if (token !== revision) return;
        root.classList.remove('profile-layout-moving');
        document.dispatchEvent(new Event('bio:profileviewsettled'));
        if (target && detailed) {
            const section = document.getElementById(target);
            section?.scrollIntoView({ behavior: reduced.matches ? 'instant' : 'smooth', block: 'start' });
        }
    }
    const setDetails = (value, options) => changeLayout(() => { detailed = value; }, options);
    const setMusicHidden = (value, options) => !detailed && deck ? deck.show(value ? 'profile' : 'music', options) : changeLayout(() => { musicHidden = value; }, options);
    const setProfileCollapsed = (value, options) => setMusicHidden(!value, options);
    const setMusicLayout = (value, options) => changeLayout(() => { musicLayout = value === 'album' ? 'album' : 'classic'; }, options);
    window.MeowProfileLayout = { setDetails, setMusicHidden, setMusicLayout, setProfileCollapsed, get detailed() { return detailed; }, get musicHidden() { return musicHidden; }, get musicLayout() { return musicLayout; }, get profileCollapsed() { return profileCollapsed; } };
    on(document, 'DOMContentLoaded', () => {
        profile = document.querySelector('.profile-card'); main = document.getElementById('profile-details');
        reflect(); profile?.classList.add('in-view');
        deck = window.createProfileCardDeck?.({
            host: profile?.closest('.profile-card-deck'), profile, player: document.getElementById('overview-music'),
            getActive: () => musicHidden ? 'profile' : 'music', enabled: () => !detailed,
            commit(card) {
                musicHidden = card === 'profile'; profileCollapsed = !musicHidden;
                reflect();
                document.dispatchEvent(new CustomEvent('bio:profileviewchange', { detail: { detailed, musicHidden, musicLayout, profileCollapsed } }));
            }
        });
        on(document, 'click', event => {
            const profileToggle = event.target.closest('.profile-focus-music, .profile-restore');
            if (profileToggle && !detailed) {
                event.preventDefault();
                const collapse = profileToggle.classList.contains('profile-focus-music');
                void setProfileCollapsed(collapse, { focus: collapse ? '#overview-music > .profile-card-grip' : '#profile-summary > .profile-card-grip' });
                return;
            }
            if (event.target.closest('.profile-music-layout-toggle') && !detailed) {
                event.preventDefault();
                void setMusicLayout(musicLayout === 'album' ? 'classic' : 'album');
                return;
            }
            const musicButton = event.target.closest('.profile-music-toggle');
            if (musicButton && !detailed) {
                event.preventDefault();
                const hide = musicButton.dataset.musicAction === 'hide';
                void setMusicHidden(hide, { focus: hide ? '.profile-actions .profile-music-toggle' : '.overview-music-heading .profile-music-toggle' });
                return;
            }
            const button = event.target.closest('.profile-view-toggle');
            if (button) {
                event.preventDefault();
                if (detailed && main.contains(document.activeElement)) document.querySelector('.profile-actions .profile-view-toggle')?.focus({ preventScroll: true });
                const target = !detailed && sectionIds.has(location.hash.slice(1)) ? location.hash.slice(1) : null;
                void setDetails(!detailed, { target });
                if (!detailed && location.hash) history.replaceState(null, '', location.pathname + location.search);
                return;
            }
            const link = event.target.closest('a[href^="#"]');
            const id = link?.getAttribute('href')?.slice(1);
            if ((!detailed || root.classList.contains('profile-layout-moving')) && sectionIds.has(id)) {
                event.preventDefault(); event.stopImmediatePropagation();
                history.pushState(null, '', '#' + id); void setDetails(true, { target: id });
            }
        }, { capture: true });
    }, { once: true });
    on(document, 'bio:languagechange', labels);
    on(window, 'popstate', () => { const id = location.hash.slice(1); void setDetails(sectionIds.has(id), { target: sectionIds.has(id) ? id : null }); });
    on(reduced, 'change', cancel);
    on(window, 'resize', cancel);
    on(window, 'pagehide', cancel);
})();
