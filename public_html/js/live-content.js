/* Optional owner CMS. The bundled site remains usable when the API is offline. */
(() => {
    'use strict';
    const endpoint = document.querySelector('meta[name="bio-content-api"]')?.content;
    let base;
    try { base = new URL(endpoint); if (!['https:', 'http:'].includes(base.protocol)) return; } catch { return; }
    let config = null, version = '', pending = null, events = null, disposed = false;
    const cacheKey = `bio_public_site_v1:${base.origin}`;
    const fingerprints = new Map();
    const imageWatchers = new Map();
    function watchProfileImage(image, frame, key) {
        if (!imageWatchers.has(image)) imageWatchers.set(image, window.MeowImageFraming.watch(image, frame, () => config.profile.imageAdjustments?.[key] || { fit: key === 'frame' ? 'contain' : 'cover' }, key === 'frame'));
        imageWatchers.get(image).update();
    }
    const api = { ready: null, get config() { return config; }, refresh };
    window.MeowLiveContent = api;
    const signal = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
    const url = value => {
        if (!value) return '';
        try {
            const result = new URL(value, document.baseURI);
            return ['https:', 'mailto:', 'tel:'].includes(result.protocol) || result.origin === location.origin || result.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(result.hostname) ? result.href : '';
        } catch { return ''; }
    };
    const node = (tag, className, text) => {
        const el = document.createElement(tag); if (className) el.className = className;
        if (text !== undefined) el.textContent = text; return el;
    };
    const icon = value => node('i', /^(?:fa[sbr]?|fa-solid|fa-brands) fa-[a-z0-9-]+$/.test(value) ? value : 'fas fa-link');
    const language = () => document.documentElement.lang === 'en' ? 'en' : 'vi';
    function localized(el, value) {
        el.dataset.cmsVi = value.vi; el.dataset.cmsEn = value.en;
        el.removeAttribute('data-vi'); el.removeAttribute('data-en');
        el.textContent = value[language()]; return el;
    }
    function translate() {
        document.querySelectorAll('[data-cms-vi]').forEach(el => { el.textContent = el.dataset[language() === 'en' ? 'cmsEn' : 'cmsVi']; });
    }
    function changed(key, value, work) {
        const hash = JSON.stringify(value); if (fingerprints.get(key) === hash) return;
        work(); fingerprints.set(key, hash);
    }
    function actions(items) {
        const container = node('div', 'project-actions');
        for (const item of items) {
            const href = url(item.url), a = node(href ? 'a' : 'span', `project-action-link${href ? '' : ' is-disabled'}`);
            if (href) { a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
            a.append(icon(item.icon), localized(node('span'), item.label)); container.append(a);
        }
        return container;
    }
    function renderCards(key, selector) {
        changed(key, config[key], () => {
            const container = document.querySelector(selector); if (!container) return;
            container.replaceChildren(...config[key].map(item => {
                const card = node('div', 'service-card glass-card fade-up'), badge = node('div', 'service-icon');
                badge.append(icon(item.icon)); card.append(badge, localized(node('h3'), item.title), localized(node('p'), item.description)); return card;
            }));
            signal('bio:contentcardschange');
        });
    }
    function renderProjects(key, selector) {
        changed(key, config[key], () => {
            const container = document.querySelector(selector); if (!container) return;
            container.replaceChildren(...config[key].map(item => {
                const card = node('div', 'project-item glass-card hover-glow fade-up');
                const main = node('div', 'project-main-flex'), content = node('div', 'project-content');
                let logo;
                if (url(item.image)) { logo = node('img', 'project-logo'); logo.src = url(item.image); logo.alt = item.title; logo.loading = 'lazy'; }
                else { logo = node('div', 'project-logo'); logo.style.cssText = 'display:grid;place-items:center'; logo.append(icon(item.icon || 'fas fa-code')); }
                const row = node('div', 'project-title-row'), title = node('h3', 'project-title');
                title.append(node('span', key === 'projects' ? 'shiny-text shiny-text--project' : '', item.title));
                row.append(title, node('span', 'role-badge', item.badge));
                content.append(row, localized(node('p', 'project-desc'), item.description));
                if (item.details?.length) {
                    const details = node('div', 'project-meta-grid');
                    item.details.forEach(d => { const part = node('span'); part.append(node('strong', '', d.label), document.createTextNode(' '), localized(node('span'), d.value)); details.append(part); });
                    content.append(details);
                }
                content.append(actions(item.actions)); main.append(logo, content); card.append(main); return card;
            }));
            signal('bio:contentcardschange');
        });
    }
    function applyIdentity() {
        const p = config.profile;
        changed('profile', p, () => {
            signal('bio:identitybeforechange'); window.MeowIdentity = Object.freeze({ ...p });
            document.querySelector('link[rel="canonical"]')?.setAttribute('href', url(p.website));
            document.querySelector('meta[property="og:url"]')?.setAttribute('content', url(p.website));
            document.querySelectorAll('[data-identity]').forEach(el => {
                if (p[el.dataset.identity] !== undefined) el.textContent = p[el.dataset.identity];
                if (el.classList.contains('shiny-text--identity')) el.setAttribute('aria-label', p.displayName);
            });
            const avatar = document.querySelector('img.avatar');
            const adjust = p.imageAdjustments || {};
            if (avatar) {
                avatar.parentElement.querySelectorAll('source').forEach(source => source.remove()); avatar.src = url(p.avatar); avatar.alt = `${p.displayName} Avatar`;
                avatar.style.setProperty('--owner-image-zoom', String(adjust.avatar?.scale ?? 1));
                avatar.style.objectFit = adjust.avatar?.fit || 'cover';
                watchProfileImage(avatar, avatar.parentElement, 'avatar');
            }
            const frame = document.querySelector('img.avatar-frame');
            if (frame) { frame.hidden = !p.frame; if (p.frame) frame.src = url(p.frame); frame.style.setProperty('--owner-frame-zoom', String(adjust.frame?.scale ?? 1)); frame.style.objectFit = adjust.frame?.fit || 'contain'; watchProfileImage(frame, frame.parentElement, 'frame'); }
            const focus = document.querySelector('.discord-avatar');
            if (focus) {
                if (!focus.parentElement.classList.contains('owner-focus-crop')) { const crop = node('span', 'owner-focus-crop'); focus.before(crop); crop.append(focus); }
                focus.src = url(p.focusAvatar); focus.style.setProperty('--owner-image-zoom', String(adjust.focusAvatar?.scale ?? 1)); focus.style.objectFit = adjust.focusAvatar?.fit || 'cover';
                watchProfileImage(focus, focus.parentElement, 'focusAvatar');
            }
            signal('bio:identitychange');
            window.MeowOwnerImages?.remember(p);
        });
    }
    function appearance() {
        const a = config.appearance;
        changed('appearance', a, () => {
            try { if (!localStorage.getItem('theme_accent') && typeof applyAccentTheme === 'function') currentAccentTheme = applyAccentTheme(a.accentColor); } catch { /* Saved visitor choice wins. */ }
            try { if (!localStorage.getItem('lang') && typeof updateLanguage === 'function') updateLanguage(a.defaultLanguage); } catch { /* Static language remains usable. */ }
            try { localStorage.setItem('bio_owner_intro_disabled', a.introEnabled ? '0' : '1'); } catch { /* Cache is optional. */ }
            document.getElementById('global-letter-glitch')?.style.setProperty('opacity', String(a.backgroundOpacity));
            document.getElementById('section-particles')?.style.setProperty('opacity', String(a.particlesOpacity));
            const lyricSize = Math.max(12, Math.min(32, Number(a.musicLyricSize) || 18));
            document.documentElement.style.setProperty('--music-lyric-size', `${lyricSize}px`);
            signal('bio:appearancechange', a);
        });
    }
    function apply(next) {
        if (!next || next.schemaVersion !== 1 || !next.profile || !next.music || !next.content) throw new Error('Invalid CMS data');
        config = next; applyIdentity();
        for (const field of window.MEOW_CONTENT_FIELDS || []) {
            const value = config.content[field.id]; if (!value) continue;
            changed(`content:${field.id}`, value, () => {
                const el = document.querySelector(field.selector); if (!el) return;
                if (field.id === 'profile.status') {
                    el.replaceChildren(node('span', 'status-dot'), localized(node('span'), value));
                    el.removeAttribute('data-vi'); el.removeAttribute('data-en');
                } else { localized(el, value); el.style.whiteSpace = 'pre-line'; }
            });
        }
        renderCards('services', '#services .services-grid'); renderCards('focus', '#focus .services-grid');
        renderProjects('projects', '#experience .project-list'); renderProjects('connections', '#connect .project-list');
        changed('tools', config.tools, () => {
            const host = document.querySelector('#skills .tech-icons'); if (!host || !config.tools) return;
            host.replaceChildren(...config.tools.map(t => { const el = node('div', 'tech-item'); el.append(icon(t.icon), node('span', '', t.title)); return el; }));
        });
        changed('skills', config.skills, () => {
            const host = document.querySelectorAll('#skills .skill-box')[1]; if (!host) return;
            host.querySelectorAll('.skill-bar-item').forEach(el => el.remove());
            config.skills.forEach(s => {
                const item = node('div', 'skill-bar-item'), label = node('div', 'skill-label');
                label.append(localized(node('span'), s.title), localized(node('span', 'skill-level'), s.level));
                const track = node('div', 'skill-track'), fill = node('div', 'skill-fill');
                fill.dataset.progress = String(s.progress); fill.style.width = `${s.progress}%`; track.append(fill); item.append(label, track); host.append(item);
            });
        });
        changed('links', config.links, () => {
            const host = document.querySelector('.social-links'); if (!host) return;
            host.replaceChildren(...config.links.map(l => {
                const a = node('a', 'social-btn'); a.href = url(l.url); a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', l.label); a.title = l.label; a.append(icon(l.icon)); return a;
            }));
            const facebook = config.links.find(l => /facebook\.com/i.test(l.url));
            if (facebook) document.querySelectorAll('a.dock-item[href*="facebook.com"]').forEach(a => { a.href = url(facebook.url); });
        });
        changed('covers', config.covers, () => signal('bio:coverschange', config.covers));
        changed('music', config.music, () => {
            window.MEOW_MUSIC_LIBRARY = config.music; signal('bio:musiclibrarychange', config.music);
        });
        appearance(); translate(); signal('bio:contentchange', { version });
    }
    async function refresh() {
        if (pending || disposed) return pending;
        pending = (async () => {
            const abort = new AbortController(), timeout = setTimeout(() => abort.abort(), 3500);
            try {
                const response = await fetch(new URL('/api/public/site', base), { cache: 'no-store', signal: abort.signal, credentials: 'omit' });
                if (!response.ok) throw new Error('CMS unavailable');
                const data = await response.json();
                if (!disposed && (String(data.version) !== version || !config)) {
                    apply(data.config); version = String(data.version);
                    try { localStorage.setItem(cacheKey, JSON.stringify(data)); } catch { /* Storage is optional. */ }
                }
            } catch { /* Keep bundled content or the last valid version. */ }
            finally { clearTimeout(timeout); pending = null; }
        })();
        return pending;
    }
    function connect() {
        if (disposed || document.hidden || events || !window.EventSource) return;
        events = new EventSource(new URL('/api/public/events', base));
        events.onmessage = refresh; events.addEventListener('version', refresh); events.onopen = refresh;
    }
    function disconnect() { events?.close(); events = null; }
    document.addEventListener('bio:languagechange', translate);
    document.addEventListener('visibilitychange', () => { if (document.hidden) disconnect(); else { refresh(); connect(); } });
    window.addEventListener('pagehide', () => { disposed = true; disconnect(); imageWatchers.forEach(w => w.dispose()); imageWatchers.clear(); });
    window.addEventListener('pageshow', event => { if (event.persisted) { disposed = false; fingerprints.delete('profile'); if (config) applyIdentity(); refresh(); connect(); } });
    // Defers application until the existing script initializers are installed.
    api.ready = new Promise(resolve => document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', resolve, { once: true }) : resolve()).then(() => {
        // Use the last published public configuration immediately. Refresh still
        // runs on every visit; it preserves the active song when unchanged.
        try {
            const saved = JSON.parse(localStorage.getItem(cacheKey));
            if (saved?.config) { apply(saved.config); version = String(saved.version); window.MeowOwnerImages?.complete(); }
        } catch { /* A missing/invalid cache falls back to bundled content. */ }
        return refresh();
    }).then(() => { window.MeowOwnerImages?.complete(); connect(); });
})();
