# 前端交接：学期、课程信息、归档和删除

2026-12-30 已完成前后端对接与六项审核整改。使用 Flyway V8 的后端、同版前端和更新后的 Caddyfile。V6 缺少 `/api/semesters`，V7 缺少按状态查询和整门课导出。升级前请[备份数据库](../deploy/README.md)。接口详见 [API 说明](API.md)，联调结果及余项见[项目审核](PROJECT_REVIEW.md)。

- 看效果：在 `frontend/` 执行 `npm install`、`npm run demo`。用户名 `demo` 自带示例数据，其他用户名从空白开始，密码随意。
- 接口调用见 `frontend/src/lib/api.ts`，类型见 `frontend/src/lib/types.ts`。
- `frontend/src/demo/server.ts` 是这些接口的参考实现，但不校验输入，校验规则以本文为准。

## 已交付范围

1. 新增学期，以及课程的学期、课号、每周上课时间和归档字段。
2. 新增学期、课程、课次的修改和删除接口。
3. 迁移已有课程，给每个有课程的账号建一个学期。
4. 在 `deploy/Caddyfile` 的 `@pages` 路径中加入 `/archive`，支持直接打开和刷新归档页。

### V8 联调约定

- 首页与归档使用 `GET /api/lectures?status=ongoing` 和 `GET /api/lectures?status=archived`，都返回 `items` 和 `hasMore`。归档传上页末项的 `beforeId` 继续加载。请求失败显示重试，保留已加载的内容。上课状态未知时可以先打开课程。
- 同一课程有多个进行中课次时，从首页进入课程页选择。开课传 `title` 和一次操作对应的 `requestId`，超时后重试复用 UUID。明确另开一节使用新 UUID。
- 课堂通过 [SSE](API.md#实时字幕推送) 新增的 `lecture` 和 `deleted` 事件同步更名、结束、归档和删除。开始识别和重连前先查 `GET /api/lectures/{id}/status`，签发令牌用 `POST /api/stt/token?lectureId={id}`。
- 新建课程时如所选学期消失，或建课收到 404，保留课号、课名和时间，回到学期选择。已成功创建学期后重试建课时复用该学期。
- 整门课 TXT 用 `GET /api/courses/{id}/export?format=txt`。单课次 TXT、SRT、JSON 下载路径不变。

## 数据

### 学期

```json
{ "id": 3, "name": "2027 春季", "startDate": "2027-01-19", "active": true }
```

- `name` 去首尾空白后为 1 至 50 字符。`startDate` 为日期，不带时间和时区。
- 每个账号只要有学期，就恰好有一个 `active`。
- 前端用 `startDate` 计算周次和默认课次标题，后端不用算。规则见文末。

### 课程

```json
{
  "id": 7,
  "semesterId": 3,
  "code": "COMP SCI 577",
  "name": "Introduction to Algorithms",
  "meetings": [
    { "day": 1, "start": "09:30", "end": "10:20" },
    { "day": 3, "start": "09:30", "end": "10:20" }
  ],
  "archived": false
}
```

- `code` 为 1 至 30 字符，`name` 为 1 至 200 字符，均去首尾空白。迁移来的旧课程 `code` 可以是空字符串，前端会改为显示课程名。
- `meetings` 可以为空数组，表示时间不固定，不能返回 null。`day` 为 1 至 7，1 是周一。`end` 必须晚于 `start`。
- 时间是用户当地的钟点，不带时区，原样存取，不要换算成 UTC。**格式必须是 `HH:mm`。** Jackson 默认把 `LocalTime` 写成 `09:30:00`，前端按字符串比较和显示，带秒会出错，需要加 `@JsonFormat(pattern = "HH:mm")`。
- 接口允许不同日子时间不同，也允许同一天有两节。新建页仍共用一个时段。编辑页按已有时段分组，改课名、课号或学期时不提交未编辑的课表。

### 课次

在现有字段上增加布尔值 `archived`，`GET /api/lectures/{id}` 里的 `lecture` 也要包含。

## 接口

所有接口都要登录，只能访问自己的数据，资源不存在或属于他人时返回 404，字段不合法返回 400。写操作照常校验 CSRF。

| 方法及路径 | 请求 | 返回 |
| --- | --- | --- |
| `GET /api/semesters` | 无 | 200，学期数组，顺序不限 |
| `POST /api/semesters` | `{"name":"2027 春季","startDate":"2027-01-19"}` | 201，新学期，自动成为当前学期 |
| `PATCH /api/semesters/{id}` | `name`、`startDate`、`active` 任选 | 200，更新后的学期 |
| `DELETE /api/semesters/{id}` | 无 | 204，里面的课程、课次、字幕和术语一起删除 |
| `GET /api/courses` | 无 | 200，新建的在前，**包含已归档的** |
| `POST /api/courses` | `semesterId`、`code`、`name`、`meetings` | 201，新课程 |
| `PATCH /api/courses/{id}` | 上述字段和 `archived` 任选 | 200，更新后的课程 |
| `DELETE /api/courses/{id}` | 无 | 204，课次、字幕和术语一起删除 |
| `GET /api/courses/{id}/lectures` | 无 | 200，按开始时间倒序，**包含已归档的** |
| `PATCH /api/lectures/{id}` | `title`、`archived` 任选 | 200，更新后的课次 |
| `DELETE /api/lectures/{id}` | 无 | 204，字幕一起删除 |

- `PATCH` 只改请求里出现的字段。`meetings` 出现时整体替换。空对象、未知字段和显式 `null` 返回 400。迁移的旧课保留空课号时省略 `code`。
- 学期的 `active` 只会传 `true`，同时取消原来的当前学期。收到 `false` 时返回 400，避免出现没有当前学期的情况。
- 删除当前学期后，剩余学期中 `startDate` 最晚的自动成为当前学期。同日取 ID 最大的一项。
- `semesterId` 必须是当前账号自己的学期，否则返回 404。
- 归档只影响显示，不删数据，也不影响查看和导出。归档课程时不改动里面课次的 `archived`。

### 409：还有课没结束

以下情况返回 409，前端会提示“还有课没结束，先结束再操作”：

- 归档或删除课程、删除学期时，里面有 `endedAt` 为 null 的课次。
- 归档或删除的课次本身还没结束。

重命名没结束的课次是允许的。前端的 409 提示只有这一种说法，请不要在这些接口上用 409 表示别的错误。

## 数据一致性

- 学期写入先锁账号行。事务内先取消旧标记，再设置当前学期，部分唯一索引防止重复。课程通过复合外键引用同账号的学期。
- 课表独立存于 `course_meetings`。课程列表批量查询课程和课表。多次查询组成的回看、导出等使用同一数据库快照。
- 开课与归档、删除锁定同一课程。学期删除按 ID 顺序锁定课程后检查未结束的课次。课次删除和字幕提交锁定同一课次。
- 外键级联删除下属记录。已删除字幕的翻译回写按 ID 与租约更新零行。已删除课次的补交请求返回 404，浏览器停止自动补存，保留该账号和课次的本地待存字幕，可从原课次地址下载。

## 迁移已有数据

[V7 迁移](../backend/src/main/resources/db/migration/V7__semesters_schedules_and_archives.sql) 保留已有 ID、课次、术语和字幕。

1. 给每个有课程的账号建一个「原有学期」并设为当前学期。`startDate` 取该账号最早一次课次的日期，没有课次时取最早的课程创建日期。旧数据没有账号时区，统一按 UTC 取日期，用户可在页面上修改。
2. 已有课程归入这个学期，`code` 为空字符串，没有上课时间，`archived` 为 false。
3. 已有课次的 `archived` 为 false。

没有课程的账号不用建学期，前端会在第一次建课时引导创建。

[V8 迁移](../backend/src/main/resources/db/migration/V8__lecture_requests_and_events.sql) 添加可空的开课 UUID、同课程去重索引、归档索引和课次通知触发器。旧课次的请求 ID 留空，无需回填。

## 联调检查

- 新账号第一次建课，依次创建学期和课程，刷新后内容还在。
- 旧账号登录后，原来的课程、课次和字幕都在。
- 新建第二个学期后，它成为当前学期，侧栏里另一个折叠。切换和删除后，仍只有一个当前学期。
- 上课时间原样返回 `09:30`，不带秒，换时区后不变。
- 上课中归档或删除课程返回 409，结束后可以操作。
- 删除课程后，搜索不再返回里面的字幕，其他课程不受影响。
- 换账号后列表仅含本账号数据，按他人资源 ID 读写返回 404。
- 通过 Caddy 直接打开和刷新 `/archive`。

## 当前选择与后续范围

- 搜索沿用原有范围，包括已归档的内容。
- 已归档课程要先恢复再开课。直接调用开课接口返回 400，避免与未结束课次的 409 提示混淆。
- 注册、邀请码、术语编辑和跨课搜索的页面还没做，对应的后端接口已有。
- 从零添加多个不同时段的界面还没做。已有多个时段可以逐组修改。

## 参考：默认课次标题

由前端计算，`POST /api/courses/{id}/lectures` 照常传 `title`。`Week1.3` 表示第 1 周的第 3 节。

- 周一换周。周中开学时，那一周也算第 1 周，只数开学后的课。
- 今天有课时取正在上或接下来的一节，今天的都上完了取最后一节。今天没课取下一节。
- 时间不固定的课，按这周已经上过几节往后数。

实现和测试在 `frontend/src/lib/schedule.ts` 与 `schedule.test.ts`。
