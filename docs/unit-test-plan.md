# Từ phần tử đang chọn đến bản nháp Unit Test

**Ngày 23/12/2026 · Đã triển khai [Phase 1](adr/0078-unit-test-targets.md), [Phase 2](adr/0079-unit-test-review.md) và [Phase 3](adr/0080-vitest-draft.md) trong workspace.** Các phase của [kế hoạch sản phẩm](implementation-plan.md) có cách đánh số riêng.

## Kết quả cần bàn giao

Developer Alt + Click một phần tử trong ứng dụng, mở **Tests** trong Inspector, tìm hàm liên quan, xác nhận những tình huống có thể gây lỗi và sao chép bản nháp Vitest. PM có thể đối chiếu từng kết quả mong đợi với yêu cầu nghiệp vụ trước khi developer tạo mã.

| Mốc                 | Developer làm được gì?                                                              | Bằng chứng để chuyển mốc                                                                                  |
| ------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Phase 1 · Chọn đích | Xem hàm nào có thể kiểm thử độc lập, vị trí gọi và lý do đề xuất.                   | Tìm đúng hàm qua alias và component dùng chung. Xử lý được trường hợp không đủ bằng chứng.                |
| Phase 2 · Duyệt ca  | Chọn, sửa, thêm và xác nhận đầu vào cùng kết quả mong đợi khi AI tắt.               | Phân biệt hành vi suy ra từ code với kỳ vọng do người dùng xác nhận. Giữ được cả hai khi có mâu thuẫn.    |
| Phase 3 · Sinh mã   | Xem dữ liệu sắp gửi, yêu cầu AI tạo bản nháp Vitest, đối chiếu từng ca và sao chép. | Bản nháp đạt kiểm tra tĩnh. Bộ kiểm thử nội bộ chứng minh các ví dụ chuẩn chạy được và bắt được lỗi cố ý. |

**Điểm dừng của bản đầu là Copy.** Ghi file vào dự án, sửa code ứng dụng, chạy test từ Inspector, tự cài dependency, sinh mock và đo coverage thuộc các đề xuất sau. Trạng thái của bản nháp luôn ghi rõ **Chưa chạy**. Việc phát hiện lỗi hồi quy trong dự án khách hàng bắt đầu khi developer đưa test đã duyệt vào bộ kiểm thử và chạy định kỳ.

## Hai hành trình nghiệm thu

### A. Chọn tổng doanh thu trên React playground

1. Chọn số tiền trong thẻ doanh thu. [StatCard](../apps/playground-react/src/shared/ui/StatCard.tsx) hiển thị cùng một prop `value` cho bốn thẻ. Kiểm tra đúng nơi truyền prop trong [KpiGrid](../apps/playground-react/src/features/dashboard/ui/KpiGrid.tsx). Khi bằng chứng chưa đủ để phân biệt bốn thẻ, cho xem các nơi gọi và yêu cầu chọn lại tại vị trí có thể xác minh.
2. Cho xem đường đi `value → formatMoney(activeRevenue(orders))`. Phân biệt phép định dạng tiền với phép tính tổng. Developer chọn [activeRevenue](../apps/playground-react/src/entities/order/selectors.ts) và xem hàm phụ `orderTotal`. Không gộp logic đếm đơn của thẻ bên cạnh.
3. Hiện các ca bên dưới. Dùng dữ liệu tổng hợp hợp lệ theo [kiểu Order](../apps/playground-react/src/entities/order/model.ts). Kết quả mẫu trong bảng là kỳ vọng để nghiệm thu, cần được xác nhận trong UI.

| Ca  | Đầu vào rút gọn                                    | Kỳ vọng | Lỗi cần bắt                                     |
| --- | -------------------------------------------------- | ------: | ----------------------------------------------- |
| R1  | Mảng rỗng                                          |       0 | Thiếu giá trị khởi tạo khi cộng dồn             |
| R2  | Một đơn đã hủy, 1 × 900                            |       0 | Cộng cả đơn đã hủy                              |
| R3  | Chờ duyệt 2 × 100, đã hủy 1 × 900, đã giao 1 × 50  |     250 | Bỏ số lượng, cộng đơn hủy hoặc bỏ đơn chờ duyệt |
| R4  | Chờ duyệt 2 × 100, đã duyệt 3 × 10, đã giao 1 × 50 |     280 | Bỏ sót một trạng thái hợp lệ                    |

