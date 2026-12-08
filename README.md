<p align="center">
  <img src="media/readme/app-icon.png" width="88" height="88" alt="Codex Chat Exporter 应用图标">
</p>

<h1 align="center">Codex Chat Exporter</h1>

<p align="center"><strong>把 Windows 上的 Codex 会话整理成 Markdown</strong></p>

<p align="center">
  <a href="https://github.com/Alice-Marx/codex-chat-history-exporter-win/releases/latest"><img src="https://img.shields.io/github/v/release/Alice-Marx/codex-chat-history-exporter-win?label=Windows%20x64&amp;style=for-the-badge&amp;logo=electron&amp;logoColor=white&amp;color=2456cd" alt="下载 Windows x64 便携版"></a>
  <a href="#quick-start"><img src="https://img.shields.io/badge/Export-Markdown-0e766e?style=for-the-badge&amp;logo=markdown&amp;logoColor=white" alt="Markdown 导出指南"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-6947a3?style=for-the-badge" alt="MIT 许可证"></a>
</p>

项目结束后想留一份对话，或者隔几天回头查 Codex 跑过哪条命令？在 Windows 上打开这个工具，从 ChatGPT Desktop 的本机会话里勾选几条，就能导出带图片的 Markdown。需要复盘时，还可以带上工具轨迹和日志里保留的上下文。

<p align="center">
  <img src="media/readme/desktop-zh.png" alt="中文界面演示。左侧筛选和勾选会话，右侧选择导出模式、子会话附录与目录。" width="100%">
  <br>
  <sub>中文界面 · 演示数据</sub>
</p>

<details>
<summary>🌐 查看 English 界面</summary>

![English 桌面界面，标题和勾选状态保留原样](media/readme/desktop-en.png)

</details>

<a name="quick-start"></a>

## 🚀 快速开始

1. **下载并打开。** 从 [最新 Release](https://github.com/Alice-Marx/codex-chat-history-exporter-win/releases/latest) 下载 Windows x64 便携版 EXE，双击运行，无需安装。
2. **找到要留存的会话。** 按标题、工作目录、更新日期或会话关系筛选。点击主会话旁的 `+N` 可查看它的子会话。
3. **选好模式和目录。** 想把子会话放进同一份归档，就勾选「包含子会话」。点击「导出 Markdown」，再从导出目录中的 `index.md` 打开整批记录。

## 🎛️ 选哪种导出模式

| 模式 | 适合什么时候用 | 默认包含 |
| --- | --- | --- |
| 📖 **阅读版** | 重读对话、整理笔记 | 用户消息、助手回复与图片 |
| 🔍 **审计版** | 回顾做过哪些操作 | 正文、图片、会话信息、消息时间戳与工具轨迹摘要 |
| 🧰 **取证版** | 排障或完整留档 | 正文、图片、会话信息与消息时间戳。完整可用的工具记录和隐藏上下文分文件保存 |

想保留时间戳但省掉工具记录？展开「自定义导出内容」，勾选需要的项目，也可以把组合另存为一个有名字的模式。

## 🗂️ 导出后的目录

下面是一份带图片和子会话的取证版归档。目录内的链接使用相对路径，移动或分享时把整个批次目录一起带上即可。

```text
Codex Export …/
├── index.md
└── 001 为桌面端补上导出入口/
    ├── transcript.md
    ├── child-sessions.md
    ├── tool-trace.md
    ├── hidden-context.md
    └── assets/
        └── a8f632d9b98b5c7120e45f91.png
```

## 💬 常见问题

**会话保存在哪里？** 应用优先读取 `CODEX_HOME`，其次读取 `%USERPROFILE%\.codex`。可以在右侧「目录」换用其他位置。应用会同时读取本机 JSONL 日志和 ChatGPT Desktop 的 SQLite 历史库，导出过程在本机完成。

**为什么取证版有时缺少上下文或图片？** 隐藏上下文取决于本机原始日志里保留了什么。只有 SQLite 历史的会话仍可导出正文和可用的工具记录。找不到原图时，导出文件会在对应位置标明。

**怎样切换中文和 English？** 顶部「界面语言」可以随时切换。首次启动用 Windows 首选语言，简体和繁体中文地区都显示中文。手动选项会保留到下次启动，切换时也会保留当前的筛选、勾选和导出设置。会话标题、聊天正文和自定义模式名使用原文。

## 🛠️ 从源码运行

<details>
<summary>展开开发与打包命令</summary>

在 Windows x64 上使用 Node.js 22.13 或更高版本。安装依赖和 Electron 后即可启动应用。

```powershell
npm ci
npx install-electron
npm start
```

```powershell
npm test
npm run package:win
```

便携版生成在 `release`。如果打包工具下载失败，可用 `npm run package:win:dir` 生成 `release/win-unpacked`，再运行目录中的 `Codex Chat Exporter.exe`。

使用已解压的 Electron Builder NSIS 工具时，把工具包根目录里的 `elevate.exe` 复制到含 `Bin/makensis.exe` 的 `windows` 子目录。将 `ELECTRON_BUILDER_NSIS_DIR` 设为这个子目录，将 `ELECTRON_BUILDER_NSIS_RESOURCES_DIR` 设为工具包根目录。

</details>

采用 [MIT 许可证](LICENSE)。Windows 桌面版基于 [Semtea1/codex-chat-history-exporter](https://github.com/Semtea1/codex-chat-history-exporter/tree/583dbf78dbe75952fafac82e3c1f7d10cea9f382) 的导出设计与部分实现重构。

## ⭐ 支持项目

如果这个项目帮你少折腾了一点时间，欢迎点个 Star 支持一下，也欢迎提交 Issue 和 PR，让脚本变得更好用！

[查看 Stargazers](https://github.com/Alice-Marx/codex-chat-history-exporter-win/stargazers) · [提交 Issue](https://github.com/Alice-Marx/codex-chat-history-exporter-win/issues/new) · [查看 Pull Requests](https://github.com/Alice-Marx/codex-chat-history-exporter-win/pulls)

### 📈 Star History Chart

<a href="https://www.star-history.com/#Alice-Marx/codex-chat-history-exporter-win&amp;type=date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Alice-Marx%2Fcodex-chat-history-exporter-win&amp;type=Date&amp;theme=dark">
    <img src="https://api.star-history.com/svg?repos=Alice-Marx%2Fcodex-chat-history-exporter-win&amp;type=Date" alt="Star History Chart · Codex Chat Exporter" width="100%">
  </picture>
</a>
