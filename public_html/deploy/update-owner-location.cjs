/* Local-only publisher. Nothing in this file is shipped to GitHub Pages. */
const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const execute = promisify(execFile);
const configPath = 'public_html/js/owner-location.js';

function normalizeArea(value) {
    for (const [key, max] of [['latitude', 90], ['longitude', 180]]) {
        if (typeof value[key] !== 'number' || !Number.isFinite(value[key]) || Math.abs(value[key]) > max) throw new Error('Tọa độ không hợp lệ.');
    }
    const latitude = Number(value.latitude.toFixed(1));
    const longitude = Number(value.longitude.toFixed(1));
    const label = String(value.label || '').trim().replace(/[\r\n\u0000-\u001f]/g, '').slice(0, 80);
    const coordinates = `${Math.abs(latitude).toFixed(1)}°${latitude < 0 ? 'S' : 'N'}, ${Math.abs(longitude).toFixed(1)}°${longitude < 0 ? 'W' : 'E'}`;
    const timeZone = String(value.timeZone || 'Asia/Ho_Chi_Minh');
    try { new Intl.DateTimeFormat('en', { timeZone }).format(); } catch { throw new Error('Múi giờ không hợp lệ.'); }
    return { latitude, longitude, labelVi: label || coordinates, labelEn: label || coordinates,
        regionVi: 'Khu vực của Meow', regionEn: "Meow's area", timeZone, countryCode: '' };
}
const sourceFor = area => '/* Owner area, rounded to 0.1 degrees; no visitor geolocation. */\nwindow.MEOW_OWNER_LOCATION = Object.freeze(' + JSON.stringify({ ...area, updatedAt: new Date().toISOString() }, null, 4) + ');\n';
function sameArea(source, area) {
    try {
        const current = JSON.parse(source.slice(source.indexOf('Object.freeze(') + 14, source.lastIndexOf(');')));
        return Object.entries(area).every(([key, value]) => current[key] === value);
    } catch { return false; }
}

function createPublisher(repo, mirror) {
    const git = async (...args) => (await execute('git', args, { cwd: repo, windowsHide: true, timeout: 90000, maxBuffer: 512 * 1024 })).stdout.trim();
    return async area => {
        // Fail closed rather than mixing owner updates with someone else's edits.
        if (await git('branch', '--show-current') !== 'main') throw new Error('Repo cần ở nhánh main.');
        if (await git('status', '--porcelain')) throw new Error('Repo có thay đổi chưa commit. Hãy xử lý trước rồi thử lại.');
        const remote = await git('remote', 'get-url', 'origin');
        if (!/^https:\/\/github\.com\/EmBeHocCode\/bio\.mieowparadise(?:\.git)?\/?$/i.test(remote)) throw new Error('Repo không phải EmBeHocCode/bio.mieowparadise.');
        await git('fetch', 'origin', 'main');
        if (await git('rev-list', '--count', 'origin/main..HEAD') !== '0') throw new Error('Repo có commit chưa push. Hãy kiểm tra và push trước rồi thử lại.');
        await git('merge', '--ff-only', 'origin/main');
        const file = join(repo, configPath);
        if (existsSync(file) && sameArea(readFileSync(file, 'utf8'), area)) return { message: 'Khu vực chưa đổi, không cần deploy lại.' };
        const source = sourceFor(area);
        writeFileSync(file, source);
        await git('add', '--', configPath);
        await git('-c', 'user.name=EmBeHocCode', '-c', 'user.email=embehoccode@gmail.com', 'commit', '-m', 'Update owner shared area from personal device', '--', configPath);
        await git('push', 'origin', 'main');
        if (mirror && resolve(mirror) !== resolve(file)) writeFileSync(mirror, source);
        return { message: 'Đã push vị trí khu vực. Chờ GitHub Pages deploy rồi tải lại web.' };
    };
}

