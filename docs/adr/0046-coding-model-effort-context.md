# ADR 0046 — Model, effort và ngữ cảnh cho Sửa với AI

Ngày 17/12/2026. Quyết định này cập nhật luồng A của [ADR 0045](0045-reviewed-source-edits.md).

## Cấu hình cho từng yêu cầu

Người dùng chọn nhà cung cấp, model, effort và phạm vi đọc ngay trong ô sửa. Inspector lưu bốn lựa chọn theo origin và mã băm của workspace. Khi tải lại, từng lựa chọn phải còn hợp lệ với cấu hình dự án. Chỉ dẫn, mã nguồn và danh sách đoạn được đánh dấu chỉ tồn tại trong phiên. Mặc định dùng nhà cung cấp ưu tiên, model coding của dự án, Medium và Đoạn đang chọn.

Server tạo danh sách từ các nhà cung cấp được cấp phép, model trong cấu hình và một số model định sẵn. Kiểm tra lại tổ hợp trên server và tại adapter trước khi gọi CLI. Các mức trong menu là giới hạn mà DevAnalyst cho phép yêu cầu. Quyền dùng model và chính sách tài khoản do nhà cung cấp quyết định. Tham khảo [Claude Code model configuration](https://code.claude.com/docs/en/model-config) và [OpenAI reasoning effort](https://developers.openai.com/api/docs/guides/reasoning).

Mỗi lần bấm **Xem diff** ghim đúng nhà cung cấp và model hiển thị. Yêu cầu dùng chung hàng đợi, hạn thời gian và bộ kiểm tra CLI của [ADR 0043](0043-cli-provider-routing.md). Nếu hết quota, người dùng tự chọn lại. Chọn model coding có hiệu lực riêng cho ô sửa. Các lane dịch, giải thích và QA tiếp tục dùng cấu hình của chúng.

## Cách xác định phạm vi

- **Đoạn đang chọn** dùng đúng vùng đích đã xác minh.
- **Component** thêm vùng khai báo component chứa phần tử do bộ ánh xạ JSX xác định.
- **Mã liên quan** lấy các vị trí có bằng chứng trong phân tích phần tử, gồm JSX, đích của handler và lời gọi hàm, khai báo dữ liệu, điều kiện và chuỗi gọi. Node gộp các vùng lồng nhau và bỏ vị trí trùng. Kết quả phụ thuộc đồ thị tĩnh và giới hạn phân tích.

Khi mở mục mã nguồn hoặc đổi phạm vi, inspector yêu cầu xem trước qua WebSocket đã xác thực. Trình duyệt gửi ID phiên chọn, ID vị trí và chế độ. Node ánh xạ ID sang các vùng đã biết, kiểm tra quyền, hash và nội dung nhạy cảm. Mỗi lần xét tối đa 24 vùng bổ sung, trả về tối đa 12 đoạn tham khảo và vùng đích trong 8 file, giới hạn 11.500 byte mã đã mã hóa JSON và kích thước frame. Các đoạn riêng tư, vượt giới hạn hoặc ngoài quyền bị loại. Nếu không còn ngữ cảnh phù hợp, người dùng có thể chuyển về Đoạn đang chọn.

Khi gửi, trình duyệt chỉ thêm chỉ số các đoạn được chọn và tùy chọn coding vào form UTF-8. Node dựng lại các vùng theo phiên, kiểm tra lại từng đoạn, gửi chỉ dẫn, vùng đích và mã tham khảo cho CLI. AI trả về nội dung thay thế vùng đích. Trước khi áp dụng, Node kiểm tra lại cả hash các file tham khảo. Thay đổi vẫn giới hạn ở một vùng, cần duyệt trên origin riêng và có thể hoàn tác theo ADR 0045.
