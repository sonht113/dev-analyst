# Translation and AI inspector

Hướng dẫn này áp dụng cho [bản đang phát triển cho beta.8](releasing.md#010-beta8-candidate). Bản npm beta.7 chưa có Sửa với AI và chuyển đổi giữa Claude Code và Codex. Xem [cấu hình, quyền gửi dữ liệu và giới hạn](configuration.md#ai-providers).

## IDE preview

Hai playground beta.8 bật `inspector.layout: 'ide'` và mặc định dùng giao diện tối. Trong dự án khác, chọn `layout: 'ide'` trong `inspector` để thử. Cấu hình mặc định dùng `classic`. Tùy chọn theme và ngôn ngữ đã lưu trong trình duyệt được ưu tiên.

- Rê chuột để đọc tóm tắt. Đưa con trỏ vào popup để xem thêm công cụ của component. **Alt+Click** mở cửa sổ IDE cho phần tử cụ thể.
- **Developer** có **Tổng quan**, **Mã nguồn** và **Chat AI**. Mở **Mã nguồn** để xem bằng chứng, đi đến editor hoặc [sửa với AI](#sửa-với-ai) khi đã bật quyền.
- **Tester** mở thẳng **Kiểm thử**, nơi bạn xem ca kiểm thử, ghi kết quả và xuất báo cáo. Ca có vị trí JSX trùng với phần tử được chọn lên đầu danh sách. Mã ca và thứ tự xuất báo cáo được giữ nguyên.
- Hai mode dùng chung cài đặt giao diện, bố cục cửa sổ và nhà cung cấp AI.
- **Chat AI** dùng bằng chứng của phần tử đã chọn. Bấm tên AI dưới cùng hoặc biểu tượng tùy chỉnh để mở cài đặt nhà cung cấp, bản dịch, ngôn ngữ, theme và các thao tác sao chép.
- Dùng ba nút trên thanh tiêu đề để gắn trái, thả nổi hoặc gắn phải. Khi thả nổi, kéo tên DevAnalyst để di chuyển, kéo cạnh hoặc góc để đổi kích thước. Khi gắn cạnh, kéo mép phía trong. Dùng Tab tới tay nắm và phím mũi tên để điều chỉnh bằng bàn phím. Hai nút cạnh nút đóng cho phép thu nhỏ, phóng to và khôi phục.
- Trình duyệt nhớ mode, vị trí, kích thước và cạnh gắn theo từng origin. Chọn **Đặt lại bố cục** trong cài đặt để trở về cửa sổ nổi mặc định. Ghi chú và trạng thái QA chỉ ở trong bộ nhớ của popup. Sao chép báo cáo trước khi đổi component, đổi ngôn ngữ, đóng hoặc tải lại trang.

## Sửa với AI

Chạy [bài thử trong playground](playgrounds.md#review-a-source-edit) hoặc bật `ai.enabled`, `ai.editSource` và khai báo `ai.permittedPaths` trong [cấu hình dự án](configuration.md#reviewed-source-edits). Khởi động lại dev server. Chỉ bật trong dự án phát triển tin cậy.

**Chat AI** dùng để hỏi về phần tử. **Sửa với AI** trong **Mã nguồn** tạo đề xuất thay thế một vùng mã. Nếu muốn đổi yêu cầu, từ chối đề xuất rồi sửa nội dung trong ô nhập. [Chat tiếp trên diff và Side by side](diff-review-plan.md) đang ở giai đoạn kế hoạch.

1. Nhấn **Alt + Click** vào phần tử. Mở **Mã nguồn** trong chế độ Developer hoặc **Bằng chứng và chi tiết mã nguồn** trong giao diện classic.
2. Dùng ô **Sửa với AI** ở đầu mục để sửa JSX của phần tử. Bấm **Sửa với AI** cạnh vị trí khác để chuyển ô nhập tới đoạn mã tương ứng, ví dụ một hàm xử lý.
3. Chọn **Nhà cung cấp**, **Model** và **Effort**. Effort mặc định là Medium. Yêu cầu sửa luôn dùng đúng nhà cung cấp hiển thị tại đây, kể cả khi **AI · mọi tab** đang tự chuyển. Các mức có thể chọn tùy model. Trình duyệt nhớ các lựa chọn cho dự án trên origin hiện tại.
4. Chọn **Ngữ cảnh**. **Đoạn đang chọn** dùng đúng vùng cần sửa. **Component** thêm khai báo component chứa phần tử. **Mã liên quan** tìm handler, khai báo dữ liệu và lời gọi hàm theo bằng chứng có sẵn. Mở **Xem ngữ cảnh** để kiểm tra từng đoạn và bỏ dấu chọn ở phần tham khảo không cần thiết. Bản xem trước được tạo cục bộ.
5. Nhập yêu cầu như “Đổi nhãn 保存 thành 確認 và giữ nguyên onClick”. Nhấn **Xem diff** hoặc Enter. Dùng Shift + Enter để xuống dòng. Chỉ dẫn, vùng đích và các đoạn được đánh dấu sẽ gửi đến nhà cung cấp đang chọn. Khi hết quota, có thể chọn model hoặc nhà cung cấp khác rồi gửi lại.
6. Theo dõi trạng thái chuẩn bị, xử lý và kiểm tra thay đổi ngay dưới ô nhập. **Dừng** hủy tác vụ đang chờ và giữ nội dung đã nhập. Các đoạn đã gửi đến nhà cung cấp không thể thu hồi.
7. Khi có kết quả, popup **Duyệt thay đổi** mở ngay trên trang. Đối chiếu file, số dòng, phần xóa màu đỏ và phần thêm màu xanh. Chọn **Toàn màn hình** để đọc đoạn dài. **Từ chối** hoặc Esc để bỏ đề xuất. **Áp dụng** ghi thay đổi sau khi kiểm tra lại nguồn.
8. Kiểm tra giao diện sau HMR. Nút **Hoàn tác** trong thông báo có hiệu lực tối đa 5 phút khi file vẫn khớp với bản vừa ghi. Giữ thông báo và trang hiện tại để dùng nút này. Tải lại toàn bộ trang hoặc áp dụng thay đổi mới sẽ mất nút hoàn tác cũ.

Giữ phần tử đang chọn đến khi duyệt. Đề xuất hết hạn sau 5 phút. Nếu đổi phần tử hoặc sửa file trong editor, hãy chọn lại để tạo diff mới. Trình duyệt cần cho phép nhúng iframe và gửi form tới cổng loopback của bridge. Nút ghi chờ vùng xác nhận hiển thị ổn định. Nếu trình duyệt không hỗ trợ kiểm tra hiển thị, nhập mã theo hướng dẫn trong khung. Mỗi lần sửa giới hạn ở một đoạn trong một file. Xem [cơ chế duyệt trong trang](adr/0047-in-page-source-review.md) và [xử lý lỗi khi sửa mã](troubleshooting.md#sửa-với-ai).

## Thao tác với inspector

Playground hiện là dashboard quản lý **36 đơn hàng giả lập**: KPI, tìm kiếm/lọc/sắp xếp/phân trang, chọn nhiều/phê duyệt, form chi tiết, CSV và API error/retry. Counter/保存 nằm trong một khu vực lab nhỏ để so sánh mapping/HMR. Xem [hành trình thử nghiệm](playgrounds.md).

| Thao tác                                     | Kết quả                                                                                                                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hover                                        | Giữ chuột 2 giây (`inspector.hoverDelayMs`) để mở popup giải thích component chứa phần tử: tóm tắt, bản dịch, cấu trúc, nguồn dữ liệu, điều kiện, hành động; không gọi AI |
| Alt+Hover                                    | Như Hover, nhưng hiện ngay và khoanh đúng phần tử sẽ được chọn khi click                                                                                                  |
| Alt+Click                                    | Chọn và ghim phần tử, xem source/translation/analysis                                                                                                                     |
| Nút nổi **Analysis on/off**                  | Tắt/bật toàn bộ hover, selection và phân tích của tab                                                                                                                     |
| **Inspect** trong panel hoặc **Alt+Shift+I** | Bật/tắt chế độ chọn phần tử chủ động khi DevAnalyst đang bật                                                                                                              |
| Alt+right-click                              | Mở menu inspection; right-click thường giữ menu browser/app                                                                                                               |
| Escape                                       | Đóng selection/menu                                                                                                                                                       |
| Alt+P trong inspector                        | Ghim/bỏ ghim                                                                                                                                                              |
| Alt+C trong inspector                        | Sao chép metadata                                                                                                                                                         |
| **Ask about this element** (chế độ mở rộng)  | Hỏi AI về phần tử đang chọn khi đã cấp quyền                                                                                                                              |

Đưa chuột từ phần tử vào panel để đọc, cuộn và thao tác. Nội dung được giữ khi chuột hoặc focus ở trong panel; preview không tự ghim và không gọi AI. Nút **Ghim/Pin** giữ selection khi bạn di chuyển ra ngoài. Panel cuộn trong phần không gian còn trống, tránh tăng chiều cao đè lên nút đang inspect.

Các phím tắt trong config dùng physical key code; bảng trên là cách nhấn mặc định. Inspector có lựa chọn ngôn ngữ `en`, `vi`, `ja` và theme `system`, `light`, `dark`. Lựa chọn hiển thị đã lưu trong browser ưu tiên hơn giá trị mặc định từ config.

### Di chuyển popup đã ghim

Sau khi nhấn **Ghim** hoặc **Alt+Click**, kéo tay nắm sáu chấm cạnh tiêu đề bằng chuột, bút hoặc cảm ứng. Bạn cũng có thể dùng **Tab** để đưa focus vào tay nắm rồi nhấn phím mũi tên để di chuyển 16 px mỗi lần.

Popup giữ vị trí khi cuộn trang và tự điều chỉnh để nằm trong cửa sổ khi đổi kích thước. Tay nắm vẫn hiện khi cuộn nội dung bên trong popup. Bỏ ghim hoặc đóng popup để trở về cơ chế định vị tự động. Tính năng này có từ bản [`0.1.0-beta.6`](releasing.md#010-beta6-published).

Ô **Dịch sang / Translate to** ở đầu popup chọn ngôn ngữ dịch text tiếng Nhật: tiếng Việt (mặc định) hoặc tiếng Anh. Lựa chọn được lưu trong browser và không phụ thuộc ngôn ngữ giao diện. Khi AI bật, đổi ngôn ngữ sẽ dịch lại màn hình đang mở; mỗi ngôn ngữ có cache riêng ([ADR 0029](adr/0029-translation-language.md)).

Nhấn link source để mở excerpt trong panel. Nút **Open source in editor / Mở mã nguồn trong editor** mở file trong editor khi đã [setup shell command](configuration.md#setup-vs-code-cursor-hoặc-zed). Hai thao tác này độc lập và không thay URL ứng dụng.

Ý nghĩa confidence:

- **VERIFIED**: có bằng chứng nguồn hiện tại, ví dụ vị trí JSX hoặc quan hệ handler → service → API. Không chứng minh lời gọi API thực sự đã chạy.
- **INFERRED**: cách diễn giải/dịch hoặc suy luận có giới hạn; AI prose không vượt mức này.
- **UNKNOWN**: thiếu bằng chứng, phần tử không được instrument, mapping mơ hồ/đã cũ hoặc cấu hình chưa hỗ trợ.

**Tổng quan** hiển thị bản dịch của phần tử đang chọn ở đầu popup. Ngay bên dưới, **Bản dịch trong component** liệt kê các dòng như khi hover. Dòng trùng với văn bản đang chọn được tô nền. Mở nhóm **Chưa hiển thị trên màn hình** để xem các nhãn khác tìm thấy trong mã nguồn. Nhấn tiêu đề danh sách để thu gọn khi cần xem luồng hoạt động.

Khi đang ghim **Tổng quan**, click trái trực tiếp vào chữ trên trang trong vùng của component đang kiểm tra để chọn phần tử chứa chữ đó. Hai ô văn bản gốc và bản dịch cập nhật theo lựa chọn mới, và viền nét đứt chuyển sang phần tử vừa chọn. Click vào chữ trong vùng này dùng để chọn, kể cả chữ trên nút hoặc liên kết. Dùng **Alt + Click** để chọn component khác, hoặc **Esc** để đóng popup.

Nếu đoạn tiếng Nhật chưa có bản dịch và dự án đã bật `ai.translateRuntimeText`, bấm **Dịch đoạn này** ngay trong ô bản dịch. Nút gửi riêng đoạn đang chọn đến AI và điền câu trả lời vào ô đó. Kết quả thuộc về đoạn đã gửi và ngôn ngữ dịch lúc bấm.

Popup dùng lại bản dịch màn hình theo ngôn ngữ đang chọn khi nội dung khớp, kể cả nhãn truyền qua props. Nếu chỉ khớp từng đoạn tiếng Nhật, popup ghi **Kết quả một phần**. Với mẫu có một biến số duy nhất khớp rõ ràng, trình duyệt điền số vào bản dịch tại chỗ. Việc đối chiếu này không gửi thêm văn bản DOM. `UNKNOWN` ở phần luồng hoạt động thể hiện bằng chứng còn thiếu về hành vi.

Original UI text được giữ nguyên. Translation có thể đến từ glossary/cache; nhãn chưa có bản dịch vẫn UNKNOWN khi AI tắt. Không thu thập password/form values; đánh dấu subtree riêng tư bằng `data-private` hoặc `data-devanalyst-private`. Cross-origin frames, closed shadow roots, canvas internals và một số hình học phức tạp có giới hạn riêng trong [inspector guide](inspector-ui.md).

## Công cụ phân tích mã nguồn

Dùng **Alt + Hover** trên phần còn hiện của màn hình. Di chuột vào popup và ghim để đọc lâu hơn. Chọn tên component cha nếu cần xem các nút bên trong component con. Bấm lại công cụ đang mở để về tóm tắt.

- **Ẩn / khóa** hiển thị cả nút chưa render. Ví dụ nút giao hàng cần đơn ở trạng thái `pending` và tài khoản có quyền `admin`. Cờ `busy` có thể khóa nút dù cả hai điều kiện đều đúng. Mở từng mục để xem file và dòng khai báo. CSS, dữ liệu thực tế, thuộc tính truyền bằng spread và logic thư viện có thể nằm ngoài phạm vi.
- **Ca kiểm thử** tạo danh sách kiểm thử thủ công. Mỗi ca có tình huống, điều kiện tiên quyết, các bước, kết quả mong đợi và bằng chứng mã nguồn. Nhập kết quả thực tế và chọn **Đạt**, **Không đạt** hoặc **Bị chặn** sau khi thử. Ban đầu mọi ca đều là **Chưa kiểm thử**.
- **Luồng nghiệp vụ** tóm tắt điều kiện, thao tác, kết quả sau khi xử lý, nhánh lỗi và phần xử lý chung. Mở **Chi tiết kỹ thuật** để xem handler, hàm gọi tiếp, payload và điều hướng. Mở mục thao tác tiếp nối để xem bước xác nhận riêng. `VERIFIED` chỉ xác nhận bằng chứng tĩnh, `INFERRED` là liên hệ suy ra và `UNKNOWN` là phần chưa xác định. Bấm vị trí nguồn để yêu cầu mở editor theo cấu hình.
- **Ảnh hưởng API** lọc cục bộ theo phương thức hoặc đường dẫn, ví dụ `PATCH /api/orders/:id`. Nhóm **Thao tác có thể gọi API** giúp kiểm tra cách gửi yêu cầu. Nhóm **Nơi có thể dùng dữ liệu** giúp kiểm tra phần hiển thị khi dữ liệu phản hồi thay đổi. Thành phần trong nhóm sau có thể chỉ nhận dữ liệu qua props hoặc state. Mở danh sách file để xem phạm vi và thời điểm phân tích. Kết quả dựa vào các lượt phân tích gần đây của tab, kể cả file import. Mở thêm màn hình liên quan rồi tra lại nếu cần. Không có kết quả chưa đủ để kết luận API không được dùng.

### Thử một ca trên React playground

Ghim popup của khu vực duyệt đơn hàng loạt. Trong **Ca kiểm thử**, mở tình huống **Không chọn đơn hàng nào**, chọn quyền reviewer và bỏ chọn các đơn. Kiểm tra nút duyệt có bị khóa không. Ghi kết quả thực tế và trạng thái. Trong **Luồng nghiệp vụ**, xem các bước cập nhật sau khi duyệt. Tìm `POST /api/react-orders` trong **Ảnh hưởng API** để xem những nơi cần kiểm thử lại nếu API thay đổi.

Chọn **Markdown** hoặc **Excel (TSV)** để sao chép tối đa 200 ca, bao gồm cả ghi chú, trạng thái và nguồn. Hãy sao chép trước khi đóng popup, đổi component, đổi ngôn ngữ giao diện hoặc cập nhật source. Dữ liệu nhập chỉ giữ tạm trong popup. Không ghi thông tin nhạy cảm vào báo cáo. Các ca là gợi ý theo logic hiện có, cần đối chiếu với đặc tả nghiệp vụ. Điều kiện phức tạp có thể còn ở dạng biểu thức. Công cụ không tự chạy ca kiểm thử.

Mở các công cụ không gọi AI. Khi AI được bật và sẵn sàng, bấm **Viết lại ca này bằng AI** để gửi nhãn, sự kiện, tình huống và bằng chứng của một ca từ mã nguồn được phép. Ngôn ngữ đầu ra theo giao diện inspector (Việt, Nhật hoặc Anh). Không gửi trạng thái, ghi chú, văn bản DOM hay đường dẫn file. Bản AI được đánh dấu `INFERRED`. Bấm **Dùng bản gốc** để quay lại. Bản đang chọn được dùng khi sao chép. Nếu AI không khả dụng hoặc quyền truy cập không đủ, có thể tiếp tục dùng bản tạo cục bộ.

Có thể thêm [từ điển dự án](configuration.md#project-glossary) để dịch thuật ngữ khi AI tắt.

## Reference

The floating inspector is shared across the [tested framework integrations](frameworks.md) and injected only during development. For React + Vite, register `devanalyst()` alongside the React Vite plugin.

Use the single floating **DevAnalyst · Analysis on/off** button at the bottom right to disable or enable DevAnalyst for this tab. In Vietnamese its labels are **Phân tích bật / Phân tích tắt**. Off closes the panel and highlights, stops all hover/selection and page collection, and disconnects the tab's bridge so its pending analysis subscriptions are cancelled. Ordinary application cursors, clicks, typing, navigation and HMR continue. Only the floating switch remains visible; it works with mouse, Enter or Space. Turning it back on restores passive hover previews and reconnects to analyze the current route without reloading the app or requiring Inspect mode. The choice survives SPA navigation and connection/lifecycle events within this document; a full reload starts enabled again. The **Inspect** action under **More options** in the details view and configured shortcut still activate explicit element selection while analysis is on. See [ADR 0016](adr/0016-floating-analysis-toggle.md).

- Rest the pointer anywhere on a component for 2 seconds to see how its **component** works, for child and parent components alike. A dashed outline marks the component. A small ring next to the pointer shows the wait; moving away, clicking or Escape cancels it, and `inspector.hoverDelayMs` changes it. A gap between components belongs to their parent. Move into the popup to scroll, select text, pin it or open the declaration. See [What the popup shows](#what-the-popup-shows).
- Alt+hover (Option+hover) shows the same card at once and outlines the exact element that Alt+Click would select.
- Alt+Click (Option+Click on macOS), or activate inspection with Alt+Shift+I and press Enter on the focused element, for pinned detailed analysis. The host handler does not run during this explicit inspection.
- Use Show details / Compact view, Pin / Unpin and Escape / Close. Escape restores the previous focus when closing from inspector controls. Ordinary controls, navigation, forms and right-click work normally outside explicit inspection.
- After **Pin** or **Alt+Click**, drag the six-dot handle beside the title with a mouse, pen or touch. You can also focus the handle and use the arrow keys to move 16 pixels at a time. The handle stays visible while you scroll the panel. The moved panel stays in place as the page scrolls and fits inside the viewport when its size changes. Unpin or close to restore automatic placement.
- Expanded inspection leads with the translation of the Japanese text and an **Element flow** summary: rendering conditions, displayed value sources, and events/outcomes (disabled conditions, handlers, navigation, API requests and state updates). Missing evidence is listed on one UNKNOWN line. Handler guards accompany their action outcomes rather than becoming rendering conditions.
- Open **Source evidence and details** for the full findings, source call paths, search/confidence filters and DOM metadata. Empty technical categories are omitted. Click a file/range to reveal its attached source excerpt; use the separate guarded editor action to [open VS Code or Cursor](configuration.md). The host URL remains unchanged.
- Open **More options** for copy actions, language, theme, the Inspect action and connection diagnostics. Copy original, translation and analysis independently. The legacy Copy / Alt+C action copies bounded local DOM metadata. Clipboard denial is reported and text remains selectable.
- Choose English, Tiếng Việt or 日本語 chrome and a system/light/dark theme. These two preferences and the translation language are stored in local storage. Provider explanations are currently Vietnamese and labeled accordingly.

## What the popup shows

The card reserves space while it loads and grows away from the selected element. It fades in over 170 ms and out over 150 ms. Resizing takes 180 ms. Enable reduced motion in your system settings to skip these effects and show a static wait indicator.

DevAnalyst serves Inter for interface text and JetBrains Mono for code from the local development server. Japanese characters use available system fonts. If your application blocks web fonts, the inspector uses local fallbacks.

Sections appear in this order, and a section without content is left out.

| Section     | Content                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------- |
| Translation | Each Japanese text in the component and its children, next to its translation                       |
| Structure   | Child components as a tree, with repetition and conditions                                          |
| Data source | Where each value comes from: props, parent, state, API endpoint and declared response type          |
| Conditions  | When the component or a part is shown, hidden or disabled, and how data is filtered                 |
| Actions     | What a click, input or submit does: API call, state change, affected components, navigation, errors |

- **Summary** comes first: where the data comes from, what each action does, what runs by itself and what is locked or hidden. Conditions on the same value are grouped, combined conditions are listed one by one, and long actions are split into right away, after it completes, on error and finally ([ADR 0031](adr/0031-popup-summary-and-grouping.md)).
- **Translate to** at the top chooses Vietnamese (default) or English. With AI enabled, a new choice translates the open screen; each language is cached, so switching back is immediate. The choice is remembered and also applies to the details view. See [ADR 0029](adr/0029-translation-language.md).
- Click a component name in the path or tree to show that component. **Back** returns.
- For a button with a conditional label, hover the button itself. The popup matches its visible text locally against source literals, including labels passed by a parent. When the match is uncertain, the action shows the element tag. The conditions section lists alternative labels found in the component.
- Actions can follow a callback such as `handleCheckout` through a custom hook returning `{ handleCheckout }`. Expand the action to see guarded outcomes such as shipping and cancellation that share an API.
- You can hover immediately after navigation. If a request gets no final reply within 15 seconds, the inspector retries once. Choose **Retry** to ask again after a failure.
- The popup uses up to 60% of the viewport height and scrolls. Long text lists are grouped by component and collapsed. Texts that are not rendered at the moment are listed separately.
- Everything except the translation comes from source analysis without AI. Parts that cannot be traced are labelled undetermined. API data is never shown, translated or sent.

See [ADR 0027](adr/0027-component-flow-popup.md) for the rules and limits.

## Enable optional AI

```ts
devanalyst({
  config: {
    inspector: { theme: 'system', language: 'vi' },
    ai: { enabled: true, permittedPaths: ['src/**'] },
  },
});
```

AI is disabled by default. With this configuration, opening a screen sends the Japanese texts in its permitted source files to Claude Code, so translations are ready before you hover. Only the texts are sent, not code, paths or page data. Results are cached, and hover itself never starts AI. Set `ai.autoTranslate: false` to keep AI for explicit selection only. Texts are sent in the order the screen shows them (shared layout first), each with the name of the component that shows it as context. To translate a Japanese text that comes from an API, enable `ai.translateRuntimeText` and press **Translate this text** on the selected element. See [ADR 0044](adr/0044-runtime-translation-button.md).

Expanded inspection may also transmit permitted source evidence and a matching **static source literal** to Claude Code. It uses the [existing fixed read-only provider policy](claude-code.md); installation, supported native CLI version, authentication and entitlement are still required. Automatic background explanations have the separate `preanalysis.backgroundAI` switch; it is not required for a selected inspection.

For source-backed translations, the browser sends source IDs, revisions and a normalized text digest. Only the separate **Translate this text** action can send eligible visible Japanese text. Form values stay local. Node only translates bounded public JSX literals/labels whose text matches that digest and whose source hash is current. Dynamic expressions, private/editable content, form controls, custom children or unsupported source mappings do not become provider text. A local glossary candidate can still appear immediately with UNKNOWN/source-unverified status. Missing translation is displayed explicitly. Translations leave the application text unchanged. Changing a source label requires a separate [reviewed edit](#sửa-với-ai).

## Progressive results and cache meaning

Translation runs independently of business analysis: glossary/persistent translation can appear while AST or deeper AI is still queued. The analysis lane runs deterministic source analysis first. The optional AI lane explains selected evidence without claiming observed execution. Each lane reports NOT_ANALYZED, QUEUED, ANALYZING, READY, STALE or FAILED, alongside completion/resource limits and cache state.

VERIFIED indicates evidenced source syntax/reference. INFERRED includes translation candidates and model explanations; UNKNOWN includes unresolved behavior or obsolete evidence. Static guards do not establish current runtime truth, and a source API reference does not prove a request occurred. Current DOM disabled observations are labeled separately.

Displayed value sources cover direct JSX child expressions/display attributes. Up to four lexical variable/parameter declarations are shown where resolved. They describe declarations such as `useState(0)` or props, not current runtime values or complete API-to-state dataflow. Native anchor destinations are included; dynamic destinations retain their expression and uncertainty. An absence of rendering findings does not prove unconditional visibility. Each summary entry retains expandable evidence, timestamp and cache state. The compact summary shows up to three conditions/values and six action findings; additional findings remain in source details. See [ADR 0015](adr/0015-element-flow-summary.md).

Cached · current source means guarded hashes/dependencies validated reuse. Freshly analyzed means a new result. Stale · revalidating retains historical content with UNKNOWN confidence; stale results are never silently promoted. HMR, route changes, disconnection and replacement selection cancel/downgrade obsolete work; late old messages are ignored. Provider failure leaves deterministic facts and the host application usable. Source changes may require selecting an element again if React replaced its DOM node.

SQLite separates translation from selected code explanations and survives dev server restart. See [persistent cache controls and recovery](persistent-cache.md). Node plugin `api.clearCache()` clears persistent records and invalidates inspector memory. The UI offers no filesystem/cache-administration RPC. Inline evidence is source-only. Follow-up questions and answers are never cached; see below.

Bounds include 32 active selections, one AST worker for the fallback selected queue, one active inference per independent provider lane, 80 displayed findings per lane, four items per transport chunk, 16 browser/session result entries and explicit source/graph/time/transport budgets. The inherited page queue retains its configured limits. Content is rendered as text inside Shadow DOM. These bounds are not a claim that every project meets a latency target; see [measured validation](phase-09-validation.md) and [ADR 0011](adr/0011-translation-and-inspector-ui.md).

## Follow-up questions

In expanded inspection with AI enabled, **Ask about this element** accepts a question of up to 500 characters. Press Enter or **Ask** to send it; Shift+Enter adds a line. The question and the selected element's permitted source evidence are sent to the configured provider. Rendered page text is not sent. Answers appear below the question, are at most INFERRED and link to the cited source.

- One question runs at a time, with at most eight per selection. Selecting the element again starts a new conversation.
- With one enabled provider, up to two previous exchanges are included as context for the next question. With both providers enabled, each request omits earlier turns. The history stays in memory and clears when the selection, route or source changes.
- A question that looks like it contains a secret is rejected before transmission.
- Hover and panel entry never send questions.

See [ADR 0022](adr/0022-conversational-follow-ups.md) for the protocol and limits.

## Interactive hover preview

The owner-requested follow-up in [ADR 0014](adr/0014-interactive-hover-and-commerce-playgrounds.md) lets the pointer enter a hover panel, scroll/select text and use controls while retaining its current source element. A short handoff/retarget grace preserves the path; pointer/focus inside holds the preview. This does not pin implicitly or enable AI dispatch. Initial previews retain click-through/non-tab semantics; deliberate panel entry enables a region with controls. Height is constrained to available trigger-side space to prevent async results covering native clicks. Use Pin for a persistent selection, mouse Unpin to follow hover, and Escape/Close to dismiss. See [usage and realistic workflows](playgrounds.md). Earlier passive-tooltip descriptions record the original phase behavior.
