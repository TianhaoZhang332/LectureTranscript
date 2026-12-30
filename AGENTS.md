# LectureLive 项目指南

LectureLive 是面向课堂的实时英文转写与英译中网站。课程（course）组织多次上课记录（lecture），每节课包含按时间排列的字幕（segment）。第一版仅处理英译中，音频用于实时识别，不持久化录音。

## 当前范围与里程碑

| 阶段 | 目标与进度 |
| --- | --- |
| M1 | 课程、课次和 STT 临时令牌接口已接入登录保护。Chrome 已用合成音频联调实时字幕和暂停，另已验证断线重连。真实教室收音待验证。 |
| M2 | 浏览器结合词级时间和停顿请求定稿，后端按英文规则等半句补全。DeepSeek Flash 主译，GPT-6 Luna 备用，异步翻译后用 SSE 推送。 |
| M3 | 已实现字幕存库、课次回看、术语表和中英文搜索。 |
| M4 | 登录、邀请码、用户隔离及生产部署配置已实现。AWS 主机已完成私有部署，经 SSH 隧道访问。识别与翻译已在线上用合成音频验证，域名和公网 HTTPS 待配置。 |
| M5 | TXT、SRT、JSON 导出已实现。后端 WebSocket 中转和用户设备录音仍是可选规划。 |

## 技术栈与代码布局

- 后端在 `backend/`，使用 Java 21、Spring Boot 4.1.x、Gradle Groovy、Spring MVC、Spring Data JDBC、Flyway 和 PostgreSQL 18。沿用 Gradle Wrapper 和现有 starter，包括 `spring-boot-starter-webmvc`、`spring-boot-starter-data-jdbc`、`spring-boot-starter-flyway` 及 `flyway-database-postgresql`。
- 在应用包内按层组织代码。HTTP 路由放在 `controller/`，业务编排放在 `service/`，响应 DTO 放在 `model/`，数据库映射和查询分别放在 `entity/`、`repository/`。
- 前端采用 React、TypeScript、Vite、React Router、Tailwind 和 shadcn/ui。TanStack Query 管理 REST 数据，实时字幕状态由 `useReducer` 管理。

## 数据与实时链路

- 表名用复数，列名用小写下划线。主键使用 BIGINT identity，外键映射为 Long，实体不内嵌子表集合。主键标记 `@Id`，数据库生成的 `created_at` 标记 `@ReadOnlyProperty`。数据库使用 TIMESTAMPTZ，Java 使用 Instant。
- 所有结构变更通过 `backend/src/main/resources/db/migration/` 提交。已有 V1 至 V6，后续按整数递增，保留已执行迁移的原始内容。
- 浏览器先调用 `POST /api/stt/token`，再用临时令牌直连 AssemblyAI WebSocket。暂停时关闭会话，重连时申请新令牌，沿用同一个 lectureId。AssemblyAI 长期密钥仅用于后端请求。
- 字幕开始时间和可选的末词结束时间存绝对时间，因为识别服务的音频偏移会在重连后归零。回看偏移为字幕开始时间减去课次开始时间。
- 浏览器给定稿片段分配稳定的 UUID 作为 client_id，重发时复用 UUID、起止时间、英文和 boundary。数据库使用 UNIQUE 和 INSERT ... ON CONFLICT DO NOTHING 去重。保留每个原始片段，合并译文只写入末段。未完句不调用模型。事务提交后唤醒工作线程，外部请求不占用数据库事务。
- 通过 `GET /api/lectures/{lectureId}/events` 接收字幕变化，收到 `ready` 后一次性补齐快照。按 `clientId`、`revision` 合并。数据库通知只传课次与字幕 ID，页面通过推送更新字幕，取消了定时轮询。
- 本地有 DEEPSEEK_API_KEY 即自动启用翻译，可用 APP_TRANSLATION_ENABLED=false 关闭。OPENAI_API_KEY 用于备用模型。生产 Compose 默认关闭翻译。断句及队列规则见 `docs/TRANSLATION.md`。
- 每门课程维护同一份转写和翻译术语表（最多 100 项，每项最多 50 字符）。课程、课次、字幕、搜索和导出均按当前登录账号隔离。

## 本地开发与测试

1. 在仓库根目录的 `.env` 配置 `POSTGRES_PASSWORD`。首次启用 admin 时配置 `BOOTSTRAP_ADMIN_PASSWORD`，成功后移除。验证真实签发时配置 `ASSEMBLYAI_API_KEY`，也兼容 `ASSEMBLY_API_KEY`。公开仓库禁止提交真实凭证。
2. 从仓库根目录执行 `docker compose up -d db`。本地数据库为 transcript，仅绑定 127.0.0.1:5432，PostgreSQL 18 的卷挂在 /var/lib/postgresql。
3. 从 `backend/` 执行 `./gradlew bootRun` 或 `./gradlew test`。应用从相对路径 `../.env` 加载本地配置。完整测试由 Testcontainers 启动独立 PostgreSQL 18 容器，需有 Docker 引擎，无需真实服务密钥。
4. 需要演示数据时运行 `./gradlew bootRun --args='--spring.profiles.active=demo'`。每次以此 profile 启动都会写入一套示例数据。

## 身份认证与部署规划

- M4 使用 Spring Security、JdbcUserDetailsManager、DelegatingPasswordEncoder/bcrypt、Session Cookie 和 csrf.spa()。采用 users / authorities 表，管理员以 ROLE_ADMIN 生成邀请码供注册，课程增加 owner。登录成功和失败分别返回 200 和 401。
- 生产目标是在 AWS Ubuntu 22.04 主机上通过 Docker Compose 运行 Caddy、Spring Boot 和 PostgreSQL。主机为 2 vCPU / 2 GB 内存 / 60 GB SSD，规划 2 GB swap 和约 512 MB JVM 堆上限。本机或 CI 构建镜像，服务器拉取运行。
- 生产密钥由环境变量注入。保持可能记录 Cookie 的 HTTP DEBUG 日志关闭。域名就绪前用 SSH 隧道做私有联调。
- 在根目录 CHANGELOG.md 按日期记录交付的接口、行为、迁移和验证结果。已实现能力与后续计划应明确区分。
