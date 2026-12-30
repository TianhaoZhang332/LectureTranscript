# 部署 LectureLive 前后端

本目录的 Compose 由 Caddy 提供前端静态文件，并将同源 API 和字幕推送转发到 Spring Boot。数据存放在 PostgreSQL 18。根目录的 `compose.yaml` 仅用于本地开发数据库。两个项目使用不同的卷，互不迁移数据。

## 1. 构建前端静态文件和后端镜像

在有 Node.js、npm、Docker 和 Java 21 的开发机或构建机上，从仓库根目录运行以下命令。后端容器使用非 root 用户和只读文件系统，JVM 最大堆为 512 MB。

```sh
(cd frontend && npm ci && npm test && npm run build)
(cd backend && ./gradlew test bootJar)
docker build -t lecturelive-backend:local backend
```

本机联调直接使用 `frontend/dist/`。在另一台主机上部署时，将整个 `dist/` 目录复制到目标主机，例如放在部署目录下并设置 `FRONTEND_DIST=./dist`。只挂载构建产物，避免暴露项目源码和配置。升级已有的后端部署时也要先准备这个目录。

构建机和服务器架构不同时，使用与目标主机匹配的 `docker buildx build --platform linux/amd64 --load -t lecturelive-backend:local backend`，ARM 主机相应改为 `linux/arm64`。将镜像以有版本的标签放入自己的镜像仓库，服务器通过 `BACKEND_IMAGE` 拉取。也可通过 `docker image save` 和 `docker image load` 离线传输。无需把源代码或本地 `.env` 放入镜像。

## 2. 私有联调

目标主机需有 Docker Engine 和 Compose 插件。建议保留约 2 GB 交换空间，监测磁盘和容器内存。把本目录内的 Compose 文件、Caddyfile、init-app.sql 和 `.env.example` 放到目标主机同一个目录。以下命令都在该目录执行。

```sh
umask 077
test -f .env || cp .env.example .env
chmod 600 .env
```

编辑服务器自己的 `.env`。不要使用示例密码或将真实密钥写入 Git。可用密码管理器生成独立随机值。

| 变量 | 设置 |
| --- | --- |
| `BACKEND_IMAGE` | 已构建的后端镜像名和标签 |
| `FRONTEND_DIST` | 只读挂载到 Caddy 的构建目录，默认相对 Compose 文件为 `../frontend/dist`，须包含 `index.html`、`assets/` 和 `pcm-worklet.js` |
| `POSTGRES_PASSWORD` | PostgreSQL 管理员密码 |
| `APP_DB_PASSWORD` | 独立的应用数据库密码，应用以 `lecturelive` 角色执行 Flyway 和业务 SQL |
| `BOOTSTRAP_ADMIN_PASSWORD` | 首次激活应用管理员 `admin` 使用。至少 12 字符，至多 72 个 UTF-8 字节 |
| `ASSEMBLYAI_API_KEY` | 服务端转写密钥。留空时 STT 令牌接口返回 503 |
| `APP_TRANSLATION_ENABLED` | 部署默认 `false`，只存英文。要启用翻译，配置下列两个密钥并设为 `true` |
| `DEEPSEEK_API_KEY` | 主译 DeepSeek Flash，显式开启翻译时必填 |
| `OPENAI_API_KEY` | 备用 GPT-6 Luna，留空时只使用主模型 |
| `PRIVATE_PORT` | 默认 8888，私有模式仅绑定 127.0.0.1 |

翻译只向模型发送课程名、待译英文和命中的双语术语。启用后会继续处理之前已经入队的任务。仅存过英文的历史字幕需要显式请求补译。默认三个工作线程，其中最多两个同时处理补译。超时和断句参数见[翻译配置](../docs/TRANSLATION.md)。

V6 开始使用 PostgreSQL `LISTEN/NOTIFY` 推送字幕更新。每个后端实例在请求连接池之外另占用一条监听连接，需直连数据库或使用支持会话级连接的代理。`GET /api/lectures/{lectureId}/events` 为 `text/event-stream`，代理应即时转发，关闭缓存与响应缓冲，空闲超时应明显长于 15 秒的心跳间隔。本地已通过私有 Caddy 路径验证推送和监听重连，公开域名和额外代理需单独核对。

