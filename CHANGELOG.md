# Changelog

Các thay đổi đáng chú ý của DevAnalyst được ghi theo từng phiên bản. Xem [hướng dẫn phát hành](docs/releasing.md) để biết quy trình và kết quả kiểm chứng.

Định dạng dựa trên [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0-beta.13] - 2026-12-31

### Changed

- Tab Kiểm thử của Inspector đổi tên thành Unit Test trong cả ba ngôn ngữ.
- Test một hàm chỉ còn một màn hình. Mỗi ca là một dòng gồm dữ liệu vào, kết quả mong đợi và kết quả chạy. Các tùy chọn ít dùng được gom vào một mục.
- Một lần duyệt sẽ ghi file test rồi chạy luôn khi đã bật `source.runTests`, và nút ghi rõ cả hai việc. Muốn chỉ ghi file, hãy tắt quyền này. Component và form cũng dùng một nút này.
- Khi đổi kết quả mong đợi của một ca đã ghi, Inspector cập nhật đúng test đó thay vì báo mâu thuẫn. Test bạn tự viết không bao giờ bị sửa.
- Kết quả là chữ không cần dấu ngoặc kép. Ca chưa điền kết quả được bỏ qua.
- Tên test tạo trên máy ghi rõ lời gọi và kết quả, ví dụ `activeRevenue([]) → 0`.
- Các ca và kết quả được giữ khi chuyển sang hàm khác hoặc sau khi lưu file test.

### Fixed

- Khi nút tạo test hoặc xác nhận bộ ca bị mờ, tab Unit Test nêu lý do và mã ca cần sửa.
- Có thể chạy Vitest khi file test đã có đủ các ca đã duyệt. Trước đây hộp thoại chỉ báo không cần ghép và không có nút chạy.
- Lưu một file khác hoặc mất kết nối trong chốc lát không còn làm mất hàm đang mở, các ca đã sửa và lần chạy đã duyệt trong tab Unit Test. Các ca chỉ bị xóa khi mã nguồn của hàm thay đổi hoặc khi chọn phần tử khác.
- Dev server tắt nhanh hơn trên màn hình có nhiều phần tử. Trước đây, nhấn Ctrl+C có thể phải chờ vài giây để ghi hết chỉ mục cache.
- File có component kèm tham số kiểu, ví dụ `<Select<string> />`, không còn bị lỗi 500 khi mở trang trên dev server.
- Unit test của một hàm chạy được khi hàm đó import qua alias trong `tsconfig.json`, ví dụ `@/utils`. Trước đây chỉ test của component nhận alias. Jest cũng nhận các alias này.
- Dự án có hơn 512 file JSX vẫn chọn được phần tử trong mọi file đã mở. Giới hạn mới là 8.192 file và 65.536 vị trí JSX.
- Phần giải thích và Chat AI đọc được nơi gọi của nút dùng chung khi nút nhận hàm xử lý qua `{...props}`. Trước đây AI trả lời không rõ nút làm gì, dù panel đã hiện đúng.
- **Hỏi AI vì sao sai** gửi kèm mã nguồn của hàm được test và phần mã mà hàm dùng, nên AI chỉ ra được nguyên nhân. Dòng dưới ô nhập ghi rõ hàm nào được gửi. Kết quả chạy thực tế vẫn ở trên máy.
- Bấm vào ô tìm kiếm của `Select` Ant Design cũng hiện **Xem ô chọn**. Trước đây Inspector dừng ở ô nhập bên trong và báo chưa xác định nguồn. Nội dung đang gõ vẫn được ẩn.
- Khi một file vừa lưu làm đóng phần duyệt test, tab Unit Test ghi rõ lý do và nút cần bấm. Thông báo giữ nguyên tới thao tác tiếp theo.

## [0.1.0-beta.12] - 2026-12-29

### Added

- Mỗi request trong tab Nghiệp vụ cho biết địa chỉ chắc chắn tới đâu, đường gọi từ nút tới request và vị trí của từng giả định. Địa chỉ có thêm phần đầu lấy từ `baseURL` của Axios. Khi interceptor đổi địa chỉ, Inspector ghi Chưa xác định và dẫn tới interceptor đó. Các request gửi cùng lúc được ghi rõ.
- So đáp án đã duyệt với source ngay trong tab Kiểm thử. Khi lệch, Inspector chỉ ra ca, điều kiện và vị trí có thể gây lệch, ví dụ dùng `>` trong khi quy tắc cần `>=`. Các mốc số chưa có ví dụ cũng được liệt kê. Phép so sánh chạy trên máy, không chạy code dự án và không dùng AI.
- Khi phân tích mã nguồn bị lỗi, panel có nút Phân tích lại cho phần tử đang chọn. Khi đã hết lượt tự kết nối, panel có nút Kết nối lại. Cả hai dùng được bằng bàn phím.

