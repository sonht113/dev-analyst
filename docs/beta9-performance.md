# Beta.9 · Hiệu năng phân tích và mở inspector

Ngày 19/12/2026, trên playground React + Vite chạy Windows, thời gian trung vị từ lúc lưu file đến khi chỉ mục nhận đúng phiên bản mới giảm từ **713–729 ms xuống 163–194 ms**. Vòng hai trước đó giảm thời gian trung vị mở panel lần đầu từ 1.150,4 xuống 561,5 ms. Các bảng ở cuối tài liệu giữ kết quả vòng đầu so với `a4f5ff1`.

## Vòng ba · HMR và chỉ mục sau khi lưu

Chạy riêng `pnpm benchmark:beta9 --hmr` cho một tab và `pnpm benchmark:beta9 --hmr-tabs` cho bốn tab. Mỗi lượt dùng bản sao mới của playground, Vite 8.3.5, Chromium 158 headless và AI tắt. Mỗi cấu hình có hai lượt đối chứng trên workspace sau vòng hai và bốn lượt với bản sửa HMR. Các ô ghi p50 / p95 theo ms, tính riêng trên 20 lần ghi mỗi lượt, kể cả lần đầu.

| Lượt    |   DOM 1 tab |   Chỉ mục 1 tab |   DOM 4 tab |   Chỉ mục 4 tab |
| ------- | ----------: | --------------: | ----------: | --------------: |
| Trước A | 50,2 / 67,6 | 712,7 / 1.488,9 | 61,3 / 67,3 | 729,2 / 1.426,7 |
| Trước B | 49,2 / 67,2 | 714,5 / 1.205,9 | 64,5 / 80,9 | 716,0 / 1.417,8 |
| Sau A   | 49,6 / 64,7 |   182,1 / 731,3 | 64,0 / 81,3 |   169,4 / 204,8 |
| Sau B   | 51,1 / 66,1 |   170,3 / 235,3 | 57,5 / 67,0 |   170,3 / 201,4 |
| Sau C   | 49,7 / 66,6 |   182,6 / 279,1 | 59,7 / 72,0 |   165,0 / 197,8 |
| Sau D   | 56,6 / 66,3 |   193,7 / 262,6 | 59,0 / 80,9 |   162,5 / 198,4 |

Đồng hồ bắt đầu trước khi ghi thuộc tính mới vào nút 保存 trong `InspectorLab.tsx`. Mốc DOM yêu cầu giá trị thuộc tính mới. Mốc chỉ mục yêu cầu một phần tử của file đó ở trạng thái READY cùng SHA-256 của lần ghi hiện tại. Mỗi lần ghi chờ tất cả các tab đạt cả hai mốc, giữ nguyên `performance.timeOrigin`, rồi mới sửa tiếp. Mỗi mẫu bốn tab đo đến tab cuối cùng. Hai kịch bản có thời gian chuẩn bị trang khác nhau, nên chỉ so sánh trước và sau trong cùng kịch bản.

Thời gian cập nhật DOM gần như giữ nguyên. Chỉ mục file vừa sửa nhanh hơn, dù mẫu chậm nhất sau sửa vẫn mất 854,5 ms ở một tab. Lần ghi đầu giảm từ 1.435–1.764 ms xuống 150–279 ms. Khi dừng ghi, mọi mục đã thu thập trên trang, gồm cả `App.tsx`, cùng đạt READY sau 482–1.750 ms tính từ lần ghi cuối. Mốc toàn trang chỉ đo sau tối ưu, mỗi lượt một mẫu. Mốc này không xác nhận mọi module của ứng dụng hoặc tác vụ ghi SQLite đều đã hoàn tất.

[ADR 0059](adr/0059-hmr-index.md) giải thích cách ưu tiên phiên bản mới, gom việc phân tích lại file phụ thuộc và giảm số lần khởi động lại worker. Bài đo giới hạn ở thay đổi thuộc tính JSX trong một file hiện trên màn hình. Bài [Chromium](../tests/e2e/preanalysis.spec.ts) kiểm tra riêng việc React thay node, hoàn tác và giữ state ở hai tab.

