# ADR 0073 — Điều hướng từ token tới khai báo

Áp dụng trong workspace ngày 22/12/2026 cho [đợt 3](../source-mini-ide-plan.md). Bổ sung [ADR 0072](0072-source-reader.md).

## Bối cảnh

Đường gọi ghi vị trí của các bước. Nó thiếu phạm vi token tại nơi sử dụng. Hai định danh cùng chữ có thể thuộc hai phạm vi khác nhau. Đoán đích từ tên hoặc từ thứ tự DOM có thể mở sai mã.

## Quyết định

- Worker dùng symbol TypeScript trong chương trình đã phân tích, thuộc tính JSX và nơi truyền prop. Chỉ ghi tọa độ nguồn, loại quan hệ và khối đích giới hạn. Bỏ qua tên thuộc chuỗi, comment, vùng riêng tư, đích không xác định và file ngoài chương trình.
- Node giữ bảng chỉ số giới hạn theo client, snapshot và mục controls. Chỉ cấp liên kết trong vùng đang cung cấp. Client nhận tọa độ tương đối UTF-16, chỉ số và thông tin phân biệt các ứng viên. Khi có nhiều nơi gọi chưa phân biệt được, người đọc chọn rõ vị trí có bằng chứng. Không dùng sự giống nhau giữa hai kết quả phân tích để kết luận cùng nơi gọi.
- Yêu cầu tới khai báo dùng chung hàng đợi preview. Server tra chỉ số, đối chiếu phiên và xác thực lại nguồn, hash, alias, dependency trước khi trả đoạn qua [ADR 0063](0063-flow-source-preview.md). Không nhận tên symbol, đường dẫn hoặc khoảng đọc tùy ý. Không cấp quyền xem toàn file.
- Trình đọc giữ tối đa 30 vị trí trong bộ nhớ theo phiên, chỉ lưu tham chiếu và trạng thái trình bày. Tìm trong đoạn đang hiển thị diễn ra tại máy. Không gửi từ tìm kiếm, không mở editor và không gọi AI.

## Ngân sách và kiểm tra

Worker duyệt tối đa 50.000 node, sâu 96 cấp và giữ tối đa 4.096 liên kết trong mỗi lần phân tích. Mỗi snapshot có tối đa 512 chỉ số và mỗi đoạn có tối đa 32 liên kết trong giới hạn frame. Vị trí dòng và cột gửi kèm đoạn mã bắt đầu từ 0. Cột được tính bằng đơn vị UTF-16, sau khi trừ cột bắt đầu của đoạn ở dòng đầu. Phạm vi phải chứa trọn token.

Với `step.group = definition`, `item` là chỉ số mục đã giao và `index` là chỉ số trong bảng của phiên. Khối bị cắt có thể mở rộng bằng `expand = 0`. Với `step.group = effect`, trường `via` chọn đúng mắt xích trong đường gọi đã giao. Đường dẫn khai báo thực tế chỉ được trả khi mở thành công, trừ tọa độ các ứng viên cần người dùng phân biệt.

## Giới hạn

Không hỗ trợ tìm toàn repository, thực thi callback động hay điều hướng vào mã server-only. Thiếu bằng chứng thì giữ nguyên vị trí. Không suy ra hàm đã chạy từ liên kết tĩnh.
