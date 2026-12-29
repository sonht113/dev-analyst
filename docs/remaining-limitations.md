# DevAnalyst — Những hạn chế còn lại và thứ tự ưu tiên

Đánh giá ngày 24/12/2026 tại commit `67e79c4` trên nhánh `sonht113/feat/24-12`, có cập nhật sau khi thêm nhập đặc tả và kiểm tra khả năng bắt lỗi. Tài liệu phản ánh mã trong workspace ở thời điểm đánh giá. Các mục P0–P3 bên dưới là đề xuất cho đợt tiếp theo. Những đợt phát triển trước cũng dùng tên P0–P2 và đã được ghi trong [tiến độ dự án](progress.md).

## Kết luận cho nhóm phát triển

DevAnalyst hữu ích nhất khi developer hoặc QA cần đi từ một phần tử trên màn hình đến JSX, điều kiện, handler, API liên quan và một bộ ca kiểm thử ban đầu. **Rủi ro lớn nhất là test có thể chạy xanh trong khi quy tắc nghiệp vụ vẫn sai.** Nếu cả code và kết quả mong đợi cùng xuất phát từ một cách hiểu sai, test chỉ giúp giữ nguyên hành vi đó.

**Đánh giá chủ quan về mức sẵn sàng cho doanh nghiệp là 6,5/10.** Điểm mạnh là khả năng truy vết có dẫn chứng, tạo test cục bộ khi tắt AI và cho người dùng duyệt trước khi ghi hoặc chạy. Điểm trừ lớn nhất là thiếu nguồn kỳ vọng độc lập có thể tái sử dụng, thiếu bằng chứng về khả năng bắt lỗi và ít dữ liệu từ dự án thực tế. Đây là nhận định kỹ thuật, chưa có khảo sát người dùng hay thang điểm chuẩn hóa.

| Nhu cầu                                                                    | Khuyến nghị hiện tại                                                                                              |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Đọc code, điều tra một nút hoặc rà soát thay đổi trong PR                  | Có thể dùng hằng ngày. Kiểm tra vị trí JSX, chuỗi gọi hàm và mức độ chắc chắn của từng kết luận.                  |
| Tạo Unit Test, Component Test hoặc kịch bản Playwright                     | Dùng làm bản nháp. Đối chiếu kỳ vọng với PM/QA, bổ sung dữ liệu và chạy trong môi trường thử nghiệm.              |
| Quyết định phát hành, xác nhận phân quyền hoặc tính đúng đắn của giao dịch | Cần bộ kiểm thử độc lập và bằng chứng từ hệ thống đích. Một báo cáo xanh từ Inspector chưa đủ để duyệt phát hành. |

## Bằng chứng và phạm vi kiểm chứng

Các số liệu dưới đây đến từ đợt kiểm tra trước khi lập tài liệu. Báo cáo thử nghiệm trên bản sao web admin được lưu cục bộ ngoài repo. Tài liệu chỉ ghi số liệu tổng hợp để tránh đưa mã nguồn, đường dẫn máy cá nhân hoặc dữ liệu dự án vào repo.

| Phép kiểm tra                                   | Kết quả đã ghi nhận                                                                                                                       | Giới hạn của kết luận                                                                                                                      |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Kiểm tra workspace bằng `pnpm check`            | 840 test đạt, 17 bỏ qua. Lint, kiểm tra kiểu, build hai playground và kiểm tra chín package đều đạt.                                      | Phản ánh các ca đã chạy của DevAnalyst. Chưa đo tỷ lệ lỗi nghiệp vụ mà test sinh ra có thể phát hiện.                                      |
| Kiểm tra trình duyệt và mẫu API                 | 16 E2E được chọn đạt. 12 ca thử riêng cho sáu kiểu phản hồi trên fetch và Axios đạt.                                                      | Bộ E2E được chọn theo thay đổi. Các ca API sử dụng dữ liệu giả lập.                                                                        |
| Bản sao web admin React + Vite, Node 24, AI tắt | Thử hai trang công khai, bốn nút trên trang thử và một kịch bản Playwright. Đối chiếu được 11 quan hệ API tĩnh trên bảy form.             | Trình duyệt không gửi POST trong lần thử này. Chưa xác nhận đăng nhập thật, hành vi backend, dữ liệu lưu hoặc chất lượng AI trên dự án đó. |
| Ứng dụng mẫu có endpoint yêu cầu phiên          | POST cục bộ trả 401 khi thiếu phiên và 201 với phiên giả do Playwright cung cấp. Kịch bản chạy lại được sau khi chuyển các bước qua JSON. | Chưa kiểm chứng nhà cung cấp danh tính thật, nhiều vai trò hay vòng đời phiên của web admin.                                               |

