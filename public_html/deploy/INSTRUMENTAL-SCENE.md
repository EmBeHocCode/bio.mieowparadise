# Chuyển cảnh tự động khi nhạc dạo

## Mỗi lần chuyển bài

Luồng `loadTrack` phát sự kiện `bio:musictrackchange` trước khi đổi nguồn, dùng chung cho Next, Back, chọn bài và tự hết bài chuyển tiếp. Artwork tiến vào giữa trong tối đa 650ms, bìa/sóng tan nhẹ để nối ảnh cũ–mới. Đây là chuyển động ngắn theo thời gian giao diện, vẫn chạy trong lúc audio đang đổi nguồn; không chờ animation mới gọi phát nhạc. Cue hát đã tải của bài mới luôn ưu tiên mở lại cột phải ngay, kể cả trước 650ms. Nhạc dạo có mốc tiếp tục cảnh hiện tại; intro chưa có mốc không tự giữ ở giữa đến câu đầu. LRC thiếu/lỗi trả lại điều khiển sau chuyển cảnh; tải chậm có giới hạn 3 giây trước khi phục hồi. Nhiều lần đổi liên tục hủy timer/animation cũ và chỉ giữ bài cuối. Chuyển bài trong lúc cảnh đang tiến vào giữa cũng đổi đồng hồ animation sang thời gian giao diện để audio reset về 0 không làm đứng cảnh. Đổi metadata cùng bài không khởi động cảnh mới.

Cả cột phải dùng cùng đường cong tan/hiện mềm 520ms: tên bài dịch nhẹ lên, lyrics tản mờ tối đa 3px và thu nhẹ, thời lượng/điều khiển hiện lệch nhịp một chút. Tiến độ chữ tách khỏi tiến độ trượt bìa để không biến mất ngay đầu chuyển động. Reduced motion bỏ blur và chuyển động. Full console luôn giữ thao tác trực tiếp.

Kiểm tra thêm `node deploy/check-track-handoff.cjs`: bấm Next/Back, `ended` thật của audio fixture ngắn, từ nhạc dạo qua bài tiếp không giật về bên trái, intro/nhạc dạo/vocal, LRC thiếu/chậm, chuyển liên tục, cả cột phải mờ dần và audio phát ngay.

Artwork dùng cùng một audio và cùng node bìa/spectrum/halo hiện tại. Khi LRC có một cue trống được gán thời gian hoặc marker `♪ Nhạc dạo`, `Instrumental`, `(Instrumental)`, bộ phân loại `MeowLrc.phaseAt` nhận khoảng từ cue đó đến cue kế tiếp. Khoảng từ 6 giây trở lên tự kích hoạt cảnh: tên bài/lyrics/điều khiển tan dần, cụm bìa tiến vào tâm form trong 0,95 giây với thu phóng nhẹ và quầng sáng theo theme. Đến câu hát, bố cục trở lại trong 0,7 giây. Giữ nguyên chiều cao form để tránh đẩy trang khi quay màn hình.

Cue trống có vùng đệm 1 giây sau mốc trước khi gom bìa, và trả cột phải trước câu hát tiếp theo 1 giây. Marker nhạc dạo rõ ràng không cần đệm đầu. Đây là vùng an toàn tại ranh giới, không thay thế việc căn đúng LRC. Khoảng chưa xác minh có thể ghi `[mm:ss.xx][Unverified]`: giữ bố cục đầy đủ, hiển thị `…` thay lời và không kích hoạt cảnh. “Đoạn Duyên Bỏ Lỡ (Remix)” 04:39.00–05:34.43 dùng marker này theo báo cáo còn giọng hát; công cụ nhận dạng chưa xác minh được lời nên không tự chèn câu/timestamp. Từ 05:34.43 tiếp tục các cue hát đã có. Đây là kiểm soát cảnh, chưa phải bản sửa lời được xác nhận bằng nghe trực tiếp.

Tiến độ chuyển động nhạc dạo đọc `audio.currentTime`, giữ nguyên khi pause, theo playbackRate khi nghe chậm, snap đúng bố cục khi tua hoặc mở lại thẻ. Chỉ chạy RAF trong chuyển cảnh; giữ cảnh không thêm vòng lặp. Network FX theo cùng tâm/zoom với ảnh và sóng, có giới hạn khoảng trống để không cắt vùng đỉnh. Nhịp bìa và sóng vẫn lấy analyser hiện có. Không clone audio/ảnh, không nạp thêm video FX. Chữ tên bài dừng renderer khi hoàn toàn ẩn và phục hồi khi xuất hiện.

Núm chuyển Profile/Now Playing và phím Space vẫn dùng được. Các control mờ đi được `inert`/`aria-hidden` để không nhận click hoặc focus vô hình. Console đầy đủ giữ nguyên giao diện thao tác, cảnh nhạc dạo chỉ áp dụng cho Artwork. Reduced motion đổi bố cục tĩnh; tab ẩn dừng chuyển động. Đổi bài hoặc LRC revision mới xóa trạng thái cũ.

## Bài mới và sửa từ panel

1. Thêm nhạc và LRC trong panel như hiện tại; dùng `[mm:ss.xx]♪ Nhạc dạo` hoặc cue timestamp trống tại điểm bắt đầu nhạc dạo.
2. Cue lời hát kế tiếp kết thúc khoảng nhạc dạo. Lưu & áp dụng đồng bộ cả bài mới và bài đang phát, không cần sửa tên file/mã cho từng bài.
3. Bài chưa có LRC, chưa tải được hoặc phần trước câu đầu chưa có marker giữ bố cục bình thường. Không tự suy đoán một câu bị thiếu là nhạc dạo. Khoảng nghỉ dưới 6 giây giữ bố cục để tránh chớp cảnh.
4. Khi chưa chắc đoạn trống thực sự là nhạc dạo, dùng `[mm:ss.xx][Unverified]` đến cue kế tiếp. Sau khi căn lời, thay marker bằng các cue thật trong panel; áp dụng ngay cho bài đang phát.

Đã audit nguồn đang công khai trong [INSTRUMENTAL-AUDIT.md](INSTRUMENTAL-AUDIT.md): 26 bài, 24 bài có tổng cộng 124 khoảng đủ dài; Sóng Gió chưa có tham chiếu LRC, Hồi chiều trời mưa x Trời thấu lòng em Drill có lời nhưng chưa có mốc nhạc dạo. Không sửa hoặc tự bịa timestamp cho hai bài này. Theo yêu cầu chủ web, ba cue `♪` của “Lỗi lầm anh mang đi Remix” đã đổi thành cue trống tại 00:00.00, 01:25.00 và 03:17.00; giữ nguyên toàn bộ câu hát và timestamp khác.

## Kiểm tra và deploy

`node tests/music-lrc.test.cjs` kiểm tra parser và các pha. `node deploy/check-instrumental-scene.cjs` kiểm tra nguồn audio không đổi, tâm ảnh/sóng/network, mobile không tràn/cắt bìa, vào/ra cảnh thật khi phát nhạc, tua, console, reduced motion và LRC cập nhật. Chạy lại audit bằng `node deploy/audit-instrumentals.mjs deploy/INSTRUMENTAL-AUDIT.md`.

Các file scene chính là `js/music-instrumental-scene.js`, `css/music-instrumental-scene.css`, tích hợp `music-lyrics.js`, `profile-music-stage.js`, `artwork-effects.js`, `music-title-effects.js`, đồng hồ trong `script.js`. Cập nhật cả tài nguyên CSS/markup/parser/stage được admin preview dùng trên Azure.
