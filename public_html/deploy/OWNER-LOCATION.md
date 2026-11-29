# Vị trí của chủ web, không phải người xem

Web đọc `js/owner-location.js`; không gọi `navigator.geolocation`, không xin GPS người xem. Đồng hồ và thời tiết dùng múi giờ/tọa độ khu vực trong cấu hình chung. Khi chưa cập nhật lần đầu, cấu hình giữ khu vực TP.HCM hiện có; đây chưa phải kết quả GPS mới.

## Dùng trên máy em

1. Mở `deploy/Start-Owner-Location.cmd`, hoặc chạy `node deploy/update-owner-location.cjs` trong thư mục `public_html`.
2. Mở đường dẫn localhost được in trong cửa sổ lệnh bằng trình duyệt trên **máy em**. Có thể đặt tên khu vực tùy chọn; bỏ trống thì hiện tọa độ khu vực.
3. Bấm **Bắt đầu cập nhật**, cho phép vị trí ở trang localhost đó. Công cụ dùng Git đã đăng nhập trên máy để commit riêng `public_html/js/owner-location.js` rồi push `origin main`.
4. Chờ workflow GitHub Pages thành công, thường 1–3 phút, rồi tải lại bio. Khách truy cập đều thấy dữ liệu đã đăng chung này.
5. Giữ trang localhost và cửa sổ lệnh mở để kiểm tra mỗi 15 phút. Chỉ đăng khi khu vực/tên/múi giờ đổi. Bấm Dừng hoặc đóng công cụ để ngừng; web giữ dữ liệu lần cuối.

Trình duyệt có thể giảm tần suất khi tab nền, máy ngủ hoặc Location bị tắt. Công cụ không thể theo dõi thiết bị khi đã đóng. Không cài dịch vụ tự chạy cùng Windows.

## Phạm vi dữ liệu và quyền

- Làm tròn kinh/vĩ độ **0,1 độ ngay trong trình duyệt**, rồi kiểm tra/làm tròn lại ở công cụ; tương đương khoảng 10km theo vĩ độ. Không gửi tọa độ chính xác tới GitHub hoặc dịch vụ tra địa chỉ. Thời tiết hiện có dùng tọa độ đã làm tròn.
- Mỗi lần đăng tạo commit công khai, vì vậy các khu vực đã đăng tồn tại trong lịch sử Git. Tên khu vực nhập tay không tự thay đổi theo GPS; bỏ trống nếu muốn luôn hiển thị tọa độ cập nhật tự động.
- Công cụ chỉ lắng nghe `127.0.0.1`, đường dẫn/token ngẫu nhiên, kiểm tra Host/Origin, giới hạn payload và tần suất. Git credentials nằm trong cơ chế Git trên máy; không đưa token lên frontend.
- Chỉ nhận repo `EmBeHocCode/bio.mieowparadise`, nhánh `main` sạch. Fetch và fast-forward trước khi cập nhật, không force push. Có thay đổi chưa commit/commit chưa push thì dừng để bảo toàn dữ liệu.
- Push lỗi: kiểm tra `git status` và `git log origin/main..HEAD` trong repo trước khi thử lại. Công cụ có thể đã tạo commit cục bộ; không reset hoặc xóa commit. Git lỗi được ẩn chi tiết trên trang để tránh lộ credentials.

Trong workspace hiện tại, công cụ nhận clone ở `E:\bio.mieowparadise.io.vn\github-sync` và cập nhật bản cấu hình tương ứng trong thư mục local sau push thành công. Trong bản clone thông thường, chạy file từ `public_html/deploy` là đủ.

Thử luồng quyền vị trí mà không sửa/push: `node deploy/update-owner-location.cjs --dry-run`. Bản Pages chỉ xuất HTML/CSS/JS/assets runtime, không xuất công cụ, file CMD hoặc tài liệu này.
