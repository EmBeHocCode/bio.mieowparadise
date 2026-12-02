import http from 'node:http';
import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { isIP } from 'node:net';
import { createReadStream } from 'node:fs';
import { readFile, open, rename, rm, stat } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { ContentStore } from './store.mjs';
import { VisitorStore } from './visitors.mjs';
import { InputError, ranges, seed } from './schema.mjs';

const scrypt = promisify(scryptCallback), base = dirname(fileURLToPath(import.meta.url));
const equal = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && timingSafeEqual(x, y); };
const hash = value => createHash('sha256').update(value).digest('hex');
const loopback = value => ['127.0.0.1', '::1', '::ffff:127.0.0.1', 'localhost', '[::1]'].includes(value);
const mediaPattern = /^[a-f\d-]{36}\.(?:mp3|wav|png|jpe?g|webp|gif|avif)$/;
const mimeTypes = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif' };
function validSignature(bytes, extension) {
    if (extension === '.mp3') return bytes.subarray(0, 3).toString() === 'ID3' || bytes[0] === 255 && (bytes[1] & 224) === 224;
    if (extension === '.wav') return bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WAVE';
    if (extension === '.png') return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (['.jpg', '.jpeg'].includes(extension)) return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (extension === '.gif') return /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString());
    if (extension === '.webp') return bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
    return extension === '.avif' && bytes.subarray(4, 8).toString() === 'ftyp' && /avif|avis/.test(bytes.subarray(8, 32).toString());
}
async function jsonBody(req, limit = 2_000_000) {
    const parts = []; let size = 0;
    for await (const part of req) { size += part.length; if (size > limit) throw new InputError('Dữ liệu gửi lên quá lớn.', 413); parts.push(part); }
    try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw new InputError('Dữ liệu JSON không hợp lệ.'); }
}
async function passwordHash(password, salt) { return Buffer.from(await scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })).toString('hex'); }