### Fixed

- Địa chỉ API không còn hiện như đã chắc chắn khi thiếu `baseURL`, khi cấu hình bị đổi ở nơi khác hoặc khi giá trị do nơi gọi truyền vào. Hai request giống nhau gửi cùng lúc không còn bị gộp thành một.
- Một nhóm vừa mở trong tab Tổng quan không còn tự đóng khi panel cập nhật ngay sau đó.
- Tab Mã nguồn không còn trống sau một lần phân tích chậm. Panel báo đang chờ lâu và tự hiện kết quả khi xong, tối đa 30 giây.
- Next.js áp dụng mục `bridge` trong `devanalyst.config.ts`, gồm cổng và số lần tự kết nối lại. Trước đây các giá trị này bị bỏ qua.
- Ghi hoặc gộp file test khi ổ đĩa phản hồi chậm không còn làm mất phiên duyệt dù file đã được lưu.
- Khi bấm Xem toàn file lúc đoạn mã còn đang tải và file bị từ chối, tab Mã nguồn giữ lại lý do thay vì xóa ngay sau đó.

## [0.1.0-beta.11] - 2026-12-28

### Added

- Thêm tab Kiểm thử. Chọn một phần tử để tìm hàm hoặc component liên quan, duyệt từng ca và tạo bản nháp Vitest hoặc Jest ngay trên máy, không cần AI. Việc ghi file, gộp vào file có sẵn và chạy test cần bật quyền riêng, mặc định tắt, và phải duyệt từng lần.
- Chạy test đã duyệt từ Inspector và xem độ phủ V8 của file nguồn khi dự án có đủ công cụ. Khi có ca thất bại, có thể soạn sẵn câu hỏi cho AI rồi tự quyết định gửi hay không.
- Tạo Component Test cho nút, ô nhập có nhãn và form đơn giản. Có thể giả lập phản hồi của fetch hoặc Axios và bọc component bằng provider của dự án.
- Tạo Component Test cho form React Hook Form gọi callback, kể cả form trong modal dùng Ant Design và yup. Inspector gợi ý ca hợp lệ, ca để trống và ca sai theo từng luật. Test tự điền form, bấm gửi, kiểm tra dữ liệu gửi đi và thông báo lỗi.
- Tab Kiểm thử cho biết quy tắc nào còn thiếu kết quả và liệt kê các nhánh chưa chạy trong file nguồn khi có dữ liệu V8 hợp lệ.
- Nhập quy tắc nghiệp vụ từ Markdown hoặc JSON vào tab Kiểm thử. Tên test sinh ra có ID và phiên bản của quy tắc.
- Kiểm tra khả năng bắt lỗi của test. Sau khi Vitest đạt, Inspector có thể thử các lỗi giả lập trong hàm và chỉ ra lỗi nào bị lọt, không ghi vào file nguồn.
- Theo dõi request và trạng thái giao diện của phần tử đang chọn trong 60 giây. Soạn các bước Playwright qua nhiều trang, kèm kiểm tra mã phản hồi HTTP, rồi sao chép vào dự án.
- Tab Mã nguồn hiện cả component chứa phần tử. Bấm tên hàm để tới khai báo, quay lại vị trí cũ, tìm trong đoạn mã và xem toàn file khi được cấp quyền.
- Tự nhận alias từ Vite hoặc tsconfig, nên phần lớn dự án không cần khai báo lại trong cấu hình DevAnalyst.
- Với component dùng chung như Button, Inspector chỉ tới handler, nhãn và điều kiện khóa ở nơi gọi.
- Sửa trực tiếp một nhãn hoặc thuộc tính chuỗi JSX mà không gọi AI để sửa, khi bật source.editLiterals. Bản sửa vẫn qua bước duyệt và hoàn tác được.
- Sửa với AI có thể thay đổi tối đa bốn thuộc tính JSX trong một hoặc hai file, rồi duyệt và hoàn tác cùng lúc. Bản nháp trong một file hiển thị lỗi TypeScript mới phát sinh trước khi áp dụng.
- Chọn nhà cung cấp và model cho từng tác vụ trong Cài đặt của Inspector. Khi tự chuyển giữa Claude Code và Codex, Inspector báo bên đang dùng.

