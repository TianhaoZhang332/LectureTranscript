# 变更日志

## 2026-12-30

### 合并前后端并验证同源访问

- 将 `frontend` 分支合入 `main`，保留本地新增的停顿判断、断句和 SSE 同步。部署时 Caddy 只读挂载 `FRONTEND_DIST`（默认 `../frontend/dist`），首页、登录、课程和课次地址支持直接访问与刷新。`/api` 由 Spring Boot 处理，缺失的静态资源返回 404。构建及升级步骤见[部署指南](deploy/README.md)。
- Java 21 后端 104 项测试、前端 38 项测试、类型检查、JAR、Vite 和后端镜像构建均通过。使用独立 PostgreSQL 18 验证 V1 至 V6。Vite 开发代理下登录可回到原课次，同一 UUID 提交两次只保存和展示一次。
- 本机 Chrome 通过 Compose 和 Caddy 完成登录、建课、开课、暂停、全屏、结束和刷新回看。模拟识别连接中断后，浏览器重新申请令牌并沿用同一课次。真实服务首轮虚拟麦克风输入为静音，改用 Web Audio 输入自编合成语音后，AssemblyAI 识别出两句英文，DeepSeek Flash 均首次翻译成功，页面经 SSE 收到译文。验证了课内查找、中英文搜索接口及 TXT、SRT、JSON 导出内容。
- 未使用真实课堂录音，未改动原开发库，未部署到公网。

### 课堂断句、字幕推送与端到端实测

