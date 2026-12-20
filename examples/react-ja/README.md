# Ví dụ React + Vite: 販売管理システム (UI tiếng Nhật)

App quản lý bán hàng có kiến trúc chia theo nghiệp vụ, **toàn bộ UI bằng tiếng Nhật**, dùng để kiểm tra DevAnalyst như một người dùng thật: **cài package từ npm**, chạy với Vite của chính project, rồi Alt+Click để kiểm tra mapping và phân tích.

Project này **không** thuộc pnpm workspace của repository. File `pnpm-workspace.yaml` riêng trong thư mục này khiến pnpm coi example là một project độc lập, nên mọi package `@devanalyst/*` đều được tải từ registry công khai. Đừng xoá file đó: nếu thiếu, pnpm sẽ dùng workspace của repo và **không cài gì** vào example, khiến app báo lỗi import khi chạy.

## Chạy thử

Từ beta.10, ví dụ dùng CLI và plugin thuộc [scope npm mới](../../docs/releasing.md#npm-scope-migration). Chạy lại `pnpm install` khi chuyển từ bản cũ để cập nhật lockfile riêng của ví dụ.

Yêu cầu Node.js `^22.13.0 || >=24.0.0` và `pnpm@10.33.0`.

```sh
cd examples/react-ja
pnpm install
pnpm dev
```

Mở <http://127.0.0.1:5180>. Đăng nhập bằng tài khoản demo (bấm **管理者で入力** hoặc **スタッフで入力**):

| Tài khoản          | Mật khẩu      | Quyền                                                       |
| ------------------ | ------------- | ----------------------------------------------------------- |
| `admin@example.jp` | `password123` | 管理者: thấy 売上レポート, nút 発送済みにする, 週次レポート |
| `staff@example.jp` | `password123` | スタッフ: không có các chức năng quản trị                   |

Mã giảm giá: `WELCOME10` (10%), `VIP20` (20%). API giả chạy trong dev server (`mock-api.ts`), dữ liệu nằm trong bộ nhớ và reset khi restart.

## Các trang và tình huống để thử inspector

| Trang                            | Những gì có thể kiểm tra                                                                                                          |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `/login` ログイン                | Validate form, `axios.post('/auth/login')`, `useNavigate` + redirect về trang trước. Ô mật khẩu (không được thu thập giá trị).    |
| `/` ダッシュボード               | `fetch('/api/dashboard')`, cảnh báo hiển thị có điều kiện, điều kiện theo quyền (`user.role === 'admin'`), `Link`.                |
| `/products` 商品一覧             | Search có debounce (`setTimeout`), filter/sort/phân trang qua `useSearchParams`, nút カートに追加 bị disable theo tồn kho.        |
| `/products/:productId` 商品詳細  | `useParams`, kiểm tra số lượng, `navigate(-1)`, `navigate('/cart')`.                                                              |
| `/cart` カート                   | `useReducer` (CartContext), lưu `localStorage`, coupon qua `fetch`, tính thuế/phí ship, dialog xác nhận, `axios.post('/orders')`. |
| `/orders` 注文履歴               | Lọc trạng thái, hủy hoặc gửi từng đơn (`axios.patch`), chọn nhiều đơn, kiểm tra hạn mức và gửi theo lô (`axios.post`).            |
| `/orders/:orderId` 注文詳細      | `useLocation().state` (thông báo đặt hàng thành công), hủy đơn.                                                                   |
| `/reports` 売上レポート (管理者) | Route bảo vệ theo quyền (`<Navigate>`), `useMemo` sắp xếp/tính tỉ lệ.                                                             |
| `/settings` 設定                 | Lưu cài đặt vào `localStorage`, checkbox disable có điều kiện, phần chỉ dành cho 管理者.                                          |
| Toàn app                         | `AuthContext` (`useContext`), interceptor axios xử lý 401, `ErrorBoundary` (class component), `NavLink`, trang 404.               |

Nếu DevAnalyst đang tắt, bấm nút **DevAnalyst** ở góc dưới bên phải hoặc nhấn **Alt+Shift+I**. Vào **商品一覧** rồi **Alt+Click** (macOS dùng **Option+Click**) lên **カートに追加**. Inspector mở giao diện IDE tiếng Việt, hiển thị `AddToCartButton.tsx` và điều kiện tồn kho. Cả hai chế độ đều dùng phân tích sâu, từ điển [Nhật–Việt–Anh](devanalyst.glossary.json), cache SQLite và hỗ trợ mở mã trong VS Code.

### Thử gửi hàng theo lô

Đăng nhập bằng **管理者で入力** rồi bấm **発送処理へ進む** trên dashboard. Với dữ liệu ban đầu, có bốn đơn chưa xử lý. Quy tắc demo cho phép quản trị viên gửi cùng lúc 2–3 đơn với tổng tiền tối đa 100.000 yên, đã tính giảm giá, thuế và phí vận chuyển.

1. Chọn **#1007** và **#1006**. Tổng là 104.412 yên. Thanh hạn mức chuyển đỏ, nút **一括発送する** bị khóa và màn hình báo vượt 4.412 yên. Chọn thêm hai đơn còn lại để thấy cả cảnh báo số lượng.
2. Bấm **少額順に選択** để chọn ba đơn rẻ nhất trong hạn mức, tổng 73.546 yên. Alt+Click **一括発送する** để xem `ShipmentPanel.tsx`. Đóng inspector rồi bấm bình thường để xem mã đơn và tổng tiền trong hộp xác nhận.
3. Nhấn **Esc** để giữ lựa chọn, hoặc **発送を確定する** để gửi một yêu cầu `POST /api/orders/ship`. Đổi tab trạng thái sẽ xóa lựa chọn. Tài khoản nhân viên không có bảng gửi hàng theo lô.

Để thử xung đột, giữ hộp xác nhận mở và dùng tab trình duyệt khác gửi riêng một trong các đơn đã chọn. Quay lại xác nhận lô. API trả về 409, giữ nguyên những đơn còn lại và giao diện tải lại danh sách. Khi gặp lỗi tạm thời như 503, giao diện giữ lựa chọn để thử lại. Khởi động lại Vite để khôi phục dữ liệu mẫu.

Hover thông thường chờ 800 ms trước khi mở bảng xem nhanh. Giữ **Alt** khi di chuột để xem ngay. Có thể đổi thời gian chờ ở `inspector.hoverDelayMs` trong [devanalyst.config.ts](devanalyst.config.ts).

### Chạy đầy đủ với Claude và Codex

`pnpm dev` và các bài kiểm thử mặc định tắt AI. Để bật AI, dừng server cũ trên cổng 5180 rồi chạy trong `examples/react-ja` sau khi đã đăng nhập các CLI.

```sh
pnpm exec devanalyst doctor . --mode full
pnpm dev:full
```

Chế độ `full` bật dịch tự động khi mở trang và phân tích nền. Các yêu cầu có thể tiêu tốn hạn mức và gửi chữ tiếng Nhật, đoạn mã được phép trong `src/**` (trừ file test), câu hỏi hoặc yêu cầu sửa tới Anthropic và OpenAI. Claude được ưu tiên. Codex dự phòng khi Claude không khả dụng, hết hạn mức hoặc bị giới hạn tốc độ. Có thể đổi CLI trong inspector.

Với chữ tiếng Nhật chưa có bản dịch, chọn phần tử rồi bấm nút dịch để gửi chữ đang hiển thị. Khi **Sửa với AI**, hãy chọn nhà cung cấp và model, xem phần chênh lệch rồi duyệt trước khi ghi file. Example đặt effort sửa mã ban đầu là `high`. Lựa chọn model ở đây chỉ áp dụng cho thao tác sửa. Xem [cấu hình model theo tác vụ](../../docs/configuration.md#reviewed-source-edits).

## Kiến trúc frontend

```text
src/
  App.tsx                 # Route guards và lazy route imports
  layouts/                # AppLayout → AppHeader, Sidebar, Breadcrumbs, Outlet
  pages/                  # Điều phối màn hình, ghép component theo nghiệp vụ
  features/
    dashboard/components/ # Metrics, cảnh báo theo quyền, đơn hàng gần đây
    catalog/
      hooks/              # useProductCatalog: URL, debounce, API, cart callbacks
      components/         # Filters → Results → Card / Table → AddToCartButton
    orders/
      shipment.ts         # Quy tắc dùng chung cho UI và mock API, gợi ý đơn theo giá
      hooks/              # useOrderList quản lý lựa chọn, xác nhận và tải lại danh sách
      components/         # OrderStatusFilter, ShipmentPanel, OrderTable và OrderActions
    checkout/
      hooks/              # useCheckout: coupon, tổng tiền, đặt hàng, navigation
      components/         # CartLines, CouponForm, CheckoutSummary
  context/                # Auth và cart state dùng chung giữa các route
  services/               # HTTP API contracts, hỗ trợ AbortSignal khi đọc
  hooks/                  # Hook hạ tầng dùng chung
  lib/                    # HTTP client và session
  utils/                  # Quy tắc tính tiền và định dạng
```

Ví dụ đường đi của sự kiện: `ProductListPage → ProductResults → ProductCard → AddToCartButton → onAdd → useProductCatalog → CartContext`. Chế độ bảng sử dụng cùng `AddToCartButton`, nên có thể kiểm tra cùng handler và điều kiện tồn kho qua hai cây render khác nhau. `OrderActions` truyền đơn được chọn qua callback về hook, sau đó dialog xác nhận mới gọi service HTTP. `CartPage` kết hợp các component nhận props từ một hook checkout, còn số lượng trên sidebar lấy từ context dùng chung.

Các route đã đăng nhập tải bằng `React.lazy`; layout vẫn hiện khi chờ tải màn hình. Các trang nhỏ như login, settings, reports và chi tiết giữ logic riêng hiện có. Xem quyết định [ADR 0039](../../docs/adr/0039-react-ja-feature-architecture.md).

## Kiểm thử tự động

Chạy trong `examples/react-ja`:

```sh
pnpm typecheck
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
pnpm test:production
```

- Unit test kiểm tra tồn kho ở cả hai kiểu xem, quyền và trạng thái đơn hàng, giới hạn số lượng, tổng tiền và gợi ý gửi theo lô.
- Chromium kiểm tra quyền ở giao diện và API, lựa chọn trên mobile, Alt+Click nút gửi theo lô, hủy xác nhận, thử lại sau lỗi 503 và xung đột giữa hai lượt gửi.
- Chromium: mua hàng qua bảng và thẻ, coupon, đặt hàng, chuyển sang chi tiết, gửi đơn, staff truy cập route quản trị, kết quả rỗng, lỗi HTTP/retry và chiều rộng mobile.
- Inspector: Alt+Click nút thêm giỏ hàng phải trả về `VERIFIED`, file `src/features/catalog/components/AddToCartButton.tsx` và component `AddToCartButton`; thao tác inspect không thêm sản phẩm vào giỏ.
- Production: build rồi quét HTML/JS/CSS/map để phát hiện marker inspector và đường dẫn workspace.

Playwright tự chạy Vite ở cổng `5186`, dùng API giả thật của example; chỉ test lỗi/retry mới chủ động trả HTTP 503. Các test này chạy độc lập với bộ test root. Để lint/format từ repository root: `pnpm exec eslint examples/react-ja --max-warnings=0` và `pnpm exec prettier examples/react-ja --check`.

AI vẫn tắt; các test không chứng minh chất lượng bản dịch hoặc phân tích AI. Example kiểm tra plugin npm đang cài, không tự dùng source package của repo. API giả chỉ có khi chạy dev server; `preview` production không cung cấp backend.

### Đối chiếu với bản workspace

Sau khi cài dependencies cho cả repository và example, chạy từ thư mục gốc của repository. Lệnh sau dùng bản sao tạm thời và giữ nguyên các package npm trong example.

```sh
pnpm build:packages
node examples/react-ja/scripts/test-workspace.mjs
```

Ngoài các ca kiểm thử mặc định, bản workspace còn kiểm tra thao tác thêm giỏ ở cả hai bố cục, xử lý coupon và phân biệt mở, hủy, xác nhận đặt hàng. Với gửi hàng theo lô, inspector phải phân biệt bước mở hộp thoại (`reviewShipment`) và bước xác nhận gọi `shipOrders` (`POST /api/orders/ship`). AI vẫn tắt. Xem [hướng dẫn riêng cho Codex thật](../../docs/testing.md#kiểm-tra-bằng-codex-thật) nếu muốn kiểm tra giải thích và Chat bằng tài khoản của bạn.

## Kiểm tra package đã cài

```sh
pnpm why vite        # chỉ được có MỘT phiên bản vite (từ bản 0.1.0-beta.2)
pnpm doctor          # devanalyst doctor: viteVersion phải trùng với Vite của project
pnpm typecheck
pnpm build           # bản production không được chứa inspector
```

## Thử bản beta mới

Ví dụ cố định CLI và plugin ở `0.1.0-beta.10`. Để thử bản mặc định trên npm, chạy lệnh sau trong thư mục ví dụ.

```sh
pnpm add -D @devanalyst/vite-plugin@latest @devanalyst/cli@latest
```
