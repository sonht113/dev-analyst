# 0074 · Đọc toàn file trong mini IDE

Chấp nhận cho đợt 4. Bổ sung [ADR 0063](0063-flow-source-preview.md) và [ADR 0073](0073-source-navigation.md).

## Ranh giới tin cậy

Ứng dụng, thư viện và tiện ích có quyền chạy JavaScript trong trang có thể quan sát bridge hoặc nội dung Inspector, thậm chí giả lập giao thức. Shadow DOM, token của bridge và kiểm tra thao tác thật trong UI không cách ly chúng. Một đoạn an toàn không chứng minh phần còn lại của file cũng an toàn. Chỉ bật cho trang tin cậy và từng file đã được chủ dự án duyệt để lộ **toàn bộ** cho trang, kể cả comment và mã bị bundler bỏ đi. Bộ lọc bí mật chỉ nhận biết các mẫu đã biết. Khi không thể chấp nhận rủi ro này, dùng **Mở trong editor**.

## Quyết định

- Quyền riêng `source.fullFile` mặc định tắt, tối đa 64 tên tương đối chính xác trong workspace, giao với chính sách source hiện có. Chỉ nhận JSX/TSX có ánh xạ client hiện hành, đủ thông tin kiểm tra và cùng hash. Từ chối module server, vùng riêng tư, dấu hiệu bí mật, nội dung không kiểm tra được hoặc quá ngân sách. Không mở quyền AI hay sửa mã.
- Chỉ nút **Xem toàn file** tại vị trí được xác minh mới khởi động yêu cầu. Node tra ordinal trong snapshot của client, đối chiếu route, selection mở rộng và revision. Mỗi view giữ tối đa một vé ngẫu nhiên, dùng một lần trong 10 giây. Không nhận đường dẫn hay dải byte. Đọc lại qua workspace access, kiểm tra cả file và toàn bộ ngân sách trước phần mã đầu tiên.
- Tối đa 256 KiB, 256 phần theo thứ tự, mỗi phần tối đa 4096 đơn vị UTF-16 và nằm trong ngân sách frame. Chỉ hiện sau khi ghép đủ và kiểm tra SHA-256. Khi đổi đích, ngắt kết nối hoặc nguồn hết hiệu lực, bỏ lượt đọc. Nội dung chỉ tồn tại tạm khi xem, không ghi vào lịch sử, bộ nhớ bền, log hay yêu cầu AI.
- Xóa tên khỏi cấu hình hoặc đặt `fullFile: []`, khởi động lại dev server và tải lại trang. Thu hồi chặn lượt đọc tiếp theo, không thể thu hồi dữ liệu trang đã nhận.
