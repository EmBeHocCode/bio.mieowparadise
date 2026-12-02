# Hồ sơ giữa trang và chế độ chi tiết

## Chuyển thẻ dọc

Tổng quan chỉ hiện một thẻ ở giữa: Profile mặc định, hoặc Now Playing. Ba nút Hiện nhạc, Ẩn nhạc và Hiện hồ sơ đã bỏ khỏi giao diện; dùng núm kéo để chuyển thẻ. Nút đổi Compact/Artwork được giữ trong mã nhưng ẩn bằng thuộc tính hidden; mặc định vẫn Artwork. Mũi tên cạnh thanh kéo được ẩn; hồ sơ không xếp phía trên nhạc. Chế độ chi tiết vẫn có sidebar và các section như trước.

Núm dưới mỗi thẻ là nút thật, có nhãn VI/EN: kéo lên từ Profile để xem nhạc, kéo xuống từ Now Playing để về hồ sơ. Thẻ cũ thu nhẹ và rời theo chiều kéo, thẻ mới tiến vào cùng tâm. Kéo chưa đủ rồi thả, pointercancel hoặc Escape đưa về thẻ cũ; bấm/chạm đơn không đổi thẻ. Bàn phím dùng phím mũi tên lên/xuống. Núm chỉ hiện thanh nhỏ và mũi tên, không có khung bao hoặc vòng focus lớn; focus bàn phím làm sáng thanh nhỏ. Chỉ núm dùng pointer capture và `touch-action:none`, không chặn cuộn trang hay thao tác tua/volume ngoài núm. Resize, tab ẩn và pagehide hủy thao tác đang dở. Reduced motion bỏ xoay/trượt, vẫn giữ chức năng đổi thẻ.

`js/profile-card-deck.js` quản lý các animation có giới hạn thời gian và RAF chỉ khi kéo. Không clone card, audio, canvas hay tạo analyser. `js/profile-music-stage.js` giữ node player trong slot của thẻ khi hồ sơ đang hiện; chỉ bật phần hiển thị khi mở nhạc hoặc preview kéo. Khi chuyển card, nguồn phát/currentTime/bộ bìa và lựa chọn Compact/Artwork được giữ nguyên. FX vẫn dừng khi nhạc bị ẩn, tab ẩn hoặc ngoài viewport.

`css/profile-card-deck.css` chồng hai thẻ trong một ô grid; thẻ ẩn không nhận focus/click. Chiều cao ô theo thẻ đang hiện và nội suy trong lúc chuyển; không scale chiều rộng/chiều cao độc lập gây méo nội dung. Kích thước profile tối đa 560px, Artwork 760px, Compact 900px. Admin preview dùng cùng CSS và markup nên vùng tên bài vẫn khớp Bio.

Kiểm tra: `node deploy/check-profile-card-deck.cjs` (chuột/chạm, kéo hụt/Escape, keyboard, reduced motion, bốn viewport, hai dạng nhạc, mở chi tiết và liên tục audio). Sau khi đổi CSS/markup/stage, chạy thêm `check-title-preview.cjs` và cập nhật các tài nguyên preview trên Azure.

Các mục dưới đây mô tả các thành phần và bố cục cũ; hành vi một thẻ/chuyển thẻ ở trên thay cho việc xếp profile và nhạc theo chiều dọc.

Hồ sơ thu gọn ẩn hàng hành động Detail; các icon section vẫn mở trang chi tiết. Khi xem chi tiết, nút thu gọn nằm gọn ở góc trên phải của sidebar, bỏ toolbar thu gọn trùng ở vùng nội dung. Compact và nút chuyển dạng còn trong source nhưng nút public mang `hidden`; mặc định vẫn Artwork. Thanh kéo không hiện mũi tên.

Mỗi lần mở/tải lại trang đều mặc định hồ sơ gần vuông ở giữa màn hình và ẩn bảng nhạc. Nút Hiện nhạc mở lại bảng nhạc và bố cục ngang. Trạng thái được đặt trước paint; HTML cũng ẩn sẵn bảng nhạc để không lóe giao diện cũ. Link tới `#about`, `#skills` hoặc section hợp lệ giữ mục tiêu; khi bấm Xem chi tiết, trang mở nội dung và chuyển tới mục đó.

## Hai cách xem

