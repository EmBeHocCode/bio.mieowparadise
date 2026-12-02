# Chuyển cảnh tự động khi nhạc dạo

Artwork dùng cùng một audio và cùng node bìa/spectrum/halo hiện tại. Khi LRC có một cue trống được gán thời gian hoặc marker `♪ Nhạc dạo`, `Instrumental`, `(Instrumental)`, bộ phân loại `MeowLrc.phaseAt` nhận khoảng từ cue đó đến cue kế tiếp. Khoảng từ 6 giây trở lên tự kích hoạt cảnh: tên bài/lyrics/điều khiển tan dần, cụm bìa tiến vào tâm form trong 0,95 giây với thu phóng nhẹ và quầng sáng theo theme. Đến câu hát, bố cục trở lại trong 0,7 giây. Giữ nguyên chiều cao form để tránh đẩy trang khi quay màn hình.

Tiến độ chuyển động đọc `audio.currentTime`, giữ nguyên khi pause, theo playbackRate khi nghe chậm, snap đúng bố cục khi tua hoặc mở lại thẻ. Chỉ chạy RAF trong chuyển cảnh; giữ cảnh không thêm vòng lặp. Network FX theo cùng tâm/zoom với ảnh và sóng, có giới hạn khoảng trống để không cắt vùng đỉnh. Nhịp bìa và sóng vẫn lấy analyser hiện có. Không clone audio/ảnh, không nạp thêm video FX. Chữ tên bài dừng renderer khi hoàn toàn ẩn và phục hồi khi xuất hiện.

Núm chuyển Profile/Now Playing và phím Space vẫn dùng được. Các control mờ đi được `inert`/`aria-hidden` để không nhận click hoặc focus vô hình. Console đầy đủ giữ nguyên giao diện thao tác, cảnh nhạc dạo chỉ áp dụng cho Artwork. Reduced motion đổi bố cục tĩnh; tab ẩn dừng chuyển động. Đổi bài hoặc LRC revision mới xóa trạng thái cũ.

## Bài mới và sửa từ panel

1. Thêm nhạc và LRC trong panel như hiện tại; dùng `[mm:ss.xx]♪ Nhạc dạo` hoặc cue timestamp trống tại điểm bắt đầu nhạc dạo.
2. Cue lời hát kế tiếp kết thúc khoảng nhạc dạo. Lưu & áp dụng đồng bộ cả bài mới và bài đang phát, không cần sửa tên file/mã cho từng bài.
3. Bài chưa có LRC, chưa tải được hoặc phần trước câu đầu chưa có marker giữ bố cục bình thường. Không tự suy đoán một câu bị thiếu là nhạc dạo. Khoảng nghỉ dưới 6 giây giữ bố cục để tránh chớp cảnh.

Đã audit nguồn đang công khai trong [INSTRUMENTAL-AUDIT.md](INSTRUMENTAL-AUDIT.md): 26 bài, 23 bài có tổng cộng 122 khoảng đủ dài; Sóng Gió chưa có tham chiếu LRC, Lỗi lầm anh mang đi Remix và Hồi chiều trời mưa x Trời thấu lòng em Drill có lời nhưng chưa có mốc nhạc dạo. Không sửa hoặc tự bịa timestamp cho ba bài này.

## Kiểm tra và deploy

`node tests/music-lrc.test.cjs` kiểm tra parser và các pha. `node deploy/check-instrumental-scene.cjs` kiểm tra nguồn audio không đổi, tâm ảnh/sóng/network, mobile không tràn/cắt bìa, vào/ra cảnh thật khi phát nhạc, tua, console, reduced motion và LRC cập nhật. Chạy lại audit bằng `node deploy/audit-instrumentals.mjs deploy/INSTRUMENTAL-AUDIT.md`.

Các file scene chính là `js/music-instrumental-scene.js`, `css/music-instrumental-scene.css`, tích hợp `music-lyrics.js`, `profile-music-stage.js`, `artwork-effects.js`, `music-title-effects.js`, đồng hồ trong `script.js`. Cập nhật cả tài nguyên CSS/markup/parser/stage được admin preview dùng trên Azure.
