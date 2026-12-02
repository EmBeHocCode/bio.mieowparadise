import { readFile, writeFile } from 'node:fs/promises';
import vm from 'node:vm';
import { resolve } from 'node:path';

const context = vm.createContext({ window: {} });
vm.runInContext(await readFile(new URL('../js/music-lyrics.js', import.meta.url), 'utf8'), context);
const { parse, isInstrumental, phaseAt } = context.window.MeowLrc;
const api = 'https://bio-admin.mieowparadise.io.vn', site = 'https://bio.mieowparadise.io.vn/';
const request = async url => { const response = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!response.ok) throw Error(`HTTP ${response.status}`); return response; };
const data = await (await request(api + '/api/public/site')).json(), tracks = [];
for (const playlist of data.config.music.playlists) for (const track of playlist.tracks) {
    const row = { playlist: playlist.name, title: track.title, id: track.id, cues: 0, ranges: [], status: 'missing' };
    let url = track.lyricsUrl;
    if (!url) {
        const source = new URL(track.url, site);
        if (source.origin === new URL(site).origin && source.pathname.startsWith('/assets/music/') && /\.mp3$/i.test(source.pathname)) { source.pathname = source.pathname.replace(/\.mp3$/i, '.lrc'); source.search = ''; url = source.href; }
    }
    try {
        if (!url) { tracks.push(row); continue; }
        if (![new URL(site).origin, api].includes(new URL(url).origin)) throw Error('Unsupported lyric origin');
        const source = await (await request(url)).text(), cues = parse(source);
        const length = source.match(/^\[length:(\d+):(\d+(?:\.\d+)?)\]/im);
        const duration = length ? Number(length[1]) * 60 + Number(length[2]) : Infinity;
        row.cues = cues.length;
        for (const cue of cues) if (!cue.text || isInstrumental(cue.text)) {
            const phase = phaseAt(cues, cue.start, duration);
            if (phase.kind === 'instrumental') row.ranges.push({ start: phase.start, end: Number.isFinite(phase.end) ? phase.end : null, cinematic: phase.end - phase.start >= 6 });
        }
        row.status = !cues.some(cue => cue.text && !isInstrumental(cue.text)) ? 'empty' : row.ranges.some(range => range.cinematic) ? 'ready' : 'no-long-markers';
    } catch (error) { row.status = 'unavailable'; row.error = error.message; }
    tracks.push(row);
}
const summary = { total: tracks.length, ready: tracks.filter(row => row.status === 'ready').length, ranges: tracks.flatMap(row => row.ranges).filter(range => range.cinematic).length,
    needsMarkers: tracks.filter(row => row.status === 'no-long-markers').map(row => row.title), missing: tracks.filter(row => ['missing','empty','unavailable'].includes(row.status)).map(row => row.title) };
if (process.argv[2]) {
    const clean = value => String(value).replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
    const state = { ready: 'Có mốc nhạc dạo ≥6 giây', 'no-long-markers': 'Có lời, thiếu mốc nhạc dạo dài', missing: 'Chưa có tham chiếu LRC', empty: 'LRC chưa có lời hợp lệ', unavailable: 'Chưa tải được LRC' };
    const markdown = ['# Kiểm tra mốc Instrumental', '', `Đã đọc ${summary.total} bài đang công khai; ${summary.ready} bài có mốc cho chuyển cảnh, ${summary.ranges} khoảng đủ dài.`, '',
        '| Playlist | Bài hát | Cues | Khoảng chuyển cảnh | Kết quả |', '|---|---|---:|---:|---|',
        ...tracks.map(row => `| ${clean(row.playlist)} | ${clean(row.title)} | ${row.cues} | ${row.ranges.filter(range=>range.cinematic).length} | ${state[row.status]} |`), '',
        'Đây là kiểm tra cấu trúc LRC và nguồn đang công khai, không phải xác nhận từng đoạn bằng nghe audio. Không sửa hoặc tự tạo timestamp cho đoạn chưa có mốc.', '',
        'Tất cả bài dùng cùng bộ nhận mốc: cue trống có timestamp hoặc “♪ Nhạc dạo” / “Instrumental”. Bỏ qua khoảng ngắn dưới 6 giây. Câu hát tiếp theo kết thúc cảnh nhạc dạo. Không suy đoán từ việc thiếu LRC hoặc thiếu lời đầu bài.', '',
        'Bài mới và LRC cập nhật qua panel tự dùng cơ chế này. Chạy lại: node deploy/audit-instrumentals.mjs [đường-dẫn-báo-cáo.md].', ''].join('\n');
    await writeFile(resolve(process.argv[2]), markdown, 'utf8');
}
console.log(JSON.stringify(summary));
