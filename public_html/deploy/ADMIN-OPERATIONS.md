# Quản trị Meow Bio trên AWS

Trang quản trị: https://bio-admin.mieowparadise.io.vn/

Frontend giữ GitHub Pages. Từ ngày 03/12/2026, Admin/API và dữ liệu chạy trên AWS (`ssh meow-aws`), không chạy workflow Pages mỗi lần sửa nội dung. Mã chức năng vẫn commit/push/deploy.

## Tài khoản

Giữ nguyên tài khoản và mật khẩu trước khi chuyển máy. Phiên đăng nhập nằm trong RAM nên cần đăng nhập lại sau khi đổi máy hoặc restart backend. Không tạo lại tài khoản. Với cài đặt mới chưa có dữ liệu, endpoint khởi tạo chỉ nhận localhost qua tunnel SSH; không có mật khẩu mặc định và không mở setup qua hostname public.

## Cách sửa

1. **Nhạc & lời:** tạo/chọn playlist → thêm MP3/WAV → sửa tên → nhập/nạp LRC → **Lưu & áp dụng**. Ảnh trong bộ bìa chung chọn không lặp đến khi hết bộ ảnh. Khuyến nghị ảnh vuông 800–1200 px; khung nhận cả tỷ lệ khác. Mỗi bìa có lựa chọn phủ kín / hiện toàn ảnh và Scale 50–300%, lưu riêng từng ảnh. Kéo ảnh trong preview để chọn vùng cắt, hoặc dùng thanh Ngang / Dọc; phím mũi tên dịch vị trí, Shift dịch nhanh. Nút Đưa về giữa giữ nguyên mức Scale.
2. **Canh lời:** tua audio, đặt con trỏ vào dòng rồi **Ctrl + Enter** để gán `mm:ss.xx`. Có ±0.1 giây và ±1 giây. Space phát/dừng khi không nhập trong ô lời. Không trích lời bằng AI.
3. **Hồ sơ & nội dung:** danh tính riêng Display Name / Full Name / GitHub username; avatar/khung/ảnh focus (có preview ghép, Scale riêng; ảnh 50–300%, khung 50–150%, kéo căn vị trí riêng); nội dung VI/EN, info.yml, chuyên môn, bộ công cụ và kỹ năng.
4. **Dự án & liên kết / Giao diện:** sửa card, thông số, đường dẫn, thứ tự/ẩn hiện, màu/ngôn ngữ mặc định và mức hiệu ứng. Mục Tên bài hát dùng Bungee Shade, chỉnh cỡ chữ gốc 12–32 px và xem trước tên ngắn/vừa/dài; tên dài tự thu vừa và xuống dòng theo cụm. Lựa chọn riêng khách đã lưu được ưu tiên hơn mặc định mới.
5. **Lưu & áp dụng:** Bio đang mở tự cập nhật. Sửa nội dung không reset nhạc; gỡ/thay nguồn chính bài đang phát thì chọn lại trong playlist. Next/ended không tự nhảy playlist. Nếu tab admin báo revision cũ, tải lại trước khi sửa tiếp.

## Dữ liệu và vận hành

| Thành phần | Vị trí |
|---|---|
| Mã backend/admin | `/opt/meow-bio-admin/current` → release riêng |
| Dữ liệu/tài khoản/media/revision | `/var/lib/meow-bio-admin`, chỉ user dịch vụ được ghi |
| Log | `sudo journalctl -u meow-bio-admin` |
| Dịch vụ riêng | `meow-bio-admin.service`, systemd, tự chạy khi boot |
| Backend | `127.0.0.1:9108`, không mở ra Internet |
| Reverse proxy | `/etc/nginx/sites-available/bio-admin.mieowparadise.io.vn` |
| HTTPS | `/etc/letsencrypt/live/bio-admin.mieowparadise.io.vn`, Certbot webroot |

Mỗi lần lưu có snapshot cấu hình + LRC trước đó, khôi phục trong Tổng quan. Gỡ file là thùng rác, chưa xoá vật lý. Snapshot không thay bản sao lưu toàn bộ dữ liệu: muốn phục hồi sang máy khác phải sao chép cả `/var/lib/meow-bio-admin`, gồm media, visitors và `account.json`, giữ riêng tư. Bản xuất JSON trong admin chỉ có cấu hình, không gồm media/mật khẩu/toàn bộ LRC. Không đưa dữ liệu server vào GitHub.

Deploy mã không ghi đè thư mục dữ liệu. Tạo release mới trong `/opt/meow-bio-admin/releases`, giữ code cũ để rollback, đổi symlink `current`, rồi chỉ restart `meow-bio-admin`. `ExecStart` dùng đường dẫn tương đối theo WorkingDirectory để bộ kiểm tra entrypoint của Node không bị sai do symlink. Kiểm tra `/health`, API public, media Range/CORS và đăng nhập sau deploy. User `meow-bio-admin` không có shell, chỉ ghi data; code chỉ đọc. Không restart dịch vụ khác.

