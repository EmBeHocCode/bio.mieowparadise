# Sóng nhạc thử nghiệm

Canvas `#music-visualizer` nằm giữa phần điều khiển và lyrics. Các cột lấy dữ liệu tần số trực tiếp từ MP3 qua `js/music-analysis.js`, dùng chung một AnalyserNode với nền Letter Glitch và AudioContext với phần Volume Boost. Không có animation ngẫu nhiên hoặc file âm thanh thứ hai.

- Màu lấy từ `--effect-accent-color`; 48 cột đối xứng trên desktop và 36 cột khi khung hẹp. Bass ở tâm, dải cao trải ra hai bên, kèm đỉnh sáng và phản chiếu nhẹ.
- Đọc thêm PCM RMS để phân biệt đoạn nhẹ/mạnh; dùng độ tăng năng lượng bass để nhấn cú kick. FFT smoothing giảm còn 0,12; tốc độ vẽ tối đa 60 fps trên desktop và 30 fps trên mobile.
- Đóng form, đổi tab hoặc bật reduced motion sẽ dừng vẽ sóng trong form. Đóng form vẫn giữ phân tích cho nền nếu nhạc còn phát. Pause/mute đưa các cột về mức nền.
- Phân tích tần số được nối thành một nhánh riêng, không tạo thêm đường phát ra loa.
- Khi AudioContext không được hỗ trợ, canvas được ẩn; trình phát nhạc vẫn dùng cơ chế phát sẵn có.

## File thay đổi

`js/music-analysis.js`, `js/music-visualizer.js`, `css/music-visualizer.css`, khai báo canvas và asset trong `index.html`, cùng chỗ kết nối trong `js/script.js`. Xem [MUSIC-BACKGROUND.md](MUSIC-BACKGROUND.md) cho phần nền phản ứng.

Nếu cần gỡ bản thử, bỏ canvas và hai asset khỏi HTML, bỏ biến `visualizerController` và dòng `visualizerController?.setOpen(open)` khỏi trình phát. Hai dòng đặt gain/âm lượng trong `ensureAudioGraph` giữ âm lượng đúng khi chuyển từ phát trực tiếp sang Web Audio.

## Xác minh

Đã phát MP3 thực trên khung desktop 1440px và mobile 390px: dữ liệu tần số thay đổi theo nhạc; chỉ tạo một AudioContext và một MediaElementSource. Đã kiểm tra pause, đóng/mở lại, đổi bài, âm lượng 40%, đổi theme và reduced motion.

Thử cùng tín hiệu sin 70 Hz ở biên độ 0,02 và 0,5: tỷ lệ chiều cao mạnh/nhẹ tăng từ khoảng 1,74 lên 5,36, thời gian vượt 1,8 lần mức nhẹ dưới 100 ms trong phép đo. Đây là phép đo tổng hợp, không phải cam kết độ trễ hoặc tỷ lệ cho mọi bài hát. Im lặng đưa cột về mức nền. Soft saturation giữ các cột khác độ cao khi đoạn drop lớn kéo dài.

Domain hiện phục vụ bằng GitHub Pages và tự deploy từ `main` qua workflow **Deploy Meow Bio**. Hướng dẫn thêm nhạc: [ADD-MUSIC.md](ADD-MUSIC.md).
