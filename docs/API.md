# LectureLive API

下表使用完整路径。建议同源调用，开发时将 `/api` 代理到 Spring Boot。除登录外，带请求体的接口使用 `application/json`。所有时间均为带时区的 ISO 8601 时间，响应使用 UTC。

## 登录与邀请码

| 方法及路径 | 请求 | 成功 |
| --- | --- | --- |
| `GET /api/health` | 公开 | 数据库可用时 200，否则 503 |
| `GET /api/auth/csrf` | 公开 | 204，设置或复用 `XSRF-TOKEN` |
| `POST /api/auth/login` | 表单 `username`、`password` | 200，建立 `JSESSIONID`。凭证错误返回 401 |
| `GET /api/auth/me` | 已登录 | 200，返回 `username` 和布尔值 `admin` |
| `POST /api/admin/invites` | 仅管理员，无请求体 | 201，返回一次性 `code` 和 `expiresAt`，有效期 48 小时 |
| `POST /api/auth/register` | `username`、`password`、`inviteCode` | 201，成功后另行登录。邀请码失效返回 400，用户名已用返回 409 |
| `POST /api/auth/logout` | 无请求体 | 204，销毁会话 |

1. 先调用 `GET /api/auth/csrf`。按 [Spring Security 的 SPA CSRF 约定](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html)，对所有写请求，包括登录、注册和退出，保留 Cookie 并将当前 `XSRF-TOKEN` 的值放入 `X-XSRF-TOKEN` 请求头。
2. 登录使用 `application/x-www-form-urlencoded`。登录或退出后重新获取 CSRF Cookie。会话空闲 4 小时后失效，服务重启后需重新登录。
3. 用户名为 3 至 50 位小写英文字母、数字、点、下划线或连字符，首位只能是字母或数字。密码至少 12 个字符，最多 72 个 UTF-8 字节。普通用户注册时无法自选角色。

业务接口要求登录。未登录返回 401，CSRF 校验失败或管理员权限不足返回 403。资源不存在或属于其他用户时返回 404。搜索只返回当前用户的匹配结果。单实例默认每个 IP 每自然分钟允许 60 次登录和注册请求，每个账号每分钟可申请 12 次 STT 令牌。超限返回 429 和 `Retry-After` 秒数，配置键为 `app.limits.auth-per-minute` 与 `app.limits.tokens-per-minute`。

### 用 curl 验证登录

下例适用于 Bash。使用临时 Cookie 文件，密码从终端读取，不写进命令历史。

```bash
set -eu
base=http://127.0.0.1:8080/api
jar=$(mktemp)
trap 'rm -f "$jar"' EXIT
csrf() {
  curl -fsS -b "$jar" -c "$jar" "$base/auth/csrf"
  awk '$6 == "XSRF-TOKEN" {print $7}' "$jar"
}
token=$(csrf)
read -rs -p "Admin password " password
printf '\n'
printf '%s' "$password" | curl -fsS -b "$jar" -c "$jar" \
  -H "X-XSRF-TOKEN: $token" --data-urlencode username=admin \
  --data-urlencode password@- "$base/auth/login"
unset password
token=$(csrf)
curl -fsS -b "$jar" "$base/auth/me"
```

## 课程、课次和转写

| 方法及路径 | 请求和返回 |
| --- | --- |
| `POST /api/courses` | `{"name":"Algorithms"}`，201 返回含 `id` 和 `name` 的课程 |
| `GET /api/courses` | 课程数组，新建的排在前面 |
| `POST /api/courses/{courseId}/lectures` | `{"title":"Greedy algorithms"}`，201 返回新的课次 |
| `GET /api/courses/{courseId}/lectures` | 课次数组，按开始时间倒序 |
| `GET /api/courses/{courseId}/terms` | 按保存顺序返回课程术语数组 |
| `PUT /api/courses/{courseId}/terms` | 整体替换术语，返回保存结果。`[]` 清空 |
| `POST /api/stt/token` | 返回 `{"token":"…"}`，禁止缓存。未配置密钥返回 503，上游异常返回 502 |
| `POST /api/lectures/{lectureId}/end` | 保留首次结束时间，重复或并发请求返回同一个结果 |

