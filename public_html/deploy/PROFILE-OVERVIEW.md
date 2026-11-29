# Hồ sơ giữa trang và chế độ chi tiết

Mỗi lần mở/tải lại trang đều mặc định profile ngang giữa màn hình và bảng nhạc gọn bên dưới. Link tới `#about`, `#skills` hoặc section hợp lệ giữ mục tiêu; khi bấm Xem chi tiết, trang mở nội dung và chuyển tới mục đó.

## Hai cách xem

- **Tổng quan:** một profile tối đa 900px, avatar + danh tính + mô tả + trạng thái, menu ngang chỉ có icon. Hover hoặc focus hiện nhãn; icon có aria-label và cập nhật VI/EN. Mobile giới hạn mô tả ngắn ba dòng; mở chi tiết sẽ thấy đầy đủ nội dung gốc.
- **Chi tiết:** nút Xem chi tiết hoặc một icon section chuyển nguyên profile về vị trí sidebar hiện có; nội dung đầy đủ hiển thị phía bên phải. Ở màn hình nhỏ, giữ bố cục xếp dọc vốn có. Thu gọn đưa về hồ sơ giữa trang.
- `js/profile-layout.js` đặt trạng thái trước paint. Main ẩn được đặt hidden/inert. Chuyển cảnh dùng Web Animations trên chính profile, không transform/filter ancestor của phần tử fixed. Nhấn nhanh, resize, reduced motion hoặc pagehide đều hủy chuyển động cũ; trạng thái ngữ nghĩa luôn được cập nhật ngay.

## Một trình phát, hai vị trí

`js/profile-music-stage.js` chuyển ba node gốc (cover/thông tin/thanh tua/transport/volume, canvas sóng, lyrics) giữa host tổng quan và console. Không clone UI, tạo audio mới, tải lại bài hoặc cấp lại ảnh. Playlist/shuffle/loop/speed giữ riêng trong console đầy đủ.

Chỉ nút Music trên dock mở console. Player gọn không tự mở console khi bấm các nút. Console đóng thì các node trở lại player gọn nếu đang xem tổng quan; ở chế độ chi tiết chúng nằm trong console như trước. Chiều cao host được giữ khi chuyển vị trí để tránh đẩy profile phía sau backdrop.

Lyrics và spectrum dùng controller gốc; IntersectionObserver của spectrum theo viewport để dùng được ở cả hai vị trí. Tính năng Space sau khi tua vẫn dùng input gốc. Sóng nền Letter Glitch và analyser dùng chung giữ nguyên.

## Lớp kính và hạt

Vẫn một particles canvas chung. Surface alpha 0,72 để thấy nền code thấp thoáng. CSS backdrop blur 3px được clip bằng path theo đúng các card đang hiển thị, nằm dưới particle canvas nên hạt không bị làm mờ cùng glyph. Không blur nền code ngoài card. Nếu không hỗ trợ clip-path path, dùng blur cục bộ trên card để tránh blur toàn viewport.

Các file chính: `css/profile-layout.css`, `js/profile-layout.js`, `js/profile-music-stage.js`, tích hợp trong `index.html`, `js/script.js`, `js/music-visualizer.js` và `js/section-particles.js`.