- **Tổng quan:** một profile tối đa 900px, avatar + danh tính + mô tả + trạng thái, menu ngang chỉ có icon. Hover hoặc focus hiện nhãn; icon có aria-label và cập nhật VI/EN. Mobile giới hạn mô tả ngắn ba dòng; mở chi tiết sẽ thấy đầy đủ nội dung gốc.
- **Ẩn nhạc (mặc định):** hồ sơ thành thẻ gần vuông tối đa 560px giữa trang. Avatar và thông tin ở hàng đầu, trạng thái, menu icon và các hành động xếp lại bên dưới. Nút Hiện nhạc trong thẻ khôi phục bảng nhạc và bố cục ngang; nút Ẩn nhạc ở đầu bảng nhạc gom lại như cũ. Điện thoại dùng chiều cao tự nhiên để chữ và nút không tràn. Ẩn bảng nhạc không tắt hoặc đổi cơ chế phát nhạc.
- **Bìa lớn:** nút chuyển dạng ở đầu bảng nhạc đổi qua lại giữa bố cục gốc và bố cục bìa lớn. Khi chọn bìa lớn, cả hồ sơ và player thu còn tối đa 760px; bìa bên trái, điều khiển bên phải, lyrics bên dưới điều khiển. Mobile xếp bìa trên để giữ kích thước nút và chữ. Ẩn/hiện nhạc và mở/đóng console giữ lựa chọn này trong phiên; reload trả về bố cục gốc.
- **Chỉ xem nhạc:** nút thu gọn ở hàng hành động hồ sơ ẩn hồ sơ và đưa player ra giữa màn hình. Từ trạng thái mặc định chỉ có hồ sơ, nút này cũng mở nhạc. Dùng được với cả Compact và Artwork; đổi dạng nhạc vẫn giữ player ở giữa. Nút Hiện hồ sơ trong đầu player mở lại hồ sơ. Nếu bấm Ẩn nhạc khi đang chỉ xem nhạc, hồ sơ vuông tự trở lại để giao diện luôn có một khung chính. Reload vẫn về hồ sơ vuông/nhạc ẩn.
- **Chi tiết:** nút Xem chi tiết hoặc một icon section chuyển nguyên profile về vị trí sidebar hiện có; nội dung đầy đủ hiển thị phía bên phải. Ở màn hình nhỏ, giữ bố cục xếp dọc vốn có. Thu gọn đưa về hồ sơ giữa trang.
- `js/profile-layout.js` đặt trạng thái trước paint. Main ẩn được đặt hidden/inert. Chuyển cảnh dùng Web Animations trên chính profile, không transform/filter ancestor của phần tử fixed. Nhấn nhanh, resize, reduced motion hoặc pagehide đều hủy chuyển động cũ; trạng thái ngữ nghĩa luôn được cập nhật ngay.

Profile và player giữ `will-change: auto` khi nghỉ, kể cả hover, để không đổi lớp raster khiến ảnh/chữ nhích nhẹ. Chỉ lúc chuyển cảnh mới dùng `will-change: transform`; chuyển cảnh cũng xử lý trường hợp profile đã ẩn, nên form nhạc vẫn chuyển dạng/căn giữa mượt. Canvas tên bỏ qua kích thước bằng 0 khi hồ sơ ẩn và dựng lại khi mở hồ sơ.

## Một trình phát, hai vị trí

`js/profile-music-stage.js` chuyển ba node gốc (cover/thông tin/thanh tua/transport/volume, canvas sóng, lyrics) giữa host tổng quan và console. Không clone UI, tạo audio mới, tải lại bài hoặc cấp lại ảnh. Playlist/shuffle/loop/speed giữ riêng trong console đầy đủ.

Chỉ nút Music trên dock mở console. Player gọn không tự mở console khi bấm các nút. Console đóng thì các node trở lại player gọn nếu đang xem tổng quan và chưa ẩn nhạc; khi ẩn nhạc hoặc ở chế độ chi tiết chúng nằm trong console như trước. Ẩn nhạc không dừng audio, không đổi bài, vị trí tua, âm lượng, cover hay analyser của nền. Khi chỉ ẩn bảng nhạc, controller lyrics và spectrum được cho nghỉ. Chiều cao host được giữ khi chuyển vị trí để tránh đẩy profile phía sau backdrop.

Lyrics và spectrum dùng controller gốc; IntersectionObserver của spectrum theo viewport để dùng được ở cả hai vị trí. Tính năng Space sau khi tua vẫn dùng input gốc. Sóng nền Letter Glitch và analyser dùng chung giữ nguyên.

Bìa lớn dùng chính canvas spectrum cũ ở grid-area của bìa. Hai dải thanh bám sát mép bìa, tính theo đường bo góc thực tế; opacity giảm mềm tại hai đầu để không tạo vách vuông. Thanh dày khoảng 10–11px theo độ dày của Compact, thân luôn trắng, màu setting chỉ xuất hiện ở viền ngoài, bloom và hai tia lóe ngang thuôn nhọn cho mỗi cột, đặt ở mép trên/mép dưới của đầu cột tại các khe phân cách. Đỉnh vuông rỗng nhìn xuyên xuống nền, chỉ có khung trắng, không tô đen hoặc phủ màu vào ô. Renderer mask loại trừ toàn bộ vùng thân/ô rỗng trước khi vẽ bất kỳ lớp glow nào, rồi vẽ thân trắng sau cùng để glow từ cột kế tiếp cũng không thể lan vào trong. Compact dùng cùng cơ chế bảo vệ lõi trắng. Không có đường bao liên tục. Bố cục chừa thêm chỗ cho thanh vươn dài nhưng giữ vùng lyrics tối thiểu 168px.

