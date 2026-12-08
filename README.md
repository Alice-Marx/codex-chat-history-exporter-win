# Codex Chat Exporter for Windows

面向 Windows ChatGPT Desktop 的独立 Electron 应用。打开便携版 EXE，勾选本机会话，选择导出模式和目标目录，再点击「导出 Markdown」。每次导出会新建一个批次目录，从其中的 `index.md` 可打开各会话的 Markdown 和附录。图片随 Markdown 保存在相对路径下，归档时请保留整个导出目录。

| 模式 | 默认内容 |
| --- | --- |
| 阅读版 | 用户消息、助手回复和可读取的图片 |
| 审计版 | 阅读版内容、会话信息、消息时间戳和工具轨迹摘要 |
| 取证版 | 会话信息、完整可用的工具轨迹和本地日志中保留的隐藏上下文，分文件保存 |

可按标题、工作目录或日志路径、更新日期、会话类型和父子关系筛选。开启「包含子会话」后，已选父会话的可用后代会写入附录。同批次显式勾选的这些子会话也会归入附录。展开「自定义导出内容」可调整选项并将其保存为命名模式。

默认数据目录优先使用 `CODEX_HOME`，否则使用 `%USERPROFILE%\.codex`。应用识别 `sessions`、`archived_sessions`、`session_index.jsonl` 和 Desktop 的 SQLite 会话库。SQLite 单独保留的会话可导出正文和可用的工具记录。只有原始日志中保留的隐藏上下文才会出现在取证文件中。无法读取的图片会在对应正文位置标明。数据读取和 Markdown 写入均在本机进行。

「界面语言」提供「跟随系统」「中文」「English」。跟随系统读取 Windows 首选语言列表中的第一项，简体和繁体中文地区均显示中文界面。手动选择在重启后生效。切换语言会保留当前勾选、筛选和导出设置。会话标题、聊天正文和自定义模式名称使用原文。

## 从源码运行与打包

需要 Windows x64 和 Node.js 22.13 或更高版本。

```powershell
npm ci
npx install-electron
npm start
npm test
npm run package:win
```

便携版生成在 `release`。如果 Electron Builder 下载打包工具失败，`npm run package:win:dir` 可以直接生成 `release/win-unpacked`，运行其中的 `Codex Chat Exporter.exe` 即可。使用预先解压的 Electron Builder NSIS 工具时，将工具包根目录的 `elevate.exe` 复制到含 `Bin/makensis.exe` 的 `windows` 子目录，设置 `ELECTRON_BUILDER_NSIS_DIR` 为该子目录，并设置 `ELECTRON_BUILDER_NSIS_RESOURCES_DIR` 为工具包根目录。

项目基于 [Semtea1/codex-chat-history-exporter](https://github.com/Semtea1/codex-chat-history-exporter/tree/583dbf78dbe75952fafac82e3c1f7d10cea9f382) 的导出设计与部分实现重构，保留上游 MIT 许可。