4. Thử nhập giả định từ PM “chỉ tính đơn đã giao”. Với R3, developer đổi kỳ vọng thành 50. Hiện đồng thời điều kiện trong code và kỳ vọng mới, yêu cầu xác nhận khác biệt. Bản nháp phải giữ `50`. Đây là kịch bản thử mâu thuẫn, chưa phải yêu cầu nghiệp vụ của playground.
5. Khi tạo bản nháp, kiểm tra import tới hàm thật và giá trị mong đợi độc lập, ví dụ `expect(activeRevenue(orders)).toBe(250)` cho R3 ban đầu. Không dùng chính phép tính đang kiểm thử để tạo expected.

### B. Chọn nút duyệt nhiều đơn

Trong [BulkActions của React](../apps/playground-react/src/features/orders/ui/BulkActions.tsx), `canApprove` là biến cục bộ phụ thuộc quyền, danh sách đơn và trạng thái lưu. `handleApprove` đóng trên dữ liệu của component. Trên Next.js, [nút duyệt](../apps/playground-next/app/components/BulkActions.tsx) nhận prop từ [trang client](../apps/playground-next/app/page.tsx).

- Trình bày các điều kiện tại đúng nơi gọi, kể cả phép phủ định trong `disabled={!canApprove}`. Gắn nhãn **Cần Component Test** cho hành vi bật, khóa và callback. Cho xem các ca về quyền, danh sách rỗng, trạng thái trộn và đang lưu.
- Ở React, cho phép chọn riêng hàm export `isPending` khi xác minh được liên kết. Ca `pending → true` và `approved → false` kiểm tra một đơn. UI giải thích phần quyền, số lượng đơn và callback còn nằm ngoài hàm này.
- Không sinh import giả cho `canApprove`, tự tách hàm hoặc thêm quy tắc “Admin, tối đa 10 đơn”. Quy tắc mới do PM nhập phải có nhãn nguồn riêng. Nếu thiếu đầu vào thể hiện quy tắc đó, giữ lại làm câu hỏi cần làm rõ.

## Phase 1 · Tìm đúng đối tượng kiểm thử

**Đầu vào** là một phiên chọn mở rộng còn hiệu lực trên React + Vite hoặc Next.js client với webpack và Turbopack. **Đầu ra** là danh sách đích, bằng chứng, mức hỗ trợ, gợi ý test framework và các giới hạn đã gặp.

| Việc                      | Package và cách triển khai                                                                                                                                                                                                                                                               | Điều kiện hoàn thành                                                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1. Chốt hợp đồng        | `core` định nghĩa schema chặt cho yêu cầu, kết quả, trạng thái và mã lý do. Server cấp ID theo phiên. Thêm sự kiện theo quy ước [events.ts](../packages/core/src/events.ts) và kiểm tra tương thích.                                                                                     | Client cũ vẫn dùng được luồng hiện có. Từ chối ID lạ, trường thừa, sai route và revision.                                                 |
| 1.2. Nối JSX tới khai báo | `server` chọn nơi gọi qua [screen-view](../packages/server/src/screen-view.ts) và [source-links](../packages/server/src/source-links.ts). `analyzer` dùng [định nghĩa đã thu thập](../packages/analyzer/src/source-definitions.ts), lần theo prop, handler, biến và import trong worker. | Có chuỗi vị trí từ JSX tới khai báo. Hai nơi gọi cùng tên được phân biệt. Lựa chọn thủ công giữa ứng viên mơ hồ không nâng mức xác minh.  |
| 1.3. Phân loại            | Worker kiểm tra export, kiểu tham số, kiểu trả về, biến đóng, import và tác dụng phụ nhìn thấy được. Dừng khi gặp vòng lặp, vượt ngân sách hoặc phụ thuộc chưa phân giải.                                                                                                                | Mỗi đích có lý do cụ thể và liên kết tới bằng chứng được phép xem. Chỉ đích đủ điều kiện mới chuyển sang sinh Unit Test.                  |
| 1.4. Nhận diện dự án      | Node đọc có giới hạn manifest được phép, file test cạnh module và import test framework. Xác định theo package chứa đích trước, sau đó mới xét workspace. Đọc tĩnh, không nạp cấu hình thực thi.                                                                                         | Phân biệt Vitest, Jest, nhiều framework và chưa xác định. Hiển thị bằng chứng, mức chắc chắn về khả năng thu thập file và phạm vi đã tìm. |
| 1.5. Hiển thị             | `inspector` thêm tab Tests vào [IDE](../packages/inspector/src/ide-panel.ts). Mỗi hàng có tên, vị trí tương đối, loại test, lý do, nút xem nguồn và chọn đích.                                                                                                                           | Dùng được bằng bàn phím và trên panel hẹp. Đổi tab giữ lựa chọn hợp lệ. Đổi phần tử hoặc HMR làm mất hiệu lực kết quả cũ.                 |

