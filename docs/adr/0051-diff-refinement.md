# ADR 0051 — So sánh và chỉnh tiếp đề xuất trong khung duyệt

Ngày 18/12/2026. Bổ sung cho [ADR 0047](0047-in-page-source-review.md). Giữ phạm vi một vùng của một file và [quyền đọc đã chọn](0046-coding-model-effort-context.md).

## Hai cách đọc một thay đổi

Server tính một danh sách dòng từ mã gốc và đề xuất hiện tại. Mỗi dòng có loại, nội dung và số dòng theo từng phía. Thuật toán giữ giới hạn 262.144 ô. Hai cách trình bày dùng chung kết quả tô màu và escape. Chế độ song song ghép các dòng xóa và thêm giữa hai dòng chung, dùng cùng hàng CSS Grid để hai phía cùng chiều cao. Khung đổi chế độ tại chỗ, lấy dòng trên cùng làm mốc. Khi chiều rộng dưới 760 CSS px, khung tạm hiển thị nội tuyến. Việc dựng cả hai bố cục tốn thêm bộ nhớ trong phạm vi đoạn mã đã giới hạn, đổi lại người dùng có thể chuyển ngay trong khung.

## Phiên bản và quyền ghi

- Form đầu tiên vẫn gửi đến bridge từ trang ứng dụng. Riêng khung duyệt dùng POST cùng origin tới `/__devanalyst/refine` với khóa của đề xuất. Bridge phân biệt fetch này với điều hướng iframe, kiểm tra Host, loopback, Origin và danh sách trường. CSP chỉ cho khung kết nối về chính origin duyệt. Trang chủ nhận các tên trạng thái qua postMessage.
- Node giữ khóa phiên chọn, mục tiêu, cấu hình và các chỉ số tham khảo. Phiên chọn giữ vị trí, hash và bộ đếm 8 lượt. Mỗi lần tinh chỉnh, CLI chỉ đọc nhận chỉ dẫn mới, vùng gốc, bản nháp gần nhất và các đoạn tham khảo đã chọn. Kiểm tra lại quyền, hash, dữ liệu nhạy cảm và ngân sách cho cả bản nháp. Lịch sử chỉ dẫn thành công chỉ hiển thị trong bộ nhớ của khung.
- Mỗi lượt có số thứ tự. Khi chờ AI và khi chuyển kết quả tới khung, máy chủ chặn áp dụng. Server giữ tạm một bản ứng viên. Sau khi khung nhận diff và xác nhận tiếp tục, server kiểm tra lại nguồn và phiên, thay bản nháp, tăng phiên bản và đổi khóa trong cùng lượt xử lý đồng bộ. Nhờ đó Dừng có thể bỏ cả kết quả đang chuyển tới trình duyệt. Hủy hoặc lỗi có thể thử lại giữ khóa cũ nếu nguồn còn khớp. Không gia hạn mốc 5 phút tính từ v1.
- Một POST chờ báo phiên hết hạn hoặc mất hiệu lực. Đóng khung ngắt kết nối chờ và thu hồi đề xuất. Khi nguồn thay đổi, watcher hủy phiên chọn. Việc đọc lại nội dung khi tinh chỉnh và ghi bảo vệ cả khoảng thời gian trước khi watcher báo thay đổi.
- Chỉ form quyết định từ origin duyệt mới có thể ghi. Mỗi lần nhận bản mới, nút ghi chờ hiển thị ổn định hoặc yêu cầu nhập lại mã. Từ chối hủy đề xuất. Áp dụng dùng khóa một lần và kiểm tra toàn bộ nguồn. Hoàn tác có khóa riêng, thời hạn riêng và yêu cầu file khớp toàn bộ kết quả đã ghi.

Các rủi ro từ trang ứng dụng không tin cậy và thao tác lưu đồng thời của tiến trình khác vẫn áp dụng theo [ADR 0045](0045-reviewed-source-edits.md) và ADR 0047. Đọc lại toàn bộ thay đổi và chạy kiểm tra kiểu cùng kiểm thử hành vi sau khi áp dụng.

## So sánh và dùng lại bản nháp

Trong thời hạn gốc, Node giữ tối đa tám bản nháp đã xác thực cho mỗi phiên duyệt. Khung dùng số phiên bản để chọn mốc so sánh với bản đang duyệt. Khi mốc là bản nháp, giao diện và server đều chặn áp dụng và gửi yêu cầu AI. Chọn mã gốc để xem lại toàn bộ thay đổi trước khi duyệt.

Dùng lại một bản nháp đã so sánh đi qua bước xem trước, kiểm tra lại nguồn và xác nhận nhận diff. Server đổi khóa duyệt, giữ số hiệu bản được chọn và cấp số mới tăng dần cho lần chỉnh tiếp. Đồng hồ và số lượt dùng chung cho cả phiên. Hết lượt AI vẫn có thể so sánh, dùng lại và duyệt trong thời gian còn lại.