`js/music-spectrum-field.js` đổi dB FFT về năng lượng tuyến tính, nhấn đỉnh cục bộ và lấy hai dải tần bass/low-mid và vocal/high-mid trải khắp chiều cao. Nhóm cột nhô ở vị trí nào do phổ âm đang phát quyết định; không có phase, sweep, tích phân thời gian để đẩy đỉnh lên/xuống hoặc vòng lặp chuyển động sẵn. Giữ nguyên một tone lâu thì vị trí nhóm đứng yên; đổi note/dải tần mới làm vị trí đổi. Bộ lọc không gian bảy mẫu nối các cột thành nhóm. Attack khoảng 7–12ms, release khoảng 35–65ms để bật/thu nhanh theo nhạc; tách biệt với lò xo bìa êm hơn. Các nhóm dùng chung envelope nhạc, có soft saturation để giữ khác biệt mạnh/nhẹ. Không random hình sóng khi im lặng. Khi đang phát, dải cột ngắn luôn nhô đều sát bìa, kể cả intro im lặng. Pause, mute/volume 0, tab ẩn và reduced motion cho hiệu ứng nghỉ. Desktop dùng 52 mẫu, mobile 40; giữ độ dày thanh độc lập với số mẫu. Không tạo thêm AudioContext/analyser/RAF hoặc đổi phân tích nền Letter Glitch.

Bìa và canvas cùng nhận `--artwork-beat-scale` và dùng chung tâm hình học. Lò xo có damping gần tới hạn bám pulse/loudness làm cả cụm co–nở, không dịch lên/xuống. Mức nở mục tiêu tối đa khoảng 5%, đã giảm khoảng 40% và hồi êm hơn bản đầu. Nhịp yếu nở nhẹ, kick mạnh nở rõ rồi thu mềm; không dùng dao động theo timer. Pause/mute đưa scale về 1 và rút dải nền mềm; tab ẩn, panel ẩn, reduced motion hoặc đổi sang console xóa scale. Không nhân đôi AudioContext/analyser/RAF hay đổi bộ phân tích của Letter Glitch. Console giữ bố cục thanh ngang và dùng chung mask bảo vệ lõi trắng.

`js/music-covers.js` giữ nguyên cơ chế random không lặp theo bài và bổ sung fit ảnh theo naturalWidth/Height. Ở kích thước nghỉ, ảnh nằm giữa khung cố định, giữ tỷ lệ và không phóng raster vượt kích thước gốc; nguồn nhỏ không bị kéo mờ, ảnh ngang/dọc có khoảng đệm tối. SVG placeholder được scale. ResizeObserver và load listener theo đúng node ảnh gốc khi chuyển giữa inline/console, có cleanup khi dispose. Không sửa hay tạo lại file ảnh. Nên dùng ảnh bìa vuông tối thiểu 512×512, khuyến nghị 1024×1024 cho màn hình mật độ cao; CSS không khôi phục chi tiết của file 99×100.

Ở dạng Bìa lớn, back/play-pause/next và nút âm lượng nằm trên một hàng. Nút âm lượng hiển thị phần trăm hiện tại và mở slider gốc trong popup, không đẩy lyrics xuống. Escape hoặc bấm ra ngoài đóng popup; focus bàn phím được trả về nút âm lượng khi dùng Escape. Đổi dạng, ẩn nhạc hoặc mở console tự đóng popup. Console và dạng gọn vẫn giữ thanh volume trực tiếp. Khu vực lyrics được dành ít nhất 168px và dòng hiện tại có thể xuống ba dòng.

`css/focus-stability.css` giữ avatar Current focus ở mọi dạng hồ sơ. Bubble ngày/giờ/vị trí có hàng cao 30px riêng phía trên; nội dung Current focus ở hàng cố định bên dưới, không trôi ngang khi bubble đổi độ dài.

Các nút ở hàng hành động hồ sơ và đầu player chỉ hiện icon. Tên cập nhật VI/EN, có aria-label và tooltip khi hover/focus; mobile dùng nút 40px. Thanh volume của transport giữ số phần trăm để vẫn đọc được mức âm lượng.

Canvas Shatter của tên đo kích thước CSS cục bộ và baseline theo offsetTop, tránh lấy kích thước viewport đã bị FLIP scale. Khi đổi dạng ngang/vuông/sidebar, hiệu ứng giữ đúng dòng tên. Hover từ trạng thái nghỉ khởi động bằng timestep khác 0.

## Lớp kính và hạt

Vẫn một particles canvas chung. Surface alpha 0,72 để thấy nền code thấp thoáng. CSS backdrop blur 3px được clip bằng path theo đúng các card đang hiển thị, nằm dưới particle canvas nên hạt không bị làm mờ cùng glyph. Không blur nền code ngoài card. Nếu không hỗ trợ clip-path path, dùng blur cục bộ trên card để tránh blur toàn viewport.

Các file chính: `css/profile-layout.css`, `js/profile-layout.js`, `js/profile-music-stage.js`, tích hợp trong `index.html`, `js/script.js`, `js/music-visualizer.js` và `js/section-particles.js`.
