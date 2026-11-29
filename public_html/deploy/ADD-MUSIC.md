# Thêm bài hát trên GitHub

Website https://bio.mieowparadise.io.vn/ được GitHub Pages tự build và deploy từ nhánh **main**. Không cần SSH hoặc upload lên VPS cũ.

1. Trên GitHub chọn nhánh **main**, mở `public_html/assets/music/Remix-music/`, chọn **Add file → Upload files** để tải MP3 lên và commit vào `main`. Với Chill/Drill, dùng thư mục tương ứng.
2. Mở `public_html/js/music-library.js`, bấm biểu tượng bút, tìm playlist tương ứng và thêm bài vào `tracks`:

   ```js
   tracks: [
       { file: 'anhchilanguoithaythe.mp3', title: 'Anh Chỉ Là Người Thay Thế Remix' },
       { file: 'ten-bai-moi.mp3', title: 'Tên bài mới có dấu' }
   ]
   ```

   `file` phải khớp tên MP3, kể cả chữ hoa/thường và đuôi `.mp3`. Các mục cách nhau bằng dấu phẩy. Giữ tên file đơn giản, không dấu; `title` là tên hiển thị có dấu. Commit thay đổi vào **main**. Chỉ upload MP3 chưa đủ để bài xuất hiện trong playlist.
3. Mở tab **Actions**, chờ workflow **Deploy Meow Bio** của commit cuối cùng có dấu xanh. Thường cần khoảng **2–5 phút**, tùy thời gian chờ GitHub. Nếu upload nhiều lần liên tiếp, bản build mới nhất sẽ thay thế bản đang chạy.
4. Reload web, mở Music và chọn **Remix-music** trong **Playlist đang phát**. Nếu còn thấy giao diện cũ, nhấn **Ctrl + F5**. Muốn lần mở web sau tự phát Remix, chọn **Remix-music** ở **Tự phát khi mở web**.
5. Muốn có lyrics: thêm file `.lrc` cùng thư mục và cùng tên gốc, ví dụ `ten-bai-moi.lrc`. Không có LRC vẫn nghe nhạc bình thường. Ảnh bìa được lấy từ `public_html/assets/cover-png/`; ảnh mới cũng được nhận sau build.

Không cần sửa HTML hoặc tự tăng version JavaScript: build tự đổi URL danh sách nhạc theo nội dung. Nếu workflow báo đỏ, mở job lỗi để xem nguyên nhân; bản deploy thành công trước đó vẫn tiếp tục chạy.

## Tự phát ngẫu nhiên khi reload

Mặc định chọn đều giữa **Chill-music** và **Remix-music**, rồi chọn ngẫu nhiên một bài trong playlist đó. Drill vẫn chọn nghe thủ công được. Hết bài/nhấn Next tiếp tục trong playlist đang phát. Ngẫu nhiên có thể chọn lại cùng playlist ở hai lần reload liên tiếp.

Trong `music-library.js`, `startupRandomPlaylists: ['chill', 'remix']` xác định nhóm tự phát. Bản cập nhật `chill-remix-v1` đưa lựa chọn lưu cũ về `random` một lần; nếu sau đó chọn playlist cố định ở **Tự phát khi mở web**, lựa chọn mới vẫn được lưu. Để trở về ngẫu nhiên, chọn **Ngẫu nhiên: Chill / Remix**.
