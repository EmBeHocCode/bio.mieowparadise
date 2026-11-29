import { mkdir, readFile, writeFile, rename, readdir, open } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { seed, seedLyrics, validateConfig, InputError } from './schema.mjs';

const clone = value => structuredClone(value);
export class ContentStore {
    constructor(directory) { this.directory = resolve(directory); this.queue = Promise.resolve(); }
    async init() {
        for (const folder of ['', 'media', 'tmp', 'revisions']) await mkdir(join(this.directory, folder), { recursive: true, mode: 0o700 });
        try { this.state = JSON.parse(await readFile(join(this.directory, 'state.json'), 'utf8')); validateConfig(this.state.config); }
        catch (error) {
            if (error.code !== 'ENOENT') throw error;
            this.state = { revision: randomUUID(), publicVersion: randomUUID(), updatedAt: new Date().toISOString(), config: validateConfig(seed.config), media: [], lyrics: Object.fromEntries(Object.entries(seedLyrics).map(([id, text]) => [id, { text, revision: randomUUID() }])) };
            await this.atomic('state.json', this.state);
        }
        return this;
    }
    async atomic(name, value) {
        const temp = join(this.directory, 'tmp', `${randomUUID()}.json`);
        const handle = await open(temp, 'wx', 0o600);
        try { await handle.writeFile(JSON.stringify(value, null, 2) + '\n', 'utf8'); await handle.sync(); }
        finally { await handle.close(); }
        await rename(temp, join(this.directory, name));
    }
    mutate(callback, { backup = false, publish = false } = {}) {
        const work = this.queue.then(async () => {
            const next = clone(this.state), result = await callback(next);
            if (backup) await this.atomic(join('revisions', `${Date.now()}-${this.state.revision}.json`), this.state);
            if (publish) { next.revision = randomUUID(); next.publicVersion = randomUUID(); next.updatedAt = new Date().toISOString(); }
            await this.atomic('state.json', next); this.state = next;
            return { result, revision: next.revision, publicVersion: next.publicVersion };
        });
        this.queue = work.catch(() => {}); return work;
    }
    expectRevision(expected, state) { if (!expected || expected !== state.revision) throw new InputError('Nội dung đã đổi ở tab khác. Tải lại trước khi lưu để tránh ghi đè.', 409); }
    saveConfig(config, expected, lyrics = {}) {
        const valid = validateConfig(config);
        const ids = new Set(valid.music.playlists.flatMap(pl => pl.tracks.map(track => track.id)));
        if (!lyrics || typeof lyrics !== 'object' || Array.isArray(lyrics)) throw new InputError('Dữ liệu lời không hợp lệ.');
        for (const [id, text] of Object.entries(lyrics)) if (!ids.has(id) || typeof text !== 'string' || text.length > 500_000 || text.includes('\0')) throw new InputError('Lời bài hát không hợp lệ.');
        return this.mutate(next => {
            this.expectRevision(expected, next); next.config = valid;
            for (const [id, text] of Object.entries(lyrics)) next.lyrics[id] = { text, revision: randomUUID() };
        }, { backup: true, publish: true });
    }
    saveLyrics(id, text, expected) {
        if (!this.state.config.music.playlists.some(pl => pl.tracks.some(track => track.id === id))) throw new InputError('Không tìm thấy bài hát.', 404);
        if (typeof text !== 'string' || text.length > 500_000 || text.includes('\0')) throw new InputError('File lời không hợp lệ hoặc quá lớn.');
        return this.mutate(next => { this.expectRevision(expected, next); next.lyrics[id] = { text, revision: randomUUID() }; }, { backup: true, publish: true });
    }
    async history() {
        const names = (await readdir(join(this.directory, 'revisions'))).filter(name => /^\d+-[a-f\d-]{36}\.json$/.test(name)).sort().reverse();
        return Promise.all(names.slice(0, 100).map(async name => { const s = JSON.parse(await readFile(join(this.directory, 'revisions', name), 'utf8')); return { id: name, revision: s.revision, savedAt: s.updatedAt }; }));
    }
    async restore(name, expected) {
        if (!/^\d+-[a-f\d-]{36}\.json$/.test(name)) throw new InputError('Bản lưu không hợp lệ.');
        let old; try { old = JSON.parse(await readFile(join(this.directory, 'revisions', name), 'utf8')); } catch { throw new InputError('Không tìm thấy bản lưu.', 404); }
        const config = validateConfig(old.config);
        return this.mutate(next => {
            this.expectRevision(expected, next); next.config = config; next.lyrics = old.lyrics;
            const used = JSON.stringify(config);
            for (const media of next.media) if (used.includes(`/media/${media.id}`)) media.trashed = false;
        }, { backup: true, publish: true });
    }
    async account() {
        try { return JSON.parse(await readFile(join(this.directory, 'account.json'), 'utf8')); }
        catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    }
    async createAccount(account) {
        try { await writeFile(join(this.directory, 'account.json'), JSON.stringify(account), { flag: 'wx', mode: 0o600 }); }
        catch (error) { if (error.code === 'EEXIST') throw new InputError('Tài khoản đã được khởi tạo.', 409); throw error; }
    }
}
