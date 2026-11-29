# Meow Bio

Website cá nhân của **Meow Bebyboi — Nguyễn Lâm Hùng**.

- Website đang chạy: https://bio.mieowparadise.io.vn/
- Nhánh source hiện tại: **main**.
- Mã nguồn website nằm trong [`public_html/`](public_html/), gồm HTML, CSS, JavaScript, ảnh, video intro, nhạc MP3 và lời LRC.
- Hướng dẫn deploy và chỉnh nhạc: [`public_html/deploy/README.md`](public_html/deploy/README.md).
- Danh sách SHA-256 của 108 file trong gói web ngày 29/11/2026: [`public_html/deploy/release-manifest.sha256`](public_html/deploy/release-manifest.sha256).

## Bản thử sóng nhạc ngày 29/11/2026

Form nhạc có dải phổ tần phản ứng theo MP3 thật, đồng bộ màu theme và dừng vẽ khi đóng form. Chi tiết triển khai và cách gỡ bản thử: [`public_html/deploy/MUSIC-VISUALIZER.md`](public_html/deploy/MUSIC-VISUALIZER.md).

## Cập nhật ngày 26/11/2026

Thẻ dự án SnapTrans đã được thay bằng Meow Tu Tiên với link chơi game và repo riêng tư. Security Lab đã được gỡ khỏi trang và menu; sáu section được đánh số từ 01 đến 06.

Ảnh đại diện và các LRC chỉnh trực tiếp trên VPS đã được đưa về source. Khi deploy tiếp, đối chiếu các file đã chỉnh trên server trước khi ghi đè. Công cụ đóng gói chỉ đưa các file phục vụ web vào bản phát hành; browser profile, cache, bản sao cũ và công cụ phát triển được giữ ngoài gói deploy.
