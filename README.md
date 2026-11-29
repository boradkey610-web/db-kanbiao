# DB看表

在浏览器里查看和整理 CSV、TSV 和 Excel（.xlsx、.xls）。支持批量导入、独立切换表格、筛选字段、查看格式化 JSON、转换时间戳、比较记录和导出 CSV。

- Excel 的首个非空行用作表头，多张工作表在文件栏分别显示。单元格中的 JSON 可以格式化展示或切回原文。
- 导入后可以用文件名旁的铅笔改显示名称。
- 文件和显示名称保存在当前浏览器的 IndexedDB。刷新或重新打开同一个站点时可继续查看。
- 文件栏里的移除按钮会删除浏览器内的副本。

## 运行

使用 Node.js 22 和 pnpm。

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm lint
pnpm build
```
