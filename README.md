# lottery-tool：抽獎大師

www.casper.tw/lottery-tool/ 的抽籤、抽獎工具。2026 年的新版在 `main` 開發，原地取代 2024 年的舊版（`master`，GitHub Pages）。純前端，Vue 3、Vite、vite-ssg 預先渲染，部署到 Cloudflare Workers Static Assets。名單只在瀏覽器裡處理，不會上傳。

| 頁 | 網址 |
|---|---|
| 抽獎（名單抽獎、號碼 1 到 N、貼上留言） | `/lottery-tool/`（`#list`、`#numbers`、`#comments`）、`/lottery-tool/en/` |
| 轉盤 | `/lottery-tool/wheel/` |
| 分組 | `/lottery-tool/teams/`、`/lottery-tool/en/teams/` |
| 換座位 | `/lottery-tool/seats/`、`/lottery-tool/en/seats/` |

## 本機

Node 22（`.nvmrc`）。

```bash
npm ci
npm run build             # 跟 Workers Builds 同一條：檢查、單元測試、建置、audit
npm run build:preview     # 連還沒審的 en 草稿一起建（不能部署）
npm run check:layout && npm run check:e2e   # 排版與操作測試，要本機有 Chrome
```

在這個 repo 工作要知道的事寫在 `AGENTS.md`。部署只走 git：push `main` 觸發 Workers Builds；`master` 是舊版的回退，不再更動。
