# DevAnalyst — Master plan phân tích nghiệp vụ

**Ngày chốt định hướng 18/12/2026 · Mốc tham chiếu beta.8 · Mốc đề xuất tiếp theo beta.9**

DevAnalyst giúp người mới vào dự án chọn một phần tử trên màn hình và trả lời ba câu hỏi. **Chức năng này làm gì? Điều gì quyết định kết quả? Có bằng chứng nào để kiểm tra lại?** Câu trả lời phải hữu ích ngay cả khi AI tắt.

[Quyết định Hybrid](adr/0054-hybrid-business-analysis.md) đã được thống nhất. Thứ tự triển khai, tiêu chí nghiệm thu và nhãn phiên bản dưới đây là đề xuất. Tài liệu này không khởi động triển khai, ấn định ngày phát hành hay cấp quyền publish. Các phase đã hoàn thành, [F01–F18 và Definition of Done](implementation-plan.md#definition-of-done) vẫn giữ nguyên.

| Câu hỏi                    | Hướng đã chốt                                                                                                                     |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Phục vụ ai?                | Developer, Tester và BrSE/BA dùng chung bằng chứng, mỗi vai trò có cách đọc riêng.                                                |
| Đầu tư trước vào đâu?      | Hiểu nghiệp vụ. Duy trì AI Edit và các bảo vệ hiện tại, nâng cấp chuyên sâu sau.                                                  |
| Phân tích đến đâu?         | **A** phần tử → **B** màn hình → **C** quy trình → **D** ứng dụng. Mở rộng theo nhu cầu, không quét toàn bộ source lúc khởi động. |
| AI làm gì?                 | AST xác lập quan hệ trong mã. AI diễn giải và đề xuất giả thuyết. DevAnalyst kiểm tra lại từng giả thuyết bằng nguồn được phép.   |
| Khi nào ghi nhận thực thi? | Chỉ khi người dùng bấm **Record**. Mở inspector, phân tích nền hoặc bật AI đều không khởi động phiên Record.                      |
| Sản phẩm dài hạn           | Tạo tài liệu nghiệp vụ Nhật, Việt và song ngữ có tham chiếu nguồn. Phân tích backend để nghiên cứu riêng sau.                     |

**Đọc nhanh** · [Phạm vi A–D](#2-phạm-vi-từ-a-đến-d) · [Hybrid](#3-cách-kiểm-chứng-một-kết-luận) · [Lộ trình](#4-lộ-trình-đề-xuất) · [Beta.9](#5-phạm-vi-đề-xuất-cho-beta9) · [Record](#6-record-thủ-công) · [Tài liệu Nhật–Việt](#7-từ-bằng-chứng-đến-tài-liệu) · [Đo chất lượng](#8-đo-chất-lượng-và-quyết-định-phát-hành)

## 1. Giá trị cần đạt

| Người dùng | Câu hỏi khi chọn nút duyệt đơn                          | Kết quả có thể dùng ngay                                                       |
| ---------- | ------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Developer  | Callback đến từ đâu? Thay đổi quyền ảnh hưởng chỗ nào?  | Chuỗi lời gọi, các lần kiểm tra quyền, API và liên kết đến dòng mã.            |
| Tester     | Cần chuẩn bị dữ liệu nào? Khi nào nút bị khóa?          | Bảng quyết định, trường hợp biên, nhánh lỗi và chỗ ghi kết quả thực tế.        |
| BrSE/BA    | Ai được duyệt? Sau khi duyệt màn hình thay đổi thế nào? | Quy tắc bằng ngôn ngữ nghiệp vụ, sơ đồ và câu hỏi cần xác nhận với khách hàng. |

**Nền tảng hiện có.** [Beta.8](releasing.md#010-beta8) có inspector IDE, mapping JSX, phân tích tĩnh, [sơ đồ nghiệp vụ](adr/0052-business-flow.md), [ca kiểm thử thủ công](adr/0042-manual-qa.md), dịch, AI Chat, [sửa mã có duyệt](adr/0053-edit-targets.md) và cache. [Progress](progress.md) theo dõi kết quả đã kiểm chứng. Record, truy vấn toàn ứng dụng và xuất bộ tài liệu thiết kế là mục tiêu tương lai.

**Khoảng trống đã quan sát khi tắt AI.** Trên playground, tab Nghiệp vụ tìm được điều kiện duyệt và API, nhưng phân tích theo file con dừng ở `onApprove`. Trong example, luồng thêm giỏ dừng ở `add(product)`. Khi đổi Card ↔ Table, ca QA mô tả một nút biến mất dù chức năng vẫn có ở bố cục kia. Ba trường hợp này là đầu vào để viết kiểm thử hồi quy ở mục 5.

## 2. Phạm vi từ A đến D

| Cấp               | Điểm bắt đầu                                               | Phạm vi và kết quả                                                                                                                                         | Điều kiện dừng                                                                                                                    |
| ----------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **A · Phần tử**   | Người dùng chọn nút, trường hoặc vùng JSX                  | Xác định vị trí khai báo, nơi sử dụng, props, guard, callback, hook, state, API và điều hướng liên quan.                                                   | Dừng ở quan hệ thiếu bằng chứng, ngoài quyền hoặc hết ngân sách. Nêu rõ bước cuối tìm được.                                       |
| **B · Màn hình**  | Vào route hoặc yêu cầu xem toàn màn hình                   | Dùng lại A, tổng hợp control, điều kiện ẩn/khóa, quyền, validation, nguồn dữ liệu và nhánh lỗi. Phân biệt phần đang render với phần chỉ thấy trong source. | Hủy việc lỗi thời khi chuyển route. Component lazy chưa tải được đánh dấu chưa khảo sát.                                          |
| **C · Quy trình** | Người dùng theo một thao tác sang bước kế tiếp             | Nối các bước qua dialog, callback, chuyển trạng thái và điều hướng có bằng chứng. Tách nhánh hủy, lỗi, retry và thao tác độc lập.                          | Đợi người dùng chọn nhánh khi có nhiều ứng viên. Giới hạn độ sâu, phát hiện vòng lặp và cho phép dừng.                            |
| **D · Ứng dụng**  | Người dùng truy vấn ảnh hưởng hoặc yêu cầu mở rộng chỉ mục | Tìm ngược từ API, quy tắc hay hàm đến màn hình và thao tác. Trả về phạm vi đã xét, phần chưa xét và các bằng chứng còn hiệu lực.                           | Chỉ đọc source được phép. Khi chưa biết tổng số màn hình, báo số đã khám phá và phân tích, tránh suy ra tỷ lệ bao phủ toàn dự án. |

**Khởi động và tái sử dụng.** Khởi động chỉ chuẩn bị cấu hình, bridge và dịch vụ. Khi có trang, ưu tiên phần tử được chọn, rồi công việc chuẩn bị cho các phần tử tương tác và phần còn lại. Hover đọc dữ liệu đã chuẩn bị, không gọi AI. Dùng worker có giới hạn, gộp công việc trùng, hỗ trợ hủy và trả kết quả từng phần. Đo số file đọc, thời gian, bộ nhớ và độ dài hàng đợi ở mỗi lần mở rộng.

**Ví dụ xuyên cấp.** A tìm ra `setConfirming(true)`. B tìm thấy `ConfirmDialog` nhận `open={confirming}`. C nối riêng nút đồng ý đến `handleCheckout`, rồi `createOrder` và điều hướng khi thành công. D tìm các nơi khác gọi cùng service. Bấm nút mở dialog chưa chứng minh đơn hàng đã được gửi. Xem [CartPage](../examples/react-ja/src/pages/CartPage.tsx#L58) và [useCheckout](../examples/react-ja/src/features/checkout/hooks/useCheckout.ts#L49).

## 3. Cách kiểm chứng một kết luận

```mermaid
flowchart TD
    A[Phần tử và phạm vi được phép] --> B[Mapping và phân tích AST]
    B --> C[Quan hệ có bằng chứng nguồn]
    C --> D[Quy tắc và luồng nghiệp vụ]
    C --> E{Có quyền gửi AI?}
    E -->|Có| F[Diễn giải và giả thuyết có tham chiếu]
    F --> G[Kiểm tra phạm vi, vị trí, hash và liên kết]
    G -->|Tìm được bằng chứng mới| C
    G -->|Thiếu bằng chứng| H[Giữ suy luận hoặc báo chưa xác định]
    E -->|Không| D
    I[Bấm Record rồi Stop] --> J[Quan sát riêng của phiên]
    D --> K[Đối chiếu và trình bày theo vai trò]
    H --> K
    J --> K
```

### Một nguồn bằng chứng cho các tab

Đề xuất dùng chung đồ thị quan hệ trong các package hiện có. Mỗi quan hệ lưu loại liên kết, vị trí nguồn, phạm vi sử dụng, điều kiện, mức tin cậy, thời điểm phân tích, phiên bản nguồn và trạng thái cache. Phân biệt **định nghĩa component**, **vị trí gọi JSX** và **phần tử đã chọn**. Không suy ra danh tính một dòng trong danh sách chỉ từ file và số dòng JSX.

- `VERIFIED` cần bằng chứng trực tiếp cho đúng quan hệ trong mã. Ví dụ JSX truyền `onApprove={approve}`.
- `INFERRED` dành cho cách hiểu nghiệp vụ, nhận diện ứng viên hoặc liên kết chưa đủ chắc chắn. Một lời giải thích AI có trích dẫn vẫn là diễn giải.
- `UNKNOWN` khi thiếu căn cứ, nhiều ứng viên chưa phân giải được hoặc bằng chứng bị che. Hiển thị lý do và bước người dùng có thể kiểm tra tiếp.
- Kết luận tổng hợp phải cho thấy mắt xích yếu. Bằng chứng cũ giữ nhãn stale và mất tư cách xác minh hiện tại. Sự kiện quan sát ở một phiên được trình bày riêng.

### Ranh giới Hybrid

1. Phân tích bằng AST và các quy tắc cục bộ trước. Kết quả này phải dùng được khi không có CLI, hết quota, mất mạng hoặc người dùng từ chối AI.
2. Chỉ gửi phần bằng chứng tối thiểu đã qua kiểm tra quyền. AI có thể đề xuất quan hệ với các tham chiếu được cấp. Node kiểm tra schema, phạm vi, hash và đối chiếu nội dung với source hiện tại.
3. Nếu AI gợi ý một liên kết mới, analyzer tự tìm bằng chứng trong ngân sách còn lại. Chống lặp bằng tập quan hệ đã xét và giới hạn số lượt. AI không có quyền tự đọc file, chạy lệnh, mở rộng phạm vi hay ghi mã.
4. Nếu đề xuất mâu thuẫn với source, loại đề xuất và giữ kết quả cục bộ. Khi source đổi giữa chừng, hủy kết quả lỗi thời. Không dựa riêng vào lời giải thích AI để xác lập quy tắc, kết quả kiểm thử mong đợi hay quyền truy cập.
5. Giữ các quyền độc lập theo [cấu hình hiện tại](configuration.md). Dịch tự động từ source cần AI và quyền đường dẫn. Giải thích nền cần thêm `preanalysis.backgroundAI`. [Dịch chữ runtime](adr/0044-runtime-translation-button.md) cần quyền và thao tác dịch riêng. Record không cấp quyền truyền AI. AI Edit giữ quy trình duyệt riêng.

### Trách nhiệm và cache

| Nơi thực hiện                          | Trách nhiệm dự kiến                                                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `core` và `analyzer`                   | Hợp đồng dữ liệu, mapping, suy luận tĩnh, kiểm tra nguồn và giới hạn truy vết.                                                             |
| `server`, `vite-plugin`, `next-plugin` | Điều phối theo phiên, kiểm soát đường dẫn và quyền, hủy việc cũ, tích hợp vòng đời dev server.                                             |
| `inspector`                            | Cùng một lựa chọn và bằng chứng cho Overview, Business, Source, QA và Chat. Hiển thị phạm vi và lý do khi thiếu kết quả.                   |
| `ai`                                   | CLI Claude/Codex bị giới hạn quyền, kiểm tra đầu ra, thời hạn, hủy và chuyển provider theo [chính sách](adr/0043-cli-provider-routing.md). |
| `cache` và `cli`                       | SQLite trong worker, kiểm tra hiệu lực, chẩn đoán và số liệu tổng hợp an toàn.                                                             |

Khóa tái sử dụng phải phân biệt phạm vi, vị trí gọi, hash nguồn và phụ thuộc, chính sách truy cập, phiên bản phân tích, ngôn ngữ, provider/model khi áp dụng. Khi một hook dùng chung thay đổi qua HMR, vô hiệu hóa các kết luận phụ thuộc và giữ phần không liên quan. [Cache](persistent-cache.md) không lưu giá trị form, bản ghi Record hay câu hỏi người dùng. Dữ liệu có dấu hiệu nhạy cảm phải được che hoặc bị từ chối trước khi ghi.

## 4. Lộ trình đề xuất

Mỗi hàng là một phần công việc có thể nghiệm thu riêng. Số thứ tự chỉ diễn tả quan hệ ưu tiên trong master plan. Một bản phát hành có thể chứa nhiều phần hoặc cần chia nhỏ hơn. Phạm vi đã có ở beta.8 được giữ và kiểm thử lại khi mở rộng.

| Thứ tự | Kết quả cần giao                                                          | Phụ thuộc                         | Dấu hiệu đủ để đi tiếp                                                                                                               |
| ------ | ------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 01     | Bằng chứng dùng chung, ánh xạ nơi gọi, callback, hook, Context và reducer | Nền tảng beta.8                   | Các tab chỉ về cùng nguồn. Trường hợp mơ hồ có lý do và không ghép nhầm instance.                                                    |
| 02 · A | Giải thích mục đích, vì sao ẩn/khóa, hành động và ngoại lệ của phần tử    | 01                                | Tách điều kiện có trong mã với nguyên nhân thực tế chưa biết. Truy được đường gọi và điểm dừng.                                      |
| 03 · B | Danh mục control, trường dữ liệu, sự kiện và API theo màn hình            | 01–02                             | Phân biệt Card/Table, phần tử lặp, lazy và điều kiện chưa render. Thay route không trộn dữ liệu.                                     |
| 04     | Quy tắc, validation, bảng quyết định và ma trận quyền frontend            | 02–03                             | Mỗi dòng truy được điều kiện gốc. Tách route guard, hiển thị, disabled, handler guard và quyền backend chưa xác minh.                |
| 05     | Luồng dữ liệu và chuyển trạng thái                                        | 01–04                             | Lần từ tổng tiền về toán hạng, formatter, coupon và nguồn dữ liệu. Tách hành động yêu cầu chuyển trạng thái khỏi kết quả thành công. |
| 06 · C | Workflow qua component, dialog và route                                   | 03–05                             | Đặt hàng có các bước mở, hủy, xác nhận, thành công, lỗi và kết thúc. Không gộp hành động độc lập thành một chuỗi.                    |
| 07     | Record thủ công trên trình duyệt                                          | 01, 06 và thiết kế quyền riêng tư | Chỉ bắt đầu bằng nút Record, dừng sạch, giữ hành vi host, vượt các phép thử chống rò rỉ ở mục 6.                                     |
| 08     | Đối chiếu source với một phiên Record                                     | 06–07                             | Phân biệt đã quan sát, chưa quan sát và không thể quan sát. Có thể xem mâu thuẫn mà không tự kết luận bug.                           |
| 09     | Tester chuyên sâu                                                         | 04–08                             | Sinh ca theo nhánh, biên, tổ hợp quyền và thao tác tiếp nối. Tách kỳ vọng từ đặc tả, hành vi mã nguồn và kết quả thực tế.            |
| 10     | Tài liệu cho BrSE/BA                                                      | 03–06, 09                         | Sinh được tài liệu mẫu Nhật–Việt có tham chiếu, phần chưa rõ và cảnh báo sau khi nguồn đổi.                                          |
| 11 · D | Truy vấn ngược và phân tích ảnh hưởng trên ứng dụng                       | 01–06, đo giới hạn ở quy mô lớn   | Tìm được màn hình liên quan tới một API hoặc hàm, báo phạm vi còn thiếu, hủy được và không tăng tải khởi động ngoài ngân sách.       |
| 12     | Cải thiện AI Edit                                                         | 04–06, 11                         | Trước khi sửa có danh sách ảnh hưởng, sau sửa có kết quả kiểm tra thực sự đã chạy. Giữ review, kiểm tra revision và undo.            |
| 13     | Nghiên cứu backend trong một quyết định riêng                             | Chủ dự án mở lại phạm vi          | Xác định câu hỏi, ranh giới quyền và cách kiểm thử trước khi bàn triển khai. Chưa thêm adapter hay đọc source backend.               |

**Các ưu tiên xuyên suốt** gồm tính đúng đắn, khả năng truy cập bằng bàn phím, ngôn ngữ Nhật/Việt/Anh, bảo vệ dữ liệu, hiệu năng, phục hồi lỗi và loại bỏ hoàn toàn DevAnalyst khỏi production. Sửa lỗi của tính năng đã giao vẫn tiếp tục trong khi tập trung vào nghiệp vụ.

## 5. Phạm vi đề xuất cho beta.9

**Mục tiêu** là truy được hành động từ phần tử đến nơi xử lý và cho các tab dùng cùng bằng chứng, kể cả khi AI tắt. Phiên bản đề xuất tập trung vào 01 và phần cần thiết của 02. Các ví dụ có dialog hay chuyển màn hình dùng để kiểm tra ranh giới của A. Sơ đồ workflow đầy đủ, Record, sinh tài liệu, backend và nâng cấp AI Edit ở các mốc sau.

### Thứ tự thực hiện khi được giao

1. **Đóng băng các tình huống đối chiếu.** Ghi lại phiên bản package, source đầu vào, vị trí chọn, các quan hệ đúng và những quan hệ tuyệt đối không được khẳng định. Đo kết quả hiện tại trước khi sửa.
2. **Đồng bộ bằng chứng.** So sánh kết quả phân tích theo file với ngữ cảnh nơi gọi. Chọn cùng vị trí JSX qua các tab, kiểm tra revision và loại ứng viên mâu thuẫn. Tái sử dụng đồ thị hiện có trước khi mở rộng hợp đồng công khai.
3. **Lần theo lời gọi.** Xử lý props qua nhiều tầng, đổi tên khi destructuring, hàm trả về từ hook, Context/Provider, dispatch và nhánh reducer. Thử thêm trường hợp hai provider lồng nhau, callback động và vòng gọi.
4. **Diễn giải có căn cứ.** Đọc toán tử, toán hạng, phủ định và nguồn khai báo. Đổi tên biến mà giữ nguyên logic phải giữ đúng nghĩa kỹ thuật. Nếu chưa biết ý nghĩa nghiệp vụ, giữ biểu thức gốc.
5. **Nối lại các tab và kiểm tra hồi quy.** Đối chiếu Overview, Business, Source, Tester và bằng chứng cho AI. Chạy với AI tắt trước, sau đó với provider kiểm soát được, cuối cùng mới đánh giá chất lượng model thật khi có quyền.

### Bộ nghiệm thu ban đầu

| Tình huống và điểm bắt đầu                                                                   | Quan hệ hoặc hành vi cần tìm                                                                                                           | Kết luận sai cần chặn                                                      |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [Duyệt đơn](../tests/fixtures/react-orders/src/App.tsx#L78)                                  | `BulkActions → onApprove → approve → execute → saveOrder`. Bốn điều kiện duyệt và guard trong `execute`.                               | Suy từ nút bị khóa ra chính xác điều kiện đang sai hoặc quyền phía server. |
| [Chi tiết đơn](../tests/fixtures/react-orders/src/App.tsx#L195)                              | `OrderRow → onOpen → setEditing` và quan hệ với điều kiện render `OrderDrawer`.                                                        | Gán dữ liệu hoặc danh tính của một dòng cho mọi dòng chung JSX.            |
| [保存 trong Inspector Lab](../tests/fixtures/react-orders/src/services/orders.ts#L65)        | `probeOrders` gửi `action: 'refresh'`. Khi không bận, count 3 cho phép bấm, 4 khóa, 5 ẩn.                                              | Diễn giải mọi POST đến cùng endpoint thành lưu hoặc duyệt đơn.             |
| [Thêm giỏ](../examples/react-ja/src/features/catalog/hooks/useProductCatalog.ts#L53)         | Từ `AddToCartButton` qua callback tới hook, [Context](../examples/react-ja/src/context/CartContext.tsx#L113), dispatch và nhánh `add`. | Khẳng định giỏ đã thay đổi chỉ vì tìm thấy dispatch trong source.          |
| [Áp dụng coupon](../examples/react-ja/src/features/checkout/hooks/useCheckout.ts#L21)        | Tìm liên kết giữa tra cứu coupon, cập nhật state và tính lại tổng. Tách mã không hợp lệ với lỗi request.                               | Bịa mức giảm hoặc tổng thanh toán khi thiếu dữ liệu.                       |
| [Đặt hàng](../examples/react-ja/src/pages/CartPage.tsx#L58)                                  | Nút đầu mở dialog. Nút xác nhận riêng gọi `handleCheckout`. Nhánh hủy không tạo đơn.                                                   | Nối thẳng click đầu với request tạo đơn.                                   |
| [Phân quyền](../examples/react-ja/src/App.tsx)                                               | So sánh guard route báo cáo, menu và thao tác gửi hàng ở vai trò admin/staff.                                                          | Suy ra backend chắc chắn từ chối vì frontend ẩn nút.                       |
| [Card và Table](../examples/react-ja/src/features/catalog/components/ProductResults.tsx#L19) | Hai đường render cùng chức năng. Ca QA gọi tên bố cục hoặc vị trí đang xét.                                                            | Dự đoán mất chức năng thêm giỏ khi chỉ đổi bố cục.                         |

**Tiêu chí đề xuất để chấp nhận mốc này.** Cả tám tình huống có test thực thi và đáp án được duyệt. Những quan hệ bắt buộc đều có bằng chứng, mọi kết luận sai trong bảng đều bị chặn. Không nâng mức tin cậy để giảm số `UNKNOWN`. Thay đổi một file cha, đổi nhánh render hoặc khởi động lại Vite vẫn cho đúng phạm vi. Chạy lại trên các biến thể tên biến và trường hợp không đủ dữ liệu, báo riêng phần còn thiếu.

[Example React tiếng Nhật](../examples/react-ja/README.md) cài package npm độc lập. Khi kiểm tra bản sửa local, dùng bản sao tạm cài gói đóng từ workspace hoặc fixture tích hợp riêng. Báo rõ đang thử bản npm hay bản local, không đổi nguồn cài mặc định của example.

## 6. Record thủ công

Record là tính năng tương lai. Việc theo dõi route để phục vụ inspector hiện tại vẫn hoạt động độc lập với Record. Việc chọn hướng này không bật ghi nhận trong các phiên dev hiện tại. Luồng phát triển đề xuất như sau.

| Bước           | Dữ liệu tối thiểu và điều kiện kiểm chứng                                                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1 · Thao tác  | Nút **Record** bắt đầu một phiên theo tab, có chỉ báo liên tục, **Stop** và **Xóa**. Ghi loại thao tác, tham chiếu cấu trúc và thời gian tương đối. Chỉ ghi thay đổi giao diện có thể quan sát an toàn. |
| R2 · Request   | Xem xét method, mẫu đường dẫn được phép, status và thời lượng của fetch/XHR. Loại query, fragment, ID và đường dẫn không chuẩn hóa an toàn. Nếu không thể bảo toàn hành vi host thì bỏ quan sát đó.     |
| R3 · Đối chiếu | Ghép sự kiện với bước nguồn bằng căn cứ rõ ràng. Hai request cùng endpoint hoặc đến gần nhau về thời gian có thể vẫn mơ hồ.                                                                             |
| R4 · Điều kiện | Chỉ nghiên cứu quan sát kết quả điều kiện sau khi có thiết kế riêng về quyền và chi phí. Không thu thập state, props, giá trị form hay dùng React private internals.                                    |
| R5 · So sánh   | Phân biệt đã quan sát trong phiên, chưa quan sát và không thể quan sát. Cho phép tạo bản nháp ca kiểm thử từ các bước đã chọn.                                                                          |

**Ranh giới dữ liệu.** Chỉ ghi sự kiện trong phiên đang bật. Giữ cục bộ trong bộ nhớ theo mặc định. Đặt giới hạn thời gian, dung lượng và số sự kiện trước khi triển khai. Khi hết giới hạn, dừng và báo thiếu dữ liệu. Không ghi phím nhập, giá trị form, mật khẩu, DOM text thô, cookie, token, header hay request/response body. Không tự gửi bản ghi sang AI, lưu SQLite hoặc xuất ra ngoài. Bất kỳ mở rộng nào cần quyết định quyền riêng biệt.

**Nghiệm thu.** Kiểm thử trước, trong và sau khi Record, nhiều tab, route đổi, request song song, lỗi mạng, HMR và teardown. Stop, tắt inspector, mất kết nối hoặc rời phiên phải ngừng thu thập và gỡ hook. Sau khi tải lại trang, người dùng phải bấm Record để bắt đầu phiên mới. Dùng dữ liệu giả đánh dấu để phát hiện rò rỉ trong sự kiện, bridge, log, cache và yêu cầu AI. So sánh hành vi ứng dụng với bản chạy không gắn công cụ.

## 7. Từ bằng chứng đến tài liệu

Ưu tiên mẫu thiết kế màn hình và ca kiểm thử song ngữ trên cùng quy trình đặt hàng. Mỗi mục có ID, màn hình và phạm vi, tiếng Nhật gốc nếu có, diễn giải tiếng Việt, nguồn và revision, thời điểm, độ tin cậy và câu hỏi chưa giải quyết. Tách yêu cầu được cung cấp, hành vi suy ra từ mã và kết quả quan sát. Cần người phụ trách xác nhận trước khi coi bản nháp là đặc tả chính thức.

| Nhóm đầu ra dự kiến  | Tài liệu                                                                                         | Nguồn chính                                                |
| -------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Màn hình             | 画面設計書 · Thiết kế màn hình, 項目定義書 · Định nghĩa trường, イベント一覧 · Danh sách sự kiện | A, B và từ điển dự án                                      |
| Nghiệp vụ            | 業務ルール一覧 · Quy tắc, 権限一覧 · Phân quyền, 処理フロー · Luồng xử lý                        | B, C và các điều kiện đã truy vết                          |
| Tích hợp và thay đổi | API一覧 · Danh sách API, 影響調査報告書 · Báo cáo ảnh hưởng                                      | Lời gọi frontend và truy vấn ngược theo phạm vi đã xét     |
| Kiểm thử             | テスト仕様書 · Đặc tả kiểm thử, テスト結果報告書 · Kết quả kiểm thử                              | Ca kiểm thử, kết quả tester xác nhận và quan sát được chọn |

Đề xuất thử Markdown và Mermaid trước để review thay đổi. Chọn mẫu Excel/Word sau khi đối chiếu với tài liệu thật được phép dùng. Khi source đổi, đánh dấu mục liên quan cần xem lại, giữ phần người dùng đã sửa và phân biệt bản dịch với nguyên văn. Chưa mặc định lưu ghi chú QA hoặc phiên Record.

## 8. Đo chất lượng và quyết định phát hành

### Đo trên cùng bộ dữ liệu trước và sau thay đổi

| Khía cạnh            | Cách đo                                                                                                                                        | Tín hiệu cần xử lý                                                                              |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Độ chính xác         | Số quan hệ đúng trên số quan hệ đã khẳng định. Báo riêng mapping, handler, state, API, điều kiện và navigation.                                | Gán sai instance, bịa endpoint, coi suy luận là `VERIFIED`.                                     |
| Độ bao phủ           | Số quan hệ đúng tìm được trên tổng quan hệ trong đáp án. Đếm `UNKNOWN`, kết quả một phần và lý do.                                             | Mất callback hoặc tăng độ chính xác do chỉ trả lời các mẫu dễ.                                  |
| Nhất quán            | So sánh các tab trên cùng selection, phạm vi và revision. Đối chiếu kết quả khi cache trống, bộ nhớ có sẵn và sau restart.                     | Hai tab khẳng định trái nhau, sử dụng bằng chứng cũ hoặc trộn hai vị trí gọi.                   |
| Chất lượng nghiệp vụ | Developer và QA/BrSE đánh giá độc lập tính đúng nghĩa, trích dẫn, thiếu nhánh và khả năng làm theo. Tách AI tắt, fixture và model thật.        | Ca QA báo sai, bản dịch làm đổi quy tắc hoặc trả lời không có căn cứ.                           |
| Hiệu năng            | Đo khởi động, lần chọn đầu, lần có cache, HMR, hủy route, nhiều tab và phiên dài. Báo p50/p95, số mẫu, bộ nhớ, file đọc và queue.              | Quét toàn repo khi khởi động, chặn tương tác, tăng tài nguyên kéo dài.                          |
| AI và quyền riêng tư | Đếm yêu cầu theo tác vụ, số lần dùng cache, hủy và chuyển provider bằng metadata an toàn. Thử mất CLI, quota, offline và đường dẫn bị từ chối. | Hover gọi AI, truyền vượt quyền, lộ dữ liệu, ghi nhận ngoài phiên hoặc làm app ngừng hoạt động. |

Mục tiêu phản hồi có cache dưới 100 ms lấy từ [tiêu chí hoàn thành](implementation-plan.md#definition-of-done). Ghi riêng thời gian tra SQLite, từ chọn tới AST sẵn sàng và tới khi panel hiển thị. Không dùng thời gian một bước thay cho toàn bộ trải nghiệm. Lưu điều kiện đo, phiên bản app/CLI, quy mô source, trạng thái cache và số lần lặp. Chốt ngân sách hồi quy sau khi có số liệu ban đầu.

### Điều kiện phát hành

- Giữ [hai tích hợp đã được phép](frameworks.md#verified-envelope). Dùng React + Vite làm hành trình chính. Với Next.js + React, kiểm tra cả Webpack và Turbopack khi thay logic dùng chung. Tôn trọng ranh giới client/server, trả `UNKNOWN` khi thiếu bằng chứng client.
- Áp dụng [chính sách kiểm thử](testing.md) cho chín package và hai playground. Với thay đổi triển khai, chạy `pnpm check`, Chromium E2E liên quan, kiểm tra app thật, HMR, production exclusion, quyền riêng tư và khả năng phục hồi. Ghi rõ các phần bỏ qua hoặc chưa chạy.
- Giữ yêu cầu F01–F18. Đối chiếu độ chính xác theo A–D, kiểm thử keyboard, focus, theme, zoom, màn hình nhỏ và lỗi bridge. Bằng chứng từ fixture không thay thế đánh giá AI đã xác thực trên ca có đáp án.
- Báo rõ phạm vi hỗ trợ, giới hạn, hiệu năng và phương án quay lại khi có hồi quy. Tuân thủ [quy trình phát hành](releasing.md) cho MIT và `@devanalyst/*`. Root và playground vẫn private. Mỗi lần publish cần chủ dự án cho phép riêng.

### Những quyết định còn mở

| Khi nào                       | Cần xác định bằng dữ liệu nào?                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Trước triển khai beta.9       | Chốt đáp án và biến thể kiểm thử, đo hiện trạng, xác định thay đổi nhỏ nhất cho hợp đồng bằng chứng.         |
| Trước Record                  | Chốt danh sách metadata, thời hạn, giới hạn sự kiện, xử lý URL và cách chứng minh hook không ảnh hưởng app.  |
| Trước tạo tài liệu            | Chọn mẫu Nhật–Việt đại diện, người duyệt nội dung, phạm vi lưu cục bộ và quy tắc cập nhật khi nguồn đổi.     |
| Trước phân tích toàn ứng dụng | Dùng dự án lớn được phép để đo ngân sách đọc, bộ nhớ, độ trễ và xác định khi nào có thể tuyên bố đủ phạm vi. |

**Bước tiếp theo** là tách mục 5 thành implementation plan riêng cho beta.9 với bộ đáp án, thứ tự thay đổi package, kiểm thử và cách quay lại. Không cần chờ quyết định về backend để kiểm chứng luồng frontend.
