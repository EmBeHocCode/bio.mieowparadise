import { readFileSync } from 'node:fs';

export const seed = JSON.parse(readFileSync(new URL('./seed.json', import.meta.url), 'utf8'));
export const seedLyrics = JSON.parse(readFileSync(new URL('./seed-lyrics.json', import.meta.url), 'utf8'));
export const ranges = Object.freeze({ backgroundOpacity: [0, 1], particlesOpacity: [0, 1], musicSensitivity: [.2, 2], musicGlow: [0, 2], coverPulsePercent: [0, 8], musicTitleSize: [12, 32], musicLyricSize: [12, 32] });
export class InputError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const fail = path => { throw new InputError(`Giá trị không hợp lệ: ${path}`); };
const object = (v, path) => v && typeof v === 'object' && !Array.isArray(v) ? v : fail(path);
const text = (v, path, max = 2000, required = false) => typeof v === 'string' && v.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v) && (!required || v.trim()) ? v : fail(path);
const bool = (v, path) => typeof v === 'boolean' ? v : fail(path);
const number = (v, path, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fail(path);
const id = (v, path) => /^[a-z0-9][a-z0-9:._-]{0,199}$/i.test(text(v, path, 200, true)) && !['__proto__', 'constructor', 'prototype'].includes(v) ? v : fail(path);
const icon = (v, path) => /^(?:fa[sbr]?|fa-solid|fa-brands) fa-[a-z0-9-]+$/.test(text(v, path, 80)) ? v : fail(path);
const locale = (v, path, max = 5000) => { object(v, path); return { vi: text(v.vi, `${path}.vi`, max), en: text(v.en, `${path}.en`, max) }; };
const array = (v, path, mapper, max = 100) => {
    if (!Array.isArray(v) || v.length > max) fail(path);
    const result = v.map((value, index) => mapper(object(value, `${path}.${index}`), `${path}.${index}`));
    const ids = result.filter(item => item.id).map(item => item.id);
    if (new Set(ids).size !== ids.length) fail(`${path}: trùng ID`);
    return result;
};
export function safeUrl(value, path, { empty = true, contact = false } = {}) {
    text(value, path, 3000, !empty);
    if (!value && empty) return '';
    if (/[\s\\\u0000-\u001f]/.test(value) || /%(?:00|0a|0d|5c)/i.test(value)) fail(path);
    if (/^(?:\.\/|\/)(?:assets|media)\//.test(value)) {
        let decoded; try { decoded = decodeURIComponent(value); } catch { fail(path); }
        if (decoded.split('/').some(part => part === '..' || part === '.') && !decoded.startsWith('./')) fail(path);
        if (decoded.replace(/^\.\//, '').split('/').some(part => part === '..' || part === '.')) fail(path);
        return value;
    }
    let parsed; try { parsed = new URL(value); } catch { fail(path); }
    const localHttp = parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
    if (!(parsed.protocol === 'https:' || localHttp || contact && ['mailto:', 'tel:'].includes(parsed.protocol)) || parsed.username || parsed.password) fail(path);
    return value;
}
const action = (v, path) => ({ label: locale(v.label, `${path}.label`, 160), url: safeUrl(v.url, `${path}.url`, { contact: true }), icon: icon(v.icon, `${path}.icon`) });
const card = (v, path) => ({ id: id(v.id, `${path}.id`), icon: icon(v.icon, `${path}.icon`), title: locale(v.title, `${path}.title`, 180), description: locale(v.description, `${path}.description`), enabled: bool(v.enabled, `${path}.enabled`) });

export function validateConfig(input) {
    const v = object(input, 'config');
    if (v.schemaVersion !== 1) fail('schemaVersion');
    const p = object(v.profile, 'profile'), a = object(v.appearance, 'appearance'), m = object(v.music, 'music');
    const profile = {};
    for (const key of ['displayName', 'fullName', 'githubUsername', 'signatureYear']) profile[key] = text(p[key], `profile.${key}`, 100, true);
    if (!/^[a-z0-9-]{1,39}$/i.test(profile.githubUsername) || !/^\d{4}$/.test(profile.signatureYear)) fail('profile');
    for (const key of ['website', 'avatar', 'frame', 'focusAvatar']) profile[key] = safeUrl(p[key], `profile.${key}`, { empty: key === 'frame' });
    profile.imageAdjustments = {};
    for (const key of ['avatar', 'frame', 'focusAvatar']) {
        const settings = p.imageAdjustments?.[key] || {};
        const fit = settings.fit ?? (key === 'frame' ? 'contain' : 'cover');
        if (!['cover', 'contain'].includes(fit)) fail(`profile.imageAdjustments.${key}.fit`);
        profile.imageAdjustments[key] = { fit, scale: number(settings.scale ?? 1, `profile.imageAdjustments.${key}.scale`, .5, key === 'frame' ? 1.5 : 3), x: number(settings.x ?? 0, `profile.imageAdjustments.${key}.x`, -100, 100), y: number(settings.y ?? 0, `profile.imageAdjustments.${key}.y`, -100, 100) };
    }
    const content = {};
    object(v.content, 'content');
    for (const field of seed.fields) content[field.id] = locale(v.content[field.id], `content.${field.id}`, 10000);
    const appearance = { accentColor: text(a.accentColor, 'appearance.accentColor', 7), defaultLanguage: a.defaultLanguage };
    if (!/^#[a-f\d]{6}$/i.test(appearance.accentColor) || !['vi', 'en'].includes(a.defaultLanguage)) fail('appearance');
    for (const key of ['introEnabled', 'letterGlitchEnabled', 'particlesEnabled']) appearance[key] = bool(a[key], `appearance.${key}`);
    for (const [key, [min, max]] of Object.entries(ranges)) appearance[key] = number(['musicTitleSize', 'musicLyricSize'].includes(key) ? a[key] ?? 18 : a[key], `appearance.${key}`, min, max);
    const music = {
        startupPlaylist: text(m.startupPlaylist, 'music.startupPlaylist', 200, true),
        startupRandomPlaylists: Array.isArray(m.startupRandomPlaylists) && m.startupRandomPlaylists.every(s => typeof s === 'string') ? [...new Set(m.startupRandomPlaylists)] : fail('music.startupRandomPlaylists'),
        playlists: array(m.playlists, 'music.playlists', (pl, path) => ({
            id: id(pl.id, `${path}.id`), name: text(pl.name, `${path}.name`, 160, true), folder: text(pl.folder || pl.id, `${path}.folder`, 200), enabled: bool(pl.enabled, `${path}.enabled`),
            tracks: array(pl.tracks, `${path}.tracks`, (track, path) => ({ id: id(track.id, `${path}.id`), title: text(track.title, `${path}.title`, 250, true), file: text(track.file, `${path}.file`, 250, true), url: safeUrl(track.url, `${path}.url`, { empty: false }), enabled: bool(track.enabled, `${path}.enabled`) }), 500)
        }), 100)
    };
    const playlistIds = new Set(music.playlists.map(pl => pl.id));
    if (music.startupPlaylist !== 'random' && !playlistIds.has(music.startupPlaylist)) fail('music.startupPlaylist');
    if (music.startupRandomPlaylists.some(key => !playlistIds.has(key))) fail('music.startupRandomPlaylists');
    const trackIds = music.playlists.flatMap(pl => pl.tracks.map(track => track.id));
    if (new Set(trackIds).size !== trackIds.length) fail('music: ID bài hát bị trùng');
    return {
        schemaVersion: 1, profile, content, appearance, music,
        covers: array(v.covers, 'covers', (c, path) => ({ id: id(c.id, `${path}.id`), name: text(c.name, `${path}.name`, 250), url: safeUrl(c.url, `${path}.url`, { empty: false }), enabled: bool(c.enabled, `${path}.enabled`), fit: c.fit === undefined ? 'cover' : ['cover', 'contain'].includes(c.fit) ? c.fit : fail(`${path}.fit`), scale: number(c.scale ?? 1, `${path}.scale`, .5, 3), x: number(c.x ?? 0, `${path}.x`, -100, 100), y: number(c.y ?? 0, `${path}.y`, -100, 100) }), 1000),
        services: array(v.services, 'services', card), focus: array(v.focus, 'focus', card),
        tools: array(v.tools || seed.config.tools || [], 'tools', (s, path) => ({ id: id(s.id, `${path}.id`), title: text(s.title, `${path}.title`, 160, true), icon: icon(s.icon, `${path}.icon`), enabled: bool(s.enabled, `${path}.enabled`) })),
        skills: array(v.skills, 'skills', (s, path) => ({ id: id(s.id, `${path}.id`), title: locale(s.title, `${path}.title`, 250), level: locale(s.level, `${path}.level`, 150), progress: number(s.progress, `${path}.progress`, 0, 100), enabled: bool(s.enabled, `${path}.enabled`) })),
        links: array(v.links, 'links', (l, path) => ({ id: id(l.id, `${path}.id`), label: text(l.label, `${path}.label`, 160), url: safeUrl(l.url, `${path}.url`, { contact: true, empty: false }), icon: icon(l.icon, `${path}.icon`), enabled: bool(l.enabled, `${path}.enabled`) })),
        projects: array(v.projects, 'projects', (p, path) => ({ id: id(p.id, `${path}.id`), title: text(p.title, `${path}.title`, 200, true), badge: text(p.badge, `${path}.badge`, 100), image: safeUrl(p.image, `${path}.image`), description: locale(p.description, `${path}.description`), details: array(p.details, `${path}.details`, (d, path) => ({ label: text(d.label, `${path}.label`, 80), value: locale(d.value, `${path}.value`, 1000) }), 8), actions: array(p.actions, `${path}.actions`, action, 8), enabled: bool(p.enabled, `${path}.enabled`) })),
        connections: array(v.connections, 'connections', (c, path) => ({ id: id(c.id, `${path}.id`), title: text(c.title, `${path}.title`, 180), badge: text(c.badge, `${path}.badge`, 100), icon: icon(c.icon, `${path}.icon`), description: locale(c.description, `${path}.description`), actions: array(c.actions, `${path}.actions`, action, 8), enabled: bool(c.enabled, `${path}.enabled`) }))
    };
}
