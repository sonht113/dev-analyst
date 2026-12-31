# Translation and AI inspector

Hướng dẫn này mô tả [0.1.0-beta.13](releasing.md#010-beta13). Inspector mở thẳng giao diện lập trình viên. Beta.10 trở về trước có bộ chuyển vai trò và nút nổi cũ. Xem [cấu hình, quyền gửi dữ liệu và giới hạn](configuration.md#ai-providers).

**Beta.11** bổ sung **Cài đặt → Model theo tác vụ**. Alt+Click một phần tử rồi bấm biểu tượng cài đặt. Chọn Claude Code hoặc Codex để chỉnh từng nhóm và bấm **Áp dụng**. Chọn **Mặc định dự án** rồi **Áp dụng** để khôi phục cả hai nhóm. Mọi tab dùng chung dev server nhận thay đổi. Xem [cách giữ lựa chọn khi khởi động lại](configuration.md#models-by-task).

## IDE preview

Hai playground beta.9 bật `inspector.layout: 'ide'` và mặc định dùng giao diện tối. Trong dự án khác, chọn `layout: 'ide'` trong `inspector` để thử. Cấu hình mặc định dùng `classic`. Tùy chọn theme và ngôn ngữ đã lưu trong trình duyệt được ưu tiên.

- Rê chuột để đọc tóm tắt. Đưa con trỏ vào popup để xem thêm công cụ của component. **Alt+Click** mở cửa sổ IDE cho phần tử cụ thể.
- Khi popup gọn đang mở, bấm chuột trái vào component khác để chuyển ngay, kể cả khi đang ghim. Popup hiện trạng thái tải rồi hiển thị thông tin mới. Bấm trong cùng vùng component giữ nguyên nội dung. Hai dòng danh sách có thể dùng chung component nhưng vẫn là hai vùng riêng. Ứng dụng vẫn nhận click, nên nút và liên kết vẫn hoạt động.
- Cửa sổ có **Tổng quan**, [**Nghiệp vụ**](#nghiệp-vụ), **Mã nguồn**, [**Unit Test**](#kiểm-thử) và **Chat AI**. Mở **Mã nguồn** để xem bằng chứng, đi đến editor hoặc [sửa với AI](#sửa-với-ai) khi đã bật quyền.
- **Chat AI** dùng bằng chứng của phần tử đã chọn. Sau khi bạn gửi câu hỏi, khung “AI đang soạn câu trả lời…” hiện ngay dưới câu hỏi cho đến khi có câu trả lời hoặc thông báo lỗi. Bấm tên AI dưới cùng hoặc biểu tượng tùy chỉnh để mở cài đặt nhà cung cấp, bản dịch, ngôn ngữ, theme và các thao tác sao chép.
- Trong **Cài đặt**, chọn **AI mặc định · mọi tab**. Nếu đã bật cả hai CLI, bạn có thể chọn [nhà cung cấp và model theo tác vụ](configuration.md#models-by-task) rồi bấm **Áp dụng**. Đổi nhanh ở **Chat · mọi tab** có hiệu lực ngay khi server xác nhận. Thao tác này chỉ đổi nhà cung cấp của Chat.
- Khi bật **Tự chuyển**, xem thứ tự nhận dữ liệu và model trước khi gửi. Ví dụ, nếu Claude hết hạn mức, thông báo sẽ ghi **Đã tự chuyển · Chat · Claude Code → Codex · Hết hạn mức**. Trong thời gian tạm dừng, mở **Cài đặt** để xem lại lý do. Nhãn bên cạnh kết quả cho biết CLI và model đã trả lời, kể cả với kết quả lấy từ cache khi có thông tin này.
- Dùng ba nút trên thanh tiêu đề để gắn trái, thả nổi hoặc gắn phải. Khi thả nổi, kéo tên DevAnalyst để di chuyển, kéo cạnh hoặc góc để đổi kích thước. Khi gắn cạnh, kéo mép phía trong. Dùng Tab tới tay nắm và phím mũi tên để điều chỉnh bằng bàn phím. Hai nút cạnh nút đóng cho phép thu nhỏ, phóng to và khôi phục.
- Khi thu nhỏ, bạn có thể kéo tên **DevAnalyst** hoặc dùng phím mũi tên để di chuyển thanh tiêu đề, kể cả khi cửa sổ đang gắn cạnh trước đó. Khi khôi phục, cửa sổ trở về vị trí, kích thước và cạnh đã gắn trước khi thu nhỏ.
- Trình duyệt nhớ vị trí, kích thước và cạnh gắn theo từng origin. Chọn **Đặt lại bố cục** trong cài đặt để trở về cửa sổ nổi mặc định.

## Chế độ gọn trong IDE

Rê chuột hoặc giữ **Alt** khi rê để xem ngay. Trên playground, thử rê qua **保存** rồi qua nút đếm trong **InspectorLab**. Nút đầu hiển thị bản dịch khi có, yêu cầu API và điều kiện hiển thị, khóa. Popup diễn giải điều kiện hiển thị và điều kiện để mở khóa theo mã nguồn. Mở **Điều kiện trong mã nguồn** để kiểm tra biểu thức gốc và điều kiện bên trong hàm xử lý. Nút đếm cho thấy những điều kiện của nút Lưu cùng phụ thuộc vào `count`. Khi mở **Kết quả và lỗi** hoặc **Mã nguồn liên quan**, bạn có thể đọc thêm từng nhánh hoặc mở vị trí trong editor đã cấu hình. Dùng **Tab** và **Enter** hoặc **Space** để mở, đóng từng mục.

- Khi chọn vùng JSX, popup nhóm các thao tác theo vị trí khai báo trong vùng. Ở phần tử gốc hoặc `main`, phạm vi bao gồm component chứa nó và các component con đã phân tích. Mở một nhóm để xem luồng ngắn. **Xem thêm** chứa các nhóm còn lại khi danh sách dài.
- Đưa con trỏ vào popup để ghim hoặc mở **Công cụ phân tích component**. Chọn tên component để xem lại cấu trúc, nguồn dữ liệu, điều kiện và hành động. Dùng biểu tượng cài đặt để đổi nhà cung cấp hoặc ngôn ngữ dịch. Bấm tên file để mở đúng dòng JSX nếu editor khả dụng.
- Nút **Chat AI** mở cuộc trò chuyện cho phần tử đang chọn khi AI bật. Đây là thao tác chọn tường minh và có thể bắt đầu phân tích bằng AI theo quyền đã cấu hình. Bấm **Chế độ gọn** để quay lại. Rê chuột không gọi AI. Giải thích có nhãn **AI · đã lưu** được dùng lại từ bộ nhớ của tab khi phần tử, nội dung, ngôn ngữ dịch và phiên bản khớp.
- Các mũi tên và ảnh hưởng là suy luận từ mã nguồn. Popup chỉ liên kết các điều kiện mà bộ phân tích truy được về cùng khai báo state. Giá trị hiện tại và việc một nhánh có thực sự chạy hay không cần được kiểm tra trong ứng dụng.

## Nghiệp vụ

Trong giao diện IDE, dùng **Alt + Click** để ghim một nút, biểu mẫu hoặc vùng trang rồi mở **Nghiệp vụ**. Khi chỉ rê chuột, bạn vẫn xem được tóm tắt và thao tác này không gọi AI.

**Luồng nghiệp vụ** mở đầu tiên. Phần **Giải thích nghiệp vụ (AI)** nằm bên dưới, mặc định thu gọn. Tiêu đề cho biết AI đang phân tích, đã sẵn sàng hay đang tắt. Khi có kết quả, mục này giữ nguyên trạng thái đóng hoặc mở. Nếu đã bật AI, thu gọn mục giải thích vẫn cho phép yêu cầu phân tích đã cấu hình chạy.

Bấm tiêu đề từng mục hoặc dùng **Tab** rồi **Enter** hay **Space**. Thu gọn sơ đồ giữ nguyên thao tác, mức thu phóng và bằng chứng đang xem. Mỗi tab nhớ vị trí cuộn riêng cho phần tử đang ghim. Chọn phần tử khác sẽ mở lại sơ đồ và xóa vị trí làm việc trước đó. Trình duyệt nhớ lựa chọn đóng hoặc mở giải thích AI trong phiên của tab, kể cả khi tải lại trang nếu được phép dùng bộ nhớ phiên.

- **Luồng nghiệp vụ** hiển thị từng thao tác riêng. Chọn phần tử gốc của component để xem cả các thao tác của component con được phân tích. Nếu đang chọn một nút hoặc vùng JSX nhỏ hơn, dùng danh sách **Phạm vi sơ đồ** để chuyển sang component chứa nó. Với vùng chứa chỉ có component con và không có thao tác trực tiếp, sơ đồ tự chọn phạm vi component và ghi rõ tên. Thay đổi phạm vi chỉ áp dụng cho sơ đồ.
- Danh sách và sơ đồ ưu tiên nhãn đã dịch. Ví dụ, với **Duyệt các đơn đã chọn**, bấm **原文** cạnh danh sách thao tác để xem **選択した注文を承認**. Bấm lại để ẩn, hoặc dùng **Tab** rồi **Enter** hoặc **Space**. Bước đang chọn và khung mã vẫn mở. Nếu chưa có bản dịch khác với tiếng Nhật gốc, sơ đồ giữ nguyên nhãn và ẩn nút này.
- Khi có nhiều thao tác, bấm biểu tượng kính lúp cạnh số lượng thao tác để mở **Tìm hành động**. Dùng **Esc** để đóng tìm kiếm. Có thể nhập từ khóa để lọc theo tên component, nhãn gốc, bản dịch đã có, hàm xử lý hoặc API. Bấm tên nhóm để thu gọn. Chọn một kết quả hoặc dùng danh sách thao tác để chuyển luồng. Tìm kiếm và hiển thị nhãn đã dịch dùng dữ liệu sẵn có trong tab. Các bước có thể gồm điều kiện hiển thị, điều kiện khóa, hành động, yêu cầu API, kết quả, nhánh lỗi và xử lý cuối cùng. Sơ đồ chỉ vẽ các nhánh tìm được. Nhãn **Suy luận** cho biết đây là luồng suy ra từ mã nguồn. Cần kiểm tra khi ứng dụng chạy để xác nhận kết quả thực tế.
- Khi có từ ba điều kiện hiển thị hoặc khóa, mở **Điều kiện** để xem từng mục. **Chuẩn bị xử lý** gom các bước liên tiếp như bật trạng thái bận và xóa thông báo cũ. Mở nhóm để xem mã của từng bước. Biểu tượng và màu sắc giúp phân biệt điều kiện (cam), hành động (xanh dương), API và điều hướng (tím), bước sau khi hoàn tất (xanh lá), lỗi (đỏ) và xử lý cuối cùng (xám).
- Bấm một bước hoặc dùng **Tab** rồi **Enter** để mở khung mã. Bước đang chọn và dòng mã tương ứng đều được tô sáng. Chọn bước khác sẽ cập nhật cùng khung mã. Ví dụ, chọn một yêu cầu API để đọc cả hàm xử lý, hoặc chọn một nhánh reducer để xem riêng `case` đó. Mở **Code liên quan** để xem thêm hàm gọi hoặc được gọi nếu xác định được. Mỗi khối có nút sao chép riêng. **Mở trong trình soạn thảo** đưa bạn đến bước đã chọn khi đã cấu hình editor.
- Khi cửa sổ Inspector rộng từ 820 px, sơ đồ nằm bên trái và mã nguồn bên phải. Với cửa sổ hẹp hơn, mã nằm dưới sơ đồ. Có thể cuộn riêng từng khung. Kéo thanh chia hoặc dùng **Tab** để chọn thanh chia rồi bấm phím mũi tên theo chiều cần chỉnh. Mỗi lần bấm thay đổi 5 điểm phần trăm. **Home** và **End** đưa phần sơ đồ về giới hạn 35% và 60%. Mặc định sơ đồ chiếm 45% diện tích có thể chia. Trình duyệt lưu riêng hai tỷ lệ cho phiên của tab nếu bộ nhớ phiên khả dụng.
- Bấm **×** trong khung mã hoặc nhấn **Esc** để đóng khung và quay lại bước vừa chọn. Nếu đang tìm hành động, **Esc** đóng ô tìm kiếm trước. Khi chưa chọn bước, sơ đồ dùng toàn bộ chiều rộng. Đổi thao tác hoặc phạm vi sẽ đóng mã của bước cũ.
- Mỗi bước có tối đa ba đoạn mã. Bản xem nhanh hiển thị tối đa 32 dòng và 4.096 ký tự quanh dòng đang chọn. Bấm **Xem toàn bộ mã** để đọc cả hàm hoặc khối mã đang xem, kể cả trong mục **Code liên quan**. Nút hiển thị tổng số dòng. **Sao chép** lấy toàn bộ đoạn đang mở. Bấm **Thu gọn** để quay về bản xem nhanh. Nếu mã nguồn đã đổi, chứa nội dung riêng tư hoặc thiếu phạm vi chính xác, sơ đồ giữ lại bằng chứng ngắn đã có.
- Khi bạn thu phóng, sơ đồ giữ bước đang chọn trong tầm nhìn. Nếu thẻ lớn hơn khung, Inspector căn giữa thẻ. Khi bạn đổi kích thước cửa sổ, khung mã chính bám theo dòng đang đọc. Trên cửa sổ thấp, Inspector thu gọn chiều cao của hai khung và cuộn phần nội dung để lộ dòng mã.
- Khi đổi ngôn ngữ giao diện, Inspector tìm lại phạm vi, thao tác và bước đang xem, đồng thời giữ mức thu phóng nếu vẫn xác định được thao tác. Nếu bạn lưu file trong lúc đang xem, Inspector ẩn mã cũ trong khi phân tích lại. Bước chỉ tự mở lại khi khớp duy nhất với bằng chứng mới. Nếu vị trí, điều kiện hoặc API đã thay đổi, hãy chọn lại bước trên sơ đồ mới.
- Ở mức 100%, sơ đồ tự căn theo chiều rộng khung của nó. Cuộn dọc để xem luồng dài. Mở **Cách đọc sơ đồ** để xem nguồn phân tích và thông tin bộ nhớ đệm nếu có. Dùng **−** và **+** để thu phóng, bấm phần trăm để trở về 100%, kéo nền hoặc cuộn để di chuyển. Nút **⛶** phóng to hoặc khôi phục cửa sổ.
- Mở **Giải thích nghiệp vụ (AI)** để đọc mục đích, điều kiện thao tác, kết quả và ngoại lệ có bằng chứng cho phần tử đã chọn. Sơ đồ dùng dữ liệu phân tích tĩnh và vẫn hoạt động khi AI đang chạy, bị tắt hoặc gặp lỗi.

Ví dụ trên playground, chọn **保存** trong Inspector Lab, mở **Nghiệp vụ** và chọn bước gọi API để xem mã. Chuyển phạm vi sang **InspectorLab** để xem thêm các thao tác bên cạnh.

Trong example React chạy bằng bản workspace, Alt+Click **カートに追加** ở danh sách sản phẩm. Mở **Nghiệp vụ** và chọn bước `cartReducer · case 'add'`. Bản xem nhanh chỉ hiện nhánh thêm sản phẩm. Bấm **Xem toàn bộ mã** để đọc cả hàm `cartReducer`, rồi **Thu gọn** để trở lại nhánh đã chọn.

Khi bật AI, phần giải thích và câu hỏi tiếp theo cho một vùng JSX có thể gửi thêm tối đa 12 bằng chứng về sự kiện, điều kiện khóa và liên kết trong vùng đã chọn, cùng file và component, trong giới hạn 24 bằng chứng. Các bước xem sơ đồ, chuyển phạm vi và mở mã diễn ra cục bộ. Xem [quyền gửi dữ liệu](claude-code.md).

### Đọc bằng chứng của một request

Từ beta.12, chọn bước **gọi API** trên sơ đồ. Nhãn cạnh tên file cho biết method và địa chỉ chắc chắn tới đâu. Phần đầu khung mã ghi trạng thái cache và giờ đọc mã nguồn.

| Nhãn          | Ý nghĩa                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| Đã xác minh   | Method và địa chỉ có đủ trong mã nguồn đã đọc                                                           |
| Suy luận      | Địa chỉ dựa trên một giả định, ví dụ phần đầu lấy từ biến môi trường hoặc giá trị do nơi gọi truyền vào |
| Chưa xác định | Địa chỉ chỉ có khi chạy, hoặc có đoạn mã đổi nó trước khi gửi                                           |

Bên dưới là đường gọi từ nút tới request, rồi tới lý do của từng giả định kèm vị trí. Bấm một vị trí để mở trong trình soạn thảo. Tab **Mã nguồn** liệt kê cùng các vị trí này để đọc ngay trong Inspector. Khi một thao tác gửi nhiều request mà không chờ nhau, thẻ ghi **Bắt đầu cùng lúc với N request khác**.

Ví dụ, nút duyệt gọi `orders.post('/orders/A-1/approve')` nhưng interceptor thêm `/v2` vào đầu đường dẫn. Inspector giữ địa chỉ viết trong lời gọi, ghi **Chưa xác định** và dẫn tới interceptor. Biến môi trường chỉ hiện tên, không hiện giá trị.

Các nhãn này nói về mã nguồn. Chúng không cho biết request đã gửi, máy chủ đã trả lời gì hay dữ liệu đã được lưu. Xem [ADR 0097](adr/0097-request-trace-evidence.md).

## Mã nguồn

Alt + Click một phần tử rồi chọn **Mã nguồn**. Trong bố cục IDE, khung đọc hiện cả component chứa phần tử và tô sáng phần tử đang chọn. Trong lúc chờ, khung hiện thẻ mở JSX. Nếu component có vùng riêng tư, giá trị nhập viết sẵn hoặc quá dài, khung hiện phần bao quanh lớn nhất được phép và ghi rõ lý do. Xem [ADR 0076](adr/0076-component-listing.md). Mở tiêu đề khung để xem đường dẫn và tọa độ đầy đủ.

1. Chọn một dòng trong **Vị trí liên quan** để xem điều kiện, hàm xử lý hoặc lời gọi API. Ví dụ, trên nút duyệt đơn của playground Next.js, chọn điều kiện về vai trò để xem biểu thức `canApprove` trong `page.tsx`. Vị trí trong cùng component được cuộn tới và tô sáng ngay trong khung. Vị trí ở file khác mở đoạn mã riêng. Chọn dòng **Phần tử** để về phần tử ban đầu. Các nhánh mô tả khả năng theo mã nguồn, không xác nhận nhánh nào đã chạy.
2. Bật **Ngắt dòng**, sao chép mã gốc hoặc chọn **Tập trung đọc** để ẩn danh sách. **Trở lại danh sách** đưa focus về mục đã chọn. Khi bảng rộng từ 760 px, kéo thanh chia hoặc chọn thanh bằng Tab rồi dùng ← và → để đổi độ rộng.
3. Với đoạn bị cắt, chọn **Xem cả khối** để đọc phần còn lại của khối đã kiểm tra. Nếu chưa có đoạn chứa đúng vị trí, Inspector giữ tọa độ. Dùng nút mở editor khi được phép. Có thể mở **Bằng chứng tại vị trí này** để xem thêm thông tin về mục đang chọn.
4. Dòng **Nội dung** chỉ tới biểu thức tạo ra nội dung hiển thị. Dòng **Chưa xác định** đánh dấu chỗ phân tích tĩnh chưa trả lời được, ví dụ `{...rest}`. Chọn dòng này để xem lý do ngay dưới khung mã. Khi có hơn bốn dòng như vậy, Inspector gom chúng thành một nhóm đóng sẵn.
5. Mở **Chẩn đoán** ở cuối tab khi cần báo lỗi phân tích. Mục này gồm trạng thái phân tích, bộ nhớ đệm, thông tin DOM và danh sách phát hiện thô, mỗi phát hiện một dòng. Có thể lọc theo độ tin cậy và chọn liên kết file để đọc đoạn đó trong khung mã. Phân tích từng file có thể dừng ở prop trong khi **Vị trí liên quan** theo được nơi truyền prop.

Tab này có một nút mở editor và một nút sửa cho vị trí đang chọn. Nhãn nút sửa ghi rõ đích, ví dụ **Sửa với AI · JSX** hoặc **Sửa với AI · Button.tsx:24**. Nếu vị trí đang chọn không có đích sửa riêng, nút sửa phần tử. Form sửa được thu gọn cho đến khi bạn bấm nút hoặc vào từ Quick Edit. Đọc mã không đổi đích hoặc bản nháp Quick Edit. Thao tác đọc không tự gọi AI, chạy hàm ứng dụng hay mở editor. Trong giao diện classic, phần giải thích AI và thông tin AST vẫn nằm ở hai mục riêng bên trong **Bằng chứng và chi tiết mã nguồn**.

### Đi tới khai báo và quay lại

- **Đi theo mã** bằng cách bấm tên có gạch chân dạng chấm hoặc dùng Tab và Enter. Nút **Danh sách khai báo** liệt kê các đích trong đoạn. Với nút duyệt đơn, chọn `onApprove` để đến `onApprove={approve}`, sau đó chọn `approve`, `execute` và `saveOrder` để xem lời gọi API trong `orders.ts`.
- **Chọn nơi gọi** khi thấy tên có gạch chân đôi. Inspector liệt kê các ứng viên `INFERRED` để bạn chọn. Đối chiếu file, dòng và cột. Nếu thiếu bằng chứng, Inspector giữ nguyên đoạn hiện tại. Một tên không có liên kết có thể nằm ngoài phạm vi đã phân tích.
- **Quay lại** và **Tiến tới** khôi phục dòng, vị trí cuộn và focus. Hai lời gọi cùng trỏ đến một khai báo vẫn có thể là hai bước riêng. Bấm một tên trên thanh lịch sử để về thẳng vị trí đó. Đi theo hướng mới sau khi quay lại sẽ bỏ các bước phía trước. Inspector giữ tối đa 30 vị trí trong phiên và xóa lịch sử khi thay phần tử hoặc nguồn hết hiệu lực.
- **Tìm trong đoạn mã** bằng kính lúp hoặc Ctrl + F (macOS dùng ⌘ + F) khi focus trong khung đọc. Tìm chuỗi chính xác, phân biệt hoa thường. Enter tới kết quả sau, Shift + Enter về kết quả trước, Escape đóng tìm kiếm. Với đoạn bị cắt, mở **Xem cả khối** nếu có để tìm rộng hơn. Kết quả bằng 0 chỉ áp dụng cho phần đang hiển thị.

Khi mở trang dev ngay sau khi lưu file, DevAnalyst có thể chờ tối đa 300 ms để Vite hoặc Next.js cập nhật mã phía trình duyệt. Trang đang mở vẫn dùng HMR bình thường. Xem [phạm vi đồng bộ](adr/0075-navigation-after-save.md).

Nếu vừa lưu file và Inspector báo mã đã thay đổi hoặc `SOURCE_MAPPING_UNAVAILABLE`, hãy đợi trang cập nhật rồi chọn lại phần tử. Mở lại tab Mã nguồn trên cùng lượt kiểm tra vẫn dùng lựa chọn cũ. Nếu vẫn thiếu bằng chứng, tải lại trang dev và kiểm tra lại.

### Khi phân tích chậm hoặc mất kết nối

Từ beta.12, nếu sau 6 giây chưa có kết quả, panel báo đang phân tích lâu hơn thường lệ. Kết quả tự hiện khi xong, bạn không cần chọn lại phần tử. Server chờ tối đa 30 giây.

Nếu phân tích lỗi, bấm **Phân tích lại**. Inspector hỏi lại cho đúng phần tử đang chọn, theo mã nguồn và trang hiện tại. Khi mất kết nối, Inspector tự kết nối lại và nạp lại phần tử. Hết lượt thử thì bấm **Kết nối lại**. Các thao tác cần duyệt như ghi file, chạy test, hoàn tác và gửi câu hỏi cho AI không tự chạy lại. Xem [ADR 0095](adr/0095-slow-analysis-recovery.md).

### Xem toàn file

Chỉ bật [`source.fullFile`](configuration.md#full-file-preview) trên trang phát triển đáng tin cậy. Mọi script trên trang có thể quan sát mã gốc, kể cả comment. Quyền này mặc định tắt và độc lập với AI và Quick Edit.

Chọn **Xem toàn file** ở đoạn JSX, bước cùng file hoặc khai báo đã xác minh. Inspector giữ dòng đang chọn và chuyển phạm vi tìm kiếm sang file đang mở. Chọn **Về đoạn mã** để quay lại. Đổi tab hoặc vị trí sẽ đóng bản toàn file. Lịch sử chỉ đưa về đoạn đã xem.

Trong bản toàn file, các tên đã xác minh ở đoạn gốc vẫn bấm được khi vị trí khớp. Với file trên 65.536 ký tự hoặc hơn 2.000 dòng, khung dùng văn bản đơn sắc. Nếu vượt 2.000 dòng, khung đánh số từng dòng quanh vị trí chọn (tối đa 300 dòng mỗi phía) và đánh số theo nhóm ở xa hơn. Tìm kiếm vẫn xét toàn bộ nội dung.

Chỉ hỗ trợ file JSX/TSX đã ánh xạ phía trình duyệt, tối đa 256 KiB. Nếu file có vùng riêng tư, có dấu hiệu chứa bí mật, thuộc phía máy chủ hoặc không thể kiểm tra trọn vẹn, Inspector từ chối và giữ đoạn còn hiệu lực. Dùng **Mở trong editor** khi cần xem thêm.

## Kiểm thử

Nếu Alt+Click trúng chữ hoặc biểu tượng trong một nút, chọn **Xem nút** để kiểm tra nút bao ngoài. Với nút gửi, chọn **Xem biểu mẫu** để tìm `onSubmit`. Inspector giữ tab hiện tại và chỉ hiện lối tắt khi xác minh được JSX của phần tử đích. Việc chuyển lựa chọn không bấm nút hay gửi biểu mẫu. Với `Button` import trực tiếp từ Ant Design và chuyển tiếp ref tới nút HTML, **Xem nút** dẫn đến JSX dùng `Button`. Nếu ứng dụng dùng chung một component bọc ngoài, nhiều nút có thể trỏ đến cùng một dòng. Cần xem thêm nơi truyền callback để phân biệt hành động. Nút dạng liên kết hoặc ref không trỏ tới nút HTML có thể thiếu ánh xạ.

Khi bấm vào bên trong `Select` của Ant Design, chọn **Xem ô chọn** để đến JSX của ô đó. Từ beta.13, cách này cũng dùng được với ô có tìm kiếm. Nội dung bạn gõ vào ô vẫn được ẩn. Tab Unit Test liệt kê cả các hàm được truyền qua props từ component cha.

Trong giao diện IDE, **Alt+Click** một phần tử có mã nguồn client rồi mở **Unit Test**. Tab liệt kê các hàm và component liên quan tới phần tử, kèm trạng thái như **Chưa có test** hoặc **Đã có test**. Chọn một mục để mở màn hình riêng của nó. Bấm **‹ Danh sách** để quay lại.

> Phần này mô tả giao diện từ beta.13. Trong beta.12, tab tên là **Kiểm thử** và mỗi hàm cần nhiều nút hơn: **Xác nhận bộ ca**, **Tạo test không dùng AI**, **Ghi file / Chạy Vitest**, **Ghi file mới** rồi **Chạy Vitest**.

### Test một hàm

Ví dụ dưới đây dùng số tiền trong thẻ doanh thu của [playground React](playgrounds.md#react-playground). Muốn ghi và chạy ngay trong Inspector, bật [các quyền tương ứng](configuration.md#save-and-run-from-inspector) trước.

1. Chọn `activeRevenue`. Mỗi dòng là một ca, gồm dữ liệu đưa vào và ô **Phải trả về**.
2. Đối chiếu từng kết quả với yêu cầu rồi sửa ô nào chưa đúng. Kết quả điền sẵn được suy ra từ code hiện tại, nên code sai thì gợi ý cũng sai theo. Giả sử PM chỉ tính đơn đã giao, đổi R3 từ `250` thành `50`. Inspector nhắc code đang cho `250` và giữ giá trị của bạn.
3. Bấm **Tạo test**. Kiểm tra đường dẫn và mã trong hộp duyệt rồi bấm **Ghi file và chạy**. Một lần duyệt gồm cả ghi lẫn chạy.
4. Hộp duyệt tự đóng khi có kết quả. Mỗi ca hiện **✓ Đạt** hoặc báo sai ngay trên dòng của nó.
5. Sửa ca rồi bấm **Chạy test** để cập nhật file và chạy lại. Nếu chưa sửa gì, nút tên là **Chạy lại**.

Các ca chưa điền kết quả được bỏ qua, và Inspector báo có bao nhiêu ca như vậy. Nếu nút bị mờ, dòng chữ bên cạnh nêu ca cần sửa. Kết quả là chữ không cần dấu ngoặc kép, ví dụ `￥50`. Để kiểm tra chuỗi rỗng, nhập `""`.

Bấm **Chi tiết** cạnh một ca để xem điều kiện trong code, sửa đầu vào dạng JSON, ghi chú, bỏ qua hoặc xóa ca. `[[]]` nghĩa là truyền vào một danh sách rỗng. Sửa đầu vào sẽ xóa kết quả của ca đó. Chỉ dùng dữ liệu giả. Bấm **+ Thêm ca** nếu còn thiếu tình huống, tối đa 12 ca mỗi hàm.

Mục **Tùy chọn** có các phần ít dùng hơn:

| Mục                                  | Dùng khi                                                                                       |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| **Trình chạy**                       | Dự án dùng Jest. Inspector tạo file `.jest.test.ts` riêng.                                     |
| **Nhờ AI đặt tên ca**                | Muốn tên test dễ đọc hơn. Mặc định tắt, xem [cách dùng](#đặt-tên-ca-bằng-ai).                  |
| **Nhập đặc tả nghiệp vụ**            | Đã có quy tắc và ví dụ được duyệt, xem [định dạng](#nhập-đặc-tả-nghiệp-vụ).                    |
| **Tự nhập kết quả, không xem gợi ý** | Muốn điền theo yêu cầu mà không bị gợi ý từ code ảnh hưởng. Các ô suy ra từ code bị xóa.       |
| **Điều kiện trong source**           | Muốn xem phép lọc, phép tính nằm ở dòng nào.                                                   |
| **Nguồn và test liên quan**          | Cần xem khai báo, đường dẫn từ JSX tới hàm và các file test cạnh module.                       |
| **So đáp án với source**             | Muốn biết [điều kiện nào gây lệch](#so-đáp-án-với-source). Khi có ca sai, nút nằm dưới các ca. |

Khi chuyển sang hàm khác hoặc tab khác, các ca và kết quả vẫn được giữ. Bạn cũng có thể lưu file khác trong lúc nhập ca hoặc chờ test chạy. Các ca nằm trong bộ nhớ trình duyệt và mất khi đóng Inspector, khi chọn phần tử khác hoặc khi mã nguồn của hàm thay đổi.

Đọc ghi chú cạnh tên hàm nếu có. Import file có thể chạy thêm mã khởi tạo, hoặc kết quả có thể đổi theo múi giờ của máy.

### Khi danh sách không có hàm cần tìm

- Mở **Chưa test được** để xem lý do, ví dụ hàm chỉ dùng nội bộ hoặc cần môi trường chạy hook.
- Mở **Chỉ xem điều kiện** để xem bảng điều kiện của một giá trị trong component, ví dụ `canApprove`, rồi bấm **Sao chép bảng**. Các dòng trong bảng là tình huống đề xuất, chưa chạy.
- Mở **JSX và nơi gọi** để kiểm tra biểu thức đang được phân tích. Nếu có nhiều nơi gọi chưa phân biệt được, chọn lại phần tử cụ thể hơn.

DevAnalyst tìm tối đa bốn file `.test` hoặc `.spec` cùng tên cạnh module. **Đã có test** nghĩa là một file trong số đó có gọi hàm. Inspector chưa xác minh runner có thu thập file đó hay không. Xem [ADR 0079](adr/0079-unit-test-review.md) và [ADR 0098](adr/0098-one-approval-to-save-and-run.md).

### Duyệt ca của component và form

Component và form dùng màn hình duyệt ca riêng.

1. Tích chọn ca cần dùng. Mở **Cách nhập dữ liệu** để xem định dạng. Đối số và kết quả đều là JSON, nên chữ cần dấu ngoặc kép.
2. Bấm **Xác nhận bộ ca**. Nếu nút bị mờ, dòng chữ ngay dưới các nút nêu lý do và mã ca cần sửa. Mỗi thay đổi đều yêu cầu xác nhận lại.
3. Bấm **Tạo test không dùng AI**, kiểm tra mã rồi bấm **Ghi file / Chạy Vitest**. Trong hộp duyệt, **Ghi file và chạy** làm cả hai bước.

### Nhập đặc tả nghiệp vụ

Trong **Tùy chọn** của hàm, mở **Nhập đặc tả nghiệp vụ** để lấy kỳ vọng từ yêu cầu đã thống nhất. Dán nội dung hoặc chọn file `.md`, `.json`, kiểm tra lại rồi bấm **Nhập quy tắc**. Mỗi quy tắc gồm ID, phiên bản, tên hàm, mô tả và ví dụ.

```md
## REV-01 · v1 · activeRevenue

Danh sách rỗng có doanh thu bằng 0.

| input  | expected |
| ------ | -------- |
| `[[]]` | `0`      |
```

Bản JSON tương đương:

```json
{
  "schema": 1,
  "requirements": [
    {
      "id": "REV-01",
      "version": 1,
      "target": "activeRevenue",
      "rule": "Danh sách rỗng có doanh thu bằng 0.",
      "examples": [{ "input": [[]], "expected": 0 }]
    }
  ]
}
```

- `input` là mảng đối số JSON. Nếu nhiều file có hàm trùng tên, ghi `src/orders.ts#activeRevenue`. Trong bảng Markdown, viết `|` thành `\|`.
- Để trống `expected` nếu chưa chốt. Ca đó được bỏ qua cho đến khi bạn điền kết quả. Quy tắc chưa có ví dụ được liệt kê riêng.
- Nếu thiếu trường, trùng ID hoặc hai quy tắc cho kết quả khác nhau với cùng đầu vào, Inspector báo vị trí và không nhập phần nào.
- Khi nhập thành công, các gợi ý suy ra từ source được thay bằng ví dụ trong đặc tả. Ca bạn tự nhập được giữ lại. Mỗi hàm có tối đa 12 ca.
- Tên test sinh ra có ID và phiên bản, ví dụ `[REV-01 v1]`. Nếu sửa đầu vào hoặc kỳ vọng sau khi nhập, ca đó mất liên kết với quy tắc.

Đặc tả được đọc trong trình duyệt. Mô tả quy tắc không gửi tới dev server hay AI. ID quy tắc chỉ được gửi tới dev server trên máy để đặt tên test. Xem [ADR 0088](adr/0088-business-specification-import.md).

### So đáp án với source

Bấm **So đáp án với source** để biết code hiện tại có cho ra đúng đáp án của bạn không. Nút nằm trong **Tùy chọn**. Khi có ca chạy sai, nút chuyển xuống dưới các ca. Tính năng này có từ beta.12, dành cho hàm độc lập có ít nhất một đáp án do bạn nhập hoặc lấy từ đặc tả. Phép so sánh chỉ đọc mã nguồn trên máy. Code dự án không chạy và không có dữ liệu nào gửi tới AI.

Bảng kết quả tách riêng ba cột: đáp án đã duyệt, kết quả suy ra từ source và kết quả chạy test nếu có.

- **Khớp** hoặc **Lệch** cho biết kết quả suy ra có giống đáp án không. Đáp án của bạn luôn được giữ nguyên.
- **Chưa xác định** kèm biểu thức đầu tiên không tính được, thường là định dạng chữ, ngày hoặc lời gọi thư viện. Hãy chạy test để kiểm tra ca này.
- Khi kết quả chạy test khác với suy luận, hãy dựa vào kết quả chạy.

Khi có ca lệch, mục **Nguyên nhân có thể** chỉ ra điều kiện và vị trí trong code:

| Gợi ý                       | Ví dụ                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| Sai đúng mốc                | Quy tắc cho phép từ 100.000.000 nhưng code viết `amount > 100_000_000`. Đổi thành `>=` thì khớp. |
| Điều kiện bị đảo            | Code dùng `<` trong khi mọi ca đều cần kết quả ngược lại.                                        |
| Một số giá trị bị xử lý sai | `order.status !== 'cancelled'` cho đơn `pending` đi qua, trong khi đáp án không tính đơn đó.     |
| Thiếu kiểm tra              | Đáp án thay đổi theo `role` nhưng code không đọc giá trị này.                                    |

Mỗi gợi ý sửa được ít nhất một ca lệch và không làm hỏng ca nào đang khớp. Đây vẫn là suy luận, nên hãy đối chiếu lại quy tắc trước khi sửa code hoặc đáp án.

Mục **Chưa có ca nào đúng mốc** liệt kê các mốc số trong code mà bộ ca chưa chạm tới. Hỏi lại người phụ trách nghiệp vụ xem mốc đó có được tính hay không rồi thêm ví dụ. Xem [ADR 0096](adr/0096-approved-rule-comparison.md).

### Theo dõi API, trạng thái và tạo test Playwright

1. Mở **Theo dõi API và trạng thái · Playwright** rồi bấm **Bắt đầu theo dõi**. Inspector dạng cửa sổ nổi tự tránh phần tử được chọn khi còn chỗ. Nếu bảng vẫn che nút, kéo sang bên hoặc dùng bàn phím. Cửa sổ quan sát kéo dài 60 giây và giữ tối đa 20 sự kiện. Bấm **Dừng theo dõi** để dừng sớm.
2. Đối chiếu thời lượng, mã HTTP nếu có và đường dẫn trùng với mã nguồn. Chỉ hiện fetch hoặc XHR cùng origin. Nhiều thao tác có thể dùng chung đường dẫn. Danh sách trạng thái gồm `disabled`, `hidden`, `aria-disabled`, `aria-expanded`, `aria-pressed` và `aria-busy`. Không đọc React state nội bộ, nội dung request hay giá trị nhập.
3. Bấm **Tạo test Playwright** rồi **Sao chép Playwright**. Lưu thành file `.spec.ts` trong thư mục test Playwright, đặt `TEST_URL` trỏ đến màn hình cần thử và chạy bằng Playwright của dự án. Bổ sung bước chuẩn bị nếu trạng thái phụ thuộc dữ liệu hoặc đăng nhập. Bước cuối kiểm tra selector khớp đúng một phần tử, khả năng hiển thị và các cờ hỗ trợ. Kiểm tra lại selector khi bố cục đổi.

Để ghép nhiều bước, chọn phần tử đầu tiên, mở **Theo dõi API và trạng thái · Playwright** rồi nhập `data-testid` tĩnh nếu có. Chỉ dùng mã kiểm thử công khai, không nhập ID người dùng. Inspector kiểm tra mã khớp duy nhất với phần tử đã chọn. Để trống nếu muốn dùng đường dẫn theo cấu trúc DOM.

Bấm **Thêm bước bấm** hoặc **Thêm bước kiểm tra hiển thị**. Tự thao tác trên ứng dụng, chọn phần tử tiếp theo rồi lặp lại. Tại trạng thái cuối, bấm **Tạo test Playwright**. Đặt `TEST_URL` trỏ tới màn hình ban đầu. Chỉ chạy với dữ liệu thử vì script sẽ bấm nút thật. Danh sách giữ tối đa 40 bước trong bộ nhớ. Danh sách tự xóa khi tải lại trang hoặc sau 5 phút kể từ lần thêm hay nhập gần nhất.

- Nếu có API tĩnh, chọn **Kiểm tra API sau khi bấm**, nhập mã HTTP mong đợi rồi bấm **Thêm bước bấm**. Khi chạy, Playwright chờ phản hồi cùng origin, phương thức và đường dẫn. Một request khác trùng điều kiện cũng có thể khớp.
- Trước khi chuyển trang, mở **Tiếp tục sau khi chuyển trang**, bấm **Xuất các bước** rồi sao chép JSON đã chọn. Tại trang tiếp theo, chọn một phần tử, mở lại mục này, dán JSON và bấm **Nhập các bước** khi danh sách trống. Kiểm tra từng bước trước khi chạy. Bản sao bên ngoài trình duyệt không tự hết hạn.
- Với trang cần đăng nhập, dùng phiên thử do dự án Playwright thiết lập. Không dán cookie hay thông tin đăng nhập vào Inspector. Chỉ dùng JSON tin cậy.

### Tạo bản nháp Vitest

Bộ sinh chạy trên máy, không cần AI hay đăng nhập. Nếu chưa bật quyền ghi, nút **Tạo test** vẫn cho xem mã để bạn bấm **Sao chép mã** và tự lưu. DevAnalyst kiểm tra cú pháp và import của hàm, chưa kiểm tra đủ kiểu.

- Với kết quả object hoặc mảng, nhập JSON đúng cấu trúc từng trường. Với hàm async đơn giản khai báo `Promise<T>`, test dùng `await`.
- Bấm ID ca để đến assertion tương ứng trong mã.
- Với component đủ điều kiện, mở **Môi trường Vitest cục bộ** trước khi tạo. Có thể chọn Redux Toolkit và React Redux với store rỗng, TanStack Query tắt retry hoặc MemoryRouter tại `/`. Bật **Mock fetch** hoặc **Mock Axios** rồi chọn **Phản hồi API giả**. Có thể thử 200 với JSON rỗng hoặc danh sách mẫu, 401, 422, 500 và mất mạng. Mọi request dùng cùng lựa chọn, trừ khi chọn **Theo từng endpoint…** ([hướng dẫn](#mock-api-theo-từng-endpoint)). Với lỗi HTTP, fetch trả phản hồi có mã lỗi, Axios từ chối promise. Kiểm tra các phụ thuộc khác trước khi chạy. Các tùy chọn này chỉ áp dụng khi tạo trên máy.

#### Component Test với form và trường nhập

Chọn nút gửi trong form hoặc chọn phần chữ của nhãn bao quanh checkbox hay ô nhập văn bản. Component cần có tên và được export trực tiếp bằng hàm hoặc `const` với hàm mũi tên. Form có một nút gửi, nhãn có một input. Truyền trực tiếp `disabled` và `onSubmit` hoặc `onChange` từ props. Các ca mặc định kiểm tra cả hai trạng thái của `disabled`. Kỳ vọng `true` là callback chạy đúng một lần. Ô văn bản dùng chuỗi mẫu trong jsdom. Form thử chặn gửi thật.

#### Component Test cho form gọi callback

Dùng cho modal hoặc form viết bằng React Hook Form, có `Controller` và gửi dữ liệu qua một callback từ props.

1. Mở form trong ứng dụng, **Alt+Click** vào nhãn hoặc một phần tử nằm cạnh ô nhập, rồi mở tab **Unit Test**. Tìm thẻ có tên của form. Nếu thẻ báo phần tử còn được dùng ở nơi khác, chỉ chọn khi đó là form đang mở.
2. Bấm tên form để xem các ca gợi ý. Đầu vào gồm giá trị nhập vào từng ô và props của component. Với ô chọn, ghi đúng chữ hiển thị của lựa chọn. Ngày ghi dạng `2026-01-20`.
3. Kiểm tra kỳ vọng. `submitted` là danh sách đối số gửi vào callback, hoặc `false` nếu form phải chặn. `errors` là các thông báo hiện trên màn hình. `"(any)"` nhận mọi giá trị.
4. **Đối chiếu kỳ vọng với yêu cầu trước khi xác nhận.** Các ca được suy ra từ source hiện tại, nên source sai thì kỳ vọng cũng sai theo.
5. Bấm **Xác nhận bộ ca**, **Tạo test không dùng AI**, rồi ghi và chạy như các bản nháp khác.

Test dùng store Redux, React Query và router của dự án khi component cần. Mọi request fetch và XMLHttpRequest bị chặn. Khi form gần đúng mẫu nhưng chưa tạo được test, bảng ca nêu lý do. Xem [ADR 0094](adr/0094-callback-form-tests.md) để biết các ô nhập được hỗ trợ và giới hạn.

#### Mock API theo từng endpoint

Dùng khi các request cần phản hồi khác nhau, ví dụ GET danh sách trả 200, POST lần đầu trả 422 và lần sau trả 201.

1. Trong **Môi trường Vitest cục bộ**, bật **Mock fetch** hoặc **Mock Axios**. Ở **Phản hồi API giả**, chọn **Theo từng endpoint…**. Inspector điền sẵn request đã tìm thấy trong mã nguồn của phần tử, nếu có.
2. Nhập phương thức và đường dẫn. `:id` khớp một đoạn bất kỳ. Tham số như `?status=open` phải có trong request. Để phân biệt theo nội dung gửi đi, nhập các trường bắt buộc ở **Body phải có**.
3. Chọn phản hồi, nội dung JSON và độ trễ. Bấm **+ Phản hồi tiếp theo** để trả lời khác ở lần gọi sau. Phản hồi cuối được lặp lại. **Timeout** trả lỗi hết hạn ngay, không chờ thật.
4. Nhập số lượt gọi mong đợi khi nút bật và khi nút tắt.
5. Để thử gửi lại, tăng **Số lần thao tác**. **Số lần callback chạy** là số lần callback từ props được gọi trong ca có kỳ vọng `true`. Khi bật TanStack Query, có thể đặt **Số lần query thử lại**.
6. Bấm **Tạo test không dùng AI**. Nút bị khóa cho đến khi bảng hợp lệ.

Endpoint khớp đầu tiên trong danh sách sẽ trả lời, nên đặt endpoint cụ thể hơn lên trước. Request ngoài danh sách bị chặn và làm test thất bại. Inspector chỉ báo ca nào trượt. Chạy file đã lưu trong terminal để xem request bị lệch. Chỉ dùng dữ liệu giả. Xem [ADR 0092](adr/0092-endpoint-response-tables.md).

#### Đặt tên ca bằng AI

AI chỉ đặt tên nhóm và từng ca. Kết quả mong đợi luôn lấy từ ca bạn đã duyệt.

1. Bật [quyền sinh test](configuration.md#vitest-drafts) và cấp quyền cho file chứa hàm.
2. Với hàm, tích **Nhờ AI đặt tên ca** trong **Tùy chọn** rồi bấm **Tạo test**. Với nút, xác nhận hai ca rồi bấm **Sinh Component Test với AI**.
3. Kiểm tra dữ liệu sẽ gửi, gồm khai báo hàm, ID, đối số, kết quả dự kiến, provider và model. Ghi chú của bạn không được gửi.
4. Bấm **Gửi AI và tạo test**. Với component, nút tên là **Gửi AI và tạo bản nháp Vitest**. Phiên xem trước dùng một lần trong hai phút. **Hủy** dừng chờ kết quả, còn dữ liệu đã gửi tới provider thì không thể thu hồi.

Nếu không kết nối được, tab vẫn giữ các ca. Bấm **Thử lại** để gửi lại dữ liệu đã duyệt hoặc **Xem lại dữ liệu** để kiểm tra trước khi gửi. Nếu dữ liệu, file đích, provider hoặc model thay đổi, bạn cần duyệt lại.

### Ghi file và chạy Vitest

Hộp duyệt hiện đường dẫn, mã sẽ ghi và một nút. Tên nút cho biết việc sẽ làm:

| Nút                       | Khi nào                                                                          |
| ------------------------- | -------------------------------------------------------------------------------- |
| **Ghi file và chạy**      | Chưa có file test. Inspector tạo file mới cạnh module.                           |
| **Thêm vào file và chạy** | File đã có, và có ca mới.                                                        |
| **Cập nhật file và chạy** | Kết quả mong đợi của ca đã ghi trước đó thay đổi. Hộp duyệt hiện dòng cũ và mới. |
| **Chạy Vitest**           | File đã có đủ các ca. Không ghi thêm gì.                                         |

Nếu chưa bật `source.runTests`, nút chỉ ghi file. Hộp duyệt hết hạn sau 5 phút, khi đó hãy tạo lại. Hộp chưa bấm duyệt cũng tự đóng nếu có file nguồn vừa được lưu, vì nội dung có thể đã cũ. Khi đó, tab Unit Test ghi lý do và nút cần bấm để duyệt lại. Bấm **Đóng** để giữ nguyên dự án.

**Chỉ chạy trong dự án tin cậy**, vì mã dự án chạy với quyền của bạn trên máy. Inspector chạy riêng file đã duyệt trong môi trường Node, tối đa 30 giây. Component Test có thêm 10 giây cho mỗi ca. Dưới các ca có thể kèm độ phủ của file nguồn trong lượt chạy.

Khi có ca sai, bấm **Hỏi AI vì sao sai**. Với component, nút tên là **Xem câu hỏi phân tích lỗi với AI**. Inspector chỉ soạn sẵn câu hỏi trong Chat để bạn kiểm tra và tự gửi. Muốn gửi thì cần bật AI. Từ beta.13, khi gửi, Inspector kèm mã nguồn của hàm được test cùng các hàm phụ và hằng số mà nó dùng, trong phạm vi `ai.permittedPaths`. Dòng dưới ô nhập ghi tên hàm được gửi. Xóa hết câu hỏi để bỏ phần kèm này. Kết quả chạy thực tế, lỗi và log không được gửi. Dữ liệu giả dài có thể bị lược bớt. Kết quả mong đợi của bạn được giữ nguyên.

### Đọc khoảng trống theo quy tắc và nhánh

Sau khi nhập đặc tả, mở **Ví dụ theo quy tắc** dưới các ca. Tỷ lệ đếm số ví dụ đã chạy trên tổng số ví dụ của hàm. Mỗi dòng hiển thị ID, phiên bản và mã ca. Hai ví dụ cùng đầu vào và đáp án có thể trỏ tới một assertion. Ví dụ `M4 → M3` dùng kết quả của M3. Mỗi quy tắc thiếu ít nhất một kết quả chỉ được tính một lần trong **Quy tắc còn thiếu**. Quy tắc chưa có ví dụ cũng được tính ở đây.

Ví dụ đã bỏ qua, thiếu đáp án, bị sửa hoặc xóa vẫn hiện trong danh sách. Ca trùng bị bỏ qua khi ghép chưa có kết quả gắn với quy tắc. Nhập lại đặc tả sau khi sửa để thiết lập lại liên kết. Khi lần nhập bị từ chối vì vượt 12 ca, bộ đã nhập trước đó vẫn có hiệu lực.

Mở **Nhánh chưa chạy trong file** để xem các vị trí V8 ghi nhận có số lượt chạy bằng 0. Bấm vị trí để mở editor khi được cấu hình. Danh sách có tối đa 32 liên kết và ghi số vị trí còn thiếu hoặc vượt giới hạn. `UNKNOWN` kèm lý do khi thiếu dữ liệu. Kết quả thuộc toàn bộ file nguồn trong lượt chạy, gồm cả các test cũ khi ghép. Một nhánh có thể đã chạy mà thiếu assertion cho quy tắc cần kiểm tra. Xem [ADR 0093](adr/0093-rule-and-branch-gaps.md).

### Kiểm tra khả năng bắt lỗi

Test đạt chưa cho biết nó có phát hiện được lỗi hay không. Khi mọi ca đều đạt, bấm **Chạy lại** để mở hộp duyệt rồi chọn **Kiểm tra khả năng bắt lỗi**. Nút này dành cho hàm đồng bộ độc lập. Inspector lần lượt thử tối đa 12 thay đổi nhỏ như đảo `!==` thành `===`, đổi `>=` thành `>` hoặc bỏ một điều kiện, rồi chạy lại file test với từng thay đổi.

- **Bắt được** kèm ID các ca đã phát hiện lỗi.
- **Lọt** nghĩa là mọi ca vẫn đạt dù mã đã bị đổi. Thêm một ca phân biệt được hai cách tính, ví dụ giá trị đúng tại mốc biên. Một số thay đổi có thể không làm đổi kết quả của hàm nên cần tự đánh giá.
- **Quá hạn**, **Không chạy được** và **Chưa chạy** được đếm riêng, không tính là bắt được lỗi.

Mỗi thay đổi chỉ nằm trong bộ nhớ của tiến trình Vitest tạm. File nguồn giữ nguyên. Lần kiểm tra kéo dài tối đa 60 giây, dùng quyền `source.runTests` và cần duyệt riêng. Mã đã đổi vẫn chạy với quyền của bạn trên máy, nên chỉ dùng với dự án tin cậy. Jest, component và hàm async chưa được hỗ trợ. Xem [ADR 0089](adr/0089-fault-detection-checks.md).

### Ghép vào file Vitest đã có

Bật `source.mergeTests` rồi khởi động lại dev server. Quyền này cũng cần khi bạn sửa ca của một file vừa tạo. Jest và Component Test chưa hỗ trợ ghép, nên Inspector dừng lại nếu file đã có nội dung khác.

Inspector ưu tiên file `.test.ts` cạnh module. Nếu chỉ có một file Vitest cạnh module với đuôi `.spec.ts`, `.test.tsx` hoặc `.spec.tsx`, Inspector dùng file đó. Hộp duyệt chỉ hiện phần thay đổi.

- **Ca mới** được thêm vào cuối file.
- **Ca do DevAnalyst tạo trước đây** được cập nhật tại chỗ khi bạn đổi kết quả mong đợi. Inspector nhận ra ca đó theo đầu vào. Vì vậy, nếu bạn sửa đầu vào, ca được thêm mới và ca cũ vẫn còn trong file.
- **Test bạn tự viết** không bao giờ bị sửa. Nếu test đó có cùng đầu vào nhưng khác kết quả, Inspector dừng lại và nêu mã ca để bạn kiểm tra.
- **Ca đã có sẵn** được bỏ qua, và kết quả vẫn hiện trên đúng dòng khi tên nhóm và tên test là chuỗi cố định, không trùng nhau.

Inspector không xóa test nào. Muốn bỏ một ca đã ghi, hãy xóa nó trong file.

Inspector so các ca gọi trực tiếp cùng hàm với dữ liệu cố định và một assertion. Với số, chuỗi, boolean và `null`, các matcher `toBe`, `toEqual`, `toStrictEqual` và `toBeOneOf([giáTrị])` với đúng một giá trị được coi là như nhau. `toBeNull()` tương đương `toBe(null)`. `toBeUndefined()` và `toBeNaN()` luôn mâu thuẫn với các giá trị có thể duyệt.

Các phép kiểm tra lỏng hơn như `toBeFalsy()`, so sánh gần đúng hoặc phủ định không được coi là trùng. Ca mới vẫn được thêm, và hộp duyệt liệt kê ID để bạn xem lại. Hãy tự đối chiếu các test dùng fixture, vòng lặp hoặc nhiều assertion.

Vitest luôn chạy cả file. Kết quả ghi riêng số test khác trong file đang lỗi, nên việc ghép có thể làm lộ lỗi có từ trước. Nếu file đổi trong lúc duyệt, bạn cần tạo lại.

## Sửa cục bộ

Bật [`source.editLiterals`](configuration.md#local-literal-edits) và khởi động lại dev server. Quyền này mặc định tắt. Khi tắt AI, chọn **Sửa cục bộ**. Nếu đã bật cả hai quyền, mở **Sửa với AI**, chọn vùng tĩnh rồi chọn **Sửa cục bộ** ở **Cách sửa**.

Chọn chữ JSX hoặc thuộc tính có sẵn như `title`, `placeholder`, `aria-label`, `alt`, `className` hay prop hiển thị xác định được. Nhập giá trị mới trên một dòng, tối đa 500 ký tự. Chọn **Duyệt diff cục bộ**, kiểm tra file rồi áp dụng hoặc từ chối. Có thể hoàn tác từ thông báo sau khi ghi. Giá trị này không được gửi tới model. Với biểu thức động, mục trong vòng lặp hoặc vùng không rõ ràng, hãy chọn phần tử khác.

## Sửa với AI

**Quick Edit.** Nhập yêu cầu, chẳng hạn “Đổi chữ 保存 thành 登録”. Chọn **Dùng gợi ý** nếu vùng đề xuất khớp ý định. Nếu sửa điều kiện hoặc xử lý click, kiểm tra thêm các tham khảo trong **Xem ngữ cảnh**. Khi vào thẳng từ popup gọn, mở phần này để đổi model và effort. Bỏ chọn các đoạn không cần thiết rồi mở **Dữ liệu gửi AI** để xem JSON của yêu cầu đầu tiên. Lệnh hệ thống và schema do provider cung cấp riêng. Các vị trí gọi trong cảnh báo ảnh hưởng chỉ là bằng chứng tĩnh tìm được trong phạm vi cha.

Với thuộc tính chuỗi tĩnh, chọn **Structured Edit**. Có thể đánh dấu thêm tối đa ba thuộc tính đủ điều kiện trên tối đa hai file, ví dụ thuộc tính của nút chung và prop tại nơi gọi. Kiểm tra tên file của từng vùng. Khi sửa hai file, Inspector kiểm tra cú pháp và phiên bản, bỏ qua chẩn đoán kiểu. Nếu ghi file thứ hai thất bại, Inspector cố khôi phục file đầu khi nội dung vẫn khớp. Kiểm tra cả hai file nếu thấy cảnh báo khôi phục chưa xong. Xem từng vùng trong diff. **Áp dụng** ghi cả nhóm và **Hoàn tác** khôi phục cả nhóm. Chỉ cần một vùng chồng lấn, sai ID hoặc sai phiên bản là cả đề xuất bị từ chối. Sửa cục bộ và Structured Edit chỉ duyệt một lần. Muốn chỉnh tiếp, tạo đề xuất mới.

**Kiểm tra TypeScript.** Mở dòng **TypeScript** trong hộp duyệt để xem số lỗi mới, lỗi đã hết và thay đổi symbol. Kết quả chỉ bao phủ file đang sửa với các import đã tải, thiếu thư viện chuẩn và kiểu từ package. Hãy kiểm tra thêm bằng lệnh của dự án. Nếu phát hiện lỗi mới hoặc chưa kiểm tra đầy đủ, bạn vẫn có thể duyệt thủ công.

Khi có ô **Yêu cầu chỉnh sửa thêm**, bạn có thể chọn tối đa bốn lỗi trong vùng nháp từ danh sách 12 lỗi mới đầu tiên. Chỉ khi gửi yêu cầu thì mã lỗi và vị trí trong nháp của các mục đã chọn mới được đính kèm. Thông báo gốc của TypeScript được giữ trong worker. Mỗi lần chuyển sang bản nháp mới hoặc khôi phục bản cũ, bạn cần chọn lại.

**Từ beta.11**, mở trực tiếp **Sửa với AI** từ popup gọn sẽ chuẩn bị mã nguồn trước. Để yêu cầu giải thích, mở **Nghiệp vụ → Giải thích nghiệp vụ (AI)** hoặc bấm **Giải thích với AI** nếu mục đã mở. Trong giao diện classic, dùng nút **Giải thích với AI**. Quick Edit dùng từ điển, bản dịch đã lưu và kết quả màn hình có sẵn. Khi thiếu bản dịch cho nhãn khớp mã nguồn, chọn **Tổng quan → Dịch với AI** hoặc nút **Dịch với AI** ở phần bản dịch trong giao diện classic. Thao tác này gửi riêng nhãn từ mã nguồn được phép tới nhà cung cấp dịch. Yêu cầu giải thích và yêu cầu dịch độc lập với nhau. Alt + Click và dịch tự động khi mở trang theo `ai.autoTranslate` vẫn hoạt động như trước.

Chạy [bài thử trong playground](playgrounds.md#review-a-source-edit) hoặc bật `ai.enabled`, `ai.editSource` và khai báo `ai.permittedPaths` trong [cấu hình dự án](configuration.md#reviewed-source-edits). Khởi động lại dev server. Chỉ bật trong dự án phát triển tin cậy.

**Chat AI** dùng để hỏi về phần tử. **Sửa với AI** trong **Mã nguồn** tạo đề xuất thay thế một vùng mã. Dùng **Yêu cầu chỉnh sửa thêm** ngay dưới diff để tiếp tục với cùng mục tiêu, nhà cung cấp, model, effort và ngữ cảnh. Để đổi một trong các lựa chọn này, từ chối đề xuất và quay về **Mã nguồn**.

1. Di chuột đến chữ hoặc card và bấm **Sửa với AI** trên popup gọn. Thao tác này ghim đúng phần tử và mở ô sửa. Bạn cũng có thể nhấn **Alt + Click** rồi mở **Mã nguồn** hoặc **Bằng chứng và chi tiết mã nguồn** trong giao diện classic.
2. Dùng ô **Sửa với AI** ở đầu mục để sửa JSX của phần tử. Bấm **Sửa với AI** cạnh vị trí khác để chuyển ô nhập tới đoạn mã tương ứng, ví dụ một hàm xử lý. Để đóng riêng ô nhập, bấm **×** cạnh tên file, bấm lại nút **Sửa với AI** của đoạn đang mở hoặc nhấn **Esc** khi con trỏ ở trong ô. Mở lại đúng đoạn mã trong cùng phiên chọn để tiếp tục với nháp đã nhập. Mỗi đoạn có nháp riêng trong bộ nhớ. Đóng inspector, chọn lại phần tử hoặc tải lại trang sẽ xóa các nháp. Đóng ô khi đang chờ diff sẽ dừng yêu cầu.
   - Chọn **Phạm vi sửa** để đổi vùng sẽ ghi. **JSX đang chọn** sửa phần hiển thị, **Nội dung chữ** sửa chữ tĩnh trực tiếp, **Giá trị prop** sửa thuộc tính chứa chuỗi tĩnh ở nơi gọi, **Nơi gọi component** sửa cả thẻ JSX ở cha. **Định nghĩa component** sửa mã dùng chung. **Hàm xử lý** trỏ đến hàm tìm được từ sự kiện trên phần tử.
   - Ví dụ, di chuột vào tiêu đề KPI **注文総数** và chọn **Giá trị prop · title**. Kiểm tra đoạn `title="注文総数"` trước khi yêu cầu đổi chữ. Nếu chọn JSX chứa `{title}` rồi thay bằng chữ cố định, các thẻ khác dùng cùng component cũng có thể đổi theo.
   - Dòng cảnh báo đếm các vị trí cùng component ánh xạ được trong phần tử cha. Một nơi gọi có thể lặp nhiều lần. **Suy luận** (`INFERRED`) nghĩa là nơi gọi được suy ra từ cấu trúc mã, vị trí hoặc dấu băm văn bản. Kiểm tra file và đoạn mã trước khi gửi. Khi thiếu bằng chứng, giá trị động, prop bị ghi đè qua spread hoặc không có quyền truy cập, một số lựa chọn sẽ vắng mặt.
   - Để sửa thanh lọc đơn hàng, chọn khung ngoài của `OrderFilters` rồi chọn **JSX đang chọn**. Để sửa cả hàm, chọn **Định nghĩa component**. Cảnh báo về mã dùng chung vẫn cho phép xem diff. AI nhận mã JSX như `value={query}`, `checked={selected}` và các lựa chọn tĩnh khi bạn gửi yêu cầu. Inspector không đọc giá trị người dùng đã nhập. Hãy chọn khung hoặc nhãn bao quanh ô nhập. Nếu [quy tắc bảo vệ mã nguồn](adr/0060-edit-filter-jsx.md) chặn cả khung, chẳng hạn vì có ô mật khẩu, hãy chọn riêng phần tử cần sửa.
3. Chọn **Nhà cung cấp**, **Model** và **Effort**. Effort mặc định là Medium. Yêu cầu sửa luôn dùng đúng nhà cung cấp hiển thị tại đây, kể cả khi **AI mặc định · mọi tab** đang tự chuyển. Các mức có thể chọn tùy model. Trình duyệt nhớ các lựa chọn cho dự án trên origin hiện tại. Kiểm tra số file, nhà cung cấp và model bên cạnh **Xem ngữ cảnh** trước khi gửi.
4. Chọn **Ngữ cảnh**. **Đoạn đang chọn** dùng đúng vùng cần sửa. **Component** thêm khai báo component chứa phần tử. **Mã liên quan** tìm handler, khai báo dữ liệu và lời gọi hàm theo bằng chứng có sẵn. Mở **Xem ngữ cảnh** để kiểm tra từng đoạn và bỏ dấu chọn ở phần tham khảo không cần thiết. Bản xem trước được tạo cục bộ. Màu cú pháp thay đổi theo giao diện sáng hoặc tối. Bấm **Sao chép mã** ở góc trên bên phải mỗi khối để lấy riêng mã gốc, giữ nguyên thụt dòng và bỏ qua tên file, số dòng. Dấu ✓ xác nhận đã sao chép.
   - Nếu không có mã tham khảo phù hợp, Inspector tự chuyển về **Đoạn đang chọn**, thông báo và ghi nhớ lựa chọn này. Nếu bạn tự bỏ chọn tất cả các đoạn tham khảo, hãy chọn lại ít nhất một đoạn hoặc chuyển về **Đoạn đang chọn** để tiếp tục.
5. Nhập yêu cầu như “Đổi nhãn 保存 thành 確認 và giữ nguyên onClick”. Nhấn **Xem diff** hoặc Enter. Dùng Shift + Enter để xuống dòng. Chỉ dẫn, vùng đích và các đoạn được đánh dấu sẽ gửi đến nhà cung cấp đang chọn. Khi hết quota, có thể chọn model hoặc nhà cung cấp khác rồi gửi lại.
6. Theo dõi hàng đợi, chuẩn bị ngữ cảnh, khởi động CLI, chờ nhà cung cấp và kiểm tra kết quả ngay dưới ô nhập. **Dừng** hủy tác vụ đang chờ và giữ nội dung đã nhập. Các đoạn đã gửi đến nhà cung cấp không thể thu hồi.
7. Khi có kết quả, popup **Duyệt thay đổi** mở ngay trên trang. Đối chiếu file, số dòng, phần xóa màu đỏ và phần thêm màu xanh. Chọn **Toàn màn hình** để đọc đoạn dài. **Nội tuyến** là mặc định. **Song song** đặt bản dùng để so sánh bên trái và bản đang duyệt bên phải. Khi khung hẹp hơn 760 px, chế độ này tạm ẩn. Nới rộng khung để khôi phục.
8. Nhập thêm yêu cầu, chẳng hạn “Giữ nhãn 確認 và khóa nút khi đang gửi”. Enter gửi, Shift + Enter xuống dòng. Mỗi lượt gửi chỉ dẫn mới, vùng gốc, bản nháp đang duyệt và các tham khảo đã chọn. Các chỉ dẫn trước chỉ hiển thị trong khung. **Dừng** hoặc lỗi có thể thử lại giữ bản trước nếu nguồn còn khớp.
9. Từ v2, chọn **So sánh với → v1** để xem thay đổi giữa hai bản nháp. Chọn **Mã gốc** để trở về toàn bộ thay đổi, hoặc bấm **Dùng lại v1** để khôi phục bản này trong khung duyệt. Bạn có thể chuyển lại v2. So sánh và khôi phục diễn ra tại máy, không tốn lượt AI.
10. Đọc lại toàn bộ thay đổi từ mã gốc đến bản đang duyệt. **Từ chối** hoặc Esc bỏ đề xuất. **Áp dụng** ghi bản đang duyệt một lần sau khi kiểm tra lại nguồn.
11. Kiểm tra giao diện sau HMR. Nút **Hoàn tác** trong thông báo có hiệu lực tối đa 5 phút khi file vẫn khớp với bản vừa ghi. Giữ thông báo và trang hiện tại để dùng nút này. Tải lại toàn bộ trang hoặc áp dụng thay đổi mới sẽ mất nút hoàn tác cũ.

Trên Windows, nếu file bị khóa tạm thời, **Áp dụng** và **Hoàn tác** có thể chờ thêm khoảng một giây để thử lại. DevAnalyst kiểm tra lại file trước mỗi lần thử. Nếu bạn vừa lưu thay đổi khác, hãy chọn lại đoạn mã và duyệt lại trước khi ghi.

Ô sửa ước lượng số byte đầu vào của lần đầu và lần chỉnh tiếp với giả định bản nháp dài bằng đoạn gốc và giữ nguyên chỉ dẫn. Khi có diff, khung duyệt tính lại theo bản nháp thực tế. Số byte bao gồm ký tự escape và dấu nháy JSON. Nếu vượt giới hạn, bạn vẫn có thể duyệt bản nháp hiện tại. Để thay đổi vùng sửa hoặc bớt tham khảo, từ chối đề xuất rồi tạo bản mới.

Mở **Lần tạo gần nhất (ms)** để xem thời gian từng bước của lần tạo diff thành công gần nhất. Thời gian hiển thị là ước lượng qua hai khung hình trình duyệt. Các số đo này không cho biết thời gian suy luận riêng của model.

Giữ phần tử đang chọn đến khi duyệt. Mỗi lần chọn có tối đa 16 lượt xử lý cục bộ và 8 lượt khởi chạy AI để sửa, gồm cả lần đầu và lần CLI thử lại. Mỗi chỉ dẫn tối đa 500 ký tự. Bị chặn ngay trong trình duyệt không mất lượt. Nếu server từ chối trước khi khởi chạy suy luận thì chỉ mất lượt cục bộ. Đề xuất hết hạn sau 5 phút kể từ v1. Chọn lại phần tử để bắt đầu phiên mới. Nếu đổi phần tử hoặc sửa file trong editor, hãy chọn lại để tạo diff mới. Trình duyệt cần cho phép nhúng iframe và gửi form tới cổng loopback của bridge. Nút ghi chờ vùng xác nhận hiển thị ổn định. Nếu trình duyệt không hỗ trợ kiểm tra hiển thị, nhập mã theo hướng dẫn trong khung. Mỗi lần sửa giới hạn ở một đoạn trong một file. Xem [cơ chế duyệt trong trang](adr/0051-diff-refinement.md) và [xử lý lỗi khi sửa mã](troubleshooting.md#sửa-với-ai).

## Thao tác với inspector

Hai playground quản lý **36 đơn hàng giả lập**: KPI, tìm kiếm/lọc/sắp xếp/phân trang, chọn nhiều/phê duyệt, form chi tiết, CSV và API error/retry. Bản React chia thành nhiều trang và có thêm khách hàng, tồn kho, cài đặt. Counter/保存 nằm trong khu vực lab nhỏ để so sánh mapping/HMR, ở trang **検証ラボ** của bản React. Xem [hành trình thử nghiệm](playgrounds.md).

| Thao tác                                               | Kết quả                                                                                                                                                                |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hover                                                  | Giữ chuột 2 giây (`inspector.hoverDelayMs`). IDE hiển thị [chế độ gọn](#chế-độ-gọn-trong-ide) theo phần tử. Classic hiển thị tóm tắt component. Rê chuột không gọi AI. |
| Click thường khi popup đang mở                         | Chuyển sang component khác, giữ trạng thái ghim và chế độ xem. Trong Tổng quan, bấm chữ trong vùng đã chọn vẫn chọn nội dung để dịch.                                  |
| Alt+Hover                                              | Như Hover, nhưng hiện ngay và khoanh đúng phần tử sẽ được chọn khi click                                                                                               |
| Alt+Click                                              | Chọn và ghim phần tử, xem source/translation/analysis                                                                                                                  |
| Nút nổi **DA**                                         | Tắt/bật toàn bộ hover, selection và phân tích của tab                                                                                                                  |
| Kéo nút DA hoặc dùng phím mũi tên khi nút có tiêu điểm | Chuyển nút sang góc khác mà vẫn giữ trạng thái phân tích                                                                                                               |
| Nhấp phải vào DA hoặc nhấn Esc khi nút có tiêu điểm    | Ẩn nút. Dùng Tab đến nút để hiện lại, kể cả khi đã tắt phân tích. Bật chế độ Inspect cũng hiện lại nút.                                                                |
| **Inspect** trong panel hoặc **Alt+Shift+I**           | Bật/tắt chế độ chọn phần tử chủ động khi DevAnalyst đang bật                                                                                                           |
| Alt+right-click                                        | Mở menu inspection; right-click thường giữ menu browser/app                                                                                                            |
| Escape                                                 | Đóng selection/menu                                                                                                                                                    |
| Alt+P trong inspector                                  | Ghim/bỏ ghim                                                                                                                                                           |
| Alt+C trong inspector                                  | Sao chép metadata                                                                                                                                                      |
| **Ask about this element** (chế độ mở rộng)            | Hỏi AI về phần tử đang chọn khi đã cấp quyền                                                                                                                           |

Đưa chuột từ phần tử vào panel để đọc, cuộn và thao tác. Nội dung được giữ khi chuột hoặc focus ở trong panel; preview không tự ghim và không gọi AI. Nút **Ghim/Pin** giữ selection khi bạn di chuyển ra ngoài. Panel cuộn trong phần không gian còn trống, tránh tăng chiều cao đè lên nút đang inspect.

Các phím tắt trong config dùng physical key code; bảng trên là cách nhấn mặc định. Inspector có lựa chọn ngôn ngữ `en`, `vi`, `ja` và theme `system`, `light`, `dark`. Lựa chọn hiển thị đã lưu trong browser ưu tiên hơn giá trị mặc định từ config.

### Di chuyển popup đã ghim

Sau khi nhấn **Ghim** hoặc **Alt+Click**, kéo tay nắm sáu chấm cạnh tiêu đề bằng chuột, bút hoặc cảm ứng. Bạn cũng có thể dùng **Tab** để đưa focus vào tay nắm rồi nhấn phím mũi tên để di chuyển 16 px mỗi lần.

Popup giữ vị trí khi cuộn trang và tự điều chỉnh để nằm trong cửa sổ khi đổi kích thước. Tay nắm vẫn hiện khi cuộn nội dung bên trong popup. Bỏ ghim hoặc đóng popup để trở về cơ chế định vị tự động. Tính năng này có từ bản [`0.1.0-beta.6`](releasing.md#010-beta6-published).

Ô **Dịch sang / Translate to** ở đầu popup chọn ngôn ngữ dịch text tiếng Nhật: tiếng Việt (mặc định) hoặc tiếng Anh. Lựa chọn được lưu trong browser và không phụ thuộc ngôn ngữ giao diện. Khi AI bật, đổi ngôn ngữ sẽ dịch lại màn hình đang mở; mỗi ngôn ngữ có cache riêng ([ADR 0029](adr/0029-translation-language.md)).

Trong IDE, popup thu gọn, **Tổng quan**, **Nghiệp vụ** và danh sách văn bản của component dùng chung bản dịch khi nhãn nguồn và ngôn ngữ đích khớp. Từ điển dự án được ưu tiên. Khi AI tắt, Inspector vẫn dùng được bản dịch màn hình đã lưu. Nếu thiếu bản dịch, **Tổng quan** cho biết AI đang tắt và sơ đồ hiện nhãn gốc. Chuyển tab hoặc mở **原文** không gọi thêm AI. Khi có thông tin về nhà cung cấp và model của bản dịch, xem **Chẩn đoán**.

### Vị trí JSX và chẩn đoán

Tiêu đề IDE hiển thị tên file, dòng và cột, ví dụ `BulkActions.tsx:20:7`. Dấu kiểm cạnh **Đã xác minh** áp dụng cho vị trí JSX của phần tử. Bấm tên file để mở đúng vị trí trong [trình soạn thảo đã cấu hình](configuration.md#setup-vs-code-cursor-hoặc-zed). Liên kết bằng chứng ở tab **Mã nguồn** vẫn mở đoạn mã ngay trong inspector.

Mở **Chẩn đoán** bằng chuột, Enter hoặc Space để xem đường dẫn trong dự án, thời điểm đối chiếu JSX, nguồn bản dịch, trạng thái phân tích và bộ nhớ đệm. Nhóm này mặc định đóng khi chọn phần tử mới. Cảnh báo dữ liệu cũ, thiếu bằng chứng hoặc lỗi phân tích vẫn hiện khi nhóm đang đóng.

| Tiếng Việt    | Tiếng Nhật | Mã trong dữ liệu sao chép | Ý nghĩa                                                                          |
| ------------- | ---------- | ------------------------- | -------------------------------------------------------------------------------- |
| Đã xác minh   | 確認済み   | `VERIFIED`                | Có bằng chứng trong mã hiện tại. Một đường gọi tĩnh chưa chứng minh API đã chạy. |
| Suy luận      | 推定       | `INFERRED`                | Kết quả diễn giải hoặc dịch. Giải thích của AI tối đa ở mức này.                 |
| Chưa xác định | 不明       | `UNKNOWN`                 | Chưa đủ bằng chứng, vị trí không rõ ràng hoặc kết quả đã cũ.                     |

Đổi **Ngôn ngữ giao diện** để đổi nhãn, bộ lọc và các mẫu giải thích mã nguồn được hỗ trợ. Thao tác này giữ nguyên phần tử, tên hàm, đoạn mã, bộ lọc và câu trả lời AI. Các mẫu chưa có bản dịch giữ nguyên văn. **Dịch sang** là lựa chọn riêng cho nội dung tiếng Nhật trên trang.

**Tổng quan** ưu tiên thông tin của phần tử đang chọn. Văn bản gốc và bản dịch nằm cạnh nhau khi có nội dung. Với bảng hoặc component có văn bản dài, mở nhóm văn bản để đọc.

| Phần tử              | Thông tin ưu tiên khi có bằng chứng                                            |
| -------------------- | ------------------------------------------------------------------------------ |
| Nút                  | Trạng thái trên trang, điều kiện để bật, handler và đường gọi API              |
| Ô nhập, vùng văn bản | Biểu thức gắn giá trị với prop hoặc state, ràng buộc JSX và hàm xử lý thay đổi |
| Danh sách chọn       | Nguồn tùy chọn, số tùy chọn tĩnh và `onChange`                                 |
| Liên kết             | Điều kiện hiển thị và đích điều hướng                                          |
| Bảng                 | Nguồn dữ liệu của component, bộ lọc và phạm vi dòng khi có `slice`             |
| Component            | Nguồn dữ liệu, prop, state và cây cấu trúc mở sẵn                              |
| Văn bản              | Bản dịch, nguồn giá trị và điều kiện hiển thị                                  |

Bấm vị trí file để mở mã trong editor đã cấu hình. Mở **Biểu thức điều kiện** để kiểm tra mã gốc. Trạng thái trên trang phản ánh thuộc tính của phần tử. Inspector hiển thị riêng `aria-disabled`. Các điều kiện và đường gọi API lấy từ phân tích tĩnh. Inspector chưa xác định từng điều kiện đang đúng hay sai hoặc request đã chạy hay chưa.

Khi chọn ô nhập, Inspector chỉ dùng mô tả JSX và không đọc giá trị đang nhập. Ô mật khẩu, file, trường ẩn và vùng riêng tư bị loại khỏi phần này. Mở các nhóm chi tiết dùng lại dữ liệu đã có. Việc chọn phần tử khác vẫn tuân theo cấu hình AI của dự án.

Cây hiển thị các component tìm thấy trong JSX cùng điều kiện hiển thị và thông tin lặp khi có. Dùng mũi tên để đóng hoặc mở từng nhánh.

- Di chuột hoặc dùng Tab đến tên component để tô viền các vị trí tương ứng trên trang. Bấm tên hoặc nhấn Enter để kiểm tra phần tử gốc của component. Khi có nhiều vị trí, di chuột qua từng số rồi chọn vị trí muốn xem. Số thứ tự theo vị trí hiện tại trong DOM.
- Khi chọn một component con, cây giữ lại các nhánh để bạn có thể trở về cha hoặc chuyển sang nhánh khác. Nhánh dẫn đến phần tử vừa chọn trên trang sẽ tự mở khi xác định được vị trí trong cây. Các tab **Nghiệp vụ**, **Mã nguồn** và **Chat AI** dùng lựa chọn mới. Chọn một vị trí cũng có thể yêu cầu giải thích nếu đã bật AI.
- Bấm biểu tượng file để mở khai báo trong editor. Một nhánh có điều kiện có thể chỉ xuất hiện trong mã nguồn. Nếu chưa tìm thấy phần tử tương ứng trên trang, popup giữ lựa chọn hiện tại.

**Bản dịch trong component** mặc định thu gọn trong Tổng quan của IDE. Danh sách bỏ qua nội dung trùng với văn bản đang chọn. Bấm tiêu đề để mở hoặc đóng danh sách. Mở nhóm **Chưa hiển thị trên màn hình** để xem các nhãn khác tìm thấy trong mã nguồn.

Khi đang ghim **Tổng quan**, click trái trực tiếp vào chữ trong cùng component hoặc bên trong phần tử đã chọn để xem bản dịch. Viền liền giữ nguyên quanh phần tử đã mở popup. Viền nét đứt chuyển theo phần tử chứa chữ vừa chọn, đồng thời hai ô văn bản gốc và bản dịch cập nhật theo lựa chọn mới. Click vào chữ trong vùng này dùng để chọn, kể cả chữ trên nút hoặc liên kết.

Click thường vào component khác ngoài vùng đó để chuyển mà vẫn giữ ghim, vị trí và tab hiện tại. Trong chế độ chi tiết, thao tác này có thể gọi AI nếu đã bật. Click vẫn đến ứng dụng, nên nếu muốn kiểm tra nút hoặc liên kết mà không kích hoạt nó, dùng **Alt + Click**. Dùng **Esc** để đóng popup.

Nếu đoạn tiếng Nhật chưa có bản dịch và dự án đã bật `ai.translateRuntimeText`, bấm **Dịch đoạn này** ngay trong ô bản dịch. Nút gửi riêng đoạn đang chọn đến AI và điền câu trả lời vào ô đó. Kết quả thuộc về đoạn đã gửi và ngôn ngữ dịch lúc bấm. Inspector chỉ hiện kết quả này trong **Tổng quan** của phần tử đó.

Popup dùng lại bản dịch màn hình theo ngôn ngữ đang chọn khi nội dung khớp, kể cả nhãn truyền qua props. Nếu chỉ khớp từng đoạn tiếng Nhật, popup ghi **Kết quả một phần**. Với mẫu có một biến số duy nhất khớp rõ ràng, trình duyệt điền số vào bản dịch tại chỗ. Việc đối chiếu này không gửi thêm văn bản DOM. **Chưa xác định** ở phần luồng hoạt động thể hiện bằng chứng còn thiếu về hành vi.

Original UI text được giữ nguyên. Translation có thể đến từ glossary/cache; nhãn chưa có bản dịch vẫn UNKNOWN khi AI tắt. Không thu thập password/form values; đánh dấu subtree riêng tư bằng `data-private` hoặc `data-devanalyst-private`. Cross-origin frames, closed shadow roots, canvas internals và một số hình học phức tạp có giới hạn riêng trong [inspector guide](inspector-ui.md).

## Công cụ phân tích mã nguồn

Dùng **Alt + Hover** trên phần còn hiện của màn hình. Di chuột vào popup và ghim để đọc lâu hơn. Chọn tên component cha nếu cần xem các nút bên trong component con. Bấm lại công cụ đang mở để về tóm tắt.

- **Ẩn / khóa** hiển thị cả nút chưa render. Ví dụ nút giao hàng cần đơn ở trạng thái `pending` và tài khoản có quyền `admin`. Cờ `busy` có thể khóa nút dù cả hai điều kiện đều đúng. Mở từng mục để xem file và dòng khai báo. CSS, dữ liệu thực tế, thuộc tính truyền bằng spread và logic thư viện có thể nằm ngoài phạm vi.
- **Luồng nghiệp vụ** tóm tắt điều kiện, thao tác, kết quả sau khi xử lý, nhánh lỗi và phần xử lý chung. Mở **Chi tiết kỹ thuật** để xem handler, hàm gọi tiếp, payload và điều hướng. Mở mục thao tác tiếp nối để xem bước xác nhận riêng. `VERIFIED` chỉ xác nhận bằng chứng tĩnh, `INFERRED` là liên hệ suy ra và `UNKNOWN` là phần chưa xác định. Bấm vị trí nguồn để yêu cầu mở editor theo cấu hình.
- **Ảnh hưởng API** lọc cục bộ theo phương thức hoặc đường dẫn, ví dụ `PATCH /api/orders/:id`. Nhóm **Thao tác có thể gọi API** giúp kiểm tra cách gửi yêu cầu. Nhóm **Nơi có thể dùng dữ liệu** giúp kiểm tra phần hiển thị khi dữ liệu phản hồi thay đổi. Thành phần trong nhóm sau có thể chỉ nhận dữ liệu qua props hoặc state. Mở danh sách file để xem phạm vi và thời điểm phân tích. Kết quả dựa vào các lượt phân tích gần đây của tab, kể cả file import. Mở thêm màn hình liên quan rồi tra lại nếu cần. Không có kết quả chưa đủ để kết luận API không được dùng.

### Kiểm tra nút duyệt trên playground Next.js

Bài này dùng bản Next.js. Ở bản React, chọn nút duyệt rồi mở **Nguồn** để xem quan hệ suy luận từ `handleApprove` qua `useOrders()`, `approveOrders` tới `POST /api/orders/approve`. Việc inspect không gửi yêu cầu duyệt.

Với quyền reviewer và chưa chọn đơn, dùng **Alt+Click** để ghim nút duyệt hàng loạt. Trong **Tổng quan**, kiểm tra trạng thái **Đang khóa** và bốn điều kiện trong `page.tsx`. Tài khoản phải có quyền reviewer, có ít nhất một đơn được chọn, tất cả đơn đã chọn đều chờ duyệt và không có thao tác đang xử lý. Chọn đơn chờ duyệt #42 rồi bỏ chọn. Trạng thái chuyển sang **Đang bật** rồi trở về **Đang khóa**. Điều kiện trong mã vẫn là `disabled={!canApprove}`. **Luồng xử lý** dẫn từ `onApprove` đến `saveOrder`. Để kiểm tra ảnh hưởng của API, tìm `POST /api/next-orders` trong **Ảnh hưởng API**.

Có thể thêm [từ điển dự án](configuration.md#project-glossary) để dịch thuật ngữ khi AI tắt.

## Reference

The floating inspector is shared across the [tested framework integrations](frameworks.md) and injected only during development. For React + Vite, register `devanalyst()` alongside the React Vite plugin.

Use the floating **DA** button to toggle analysis for this tab. Drag it or use the arrow keys to move it to another corner. Right-click it or press Escape while it has focus to hide it. Tab back to the button to reveal it. The IDE footer shows its full status. Off closes the panel and highlights, stops all hover/selection and page collection, and disconnects the tab's bridge so its pending analysis subscriptions are cancelled. Ordinary application cursors, clicks, typing, navigation and HMR continue. Only the floating switch remains visible; it works with mouse, Enter or Space. Turning it back on restores passive hover previews and reconnects to analyze the current route without reloading the app or requiring Inspect mode. The choice survives SPA navigation and connection/lifecycle events within this document; a full reload starts enabled again. The **Inspect** action under **More options** in the details view and configured shortcut still activate explicit element selection while analysis is on. See [ADR 0016](adr/0016-floating-analysis-toggle.md).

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

Expanded inspection may also transmit permitted source evidence and a matching **static source literal** to the authorized provider or, during automatic fallback, to both providers. It uses the [existing fixed read-only provider policy](claude-code.md); installation, supported native CLI version, authentication and entitlement are still required. Automatic background explanations have the separate `preanalysis.backgroundAI` switch; it is not required for a selected inspection.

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

Chat và giải thích AI theo phần tử vẫn dùng bằng chứng được phép trong phạm vi phân tích file, nên có thể dừng trước callback ở file cha.
