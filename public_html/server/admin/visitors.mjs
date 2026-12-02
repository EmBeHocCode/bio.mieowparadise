import { createHash } from 'node:crypto';
import { mkdir, readdir, open } from 'node:fs/promises';
import { join } from 'node:path';
import { InputError } from './schema.mjs';

// One durable, empty marker per anonymous browser ID. No raw IDs, IPs or UA stored.
export class VisitorStore {
    constructor(dataDir) { this.directory = join(dataDir, 'visitors'); this.ids = new Set(); this.queue = Promise.resolve(); }
    async init() {
        await mkdir(this.directory, { recursive: true, mode: 0o700 });
        this.ids = new Set((await readdir(this.directory)).filter(name => /^[a-f\d]{64}\.visit$/.test(name)));
        return this;
    }
    get count() { return this.ids.size; }
    register(id, allowNew = () => {}) {
        if (typeof id !== 'string' || !/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(id)) throw new InputError('Mã trình duyệt không hợp lệ.');
        const name = createHash('sha256').update(id.toLowerCase()).digest('hex') + '.visit';
        const work = this.queue.then(async () => {
            if (this.ids.has(name)) return { count: this.count, counted: false };
            allowNew();
            let file;
            try { file = await open(join(this.directory, name), 'wx', 0o600); await file.sync(); }
            catch (error) { if (error.code !== 'EEXIST') throw error; this.ids.add(name); return { count: this.count, counted: false }; }
            finally { await file?.close(); }
            this.ids.add(name);
            return { count: this.count, counted: true };
        });
        this.queue = work.catch(() => {}); return work;
    }
}
