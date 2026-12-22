# Beta.9 · Kiểm chứng bằng Codex ngày 18/12/2026

## Sau khi sửa Phase 9.4

**Đã đối chiếu đủ tám tình huống trên React + Vite qua giao diện.** Lần này inspector tự chọn bằng chứng từ các file liên quan theo [ADR 0056](adr/0056-selected-ai-context.md). Không đưa đáp án hoặc trích đoạn chọn tay vào câu hỏi. Đối chiếu nội dung Codex trả lời với source, hành vi ứng dụng demo và các quan hệ cần chặn trong [master plan](master-plan.md#5-phạm-vi-đề-xuất-cho-beta9).

| Tình huống     | Kết quả quan sát qua giải thích và Chat                                                                                                                                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duyệt đơn      | Xác định reviewer, có ít nhất một đơn, tất cả pending, không bận. Lần được `onApprove → approve → execute → saveOrder`, guard cho lệnh khác refresh, payload chứa `selectedIds` và POST `/api/react-orders`.                                         |
| Chi tiết       | `onOpen(order)` chuyển qua `OrderTable` tới `setEditing`. Có `editing` thì hiển thị `OrderDrawer`. Tách mở, chọn dòng và lưu đơn.                                                                                                                    |
| 保存           | Phân biệt POST refresh và thao tác lưu. Khi không bận, mốc 3 bấm được, 4 khóa, 5 ẩn.                                                                                                                                                                 |
| Thêm giỏ       | Tìm được `onAdd` đổi tên thành `handleAdd`, `useProductCatalog`, `useCart`, Context, dispatch và nhánh `add` của `cartReducer`. Provider thực tế vẫn chưa xác định.                                                                                  |
| Coupon         | `findCoupon` trả null khi 404. Lỗi request đi vào catch. Chat giải thích quan hệ giữa `setCoupon`, `coupon?.rate ?? 0` và tổng tiền, không đưa ra con số giả định.                                                                                   |
| Đặt hàng       | Mở gọi `setConfirming(true)`, hủy gọi `setConfirming(false)`. Chỉ nút xác nhận nối tới `handleCheckout → createOrder`, POST đường dẫn tương đối `/orders`, xóa giỏ và điều hướng khi thành công. Tiền tố `/api` kiểm tra riêng ở HTTP client và E2E. |
| Quyền frontend | Codex so sánh đúng menu, guard truy cập báo cáo và thao tác giao hàng. Staff đã đăng nhập bị chuyển về `/` khi vào trang báo cáo. Quyền backend giữ mức UNKNOWN.                                                                                     |
| Card và Table  | Mỗi lần chọn trả phản hồi mới. Card gọi qua `ProductCard`, Table gọi trực tiếp trong `ProductResults`. Chat nhận ra chức năng thêm giỏ vẫn có ở cả hai.                                                                                              |

**Lượt chạy lại bằng script.** Cả ba lệnh `react`, `ja` và `placement` đạt. Tổng cộng 13 lần chọn phần tử và 8 câu hỏi Chat đều trả phản hồi mới, không dùng cache, có ít nhất một nhận định INFERRED kèm file và dòng. Thời gian chờ quan sát từ lúc bắt đầu đợi phản hồi tới khi inspector sẵn sàng nằm trong khoảng 14,6–27,2 giây cho 21 lượt này. Đây là số liệu từ một lần chạy có các kiểm thử khác chạy đồng thời. Tester tạo thêm một bản nháp cho ca POST duyệt đơn với nhãn INFERRED. Script kiểm tra trạng thái và từ khóa, phần đánh giá ngữ nghĩa ở bảng trên dựa vào việc đọc câu trả lời trong các lượt đối chiếu.

**Kiểm tra bổ sung.** Hai nút cùng JSX và cùng nhãn lần lượt cho `/left` và `/right`. Sau khi sửa riêng file cha qua HMR, chọn lại nút thứ hai cho `/updated`. Cả ba lượt đều là cache miss và không chứa endpoint của nút khác. Xem [cách chạy lại bằng tài khoản Codex](testing.md#kiểm-tra-bằng-codex-thật).

**Giới hạn.** Đây là đánh giá kỹ thuật bằng Codex CLI 0.177.4, model yêu cầu `gpt-6.3-astra`, trên plugin workspace và API demo. Phần trên dùng React + Vite. Chưa đánh giá Codex thật trên gói npm. Các phản hồi có thể thay đổi và cần người phụ trách nghiệp vụ duyệt. Trong lúc sửa, một lượt Chat bị từ chối với `AI_INVALID_OUTPUT`. Sau khi rút gọn hướng dẫn và dùng ID trích dẫn riêng cho từng yêu cầu, ca đó chạy lại đạt. Bản nháp QA bị chặn khi danh sách file chưa bao phủ màn hình. Lượt kiểm tra thành công dùng danh sách file demo tường minh trong bản sao tạm. Giữ nguyên kiểm tra quyền và cấu hình mặc định.

## Next.js App Router

[Chạy E2E với Codex](testing.md#kiểm-tra-bằng-codex-thật) trên bản sao tạm của `apps/playground-next` với Next.js 16.4.6 và React 19.3.1. Mỗi ca chạy server mới trên macOS, dùng Chromium và Codex CLI 0.177.4 với model yêu cầu `gpt-6.3-astra`. Chỉ Codex được bật. Câu hỏi không cung cấp đáp án. Tập file được phép gửi loại trừ trang server của route động và mã xử lý API.

**Kết quả sau sửa** đạt 8/8 ca, gồm 4/4 Webpack và 4/4 Turbopack. Webpack chạy cả bốn ca cùng lượt. Turbopack chạy riêng ca cache rồi chạy ba ca còn lại. Tổng cộng có 14 giải thích mới, 8 lượt Chat, 2 bản nháp QA và 2 lần mở lại từ cache. Tất cả giải thích mới và Chat đều là `miss`, có `inference-verified`, ít nhất một nhận định `INFERRED` kèm file và dòng, không gắn nhãn `VERIFIED` cho kết luận AI.

| Ca                     | Đối chiếu trên cả hai bundler                                                                                                                                                                                                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đơn hàng và QA         | Kiểm tra từ khóa về reviewer, pending, busy, selectedIds, execute, saveOrder, approve và POST. Bản nháp QA ghi INFERRED. Kiểm tra và mở chi tiết không phát POST. Duyệt gửi đúng một POST tới `/api/next-orders` với `{"action":"approve","ids":[42]}`, trả 200 và loại đơn khỏi danh sách đang chờ. |
| Inspector Lab          | Tìm được `probeOrders` và refresh. Mở lại cùng nút có cùng giải thích. Khi không bận, nút hoạt động ở 3, khóa ở 4 và ẩn ở 5. Kiểm tra POST refresh tại 3.                                                                                                                                            |
| Cùng JSX, khác nơi gọi | Hai câu trả lời tách biệt `/left` và `/right`. Thay riêng file cha giữ nguyên `performance.timeOrigin`. Chọn lại nhận `/updated` và không lẫn hai endpoint cũ.                                                                                                                                       |
| Route động             | Tiêu đề server trên `/orders/42` trả UNKNOWN và không phát `inspector.request`. Nút client khớp `OrderClient.tsx`. Phản hồi có `setCount`, `saveOrder` và refresh. Click thật tăng bộ đếm từ 0 lên 1, POST `{"action":"refresh"}` trả 200.                                                           |

Bài test đối chiếu từ khóa trên giải thích và Chat kết hợp, kiểm tra nhãn và dẫn chứng, rồi xác minh hành vi độc lập bằng trình duyệt. Không suy ra quyền backend hoặc độ chính xác của mọi câu trả lời. Phạm vi là playground Next.js, plugin workspace và API demo. Các luồng riêng của cửa hàng React + Vite ở bảng trên không nằm trong playground này.

**Các lỗi đã tái hiện và sửa**

- Khi mở lại nút 保存, Turbopack hai lần trả `miss` dù cùng vị trí, bằng chứng, hash và alias. Chỉ thứ tự các đường dẫn import chưa tìm thấy thay đổi. Cache bộ nhớ hiện dùng cùng cách tạo khóa với SQLite. Test tắt lưu trên đĩa và kiểm tra `fresh` cùng nội dung giải thích khi mở lại.
- Tài khoản mặc định trên macOS hết hạn mức trong khi phiên Codex hiện tại vẫn suy luận được. DevAnalyst đã dùng tài khoản mặc định dù có `CODEX_HOME`. Đã sửa [cách chọn tài khoản](adr/0057-macos-codex-login.md) và phân loại thông báo hết credit thành `AI_QUOTA_EXHAUSTED` thay cho `AI_CLI_FAILED`.
- Selector kiểm tra bộ đếm ở trang chi tiết ban đầu khớp cả phần văn bản trong inspector. Đã giới hạn vào đoạn ngay sau nút thao tác của ứng dụng.

## Trước khi sửa Phase 9.4

**Chưa đủ bằng chứng để nghiệm thu phần giải thích AI của 9.4.** Codex đọc đúng nhiều điều kiện tại nút được chọn. Khi cần lần theo callback sang file khác, giao diện thường trả về `UNKNOWN`. Một phiên Table mới tái hiện thiếu sót này ngay cả khi không dùng lại câu trả lời từ Card.

### Phạm vi và cách kiểm tra ban đầu

- Dùng Chromium trên bản sao tạm của `apps/playground-react` và `examples/react-ja`, plugin Vite build từ workspace, API demo. Chưa chạy Codex thật trên Next.js hoặc bản npm.
- Dùng Codex CLI 0.177.4 đã đăng nhập, yêu cầu model `gpt-6.3-astra`. Đã kiểm tra suy luận bằng `checkReadiness({ probe: true })` và theo dõi trạng thái `inference-verified` trong inspector. Chỉ bật Codex, giới hạn file được gửi, tắt AI nền, dịch tự động, gửi văn bản runtime, sửa source và cache đĩa.
- Qua giao diện IDE, 11 lượt chọn cho 10 lời giải thích mới và 1 lần dùng lại kết quả trong bộ nhớ. Cả 4 câu hỏi tiếp theo đều có phản hồi mới. Tester sinh được 1 bản nháp QA cho duyệt đơn. Không tính kết quả dịch vào các số này.
- Đối chiếu với [tám tình huống](master-plan.md#5-phạm-vi-đề-xuất-cho-beta9), source và E2E. Trạng thái `READY` chỉ xác nhận có phản hồi. Kết luận của AI giữ mức `INFERRED` hoặc `UNKNOWN`.

### Những gì quan sát được qua giao diện ban đầu

| Tình huống                                                                                   | Codex nhận ra                                                                                                                                             | Phần còn thiếu hoặc giới hạn                                                                                                  |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| [Duyệt đơn](../tests/fixtures/react-orders/src/App.tsx#L78)                                  | Giải thích thấy `!canApprove` và `onApprove`. Bản nháp QA nêu đúng reviewer, có chọn đơn, tất cả đang pending, không bận và POST tới `/api/react-orders`. | Chat chưa tìm ra bốn điều kiện hoặc đường gọi service. Chưa biết quyền backend và kết quả xử lý thực tế.                      |
| [Chi tiết](../tests/fixtures/react-orders/src/components/OrderRow.tsx#L25)                   | Nhận ra `onOpen(order)`, không gán danh tính cho một dòng cụ thể.                                                                                         | Thiếu `setEditing` và điều kiện render `OrderDrawer`.                                                                         |
| [保存](../tests/fixtures/react-orders/src/services/orders.ts#L66)                            | Nhận ra POST gửi `action: 'refresh'`. Chat xác định khi không bận, count 3 bấm được, 4 khóa, 5 ẩn.                                                        | Đủ cho các mốc đã thử.                                                                                                        |
| [Thêm giỏ](../examples/react-ja/src/features/catalog/components/AddToCartButton.tsx#L11)     | Đúng thứ tự nhãn, khóa khi `stock === 0` hoặc `inCart >= stock`, gọi `handleAdd(product)`.                                                                | Thiếu hook, Context, dispatch và nhánh reducer.                                                                               |
| [Coupon](../examples/react-ja/src/features/checkout/components/CouponForm.tsx#L40)           | Nhận ra form submit, khóa khi đang kiểm tra hoặc mã trống sau trim.                                                                                       | Thiếu tra cứu, cập nhật tổng và phân biệt 404 với lỗi request.                                                                |
| [Đặt hàng](../examples/react-ja/src/pages/CartPage.tsx#L58)                                  | Tách được `onCheckout`, `onCancel`, `onConfirm`. Không gán POST cho click đầu.                                                                            | Chưa nối được ba callback với state dialog, request và điều hướng sau xác nhận.                                               |
| [Phân quyền](../examples/react-ja/src/features/orders/components/OrderActions.tsx#L17)       | Nút giao hàng cần admin và đơn pending, bị khóa khi bận. Không khẳng định quyền server.                                                                   | Chưa đối chiếu được menu và route báo cáo từ nút này.                                                                         |
| [Card và Table](../examples/react-ja/src/features/catalog/components/ProductResults.tsx#L18) | Cả hai cùng dùng `AddToCartButton`. Lần chọn Table sau Card dùng cache.                                                                                   | Mở phiên mới, cả giải thích và Chat đều `miss`. Chat vẫn chưa biết bố cục hiện tại hoặc chức năng có được giữ khi đổi bố cục. |

### Đối chứng bằng các đoạn source chọn thủ công

Gọi riêng `createCodexProvider().explainDetailed` với câu hỏi và trích đoạn có vị trí từ file được phép đọc qua `createWorkspaceAccess`, kèm SHA-256 của file. Đối chiếu trích dẫn với source. Bốn nhóm dưới đây kiểm tra khả năng suy luận khi có thêm bằng chứng. Chúng không được tính vào kết quả E2E qua giao diện.

- **Đơn hàng.** Codex lần được `approve → execute → saveOrder`, bốn điều kiện duyệt, guard trong `execute` và lệnh duyệt theo danh sách ID. Nhánh mở chi tiết đi qua `setEditing` tới `OrderDrawer`. Xem [App](../tests/fixtures/react-orders/src/App.tsx#L100).
- **Giỏ và bố cục.** Ban đầu thiếu [dòng gọi trong ProductCard](../examples/react-ja/src/features/catalog/components/ProductCard.tsx#L24), Codex để ngỏ nhánh Card. Bổ sung dòng này giúp xác định hai nơi render, callback qua [hook](../examples/react-ja/src/features/catalog/hooks/useProductCatalog.ts#L53), [Context](../examples/react-ja/src/context/CartContext.tsx#L113), dispatch và nhánh `add`. Quan hệ tĩnh chưa chứng minh giỏ đã thay đổi.
- **Coupon và đặt hàng.** Một yêu cầu có cả `lib/http.ts` bị từ chối với `AI_CONTEXT_REJECTED`. Chưa xác định nguyên nhân cụ thể. Khi thu hẹp trích đoạn, Codex phân biệt [404 trả null](../examples/react-ja/src/services/coupons.ts#L9) với lỗi request, tìm được phụ thuộc vào tỷ lệ giảm giá và [luồng xác nhận](../examples/react-ja/src/features/checkout/hooks/useCheckout.ts#L49). Mở và hủy chỉ đổi trạng thái dialog. Xác nhận gọi tạo đơn, sau thành công xóa giỏ và chuyển tới chi tiết. Model thấy đường dẫn tương đối `/orders`. Tiền tố `/api` được kiểm tra riêng trong [HTTP client](../examples/react-ja/src/lib/http.ts#L7) và E2E.
- **Phân quyền.** Codex phân biệt admin và staff trong [route báo cáo](../examples/react-ja/src/App.tsx#L45), [menu](../examples/react-ja/src/layouts/Sidebar.tsx#L25) và nút giao hàng. Truy cập trực tiếp khi thiếu quyền dẫn về `/`. Quyền backend vẫn chưa xác định.

### Kiểm tra hồi quy và điểm cần xử lý ban đầu

`pnpm build:packages` đạt. Chạy lại hai nhóm đối chứng tự động, tách riêng với lượt dùng Codex thật.

| Lệnh                                                                                                         | Chromium |
| ------------------------------------------------------------------------------------------------------------ | -------- |
| `pnpm test:e2e --grep 'react Vite: (Inspector Lab\|approval guards\|commerce filters\|selected call sites)'` | 4/4      |
| `node examples/react-ja/scripts/test-workspace.mjs`                                                          | 6/6      |

[Giải thích phần tử](../packages/server/src/inspection.ts#L687) chọn bằng chứng cho vị trí đang xét. [Bản nháp QA](../packages/server/src/screen.ts#L155) sử dụng dữ liệu control của màn hình. Kết quả hai phép thử cho thấy cần kiểm tra lại cách chọn bằng chứng liên file cho giải thích và Chat, kể cả khóa cache khi cùng component xuất hiện ở nhiều nơi. Mọi mở rộng phải giữ giới hạn file được phép gửi và kiểm tra revision. Chưa thay đổi cấu hình mặc định hoặc logic sản phẩm trong lượt kiểm chứng này.
