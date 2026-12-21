# AI Coding trong DevAnalyst · Đánh giá hiệu suất và đề xuất cải tiến

Ngày 21/12/2026 · Mốc khảo sát [`b6b05d6`](https://github.com/sonht113/dev-analyst/commit/b6b05d60904f69c1ea0ff35140262d610e0cdfda) · **Tài liệu thảo luận**

DevAnalyst có thể bắt đầu một yêu cầu sửa code ngay tại giao diện mà developer đang nhìn thấy. Từ một nút bấm, Inspector có thể xác định vị trí JSX, component, nơi gọi, handler, điều kiện hiển thị và luồng xử lý liên quan. Cơ hội lớn nhất là dùng chính các bằng chứng này để giúp developer chọn đúng chỗ sửa và giảm lượng code phải gửi cho AI.

**Cập nhật workspace ngày 21/12/2026.** [P0](#p0--ổn-định-luồng-sửa-hiện-tại) bổ sung kiểm tra ngân sách, tách số lượt gọi AI, trì hoãn Explain khi mở Quick Edit và đo thời gian từng bước. [P1](#p1--visual-coding) thêm gợi ý phạm vi, sửa literal cục bộ và thử nghiệm một thuộc tính. [P2](#p2--chất-lượng-bản-sửa) thêm cảnh báo TypeScript, sửa nhiều thuộc tính và so sánh ba chế độ bằng CLI giả lập. Các mục 1, 2 và 11 bên dưới mô tả mốc khảo sát ban đầu. Xem [hướng dẫn đang dùng trong workspace](inspector-ui.md#sửa-với-ai).

**Định hướng sản phẩm** là kết hợp Visual Coding với Business Coding. Developer nhập yêu cầu trong Quick Edit. Smart Context dùng bằng chứng tĩnh để gợi ý vùng sửa và các đoạn mã tham khảo. Với thay đổi đơn giản, Inspector có thể dùng AST để tạo diff cục bộ. Sau khi kiểm chứng độ chính xác của việc chọn vùng, có thể mở rộng trải nghiệm này sang từng bước trên Business Diagram. [Lộ trình P0–P5](#13-lộ-trình-đề-xuất) tách sửa nhiều file có kiểm soát khỏi nghiên cứu Coding Agent.

> Chủ dự án đã cho phép triển khai P0, P1 và P2. P3–P5 và [Chat theo bước nghiệp vụ](progress.md#deferred-ai-work--2026-12-21) vẫn là đề xuất. Quyền mới `source.editLiterals` mặc định tắt. Bản npm giữ nguyên. Các phép đo dùng package trong workspace, mã tổng hợp và CLI giả lập.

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

**Ưu tiên tránh tạo yêu cầu thừa trước khi đổi thứ tự hàng đợi.** Khi developer vào thẳng Quick Edit, vẫn chuẩn bị phân tích tĩnh và preview source. Chỉ khởi chạy Explain khi developer mở phần giải thích và cần kết quả mới. Với một lượt chạy đồng thời, Coding vẫn phải chờ nếu Explain đã bắt đầu. Con số 491 ms ở trên đo việc chạy song song, chưa đo hiệu quả của việc đổi thứ tự.

Thứ tự đề xuất cho các yêu cầu **còn đang chờ**, từ cao xuống thấp.

| Ưu tiên trong hàng đợi | Tác vụ                         |
| ---------------------- | ------------------------------ |
| 1                      | Coding và chỉnh tiếp diff      |
| 2                      | Chat do developer chủ động gửi |
| 3                      | Giải thích phần tử đang chọn   |
| 4                      | Dịch tự động                   |
| 5                      | Phân tích nền                  |

Hủy yêu cầu đã mất hiệu lực khi đổi selection. Giữ giới hạn hàng đợi và thời hạn hiện tại, đồng thời tăng dần ưu tiên cho tác vụ chờ lâu để tác vụ nền vẫn có lượt chạy. Khi đo, tách ba trường hợp Explain chưa gửi, đang xếp hàng và đang chạy.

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

[Codex trên Windows](../packages/ai/src/codex.ts#L160) đã tái sử dụng kết quả kiểm tra phiên bản và cờ hỗ trợ qua `windowsCapabilities`. Adapter vẫn kiểm tra đăng nhập mỗi lượt. Nên đo riêng khi cache trống và khi đã có kết quả, rồi so sánh với Claude và Codex trên từng nền tảng được hỗ trợ. [Kế hoạch Windows P2](codex-windows-p2-plan.md) còn đề xuất thử nghiệm tiến trình dùng lâu dài.

| Phương án                              | Lợi ích kỳ vọng                | Độ phức tạp |
| -------------------------------------- | ------------------------------ | ----------- |
| Cache phiên bản và khả năng CLI hỗ trợ | Giảm số tiến trình phụ         | Thấp        |
| Dùng chung kết quả kiểm tra đang chạy  | Tránh nhiều tab kiểm tra trùng | Trung bình  |
| Duy trì tiến trình CLI theo phiên      | Giảm chi phí khởi động lặp lại | Cao         |

Chỉ thử hai phương án đầu ở nơi còn kiểm tra trùng và chi phí đo được đáng kể. Cache phải mất hiệu lực khi executable hoặc cấu hình thay đổi, hay khi phát hiện lỗi tương thích. Vẫn kiểm tra đăng nhập, quyền và nguồn mỗi lượt. Trước khi dùng tiến trình lâu dài cần chứng minh khả năng cô lập giữa các yêu cầu, workspace và tài khoản, cũng như xử lý hủy và khởi động lại.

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

1. Khi preview, ước lượng riêng lần đầu và lượt chỉnh tiếp với giả định bản nháp dài bằng đoạn gốc. Ghi rõ giả định này. Khi đã có bản nháp, dùng đúng nội dung dự định gửi và cùng phép kiểm tra ngân sách với provider.
2. Tách giới hạn thao tác cục bộ khỏi số lượt thực sự gửi yêu cầu tạo đề xuất. Lỗi bị chặn trước khi gọi CLI vẫn chịu giới hạn chống lạm dụng cục bộ. Hiển thị riêng số lượt còn lại và lý do bị chặn.
3. Giữ bản nháp hợp lệ gần nhất nếu lượt mới bị từ chối. Nếu có thể giảm context, đề xuất bỏ từng tham khảo ít liên quan để developer xem lại. Nếu chỉ riêng đích và bản nháp đã quá lớn, hướng dẫn chọn vùng nhỏ hơn.
4. Giữ nguyên phạm vi đã duyệt trong phiên theo [ADR 0051](adr/0051-diff-refinement.md). Khi cần đổi đích hoặc tham khảo, cho developer xem lại bản nháp trước khi quyết định quay về bước chọn phạm vi và tạo đề xuất mới.

Ví dụ thông báo cho trường hợp 7.524 byte, không có tham khảo.

> Chưa gửi yêu cầu chỉnh tiếp. Đoạn gốc và bản nháp vượt ngân sách đầu vào. Bạn có thể tiếp tục xem bản nháp hiện tại hoặc chọn vùng sửa nhỏ hơn để tạo đề xuất mới.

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

Nên thử **Structured Edit** sớm với một thuộc tính hoặc một điều kiện trong một file. So sánh trên cùng tác vụ với cách trả về cả vùng. Đo output token, thời gian tới diff, tỷ lệ chọn sai đoạn, thiếu context và thay đổi ngoài ý định. Chỉ mở rộng sang nhiều vùng sau khi đã kiểm tra các trường hợp ID lạ, source cũ, đoạn trùng nhau và thay đổi chồng lấn.

Phản hồi ngắn hơn có thể giảm chi phí đầu ra. Lượt chỉnh tiếp vẫn có thể vượt ngân sách đầu vào nếu tiếp tục gửi toàn bộ bản nháp. Vì vậy cần xử lý độc lập [lỗi ngân sách](#23-chỉnh-tiếp-có-thể-thất-bại-dù-bản-đầu-thành-công).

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
│ Phạm vi đề xuất                               │
│ ● JSX đang chọn                               │
│   1 đoạn sửa · 2 đoạn tham khảo               │
│                                               │
│ Codex · Medium                                │
│                                               │
│ ▸ Xem dữ liệu gửi AI và tùy chỉnh             │
│                                               │
│                          [Tạo bản sửa →]      │
└───────────────────────────────────────────────┘
```

Developer có thể nhập yêu cầu ngay. **Giao diện**, **Nội dung**, **Logic** và **Sửa lỗi** chỉ là gợi ý tùy chọn. Dùng lại cấu hình coding đã chọn trong phiên, hiển thị rõ provider, model và effort thực tế trước khi gửi. Đưa các điều chỉnh chi tiết vào phần nâng cao.

Cho phép xem chính xác source sẽ gửi và đổi vùng sửa trước khi tạo đề xuất. Nếu có dấu hiệu thay đổi component dùng chung, hiển thị cảnh báo ngay cạnh vùng sửa kể cả khi phần nâng cao đang đóng. Giữ nguyên cơ chế xem diff, duyệt và hoàn tác.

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

**Smart Context là nền tảng đề xuất cho cả Quick Edit và Business Coding.** Hệ thống đã có AST, đồ thị component, ánh xạ JSX, props, handler, callback, luồng API, state, reducer và bằng chứng về điều kiện hiển thị hoặc thực thi. Cần phân biệt ba câu hỏi khi dùng những bằng chứng này.

| Phạm vi                             | Câu hỏi                              | Quy tắc đề xuất                                                                                    |
| ----------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Vùng sửa (Edit target)              | AI được phép đề xuất thay đổi ở đâu? | Server xác nhận ID của vùng hợp lệ trong phiên, quyền sửa và revision.                             |
| Tham khảo (Read context)            | AI cần đọc thêm gì để hiểu yêu cầu?  | Chỉ gửi đoạn được phép mà developer giữ trong preview. Tham khảo không cấp quyền ghi.              |
| Phạm vi ảnh hưởng (Impact Analysis) | Những nơi nào có thể thay đổi theo?  | Liệt kê quan hệ tìm được cục bộ, mức tin cậy và phần chưa biết. Không tự gửi danh sách này cho AI. |

Hiện [server thu thập bằng chứng](../packages/server/src/inspection.ts#L725) và [cấp thêm ID cho vùng đủ điều kiện](../packages/server/src/inspection.ts#L228) qua hai bước riêng. Một khai báo xuất hiện trong tham khảo có thể chưa có ID để sửa. Khi đó Inspector cần giải thích giới hạn và cho chọn lại đích hợp lệ. Chỉ xếp hạng các vùng mà server đã cho phép sửa.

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

Ví dụ này giả định server đã xác nhận khai báo `canApprove` là vùng sửa hợp lệ. Cần kiểm tra cả nơi dùng `canApprove` và điều kiện bên trong `handleApprove`. Nếu hai nơi kiểm tra độc lập, phải chỉ rõ phần yêu cầu chưa được giải quyết bằng một vùng sửa. Điều kiện hiển thị hoặc chặn thao tác ở frontend chưa chứng minh quyền thực tế trên backend.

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

### Phân tích ảnh hưởng trước khi gửi và trước khi ghi

[Cảnh báo phạm vi hiện có](testing.md#reviewed-source-edits) là điểm xuất phát. Với yêu cầu “Đổi tiêu đề của thẻ này”, Inspector nên cho so sánh hai lựa chọn nếu tìm được cả hai.

| Lựa chọn minh họa        | Bằng chứng và ảnh hưởng có thể có                                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Sửa prop tại nơi gọi     | Chỉ đổi biểu thức truyền tiêu đề ở nơi gọi đó. Một nơi gọi nằm trong vòng lặp vẫn có thể tạo nhiều thẻ.           |
| Sửa định nghĩa component | Tìm thấy 4 nơi gọi trong 2 màn hình đã phân tích. Cho mở từng vị trí để xem source. Các nơi gọi động còn chưa rõ. |

Gắn `VERIFIED` cho quan hệ tĩnh có bằng chứng trực tiếp, `INFERRED` cho liên kết suy luận và `UNKNOWN` khi chưa xác định được phạm vi. Hiển thị vị trí, thời điểm phân tích, trạng thái cache và giới hạn tìm kiếm. Nếu nhiều nơi gọi cùng phù hợp, yêu cầu developer chọn. Khi source thay đổi, vô hiệu hóa kết quả cũ và kiểm tra lại trước khi ghi theo [ADR 0053](adr/0053-edit-targets.md).

## 6. Phương án C — Coding theo mức độ phức tạp

Trong phần nâng cao, nên chọn sẵn **Tự động đề xuất**. Developer có thể giữ cấu hình riêng hoặc chọn một trong ba chế độ bên dưới. Chỉ nên thêm các chế độ này khi có số đo cho thấy lợi ích so với việc dùng lại cấu hình coding trong phiên.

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

Nên thử trước với văn bản tĩnh và thuộc tính có giá trị cố định. Developer nhập giá trị mới vào ô tương ứng. Server kiểm tra lại nút AST, mã hóa giá trị đúng cú pháp JSX và chỉ thay vùng đã chọn trong bộ nhớ. Kiểm tra cả dấu nháy, dấu ngoặc, ký tự tiếng Nhật và khoảng trắng. Giữ quy trình kiểm tra quyền, xem diff, xác nhận ghi và hoàn tác.

Với expression động, component dùng chung hoặc vị trí mơ hồ, dừng để chọn lại phạm vi. Chỉ chuyển sang AI khi developer chủ động chọn và đủ quyền. Đo riêng số yêu cầu tạo bản sửa gửi tới provider, vì tác vụ dịch của trang có thể chạy độc lập.

**Quyết định của chủ dự án cho P1.** [Quyền sửa literal cục bộ](configuration.md#local-literal-edits) mặc định tắt và hoạt động độc lập với AI. Server kiểm tra lại đường dẫn, vùng AST và revision. Quyền này không cấp quyền gửi source.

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

### Xem trước thay đổi của điều kiện

Giả sử bản nháp đổi điều kiện trả về sớm thành `order.status !== 'pending' && order.status !== 'processing'`. Với hai biểu thức đơn giản này, có thể đối chiếu từng giá trị ngay trong khung duyệt.

| Giá trị minh họa của `order.status` | Trước sửa  | Sau sửa     |
| ----------------------------------- | ---------- | ----------- |
| `pending`                           | Đi tiếp    | Đi tiếp     |
| `processing`                        | Trả về sớm | **Đi tiếp** |
| `completed`                         | Trả về sớm | Trả về sớm  |
| `cancelled`                         | Trả về sớm | Trả về sớm  |

“Đi tiếp” chỉ mô tả kết quả tại nhánh `if` đang xét. Quyền trên server, các điều kiện khác và kết quả API vẫn chưa được xác minh. Tính bảng từ AST của source gốc và bản nháp đã kiểm tra, không thực thi mã dự án. Với lời gọi hàm hoặc dữ liệu động chưa phân tích được, ghi `UNKNOWN` và dẫn tới source. Tính lại khi đổi bản nháp.

### Các bước có thể hỗ trợ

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

### F1. Nhiều file có kiểm soát

Nên kiểm chứng đề xuất nhiều vùng trong một file trước. [Cơ chế ghi hiện tại](../packages/server/src/source-edit.ts#L63) kiểm tra và khóa theo từng file trong tiến trình. Nếu file thứ ba xung đột sau khi hai file đầu đã ghi, cần xác định được file nào đã đổi và file nào còn có thể khôi phục an toàn.

- AST xác định các file và vùng source được phép.
- Developer xác nhận các file liên quan và phạm vi thay đổi.
- AI đề xuất thay đổi có cấu trúc. Server dựng diff trong bộ nhớ.
- Trước khi ghi, kiểm tra toàn bộ source và revision, kể cả nội dung chưa commit.
- So sánh diagnostics trên toàn bộ bản nháp trong bộ nhớ. Khi bỏ một file khỏi kế hoạch, tính lại phụ thuộc và yêu cầu duyệt lại diff.
- Nếu ghi dở, dừng và báo trạng thái từng file. Chỉ khôi phục file còn khớp với nội dung vừa ghi. Bảo toàn chỉnh sửa xen giữa của developer, kể cả khi hoàn tác.

### F2. Coding Agent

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

Ưu tiên thử L2 và L3 ngay với đề xuất một file, trước khi mở rộng sang Business Diagram và nhiều file. Dùng cùng cấu hình TypeScript và cùng phiên bản các file liên quan để kiểm tra source gốc rồi thay nội dung bằng bản nháp trong bộ nhớ. Đối chiếu mã lỗi, file, nội dung và vị trí đã điều chỉnh theo diff. Nếu thiếu phụ thuộc, hết thời gian hoặc chỉ kiểm tra được một phần, hiển thị rõ phạm vi chưa kiểm tra.

Ví dụ khi xác định được một lỗi mới.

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

Điểm trên thang 10 thể hiện nhận định về giá trị kỳ vọng đối với developer. Thứ tự thử nghiệm còn phụ thuộc vào rủi ro và bằng chứng cần có. Chẳng hạn, sửa từ Business Diagram có giá trị cao nhưng cần kiểm chứng liên kết giữa bước và source trước. Các điểm này chưa được đo bằng benchmark sản phẩm.

| Phương án                   | Giá trị kỳ vọng | Độ khó     | Giai đoạn | Câu hỏi cần kiểm chứng                                                        |
| --------------------------- | --------------: | ---------- | --------- | ----------------------------------------------------------------------------- |
| A. Quick Edit               |            9/10 | Trung bình | P1        | Developer có đến được diff đúng với ít thao tác hơn?                          |
| B. Smart Context            |           10/10 | Cao        | P1        | Có chọn đúng vùng và giảm source gửi đi mà vẫn đủ bằng chứng?                 |
| C. Chế độ theo độ phức tạp  |            7/10 | Trung bình | P2        | Chế độ gợi ý có cải thiện chất lượng hoặc chi phí so với cấu hình đã chọn?    |
| D. Sửa cục bộ bằng AST      |            9/10 | Trung bình | P1        | Thao tác tĩnh có tạo đúng diff mà không gọi AI để sửa?                        |
| E. Sửa từ Business Diagram  |           10/10 | Cao        | P3        | Bước đã chọn có trỏ đúng điều kiện, kể cả sau HMR?                            |
| F1. Nhiều file có kiểm soát |            8/10 | Rất cao    | P4        | Có thể duyệt và phục hồi cả nhóm thay đổi khi một file xung đột?              |
| F2. Coding Agent            |            6/10 | Rất cao    | P5        | Giá trị tăng thêm so với F1 có đủ để đầu tư cho cô lập và kiểm soát thực thi? |

## 13. Lộ trình đề xuất

> P0–P5 chỉ nhóm các đề xuất trong tài liệu này. [P1.2 về Chat theo Business Step](progress.md#deferred-ai-work--2026-12-21) giữ nguyên mã và trạng thái tạm hoãn trong nhật ký dự án. Các tiêu chí dưới đây dùng để đánh giá từng thử nghiệm khi được phép. P0, P1 và P2 đã được phê duyệt.

### P0 — Ổn định luồng sửa hiện tại

- [x] Đo riêng thời gian xếp hàng, chuẩn bị context, khởi động CLI, chờ provider, kiểm tra và hiển thị diff. Đồng bộ thông báo tiến trình với sự kiện thực tế.
- [x] Ước lượng ngân sách cho lần đầu và lượt chỉnh tiếp, tách bộ đếm cục bộ khỏi lượt gọi provider và giữ bản nháp khi bị chặn.
- [x] Trì hoãn Explain khi vào thẳng Quick Edit, sau đó thử ưu tiên Coding trong hàng đợi. Kiểm tra hủy và thời hạn trước khi cân nhắc tăng concurrency.

**Cách kiểm chứng.** Chạy lại sáu trường hợp ở [mục 2.3](#23-chỉnh-tiếp-có-thể-thất-bại-dù-bản-đầu-thành-công). Với yêu cầu bị chặn, xác nhận CLI chưa chạy, số lượt gọi provider còn nguyên và developer có thể quay về bản nháp. So sánh thời gian chờ khi Explain chưa gửi, đang chờ và đã chạy.

**Kết quả P0 trên Windows.** [ADR 0068](adr/0068-coding-priority-and-budget.md) mô tả cách tính lượt, tiến trình và giới hạn. Trong sáu ca JSX có thuộc tính lặp, cả sáu lần tạo bản đầu đều thành công. Hai lượt chỉnh tiếp thành công và bốn lượt bị chặn trước khi khởi chạy CLI. Chromium xác nhận bản nháp hợp lệ gần nhất và số lượt AI được giữ nguyên khi vượt ngân sách. Vẫn cần chọn lại phạm vi nếu bản nháp quá lớn. Xem [các ca kiểm thử](testing.md#reviewed-source-edits).

Đo qua router với Node 24.22.1, pnpm 10.33.0, một lượt chạy đồng thời và CLI Claude giả lập trễ 300 ms. Mỗi trường hợp chạy ba lần, luân phiên thứ tự. Bảng ghi trung vị thời gian từ khi Coding vào router đến khi bắt đầu chuẩn bị context, cùng thứ tự hoàn tất quan sát được cả ba lần.

| Khi gửi Coding                    | Thứ tự hoàn tất         | Chờ trung vị |
| --------------------------------- | ----------------------- | -----------: |
| Không gửi Explain, hàng đợi trống | Coding                  |       0,2 ms |
| Dịch đang chạy, Explain đang chờ  | Dịch → Coding → Explain |     971,7 ms |
| Explain đang chạy                 | Explain → Coding        |     967,4 ms |

Coding vượt được Explain đang chờ. Trong hai trường hợp cuối, Coding vẫn phải chờ tác vụ giữ lượt chạy. Phép đo dùng ít mẫu và có tác vụ kiểm thử khác chạy đồng thời. Chưa đo độ trễ model thật hoặc thời gian từ click đến màn hình trong bảng này.

### P1 — Visual Coding

- [x] Kết hợp Quick Edit với Smart Context. Gợi ý vùng sửa theo ý định, cho xem tham khảo, dữ liệu gửi AI và phạm vi ảnh hưởng.
- [x] Thử sửa literal bằng AST, giữ quy trình duyệt và hoàn tác. Quyết định riêng về quyền sửa khi AI tắt.
- [x] Thử Structured Edit trên một thuộc tính. Tối ưu cache kiểm tra CLI theo provider và nền tảng nếu số đo P0 cho thấy chi phí đáng kể.

**Cách kiểm chứng.** Dùng cùng component ở nhiều vị trí JSX và trong danh sách lặp. Kiểm tra cả trường hợp phải hỏi lại. Đối chiếu preview với dữ liệu thực sự gửi qua CLI giả lập. Với sửa cục bộ, xác nhận không phát sinh yêu cầu AI cho bản sửa.

**Kết quả thử nghiệm trong workspace.** [ADR 0069](adr/0069-visual-coding.md) mô tả hai quyền độc lập. Quick Edit dùng từ khóa tiếng Việt, Anh và Nhật để gợi ý vùng có sẵn và tham khảo liên quan. Developer quyết định có dùng gợi ý hay chọn lại. Inspector hiển thị JSON của lượt gửi đầu và tối đa bốn nơi gọi trong phần tử cha đủ điều kiện. Chưa suy ra được mọi nơi dùng trong dự án.

- Bật `source.editLiterals` để sửa một nút chữ hoặc thuộc tính chuỗi đã có. Chromium kiểm tra quyền này khi tắt AI, ký tự đặc biệt, xác nhận ghi và hoàn tác. CLI giả lập không nhận lần gọi nào trong ca React + Vite. Danh sách `.map()` trong ca thử không được cấp quyền sửa riêng từng dòng.
- Structured Edit là tùy chọn cho một thuộc tính. Chromium chọn đúng `title` trong ba nơi gọi, kiểm tra JSON preview trùng với stdin của CLI và chỉ đổi nơi đã duyệt. Bộ kiểm thử bao gồm cả ID lạ, giá trị cũ sai, khóa đường dẫn thừa và hai thay đổi trùng nhau.
- Trên Windows, chỉ lưu kết quả kiểm tra phiên bản và cờ Claude thành công trong tối đa 60 giây cho cùng provider và executable. Mỗi yêu cầu vẫn xác thực lại. Chưa thay đổi cách kiểm tra Codex hoặc macOS.

Đo trên Windows với Node 24.22.1 và CLI Claude giả lập không thêm độ trễ. Sau một lượt làm nóng, chạy năm vòng, mỗi vòng tạo một provider mới rồi luân phiên thứ tự hai chế độ trên provider đã làm nóng. Cùng sửa `title="保存"` thành `title="確認"`. Đo từ khi gọi provider đến khi tạo xong diff trong bộ nhớ, không gồm thời gian hiển thị trên trình duyệt.

| Chế độ                                   | Khởi động CLI trung vị | Tới diff trung vị | JSON phản hồi mẫu |
| ---------------------------------------- | ---------------------: | ----------------: | ----------------: |
| Trả nguyên thuộc tính, provider mới      |                 469 ms |            637 ms |           34 byte |
| Trả nguyên thuộc tính, dùng lại provider |                 172 ms |            352 ms |           34 byte |
| Structured Edit, dùng lại provider       |                 149 ms |            295 ms |           89 byte |

Cả 16 lượt đều kiểm tra đăng nhập, 6 lượt cần chạy `--help`. Với thuộc tính ngắn này, thêm ID và giá trị gốc làm phản hồi lớn hơn. Mẫu nhỏ, có kiểm thử khác chạy đồng thời và fixture trả số token cố định. Chưa thể kết luận về tốc độ model thật, chi phí token, tỷ lệ chọn sai hay thiếu context trong dự án thực tế.

### P2 — Chất lượng bản sửa

- [x] So sánh symbol và TypeScript diagnostics trước và sau trên bản nháp trong bộ nhớ. Chỉ gửi lỗi đã chọn để chỉnh tiếp khi developer yêu cầu.
- [x] Mở rộng Structured Edit sang nhiều vùng trong một file sau khi kiểm chứng trường hợp một vùng.
- [x] So sánh các chế độ Nhanh, Cân bằng và Chuyên sâu với cấu hình hiện tại bằng CLI giả lập cho từng provider.
- [ ] Đánh giá riêng Claude và Codex bằng tác vụ thực tế khi được phép.

**Cách kiểm chứng.** Tạo trường hợp một lỗi cũ biến mất và một lỗi mới xuất hiện. Kiểm tra phát hiện lỗi mới dù tổng số lỗi giữ nguyên. Từ chối toàn bộ đề xuất có vùng chồng lấn hoặc sai revision.

**Kết quả trong workspace.** Theo [ADR 0070](adr/0070-draft-quality.md), lỗi TypeScript mới hoặc kết quả chưa đầy đủ chỉ tạo cảnh báo. Chủ dự án chọn tiếp tục cho duyệt thủ công. Sai cú pháp, sai quyền, sai revision hoặc vùng chồng lấn vẫn chặn ghi.

- Worker so sánh symbol và lỗi của file sửa trên cùng tập phụ thuộc được phép. Khi thay `user.oldName` bằng `user.newName`, tổng lỗi vẫn là hai nhưng phát hiện một lỗi mới và một lỗi đã hết. Phạm vi kiểm tra thiếu thư viện chuẩn, kiểu từ package và các file khác dùng định nghĩa vừa sửa.
- Chromium xác nhận bản nháp có hai lỗi mới vẫn cho duyệt. Khi chọn một lỗi và gửi yêu cầu chỉnh tiếp, CLI chỉ nhận thêm mã và vị trí tương đối của lỗi đó. Khôi phục bản cũ xóa lựa chọn. Bản còn hai lỗi đã được duyệt, ghi và hoàn tác thành công trong dự án thử nghiệm.
- Structured Edit hỗ trợ một đến bốn thuộc tính chuỗi tĩnh trong cùng file. Chromium xác nhận sửa hai thuộc tính, giữ nguyên phần còn lại và hoàn tác cả nhóm.

**[Phép đo có kiểm soát](testing.md#reviewed-source-edits) trên Windows.** Cùng yêu cầu đổi nhãn `保存` thành `確認`, cùng phản hồi cố định. Dùng cấu hình mặc định của fixture cho dòng hiện tại. Ba dòng còn lại chọn cùng model với từng provider và thay đổi effort cùng số tham khảo. Sau một lượt làm nóng mỗi provider, chạy bốn vòng đảo thứ tự và lấy trung vị thời gian gọi `proposeEdit`.

| Chế độ     | Effort | Tham khảo | JSON người dùng | Claude giả lập | Codex giả lập |
| ---------- | ------ | --------: | --------------: | -------------: | ------------: |
| Hiện tại   | medium |         0 |         94 byte |         275 ms |      452,5 ms |
| Nhanh      | low    |         0 |         94 byte |       286,5 ms |        452 ms |
| Cân bằng   | medium |         1 |        130 byte |       243,5 ms |        422 ms |
| Chuyên sâu | high   |         2 |        167 byte |       263,5 ms |      440,5 ms |

Các số đo chưa bao gồm kiểm tra bản nháp và hiển thị diff. Cỡ mẫu nhỏ và thời gian dao động. Phản hồi cố định không cho biết chất lượng, số token tính phí hay tốc độ suy luận thật. Giữ bộ chọn hiện tại và chưa thêm chế độ tự động.

### P3 — Business Coding

- [ ] Xác minh bước, selection và revision trên server. Tách thao tác đọc source, hỏi AI và đề xuất sửa.
- [ ] So sánh điều kiện trước và sau trong phạm vi AST hỗ trợ. Dẫn về source khi chưa đủ bằng chứng.

**Cách kiểm chứng.** Dùng hai bước cùng gọi một handler và một bước vừa thay đổi sau HMR. Kiểm tra không gửi nhầm ngữ cảnh giữa các bước và không tự gọi AI khi chỉ đọc sơ đồ.

### P4 — Nhiều file có kiểm soát

- [ ] Duyệt kế hoạch, các vùng sửa và diff theo từng file. Kiểm tra TypeScript trên toàn bộ đề xuất.
- [ ] Kiểm tra xung đột, lưu trạng thái ghi từng file và hỗ trợ phục hồi có điều kiện.

**Cách kiểm chứng.** Mô phỏng hai tình huống độc lập. Lần đầu, gây lỗi sau khi ghi một phần các file. Lần sau, để developer lưu thêm thay đổi trước khi hoàn tác. Đối chiếu nội dung từng file trước và sau khi phục hồi, kể cả thay đổi chưa commit.

### P5 — Nghiên cứu Coding Agent

- [ ] Xác định tác vụ F1 chưa giải quyết được và so sánh lợi ích dự kiến với chi phí thực thi.
- [ ] Đánh giá riêng quyền chạy lệnh, cô lập workspace, giới hạn mạng, thời gian, chi phí, hủy và phục hồi.

**Cách kiểm chứng.** Nếu có phê duyệt nghiên cứu riêng, dùng môi trường cô lập để thử dừng giữa chừng và kiểm tra workspace gốc vẫn nguyên vẹn trước khi duyệt. CLI trong luồng đề xuất hiện tại vẫn chỉ đọc.

## 14. Đo thành công bằng gì?

Cần đánh giá đồng thời tốc độ, chi phí và chất lượng. Khi so sánh các phương án, giữ cùng tác vụ và môi trường, ghi rõ provider, model, effort, số mẫu, trạng thái cache và việc dùng fixture hay model thật.

| Chỉ số                  | Mục đích                                                             |
| ----------------------- | -------------------------------------------------------------------- |
| Time to first diff      | Thời gian từ lúc bấm gửi đến khi xem được diff                       |
| Queue wait time         | Thời gian chờ các tác vụ AI khác                                     |
| CLI startup time        | Chi phí khởi tạo provider                                            |
| Input/output tokens     | Lượng token sử dụng để đánh giá chi phí AI                           |
| First-pass success rate | Tỷ lệ bản đầu đáp ứng đúng yêu cầu                                   |
| Target accuracy         | Tỷ lệ gợi ý đầu tiên chọn đúng vùng sửa trên các ca có đích xác định |
| Refinement success rate | Tỷ lệ yêu cầu chỉnh tiếp tạo được bản nháp mới đáp ứng yêu cầu       |
| Refinement count        | Số lượt cần chỉnh tiếp                                               |
| Context size            | Lượng source gửi cho AI                                              |
| Unrelated changes       | Số thay đổi ngoài ý định                                             |
| New TypeScript errors   | Lỗi mới sau đề xuất                                                  |
| Apply success rate      | Tỷ lệ áp dụng thành công                                             |
| Undo success rate       | Khả năng phục hồi                                                    |

### Đo độ chính xác khi chọn vùng

Trước khi chạy, ghi rõ ý định, vị trí JSX, tập vùng sửa chấp nhận được và những nơi phải giữ nguyên cho từng ca. Ví dụ, “đổi nhãn của thẻ thứ hai” và “đổi nhãn mặc định của mọi thẻ” cần hai đáp án khác nhau dù developer bấm cùng một element.

- Với ca có đích xác định, chia số gợi ý đầu tiên đúng cho tổng số ca đó. Tính cả ca không đưa ra gợi ý vào mẫu số. Ghi riêng số lần developer phải đổi đích.
- Với ca mơ hồ, đo riêng tỷ lệ yêu cầu chọn lại và số lần hệ thống tự chọn sai. Kiểm tra cả nơi gọi lặp, prop động và source đổi sau HMR.
- Chấm chất lượng diff độc lập với độ chính xác khi chọn vùng. Kiểm tra yêu cầu chính lẫn các vị trí phải giữ nguyên. Với lượt chỉnh tiếp, tách lỗi ngân sách cục bộ, lỗi provider và bản nháp chưa đạt yêu cầu.

Chạy cùng bộ ca trên React + Vite và Next.js + React với webpack và Turbopack, báo cáo riêng từng cấu hình. Dùng fixture để kiểm tra luồng và quyền. Chỉ đánh giá chất lượng model thật trên các lượt được phép. Khi báo cáo độ trễ, ghi số mẫu, p50, p95 và số lần thất bại. Chỉ thu thập số đo và mã trạng thái được phép, không ghi source, yêu cầu của developer hay dữ liệu runtime.

### Mốc đo phần hiển thị diff

[Benchmark dựng diff đã có](diff-review-plan.md#đo-hiệu-năng) ghi nhận trung vị **1,50 ms** để dựng diff trên Node và **5,6 ms** để đổi bố cục trong Chromium với hai đoạn JSX tiếng Nhật 60 dòng, thay đổi cả 60 dòng. Phép đo đó không bao gồm CLI, mạng hay thời gian vẽ lên màn hình.

Chưa có căn cứ để ưu tiên viết lại phần render diff. Nên đo riêng hàng đợi, CLI, context và lượng code model phải sinh trước. Các phép đo qua API ở mục 2 cũng chưa thay thế phép đo từ nút **Xem diff** đến khi developer thực sự đọc được kết quả.

## 15. Khuyến nghị và câu hỏi thảo luận

**Ưu tiên kết hợp Visual Coding và Business Coding qua Smart Context.** Quick Edit và sửa cục bộ bằng AST phục vụ thay đổi hằng ngày. Với yêu cầu nghiệp vụ, developer có thể bắt đầu từ một bước trên sơ đồ và dùng cùng quy trình chọn vùng, kiểm tra tác động và duyệt diff. Nhu cầu sửa nhiều file cần được đánh giá trước khi cân nhắc thêm quyền thực thi cho agent.

```text
Chọn element hoặc bước nghiệp vụ
             ↓
Xác định vùng sửa, tham khảo và phạm vi ảnh hưởng
             ↓
Chọn cách tạo đề xuất
    ├── AST cục bộ khi thao tác xác định được
    └── AI khi developer yêu cầu và đủ quyền
             ↓
Kiểm tra bản nháp và xem diff
             ↓
Duyệt → Kiểm tra lại source → Áp dụng → Có thể hoàn tác
```

### Câu hỏi cần quyết định trước khi mở rộng

1. Với liên kết `INFERRED`, developer cần xem bằng chứng nào để phân biệt một nơi gọi với định nghĩa dùng chung?
2. Những tác vụ nào vẫn cần agent sau khi đã có kế hoạch nhiều file, kiểm tra và hoàn tác có kiểm soát?

Phạm vi khảo sát gồm source, kiến trúc, ADR, [tài liệu kiểm thử](testing.md#reviewed-source-edits) và các phép đo mới với mã tổng hợp trong thư mục tạm. Không có source dự án được gửi đến provider trong các phép đo này. Chất lượng câu trả lời của model thật, tốc độ end-to-end trên bản npm và mức tiết kiệm của từng phương án vẫn cần kiểm chứng.