DNS `bio-admin`: A → `32.237.81.242`, DNS only. DNS trang Bio vẫn CNAME `embehoccode.github.io`. Nginx nhận 80/443, chuyển tiếp tới loopback 9108; không mở port Node ra Internet. Chỉ vhost Admin đặt giới hạn upload 200 MiB, tắt buffering cho nhạc/upload/SSE và giữ timeout dài. Cấu hình mẫu: `deploy/meow-bio-admin.service`, `deploy/nginx-bio-admin.conf`.

Certbot dùng webroot `/var/lib/letsencrypt`; `certbot.timer` tự gia hạn. Hook `/etc/letsencrypt/renewal-hooks/deploy/50-meow-bio-admin` (nguồn `deploy/renew-bio-admin-certificate.sh`) chỉ kiểm tra/reload Nginx khi chứng chỉ Admin được gia hạn. Không cần Cloudflare API token. Có thể kiểm tra riêng bằng `sudo certbot renew --cert-name bio-admin.mieowparadise.io.vn --dry-run --run-deploy-hooks`.

### Bản chuyển Azure → AWS ngày 03/12/2026

Đã sao lưu toàn bộ code/data, dừng writer Azure, đối chiếu SHA-256 cả 125 file dữ liệu trước khi bật writer AWS. Giữ nguyên ID, revision, URL media/LRC, password hash và lượt truy cập. Chỉ một backend được phép ghi dữ liệu.

Task Azure `MeowBioAdmin` đã dừng và tắt tự khởi động. Giữ nguyên code/data/backup cũ, không chạy lại task trong lúc AWS đang phục vụ. Block `bio-admin` trong Caddy Azure tạm chuyển tiếp HTTPS tới AWS để khách còn cache DNS cũ vẫn tới đúng writer; các block khác giữ nguyên. Nginx chỉ tin header IP từ đúng IP relay Azure. DNS đã trỏ thẳng AWS nên khách dùng DNS mới không đi qua Azure.

Sao lưu chuyển máy nằm trong thư mục riêng `backups/admin-aws-20261203` ngoài source local, `C:\Apps\MeowBioAdmin\backups\aws-20261203` trên Azure và `/home/ubuntu/bio-admin-migration-20261203` trên AWS, giới hạn quyền truy cập. Đây là bản sao tại thời điểm chuyển máy, không thay cho backup dữ liệu mới trên AWS. Khôi phục phải dừng writer hiện tại trước, đồng bộ toàn bộ data mới nhất rồi mới bật writer thay thế; không bật thẳng bản Azure cũ vì sẽ làm lệch nội dung mới.

## Giới hạn

Media cũ giữ URL Pages; file tải qua panel nằm AWS và giữ hostname Admin cũ. API mất kết nối: tab đang mở giữ nội dung gần nhất; tải trang mới ưu tiên bản công khai gần nhất đã lưu trên trình duyệt, rồi dùng nội dung dự phòng trong source nếu chưa có cache. Nhạc và thao tác không phải chờ API; ảnh bìa/FX nhường lượt tải đầu cho âm thanh. Bot không chạy JavaScript vẫn đọc SEO tĩnh của bản deploy; metadata trong trình duyệt cập nhật theo admin.

## Kiểm thử

`node --test tests/admin-api.test.mjs tests/image-framing.test.mjs tests/music-covers.test.mjs tests/music-title.test.mjs tests/music-analysis.test.mjs tests/music-spectrum-field.test.mjs tests/pages-build.test.mjs tests/owner-location.test.cjs`

`node tests/music-lrc.test.cjs`

Preview source tại `http://127.0.0.1:8787/`, rồi `node deploy/check-admin-integration.cjs` để kiểm tra tích hợp. Có thể đặt `PLAYWRIGHT_MODULE`, `BIO_BROWSER`, `BIO_PREVIEW`, `BIO_QA_OUTPUT`. Script dùng tài khoản/dữ liệu tạm, không sửa admin thật.

Ảnh đại diện/khung mặc định được giữ ẩn trong lúc kiểm tra cấu hình quản trị, không làm đổi kích thước vùng ảnh. Trình duyệt lưu đường dẫn bộ ảnh gần nhất để tải sớm cho lần sau; chỉ dữ liệu ảnh công khai được lưu, không có tài khoản hay phiên đăng nhập.

Khi tải MP3 từ máy, giữ nguyên Nguồn phát được tạo tự động trên API; chỉ sửa Tên hiển thị để đổi tên bài. Nếu đã nhập nhầm nguồn sang đường dẫn assets không tồn tại, bấm Khôi phục nguồn file đã tải trong phần Chỉnh bài & lời rồi Lưu & áp dụng.

Kiểm tra khởi động khi API/CSS phụ chậm hoặc offline: `node deploy/check-player-loading.cjs`. Kiểm tra font thật, xuống dòng và lưu cỡ chữ: `node deploy/check-music-title.cjs`. Cả hai nhận các biến preview/browser ở trên; bài kiểm tra tên dùng dữ liệu quản trị tạm riêng.

