# Translation and AI inspector

Hướng dẫn này áp dụng cho [0.1.0-beta.10](releasing.md#010-beta10). Xem [cấu hình, quyền gửi dữ liệu và giới hạn](configuration.md#ai-providers).

**Bản workspace sau beta.10** bổ sung **Cài đặt → Model theo tác vụ**. Alt+Click một phần tử rồi bấm biểu tượng cài đặt. Chọn Claude Code hoặc Codex để chỉnh từng nhóm và bấm **Áp dụng**. Chọn **Mặc định dự án** rồi **Áp dụng** để khôi phục cả hai nhóm. Mọi tab dùng chung dev server nhận thay đổi. Xem [cách giữ lựa chọn khi khởi động lại](configuration.md#models-by-task).

## IDE preview

Hai playground beta.9 bật `inspector.layout: 'ide'` và mặc định dùng giao diện tối. Trong dự án khác, chọn `layout: 'ide'` trong `inspector` để thử. Cấu hình mặc định dùng `classic`. Tùy chọn theme và ngôn ngữ đã lưu trong trình duyệt được ưu tiên.

- Rê chuột để đọc tóm tắt. Đưa con trỏ vào popup để xem thêm công cụ của component. **Alt+Click** mở cửa sổ IDE cho phần tử cụ thể.
- Khi popup gọn đang mở, bấm chuột trái vào component khác để chuyển ngay, kể cả khi đang ghim. Popup hiện trạng thái tải rồi hiển thị thông tin mới. Bấm trong cùng vùng component giữ nguyên nội dung. Hai dòng danh sách có thể dùng chung component nhưng vẫn là hai vùng riêng. Ứng dụng vẫn nhận click, nên nút và liên kết vẫn hoạt động.
- **Developer** có **Tổng quan**, [**Nghiệp vụ**](#nghiệp-vụ), **Mã nguồn** và **Chat AI**. Mở **Mã nguồn** để xem bằng chứng, đi đến editor hoặc [sửa với AI](#sửa-với-ai) khi đã bật quyền.
- **Tester** mở thẳng **Kiểm thử**, nơi bạn xem ca kiểm thử, ghi kết quả và xuất báo cáo. Ca có vị trí JSX trùng với phần tử được chọn lên đầu danh sách. Mã ca và thứ tự xuất báo cáo được giữ nguyên.
- Hai mode dùng chung cài đặt giao diện, bố cục cửa sổ và nhà cung cấp AI.
- **Chat AI** dùng bằng chứng của phần tử đã chọn. Sau khi bạn gửi câu hỏi, khung “AI đang soạn câu trả lời…” hiện ngay dưới câu hỏi cho đến khi có câu trả lời hoặc thông báo lỗi. Bấm tên AI dưới cùng hoặc biểu tượng tùy chỉnh để mở cài đặt nhà cung cấp, bản dịch, ngôn ngữ, theme và các thao tác sao chép.
- Dùng ba nút trên thanh tiêu đề để gắn trái, thả nổi hoặc gắn phải. Khi thả nổi, kéo tên DevAnalyst để di chuyển, kéo cạnh hoặc góc để đổi kích thước. Khi gắn cạnh, kéo mép phía trong. Dùng Tab tới tay nắm và phím mũi tên để điều chỉnh bằng bàn phím. Hai nút cạnh nút đóng cho phép thu nhỏ, phóng to và khôi phục.
- Khi thu nhỏ, bạn có thể kéo tên **DevAnalyst** hoặc dùng phím mũi tên để di chuyển thanh tiêu đề, kể cả khi cửa sổ đang gắn cạnh trước đó. Khi khôi phục, cửa sổ trở về vị trí, kích thước và cạnh đã gắn trước khi thu nhỏ.
- Trình duyệt nhớ mode, vị trí, kích thước và cạnh gắn theo từng origin. Chọn **Đặt lại bố cục** trong cài đặt để trở về cửa sổ nổi mặc định. Ghi chú và trạng thái QA chỉ ở trong bộ nhớ của popup. Sao chép báo cáo trước khi đổi component, đổi ngôn ngữ, đóng hoặc tải lại trang.

## Chế độ gọn trong IDE

Rê chuột hoặc giữ **Alt** khi rê để xem ngay. Trên playground, thử rê qua **保存** rồi qua nút đếm trong **InspectorLab**. Nút đầu hiển thị bản dịch khi có, yêu cầu API và điều kiện hiển thị, khóa. Popup diễn giải điều kiện hiển thị và điều kiện để mở khóa theo mã nguồn. Mở **Điều kiện trong mã nguồn** để kiểm tra biểu thức gốc và điều kiện bên trong hàm xử lý. Nút đếm cho thấy những điều kiện của nút Lưu cùng phụ thuộc vào `count`. Khi mở **Kết quả và lỗi** hoặc **Mã nguồn liên quan**, bạn có thể đọc thêm từng nhánh hoặc mở vị trí trong editor đã cấu hình. Dùng **Tab** và **Enter** hoặc **Space** để mở, đóng từng mục.

- Khi chọn vùng JSX, popup nhóm các thao tác theo vị trí khai báo trong vùng. Ở phần tử gốc hoặc `main`, phạm vi bao gồm component chứa nó và các component con đã phân tích. Mở một nhóm để xem luồng ngắn. **Xem thêm** chứa các nhóm còn lại khi danh sách dài.
- Đưa con trỏ vào popup để ghim hoặc mở **Công cụ phân tích component**. Chọn tên component để xem lại cấu trúc, nguồn dữ liệu, điều kiện và hành động. Dùng biểu tượng cài đặt để đổi nhà cung cấp hoặc ngôn ngữ dịch. Bấm tên file để mở đúng dòng JSX nếu editor khả dụng.
- Trong vai trò Developer, nút **Chat AI** mở cuộc trò chuyện cho phần tử đang chọn khi AI bật. Đây là thao tác chọn tường minh và có thể bắt đầu phân tích bằng AI theo quyền đã cấu hình. Bấm **Chế độ gọn** để quay lại. Rê chuột không gọi AI. Giải thích có nhãn **AI · đã lưu** được dùng lại từ bộ nhớ của tab khi phần tử, nội dung, ngôn ngữ dịch và phiên bản khớp.
- Các mũi tên và ảnh hưởng là suy luận từ mã nguồn. Popup chỉ liên kết các điều kiện mà bộ phân tích truy được về cùng khai báo state. Giá trị hiện tại và việc một nhánh có thực sự chạy hay không cần được kiểm tra trong ứng dụng.

## Nghiệp vụ

Trong giao diện IDE, dùng **Alt + Click** để ghim một nút, biểu mẫu hoặc vùng trang rồi mở **Developer → Nghiệp vụ**. Khi chỉ rê chuột, bạn vẫn xem được tóm tắt và thao tác này không gọi AI.

Bấm tiêu đề **Giải thích nghiệp vụ (AI)** hoặc **Luồng nghiệp vụ** để thu gọn hay mở rộng từng mục. Bạn cũng có thể dùng **Tab** rồi **Enter** hoặc **Space**. Khi AI trả lời hoặc bạn chuyển tab, mục đã thu gọn vẫn đóng. Thu gọn sơ đồ giữ nguyên thao tác, mức thu phóng và bằng chứng đang xem. Mỗi lần chọn phần tử mới, cả hai mục đều mở.

- **Giải thích nghiệp vụ (AI)** diễn giải mục đích của phần tử đã chọn, điều kiện thao tác, kết quả và ngoại lệ có bằng chứng. Khung chờ hiển thị “Đang phân tích mã nguồn…” rồi “AI đang phân tích nghiệp vụ…” khi có yêu cầu AI. Bạn có thể xem sơ đồ ngay khi có dữ liệu phân tích tĩnh, kể cả lúc AI đang chạy, bị tắt hoặc gặp lỗi.
- **Luồng nghiệp vụ** hiển thị từng thao tác riêng. Chọn phần tử gốc của component để xem cả các thao tác của component con được phân tích. Nếu đang chọn một nút hoặc vùng JSX nhỏ hơn, dùng danh sách **Phạm vi sơ đồ** để chuyển sang component chứa nó. Với vùng chứa chỉ có component con và không có thao tác trực tiếp, sơ đồ tự chọn phạm vi component và ghi rõ tên. Thay đổi phạm vi chỉ áp dụng cho sơ đồ.
- Mở **Tìm hành động** để lọc theo tên component, nhãn gốc, bản dịch đã có, hàm xử lý hoặc API. Bấm tên nhóm để thu gọn. Chọn một kết quả hoặc dùng danh sách thao tác để chuyển luồng. Tìm kiếm và hiển thị nhãn đã dịch dùng dữ liệu sẵn có trong tab. Các bước có thể gồm điều kiện hiển thị, điều kiện khóa, hành động, yêu cầu API, kết quả, nhánh lỗi và xử lý cuối cùng. Sơ đồ chỉ vẽ các nhánh tìm được. Nhãn **INFERRED** cho biết đây là luồng suy ra từ mã nguồn. Cần kiểm tra khi ứng dụng chạy để xác nhận kết quả thực tế.
- Bấm một bước hoặc dùng **Tab** rồi **Enter** để xem mã ngay dưới sơ đồ. Dòng được tô sáng là vị trí của bước. Ví dụ, chọn một yêu cầu API để đọc cả hàm xử lý, hoặc chọn một nhánh reducer để xem riêng `case` đó. Mở **Code liên quan** để xem thêm hàm gọi hoặc được gọi nếu xác định được. Mỗi khối có nút sao chép riêng. **Mở trong editor** đưa bạn đến bước đã chọn khi đã cấu hình editor.
- Mỗi bước có tối đa ba đoạn mã. Bản xem nhanh hiển thị tối đa 32 dòng và 4.096 ký tự quanh dòng đang chọn. Bấm **Xem toàn bộ mã** để đọc cả hàm hoặc khối mã đang xem, kể cả trong mục **Code liên quan**. Nút hiển thị tổng số dòng. **Sao chép** lấy toàn bộ đoạn đang mở. Bấm **Thu gọn** để quay về bản xem nhanh. Nếu mã nguồn đã đổi, chứa nội dung riêng tư hoặc thiếu phạm vi chính xác, sơ đồ giữ lại bằng chứng ngắn đã có.
- Dùng **−** và **+** để thu phóng, bấm phần trăm để trở về 100%, kéo nền hoặc cuộn để di chuyển. Nút **⛶** phóng to hoặc khôi phục cửa sổ.

Ví dụ trên playground, chọn **保存** trong Inspector Lab, mở **Nghiệp vụ** và chọn bước gọi API để xem mã. Chuyển phạm vi sang **InspectorLab** để xem thêm các thao tác bên cạnh.

Trong example React chạy bằng bản workspace, Alt+Click **カートに追加** ở danh sách sản phẩm. Mở **Nghiệp vụ** và chọn bước `cartReducer · case 'add'`. Bản xem nhanh chỉ hiện nhánh thêm sản phẩm. Bấm **Xem toàn bộ mã** để đọc cả hàm `cartReducer`, rồi **Thu gọn** để trở lại nhánh đã chọn.

Khi bật AI, phần giải thích và câu hỏi tiếp theo cho một vùng JSX có thể gửi thêm tối đa 12 bằng chứng về sự kiện, điều kiện khóa và liên kết trong vùng đã chọn, cùng file và component, trong giới hạn 24 bằng chứng. Các bước xem sơ đồ, chuyển phạm vi và mở mã diễn ra cục bộ. Xem [quyền gửi dữ liệu](claude-code.md).

## Mã nguồn

Tab **Mã nguồn** hiển thị thông tin kỹ thuật từ AST như component, props, quan hệ JSX, điều kiện, hàm xử lý và lời gọi API. Dùng bộ lọc độ tin cậy và bấm liên kết file để xem bằng chứng. Trong giao diện classic, phần giải thích AI và thông tin AST vẫn nằm ở hai mục riêng bên trong **Bằng chứng và chi tiết mã nguồn**.

## Sửa với AI

Chạy [bài thử trong playground](playgrounds.md#review-a-source-edit) hoặc bật `ai.enabled`, `ai.editSource` và khai báo `ai.permittedPaths` trong [cấu hình dự án](configuration.md#reviewed-source-edits). Khởi động lại dev server. Chỉ bật trong dự án phát triển tin cậy.

**Chat AI** dùng để hỏi về phần tử. **Sửa với AI** trong **Mã nguồn** tạo đề xuất thay thế một vùng mã. Dùng **Yêu cầu chỉnh sửa thêm** ngay dưới diff để tiếp tục với cùng mục tiêu, nhà cung cấp, model, effort và ngữ cảnh. Để đổi một trong các lựa chọn này, từ chối đề xuất và quay về **Mã nguồn**.

1. Ở chế độ Developer, di chuột đến chữ hoặc card và bấm **Sửa với AI** trên popup gọn. Thao tác này ghim đúng phần tử và mở ô sửa. Bạn cũng có thể nhấn **Alt + Click** rồi mở **Mã nguồn** hoặc **Bằng chứng và chi tiết mã nguồn** trong giao diện classic.
2. Dùng ô **Sửa với AI** ở đầu mục để sửa JSX của phần tử. Bấm **Sửa với AI** cạnh vị trí khác để chuyển ô nhập tới đoạn mã tương ứng, ví dụ một hàm xử lý. Để đóng riêng ô nhập, bấm **×** cạnh tên file, bấm lại nút **Sửa với AI** của đoạn đang mở hoặc nhấn **Esc** khi con trỏ ở trong ô. Mở lại đúng đoạn mã trong cùng phiên chọn để tiếp tục với nháp đã nhập. Mỗi đoạn có nháp riêng trong bộ nhớ. Đóng inspector, chọn lại phần tử hoặc tải lại trang sẽ xóa các nháp. Đóng ô khi đang chờ diff sẽ dừng yêu cầu.
   - Chọn **Phạm vi sửa** để đổi vùng sẽ ghi. **JSX đang chọn** sửa phần hiển thị, **Nội dung chữ** sửa chữ tĩnh trực tiếp, **Giá trị prop** sửa thuộc tính chứa chuỗi tĩnh ở nơi gọi, **Nơi gọi component** sửa cả thẻ JSX ở cha. **Định nghĩa component** sửa mã dùng chung. **Hàm xử lý** trỏ đến hàm tìm được từ sự kiện trên phần tử.
   - Ví dụ, di chuột vào tiêu đề KPI **注文総数** và chọn **Giá trị prop · title**. Kiểm tra đoạn `title="注文総数"` trước khi yêu cầu đổi chữ. Nếu chọn JSX chứa `{title}` rồi thay bằng chữ cố định, các thẻ khác dùng cùng component cũng có thể đổi theo.
   - Dòng cảnh báo đếm các vị trí cùng component ánh xạ được trong phần tử cha. Một nơi gọi có thể lặp nhiều lần. **INFERRED** nghĩa là nơi gọi được suy ra từ cấu trúc mã, vị trí hoặc dấu băm văn bản. Kiểm tra file và đoạn mã trước khi gửi. Khi thiếu bằng chứng, giá trị động, prop bị ghi đè qua spread hoặc không có quyền truy cập, một số lựa chọn sẽ vắng mặt.
   - Để sửa thanh lọc đơn hàng, chọn khung ngoài của `OrderFilters` rồi chọn **JSX đang chọn**. Để sửa cả hàm, chọn **Định nghĩa component**. Cảnh báo về mã dùng chung vẫn cho phép xem diff. AI nhận mã JSX như `value={query}`, `checked={selected}` và các lựa chọn tĩnh khi bạn gửi yêu cầu. Inspector không đọc giá trị người dùng đã nhập. Hãy chọn khung hoặc nhãn bao quanh ô nhập. Nếu [quy tắc bảo vệ mã nguồn](adr/0060-edit-filter-jsx.md) chặn cả khung, chẳng hạn vì có ô mật khẩu, hãy chọn riêng phần tử cần sửa.
3. Chọn **Nhà cung cấp**, **Model** và **Effort**. Effort mặc định là Medium. Yêu cầu sửa luôn dùng đúng nhà cung cấp hiển thị tại đây, kể cả khi **AI · mọi tab** đang tự chuyển. Các mức có thể chọn tùy model. Trình duyệt nhớ các lựa chọn cho dự án trên origin hiện tại.
4. Chọn **Ngữ cảnh**. **Đoạn đang chọn** dùng đúng vùng cần sửa. **Component** thêm khai báo component chứa phần tử. **Mã liên quan** tìm handler, khai báo dữ liệu và lời gọi hàm theo bằng chứng có sẵn. Mở **Xem ngữ cảnh** để kiểm tra từng đoạn và bỏ dấu chọn ở phần tham khảo không cần thiết. Bản xem trước được tạo cục bộ. Màu cú pháp thay đổi theo giao diện sáng hoặc tối. Bấm **Sao chép mã** ở góc trên bên phải mỗi khối để lấy riêng mã gốc, giữ nguyên thụt dòng và bỏ qua tên file, số dòng. Dấu ✓ xác nhận đã sao chép.
   - Nếu không có mã tham khảo phù hợp, Inspector tự chuyển về **Đoạn đang chọn**, thông báo và ghi nhớ lựa chọn này. Nếu bạn tự bỏ chọn tất cả các đoạn tham khảo, hãy chọn lại ít nhất một đoạn hoặc chuyển về **Đoạn đang chọn** để tiếp tục.
5. Nhập yêu cầu như “Đổi nhãn 保存 thành 確認 và giữ nguyên onClick”. Nhấn **Xem diff** hoặc Enter. Dùng Shift + Enter để xuống dòng. Chỉ dẫn, vùng đích và các đoạn được đánh dấu sẽ gửi đến nhà cung cấp đang chọn. Khi hết quota, có thể chọn model hoặc nhà cung cấp khác rồi gửi lại.
6. Theo dõi trạng thái chuẩn bị, xử lý và kiểm tra thay đổi ngay dưới ô nhập. **Dừng** hủy tác vụ đang chờ và giữ nội dung đã nhập. Các đoạn đã gửi đến nhà cung cấp không thể thu hồi.
7. Khi có kết quả, popup **Duyệt thay đổi** mở ngay trên trang. Đối chiếu file, số dòng, phần xóa màu đỏ và phần thêm màu xanh. Chọn **Toàn màn hình** để đọc đoạn dài. **Nội tuyến** là mặc định. **Song song** đặt bản dùng để so sánh bên trái và bản đang duyệt bên phải. Khi khung hẹp hơn 760 px, chế độ này tạm ẩn. Nới rộng khung để khôi phục.
8. Nhập thêm yêu cầu, chẳng hạn “Giữ nhãn 確認 và khóa nút khi đang gửi”. Enter gửi, Shift + Enter xuống dòng. Mỗi lượt gửi chỉ dẫn mới, vùng gốc, bản nháp đang duyệt và các tham khảo đã chọn. Các chỉ dẫn trước chỉ hiển thị trong khung. **Dừng** hoặc lỗi có thể thử lại giữ bản trước nếu nguồn còn khớp.
9. Từ v2, chọn **So sánh với → v1** để xem thay đổi giữa hai bản nháp. Chọn **Mã gốc** để trở về toàn bộ thay đổi, hoặc bấm **Dùng lại v1** để khôi phục bản này trong khung duyệt. Bạn có thể chuyển lại v2. So sánh và khôi phục diễn ra tại máy, không tốn lượt AI.
10. Đọc lại toàn bộ thay đổi từ mã gốc đến bản đang duyệt. **Từ chối** hoặc Esc bỏ đề xuất. **Áp dụng** ghi bản đang duyệt một lần sau khi kiểm tra lại nguồn.
11. Kiểm tra giao diện sau HMR. Nút **Hoàn tác** trong thông báo có hiệu lực tối đa 5 phút khi file vẫn khớp với bản vừa ghi. Giữ thông báo và trang hiện tại để dùng nút này. Tải lại toàn bộ trang hoặc áp dụng thay đổi mới sẽ mất nút hoàn tác cũ.

Khung duyệt hiển thị số lượt AI còn lại và đồng hồ đếm ngược. Giữ phần tử đang chọn đến khi duyệt. Tối đa 8 lượt cho mỗi lần chọn, gồm cả yêu cầu đầu, mỗi chỉ dẫn tối đa 500 ký tự. Đề xuất hết hạn sau 5 phút kể từ v1. Chọn lại phần tử để bắt đầu phiên mới. Nếu đổi phần tử hoặc sửa file trong editor, hãy chọn lại để tạo diff mới. Trình duyệt cần cho phép nhúng iframe và gửi form tới cổng loopback của bridge. Nút ghi chờ vùng xác nhận hiển thị ổn định. Nếu trình duyệt không hỗ trợ kiểm tra hiển thị, nhập mã theo hướng dẫn trong khung. Mỗi lần sửa giới hạn ở một đoạn trong một file. Xem [cơ chế duyệt trong trang](adr/0051-diff-refinement.md) và [xử lý lỗi khi sửa mã](troubleshooting.md#sửa-với-ai).

## Thao tác với inspector

Playground hiện là dashboard quản lý **36 đơn hàng giả lập**: KPI, tìm kiếm/lọc/sắp xếp/phân trang, chọn nhiều/phê duyệt, form chi tiết, CSV và API error/retry. Counter/保存 nằm trong một khu vực lab nhỏ để so sánh mapping/HMR. Xem [hành trình thử nghiệm](playgrounds.md).

| Thao tác                                     | Kết quả                                                                                                                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hover                                        | Giữ chuột 2 giây (`inspector.hoverDelayMs`). IDE hiển thị [chế độ gọn](#chế-độ-gọn-trong-ide) theo phần tử. Classic hiển thị tóm tắt component. Rê chuột không gọi AI. |
| Click thường khi popup đang mở               | Chuyển sang component khác, giữ trạng thái ghim và chế độ xem. Trong Tổng quan, bấm chữ trong vùng đã chọn vẫn chọn nội dung để dịch.                                  |
| Alt+Hover                                    | Như Hover, nhưng hiện ngay và khoanh đúng phần tử sẽ được chọn khi click                                                                                               |
| Alt+Click                                    | Chọn và ghim phần tử, xem source/translation/analysis                                                                                                                  |
| Nút nổi **Analysis on/off**                  | Tắt/bật toàn bộ hover, selection và phân tích của tab                                                                                                                  |
| **Inspect** trong panel hoặc **Alt+Shift+I** | Bật/tắt chế độ chọn phần tử chủ động khi DevAnalyst đang bật                                                                                                           |
| Alt+right-click                              | Mở menu inspection; right-click thường giữ menu browser/app                                                                                                            |
| Escape                                       | Đóng selection/menu                                                                                                                                                    |
| Alt+P trong inspector                        | Ghim/bỏ ghim                                                                                                                                                           |
| Alt+C trong inspector                        | Sao chép metadata                                                                                                                                                      |
| **Ask about this element** (chế độ mở rộng)  | Hỏi AI về phần tử đang chọn khi đã cấp quyền                                                                                                                           |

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

**Tổng quan** đặt văn bản gốc và bản dịch của phần tử đang chọn ở đầu popup. Ngay dưới là **Cấu trúc component**, rồi đến **Bản dịch trong component** và luồng hoạt động.

Cây hiển thị các component tìm thấy trong JSX cùng điều kiện hiển thị và thông tin lặp khi có. Dùng mũi tên để đóng hoặc mở từng nhánh.

- Di chuột hoặc dùng Tab đến tên component để tô viền các vị trí tương ứng trên trang. Bấm tên hoặc nhấn Enter để kiểm tra phần tử gốc của component. Khi có nhiều vị trí, di chuột qua từng số rồi chọn vị trí muốn xem. Số thứ tự theo vị trí hiện tại trong DOM.
- Khi chọn một component con, cây giữ lại các nhánh để bạn có thể trở về cha hoặc chuyển sang nhánh khác. Nhánh dẫn đến phần tử vừa chọn trên trang sẽ tự mở khi xác định được vị trí trong cây. Các tab **Nghiệp vụ**, **Mã nguồn** và **Chat AI** dùng lựa chọn mới. Chọn một vị trí cũng có thể yêu cầu giải thích nếu đã bật AI.
- Bấm biểu tượng file để mở khai báo trong editor. Một nhánh có điều kiện có thể chỉ xuất hiện trong mã nguồn. Nếu chưa tìm thấy phần tử tương ứng trên trang, popup giữ lựa chọn hiện tại.

**Bản dịch trong component** tự thu gọn khi có hơn 12 dòng. Bấm tiêu đề để mở hoặc đóng danh sách. Dòng trùng với văn bản đang chọn được tô nền. Mở nhóm **Chưa hiển thị trên màn hình** để xem các nhãn khác tìm thấy trong mã nguồn.

Khi đang ghim **Tổng quan**, click trái trực tiếp vào chữ trong cùng component hoặc bên trong phần tử đã chọn để xem bản dịch. Viền liền giữ nguyên quanh phần tử đã mở popup. Viền nét đứt chuyển theo phần tử chứa chữ vừa chọn, đồng thời hai ô văn bản gốc và bản dịch cập nhật theo lựa chọn mới. Click vào chữ trong vùng này dùng để chọn, kể cả chữ trên nút hoặc liên kết.

Click thường vào component khác ngoài vùng đó để chuyển mà vẫn giữ ghim, vị trí và tab hiện tại. Trong chế độ chi tiết, thao tác này có thể gọi AI nếu đã bật. Click vẫn đến ứng dụng, nên nếu muốn kiểm tra nút hoặc liên kết mà không kích hoạt nó, dùng **Alt + Click**. Dùng **Esc** để đóng popup.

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

- Rest the pointer on a component for 2 seconds to open its preview. A dashed outline marks the component. A small ring next to the pointer shows the wait. Moving away, clicking or pressing Escape cancels the initial wait. Change its duration with `inspector.hoverDelayMs`. A gap between components belongs to their parent. Move into the popup to scroll, select text, pin it or open the declaration. See [What the popup shows](#what-the-popup-shows).
- Click another component to switch an open preview, including a pinned one. Pinning prevents hover from changing the selection. A click keeps the panel pinned and preserves its position and view. Switching in detailed mode can request AI analysis if enabled. The application still receives the click, so buttons and links can change the page. Overview keeps its text selection behavior inside the selected region.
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

When you explicitly inspect an action or ask about it, the configured provider may receive additional permitted excerpts from the caller, guard, hook, service, state-dependent JSX and reducer. Matching layout and route or menu guards may also be included. The selection and dependencies are checked again before reuse. Limit `ai.permittedPaths` to source suitable for transmission. Missing evidence can yield UNKNOWN. See [ADR 0056](adr/0056-selected-ai-context.md).

In expanded inspection with AI enabled, **Ask about this element** accepts a question of up to 500 characters. Press Enter or **Ask** to send it; Shift+Enter adds a line. The question and the selected element's permitted source evidence are sent to the configured provider. Rendered page text is not sent. Answers appear below the question, are at most INFERRED and link to the cited source.

- One question runs at a time, with at most eight per selection. Selecting the element again starts a new conversation.
- With one enabled provider, up to two previous exchanges are included as context for the next question. With both providers enabled, each request omits earlier turns. The history stays in memory and clears when the selection, route or source changes.
- A question that looks like it contains a secret is rejected before transmission.
- Hover and panel entry never send questions.

See [ADR 0022](adr/0022-conversational-follow-ups.md) for the protocol and limits.

## Interactive hover preview

The owner-requested follow-up in [ADR 0014](adr/0014-interactive-hover-and-commerce-playgrounds.md) lets the pointer enter a hover panel, scroll/select text and use controls while retaining its current source element. A short handoff/retarget grace preserves the path; pointer/focus inside holds the preview. This does not pin implicitly or enable AI dispatch. Initial previews retain click-through/non-tab semantics; deliberate panel entry enables a region with controls. Height is constrained to available trigger-side space to prevent async results covering native clicks. Use Pin for a persistent selection, mouse Unpin to follow hover, and Escape/Close to dismiss. See [usage and realistic workflows](playgrounds.md). Earlier passive-tooltip descriptions record the original phase behavior.

### Đường gọi trong mã

Trong chế độ IDE, Alt+Click một nút và mở Source để xem đường gọi tĩnh theo nơi sử dụng JSX cùng các vị trí nguồn. Business dùng cùng tập control. Phần phân tích theo file bên dưới có thể dừng ở prop của component con. Nếu nhiều nơi gọi có kết quả khác nhau và không xác định được nơi gọi, inspector báo UNKNOWN và chỉ hiện bằng chứng ở định nghĩa. Vị trí một nút lặp trong danh sách không xác định dữ liệu của dòng.

Overview tóm tắt hành động của control đã chọn. Trong Source, nhấp đường dẫn để mở khai báo, điều kiện hoặc bước xử lý. Mốc thời gian và trạng thái tái sử dụng thuộc lần phân tích màn hình. INFERRED trên đường từ Context tới reducer chỉ cho biết có một provider phù hợp trong phần source đã đọc. Chưa quan sát được state thực tế. Xem [giới hạn truy vết](static-analysis.md#context-and-reducer-paths).

Trong Tester, kết quả ẩn chỉ áp dụng tại vị trí JSX kèm điều kiện hiển thị. Ví dụ một nút trong Table có thể ẩn khi chuyển sang Card trong khi người dùng vẫn thêm hàng vào giỏ được. Ca kiểm thử AI dùng quyền đường dẫn hiện có và bằng chứng của ca được chọn. Chat và giải thích AI theo phần tử vẫn dùng bằng chứng được phép trong phạm vi phân tích file, nên có thể dừng trước callback ở file cha.
