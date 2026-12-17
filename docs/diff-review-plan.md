# Kế hoạch chat trên diff và so sánh Side by side

**Trạng thái ngày 17/12/2026** · Đề xuất cho đợt tiếp theo, chưa triển khai.

Người dùng cần đọc được thay đổi dài, yêu cầu AI chỉnh tiếp và duyệt đúng phiên bản cuối ngay trong popup. Giữ phạm vi một vùng trong một file của [phương án A](adr/0045-reviewed-source-edits.md), các lựa chọn [Model, Effort và Context](adr/0046-coding-model-effort-context.md) và [khung duyệt riêng](adr/0047-in-page-source-review.md).

## Hành trình mẫu

1. Chọn nút có nhãn `保存`, nhập “Đổi nhãn thành Xác nhận” và nhấn **Xem diff**.
2. Chuyển từ **Inline** sang **Side by side**. Bên trái là mã gốc, bên phải là đề xuất v1. File trên đĩa vẫn chứa `保存`.
3. Gửi tiếp “Giữ nhãn Xác nhận và thêm điều kiện khóa nút khi đang gửi”. Popup hiển thị tiến trình rồi thay v1 bằng v2. Hai cột so sánh mã gốc với v2 để người dùng thấy cả hai thay đổi.
4. **Áp dụng** ghi v2 một lần. **Hoàn tác** khôi phục mã gốc có nhãn `保存`. Nếu chọn **Từ chối**, file giữ nguyên.

## Đợt 1 · Side by side

Triển khai phần hiển thị trước để kiểm chứng cách đọc diff độc lập với AI.

- [ ] Tách phần tính diff trong `packages/server/src/review-diff.ts` khỏi phần tạo HTML. Mỗi dòng mang loại thay đổi, nội dung và số dòng gốc hoặc mới. Dùng chung dữ liệu cho cả hai chế độ, giữ giới hạn so sánh hiện tại và escape mọi đoạn code.
- [ ] Trong `review-ui.ts`, thêm bộ chọn **Inline / Side by side** cạnh nút toàn màn hình. Mặc định Inline. Chuyển chế độ ngay trong khung, giữ phiên bản, vị trí đọc, nội dung chat đang nhập và trạng thái phóng to. Không gọi AI hoặc phát hành khóa duyệt mới khi đổi chế độ.
- [ ] Ghép các dòng xóa và thêm theo từng cụm thay đổi. Dùng ô trống cho phía thiếu dòng, giữ nguyên dòng không đổi ở hai bên. Dùng chung vùng cuộn dọc và chiều cao mỗi hàng khi code xuống dòng. Ô trống và số dòng không đi vào nội dung sao chép.
- [ ] Khi hai cột quá hẹp, tự hiển thị Inline và khôi phục lựa chọn cũ khi khung đủ rộng. Chốt ngưỡng sau khi thử với đoạn JSX dài, chữ Nhật và mức zoom 200%. Hỗ trợ bàn phím, nhãn cột, ký hiệu +/−, giao diện sáng/tối và tiếng Việt, Anh, Nhật.

**Điều kiện hoàn thành** · Hai chế độ thể hiện cùng mã gốc, mã đề xuất, tổng số dòng thêm/xóa và kết quả ghi file. Kiểm tra thêm/xóa ở đầu và cuối vùng, số dòng lệch, dòng trống, CRLF, ký tự đặc biệt, đoạn dài vượt giới hạn so sánh và khung 375 px.

## Đợt 2 · Chat để tinh chỉnh đề xuất