Tên bài trên Bio dùng chung dải sáng và hiệu ứng mảnh chữ với tên hồ sơ; quầng sáng theo màu giao diện. Animation chỉ chạy khi trình phát được mở và nằm trong màn hình, tự tắt khi giảm chuyển động. Lyrics dùng Tapestry (đủ dấu tiếng Việt), giữ màu chữ trắng và glow hiện có. Network/background nằm dưới nhóm sóng và ảnh bìa.

`node deploy/check-music-text-effects.cjs` kiểm tra hai font thật, đủ các dòng trên canvas, đổi bài/chế độ, nút đóng, Space, tắt/mở hiệu ứng và thứ tự lớp. Script dùng seed công khai cục bộ, không ghi vào quản trị thật.

Bản sửa độ ổn định: tên bài giữ một canvas xuyên suốt dải sáng/mảnh chữ, không chuyển renderer lúc nghỉ; refresh metadata cùng tên không khởi động lại hiệu ứng. Đồng hồ đọc trực tiếp currentTime tối đa 30 lần/giây khi trình phát đang hiện; pause/seek/durationchange cập nhật ngay. Lyrics tăng nhẹ cỡ chữ và thu gọn khung; cỡ tên bài vẫn theo panel. Nội dung Bio chặn bôi chọn chữ, trường nhập vẫn cho chọn/sửa. Kiểm tra bằng `node deploy/check-player-stability.cjs`.

Preview tên bài trong admin chạy iframe cùng origin, dùng markup, CSS và bộ fit chữ thật của Bio ở đúng viewport (tự theo cửa sổ hoặc 1440/390/320 px) và Artwork/Compact/Console. Khung preview được crop/scale để vừa panel; số dòng và cỡ chữ không tính theo chiều rộng panel. Tên ngắn tối đa 18 ký tự giữ một dòng và thu vừa vùng tên. `node deploy/check-title-preview.cjs` đối chiếu trực tiếp preview/Bio; khi đổi layout CSS hoặc markup, cập nhật cả các file preview được allowlist trong backend (index.html, CSS, profile-music-stage.js, music-title.js).

Giao diện → Lời bài hát / Lyrics chỉnh `appearance.musicLyricSize` từ 12–32px (mặc định 18px). Có slider, ô nhập và preview dùng CSS/markup thật cho Artwork, Compact, Console ở đúng viewport. Dòng đang hát dùng đúng số px đã chọn; hai dòng ngữ cảnh bằng 74%, hàng tự tăng theo chữ. Lưu & áp dụng cập nhật trực tiếp, không ngắt nhạc hay đổi cỡ tên bài. Cấu hình cũ thiếu trường vẫn hợp lệ. Kiểm tra `node deploy/check-lyric-size.cjs` với dữ liệu quản trị tạm, không ghi lên tài khoản thật.

## Bộ đếm trình duyệt/thiết bị duy nhất

Badge mắt dùng `/api/public/visits`: GET đọc tổng, POST `{visitorId}` ghi nhận UUID v4 ẩn danh. Mỗi trình duyệt lưu một ID qua localStorage và cookie cùng site; Web Locks đồng bộ lúc tạo ID giữa các tab. Reload, nhiều tab, đóng/mở lại trình duyệt giữ cùng ID nên không tăng tổng. Xóa riêng localStorage khôi phục ID từ cookie. Dùng trình duyệt khác, cửa sổ riêng tư mới hoặc xóa cả cookie lẫn localStorage được tính là trình duyệt mới; không fingerprint thiết bị hoặc dùng IP để gộp khách chung mạng.

Server lưu mỗi hash SHA-256 thành marker rỗng trong `/var/lib/meow-bio-admin/visitors`. Ghi file độc quyền và hàng đợi ngăn request trùng cộng hai lần, khởi động lại đọc tổng marker. Không ghi UUID gốc, IP hay User-Agent vào bộ đếm; IP chỉ nằm tạm trong bộ nhớ để giới hạn đăng ký mới 60/phút. Chỉ nhận POST từ origin Bio/admin hợp lệ. API không trả danh sách ID. Backup toàn bộ dataDir cần gồm thư mục visitors; khôi phục cấu hình Bio không reset bộ đếm.

Tổng bắt đầu từ các ID được ghi nhận khi áp dụng tính năng, không nhập số mở trang cũ lưu riêng ở `bio_bei_static_views`. Client giữ tổng xác nhận gần nhất khi offline, đọc lại mỗi 60 giây khi tab hiện và khi quay lại tab. Nếu không lưu được ID bền vững, chỉ đọc tổng, không tạo lượt mới cho mỗi reload. Counter chạy sau phần UI chính và không chặn nhạc.

Kiểm tra: `node --test tests/visitors.test.mjs tests/admin-api.test.mjs` và `node deploy/check-visitor-counter.cjs`. Browser QA dùng backend/dataDir tạm, không gửi lượt giả tới counter production.
