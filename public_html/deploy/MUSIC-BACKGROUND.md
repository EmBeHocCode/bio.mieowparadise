# Letter Glitch phản ứng theo nhạc — bản thử

Chỉ sửa nền Letter Glitch; card, sidebar, lyrics, Particles và bố cục giữ nguyên. Các hiệu ứng hover/click/con trỏ 3D của nền vẫn hoạt động.

## Luồng âm thanh

`js/music-analysis.js` tạo **một AnalyserNode** từ MediaElementSource/AudioContext đã có của player. Nhánh phát ra loa vẫn là source → gain → destination, nhánh phân tích không nối thêm ra loa.

Sóng nhạc trong controller và Letter Glitch dùng chung FFT/PCM. Các lần đọc gần nhau được dùng lại, tối đa 60 mẫu/giây trên desktop, 30 trên mobile. Bộ phân tích không tạo vòng requestAnimationFrame riêng; hai renderer dùng lịch vẽ hiện có. Controller đóng thì canvas sóng ngừng vẽ, nền vẫn đọc mẫu khi nhạc phát.

Nền không phụ thuộc việc mở controller. Khi trình duyệt cho phép tự phát và AudioContext chạy được, phân tích khởi động ngay cả khi chưa có thao tác. Nếu trình duyệt chặn Web Audio, giữ MP3 phát trực tiếp; chỉ tạo MediaElementSource sau khi context đã chạy để không làm mất tiếng. Một click/tap hoặc phím bất kỳ có thể mở khóa, không cần bấm Music. Không xin microphone, không gửi âm thanh lên dịch vụ nào.

## Phản ứng

- **Bass 40–180Hz:** kick phát một sóng chính **đồng tâm từ chính giữa viewport**, loang đều như giọt nước. Bỏ cơ chế tăng sáng cả mảng theo bass để nền không bị dày đặc. Khoảng cách đo bằng pixel theo đường chéo để sóng tròn trên desktop/mobile.
- **Mạnh/nhẹ:** nhịp nhẹ có 1 đỉnh sóng; nhịp mạnh có thêm 1 vòng vọng chỉ bằng 25% độ sáng sóng chính. Nhóm nhẹ sống khoảng 1,4–1,6 giây và lan chậm, nhóm mạnh khoảng 0,72–1 giây và lan nhanh hơn. Ba slot được tái sử dụng; chỉ nhóm mới nhất lên sáng, các nhóm cũ mờ theo hằng số 130ms và dọn khi còn dưới 2,5%.
- **Ánh sáng/độ nổi:** chữ nền/sóng dùng trắng cố định. Đỉnh sóng hẹp 1,8–2,8% nửa đường chéo, đuôi mờ 10%; giữ độ sáng đỉnh khoảng 0,72 thay vì chiếu sáng cả trường. Refraction tối đa khoảng 5px, độ nâng dưới 3px, scale glyph dưới 2,25%, plane nở tối đa 0,3%. Chỉ thay glyph trong GLSL, không transform card/sidebar.
- **Chữ màu/glitch ngang:** tốc độ đổi glyph/chạy vệt/hold-fade vẫn bám bass/mid/cú nhịp, khoảng 1–3,65 lần tốc độ gốc. Giảm lượng vệt phát cùng lúc để giữ khoảng trống: tối đa 3 vệt desktop, 2 mobile, độ dài tối đa khoảng 30 ô. Treble thêm điểm lóe thưa, không phủ sáng nền.
- Năng lượng có trọng số PCM RMS để nhạc nhỏ và lớn không phản ứng như nhau. Chữ nền trắng `#FFFFFF`, streak/glitch giữ palette `#F01063` và `#15D9C5`; không theo bảng màu giao diện và không đăng ký observer màu theme.
- Pause/mute/seek/buffer cạn/tab ẩn/reduced motion ngừng tín hiệu mới. Pause có đuôi dịu tối đa khoảng 1,6 giây; tab ẩn xóa sóng đang lan, reduced motion triệt ngay phần phản ứng âm nhạc. Cleanup chỉ ngắt nhánh phân tích, không ngắt đường phát.

## Chỉnh cường độ hoặc tắt thử nghiệm

Trong `js/letter-glitch.js`, đổi `MUSIC_REACTION_STRENGTH`: `1` hiện tại, `0.6` nhẹ hơn, `0` tắt phản ứng nền. Sóng nhạc trong controller vẫn hoạt động. Sau khi sửa cần đổi version asset hoặc build/deploy và tải lại bản mới.

Các hệ số shader `musicLift`, `musicHeat`, `reach`, `width`, `echo` điều khiển độ nổi/độ sáng/phạm vi/số vòng. Attack 35ms và release 220ms nằm trong `reactToMusic`; `musicWaveGains` điều khiển chuyển giao giữa nhịp mới/cũ. `musicRate` điều khiển tốc độ đổi glyph/chạy vệt theo năng lượng thật, không theo FPS. Bộ nhận nhịp lấy độ tăng bass và PCM, không đo BPM hoặc nhận diện thể loại nhạc.

## Kiểm tra

Node tests xác minh một nhánh phân tích, cache FFT dùng chung, tương phản đoạn nhỏ/lớn, tín hiệu im lặng, tránh lặp beat trên âm kéo dài, các trạng thái dừng và lỗi phân tích không dừng player.

Browser đã phát MP3 Remix thật ở desktop 1440px và mobile 390px, đóng/mở controller, pause, đổi theme và reduced motion. Đổi theme phải giữ nguyên màu trắng nền cùng palette hồng/cyan. Mỗi trang chỉ có một MediaElementSource và một AnalyserNode. Tín hiệu WAV 70Hz qua HTMLAudioElement thực cho mức bass khoảng 0,082 khi nhẹ, 0,660 khi mạnh và 0 khi im lặng; đây là phép đo tổng hợp, không phải mức đập cam kết cho mọi bản nhạc.

Kiểm tra raster WebGL2 bằng shader thật với atlas đồng nhất: nhóm mạnh có 1 đỉnh chính + 1 vòng vọng nhẹ, nhóm nhẹ có 1; sóng đi từ phạm vi hẹp tới mép khung 800×600 rồi tắt. Bốn hướng trên đỉnh sóng tại cùng bán kính có alpha bằng nhau. Vùng sáng trên ngưỡng kiểm tra chỉ khoảng 10% tại pha 0,35 của một nhóm mạnh, so với khoảng 67% ở bản bốn vòng dày; đỉnh vẫn đạt khoảng 0,72. Bass kéo dài không còn làm sáng cả mảng. Đây là phép đo hình học/ánh sáng shader, không phải tỉ lệ vùng sáng thực trên trang có card che phía trước.
