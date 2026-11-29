# Bản thử mở trang qua sương

`js/page-arrival.js` và `css/page-arrival.css` điều khiển hiệu ứng riêng: lớp sương màu theme, hai nhịp scale/rung rất nhẹ, sidebar lấy nét trước nội dung. Animation chạy 1,2 giây sau khi DOM sẵn sàng; không cần tải video. CSS mobile giảm blur, scale và độ lệch.

- Không khóa scroll, không đặt inert và không chặn input. Pointer, cuộn hoặc bàn phím kết thúc hiệu ứng ngay.
- Reduced motion, quay lại bằng Back/Forward và lần reload bằng Home bỏ qua hiệu ứng.
- Safety timeout kết thúc trạng thái chờ sau 5 giây nếu stylesheet hoặc animation không chạy. Animation bắt đầu thì timeout chuyển về 1,45 giây.
- Letter Glitch và Particles đợi sự kiện `bio:arrivalend` rồi khởi tạo, tránh việc compile shader chiếm thời gian mở màn. Khi hiệu ứng bị bỏ qua, hai nền khởi tạo như thường.
- Muốn gỡ bản thử: bỏ hai asset và `.page-arrival-mist` trong HTML, cờ Home `bio_skip_arrival_once`, cùng điều kiện `page-arriving` và listener `bio:arrivalend` ở hai file nền.

Kiểm tra desktop 1440px, tablet 768px và mobile 390px: hiệu ứng chạy và tự kết thúc, phần tử trở về transform/filter mặc định, không tràn ngang, không tải video, Music hoạt động, Home/reduced motion bỏ qua hiệu ứng.