- 启用 B + C。浏览器结合实际音量、逐词时间、下一次开口与标点判断何时请求 AssemblyAI 定稿。明显完整的句子立即提交，缺少句末依据时短暂观察。后端检查英文从句、悬空词和问答关系，未说完的片段先存英文，补齐后再送译。
- Flyway V6 新增可空的片段结束时间、单行版本和 PostgreSQL 事务通知。字幕提交支持 `endedAt` 和 `boundary: PAUSE`，兼容旧请求。片段间隔优先从前段词尾计算。返回 `revision`、`endedAt`、`sentenceEn`，保留原始英文、UUID 与合并关系。
- 新增 [`GET /api/lectures/{lectureId}/events`](docs/API.md#实时字幕推送)。按登录账号和课次授权，提交后批量推送变化。工作台和黑板用 SSE 取代字幕轮询，离线时暂停重连，恢复后补齐快照并按版本去重。合并后的中英文在实时页和回看中各显示一次。
- Chrome 实际调用 AssemblyAI 和 DeepSeek Flash，两段自编合成语音共 21 句均可见，字幕查询轮询 0 次。说完到中文上屏的中位数为 1.10 秒，P95 为 1.93 秒。英文定稿到中文上屏的中位数为 491 毫秒。另用本地 Caddy 同步比较 30 次模拟译文更新，SSE 相对每 1.5 秒批量查询，逐条少等时间的中位数为 778 毫秒。样本、计时方法及断句对照见[联调记录](docs/LIVE_LATENCY.md)。
- Java 21、PostgreSQL 18 下 104 项后端测试通过，前端 38 项测试、类型检查、生产构建、JAR 和本地镜像构建通过。验证了浏览器断网后补齐、全屏、结束课次与刷新回看。独立 Compose 环境验证 V1 至 V6、Caddy 转发和数据库监听恢复。原开发库未迁移，未部署到公网。

### 实时翻译、断句与调度

- 接入 DeepSeek Flash 主译、GPT-6 Luna 备用。只传课程名、待译英文和命中的双语术语。主模型超时、限流、响应无效或截断时，有备用密钥就立即切换。两家都失败才按队列规则重试。本地有主密钥时自动开启，部署 Compose 默认关闭。
- V5 保留 V1 至 V4 的原始片段、时间戳、UUID 和译文，新增断句提示、合并关系、待译整句和补译优先级。`POST /api/lectures/{lectureId}/segments` 支持可选 `boundary`。半句标为 `INCOMPLETE`，不发给模型。拼句后前段标为 `MERGED`，通过 `translationTargetId` 指向末段。查询、回看、搜索和 JSON 导出返回该字段。
- 事务成功提交后立即唤醒翻译线程，保留定时扫描和过期租约恢复。默认三个线程，实时字幕优先，补译最多同时占两个线程。显式补译也会判断句界，课次结束后不强行翻译半句。详见[断句方案与调优](docs/TRANSLATION.md)。
- Java 21、PostgreSQL 18 下 97 个后端测试通过，构建了 JAR 和本地 Docker 镜像。模拟了超时、限流、响应截断、备用失败、事务回滚、补译拥塞及三段合并。四轮各 50 句顺序提交中，从进入字幕服务到调用模拟翻译器的中位数为 2.06–3.54 毫秒，P95 为 3.39–5.41 毫秒。
- 使用临时数据库和自编英文实测。首个半句未调用模型，补全后约 1.20 秒查到 DeepSeek 译文。另一次将主模型超时临时设为 1 毫秒，约 3.36 秒查到 GPT 译文。各一次冷启动样本，均不含识别和页面轮询时间。未发送真实课程、字幕或录音。
- 在独立 Compose 卷验证 V1 至 V5 迁移、服务重启后继续拼接、补译和课次结束。两个连续半句保持零次调用。已移除临时资源，开发库未迁移。

### 前端第一批页面

- 新建 `frontend/`（React、TypeScript、Vite、React Router、Tailwind、shadcn/ui、TanStack Query）。完成登录、新建课程、课程页、实时听课工作台和黑板全屏。已结束的课次可以打开查看字幕和查找。
- 浏览器用临时令牌直连 AssemblyAI（`assemblyai-stt-3-7-realtime`），支持暂停、自动重连、术语提示和长段落切句。待存句子先写入 localStorage，断网、刷新或登录失效后自动补交。
- 验证：23 个单元测试和生产构建通过。在独立的临时数据库上用 Chrome 走通登录、开课、断线重连、补存、重新登录、结束等流程（识别服务为本地模拟），另用合成语音完成一次 28 秒的真实 AssemblyAI 识别并存库。
- 尚未实现：注册、邀请、术语编辑、跨课搜索、完整回看与导出页面，以及前端的生产部署。真实教室收音、Safari、Firefox 和手机真机未验证。

### 账号与访问范围

- 接入 Spring Security、JdbcUserDetailsManager、bcrypt、Session Cookie 和 SPA CSRF。原有课程、课次和 STT 令牌接口均需登录，管理员也只能读取自己的课程。移除开发用的 `/hello`。
- 新增 `GET /api/auth/csrf`、`POST /api/auth/login`、`GET /api/auth/me`、`POST /api/auth/logout`、`POST /api/admin/invites`、`POST /api/auth/register`。邀请码只保存摘要，48 小时有效，注册成功时原子核销。
- 登录和注册默认每个 IP 每分钟合计 60 次，STT 令牌默认每个账号每分钟 12 次。超限返回 429 和 `Retry-After`。新增 `GET /api/health` 检查数据库连接。

### 字幕、术语表和回看

| 方法 | 路径 | 功能 |
| --- | --- | --- |
| GET、PUT | `/api/courses/{courseId}/terms` | 读取或整体替换课程术语表，最多 100 项，单字段最多 50 字符 |
| POST | `/api/lectures/{lectureId}/segments` | 每次接收 1 至 100 句定稿英文，UUID 重发去重，冲突整批回滚 |
| GET | `/api/lectures/{lectureId}/segments` | 用 clientIds 批量查询字幕和翻译状态 |
| GET | `/api/lectures/{lectureId}` | 按时间回看课次与字幕，返回相对毫秒偏移 |
| POST | `/api/lectures/{lectureId}/translations` | 显式补译未启用或失败的字幕，关闭翻译时返回 503 |
| GET | `/api/search` | 中英文检索，支持课程、课次过滤和分页 |
| GET | `/api/lectures/{lectureId}/export` | 下载 TXT、SRT、JSON。SRT 结束时间由相邻句和课次时间估算 |

### 数据库与部署

- 保留 V1。V2 新建用户、角色和邀请码表，将旧课程分配给初始禁用的 admin。首次通过 `BOOTSTRAP_ADMIN_PASSWORD` 激活。V3 新建术语表、英文全文索引和 pg_trgm 子串索引。V4 加入翻译状态、重试时间和任务租约，保留已有译文。
- 翻译队列通过 `Translator` 接口调用模型。英文先入库，失败最多尝试三轮，任务可在重启后恢复。未启用时只存英文。
- 新增后端 Dockerfile、Caddy 和 PostgreSQL 18 部署配置，默认仅绑定回环地址，可切换 HTTPS。接口、启动和备份步骤见 [README](README.md)。

### 验证

- 使用独立的 Testcontainers PostgreSQL 18 运行 30 个测试，全部通过。覆盖 V1 带数据升级、并发注册、重发去重、结束课次、权限隔离、检索、导出和翻译任务重试。缺少本地 `.env` 的干净副本也通过了测试和打包。
- 在独立测试卷上验证 Compose 私有 HTTP 和本地 HTTPS、登录、Cookie、频率限制、并发提交、重启及数据库备份恢复。通过登录后的接口验证真实 AssemblyAI 临时令牌签发，未开启音频会话。
- 用合成时间戳模拟 3 小时课次，写入 3600 句并重发其中 900 句。回看保留 3600 句，末句的搜索结果与 SRT 均定位到 02:59:57。
- 早期后端阶段另附六套前端风格建议。后续页面进度见本日的前端记录，云端发布尚未执行。

## 2026-12-02

### 课程和课次

- 新增课程、课次、课次详情和字幕 DTO，以及课程和课次服务。字幕 DTO 从两个绝对时间计算回看偏移毫秒数。
- 新增五个 REST 接口。创建操作返回 201，空白课程名或标题返回 400，目标资源不存在时返回 404。

| 方法 | 路径 | 功能 |
| --- | --- | --- |
| POST | `/api/courses` | 创建课程 |
| GET | `/api/courses` | 列出课程 |
| GET | `/api/courses/{courseId}/lectures` | 按开课时间倒序列出课次 |
| POST | `/api/courses/{courseId}/lectures` | 创建并开始课次 |
| POST | `/api/lectures/{lectureId}/end` | 结束课次 |

- 修复开课时查询了错误的仓库、返回的课次缺少数据库 ID，以及课次服务未注册的问题。补全结束课次的事务逻辑，重复或并发结束保留首次时间。

### 实时转写

- 新增 `POST /api/stt/token`。后端从 AssemblyAI 获取临时令牌，只返回 `token` 并设置 `Cache-Control: no-store`。令牌连接窗口为 60 秒，每次会话最长 3 小时。
- 支持 `ASSEMBLYAI_API_KEY` 和已有的 `ASSEMBLY_API_KEY`。上游请求设置连接和读取超时。缺少密钥返回 503，上游失败或返回空令牌时返回 502。

### 数据库、开发与验证

- 本次推送包含此前的两个本地提交。Flyway V1 建立课程、课次、字幕三张表和索引，新增对应的 JDBC 实体与仓库，支持按课次读取字幕、按客户端 UUID 幂等插入和更新译文。移除了开发阶段的数据库检查接口。
- 新增数据库演示数据流程，并限制为显式启用 `demo` profile 时运行。
- 新增 3 个课程与课次接口集成测试和 4 个 STT 接口测试。连同原有启动测试共 8 个。课程与课次测试在事务结束后回滚，STT 测试使用本地模拟上游。
- 已通过启动打包后的应用验证真实令牌签发。浏览器实时转写待前端联调。
- 新增根目录项目指南和本变更日志。
