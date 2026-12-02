const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const context = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname, '../js/music-lyrics.js'), 'utf8'), context);
const parse = text => JSON.parse(JSON.stringify(context.window.MeowLrc.parse(text)));

assert.deepEqual(parse('\uFEFF[ti:Sample]\r\n[00:03.125]Tiếng Việt\r\n[00:01.5]Một\r\n[00:06]'), [
  {start:1.5,text:'Một'}, {start:3.125,text:'Tiếng Việt'}, {start:6,text:''}
]);
assert.deepEqual(parse('[00:02][00:12.50]Điệp khúc\n[offset:+500]'), [
  {start:1.5,text:'Điệp khúc'}, {start:12,text:'Điệp khúc'}
]);
assert.deepEqual(parse('[offset:-500]\n[00:02.00]<00:02.00>Xin <00:02.50>chào'), [{start:2.5,text:'Xin chào'}]);
assert.deepEqual(parse('[00:03]Một\n[00:03]Hai\n[00:03]Hai\n[00:03]\n[00:04]'), [
  {start:3,text:'Một / Hai'}, {start:4,text:''}
]);
assert.deepEqual(parse('[ar:Artist]\nplain words\n[00:99]invalid\n[00:01.9999]invalid'), []);
assert.deepEqual(parse('[offset:500]\n[00:00.20]Beginning'), [{start:0,text:'Beginning'}]);
console.log('6 LRC parser checks passed');
const phase = (source, time, duration = 40) => JSON.parse(JSON.stringify(context.window.MeowLrc.phaseAt(parse(source), time, duration)));
assert.equal(phase('[00:10]Vocal', 3).kind, 'unknown', 'An unmarked intro is not proof of an instrumental');
assert.equal(phase('[00:00]\n[00:12]Vocal', 2).kind, 'instrumental');
assert.equal(phase('[00:00]Vocal\n[00:08]\n[00:25]Next', 12).end, 25);
assert.equal(phase('[00:00]Vocal\n[00:08]♪ Nhạc dạo\n[00:25]Next', 12).kind, 'instrumental');
assert.equal(phase('[00:00]Vocal\n[00:08](Instrumental)\n[00:25]Next', 25).kind, 'vocal');
assert.equal(phase('[00:00]Vocal\n[00:08]', 40).kind, 'unknown');
assert.equal(phase('[00:00]♪ Nhạc dạo', 2).kind, 'unknown', 'An all-placeholder file must not hide the player');
assert.equal(phase('[00:00]Vocal\n[00:08]', 12).end, 40);
console.log('8 instrumental phase checks passed');
assert.equal(phase('[00:00]Vocal\n[00:04]\n[00:14]Next', 4.3).focus, false);
assert.equal(phase('[00:00]Vocal\n[00:04]\n[00:14]Next', 7).focus, true);
assert.equal(phase('[00:00]Vocal\n[00:04]\n[00:14]Next', 13.2).focus, false);
assert.equal(phase('[00:00]Vocal\n[00:04]\n[00:14]Next', 14).focus, false);
console.log('4 vocal-boundary guard checks passed');
const reported = fs.readFileSync(require('node:path').join(__dirname, '../assets/music/Remix-music/03-doanduyenbolo-remix.lrc'), 'utf8');
for (const time of [279, 280, 290, 310, 330, 334.42, 334.43, 335]) {
  const current = phase(reported, time, 394.14);
  assert.equal(current.focus, false, `Reported vocals at ${time}s must keep the full column`);
  assert.notEqual(current.kind, 'instrumental');
}
assert.equal(phase(reported, 285, 394.14).kind, 'unknown');
assert.equal(phase('[00:00][Unverified]', 2).focus, false);
console.log('10 uncertain-passage regression checks passed');
const loilam = fs.readFileSync(require('node:path').join(__dirname, '../assets/music/Remix-music/07-loilamanhmangdi-remix.lrc'), 'utf8');
for (const time of [2, 25, 87, 110, 124, 199, 220]) {
  const current = phase(loilam, time, 230.81);
  assert.equal(current.kind, 'instrumental');
  assert.equal(current.focus, true, `A note placeholder replaced with a blank at ${time}s activates Ins`);
}
for (const time of [27.55, 60, 126.37, 160, 195]) assert.equal(phase(loilam, time, 230.81).kind, 'vocal');
assert.equal(parse(loilam).filter(cue => !cue.text).length, 3);
console.log('13 Loi lam anh mang di break/vocal checks passed');
