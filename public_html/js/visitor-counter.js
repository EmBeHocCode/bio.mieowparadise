/* Count an anonymous browser once on the server, never add local reload counts. */
(() => {
    const idKey = 'bio_visitor_id_v1', countKey = 'bio_unique_visitors_v1', cookieName = 'bio_visitor_id';
    const validId = value => /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value || '');
    let started = false, timer = 0, request = null, endpoint = '', label = null, pendingId = null, paused = false;
    function identity() {
        let id;
        try { id = localStorage.getItem(idKey); } catch { /* Cookie can retain the ID. */ }
        if (!validId(id)) id = document.cookie.split(';').map(s => s.trim()).find(s => s.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
        if (!validId(id)) id = crypto.randomUUID?.();
        if (!validId(id)) return null;
        let persisted = false;
        try { localStorage.setItem(idKey, id); persisted = localStorage.getItem(idKey) === id; } catch { /* Storage may be blocked. */ }
        try { document.cookie = `${cookieName}=${id}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`; persisted ||= document.cookie.split(';').some(s => s.trim() === `${cookieName}=${id}`); } catch { /* Do not count an unstable identity. */ }
        return persisted ? id : null;
    }
    function paint(count) {
        if (!Number.isSafeInteger(count) || count < 0) return;
        label.textContent = count.toLocaleString(document.documentElement.lang || 'vi');
        label.dataset.count = String(count);
        try { localStorage.setItem(countKey, String(count)); } catch { /* Cached totals are optional. */ }
    }
    async function refresh(id = null) {
        clearTimeout(timer);
        if (!endpoint || document.hidden || request || paused) return;
        id ||= pendingId;
        const controller = new AbortController(); request = controller;
        const timeout = setTimeout(() => controller.abort(), 5000);
        try {
            const response = await fetch(endpoint, { method: id ? 'POST' : 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store', signal: controller.signal,
                ...(id ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visitorId: id }) } : {}) });
            if (response.ok) { paint((await response.json()).count); if (id) pendingId = null; }
        } catch { /* Keep the last confirmed global total; never invent a hit. */ }
        finally { clearTimeout(timeout); request = null; if (!document.hidden && !paused) timer = setTimeout(() => refresh(), 60000); }
    }
    async function start() {
        if (started) return; started = true;
        label = document.getElementById('view-count'); if (!label) return;
        try { const value = localStorage.getItem(countKey); if (value !== null) paint(Number(value)); } catch { /* Storage is optional. */ }
        if (!label.dataset.count) label.textContent = '—';
        const api = document.querySelector('meta[name="bio-content-api"]')?.content;
        try { endpoint = new URL('/api/public/visits', api).href; } catch { return; }
        // Serialize first-use identity across tabs on browsers with Web Locks.
        let id = null;
        try { id = navigator.locks ? await navigator.locks.request(idKey, identity) : identity(); } catch { /* Read-only count when identity cannot persist. */ }
        pendingId = id;
        const register = () => refresh();
        if (document.hidden) document.addEventListener('visibilitychange', register, { once: true }); else void register();
        document.addEventListener('visibilitychange', () => { clearTimeout(timer); if (!document.hidden) void refresh(); });
        window.addEventListener('pagehide', () => { paused = true; clearTimeout(timer); request?.abort(); });
        window.addEventListener('pageshow', event => { paused = false; if (event.persisted) void refresh(); });
    }
    window.MeowVisitorCounter = { start };
})();
