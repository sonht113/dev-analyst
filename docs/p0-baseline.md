# M0 · Mốc đối chứng trước v0.1.0

Đo ngày 27/12/2026 trên bản sao Git `6f0ba3b` của DevAnalyst, trước thay đổi hành vi A1. Theo lựa chọn của chủ dự án, dùng [playground React](../apps/playground-react/src/) và [fixture react-orders](../tests/fixtures/react-orders/src/) với dữ liệu tổng hợp. **Chủ dự án đã duyệt cả 12 quy tắc ngày 29/12/2026.** Đáp án của REV-OPEN được sửa theo [quyết định bên dưới](#quyết-định-về-rev-open), 11 quy tắc còn lại giữ nguyên. Đáp án của 12 tương tác component chưa được duyệt. Các số liệu chỉ áp dụng cho hai mẫu trong repo.

## Bộ quy tắc

Trong tab Tests, chọn hàm tương ứng rồi [nhập file JSON](../tests/fixtures/p0/requirements.json). Bảng dưới là kết quả đo với phiên bản 1 của cả tám quy tắc phát triển. File gồm 23 ví dụ. Inspector chỉ nhập các ví dụ của hàm đang chọn. Các câu trả lời dự kiến đã được ghi trước khi đối chiếu.

| Quy tắc  | Hàm           | Đối chứng                                         | Khớp khi gọi trực tiếp |
| -------- | ------------- | ------------------------------------------------- | ---------------------: |
| REV-ZERO | activeRevenue | Danh sách trống hoặc chỉ có đơn hủy               |                    2/2 |
| REV-PAID | activeRevenue | Đơn đã giao, số lượng 1, 2, 99                    |                    3/3 |
| REV-OPEN | activeRevenue | Chỉ tính đơn đã giao khi có đơn chờ hoặc đã duyệt |                    0/3 |
| COUNT    | countByStatus | Danh sách trống, sai và đúng trạng thái           |                    3/3 |
| EMPTY    | stockLevel    | 0 và 1 trên sức chứa 100                          |                    2/2 |
| LOW      | stockLevel    | 24%, 25%, 26%                                     |                    3/3 |
| PERCENT  | formatPercent | 0, 0,124, 0,125, 1                                |                    4/4 |
| DATE     | formatDate    | Ngày nhuận, chuỗi đã chuẩn hóa, chuỗi rỗng        |                    3/3 |

**Tổng 20/23.** Đã đọc bộ ca qua `readRequirements`, gọi trực tiếp các hàm của playground với đối số JSON và so sánh kết quả với từng đáp án. Lượt này dùng Node, không qua cache Inspector. [activeRevenue](../apps/playground-react/src/entities/order/selectors.ts) chỉ loại đơn hủy. Ba ví dụ REV-OPEN cho kết quả 50, 50 và 250 so với đáp án tạm thời 0, 0 và 50.

#### Quyết định về REV-OPEN

Đơn chờ và đơn đã duyệt được tính vào doanh thu, chỉ trừ đơn hủy. Code hiện tại đúng, đáp án tạm thời sai. REV-OPEN chuyển sang phiên bản 2 với đáp án 50, 50 và 250. Gọi trực tiếp lại ngày 29/12/2026 khớp 23/23 ví dụ.

### Bốn quy tắc dự trữ cho vòng D

Giữ riêng khỏi file dùng để phát triển. Đáp án đã được duyệt trước khi chạy. Chưa chạy bốn bộ ví dụ này. Các trường còn lại của Order và Product dùng cùng dữ liệu giả trong file JSON.

| Quy tắc                  | Đầu vào                                                                        | Đáp án đã duyệt     |
| ------------------------ | ------------------------------------------------------------------------------ | ------------------- |
| TOTAL v1 · orderTotal    | Đơn giá 75 với số lượng 1, 2, 99                                               | 75, 150, 7.425      |
| PENDING v1 · isPending   | pending, approved, cancelled                                                   | true, false, false  |
| CAPACITY v1 · stockLevel | Sức chứa 12 với tồn kho 2, 3, 4                                                | low, enough, enough |
| MIX v1 · countByStatus   | Đếm shipped trong danh sách trống, một cancelled, hai shipped và một cancelled | 0, 0, 2             |

## Mười hai tương tác component

Chấm theo [tiêu chí B](p0-release-plan.md) trên cùng danh sách. Mỗi ca cần xác nhận component gốc, sinh bản nháp, chạy trên bản đúng và kiểm tra lỗi chủ đích trên bản sao độc lập. Dữ liệu test cục bộ, API mô phỏng, AI tắt. Mỗi thao tác bắt đầu từ trạng thái mới.

| Mã  | Component và điều kiện                  | Thao tác và đáp án                                           | Thay đổi để kiểm tra khả năng bắt lỗi |
| --- | --------------------------------------- | ------------------------------------------------------------ | ------------------------------------- |
| P1  | BulkActions, quyền sửa, một đơn pending | Duyệt đúng ID một lần                                        | Gọi duyệt hai lần                     |
| P2  | BulkActions, chỉ đọc, một đơn pending   | Nút duyệt bị khóa                                            | Bỏ kiểm tra quyền                     |
| P3  | BulkActions, quyền sửa, được hủy        | Mở rồi đóng hộp xác nhận, không hủy đơn                      | Gọi hủy khi đóng                      |
| P4  | OrderEditForm, đơn pending, quyền sửa   | Chặn số lượng 0, chấp nhận 1 và 99                           | Đổi mốc trên thành 98                 |
| P5  | OrderEditForm, yêu cầu cập nhật lỗi     | Giữ form mở, sửa rồi lưu thành công                          | Đóng ngay sau lần gửi lỗi             |
| P6  | OrderRow, hai đơn khác ID               | Chọn đơn thứ hai, đổi đúng ID                                | Luôn lấy ID đầu                       |
| F1  | OrderFilters, trạng thái all            | Chọn pending, gọi callback đúng giá trị                      | Gửi giá trị trước chọn                |
| F2  | Pagination, trang cuối                  | Nút tiếp bị khóa                                             | Đổi điều kiện thành lớn hơn           |
| F3  | OrderDrawer, đang lưu                   | Escape giữ drawer mở                                         | Bỏ kiểm tra busy                      |
| F4  | OrderDrawer, pending, có quyền          | Cập nhật 99, chặn 100                                        | Cho phép 100                          |
| F5  | OrderRow, hai hàng, chưa chọn           | Mở đúng đơn của hàng thứ hai                                 | Mở đơn ở hàng khác                    |
| F6  | InspectorLab, rảnh                      | Tăng bộ đếm tới 3, 4 và 5. Nút lưu lần lượt bật, khóa và ẩn. | Đổi điều kiện ẩn ở 5 thành 6          |

P1–P6 thuộc playground, dùng Session và OrdersProvider khi cần. F1–F6 thuộc react-orders, dùng props và callback giả. Quét các khai báo cấp module bằng `controlTemplate` sau khi đọc qua workspace policy. Trong 81 file TSX của playground, chỉ Button khớp mẫu. Trong 17 file TSX của react-orders, không có mẫu khớp. **Cả 12 tương tác dừng ở nhận diện component gốc.** Chưa có số liệu thực thi hoặc bắt lỗi của các tương tác đó. Một test cho Button dùng chung không đủ kiểm tra logic của BulkActions.

## Ba ca tái hiện

| Ca   | Cách tạo đối chứng                                                                                                                                                                               | Quan sát ở mốc gốc                                                                                                                                                     |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0-1 | Chạy [test runner](../packages/server/src/test-runner.test.ts) với hàm phí, đầu vào 50 và 150. Đổi `>= 100` thành `> 100` trên bản tạm.                                                          | Hai ca xanh, lọt lỗi đổi biên. Thêm 100 bắt được lỗi bằng R3.                                                                                                          |
| M0-2 | Đọc OrderEditForm trong playground và chạy bộ nhận diện JSX.                                                                                                                                     | Không sinh được mẫu của form nhiều trường gọi hook.                                                                                                                    |
| M0-3 | Dùng `createInspectionService` trên bản đối chứng. Trong thử nghiệm cô lập, mapping hợp lệ, orchestrator trả ANALYZING và giữ kết quả trống 8,5 giây cho yêu cầu expanded. Quan sát thêm 500 ms. | Cache miss. Dịch vụ báo ANALYSIS_UNAVAILABLE sau 6.833 ms. Kết quả có ở 8.509 ms, không có READY tiếp theo. Đây là phép thử thời hạn của dịch vụ với orchestrator giả. |

## Điều kiện đo hiệu năng

Windows x64 10.0.22621, Ryzen 5 5500 (12 luồng), RAM 15,9 GiB, Node 24.22.1, pnpm 10.33.0, Vite 8.3.5, React 19.3.1, Chromium 158.0.8127.18, Vitest 5.0.5. Chạy trong thư mục riêng với lockfile cố định. Sao chép [benchmark có chế độ P0](../tests/active/beta9-benchmark.ts) vào bản đối chứng để chạy lại trên cùng mã sản phẩm. Chạy từng lệnh riêng sau khi build package.

```sh
pnpm benchmark:screen
pnpm benchmark:beta9 --p0 --startup
pnpm benchmark:beta9 --p0 --tabs
pnpm benchmark:beta9 --p0 --hmr
pnpm benchmark:beta9 --soak
```

Đo từ Alt+Click đến khung hình có panel Overview và phân tích READY trên react-orders. Tính p50 và p95 theo thứ hạng gần nhất. Mỗi phiên lạnh dùng thư mục, server và trình duyệt mới. Lượt nóng có 50 vòng trên mỗi cấu hình, gộp mẫu từ các tab cùng vòng. HMR đo riêng DOM và revision READY trong chỉ mục. Thời gian mở Source, tải trang và AI nằm ngoài chỉ số Alt+Click.

| Đo trên react-orders   | Số mẫu | p50 (ms) | p95 (ms) |
| ---------------------- | -----: | -------: | -------: |
| Mở lần đầu             |     30 |    889,2 |  1.262,5 |
| Cache, 1 tab           |     50 |     44,3 |     57,7 |
| Cache, 2 tab           |    100 |     45,1 |     60,4 |
| Cache, 4 tab           |    200 |     66,7 |     90,8 |
| Cache, 4 tab đổi nút   |    200 |     66,7 |     82,2 |
| HMR tới DOM            |     30 |     75,1 |     97,1 |
| HMR tới revision READY |     30 |    501,0 |  1.315,4 |

Các lượt mở đầu và có cache kiểm tra SHA-256 của source theo nút được chọn. Đủ 30 lần cache miss và 550 lần fresh, không thiếu kết quả hoặc sai revision trong loạt trên. Một lần chạy thử trước đó dừng do lập chỉ mục xong trước lần bấm đầu. Chế độ P0 hiện ghi riêng số lần đó. Mốc mở đầu vượt mục tiêu 1 giây ở p95. Mọi cấu hình có cache đạt mục tiêu 100 ms trên fixture này. HMR xen kẽ 15 lần sửa InspectorLab và 15 lần sửa App. Tất cả lượt đều thấy thay đổi trong DOM, đúng revision đã lập chỉ mục và giữ nguyên tài liệu trình duyệt.

Benchmark màn hình tổng hợp với 100 control, 5 lượt đo cho p95 205 ms, CPU 360 ms và RSS đỉnh 171.936 KiB. Đây là phép đo analyzer riêng.

### Phiên 60 phút

Mỗi phút chọn nút duyệt, đóng panel, đổi hash giữa orders và insights, chọn nút lưu rồi cập nhật InspectorLab qua HMR. Cả 60 vòng đều thấy DOM mới. Tại 60 thời điểm lấy mẫu, số mục phân tích trang chưa xong bằng 0. Lượt chọn nút duyệt đầu tiên có cache miss, 59 lượt còn lại có cache fresh.

| Chỉ số của tiến trình Node chạy Vite |       Kết quả |
| ------------------------------------ | ------------: |
| RSS p50 phút 11–20                   |     441,7 MiB |
| RSS p50 phút 51–60                   |     413,2 MiB |
| Thay đổi p50                         |         −6,4% |
| RSS cao nhất trong các mẫu           |     472,7 MiB |
| Heap đã dùng                         | 82,8–95,3 MiB |
| CPU trung bình mỗi vòng một phút     |      1.327 ms |

RSS đạt ngưỡng đề xuất trên fixture này. Có một MessagePort hoạt động tại mỗi lần đo. Đây là chỉ số tài nguyên của Node, chưa xác định được số worker hay dung lượng cache nội bộ. Phiên dài dùng bản sao riêng và có thời gian trùng với các lượt kiểm thử khác trên cùng máy. Một lần chạy thử trước đó hết thời gian khi chờ trạng thái index sau đổi hash. Phiên 60 phút theo dõi DOM và số mục phân tích còn chờ. Phép thử HMR 30 lần ở trên kiểm tra riêng revision.
