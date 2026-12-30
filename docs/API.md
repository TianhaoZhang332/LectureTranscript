# LectureLive API

下表使用完整路径。建议同源调用，开发时将 `/api` 代理到 Spring Boot。除登录外，带请求体的接口使用 `application/json`。课次和字幕的时间戳使用带时区的 ISO 8601 时间，响应使用 UTC。学期的开学日期和每周课表使用本地日历日期和钟点，不换算时区。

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

## 学期、课程和课次

以下接口只操作当前账号的数据。新账号的学期列表为空，先建学期再建课。三个资源的 `PATCH` 均接收非空对象，只更新传入的字段。未知字段、显式 `null`、类型错误或格式不合法返回 400。日期、钟点和布尔值按下表给出的格式提交。

| 方法及路径 | 请求和返回 |
| --- | --- |
| `GET /api/semesters` | 200，学期数组，含 `id`、`name`、`startDate`、`active` |
| `POST /api/semesters` | `{"name":"2027 春季","startDate":"2027-01-19"}`，201 返回新学期并设为当前学期 |
| `PATCH /api/semesters/{id}` | `name`、`startDate`、`active` 任选，200 返回更新后的学期。切换用 `{"active":true}`，传 `false` 返回 400 |
| `DELETE /api/semesters/{id}` | 204，删除学期及其全部课程和下属数据 |
| `GET /api/courses` | 200，课程数组，新建的在前，包含已归档课程 |
| `POST /api/courses` | 传下方示例的四项必填字段，201 返回课程，增加 `id` 和 `archived:false` |
| `PATCH /api/courses/{id}` | `semesterId`、`code`、`name`、`meetings`、`archived` 任选，200 返回更新后的课程 |
| `DELETE /api/courses/{id}` | 204，一并删除上课时间、术语、课次和字幕 |
| `POST /api/courses/{courseId}/lectures` | `{"title":"Week1.3","requestId":"bd331fe7-8d0d-499a-a245-96cc08eb937e"}`，201 返回课次。已归档课程需先恢复才能新开课，否则返回 400 |
| `GET /api/courses/{courseId}/lectures` | 200，按开始时间倒序的课次数组，包含已归档课次 |
| `GET /api/lectures?status=ongoing` | 200，当前账号所有进行中课次，按开始时间、ID 倒序。不接受分页参数 |
| `GET /api/lectures?status=archived&limit=50` | 200，当前账号已归档的课次，按 ID 倒序，下一页加 `beforeId` |
| `GET /api/lectures/{id}/status` | 200，仅返回课次对象，不加载字幕 |
| `PATCH /api/lectures/{id}` | `title`、`archived` 任选，200 返回更新后的课次 |
| `DELETE /api/lectures/{id}` | 204，一并删除字幕。删除后补交字幕返回 404 |
| `POST /api/lectures/{lectureId}/end` | 保留首次结束时间，重复或并发请求返回同一个结果 |

建课时将 `semesterId` 换成自己账号下的学期 ID。新建或移动课程时，目标学期不存在或不属于自己均返回 404。

```json
{
  "semesterId": 3,
  "code": "COMP SCI 577",
  "name": "Introduction to Algorithms",
  "meetings": [
    {"day": 1, "start": "09:30", "end": "10:20"},
    {"day": 1, "start": "14:30", "end": "15:20"},
    {"day": 3, "start": "11:30", "end": "12:20"}
  ]
}
```

- 学期名、课号、课程名和课次标题会去除首尾空白，长度下限为 1 个字符，上限依次为 50、30、200、200。V7 迁移的课程可以保留空课号，修改其他字段时省略 `code`。
- `startDate` 使用 `YYYY-MM-DD`。账号有学期时恰好一个为当前学期。删除当前学期后选择开学最晚的学期，日期相同取 ID 最大的一项。周次和课次默认标题由前端计算。
- `meetings` 始终为数组。缺省不改，传入时整体替换，`[]` 表示时间不固定。星期一至日用数字 1 至 7，同日可有多节。开始和结束使用严格的 24 小时制 `HH:mm`，结束必须晚于开始。
- 课次列表、开课、结束、更新及回看中的课次都含 `id`、`courseId`、`title`、`startedAt`、`endedAt`、`archived`。进行中时 `endedAt` 为 null。
- 每次主动开课生成新的 `requestId`（标准 UUID 字符串），同一操作因超时或丢失响应而重试时复用。只要原课次仍存在，同一课程、同一 UUID 的并发和重试请求均返回同一课次的当前状态和 201，不覆盖后来修改的标题或结束时间。响应不含 UUID。使用新 UUID 或省略此字段都会新开一节，允许同一门课有多节进行中。
- 两个按状态查询的接口统一返回 `{"items":[…],"hasMore":false}`。进行中一次返回所有结果。归档只查课次自身的归档标记，`limit` 默认为 50，范围 1 至 100。首页省略 `beforeId`，当 `hasMore` 为 true 时传入本页最后一项的正整数 ID，下一页不包含该项。缺少或不支持的状态、无效的分页参数均返回 400。
- 归档和恢复用 `{"archived":true}` 和 `{"archived":false}`。课程归档不改变课次标记，已归档内容仍可回看、搜索和导出。删除会永久移除下属数据，包括已归档内容。
- **409 表示仍有课次进行中。** 禁止归档或删除该课次及所属课程，也禁止删除所属学期。暂停识别不算结束课次。可以在课次进行中修改标题。