### Hiệu năng trên bảy form

Mỗi phiên bản chạy ba lần xen kẽ trong tiến trình Node mới trên cùng bản sao. Bảng dùng trung vị của mỗi nhóm. Thời gian phân tích tính cho cả bảy form, không bao gồm tải trang hoặc mở Inspector.

| Chỉ số                   | Trước tối ưu | Sau tối ưu | Nhận xét                                       |
| ------------------------ | -----------: | ---------: | ---------------------------------------------- |
| Thời gian phân tích tĩnh |     2.955 ms |   2.668 ms | Giảm khoảng 9,7%                               |
| CPU của tiến trình       |     4.935 ms |   4.528 ms | Giảm khoảng 8,2%                               |
| RSS đỉnh                 |      357 MiB |    353 MiB | Chênh 4 MiB, mẫu quá nhỏ để kết luận về bộ nhớ |

[Benchmark màn hình](testing.md#screen-regression-benchmark) kiểm tra 100 nút giả lập trên năm component và 120 export. Với năm lượt chạy, p95 là lượt chậm nhất. Cả phép đo này lẫn kết quả trên bảy form đều chưa chứng minh đạt mục tiêu phản hồi từ cache dưới 100 ms cho toàn dự án.

## 14 hạn chế và tác động thực tế

### 1. Kỳ vọng có thể lặp lại lỗi trong code

Tab Unit Test cho phép ẩn kết quả suy ra, nhập kỳ vọng thủ công hoặc [nhập đặc tả Markdown và JSON](inspector-ui.md#nhập-đặc-tả-nghiệp-vụ) có ID, phiên bản và ví dụ. Đặc tả chỉ nằm trong bộ nhớ trình duyệt và cần nhập lại khi phiên duyệt bị hủy. Chưa hỗ trợ Excel.

Ví dụ, PM yêu cầu chỉ tính doanh thu đơn đã giao. Nếu hàm cộng cả đơn đang xử lý và test chấp nhận luôn kết quả đó, lỗi sẽ tồn tại sau mỗi lần chạy. Cần giữ một bộ đáp án độc lập với hàm được kiểm tra.

### 2. Đối chiếu yêu cầu với source còn giới hạn

Tab Unit Test đã [so đáp án đã duyệt với source](inspector-ui.md#so-đáp-án-với-source) cho hàm độc lập và chỉ ra điều kiện có thể gây lệch. Công cụ chỉ dùng các ví dụ có đáp án, không diễn giải phần mô tả bằng chữ. Nhiều hàm định dạng chữ và ngày còn ở trạng thái chưa xác định, xem [ADR 0096](adr/0096-approved-rule-comparison.md).

Người duyệt vẫn phải tự cung cấp ví dụ cho từng quy tắc và phát hiện quy tắc bị thiếu. Ví dụ, yêu cầu cho phép duyệt từ 100 nhưng code dùng `> 100`. Ca đúng bằng 100 mới phân biệt được hai cách hiểu.

Khi thiếu bằng chứng, cần giữ kết luận `UNKNOWN`. Một quy tắc chưa tìm thấy trong phạm vi phân tích có thể được thực thi ở lớp khác.

### 3. Khả năng bắt lỗi mới đo được với hàm độc lập

Một assertion hợp lệ và chạy thành công có thể bỏ sót lỗi đảo điều kiện, bỏ kiểm tra quyền hoặc cộng sai số tiền. Sau khi Vitest đạt, Inspector có thể [thử tối đa 12 lỗi giả lập](inspector-ui.md#kiểm-tra-khả-năng-bắt-lỗi) trong một hàm đồng bộ độc lập và chỉ ra lỗi nào bị lọt. Component, hàm async và Jest chưa được hỗ trợ. Trên bản sao web admin, 446 trong 677 hàm export được nhận là Unit Test độc lập, xem [ADR 0091](adr/0091-module-load-and-library-selects.md). Kết quả này suy ra từ mã nguồn và chưa bảo đảm hàm luôn kết thúc với mọi đầu vào.

### 4. Coverage còn thiếu góc nhìn nghiệp vụ

Khi có provider coverage phù hợp, lượt chạy báo tỷ lệ dòng, nhánh, hàm và câu lệnh của file nguồn được chọn. [Báo cáo theo quy tắc và nhánh](inspector-ui.md#đọc-khoảng-trống-theo-quy-tắc-và-nhánh) nêu ví dụ còn thiếu kết quả và vị trí nhánh chưa chạy. Liên kết giữa từng nhánh và từng assertion vẫn cần bằng chứng riêng. Một báo cáo [Tests](../packages/core/src/test-targets.ts) có tối đa tám đích và 12 ca mỗi đích. Các tổ hợp vai trò, trạng thái, giá trị biên và lỗi API có thể vượt giới hạn này.

Cần đối chiếu riêng coverage theo nhánh và theo quy tắc. Một dòng code có thể đã chạy mà kết quả nghiệp vụ của nó vẫn chưa được kiểm tra.

### 5. Ánh xạ từ DOM tới JSX còn phụ thuộc cấu trúc React

Đã nhận diện được một số component dùng chung, nút Ant Design và các trường hợp render có điều kiện. Với wrapper lồng nhau, danh sách lặp, portal hoặc ref trả về đối tượng trung gian, bằng chứng có thể chỉ tới JSX bên trong thư viện bọc. Vị trí khai báo handler ở component cha cần bằng chứng riêng. `Button` và `Select` import trực tiếp từ Ant Design đã có ánh xạ. Các control khác như `Checkbox`, `Radio`, `Input` và `DatePicker` thì chưa.

[Phân tích màn hình](../packages/analyzer/src/component-flow.ts) giới hạn 128 file và 32 control cho mỗi component. Khi kết quả bị rút gọn, cần xem chẩn đoán trước khi kết luận một nút hoặc hành vi bị thiếu. Xem [ADR 0085](adr/0085-screen-dependencies-and-library-controls.md).

### 6. Truy vết API chưa xác định chắc chắn request do thao tác nào tạo ra

DevAnalyst theo được một số chuỗi gọi qua React Hook Form, React Query, Axios và các hàm chuyển tiếp cục bộ. Mỗi request có [mức chắc chắn và vị trí của từng giả định](inspector-ui.md#đọc-bằng-chứng-của-một-request) theo [ADR 0097](adr/0097-request-trace-evidence.md). Interceptor nằm trong file mà màn hình không đọc tới sẽ không được thấy. Request trong vòng lặp hoặc `map` chỉ hiện một lần. Client khác fetch và Axios, `new URL` và đối tượng `Request` còn ở mức chưa xác định. Một số đường truy vết mutation chỉ theo tối đa bốn lớp chuyển tiếp.

`VERIFIED` cho một liên kết tĩnh chỉ xác nhận quan hệ trong source. Quan hệ suy luận giữ nhãn `INFERRED`. [Theo dõi trong trình duyệt](../packages/inspector/src/runtime-checks.ts) giữ tối đa 20 sự kiện trong 60 giây, quan sát fetch/XHR cùng origin và một số cờ DOM. Tác vụ tải nền cùng đường dẫn có thể xuất hiện đúng lúc bấm nút.

### 7. Mock API theo endpoint mới dùng được với component khớp mẫu

[Component Test](inspector-ui.md#mock-api-theo-từng-endpoint) đã phân biệt method, đường dẫn, query và body. Mỗi endpoint có thể trả lời nối tiếp, trễ, timeout hoặc mất mạng, và test kiểm tra số lượt gọi. Query có thể thử lại. Request fetch hoặc XMLHttpRequest ngoài danh sách bị chặn.

WebSocket, `sendBeacon` và client HTTP của Node chưa được chặn. Hộp chạy test chưa hiện request bị lệch. Bảng phản hồi chỉ áp dụng cho các mẫu nút, ô nhập và form một nút submit. Trong 1.055 file TSX của bản sao web admin, chưa có component nào khớp các mẫu này. Form gọi API trực tiếp vẫn chưa được hỗ trợ. Xem [ADR 0092](adr/0092-endpoint-response-tables.md).

### 8. Component Test mới bao phủ một số cấu trúc JSX

Các mẫu hiện có kiểm tra nút, nhãn bọc trực tiếp một ô text hoặc checkbox và form có một nút submit với các props phù hợp. Test dùng dữ liệu mẫu, kiểm tra trạng thái `disabled` và số lần gọi callback. Component phải có dạng khai báo mà [bộ nhận diện JSX](../packages/analyzer/src/control-template.ts) hỗ trợ.

[Form gọi callback](inspector-ui.md#component-test-cho-form-gọi-callback) dùng React Hook Form đã có mẫu riêng, kể cả khi nằm trong modal và dùng Select hoặc DatePicker của Ant Design. Test điền form, bấm gửi, kiểm tra dữ liệu gửi đi và thông báo lỗi. Trên bản sao web admin, 13/14 modal loại này có test chạy đạt và bắt được 39/39 lỗi cố ý. Kỳ vọng được suy ra từ source nên người duyệt vẫn phải đối chiếu với yêu cầu. Xem [ADR 0094](adr/0094-callback-form-tests.md).

Form tự gọi API, form tìm kiếm, danh sách trường động, tải file, Table và trạng thái sau khi đóng rồi mở lại còn cần test viết tay.

### 9. Dữ liệu khởi tạo và môi trường chạy còn đơn giản

Có thể tạo Redux store rỗng, QueryClient tắt retry và MemoryRouter ở `/`. Dự án thực tế thường cần reducer riêng, dữ liệu cache có sẵn, route params, quyền người dùng hoặc nhiều provider phụ thuộc nhau. Test có thể lỗi ngay khi render hoặc chỉ kiểm tra trạng thái rỗng.

[Quy trình ghi, ghép và chạy](inspector-ui.md) cần quyền riêng và xác nhận của người dùng. Inspector chạy file Vitest hoặc Unit Test Jest đã duyệt bằng runner của dự án, tối đa 30 giây, cộng 10 giây mỗi ca với Component Test. Chỉ Vitest hỗ trợ ghép vào file có sẵn, và việc ghép có thể làm lộ lỗi cũ trong cùng file. Khi sửa đầu vào hoặc bỏ một ca đã ghi, test cũ vẫn nằm trong file cho đến khi bạn tự xóa. Bản nháp Playwright cần được chạy riêng. Chỉ chạy trên dự án tin cậy vì mã test và phụ thuộc có quyền của tiến trình cục bộ.

### 10. Playwright cần người dùng ghép bước và chuyển tiếp qua trang

Người dùng chủ động thêm bước bấm hoặc kiểm tra hiển thị. Chưa có luồng tự ghi và phát lại đầy đủ các thao tác nhập liệu, chọn giá trị và chuyển trang. Selector dựa trên cấu trúc DOM dễ hỏng khi bố cục thay đổi. Nên dùng `data-testid` tĩnh, công khai và duy nhất khi có thể.

Danh sách giữ tối đa 40 bước, hết hạn sau năm phút kể từ lần thêm hoặc nhập gần nhất và mất khi tải lại trang. Chuyển sang tài liệu mới cần xuất rồi nhập JSON tối đa 65.536 ký tự vào danh sách trống. Bản xuất không chứa URL, cookie, giá trị trường hay phiên trình duyệt. Bản sao do người dùng lưu bên ngoài không tự hết hạn.

### 11. Xác thực, phân quyền và kết quả giao dịch chưa được kiểm chứng đầy đủ

Playwright nhận phiên từ dự án chủ. Chưa có quy trình tự chuẩn bị nhiều vai trò, xử lý hết phiên, làm mới token hoặc xác minh quyền theo từng hành động. Cần kiểm tra cả trường hợp người dùng thấy nút nhưng máy chủ từ chối thao tác.

Assertion HTTP hiện ghép origin, method và path rồi kiểm tra status mong đợi. Một response đồng thời trùng điều kiện có thể làm test đạt nhầm. Mã 201 chưa xác nhận payload gửi đúng, response đúng cấu trúc hoặc dữ liệu đã được lưu. Việc kiểm tra nội dung nên dùng dữ liệu giả và trường được phép trong môi trường test.

### 12. Theo dõi hồi quy sau thay đổi còn rời rạc

DevAnalyst đã vô hiệu hóa kết quả phân tích cũ khi source thay đổi và kiểm tra lại trước khi ghi. Vẫn thiếu danh sách đầy đủ các màn hình, quy tắc và test bị ảnh hưởng bởi một diff, cùng đề xuất sửa test đã lỗi thời. Tự cập nhật kỳ vọng theo code mới có thể che mất một regression.

Các kiểm tra hiển thị và trạng thái DOM có thể bỏ qua lỗi cắt chữ, chồng nút hoặc lệch bố cục. Cần bổ sung so sánh ảnh có mốc chuẩn, quy trình duyệt thay đổi và báo cáo CI của dự án sử dụng DevAnalyst. CI hiện có của chính repo chỉ xác nhận các kịch bản được cấu hình trong repo.

### 13. Hiệu năng, trải nghiệm và chất lượng AI cần thêm dữ liệu độc lập

[Cache trình duyệt](adr/0086-local-tests-and-screen-limits.md) giữ tối đa 32 snapshot và 1.200 mục. Cần đo lại khi thay đổi nhánh, mở nhiều tab, chạy HMR liên tục hoặc làm việc lâu trên dự án lớn. Một bản sao web admin chưa đại diện cho nhiều kiến trúc, máy và cách tổ chức source.

AI là tùy chọn. Việc provider kết nối thành công chưa chứng minh giải thích đúng nghiệp vụ. Cần bộ đáp án do người hiểu sản phẩm duyệt, đánh giá trích dẫn sai, kết luận thiếu căn cứ và khả năng trả lời `UNKNOWN`. Chưa có kết quả thử với năm người dùng độc lập để đo thời gian hoàn thành, số lỗi thao tác và mức dễ hiểu của tab Unit Test.

### 14. Phạm vi dừng ở frontend và bằng chứng quan sát được

[Các tích hợp được hỗ trợ](frameworks.md) gồm React + Vite trên máy cục bộ qua HTTP độc lập và Next.js + React với webpack hoặc Turbopack ở cấu hình đã kiểm tra. Vite HTTPS và middleware mode nằm ngoài phạm vi hiện tại. Inspector phía client không quan sát việc thực thi Server Component hoặc Server Action.

Chưa thể lần từ một nút qua API đến service, transaction, cơ sở dữ liệu hoặc hệ thống khác. Để trả lời một đơn hàng có thực sự được lưu, nhóm vẫn cần bằng chứng từ môi trường kiểm thử backend. Mở rộng sang backend cần phê duyệt phạm vi riêng.

## Thứ tự phát triển đề xuất

### P0 — Nâng độ tin cậy của kết quả

Ưu tiên tạo nguồn kỳ vọng độc lập trước khi tăng số lượng test. Cột cuối mô tả cách kiểm chứng đề xuất cho từng hạng mục.

Thứ tự thực hiện là 1 → 3 → 4 → 6 → 2 → 5. Mục 1 đã có cho Markdown và JSON theo [ADR 0088](adr/0088-business-specification-import.md), phần Excel để lại sau. Mục 3 đã có cho hàm đồng bộ độc lập theo [ADR 0089](adr/0089-fault-detection-checks.md). Hai điểm nghẽn phát hiện khi thử trên bản sao web admin đã được xử lý theo [ADR 0091](adr/0091-module-load-and-library-selects.md). Mục 4 đã có cho Component Test theo [ADR 0092](adr/0092-endpoint-response-tables.md). Mục 6 đã có cho ví dụ nhập trong phiên duyệt và coverage của file theo [ADR 0093](adr/0093-rule-and-branch-gaps.md). Mục 2 đã có cho hàm độc lập theo [ADR 0096](adr/0096-approved-rule-comparison.md). Mục 5 đã có phần truy vết API cho fetch và Axios theo [ADR 0097](adr/0097-request-trace-evidence.md). Ở nhóm P1, mục 7 và 8 đã có phần form gọi callback theo [ADR 0094](adr/0094-callback-form-tests.md).

| STT | Hạng mục                                          | Cách kiểm chứng                                                                                                                     |
| --: | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
|   1 | Nhập yêu cầu nghiệp vụ từ Markdown, Excel và JSON | Cùng một quy tắc có ID, phiên bản, ví dụ và kỳ vọng nhất quán qua ba định dạng. Báo dữ liệu thiếu hoặc mâu thuẫn.                   |
|   2 | Đối chiếu yêu cầu với source                      | Phát hiện sai mốc biên, dẫn tới dòng code và ca phản ví dụ. Tách trường hợp thiếu bằng chứng.                                       |
|   3 | Mutation testing                                  | Cố ý đảo điều kiện hoặc bỏ một kiểm tra trên bản cô lập. Báo test nào bắt được lỗi, biến thể nào còn lọt và ca nào không chạy được. |
|   4 | Mock API theo từng endpoint                       | Phân biệt method, URL và body. Mô phỏng phản hồi nối tiếp, timeout, retry và xác minh số lượt gọi.                                  |
|   5 | Mở rộng ánh xạ source và truy vết API             | Đối chiếu JSX, wrapper, interceptor và endpoint động với mẫu biết trước đáp án. Giữ mức tin cậy đúng khi thiếu dữ liệu.             |
|   6 | Phát hiện khoảng trống coverage                   | Liệt kê quy tắc và nhánh chưa được test, kể cả khi các test hiện có đều đạt.                                                        |

### P1 — Mở rộng kiểm thử thực tế

| STT | Hạng mục                                              | Cách kiểm chứng                                                                             |
| --: | ----------------------------------------------------- | ------------------------------------------------------------------------------------------- |
|   7 | Component Test cho Modal, Table, Select và DatePicker | Mở, chọn, đóng và xác nhận đúng phần tử, kể cả khi render qua portal.                       |
|   8 | Form nhiều trường và validation                       | Kiểm tra lỗi liên trường, chặn gửi sai và gửi thành công sau khi sửa.                       |
|   9 | Tùy chỉnh Redux state và React Query fixtures         | Tái lập trạng thái có dữ liệu, đang tải và lỗi. Các ca chạy độc lập.                        |
|  10 | Playwright Record & Replay                            | Phát lại thao tác với dữ liệu thử mà không lưu giá trị nhạy cảm.                            |
|  11 | Tự tiếp tục workflow qua nhiều trang                  | Chuyển trang và tải lại vẫn giữ đúng thứ tự bước trong phiên được cho phép.                 |
|  12 | Kiểm thử xác thực và phân quyền                       | Chạy cùng thao tác với phiên hợp lệ, hết hạn, thiếu quyền và đủ quyền.                      |
|  13 | Assertion cho request và response                     | Phát hiện payload sai dù HTTP thành công, đồng thời tránh khớp nhầm request chạy song song. |

### P2 — Hoàn thiện khả năng sử dụng lâu dài

| STT | Hạng mục                                    | Cách kiểm chứng                                                                                              |
| --: | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
|  14 | Phân tích ảnh hưởng khi source thay đổi     | Từ một diff đã biết, chỉ ra màn hình, handler và test bị ảnh hưởng kèm bằng chứng.                           |
|  15 | Phát hiện test lỗi thời và đề xuất cập nhật | Phân biệt test cần sửa với lỗi sản phẩm. Duyệt thay đổi kỳ vọng theo đặc tả.                                 |
|  16 | Visual regression testing                   | Phát hiện lệch bố cục ở viewport cố định, kiểm soát vùng động và duyệt ảnh chuẩn mới.                        |
|  17 | Tích hợp CI/CD và xuất báo cáo              | Đưa kết quả vào PR, phân biệt lỗi ứng dụng, lỗi môi trường, ca bỏ qua và phần chưa kiểm chứng.               |
|  18 | Tối ưu CPU, RAM và cache                    | Đo p50, p95, CPU, RSS và tỷ lệ dùng lại cache khi chạy mới, chạy lại và sau HMR.                             |
|  19 | Benchmark trên nhiều dự án thực tế          | Đề xuất ít nhất ba dự án được phép sử dụng, có đáp án đối chiếu và thử với năm người dùng.                   |
|  20 | Đánh giá AI bằng bộ đáp án chuẩn            | So sánh độ đúng nghiệp vụ, độ chính xác của dẫn chứng và tỷ lệ kết luận thiếu căn cứ theo provider và model. |

### P3 — Mở rộng phạm vi sản phẩm

Đề xuất nghiên cứu phân tích source backend, truy vết frontend → API → service → cơ sở dữ liệu và đối chiếu nghiệp vụ xuyên hệ thống. Cần xác định quyền truy cập, dữ liệu được phép dùng và cách kiểm chứng từng chặng trước khi triển khai. P3 nằm ngoài phạm vi hiện tại.

## Điều kiện còn lại trước khi phát hành

Theo [các điều kiện còn mở](progress.md#remaining-delivery-gates) và [tiêu chí hoàn thành](implementation-plan.md#definition-of-done), nhóm vẫn cần kiểm tra khả năng truy cập bằng bàn phím, phục hồi khi mất kết nối hoặc source thay đổi, mở Cursor thật, hiệu năng toàn dự án và chất lượng AI với người duyệt nghiệp vụ. Phần phát triển AI vượt phạm vi coding P2 trước đây đang tạm dừng theo quyết định của chủ dự án.

Trước mỗi lần phát hành cần kiểm tra lại việc loại Inspector và bridge khỏi production, tài liệu có thể chạy theo, nội dung đóng gói và quyền npm của chín package MIT thuộc `@devanalyst/*`. Việc triển khai giai đoạn mới và phát hành từng phiên bản cần được phê duyệt riêng theo [quy trình phát hành](releasing.md).
