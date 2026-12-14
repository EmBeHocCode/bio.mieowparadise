# Meow Bio

## Hosting chính: Azure

- Từ 14/12/2026, cả Bio và Admin/API chạy trên Azure. Quy trình và đường dẫn: [`public_html/deploy/ADMIN-OPERATIONS.md`](public_html/deploy/ADMIN-OPERATIONS.md).
- Workflow **Deploy Meow Bio** vẫn build/kiểm thử và cập nhật bản GitHub Pages dự phòng khi push `main`; deploy production phải cập nhật release Azure riêng.
- Nhánh `codex/github-pages-preview` đã được đồng bộ cấu hình chỉ cho phép deploy từ `main`.
- Run `node --test public_html/tests/pages-build.test.mjs public_html/tests/music-covers.test.mjs` and `node public_html/tests/music-lrc.test.cjs`.
- Run `node public_html/deploy/build-pages.mjs` to create `_site/` (the output must not already exist).
- The build generates `assets/cover-png/catalog.json`; PHP, archives and deployment tools are not published.
- MP3/LRC và ảnh mới được đưa vào bản build tiếp theo. Danh sách nhạc được gắn phiên bản theo nội dung để tránh dùng cache cũ.
- Hướng dẫn thêm bài: [`public_html/deploy/ADD-MUSIC.md`](public_html/deploy/ADD-MUSIC.md).
- Optional browser QA (requires Playwright and Edge): `node public_html/tests/pages-browser-smoke.cjs [preview-url]`.

Website cá nhân của **Meow Bebyboi — Nguyễn Lâm Hùng**.

- Website đang chạy: https://bio.mieowparadise.io.vn/
- Nhánh source hiện tại: **main**.
- Mã nguồn website nằm trong [`public_html/`](public_html/), gồm HTML, CSS, JavaScript, ảnh, video intro, nhạc MP3 và lời LRC.
- Hướng dẫn deploy và chỉnh nhạc: [`public_html/deploy/README.md`](public_html/deploy/README.md).
- Danh sách SHA-256 của 108 file trong gói web ngày 29/11/2026: [`public_html/deploy/release-manifest.sha256`](public_html/deploy/release-manifest.sha256).

## Bản thử sóng nhạc ngày 29/11/2026

Form nhạc có dải phổ tần phản ứng theo MP3 thật, đồng bộ màu theme và dừng vẽ khi đóng form. Chi tiết triển khai và cách gỡ bản thử: [`public_html/deploy/MUSIC-VISUALIZER.md`](public_html/deploy/MUSIC-VISUALIZER.md).

## Cập nhật ngày 26/11/2026

End.
