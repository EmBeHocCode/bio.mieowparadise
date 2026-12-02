/* One live card stage. Drag only the grip; audio and player nodes stay intact. */
(() => {
    window.createProfileCardDeck = ({ host, profile, player, getActive, enabled, commit }) => {
        if (!host || !profile || !player) return null;
        const root = document.documentElement, cards = { profile, music: player };
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        const events = new AbortController();
        let session = null, gesture = null, frame = 0, suppressClickUntil = 0;
        const on = (node, type, fn, options = {}) => node.addEventListener(type, fn, { ...options, signal: events.signal });
        const preview = () => document.dispatchEvent(new Event('bio:cardpreviewchange'));
        const settled = () => document.dispatchEvent(new Event('bio:profileviewsettled'));
        function sync() {
            if (session) return;
            if (!enabled()) { host.style.removeProperty('height'); return; }
            const height = cards[getActive()].offsetHeight;
            if (height) host.style.height = `${height}px`;
        }
        function values(state, progress) {
            const direction = state.from === 'profile' ? -1 : 1;
            // A shallow card turn, with no perspective/hover deformation at rest.
            return {
                outgoing: { transform: `translateY(${direction * 64 * progress}px) scale(${1 - .085 * progress}) rotateX(${-direction * 3 * progress}deg)`, opacity: String(1 - progress) },
                incoming: { transform: `translateY(${-direction * 96 * (1 - progress)}px) scale(${.94 + .06 * progress}) rotateX(${direction * 3 * (1 - progress)}deg)`, opacity: String(progress) },
                height: `${state.fromHeight + (state.toHeight - state.fromHeight) * progress}px`
            };
        }
        function paint(progress) {
            if (!session) return;
            session.progress = Math.max(0, Math.min(1, progress));
            const value = values(session, session.progress);
            Object.assign(cards[session.from].style, value.outgoing);
            Object.assign(cards[session.to].style, value.incoming);
            host.style.height = value.height;
        }
        function clear() {
            cancelAnimationFrame(frame); frame = 0;
            const previous = session; session = null;
            previous?.animations.forEach(animation => animation.cancel());
            host.classList.remove('card-deck-switching', 'card-deck-dragging');
            root.classList.remove('profile-layout-moving');
            delete root.dataset.cardPreview;
            for (const card of Object.values(cards)) {
                card.style.removeProperty('transform'); card.style.removeProperty('opacity');
            }
            preview(); sync();
            return previous;
        }
        function cancel() {
            if (gesture) {
                const previous = gesture; gesture = null;
                suppressClickUntil = performance.now() + 400;
                if (previous.grip.hasPointerCapture(previous.id)) previous.grip.releasePointerCapture(previous.id);
            }
            if (!session) { sync(); return; }
            const previous = clear(); previous.resolve?.(false); settled();
        }
        function prepare(to) {
            const from = getActive();
            if (from === to || !enabled()) return null;
            const fromHeight = cards[from].offsetHeight;
            host.style.height = `${fromHeight}px`;
            session = { from, to, fromHeight, toHeight: fromHeight, progress: 0, animations: [], resolve: null, settling: false };
            host.classList.add('card-deck-switching'); root.classList.add('profile-layout-moving');
            root.dataset.cardPreview = 'music';
            preview(); // Prepare the shared player before measuring the incoming card.
            session.toHeight = cards[to].offsetHeight;
            paint(0);
            return session;
        }
        async function finish(accept, { focus = null } = {}) {
            const state = session;
            if (!state || state.settling) return false;
            state.settling = true; host.classList.remove('card-deck-dragging');
            cancelAnimationFrame(frame); frame = 0;
            const destination = accept ? 1 : 0;
            const first = values(state, state.progress), last = values(state, destination);
            if (!reduced.matches) {
                const options = { duration: Math.max(170, Math.round(430 * Math.abs(destination - state.progress))), easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' };
                state.animations = [
                    cards[state.from].animate([first.outgoing, last.outgoing], options),
                    cards[state.to].animate([first.incoming, last.incoming], options),
                    host.animate([{ height: first.height }, { height: last.height }], options)
                ];
                await Promise.all(state.animations.map(animation => animation.finished.catch(() => {})));
            }
            if (session !== state) return false;
            const moveFocus = cards[state.from].contains(document.activeElement);
            if (accept) commit(state.to);
            const previous = clear();
            const focusTarget = focus && document.querySelector(focus);
            if (accept && focusTarget && !focusTarget.closest('[hidden], [inert]')) focusTarget.focus({ preventScroll: true });
            else if (accept && moveFocus) cards[state.to].querySelector('.profile-card-grip')?.focus({ preventScroll: true });
            previous.resolve?.(accept); settled();
            return accept;
        }
        function show(to, { motion = true, focus = null } = {}) {
            cancel();
            if (!enabled()) return Promise.resolve(false);
            if (to === getActive()) { sync(); return Promise.resolve(true); }
            if (!motion || reduced.matches) {
                const moveFocus = cards[getActive()].contains(document.activeElement);
                commit(to); sync();
                const target = focus ? document.querySelector(focus) : moveFocus ? cards[to].querySelector('.profile-card-grip') : null;
                target?.focus({ preventScroll: true }); settled(); return Promise.resolve(true);
            }
            const state = prepare(to);
            if (!state) return Promise.resolve(false);
            return new Promise(resolve => { state.resolve = resolve; void finish(true, { focus }); });
        }
        function gripTarget(grip) { return grip.closest('.profile-card') ? 'music' : 'profile'; }
        on(host, 'pointerdown', event => {
            const grip = event.target.closest('.profile-card-grip');
            if (!grip || !enabled() || session || !event.isPrimary || event.button !== 0) return;
            suppressClickUntil = 0; // A new press is deliberate, not the drag's synthetic click.
            event.preventDefault(); grip.focus({ preventScroll: true });
            gesture = { grip, id: event.pointerId, start: event.clientY, last: event.clientY, lastTime: event.timeStamp, velocity: 0, distance: 0, dragged: false, target: gripTarget(grip) };
            grip.setPointerCapture(event.pointerId);
        });
        on(host, 'pointermove', event => {
            const drag = gesture;
            if (!drag || event.pointerId !== drag.id) return;
            const delta = event.clientY - drag.start;
            if (!drag.dragged && Math.abs(delta) < 6) return;
            event.preventDefault();
            if (!drag.dragged) { drag.dragged = true; prepare(drag.target); host.classList.add('card-deck-dragging'); }
            if (!session || session.settling) return;
            const direction = session.from === 'profile' ? -1 : 1;
            const elapsed = Math.max(1, event.timeStamp - drag.lastTime);
            drag.velocity = direction * (event.clientY - drag.last) / elapsed;
            drag.last = event.clientY; drag.lastTime = event.timeStamp;
            drag.distance = Math.max(0, direction * delta);
            const travel = Math.max(110, Math.min(200, session.fromHeight * .34));
            const progress = reduced.matches ? 0 : drag.distance / travel;
            cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { frame = 0; paint(progress); });
        }, { passive: false });
        function release(event, canceled = false) {
            const drag = gesture;
            if (!drag || event.pointerId !== drag.id) return;
            gesture = null;
            if (drag.grip.hasPointerCapture(drag.id)) drag.grip.releasePointerCapture(drag.id);
            if (!drag.dragged) return;
            event.preventDefault(); suppressClickUntil = performance.now() + 500;
            const threshold = Math.max(44, Math.min(80, (session?.fromHeight || 300) * .14));
            const flick = event.timeStamp - drag.lastTime < 100 && drag.distance >= 18 && drag.velocity > .55;
            void finish(!canceled && (drag.distance >= threshold || flick));
        }
        on(host, 'pointerup', event => release(event));
        on(host, 'pointercancel', event => release(event, true));
        on(host, 'lostpointercapture', event => release(event, true));
        on(host, 'click', event => {
            const grip = event.target.closest('.profile-card-grip');
            if (!grip) return;
            event.preventDefault();
            if (event.detail > 0 && performance.now() < suppressClickUntil) return;
            void show(gripTarget(grip));
        });
        on(host, 'keydown', event => {
            if (!event.target.closest('.profile-card-grip')) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                if (session) {
                    const previous = gesture; gesture = null; suppressClickUntil = performance.now() + 500;
                    if (previous?.grip.hasPointerCapture(previous.id)) previous.grip.releasePointerCapture(previous.id);
                    void finish(false);
                }
            }
            else if (['ArrowUp', 'ArrowDown'].includes(event.key)) { event.preventDefault(); void show(event.key === 'ArrowUp' ? 'music' : 'profile'); }
        });
        const observer = new ResizeObserver(() => {
            if (session && !session.settling) {
                session.fromHeight = cards[session.from].offsetHeight; session.toHeight = cards[session.to].offsetHeight; paint(session.progress);
            } else if (!session) sync();
        });
        Object.values(cards).forEach(card => observer.observe(card));
        on(window, 'resize', cancel); on(window, 'pagehide', cancel);
        on(document, 'visibilitychange', () => { if (document.hidden) cancel(); });
        on(reduced, 'change', cancel);
        sync();
        return { show, sync, cancel, dispose() { cancel(); events.abort(); observer.disconnect(); host.style.removeProperty('height'); } };
    };
})();
