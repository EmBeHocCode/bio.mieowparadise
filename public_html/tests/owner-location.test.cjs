const assert = require('node:assert/strict');
const { test } = require('node:test');
const { normalizeArea, sourceFor, sameArea, createOwnerServer } = require('../deploy/update-owner-location.cjs');

test('owner coordinates are rounded before serialization and invalid values are refused', () => {
    const area = normalizeArea({ latitude: 10.812345, longitude: 106.678901, timeZone: 'Asia/Ho_Chi_Minh' });
    assert.equal(area.latitude, 10.8);
    assert.equal(area.longitude, 106.7);
    assert.equal(area.labelVi, '10.8°N, 106.7°E');
    assert.ok(!sourceFor(area).includes('10.812345'));
    for (const value of [null, NaN, Infinity, 91, '10.8']) assert.throws(() => normalizeArea({ latitude: value, longitude: 106 }));
    assert.throws(() => normalizeArea({ latitude: 10, longitude: 181 }));
    assert.throws(() => normalizeArea({ latitude: 10, longitude: 106, timeZone: 'invalid' }));
});

test('unchanged area skips new publication even if timestamp changes', () => {
    const area = normalizeArea({ latitude: 10.81, longitude: 106.67, label: 'TP.HCM' });
    assert.ok(sameArea(sourceFor(area), area));
    assert.ok(sameArea(sourceFor(area).replace(/"updatedAt": "[^"]+"/, '"updatedAt": "yesterday"'), area));
    assert.equal(sameArea(sourceFor(area), { ...area, latitude: 21 }), false);
    assert.equal(sameArea('broken', area), false);
});

test('local server requires both its unguessable token and exact local Origin and Host', async t => {
    let received;
    const app = createOwnerServer({ publish: async area => { received = area; return { message: 'ok' }; } });
    const { origin, url } = await app.listen();
    t.after(() => { app.server.closeAllConnections(); app.server.close(); });
    assert.equal((await fetch(origin)).status, 404);
    assert.equal((await fetch(url)).status, 200);
    // Node fetch normalizes Host; use a raw HTTP request for DNS-rebinding coverage.
    const badHostStatus = await new Promise((resolve, reject) => {
        require('node:http').get(url, { headers: { Host: 'evil.test' } }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject);
    });
    assert.equal(badHostStatus, 403);
    const payload = { latitude: 10.812345, longitude: 106.678901 };
    const post = headers => fetch(origin + '/update', { method: 'POST', headers, body: JSON.stringify(payload) });
    assert.equal((await post({ Origin: origin })).status, 403);
    assert.equal((await post({ Origin: 'https://other.test', 'X-Owner-Token': app.token })).status, 403);
    assert.equal(received, undefined);
    assert.equal((await post({ Origin: origin, 'X-Owner-Token': app.token })).status, 200);
    assert.equal(received.latitude, 10.8);
    assert.equal(received.longitude, 106.7);
    assert.equal((await post({ Origin: origin, 'X-Owner-Token': app.token })).status, 429);
});

test('dry run receives owner area but never invokes the publisher', async t => {
    let calls = 0;
    const app = createOwnerServer({ dryRun: true, publish: async () => { calls++; } });
    const { origin } = await app.listen();
    t.after(() => { app.server.closeAllConnections(); app.server.close(); });
    const response = await fetch(origin + '/update', {
        method: 'POST', headers: { Origin: origin, 'X-Owner-Token': app.token },
        body: JSON.stringify({ latitude: 21.03456, longitude: 105.83456 })
    });
    assert.equal(response.status, 200);
    assert.match((await response.json()).message, /Không ghi file, commit hoặc push/);
    assert.equal(calls, 0);
});
