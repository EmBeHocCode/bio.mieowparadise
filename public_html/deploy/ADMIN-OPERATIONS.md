# Meow Bio và trang quản trị trên Azure

Trang quản trị: https://bio-admin.mieowparadise.io.vn/

Từ ngày 14/12/2026, cả trang Bio lẫn Admin/API và dữ liệu chạy trên Azure (`ssh vynx-azure`, Windows Server 2022). GitHub giữ mã nguồn và bản Pages dự phòng. Nội dung sửa trong panel áp dụng trực tiếp, không phải chờ workflow. Sau khi sửa mã vẫn commit/push và triển khai lên Azure; workflow Pages không tự cập nhật thư mục đang phục vụ trên Azure.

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
| Trang Bio công khai | `C:\Apps\MeowBio\current\public`, junction trỏ tới release |
| Mã backend/admin | `C:\Apps\MeowBioAdmin\current` |
| Dữ liệu/tài khoản/media/revision | `C:\ProgramData\MeowBioAdmin`, tách khỏi public root |
| Log backend | `C:\ProgramData\MeowBioAdmin\service.log` |
| Dịch vụ riêng | Scheduled Task `MeowBioAdmin`, Local Service, tự chạy khi boot |
| Backend | `127.0.0.1:9108`, không mở ra Internet |
| Web server / reverse proxy | Hai block Bio trong `C:\Caddy\Caddyfile` |
| HTTPS | Caddy tự cấp/gia hạn chứng chỉ cho cả hai hostname |

Mỗi lần lưu có snapshot cấu hình + LRC trước đó, khôi phục trong Tổng quan. Gỡ file là thùng rác, chưa xoá vật lý. Snapshot không thay bản sao lưu toàn bộ dữ liệu: muốn phục hồi sang máy khác phải sao chép cả `C:\ProgramData\MeowBioAdmin`, gồm media, visitors và `account.json`, giữ riêng tư. Bản xuất JSON trong admin chỉ có cấu hình, không gồm media/mật khẩu/toàn bộ LRC. Không đưa dữ liệu server vào GitHub hay public root.

Deploy mã không ghi đè thư mục dữ liệu. Frontend phải được đóng gói bằng `deploy/build-pages.mjs` từ bản Git đã review; chỉ đưa nội dung artifact vào `public`. Không trỏ Caddy vào nguyên source `public_html`, vì source có server/admin và công cụ triển khai. Tạo release mới trong `C:\Apps\MeowBio\releases`, kiểm tra rồi đổi junction `current`; giữ release cũ để rollback.

Backend dùng `deploy/run-admin.ps1`; Local Service chỉ đọc code và có Modify trên data. Cập nhật backend phải sao lưu code, chỉ dừng task `MeowBioAdmin`, thay code rồi chạy lại task, kiểm tra readiness trên `127.0.0.1:9108` trước khi công bố. Không restart Caddy hay dịch vụ khác. Chỉ reload Caddy khi cấu hình web thay đổi và sau khi `caddy validate` đạt.

DNS Cloudflare của `bio` và `bio-admin` đều là A → `4.193.101.70`, bật proxy Cloudflare. Caddy nhận HTTPS 443, phục vụ artifact cho Bio và proxy Admin tới loopback 9108; không mở port Node ra Internet. Upload giữ giới hạn của backend: nhạc 200 MiB, ảnh 20 MiB. `flush_interval -1` giữ SSE cập nhật trực tiếp. Cấu hình hai site mẫu ở `deploy/Caddyfile.bio`; Caddy quản lý HTTPS, không dùng Certbot trên Windows. Cloudflare giữ SSL/TLS Full (strict); file lớn qua proxy chịu giới hạn upload của gói Cloudflare ngoài giới hạn backend. NSG Azure chỉ cho phép dải IP Cloudflare vào 80/443; giữ quy tắc chặn Internet trực tiếp. Relay tạm từ AWS đi qua Tailscale và kiểm tra TLS theo hostname.

### Chuyển cả Bio và Admin/API về Azure ngày 14/12/2026

Dữ liệu mới nhất lấy từ `/var/lib/meow-bio-admin` trên AWS; bản Azure cũ được cất riêng, không ghi đè lên dữ liệu mới. Dừng writer AWS trong lúc đồng bộ cuối, đối chiếu SHA-256 toàn bộ file, rồi mới bật writer Azure. Giữ nguyên ID, revision, URL media/LRC, password hash và lượt truy cập. Chỉ một backend được phép ghi dữ liệu.

Service AWS `meow-bio-admin` được dừng và tắt tự khởi động sau khi chuyển. Vhost Admin cũ trên AWS tạm relay HTTPS về Azure để khách còn cache DNS cũ vẫn tới đúng writer. Bản GitHub Pages vẫn dùng được trong lúc cache DNS của frontend hết hạn. Không bật lại writer AWS từ dữ liệu cũ; muốn rollback phải đồng bộ toàn bộ dữ liệu mới nhất trên Azure trước.

Backup chuyển máy nằm ngoài source local trong `backups/azure-migration-20261214`, trên Azure tại `C:\Apps\MeowBioAdmin\backups\azure-migration-20261214`, và trên AWS tại `/home/ubuntu/bio-azure-migration-20261214`, giới hạn quyền truy cập. Dữ liệu Azure trước chuyển được giữ ở `C:\ProgramData\MeowBioAdmin-before-20261214`. Các bản này chỉ là snapshot tại thời điểm chuyển máy, không thay cho backup định kỳ dữ liệu mới. Cấu hình Linux trong repo giữ làm tài liệu cho lần triển khai AWS trước đó, không phải cấu hình production hiện tại.

## Giới hạn

Media cũ theo đường dẫn tương đối của trang Bio được phục vụ từ Azure; file tải qua panel cũng nằm Azure và giữ hostname Admin cũ. API mất kết nối: tab đang mở giữ nội dung gần nhất; tải trang mới ưu tiên bản công khai gần nhất đã lưu trên trình duyệt, rồi dùng nội dung dự phòng trong source nếu chưa có cache. Nhạc và thao tác không phải chờ API; ảnh bìa/FX nhường lượt tải đầu cho âm thanh. Bot không chạy JavaScript vẫn đọc SEO tĩnh của bản deploy; metadata trong trình duyệt cập nhật theo admin.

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

Server lưu mỗi hash SHA-256 thành marker rỗng trong `C:\ProgramData\MeowBioAdmin\visitors`. Ghi file độc quyền và hàng đợi ngăn request trùng cộng hai lần, khởi động lại đọc tổng marker. Không ghi UUID gốc, IP hay User-Agent vào bộ đếm; IP chỉ nằm tạm trong bộ nhớ để giới hạn đăng ký mới 60/phút. Chỉ nhận POST từ origin Bio/admin hợp lệ. API không trả danh sách ID. Backup toàn bộ dataDir cần gồm thư mục visitors; khôi phục cấu hình Bio không reset bộ đếm.

Tổng bắt đầu từ các ID được ghi nhận khi áp dụng tính năng, không nhập số mở trang cũ lưu riêng ở `bio_bei_static_views`. Client giữ tổng xác nhận gần nhất khi offline, đọc lại mỗi 60 giây khi tab hiện và khi quay lại tab. Nếu không lưu được ID bền vững, chỉ đọc tổng, không tạo lượt mới cho mỗi reload. Counter chạy sau phần UI chính và không chặn nhạc.

Kiểm tra: `node --test tests/visitors.test.mjs tests/admin-api.test.mjs` và `node deploy/check-visitor-counter.cjs`. Browser QA dùng backend/dataDir tạm, không gửi lượt giả tới counter production.
