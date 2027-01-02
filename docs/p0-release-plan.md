# DevAnalyst · Kế hoạch P0 trước v0.1.0

Đề xuất ngày 27/12/2026, lấy `master` tại `6f0ba3b` làm mốc. Mục tiêu là giúp developer đi từ phần tử trên màn hình tới đúng source, đối chiếu quy tắc nghiệp vụ và chạy test đã duyệt, kể cả khi ứng dụng có nhiều tầng component hoặc đang cập nhật qua HMR.

**M0 và A1 đã triển khai, chủ dự án đã duyệt đáp án M0. A2 đã triển khai** theo [ADR 0096](adr/0096-approved-rule-comparison.md) và [ADR 0097](adr/0097-request-trace-evidence.md). **Phần đầu của B đã xong**, gồm form gọi callback theo [ADR 0094](adr/0094-callback-form-tests.md). C1 đã triển khai theo [ADR 0095](adr/0095-slow-analysis-recovery.md). Các ngưỡng, thời lượng và cỡ mẫu bên dưới là đề xuất. Xem [tiến độ](progress.md) để biết kết quả thực tế. Triển khai tiếp, dùng dự án ngoài repo, gửi dữ liệu tới AI và phát hành từng phiên bản cần đúng phạm vi được chủ dự án cho phép.

## Phạm vi đã chốt ngày 31/12/2026

