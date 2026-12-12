# 2D 仿版首页（原样交接，不合并）

- 这是 2026-12-12 在用户电脑上直接改 `cli.js web` 的构建产物得到的 2D 首页仿版，首页场景叫“神经星图”，用 canvas 2D 加 SVG 画，不用 WebGL。
- 新场景的代码都在 `index.html` 里：
  - CSS：第 868–1062 行
  - JS：第 4994–5538 行，导出 `window.ArkNeural`
  - 挂载：第 11057–11059 行
- 版式参考了 neural-creator-dashboard 的思路，没有用它的代码和素材。
- 没有单独的源码文件，只有这份 `index.html`。`text.js` 是它引用的占位文件，里面不含游戏原文。
- `index.html` 的 SHA-256：`62F06CA100CD1B2176B6CD96CF5C93639C96430CF4EACEA289D8122227D7B48E`
