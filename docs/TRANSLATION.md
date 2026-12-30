# 课堂断句与英译中

**采用 B + C。** 浏览器用逐词时间和实际停顿决定何时请求定稿，后端用英文规则决定何时值得翻译。英文先存，半句等后文。只有翻译环节调用 DeepSeek Flash 或备用的 GPT-6 Luna。译文通过 SSE 送达。见[端到端联调与逐句数据](LIVE_LATENCY.md)。

## 同一段话在系统里的变化

假设老师在条件和结论之间停顿，识别服务提前加了句号。

| 时间 | 新提交的英文 | 保存结果 | 本次新增的翻译任务 |
| --- | --- | --- | --- |
| 00:01 | If the queue is empty. | 第 1 段为 `INCOMPLETE`，只显示英文 | 0 |
| 00:04 | we need to. | 第 1 段并入第 2 段，第 2 段仍为 `INCOMPLETE` | 0 |
| 00:06 | return zero. | 前两段都指向第 3 段，末段入队 | 1 |
| 00:07 | 重发同一批 UUID | 原文、时间、任务数不变 | 0 |

实际发给模型的英文为 *If the queue is empty, we need to return zero.* 原始的三个英文片段原样保留，中文只写在最后一段，例如“如果队列为空，就返回零。” 详情和搜索结果中的 `translationTargetId` 指向整句译文所在段的数字 ID。用原始时间回看和导出时，中文只出现一次。

## 浏览器如何断句（C）

