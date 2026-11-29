# Quản trị nội dung trực tiếp

Phạm vi đã chốt: nhạc/playlist/ảnh bìa/LRC, danh tính và nội dung VI/EN, dự án/liên kết, các tuỳ chỉnh giao diện. API/kho file chạy trên VPS của chủ website; frontend Bio giữ GitHub Pages. Lưu nội dung không commit hoặc chạy workflow Pages. Mã chức năng mới vẫn cần deploy.

## Luồng

1. Trang quản trị riêng có đăng nhập, session cookie HttpOnly, kiểm tra Origin/CSRF và giới hạn đăng nhập. Khởi tạo mật khẩu chỉ qua kết nối localhost/tunnel, không có mật khẩu mặc định trong source.
2. Một cấu hình có version lưu ngoài thư mục source. Ghi atomic, chống ghi đè thay đổi từ tab khác, giữ bản lưu để khôi phục. Xoá media là chuyển vào thùng rác, không xoá vật lý trong phiên bản đầu.
3. Upload file trực tiếp lên API, không đưa MP3/ảnh mới qua GitHub. Audio public hỗ trợ CORS và HTTP Range để analyser/tua nhạc tiếp tục hoạt động. LRC sửa theo từng bài, lưu UTF-8 đúng timestamp.
4. Bio tải cấu hình public với timeout và fallback về nội dung tĩnh hiện có. Cập nhật không dựng lại audio/analyser hoặc làm mất trạng thái player. Không xin vị trí của khách truy cập.
5. Admin hỗ trợ desktop/mobile. Form có nhãn, lỗi tại trường, trạng thái lưu rõ ràng; trường VI/EN tách biệt. Dữ liệu từ CMS không được chèn HTML/JS tuỳ ý.

## Chuyển đổi

- Seed lấy từ source hiện tại, giữ URL, tên bài, nội dung và LRC hiện có. Chỉ dùng seed khi kho dữ liệu chưa tồn tại; deploy backend không reset dữ liệu.
- Không chuyển DNS của trang Bio. Cần một hostname HTTPS cho API/admin trên VPS.
- Metadata HTML tĩnh phục vụ bot chia sẻ vẫn theo bản Pages deploy; tên/mô tả trong trình duyệt và nội dung hiển thị cập nhật trực tiếp.
- Kiểm thử xác thực/CSRF, upload/path traversal, revision/khôi phục, nhạc CORS/Range, LRC, nội dung độc hại, fallback API và desktop/mobile trước khi bật tích hợp production.
