# Ví dụ React + Vite: 販売管理システム (UI tiếng Nhật)

App quản lý bán hàng có kiến trúc chia theo nghiệp vụ, **toàn bộ UI bằng tiếng Nhật**, dùng để kiểm tra DevAnalyst như một người dùng thật: **cài package từ npm**, chạy với Vite của chính project, rồi Alt+Click để kiểm tra mapping và phân tích.

Project này **không** thuộc pnpm workspace của repository. File `pnpm-workspace.yaml` riêng trong thư mục này khiến pnpm coi example là một project độc lập, nên mọi package `@sonht113/*` đều được tải từ registry công khai. Đừng xoá file đó: nếu thiếu, pnpm sẽ dùng workspace của repo và **không cài gì** vào example, khiến app báo lỗi import khi chạy.

## Chạy thử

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
| `/orders` 注文履歴               | Tab trạng thái, hủy đơn / 発送済みにする (`axios.patch`), nút chỉ hiện với đơn 未処理 và theo quyền.                              |
| `/orders/:orderId` 注文詳細      | `useLocation().state` (thông báo đặt hàng thành công), hủy đơn.                                                                   |
| `/reports` 売上レポート (管理者) | Route bảo vệ theo quyền (`<Navigate>`), `useMemo` sắp xếp/tính tỉ lệ.                                                             |
| `/settings` 設定                 | Lưu cài đặt vào `localStorage`, checkbox disable có điều kiện, phần chỉ dành cho 管理者.                                          |
| Toàn app                         | `AuthContext` (`useContext`), interceptor axios xử lý 401, `ErrorBoundary` (class component), `NavLink`, trang 404.               |

Cách thử: bấm vào nút **DevAnalyst** ở góc dưới bên phải để bật phân tích, rồi **Alt+Click** lên phần tử (ví dụ nút **注文を確定する** trong カート). Inspector hiển thị file/dòng nguồn, handler, điều kiện, API, navigation, và bản dịch tiếng Việt (`inspector.language: 'vi'` trong `devanalyst.config.ts`). AI đang tắt.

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
      hooks/              # useOrderList: lọc, xác nhận, mutation và reload
      components/         # StatusFilter → Table → Actions theo trạng thái/quyền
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

- Unit: 11 trường hợp kiểm tra tồn kho ở cả hai kiểu xem và quyền/trạng thái của thao tác đơn hàng.
- Chromium: mua hàng qua bảng và thẻ, coupon, đặt hàng, chuyển sang chi tiết, gửi đơn, staff truy cập route quản trị, kết quả rỗng, lỗi HTTP/retry và chiều rộng mobile.
- Inspector: Alt+Click nút thêm giỏ hàng phải trả về `VERIFIED`, file `src/features/catalog/components/AddToCartButton.tsx` và component `AddToCartButton`; thao tác inspect không thêm sản phẩm vào giỏ.
- Production: build rồi quét HTML/JS/CSS/map để phát hiện marker inspector và đường dẫn workspace.

Playwright tự chạy Vite ở cổng `5186`, dùng API giả thật của example; chỉ test lỗi/retry mới chủ động trả HTTP 503. Các test này chạy độc lập với bộ test root. Để lint/format từ repository root: `pnpm exec eslint examples/react-ja --max-warnings=0` và `pnpm exec prettier examples/react-ja --check`.

AI vẫn tắt; các test không chứng minh chất lượng bản dịch hoặc phân tích AI. Example kiểm tra plugin npm đang cài, không tự dùng source package của repo. API giả chỉ có khi chạy dev server; `preview` production không cung cấp backend.

## Kiểm tra package đã cài

```sh
pnpm why vite        # chỉ được có MỘT phiên bản vite (từ bản 0.1.0-beta.2)
pnpm doctor          # devanalyst doctor: viteVersion phải trùng với Vite của project
pnpm typecheck
pnpm build           # bản production không được chứa inspector
```

## Thử bản beta mới

`package.json` dùng dist-tag `beta`, nên cài lại sẽ lấy bản beta mới nhất trên npm:

```sh
rm -rf node_modules pnpm-lock.yaml
pnpm install
```

Để thử một phiên bản cụ thể: `pnpm add -D @sonht113/vite-plugin@0.1.0-beta.3 @sonht113/cli@0.1.0-beta.3`.
