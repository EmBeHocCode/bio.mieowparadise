import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, basename, resolve } from 'node:path';
import { VisitorStore } from '../server/admin/visitors.mjs';

test('one browser is counted once across concurrent retries and store restarts', async t => {
    const root = resolve(tmpdir()), directory = await mkdtemp(join(root, 'bio-visitors-test-'));
    t.after(async () => { assert.equal(dirname(directory), root); assert.ok(basename(directory).startsWith('bio-visitors-test-')); await rm(directory, { recursive: true, force: true }); });
    const visitors = await new VisitorStore(directory).init(), id = randomUUID();
    const same = await Promise.all(Array.from({ length: 20 }, () => visitors.register(id)));
    assert.equal(visitors.count, 1); assert.equal(same.filter(result => result.counted).length, 1);
    assert.deepEqual(await visitors.register(id.toUpperCase()), { count: 1, counted: false });
    const restarted = await new VisitorStore(directory).init();
    assert.deepEqual(await restarted.register(id), { count: 1, counted: false });
    assert.deepEqual(await restarted.register(randomUUID()), { count: 2, counted: true });
    const markers = await readdir(join(directory, 'visitors'));
    assert.equal(markers.length, 2); assert.ok(markers.every(name => /^[a-f\d]{64}\.visit$/.test(name)));
    assert.equal(await readFile(join(directory, 'visitors', markers[0]), 'utf8'), '');
    assert.ok(!JSON.stringify(markers).includes(id));
    for (const invalid of [null, '', '../state.json', 'aaaaaaaa-aaaa-1aaa-8aaa-aaaaaaaaaaaa', {}, 42]) assert.throws(() => visitors.register(invalid), /không hợp lệ/);
});