Chủ dự án đồng ý ngừng thêm tính năng cho tới v0.1.0 và chuyển phần còn lại của nhóm B sang v0.2. Phần này gồm form tự gọi API (B5), dữ liệu có sẵn cho Redux và React Query (B2), chọn đúng hàng trong Table và mở lại sau khi hủy (B4). Các mục này không nằm trong [F01–F18](implementation-plan.md#required-feature-coverage). Ngưỡng 9/12 tương tác của nhóm B vì vậy không còn là điều kiện của v0.1.0, và tài liệu của bản chính thức phải nêu rõ giới hạn này.

Beta.13 đã phát hành với các lỗi đã sửa sau lần thử trên ứng dụng thật. [Ghi nhận phát hành](releasing.md#010-beta13)

Các bước còn lại:

1. Đo lại C2 và đưa lần mở đầu tiên về dưới 1 giây ở p95. Mốc gần nhất là 1.262,5 ms trên [bộ đối chứng M0](p0-baseline.md).
2. Chạy bài chịu tải ba worker của C1, hoàn thành C3 và thêm Windows vào Full verification.
3. Sửa lỗi mất phân tích sau khi khởi động lại dev server Next.js dùng webpack, xem [ghi chú beta.13](releasing.md#010-beta13). Thử thêm một dự án Next.js và một dự án nhiều form, chạy bốn quy tắc giữ riêng.
4. Phát hành bản ứng viên cho 3–5 người dùng một tuần trong việc thật và chỉ sửa lỗi. Chưa chốt người tham gia.
5. Phát hành v0.1.0 nếu không còn lỗi thuộc nhóm **Tạm dừng** ở [D3](#d3--quyết-định).

## Thứ tự thực hiện

| Mốc | Công việc                                                        | Phụ thuộc                          | Ước lượng | Bằng chứng để chuyển bước                                             |
| --- | ---------------------------------------------------------------- | ---------------------------------- | --------- | --------------------------------------------------------------------- |
| M0  | Chốt mẫu, đáp án, cách đo và bản đối chứng                       | Quyền dùng dữ liệu thử             | 2–3 ngày  | Danh sách ca cố định, kết quả ban đầu và cách tái hiện                |
| A1  | Tìm khoảng trống theo quy tắc và nhánh                           | M0                                 | 3–5 ngày  | Chỉ đúng ca thiếu, nhánh chưa chạy và dữ liệu chưa xác định           |
| A2  | Đối chiếu quy tắc với source, kiểm tra sai biên và đường gọi API | A1                                 | 4–6 ngày  | Ca phản ví dụ thất bại trước khi sửa fixture và đạt sau khi sửa       |
| B   | Mở rộng component test trên form và thư viện UI                  | M0, dùng báo cáo A1 khi nghiệm thu | 8–12 ngày | Bản nháp chạy từ Inspector trên component thật, bắt được lỗi chủ đích |
| C   | Phục hồi, hiệu năng và khả năng truy cập                         | M0, đo lại sau A và B              | 5–8 ngày  | Báo cáo độ trễ, bộ nhớ, HMR, mất kết nối và bàn phím                  |
| D   | Thử nghiệm độc lập và chuẩn bị ứng viên                          | A, B, C đạt                        | 4–6 ngày  | Ma trận ba dự án, F01–F18 và hồ sơ quyết định phát hành               |

Tổng dự kiến **26–40 ngày công** cho một kỹ sư, chưa tính thời gian chờ quyền truy cập, người duyệt và xử lý lỗi mới. Bắt đầu bằng M0 rồi A1. Có thể tái hiện lỗi C ngay trong M0. Mỗi hàng nên tách thành các PR nhỏ theo đầu ra bên dưới. Ghi kết quả và sai lệch sau mỗi PR vào [tiến độ](progress.md).

Bốn nhóm A–D bao quát các rủi ro trước phát hành. Trong [danh sách cải tiến Tests](remaining-limitations.md), nhóm A tiếp tục đúng thứ tự mục 6 → 2 → 5. Tận dụng nhập Markdown/JSON, kiểm tra lỗi giả lập và mock theo endpoint đã có ở mục 1, 3, 4. Nhóm B đưa một phần việc từng xếp P1 lên trước bản chính thức vì hạn chế quan sát được trên ứng dụng admin. Excel, Record & Replay, backend và framework khác nằm ngoài đợt này.

## M0 · Chốt dữ liệu và đo hiện trạng

Xem [bộ đối chứng M0](p0-baseline.md) cho lần đo trên playground và fixture theo lựa chọn của chủ dự án. Chủ dự án đã duyệt đáp án ngày 29/12/2026.

1. **Kỹ sư phụ trách** ghi SHA, hệ điều hành, CPU/RAM, Node, pnpm, trình duyệt, bundler, phiên bản thư viện, cấu hình AI và quy mô dự án. Cố định các phiên bản trong mỗi cặp trước/sau. Bắt đầu với AI tắt và dữ liệu tổng hợp.
2. **QA và người phụ trách nghiệp vụ** chọn trước 12 quy tắc có ID, phiên bản và đáp án độc lập. Mỗi quy tắc có ca hợp lệ, ca sai và ca biên nếu áp dụng được. Chia theo hàm để tuân thủ giới hạn 12 ca mỗi đích. Dùng 8 quy tắc để phát triển và giữ riêng 4 quy tắc tới vòng D để kiểm tra khả năng áp dụng cho ca mới.
3. **QA** chọn trước 12 tương tác component trên hai ứng dụng Vite, mỗi ứng dụng 6 tương tác. Ghi tên loại control, hành vi mong đợi, trạng thái provider và cách gây lỗi có thể đảo ngược trên bản sao. Chốt cả ca khó. Theo dõi từ bước phát hiện tới assertion cuối cùng.
4. **Kỹ sư kiểm thử** tái hiện một test xanh nhưng bỏ lọt lỗi, một component chưa sinh được test và một lần phân tích trả về sau timeout. Chạy quy trình hiệu năng nhóm C trước thay đổi. Ghi cả ca thiếu kết quả và lý do.

Mốc tham chiếu trong [thử nghiệm admin](progress.md) là 446/677 hàm export được nhận diện và 0 component khớp mẫu trong 1.055 file TSX. Số file TSX không phải số component. Đo lại trên cùng snapshot nếu được phép. Nếu đổi dự án, lập mốc mới và giữ riêng hai bộ số liệu.

Mỗi ca cần mã ca, dự án ẩn danh, phiên bản, điều kiện đầu, thao tác, đáp án đã duyệt, kết quả thực tế, trạng thái, thời điểm, trạng thái cache và đường dẫn tới bằng chứng được phép chia sẻ. Dùng fixture riêng để kiểm tra lỗi. Chỉ đưa dữ liệu tổng hợp hoặc số liệu đã lược bỏ thông tin riêng tư vào repo.

## A · Độ tin cậy của test

### A1 · Quy tắc nào chưa có assertion, nhánh nào chưa chạy?

Xem [cách đọc báo cáo](inspector-ui.md#đọc-khoảng-trống-theo-quy-tắc-và-nhánh) và [quyết định về dữ liệu](adr/0093-rule-and-branch-gaps.md).

- **PR A1.1 — Theo dõi từng ví dụ.** Trong tab Tests, nối ID và phiên bản quy tắc với các ví dụ đã duyệt, ID ca và kết quả chạy đúng file. Hiển thị số ví dụ có đáp án, đã xác nhận, đã chạy, đạt và lỗi. Giữ riêng ca thiếu đáp án, bị bỏ qua hoặc bị giới hạn. Chỉ tính đủ khi mọi ví dụ cần thiết đều có assertion tương ứng và kết quả hợp lệ.
- **PR A1.2 — Định vị nhánh.** [Runner](../packages/server/src/test-runner.ts) hiện đọc `json-summary`. Đánh giá báo cáo V8 chi tiết cho Vitest và Jest trong phạm vi từng runner hỗ trợ. Xác thực file, revision, source map, kích thước và vị trí trước khi liên kết tới Source. Chỉ chuyển dữ liệu vị trí và số đếm cần thiết qua hợp đồng đã kiểm tra. Xóa báo cáo tạm. Ghi ADR khi thay đổi ranh giới dữ liệu của [ADR 0083](adr/0083-inspector-testing.md).
- **PR A1.3 — Ngăn kết luận sai.** Đổi input, đáp án, phiên bản quy tắc, nguồn hoặc dependency phải làm mất hiệu lực kết quả liên quan. Kiểm tra ca gộp nhiều ID và ca merge bỏ qua assertion tương đương. Nếu mất liên kết đáng tin cậy, hiển thị chưa xác định. Thiếu provider, báo cáo hỏng hoặc source map mơ hồ cũng phải có lý do cụ thể.

**Nghiệm thu** bằng một fixture có ba quy tắc. Một quy tắc đạt đủ, một thiếu đúng một ví dụ, một chưa có đáp án. Cho suite chạy xanh và kiểm tra báo cáo vẫn liệt kê hai khoảng trống. Thêm một nhánh chưa chạy và một nhánh đã chạy nhưng thiếu assertion cho kết quả cần kiểm tra. Chỉ nhánh đầu xuất hiện trong danh sách chưa chạy. Đối chiếu mọi vị trí với file gốc. Đổi source khi đang chạy rồi xác nhận kết quả cũ bị loại. Với báo cáo tổng hợp của cả file, giữ quan hệ giữa từng ca và từng nhánh ở mức chưa xác định nếu thiếu dấu vết thực thi riêng.

### A2 · Tìm phản ví dụ và truy vết tới source

- **PR A2.1 — So sánh có giới hạn.** Bắt đầu từ ví dụ có cấu trúc đã duyệt và các phép so sánh số, boolean, điều kiện kết hợp mà AST xác định được. Tách kỳ vọng do người duyệt cung cấp, kết quả suy ra và kết quả thực thi. Với văn bản tự do hoặc nhiều cách diễn giải, yêu cầu người duyệt bổ sung ví dụ. Chỉ chạy sau khi có quyền và xác nhận tương ứng.
- **PR A2.2 — Kiểm tra biên.** Dùng fixture sau với đơn vị đồng. Chỉ ra ví dụ mâu thuẫn, toán tử và vị trí có bằng chứng. Giữ nguyên đáp án khi người dùng tạo lại draft. Thêm ca đảo điều kiện, bỏ kiểm tra quyền và cộng nhầm đơn đang xử lý.

| Mã quy tắc |     Đầu vào | Kỳ vọng đã duyệt | Với điều kiện sai `amount > 100000000` |
| ---------- | ----------: | ---------------- | -------------------------------------- |
| APPROVE v1 |  99.999.999 | Từ chối          | Đạt                                    |
| APPROVE v1 | 100.000.000 | Cho phép         | Thất bại                               |
| APPROVE v1 | 100.000.001 | Cho phép         | Đạt                                    |

- **PR A2.3 — Truy vết API.** Dùng cặp fixture có cùng nút nhưng khác handler. Lần qua hook, wrapper, Axios instance và interceptor. Kiểm tra endpoint literal, đoạn động và hai request đồng thời. Ghi `VERIFIED` cho quan hệ tĩnh có bằng chứng, `INFERRED` cho đường gọi suy ra và `UNKNOWN` khi thiếu dữ liệu. Kèm vị trí, thời điểm và cache. Không suy ra backend đã lưu dữ liệu từ một HTTP 201.

**Nghiệm thu** khi cả bốn lỗi chủ đích làm đúng ca tương ứng thất bại, bản sửa fixture đưa các ca về xanh và không có endpoint bịa trong đối chứng âm. Sau khi Vitest đạt, kiểm tra riêng một suite yếu và một suite đã thêm ca biên bằng [cơ chế thử lỗi](adr/0089-fault-detection-checks.md). Báo riêng lỗi lọt, biến thể có thể tương đương, timeout, lỗi chạy và ca chưa chạy. Giữ giới hạn 12 biến thể trên hàm đồng bộ độc lập và xác nhận riêng từng lượt kiểm tra.

## B · Component test dùng được trên ứng dụng thật

Ưu tiên lát cắt hoàn chỉnh đầu tiên từ Select trong form đến callback và request đã mock. Kế thừa [mẫu control](adr/0087-control-tests-and-workflow-handoff.md) và [bảng phản hồi](adr/0092-endpoint-response-tables.md). Dùng Vitest cho component. Chạy lại mẫu nút, input và form hiện có sau mỗi thay đổi.

| PR  | Phạm vi                                                                                         | Cặp kiểm tra bắt buộc                                                                                                     |
| --- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| B1  | Nhận diện control, props, handler và provider cần thiết. Báo lý do khi dừng.                    | Hai nút cùng nhãn trong hai hàng phải chọn đúng hàng. Khi mơ hồ, dừng sinh test và chỉ ra phần cần cấu hình.              |
| B2  | Dữ liệu tổng hợp cho Redux, React Query và router. Tạo store và client mới cho từng ca.         | Lần lượt render trạng thái tải, có dữ liệu và lỗi. Đảo thứ tự chạy vẫn cho cùng kết quả.                                  |
| B3  | Form nhiều trường với React Hook Form và Ant Design Select. Kiểm tra phụ thuộc giữa hai trường. | Input sai hiển thị lỗi và chặn submit. Sửa đúng thì callback nhận đúng dữ liệu và request chạy đúng một lần.              |
| B4  | Modal, Table, DatePicker và portal. Cố định ngày, múi giờ và bản ghi thử.                       | Chọn đúng hàng, mở modal, kiểm tra ngày biên, hủy rồi mở lại, xác nhận. Phát hiện lỗi chọn nhầm hàng hoặc giữ dữ liệu cũ. |
| B5  | Kết hợp fetch/Axios với form và provider. Kiểm tra method, query, body và số lần gọi.           | Giả lập 422 rồi 201, timeout và retry. Sai body, gọi thừa hoặc request ngoài bảng phải làm test thất bại.                 |

**Tình trạng ngày 28/12/2026.** Lát cắt đầu gồm form React Hook Form gọi callback, kể cả trong modal. Trên bản sao web admin, 13/14 modal loại này sinh được test chạy đạt mà không sửa tay, bắt được 39/39 lỗi cố ý. Phần này đáp ứng validation và Select của B3, cùng modal, DatePicker và portal của B4. Còn lại là form tự gọi API (B5), dữ liệu có sẵn cho React Query (B2), chọn đúng hàng trong Table và mở lại sau khi hủy (B4). Ngưỡng 9/12 tương tác trên hai ứng dụng chưa được đo.

Chỉ nhận cấu hình có kiểu và dữ liệu giả đã kiểm tra. Giữ quyền tạo, ghép và chạy tách biệt. Kiểm tra trên bản sao có lưu lượng ra ngoài bị chặn độc lập với mock. Dùng fixture tổng hợp cho lỗi chủ đích và chạy theo quyền của môi trường thử. Không lấy giá trị đang nhập từ DOM để tạo dữ liệu.

**Ngưỡng đề xuất** là toàn bộ cặp kiểm tra B1–B5 đạt trên fixture, ít nhất 9/12 tương tác thực tế chạy được từ bản nháp với tối thiểu 4/6 ở mỗi ứng dụng. Chỉ tính ca có thể cấu hình bằng UI, chạy được với dữ liệu đúng và bắt được lỗi tương ứng mà không sửa tay mã test. Ghi riêng số phát hiện, sinh được, chạy được và bắt lỗi. Ca còn lại phải có lý do rõ ràng. Chọn nhầm control, báo xanh sai hoặc gửi request thật ngoài dự kiến đều chặn phát hành.

## C · Phục hồi, hiệu năng và khả năng truy cập

### C1 · Khắc phục lỗi Source Reader trống

1. Cho worker trả chậm hơn thời hạn chờ hiện tại khoảng 6 giây. Xác nhận trạng thái chờ chuyển sang thông báo cụ thể, có thao tác thử lại bằng chuột và bàn phím mà không cần chọn lại phần tử.
2. Khi thử lại, xác thực selection, route và revision. Hủy tác vụ cũ hoặc bỏ qua phản hồi muộn. Đổi từ A sang B, HMR file cha và chuyển route trong lúc chờ. Chỉ cho phép kết quả của lượt đang hoạt động xuất hiện.
3. Ngắt bridge, restart server, xoay token và kết nối lại với số lần thử có giới hạn. Kiểm tra trạng thái sau khi hết lượt. Đảm bảo thao tác ghi, Undo, chạy test và gửi AI cần duyệt không tự phát lại.
4. Thử lỗi biên dịch rồi sửa, thao tác Undo hai file khi có thay đổi ngoài và lỗi thay thế file trên Windows. Giữ nguyên thay đổi của người dùng, báo rõ khi rollback chỉ thành công một phần.

**Nghiệm thu** bằng 30 lần lặp ca timeout và đổi selection cho từng cấu hình Vite, Next webpack và Next Turbopack. Thêm một lượt chạy chịu tải ba worker để tái hiện điều kiện cũ. Không chấp nhận panel trống vô thời hạn, bằng chứng sai revision hoặc thao tác thực hiện hai lần. Ghi riêng reload do webpack theo [ADR 0075](adr/0075-navigation-after-save.md).

### C2 · Đo từ thao tác tới kết quả trên màn hình

Chạy từng benchmark riêng, cùng máy và cấu hình, AI tắt. So bản gốc và ứng viên xen kẽ. Tính p50 và p95 theo thứ hạng gần nhất cho từng dự án, bundler và số tab. Đo từ Alt+Click tới khung hình hiển thị đúng nguồn, gồm thời gian chờ. Ghi riêng số timeout, thiếu kết quả và sai revision bên cạnh mẫu thành công.

| Kịch bản  | Cách lấy mẫu đề xuất                                                                                            | Điều kiện đề xuất                                                                                                             |
| --------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Lần đầu   | 30 phiên mới, cache trống, server sẵn sàng. Ghi riêng thời gian khởi động.                                      | p95 dưới 1 giây                                                                                                               |
| Có cache  | 50 lượt mỗi cấu hình 1, 2 và 4 tab, cùng revision                                                               | p95 dưới 100 ms ở từng cấu hình                                                                                               |
| HMR       | 30 lần lưu xen kẽ component và dependency. Đo tới DOM mới và tới source khớp.                                   | Không hiển thị kết quả cũ như kết quả hiện hành. Ghi p95 cho cả hai mốc.                                                      |
| Phiên dài | 60 phút lặp cùng chuỗi mở, đổi route, đóng, cập nhật. Đo RSS, heap, CPU, số worker, cache và hàng đợi mỗi phút. | Worker và hàng đợi về mức nghỉ. Cache trong giới hạn. Trung vị RSS 10 phút cuối tăng tối đa 15% so với phút 11–20 ở cùng tải. |

Dùng `pnpm benchmark:screen` và `pnpm benchmark:beta9` làm đối chứng trong phạm vi hiện có. Bổ sung phép đo trình duyệt cho các kịch bản còn thiếu. Nếu mục tiêu trượt, ghi trace đã lọc dữ liệu, tách thời gian chờ worker, AST, bridge và render rồi đo lại cùng mẫu sau sửa.

### C3 · Kiểm tra trải nghiệm

Đi hết luồng chọn phần tử, đọc source, duyệt ca, hủy, thử lại và đóng bằng bàn phím. Kiểm tra focus khi mở/đóng, trình đọc màn hình với trạng thái chờ và lỗi, theme sáng/tối, zoom 200%, panel hẹp 320 px, tiếng Việt/Anh/Nhật. Xác nhận ứng dụng chủ nhận click, nhập liệu và phím tắt bình thường khi tắt kiểm tra. Mở VS Code và Cursor thật tại đúng file, dòng, cột và thử khi editor vắng mặt. Lưu kết quả thủ công riêng cho từng môi trường.

## D · Nghiệm thu độc lập và quyết định phát hành

### D1 · Thử trên ba dự án được phép sử dụng

| Dự án                   | Luồng cần hoàn thành                                            | Đối chứng                                                                        |
| ----------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| React + Vite admin      | Table → Modal → Select → hàm nghiệp vụ → test                   | Đổi hàng, khóa nút, thiếu quyền, ngày đúng biên                                  |
| React + Vite nhiều form | Form → hook → API → sửa dữ liệu → gửi lại                       | Validation liên trường, 422 rồi 201, sai body                                    |
| Next.js + React         | Cùng luồng client trên webpack và Turbopack, điều hướng rồi HMR | Đổi props từ cha, lazy load, mất kết nối, giới hạn quan sát tại ranh giới server |

QA chạy bốn quy tắc giữ riêng ở M0, xác nhận đáp án và dẫn chứng trước khi xem kết quả tự động. Đối chiếu cả 12 quy tắc trên bản đúng và bản có lỗi đã biết. Mục tiêu là mọi ví dụ đã duyệt đạt trên bản đúng và mỗi lỗi chủ đích đều làm ít nhất một ca liên quan thất bại. Tính riêng lỗi thiết lập môi trường.

Đề xuất mời 5 người chưa tham gia triển khai tìm handler, giải thích điều kiện khóa và tạo một ca biên. Mục tiêu ít nhất 4/5 người hoàn thành từng nhiệm vụ mà không cần hướng dẫn trực tiếp. Ghi thời gian, lần chọn sai và điểm mắc kẹt. Thiếu quyền truy cập dự án hoặc thiếu người thử phải ghi là chưa kiểm chứng.

Với AI, dùng CLI giả cho hồi quy quyền, timeout và hủy. Khi có sự đồng ý gửi dữ liệu, người hiểu nghiệp vụ đối chiếu bản dịch, câu trả lời và trích dẫn của từng provider được công bố trên bộ ca đã duyệt, gồm cả trường hợp thiếu bằng chứng. Ghi model, phiên bản, số câu đúng, sai, thiếu căn cứ và từ chối kết luận đúng chỗ. Mọi khẳng định sai về quyền hoặc giao dịch phải được xử lý trước khi đề xuất phát hành. Việc phát triển AI ngoài phạm vi đang tạm dừng cần quyết định riêng của chủ dự án.

### D2 · Kiểm tra ứng viên

Theo [quy định kiểm thử](testing.md), mỗi PR triển khai chạy `pnpm check` và E2E liên quan. Khi thay đổi phần dùng chung, kiểm tra cả hai bundler Next.js và Vite. Trước khi chốt ứng viên, chạy lần lượt ở workspace sạch với Node được hỗ trợ và pnpm 10.33.0. Dừng watcher trước `test:independent` vì lệnh này xóa các thư mục dist sinh tự động.

```sh
pnpm install --frozen-lockfile
pnpm test:independent
pnpm check
pnpm test:e2e --workers=1
```

- [ ] Lập bảng từng dòng [F01–F18 và Definition of Done](implementation-plan.md#definition-of-done) có SHA, môi trường, phép thử, kết quả, lý do skip và người xác nhận. Mọi lỗi tái hiện được có test hồi quy và kết quả chạy lại.
- [ ] Cài chín tarball ứng viên vào consumer sạch. Thử hướng dẫn cài mới và nâng cấp từ beta.10, CLI doctor, editor, public exports và các phiên bản phụ thuộc nội bộ. Tách kết quả package local khỏi example dùng npm.
- [ ] Kiểm tra production trên Vite và hai bundler Next.js. Quét Inspector, AI bridge, endpoint phát triển, token và đường dẫn cục bộ. Thử ứng dụng chủ khi AI tắt, CLI lỗi, cache hỏng và HMR đang chạy.
- [ ] Xác minh MIT, phạm vi `@devanalyst/*`, quyền npm và trusted publishing cho cả chín package. Root và hai playground giữ private. Kiểm tra version, changelog và tag dự kiến. Cả chín manifest hiện dùng `latest`, nên phải chốt riêng kênh phân phối nếu muốn giới hạn người dùng RC.
- [ ] Theo [quy trình phát hành](releasing.md), kiểm tra CI và [Full verification](../.github/workflows/full-verification.yml) trên đúng commit dự kiến gắn tag sau khi cập nhật version. Đối chiếu ba phiên bản Node và sáu cấu hình framework. Nếu commit thay đổi, kiểm tra lại ứng viên mới.

### D3 · Quyết định

**Đề xuất phát hành** khi từng nhóm A–D có bằng chứng đạt tiêu chí đã chốt, mọi dòng bắt buộc có kết quả, tài liệu nêu đúng giới hạn và người phụ trách đã duyệt. Từng phiên bản cần phê duyệt phát hành riêng theo [hướng dẫn release](releasing.md).

**Tạm dừng** khi thiếu bằng chứng bắt buộc, CI lỗi, báo xanh sai, sai source, ảnh hưởng ứng dụng chủ, mất dữ liệu, vượt quyền hoặc lộ thông tin. Ghi mã ca, người xử lý, cách tái hiện, phạm vi ảnh hưởng và phép thử lại. Nếu ngưỡng đề xuất cần điều chỉnh, ghi lý do và quyết định trước vòng đo mới. Không đổi mẫu để loại ca thất bại.
