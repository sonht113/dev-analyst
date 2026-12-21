# ADR 0062 — Chọn model theo tác vụ trong inspector

Ngày 20/12/2026. Cập nhật [ADR 0032](0032-model-per-task.md) và [ADR 0046](0046-coding-model-effort-context.md) cho bản workspace sau beta.10.

## Quyết định

Mỗi CLI được cấp phép có lựa chọn riêng cho dịch, phân tích nền, phân tích chuyên sâu, chat, soạn test case và sửa mã. [Cấu hình model](../configuration.md#models-by-task) quy định mặc định và cách dùng các trường cấu hình cũ. Khi chuyển CLI dự phòng, router chọn lại model cho cùng tác vụ trên CLI đích. Yêu cầu sửa vẫn ghim nhà cung cấp, model và effort đã chọn trong ô sửa.

Dev server tạo danh sách từ cấu hình đã xác thực và các model định sẵn. Trình duyệt gửi chỉ số của lựa chọn cùng phiên bản cài đặt qua sự kiện `ai.select`. Router kiểm tra cả nhóm trước khi áp dụng, từ chối nhà cung cấp ngoài quyền, lựa chọn sai và phiên bản cũ. Thay đổi không cấp thêm quyền đọc, sửa, dịch hay chạy AI nền.

Vì các tab dùng chung hàng đợi và kết quả, dev server giữ lựa chọn trong bộ nhớ và gửi phiên bản mới cho mọi tab qua `ai.status`. Tải lại trang vẫn giữ lựa chọn. Sau khi khởi động lại, server đọc lại cấu hình dự án. Inspector không ghi vào file cấu hình. Tác vụ đang chạy với model cũ có thể bị hủy. Phiên duyệt sửa đang mở tiếp tục dùng lựa chọn ban đầu.

## Kiểm tra

Test router kiểm tra model theo tác vụ, từ chối lựa chọn không hợp lệ và kiểm tra tham số CLI giả lập. Test Chromium kiểm tra hai tab, thay đổi Chat và Sửa mã nguồn, lệnh chat và khôi phục mặc định dự án. Menu không xác nhận quyền dùng model, chi phí hay chất lượng câu trả lời.
