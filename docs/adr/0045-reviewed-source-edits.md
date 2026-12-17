# ADR 0045 — Sửa mã nguồn có duyệt trong DevAnalyst

Ngày 17/12/2026. Chủ dự án chọn phương án A cho lần triển khai này. B và C là đề xuất để xem xét sau.

[ADR 0046](0046-coding-model-effort-context.md) cập nhật cách chọn model, effort, ngữ cảnh đọc và ghim nhà cung cấp cho phương án A.

[ADR 0047](0047-in-page-source-review.md) thay thế cách mở tab riêng bên dưới bằng popup có khung duyệt độc lập trong cùng trang.

## A — Xem diff rồi mới ghi file

Trong **Mã nguồn**, người dùng nhập yêu cầu cho JSX đã chọn hoặc chuyển ô nhập tới một vị trí trong bằng chứng và chuỗi gọi hàm. Một lượt sửa áp dụng cho một vùng liên tục trong một file JS, JSX, TS hoặc TSX hiện có. Ví dụ, người dùng có thể đổi nhãn nút, sửa biểu thức khóa nút hoặc chỉnh nội dung một hàm xử lý. Chọn đúng phạm vi chứa đoạn cần sửa. Với nhãn lấy qua hàm dịch, thay đổi key dùng chung có thể ảnh hưởng nhiều màn hình.

### Ranh giới quyền

- Cần cả `ai.enabled`, `ai.editSource`, `ai.permittedPaths` và quyền đọc theo `source`. Sau khi phân tích phần tử, Node giữ bảng vị trí và hash theo phiên. Trình duyệt chỉ định mục qua ID. Đổi phần tử, route, nguồn hoặc ngắt kết nối sẽ hủy phiên.
- Khi nhấn **Xem diff**, Node kiểm tra nguồn, quyền và dấu hiệu dữ liệu nhạy cảm. CLI theo [ADR 0043](0043-cli-provider-routing.md) nhận yêu cầu cùng đúng đoạn mã đã chọn. Cơ chế chuyển nhà cung cấp áp dụng cho cả hai trường. CLI chạy với quyền chỉ đọc và trả về nội dung thay thế theo schema. Node xác định vị trí, kiểm tra giới hạn, ký tự điều khiển và cú pháp của file sau thay đổi. Kiểm tra kiểu và hành vi cần chạy riêng.
- Script của ứng dụng có thể tương tác với popup trên cùng trang. Vì vậy màn hình duyệt nằm ở origin riêng của bridge loopback. Trình duyệt gửi POST bằng form, không đưa khóa vào URL. Trang duyệt cấm script và nhúng frame. Chỉ trang này nhận mã quyết định một lần gắn với đề xuất do Node giữ. **Áp dụng**, **Từ chối** và **Hoàn tác** yêu cầu POST từ chính origin duyệt. WebSocket chỉ cấp quyền yêu cầu đề xuất.
- Mỗi phiên có tối đa 8 yêu cầu, từng lượt một. Giới hạn 500 ký tự cho chỉ dẫn, 8.192 đơn vị UTF-16 cho mỗi đoạn, cùng ngân sách của nhà cung cấp. Server giữ tối đa 32 đề xuất hoặc bản hoàn tác đang chờ trong RAM, mỗi bản tối đa 5 phút. Đóng tab đang chờ AI sẽ hủy yêu cầu. Có thể chọn lại vị trí và gửi chỉ dẫn mới.
- Khi duyệt, Node đọc lại file qua chính sách workspace, kiểm tra đường dẫn chuẩn, inode, liên kết, nội dung và phiên. Node tuần tự hóa thao tác trên cùng đường dẫn trong tiến trình, ghi file tạm cùng thư mục rồi đổi tên. Các thay đổi có sẵn ngoài vùng chọn được giữ nguyên. Vẫn có khoảng đua rất ngắn với tiến trình ngoài giữa lần kiểm tra cuối và đổi tên. Hoàn tác yêu cầu nội dung hiện tại khớp toàn bộ kết quả đã ghi. Giữ tab duyệt để dùng nút hoàn tác sau HMR.

## B — Ghi ngay, xem lại và hoàn tác sau

Đề xuất cho lần sau là thêm lựa chọn rõ ràng theo phiên, có thể thu hồi, giới hạn theo từng thư mục và loại thay đổi. Điểm khó là xác nhận ý định ghi ở kênh độc lập với script ứng dụng trước khi cấp quyền tự động. Chỉ dẫn gửi từ trang cần được ràng buộc với một thao tác người dùng đáng tin cậy. Cần quyết định cách xử lý thay đổi trên component hoặc key dùng chung.

Tái sử dụng kiểm tra phiên, hash, chính sách file và thay thế nguyên tử của A. Ghi thành công thì hiển thị diff, file đã sửa và **Hoàn tác** ngay sau HMR. Cần thử save chồng từ editor, mất kết nối, tải lại trang, khôi phục lỗi và thu hồi quyền giữa tác vụ. Khi vượt phạm vi đã cấp, chuyển về luồng duyệt A.

## C — Agent xử lý tác vụ nhiều file

Bắt đầu từ phần tử và đồ thị mã nguồn đã xác minh. Lập kế hoạch, liệt kê file bị ảnh hưởng, quyền cần thiết và lệnh kiểm tra. Tách môi trường làm việc tạm khỏi workspace đang mở, lấy mốc từ nội dung hiện tại kể cả phần chưa commit. Xác định giới hạn file, vòng lặp, thời gian và chi phí. Chạy lệnh qua danh sách cho phép trong môi trường cô lập với quyền mạng, biến môi trường và đường dẫn được kiểm soát.

Agent sửa, chạy kiểm tra và lặp trong ngân sách. Cho phép dừng, xem diff từng file và kết quả lệnh. Trước khi đưa thay đổi về workspace, kiểm tra lại toàn bộ mốc và giải quyết xung đột. Cần thiết kế khôi phục khi mới ghi một phần, kiểm thử dừng giữa chừng, chặn truy cập ngoài phạm vi và xác minh hoạt động trên cả hai tích hợp. Quyền ghi và thực thi của agent cần quyết định riêng.
