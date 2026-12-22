# ADR 0071 — Dịch theo yêu cầu khi mở Quick Edit

Ngày 22/12/2026. Bổ sung [ADR 0068](0068-coding-priority-and-budget.md).

## Lý do

Khi mở thẳng Quick Edit từ popup gọn, yêu cầu dịch nhãn có thể bắt đầu trước khi developer gửi yêu cầu sửa. Với một lượt chạy đồng thời, Coding phải đợi yêu cầu dịch đang chạy. Ưu tiên trong hàng đợi chỉ thay đổi thứ tự các yêu cầu chưa chạy.

## Quyết định

- Giữ cờ `deferExplanation` trên yêu cầu mở trực tiếp Quick Edit. Cờ này trì hoãn độc lập việc giải thích và việc gọi AI dịch nhãn. Server vẫn xác thực nguồn, tra glossary và cache phần tử. Trình duyệt vẫn dùng bản dịch màn hình phù hợp.
- Khi có nhãn khớp source nhưng chưa có bản dịch, server báo `TRANSLATION_DEFERRED`. Nút **Dịch với AI** gửi `inspector.translate` chỉ gồm mã phiên chọn và route. Server đối chiếu client, phiên, route và mapping, tiêu thụ quyền gọi một lần rồi kiểm tra lại source, cache và quyền AI. Không dùng nội dung DOM làm đầu vào.
- Hai thao tác có thể thực hiện độc lập. Đổi ngôn ngữ trong Quick Edit không tự yêu cầu dịch nhãn bằng AI. Phiên cũ mất hiệu lực khi đổi lựa chọn, hủy hoặc khi source thay đổi.
- Giữ nguyên Alt + Click, dịch màn hình theo `ai.autoTranslate`, dịch văn bản runtime theo quyền riêng và giới hạn đồng thời. Yêu cầu do người dùng chủ động gửi hoặc tác vụ màn hình đã chạy vẫn có thể chiếm lượt.

## Kiểm chứng

Xem [kiểm thử Quick Edit](../testing.md#reviewed-source-edits). Khi đo thời gian, theo dõi từ trước lúc mở popup để không bỏ sót yêu cầu đã bắt đầu trước khi nhấn Enter.
