# LectureLive 前端

React、TypeScript、Vite、React Router、Tailwind 和 shadcn/ui。REST 数据由 TanStack Query 管理，实时字幕由 `useReducer` 管理。设计为「工作台 + 黑板全屏」。

## 本地运行

先按根目录 README 启动数据库和后端（默认 `127.0.0.1:8080`），再执行：

```sh
npm install
npm run dev
```

打开 Vite 显示的 localhost 地址。开发服务器会把 `/api` 代理到后端。麦克风只能在 localhost 或 HTTPS 下使用。

| 变量（可写入 `.env.local`） | 用途 |
| --- | --- |
| `API_TARGET` | 后端地址，默认 `http://127.0.0.1:8080` |
| `VITE_STT_WS_URL` | 识别服务的 WebSocket 地址，用于区域节点或本地模拟 |

`npm test` 运行单元测试，`npm run build` 做类型检查并打包到 `dist/`。

## 实时听课（`src/live/`）

| 文件 | 职责 |
| --- | --- |
| `controller.ts` | 串起麦克风、识别连接和保存，处理暂停、重连与错误 |
| `stt-session.ts` | 一次 AssemblyAI 连接：收发消息、音频时间换算成真实时间、过长的段落主动切开 |
| `sentences.ts` | 把一段定稿拆成句子，并找到每句的开始时间 |
| `outbox.ts` | 待保存的句子。先写 localStorage 再提交，收到成功响应才删除 |
| `state.ts` | 页面状态。按 `clientId` 合并，按时间排序 |

- 每次连接都重新申请令牌。断线时麦克风保持打开，但断开期间的声音不会补转。
- 断线或暂停时还没定稿的半句也会保存。
- 识别服务的列表参数（`keyterms_prompt`、`language_codes`）必须是 JSON 数组，重复传参会返回 3006。
- 听课中登录失效不会跳走，句子留在本机，重新登录同一账号后自动补存。
