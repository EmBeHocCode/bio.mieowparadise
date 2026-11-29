# Letter Glitch phản ứng theo nhạc — bản thử

Chỉ sửa nền Letter Glitch; card, sidebar, lyrics, Particles và bố cục giữ nguyên. Các hiệu ứng hover/click/con trỏ 3D của nền vẫn hoạt động.

## Luồng âm thanh

`js/music-analysis.js` tạo **một AnalyserNode** từ MediaElementSource/AudioContext đã có của player. Nhánh phát ra loa vẫn là source → gain → destination, nhánh phân tích không nối thêm ra loa.

Sóng nhạc trong controller và Letter Glitch dùng chung FFT/PCM. Các lần đọc gần nhau được dùng lại, tối đa 60 mẫu/giây trên desktop, 30 trên mobile. Bộ phân tích không tạo vòng requestAnimationFrame riêng; hai renderer dùng lịch vẽ hiện có. Controller đóng thì canvas sóng ngừng vẽ, nền vẫn đọc mẫu khi nhạc phát.

Trình duyệt cần một tương tác người dùng để mở Web Audio. Nếu chưa tương tác hoặc Web Audio không khả dụng, nhạc dùng luồng phát cũ và nền giữ chuyển động thường. Không xin microphone, không gửi âm thanh lên dịch vụ nào.

## Phản ứng

- **Bass 40–180Hz:** nhô hai vùng ký tự mềm, dịch tối đa khoảng 7,5 CSS px tại năng lượng cực đại và mở rộng nét ký tự dưới 4,5%. Chỉ đổi mặt phẳng glyph trong GLSL, không transform cả canvas/trang.
- **Kick/onset:** dùng độ tăng bass và PCM RMS, cần hạ năng lượng để tái kích hoạt, cách nhau ít nhất 240ms. Thêm tối đa 3 vệt ngang ngắn mỗi nhịp, 2 trên mobile. Đây là phát hiện năng lượng tăng, không phải bộ nhận diện trống hoặc BPM tuyệt đối.
- **Mid:** tăng nhẹ tốc độ đổi ký tự/chuyển động khi nhạc mạnh. **Treble:** thêm điểm lóe thưa. Chỉ các pixel của ký tự sáng lên, không tạo quầng tròn hoặc flash toàn màn hình.
- Năng lượng có trọng số PCM RMS để nhạc nhỏ và lớn không phản ứng như nhau. Màu bổ sung đọc `--effect-accent-color`; các streak/glitch gốc giữ palette hiện có.
- Pause/mute/seek/buffer cạn/tab ẩn/reduced motion ngừng tín hiệu mới. Pause có đuôi dịu khoảng 1 giây; reduced motion triệt ngay phần phản ứng âm nhạc. Cleanup chỉ ngắt nhánh phân tích, không ngắt đường phát.

## Chỉnh cường độ hoặc tắt thử nghiệm

Trong `js/letter-glitch.js`, đổi `MUSIC_REACTION_STRENGTH`: `1` hiện tại, `0.6` nhẹ hơn, `0` tắt phản ứng nền. Sóng nhạc trong controller vẫn hoạt động. Sau khi sửa cần đổi version asset hoặc build/deploy và tải lại bản mới.

Các hệ số shader `musicLift`, `musicHeat` cùng độ dịch `7.5` điều khiển độ nổi/độ sáng. Attack 45ms và release 220ms nằm trong `reactToMusic`; không tăng số lượng streak theo FPS.

## Kiểm tra

Node tests xác minh một nhánh phân tích, cache FFT dùng chung, tương phản đoạn nhỏ/lớn, tín hiệu im lặng, tránh lặp beat trên âm kéo dài, các trạng thái dừng và lỗi phân tích không dừng player.

Browser đã phát MP3 Remix thật ở desktop 1440px và mobile 390px, đóng/mở controller, pause, đổi theme và reduced motion. Mỗi trang chỉ có một MediaElementSource và một AnalyserNode. Tín hiệu WAV 70Hz qua HTMLAudioElement thực cho mức bass khoảng 0,082 khi nhẹ, 0,660 khi mạnh và 0 khi im lặng; đây là phép đo tổng hợp, không phải mức đập cam kết cho mọi bản nhạc.