### Quy tắc chọn đích

| Trường hợp                                                                                                          | Hành động                                                                                       |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Hàm đồng bộ có named export, đầu vào dựng được từ dữ liệu đơn giản, kết quả là chuỗi, số hữu hạn, boolean hoặc null | Đề xuất Unit Test nếu đường import và các phụ thuộc cần thiết đã được xác minh.                 |
| Biểu thức cục bộ, callback phụ thuộc state, hook hoặc context                                                       | Đề xuất Component Test hoặc Hook Test và cho xem ca liên quan. Tìm hàm độc lập bên dưới nếu có. |
| I/O, thời gian, ngẫu nhiên, trạng thái toàn cục, khởi tạo module có tác dụng phụ, hàm async hoặc cần mock           | Nêu dependency và lý do cần kiểm thử khác. Hoãn sinh mã trong bản đầu.                          |
| Thiếu bằng chứng, giới hạn đồ thị, nhiều caller chưa phân biệt, nguồn bị chặn hoặc phần tử server-only              | Trả trạng thái cụ thể. Chỉ dẫn xem lại nơi gọi hoặc chọn phần tử client khi phù hợp.            |

Phân tích tĩnh chỉ xác minh quan hệ trong source. Không tuyên bố hàm thuần tuyệt đối hoặc đã chạy. Mỗi kết luận mang `VERIFIED`, `INFERRED` hoặc `UNKNOWN`, vị trí bằng chứng nếu có, thời điểm, revision và trạng thái cache.

**Phát hiện test có sẵn.** Bắt đầu từ các tên cạnh module như `selectors.test.ts` và `selectors.spec.ts`. Xác minh liên kết qua import cùng symbol và lời gọi trong test. Tách “tìm thấy file”, “tìm thấy tham chiếu” và “chưa xác định coverage”. Không suy ra thiếu test từ việc tìm kiếm hữu hạn. Khi `package.json` nằm ngoài quyền đọc, trả “Chưa xác định” và cho developer chọn định dạng Vitest để xem mẫu.

Ví dụ chính repo này có [Vitest ở root](../vitest.config.ts) với `include` giới hạn trong các package và `tests/active`. Hai playground [React](../apps/playground-react/package.json) và [Next](../apps/playground-next/package.json) chưa khai báo script test riêng. Gợi ý vị trí tham chiếu bên cạnh module phải kèm tình trạng thu thập file. Nếu chỉ phát hiện Jest, báo rõ bản đầu hỗ trợ sinh Vitest và yêu cầu chọn rõ định dạng trước khi tiếp tục.

**Cổng nghiệm thu 1.** Chạy cả hai hành trình với AI tắt. Kiểm tra thêm alias Windows, barrel export, tên trùng, nhiều nơi gọi, module có tác dụng phụ, file bị loại, manifest thiếu, cấu hình sai và giới hạn phân tích. Mở Tests không kích hoạt suy luận AI, gọi API nghiệp vụ hoặc duyệt cây toàn repo.

## Phase 2 · Đề xuất ca và xác nhận kỳ vọng

**Mục tiêu** là tạo bộ ca có thể duyệt được ngay trên máy developer. Mỗi ca gắn với một đích và phiên bản mã nguồn cụ thể.

