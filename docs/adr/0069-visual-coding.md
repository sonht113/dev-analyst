# ADR 0069 — Visual Coding và quyền sửa literal

Ngày 21/12/2026. Chủ dự án cho phép [P1](../ai-coding-analysis.md#p1--visual-coding) và yêu cầu quyền sửa cục bộ riêng, mặc định tắt. Bổ sung [ADR 0053](0053-edit-targets.md) và [ADR 0068](0068-coding-priority-and-budget.md).

## Phạm vi và quyền

| Quyền                           | Vùng được chọn                                                               | Dữ liệu gửi provider                                                          |
| ------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Không bật quyền sửa nào         | Không có phiên sửa                                                           | Không có yêu cầu sửa                                                          |
| `source.editLiterals: true`     | Một literal do AST xác định, trong phạm vi `source.include` sau khi loại trừ | Không gọi provider để sửa                                                     |
| `ai.enabled` và `ai.editSource` | Một vùng trong phạm vi source giao với `ai.permittedPaths`                   | Yêu cầu và các đoạn đã chọn. Thử nghiệm thuộc tính gửi thêm ID phiên của vùng |

Hai quyền độc lập. Nếu bật cả hai, một vùng chỉ được phép sửa cục bộ không trở thành vùng gửi AI. Các tính năng khác như dịch vẫn tuân theo cấu hình riêng. Inspector không đọc giá trị ô nhập trong ứng dụng. Giá trị mới do developer nhập nằm trong ô riêng, không tự chuyển thành yêu cầu AI.

## Chọn phạm vi

Worker tìm đích từ JSX đã ánh xạ và vị trí cha. Server giữ ID cùng revision trong phiên. Một số từ khóa tiếng Việt, Anh và Nhật giúp gợi ý đích và ngữ cảnh. Người dùng bấm để chấp nhận và có thể bỏ tham khảo. Khi có nhiều ứng viên hoặc không xác định được ý định, Inspector yêu cầu chọn đích. Với phạm vi dùng chung, tối đa bốn vị trí gọi JSX đã kiểm tra trong phần tử cha được hiển thị riêng cùng thời gian tra cứu. Danh sách này không tự thêm mã vào prompt. Bằng chứng tĩnh không đảm bảo việc thực thi hay bao quát mọi nơi dùng.

## Dựng và duyệt bản sửa

- Một nút chữ có nội dung trên một dòng hoặc thuộc tính chuỗi có dấu nháy được phép có thể nhận giá trị mới tối đa 500 ký tự. Giữ nguyên dấu nháy, khoảng trắng định dạng và xuống dòng. Mã hóa ký tự đặc biệt thành thực thể JSX. Loại trừ nhánh riêng tư, expression, spread, thuộc tính trùng hoặc lời gọi lặp phát hiện được. Với định nghĩa dùng chung đã biết, cần chọn riêng nơi gọi đủ điều kiện.
- Server kiểm tra lại quyền, hash, biên AST, toàn bộ cú pháp và phiên. Giá trị cục bộ không có model hay tham khảo. Structured Edit chỉ nhận một phần tử trong `changes`, đối chiếu `targetId` và `expected` với nguyên văn thuộc tính. Chỉ dùng `replacement` như giá trị thuần. Hai chế độ này không mở chỉnh tiếp. Muốn dùng cách khác phải tạo đề xuất mới.
- Giữ bước duyệt ở origin riêng, khóa một lần, thời hạn năm phút, so sánh file và tham chiếu trước khi ghi, hoàn tác có kiểm tra. Mỗi lần đề xuất trừ một lượt xử lý cục bộ. Chỉ lần khởi chạy suy luận mới trừ lượt AI.

## Khởi động CLI

Trên Windows, mỗi instance Claude giữ một kết quả kiểm tra phiên bản và cờ thành công tối đa 60 giây. Kiểm tra lại đường dẫn và định danh executable, đăng nhập và luồng phản hồi từng lần. Chẩn đoán luôn kiểm tra mới. Lỗi tác vụ xóa mục đã lưu. Giữ nguyên đường chạy Codex và các nền tảng chưa đo. Xem [phép thử có kiểm soát](../ai-coding-analysis.md#p1--visual-coding).