课程名、课次标题去除首尾空白后为 1 至 200 字符。课次含 `id`、`courseId`、`title`、`startedAt`、`endedAt`，进行中时 `endedAt` 为 null。

术语请求示例为 `[{"textEn":"dynamic programming","textZh":"动态规划"},{"textEn":"Dijkstra"}]`。每门课最多 100 项，每个字段最多 50 字符。英文必填，忽略大小写去重，中文可省略。整批验证失败时保留原表。浏览器取英文词条用于转写，后端只把当前英文命中且有中文译法的词条发给翻译模型。

令牌的连接窗口为 60 秒，每次会话最长 3 小时。暂停时关闭识别会话，恢复或掉线重连时重新请求令牌，保留原 `lectureId`。每次连接单独记录音频流起点，用本次起点加识别服务返回的音频偏移，得到句子的绝对开始时间。请勿把音频或长期密钥作为字幕请求发送给后端。

## 字幕写入和回看

`POST /api/lectures/{lectureId}/segments` 接收 1 至 100 段稳定英文。一个片段可以是半句。识别过程中仍在改写的文字只在本地展示。下面的值仅作示例，联调时替换为本节课的实际时间和每段的 UUID。

```json
{
  "segments": [
    {
      "clientId": "15f13665-2444-41be-8776-924a36213f52",
      "startedAt": "2026-12-30T15:00:05.230Z",
      "endedAt": "2026-12-30T15:00:07.550Z",
      "textEn": "First, consider interval scheduling.",
      "boundary": "AUTO"
    }
  ]
}
```

- 可选字段 `boundary` 取 `AUTO`（默认，后端判断）、`PAUSE`（测到停顿，允许缺少句号，仍检查语法）、`CONTINUE`（本段末尾没说完）或 `FINAL`（本段末尾已说完，允许无标点）。该字段控制本段的结尾，不会阻止与前一半句合并。只在有额外可靠信息时覆盖默认值。
- 可选 `endedAt` 为本段最后一个词的绝对结束时间。不得早于 `startedAt`，最多比服务器当前时间快 60 秒。合并前一半句时优先用其 `endedAt` 计算间隔，缺少时用 `startedAt`。
- 同一段重发时复用 UUID、起止时间、内容和断句提示。更改任一项会返回 409。客户端收到成功响应后再移除缓冲项。库中时间精度为微秒。
- 每条英文去首尾空白后最多 4000 字符。开始时间不得早于课次开始，最多允许比服务器当前时间快 60 秒。课次结束后仍可补交发生在课内的句子。
- 请求成功返回 200 和按 `startedAt`、`id` 排序的去重结果。相同 UUID 对应不同句子或其他课次时返回 409，整批回滚。无效字段返回 400。
- 每段包含 `id`、`clientId`、`startedAt`、`offsetMs`、`textEn`、`textZh`、`translationStatus`、`revision` 和可空的 `endedAt`、`translationTargetId`、`sentenceEn`。`sentenceEn` 表示拼接后送译或待补全的整段英文，缺省时显示 `textEn`。`revision` 是单个片段的版本号，不能跨片段比较。`offsetMs` 从课次开始时间计算，暂停期间的时间差也会保留。

| 方法及路径 | 用途 |
| --- | --- |
| `GET /api/lectures/{lectureId}` | 完整回看，返回 `{"lecture":{…},"segments":[…]}` |
| `GET /api/lectures/{lectureId}/events` | SSE 推送本课次的字幕及翻译状态变化 |
| `GET /api/lectures/{lectureId}/segments?clientIds=uuid1,uuid2` | 批量查询已提交句子，最多 100 个 UUID，未找到的会省略 |
| `POST /api/lectures/{lectureId}/translations` | 显式补译，202 返回 `{"count":3}`。未启用翻译时返回 503 |
| `GET /api/lectures/{lectureId}/export?format=txt` | 下载 TXT、SRT 或 JSON，参数用小写，默认 TXT |