1. **Trích quy tắc.** Worker nhận đích đã chọn, đọc AST cho `if`, nhánh trả về sớm, toán tử ba ngôi, phủ định, `&&`, `||`, so sánh literal và độ dài mảng. Hỗ trợ mẫu `every`, `filter` và `reduce` đơn giản của hai ví dụ. Ghi vị trí và toán tử gốc. Biểu thức lạ chuyển sang cần xác nhận, không chạy code ứng dụng.
2. **Sinh dữ liệu mẫu.** Tạo ca hợp lệ cơ sở rồi thay một điều kiện mỗi lần, giữ các điều kiện còn lại thỏa mãn nếu có thể. Với giới hạn nguyên xác định được, xét ngay dưới, bằng và ngay trên ngưỡng. Với mảng, xét rỗng, một phần tử, đồng nhất và trộn trạng thái. Dùng fixture tổng hợp theo kiểu dữ liệu đã được phép đọc. Từ chối giá trị không biểu diễn được, dữ liệu nhạy cảm và kích thước vượt giới hạn.
3. **Loại trùng và xếp thứ tự.** Ưu tiên ca người dùng thêm, nhánh nghiệp vụ, biên và lỗi. Gộp đầu vào tương đương có cùng kỳ vọng. Nếu cùng đầu vào có hai kỳ vọng khác nhau, yêu cầu giải quyết xung đột. Hiện số ca bị giới hạn và phần chưa phân tích được.
4. **Cho developer duyệt.** Mỗi hàng hiển thị điều kiện, đầu vào, kỳ vọng, nguồn và trạng thái. Cho phép chọn, bỏ, thêm, sửa, xóa và xem dòng nguồn. Gợi ý từ code mang nhãn “Suy ra từ source”. Developer có thể ghi yêu cầu của PM và nhập kỳ vọng độc lập. Ghi chú tự do ở lại trình duyệt. Kỳ vọng chưa rõ để trống.
5. **Khóa bộ ca đã xác nhận.** Chỉ gửi sang bước tạo mã những ca được chọn có đầu vào hợp lệ và kỳ vọng rõ ràng. Sửa dữ liệu phải xác nhận lại. Khi đổi target hoặc source thay đổi, hủy bản xác nhận cũ và yêu cầu duyệt lại. Ca cho component được xem và sao chép dưới dạng bảng mô tả.

Ví dụ với hàm giả lập có điều kiện `orders.length > 10`, các ca 9, 10 và 11 kiểm tra giá trị biên. Với điều kiện thực tế `selected.length > 0 && selected.every(isPending)`, cần ca rỗng riêng vì `every` trên mảng rỗng trả về true. Kết quả cho nút còn phụ thuộc quyền và trạng thái lưu.

**Cổng nghiệm thu 2.** Cùng snapshot phải cho thứ tự ca ổn định. Chạy được khi AI tắt. Kiểm tra `>` và `>=`, phủ định, biểu thức lồng, mảng rỗng, `false`, `0`, chuỗi rỗng, `null` và kỳ vọng chưa nhập. Chứng minh R3 có thể đổi từ 250 sang 50 mà vẫn giữ dấu vết nguồn. HMR ở caller hoặc helper làm hết hiệu lực bản xác nhận, kể cả khi JSX không đổi.

## Phase 3 · Sinh và sao chép bản nháp Vitest

**Phạm vi đề xuất** là một hàm đủ điều kiện mỗi lần, TypeScript, Vitest, fixture thuần dữ liệu và assertion giá trị đơn giản. Tên file hiển thị là vị trí giả định để tính import tương đối. Nếu đã có test cạnh module, ưu tiên bản nháp bổ sung có hướng dẫn ghép import và cảnh báo trùng tên.

