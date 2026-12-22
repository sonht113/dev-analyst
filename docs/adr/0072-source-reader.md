# ADR 0072 — Khung đọc mã trong Inspector

Ngày 22/12/2026. Áp dụng cho đợt 0–2 của [mini IDE](../source-mini-ide-plan.md).

## Bối cảnh

Danh sách đường gọi theo nơi dùng JSX và phát hiện AST theo file có phạm vi khác nhau. Khi đặt nối tiếp, người đọc phải cuộn qua cả đường gọi để xem đoạn JSX đã có trong bộ nhớ.

## Quyết định

- Dùng một khung chỉ đọc cho hai nguồn bằng chứng trong bố cục IDE. Giữ nguyên phạm vi, tọa độ và các cảnh báo theo [ADR 0055](0055-selected-action-evidence.md). Tách lựa chọn trong khung khỏi phần tử được kiểm tra và đích sửa.
- Tạo danh sách từ phiên phân tích hiện tại. Giữ chỉ số bước gốc qua việc nhóm các dòng. Với lời gọi trung gian, dùng bước có chứa lời gọi đó, chỉ hiện khối chứa đúng file và tọa độ. Giữ thứ tự khối gốc để yêu cầu mở rộng.
- Dùng chung client với Nghiệp vụ và quyền xem đoạn theo [ADR 0063](0063-flow-source-preview.md). Khi chuyển tab hoặc đổi lựa chọn, loại bỏ kết quả đến muộn. Không cấp quyền đọc theo đường dẫn hoặc tải toàn file. Chỉ lưu tỷ lệ thanh chia trong sessionStorage.

## Hệ quả

Đã biết tọa độ vẫn có thể thiếu đoạn mã phù hợp. Khi đó giữ vị trí và thao tác mở editor có kiểm soát. Liên kết tới khai báo, lịch sử và tìm kiếm thuộc đợt sau. Xem [hướng dẫn](../inspector-ui.md#mã-nguồn) và [kiểm thử](../testing.md#ide-source-reader).
