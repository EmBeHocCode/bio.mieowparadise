# Letter Glitch phản ứng theo nhạc — bản thử

Chỉ sửa nền Letter Glitch; card, sidebar, lyrics, Particles và bố cục giữ nguyên. Các hiệu ứng hover/click/con trỏ 3D của nền vẫn hoạt động.

## Luồng âm thanh

`js/music-analysis.js` tạo **một AnalyserNode** từ MediaElementSource/AudioContext đã có của player. Nhánh phát ra loa vẫn là source → gain → destination, nhánh phân tích không nối thêm ra loa.

Sóng nhạc trong controller và Letter Glitch dùng chung FFT/PCM. Các lần đọc gần nhau được dùng lại, tối đa 60 mẫu/giây trên desktop, 30 trên mobile. Bộ phân tích không tạo vòng requestAnimationFrame riêng; hai renderer dùng lịch vẽ hiện có. Controller đóng thì canvas sóng ngừng vẽ, nền vẫn đọc mẫu khi nhạc phát.

Trình duyệt cần một tương tác người dùng để mở Web Audio. Nếu chưa tương tác hoặc Web Audio không khả dụng, nhạc dùng luồng phát cũ và nền giữ chuyển động thường. Không xin microphone, không gửi âm thanh lên dịch vụ nào.

## Phản ứng

- **Bass 40–180Hz:** trường ký tự bung rộng rồi thu lại theo năng lượng. Kick phát các vòng sóng **đồng tâm từ chính giữa viewport**, loang đều như giọt nước. Khoảng cách đo bằng pixel theo đường chéo để sóng tròn trên cả desktop lẫn mobile; không kéo thành ellipse khi đổi tỉ lệ màn hình.
- **Mạnh/nhẹ:** mỗi cú nhịp nhẹ có 1 đỉnh sóng; nhịp mạnh tăng lên 2–4 đỉnh đồng tâm. Nhóm sóng nhẹ sống khoảng 1,4–1,6 giây và lan chậm, nhóm mạnh khoảng 0,72–1 giây và lan nhanh hơn. Tối đa 3 nhóm cùng tồn tại; chọn đỉnh gần nhất bằng phép tính trong shader để không thêm vòng lặp cho từng vòng sóng.
- **Ánh sáng/độ nổi:** chữ nền và ánh sáng sóng dùng trắng cố định; độ sáng glyph bổ sung giới hạn 0,82. Glyph nhô/dạt theo hướng sóng, scale cục bộ dưới 8,5%, plane nở tối đa 2,4%. Chỉ thay glyph trong GLSL, không transform card/sidebar hoặc vẽ một lớp sáng đặc trên trang.
- **Chữ màu/glitch ngang:** tốc độ đổi glyph, thời gian chạy vệt, hold/fade bám bass/mid/cú nhịp, khoảng 1–3,65 lần tốc độ nền gốc. Nhịp mạnh kích hoạt nhiều vệt hơn và dài hơn; tối đa 7 vệt trên desktop, 4 trên mobile. Treble thêm điểm lóe thưa. Màu xanh/đỏ gốc giữ nguyên.
- Năng lượng có trọng số PCM RMS để nhạc nhỏ và lớn không phản ứng như nhau. Chữ nền trắng `#FFFFFF`, streak/glitch giữ palette `#F01063` và `#15D9C5`; không theo bảng màu giao diện và không đăng ký observer màu theme.
- Pause/mute/seek/buffer cạn/tab ẩn/reduced motion ngừng tín hiệu mới. Pause có đuôi dịu tối đa khoảng 1,6 giây; tab ẩn xóa sóng đang lan, reduced motion triệt ngay phần phản ứng âm nhạc. Cleanup chỉ ngắt nhánh phân tích, không ngắt đường phát.

## Chỉnh cường độ hoặc tắt thử nghiệm

Trong `js/letter-glitch.js`, đổi `MUSIC_REACTION_STRENGTH`: `1` hiện tại, `0.6` nhẹ hơn, `0` tắt phản ứng nền. Sóng nhạc trong controller vẫn hoạt động. Sau khi sửa cần đổi version asset hoặc build/deploy và tải lại bản mới.

Các hệ số shader `musicLift`, `musicHeat`, `reach`, `echoes`, `spacing` điều khiển độ nổi/độ sáng/phạm vi/số vòng. Attack 22ms và release 160ms nằm trong `reactToMusic`; `musicRate` điều khiển tốc độ đổi glyph/chạy vệt theo năng lượng thật, không theo FPS. Bộ nhận nhịp lấy độ tăng bass và PCM, không đo BPM hoặc nhận diện thể loại nhạc.

## Kiểm tra

Node tests xác minh một nhánh phân tích, cache FFT dùng chung, tương phản đoạn nhỏ/lớn, tín hiệu im lặng, tránh lặp beat trên âm kéo dài, các trạng thái dừng và lỗi phân tích không dừng player.

Browser đã phát MP3 Remix thật ở desktop 1440px và mobile 390px, đóng/mở controller, pause, đổi theme và reduced motion. Đổi theme phải giữ nguyên màu trắng nền cùng palette hồng/cyan. Mỗi trang chỉ có một MediaElementSource và một AnalyserNode. Tín hiệu WAV 70Hz qua HTMLAudioElement thực cho mức bass khoảng 0,082 khi nhẹ, 0,660 khi mạnh và 0 khi im lặng; đây là phép đo tổng hợp, không phải mức đập cam kết cho mọi bản nhạc.

Kiểm tra raster WebGL2 bằng shader thật với atlas đồng nhất: nhóm mạnh có 4 đỉnh, nhóm nhẹ có 1; vùng sóng đi từ phạm vi hẹp tới các mép khung 800×600 rồi tắt. Bốn hướng tại cùng bán kính có alpha bằng nhau, xác minh sóng lan đều. Phép đo này kiểm tra hình học/độ sáng shader, không phải tỉ lệ vùng sáng thực trên trang có card che phía trước.