| Việc                  | Cách triển khai                                                                                                                                                                                                                                | Kiểm tra bắt buộc                                                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1. Xem trước        | Hiện tên đích, file nguồn tương đối, đoạn dự kiến gửi, ca đã duyệt, provider, model và dung lượng. Đề xuất quyền riêng `ai.generateTests` mặc định tắt, độc lập với quyền sửa mã.                                                              | Bật AI, cấp quyền sinh test, cấp quyền từng nguồn và bấm Generate mới gửi. Khi thiếu quyền, vẫn dùng được Phase 1–2.                                           |
| 3.2. Chuẩn bị yêu cầu | Server đối chiếu lại phiên, ID, hash, đường dẫn, quyền và giới hạn. Chỉ gửi khai báo tối thiểu được phép cùng dữ liệu tổng hợp và kỳ vọng đã xác nhận.                                                                                         | Từ chối nguồn thay đổi, dữ liệu có dấu hiệu bí mật, ID giả, trường thừa và yêu cầu quá lớn trước khi gọi provider.                                             |
| 3.3. Sinh có cấu trúc | Bổ sung khả năng tạo test riêng trong `ai`, giữ tương thích provider hiện có. Dùng Claude Code hoặc Codex đã được phép với chế độ chỉ đọc, không công cụ. AI đề xuất tên nhóm, tên ca và cách tổ chức các ca đơn lẻ hoặc bảng tham số theo ID. | Ghim provider và model đã hiển thị. Schema từ chối thiếu, trùng hoặc thừa ID. Provider không quyết định đường dẫn, import, input hoặc expected.                |
| 3.4. Tạo mã           | Node dựng TypeScript từ kế hoạch đã kiểm tra, dùng `describe`, `it` hoặc `it.each`, `expect` của Vitest và import thật đã phân giải. Serialize bằng literal an toàn. Kiểm tra AST trong bộ nhớ với danh sách cấu trúc cho phép.                | Mỗi ca đã chọn có một assertion tương ứng gọi hàm thật. Chặn `skip`, `only`, import tùy ý, lệnh shell, mã khởi tạo lạ, assertion vô nghĩa và thay đổi kỳ vọng. |
| 3.5. Preview và Copy  | Hiện code chỉ đọc, liên kết từng ca với assertion, trạng thái cú pháp, import, kiểu và **Chưa chạy**. Cho sửa ca rồi tạo lại, hủy yêu cầu và copy bằng bàn phím.                                                                               | Lỗi cú pháp hoặc sai đích chặn bản nháp. Thiếu kiểu thư viện ghi “Chưa kiểm tra đủ”. Clipboard bị từ chối thì cho chọn văn bản thủ công.                       |

**Vì sao giới hạn vai trò AI?** Với R3, nếu developer duyệt 50 còn code hiện tại trả 250, test cần phát hiện khác biệt. Server giữ nguyên các giá trị đã xác nhận. Trong thử nghiệm, so sánh với cùng bộ ca được dựng bằng mẫu cục bộ để đo AI giúp giảm bao nhiêu công sửa tên, nhóm và cách đọc test. Nếu lợi ích nhỏ, ưu tiên mẫu cục bộ cho dạng đơn giản.

**Ví dụ đầu ra tối thiểu.** Giả sử developer đặt file test cạnh `selectors.ts`, chọn R1 và xác nhận kết quả là 0. Bản sao phải chứa đầy đủ import và có thể đọc độc lập với Inspector.

```typescript
import { expect, it } from 'vitest';
import { activeRevenue } from './selectors';

it('trả về 0 khi danh sách đơn hàng rỗng', () => {
  expect(activeRevenue([])).toBe(0);
});
```

Với R2–R4, bản sao phải có dữ liệu mẫu đủ các trường bắt buộc của `Order`. Nếu không dựng được một trường an toàn, chỉ rõ trường cần nhập và quay về Phase 2. Không dùng ép kiểu để che dữ liệu thiếu.

**Cổng nghiệm thu 3.** Dùng CLI giả lập cho cả hai provider để kiểm tra payload và phản hồi trong CI. Chạy bản nháp chuẩn trong fixture Vitest tách biệt của repo, đối chiếu với ca đã duyệt và các biến thể lỗi bên dưới. Chỉ chạy mã fixture do nhóm kiểm soát. Ghi nhận riêng mọi đánh giá dùng tài khoản AI thật khi có quyền.

## Hợp đồng và vòng đời dữ liệu

Tên dưới đây là đề xuất thiết kế cho giai đoạn triển khai.

| Dữ liệu        | Nơi sở hữu                                       | Nội dung tối thiểu                                                                                                                        |
| -------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `TestTarget`   | Server cấp từ kết quả worker                     | ID ngắn hạn, loại đích, symbol, nguồn, bằng chứng, lý do đủ hoặc thiếu điều kiện, liên kết tới snapshot và dependency.                    |
| `TestScenario` | Inspector khi chỉnh sửa, server xác thực khi gửi | ID, target, loại ca, input có kiểu, expected có trạng thái riêng, nguồn kỳ vọng, bằng chứng, trạng thái xác nhận. Ca tự thêm có ID riêng. |
| `TestDraft`    | Bộ nhớ phiên                                     | ID yêu cầu, phiên bản bộ ca, đích, danh sách ID, provider, model, mã xem trước, kiểm tra tĩnh, trạng thái chưa chạy.                      |