## Vòng hai · Mở lần đầu

`pnpm benchmark:beta9 --startup` chạy 6 lần với AI tắt. Mỗi lần dùng bản sao mới của playground, Vite server mới, Chromium mới và một lần chọn nút duyệt đơn với trạng thái `miss`. Cùng tiến trình Node chạy cả 6 lần nên cache module của Node và cache hệ điều hành có thể còn nóng. Báo cáo trung vị theo thứ hạng gần nhất và giá trị lớn nhất. Với 6 mẫu, p95 theo cách này trùng giá trị lớn nhất.

| Mốc đo (ms)                | Trước p50 | Sau p50 | Trước tối đa | Sau tối đa |
| -------------------------- | --------: | ------: | -----------: | ---------: |
| Điều hướng đến Alt + click |     719,0 |   708,8 |        920,7 |      948,3 |
| Alt + click đến READY      |     599,5 |   156,4 |      1.488,4 |      221,5 |
| Alt + click đến panel      |   1.150,4 |   561,5 |      1.506,2 |      676,8 |
| Điều hướng đến panel       |   1.956,7 | 1.314,8 |      2.409,0 |    1.543,3 |

Thời gian điều hướng tính từ `performance.timeOrigin`, bao gồm tải ứng dụng, kết nối bridge và thao tác lọc, chọn đơn 42. Vite đã lắng nghe trước khi điều hướng. Tính riêng từng mẫu trước khi lấy phân vị.

Theo [ADR 0058](adr/0058-first-inspection.md), route hợp lệ đầu tiên có thể nạp trước hai worker dùng chung cho các tab. Chi phí CPU và bộ nhớ phát sinh sớm hơn, kể cả khi chưa chọn phần tử. Sau khi xử lý, pool giữ tối đa một worker rảnh. Server gom các nhóm file mới sau 275 ms thay vì 150 ms, nên một nhóm đơn lẻ có thể chờ thêm 125 ms. Thao tác chọn trực tiếp gửi yêu cầu ngay sau khi lấy metadata.

## Vòng hai · Nhiều tab

`pnpm benchmark:beta9 --tabs` mở 2 rồi 4 tab chung một browser context, cùng route. Mỗi kịch bản chạy thử hai vòng, sau đó đo 20 vòng đồng thời bằng `Promise.all`. Mỗi tab mở lại một nút cố định, xen kẽ giữa duyệt đơn và 保存 theo thứ tự tab. Kịch bản cuối đổi nút sau mỗi vòng trên cả 4 tab. Các phân vị tính cho từng lần chọn, gộp 40 hoặc 80 mẫu. Mọi mẫu đều phải có phân tích `fresh`. Tác vụ nền vẫn có thể đang chạy khi bắt đầu đo.

| Panel (p50 / p95, ms) |      Trước A |      Trước B |       Sau A |       Sau B |
| --------------------- | -----------: | -----------: | ----------: | ----------: |
| 2 tab                 | 70,8 / 258,1 | 65,7 / 195,4 | 45,6 / 60,7 | 47,3 / 65,3 |
| 4 tab                 | 92,3 / 163,2 | 90,0 / 119,8 | 70,1 / 87,1 | 73,8 / 84,7 |
| 4 tab đổi nút         |            — |            — | 66,9 / 80,6 | 66,6 / 76,0 |

