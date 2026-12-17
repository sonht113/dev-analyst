# Phương án D · P2 cho Codex trên Windows

**Trạng thái ngày 17/12/2026** · Đề xuất, chưa triển khai. Giữ P0 và P1 làm mặc định cho beta.8.

## Mục tiêu

Giảm thời gian chờ khi người dùng liên tục dịch, phân tích và đặt câu hỏi trong Inspector. Đo riêng chi phí tạo tiến trình Codex và chi phí khởi chạy sandbox để quyết định phần nào đáng thay đổi.

Hiện tại, TypeScript điều phối yêu cầu. Launcher C# tạo sandbox Windows cho từng tiến trình, còn `codex exec` xử lý từng yêu cầu độc lập. [P0](adr/0049-codex-direct-launch.md) đã bỏ bước sao chép executable và dùng lại launcher đã biên dịch trong RAM. [P1](adr/0050-codex-diagnostics.md) bổ sung kiểm tra phiên bản và chẩn đoán từng bước.

Trong [phép đo trên Windows với máy chủ cục bộ](progress.md), trung vị 7 lượt sau khởi động giảm từ 2.428 ms xuống 1.209 ms. Thời gian này gồm xử lý CLI cục bộ và không bao gồm độ trễ của model từ xa. Chưa có số đo cho P2.

## Thử nghiệm 1 · Duy trì Codex app-server

Ưu tiên thử nghiệm này trước vì mỗi lượt hiện vẫn phải khởi chạy Codex. Giữ launcher C# và thay đổi cách giao tiếp với CLI trong nguyên mẫu.

- Dùng [giao thức Codex app-server](https://developers.openai.com/codex/app-server/) qua JSON-RPC trên stdio. Không mở cổng mạng cho app-server.
- Chỉ khởi chạy khi có yêu cầu AI được phép. Giới hạn vòng đời tiến trình theo dev server, workspace và phiên đăng nhập. Dừng khi đóng server, đổi tài khoản hoặc thay đổi chính sách.
- Tạo luồng hội thoại tạm riêng cho từng yêu cầu. Ghép phản hồi đúng với yêu cầu và bỏ sự kiện đến muộn sau khi hủy. Kiểm tra chéo hai tab, hai dự án và hai tài khoản giả lập.
- Kiểm tra timeout, hủy, crash và khởi động lại. Nếu chưa biết yêu cầu đã được xử lý hay chưa, báo lỗi và tránh tự gửi lại gây tốn quota hai lần.

Điểm cần chứng minh là tiến trình dùng lâu dài vẫn cô lập được dữ liệu, quyền truy cập và thông tin đăng nhập giữa các lượt. Nếu không chứng minh được, giữ `codex exec` cho từng yêu cầu.

## Thử nghiệm 2 · Launcher Rust biên dịch sẵn

Chỉ ưu tiên bước này nếu đo được chi phí đáng kể từ launcher C# hoặc có bằng chứng việc phụ thuộc trình biên dịch .NET Framework gây khó khăn khi cài đặt.

- Giữ nguyên TypeScript và `codex exec` khi so sánh hai launcher để tách riêng tác động của Rust.
- Thử binary Windows x64 biên dịch sẵn. Đánh giá kích thước gói, khả năng xác minh nguồn gốc và tính toàn vẹn, cập nhật và hoàn tác phiên bản.
- Chạy lại các kiểm thử bảo vệ executable, token hạn chế quyền, mức toàn vẹn thấp, chặn tiến trình con, Job Object và dọn tệp đăng nhập khi hủy theo [ADR 0048](adr/0048-windows-codex.md).

## Cách đo và quyết định

1. Dùng cùng máy, cùng bản CLI, cùng dữ liệu giả và cùng máy chủ loopback. Bắt đầu từ [bài kiểm tra tương thích Windows](testing.md#native-windows-codex-compatibility). Chạy lại cấu hình P0/P1 trong cùng đợt đo.
2. Đo riêng lượt đầu, các lượt liên tiếp và các yêu cầu đồng thời. Ghi số mẫu, trung vị, p95, bộ nhớ khi rảnh, số tiến trình, thời gian hủy và tỷ lệ lỗi. Kiểm tra tệp tạm và tiến trình còn sót sau khi dừng.
3. Xác nhận AI vẫn cần sự đồng ý, chỉ nhận dữ liệu được phép, không chạy công cụ hay ghi vào dự án. Kiểm tra dữ liệu không bị dùng lại giữa các yêu cầu, kể cả sau lỗi hoặc đổi tài khoản.
4. Chỉ đề xuất thay mặc định khi có lợi ích đo được, giữ đủ các kiểm soát của P0/P1 và có cách quay lại launcher C# với `codex exec`. Ghi kết quả và quyết định trong ADR riêng trước khi tích hợp.
