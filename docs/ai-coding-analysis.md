# AI Coding trong DevAnalyst · Đánh giá hiệu suất và đề xuất cải tiến

Ngày 21/12/2026 · Mốc khảo sát [`b6b05d6`](https://github.com/sonht113/dev-analyst/commit/b6b05d60904f69c1ea0ff35140262d610e0cdfda) · **Tài liệu thảo luận**

DevAnalyst có thể bắt đầu một yêu cầu sửa code ngay tại giao diện mà developer đang nhìn thấy. Từ một nút bấm, Inspector có thể xác định vị trí JSX, component, nơi gọi, handler, điều kiện hiển thị và luồng xử lý liên quan. Cơ hội lớn nhất là dùng chính các bằng chứng này để giúp developer chọn đúng chỗ sửa và giảm lượng code phải gửi cho AI.

**Khuyến nghị trước mắt** là giảm thời gian chờ của tác vụ coding, xử lý trường hợp chỉnh tiếp vượt ngân sách và giúp developer chọn phạm vi sửa từ ý định trên UI. Hướng dài hạn là kết hợp chỉnh sửa trực quan với hiểu biết về nghiệp vụ, rồi mới đánh giá nhu cầu dùng agent nhiều file.

> Các phương án, giao diện, mức ưu tiên và lộ trình dưới đây là đề xuất. Chủ dự án vẫn [tạm hoãn phần AI](progress.md#deferred-ai-work--2026-12-21). Tài liệu này không thay đổi quyết định đó, quyền truy cập source, cấu hình mặc định hay phạm vi của bản npm. Các phép đo mới dùng package trong workspace, mã tổng hợp và CLI giả lập. Chưa gọi Claude hoặc Codex thật trong đợt khảo sát này.

## Mục lục

- [Hiện trạng](#1-đánh-giá-tính-năng-sửa-với-ai-hiện-tại) · [Bốn vấn đề hiệu suất và số đo](#2-bốn-vấn-đề-hiệu-suất-cần-ưu-tiên) · [Trải nghiệm sử dụng](#3-trải-nghiệm-sử-dụng-ai)
- [A. Quick Edit](#4-phương-án-a--quick-edit) · [B. Smart Context](#5-phương-án-b--smart-context) · [C. Mức độ phức tạp](#6-phương-án-c--coding-theo-mức-độ-phức-tạp)
- [D. Chỉnh sửa cục bộ](#7-phương-án-d--chỉnh-sửa-cục-bộ-bằng-ast) · [E. Business Diagram](#8-phương-án-e--coding-trực-tiếp-từ-business-diagram) · [F. Nhiều file](#9-phương-án-f--coding-nhiều-file)
- [Chất lượng code](#10-cải-thiện-chất-lượng-code-sau-khi-ai-sửa) · [Phản hồi khi chờ](#11-phản-hồi-trong-lúc-ai-coding) · [So sánh](#12-so-sánh-các-phương-án)
- [Lộ trình](#13-lộ-trình-đề-xuất) · [Chỉ số đánh giá](#14-đo-thành-công-bằng-gì) · [Câu hỏi thảo luận](#15-khuyến-nghị-và-câu-hỏi-thảo-luận)

## 1. Đánh giá tính năng Sửa với AI hiện tại

### 1.1. Năng lực và giới hạn

| Khả năng                              | Hiện trạng                                         | Đánh giá                                               |
| ------------------------------------- | -------------------------------------------------- | ------------------------------------------------------ |
| Chọn element trực tiếp trên UI        | Đã có                                              | Rất tốt                                                |
| Xác định JSX và component             | Đã có                                              | Rất tốt                                                |
| Chọn nơi gọi component, prop, handler | Đã có                                              | Tốt                                                    |
| Chọn Claude Code hoặc Codex           | Đã có                                              | Tốt                                                    |
| Chọn model và effort                  | Đã có                                              | Tốt                                                    |
| Xem trước context gửi AI              | Đã có                                              | Tốt                                                    |
| Xem diff trước khi ghi                | Đã có                                              | Rất tốt                                                |
| Chỉnh sửa tiếp bằng hội thoại         | Đã có                                              | Còn hạn chế khi bản nháp lớn                           |
| So sánh các phiên bản                 | Đã có                                              | Tốt                                                    |
| Áp dụng và hoàn tác                   | Đã có                                              | Rất tốt                                                |
| Tự xác định context tối ưu            | Có bằng chứng tĩnh và ba phạm vi đọc               | Cần cải thiện việc chọn theo yêu cầu                   |
| Tự lựa chọn chiến lược coding         | Chưa có                                            | Developer tự cấu hình                                  |
| Sửa nhiều vị trí trong một file       | Có thể thay đổi nhiều dòng trong một vùng liên tục | Chưa hỗ trợ nhiều vùng độc lập                         |
| Sửa nhiều file                        | Chưa có                                            | Có thể đọc thêm file tham khảo trong phạm vi được phép |
| Kiểm tra TypeScript sau khi AI sửa    | Kiểm tra cú pháp                                   | Chưa kiểm tra kiểu cho bản đề xuất                     |
| Xác minh hành vi sau khi sửa          | Chưa tự động                                       | Cần kiểm thử hành vi riêng                             |
| Tối ưu chi phí từng yêu cầu coding    | Có giới hạn                                        | Chưa tối ưu theo từng loại tác vụ                      |

Các quyết định nền tảng gồm [duyệt trước khi ghi](adr/0045-reviewed-source-edits.md), [model, effort và ngữ cảnh](adr/0046-coding-model-effort-context.md), [khung duyệt trong trang](adr/0047-in-page-source-review.md), [so sánh và chỉnh tiếp](adr/0051-diff-refinement.md) và [chọn vùng sửa](adr/0053-edit-targets.md).

### 1.2. Luồng hiện tại

```text
Developer chọn element
         │
         ▼
Phân tích source bằng AST
         │
         ├── Có thể gọi AI giải thích khi mở rộng và thiếu cache
         ▼
Mở Sửa với AI
         │
         ▼
Chọn vị trí sửa, context, provider, model và effort
         │
         ▼
Nhập yêu cầu → Xem diff
         │
         ▼
Kiểm tra quyền, source và ngân sách
         │
         ▼
Khởi động CLI, kiểm tra khả năng sử dụng và đăng nhập
         │
         ▼
AI trả về toàn bộ đoạn code thay thế
         │
         ▼
Kiểm tra cú pháp → Hiển thị diff
         │
         ├── Chỉnh tiếp → Gọi lại AI
         ├── Từ chối
         └── Áp dụng → HMR → Có thể hoàn tác
```

Luồng hiện tại phù hợp với thay đổi nhỏ. Developer có thể chọn **Đoạn đang chọn**, **Component** hoặc **Mã liên quan** để điều chỉnh phạm vi đọc. Vùng được ghi vẫn là một đoạn liên tục trong một file. CLI chỉ đọc, server xác định vị trí và giữ đề xuất. Developer duyệt tại origin riêng. Trước khi ghi, server kiểm tra lại nguồn và các file tham khảo. Hoàn tác yêu cầu nội dung file còn khớp với kết quả đã ghi.

Khi sửa nghiệp vụ hoặc chỉnh nhiều lượt liên tiếp, các giới hạn về hàng đợi, kích thước bản nháp và phạm vi thay đổi bắt đầu ảnh hưởng đến trải nghiệm.

## 2. Bốn vấn đề hiệu suất cần ưu tiên

### 2.1. Coding có thể phải chờ AI giải thích

**Đã xác minh trong source.** [Nút sửa nhanh](../packages/inspector/src/browser.ts#L812) mở chế độ chi tiết. Sau khi có phân tích tĩnh, [dịch vụ inspection](../packages/server/src/inspection.ts#L772) có thể yêu cầu AI giải thích nếu có bằng chứng phù hợp và không tìm thấy kết quả còn hiệu lực trong bộ nhớ hoặc SQLite.

Các tác vụ AI dùng chung [hàng đợi của router](../packages/ai/src/router.ts#L55). [Cơ chế cấp lượt](../packages/ai/src/process.ts#L36) xử lý yêu cầu đang chờ theo thứ tự đến. [Cấu hình mặc định](../packages/core/src/config.ts#L202) cho phép một yêu cầu chạy đồng thời và đặt thời hạn 60 giây.

```ts
const defaults = {
  concurrency: 1,
  timeoutMs: 60000,
};
```

Một tình huống có thể xảy ra là AI đang dịch nhãn tiếng Nhật khi developer mở trang. Developer chọn một nút, hệ thống yêu cầu giải thích nút đó, rồi developer bấm **Xem diff**. Yêu cầu coding có thể phải xếp sau cả hai tác vụ. Thời gian chờ cũng nằm trong thời hạn của router.

**Phép đo cục bộ.** Trên macOS arm64, Node.js 26.13.1, dùng [Claude CLI giả lập của repository](../tests/active/helpers/claude-fixture.ts) với độ trễ phản hồi 300 ms cho mỗi yêu cầu. Chạy sáu lượt mỗi trường hợp, xen kẽ thứ tự. Khi có hai yêu cầu, gửi Explain ngay trước Coding qua cùng router. Đo từ lúc bắt đầu kịch bản đến khi nhận được đề xuất coding.

| Trường hợp                                | Trung vị |
| ----------------------------------------- | -------: |
| Chỉ chạy coding                           |   484 ms |
| Gửi coding sau Explain, `concurrency = 1` |   984 ms |
| Gửi coding sau Explain, `concurrency = 2` |   491 ms |

```text
Coding độc lập                 ██████████            484 ms
Chờ Explain                    ████████████████████  984 ms
Chạy song song với Explain     ██████████            491 ms
```

Trong thử nghiệm này, coding chờ thêm khoảng 500 ms khi xếp sau Explain với một lượt chạy. Kết quả cho thấy ảnh hưởng của hàng đợi với độ trễ giả lập cố định. Chưa đo tần suất xảy ra tình huống này khi dùng Inspector thực tế hoặc mức tăng tốc với model thật.

**Đề xuất thứ tự ưu tiên** cho các yêu cầu đang chờ.

| Ưu tiên trong hàng đợi | Tác vụ                         |
| ---------------------- | ------------------------------ |
| P0                     | Coding và chỉnh tiếp diff      |
| P1                     | Chat do developer chủ động gửi |
| P2                     | Giải thích phần tử đang chọn   |
| P3                     | Dịch tự động                   |
| P4                     | Phân tích nền                  |

Khi developer bấm trực tiếp **Sửa với AI** từ popup nhỏ, nên chuẩn bị source và context trước, trì hoãn Explain chưa cần thiết. Đổi thứ tự hàng đợi chỉ giúp những tác vụ chưa chạy. Cần tránh để tác vụ nền chờ vô hạn và kiểm tra việc hủy khi đổi selection.

Tăng concurrency có thể giảm chờ trong một số trường hợp nhưng cũng tăng nhu cầu tài nguyên, quota và nguy cơ rate limit. Nên đo trên từng môi trường trước khi thay đổi mặc định.

### 2.2. Mỗi lượt coding phát sinh chi phí khởi động CLI

[Claude adapter](../packages/ai/src/claude.ts#L138) kiểm tra phiên bản, khả năng CLI hỗ trợ và trạng thái đăng nhập trước khi gọi model. [Codex adapter](../packages/ai/src/codex.ts#L129) có quy trình tương ứng và cơ chế riêng theo hệ điều hành. Số liệu dưới đây chỉ áp dụng cho Claude CLI giả lập.

Chạy 21 yêu cầu coding liên tiếp qua router với một đoạn JSX nhỏ, không thêm độ trễ model vào fixture.

| Hoạt động                        | Số lần |
| -------------------------------- | -----: |
| Kiểm tra phiên bản CLI           |     21 |
| Kiểm tra các tùy chọn CLI hỗ trợ |     21 |
| Kiểm tra đăng nhập               |     21 |
| Gửi yêu cầu tạo đề xuất          |     21 |
| **Tổng số lần gọi tiến trình**   | **84** |

Với 20 lượt sau lần đầu, đo riêng `previewEditSources` và `proposeEdit` bằng `performance.now()`. P50 và P95 lấy theo thứ hạng gần nhất.

| Thành phần                             |       P50 |       P95 |
| -------------------------------------- | --------: | --------: |
| Chuẩn bị preview source qua API cục bộ |   0,51 ms |   0,71 ms |
| Tạo đề xuất qua router và CLI giả lập  | 145,06 ms | 151,91 ms |

Phép đo preview chỉ bao gồm API đọc đoạn source đã xác định. Nó chưa bao gồm thời gian tìm vùng JSX bằng worker, truyền qua bridge hay dựng giao diện. Thời gian tạo đề xuất bao gồm các bước của router và provider, chưa tách được chi phí riêng từng tiến trình. Không thể suy ra mức tiết kiệm thời gian chỉ từ số lần gọi CLI.

[Kế hoạch Windows P2](codex-windows-p2-plan.md) cũng ghi nhận chi phí khởi động Codex trên Windows và đề xuất thử nghiệm tiến trình dùng lâu dài.

| Phương án                              | Lợi ích kỳ vọng                | Độ phức tạp |
| -------------------------------------- | ------------------------------ | ----------- |
| Cache phiên bản và khả năng CLI hỗ trợ | Giảm số tiến trình phụ         | Thấp        |
| Dùng chung kết quả kiểm tra đang chạy  | Tránh nhiều tab kiểm tra trùng | Trung bình  |
| Duy trì tiến trình CLI theo phiên      | Giảm chi phí khởi động lặp lại | Cao         |

Ưu tiên thử hai phương án đầu. Cache phải mất hiệu lực khi executable hoặc cấu hình thay đổi, hay khi phát hiện lỗi tương thích. Vẫn phải bảo đảm xác thực tài khoản, kiểm soát quyền và kiểm tra nguồn. Trước khi dùng tiến trình lâu dài cần chứng minh khả năng cô lập giữa các yêu cầu, workspace và tài khoản, cũng như xử lý hủy và khởi động lại.

### 2.3. Chỉnh tiếp có thể thất bại dù bản đầu thành công

**Đã tái hiện bằng thử nghiệm.** [Preview và chuẩn bị yêu cầu](../packages/ai/src/context.ts#L652), [giới hạn provider](../packages/ai/src/options.ts#L30) và [phiên review](adr/0051-diff-refinement.md) sử dụng các giới hạn khác nhau.

| Giới hạn                               | Giá trị ở mốc khảo sát |
| -------------------------------------- | ---------------------: |
| Đoạn source đích                       |    8.192 đơn vị UTF-16 |
| Đoạn tham khảo                         |              Tối đa 12 |
| File cho đích và tham khảo             |               Tối đa 8 |
| Preview các đoạn source đã mã hóa JSON |            11.500 byte |
| `maxInputTokens` mặc định              |                 16.000 |
| `maxOutputTokens` mặc định             |                  2.048 |
| Yêu cầu mỗi phiên chọn                 |                      8 |
| Thời hạn duyệt tính từ v1              |                 5 phút |

```text
Lần đầu     = source gốc + context tham khảo + yêu cầu
Chỉnh tiếp  = source gốc + context tham khảo + bản nháp hiện tại + yêu cầu mới
```

[Hàm chuẩn bị lượt sửa](../packages/ai/src/context.ts#L688) dùng số byte của prompt JSON, chỉ dẫn hệ thống và schema làm ước lượng chặn trên để kiểm tra ngân sách đầu vào. Giá trị này khác số token model thực sự sử dụng. Khi bản nháp được thêm vào, yêu cầu có thể vượt ngân sách dù preview và bản đầu đều hợp lệ.

**Kết quả qua API package và CLI giả lập.** Dùng JSX tổng hợp có một nút và các dòng dữ liệu lặp lại. Bản đầu đổi nhãn, lượt sau yêu cầu thêm thuộc tính `title`. Các kích thước sau đo trên chuỗi source trước khi mã hóa JSON.

| Source đích | Context thêm | Lần đầu    | Chỉnh tiếp     |
| ----------: | -----------: | ---------- | -------------- |
|  4.712 byte |            0 | Thành công | Thành công     |
|  4.712 byte |   4.712 byte | Thành công | Thành công     |
|  5.072 byte |   5.072 byte | Thành công | Vượt ngân sách |
|  5.432 byte |   5.216 byte | Thành công | Vượt ngân sách |
|  7.524 byte |            0 | Thành công | Vượt ngân sách |
|  7.889 byte |            0 | Thành công | Vượt ngân sách |

Tất cả preview ban đầu đều hợp lệ. Bốn lượt chỉnh thất bại trả về `AI_BUDGET_EXCEEDED` trước khi CLI được gọi. Đây là các trường hợp đã quan sát, ngưỡng cụ thể còn phụ thuộc nội dung, ký tự cần escape, chỉ dẫn và kích thước bản nháp.

[Server tăng bộ đếm yêu cầu](../packages/server/src/inspection.ts#L1083) trước khi provider hoàn tất kiểm tra context. Do đó một lần bị chặn cục bộ cũng có thể giảm số lượt còn lại. [Khung duyệt](../packages/server/src/review-chat.ts#L152) giữ bản nháp cũ và hiện thông báo thử lại kèm mã lỗi. Với cùng dữ liệu chắc chắn vượt giới hạn, developer cần hướng xử lý cụ thể hơn.

**Đề xuất**

- Tính riêng ngân sách cho lần đầu và lượt chỉnh tiếp. Dự trù kích thước bản nháp ngay khi preview và tính lại theo bản nháp thực tế trước mỗi lần gửi.
- Cảnh báo khi context quá lớn. Đề xuất bỏ các đoạn tham khảo ít liên quan và cho developer duyệt lại phạm vi.
- Phân biệt số lần thao tác với số lượt gọi provider thực tế. Vẫn giữ giới hạn chống lạm dụng cho các yêu cầu cục bộ.
- Giữ bản nháp hợp lệ gần nhất. Với lỗi chắc chắn lặp lại, hướng dẫn giảm phạm vi hoặc chọn lại đích trước khi thử tiếp.

### 2.4. AI phải sinh lại cả vùng dù chỉ sửa một dòng

[Hợp đồng trả lời](../packages/ai/src/protocol.ts#L38) yêu cầu toàn bộ nội dung thay thế của vùng đích.

```ts
type EditResponse = {
  replacement: string | null;
};
```

Nếu developer chọn một component 150 dòng nằm trong giới hạn rồi yêu cầu “Thêm điều kiện disabled khi chưa chọn đơn hàng”, AI phải sinh lại cả component. Điều này có thể tăng output token, thời gian chờ, nguy cơ vượt giới hạn và nguy cơ đổi định dạng hoặc dòng không liên quan.

Một hướng thử nghiệm là cho phép trả về các thay đổi có cấu trúc.

```json
{
  "changes": [
    {
      "targetId": "attribute-1",
      "expected": "disabled={busy}",
      "replacement": "disabled={busy || !selectedOrder}"
    }
  ]
}
```

Server cấp ID cho các vùng hợp lệ, xác định vị trí, đối chiếu nội dung gốc và revision, từ chối vị trí mơ hồ hoặc chồng lấn, áp dụng thử trong bộ nhớ rồi dựng diff đầy đủ. AI không được tự chọn đường dẫn hoặc tự ghi file.

| Tác vụ                           | Cơ chế đề xuất             |
| -------------------------------- | -------------------------- |
| Đổi một nhãn nhỏ                 | Thay trực tiếp đoạn đích   |
| Sửa một thuộc tính JSX           | Thay đổi có cấu trúc       |
| Sửa một điều kiện                | Thay đổi có cấu trúc       |
| Viết lại một function ngắn       | Thay trực tiếp đoạn đích   |
| Chỉnh nhiều đoạn trong component | Nhiều thay đổi có cấu trúc |

Nên giữ cả hai cơ chế trong thử nghiệm. Đo mức giảm output token cùng tỷ lệ chọn sai đoạn, thiếu context và thay đổi ngoài ý định trước khi quyết định dùng mặc định.

## 3. Trải nghiệm sử dụng AI

Hiện developer phải tự cân nhắc nhiều lựa chọn trước khi sửa.

- Sửa JSX hay định nghĩa component?
- Sửa prop hay nơi gọi?
- Có cần xem handler không?
- Nên chọn Component hay Mã liên quan?
- Dùng Claude Code hay Codex, model nào và mức effort nào?

Những lựa chọn này hữu ích cho người dùng chuyên sâu. Với yêu cầu “Đổi màu nút này sang màu đỏ khi có lỗi”, developer có thể chỉ muốn mô tả kết quả trên giao diện. DevAnalyst có thể dựa vào vị trí được chọn để gợi ý chỗ sửa, phạm vi đọc và cách xử lý phù hợp.

Sáu phương án sau có thể kết hợp. Các ví dụ dùng tên file, vị trí và đoạn code giả định để minh họa thiết kế. Các nhãn trạng thái trong bản phác thảo chỉ được hiển thị trong sản phẩm khi có bằng chứng tương ứng.

## 4. Phương án A — Quick Edit

**Mục tiêu** là giảm số thao tác từ lúc chọn element đến khi nhận được bản sửa. Đây là phương án nên thử đầu tiên về giao diện.

```text
┌───────────────────────────────────────────────┐
│ Sửa với AI                                  × │
│                                               │
│ Button · SaveOrderButton.tsx:42               │
│                                               │
│ Bạn muốn thay đổi gì?                         │
│ ┌───────────────────────────────────────────┐ │
│ │ Disable nút này khi chưa chọn đơn hàng    │ │
│ └───────────────────────────────────────────┘ │
│                                               │
│ [Giao diện] [Nội dung] [Logic] [Sửa lỗi]      │
│                                               │
│ Phạm vi đề xuất                               │
│ ● JSX đang chọn                               │
│   1 đoạn sửa · 2 đoạn tham khảo               │
│                                               │
│ Nhanh · Codex · Low                           │
│                                               │
│ ▸ Tùy chỉnh nâng cao                          │
│                                               │
│                          [Tạo bản sửa →]      │
└───────────────────────────────────────────────┘
```

Thu gọn các lựa chọn kỹ thuật vào phần nâng cao, gợi ý phạm vi theo element và yêu cầu, hiển thị file cùng mức ảnh hưởng. Developer có thể điều chỉnh trước khi gửi. Giữ nguyên cơ chế xem diff, duyệt và hoàn tác.

| Yêu cầu                  | Phạm vi đề xuất                     |
| ------------------------ | ----------------------------------- |
| Đổi chữ 保存 thành 登録  | Text hoặc literal prop              |
| Thêm tooltip             | JSX                                 |
| Đổi màu nút              | JSX hoặc style xác định được        |
| Thêm điều kiện disabled  | JSX và khai báo state liên quan     |
| Sửa sự kiện click        | Handler                             |
| Thay đổi một card cụ thể | Nơi gọi component nếu xác định được |

**Điểm mạnh** là ít thao tác, dễ dùng và tận dụng được kiến trúc hiện có. **Giới hạn** là các tác vụ phức tạp vẫn phụ thuộc vào phạm vi source được cấp phép và vùng có thể sửa.

## 5. Phương án B — Smart Context

**Đây là phương án có giá trị cốt lõi cao nhất cho DevAnalyst.** Hệ thống đã có AST, đồ thị component, ánh xạ JSX, props, handler, callback, luồng API, state, reducer, Business Diagram và bằng chứng về điều kiện hiển thị hoặc thực thi. Có thể tận dụng chúng để chọn context theo yêu cầu coding.

### Ví dụ chọn nút duyệt đơn hàng

```tsx
<Button disabled={!canApprove} onClick={handleApprove}>
  承認
</Button>
```

> Chỉ cho phép duyệt khi tổng tiền nhỏ hơn 10 triệu và người dùng có quyền quản lý.

Chỉ gửi JSX có thể khiến AI thiếu khai báo của `canApprove`. Gửi toàn bộ component có thể đưa thêm nhiều code không liên quan. Nếu có đủ bằng chứng, DevAnalyst có thể đề xuất phạm vi hẹp hơn.

```text
Vùng cần sửa
└── Khai báo canApprove

Bằng chứng liên quan
├── JSX của button
├── Khai báo selectedOrder
├── Kiểu dữ liệu Order
├── Điều kiện phân quyền hiện tại
├── Khai báo currentUser
└── Handler handleApprove
```

Chỉ đề xuất các quan hệ thực sự tìm thấy trong source và thuộc phạm vi được phép. Điều kiện hiển thị hoặc chặn thao tác ở frontend chưa chứng minh quyền thực tế trên backend.

```text
┌──────────────────────────────────────────────┐
│ Context được đề xuất                         │
│                                              │
│ ✎ OrderActions.tsx:48                        │
│   Điều kiện canApprove                       │
│                                              │
│ ☑ OrderActions.tsx:73                        │
│   Button đang chọn                           │
│                                              │
│ ☑ useOrderPermission.ts:21                   │
│   Quyền duyệt đơn                            │
│                                              │
│ ☑ order.ts:12                                │
│   Kiểu dữ liệu Order                         │
│                                              │
│ ☐ orderService.ts:85                         │
│   API duyệt đơn                              │
│                                              │
│ 1 vùng sửa · 3 tham khảo · 3 file            │
│                                              │
│ ▸ Xem chính xác dữ liệu sẽ gửi AI            │
└──────────────────────────────────────────────┘
```

### Thứ tự chọn context đề xuất

1. Đoạn trực tiếp cần thay đổi.
2. Các biến được sử dụng trong đoạn đó.
3. Khai báo và kiểu dữ liệu liên quan.
4. Điều kiện, handler và callback trực tiếp.
5. Component cha hoặc nơi truyền prop.
6. Luồng API hoặc navigation nếu yêu cầu cần đến.
7. Các bằng chứng phụ còn lại trong ngân sách.

Tìm kiếm ban đầu bằng AST và phân tích tĩnh hiện có. Với quan hệ suy luận, ghi rõ mức tin cậy. Khi có nhiều ứng viên hoặc chưa đủ bằng chứng, để developer quyết định. Không tự mở rộng quyền đọc hoặc gửi toàn bộ repository.

Giá trị đối với developer nằm ở việc rút gọn yêu cầu “Trong file OrderActions.tsx, tìm hàm canApprove, kiểm tra hook phân quyền và sửa điều kiện…” thành **“Sửa điều kiện duyệt của nút này”**. Vị trí được chọn cùng bằng chứng tĩnh giúp xác định từ “này” đang chỉ tới đâu.

## 6. Phương án C — Coding theo mức độ phức tạp

Đề xuất ba chế độ để developer điều chỉnh độ sâu xử lý mà vẫn xem được provider, model và effort sẽ sử dụng.

| Tiêu chí        | Nhanh     | Cân bằng             | Chuyên sâu                 |
| --------------- | --------- | -------------------- | -------------------------- |
| Mục đích        | Sửa nhỏ   | Sửa logic            | Nghiệp vụ phức tạp         |
| Effort gợi ý    | Low       | Medium               | High                       |
| Context         | Tối thiểu | Liên quan trực tiếp  | Mở rộng có kiểm soát       |
| Lượt AI dự kiến | 0–1       | 1                    | 1 hoặc nhiều lượt có duyệt |
| Ví dụ           | Text, CSS | Điều kiện, handler   | Refactor, nghiệp vụ        |
| Ưu tiên         | Tốc độ    | Chất lượng và tốc độ | Độ chính xác               |

Đây là giả thuyết thiết kế. Cần benchmark từng model trước khi kết luận về mức effort phù hợp. Trường hợp 0 lượt AI là thao tác cục bộ trong phương án D.

```text
Chế độ coding

● Tự động đề xuất
○ Nhanh
○ Cân bằng
○ Chuyên sâu
```

| Yêu cầu                | Chế độ gợi ý |
| ---------------------- | ------------ |
| Đổi màu button         | Nhanh        |
| Thêm placeholder       | Nhanh        |
| Thêm validation        | Cân bằng     |
| Sửa logic phân quyền   | Chuyên sâu   |
| Refactor callback      | Chuyên sâu   |
| Sửa điều kiện hiển thị | Cân bằng     |

Developer có thể đổi đề xuất trước khi gửi. Sau khi gửi, giữ nguyên provider và model trong phiên duyệt theo [quy tắc ghim đích coding](adr/0066-task-provider-routing.md). Không tự chuyển source sang provider khác khi coding thất bại.

## 7. Phương án D — Chỉnh sửa cục bộ bằng AST

Một số thao tác có thể xử lý xác định nếu AST cho thấy đúng một vị trí an toàn.

- Đổi literal text, `placeholder` hoặc `title`.
- Thêm hoặc thay đổi `aria-label`.
- Thay class tĩnh hoặc giá trị boolean tĩnh.

```text
┌─────────────────────────────────────────┐
│ Chỉnh sửa nhanh                         │
│                                         │
│ Nội dung                                │
│ [保存                                ]  │
│                                         │
│ Tooltip                                 │
│ [注文を保存                          ]  │
│                                         │
│ Class                                   │
│ [btn btn-primary                     ]  │
│                                         │
│ Xử lý cục bộ · Không gọi AI             │
│                                         │
│ [Xem diff]           [Sửa bằng AI]      │
└─────────────────────────────────────────┘
```

Cách này có thể giảm thời gian và chi phí cho những thay đổi thường gặp, đặc biệt trên các màn hình tiếng Nhật như playground hiện tại. Giữ quy trình kiểm tra quyền, xem diff, xác nhận ghi và hoàn tác. Với expression động, component dùng chung hoặc vị trí mơ hồ, quay lại bước chọn phạm vi phù hợp để tránh đổi mọi nơi sử dụng.

## 8. Phương án E — Coding trực tiếp từ Business Diagram

Business đã có thể hiển thị từng bước nghiệp vụ cùng source tương ứng. Một hướng phát triển là để developer chọn bước cần thay đổi ngay trong sơ đồ.

```text
          [Nhấn nút duyệt]
                  │
                  ▼
          [Kiểm tra quyền]
                  │
                  ▼
       [Kiểm tra trạng thái]  ← Developer chọn
                  │
                  ▼
           [Gọi API POST]
                  │
           ┌──────┴──────┐
           ▼             ▼
      [Thành công]    [Thất bại]
```

Khi chọn bước kiểm tra trạng thái, Inspector có thể hiển thị đoạn mã liên quan và các thao tác độc lập.

```text
┌───────────────────────────────────────────┐
│ Kiểm tra trạng thái đơn hàng              │
│                                           │
│ OrderActions.tsx:48                       │
│                                           │
│ if (order.status !== 'pending') {         │
│   return;                                 │
│ }                                         │
│                                           │
│ [Mở Editor] [Hỏi AI] [Sửa bước này]       │
└───────────────────────────────────────────┘
```

> Cho phép cả trạng thái processing được duyệt.

DevAnalyst có thể xác định đoạn code của bước, đối chiếu điều kiện trước và sau, rồi đề xuất phạm vi chỉnh sửa.

| Bước nghiệp vụ | Yêu cầu coding                   |
| -------------- | -------------------------------- |
| Điều kiện      | Thêm trường hợp được phép        |
| Validation     | Kiểm tra thêm dữ liệu bắt buộc   |
| API            | Điều chỉnh payload phía frontend |
| Success        | Thêm thông báo thành công        |
| Error          | Cải thiện xử lý lỗi              |
| Navigation     | Điều chỉnh trang điều hướng      |
| State          | Cập nhật trạng thái sau thao tác |

Ý tưởng này liên quan đến [P1.2 đang tạm hoãn](progress.md#deferred-ai-work--2026-12-21). **Hỏi AI về bước này** và **Sửa code của bước này** có thể dùng chung cơ chế xác định bằng chứng của bước. Yêu cầu coding vẫn cần quyền sửa riêng, kiểm tra selection và revision trên server, cùng quy trình duyệt độc lập. Chọn bước để đọc source không tự gửi yêu cầu AI.

## 9. Phương án F — Coding nhiều file

Ví dụ developer chọn màn hình danh sách đơn hàng và yêu cầu “Thêm chức năng lọc theo khoảng ngày, gồm ngày bắt đầu và ngày kết thúc”.

Trong một dự án React, các file có thể liên quan gồm `OrderFilter.tsx`, `useOrderFilter.ts`, `orderService.ts`, `order.types.ts` và `OrderListPage.tsx`. Việc tìm thấy một file liên quan không đồng nghĩa với việc cần sửa file đó. Luồng hiện tại chỉ sửa một vùng trong một file cho mỗi đề xuất.

### Bước 1. Lập kế hoạch thay đổi

```text
┌─────────────────────────────────────────────────┐
│ Kế hoạch thay đổi                               │
│                                                 │
│ Thêm bộ lọc khoảng ngày                         │
│                                                 │
│ ☑ OrderFilter.tsx                               │
│   Bổ sung hai trường ngày                       │
│                                                 │
│ ☑ useOrderFilter.ts                             │
│   Quản lý trạng thái và validation              │
│                                                 │
│ ☑ orderService.ts                               │
│   Cập nhật tham số truy vấn                     │
│                                                 │
│ ☑ order.types.ts                                │
│   Cập nhật kiểu dữ liệu                         │
│                                                 │
│ ⚠ Chưa xác minh API backend hỗ trợ bộ lọc này   │
│                                                 │
│ [Điều chỉnh]                 [Tạo bản sửa]      │
└─────────────────────────────────────────────────┘
```

### Bước 2. Duyệt toàn bộ thay đổi

```text
┌──────────────────────────────────────────────────┐
│ 4 files changed                 +86  −12         │
├───────────────────┬──────────────────────────────┤
│ OrderFilter.tsx   │                              │
│ useOrderFilter.ts │        Source diff           │
│ orderService.ts   │                              │
│ order.types.ts    │                              │
├───────────────────┴──────────────────────────────┤
│ ✓ Cú pháp hợp lệ                                 │
│ ✓ Không phát hiện lỗi TypeScript mới             │
│ ○ Chưa chạy kiểm thử hành vi                     │
│                                                  │
│ [Từ chối] [Chỉnh tiếp]             [Áp dụng]     │
└──────────────────────────────────────────────────┘
```

Đây là kết quả minh họa cho thiết kế tương lai. Có hai cấp triển khai cần cân nhắc riêng.

### Cấp 1. Nhiều file có kiểm soát

- AST xác định các file và vùng source được phép.
- Developer xác nhận các file liên quan và phạm vi thay đổi.
- AI đề xuất thay đổi có cấu trúc. Server dựng diff trong bộ nhớ.
- Trước khi ghi, kiểm tra toàn bộ source và revision, kể cả nội dung chưa commit.
- Phát hiện xung đột và có cơ chế khôi phục nếu chỉ ghi thành công một phần.

### Cấp 2. Coding Agent

- Tạo môi trường làm việc cô lập.
- AI lập kế hoạch và thực hiện nhiều bước trong giới hạn file, số vòng lặp, thời gian và chi phí.
- Chỉ chạy các kiểm tra được phép, kiểm soát quyền mạng, biến môi trường và đường dẫn.
- Phân tích kết quả, sửa tiếp trong ngân sách và cho phép dừng.
- Developer duyệt kết quả cuối cùng trước khi đưa thay đổi về workspace.

Hướng này đã được đề cập trong [phương án C của ADR 0045](adr/0045-reviewed-source-edits.md). Chưa nên ưu tiên Coding Agent vì quyền thực thi, bảo mật, tài nguyên, chi phí và phục hồi dữ liệu đều cần thiết kế và quyết định riêng.

## 10. Cải thiện chất lượng code sau khi AI sửa

[Server kiểm tra bản đề xuất](../packages/server/src/source-edit.ts#L21) bằng [`validSourceSyntax`](../packages/analyzer/src/instrumentation.ts#L294). Đoạn dưới đây có thể đúng cú pháp dù `currentUser` chưa được khai báo hoặc kiểu dữ liệu của biến thiếu thuộc tính `isManager`.

```tsx
<Button disabled={!currentUser.isManager}>Approve</Button>
```

| Cấp độ | Kiểm tra                             | Đề xuất                      |
| ------ | ------------------------------------ | ---------------------------- |
| L1     | Cú pháp                              | Giữ mặc định                 |
| L2     | Biến chưa khai báo, import và symbol | Tự động trong phạm vi hỗ trợ |
| L3     | TypeScript diagnostics               | Kiểm tra trước khi áp dụng   |
| L4     | Lint                                 | Tùy chọn theo dự án          |
| L5     | Unit test liên quan                  | Tùy chọn có cấp quyền        |
| L6     | Hành vi trên trình duyệt             | Hướng phát triển nâng cao    |

**So sánh lỗi trước và sau** giúp tách lỗi có sẵn trong dự án khỏi lỗi do bản đề xuất gây ra. Ví dụ, một dự án có 15 lỗi TypeScript và bản sửa có 16 lỗi. Cần đối chiếu từng diagnostic để nhận diện lỗi mới, vì một lỗi cũ có thể biến mất cùng lúc với nhiều lỗi mới xuất hiện.

Nếu xác định được một lỗi mới, Inspector có thể hiển thị như sau.

```text
Phát hiện 1 lỗi TypeScript mới

OrderActions.tsx:48

Property 'isManager' does not exist
on type 'User'.

[Chỉnh lại với AI]    [Xem chi tiết]
```

Chỉ chỉnh tiếp dựa trên lỗi khi developer chủ động yêu cầu. Giới hạn số lượt và chỉ gửi diagnostics đã được kiểm tra quyền riêng tư. Việc vượt qua kiểm tra kiểu vẫn cần được bổ sung bằng kiểm thử hành vi phù hợp.

## 11. Phản hồi trong lúc AI coding

[Giao diện hiện tại](../packages/inspector/src/edit-review.ts#L16) hiển thị ba trạng thái chính.

```text
Đang chuẩn bị ngữ cảnh…
AI đang xử lý…
Đang kiểm tra thay đổi…
```

Trong [adapter](../packages/ai/src/claude.ts#L451), trạng thái `thinking` được phát trước khi `converse` hoàn tất kiểm tra CLI và đăng nhập. Developer có thể hiểu rằng model đang suy luận trong khi hệ thống đang chuẩn bị provider.

Nên phân biệt thời gian xếp hàng, chuẩn bị, chờ provider và kiểm tra kết quả. Ví dụ dưới đây minh họa trạng thái khi đã triển khai thêm kiểm tra kiểu.

```text
┌──────────────────────────────────────────────┐
│ Đang tạo bản sửa                             │
│                                              │
│ ✓ Xác định vị trí source                     │
│ ✓ Chuẩn bị 3 đoạn code liên quan             │
│ ✓ Kiểm tra quyền truy cập                    │
│ ✓ Kết nối Codex                              │
│ ● Đang tạo đề xuất                           │
│ ○ Kiểm tra TypeScript                        │
│ ○ Chuẩn bị diff                              │
│                                              │
│ Codex · Medium                    8,4 giây   │
│                                              │
│                                    [Dừng]    │
└──────────────────────────────────────────────┘
```

Chỉ hiển thị những bước runtime xác nhận được. Có thể cho phép thu nhỏ cửa sổ để developer tiếp tục đọc source. Khi selection hoặc source thay đổi, phải hủy hoặc đánh dấu hết hiệu lực theo quy tắc hiện tại.

## 12. So sánh các phương án

Số sao biểu thị mức tác động kỳ vọng từ 1 đến 5 theo đánh giá kỹ thuật. Các mức này chưa được xác nhận bằng benchmark sản phẩm. Cột hiệu suất tập trung vào thời gian chờ và lượng công việc cần thực hiện.

| Phương án                   | Hiệu suất | Trải nghiệm | Chất lượng code | Độ khó         |
| --------------------------- | --------- | ----------- | --------------- | -------------- |
| Ưu tiên hàng đợi coding     | ★★★★★     | ★★★★        | ★★              | Thấp           |
| Cache kiểm tra CLI          | ★★★★      | ★★★         | ★               | Trung bình     |
| Tối ưu ngân sách chỉnh tiếp | ★★★★      | ★★★★★       | ★★★             | Trung bình     |
| Quick Edit                  | ★★★★      | ★★★★★       | ★★★             | Trung bình     |
| Smart Context               | ★★★★      | ★★★★★       | ★★★★★           | Cao            |
| Sửa theo phần thay đổi      | ★★★★★     | ★★★★        | ★★★★            | Cao            |
| Chỉnh sửa cục bộ bằng AST   | ★★★★★     | ★★★★★       | ★★★★            | Trung bình     |
| TypeScript validation       | ★★        | ★★★★        | ★★★★★           | Cao            |
| Coding từ Business Step     | ★★★       | ★★★★★       | ★★★★★           | Trung bình–cao |
| Nhiều file có kiểm soát     | ★★★       | ★★★★★       | ★★★★★           | Rất cao        |
| Coding Agent                | Chưa rõ   | ★★★★★       | Cần kiểm chứng  | Rất cao        |

## 13. Lộ trình đề xuất

> Các mã P0–P3 và mã con dưới đây chỉ dùng để nhóm ý tưởng trong tài liệu này. Chúng độc lập với thứ tự ưu tiên hàng đợi ở mục 2.1 và với [P1.2 về Chat theo Business Step](progress.md#deferred-ai-work--2026-12-21). Chưa có đợt triển khai mới nào được phê duyệt.

### P0 — Tối ưu nền tảng hiện tại

**Mục tiêu** là giảm thời gian chờ và tránh lãng phí lượt AI. Đây là đợt khuyến nghị thực hiện đầu tiên khi có quyết định tiếp tục.

- [ ] P0.1 Đo thời gian từng bước coding.
- [ ] P0.2 Ưu tiên coding trong hàng đợi.
- [ ] P0.3 Trì hoãn Explain khi người dùng mở Quick Edit.
- [ ] P0.4 Cache kết quả kiểm tra khả năng CLI một cách an toàn.
- [ ] P0.5 Xử lý vấn đề ngân sách khi chỉnh tiếp.
- [ ] P0.6 Cải thiện thông báo lỗi và tiến trình.
- [ ] P0.7 Phân biệt số lượt xử lý cục bộ và số lượt gọi provider.

### P1 — Cải thiện cách sử dụng AI

**Mục tiêu** là để developer chọn giao diện và diễn đạt yêu cầu bằng ngôn ngữ tự nhiên.

- [ ] P1.1 Thiết kế lại ô Sửa với AI.
- [ ] P1.2 Gợi ý phạm vi sửa theo ý định.
- [ ] P1.3 Chọn context bằng AST theo phương án Smart Context.
- [ ] P1.4 Thêm chế độ Nhanh, Cân bằng và Chuyên sâu.
- [ ] P1.5 Chỉnh sửa cục bộ cho thao tác đơn giản.
- [ ] P1.6 Hiển thị phạm vi ảnh hưởng và dữ liệu gửi AI.

### P2 — Cải thiện độ chính xác

**Mục tiêu** là giảm số lần cần sửa lại và tăng độ tin cậy trước khi áp dụng.

- [ ] Đề xuất thay đổi có cấu trúc.
- [ ] Hỗ trợ nhiều vùng trong một file.
- [ ] Kiểm tra lỗi TypeScript mới.
- [ ] Chỉnh tiếp dựa trên diagnostics đã chọn.
- [ ] Coding trực tiếp từ Business Diagram.
- [ ] Đánh giá bằng các tình huống thực tế với Claude và Codex khi được phép.

### P3 — Coding nâng cao

**Mục tiêu** là hỗ trợ hoàn thành một yêu cầu nghiệp vụ liên quan nhiều file.

- [ ] Lập kế hoạch thay đổi.
- [ ] Xây dựng context từ nhiều file cho một đề xuất có nhiều vùng ghi.
- [ ] Hiển thị diff theo từng file và cho toàn bộ thay đổi.
- [ ] Kiểm tra và phục hồi thay đổi.
- [ ] Nghiên cứu Coding Agent trong môi trường cô lập.

## 14. Đo thành công bằng gì?

Cần đánh giá đồng thời tốc độ, chi phí và chất lượng. Khi so sánh các phương án, giữ cùng tác vụ và môi trường, ghi rõ provider, model, effort, số mẫu, trạng thái cache và việc dùng fixture hay model thật.

| Chỉ số                  | Mục đích                                       |
| ----------------------- | ---------------------------------------------- |
| Time to first diff      | Thời gian từ lúc bấm gửi đến khi xem được diff |
| Queue wait time         | Thời gian chờ các tác vụ AI khác               |
| CLI startup time        | Chi phí khởi tạo provider                      |
| Input/output tokens     | Lượng token sử dụng để đánh giá chi phí AI     |
| First-pass success rate | Tỷ lệ bản đầu đáp ứng đúng yêu cầu             |
| Refinement count        | Số lượt cần chỉnh tiếp                         |
| Context size            | Lượng source gửi cho AI                        |
| Unrelated changes       | Số thay đổi ngoài ý định                       |
| New TypeScript errors   | Lỗi mới sau đề xuất                            |
| Apply success rate      | Tỷ lệ áp dụng thành công                       |
| Undo success rate       | Khả năng phục hồi                              |

[Benchmark dựng diff đã có](diff-review-plan.md#đo-hiệu-năng) ghi nhận trung vị **1,50 ms** để dựng diff trên Node và **5,6 ms** để đổi bố cục trong Chromium với hai đoạn JSX tiếng Nhật 60 dòng, thay đổi cả 60 dòng. Phép đo đó không bao gồm CLI, mạng hay thời gian vẽ lên màn hình.

Chưa có căn cứ để ưu tiên viết lại phần render diff. Nên đo riêng hàng đợi, CLI, context và lượng code model phải sinh trước. Các phép đo qua API ở mục 2 cũng chưa thay thế phép đo từ nút **Xem diff** đến khi developer thực sự đọc được kết quả.

## 15. Khuyến nghị và câu hỏi thảo luận

### Ba hướng đầu tư đáng ưu tiên

1. **Smart Context.** Giúp AI hiểu đúng vị trí cần sửa, logic liên quan và phạm vi ảnh hưởng. Đây là lợi thế lớn nhất của hệ thống phân tích source hiện tại.
2. **Quick Edit kết hợp tối ưu hiệu suất.** Cho phép chọn element, nhập yêu cầu và nhận bản sửa nhanh. Thao tác đơn giản có thể xử lý cục bộ.
3. **Coding từ Business Diagram.** Cho phép đọc luồng nghiệp vụ, chọn bước cần thay đổi rồi chỉnh code ngay tại đó.

### DevAnalyst nên phát triển AI Coding theo hướng nào?

Ba hướng sản phẩm dưới đây mô tả trải nghiệm đích. Mỗi hướng có thể kết hợp nhiều phương án kỹ thuật trong các mục 4–9.

| Hướng sản phẩm               | Trải nghiệm mong muốn                                                                                 |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| A. Visual Coding Assistant   | Chọn element trên giao diện, mô tả thay đổi và nhận diff nhanh.                                       |
| B. Business Coding Assistant | Hiểu nghiệp vụ, lần theo logic, sửa đúng function, điều kiện, API và state liên quan.                 |
| C. Coding Agent              | Giao một yêu cầu hoàn chỉnh, AI tìm file, lập kế hoạch, sửa nhiều file, chạy kiểm tra và trả kết quả. |

**Đề xuất kết hợp A và B trước, sau đó đánh giá C.** Hai hướng đầu tận dụng được bằng chứng tĩnh đã có và quy trình duyệt hiện tại. Hướng agent cần thêm quyết định về quyền thực thi, chi phí, cô lập môi trường và phục hồi dữ liệu.

Phạm vi khảo sát gồm source, kiến trúc, ADR, [tài liệu kiểm thử](testing.md#reviewed-source-edits) và các phép đo mới với mã tổng hợp trong thư mục tạm. Không có source dự án được gửi đến provider trong các phép đo này. Chất lượng câu trả lời của model thật, tốc độ end-to-end trên bản npm và mức tiết kiệm của từng phương án vẫn cần kiểm chứng.
