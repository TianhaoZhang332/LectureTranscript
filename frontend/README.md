# LectureLive 前端

React、TypeScript、Vite、React Router、Tailwind 和 shadcn/ui。REST 数据由 TanStack Query 管理，实时字幕由 `useReducer` 管理。设计为「工作台 + 黑板全屏」。

## 演示版

```sh
npm install
npm run demo
```

不需要后端、密钥和麦克风，所有数据存在浏览器的 localStorage。用户名 `demo` 自带示例课程，其他用户名从空白开始，密码随意。清除网站数据即可重置。模拟代码在 `src/demo/`，正式构建不包含。

学期、课号、上课时间、归档、修改和删除所需的接口后端尚未实现，目前只有演示版能完整运行。接口要求见[前端交接](../docs/FRONTEND_HANDOFF.md)。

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
| `stt-session.ts` | 管理 AssemblyAI 连接，结合停顿、定稿和下一次开口判断是否等后文 |
| `pause.ts` | 从音频分帧识别实际停顿，只保留近 3 秒的有声和静音标记 |
| `sentences.ts` | 按句界、词间停顿拆分定稿，尽量对齐起止时间 |
| `outbox.ts` | 待保存的句子。先写 localStorage 再提交，收到成功响应才删除 |
| `translation-stream.ts` | 建立 SSE，订阅就绪后补齐一次快照，断线退避重连 |
| `state.ts` | 按 `clientId`、`revision` 合并，按开始时间排序，拼接句只显示一次 |

- 每次连接都重新申请令牌。断线时麦克风保持打开，但断开期间的声音不会补转。
- 断线或暂停时还没定稿的半句也会保存，未完句只显示英文。等待补全期间不会请求翻译模型。
- 工作台和黑板共用课次的 SSE 订阅。结束课次时仍会等最后的译文，处理完即关闭。浏览器离线时暂停重连，恢复后重新订阅和同步。详见[断句与推送](../docs/TRANSLATION.md)及[实测延迟](../docs/LIVE_LATENCY.md)。
- 识别服务的列表参数（`keyterms_prompt`、`language_codes`）必须是 JSON 数组，重复传参会返回 3006。
- 听课中登录失效不会跳走，句子留在本机，重新登录同一账号后自动补存。
