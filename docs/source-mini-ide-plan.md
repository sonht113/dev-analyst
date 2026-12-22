# Mini IDE cho tab Mã nguồn

**Cập nhật ngày 22/12/2026 · Đã triển khai đợt 0–4 và kiểm thử tự động đợt 5.** Bản đọc thử dành cho bố cục IDE. Giữ nguyên classic, Quick Edit và quyền mặc định. Xem [hướng dẫn](inspector-ui.md#mã-nguồn), [quyết định kiến trúc](adr/0072-source-reader.md) và kết quả bên dưới. Còn phần thử với người dùng. Chưa phát hành.

## Mục tiêu và mốc bàn giao

Developer chọn một phần tử, đọc JSX, đi theo biến hoặc hàm qua các file liên quan và quay về đúng dòng ban đầu mà không mất phần tử đang kiểm tra. Trình xem chỉ đọc. Mở editor ngoài và đề xuất sửa vẫn là những hành động riêng.

| Mốc               | Developer làm được gì?                                                                                      | Phụ thuộc                                                |
| ----------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **Bản đọc thử**   | Đọc JSX ngay, chọn điều kiện hoặc hàm để đổi đoạn mã, xem chi tiết khi cần.                                 | Đợt 0–2. Dùng dữ liệu và quyền đang có.                  |
| **Mini IDE v1**   | Đi tới khai báo có bằng chứng, quay lại, tiến tới, tìm trong mã đang mở, giữ vị trí qua các file liên quan. | Đợt 3, đã kiểm thử ở đợt 5. Chờ đánh giá với người dùng. |
| **Đọc toàn file** | Mở rộng từ đoạn mã sang file liên quan đủ điều kiện.                                                        | Đợt 4, mặc định tắt. Đã kiểm thử ở đợt 5.                |

Không bổ sung cây toàn bộ repository, terminal, thực thi code, sửa trực tiếp hay tìm kiếm toàn workspace. Không thêm framework, package hay provider. Ưu tiên trình vẽ code sẵn có để giữ nhẹ phần dev runtime.

### Điểm xuất phát trước đợt 0

Quan sát thủ công trên React + Vite, Chromium, theme tối, tiếng Việt, AI tắt, viewport 1440 × 900. Alt + Click nút duyệt đơn trong [BulkActions](../tests/fixtures/react-orders/src/components/BulkActions.tsx) rồi mở Mã nguồn. Trong một lần đọc với cache đã có, vùng nội dung rộng 538 px, cao 511 px, tổng chiều cao cuộn khoảng 4.000 px. Riêng đường gọi có 21 dòng mục và bên dưới có 9 phát hiện AST. Khi phóng to, danh sách vẫn một cột. Đây là một ví dụ, chưa phải phép đo chung.

- [Mã nguồn](inspector-ui.md#mã-nguồn) có hai nguồn thông tin. Đường gọi phụ thuộc nơi dùng JSX. Phát hiện AST trong file có thể dừng ở prop. Giữ cả hai nguồn và ghi rõ phạm vi theo [ADR 0055](adr/0055-selected-action-evidence.md).
- Cùng một đường dẫn có thể mở editor ở đường gọi nhưng mở bằng chứng tại chỗ trong danh sách AST. Thiết kế mới thống nhất thao tác chọn để đọc trong bảng. Dùng nút có nhãn riêng để mở editor.
- Bản mẫu minh họa dùng các đoạn trích chọn bằng tay. Câu tóm tắt, quan hệ giữa các tên và khả năng lấy cả đoạn của bản mẫu đều phải đối chiếu với dữ liệu thật. Không tự ghép các dòng rời thành một đoạn liền.

## Hành trình nghiệm thu xuyên suốt

Dùng [App.tsx](../tests/fixtures/react-orders/src/App.tsx), [BulkActions.tsx](../tests/fixtures/react-orders/src/components/BulkActions.tsx) và [orders.ts](../tests/fixtures/react-orders/src/services/orders.ts) làm ca chuẩn. Số dòng chỉ để đối chiếu tại thời điểm lập plan. Test tìm đúng biểu thức và kiểm tra tọa độ theo phiên bản file đang chạy.

1. Lọc đơn chờ duyệt, chọn đơn 42, Alt + Click nút duyệt rồi mở Mã nguồn. Đoạn đầu tiên phải là JSX của nút trong BulkActions nếu đã có bằng chứng. Không kích hoạt duyệt đơn.
2. Chọn `disabled={!canApprove}`. Phân biệt prop với biến cùng tên ở nơi gọi. Tại đúng nơi truyền prop, đi tới khai báo `canApprove` trong App, xem các điều kiện về vai trò, số lượng, trạng thái và `busy`. Giữ nguyên phép phủ định và toán tử. Không khẳng định giá trị runtime.
3. Quay lại nút, theo `onApprove` tới prop truyền vào, rồi `approve → execute → saveOrder`. Tới đoạn khai báo `POST /api/react-orders` khi có bằng chứng. Không gửi request nghiệp vụ. Khi một đích chưa xác định, dừng đúng tại đó.
4. Quay lại hai lần, kiểm tra đúng hàm, dòng tô sáng và vị trí cuộn. Phóng to, đổi bố cục, xem tab Nghiệp vụ rồi trở lại. Phần tử, lịch sử đọc và bản nháp sửa phải còn đúng.
5. Sửa file cha để thay callback qua HMR. Liên kết cũ phải mất hiệu lực kể cả khi JSX con không đổi. Chỉ dùng đường gọi mới sau khi xác minh lại. Nếu DOM đã bị thay, yêu cầu chọn lại khi cần.

## Thiết kế giao diện dự kiến cho v1

```text
Cửa sổ khoảng 540 px                 Khi bảng đủ rộng
┌──────────────────────────────┐    ┌───────────────────┬────────────────────────────────┐
│ ‹ › BulkActions / canApprove │    │ Vị trí liên quan  │ ‹ › App.tsx / canApprove       │
│ App.tsx · 78–82    Copy   ↗  │    │ Phần tử           │ Dòng 78–82         Copy     ↗  │
│ 78  const canApprove =       │    │ Điều kiện       ✓ │ 78  const canApprove =         │
│ 79    role === 'reviewer' && │    │ Truyền prop       │ 79    role === 'reviewer' &&   │
│ …                            │    │ Hàm xử lý         │ …                              │
├──────────────────────────────┤    │ Gọi API           │                                │
│ Vị trí liên quan             │    │ Kết quả và lỗi    │                                │
│ Điều kiện · canApprove       │    │                   │                                │
│ Hàm xử lý · approve          │    │                   │                                │
│ ▸ Chi tiết kỹ thuật          │    │                   │ ▸ Chi tiết kỹ thuật            │
└──────────────────────────────┘    └───────────────────┴────────────────────────────────┘
```

- **Mở lần đầu.** Ưu tiên JSX khớp chính xác, sau đó đến bằng chứng trực tiếp của selection. Nếu chỉ có vị trí, hiện file, dòng và cách xem tiếp. Không thay bằng đoạn đầu tiên của một file khác. Vào từ Quick Edit vẫn ưu tiên ô nhập và focus hiện tại.
- **Khung mã.** Hiện tên file, số dòng, nút sao chép và mở editor. Đường dẫn tương đối đầy đủ có thể xem bằng chuột và bàn phím. Tên file trùng nhau có thêm thư mục. Cỡ chữ khởi điểm 13 px, giãn dòng 1,6, màu cú pháp, đánh dấu dòng và phạm vi token. Khi xuống dòng, giữ một số dòng cho mỗi dòng gốc. Bật/tắt ngắt dòng, giữ nguyên chuỗi khi sao chép.
- **Điều hướng.** Mỗi hàng có loại, tên ngắn và vị trí. Nhóm theo phần tử, điều kiện, handler, lời gọi, API, state, kết quả và lỗi tùy dữ liệu có thật. Thu gọn nhóm dài. Phân biệt nhánh thành công, lỗi và cuối cùng. Không biến các nhánh loại trừ nhau thành chuỗi luôn thực thi.
- **Chi tiết kỹ thuật.** Mở theo yêu cầu để xem biểu thức gốc, các nguồn tham chiếu, phát hiện theo file, thời điểm, cache và bộ lọc. Giữ cảnh báo mơ hồ, thiếu dữ liệu và nguồn cũ ngay cạnh mục bị ảnh hưởng. Mức tin cậy của JSX không đại diện cho toàn chuỗi. Chỉ dùng mô tả cục bộ có bằng chứng.
- **Kích thước.** Thử ngưỡng 760 px theo chiều rộng thực của bảng. Dưới ngưỡng, đặt code trên danh sách, có nút tập trung đọc và quay về mục vừa chọn. Trên ngưỡng, cột trái khoảng 30%, kéo hoặc dùng phím để đổi độ rộng. Nếu hết chỗ thì xếp dọc. Mỗi vùng chỉ có một lớp cuộn theo chiều dọc. Tránh cuộn trang chủ khi đọc code. Chốt ngưỡng sau thử nghiệm zoom và bản dịch dài.

## Kế hoạch triển khai

### Đợt 0 · Chốt dữ liệu và đo hiện trạng

- [x] Lập bộ ca chuẩn gồm nút duyệt, nút lưu trong InspectorLab, nút nằm trong hàng lặp, hai nơi dùng chung component nhưng khác handler, callback động và phần tử thiếu mapping. Thêm ca Next.js có client component trong trang có server output.
- [x] Với từng ca, lập bảng đáp án gồm JSX, khai báo, prop, handler, API, vùng không được trỏ tới và chỗ phải trả `UNKNOWN`. Đối chiếu dữ liệu thật của inspector và controls với đáp án, chỉ ra đích nào đã có đoạn code, chỉ có tọa độ hoặc chưa có bằng chứng.
- [x] Đo thao tác, số lần cuộn, thời gian thấy đoạn mã đầu, số yêu cầu preview và dung lượng bridge theo cách đo ở cuối tài liệu. Chụp giao diện sáng, tối ở hai kích thước để so sánh lại.

**Đạt khi** tái hiện được hành trình và biết chính xác phần nào chỉ cần đổi UI, phần nào cần thêm dữ liệu. Không ghi nội dung mã hoặc dữ liệu ứng dụng vào log đo.

### Đợt 1 · Thay danh sách dài bằng trình đọc mã

- [x] Tách phần thu thập mục khỏi [createActionEvidence](../packages/inspector/src/business-flow.ts) và [renderFindingSection](../packages/inspector/src/inspection-panel.ts). Dùng [source-model.ts](../packages/inspector/src/source-model.ts) và [source-panel.ts](../packages/inspector/src/source-panel.ts) trong inspector. Dùng cùng dữ liệu đầu vào với Nghiệp vụ. Không phân tích lại JSX trong browser.
- [x] Gắn danh sách với phiên chọn và revision đã xác thực. Mỗi mục giữ loại quan hệ, nguồn tương đối, vùng gốc và tham chiếu đến bằng chứng khi có. Giữ chỉ số gốc khi lọc hoặc sắp xếp. Chỉ gộp bằng chứng trùng phạm vi, revision, ý nghĩa và nơi gọi. Không loại bỏ hai lần gọi khác nhau cùng trỏ vào một hàm.
- [x] Gắn riêng vào [ide-panel.ts](../packages/inspector/src/ide-panel.ts) qua luồng render hiện có của [browser.ts](../packages/inspector/src/browser.ts). Dùng [code-view.ts](../packages/inspector/src/code-view.ts) để hiển thị, sao chép và tô màu. Tái sử dụng theme, font, biểu tượng và cơ chế mở editor. Giữ bộ lọc AST và trạng thái mở chi tiết qua lần render lại.
- [x] Giữ riêng mục đang đọc và mục đang sửa. Đổi dòng mã không đổi DOM selection, không gửi lại yêu cầu phân tích, không đổi đích Quick Edit hoặc xóa nội dung đang nhập. Kiểm tra các nút sửa, review, từ chối và undo hiện có.

**Đạt khi** mở tab thấy ngay mã đã có của phần tử mà không phải mở thẻ AST. Chọn bằng chứng khác cập nhật cùng khung đọc. Có thể truy cập mọi phát hiện cũ. Không phát sinh yêu cầu đọc mới trong đợt này.

### Đợt 2 · Xem đoạn liên quan theo yêu cầu và chia khung

- [x] Kết nối [component-client.previewStep](../packages/inspector/src/component-client.ts) cho các bước hợp lệ đã được giao trong snapshot controls. Chỉ yêu cầu sau thao tác chọn rõ ràng. Giữ `snapshot, item, group, index` gốc, với nhóm `visible`, `disabled`, `action`, `effect`. Một hàng trung gian không mặc nhiên có chỉ số bước riêng.
- [x] Tái sử dụng [screen.ts](../packages/server/src/screen.ts), [flow-context.ts](../packages/server/src/flow-context.ts) và [ADR 0063](adr/0063-flow-source-preview.md). Tối đa một khối chính và hai khối liên quan, mỗi đoạn xem trước tối đa 32 dòng và 4.096 ký tự trong giới hạn frame. Chỉ dùng `expand` theo thứ tự khối trả về khi có phần bị cắt. Gắn nhãn **Xem cả khối**.
- [x] Chỉ chọn khối chứa đúng vị trí nguồn. Nếu không có, giữ bằng chứng ngắn kèm lý do và lựa chọn mở editor khi được phép. Không lấy khối gần nhất thay thế. Với khối lớn dùng chế độ văn bản giới hạn chi phí tô màu.
- [x] Phối hợp việc hủy giữa Nghiệp vụ và Mã nguồn vì client chỉ giữ một preview đang chờ. Chỉ áp dụng kết quả cho đúng tab, phiên, selection và mục. Khi bấm liên tiếp, giữ lựa chọn mới nhất. Không hiển thị các frame ghép dở.
- [x] Thêm bố cục rộng/hẹp và thanh chia có thể dùng bằng bàn phím trong [ide-styles.ts](../packages/inspector/src/ide-styles.ts). Kiểm tra khi ghim trái/phải, kéo, thu nhỏ, phóng to, khôi phục và đổi tab.

**Đạt khi** người thử có thể xem đoạn điều kiện và handler được hỗ trợ mà không rời Inspector. Bấm nhanh A → B → A, đổi sang Nghiệp vụ hoặc ngắt kết nối không hiển thị nhầm đoạn. Mỗi client vẫn tối đa một lượt đọc đang chạy và một lựa chọn chờ.

### Đợt 3 · Đi tới khai báo và quay lại

Đây là phần phân biệt mini IDE với trình xem snippet. Chia thành hai thay đổi để kiểm tra điều hướng trước khi mở rộng hợp đồng dữ liệu.

1. **Lịch sử và tìm kiếm cục bộ.** Dùng các vị trí đã xác minh trong danh sách. Thêm Quay lại, Tiến tới, breadcrumb theo đường đã đi và tìm trong nội dung đang mở. Hiện số kết quả, trước/sau và phạm vi tìm. Từ một đoạn bị cắt, không kết luận rằng cả file không có kết quả.
2. **Liên kết trong code.** Kiểm kê quan hệ có sẵn trong [component-flow.ts của analyzer](../packages/analyzer/src/component-flow.ts) và [hợp đồng core](../packages/core/src/component-flow.ts). Ưu tiên biến cục bộ, hàm trực tiếp, prop tại đúng nơi dùng JSX, sau đó import tĩnh nội bộ đã được phân tích. Chỉ thêm dấu hiệu có thể bấm khi có tọa độ token và đích hợp lệ. Tên trùng nhau chưa đủ để tạo liên kết.

- [x] Đã ghi [ADR 0073](adr/0073-source-navigation.md) cho phạm vi token và thay đổi giao thức. Worker xác định quan hệ từ AST và phạm vi lexical. Node giữ bảng có giới hạn theo phiên gồm vùng token, loại liên kết, đích, revision của các file tham gia và độ tin cậy. Browser nhận chỉ số và tọa độ tương đối trong đoạn được phép xem. Khi chọn, Node tra lại đích từ phiên, kiểm tra quyền và hash. Không nhận đường dẫn, tên symbol hay khoảng đọc tùy ý từ client.
- [x] Giữ tọa độ theo code gốc, quy đổi cột khi đoạn bắt đầu giữa dòng. Kiểm tra UTF-16, emoji, tiếng Nhật, tab, CRLF và dòng bị cắt. Dùng chế độ giữ nguyên khoảng trắng khi cần ánh xạ token. Tuyệt đối không biến tên trong chuỗi hoặc comment thành liên kết.
- [x] Một đích `VERIFIED` cho phép đi thẳng. Với `INFERRED`, nêu bằng chứng và cho người đọc chọn rõ ràng. Nếu cùng một prop có nhiều ứng viên hợp lệ, liệt kê nơi gọi có bằng chứng. Nếu thiếu dữ liệu hoặc không thể phân biệt, hiện `UNKNOWN` và giữ nguyên vị trí. Không suy ra danh tính của một hàng từ vị trí DOM.
- [x] Lịch sử trong bộ nhớ theo phần tử và phiên. Giữ tối đa 30 mục, lưu định danh, dòng, cuộn và focus, không giữ 30 bản sao code. Điều hướng thành công mới thêm mục. Đi hướng mới sau Quay lại thì bỏ nhánh Tiến tới. Chọn lại cùng đích không lặp. Giữ vị trí khi đổi tab trong cùng phiên. Xóa khi đổi phần tử, route, quyền, mất kết nối hoặc revision liên quan hết hạn.
- [x] Có thể chọn liên kết bằng bàn phím và từ danh sách tương đương, không cần Ctrl + Click. Bôi đen để sao chép không tự điều hướng. Phím tìm kiếm chỉ có hiệu lực khi focus ở trình đọc. Escape đóng tìm kiếm trước rồi tuân theo cơ chế đóng Inspector hiện có.

**Đạt khi** đi được chuỗi ca chuẩn qua ba file, quay lại đúng dòng và focus. Nếu thiếu bằng chứng cho bất kỳ liên kết nào trong ca chuẩn, ghi rõ đích còn thiếu và bổ sung phân tích hoặc điều chỉnh phạm vi v1 trước khi công bố. Không mở sai file khi gặp tên trùng, biến bị che khuất, alias, callback động, dependency thay đổi hoặc vòng gọi.

### Đợt 4 · Đọc toàn file liên quan, quyết định riêng

[ADR 0074](adr/0074-source-file-view.md) bổ sung quyền [`source.fullFile`](configuration.md#full-file-preview), tối đa 64 tên file JSX/TSX cụ thể đã ánh xạ phía client. **Mặc định chỉ đọc đoạn và khối.** Chưa cấp quyền cho module tiện ích TS/JS thiếu ánh xạ phía trình duyệt.

- [x] Trước khi gửi cả file, đánh giá rủi ro khi ứng dụng chạy cùng trang có thể quan sát Inspector. Ghi ADR về quyền bật riêng mặc định tắt, loại file cho phép, chính sách riêng tư, giới hạn, cách thu hồi và trường hợp phải từ chối. Nếu chưa bảo đảm, giữ **Mở trong editor**.
- [x] Chỉ cho phép qua thao tác **Xem toàn file** ở một nguồn có liên kết đã xác minh trong phiên hiện tại. Node phát định danh ngắn hạn gắn client, route, snapshot, vị trí và revision. Không có RPC đọc bằng đường dẫn, nhập đường dẫn, liệt kê thư mục hoặc yêu cầu dải byte tùy chọn.
- [x] Node đối chiếu lại selection, danh sách file cho phép, loại trừ bắt buộc, đường dẫn chuẩn, inode, kích thước và hash qua [workspace access](../packages/analyzer/src/workspace.ts). Chỉ xét mã frontend được hỗ trợ. Từ chối file server-only, dữ liệu nhạy cảm, file ngoài phạm vi, file không thể kiểm tra đầy đủ hoặc vượt ngân sách. Kiểm tra toàn bộ trước khi gửi frame đầu tiên.
- [x] Giới hạn không vượt trần file hiện hành và ngân sách frame. Kiểm tra số phần, thứ tự, kích thước cộng dồn, phiên và revision, hủy khi đổi đích. Không lưu source vào localStorage, lịch sử trình duyệt, log hay cache bền. Tìm kiếm chỉ trong file đã mở. Khi thất bại, giữ đoạn an toàn còn hiệu lực và nêu lý do ở mức phù hợp.

**Đạt khi** chuyển từ đoạn sang file và ngược lại vẫn đúng dòng. Test file có vùng riêng tư ở cuối phải chặn ngay từ frame đầu. Chứng minh định danh cũ, khác client, khác route hoặc quyền đã bị thu hồi đều không đọc được nội dung. Tắt tùy chọn khôi phục hành vi v1.

### Đợt 5 · Kiểm chứng trước khi tích hợp

Chạy các kiểm tra tương ứng sau từng đợt. Đợt này tổng hợp trên cùng bản build trước khi đề xuất phát hành.

| Lớp                 | Ca kiểm thử bắt buộc                                                                                                                                                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit                | Tạo nhóm và giữ thứ tự gốc, trùng tọa độ khác nơi gọi, lọc, lịch sử, ánh xạ cột, đoạn bị cắt, trạng thái thiếu bằng chứng. Đặt test cạnh module.                                                                                                                                |
| Bridge và analyzer  | [screen.test.ts](../tests/active/integration/screen.test.ts), [bridge.test.ts](../tests/active/integration/bridge.test.ts). Thử chỉ số ngoài phạm vi, snapshot cũ, sai client, chuỗi trả về muộn, thiếu frame, HMR file cha, thay đổi quyền và giới hạn kích thước.             |
| React + Vite        | [analysis-ui.spec.ts](../tests/e2e/analysis-ui.spec.ts) và [frameworks.spec.ts](../tests/e2e/frameworks.spec.ts). Chạy hành trình duyệt đơn, InspectorLab, caller mơ hồ, lỗi biên dịch và phục hồi. Kiểm tra classic, Business, Chat, Quick Edit, review và undo.               |
| Next.js + React     | Chạy riêng webpack và Turbopack. Chọn nút client có prop truyền qua cha và lời gọi API. Kiểm tra HMR, navigation, nguồn thiếu và ranh giới server. Không coi server output là bằng chứng thực thi.                                                                              |
| Khả năng tiếp cận   | Bảng 320, 375, 540, 760 và 1.100 px, zoom 200%, sáng/tối, VI/EN/JA, chỉ bàn phím, focus rõ, nhãn cho trình đọc màn hình, không dùng màu làm dấu hiệu duy nhất. Không tràn trang hoặc che thao tác chính.                                                                        |
| Riêng tư và hồi quy | Dùng provider giả lập để đếm chênh lệch sau khi chọn phần tử. Mở tab, đọc, tìm, điều hướng, phóng to không tự phát sinh yêu cầu AI, sửa file, mở editor hay gọi API nghiệp vụ. Kiểm tra production không có runtime, endpoint dev, đường dẫn cục bộ, source preview hoặc token. |

Theo [quy định kiểm thử](testing.md), chạy `pnpm check` và `pnpm test:e2e` trên phạm vi đang hỗ trợ. Kiểm tra lại các bài test định vị theo DOM cũ bằng vai trò, nhãn và kết quả quan sát được. Giữ kiểm tra chính xác nguồn, quyền và số lần gọi. Ghi kết quả thật, lỗi và ca bỏ qua riêng theo từng bundler trong [progress](progress.md). Chỉ cập nhật [hướng dẫn Inspector](inspector-ui.md) và [kiến trúc](architecture.md) khi có thay đổi thực tế.

## Hiện cả component

Ngày 22/12/2026, chủ dự án dùng thử và thấy khung mã chỉ có thẻ mở nên khó hiểu ngữ cảnh. Khung đọc giờ hiện cả component và tô sáng phần tử. [ADR 0076](adr/0076-component-listing.md) mô tả quyền đọc, cách thu hẹp khi có nội dung bị chặn và giới hạn. Các số đo đợt 0–5 bên dưới dùng bản trước thay đổi này.

## Đồng bộ khi mở trang ngay sau khi lưu

Ngày 22/12/2026, kiểm tra lại vấn đề ở [đợt 5](#kết-quả-đợt-5). Khi mở trang mới đúng lúc lưu, trình duyệt có thể nhận module cũ và bỏ lỡ sự kiện HMR. Ở cả bốn lần lỗi trong lượt đối chứng, trình duyệt gửi hash của lần lưu trước và server trả về `SOURCE_MAPPING_UNAVAILABLE`. [ADR 0075](adr/0075-navigation-after-save.md) mô tả cách chờ tín hiệu từ Vite hoặc Next.js trong phạm vi 300 ms. Việc kiểm tra hash vẫn bắt buộc.

So sánh hai bản workspace có cùng Mini IDE, trước và sau thay đổi đồng bộ. Mỗi bản chạy 30 lần trên từng cấu hình, Chromium 158.0.8127.18, 1440 × 900, AI và cache đĩa tắt. Mỗi lượt thay comment trong bản sao `InspectorLab.tsx`, tạo ngữ cảnh mới ngay sau khi ghi, chọn nút `#save`, mở tab và kiểm tra đúng JSX cùng SHA-256 của file. Không chèn thời gian nghỉ. Giữ server chạy trong mỗi nhóm và tính cả lần tải đầu. Báo cáo trung vị / p95 theo thứ hạng gần nhất trên các lượt thành công.

**Từ khi ghi xong đến khi đọc được mã** gồm tạo trang, tải ứng dụng, kết nối, chọn bằng Alt + Click, mở tab và chờ một frame sau khi JSX xuất hiện.

| Cấu hình          | Đúng trước | Đúng sau | Trước (ms)      | Sau (ms)        |
| ----------------- | ---------- | -------- | --------------- | --------------- |
| React + Vite      | 28/30      | 30/30    | 628,3 / 706,9   | 694,8 / 760,5   |
| Next.js webpack   | 28/30      | 30/30    | 1205,3 / 1721,1 | 1336,8 / 2305,5 |
| Next.js Turbopack | 30/30      | 30/30    | 713,9 / 778,2   | 804,0 / 1001,5  |

**Từ lúc Alt + Click đến khi thấy JSX** chỉ đo phần sau khi trang tải xong. Bảng sau cũng tách thời gian đến byte HTML đầu tiên để thấy phần chờ trước khi chọn.

| Cấu hình          | Chọn trước (ms) | Chọn sau (ms) | Byte đầu trước (ms) | Byte đầu sau (ms) |
| ----------------- | --------------- | ------------- | ------------------- | ----------------- |
| React + Vite      | 370,6 / 420,9   | 370,8 / 432,3 | 1,9 / 2,9           | 69,0 / 77,7       |
| Next.js webpack   | 420,6 / 437,6   | 440,7 / 597,1 | 142,9 / 648,6       | 164,2 / 549,6     |
| Next.js Turbopack | 370,1 / 420,1   | 436,2 / 537,5 | 18,2 / 31,4         | 20,8 / 35,1       |

Đổi lại việc nhận đúng phiên bản, mở trang ngay sau lúc lưu có thể mất thêm thời gian. Chênh lệch tổng thời gian gồm cả biên dịch, xử lý trên trình duyệt và độ dao động của máy. Các số này không đo tốc độ Fast Refresh trong tab đang mở. Cửa sổ theo dõi chỉ gồm 64 module gần nhất và có thể hết thời gian chờ. Chưa thể đảm bảo mọi lượt mở trang đều có mã mới.

## Kết quả đợt 5

Ngày 22/12/2026, bản mới mở đúng JSX ngay ở **90/90 lượt** có sẵn dữ liệu. Cả ba cấu hình đều đạt mục tiêu p95 dưới 100 ms cho JSX và dưới 300 ms cho preview điều kiện. Bản gốc đã có tóm tắt điều kiện trong danh sách. Để mở đoạn JSX ở bản gốc, script cuộn 1.759 px theo cách căn giữa liên kết đầu tiên và bấm thêm một lần. Bản mới cần một lần chọn và không cần cuộn để xem dòng kiểm tra quyền trong mã. Chưa có số đo từ người dùng.

### Hiển thị mã đã phân tích

So sánh commit `a3bbf9e` với workspace sau đợt 5. Đo tuần tự bằng Chromium 158.0.8127.18 trên cùng máy, Node 26.13.1, pnpm 10.33.0, viewport 1440 × 900, bảng 540 px, tiếng Việt, giao diện tối, AI và cache lưu trên đĩa đều tắt. Chọn đơn chờ duyệt số 42, kiểm tra nút trong `BulkActions.tsx` dòng 20 cột 7. Sau ba lượt làm nóng, mỗi ô đo 30 lượt. Các bảng dùng trung vị / p95 theo thứ hạng gần nhất, đơn vị ms.

| Cấu hình          | JSX bản gốc | JSX bản mới | Mở điều kiện bản mới |
| ----------------- | ----------- | ----------- | -------------------- |
| React + Vite      | 30,4 / 31,6 | 26,5 / 27,7 | 33,6 / 35,7          |
| Next.js webpack   | 30,4 / 31,0 | 26,6 / 28,0 | 33,4 / 33,5          |
| Next.js Turbopack | 30,3 / 31,3 | 26,6 / 28,5 | 33,2 / 34,3          |

Đo từ khi kích hoạt tab đến hai callback `requestAnimationFrame` và kiểm tra JSX có `disabled={!canApprove}`. Thao tác cuộn và bấm thêm ở bản gốc do script thực hiện ngay. Với điều kiện, đợi đúng dòng `role === 'reviewer'` được tô sáng rồi chờ thêm một frame. Chênh lệch vài ms nhỏ hơn thời lượng một frame ở 60 Hz.

Đối chiếu riêng một đường đi trên mỗi cấu hình. Cả 12/12 bước đều tới đúng nội dung và tọa độ, không thiếu hoặc đi sai trong mẫu này. Trên React, ba bước đầu là `src/App.tsx` tại 193:13, 144:12, 100:18. Trên hai bản Next.js là `app/page.tsx` tại 194:13, 145:12, 101:18. Bước cuối tới `services/orders.ts` tại 32:23 trong thư mục tương ứng. Các kiểm tra HMR xác nhận nơi truyền prop cũ không còn được dùng sau khi đổi hàm ở file cha. Đây là bằng chứng tĩnh.

### Chọn sau khi đổi mã

Mỗi lượt mở ngữ cảnh Chromium mới, thay comment trong bản sao `InspectorLab.tsx`, Alt + Click nút `#save` rồi mở tab Mã nguồn. Tính từ `pointerdown` đến một frame sau khi có đúng JSX. Đối chiếu revision với SHA-256 của file mỗi lượt. Máy chủ dev vẫn chạy và có thể phân tích trước khi chọn. Phép đo này không bao gồm thời gian khởi động máy chủ.

| Cấu hình          | Bản gốc (thành công)  | Bản mới (thành công)  |
| ----------------- | --------------------- | --------------------- |
| React + Vite      | 371,0 / 420,7 (30/30) | 370,8 / 420,5 (28/30) |
| Next.js webpack   | 420,6 / 423,1 (30/30) | 420,5 / 488,5 (29/30) |
| Next.js Turbopack | 420,1 / 422,1 (30/30) | 420,1 / 468,8 (30/30) |

Thời gian chỉ tính trên lượt có kết quả đúng. Khi ghi file rồi mở trang ngay, bản mới có 2 lượt thiếu JSX trên Vite và 1 lượt trên webpack. Không ghi nhận sai revision trong các lượt thành công. Trên webpack, tab đang mở, bridge kết nối và phân tích báo `FAILED`. Ở 45 lượt chẩn đoán bổ sung trên Vite, 40 lượt thành công, 1 lượt mapping bị vô hiệu hóa và 4 lượt server báo `SOURCE_MAPPING_UNAVAILABLE`. Không có mã hiện ở các lượt lỗi này. Chưa đủ bằng chứng để quy cả ba lượt thiếu ban đầu cho cùng một nguyên nhân. Inspector không hiển thị đoạn mã cũ khi thiếu bằng chứng.

Khi để máy chủ cập nhật 750 ms từ lúc ghi file đến lúc mở trang, 30/30 lượt Vite và 30/30 lượt webpack hiển thị đúng JSX và khớp revision. Loạt bổ sung này chỉ kiểm tra tính đúng trong khi E2E đang chạy. Khoảng nghỉ do script tạo, không bảo đảm HMR sẽ hoàn tất trong 750 ms. Xem [kết quả sau khi sửa đồng bộ](#đồng-bộ-khi-mở-trang-ngay-sau-khi-lưu).

### Chi phí và độ ổn định

- Hover không gửi yêu cầu preview trong các lượt kiểm tra. Tính từ khi mở trang đến lần mở tab đầu tiên, tổng payload `component.update` trên Vite tăng từ 97.208 lên 97.458 byte, trên mỗi bản Next.js tăng từ 97.468 lên 97.718 byte. Trong 30 lượt mở lại và đọc điều kiện, bản mới có 30 yêu cầu step và 30 phản hồi, tổng 23.700 byte trên Vite và 23.730 byte trên từng bản Next.js. Bản gốc chỉ mở JSX cục bộ ở bước này.
- Các module JavaScript trong danh sách phục vụ Inspector khi dev tăng từ 27 lên 30, từ 665.760 lên 725.567 byte (+9,0%). Nén gzip từng module rồi cộng lại được 177.534 và 194.399 byte (+9,5%). Đây là chênh lệch toàn workspace so với commit gốc, gồm cả thay đổi khác. Loại trừ source map và font. Kiểm tra production riêng trong `pnpm check`.
- Trên Vite, mở và thu lại khối `send` có 48 dòng comment quanh logic gọi API. Cả 30 lần mở đều hiện đúng hàm và dòng gọi API được tô sáng, sau đó thu về 32 dòng. Thời gian mở p50 / p95 là 33,2 / 36,8 ms với 30 yêu cầu.

Dùng Chrome DevTools Protocol để thu gom rác trước mỗi lần đọc heap JS của cả trang. Bản gốc luân phiên mở và đóng đoạn AST. Bản mới chuyển giữa JSX và điều kiện. Các cột lần lượt ghi trước, sau 100 và sau 200 lần đổi. Hai luồng có khối lượng công việc khác nhau.

| Cấu hình          | Heap gốc (KiB)           | Heap mới (KiB)           | Số node DOM mới trên trang |
| ----------------- | ------------------------ | ------------------------ | -------------------------- |
| React + Vite      | 7.122 → 7.047 → 7.050    | 7.394 → 7.346 → 7.384    | 2.050 → 2.046 → 2.046      |
| Next.js webpack   | 11.478 → 11.487 → 11.414 | 11.693 → 11.647 → 11.693 | 2.320 → 2.316 → 2.316      |
| Next.js Turbopack | 10.875 → 10.863 → 10.871 | 11.053 → 11.016 → 11.063 | 2.332 → 2.328 → 2.328      |

Trong vùng `.action-evidence`, số phần tử giữ ở 65 trên bản gốc và 294 trên bản mới tại cả ba lần đọc. Số listener toàn trang tăng thêm 72 so với bản gốc trên từng cấu hình, giữ nguyên qua hai đợt chuyển. Các mẫu ngắn này chưa đủ để kết luận về rò rỉ bộ nhớ trong phiên dài.

### Kiểm thử hồi quy

Kiểm tra React + Vite với 30 tổ hợp chiều rộng, ngôn ngữ và theme. Kiểm tra riêng zoom 200% bằng Chromium trên hồ sơ tạm, từ 1440 × 900 xuống 720 × 450 CSS px. Có thể tìm `probeOrders`, đóng tìm kiếm và theo liên kết tới API bằng bàn phím. Liên kết cần chọn nơi gọi có gạch chân đôi. Các liên kết trực tiếp dùng gạch chấm. Đã kiểm tra tên truy cập và focus, chưa có phiên dùng trình đọc màn hình thực tế.

Sau khi chọn phần tử và đợi provider giả lập hoàn tất, mở tab, tìm, đổi kích thước, lọc, đi theo liên kết và quay lại không tăng số lần gọi AI, không mở editor, không yêu cầu sửa, không thay đổi file và không gọi API nghiệp vụ trong ca kiểm thử. Xem [kết quả theo môi trường](progress.md#ide-source-reader-validation--2026-12-22) và [quy trình thử với người dùng](testing.md#ide-source-reader).

## Kết quả đợt 4

Ngày 22/12/2026, đã kiểm tra trên Chromium với React + Vite và Next.js chạy webpack, Turbopack. Vị trí JSX vẫn được tô sáng khi chuyển qua lại. Lịch sử quay về đoạn, các liên kết đã cấp còn khớp vẫn dùng được. Trên Vite, khi chỉ cấp quyền cho file chứa khai báo import, file gọi không có nút mở toàn file. Với dấu `data-private` ở cuối sau hơn 14.000 ký tự, quan sát WebSocket ghi nhận một vé và **0 phần mã toàn file**. Đoạn ban đầu vẫn hiện.

Đo trên bản sao playground React + Vite, Chromium 1440 × 900, giao diện tiếng Việt, AI tắt, đã phân tích nút `#save` tại dòng 29. Mỗi mẫu bấm **Xem toàn file** bằng Playwright rồi quay lại đoạn mã. Đo từ sự kiện click tới callback `requestAnimationFrame` kế tiếp sau khi nút chuyển sang trạng thái xem file. Mỗi lần đều cấp vé mới. p95 lấy mẫu thứ 19 trong 20 giá trị đã sắp tăng dần.

| File thử                                       | Số lần mở thành công | Trung vị | p95     |
| ---------------------------------------------- | -------------------- | -------- | ------- |
| `InspectorLab.tsx` gốc, 1.111 byte             | 20/20                | 29,8 ms  | 30,8 ms |
| Cùng file thêm 1.024 dòng comment, 78.936 byte | 20/20                | 56,7 ms  | 58,9 ms |

Số đo cục bộ đã gồm chờ frame, chưa tính phân tích ban đầu. File thứ hai dùng chế độ văn bản đơn sắc. Chưa đo độ trễ trên Next.js hoặc ở trần 256 KiB.

## Kết quả đợt 3

Ngày 22/12/2026, trên React + Vite, đã đi từ `BulkActions.tsx:20` đến nơi truyền `onApprove` ở `App.tsx:193:13`, rồi `approve → execute → saveOrder` đến `orders.ts:32` và thấy `/api/react-orders`. Đã kiểm tra đường `canApprove` qua dòng 191 tới khai báo dòng 78. Tọa độ prop bị thiếu đoạn mã ở bản trước đã có khối riêng. Trên Next.js webpack và Turbopack, từ nút lưu đã đi được `save → probeOrders` tới `/api/next-orders`.

### Đo điều hướng qua ba file

Playground React, Chromium, 1440 × 900, giao diện tối tiếng Việt, AI tắt, đã có dữ liệu phân tích. Chạy 30 vòng, mỗi vòng bấm bốn liên kết và quay lại bốn lần bằng DOM click. Đo tới frame tiếp theo sau khi trình đọc sẵn sàng và kiểm tra nội dung mỗi đích. Báo p50 và p95 theo mẫu thứ 15 và 29. Đã tách phép đo khỏi quá trình tạo và dọn fixture E2E vì Vite tải lại trang giữa các lần thử ban đầu.

| Đích khi đi tới        | p50 / p95 (ms) | Đích khi quay lại      | p50 / p95 (ms) |
| ---------------------- | -------------- | ---------------------- | -------------- |
| Nơi truyền `onApprove` | 33,4 / 35,4    | `execute`              | 33,4 / 35,8    |
| `approve`              | 33,3 / 35,9    | `approve`              | 33,3 / 35,2    |
| `execute`              | 33,3 / 34,4    | Nơi truyền `onApprove` | 33,3 / 35,9    |
| `saveOrder`            | 33,3 / 34,4    | JSX ban đầu            | 33,3 / 35,8    |

Đúng nội dung ở 240/240 bước trong loạt hoàn tất. Có 210 yêu cầu xem đoạn, 30 lần trở về JSX dùng bằng chứng sẵn có. Số đo gồm thời gian chờ frame và không bao gồm thời gian phân tích ban đầu. Chưa đo độ trễ điều hướng đợt 3 trên Next.js. Không có số đo trước cho tính năng mới này.

Giới hạn hiện tại gồm 30 vị trí, tối đa 32 liên kết mỗi đoạn và 512 chỉ số mỗi phiên controls. Tìm kiếm chỉ xét đoạn đang mở. Nếu file cha không có trong đồ thị phân tích, Inspector có thể chỉ biết prop ở component con. Không tự đoán nơi gọi. Liên kết chỉ áp dụng cho JSX khớp controls và những khối đã cấp, không phải mọi đoạn AST rời.

## Kết quả đợt 0–2

Đối chiếu ngày 22/12/2026 với [playground React](../tests/fixtures/react-orders/src/App.tsx), [fixture trình duyệt](../tests/e2e/analysis-ui.spec.ts) và [fixture framework](../tests/e2e/frameworks.spec.ts). `VERIFIED` ở đây chỉ xác nhận quan hệ tĩnh quan sát được. Khi có nhiều ứng viên, giữ cảnh báo và không tự chọn nơi gọi.

| Ca                           | Bằng chứng và đích cần đọc                                                                                                                                                               | Giới hạn kiểm tra                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Duyệt đơn 42                 | `BulkActions.tsx:20` có JSX. Đọc được cả bốn điều kiện `App.tsx:79–82`, `approve` dòng 144, `execute` dòng 100, `saveOrder` và `POST /api/react-orders` trong `orders.ts` dòng 32 và 36. | Nơi truyền `onApprove` ở `App.tsx:193:13` chỉ có tọa độ. Không lấy khối gần đó hoặc chuyển sang `probeOrders`. |
| Nút lưu InspectorLab         | JSX `#save`, điều kiện hiển thị và khóa theo biến đếm, `save → probeOrders`, dữ liệu `action: 'refresh'`. Đổi tên biến trong fixture vẫn đúng.                                           | Không lẫn với `saveOrder` dù chung endpoint.                                                                   |
| Dòng lặp                     | Nút mã đơn hàng dẫn tới `setEditing(order)` và `OrderDrawer`.                                                                                                                            | Không thay biến bằng 42, không suy ra POST từ thứ tự DOM.                                                      |
| Component dùng hai lần       | Hai nơi truyền prop `go` trỏ đúng `/left` và `/right`. Sau khi cập nhật file cha, nơi thứ hai đổi đích theo phiên mới.                                                                   | Khi không xác định được nơi gọi, giữ `UNKNOWN`, không hiện endpoint của ứng viên.                              |
| Callback động                | Nút `#unknown` có tham chiếu `externalHandler`.                                                                                                                                          | Đích ngoài phạm vi phân tích là `UNKNOWN`.                                                                     |
| Thiếu mapping hoặc riêng tư  | Không có nguồn đã xác minh để mở khung.                                                                                                                                                  | Không lấy vị trí lân cận hay dữ liệu nhập trên trang.                                                          |
| Next.js webpack và Turbopack | JSX client `InspectorLab.tsx`, `#save → save → probeOrders`, đoạn API `/api/next-orders`.                                                                                                | Server output giữ `UNKNOWN`. Không suy ra thực thi trên server.                                                |

### Số đo khi đã có dữ liệu

Chromium 158.0.8127.18, Node 26.13.1, pnpm 10.33.0, viewport 1440 × 900, IDE tiếng Việt, theme tối, AI tắt. Chạy 30 lượt mỗi dòng. Chuyển từ Tổng quan về Mã nguồn bằng DOM click, kiểm tra JSX và đợi hai frame. Bản cũ cuộn tới giữa liên kết AST đầu tiên và bấm để mở mã. Với preview, tính từ khi chọn mục tới frame sau khi khung sẵn sàng. Báo p50 và p95 theo mẫu thứ 15 và 29 đã sắp xếp.

| Cấu hình              | Mở JSX, p50 / p95 (ms) | Mục chọn thêm                   | Preview, p50 / p95 (ms) | Byte nhận khi đo preview, p50 |
| --------------------- | ---------------------- | ------------------------------- | ----------------------- | ----------------------------- |
| React + Vite trước    | 24,7 / 28,5            | Chưa có preview trong danh sách | —                       | —                             |
| React + Vite sau      | 18,0 / 30,4            | Điều kiện vai trò               | 28,2 / 46,5             | 552                           |
| Next.js webpack sau   | 24,4 / 33,1            | API của nút lưu                 | 34,8 / 80,1             | 1.062                         |
| Next.js Turbopack sau | 21,6 / 31,2            | API của nút lưu                 | 28,2 / 58,8             | 1.062                         |

- Trên React, 30/30 lượt trước phải cuộn một lần (1.740 px theo cách căn giữa trên) và bấm thêm một lần. Sau thay đổi, 30/30 lượt hiện JSX ngay và điều kiện đầu nằm trong khung. Chọn điều kiện cần một lần bấm. Lợi ích rõ nhất là bớt thao tác. p95 mở JSX trên React tăng 1,9 ms trong lần đo này.
- Không có yêu cầu preview khi mở lại tab. Mỗi lượt chọn điều kiện hoặc API gửi đúng một yêu cầu. Trên React, bộ đếm byte tính mọi payload WebSocket nhận được, có thể gồm frame khác. Trên Next.js, chỉ đếm các frame có `snippets` trong lúc mở tab và chọn API. Không so sánh trực tiếp hai cách đếm. Trên React, riêng lúc mở tab, số byte p50 là 0 ở cả hai bản, p95 lần lượt 19.490 và 12.167.
- Các loạt hoàn tất không có lỗi trong 30 mẫu. Có một lần chuẩn bị React hết thời gian chờ trước khi đủ dữ liệu, đã chạy lại với ngưỡng chờ dài hơn. Thời gian trên không bao gồm phân tích lần đầu hay thời gian người dùng tìm mục. Chưa đo cache trống, bộ nhớ sau 100 lần đổi mục hay thời gian người dùng thực hiện nhiệm vụ. Đã chụp sáng và tối ở bảng thường và phóng to của bản mới. Bản cũ có ảnh ở bảng thường.

## Đo kết quả và quyết định tiếp tục

Các số dưới đây là **mục tiêu đề xuất**, chưa phải kết quả. So sánh bản gốc với từng mốc trên cùng máy, viewport, fixture, cấu hình và phiên bản trình duyệt. Tách cache trống và đã có kết quả. Dùng 30 lượt mỗi trường hợp cho số đo tự động, ghi p50, p95, lỗi và số mẫu. Không gộp ba cấu hình framework.

| Câu hỏi                | Mốc đo                                                                                                | Mục tiêu ban đầu                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Có đọc được ngay?      | Từ chọn tab đến frame đầu chứa đúng JSX đã có trong bộ nhớ.                                           | Không cần bấm thêm, p95 dưới 100 ms khi đã có dữ liệu.                                                      |
| Có tìm được điều kiện? | Sau khi mở tab ở 540 px, đếm số lần chọn và cuộn để thấy biểu thức khóa trong ca duyệt đơn.           | Tối đa một lần chọn, không cuộn khi đủ bằng chứng.                                                          |
| Chuyển hàm có nhanh?   | Từ kích hoạt mục tới frame có đúng vùng tô sáng. Tách nội dung có sẵn, preview mới và mở cả khối.     | p95 dưới 100 ms khi có sẵn, dưới 300 ms với preview ngắn trên máy local. Đo riêng khối lớn.                 |
| Có đi nhầm không?      | Đối chiếu file, revision, dòng, cột và loại quan hệ với đáp án. Ghi riêng số đích đúng, thiếu và sai. | Không có lần tự nhảy sai. Ca thiếu đích phải hiển thị giới hạn. Không tính việc ẩn hết liên kết là đạt.     |
| Có làm nặng ứng dụng?  | So sánh số byte bridge, request, kích thước runtime dev, DOM và bộ nhớ sau 100 lần đổi mục.           | Hover không đọc thêm source. Không tăng hàng đợi theo số lần click. Không giữ đoạn mã của selection đã hủy. |

Để đánh giá độ dễ đọc, cho người thử thực hiện ba nhiệm vụ trên hai bản theo thứ tự luân phiên. Tìm điều kiện khóa, tìm hàm gửi API và quay về JSX. Ghi thời gian, số lần chọn sai, số lần cuộn và điểm gây nhầm. Tách kết quả người dùng khỏi thời gian render tự động.

**Bước đề xuất tiếp theo** là thực hiện [ba nhiệm vụ với người dùng](testing.md#ide-source-reader) ở bảng 540 px trước khi quyết định tích hợp. Nếu có hồi quy, tách hoàn tác phần hiển thị mới khỏi preview và hợp đồng dữ liệu, giữ lại ca test tái hiện.