```sh
docker compose config -q
# 采用镜像仓库分发时先执行 docker compose pull
docker compose up -d --wait
docker compose ps
curl -fsS http://127.0.0.1:8888/ | grep LectureLive
curl -fsS http://127.0.0.1:8888/api/health
```

健康检查成功时返回 200 和空响应体。首次启动时 `init-app.sql` 在空数据库卷上创建普通应用角色和 `pg_trgm` 扩展。生产配置要求管理员已经启用或提供有效的首次激活密码。成功登录后，从 `.env` 删除 `BOOTSTRAP_ADMIN_PASSWORD` 并执行 `docker compose up -d --wait`。管理员密码哈希和字幕留在数据库中，登录会话随应用重启失效。

本机运行时打开 `http://127.0.0.1:8888/`，使用 `admin` 登录。远程主机可先从开发机建立 SSH 隧道，例如 `ssh -N -L 8888:127.0.0.1:8888 ubuntu@YOUR_HOST`，再打开同一地址。调用 [登录示例](../docs/API.md) 时把 `base` 改为 `http://127.0.0.1:8888/api`。私有模式依赖 SSH 传输保护，不要修改成公网 HTTP 端口。

## 3. 域名就绪后启用 HTTPS

确认域名已指向服务器，Caddy 可从公网接收 80 和 443 的 TCP 请求。443 UDP 可用于 HTTP/3。保持数据库和应用端口不对公网开放。将 `DOMAIN` 设置为域名本身，不含协议或路径。使用支持 [!override 合并语法](https://docs.docker.com/reference/compose-file/merge/) 的 Docker Compose 版本。

```sh
docker compose -f compose.yaml -f compose.https.yaml config -q
docker compose -f compose.yaml -f compose.https.yaml up -d --wait
curl -fsS https://YOUR_DOMAIN/api/health
```

此配置替换私有端口并开启安全会话 Cookie。Caddy 管理证书，通过 [反向代理](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) 转发 `/api` 和 `/api/*`，限制请求体为 2 MB。首页、登录、课程和课次地址直接打开或刷新时都加载前端入口，缺失的静态资源返回 404。后端仅应允许 Caddy 访问，避免直接接受不受信任的代理头。若使用额外的上游代理，应重新核对来源 IP、HTTPS 和限流设置。

启用 HTTPS 后，执行影响运行配置的命令都需保留两个 `-f` 参数。通过数据库保留账号和数据，单机内存会话及速率计数器不跨实例共享。日志默认不输出请求 Cookie 或字幕，请保持 HTTP DEBUG 关闭。

## 4. 备份、恢复与升级

升级前备份数据库和部署配置，备份中包含账号哈希、邀请码摘要和课堂内容，需加密保存并限制访问。下面的命令只在运行中的数据库容器内执行备份。

```sh
umask 077
backup="lecturelive-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker compose exec -T db pg_dump -U postgres -d transcript --format=custom --no-owner --no-privileges > "$backup"
docker compose exec -T db pg_restore --list < "$backup" > /dev/null
```

恢复前在**独立的空数据库**验证备份。下面的示例在同一数据库容器中新建校验库，不覆盖运行库。请在确认磁盘空间足够时执行。

```sh
check_db="restore_check_$(date -u +%Y%m%d%H%M%S)"
docker compose exec -T db createdb -U postgres -O lecturelive "$check_db"
docker compose exec -T db pg_restore -U postgres --role=lecturelive -d "$check_db" \
  --no-owner --no-privileges --exit-on-error < "$backup"
docker compose exec -T db psql -U postgres -d "$check_db" \
  -c 'SELECT version, success FROM flyway_schema_history ORDER BY installed_rank'
```

核对课程与字幕数量、已有译文和账号后再安排切换。实际切换前先停止写入。出现迁移失败时保留原卷和备份，排查日志后再决定重试或同时恢复上一版镜像与兼容的数据库。不要直接把旧版服务接到未知兼容性的新数据库，也不要用 `down -v` 排查生产问题。

更新服务时准备匹配版本的前端构建目录，调整 `FRONTEND_DIST` 和后端镜像标签。执行 `docker compose pull backend` 和 `docker compose up -d --wait`，再检查首页、登录、课次回看、搜索和令牌接口。首次启动脚本只处理空卷，已有数据库更换密码时需要同步更新数据库角色和部署环境变量。
