# Browser tooling: Codex và Playwright MCP

## Codex trong repository này

Repo có cấu hình cấp project tại [`.codex/config.toml`](../.codex/config.toml): `@playwright/mcp@0.0.87` chạy qua `npx`, dùng Google Chrome có cửa sổ, profile tạm riêng và viewport `1440×1000`. Artifact tự đặt tên được ghi vào `test-results/playwright-mcp/` (đã được Git ignore). Cần Node.js, `npx`, Google Chrome và mạng cho lần tải MCP package đầu tiên.

Mở Codex ở root repo, cho phép trusted project nếu client yêu cầu và khởi động lại phiên để nạp cấu hình. Kiểm tra:

```sh
codex mcp get playwright --json
```

Chạy `pnpm dev` trong `examples/react-ja`, rồi yêu cầu Codex dùng Playwright MCP mở `http://127.0.0.1:5180` để thử giao diện và inspector. MCP mở browser khi dùng tool và không tự chạy dev server. Cấu hình này không thay đổi quyền AI read-only của DevAnalyst. Xem [Codex MCP](https://developers.openai.com/codex/mcp/) và [Playwright MCP](https://github.com/microsoft/playwright-mcp).

## MCP client khác

MCP là browser controller tùy chọn; DevAnalyst không cần MCP để hoạt động. Phiên demo đã dùng `@playwright/mcp@0.0.85`. Thêm cấu hình sau vào MCP client hỗ trợ `mcpServers`; cần Google Chrome và `pnpm` trên PATH:

```json
{
  "mcpServers": {
    "playwright": {
      "command": "pnpm",
      "args": [
        "dlx",
        "@playwright/mcp@0.0.85",
        "--browser",
        "chrome",
        "--isolated",
        "--viewport-size",
        "1440,1000"
      ]
    }
  }
}
```

MCP mặc định chạy browser có cửa sổ; không thêm `--headless` khi muốn quan sát. Tham khảo [hướng dẫn chính thức Playwright MCP](https://github.com/microsoft/playwright-mcp) cho cấu hình client cụ thể.

Nếu dùng Chromium đã cài cho E2E, lấy executable path từ root repository:

```sh
node --input-type=module -e "import { chromium } from '@playwright/test'; console.log(chromium.executablePath());"
```

Thay cặp `--browser`, `chrome` bằng `--executable-path`, đường dẫn vừa in. Không copy đường dẫn máy khác.

Khởi chạy playground riêng, kết nối lại MCP client, rồi yêu cầu agent dùng `browser_navigate` mở URL. Chạy server stdio một mình chưa mở trang. Có thể dùng prompt:

> Mở http://127.0.0.1:3000 bằng Playwright MCP có cửa sổ. Thử counter, Alt+Click 保存, kiểm tra source/API, mở Order 42 và giữ browser để tôi quan sát.