1. [识别连接](../frontend/src/live/stt-session.ts)使用 AssemblyAI STT-3.7 的 `balanced` 模式。[停顿检测](../frontend/src/live/pause.ts)对送往识别服务的音频按约 20 ms 计算音量，只保留最近 3 秒的有声或安静标记。当前轮已有至少 3 个带时间的词、累计有声至少 800 ms、尾部安静至少 260 ms 时，请求一次 [ForceEndpoint](https://www.assemblyai.com/docs/streaming/message-sequence)。此时仍等识别服务定稿，避免把不断变化的文字直接送译。
2. [分句器](../frontend/src/live/sentences.ts)在同一次定稿内按英文句界拆分，保护常见缩写和小数。词与文本可对齐时，记录每段绝对起止时间。内部词间隔达到 800 ms 且前后词数足够时允许再拆一段。格式化数字等导致无法对齐时不猜词间停顿，省略结束时间。逐词时间仅在浏览器内处理。
3. 有明确句末标点的定稿立即提交。缺句号且有词尾时间时，因短停顿主动定稿或已测到至少 450 ms 静音的片段带 `PAUSE` 提示。证据不足时先显示英文，最多再观察 550 ms。很快又开口或没有收到可用音频时按 `CONTINUE` 处理。网络等待时间不能充当静音。
4. 连续讲话超过 15 秒且有句末标点时可请求定稿，超过 25 秒仍无句末标点时强制切开。后者的尾段以及断线前抢救的未定稿尾段标记为 `CONTINUE`。环境噪声、低音量和快速换气都可能干扰判定，噪声场景还需教室实测。

阈值是本项目的初始取值。识别字段说明见 [AssemblyAI 实时转写介绍](https://www.assemblyai.com/blog/real-time-transcription-python)。只看标点的方案 A 和额外用模型判断疑难句的方案 D 均未启用。

## 后端判断与限制（B）

- 请求默认使用 `AUTO`。保留未结束的逗号、冒号、省略号、未闭合的引号或括号，以及 `Dr.`、`e.g.`、`we need to.`、`if …` 等明显不完整的片段。正常陈述句、问句和感叹句无需定时等待。判断规则见 [SentenceBoundary](../backend/src/main/java/io/github/tianhaozhang332/transcript/service/SentenceBoundary.java)。
- `PAUSE` 只允许给缺句号的英文补句界，不能让 `If the queue is empty.` 或 `We need to.` 之类的半句通过。紧邻 Why 问句的 Because 回答可独立翻译。`CONTINUE` 表示保留半句。`FINAL` 可显式确认已说完，实时客户端不会用它绕过规则。重发需保留原提示及时间，见 [API](API.md)。
- 合并只看同一次课紧邻的上一段。从前一段词尾到本段起点最多 30 秒（前段缺 `endedAt` 时从其起点算），拼接后的英文最多 4000 个 Unicode 码点。超过任一限制时，旧片段保留英文，新段单独判断。30 秒是避免误拼的上限，不会让完整句等待 30 秒，也不会到时强行翻译半句。
- 同批数据按开始时间、数据库 ID 处理。离线重传尽量把相邻片段一起按时间送达。跨批次迟到的旧片段不会自动改写已经送译的后文。若连续没有标点、教师中途放弃某个句子或课次已经结束，可能有片段只留下英文。短暂停顿后突然换话题仍可能拼错。
- 片段分组和翻译状态在 PostgreSQL 中持久化，重启后仍能继续拼接。结束课次时不强制翻译残句。

## 译文如何到达页面

字幕变更随事务提交触发 PostgreSQL 通知。字幕通知只带课次和片段 ID，V8 的课次变更通知只带课次 ID。后端复用同一条监听连接，读取已提交的新状态，通过 [SSE](API.md#实时字幕推送) 发送给对应课次的订阅者。前端在工作台、黑板和回看中按 `translationTargetId` 归组，用 `sentenceEn` 显示拼好的英文，沿用最早一段的时间。

[订阅逻辑](../frontend/src/live/translation-stream.ts)在连接就绪时同步一次课次详情，之后只接收变化。断开后重新订阅并补齐。按 UUID 和单行 `revision` 合并数据，旧的保存响应及快照都不能覆盖新译文。

## 模型与队列

1. 新片段、分组和待译状态在同一事务提交。提交成功后直接唤醒工作线程，事务回滚不会触发翻译。工作线程通过 PostgreSQL 的 `FOR UPDATE SKIP LOCKED` 领取任务，提交租约后再请求外部模型。连续有任务时不在句子之间等待。定时扫描只用于恢复任务和失败重试。
2. 每次请求只带课程名、待译英文和本句匹配的双语术语。没有录音、账号、数据库 ID 或整节课的上下文。术语忽略大小写，处理简单的 s / es 复数形式。提示词要求保留否定、数值、单位、变量名和自我纠正，输出简体中文。
3. [DeepSeek Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/) 使用 `deepseek-flash`，[关闭思考模式](https://api-docs.deepseek.com/guides/thinking_mode/)。遇到网络失败、超时、非 200 响应、空值、解析失败或截断时，有备用密钥就立即请求 [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna)，使用 Responses API，设置 `reasoning.effort=none` 和 `store=false`。正常成功只调用主模型一次。
4. 一轮内所有可用模型均失败时，先等 10 秒，再等 60 秒，最多三轮。两分钟租约过期后可恢复崩溃的任务。旧租约不能覆盖新结果。相同 UUID 重发不会产生新任务。若上游已收件但网络超时，备用调用或重试仍可能产生额外费用。
5. 新的实时任务优先于显式补译。并发数大于一时，为实时字幕留出至少一个名额。三线程默认最多两个同时处理补译，三个均可处理实时任务。任务可能乱序完成，展示以原始时间为准。

## 配置

| 后端变量 | 默认值 | 用途 |
| --- | --- | --- |
| `APP_TRANSLATION_ENABLED` | 本地 `auto`，部署 Compose `false` | `auto` 由主密钥是否存在决定，`true` 强制要求主密钥，`false` 暂停翻译 |
| `DEEPSEEK_API_KEY` | 空 | DeepSeek Flash 主译 |
| `OPENAI_API_KEY` | 空 | GPT-6 Luna 备用。留空时不向 OpenAI 发送数据 |
| `APP_TRANSLATION_WORKERS` | 3 | 每个后端实例 1–16 个工作线程 |
| `APP_TRANSLATION_PRIMARY_TIMEOUT_MS` | 2500 | 主模型单次响应时限，含响应体，范围 1–30000 毫秒 |
| `APP_TRANSLATION_FALLBACK_TIMEOUT_MS` | 5000 | 备用模型单次响应时限，范围同上 |
| `APP_TRANSLATION_POLL_MS` | 1000 | 后台恢复扫描间隔，单位毫秒。无需为加快新句翻译缩短它 |
| `APP_TRANSLATION_MAX_FRAGMENT_GAP_SECONDS` | 30 | 允许合并的前段词尾至后段起点的间隔上限，单位秒 |

## 验证与延迟解读

从 `backend/` 执行 `./gradlew test bootJar`。普通测试仅用本机模拟 HTTP 服务、模拟翻译器和独立的 PostgreSQL 18 容器，无需付费密钥。

- 本地共测四轮，每轮连续提交 50 条合成句子，计时从调用字幕服务到模拟翻译器开始执行，包括校验、写库、提交、领任务及术语查询。将恢复扫描间隔设为 60 秒，四轮中位数为 2.06–3.54 毫秒，P95 为 3.39–5.41 毫秒，其中一轮使用无密钥的干净副本。测试方法见 [TranslationWorkflowTests](../backend/src/test/java/io/github/tianhaozhang332/transcript/TranslationWorkflowTests.java)。
- 用两次独立启动的 JAR 和临时数据库验证真实接口。第一条自编半句入库后模型尝试次数为 0。补全后，DeepSeek 在提交至首次查询到中文之间用时约 1.20 秒。第二次启动临时将主模型超时调为 1 毫秒，确认切到 GPT 后约 3.36 秒查询到中文。每条链路只有一个样本，包含本地 HTTP 和约 45 毫秒间隔的查询，不代表长期平均速度或常规超时后的总耗时。
- 上述两项是后端单独测试。加入浏览器、真实转写和 SSE 后，最终两组合成语音共 21 句，从说完到中文上屏的中位数为 1.10 秒，P95 为 1.93 秒。见[实测条件与分段耗时](LIVE_LATENCY.md)。
