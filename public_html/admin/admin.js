(() => {
    'use strict';
    const $ = selector => document.querySelector(selector);
    const state = { session: null, config: null, revision: '', media: [], fields: [], history: [], publicBase: '', tab: 'overview', playlist: '', track: '', dirty: false, busy: false, lyrics: new Map() };
    const titles = { overview: 'Tổng quan', music: 'Nhạc & lời bài hát', content: 'Hồ sơ & nội dung', projects: 'Dự án & liên kết', appearance: 'Giao diện' };
    let toastTimer, editorTimer, lyricsRequest = 0;
    const previewDisposers = [];
    function watchPreview(image, frame, getSettings, freePan = false) {
        const watcher = window.MeowImageFraming.watch(image, frame, getSettings, freePan);
        previewDisposers.push(() => watcher.dispose()); image.draggable = false;
        return watcher;
    }
    function panControls(view, image, frame, settings, label, onChange, freePan = false) {
        const axes = {}, outputs = {};
        const update = () => {
            for (const axis of ['x', 'y']) { settings[axis] = window.MeowImageFraming.clamp(settings[axis]); axes[axis].value = settings[axis]; outputs[axis].textContent = `${Math.round(settings[axis])}%`; }
            onChange(); setDirty();
        };
        const rows = ['x', 'y'].map(axis => {
            outputs[axis] = node('output', { class: 'cover-scale-value' }, `${Math.round(settings[axis] || 0)}%`);
            const row = field(`${axis === 'x' ? 'Ngang' : 'Dọc'} — ${label}`, settings[axis] || 0, value => { settings[axis] = value; update(); }, { type: 'range', numeric: true, min: -100, max: 100, step: 1 });
            axes[axis] = row.querySelector('input');
            return node('div', {}, [row, outputs[axis]]);
        });
        let drag = null;
        view.tabIndex = 0; view.setAttribute('role', 'group'); view.setAttribute('aria-label', `Kéo căn ${label}; dùng phím mũi tên để chỉnh vị trí`); view.classList.add('image-pan-surface');
        view.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            const g = window.MeowImageFraming.geometry(image.naturalWidth, image.naturalHeight, frame.clientWidth, frame.clientHeight, settings, freePan);
            if (!g) return;
            const bounds = frame.getBoundingClientRect();
            drag = { id: event.pointerId, x: settings.x || 0, y: settings.y || 0, clientX: event.clientX, clientY: event.clientY, g, ratioX: frame.clientWidth / bounds.width, ratioY: frame.clientHeight / bounds.height };
            view.focus({ preventScroll: true }); view.setPointerCapture(event.pointerId); view.classList.add('is-dragging'); event.preventDefault();
        });
        view.addEventListener('pointermove', event => {
            if (!drag || event.pointerId !== drag.id) return;
            if (drag.g.rangeX > .01) settings.x = drag.x + (event.clientX - drag.clientX) * drag.ratioX / drag.g.rangeX * 100;
            if (drag.g.rangeY > .01) settings.y = drag.y + (event.clientY - drag.clientY) * drag.ratioY / drag.g.rangeY * 100;
            update();
        });
        const stop = event => { if (!drag || event.pointerId !== drag.id) return; if (view.hasPointerCapture(event.pointerId)) view.releasePointerCapture(event.pointerId); drag = null; view.classList.remove('is-dragging'); };
        for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) view.addEventListener(event, stop);
        view.addEventListener('keydown', event => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const key = { ArrowLeft: ['x', -1], ArrowRight: ['x', 1], ArrowUp: ['y', -1], ArrowDown: ['y', 1] }[event.key];
            if (!key) return; event.preventDefault(); settings[key[0]] = (settings[key[0]] || 0) + key[1] * (event.shiftKey ? 10 : 2); update();
        });
        return node('div', { class: 'image-pan-controls' }, [...rows, button('Đưa về giữa', () => { settings.x = settings.y = 0; update(); }), node('p', { class: 'hint' }, 'Kéo trực tiếp trong preview hoặc chỉnh Ngang / Dọc. Phím mũi tên cũng di chuyển được; Shift để dịch nhanh.')]);
    }
    function node(tag, attributes = {}, children = []) {
        const element = document.createElement(tag);
        for (const [key, value] of Object.entries(attributes)) {
            if (value === undefined || value === null) continue;
            if (key === 'class') element.className = value;
            else if (key.startsWith('on')) element.addEventListener(key.slice(2).toLowerCase(), value);
            else if (['value', 'checked', 'disabled', 'hidden'].includes(key)) element[key] = value;
            else element.setAttribute(key, String(value));
        }
        for (const child of Array.isArray(children) ? children : [children]) if (child !== null && child !== undefined) element.append(child instanceof Node ? child : document.createTextNode(String(child)));
        return element;
    }
    function toast(message) { clearTimeout(toastTimer); $('#toast').textContent = message; $('#toast').hidden = false; toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4200); }
    function notice(message = '', error = false) { const target = $('#page-notice'); target.textContent = message; target.hidden = !message; target.classList.toggle('error', error); }
    function showError(error) { if (!state.session) $('#login-error').textContent = error.message; else notice(error.message || 'Chưa thực hiện được thao tác.', true); }
    const invoke = fn => event => { if (event?.type === 'submit' || event?.currentTarget?.closest('summary')) event.preventDefault(); Promise.resolve().then(() => fn(event)).catch(showError); };
    const button = (label, fn, style = 'secondary', attributes = {}) => node('button', { type: 'button', class: `button ${style}`, onclick: invoke(fn), ...attributes }, label);
    const unique = prefix => `${prefix}-${crypto.randomUUID()}`;
    const localized = (vi = '', en = vi) => ({ vi, en });
    function assetUrl(value) { if (!value) return ''; try { return new URL(value, state.publicBase || location.origin).href; } catch { return ''; } }
    function setDirty() { state.dirty = true; updateSaveState(); }
    function updateSaveState(message) {
        const label = $('#save-state'); label.textContent = message || (state.busy ? 'Đang xử lý…' : state.dirty ? 'Có thay đổi chưa lưu' : 'Đã đồng bộ'); label.classList.toggle('dirty', state.dirty);
        $('#save-button').disabled = state.busy; $('#refresh-button').disabled = state.busy;
    }
    async function api(path, { method = 'GET', body, headers = {} } = {}) {
        const requestHeaders = { ...headers };
        if (method !== 'GET') { if (state.session?.csrf) requestHeaders['X-CSRF-Token'] = state.session.csrf; if (state.revision) requestHeaders['If-Match'] = state.revision; }
        if (body !== undefined && !(body instanceof Blob)) { requestHeaders['Content-Type'] = 'application/json'; body = JSON.stringify(body); }
        const response = await fetch(`/api/admin/${path}`, { method, body, headers: requestHeaders, credentials: 'same-origin', cache: 'no-store' });
        let data; try { data = await response.json(); } catch { throw new Error('Không đọc được phản hồi. Kiểm tra kết nối rồi thử lại.'); }
        if (!response.ok) { if (response.status === 401 && state.session) { state.session = null; showLogin(); } throw new Error(data.error || 'Chưa thực hiện được yêu cầu.'); }
        return data;
    }
    async function load() {
        const data = await api('bootstrap');
        Object.assign(state, { config: data.config, revision: data.revision, media: data.media, fields: data.fields, history: data.history, publicBase: data.publicBase, dirty: false });
        state.lyrics.clear(); state.playlist = state.config.music.playlists.some(pl => pl.id === state.playlist) ? state.playlist : state.config.music.playlists[0]?.id || '';
        state.track = state.config.music.playlists.flatMap(pl => pl.tracks).some(track => track.id === state.track) ? state.track : '';
        $('#login-view').hidden = true; $('#app').hidden = false; $('#account-name').textContent = state.session.username; updateSaveState(); render();
    }
    function showLogin(setup = false) {
        clearInterval(editorTimer); $('#editor-audio')?.pause(); $('#app').hidden = true; $('#login-view').hidden = false;
        const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
        $('#login-title').textContent = setup ? 'Khởi tạo tài khoản riêng' : 'Đăng nhập quản trị';
        $('#login-description').textContent = setup ? local ? 'Tạo tài khoản của em một lần. Mật khẩu tối thiểu 12 ký tự.' : 'Tài khoản cần được khởi tạo qua kết nối riêng của chủ web.' : 'Dùng tài khoản riêng của chủ website.';
        $('#confirm-password-field').hidden = !setup; $('#login-submit').textContent = setup ? 'Tạo tài khoản' : 'Đăng nhập'; $('#login-submit').disabled = setup && !local;
        $('#login-form').dataset.setup = String(setup); $('#login-hint').textContent = setup && !local ? 'Mở địa chỉ localhost được cung cấp khi triển khai để khởi tạo, sau đó quay lại đây đăng nhập.' : 'Thay đổi chỉ được áp dụng sau khi em bấm lưu.';
        $('#login-form').elements.password.autocomplete = setup ? 'new-password' : 'current-password';
    }
    $('#login-form').addEventListener('submit', invoke(async event => {
        event.preventDefault(); $('#login-error').textContent = ''; $('#login-submit').disabled = true;
        const form = event.currentTarget || $('#login-form'), values = new FormData(form), username = values.get('username'), password = values.get('password');
        try {
            if (form.dataset.setup === 'true') {
                if (password !== values.get('confirmation')) throw new Error('Hai lần nhập mật khẩu chưa khớp.');
                const result = await api('setup', { method: 'POST', body: { username, password } }); form.reset();
                if (result.adminUrl && new URL(result.adminUrl).origin !== location.origin) { location.assign(result.adminUrl); return; }
                showLogin(false); toast('Đã tạo tài khoản. Em đăng nhập để bắt đầu.');
            } else { state.session = await api('login', { method: 'POST', body: { username, password } }); form.reset(); await load(); }
        } finally { $('#login-submit').disabled = false; }
    }));

    function field(label, value, change, options = {}) {
        const tag = options.multiline ? 'textarea' : options.options ? 'select' : 'input';
        const input = node(tag, { type: options.type || 'text', value, placeholder: options.placeholder, min: options.min, max: options.max, step: options.step, rows: options.rows || (options.multiline ? 3 : undefined), maxlength: options.maxlength || 10000 });
        if (options.options) { for (const entry of options.options) { const o = typeof entry === 'string' ? { value: entry, label: entry } : entry; input.append(node('option', { value: o.value }, o.label)); } input.value = String(value); }
        input.addEventListener(options.options ? 'change' : 'input', () => { change(options.numeric ? Number(input.value) : input.value); setDirty(); });
        return node('label', { class: options.wide ? 'span-2' : '' }, [label, input, options.hint ? node('span', { class: 'hint' }, options.hint) : null]);
    }
    function checkbox(label, checked, change) { const input = node('input', { type: 'checkbox', checked }); input.addEventListener('change', () => { change(input.checked); setDirty(); }); return node('label', { class: 'check-label' }, [input, label]); }
    function localeFields(label, value) { return [field(`${label} · Tiếng Việt`, value.vi, v => { value.vi = v; }, { multiline: true }), field(`${label} · English`, value.en, v => { value.en = v; }, { multiline: true })]; }
    function panel(title, description, children = [], actions = []) {
        return node('section', { class: 'panel' }, [node('div', { class: 'panel-head' }, [node('div', {}, [node('h2', {}, title), description ? node('p', { class: 'small muted' }, description) : null]), actions.length ? node('div', { class: 'actions' }, actions) : null]), ...children]);
    }
    function group(title, children, open = false) { return node('details', { class: 'editor-group', ...(open ? { open: '' } : {}) }, [node('summary', {}, title), node('div', { class: 'group-body' }, children)]); }
    function collection(items, draw, create, label) {
        const list = node('div', { class: 'collection' });
        for (const [index, item] of items.entries()) {
            const move = direction => { const target = index + direction; if (target < 0 || target >= items.length) return; [items[index], items[target]] = [items[target], items[index]]; setDirty(); render(); };
            const tools = node('div', { class: 'item-tools' }, [button('↑', () => move(-1), 'secondary icon-button', { 'aria-label': `Đưa ${label} ${index + 1} lên`, disabled: index === 0 }), button('↓', () => move(1), 'secondary icon-button', { 'aria-label': `Đưa ${label} ${index + 1} xuống`, disabled: index === items.length - 1 }), button('×', () => { if (confirm(`Gỡ ${label} này khỏi nội dung? Thay đổi chỉ áp dụng khi lưu.`)) { items.splice(index, 1); setDirty(); render(); } }, 'secondary icon-button remove', { 'aria-label': `Gỡ ${label} ${index + 1}` })]);
            list.append(node('details', { class: 'item-card', ...(index === 0 ? { open: '' } : {}) }, [node('summary', { class: 'item-head' }, [node('strong', {}, `${String(index + 1).padStart(2, '0')} / ${typeof item.title === 'string' ? item.title : item.title?.vi || item.label || label}`), tools]), node('div', {}, draw(item, index))]));
        }
        if (!items.length) list.append(node('div', { class: 'empty' }, `Chưa có ${label.toLowerCase()}.`));
        return [list, node('div', { class: 'actions' }, button(`+ Thêm ${label.toLowerCase()}`, () => { items.push(create()); setDirty(); render(); }))];
    }
    function enabled(item) { return checkbox('Hiển thị trên Bio', item.enabled, value => { item.enabled = value; }); }
    function iconField(item) { return field('Biểu tượng', item.icon, value => { item.icon = value; }, { hint: 'Ví dụ: fas fa-link, fas fa-rocket, fab fa-github.' }); }
    async function pickFiles(accept, multiple = false) {
        const input = $('#file-picker'); input.accept = accept; input.multiple = multiple; input.value = '';
        return new Promise(resolve => { input.onchange = () => resolve([...input.files]); input.oncancel = () => resolve([]); input.click(); });
    }
    async function uploadFile(file) {
        const result = await api('upload', { method: 'POST', body: file, headers: { 'X-File-Name': encodeURIComponent(file.name), 'Content-Type': file.type || 'application/octet-stream' } }); state.media.push(result.media); return result.media;
    }
    function imageField(label, value, change, profileKey = '') {
        if (profileKey) return ownerImageField(label, value, change, profileKey);
        const image = node('img', { src: assetUrl(value), alt: label, loading: 'lazy' });
        return node('div', { class: 'span-2' }, [node('div', { class: 'image-field' }, [image, node('div', {}, [node('strong', {}, label), node('div', { class: 'actions' }, button('Chọn ảnh từ máy', async () => { const [file] = await pickFiles('image/png,image/jpeg,image/webp,image/gif,image/avif'); if (!file) return; notice('Đang tải ảnh…'); const media = await uploadFile(file); change(media.url); setDirty(); render(); notice('Đã tải ảnh. Bấm Lưu & áp dụng để dùng trên Bio.'); }))])]), field('Đường dẫn ảnh', value, v => { change(v); image.src = assetUrl(v); }, { placeholder: 'https://… hoặc ./assets/…' })]);
    }
    function syncOwnerPreview(preview) {
        const p = state.config.profile, settings = p.imageAdjustments || {};
        for (const key of ['avatar', 'frame', 'focusAvatar']) {
            const image = preview.querySelector(`[data-preview-image="${key}"]`); if (!image) continue;
            const source = assetUrl(p[key]); image.hidden = !source;
            if (source && image.src !== source) image.src = source;
            window.MeowImageFraming.paint(image, image.parentElement, settings[key] || { fit: key === 'frame' ? 'contain' : 'cover' }, key === 'frame');
        }
    }
    function ownerImageField(label, value, change, key) {
        const p = state.config.profile;
        p.imageAdjustments ||= {};
        const settings = p.imageAdjustments[key] ||= { fit: key === 'frame' ? 'contain' : 'cover', scale: 1 };
        const preview = node('div', { class: `owner-image-preview ${key === 'focusAvatar' ? 'is-focus' : ''}`, 'data-owner-preview': key });
        const crop = node('div', { class: 'owner-preview-crop' }, node('img', { 'data-preview-image': key === 'focusAvatar' ? key : 'avatar', alt: label }));
        const stage = node('div', { class: 'owner-preview-stage' }, crop);
        if (key !== 'focusAvatar') stage.append(node('img', { class: 'owner-preview-frame', 'data-preview-image': 'frame', alt: 'Khung đại diện' }));
        preview.append(stage); syncOwnerPreview(preview);
        preview.querySelectorAll('[data-preview-image]').forEach(image => {
            const kind = image.dataset.previewImage;
            watchPreview(image, image.parentElement, () => p.imageAdjustments[kind] || { fit: kind === 'frame' ? 'contain' : 'cover' }, kind === 'frame');
        });
        const sync = () => { document.querySelectorAll('[data-owner-preview]').forEach(syncOwnerPreview); syncOwnerPreview(preview); };
        const output = node('output', { class: 'cover-scale-value' }, `${Math.round(settings.scale * 100)}%`);
        const range = field(`Scale ${label.toLowerCase()}`, settings.scale, v => { settings.scale = v; output.textContent = `${Math.round(v * 100)}%`; sync(); }, { type: 'range', numeric: true, min: .5, max: key === 'frame' ? 1.5 : 3, step: .05 });
        const target = preview.querySelector(`[data-preview-image="${key}"]`);
        const position = panControls(preview, target, target.parentElement, settings, label.toLowerCase(), sync, key === 'frame');
        return node('div', { class: 'span-2 owner-image-editor', 'data-image-editor': key }, [
            node('h3', {}, label), preview,
            node('div', { class: 'form-grid' }, [
                field('Đường dẫn ảnh', value, v => { change(v); sync(); }, { placeholder: 'https://… hoặc ./assets/…', wide: true }),
                field('Cách vừa khung', settings.fit, v => { settings.fit = v; sync(); }, { options: [{ value: 'cover', label: 'Phủ kín khung' }, { value: 'contain', label: 'Hiện toàn ảnh' }] }),
                node('div', {}, [node('div', { class: 'cover-scale-header' }, [node('span', {}, 'Thu / phóng'), output]), range])
            ]),
            position,
            node('div', { class: 'actions' }, [button('Chọn ảnh từ máy', async () => {
                const [file] = await pickFiles('image/png,image/jpeg,image/webp,image/gif,image/avif'); if (!file) return;
                notice('Đang tải ảnh…'); const media = await uploadFile(file); change(media.url); setDirty(); render(); notice('Đã tải ảnh. Căn Scale rồi bấm Lưu & áp dụng.');
            }), button('Về 100%', () => { settings.scale = 1; range.querySelector('input').value = '1'; output.textContent = '100%'; sync(); setDirty(); })]),
            node('p', { class: 'hint' }, key === 'frame' ? 'Preview ghép với avatar. Khung thu/phóng 50–150%; vị trí và khoảng trống bố cục được giữ nguyên.' : 'Preview ghép với khung nếu có. Ảnh thu/phóng bên trong vùng tròn, không làm lệch kích thước bố cục.')
        ]);
    }
    function actionEditors(items) {
        return group('Các nút liên kết', collection(items, item => [node('div', { class: 'form-grid' }, [...localeFields('Tên nút', item.label), field('Địa chỉ', item.url, v => { item.url = v; }, { wide: true }), iconField(item)])], () => ({ label: localized('Mở liên kết', 'Open link'), url: '', icon: 'fas fa-link' }), 'Nút liên kết'));
    }
    function overview() {
        const c = state.config, tracks = c.music.playlists.flatMap(pl => pl.tracks);
        return [
            node('section', { class: 'page-hero' }, [node('div', {}, [node('p', { class: 'eyebrow' }, 'MEOW / LIVE CONTENT'), node('h2', {}, `Chào ${c.profile.displayName}.`), node('p', { class: 'muted' }, 'Một nơi để cập nhật nhạc, nội dung và diện mạo của Bio. Lưu xong, thay đổi được áp dụng trực tiếp.')]), node('a', { class: 'button secondary', href: state.publicBase, target: '_blank', rel: 'noopener noreferrer' }, 'Mở trang Bio ↗')]),
            node('div', { class: 'stats' }, [[tracks.length, 'Bài nhạc'], [c.music.playlists.length, 'Playlist'], [c.covers.length, 'Ảnh bìa'], [c.projects.length, 'Dự án']].map(([number, label]) => node('div', { class: 'stat' }, [node('strong', {}, number), node('span', {}, label)]))),
            panel('Bắt đầu chỉnh sửa', '', Object.entries(titles).filter(([id]) => id !== 'overview').map(([id, title]) => node('div', { class: 'info-row' }, [node('div', {}, [node('p', {}, title), node('span', { class: 'muted' }, { music: 'Thêm bài, tạo playlist, chỉnh lời và ảnh bìa.', content: 'Danh tính, giới thiệu, chuyên môn và mức thực hành.', projects: 'Dự án, thông số, các nút và đường dẫn liên hệ.', appearance: 'Màu mặc định, nền, độ sáng và nhịp bìa.' }[id])]), button('Chỉnh sửa →', () => { state.tab = id; render(); })]))),
            panel('Bản lưu & dữ liệu', 'Mỗi lần áp dụng nội dung đều giữ lại một bản trước đó.', [node('div', { class: 'actions' }, [button('Xem bản lưu', showHistory), button('Tải cấu hình JSON', exportConfig), button('Nhập cấu hình', importConfig)]), node('p', { class: 'helper-note' }, 'Thay đổi nội dung, file nhạc và các tuỳ chỉnh có sẵn được áp dụng trực tiếp. Bổ sung chức năng mới hoặc đổi mã giao diện vẫn cần cập nhật source.')]),
            node('div', { class: 'actions mobile-only' }, button('Đăng xuất', logout))
        ];
    }
    function contentPage() {
        const c = state.config, p = c.profile;
        const profile = panel('Danh tính cá nhân', 'Tên hiển thị, họ tên thật và tài khoản GitHub là ba thông tin riêng.', [node('div', { class: 'form-grid' }, [field('Tên hiển thị', p.displayName, v => { p.displayName = v; }), field('Họ tên thật', p.fullName, v => { p.fullName = v; }), field('GitHub username', p.githubUsername, v => { p.githubUsername = v; }), field('Năm chữ ký', p.signatureYear, v => { p.signatureYear = v; }), field('Website', p.website, v => { p.website = v; }, { wide: true }), imageField('Ảnh đại diện', p.avatar, v => { p.avatar = v; }, 'avatar'), imageField('Khung đại diện', p.frame, v => { p.frame = v; }, 'frame'), imageField('Ảnh trạng thái hiện tại', p.focusAvatar, v => { p.focusAvatar = v; }, 'focusAvatar')])]);
        const copy = panel('Nội dung tiếng Việt / English', 'Mỗi ngôn ngữ có ô riêng. Xuống dòng để tách đoạn; nội dung được hiển thị dưới dạng văn bản an toàn.', state.fields.map(f => group(f.label, [node('div', { class: 'form-grid' }, localeFields('Nội dung', c.content[f.id]))])));
        const cards = (key, title) => panel(title, 'Thêm, sắp xếp hoặc ẩn từng mục.', collection(c[key], item => [enabled(item), node('div', { class: 'form-grid' }, [...localeFields('Tiêu đề', item.title), ...localeFields('Mô tả', item.description), iconField(item)])], () => ({ id: unique(key), title: localized('Mục mới', 'New item'), description: localized(), icon: 'fas fa-star', enabled: true }), 'Mục'));
        const skills = panel('Mức thực hành', '', collection(c.skills, item => [enabled(item), node('div', { class: 'form-grid' }, [...localeFields('Kỹ năng', item.title), ...localeFields('Trạng thái', item.level), field('Mức độ (%)', item.progress, v => { item.progress = v; }, { type: 'number', numeric: true, min: 0, max: 100 })])], () => ({ id: unique('skill'), title: localized('Kỹ năng mới', 'New skill'), level: localized('Đang học', 'Learning'), progress: 50, enabled: true }), 'Kỹ năng'));
        const tools = panel('Bộ công cụ', '', collection(c.tools || (c.tools = []), item => [enabled(item), field('Tên công cụ', item.title, v => { item.title = v; }), iconField(item)], () => ({ id: unique('tool'), title: 'Công cụ mới', icon: 'fas fa-code', enabled: true }), 'Công cụ'));
        return [profile, copy, cards('services', 'Chuyên môn'), cards('focus', 'Hiện đang tập trung'), tools, skills];
    }
    function projectPage() {
        const c = state.config;
        const projects = panel('Dự án', 'Sửa nội dung card, ảnh, thông số và nút truy cập.', collection(c.projects, p => [enabled(p), node('div', { class: 'form-grid' }, [field('Tên dự án', p.title, v => { p.title = v; }), field('Nhãn ngắn', p.badge, v => { p.badge = v; }), ...localeFields('Mô tả', p.description), imageField('Hình dự án', p.image, v => { p.image = v; })]), group('Thông số dự án', collection(p.details, d => [node('div', { class: 'form-grid' }, [field('Tên thông số', d.label, v => { d.label = v; }), ...localeFields('Giá trị', d.value)])], () => ({ label: 'Stack', value: localized() }), 'Thông số')), actionEditors(p.actions)], () => ({ id: unique('project'), title: 'Dự án mới', badge: 'PROJECT', image: '', description: localized(), details: [{ label: 'Role', value: localized() }, { label: 'Stack', value: localized() }, { label: 'Status', value: localized('Đang phát triển', 'In development') }], actions: [], enabled: true }), 'Dự án'));
        const links = panel('Liên kết dưới hồ sơ & dock', 'Facebook và email liên hệ cũng dùng dữ liệu từ phần này.', collection(c.links, l => [enabled(l), node('div', { class: 'form-grid' }, [field('Tên liên kết', l.label, v => { l.label = v; }), field('Địa chỉ', l.url, v => { l.url = v; }), iconField(l)])], () => ({ id: unique('link'), label: 'Liên kết mới', url: '', icon: 'fas fa-link', enabled: true }), 'Liên kết'));
        const connections = panel('Các card kết nối', '', collection(c.connections, c => [enabled(c), node('div', { class: 'form-grid' }, [field('Tên card', c.title, v => { c.title = v; }), field('Nhãn ngắn', c.badge, v => { c.badge = v; }), ...localeFields('Mô tả', c.description), iconField(c)]), actionEditors(c.actions)], () => ({ id: unique('connect'), title: 'Kết nối mới', badge: '', icon: 'fas fa-link', description: localized(), actions: [], enabled: true }), 'Card kết nối'));
        return [projects, links, connections];
    }
    const currentPlaylist = () => state.config.music.playlists.find(pl => pl.id === state.playlist);
    function time(value) { const centis = Math.max(0, Math.floor((Number(value) || 0) * 100)); return `${String(Math.floor(centis / 6000)).padStart(2, '0')}:${String(Math.floor(centis / 100) % 60).padStart(2, '0')}.${String(centis % 100).padStart(2, '0')}`; }
    function musicPage() {
        const c = state.config, playlists = c.music.playlists, playlist = currentPlaylist();
        const startup = panel('Tự phát khi mở Bio', 'Lựa chọn riêng mà khách đã lưu trong trình duyệt vẫn được ưu tiên.', [node('div', { class: 'form-grid' }, [field('Playlist mặc định', c.music.startupPlaylist, v => { c.music.startupPlaylist = v; }, { options: [{ value: 'random', label: 'Ngẫu nhiên trong các playlist đã chọn' }, ...playlists.map(pl => ({ value: pl.id, label: pl.name }))] }), node('div', {}, [node('p', { class: 'small muted' }, 'Cho phép ngẫu nhiên trong:'), ...playlists.map(pl => checkbox(pl.name, c.music.startupRandomPlaylists.includes(pl.id), checked => { c.music.startupRandomPlaylists = checked ? [...c.music.startupRandomPlaylists, pl.id] : c.music.startupRandomPlaylists.filter(id => id !== pl.id); }))])])]);
        const playlistPanel = panel('Playlist', '', [node('div', {}, playlists.map(pl => node('button', { type: 'button', class: `playlist-button ${pl.id === state.playlist ? 'active' : ''}`, onclick: () => { state.playlist = pl.id; state.track = ''; render(); } }, [pl.name, node('span', {}, `${pl.tracks.length} bài`)]))), node('div', { class: 'actions' }, button('+ Tạo playlist', () => { const id = unique('playlist'); playlists.push({ id, name: 'Playlist mới', folder: id, enabled: true, tracks: [] }); state.playlist = id; state.track = ''; setDirty(); render(); }))]);
        let edit = node('div', { class: 'empty' }, 'Tạo hoặc chọn một playlist để chỉnh sửa.');
        if (playlist) {
            const list = node('div', { class: 'track-list' });
            function drawTracks(query = '') {
                list.replaceChildren();
                playlist.tracks.forEach((track, index) => {
                    if (!track.title.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi'))) return;
                    list.append(node('button', { type: 'button', class: `track-row ${track.id === state.track ? 'active' : ''} ${track.enabled ? '' : 'disabled'}`, onclick: () => { state.track = track.id; render(); } }, [node('span', { class: 'track-number' }, String(index + 1).padStart(2, '0')), node('span', {}, [node('strong', {}, track.title), node('small', {}, track.file)])]));
                });
                if (!list.childNodes.length) list.append(node('div', { class: 'empty' }, 'Không có bài hát phù hợp.'));
            }
            drawTracks();
            const search = node('input', { type: 'search', placeholder: 'Tìm tên bài hát…', 'aria-label': 'Tìm bài hát', oninput: event => drawTracks(event.target.value) });
            edit = panel('Bài trong playlist', '', [node('div', { class: 'form-grid' }, [field('Tên playlist', playlist.name, v => { playlist.name = v; }), enabled(playlist)]), node('div', { class: 'actions' }, [button('+ Tải nhạc từ máy', async () => {
                const files = await pickFiles('audio/mpeg,audio/wav,.mp3,.wav', true); if (!files.length) return;
                state.busy = true; updateSaveState(); let count = 0;
                try { for (const file of files) { notice(`Đang tải ${count + 1}/${files.length}: ${file.name}`); const media = await uploadFile(file); const track = { id: unique('track'), title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/^\d+[ .]+/, '').trim(), file: file.name, url: media.url, enabled: true }; playlist.tracks.push(track); state.track = track.id; count++; setDirty(); } render(); notice(`Đã tải ${count} bài. Kiểm tra tên và bấm Lưu & áp dụng.`); }
                catch (error) { render(); throw new Error(`Đã tải ${count}/${files.length} bài. ${error.message}`); }
                finally { state.busy = false; updateSaveState(); }
            }), button('Gỡ playlist', () => { if (!confirm(`Gỡ playlist “${playlist.name}” khỏi Bio? File nhạc vẫn được giữ trong kho.`)) return; playlists.splice(playlists.indexOf(playlist), 1); c.music.startupRandomPlaylists = c.music.startupRandomPlaylists.filter(id => id !== playlist.id); if (c.music.startupPlaylist === playlist.id) c.music.startupPlaylist = 'random'; state.playlist = playlists[0]?.id || ''; state.track = ''; setDirty(); render(); }, 'danger')]), node('p', { class: 'hint' }, 'MP3/WAV tối đa 200 MB mỗi file.'), node('div', { class: 'search-field' }, search), list]);
        }
        const editor = playlist?.tracks.find(track => track.id === state.track);
        const result = [startup, node('div', { class: 'music-grid' }, [node('div', {}, [playlistPanel, edit]), node('div', {}, editor ? [trackEditor(editor, playlist)] : [panel('Chọn một bài để chỉnh', 'Tên bài, đường dẫn và lời có thời gian sẽ hiện tại đây.', [node('div', { class: 'empty' }, '← Chọn bài trong danh sách.')])])]), coversPanel(), filesPanel()];
        return result;
    }
    function trackEditor(track, playlist) {
        const index = playlist.tracks.indexOf(track), id = track.id;
        const uploadedSource = state.media.filter(media => !media.trashed && media.type.startsWith('audio/') && media.name === track.file).at(-1);
        const sourceField = node('div', { class: 'span-2' }, field('Nguồn phát', track.url, v => { track.url = v; }, { wide: true, hint: 'Nhạc tải từ máy đã có sẵn đường dẫn trên Azure. Giữ nguyên nguồn phát; đổi tên bài trong ô Tên hiển thị phía trên.' }));
        if (uploadedSource) sourceField.append(button('Khôi phục nguồn file đã tải', () => {
            track.url = uploadedSource.url; setDirty(); render(); notice('Đã chọn lại file trên Azure. Bấm Lưu & áp dụng để cập nhật nguồn phát.');
        }));
        const audio = node('audio', { id: 'editor-audio', controls: '', preload: 'metadata', src: assetUrl(track.url) });
        const stamp = node('output', { class: 'timestamp' }, '00:00.00');
        const textarea = node('textarea', { class: 'lyrics-editor', rows: 14, spellcheck: 'false', 'aria-label': 'Lời bài hát có timestamp', placeholder: '[00:12.35]Lời cho dòng này…' });
        const preview = node('div', { class: 'lyrics-preview muted', 'aria-live': 'off' }, 'Chưa có lời cho bài này.');
        let parsed = [], previewIndex = -2;
        const parse = () => { parsed = window.MeowLrc?.parse(textarea.value) || []; previewIndex = -2; updateTime(); };
        const updateTime = () => {
            stamp.textContent = `${time(audio.currentTime)} / ${time(audio.duration)}`;
            let index = -1; for (let i = 0; i < parsed.length; i++) if (parsed[i].start <= audio.currentTime) index = i; else break;
            if (index !== previewIndex) { previewIndex = index; preview.textContent = parsed[index]?.text || (parsed.length ? '♪ Nhạc dạo' : 'Chưa có lời có thời gian.'); }
        };
        textarea.addEventListener('input', () => { state.lyrics.set(id, textarea.value); setDirty(); parse(); });
        function stampLine() {
            const start = textarea.value.lastIndexOf('\n', Math.max(0, textarea.selectionStart - 1)) + 1;
            let end = textarea.value.indexOf('\n', textarea.selectionStart); if (end < 0) end = textarea.value.length;
            const line = textarea.value.slice(start, end).replace(/^\s*(?:\[\d+:\d{2}(?:\.\d{1,3})?\])+/, '');
            textarea.setRangeText(`[${time(audio.currentTime)}]${line}`, start, end, 'end'); textarea.dispatchEvent(new Event('input')); textarea.focus();
        }
        textarea.addEventListener('keydown', event => { if (event.ctrlKey && event.key === 'Enter') { event.preventDefault(); stampLine(); } });
        audio.addEventListener('play', () => { clearInterval(editorTimer); editorTimer = setInterval(updateTime, 50); });
        for (const event of ['pause', 'ended', 'emptied']) audio.addEventListener(event, () => { clearInterval(editorTimer); updateTime(); });
        for (const event of ['timeupdate', 'seeking', 'loadedmetadata']) audio.addEventListener(event, updateTime);
        const request = ++lyricsRequest;
        if (state.lyrics.has(id)) { textarea.value = state.lyrics.get(id); parse(); }
        else api(`lyrics/${encodeURIComponent(id)}`).then(result => { if (request !== lyricsRequest || !textarea.isConnected) return; textarea.value = result.text; parse(); }).catch(error => { if (request === lyricsRequest && textarea.isConnected) { textarea.placeholder = 'Bài mới: nhập hoặc tải file LRC, rồi lưu cùng nội dung.'; } });
        const move = direction => { const next = index + direction; if (next < 0 || next >= playlist.tracks.length) return; [playlist.tracks[index], playlist.tracks[next]] = [playlist.tracks[next], playlist.tracks[index]]; setDirty(); render(); };
        return panel('Chỉnh bài & lời', '', [node('div', { class: 'form-grid' }, [field('Tên hiển thị', track.title, v => { track.title = v; }, { wide: true }), sourceField, enabled(track), field('Chuyển sang playlist', playlist.id, id => { const target = state.config.music.playlists.find(pl => pl.id === id); if (!target || target === playlist) return; playlist.tracks.splice(index, 1); target.tracks.push(track); state.playlist = target.id; setTimeout(render, 0); }, { options: state.config.music.playlists.map(pl => ({ value: pl.id, label: pl.name })) })]), node('div', { class: 'actions' }, [button('↑ Lên', () => move(-1)), button('↓ Xuống', () => move(1)), button('Gỡ bài', () => { if (!confirm(`Gỡ “${track.title}” khỏi playlist? File gốc vẫn được giữ.`)) return; playlist.tracks.splice(index, 1); state.lyrics.delete(id); state.track = ''; setDirty(); render(); }, 'danger')]), node('div', { class: 'subtle-divider' }), node('h3', {}, 'Canh lời theo đúng bản nhạc'), node('div', { class: 'audio-editor' }, audio), stamp, node('div', { class: 'time-tools' }, [-1, -.1].map(seconds => button(`${seconds}s`, () => { audio.currentTime = Math.max(0, audio.currentTime + seconds); })).concat([button('Gán mốc cho dòng', stampLine, 'primary')], [.1, 1].map(seconds => button(`+${seconds}s`, () => { audio.currentTime = Math.min(audio.duration || Infinity, audio.currentTime + seconds); })))), textarea, node('p', { class: 'hint' }, 'Ctrl + Enter: gán phút:giây.lẻ cho dòng tại con trỏ. Phím Space phát/dừng khi không gõ trong ô lời.'), node('div', { class: 'actions' }, [button('Nạp file LRC/TXT', async () => { const [file] = await pickFiles('.lrc,.txt,text/plain'); if (!file) return; if (file.size > 500000) throw new Error('File lời tối đa 500 KB.'); textarea.value = await file.text(); textarea.dispatchEvent(new Event('input')); }), button('Tải LRC', () => download(`${track.file.replace(/\.[^.]+$/, '')}.lrc`, textarea.value, 'text/plain;charset=utf-8'))]), node('div', { class: 'subtle-divider' }), node('h3', {}, 'Dòng lời hiện tại'), preview, node('p', { class: 'helper-note' }, 'Lời và các thay đổi bài hát sẽ được lưu cùng nhau khi bấm Lưu & áp dụng.')]);
    }
    function coversPanel() {
        const c = state.config;
        const grid = node('div', { class: 'media-grid cover-editor-grid' }, c.covers.map(cover => {
            const image = node('img', { src: assetUrl(cover.url), alt: cover.name, loading: 'lazy' });
            const percent = node('output', { class: 'cover-scale-value' });
            const preview = node('div', { class: 'cover-crop-preview' }, image);
            const watcher = watchPreview(image, preview, () => cover);
            const sync = () => { watcher.update(); percent.textContent = `${Math.round((cover.scale ?? 1) * 100)}%`; };
            const scale = field('Scale ảnh bìa', cover.scale ?? 1, v => { cover.scale = v; sync(); }, { type: 'range', numeric: true, min: .5, max: 3, step: .05 });
            const fit = field('Cách vừa khung', cover.fit || 'cover', v => { cover.fit = v; sync(); }, { options: [{ value: 'cover', label: 'Phủ kín khung' }, { value: 'contain', label: 'Hiện toàn ảnh' }] });
            const reset = button('Về 100%', () => { cover.scale = 1; scale.querySelector('input').value = '1'; sync(); setDirty(); });
            const position = panControls(preview, image, preview, cover, `ảnh bìa ${cover.name}`, sync);
            sync();
            return node('div', { class: 'media-card cover-editor' }, [preview, node('p', {}, cover.name), fit, node('div', { class: 'cover-scale-header' }, [node('span', {}, 'Thu / phóng'), percent]), scale, reset, position, checkbox('Chọn ngẫu nhiên', cover.enabled, checked => { cover.enabled = checked; }), button('Gỡ khỏi bộ ảnh', () => { c.covers.splice(c.covers.indexOf(cover), 1); setDirty(); render(); }, 'secondary')]);
        }));
        return panel('Bộ ảnh bìa ngẫu nhiên', 'Căn riêng từng ảnh: phủ kín hoặc hiện toàn ảnh, Scale 50–300%. Ảnh dài: chọn Phủ kín rồi kéo chọn đoạn muốn hiện. Preview đúng khung vuông; bấm Lưu & áp dụng để cập nhật Bio. Ảnh nhỏ được phóng vừa khung, ảnh nguồn 800×800 px trở lên sẽ rõ hơn.', [grid], [button('+ Tải ảnh bìa', async () => { const files = await pickFiles('image/png,image/jpeg,image/webp,image/gif,image/avif', true); if (!files.length) return; state.busy = true; updateSaveState(); try { for (let i = 0; i < files.length; i++) { notice(`Đang tải ảnh ${i + 1}/${files.length}…`); const media = await uploadFile(files[i]); c.covers.push({ id: unique('cover'), name: media.name, url: media.url, enabled: true, fit: 'cover', scale: 1 }); setDirty(); } render(); notice('Đã tải ảnh. Em có thể chỉnh Scale, rồi bấm Lưu & áp dụng.'); } finally { state.busy = false; updateSaveState(); } })]);
    }
    function filesPanel() {
        return group('Kho file đã tải lên / Thùng rác', [state.media.length ? node('div', {}, state.media.map(media => node('div', { class: 'info-row' }, [node('div', {}, [node('p', {}, media.name), node('span', { class: 'muted' }, `${(media.bytes / 1024 / 1024).toFixed(2)} MB · ${media.trashed ? 'Trong thùng rác' : 'Đang lưu'}`)]), node('div', { class: 'actions' }, [!media.trashed && media.type.startsWith('image/') ? button('Dùng làm bìa', () => { if (!state.config.covers.some(c => c.url === media.url)) state.config.covers.push({ id: unique('cover'), name: media.name, url: media.url, enabled: true }); setDirty(); render(); }) : null, button(media.trashed ? 'Khôi phục file' : 'Chuyển thùng rác', async () => { if (!media.trashed && !confirm(`Chuyển “${media.name}” vào thùng rác?`)) return; await api(`media/${media.id}`, { method: 'PATCH', body: { trashed: !media.trashed } }); media.trashed = !media.trashed; render(); })])]))): node('div', { class: 'empty' }, 'Các file mới sẽ xuất hiện ở đây. File đang có trong source vẫn dùng bình thường.')]);
    }
    function musicTitlePanel() {
        const a = state.config.appearance; a.musicTitleSize ??= 18;
        const frame = node('iframe', { class: 'title-preview-frame', src: '/title-preview.html', title: 'Xem trước tên bài giống Bio', scrolling: 'no', width: 1440, height: 1000 });
        const crop = node('div', { class: 'title-preview-crop' }, frame);
        const preview = node('div', { class: 'title-preview-shell', 'aria-label': 'Xem trước tên bài hát' }, crop);
        const caption = node('p', { class: 'helper-note title-preview-caption', 'aria-live': 'polite' }, 'Đang dựng bố cục Bio…');
        const layout = node('select', { 'aria-label': 'Bố cục xem trước tên bài' }, [['album','Artwork'],['classic','Compact'],['console','Console']].map(([value,label]) => node('option',{value},label)));
        const viewport = node('select', { 'aria-label': 'Màn hình xem trước tên bài' }, [['auto','Theo cửa sổ hiện tại'],[1440,'Máy tính · 1440 px'],[390,'Điện thoại · 390 px'],[320,'Điện thoại nhỏ · 320 px']].map(([value,label]) => node('option',{value},label)));
        let alive = true, metrics = null;
        const fit = () => {
            if (!metrics || !preview.clientWidth) return;
            const available = Math.max(1, preview.clientWidth - 24), scale = Math.min(1, available / metrics.width);
            crop.style.width = `${metrics.width * scale}px`; crop.style.height = `${metrics.height * scale}px`;
            frame.style.transform = `matrix(${scale},0,0,${scale},${-metrics.x*scale},${-metrics.y*scale})`;
            caption.textContent = `${metrics.rows} dòng · Cỡ hiển thị ${metrics.fontSize.toFixed(1)} px${scale < .99 ? ' · Đã thu phóng khung xem trước' : ''}`;
        };
        const receive = event => {
            if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
            if (event.data?.type === 'bio:title-preview-error') { caption.textContent = 'Chưa tải được xem trước. Tải lại bảng để thử lại.'; return; }
            if (event.data?.type !== 'bio:title-preview-metrics' || !['x','y','width','height','fontSize','rows'].every(key => Number.isFinite(event.data[key])) || event.data.width <= 0) return;
            metrics = event.data; fit();
        };
        const renderPreview = () => {
            frame.width = viewport.value === 'auto' ? Math.max(280, window.innerWidth) : Number(viewport.value);
            const api = frame.contentWindow?.MeowTitlePreview;
            if (api) void api.set({title: sample.value,size:a.musicTitleSize,mode:layout.value}).catch(()=>{});
        };
        frame.addEventListener('load', () => { const api=frame.contentWindow?.MeowTitlePreview; if(api)void api.ready.then(()=>{if(alive)renderPreview();}).catch(()=>{}); });
        window.addEventListener('message',receive);
        window.addEventListener('resize',renderPreview);
        const resize = new ResizeObserver(fit); resize.observe(preview);
        previewDisposers.push(() => { alive=false;resize.disconnect();window.removeEventListener('message',receive);window.removeEventListener('resize',renderPreview); });
        const output = node('output', {}, `${a.musicTitleSize}px`);
        const range = node('input', { type: 'range', min: 12, max: 32, step: 1, value: a.musicTitleSize, 'aria-label': 'Cỡ chữ gốc tên bài hát' });
        const number = node('input', { type: 'number', min: 12, max: 32, step: 1, value: a.musicTitleSize, 'aria-label': 'Nhập cỡ chữ tên bài hát', inputmode: 'numeric' });
        const setSize = value => {
            const size = Math.max(12, Math.min(32, Math.round(Number(value) || 18)));
            a.musicTitleSize = size; range.value = number.value = size; output.textContent = `${size}px`;
            renderPreview(); setDirty();
        };
        range.addEventListener('input', () => setSize(range.value));
        number.addEventListener('input', () => { if (number.validity.valid && number.value) setSize(number.value); });
        number.addEventListener('change', () => setSize(number.value));
        const examples = [
            ['Lệ Lưu Ly', 'Tên ngắn — Lệ Lưu Ly'], ['Giới hạn của nỗi đau', 'Tên vừa — Giới hạn của nỗi đau'],
            ['Anh Chỉ Là Người Thay Thế - HuyPT Remix - MeowDev', 'Tên dài — Anh Chỉ Là Người Thay Thế (Remix)']
        ];
        const unique = new Set(examples.map(([value])=>value));
        state.config.music.playlists.forEach(p=>p.tracks.forEach(t=>{if(t.title&&!unique.has(t.title)){unique.add(t.title);examples.push([t.title,`Bài đã có — ${t.title}`]);}}));
        const sample = node('select', { 'aria-label': 'Mẫu tên bài hát' }, examples.map(([value,label])=>node('option',{value},label)));
        sample.value = 'Giới hạn của nỗi đau'; sample.addEventListener('change',renderPreview);
        layout.addEventListener('change',renderPreview); viewport.addEventListener('change',renderPreview);
        return panel('Tên bài hát', 'Font Bungee Shade. Chỉnh cỡ chữ gốc; tên ngắn được nhấn lớn hơn, tên dài tự thu vừa khung. Xuống dòng theo cụm, không tách lẻ một từ.', [
            node('label', {}, ['Cỡ chữ gốc (12–32 px)', node('div', { class: 'title-size-controls' }, [range, number, output])]),
            node('label', {}, ['Bài hát xem trước', sample]),
            node('div',{class:'form-grid'},[node('label',{},['Bố cục',layout]),node('label',{},['Màn hình',viewport])]), preview, caption,
            node('p', { class: 'helper-note' }, 'Chọn đúng bố cục và màn hình để số dòng khớp Bio. Lưu & áp dụng không ngắt nhạc.')
        ]);
    }
    function musicLyricPanel() {
        const a = state.config.appearance; a.musicLyricSize ??= 18;
        const frame = node('iframe', { class: 'lyric-preview-frame', src: '/title-preview.html?section=lyrics', title: 'Xem trước cỡ chữ lyrics giống Bio', scrolling: 'no', width: 1440, height: 1100 });
        const crop = node('div', { class: 'title-preview-crop' }, frame);
        const preview = node('div', { class: 'lyric-preview-shell', 'aria-label': 'Xem trước lyrics' }, crop);
        const caption = node('p', { class: 'helper-note', 'aria-live': 'polite' }, 'Đang dựng lyrics…');
        const layout = node('select', { 'aria-label': 'Bố cục xem trước lyrics' }, [['album','Artwork'],['classic','Compact'],['console','Console']].map(([value,label])=>node('option',{value},label)));
        const viewport = node('select', { 'aria-label': 'Màn hình xem trước lyrics' }, [['auto','Theo cửa sổ hiện tại'],[1440,'Máy tính · 1440 px'],[390,'Điện thoại · 390 px'],[320,'Điện thoại nhỏ · 320 px']].map(([value,label])=>node('option',{value},label)));
        let alive = true, metrics = null;
        const fit = () => {
            if (!metrics || !preview.clientWidth) return;
            const scale = Math.min(1, Math.max(1, preview.clientWidth - 24) / metrics.width);
            crop.style.width = `${metrics.width * scale}px`; crop.style.height = `${metrics.height * scale}px`;
            frame.style.transform = `matrix(${scale},0,0,${scale},${-metrics.x*scale},${-metrics.y*scale})`;
            caption.textContent = `Dòng đang hát: ${metrics.fontSize.toFixed(0)} px${scale < .99 ? ' · Đã thu phóng khung xem trước' : ''}`;
        };
        const receive = event => {
            if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
            if (event.data?.type === 'bio:title-preview-error') { caption.textContent='Chưa tải được xem trước. Tải lại bảng để thử lại.'; return; }
            if (event.data?.type !== 'bio:lyric-preview-metrics' || !['x','y','width','height','fontSize'].every(key=>Number.isFinite(event.data[key])) || event.data.width<=0) return;
            metrics=event.data; fit();
        };
        const renderPreview = () => {
            frame.width = viewport.value==='auto' ? Math.max(280,window.innerWidth) : Number(viewport.value);
            const api=frame.contentWindow?.MeowTitlePreview;
            if(api)void api.set({title:'Lệ Lưu Ly',size:a.musicTitleSize,lyricSize:a.musicLyricSize,mode:layout.value}).catch(()=>{});
        };
        frame.addEventListener('load',()=>{const api=frame.contentWindow?.MeowTitlePreview;if(api)void api.ready.then(()=>{if(alive)renderPreview();}).catch(()=>{});});
        window.addEventListener('message',receive);window.addEventListener('resize',renderPreview);
        const resize=new ResizeObserver(fit);resize.observe(preview);
        previewDisposers.push(()=>{alive=false;resize.disconnect();window.removeEventListener('message',receive);window.removeEventListener('resize',renderPreview);});
        const output=node('output',{},`${a.musicLyricSize}px`);
        const range=node('input',{type:'range',min:12,max:32,step:1,value:a.musicLyricSize,'aria-label':'Cỡ chữ lyrics'});
        const number=node('input',{type:'number',min:12,max:32,step:1,value:a.musicLyricSize,'aria-label':'Nhập cỡ chữ lyrics',inputmode:'numeric'});
        const setSize=value=>{const size=Math.max(12,Math.min(32,Math.round(Number(value)||18)));a.musicLyricSize=size;range.value=number.value=size;output.textContent=`${size}px`;renderPreview();setDirty();};
        range.addEventListener('input',()=>setSize(range.value));
        number.addEventListener('input',()=>{if(number.validity.valid&&number.value)setSize(number.value);});number.addEventListener('change',()=>setSize(number.value));
        layout.addEventListener('change',renderPreview);viewport.addEventListener('change',renderPreview);
        return panel('Lời bài hát / Lyrics','Font Tapestry. Cỡ chữ áp dụng cho dòng đang hát; hai dòng trước/sau nhỏ hơn theo tỷ lệ.',[
            node('label',{},['Cỡ chữ lyrics (12–32 px)',node('div',{class:'title-size-controls'},[range,number,output])]),
            node('div',{class:'form-grid'},[node('label',{},['Bố cục',layout]),node('label',{},['Màn hình',viewport])]),preview,caption,
            node('p',{class:'helper-note'},'Bấm Lưu & áp dụng để cập nhật ngay trên Bio. Giữ chữ trắng và quầng sáng theo màu giao diện.')
        ]);
    }
    function appearancePage() {
        const a = state.config.appearance;
        const controls = [
            ['backgroundOpacity', 'Độ hiện nền mã', 0, 1, .05, ''], ['particlesOpacity', 'Độ hiện particles', 0, 1, .05, ''],
            ['musicSensitivity', 'Độ nhạy sóng nhạc', .2, 2, .05, '×'], ['musicGlow', 'Quầng sáng ngoài cột', 0, 2, .05, '×'], ['coverPulsePercent', 'Độ nở bìa tối đa', 0, 8, .25, '%']
        ];
        const ranges = controls.map(([key, label, min, max, step, suffix]) => {
            const output = node('output', {}, `${a[key]}${suffix}`), input = node('input', { type: 'range', min, max, step, value: a[key], 'aria-label': label });
            input.addEventListener('input', () => { a[key] = Number(input.value); output.textContent = `${a[key]}${suffix}`; setDirty(); });
            return node('label', {}, [label, node('div', { class: 'range-row' }, [input, output])]);
        });
        return [panel('Mặc định của website', 'Khách đã chọn màu hoặc ngôn ngữ riêng vẫn giữ lựa chọn đó.', [node('div', { class: 'form-grid' }, [field('Màu accent mặc định', a.accentColor, v => { a.accentColor = v; }, { type: 'color' }), field('Ngôn ngữ mặc định', a.defaultLanguage, v => { a.defaultLanguage = v; }, { options: [{ value: 'vi', label: 'Tiếng Việt' }, { value: 'en', label: 'English' }] }), checkbox('Hiện chuyển cảnh khi vào Bio', a.introEnabled, v => { a.introEnabled = v; }), checkbox('Bật nền Letter Glitch', a.letterGlitchEnabled, v => { a.letterGlitchEnabled = v; }), checkbox('Bật particles trong các card', a.particlesEnabled, v => { a.particlesEnabled = v; })])]), panel('Mức hiệu ứng', 'Các thông số được giới hạn để giữ giao diện ổn định trên điện thoại.', [node('div', { class: 'form-grid' }, ranges), node('p', { class: 'helper-note' }, 'Thân cột sóng vẫn trắng, ô đầu trong suốt. Màu accent chỉ dùng ở viền, glow và tia lóe. Chế độ giảm chuyển động của thiết bị luôn được ưu tiên.')])];
    }
    function render() {
        if (!state.config) return;
        previewDisposers.splice(0).forEach(dispose => dispose());
        clearInterval(editorTimer); $('#editor-audio')?.pause(); lyricsRequest++;
        $('#page-title').textContent = titles[state.tab];
        document.querySelectorAll('[data-tab]').forEach(button => { const active = button.dataset.tab === state.tab; button.classList.toggle('active', active); if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current'); });
        const views = { overview, music: musicPage, content: contentPage, projects: projectPage, appearance: () => [musicTitlePanel(), musicLyricPanel(), ...appearancePage()] };
        $('#page-content').replaceChildren(...views[state.tab]()); updateSaveState();
    }
    async function save() {
        if (!state.config || state.busy) return; state.busy = true; notice(); updateSaveState('Đang lưu…');
        try {
            const result = await api('config', { method: 'PUT', body: { config: state.config, lyrics: Object.fromEntries(state.lyrics) } });
            state.revision = result.revision; state.lyrics.clear(); state.dirty = false;
            toast('Đã lưu và áp dụng lên Bio.'); notice('Nội dung đã được áp dụng. Trang Bio đang mở sẽ tự nhận bản mới.');
            const snapshot = await api('bootstrap'); state.history = snapshot.history; state.media = snapshot.media;
        } finally { state.busy = false; updateSaveState(); }
    }
    async function showHistory() {
        const result = await api('bootstrap'); state.history = result.history;
        const list = $('#history-list'); list.replaceChildren(...state.history.map(item => node('div', { class: 'info-row' }, [node('div', {}, [node('p', {}, new Date(item.savedAt).toLocaleString('vi-VN')), node('span', { class: 'muted' }, 'Nội dung trước một lần áp dụng')]), button('Khôi phục', async () => { if (!confirm('Khôi phục bản này? Nội dung hiện tại cũng được giữ thành một bản lưu để hoàn tác.')) return; const result = await api(`restore/${item.id}`, { method: 'POST', body: {} }); state.revision = result.revision; $('#history-dialog').close(); await load(); toast('Đã khôi phục và áp dụng bản lưu.'); })])));
        if (!state.history.length) list.append(node('div', { class: 'empty' }, 'Chưa có bản lưu. Lần lưu đầu tiên sẽ tạo bản trước đó.')); $('#history-dialog').showModal();
    }
    function download(name, content, type = 'application/json') { const url = URL.createObjectURL(new Blob([content], { type })), link = node('a', { href: url, download: name }); link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    function exportConfig() { download(`meow-bio-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(state.config, null, 2)); }
    async function importConfig() { const [file] = await pickFiles('.json,application/json'); if (!file) return; if (file.size > 2_000_000) throw new Error('File cấu hình tối đa 2 MB.'); let config; try { config = JSON.parse(await file.text()); } catch { throw new Error('File JSON chưa hợp lệ.'); } if (config.schemaVersion !== 1 || !config.profile || !config.music || !config.appearance) throw new Error('File không phải cấu hình Meow Bio tương thích.'); if (!confirm('Nạp cấu hình này vào bản đang chỉnh? Chỉ áp dụng lên web khi em bấm lưu.')) return; state.config = config; state.lyrics.clear(); state.playlist = config.music.playlists[0]?.id || ''; state.track = ''; setDirty(); render(); }
    async function logout() { if (state.dirty && !confirm('Đăng xuất và bỏ các thay đổi chưa lưu?')) return; await api('logout', { method: 'POST', body: {} }); state.session = null; state.dirty = false; previewDisposers.splice(0).forEach(dispose => dispose()); $('#login-form').reset(); showLogin(); }
    $('#navigation').addEventListener('click', event => { const target = event.target.closest('[data-tab]'); if (!target || !titles[target.dataset.tab]) return; state.tab = target.dataset.tab; notice(); render(); scrollTo({ top: 0, behavior: 'instant' }); });
    $('#save-button').addEventListener('click', invoke(save)); $('#logout-button').addEventListener('click', invoke(logout));
    $('#refresh-button').addEventListener('click', invoke(async () => { if (state.dirty && !confirm('Tải lại sẽ bỏ thay đổi chưa lưu ở form này. Tiếp tục?')) return; await load(); notice('Đã tải dữ liệu mới nhất.'); }));
    $('#history-close').addEventListener('click', () => $('#history-dialog').close());
    window.addEventListener('pagehide', () => previewDisposers.splice(0).forEach(dispose => dispose()));
    window.addEventListener('pageshow', event => { if (event.persisted && state.session) render(); });
    window.addEventListener('beforeunload', event => { if (state.dirty) { event.preventDefault(); event.returnValue = ''; } });
    document.addEventListener('keydown', event => { if (event.code !== 'Space' || event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.target.closest('input,textarea,select,[contenteditable]')) return; const audio = $('#editor-audio'); if (!audio || event.target.closest('audio')) return; event.preventDefault(); if (audio.paused) audio.play().catch(showError); else audio.pause(); });
    api('session').then(async result => { if (result.authenticated) { state.session = result; await load(); } else showLogin(result.setupRequired); }).catch(error => { showLogin(); $('#login-error').textContent = error.message; });
})();
