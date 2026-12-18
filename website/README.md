# Website tài liệu DevAnalyst

Website tĩnh tiếng Việt cho [GitHub Pages](https://sonht113.github.io/dev-analyst/), dùng Node.js theo yêu cầu của repository. Bản build gồm HTML, CSS, JavaScript, video và mục lục tìm kiếm. Khung demo tương tác trên trang chủ dùng mã mẫu minh họa.

## Xem trước tại máy

Từ root repository, chạy:

```sh
node website/build.mjs
node website/preview.mjs
```

Mở [bản xem trước](http://127.0.0.1:4175/dev-analyst/). Server preview mô phỏng đường dẫn project của GitHub Pages. Sau khi sửa nội dung hoặc asset, chạy lại build và tải lại trang. Build kiểm tra liên kết, tài nguyên và anchor nội bộ tại `/` và `/dev-analyst/`.

## Cập nhật nội dung

- `guides.mjs` chứa nội dung hướng dẫn, ví dụ lệnh và liên kết tới tài liệu nguồn trong `docs/`.
- `templates.mjs` render trang chủ và các trang hướng dẫn. `assets/` chứa giao diện, tìm kiếm, theme và demo. Font Inter tự lưu trữ theo [SIL Open Font License](assets/inter-OFL.txt).
- Video trên trang chủ dùng [playground React + Vite](../docs/playgrounds.md) phiên bản `0.1.0-beta.8`, giao diện IDE tiếng Việt và AI tắt. Trong `InspectorLab`, bấm bộ đếm bốn lần, ghim nút **保存** rồi mở **Nghiệp vụ** để xem điều kiện khóa và hiển thị. Đóng bảng và bấm lần thứ năm để kiểm chứng. Khi thay video, cập nhật MP4, ảnh đại diện WebP, phụ đề WebVTT, thời lượng và các mốc `data-video-time` trong `templates.mjs`.
- Khi cập nhật tương thích, đối chiếu [framework guide](../docs/frameworks.md), [ghi nhận phát hành](../docs/releasing.md) và các trường `dist-tags`/`peerDependencies` trên npm. Giữ phần mô tả kết quả kiểm thử đúng phạm vi đã chạy.

## Triển khai

Trong repository GitHub, chọn **Settings → Pages → Build and deployment → Source → GitHub Actions**. Sau khi website vào `master`, [workflow Documentation website](../.github/workflows/docs-pages.yml) build, tải artifact từ `website/dist` và triển khai vào môi trường `github-pages`. Pull request chỉ build; có thể chạy lại workflow thủ công từ `master`.

Xem URL và trạng thái thực tế trong màn hình deployment của workflow. Nếu triển khai lỗi, kiểm tra Pages source, quyền của environment và log job deploy. [Hướng dẫn GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