### Changed

- Inspector mở thẳng Tổng quan và ưu tiên thông tin của phần tử đang chọn. Ô nhập có thêm liên kết với state và ràng buộc trong mã. Giá trị đang nhập không được đọc.
- Tab Nghiệp vụ đặt sơ đồ lên đầu, cho xem mã của từng bước ngay bên cạnh và kéo để đổi kích thước hai khung.
- Khi bản xem trước đang mở, bấm một phần tử khác để chuyển sang phần tử đó. Panel nổi tự tránh phần tử đang chọn.
- Nút bật tắt phân tích thu gọn thành nút DA ở góc màn hình. Có thể kéo sang góc khác hoặc ẩn đi.
- Phân tích lần theo được nhiều đường gọi API hơn, gồm callback qua context, mutation trong hook và service bọc nhiều lớp.
- Nhận thêm hàm có thể kiểm thử độc lập, kể cả khi module import thư viện. Inspector ghi chú khi việc nạp module chạy mã khác hoặc kết quả có thể phụ thuộc múi giờ.
- Nhập được ca test có trường tùy chọn, kiểu hợp, enum và từ điển. Với kiểu chưa mô tả được, nhập giá trị bằng JSON.
- Mock API theo từng endpoint trong Component Test. Khai báo method, đường dẫn, body, các phản hồi nối tiếp, timeout, số lần query thử lại và số lượt gọi mong đợi. Request ngoài danh sách làm test thất bại.
- Thêm lối tắt **Xem ô chọn** khi bấm vào `Select` của Ant Design. Tab Kiểm thử tìm được hàm truyền qua props của ô chọn.
- Tab Mã nguồn gộp các mục kỹ thuật thành một mục Chẩn đoán đóng sẵn. Nguồn nội dung và chỗ chưa xác định trở thành dòng trong Vị trí liên quan. Một nút mở editor và một nút sửa áp dụng cho vị trí đang chọn.
- Quick Edit chỉ dịch nhãn còn thiếu khi người dùng yêu cầu.
- Đổi model AI mặc định khi dự án chưa chọn model. Sửa mã bằng Claude dùng opus thay cho sonnet. Codex dùng gpt-6-luna để dịch và phân tích nền, gpt-6.2-sol để giải thích và chat, thay cho gpt-6.3-astra. Model đã đặt trong cấu hình được giữ nguyên.
- Playground React được tổ chức lại theo các lớp app, pages, features, entities và shared.

### Removed

- Gỡ bộ chọn vai trò và công cụ ca kiểm thử thủ công của chế độ Tester khỏi Inspector.

### Fixed

- Tab Mã nguồn không còn tự quay về phần tử đang chọn khi đoạn mã hoặc kết quả phân tích đến muộn. Toàn file, vị trí đã mở, lịch sử đọc và focus bàn phím được giữ nguyên.
- Chạy được test nằm trong thư mục có tên như `[id]` hoặc `(group)`.
- Tạo được bản nháp test dài hơn giới hạn của một tin nhắn giữa server và trình duyệt.
- Phân tích phần tử giữ lại các file gần nhất và báo kết quả một phần khi dự án vượt giới hạn 64 file, thay vì trả về rỗng.
- Đồng bộ mã phía trình duyệt khi mở lại trang dev ngay sau khi lưu file.
- Bản sửa đã duyệt trên Windows được kiểm tra lại trước khi thử ghi lần nữa, và đường dẫn trong tsconfig được nhận đúng.

## [0.1.0-beta.10] - 2026-12-20

### Changed

- Chuyển 9 package sang scope npm @devanalyst. Khi nâng cấp, đổi cả dependency và import trong ứng dụng, kể cả file cấu hình. Lệnh devanalyst giữ nguyên.

## [0.1.0-beta.9] - 2026-12-19

### Added

- Thêm bài thực hành trên website để thử các điều kiện duyệt đơn, xem luồng gọi và duyệt diff mẫu.
- Playground React đọc tùy chọn Codex từ tệp môi trường cục bộ để giữ lựa chọn model, dịch tự động và sửa mã giữa các lần chạy.

### Changed