Khi một phần tử đã READY đúng revision và loại, trình duyệt bỏ qua yêu cầu tăng ưu tiên nếu không còn AI xếp hàng. Nhờ vậy các tab tránh được một lượt kiểm tra hash trùng và cập nhật tiến độ. Server vẫn xác minh nguồn khi mở kết quả. Kịch bản đổi nút được bổ sung sau khi đo mốc trước. Mỗi vòng chạy sau kịch bản 4 tab cố định nên cache đã nóng hơn. Hai lượt sau có p95 dưới [100 ms](project-constitution.md#9-cache), nhưng mẫu chậm nhất trong lượt A với 2 tab vẫn mất 241,2 ms. RSS Node sau 2 tab lần lượt là 847 và 865 MiB trước, 625 và 587 MiB sau. Sau 4 tab cố định là 631 và 580 MiB trước, 597 và 593 MiB sau. Các mốc này không đo đỉnh bộ nhớ.

## Vòng hai · Một lượt Codex thật

Chỉ chạy `pnpm benchmark:beta9 --codex-luna` khi chấp nhận gửi bằng chứng mã demo đến Codex và chi phí có thể phát sinh. Script chỉ bật `gpt-6-luna` trong bản sao tạm, dùng mức suy luận `low` của provider, không fallback, không sửa mã, không dịch cả trang hay gửi văn bản runtime. Phạm vi cho phép gồm `src/components/InspectorLab.tsx`, `src/services/orders.ts` và `src/App.tsx`. Nhãn 保存 có bản dịch trong từ điển cục bộ.

Sau khi CLI sẵn sàng, một lần chọn 保存 cho kết quả tĩnh sau 222,7 ms, panel sau 493,1 ms và phản hồi AI sau 15.758,9 ms tính từ cùng lần nhấn. Bridge báo `inference-verified`, cache `miss`. Cả 4 nhận định đều có vị trí nguồn và mức tin cậy tối đa INFERRED. Phép đo không đánh giá độ chính xác của nội dung, giá tiền hay độ trễ điển hình. Không chạy lại model sau khi tinh chỉnh ưu tiên hàng đợi.

## Vòng hai · Kiểm tra HMR và Next.js

Chạy lại `pnpm benchmark:beta9 --hmr` hai lượt, mỗi lượt sửa 20 lần trong bản sao tạm. Cả 40 lần giữ nguyên trang và đạt READY đúng hash mới. Các mốc dưới đây tính từ lúc bắt đầu ghi file.

| Kết quả HMR (p50 / p95, ms)    |      Vòng một |      Vòng hai A |      Vòng hai B |
| ------------------------------ | ------------: | --------------: | --------------: |
| DOM nhận mã mới                |   49,3 / 61,3 |     50,4 / 66,1 |     55,8 / 67,8 |
| Chỉ mục đúng revision và READY | 713,9 / 781,4 | 788,9 / 1.429,3 | 800,2 / 1.635,1 |

Độ trễ đuôi của chỉ mục tăng ở cả hai lượt. Phép đo bắt đầu khi InspectorLab đã READY, lúc các file khác có thể còn đang xếp hàng. Trong một lượt chẩn đoán riêng, lần sửa đầu mất 1.450 ms. Các tác vụ nền vẫn chạy trong lúc chờ nhóm `page.index` chứa InspectorLab mới. Chưa xác định nguyên nhân của tất cả mẫu chậm. Với 20 mẫu, p95 là mẫu chậm thứ hai.

Trong lượt E2E dùng Next.js 16.4.6, thời gian chọn nút đến READY là 1.034 ms trên Webpack và 2.011 ms trên Turbopack. Điều hướng tới đơn 42 đến khi chỉ mục có kết quả mất 2.440 và 1.588 ms tương ứng. Mỗi bundler có một mẫu, bao gồm thời gian chờ của Playwright và có thể cả biên dịch. Số đo này chưa đủ để kết luận mức cải thiện trên Next.js.

## Vòng một · Kết quả

Các số đo tính bằng ms. Mỗi ô ghi **p50 / p95** của một lượt chạy độc lập. Mỗi lượt có 40 mẫu cho từng hàng, dùng thứ hạng gần nhất (mẫu thứ 20 và 38 sau khi sắp xếp). Cột trước dùng mã tại `a4f5ff1`, cột sau dùng mã workspace đã tối ưu. Không chạy các bộ test cùng lúc với benchmark.

| Phép đo                               |       Trước A |       Trước B |         Sau A |         Sau B |
| ------------------------------------- | ------------: | ------------: | ------------: | ------------: |
| Duyệt đơn · phân tích READY           |   47,1 / 77,1 |   48,5 / 85,6 |   23,2 / 44,2 |   23,1 / 60,9 |
| Duyệt đơn · panel                     |   60,2 / 95,2 |  61,3 / 110,4 |   30,5 / 57,5 |   31,7 / 75,1 |
| 保存 · phân tích READY                |   49,4 / 63,2 |   50,6 / 66,6 |   45,6 / 63,7 |   45,1 / 75,2 |
| 保存 · panel                          |   61,7 / 83,1 |   63,3 / 81,3 |   59,2 / 81,8 |   57,7 / 95,5 |
| Hai tab · panel                       |  82,3 / 127,6 |  79,4 / 133,2 |  78,0 / 104,7 |  74,4 / 108,7 |
| AST App · 18 file                     | 185,6 / 243,5 | 185,1 / 205,3 | 117,3 / 142,3 | 118,6 / 248,4 |
| AST ProductListPage · 18 file         | 135,8 / 143,7 | 135,9 / 162,9 | 111,3 / 123,8 | 123,6 / 140,8 |
| AST CartPage · 14 file                | 103,0 / 111,1 | 106,4 / 120,3 |   86,3 / 98,0 |  92,4 / 115,3 |
| SQLite · đọc và xác minh InspectorLab |             — |   30,9 / 36,7 |   35,3 / 54,9 |   29,4 / 39,5 |

Kết quả rõ nhất là thời gian trung vị mở lại nút duyệt giảm gần một nửa và thời gian trung vị phân tích App giảm khoảng 36%. Các mẫu chậm nhất còn biến động. P95 của App và 保存 tăng ở lượt B. P95 đọc SQLite cao hơn mốc trước ở cả hai lượt. Lượt trước A hoàn tất phần AST và trình duyệt, sau đó bước ghi dữ liệu đo SQLite thiếu danh sách import chưa phân giải nên bị từ chối. Đã bổ sung đầy đủ phụ thuộc cho các lượt còn lại. Chưa đủ dữ liệu để kết luận SQLite nhanh hơn hoặc xác định nguyên nhân dao động.

### Lần mở đầu và bộ nhớ

| Quan sát từng lượt                                    |         Trước A |         Trước B |           Sau A |           Sau B |
| ----------------------------------------------------- | --------------: | --------------: | --------------: | --------------: |
| Tạo Vite đến khi lắng nghe (ms)                       |             233 |             233 |             227 |             311 |
| Duyệt lần đầu, cache miss · READY (ms)                |             714 |             724 |             681 |             748 |
| Duyệt lần đầu, cache miss · panel (ms)                |           1.332 |           1.568 |           1.264 |           1.291 |
| RSS Node trước chọn / sau một tab / sau hai tab (MiB) | 581 / 694 / 721 | 581 / 726 / 730 | 560 / 705 / 756 | 546 / 637 / 735 |

Mỗi ô thời gian ở bảng này là một quan sát. Lần duyệt đầu diễn ra khi trang đang chuẩn bị dữ liệu. RSS gồm tiến trình benchmark, Vite và các worker, không gồm Chromium. Không ép thu gom rác. Các mốc RSS chưa đủ để đánh giá rò rỉ trong phiên dài.

## Chạy lại

Tại thư mục gốc đã cài dependencies và Chromium theo [hướng dẫn kiểm thử](testing.md#commands), chạy `pnpm benchmark:beta9`. Lệnh build thư viện, dùng [script đo](../tests/active/beta9-benchmark.ts), tự đóng Chromium, Vite, worker SQLite và xóa bản sao tạm. Không cần tài khoản AI. Để so sánh hai revision, dùng cùng script và chạy từng revision trên cùng máy, dừng watcher và các suite khác trước khi đo.

- Windows x64, Ryzen 5 5500, RAM 15,9 GiB, Node 24.22.1, pnpm 10.33.0, Vite 8.3.5 và Chromium headless 158.0.8127.18. Các package workspace vẫn mang version beta.8. AI tắt, giao diện IDE, API demo.
- `analyzeScreen` chạy tuần tự với `screenLimits`, ba lượt làm nóng mỗi entry rồi đo 40 lượt, không dùng cache ứng dụng. Ghi số file, số đường dẫn chưa phân giải, số component và fingerprint của kết quả cuối khi bỏ thời gian. Fingerprint trước và sau trùng cho cả ba entry, bao gồm các đường dẫn chưa phân giải lần lượt là 68, 170 và 130.
- Chromium mở bản sao của playground React + Vite, lọc đơn pending và chọn đơn 42. Thời gian bắt đầu tại sự kiện Alt + pointerdown. READY yêu cầu một request mới, panel được ghim và phân tích kết thúc. Mốc panel là khung hình đầu tiên sau READY có cả panel và nội dung hành động trong Overview với kích thước bố cục. Đây là thời điểm DOM sẵn sàng hiển thị, không đo lúc pixel tới màn hình.
- Bỏ lần chọn đầu của mỗi nút và đợi trang báo xử lý xong trước chuỗi một tab. Mở lại rồi đóng bằng Escape. Kịch bản hai tab ghép 20 cặp chọn đồng thời, một tab duyệt đơn và một tab chọn 保存 sau khi đã mở thử. Mọi mẫu dùng lại phải báo `fresh` ở phần phân tích. SQLite dùng phép đo riêng qua API cache với cùng bản ghi tĩnh và tính cả chi phí worker, kiểm tra payload và xác minh file.

## Cập nhật nóng và điều hướng

Chạy riêng `pnpm benchmark:beta9 --hmr` để thay đổi nút 保存 20 lần trong bản sao tạm của Inspector Lab. Tính từ lúc bắt đầu ghi file, p50 / p95 để Chromium nhận thuộc tính DOM mới là **49,3 / 61,3 ms**. Đến khi chỉ mục trang có phần tử thuộc đúng file, đúng hash mới và trạng thái READY là **713,9 / 781,4 ms**. Cả 20 lần giữ nguyên `performance.timeOrigin`. Phép đo thứ hai bao gồm thời gian chờ gom công việc nền. Chỉ đo HMR sau tối ưu.

Trên Next.js 16.4.6, [E2E framework](../tests/e2e/frameworks.spec.ts) ghi nhận một lượt cho mỗi bundler. Từ trước khi Playwright chọn nút đến khi phân tích READY mất 2.067 ms trên Webpack và 2.075 ms trên Turbopack. Điều hướng tới đơn 42 và chờ chỉ mục có kết quả mất 2.733 ms trên Webpack và 2.386 ms trên Turbopack. Các số này bao gồm thời gian thao tác, chờ kiểm tra và có thể gồm cả biên dịch trang. Chưa có đối chứng trước tối ưu hay phân vị cho Next.js.

## Thay đổi và giới hạn

Hồ sơ CPU cho thấy chi phí tra symbol TypeScript và duyệt lại JSX khi tìm các thành phần phụ thuộc state. [Analyzer](../packages/analyzer/src/component-flow.ts) tái sử dụng kết quả trong từng lần phân tích, giữ liên kết source riêng cho mỗi setter. Khi đếm các instance, inspector chỉ lấy ID từ binding hợp lệ. Server giảm đăng ký và thông báo trùng, đồng thời [xác minh phụ thuộc](../packages/server/src/validate-sources.ts) theo nhóm tối đa bốn thao tác mỗi lần. Việc kiểm tra source, alias, file mới xuất hiện và giới hạn đọc vẫn áp dụng.

Đối chứng trước và sau giới hạn ở hai thao tác trong playground React + Vite, ba entry AST và một bản ghi SQLite. Chưa đo hủy route, độ dài hàng đợi hoặc phiên kéo dài. Các test hồi quy chức năng không thay thế những phép đo này.