function pageHTML(token, dryRun) {
    return `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Meow · Cập nhật vị trí riêng</title>
<style>body{margin:0;background:#090909;color:#ececec;font:16px/1.6 system-ui;display:grid;min-height:100svh;place-items:center}main{max-width:540px;padding:28px}h1{font-size:26px}input,button{box-sizing:border-box;font:inherit;border-radius:12px;padding:12px;border:1px solid #444;background:#161616;color:inherit}input{width:100%;margin:8px 0 16px}button{cursor:pointer}button:focus-visible,input:focus-visible{outline:2px solid #ff0066}#start{background:#ff0066;border-color:#ff0066;margin-right:10px}button:disabled{opacity:.5;cursor:default}small{color:#aaa}#status{min-height:65px}</style>
<main><h1>Cập nhật vị trí của em</h1><p>Chỉ trang trên máy em xin quyền vị trí. Tọa độ được làm tròn 0,1° trước khi gửi tới công cụ và đăng công khai lên bio.</p>
<label for="label">Tên khu vực (không bắt buộc)</label><input id="label" placeholder="Để trống để hiện tọa độ khu vực" maxlength="80">
<button id="start">${dryRun ? 'Thử lấy vị trí — không đăng' : 'Bắt đầu cập nhật'}</button><button id="stop" disabled>Dừng</button>
<p id="status" role="status" aria-live="polite">Chưa yêu cầu quyền vị trí.</p><small>Giữ trang này và cửa sổ lệnh mở để kiểm tra mỗi 15 phút. Chỉ đăng khi khu vực đổi; mỗi lần đăng tạo một commit công khai. Đóng công cụ thì web giữ vị trí đã đăng gần nhất. Không lưu tọa độ chính xác.</small></main>
<script>
const statusEl=document.querySelector('#status'), start=document.querySelector('#start'), stop=document.querySelector('#stop');
let timer, busy=false, running=false, previous='';
const round=n=>Number(n.toFixed(1));
async function sample(){
 if(!running||busy)return;busy=true;
 navigator.geolocation.getCurrentPosition(async position=>{
  try{
   if(!running)return;
   const payload={latitude:round(position.coords.latitude),longitude:round(position.coords.longitude),timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,label:document.querySelector('#label').value};
   const key=JSON.stringify(payload);if(key===previous){statusEl.textContent='Khu vực chưa đổi. Đang tiếp tục theo dõi trên máy em.';return;}
   statusEl.textContent='Đang cập nhật khu vực lên bio…';
   const response=await fetch('/update',{method:'POST',headers:{'Content-Type':'application/json','X-Owner-Token':'${token}'},body:JSON.stringify(payload)});
   const result=await response.json();if(!response.ok)throw Error(result.message);
   previous=key;statusEl.textContent=result.message;
  }catch(error){statusEl.textContent=error.message;}finally{busy=false;}
 },error=>{busy=false;statusEl.textContent=error.code===1?'Em chưa cấp quyền. Bật quyền vị trí cho trang localhost này rồi bấm Bắt đầu lại.':'Chưa lấy được vị trí thiết bị. Kiểm tra Location của Windows rồi thử lại.';clearInterval(timer);running=false;start.disabled=false;stop.disabled=true;},{enableHighAccuracy:false,maximumAge:60000,timeout:20000});
}
start.onclick=()=>{if(!navigator.geolocation){statusEl.textContent='Trình duyệt không hỗ trợ vị trí.';return;}running=true;start.disabled=true;stop.disabled=false;statusEl.textContent='Đang xin vị trí trên thiết bị em…';sample();timer=setInterval(sample,900000);};
stop.onclick=()=>{running=false;clearInterval(timer);start.disabled=false;stop.disabled=true;statusEl.textContent='Đã dừng cập nhật. Web giữ khu vực đã đăng.';};
addEventListener('pagehide',()=>{running=false;clearInterval(timer);});
</script></html>`;
}

function createOwnerServer({ publish, dryRun = false }) {
    const token = randomBytes(32).toString('hex');
    let origin, busy = false, lastAt = 0;
    const server = http.createServer(async (request, response) => {
        response.setHeader('Cache-Control', 'no-store');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Referrer-Policy', 'no-referrer');
        response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
        const send = (code, message) => { response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); response.end(JSON.stringify({ message })); };
        if (request.headers.host !== new URL(origin).host) return send(403, 'Yêu cầu không hợp lệ.');
        if (request.method === 'GET' && request.url === '/' + token) {
            response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            return response.end(pageHTML(token, dryRun));
        }
        if (request.method !== 'POST' || request.url !== '/update') return send(404, 'Không tìm thấy.');
        if (request.headers.origin !== origin || request.headers['x-owner-token'] !== token) return send(403, 'Yêu cầu không hợp lệ.');
        if (busy) return send(409, 'Đang cập nhật, vui lòng chờ.');
        if (Date.now() - lastAt < 60000) return send(429, 'Chờ 60 giây trước lần cập nhật tiếp theo.');
        busy = true;
        try {
            let body = '';
            for await (const chunk of request) {
                body += chunk;
                if (Buffer.byteLength(body) > 2048) { send(413, 'Dữ liệu quá dài.'); return; }
            }
            let area;
            try { area = normalizeArea(JSON.parse(body)); } catch { return send(400, 'Dữ liệu vị trí không hợp lệ.'); }
            lastAt = Date.now();
            const result = dryRun ? { message: `Thử thành công: ${area.labelVi}. Không ghi file, commit hoặc push.` } : await publish(area);
            send(200, result.message);
        } catch {
            // Do not echo Git stderr: a configured remote/helper may include credentials.
            send(500, 'Chưa đăng được. Kiểm tra repo đúng nhánh main, không có sửa đổi/commit chưa push và Git còn đăng nhập. Công cụ giữ nguyên dữ liệu để em kiểm tra.');
        } finally { busy = false; }
    });
    server.requestTimeout = 180000;
    server.headersTimeout = 10000;
    return { server, token, async listen() {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        origin = `http://127.0.0.1:${server.address().port}`;
        return { origin, url: `${origin}/${token}` };
    } };
}

if (require.main === module) {
    const args = process.argv.slice(2);
    if (args.some(arg => !['--dry-run'].includes(arg))) throw new Error('Usage: node deploy/update-owner-location.cjs [--dry-run]');
    const localClone = resolve(__dirname, '..', '..');
    const repo = existsSync(join(localClone, '.git')) ? localClone : join(localClone, 'github-sync');
    const mirror = join(__dirname, '..', 'js', 'owner-location.js');
    if (!args.includes('--dry-run') && !existsSync(join(repo, '.git'))) throw new Error('Không tìm thấy repo Git. Chạy từ bản clone repo hoặc giữ thư mục github-sync bên cạnh public_html.');
    const app = createOwnerServer({ publish: createPublisher(repo, mirror), dryRun: args.includes('--dry-run') });
    app.listen().then(({ url }) => {
        console.log('Mở liên kết này trên trình duyệt của máy em:\n' + url + '\nGiữ cửa sổ này mở. Ctrl+C để dừng.');
    });
}
module.exports = { normalizeArea, sameArea, sourceFor, createOwnerServer };
