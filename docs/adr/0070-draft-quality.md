# ADR 0070 — Kiểm tra bản nháp và sửa nhiều thuộc tính JSX

Ngày 21/12/2026. Chủ dự án cho phép [P2](../ai-coding-analysis.md#p2--chất-lượng-bản-sửa) và chọn cảnh báo khi phát hiện lỗi TypeScript mới, vẫn cho duyệt thủ công. Quyết định này mở rộng [ADR 0069](0069-visual-coding.md).

## Kiểm tra trong bộ nhớ

Sau khi kiểm tra cú pháp, worker phân tích file gốc và bản nháp dưới cùng cấu hình giới hạn, cùng tập nguồn và cách phân giải import. Chỉ thay nội dung file đích trong bộ nhớ. Dùng các cờ kiểm tra kiểu được hỗ trợ từ cấu hình, không chạy script dự án, không phát sinh file hay tải thêm package. Worker so sánh lỗi ngữ nghĩa trong file đích và các tập tên kèm cờ symbol. Chênh lệch của tập tên là gợi ý tĩnh, không chứng minh hành vi khi chạy.

Đối chiếu theo file, mã, thông báo nội bộ và vị trí bắt đầu đã dịch theo thay đổi. Với một vùng, giữ phần đầu, cuối và dòng nguyên vẹn duy nhất ở giữa. Với nhiều thuộc tính, dùng biên từng thay đổi để xác định chính xác đoạn giữ nguyên. Lỗi trong đoạn viết lại không có điểm đối chiếu có thể được tính là mới. Giới hạn mỗi lần quét ở 1.024 diagnostic. Lỗi cú pháp, sai quyền hoặc sai phiên bản vẫn chặn ghi. Server kiểm tra lại các hash, phụ thuộc còn thiếu và đường dẫn đã phân giải của lần phân tích trước khi chấp nhận kết quả và khi duyệt.

Báo cáo chỉ bao phủ file đích với các import cục bộ đã tải theo chính sách. Thư viện chuẩn, kiểu từ package và file phụ thuộc ngược nằm ngoài phạm vi này. Thiếu nguồn hoặc cấu hình có thể làm phát sinh cảnh báo. Khi quá tải, hết thời gian hoặc worker thất bại, hiển thị trạng thái chưa kiểm tra được. Không tự sửa hay khóa duyệt vì các cảnh báo này.

## Dữ liệu và vòng duyệt

Mỗi phiên bản giữ báo cáo riêng. Khung duyệt hiển thị tổng số lỗi trước và sau, số mới và đã hết, thời điểm, số file đã tải, chênh lệch symbol và tối đa 12 lỗi mới. Không đưa thông báo TypeScript thô ra khỏi worker vì có thể chứa source, giá trị hoặc đường dẫn. Trong luồng AI cho phép chỉnh tiếp, chỉ lỗi thuộc vùng nháp mới chọn được. Khi developer gửi yêu cầu, server đối chiếu tối đa bốn chỉ số khác nhau với phiên bản hiện tại và tính phí ngân sách đầu vào cho mã và vị trí tương đối. Mỗi bản mới hoặc được khôi phục đều bắt đầu với lựa chọn trống.

Structured Edit nhận một tới bốn thuộc tính chuỗi tĩnh do server xác định trong cùng file và revision. Mỗi thuộc tính bổ sung cần được chọn riêng. Chỉ chấp nhận đúng một giá trị thuần cho mỗi ID đã cấp, khớp nguyên văn thuộc tính gốc. Server mã hóa giá trị cho JSX, kiểm tra các vùng rời nhau và cú pháp toàn file. Các đoạn giữ nguyên ở giữa không tự trở thành ngữ cảnh gửi AI. Một lần duyệt ghi cả nhóm, một lần hoàn tác khôi phục cả nhóm. Sửa cục bộ vẫn giới hạn ở một literal. Cả hai luồng đều cần đề xuất mới để đổi yêu cầu.

## Chế độ coding

[Thử nghiệm với CLI giả lập](../testing.md#reviewed-source-edits) so sánh chi phí gọi và kích thước đầu vào. Giữ nguyên bộ chọn model, effort và ngữ cảnh hiện tại cho đến khi có bằng chứng về lợi ích trên tác vụ thực tế.