- [ ] Đặt ô **Yêu cầu chỉnh sửa thêm** dưới diff trong iframe. Hiển thị phiên bản, nhà cung cấp, model, effort và phạm vi đọc. Enter gửi, Shift + Enter xuống dòng, không gửi khi bộ gõ đang ghép ký tự. Lượt mới dùng lại lựa chọn và các đoạn tham khảo đã duyệt. Đổi mục tiêu, nhà cung cấp hoặc ngữ cảnh thì quay về **Mã nguồn** và tạo đề xuất mới.
- [ ] Trong `source-review.ts` và `inspection.ts`, gắn mỗi đề xuất với phiên chọn, vùng đích, hash gốc, hash tham khảo và số phiên bản. Tạo thao tác tinh chỉnh riêng trên origin duyệt. Máy chủ tra cứu bản nháp bằng mã phiên, không nhận đường dẫn, mã thay thế hay quyền ghi từ trang chủ.
- [ ] Mỗi lượt chỉ gửi chỉ dẫn mới, vùng gốc, bản nháp gần nhất và các đoạn tham khảo đã chọn. Kiểm tra lại quyền, hash, dữ liệu nhạy cảm, giới hạn token và cú pháp. CLI tiếp tục chỉ đọc. Giữ lịch sử hiển thị trong bộ nhớ của phiên, không lưu nội dung vào log, cache hoặc localStorage.
- [ ] Dùng chung giới hạn hiện tại cho cả lượt đầu và lượt tiếp theo, tối đa 8 yêu cầu mỗi phiên chọn, 500 ký tự mỗi chỉ dẫn, một lượt đang chạy. Đề xuất giữ thời hạn 5 phút tính từ lần tạo đầu tiên. Báo rõ khi cần bắt đầu phiên mới.
- [ ] Khi đang xử lý, giữ diff cũ để đọc, hiển thị thời gian và **Dừng**, khóa gửi trùng và **Áp dụng**. Hủy hoặc lỗi có thể thử lại giữ nguyên bản hợp lệ trước đó nếu phiên và nguồn còn khớp. Bỏ mọi phản hồi đến muộn sau khi hủy, đóng hoặc đổi phiên.
- [ ] Khi v2 hợp lệ, thay v1 và thu hồi khóa duyệt cũ trong cùng thao tác. Chỉ cấp khóa dùng một lần cho v2. Nếu nguồn hoặc file tham khảo đổi, phiên hết hạn hay mất kết nối, khóa duyệt và yêu cầu chọn lại. Giữ kiểm tra origin, thao tác người dùng và khả năng nhìn thấy nút ghi. Từ chối kết thúc phiên. Hoàn tác kiểm tra toàn bộ nội dung sau ghi.

**Điều kiện hoàn thành** · Lượt tiếp theo giữ được thay đổi trước đó khi người dùng yêu cầu. Không ghi file cho tới khi duyệt. Không thể áp dụng phiên bản cũ, gửi quyết định hai lần, ghi từ trang chủ hoặc dùng phản hồi đến muộn để thay thế bản đang xem.

## Kiểm thử và bàn giao

- [ ] Unit test cho mô hình dòng dùng chung, ghép hàng, nội dung gửi tới CLI, giới hạn lượt, chuyển phiên bản, hủy, hết hạn và thu hồi khóa.
- [ ] Integration test cho thay đổi file giữa hai lượt, sửa file khi đang duyệt, mất kết nối, hết quota, đầu ra sai cú pháp, dữ liệu nhạy cảm và loại trừ khỏi bản production.
- [ ] E2E trên React + Vite và Next.js + React với webpack và Turbopack. Chạy hành trình mẫu, thử gửi bằng bàn phím, đổi chế độ giữa hai lượt, dừng rồi thử lại, từ chối, áp dụng và hoàn tác sau HMR. Xác nhận toàn bộ luồng ở cùng tab.
- [ ] Đo thời gian dựng diff và chuyển chế độ với đoạn ngắn, đoạn dài và trường hợp chạm giới hạn. Ghi điều kiện đo. Cập nhật ADR, hướng dẫn inspector và chính sách kiểm thử trước khi bàn giao từng đợt.
- [ ] Chạy `pnpm check` và `pnpm test:e2e` theo [chính sách kiểm thử](testing.md). Tách kết quả dùng CLI mô phỏng và kết quả với tài khoản thật.

Tự ghi file, sửa nhiều file và chat hỏi đáp tổng quát nằm ngoài kế hoạch này.
