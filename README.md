# LectureLive

LectureLive 以课程管理课次，以课次管理英文字幕和中文译文。浏览器使用短期令牌直连 AssemblyAI。服务端接收定稿文本，不接收或保存录音。

已实现学期、课号、每周课表、课程与课次的编辑、归档、恢复和删除。后端还提供账号、邀请码、STT 临时令牌、术语表、字幕去重与回看、中英文搜索、导出和异步英译中。**DeepSeek Flash 主译，GPT-6 Luna 备用。** 浏览器结合词级时间与停顿请求定稿，后端用英文规则保留半句，补全后再翻译。工作台和全屏黑板通过 SSE 接收新译文。

同一门课有多节进行中时，首页可进入课程页选择。另一端结束或删除课次后，打开的课堂会停止识别。归档按页加载，整门课可一次下载按上课时间排列的双语 TXT。

- [启动前端与实时听课](frontend/README.md)
- [API 与联调说明](docs/API.md)
- [学期和课表交接](docs/FRONTEND_HANDOFF.md) · [本轮测试和项目审核](docs/PROJECT_REVIEW.md)
- [21 句真实识别和翻译的联调记录](docs/LIVE_LATENCY.md)
- [断句方案、翻译队列与调优](docs/TRANSLATION.md)
- [用 Docker Compose 同源运行前后端、部署与备份](deploy/README.md)
- [六种界面风格建议](docs/FRONTEND_STYLES.md)
- [变更与验证记录](CHANGELOG.md)

## 本地启动

需要 Java 21、Node.js、npm、Docker 和 Docker Compose。首次运行可在仓库根目录执行以下命令。已有 `.env` 时直接编辑原文件，保留现有数据库密码。

```sh
test -f .env || cp .env.example .env
chmod 600 .env
```

| 变量 | 用途 |
| --- | --- |
| `POSTGRES_PASSWORD` | 本地数据库密码。已有卷继续用原密码 |
| `BOOTSTRAP_ADMIN_PASSWORD` | 首次激活 `admin`，至少 12 个字符，最多 72 个 UTF-8 字节。启用成功后可删除此项，重复设置不会重置密码 |
| `ASSEMBLYAI_API_KEY` | 真实签发 STT 令牌需要此项，也支持原有的 `ASSEMBLY_API_KEY`。使用旧变量时不要设置空的新变量 |
| `DEEPSEEK_API_KEY` | 本地默认配置下填入后自动启用 DeepSeek Flash。仅发送课程名、待译英文和命中的双语术语 |
| `OPENAI_API_KEY` | 配置后 DeepSeek 调用失败可切到 GPT-6 Luna。留空时只使用 DeepSeek |
| `APP_TRANSLATION_ENABLED` | 本地默认 `auto`。设为 `false` 只存英文，设为 `true` 时缺少 DeepSeek 密钥会阻止启动。部署 Compose 默认关闭 |

```sh
docker compose up -d db
cd backend
./gradlew bootRun
```

应答检查可用 `curl -i http://127.0.0.1:8080/api/health`。首次缺少管理员密码时，开发环境可以启动，但管理员保持禁用。设置密码后重启即可。登录、注册和其他写操作均需要 CSRF 令牌，见 [API 说明](docs/API.md)。

后端启动后，在另一个终端进入 `frontend/`，执行 `npm ci` 和 `npm run dev`，打开 Vite 显示的本机地址。Vite 同源代理 `/api`，包括实时字幕推送。

如需验证打包后的版本，按[部署指南](deploy/README.md)构建两端并启动 `deploy/` 下的 Compose。浏览器打开 `http://127.0.0.1:8888/`，页面和 API 共用 Caddy 入口。该配置使用独立的数据库卷和管理员密码。

**从旧版升级前先备份。** 启动时 Flyway 自动迁移到 V8。V7 为每个已有课程的账号创建可编辑的「原有学期」，旧课保留原名，课号和课表留空。开学日期按最早的课次时间取 UTC 日期，没有课次时按最早建课时间取值。从 V1 升级还会把旧课程归到保留账号 `admin`，保留原课次、UUID、时间戳和已有译文。管理员也只能访问自己的课程。V8 增加开课请求去重、归档索引与课次变更通知。两端需同步更新，并让 Caddy 重新载入支持 `/archive` 的配置，见[升级步骤](deploy/README.md#4-备份恢复与升级)。

启用翻译后，新提交的完整句会调用外部 API 并产生费用。历史上只存英文的字幕需显式请求补译。之前已经入队的任务会在重启后继续。密钥仅配置在后端，不能放入前端构建变量。

需要示例时可运行 `./gradlew bootRun --args='--spring.profiles.active=demo'`。每次启动都会在管理员名下新增一套演示数据，演示译文为固定样例。

## 测试与打包

在 `frontend/` 下执行 `npm test` 和 `npm run build`，在 `backend/` 下执行 `./gradlew test bootJar`。集成测试通过 Testcontainers 启动独立的 PostgreSQL 18 容器，需要 Docker 引擎可用，不需要启动开发库或提供真实服务密钥。仅运行模拟 STT 测试可执行 `./gradlew test --tests '*SttTokenApiTests'`。

可运行的 JAR 位于 `backend/build/libs/lecturelive.jar`。生产配置与本地 Compose 分离，部署前阅读 [部署指南](deploy/README.md)。
