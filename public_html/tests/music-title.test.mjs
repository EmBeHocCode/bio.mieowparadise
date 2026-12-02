import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
const window = {};
vm.runInNewContext(readFileSync(new URL('../js/music-title.js', import.meta.url), 'utf8'), { window });
const groups = text => [...window.MeowMusicTitle.groupWords(text)];
test('Vietnamese song titles wrap in phrases with no single-word remainder', () => {
    assert.deepEqual(groups('Em Thua Cô Ta Remix'), ['Em Thua', 'Cô Ta Remix']);
    assert.deepEqual(groups('Lệ Lưu Ly'), ['Lệ Lưu Ly']);
    assert.deepEqual(groups('Giới hạn của nỗi đau'), ['Giới hạn', 'của nỗi đau']);
    for (let count = 2; count <= 40; count++) {
        const title = Array.from({ length: count }, (_, i) => `từ${i}`).join(' '), phrases = groups(title);
        assert.equal(phrases.join(' '), title);
        assert.ok(phrases.every(p => p.split(' ').filter(w => /[\p{L}\p{N}]/u.test(w)).length >= 2));
    }
});
test('punctuation, Unicode and short one-word titles remain intact', () => {
    const title = 'Anh Chỉ Là Người Thay Thế - HuyPT Remix - MeowDev';
    const phrases = groups(title);
    assert.equal(phrases.join(' '), title);
    assert.ok(phrases.every(p => p.split(' ').filter(w => /[\p{L}\p{N}]/u.test(w)).length >= 2));
    assert.deepEqual(groups('Remix'), ['Remix']);
    assert.deepEqual(groups(''), []);
    assert.equal(groups('  Đời\n này  ai\t nấy giữ ').join(' '), 'Đời này ai nấy giữ');
});