## 术语和转写令牌

| 方法及路径 | 请求和返回 |
| --- | --- |
| `GET /api/courses/{courseId}/terms` | 按保存顺序返回课程术语数组 |
| `PUT /api/courses/{courseId}/terms` | 整体替换术语，返回保存结果。`[]` 清空 |
| `POST /api/stt/token?lectureId=5` | 返回 `{"token":"…"}`，禁止缓存。先核对课次，已结束返回 400，无权访问或已删除返回 404。未配置密钥返回 503，上游异常返回 502 |

术语请求示例为 `[{"textEn":"dynamic programming","textZh":"动态规划"},{"textEn":"Dijkstra"}]`。每门课最多 100 项，每个字段最多 50 字符。英文必填，忽略大小写去重，中文可省略。整批验证失败时保留原表。浏览器取英文词条用于转写，后端只把当前英文命中且有中文译法的词条发给翻译模型。

页面在打开麦克风和掉线重连前先查询课次 `status`，再带 `lectureId` 申请令牌。兼容旧客户端不带课次参数的调用，这种调用无法检查课次是否结束。令牌的连接窗口为 60 秒，每次会话最长 3 小时。暂停时关闭识别会话，恢复或掉线重连时重新请求令牌，保留原 `lectureId`。每次连接单独记录音频流起点，用本次起点加识别服务返回的音频偏移，得到句子的绝对开始时间。请勿把音频或长期密钥作为字幕请求发送给后端。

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
| `GET /api/lectures/{lectureId}/events` | SSE 推送本课次的字幕、翻译和课次状态变化 |
| `GET /api/lectures/{lectureId}/segments?clientIds=uuid1,uuid2` | 批量查询已提交句子，最多 100 个 UUID，未找到的会省略 |
| `POST /api/lectures/{lectureId}/translations` | 显式补译，202 返回 `{"count":3}`。未启用翻译时返回 503 |
| `GET /api/lectures/{lectureId}/export?format=txt` | 下载 TXT、SRT 或 JSON，参数用小写，默认 TXT |
| `GET /api/courses/{courseId}/export?format=txt` | 下载整门课的 UTF-8 TXT，可省略格式。其他格式返回 400 |

TXT 和 SRT 有译文时附在英文下方。SRT 使用课次相对时间。SRT 的显示结束点仍取下一句起点或课次结束时间，单句最长 5 秒、最短 1 毫秒，最后一句未结束时按 5 秒估算。JSON 保留原始时间与全部字幕字段。导出不包含音频。

整门课导出使用一次请求和同一个只读快照，服务端分批读取并写入响应。按课次开始时间、课次 ID 升序排列，每节内部按字幕开始时间、字幕 ID 升序。包含进行中和已归档课次，无字幕的课次仍输出标题，无课次的课程返回空文件。内容等同于按此顺序将各节 TXT 用两个换行符连接。两类导出均禁止缓存。

## 实时字幕推送

同源页面使用 `new EventSource('/api/lectures/' + lectureId + '/events')`，通过登录 Cookie 鉴权。未登录返回 401，课次不存在或无权访问返回 404。每个登录会话最多同时打开 8 条流，超限返回 429。数据库通知连接恢复期间返回 503。成功为 `200 text/event-stream`，响应禁止缓存和内容转换。

| 事件名 | `event.data` 内容 | 客户端处理 |
| --- | --- | --- |
| `ready` | 当前课次的数字 ID | 订阅已建立，发一次 `GET /api/lectures/{lectureId}` 获取快照，补齐建立连接前或离线期间的变化 |
| `segments` | JSON 数组，每批最多 100 条变化后的完整字幕，字段同提交响应 | 按 `clientId` 合并，已保存的行只接受更大的 `revision`。同一规则适用于快照和提交响应 |
| `lecture` | 最新课次对象，字段同 `status` | 更新标题、归档状态和结束时间。已结束时关闭麦克风和识别连接，退出黑板，保留回看和译文推送 |
| `deleted` | 被删除的课次 ID，包括课程或学期级联删除 | 终止本课订阅、采集、重连和自动补存。当前账号在本机仍有待存字幕时，可下载 TXT |

推送只保证提供最新可用状态，中间的短暂状态可能合并。通知在事务提交后可见，回滚不会推送。无历史事件重播，客户端无需发送 `Last-Event-ID`。断开后重新建立连接，再按 `ready` 同步课次和字幕。快照请求期间收到的新课次状态优先，旧响应不能重新打开已结束或删除的课次。

空闲时每 15 秒发送保活注释，连接时限 30 分钟。页面在异常断线后按 1、2、4、8、15 秒退避重连，浏览器离线时暂停重试，网络恢复时立即重连。若连接失败且浏览器未提供 HTTP 状态，页面用 `status` 确认课次是否还在。停留在回看页时继续订阅，以接收译文、更名和删除。离开课次或确认删除后关闭。实时页面没有定时查询字幕。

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
