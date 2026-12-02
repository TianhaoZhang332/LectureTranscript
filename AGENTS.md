# LectureLive 项目指南

LectureLive 是面向课堂的实时英文转写与英译中网站。课程（course）组织多次上课记录（lecture），每节课包含按时间排列的字幕（segment）。第一版仅处理英译中，音频用于实时识别，不持久化录音。

## 当前范围与里程碑

| 阶段 | 目标与进度 |
| --- | --- |
| M1 | 后端已提供课程、课次和 STT 临时令牌接口。前端尚待实现，整体验收需验证实时字幕、暂停和断线重连。 |
| M2 | 计划在浏览器缓冲定稿句子，后端接收英文并异步翻译。 |
| M3 | V1 表结构和基础读写已就绪，后续接通字幕存库、课次回看和全文搜索。 |
| M4 | 实现登录、邀请码、按用户隔离课程及生产部署。 |
| M5 | 考虑后端 WebSocket 中转、录音保存在用户设备上及导出。 |

## 技术栈与代码布局

- 后端在 `backend/`，使用 Java 21、Spring Boot 4.1.x、Gradle Groovy、Spring MVC、Spring Data JDBC、Flyway 和 PostgreSQL 18。沿用 Gradle Wrapper 和现有 starter，包括 `spring-boot-starter-webmvc`、`spring-boot-starter-data-jdbc`、`spring-boot-starter-flyway` 及 `flyway-database-postgresql`。
- 在应用包内按层组织代码。HTTP 路由放在 `controller/`，业务编排放在 `service/`，响应 DTO 放在 `model/`，数据库映射和查询分别放在 `entity/`、`repository/`。
- 前端计划采用 React、TypeScript、Vite、React Router、Tailwind 和 shadcn/ui。TanStack Query 管理 REST 数据，实时字幕状态由 `useReducer` 管理。

## 数据与实时链路

- 表名用复数，列名用小写下划线。主键使用 BIGINT identity，外键映射为 Long，实体不内嵌子表集合。主键标记 `@Id`，数据库生成的 `created_at` 标记 `@ReadOnlyProperty`。数据库使用 TIMESTAMPTZ，Java 使用 Instant。
- 所有结构变更通过 `backend/src/main/resources/db/migration/` 提交。新增迁移按 V2、V3 等整数递增，保留已执行迁移的原始内容。
- 浏览器先调用 `POST /api/stt/token`，再用临时令牌直连 AssemblyAI WebSocket。暂停时关闭会话，重连时申请新令牌，沿用同一个 lectureId。AssemblyAI 长期密钥仅用于后端请求。
- 字幕开始时间存绝对时间，因为识别服务的音频偏移会在重连后归零。回看偏移为字幕开始时间减去课次开始时间。
- 定稿句子由浏览器生成稳定的 UUID 作为 client_id，重发时复用。数据库通过 UNIQUE 约束和 INSERT ... ON CONFLICT DO NOTHING 去重。计划仅对首次插入的句子派发 Claude Haiku 英译中，先保存英文，再更新 text_zh。
- 计划为每门课程维护同一份转写和翻译术语表（最多 100 项，每项最多 50 字符）。术语、搜索和用户归属均通过后续迁移加入。

## 本地开发与测试

1. 在仓库根目录的 `.env` 配置 `POSTGRES_PASSWORD`。验证真实签发时配置 `ASSEMBLYAI_API_KEY`，也兼容 `ASSEMBLY_API_KEY`。公开仓库禁止提交真实凭证。
2. 从仓库根目录执行 `docker compose up -d db`。本地数据库为 transcript，仅绑定 127.0.0.1:5432，PostgreSQL 18 的卷挂在 /var/lib/postgresql。
3. 从 `backend/` 执行 `./gradlew bootRun` 或 `./gradlew test`。应用从相对路径 `../.env` 加载本地配置。完整测试需要 PostgreSQL，模拟的 STT 测试无需真实密钥。
4. 需要演示数据时运行 `./gradlew bootRun --args='--spring.profiles.active=demo'`。每次以此 profile 启动都会写入一套示例数据。

## 身份认证与部署规划

- M4 使用 Spring Security、JdbcUserDetailsManager、DelegatingPasswordEncoder/bcrypt、Session Cookie 和 csrf.spa()。采用 users / authorities 表，管理员以 ROLE_ADMIN 生成邀请码供注册，课程增加 owner。登录成功和失败分别返回 200 和 401。
- 生产目标是在 AWS Ubuntu 22.04 主机上通过 Docker Compose 运行 Caddy、Spring Boot 和 PostgreSQL。主机为 2 vCPU / 2 GB 内存 / 60 GB SSD，规划 2 GB swap 和约 512 MB JVM 堆上限。本机或 CI 构建镜像，服务器拉取运行。
- 生产密钥由环境变量注入。保持可能记录 Cookie 的 HTTP DEBUG 日志关闭。域名就绪前用 SSH 隧道做私有联调。
- 在根目录 CHANGELOG.md 按日期记录交付的接口、行为、迁移和验证结果。已实现能力与后续计划应明确区分。
