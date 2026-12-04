# Ví dụ React + Vite: 販売管理システム (UI tiếng Nhật)

App quản lý bán hàng nhỏ, **toàn bộ UI bằng tiếng Nhật**, dùng để kiểm tra DevAnalyst như một người dùng thật: **cài package từ npm**, chạy với Vite của chính project, rồi Alt+Click để kiểm tra mapping và phân tích.

Project này **không** thuộc pnpm workspace của repository. File `pnpm-workspace.yaml` riêng trong thư mục này khiến pnpm coi example là một project độc lập, nên mọi package `@sonht113/*` đều được tải từ registry công khai. Đừng xoá file đó: nếu thiếu, pnpm sẽ dùng workspace của repo và **không cài gì** vào example, khiến app báo lỗi import khi chạy.

## Chạy thử

Yêu cầu Node.js `^22.22.3 || ^24.15.0` và pnpm 10.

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

## Kiểm tra cài đặt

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

Để thử một phiên bản cụ thể: `pnpm add -D @sonht113/vite-plugin@0.1.0-beta.2 @sonht113/cli@0.1.0-beta.2`.