- Chuẩn bị worker phân tích từ tuyến đường đầu tiên đủ điều kiện và giảm xác minh trùng lặp khi mở nhiều tab.
- Ưu tiên cập nhật những điểm JSX thuộc tệp vừa lưu. Trong phép đo React + Vite trên Windows với AI tắt, trung vị cập nhật chỉ mục giảm từ 713–729 ms xuống 163–194 ms qua các lượt đo một và bốn tab.
- Làm mới website với giao diện cam và xanh lam, mục lục theo vị trí đọc, sao chép Markdown và tìm kiếm tiếng Việt không dấu.

### Fixed

- Cho phép duyệt bản sửa ở khung JSX chứa các ô nhập đủ điều kiện hoặc ở định nghĩa component đã xác minh. Các trường nhạy cảm vẫn bị chặn.
- Tự chuyển sang phạm vi Đoạn đang chọn khi vùng đích hợp lệ nhưng thiếu mã tham khảo.

## [0.1.0-beta.8] - 2026-12-18

### Added

- Bố cục IDE có cây component và công cụ Developer, Tester. Tab Nghiệp vụ mở các vị trí mã nguồn liên quan đến từng bước xử lý.
- Chuyển giữa Claude Code và Codex CLI. Có thể bật dự phòng tự động nếu đã cấp quyền cho cả hai nhà cung cấp.
- Duyệt diff trước khi áp dụng bản sửa, chọn đích sửa cụ thể, so sánh các bản nháp và hoàn tác sau khi kiểm tra mã nguồn.

## [0.1.0-beta.7] - 2026-12-16

### Added

- Tạo ca kiểm thử thủ công, ghi kết quả và xuất Markdown hoặc TSV.
- Tìm ảnh hưởng API qua các phân tích gần đây trong tab. Phân biệt nơi gửi yêu cầu và nơi có thể dùng dữ liệu.
- Dịch nhãn tiếng Nhật sang tiếng Việt hoặc tiếng Anh bằng từ điển dự án.

### Changed

- Truy vết hành động qua custom hook và hiển thị điều kiện ẩn, khóa và xác nhận.

## [0.1.0-beta.6] - 2026-12-16

### Added

- Di chuyển popup đã ghim bằng chuột hoặc bàn phím.

### Fixed

- Cải thiện đường dẫn editor, quyền cache SQLite và khởi động tiến trình trên Windows.
- Giữ popup trong vùng nhìn khi đổi kích thước cửa sổ và tôn trọng chế độ giảm chuyển động.

## [0.1.0-beta.5] - 2026-12-16

### Changed

- Cải thiện ánh xạ React, tóm tắt thao tác và dịch văn bản hiển thị.
- Mở rộng peer dependency của Vite và CLI để hỗ trợ Vite từ 7.1.0 hoặc 8.3.5 trong các dòng tương ứng.

## [0.1.0-beta.4] - 2026-12-15

### Added

- Hiển thị trạng thái AI trong terminal và popup Inspector.
- Đưa khai báo cùng tệp vào bằng chứng nguồn và dịch nhãn được chọn bởi điều kiện literal.

### Fixed

- Báo đúng sự kiện thêm tệp khi một tệp mới được ghi lại trong cùng đợt thông báo.

## [0.1.0-beta.3] - 2026-12-15

### Added

- Hỏi tiếp về phần tử đã chọn, dịch màn hình, chọn model theo tác vụ và mở mã trong Zed.
- Hiển thị tóm tắt component khi rê chuột và hỗ trợ dải phiên bản Next.js rộng hơn.

### Changed

- Hỗ trợ Node.js từ 22.13.0 trong dòng 22 và từ 24.0.0 trở lên.
- Gắn tag latest cho beta để lệnh cài mặc định nhận bản hiện hành.

### Removed

- Ngừng hỗ trợ Vue và Nuxt. Phạm vi hiện tại gồm React + Vite và Next.js App Router với React.

## [0.1.0-beta.2] - 2026-12-01

### Changed

- CLI dùng Vite của ứng dụng để tránh cài hai bản Vite trong cùng dự án.
- Dùng dải phiên bản cho Vite và các thư viện dùng chung.

### Fixed

- Nhận diện lời gọi Axios qua client được import từ module khác.

## [0.1.0-beta.1] - 2026-12-01

### Added

- Phát hành beta công khai đầu tiên theo MIT dưới scope @sonht113 trên npm.
- Cung cấp Inspector phát triển, ánh xạ JSX, phân tích nguồn, cache và tích hợp AI tùy chọn.
