# Chuyển từ sương vào trang bio

`js/page-arrival.js` phối hợp với `css/page-arrival.css` và hai renderer hiện có.

1. Sương tĩnh che nhẹ nội dung trong lúc giải mã avatar/frame, chờ font và khởi tạo lần lượt Letter Glitch, Particles. Mỗi nền vẽ frame đầu rồi tạm nghỉ; không tạo thêm instance.
2. Khi đã chuẩn bị xong, sương chạy hai nhịp nhẹ. Avatar/tên lấy nét trước các phần còn lại của sidebar. Heading/card trong viewport reveal lần lượt, cách nhau 75ms và dịch 8px.
3. Sau 1.050ms, hai nền đã chuẩn bị tiếp tục vẽ và fade vào trong 550ms. Sương kết thúc ở 1.750ms; fallback kết thúc reveal sau 2.050ms.

Khâu chuẩn bị có giới hạn 3.000ms, ảnh/font tối đa 2.400ms và mỗi renderer tối đa 1.400ms. Safety timeout toàn cục 6.500ms để nội dung không kẹt nếu asset thiếu. Những giới hạn này không đảm bảo mọi thiết bị hoặc mạng đều không có frame chậm.

## Sidebar cố định

`.profile-card` giữ nguyên `position: fixed; top: 2rem` trên desktop. Không animate `transform` hoặc `filter` trên `.app-container` hay `.sidebar-wrapper`: các thuộc tính này đổi containing block của phần tử fixed và làm sidebar nhảy khi bị gỡ ở cuối intro. Chỉ làm mờ/lấy nét các phần tử **bên trong** profile.

## Tương tác và cleanup

- Không khóa cuộn hoặc chặn input. Pointer, wheel, bàn phím kết thúc hiệu ứng ngay.
- Reduced motion, Back/Forward, Home reload nhanh bỏ qua intro.
- Coordinator hủy timer/listener bằng AbortController. Readiness observer có timeout; renderer dọn listener khi dispose. `bio:arrivalbackgrounds` và `bio:arrivalend` tiếp tục renderer đã chuẩn bị.
- Thiếu WebGL thì giữ nền CSS. Animation CSS lỗi vẫn có fallback timeout.

Đã đo vị trí profile xuyên suốt chuyển cảnh tại 1440, 1024, 390px: không dịch chuyển ở bản kiểm tra. Hai nền có frame đầu trước reveal và không tràn ngang. Mức độ mượt vẫn phụ thuộc thiết bị và nguồn tải.
