# ADR 0068 — Ưu tiên yêu cầu sửa và giới hạn chỉnh tiếp

Ngày 21/12/2026. Thực hiện [P0](../ai-coding-analysis.md#13-lộ-trình-đề-xuất) theo yêu cầu chủ dự án. Bổ sung [ADR 0051](0051-diff-refinement.md) và [ADR 0066](0066-task-provider-routing.md).

## Quyết định

- Vào thẳng **Sửa với AI** từ popup gọn vẫn chạy phân tích tĩnh và chuẩn bị vùng sửa. Trong phiên sửa hợp lệ, server giữ lại bước giải thích cho đến khi người dùng mở mục giải thích hoặc bấm **Giải thích với AI**. Khôi phục trạng thái mở của mục này không tự gửi yêu cầu. Sự kiện `inspector.explain` chỉ mang mã phiên chọn và route. Server đối chiếu client, route, mapping và phiên trước khi dùng lại luồng kiểm tra nguồn và cache hiện có. Mỗi phiên chỉ kích hoạt bước chờ này một lần.
- Router ưu tiên sửa và chỉnh tiếp, sau đó đến Chat và QA chủ động, Explain và kiểm tra CLI, dịch, cuối cùng là phân tích nền. Khi bị một yêu cầu đến sau vượt qua, tác vụ tăng một bậc ưu tiên. Các tác vụ cùng bậc giữ thứ tự đến. Giữ nguyên giới hạn hàng đợi, concurrency và thời hạn tính từ lúc vào router. Tác vụ đang chạy không bị ngắt để nhường chỗ.
- Mỗi lần chọn cho phép tối đa 16 lần xử lý yêu cầu sửa ở server và 8 lần khởi chạy tiến trình suy luận để sửa. Giới hạn cục bộ gấp đôi để chừa chỗ cho lỗi trước khi gửi và vẫn chặn vòng lặp tốn tài nguyên. Một lần gửi có thể tốn nhiều lượt suy luận nếu adapter thử lại. Kiểm tra phiên bản, cờ và đăng nhập không trừ lượt suy luận. Hủy sau khi đã khởi chạy vẫn tính lượt. Số lần khởi chạy không cho biết nhà cung cấp đã tính phí hay chưa.
- Provider tính giới hạn byte cho prompt JSON từ giới hạn context, ngân sách đầu vào, phần dành cho đầu ra, system prompt và schema. Preview chỉ chuyển số byte khả dụng cùng các đoạn đã được phép xem. Trước v1, trình duyệt ước lượng với bản nháp bằng đoạn gốc và cùng chỉ dẫn. Khung duyệt dùng số byte còn lại sau khi tính bản nháp thực tế, kể cả khi khôi phục phiên bản. Server vẫn kiểm tra lại mọi yêu cầu. Không tự bớt tham khảo hay đổi đích.
- Khung duyệt nhận tên giai đoạn từ server. Khi chỉnh tiếp, phản hồi cùng origin có thể dùng NDJSON để gửi tiến trình trước kết quả cuối. Khung duyệt giữ số đo trong phiên. Trang ứng dụng chỉ nhận các tên trạng thái có sẵn trong giao thức. Không đưa nội dung hay thời gian từng yêu cầu vào log hoặc cache.

## Giới hạn

Số byte sau mã hóa JSON là ước lượng bảo thủ. Token và chi phí thật phụ thuộc model. Thời gian chờ provider bao gồm hoạt động của tiến trình CLI. Thời gian hiển thị đo qua hai khung hình của trình duyệt và có thể tăng khi tab bị ẩn. Thời hạn duyệt 5 phút từ v1, khóa xác nhận dùng một lần, quyền chỉ đọc của CLI và kiểm tra trước khi ghi hoặc hoàn tác vẫn giữ nguyên.