- **Phiên.** Mở Tests mới yêu cầu phân tích. Dùng định danh client, route, selection và revision hiện có. Client chỉ gửi ID do server cấp cho việc chọn nguồn. Giới hạn một yêu cầu đang chạy và một lựa chọn chờ mới nhất mỗi client. Chặn nhấp đúp, bỏ phản hồi đến muộn. Hủy khi đóng Inspector, đổi đích, đổi route hoặc mất kết nối. Hết hạn phiên phải chọn lại.
- **Độ mới.** Đối chiếu hash nguồn, helper, alias, dependency và cấu hình ảnh hưởng tới kết quả trước khi tạo prompt và trả bản nháp. Khi HMR làm kết quả cũ, vô hiệu hóa Generate và Copy đến lúc phân tích lại. Thay đổi cấu hình cần khởi động lại theo quy ước integration hiện có.
- **Quyền đọc.** Dùng [workspace access](../packages/analyzer/src/workspace.ts) và các ràng buộc [source preview](adr/0063-flow-source-preview.md). Kiểm tra canonical path, inode, loại file, dung lượng, loại trừ bắt buộc và vùng riêng tư. Đọc được source không tự cấp quyền gửi AI. Tuyệt đối tránh RPC nhận đường dẫn tùy ý.
- **Dữ liệu truyền đi.** Quyền sinh test cần quy định rõ việc truyền fixture do developer nhập. Chỉ gửi dữ liệu đã preview sau thao tác chủ động, theo `ai.permittedPaths`. Không lấy DOM text, giá trị form, thông tin đăng nhập, nội dung test có sẵn hay toàn bộ file để làm prompt. Không ghi case, prompt, source hoặc draft vào log, SQLite hay localStorage. Chỉ log mã sự kiện và metadata được phép.
- **Giới hạn khởi điểm để thử.** Tối đa 8 đích, 12 ca mỗi đích, 4 file test ứng viên mỗi đích, 32 KiB bản nháp. Áp dụng giới hạn thấp hơn nếu bridge, worker hay provider yêu cầu. Đo trước khi chốt. Khi vượt mức, nêu phần bị giới hạn và cho phép giảm phạm vi. Không tự bỏ ca đã xác nhận.
- **Khôi phục.** Timeout, quota, hủy và phản hồi sai schema có mã lỗi riêng. Giữ ca hợp lệ trong bộ nhớ khi provider lỗi. Chỉ gửi lại theo yêu cầu, trong ngân sách hiện có. AI tắt, hover, đổi tab và HMR không khởi chạy suy luận cho tính năng này.

## Kế hoạch thực hiện và ước lượng

Ước lượng sơ bộ cho một developer quen repo, gồm viết test, review và sửa lỗi theo từng mốc. Mỗi PR là một phần việc đề xuất. Các mốc phụ thuộc tuần tự. Chốt lại thời lượng sau khi kiểm chứng khả năng phân biệt các nơi gọi ở PR 2.

| PR dự kiến | Phạm vi bàn giao                                                                | Phụ thuộc     | Ngày công |
| ---------- | ------------------------------------------------------------------------------- | ------------- | --------: |
| 1          | ADR đề xuất, schema, fixture đầu ra chuẩn, quyền và vòng đời phiên              | Duyệt phạm vi |       1–2 |
| 2          | Worker phân tích đích, theo caller và import, nhận diện framework, giới hạn đọc | 1             |       3–4 |
| 3          | Bridge, tab Tests, trạng thái lỗi và E2E Phase 1                                | 2             |       2–3 |
| 4          | Quy tắc sinh ca, dữ liệu mẫu và giới hạn tổ hợp                                 | 3             |       3–4 |
| 5          | Bảng ca, nhập kỳ vọng, xử lý mâu thuẫn và E2E Phase 2                           | 4             |       2–3 |
| 6          | Quyền AI, preview payload, routing, schema phản hồi và fixture CLI              | 5             |       3–4 |
| 7          | Dựng mã Vitest, kiểm tra AST, preview và copy                                   | 6             |       2–3 |
| 8          | Thử lỗi cố ý, hồi quy hai integration, đo thời gian và cập nhật hướng dẫn       | 7             |       2–3 |
| **Tổng**   | **Phase 1 khoảng 6–9 ngày, Phase 2 khoảng 5–7 ngày, Phase 3 khoảng 7–10 ngày**  |               | **18–26** |

