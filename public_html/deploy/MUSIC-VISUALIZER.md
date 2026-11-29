# Sóng nhạc thử nghiệm

Canvas `#music-visualizer` nằm giữa phần điều khiển và lyrics. Các cột lấy dữ liệu tần số trực tiếp từ MP3 qua `AnalyserNode`, dùng chung AudioContext với phần Volume Boost. Không có animation ngẫu nhiên hoặc file âm thanh thứ hai.

- Màu lấy từ `--effect-accent-color`; 48 cột trên desktop và 32 cột khi khung hẹp.
- Đóng form, đổi tab hoặc bật reduced motion sẽ dừng vẽ. Pause/mute đưa các cột về mức nền.
- Phân tích tần số được nối thành một nhánh riêng, không tạo thêm đường phát ra loa.
- Khi AudioContext không được hỗ trợ, canvas được ẩn; trình phát nhạc vẫn dùng cơ chế phát sẵn có.

## File thay đổi

`js/music-visualizer.js`, `css/music-visualizer.css`, khai báo canvas và hai asset trong `index.html`, cùng chỗ kết nối trong `js/script.js`.

Nếu cần gỡ bản thử, bỏ canvas và hai asset khỏi HTML, bỏ biến `visualizerController` và dòng `visualizerController?.setOpen(open)` khỏi trình phát. Hai dòng đặt gain/âm lượng trong `ensureAudioGraph` giữ âm lượng đúng khi chuyển từ phát trực tiếp sang Web Audio.

## Xác minh

Đã phát MP3 thực trên khung desktop 1440px và mobile 390px: dữ liệu tần số thay đổi theo nhạc; chỉ tạo một AudioContext và một MediaElementSource. Đã kiểm tra pause, đóng/mở lại, đổi bài, âm lượng 40%, đổi theme và reduced motion.

Domain hiện phục vụ bằng GitHub Pages. Nhánh `codex/github-pages-preview` chứa workflow và công cụ đóng gói Pages; giữ các phần này khi đưa cập nhật từ `main` sang nhánh deploy.
