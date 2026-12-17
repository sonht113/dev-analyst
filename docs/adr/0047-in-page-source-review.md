# ADR 0047 — Duyệt thay đổi ngay trong trang

Ngày 17/12/2026. Cập nhật cách trình bày và xác nhận của [phương án A](0045-reviewed-source-edits.md). Giữ [model, effort và ngữ cảnh](0046-coding-model-effort-context.md), kiểm tra quyền, hash, giới hạn vùng ghi và CLI chỉ đọc.

## Tiến trình và hủy

Xem diff và Enter tạo một iframe trong dialog ở Shadow DOM của inspector. Form POST UTF-8 nhắm tới tên ngẫu nhiên của iframe. Khóa phiên chọn chỉ cho phép yêu cầu đề xuất. Không đặt khóa trong URL. Trong khi dialog còn ẩn, ô nhập hiển thị thời gian đã trôi qua và nút Dừng. Server báo chuẩn bị ngữ cảnh, xử lý qua CLI và kiểm tra kết quả qua các đoạn script có nonce trong phản hồi HTML. Thời gian xử lý gồm cả kiểm tra CLI và thử lại. CLI chưa cung cấp mốc tách suy luận và sinh code. Không hiển thị suy luận nội bộ.

Dừng, đóng inspector hoặc đổi mục tiêu trong lúc chờ sẽ tháo iframe. Khi kết nối đóng, server hủy tác vụ qua AbortSignal. Phần đã gửi tới nhà cung cấp không thể thu hồi. Hủy không ghi file. Lỗi hoặc hết hạn cần yêu cầu lại.

## Duyệt và ghi

Khi có kết quả, dialog mở ở cùng trang. Khung hiển thị diff theo dòng, đánh số hai phía, tô cú pháp bằng tokenizer dùng chung và escape nội dung trước khi tạo HTML. Giới hạn bảng tìm dãy con chung ở 262.144 ô. Với vùng lớn hơn, giữ các dòng trùng ở hai đầu và có thể đánh dấu thêm dòng đã thay thế ở giữa. Nút phóng to dùng kích thước viewport.

- Bridge chỉ nhận POST điều hướng iframe, kiểm tra Host, loopback và Origin. Phản hồi giới hạn `frame-ancestors` ở đúng origin ứng dụng đã kiểm tra, `form-action` ở chính bridge, script và style theo nonce. Không cấp quyền đọc chéo origin. Mã quyết định dùng một lần ở trong khung. Inspector chỉ nhận tên trạng thái từ đúng origin và cửa sổ khung. Không nhận lệnh ghi qua postMessage hay WebSocket.
- Vì trang có thể thay đổi cách hiển thị iframe, nút ghi mặc định bị khóa. Khung kiểm tra thao tác người dùng, focus và trạng thái hiển thị. Khi có [Intersection Observer v2](https://web.dev/articles/intersectionobserver-v2), khung đợi vùng nút hiển thị ổn định trước khi mở khóa. Nếu thiếu tính năng này, người dùng nhập mã ngắn trong khung. Server yêu cầu `Sec-Fetch-User: ?1` cho áp dụng và hoàn tác. Các biện pháp này giảm rủi ro clickjacking. Trang chủ vẫn có thể che nội dung hoặc giả giao diện. Chỉ bật sửa mã trên dự án phát triển tin cậy.
- Sau khi áp dụng, dialog trở thành thông báo nhỏ có nút hoàn tác. Bản hoàn tác gần nhất tồn tại tối đa 5 phút nếu giữ thông báo, còn trang hiện tại và nội dung file khớp. Full reload xóa khung. Việc thay đổi file ngoài inspector vẫn có thể khiến thao tác bị từ chối.

Luồng cần trình duyệt cho phép form và frame tới bridge loopback. Kiểm thử Chromium sử dụng CLI cục bộ mô phỏng. Chat trên diff và chế độ song song được để lại cho lần sau.