PM duyệt các quy tắc và kết quả mong đợi của fixture. Developer xác minh vị trí nguồn, dữ liệu mẫu và khả năng chạy test. Người review kiểm tra riêng việc truyền dữ liệu, tác dụng phụ, hành vi khi thiếu bằng chứng và khả năng phát hiện lỗi.

## Kiểm chứng và tiêu chí bàn giao

| Nhóm            | Kiểm tra cần bổ sung khi triển khai                                                                                                                                                                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit            | Đặt `*.test.ts` cạnh schema, phân tích symbol, sinh ca, quản lý phiên, kiểm tra output và dựng mã. Kiểm tra Unicode, dấu nháy, ký tự xuống dòng, trường dữ liệu đặc biệt và kiểu không hỗ trợ.                                                                                           |
| Integration     | Trong `tests/active/integration`, dùng worker thật, nhiều client, hash thay đổi, policy bị thu hồi, hủy và quota. Đếm chính xác số lần gọi CLI giả lập. Kiểm tra payload đã lọc và từ chối response sai.                                                                                 |
| Chromium        | Mở rộng [analysis-ui](../tests/e2e/analysis-ui.spec.ts) và [frameworks](../tests/e2e/frameworks.spec.ts). Chạy chọn thẻ, chọn nút, chọn nhầm caller, HMR khi đang sinh, thay đổi kỳ vọng và clipboard lỗi. Kiểm tra cả ba ngôn ngữ UI, hai theme, bàn phím, panel hẹp và focus khi đóng. |
| Production      | Mở rộng kiểm tra [React](../tests/active/integration/production-react.test.ts) và [Next](../tests/active/integration/production-frameworks.test.ts) để loại trừ UI, bridge, marker, dữ liệu test và đường dẫn máy khỏi output production.                                                |
| Chất lượng test | Fixture chuẩn phải qua trên hàm gốc với R1–R4. Chạy riêng ba biến thể cố ý cộng đơn hủy, bỏ số lượng, bỏ đơn pending. Mỗi biến thể phải bị ít nhất một assertion phù hợp phát hiện. Ca R3 theo yêu cầu giả định phải thất bại trên source hiện tại đúng vì 250 khác 50.                  |

**Thứ tự chạy khi triển khai.** Chạy test mục tiêu sau khi build package, sau đó `pnpm check`, rồi `pnpm test:e2e --workers=1 --grep "Unit Test"` với nhóm kịch bản mới có tiền tố đó. Chạy bộ E2E đầy đủ trước khi kết thúc Phase 3 theo [testing policy](testing.md). Ghi riêng kết quả trên React + Vite, Next.js webpack và Turbopack. Xác minh trên Windows và Linux. Ghi rõ lỗi môi trường như quyền tạo symlink.

**Đo giá trị.** Với cùng bộ ví dụ, ghi số đích đúng trên tổng đích được đề xuất, số ca được developer giữ hoặc sửa, số bản nháp chạy được trong fixture, số biến thể lỗi bị phát hiện và thời gian từ chọn phần tử tới bản nháp đã duyệt. Tách lần đầu và dùng lại cache, thời gian chờ AI và thao tác của developer. Báo số mẫu, lỗi và lần thiếu dữ liệu. Đây là kế hoạch đo, chưa có kết quả benchmark.

**Tài liệu đi kèm từng mốc.** Khi triển khai, cập nhật kiến trúc, hướng dẫn Inspector, cấu hình quyền AI, ví dụ chạy thử, tiến độ và kiểm thử. Đối chiếu [ADR 0065](adr/0065-developer-inspector.md) về vai trò developer, [ADR 0066](adr/0066-task-provider-routing.md) về routing, [ADR 0070](adr/0070-draft-quality.md) về giới hạn kiểm tra trong bộ nhớ và [ADR 0077](adr/0077-project-aliases-and-shared-components.md) về alias và caller. Tách hợp đồng sinh Unit Test khỏi QA thủ công và đề xuất sửa source.
