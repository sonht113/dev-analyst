# Website tài liệu DevAnalyst

Website tĩnh tiếng Việt cho [GitHub Pages](https://sonht113.github.io/dev-analyst/), dùng Node.js theo yêu cầu của repository. Bản build gồm HTML, CSS, JavaScript, video và mục lục tìm kiếm. Khung demo trên trang chủ và bài thực hành duyệt đơn chạy trong trình duyệt với dữ liệu mẫu. Cả hai đều không gọi API nghiệp vụ, gửi yêu cầu tới AI hay sửa file.

## Xem trước tại máy

Từ root repository, chạy:

```sh
node website/build.mjs
node website/preview.mjs
```

Mở [bản xem trước](http://127.0.0.1:4175/dev-analyst/). Server preview mô phỏng đường dẫn project của GitHub Pages. Sau khi sửa nội dung hoặc asset, chạy lại build và tải lại trang. Build kiểm tra liên kết, tài nguyên và anchor nội bộ tại `/` và `/dev-analyst/`.

## Kiểm tra giao diện

- Trên trang chủ, chọn hai nhãn tiếng Nhật để đổi mã minh họa. Đổi React + Vite sang Next.js, chọn npm hoặc pnpm và kiểm tra lệnh vừa sao chép.
- Trong [hướng dẫn Vite](http://127.0.0.1:4175/dev-analyst/guide/vite/), cuộn để kiểm tra mục lục, thử **Chép Markdown** và tìm `duyet don` bằng Ctrl+K. Các nút sao chép cần trình duyệt cho phép truy cập clipboard.
- Trong [bài thực hành](http://127.0.0.1:4175/dev-analyst/guide/lab/), chọn đơn, thay đổi quyền, trạng thái đơn và trạng thái bận. Kiểm tra dòng mã được đánh dấu, mở luồng gọi, thử đổi nhãn rồi hoàn tác và đặt lại.
- Thử giao diện sáng và tối ở cả màn hình rộng lẫn điện thoại. Ở màn hình nhỏ, dùng trình đơn đầu trang và mục lục thu gọn.

## Cập nhật nội dung

- [CHANGELOG.md](../CHANGELOG.md) cung cấp nội dung cho trang [/changelog/](https://sonht113.github.io/dev-analyst/changelog/) và ghi chú GitHub Release. Giữ một đề mục có phiên bản và ngày cho mỗi bản đã phát hành. Dùng nhóm thay đổi theo mẫu hiện có và viết mỗi mục trong một dòng.

- `guides.mjs` chứa nội dung hướng dẫn, ví dụ lệnh và liên kết tới tài liệu nguồn trong `docs/`.
- Sau khi build, thử liên kết **Truy vết nút duyệt đơn** trên trang chủ, mở tiếp phần phân biệt client và server của Next.js rồi tìm `CODEX_HOME` trong ô tìm kiếm. Đối chiếu thông tin trên npm với [ghi chú phát hành beta.11](../docs/releasing.md#010-beta11). Hai video vẫn minh họa beta.8.
- `templates.mjs` render trang chủ và các trang hướng dẫn. `assets/` chứa giao diện, tìm kiếm, theme và demo. Font Inter tự lưu trữ theo [SIL Open Font License](assets/inter-OFL.txt).
- `videos.mjs` khai báo hai video từ [playground React + Vite](../docs/playgrounds.md) beta.8, giao diện IDE tiếng Việt. Khi thay video, cập nhật MP4, ảnh đại diện WebP, phụ đề WebVTT, thời lượng và các mốc tua. Kiểm tra cả hai video trên trang chủ và video sửa mã trong hướng dẫn inspector.
  - **Tìm mã nguồn** (32 giây) dùng AI tắt. Bấm bộ đếm bốn lần, ghim nút **保存** rồi mở **Nghiệp vụ** để xem điều kiện khóa và hiển thị. Đóng bảng và bấm lần thứ năm để kiểm chứng.
  - **Sửa với AI** (36 giây) dùng Claude Code trên bản sao riêng của playground. Bản quay tắt dịch tự động và giới hạn `ai.permittedPaths` ở `src/components/StatsCards.tsx`. Chọn **Giá trị prop · title** của thẻ đầu tiên, kiểm tra ngữ cảnh, yêu cầu đổi tiêu đề thành “Tổng đơn hàng”, duyệt diff rồi áp dụng và hoàn tác.
- Khi cập nhật tương thích, đối chiếu [framework guide](../docs/frameworks.md), [ghi nhận phát hành](../docs/releasing.md) và các trường `dist-tags`/`peerDependencies` trên npm. Giữ phần mô tả kết quả kiểm thử đúng phạm vi đã chạy.

## Triển khai

Trong repository GitHub, chọn **Settings → Pages → Build and deployment → Source → GitHub Actions**. Sau khi website vào `master`, [workflow Documentation website](../.github/workflows/docs-pages.yml) build, tải artifact từ `website/dist` và triển khai vào môi trường `github-pages`. Pull request chỉ build; có thể chạy lại workflow thủ công từ `master`.

Xem URL và trạng thái thực tế trong màn hình deployment của workflow. Nếu triển khai lỗi, kiểm tra Pages source, quyền của environment và log job deploy. [Hướng dẫn GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