TXT 和 SRT 有译文时附在英文下方。SRT 使用课次相对时间。SRT 的显示结束点仍取下一句起点或课次结束时间，单句最长 5 秒、最短 1 毫秒，最后一句未结束时按 5 秒估算。JSON 保留原始时间与全部字幕字段。导出不包含音频。

## 实时字幕推送

同源页面使用 `new EventSource('/api/lectures/' + lectureId + '/events')`，通过登录 Cookie 鉴权。未登录返回 401，课次不存在或无权访问返回 404。每个登录会话最多同时打开 8 条流，超限返回 429。数据库通知连接恢复期间返回 503。成功为 `200 text/event-stream`，响应禁止缓存和内容转换。

| 事件名 | `event.data` 内容 | 客户端处理 |
| --- | --- | --- |
| `ready` | 当前课次的数字 ID | 订阅已建立，发一次 `GET /api/lectures/{lectureId}` 获取快照，补齐建立连接前或离线期间的变化 |
| `segments` | JSON 数组，每批最多 100 条变化后的完整字幕，字段同提交响应 | 按 `clientId` 合并，已保存的行只接受更大的 `revision`。同一规则适用于快照和提交响应 |

推送只保证提供最新可用状态，中间的短暂状态可能合并。通知在事务提交后可见，回滚不会推送。无历史事件重播，客户端无需发送 `Last-Event-ID`。断开后应重新建立连接，再按 `ready` 同步。空闲时每 15 秒发送保活注释，连接时限 30 分钟。页面在异常断线后按 1、2、4、8、15 秒退避重连，浏览器离线时暂停重试，网络恢复时立即重连。结束课次后有未保存或待译片段时继续订阅，处理完后关闭。详情和 UUID 查询接口仍可按需调用，实时页面没有定时查询字幕。

## 搜索

`GET /api/search?q=scheduled&courseId=2&lectureId=5&limit=20&offset=0`。

`q` 必填，去首尾空白后最多 200 字符。课程和课次过滤可省略，`limit` 默认为 20，范围 1 至 100，`offset` 从 0 起。英语使用 PostgreSQL 英语全文检索，另以不区分大小写的字面子串匹配中英文，支持中文片段、缩写和技术符号。返回 `items` 和 `hasMore`。每项包含 `courseId`、`courseName`、`lectureId`、`lectureTitle`、`segment`。按课次从新到旧，同一课次按字幕时间升序。可使用 `segment.offsetMs` 定位。

## 翻译状态与补译

默认 DeepSeek Flash 主译，GPT-6 Luna 备用。启用条件、超时和场景示例见[断句与翻译](TRANSLATION.md)。英文入库后即可显示，后续状态经 SSE 推送。

| translationStatus | 页面处理 |
| --- | --- |
| `DISABLED` | 入库时未开启翻译，保留英文 |
| `INCOMPLETE` | 等待下一段稳定文本，尚未调用模型。结束课次也不会强制翻译 |
| `MERGED` | 已并入同一课次的后续段。用 `translationTargetId` 对应后续段的数字 `id`，只在末段显示中文 |
| `PENDING` | 完整句在排队或等待重试 |
| `PROCESSING` | 工作线程已领取，可能正在切换备用模型 |
| `COMPLETED` | `textZh` 为译文 |
| `FAILED` | 已用尽三轮尝试，保留英文，可手动补译 |

提交响应仅包含本次提交的 UUID。跨批次拼句时，前一段从 `INCOMPLETE` 变为 `MERGED`。前一段的变化也由 `segments` 事件推送。继续拼接第三段时，前两段的目标都会指向第三段。其他状态的 `translationTargetId` 为 null。

`POST /api/lectures/{lectureId}/translations` 对 `DISABLED` 片段按时间重新判断句界，对 `FAILED` 的整句重置重试次数。返回的 `count` 是实际新增的翻译任务数。已经完成、等待后文、已合并或正在处理的片段不会单独重译。调用后可订阅本课次的事件流并在 `ready` 时同步一次课次详情。