export async function createAdminServer({ dataDir, publicOrigin = '', publicBase = 'https://bio.mieowparadise.io.vn/', adminDir = resolve(base, '../../admin') } = {}) {
    if (!dataDir) throw new Error('A dedicated dataDir outside public_html is required.');
    if (publicOrigin) {
        const parsed = new URL(publicOrigin);
        if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback(parsed.hostname))) throw new Error('Admin origin must use HTTPS.');
        publicOrigin = parsed.origin;
    }
    const store = await new ContentStore(dataDir).init(), sessions = new Map(), attempts = new Map(), streams = new Set();
    const visitors = await new VisitorStore(dataDir).init(), visitAttempts = new Map();
    const secure = publicOrigin.startsWith('https:'), cookieName = secure ? '__Host-bio-admin' : 'bio_admin_dev';
    const originFor = req => publicOrigin || (loopback(new URL(`http://${req.headers.host}`).hostname) ? `http://${req.headers.host}` : '');
    const tokenFrom = req => String(req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    function sessionFor(req) {
        const token = tokenFrom(req); if (!token) return null;
        const key = hash(token), session = sessions.get(key);
        if (session && session.expires > Date.now()) return session;
        sessions.delete(key); return null;
    }
    function cookie(value, age = 43200) { return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`; }
    function checkOrigin(req) { if (!originFor(req) || req.headers.origin !== originFor(req)) throw new InputError('Yêu cầu không đến từ trang quản trị.', 403); }
    function requireSession(req, mutation = false) {
        const session = sessionFor(req); if (!session) throw new InputError('Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.', 401);
        if (mutation) { checkOrigin(req); if (!equal(req.headers['x-csrf-token'], session.csrf)) throw new InputError('Phiên bảo vệ không hợp lệ. Tải lại trang rồi thử lại.', 403); }
        return session;
    }
    const json = (res, status, data, extra = {}) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(data)); };
    const changed = () => { for (const stream of streams) stream.write(`data: ${JSON.stringify({ version: store.state.publicVersion })}\n\n`); };
    const expected = req => String(req.headers['if-match'] || '').replace(/^"|"$/g, '');
    const allTracks = () => store.state.config.music.playlists.flatMap(pl => pl.tracks);
    function publishedConfig() {
        const config = structuredClone(store.state.config);
        for (const key of ['covers', 'services', 'focus', 'skills', 'tools', 'links', 'projects', 'connections']) config[key] = (config[key] || []).filter(item => item.enabled);
        config.music.playlists = config.music.playlists.filter(pl => pl.enabled).map(pl => ({ ...pl, tracks: pl.tracks.filter(track => track.enabled) }));
        const ids = new Set(config.music.playlists.map(pl => pl.id));
        if (!ids.has(config.music.startupPlaylist)) config.music.startupPlaylist = 'random';
        config.music.startupRandomPlaylists = config.music.startupRandomPlaylists.filter(id => ids.has(id));
        return config;
    }
    function publicData(req) {
        const origin = originFor(req), config = publishedConfig();
        for (const playlist of config.music.playlists) for (const track of playlist.tracks) {
            const lyrics = store.state.lyrics[track.id];
            if (lyrics) track.lyricsUrl = `${origin}/lyrics/${encodeURIComponent(track.id)}.lrc?v=${lyrics.revision}`;
        }
        return { version: store.state.publicVersion, updatedAt: store.state.updatedAt, config };
    }
    async function upload(req, res) {
        requireSession(req, true);
        let name; try { name = decodeURIComponent(String(req.headers['x-file-name'] || '')); } catch { throw new InputError('Tên file không hợp lệ.'); }
        if (!name || name.length > 250 || /[\\/\u0000-\u001f]/.test(name)) throw new InputError('Tên file không hợp lệ.');
        const extension = extname(name).toLowerCase(), type = mimeTypes[extension];
        if (!type) throw new InputError('Chỉ nhận MP3/WAV và PNG/JPG/WebP/GIF/AVIF.');
        const limit = type.startsWith('audio/') ? 200 * 1024 * 1024 : 20 * 1024 * 1024;
        const length = Number(req.headers['content-length']);
        if (!Number.isSafeInteger(length) || length <= 0) throw new InputError('Không đọc được kích thước file.', 411);
        if (length > limit) throw new InputError('File vượt giới hạn: nhạc 200 MB, ảnh 20 MB.', 413);
        const file = randomUUID() + extension, temp = join(store.directory, 'tmp', file), destination = join(store.directory, 'media', file);
        let received = 0, header = Buffer.alloc(0), published = false;
        const handle = await open(temp, 'wx', 0o600);
        try {
            for await (const chunk of req) {
                received += chunk.length; if (received > limit || received > length) throw new InputError('File vượt kích thước cho phép.', 413);
                if (header.length < 64) header = Buffer.concat([header, chunk.subarray(0, 64 - header.length)]);
                await handle.writeFile(chunk);
            }
            if (received !== length || !validSignature(header, extension)) throw new InputError('Nội dung file không khớp định dạng đã chọn.');
            await handle.sync(); await handle.close(); await rename(temp, destination);
            const entry = { id: file, name, type, bytes: received, url: `${originFor(req)}/media/${file}`, createdAt: new Date().toISOString(), trashed: false };
            await store.mutate(next => next.media.push(entry)); published = true;
            json(res, 201, { media: entry });
        } finally {
            await handle.close().catch(() => {});
            if (!published) { await rm(temp, { force: true }).catch(() => {}); await rm(destination, { force: true }).catch(() => {}); }
        }
    }
    async function serveMedia(req, res, file) {
        if (!mediaPattern.test(file)) throw new InputError('Không tìm thấy file.', 404);
        const media = store.state.media.find(item => item.id === file && !item.trashed);
        if (!media || !sessionFor(req) && !JSON.stringify(publishedConfig()).includes(`/media/${file}`)) throw new InputError('Không tìm thấy file.', 404);
        const target = join(store.directory, 'media', file), info = await stat(target);
        let start = 0, end = info.size - 1, partial = false;
        if (req.headers.range) {
            const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
            if (!match || !match[1] && !match[2]) { res.writeHead(416, { 'Content-Range': `bytes */${info.size}` }); return res.end(); }
            if (!match[1]) start = Math.max(0, info.size - Number(match[2]));
            else { start = Number(match[1]); if (match[2]) end = Math.min(end, Number(match[2])); }
            if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= info.size) { res.writeHead(416, { 'Content-Range': `bytes */${info.size}` }); return res.end(); }
            partial = true;
        }
        res.writeHead(partial ? 206 : 200, { 'Content-Type': media.type, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': sessionFor(req) ? 'private, no-store' : 'public, max-age=31536000, immutable', ...(partial ? { 'Content-Range': `bytes ${start}-${end}/${info.size}` } : {}) });
        if (req.method === 'HEAD') return res.end();
        createReadStream(target, { start, end }).on('error', () => res.destroy()).pipe(res);
    }
    const server = http.createServer(async (req, res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Frame-Options', 'DENY');
        let pathname;
        try {
            pathname = new URL(req.url, originFor(req) || 'http://invalid').pathname;
            const isPublic = pathname.startsWith('/media/') || pathname.startsWith('/lyrics/') || pathname.startsWith('/api/public/');
            const visitRoute = pathname === '/api/public/visits';
            const visitOrigin = req.headers.origin && [new URL(publicBase).origin, originFor(req)].includes(req.headers.origin);
            if (isPublic) { if (!visitRoute || req.method === 'GET') res.setHeader('Access-Control-Allow-Origin', '*'); else if (visitOrigin) res.setHeader('Access-Control-Allow-Origin', req.headers.origin); res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges'); res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'); }
            if (visitRoute) res.setHeader('Vary', 'Origin');
            if (req.method === 'OPTIONS') {
                const allowed = isPublic && (!visitRoute || visitOrigin);
                res.writeHead(allowed ? 204 : 403, allowed ? { 'Access-Control-Allow-Methods': visitRoute ? 'GET, POST, OPTIONS' : 'GET, HEAD, OPTIONS', 'Access-Control-Allow-Headers': visitRoute ? 'Content-Type' : 'Range' } : {}); return res.end();
            }
            if (pathname === '/health' && req.method === 'GET') return json(res, 200, { ok: true, service: 'meow-bio-admin' });
            if (visitRoute && req.method === 'GET') return json(res, 200, { count: visitors.count });
            if (visitRoute && req.method === 'POST') {
                if (!visitOrigin) throw new InputError('Nguồn truy cập không hợp lệ.', 403);
                if (String(req.headers['content-type']).split(';')[0] !== 'application/json') throw new InputError('Dữ liệu truy cập không hợp lệ.', 415);
                const body = await jsonBody(req, 128);
                const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').at(-1)?.trim();
                const ip = loopback(req.socket.remoteAddress) && isIP(forwarded) ? forwarded : req.socket.remoteAddress;
                const result = await visitors.register(body?.visitorId, () => {
                    const now = Date.now(), prior = visitAttempts.get(ip);
                    if (prior?.until > now && prior.count >= 60) throw new InputError('Quá nhiều thiết bị mới. Thử lại sau một phút.', 429);
                    if (visitAttempts.size > 1000) visitAttempts.delete(visitAttempts.keys().next().value);
                    visitAttempts.set(ip, { count: prior?.until > now ? prior.count + 1 : 1, until: prior?.until > now ? prior.until : now + 60000 });
                });
                return json(res, 200, result);
            }
            if (pathname === '/api/public/site' && req.method === 'GET') return json(res, 200, publicData(req));
            if (pathname === '/api/public/events' && req.method === 'GET') {
                res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
                res.write(`data: ${JSON.stringify({ version: store.state.publicVersion })}\n\n`); streams.add(res); req.on('close', () => streams.delete(res)); return;
            }
            if (pathname.startsWith('/lyrics/') && req.method === 'GET') {
                let id; try { id = decodeURIComponent(pathname.slice(8).replace(/\.lrc$/, '')); } catch { throw new InputError('Không tìm thấy lời.', 404); }
                const track = publishedConfig().music.playlists.flatMap(pl => pl.tracks).find(track => track.id === id), lyrics = store.state.lyrics[id];
                if (!track || !lyrics) throw new InputError('Chưa có lời cho bài này.', 404);
                res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(lyrics.text);
            }
            if (pathname.startsWith('/media/') && ['GET', 'HEAD'].includes(req.method)) return await serveMedia(req, res, pathname.slice(7));
            if (pathname === '/api/admin/session' && req.method === 'GET') {
                const account = await store.account(), session = sessionFor(req);
                return json(res, 200, { authenticated: Boolean(session), username: session?.username || '', csrf: session?.csrf || '', setupRequired: !account, publicBase });
            }
            if (pathname === '/api/admin/setup' && req.method === 'POST') {
                const host = new URL(`http://${req.headers.host}`).hostname;
                let from; try { from = new URL(req.headers.origin); } catch { throw new InputError('Chỉ khởi tạo qua localhost/tunnel.', 403); }
                if (!loopback(req.socket.remoteAddress) || !loopback(host) || !loopback(from.hostname) || from.host !== req.headers.host) throw new InputError('Chỉ khởi tạo tài khoản qua localhost/tunnel SSH.', 403);
                const body = await jsonBody(req, 8000);
                if (!/^[a-z0-9_-]{3,64}$/i.test(body.username || '') || typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 256) throw new InputError('Tên đăng nhập 3–64 ký tự; mật khẩu tối thiểu 12 ký tự.');
                if (await store.account()) throw new InputError('Tài khoản đã được khởi tạo.', 409);
                const salt = randomBytes(16).toString('hex'), digest = await passwordHash(body.password, salt);
                await store.createAccount({ username: body.username, salt, digest, createdAt: new Date().toISOString() });
                return json(res, 201, { ok: true, adminUrl: publicOrigin || `http://${req.headers.host}` });
            }
            if (pathname === '/api/admin/login' && req.method === 'POST') {
                checkOrigin(req);
                const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').at(-1)?.trim();
                const ip = loopback(req.socket.remoteAddress) && isIP(forwarded) ? forwarded : req.socket.remoteAddress;
                const prior = attempts.get(ip);
                if (prior && prior.until > Date.now() && prior.count >= 6) throw new InputError('Đăng nhập sai nhiều lần. Thử lại sau 15 phút.', 429);
                if (attempts.size > 1000) attempts.delete(attempts.keys().next().value);
                attempts.set(ip, { count: prior?.until > Date.now() ? prior.count + 1 : 1, until: prior?.until > Date.now() ? prior.until : Date.now() + 900000 });
                const body = await jsonBody(req, 8000), account = await store.account();
                if (!account) throw new InputError('Chủ web chưa khởi tạo tài khoản quản trị.', 409);
                const password = typeof body.password === 'string' && body.password.length <= 256 ? body.password : '';
                const digest = await passwordHash(password, account.salt);
                if (!equal(body.username, account.username) || !equal(digest, account.digest)) throw new InputError('Tên đăng nhập hoặc mật khẩu không đúng.', 401);
                attempts.delete(ip);
                for (const [key, value] of sessions) if (value.expires <= Date.now()) sessions.delete(key);
                const token = randomBytes(32).toString('hex'), session = { username: account.username, csrf: randomBytes(32).toString('hex'), expires: Date.now() + 43200000 };
                sessions.set(hash(token), session);
                return json(res, 200, { authenticated: true, username: session.username, csrf: session.csrf }, { 'Set-Cookie': cookie(token) });
            }
            if (pathname === '/api/admin/logout' && req.method === 'POST') { requireSession(req, true); sessions.delete(hash(tokenFrom(req))); return json(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) }); }
            if (pathname === '/api/admin/bootstrap' && req.method === 'GET') {
                requireSession(req);
                return json(res, 200, { revision: store.state.revision, publicVersion: store.state.publicVersion, updatedAt: store.state.updatedAt, config: store.state.config, media: store.state.media, fields: seed.fields, ranges, publicBase, history: await store.history() });
            }
            if (pathname === '/api/admin/config' && req.method === 'PUT') {
                requireSession(req, true); const body = await jsonBody(req), result = await store.saveConfig(body.config || body, expected(req), body.lyrics || {}); changed(); return json(res, 200, result);
            }
            if (pathname.startsWith('/api/admin/lyrics/') && ['GET', 'PUT'].includes(req.method)) {
                requireSession(req, req.method === 'PUT');
                const id = decodeURIComponent(pathname.slice('/api/admin/lyrics/'.length));
                if (!allTracks().some(track => track.id === id)) throw new InputError('Không tìm thấy bài hát.', 404);
                if (req.method === 'GET') return json(res, 200, { text: store.state.lyrics[id]?.text || '', revision: store.state.revision });
                const body = await jsonBody(req, 600000), result = await store.saveLyrics(id, body.text, expected(req)); changed(); return json(res, 200, result);
            }
            if (pathname === '/api/admin/upload' && req.method === 'POST') return await upload(req, res);
            if (pathname.startsWith('/api/admin/media/') && req.method === 'PATCH') {
                requireSession(req, true); const file = pathname.slice('/api/admin/media/'.length), body = await jsonBody(req, 1000);
                if (!mediaPattern.test(file) || typeof body.trashed !== 'boolean') throw new InputError('File không hợp lệ.');
                const result = await store.mutate(next => {
                    const item = next.media.find(item => item.id === file); if (!item) throw new InputError('Không tìm thấy file.', 404);
                    if (body.trashed && JSON.stringify(next.config).includes(`/media/${file}`)) throw new InputError('File đang được dùng. Gỡ khỏi nội dung rồi lưu trước khi chuyển vào thùng rác.', 409);
                    item.trashed = body.trashed;
                }); return json(res, 200, result);
            }
            if (pathname.startsWith('/api/admin/restore/') && req.method === 'POST') {
                requireSession(req, true); const result = await store.restore(pathname.slice('/api/admin/restore/'.length), expected(req)); changed(); return json(res, 200, result);
            }
            const asset = { '/': ['index.html', 'text/html; charset=utf-8'], '/index.html': ['index.html', 'text/html; charset=utf-8'], '/admin.css': ['admin.css', 'text/css; charset=utf-8'], '/admin.js': ['admin.js', 'application/javascript; charset=utf-8'], '/lrc.js': ['../js/music-lyrics.js', 'application/javascript; charset=utf-8'], '/image-framing.js': ['../js/image-framing.js', 'application/javascript; charset=utf-8'], '/music-title.js': ['../js/music-title.js', 'application/javascript; charset=utf-8'], '/music-title-font.ttf': ['../assets/vendor/bungee-shade/BungeeShade-Regular.ttf', 'font/ttf'], '/music-title-font-license.txt': ['../assets/vendor/bungee-shade/LICENSE.md', 'text/plain; charset=utf-8'], '/title-preview.html': ['title-preview.html', 'text/html; charset=utf-8'], '/title-preview.js': ['title-preview.js', 'application/javascript; charset=utf-8'], '/title-preview.css': ['title-preview.css', 'text/css; charset=utf-8'], '/title-preview-source.txt': ['../index.html', 'text/plain; charset=utf-8'], '/profile-music-stage.js': ['../js/profile-music-stage.js', 'application/javascript; charset=utf-8'], '/assets/vendor/bungee-shade/BungeeShade-Regular.ttf': ['../assets/vendor/bungee-shade/BungeeShade-Regular.ttf', 'font/ttf'], '/css/style.css': ['../css/style.css', 'text/css; charset=utf-8'], '/css/typography.css': ['../css/typography.css', 'text/css; charset=utf-8'], '/css/music-player.css': ['../css/music-player.css', 'text/css; charset=utf-8'], '/css/profile-layout.css': ['../css/profile-layout.css', 'text/css; charset=utf-8'], '/css/profile-card-deck.css': ['../css/profile-card-deck.css', 'text/css; charset=utf-8'], '/css/music-artwork.css': ['../css/music-artwork.css', 'text/css; charset=utf-8'], '/css/music-instrumental-scene.css': ['../css/music-instrumental-scene.css', 'text/css; charset=utf-8'], '/css/music-title-effects.css': ['../css/music-title-effects.css', 'text/css; charset=utf-8'], '/css/music-visualizer.css': ['../css/music-visualizer.css', 'text/css; charset=utf-8'], '/css/dock.css': ['../css/dock.css', 'text/css; charset=utf-8'], '/css/music-motion.css': ['../css/music-motion.css', 'text/css; charset=utf-8'], '/css/music-select.css': ['../css/music-select.css', 'text/css; charset=utf-8'], '/css/page-arrival.css': ['../css/page-arrival.css', 'text/css; charset=utf-8'], '/css/music-lyric-type.css': ['../css/music-lyric-type.css', 'text/css; charset=utf-8'], '/css/focus-stability.css': ['../css/focus-stability.css', 'text/css; charset=utf-8'], '/css/owner-images.css': ['../css/owner-images.css', 'text/css; charset=utf-8'], '/assets/vendor/tapestry/Tapestry-Regular.ttf': ['../assets/vendor/tapestry/Tapestry-Regular.ttf', 'font/ttf'] }[pathname];
            if (asset && req.method === 'GET') {
                res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; media-src 'self' https: blob:; connect-src 'self'; frame-ancestors ${pathname === '/title-preview.html' ? "'self'" : "'none'"}; base-uri 'none'; form-action 'self'`);
                res.writeHead(200, { 'Content-Type': asset[1], 'Cache-Control': 'no-cache' }); return res.end(await readFile(join(adminDir, asset[0])));
            }
            throw new InputError('Không tìm thấy địa chỉ này.', 404);
        } catch (error) {
            if (!res.headersSent && !res.destroyed) json(res, error.status || 500, { error: error.status ? error.message : 'Chưa xử lý được yêu cầu. Dữ liệu đã lưu vẫn được giữ nguyên.' });
            else if (!res.destroyed) res.end();
        }
    });
    server.requestTimeout = 180000; server.headersTimeout = 20000;
    const heartbeat = setInterval(() => { for (const stream of streams) stream.write(': heartbeat\n\n'); }, 20000); heartbeat.unref();
    return { server, store, async close() { clearInterval(heartbeat); for (const stream of streams) stream.end(); await new Promise(resolve => server.close(resolve)); } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const app = await createAdminServer({ dataDir: process.env.BIO_ADMIN_DATA || join(homedir(), '.meow-bio-admin'), publicOrigin: process.env.BIO_ADMIN_ORIGIN || '', publicBase: process.env.BIO_PUBLIC_BASE || 'https://bio.mieowparadise.io.vn/' });
    const port = Number(process.env.BIO_ADMIN_PORT || 9108);
    app.server.listen(port, '127.0.0.1', () => console.log(`Meow Bio admin listening on 127.0.0.1:${port}`));
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.close().then(() => process.exit(0)));
}
