# GoAdmin Kit — Phase 3.3 Media 实施计划

状态：**IMPLEMENTATION APPROVED — PHASE 3.3 ONLY**。日期：2026-11-13。本文为实施与隔离验收依据；持久化开发库升级和现有容器变更仍须单独授权。

实施进度与实际验收缺口见 `docs/PHASE33_COMPLETION_REPORT.md`。以下恢复、故障注入和维护目标是验收标准；未在代码中验证的条款不能视为已交付。

## 1. 范围与现状依据

本计划严格以 `docs/PHASE3_ROADMAP.md` 的 Phase 3.3 为边界：可复用的媒体库，支持上传、查询、预览/下载、删除、本地存储和将来的 S3-compatible 接口；不实现云存储，也不进入 3.4。字节不入 PostgreSQL，不直接暴露存储根目录。Migration 7 只在隔离数据库验证，不迁移现有持久化开发库。已确认的固定约束：普通文件 25 MiB、图片 10 MiB；仅 PNG/JPG/WebP/PDF/TXT；不支持 SVG/HTML/JS/可执行文件；全部文件私有且需要有效 Session 和相应 `media:*` 权限；仅实现 Local Storage，S3/R2 只预留接口；保留删除 tombstone；无共享持久存储时禁止多实例横向扩容。前端固定为 Next.js App Router，不引入 Vue 或独立 Worker。

已核对的代码接入点：

| 现有实现 | Media 设计约束 |
| --- | --- |
| `bootstrap/app.go` 只注册 Auth/IAM/Menus/Dashboard/Settings，Gin 的 `ReadTimeout=10s`、`WriteTimeout=15s` | 以后新增 Media 注册；第 5 节明确全局硬上限和普通/Media 路由期限及其回归测试。 |
| `security.Guard.Protect()` 对 API 状态变更检查 Origin、Sec-Fetch-Site、CSRF Cookie 与 `X-CSRF-Token`；Session Cookie 为 HttpOnly；默认不信任代理 | Media 写入/删除原样通过全局 Guard；不传递不可信代理身份；每个 Handler 再验 Session 和实时 RBAC。 |
| `settings` 为 Handler → Service → SQL Repository；`branding.logo_path` 仅接受同源绝对路径，PUT 在 core 元数据行锁内更新并审计 | 保持原路径兼容；媒体选择由 ID 生成受保护内容路径，引用校验与删除互斥必须复用同一锁。 |
| `menus` 有固定 `pageRegistry`、图标白名单、前端页面映射及 `menus-init` 幂等种子；`menus/my` 同时检查角色菜单分配和权限 | 只增加已注册的 `/admin/media` 页面，不能把菜单隐藏视为 API 鉴权。 |
| `frontend/lib/backend.ts` 只代理白名单路由，JSON 请求最多 1 MiB、读取全部 body、5s 上游超时、响应全部缓冲；只转发白名单头/Cookie | 媒体路径单独加精确方法白名单和流式分支；原有 JSON/认证代理行为维持不变。 |
| `frontend/services/admin.ts` 给非 GET 取 CSRF，并假设 JSON 响应；`AdminShell` 获取 `/auth/me`、有效权限和动态菜单 | 媒体上传走专用 multipart 客户端；内容响应单独按二进制处理；`/admin/media` 用 `media:view` 页面门槛。 |
| Migration 6 已有 `system_settings`，`security_events` 允许 `setting`，`menus_component_key_check` 允许 `settings` | Migration 7 只增量扩展这些 CHECK；不改 1–6；`database.Ready` 会按嵌入的最新版本判定。 |

Phase 3.2 验收为 CONDITIONAL GO；持久化开发库仍为 v1，不能把新二进制/Media API 直接用于该库的功能验收。Phase 3.3 的开发及浏览器测试必须使用隔离 PostgreSQL、独立存储根和独立进程；不运行 `make up`，不重启容器。

## 2. 架构与职责

```text
Browser /admin/media, /admin/settings
  │ same-origin Cookie, CSRF; bounded multipart or GET
  ▼
Next.js /api/v1/[...path]  ── exact Media method/path allowlist
  │ bounded streaming request/response; no client-provided upstream URL
  ▼
Gin global Guard ── Media Handler ── Session DB check + live RBAC
                        │
                        ▼
                    Media Service ───── Settings Service (logo reference)
                     │          │
                     ▼          ▼
             SQL Repository   Storage Provider interface
                     │          │
                PostgreSQL   Local private root (future adapter: S3-compatible)
               metadata/events        opaque object keys, no static serving
```

- **Handler**：精确路由、会话与权限、参数/请求大小校验、限制 multipart 字段数量、把文件流交给 Service；返回 `code/message/data`（二进制内容接口除外），映射固定公开错误。不得读取整个文件进内存；超时/取消向下传播。
- **Service**：单一文件类型/扩展名策略，安全展示名、MIME 嗅探和深入校验，SHA-256、对象键、上传/删除状态机及补偿；协调固定的数据库锁顺序。业务逻辑不拼接磁盘路径。
- **Repository**：参数化 SQL、事务、索引分页、状态条件更新、引用/权限复核与 `security_events` 原子写入。沿用现有 GORM 拥有的 `sql.DB` 池，不使用 AutoMigrate。
- **Storage Provider**：写入必须显式获得稳定的 `upload_operation_id`；业务接口和本地维护接口分开，不能由 Provider 任意拼接磁盘路径。接口示意（类型名为设计约定）：

  ```text
  Storage.Put(ctx, operationID UUID, opaqueKey, reader, exactSize, sha256)
  Storage.OpenVerified(ctx, opaqueKey, expectedSize, expectedSHA256) -> verified immutable stream
  Storage.Stat(ctx, opaqueKey); Storage.Delete(ctx, opaqueKey)
  LocalMaintenance.Scan(ctx, kind: staging|incoming|objects|quarantine, cursor, limit) -> bounded typed entries
  LocalMaintenance.Verify(ctx, operationID, opaqueKey, expectedSize, expectedSHA256) -> fixed outcome
  LocalMaintenance.Quarantine(ctx, opaqueKey, dbLookupOutcome) -> fixed outcome
  LocalMaintenance.Cleanup(ctx, kind: staging|incoming|quarantine, typedEntryRef, dbLookupOutcome) -> fixed outcome
  ```

  `typedEntryRef` 由受控 Scan 结果产生，只能是对应目录的 UUID operation ID 或经模式验证的不透明 key；`dbLookupOutcome` 由 Repository 给出匹配行状态/key 或经两次确认的无行结果，不是调用者提供的路径。`LocalMaintenance` 只接受受控种类和结构化标识，不接受任意绝对/相对路径、通配符或递归删除；Service 先从 Repository 查映射与状态，有 DB 行时获得维护 claim，无行时依赖维护 advisory lock、TTL 和再次 DB 查询，再调用维护接口。ready staging 的 claim 只锁定 staging 清理，不许可正式对象删除；删除业务在 claim 活跃时应等待或返回冲突并重验状态。最终对象删除仍走 `Storage.Delete`，且仅在 DB 确认非 ready、operation ID 与 key 匹配后调用。`Put` 完成第 6 节持久化顺序才成功，`OpenVerified` 只返回**已经完整验证、只读且不会在发送期间被原对象修改的快照流**；删除不存在的对象幂等，写入不能覆盖已有对象。错误用固定分类，不外传路径/凭证。将来的 S3-compatible Provider 不实现 `LocalMaintenance` 目录枚举，但必须提供等价的 operation ID→对象键核对、列举/定位未完成操作、隔离/幂等清理与完整性验证业务语义，经独立适配器验证后才可启用；不把 ETag 当 SHA-256 或透传未验证远端流。

## 3. Migration 7 数据库设计（此处仅为设计，不执行）

文件名预定 `000007_media.up.sql` 与 `000007_media.down.sql`。Up 仅用 versioned SQL，在事务内创建 `media_files`，扩展既有约束、插入受控权限，并将 `app_metadata.core.schema_version` 更新至 7。`schema_migrations` 继续由 golang-migrate 管理。不得修改已发布迁移 1–6。

| 列 | 类型/约束 | 意义 |
| --- | --- | --- |
| `id` | UUID PK，`gen_random_uuid()` | API 身份，不作为用户指定路径。 |
| `upload_operation_id` | UUID NOT NULL UNIQUE | 生成于读取上传流之前；持久记录贯穿 pending、ready、失败及 tombstone；与临时文件名一一对应，不把用户文件名用于关联。 |
| `storage_key` | `varchar(128)` NOT NULL UNIQUE，限定生成格式 | 服务端密码学随机不透明键（至少 128-bit 熵，可用 UUID/随机字节及固定分片），不包含原文件名。 |
| `original_name` | `varchar(255)` NOT NULL，非空 | 经过控制字符/路径分隔符处理的安全展示名；不用于存储寻址。 |
| `extension` | `varchar(12)` NOT NULL，受控小写值 | 实际内容与扩展名匹配后的规范后缀。 |
| `mime_type` | `varchar(100)` NOT NULL | 后端探测/格式校验所得，不信任客户端头。 |
| `byte_size` | `bigint` NOT NULL，`1..26214400` | 精确字节数；对象大小上限 25 MiB。 |
| `sha256` | `bytea` NOT NULL，`octet_length=32` | 对原字节计算，不用 S3 ETag 代替。 |
| `width`, `height` | nullable integer，须同时为空或均为正且不超安全上限 | 经安全图像解析后的尺寸；文档为 NULL。 |
| `uploaded_by` | nullable UUID FK `admin_users(id) ON DELETE SET NULL` | 用户硬删除时保留元数据；审计 actor 保持原有独立字段。 |
| `visibility` | `varchar(16)` NOT NULL DEFAULT `private`，受控枚举 | 本期所有上传均为 private；不提供公开切换/匿名内容路由。 |
| `status` | `varchar(16)` NOT NULL，枚举 `pending/ready/deleting/delete_failed/deleted/failed/cleanup_failed/unavailable` | 文件与数据库跨资源操作的恢复点；只向正常列表显示经过恢复门禁核验的 ready。`cleanup_failed` 需人工介入；`unavailable` 表示恢复/完整性检查确认缺失或损坏，保留记录与审计。 |
| `verified_generation` | nullable UUID | 最近一次完整性核验通过的启动代次；仅与 binding 中当前已完成代次匹配的 ready 行可见。新上传在同一 ready 事务写入当前代次。 |
| `reconcile_attempts`, `next_reconcile_at`, `last_error_code` | 非负 integer DEFAULT 0、nullable timestamptz、nullable 受控短字符串 | 有界重试与人工排障；仅保存固定错误类别，绝不保存原路径或异常原文。 |
| `reconcile_claim_id`, `reconcile_claim_until` | nullable UUID、nullable timestamptz，必须同时为空或非空 | 恢复器的有界租约；业务 ready 提交和恢复结果均校验 claim，防过期维护者覆盖新状态。 |
| `created_at`, `updated_at`, `deleted_at` | `timestamptz`，前两项 NOT NULL DEFAULT `clock_timestamp()`，后者 nullable | UTC 存取与展示；删除保留 tombstone 和事件引用。 |

索引：唯一 `upload_operation_id` 和 `storage_key`；部分索引 `(created_at DESC,id DESC) WHERE status='ready'`，可加 `(mime_type,created_at DESC,id DESC) WHERE status='ready'`、`(uploaded_by,created_at DESC,id DESC) WHERE status='ready'`；恢复扫描索引 `(status,next_reconcile_at,updated_at) WHERE status IN ('pending','deleting','delete_failed')`。约束 `pending/deleting` 必有 `next_reconcile_at`；`delete_failed` 在 `reconcile_attempts<5` 时必有调度值、达到 5 时必须为 NULL；`ready/deleted/failed/cleanup_failed/unavailable` 为 NULL（人工重试须先显式转回适当中间态），NULL 永不被自动扫描选中。`cleanup_failed` 不自动重试，只供人工检查。列表采用稳定 `(created_at,id)` 顺序和有上界的 `page/page_size`（如 page≤1000、page_size≤100），搜索只允许有界展示名子串或索引可支持的精确过滤，避免无界扫描；复杂全文检索不属于本期。所有时间边界以 PostgreSQL `timestamptz`/UTC 表达。

Migration 7 还需：

1. 在 `system_settings` 增加 nullable `media_file_id UUID REFERENCES media_files(id) ON DELETE RESTRICT`，并约束非空时 `key='branding.logo_path'` 且 `value_json` 是规范的 `/api/v1/admin/media/{id}/content` 字符串。已有自定义同源 logo_path 行保持 `media_file_id=NULL`，不做强制转换。
2. 新增单行 `media_storage_binding`（固定主键、`root_id UUID NOT NULL`、`active_verify_generation UUID NULL`、`verification_state` 枚举 `checking/complete/failed`、`verified_at timestamptz NULL`、`local_scan_cursors` 为仅含 `staging/incoming/objects/quarantine` 受控键的有界 JSON、UTC 创建时间），与私有存储根内的只读标识文件匹配；用于第 8 节的库/文件根绑定、启动防多实例及第 9 节的持久化核验门禁。`active_verify_generation` 在每次启动检查开始时换代，只有 `verification_state=complete` 的当前代次可向外展示文件；每个目录类的 cursor 仅供有界维护枚举并在 DB 中持久轮转。空库初始化须显式确认数据库身份和根路径，禁止误绑定持久化开发库。本表不保存文件字节。
3. `security_events_target_type_check` 从现有 `user/role/menu/setting` 扩展到 `media`；`menus_component_key_check` 从现有固定项扩展到 `media`。插入 `media:view`、`media:upload`、`media:delete` 到 `permissions`，`ON CONFLICT(code) DO NOTHING`，不自动授予普通角色。
4. Down **仅在隔离库测试**：要求 API/维护命令先停写，并在同一个迁移事务内先做保护性断言，只要 `media_files` 有**任何**行（包括 `failed`、`cleanup_failed`、`unavailable` 和 `deleted` tombstone）就抛错，绝不执行 `DROP TABLE`/`DELETE`；同时，只要有关联 `media` 审计事件、media 权限的 `role_permissions` 授予、关联 `role_menus` 或 media 菜单记录，也必须拒绝回滚，不能为了通过旧 CHECK 而删除历史/授权。只有所有 SQL 检查都通过的真正空媒体环境，才按依赖倒序移除新约束/列/表、无引用的 binding 元数据及 catalog 权限、恢复 v6 CHECK 与元数据版本。SQL **不能检查磁盘**：受控回滚前置检查必须确认所绑定 root 无任何对象/待恢复文件；非空则拒绝操作，Down 绝不自动删除文件。直接绕过前置检查运行 golang-migrate 仍无法证明文件根为空，因此禁止将 Down 用于生产自助回滚。在隔离库测试 v7→v6→v7，并断言包含 tombstone/审计/授予的回滚均原子拒绝。不得以生产回滚清数据为常规恢复方案。

## 4. API 与权限

所有路径均为 `/api/v1/admin/media` 下的固定白名单，使用当前 HttpOnly Session；无会话 401，无权限 403。写入走既有 Origin + CSRF 校验；各次敏感写事务内再确认操作权限，防止授权变化与操作提交之间的竞态。GET 禁止跨用户无授权读取，任何媒体无公开直链。

| 方法/路径 | 权限 | 输入与成功结果 | 重要错误 |
| --- | --- | --- | --- |
| `POST /api/v1/admin/media` | `media:upload` | `multipart/form-data`，恰好一个名为 `file` 的文件，无额外文件；返回 200、`data` 为元数据，不回传 key 的存储路径 | 400 格式、403 CSRF/权限、413 过大、415 不支持类型、422 内容无效、503 存储不可用。 |
| `GET /api/v1/admin/media` | `media:view` | `page`, `page_size`, `type=image\|document`, `q`（有长度界限）；`{items,total,page,page_size}`；默认仅 ready、private | 400 参数、403 权限。 |
| `GET /api/v1/admin/media/:id` | `media:view` | UUID 元数据，不含私有磁盘路径、内部错误、上传 token | 400 无效 ID、404 不存在/非 ready。 |
| `GET /api/v1/admin/media/:id/content` | `media:view` | 默认：安全图片可 `inline` 预览，其他类型 `attachment`；`?download=1` 一律附件。二进制流，不套 JSON envelope | 404 不可见、503 校验/存储故障；本期统一拒绝 Range 请求为 416，不返回部分字节。 |
| `DELETE /api/v1/admin/media/:id` | `media:delete` | 200 标准 envelope；已删除按 404（前端容忍重复提交） | 409 被 Logo 引用/并发冲突，503 删除未完成且可重试。 |

原始 `storage_key` 不出现在 API 响应；元数据只含 ID、展示名、受控类型/尺寸/字节数、SHA-256 十六进制（若需要）、操作者最小身份和 UTC 时间。所有响应 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`；内容响应使用经规范化的 `Content-Type`、安全的 RFC 6266/5987 `Content-Disposition` 和实际 `Content-Length`，不回显上传时提供的任意头。不支持任意 storage key、URL 或路径参数代理。OpenAPI 单独声明 binary response 与固定的 413/415/416；Go 和 Next 的容量不足统一映射 503/50301 或 503/50302（代理不可用），不公开 507/磁盘路径；现有 `response.Reject` 增补固定公开映射及覆盖测试。重复提交同一文件是两个独立 operation ID/媒体记录，不按内容哈希自动去重；响应丢失后先查列表再决定是否重试。

## 5. 三层限额与流式传输

同一个部署配置 `MEDIA_MAX_FILE_BYTES` 默认为 **25 MiB = 26,214,400 bytes**，启动时验证范围及三个服务的配置一致性；图片独立上限 **10 MiB = 10,485,760 bytes**。multipart 传输总上限 **26 MiB = 27,262,976 bytes**（仅给边界/文件名/字段 1 MiB 预算），这些值和 MIME 策略在前端提示、Next、Go、Local Provider 测试中同步；在代理/反向网关部署还须配置至少 26 MiB 的请求上限以及不短于 60 秒上传、90 秒下载的链路期限，额外收紧须在部署前端到端验证。本期 Compose 不包含另一个反向代理。前端预检只是体验，不能替代服务端。

1. **浏览器/Next**：先以 `File.size` 拦截明显超限；媒体分支明确使用 Next.js **Node.js Runtime**（不使用 Edge），只接受 POST multipart 且 Content-Type 有合法 boundary。Content-Length 超 26 MiB 立即 413；不论存在、缺失或伪造小值，仍在流读取时逐块计数，超额立即取消；不调用 `request.formData()` 或 `arrayBuffer()`。真实上传进度由浏览器 `XMLHttpRequest.upload.onprogress` 实现，不使用不能可靠反映浏览器上传字节的 `fetch` 进度猜测；界面区分“已发送到 Next”与“后端保存完成”。
2. **Go API**：进入 multipart 解析前使用 `http.MaxBytesReader(..., 26 MiB)`，`MultipartReader` 流式读至私有临时文件，只接受一个文件、少量限定字段和受限名称；真实文件读数超 25 MiB 或图片超 10 MiB 即停止并清理；没有 Content-Length 也必须生效。Media 上传从路由接收起总预算 60 秒，下载从接收起最多 90 秒且连续 15 秒无写出即停止；具体 HTTP 连接上限和普通 API 期限见下文，不依赖 Handler Context 单独解除连接期限。
3. **Storage**：Provider 的 `Put` 用独立的精确长度/上限计数与独占创建防护，原子发布本地完整文件，校验写入字节数，失败清临时对象；即使绕过代理和 Handler 也不能写入超限对象。临时空间、总磁盘配额/容量告警须可配置；先在测试环境模拟磁盘满和中途断流。

### Next.js 流式代理时序

```text
XHR(File/FormData, Cookie + X-CSRF-Token) -- upload.onprogress --> Node Route Handler
  1. 精确匹配 POST /admin/media 或 GET /admin/media/:UUID[/content]、DELETE /:UUID；
     UUID 先做全串验证，不接受编码斜杠、路径正规化后追加片段、未知方法/参数。
  2. Node 预检请求头后，用计数 ReadableStream/TransformStream 管住 26 MiB；
     fetch(固定 API_INTERNAL_URL + 已验证路径, {body: stream, duplex: 'half', signal})。
  3. 下游浏览器断开/取消 XHR -> request.signal/stream.cancel -> AbortController
     取消上游 fetch 并关闭读取器；上游拒绝/超时 -> 取消下游读取与转发。
  4. Go Guard -> Session/RBAC -> MaxBytesReader -> MultipartReader -> 私有暂存与 DB。
  5. 上游 JSON 响应按小额上界读取；内容 GET 将 upstream.body 包装为可取消
     ReadableStream 直接交给 Response，不用 arrayBuffer；客户端取消则取消上游。
```

请求头仅按用途转发 `Accept`、经验证的 `Content-Type`（含原 multipart boundary）、`Origin`、`X-CSRF-Token`、`Sec-Fetch-Site`，以及筛选并限制长度的 `goadmin_session/goadmin_csrf` Cookie；不透传 Host、Forwarded、X-Forwarded-*、Authorization、任意客户端 `X-Request-ID`。浏览器自动附带同源 Cookie，XHR 不手写 multipart Content-Type。上游 URL 只能由已验证路径加固定内部 base 组成；仅允许 `download=1` 与已声明列表过滤参数，不转发其它查询参数。下游只复制经白名单审核的二进制响应头和上游生成的 Request ID；拒绝不合法的 Content-Disposition/Length，不复制 Set-Cookie。上传的上游首字节等待最多 15 秒且受请求剩余总预算限制；**下载首字节不使用这条上传期限**，必须先允许 Go 完成快照准备/完整性验证。请求取消立即停止读写。输出流已经发送头后再失败不能改为 JSON 503：必须截断传输、让客户端判定为失败并允许重试，绝不呈现“下载完成”。

### Go HTTP Server 超时的确定方案

单个 Gin 单体 HTTP Server 继续服务普通 API 和 Media。`ReadHeaderTimeout=5s`、`IdleTimeout=60s` 不变；**全局 `ReadTimeout=75s`、`WriteTimeout=100s`** 是所有连接的硬上限（包含 Media 上传和下载），不再保留现有 10/15 秒作为全局值。为了不放宽普通 API，Gin **外层**的原始 `net/http` Handler 在读 body 前按严格方法/路径匹配设置 `http.ResponseController` 的连接读写 deadline：普通 API 自请求接收起读 **10s**、写 **15s**；Media 上传读 **65s**、写 **75s**，同时 Handler Context **60s**；Media 内容下载读 **10s**、写绝对 **95s**，同时 Handler Context **90s**，每次发送块前再将写 deadline 收紧为 `min(开始+95s, 当前+15s)`。其余媒体元数据/删除走普通 API 10/15s。Go 与 Next 两侧总预算均不可超出各自上限；慢速传输应由较早到期的上限明确终止，而不是无限等待。

| 阶段 | Next Node 代理（从请求进入起） | Go Handler/连接（从 Go 接收起） | Storage Provider 子预算 |
| --- | --- | --- | --- |
| 上传 POST | 总计 60s；请求体发送完后等上游首字节 `min(15s, 剩余总预算)`，随后有界 JSON 响应 | Handler 60s；读 65s、写 75s；Server 读 75s、写 100s | Put 与持久化必须在 Handler 剩余预算内结束，超时 pending 留给 reconcile。 |
| 内容 GET 验证/首字节 | 总计 90s；首字节等待至多 45s（含 Go 鉴权与完整快照校验），**不是** 15s | Handler 总计 90s；连接读 10s、写绝对 95s；全局写 100s | OpenVerified 独立最多 40s，且不得超过 Handler 剩余预算；校验失败/超时须在响应头之前返回固定错误。 |
| 内容 GET 首字节后 | 总预算余量，连续 15s 无上游响应字节即取消；客户端取消立即传递 | Handler 剩余 90s，总写 95s；每块写 deadline `min(开始+95s, 当前+15s)` | 仅从同一已验证不可变句柄连续读取，受 Handler 取消约束。 |

首字节指有效 HTTP 响应头/首个数据块；Next 的 45s 是包含鉴权/快照的上界，Go 为这一步分配 40s 且须在余下 5s 内发出首字节，否则 Next 返回受控超时；超出任一阶段预算即取消上游工作。90s 为 Next 从请求进入算起的总上限，Go 自收到请求起也至多 90s，二者不要求同时结束，先到期者终止。成功的文件必须在 45s 内完成首字节准备且总传输在 90s 内完成；这属于有意的服务等级限制，不会把 15s 下载空闲计时提前到校验阶段。

`ResponseController.SetReadDeadline/SetWriteDeadline` 只改变底层连接 I/O 期限，不会自动停止 CPU、数据库或文件操作；Handler Context 只给支持取消的下游工作传递取消信号，**不能延长已经触发的 `http.Server.ReadTimeout/WriteTimeout`，也不能保证写客户端不会卡住**。每段读写都检查 context，下载按块收紧空闲写期限；超时后关闭内容流并清理上传暂存。外层 wrapper 使用原始 net/http ResponseWriter 执行 deadline 设置，Gin 不负责透传该能力；若运行平台返回不支持则**该请求拒绝处理并使 Media readiness 失败**，绝不退回到 75/100 秒的普通路由。通过真实 HTTP 集成测试验证 wrapper 生效，普通 API 10/15s 行为保持原样；这就是本设计唯一的全局调整方案，不留实施时再选择的分支。

测试分别控制慢速上传超过 60s（包括无 Content-Length）、下载校验持续超过 15s 但不足 40s 时正常返回首字节、校验超 40s、首字节超 45s、首字节后 15s 无数据、累计 90s、客户端中途关闭连接/取消 XHR、服务端 Handler Context 到期和 HTTP 连接 deadline 到期；断言传输取消、后端停止读取、文件/DB 进入可恢复状态、既有 JSON/登录/健康检查不退化。测试使用隔离进程和短化测试专用期限，不等待完整分钟；另在独立浏览器环境检查实际 25 MiB 文件的正常上传与下载。

流式 GET 内容也走专用代理分支，不使用现有 `upstream.arrayBuffer()`；取消时关闭后端对象流；Next 输出只保留受控 `Content-Type/Length/Disposition`、`X-Content-Type-Options`、`Content-Security-Policy`、`Cache-Control`、`X-Request-ID` 等必要头，且不得弱化后端的附件/CSP 策略；不传 Set-Cookie、内部路径或任意上游响应头。下载 API 错误仍用标准 JSON envelope；前端下载先检查状态/类型，再保存 Blob 或同源附件。不能在日志中写 Cookie、CSRF、文件字节、原始文件名或绝对存储路径。

## 6. 文件内容与路径安全

- 初版白名单：`.png`/`image/png`、`.jpg|.jpeg`/`image/jpeg`、`.webp`/`image/webp`（图片）；`.pdf`/`application/pdf`、`.txt`/`text/plain`（文件）。SVG、HTML、XML、脚本、可执行文件、压缩包、未知/双重危险后缀拒绝；客户端 Content-Type 仅为提示。嗅探首 512 字节并进行格式校验：图片 `DecodeConfig`/尺寸及解码资源上限，PDF 魔数/基本格式检查，TXT UTF-8 与控制符规则；嗅探不足以证明没有恶意内容，部署仍需独立恶意软件扫描策略。
- 展示名取文件名而非路径：拒绝或剥离 `/`、`\`、NUL、控制字符/CRLF、不可见双向控制符；限制 UTF-8 字节与长度，仅规范扩展名参与类型验证。下载时使用编码后的安全展示名与保守 ASCII 退化名；永不拼接到存储路径。
- 对象键由服务器生成并校验固定模式；存储根 `MEDIA_STORAGE_ROOT` 是仅供 Media 使用的绝对路径，位于 web/source 与公开挂载之外。固定布局为 `<root>/staging/<operation-id>.part`（初次接收）、`<root>/objects/.incoming/<operation-id>.part`（最终发布前）、`<root>/objects/<key-prefix>/<opaque-key>`（最终对象）及受控的 `<root>/downloads/` 校验快照。`staging`、`objects`、`downloads` 在同一私有文件系统；临时文件名只含服务端随机 ID，pending 行关联 `upload_operation_id`、`storage_key` 和摘要，绝不通过用户文件名推断所属。采用文件描述符相对目录操作（如 Go `os.Root` 能力）并逐层防 symlink/替换，`0700` 目录与 `0600` 文件；启动时拒绝 root 或任意受控子目录的符号链接、跨设备暂存以及过宽的权限。不接受客户端路径、`..`、绝对文件名或任意文件系统 URL。

**Local Put 的原子发布与持久化顺序**：①从 `staging/<operation-id>.part` 复制至独占创建的 `.incoming/<operation-id>.part`；②读取 `.incoming` 的实际大小并计算 SHA-256，与 pending 元数据的大小和摘要逐字节对比；③对 `.incoming` 文件执行 `fsync`；④使用目标存在时**必定失败**的原子发布操作将其发布至最终键，禁止普通会覆盖目标的 `rename`，不支持 no-replace 原语的平台拒绝启动/写入；⑤对最终目标目录执行 `fsync`；⑥若发布移除了 `.incoming` 的目录项，对 `.incoming` 源目录执行 `fsync`，若使用 hard-link 再 unlink 也须完成此步骤；⑦全部成功后 `Put` 才返回，Service 才提交 DB `ready` 与审计。任何目录 fsync 失败都视为发布结果未确认，不能写 ready；按 pending 的补偿/崩溃恢复核查并清理，不能因文件已可见就推断持久成功。创建新分片目录时还须 fsync 其父目录。该顺序在断电模拟、进程崩溃、目标已存在和发布后目标/源目录 fsync 失败注入中逐点验证；恢复只依据 DB 与可校验的对象状态，不把不确定对象展示为 ready。
- Local Provider 在复制前和写入时检查可用磁盘空间，并按配置的总占用配额将 `staging`、`.incoming`、`objects`、`downloads` 都计入，同时在单实例内为并发写入/下载快照预留预算，最低保留空闲空间；容量不足返回固定 507/503 类别并清理未完成的文件。重启后重新核算占用。临时文件只能在 DB 查询确认无活跃 upload operation、超过两小时宽限期且被维护任务锁定时回收；不按通配符删除未知路径。最终对象无 DB 关联时仅隔离到同根受限 `quarantine`，保留至少 24 小时且复查数据库之后才允许有界删除；数据库不可用时不得清理。配额/回收必须覆盖异常断流和磁盘满测试。
- 上传流中计算 SHA-256 和实际大小；本地发布前按上述顺序验证 `.incoming` 文件，下载时只调用 `OpenVerified`：从受保护的最终对象复制至独占 `downloads/<random-id>.part`，受 25 MiB 上限约束；关闭写入句柄，在**校验前**以防符号链接方式打开该快照的只读句柄。支持的平台立即取消目录项，保留只读句柄；不支持此操作的平台以独占权限隔离并按 TTL 清理。随后从**这个只读句柄**计算实际长度和完整 SHA-256，与 DB `byte_size`/`sha256` 比较；不匹配就关闭并清理快照，**在写 HTTP 响应头之前**返回 503 并标记/告警不可用。匹配后将同一只读句柄定位到起点，直接将其字节作为 HTTP 输出，完成或取消后关闭。**禁止**校验原对象后关闭再打开另一份文件、或校验快照后重新按路径打开；提交给客户端的字节必须来自已完成 SHA-256 校验的同一不可变快照。即使原对象在验证后被替换，当前响应的已验证字节不变；快照满/写入失败不发送任何内容。未来 Provider 必须提供同等已验证且不可变的快照语义，不能把 S3 多段上传 ETag 当 SHA-256。下载图片只允许受控 inline；PDF/TXT 始终为 attachment，仅展示元数据，不提供内联预览；若以后增加内联 PDF 必须独立安全评审。
- 内容全部私有、同源、有 Session 与 `media:view`；禁用静态资源映射、公开目录、跨域读取与脚本解释。PNG/JPG/WebP 在格式校验后可 `inline` 且必须携带准确的受控 `Content-Type`、`nosniff`、`no-store` 与保守 CSP（如 `default-src 'none'; sandbox`，需在浏览器实测可展示）。PDF/TXT **只允许 `Content-Disposition: attachment`**，MIME 分别固定为 `application/pdf`、`text/plain; charset=utf-8`；携带 `nosniff`、`Cache-Control: no-store`、`Content-Security-Policy: sandbox; default-src 'none'`、安全 ASCII 回退及 RFC 5987 编码文件名。PDF/TXT 不进入 iframe/object/embed、不创建可复用内联 Blob URL、不提供内联预览；媒体页面只显示元数据、文件图标与下载按钮。`?download=1` 对图片也返回附件。对跨租户授权的扩展留到引入真实租户模型后讨论。

## 7. 文件生命周期、锁顺序与恢复

### 统一数据库锁顺序

同一事务需要 core 与媒体行时，唯一顺序是 **`app_metadata(component='core') FOR UPDATE` → `media_files` 目标行 `FOR UPDATE` → `system_settings` 写入/检查**。不允许媒体行锁后再取 core；所有磁盘 I/O 均在提交事务、释放行锁之后进行。与现有 Settings/IAM/Menus 的 core 优先写入约定一致；多个媒体行按 UUID 升序锁定。普通只读元数据/内容不获取排他锁。并发维护进程先拿单独的 PostgreSQL advisory lock 作为维护者互斥，然后对每个事务仍遵循上述顺序；业务写入从不等待或请求维护锁，因而不会形成逆向等待环。

| 操作/事务 | 获取锁及顺序 | 持锁内检查/写入；事务外操作 |
| --- | --- | --- |
| Settings 选择或清空 Logo | core → 目标 media 行（如有）→ system_settings 行/UPSERT | 校验 ready + 图片、设置路径/FK、审计；无存储 I/O。 |
| Media 删除开始 | core → media 行 → 查询 system_settings 引用 | 复核 `media:delete`，已引用则 409；否则 CAS ready→deleting，提交后删除对象。 |
| Media 上传 pending / ready | core → 新建或已存在 media 行 | 事务内复核 `media:upload`、CAS 更新及 ready 审计；提交后/提交前对应阶段处理字节，绝不在锁内 Put。 |
| 删除完成/上传失败及维护恢复 | core → media 行 | CAS 状态/重试字段、唯一审计；对象清理在相邻事务之间。 |

Logo 集成不改变 Phase 3.2 的既有路径语义：设置页增加通过 `/admin/media` 搜索/选择图片的控件，传递选中 **media ID** 并生成规范 `/api/v1/admin/media/{id}/content` 路径；Settings Service 在上述 core→media 顺序校验该 ID 指向 ready 且 MIME 为受支持图片，在 `system_settings.branding.logo_path` 保存规范路径并设置新增 `media_file_id` FK。旧同源路径保持可用且 FK 为 NULL；清空或改用旧路径时同一事务清空 FK。删除在同一锁序列下查引用，已引用返回 409；选择与删除并发只能出现“先引用则拒删”或“先删除则拒选”，不可能形成环锁死。设置页预览依赖 `media:view`，无此权限者看到安全占位；Logo **不自动变成公开资产**。普通 `settings:view/update` 不隐式授予 `media:view/delete`。

### 上传操作 ID 与崩溃恢复状态表

Handler 在读 body 前生成服务端 UUID `upload_operation_id`；本地 `staging/<id>.part` 独占创建。完成流式验证并取得大小/哈希后，单事务插入 `media_files(upload_operation_id,storage_key,status='pending',next_reconcile_at=now()+2h,...)`，**先成功提交 pending，后才允许 Provider.Put**。Service 从该行取同一 ID/key/精确长度/摘要调用 `Storage.Put(ctx, operationID, opaqueKey, exactSize, sha256)`；Local 以此 ID 独占创建 `objects/.incoming/<id>.part`，按第 6 节发布至与 pending 的 `storage_key` 一一对应的最终对象，绝不另生 operation ID 或 key。Provider 严格完成原子发布与目录持久化，之后才以状态 CAS 提交 `ready`、当前 `verified_generation` 和 `media_uploaded` 事件（启动核验门禁未完成则拒绝提交）。`ready` 事务**成功提交之后**立即尝试删除 `staging/<id>.part`；清理失败只记录受控告警和残留，不回滚或更改 ready，也不再删除正式对象。维护命令核对 operation ID、DB ready 状态和正式对象摘要后只清 staging。重启时对过期 pending 采取**核验后前滚恢复**：完整的最终对象、incoming 或 staging 可按 operation ID/键/摘要发布并提交 ready；无法证明完整则保持不可见并有界重试，达到上限转 failed。HTTP 响应丢失时用户须从列表确认是否已经恢复；重复上传不保证内容去重。

| 崩溃点 / 重启时观察 | DB 与磁盘判定 | 恢复动作和最终状态 |
| --- | --- | --- |
| pending 创建前（正在接收/验证） | DB 无该 operation ID；`staging/<id>.part` 可能部分写入 | 超过 24 小时且两次查询仍无 DB 行时，隔离有合法 ID 的临时文件；无 metadata/event，不自动永久删除。 |
| pending 提交后、Put 前 | `pending` 行持有 ID/key/hash/size，staging 完整或缺失，最终对象不存在 | 过期 claim 后核验 staging 并按原 ID/key 重新 Put；缺失或损坏则记录受控失败并有界退避。 |
| Storage Put 期间 | `pending` 行；staging、`.incoming` 可能存在，或原子发布已成功 | 优先核验最终对象，其次完整 incoming，最后 staging；通过后 CAS ready，不能证明完整则有限次重试，最终 failed 且仍不可见。 |
| 对象发布成功后、ready 更新前 | `pending` 行且最终对象可能完整 | 核验大小/SHA 与 pending 映射，通过才 CAS ready；不删除已核验的对象。 |
| ready 更新事务失败并随即崩溃 | DB 仍为 `pending`（或事务未知，需重新查询）；对象可能在最终路径 | 先重新查询 DB，已 ready 不再重复上传事件；仍 pending 依完整性规则前滚；DB 不可用不做磁盘清理。 |
| ready 事务已提交、HTTP 响应前崩溃 | DB `ready`、对象完整，staging 可能尚在 | 保持 ready；reconcile 按 operation ID 核对并仅清 staging，绝不删除正式对象；不重复记事件、不再次 Put；前端在列表中核对结果。 |

### 有界 Media reconcile 维护命令

当前 CLI 仅实现有界 apply；本节规划的 dry-run、指定 ID 人工重试、可调 limit 尚未实现，均列入验收遗留项。

本阶段设计现有单体中的 `admin media-reconcile --dry-run`（默认，只读报告）与 `--apply --limit=N`（显式维护）；**不引入 Redis、Kafka、独立 Worker 或自动无限后台循环**。生产由运维按计划定期调用此命令，服务启动可以做只读告警但不能静默清除数据。程序启动或操作失败时给出需维护的固定计数/告警；不保证无人执行命令时及时回收，这是可见的运维前置条件。数据库连接需明确指定目标，禁止误连持久化库；设计验证仅在隔离库执行。

一次 apply 至多 100 个状态行、100 个临时/孤儿候选、500 个枚举目录项、250 MiB 实际读取/哈希字节和 30 秒；每项 Provider 核验受 `min(自身40s上限, 本轮剩余30s)` 约束，超时绝不据此删对象，记固定错误并让游标轮转/告警，长期无法在有界预算内核验须人工处理而非扩大命令为无界。任一上限先到即保存扫描 cursor 并退出，下次轮转续扫（跨越末尾回到起点），不可反复只扫描前 500 项。先在专用 DB 连接上 `pg_try_advisory_lock` 获取一个命名维护锁，未拿到直接退出，不等待。新建 `pending` 或转入 `deleting` 的同一事务设首次 `next_reconcile_at=now()+2h`；删除调用失败进入 `delete_failed` 时设 `now()+1m`；请求内 pending 补偿失败则仍为 pending，但设 `now()+1m`（已确定请求停止且无活跃写入）。只有 `pending/deleting/delete_failed` 且 `next_reconcile_at IS NOT NULL AND next_reconcile_at<=now()`、claim 为空或已过期、尝试次数小于 5 才被自动扫描；NULL 明确表示非调度状态，不以 `COALESCE(NULL,now())` 把 ready/终态误选。首次 pending/deleting 的两小时保护由首次调度值体现；后续失败重试不再重复加两小时。

事务内 core→media `FOR UPDATE SKIP LOCKED`、以状态和 claim 条件写入新的 `reconcile_claim_id/reconcile_claim_until`（租约须长于本轮 30 秒），提交后作存储 I/O，再用 core→media 核对 claim 写结果/清空租约。上传者的 ready CAS 必须要求 `reconcile_claim_id IS NULL`；若竞争已被维护者 claim，上传者不得再发布/返回成功，且在清理前需先取得行的状态确认。业务请求须在 60 秒内完成，超时先取消并释放写入；过期维护者核对 claim 失败不能覆盖新状态。每个 operation 最多自动进行 5 次**维护尝试**（请求内失败不计维护次数），每次失败依次退避 1m/5m/15m/1h/6h；第 5 次后不再调度，写入次数、确定的下一调度时间或 NULL 和固定 `last_error_code`，日志仅记录 operation ID 的不可逆截断标识、状态/计数，不含原名/路径。持锁连接丢失或本轮超时，应中止 I/O；旧 claim 必须到期且确认旧进程不再持锁后才允许新维护者接管。`cleanup_failed` 为终态、`next_reconcile_at=NULL`；`delete_failed` 到第 5 次仍保留该状态和 tombstone 关联但 `next_reconcile_at=NULL`，由明确的「次数已满」例外 CHECK 约束支持，报警并停止自动重试。人工审核后经审计的维护命令只重置**指定 ID**的次数/错误、确认无活跃 claim；`cleanup_failed` 须显式转回 pending/deleting，`delete_failed` 保持原状态，均设置 `next_reconcile_at=now()+1m`，不得批量隐式恢复或重置 ready。维护开始前数据库不可用、文件根不匹配、核验门禁为 checking/failed（除经审计的离线恢复命令）、或存在不认识的文件名时，只报警不删文件。

未关联 DB 的临时文件只在安全 TTL 后清理；**ready staging 清理是独立的文件系统扫描，不由 `next_reconcile_at` 选择 ready 行**：按 cursor 枚举超过两小时且无活跃句柄的 `staging/<operation-id>.part`，逐项查 DB 中唯一的 operation ID，取得仅用于此临时文件的维护 claim，核对对应 ready 行的 key/大小/摘要，且以受控 `Verify` 确认最终对象存在且完整，才调用仅作用于 staging ID 的 `Cleanup`；正式对象缺失/损坏则按第 9 节标 unavailable、保留 staging 待人工判定，**绝不调用正式对象 Delete**。DB 查询失败、映射不明、同一 ID 状态变化或超额度，跳过并保留候选；cleanup 后再次确认 DB 状态并释放 claim，不因 staging 存在而回滚 ready。`.incoming` 与无 DB 临时文件仅在同样限额下、超过两小时且无 DB 活跃映射后清理。未关联 DB 的最终文件先隔离进 `quarantine`，24 小时后复查 DB 才允许删除。只枚举预定目录且严格匹配 operation ID/opaque key；拒绝符号链接，不做 `rm -rf`、不扫描 root 外路径，不清理未知文件。`deleted` tombstone 与 `security_events` 永久保留（受未来保留政策单独审核）。维护操作应写安全的汇总报告：扫描/跳过/恢复/失败计数、耗时和下一次运行建议。

### 失败处理矩阵

| 阶段 / 故障 | 对外结果 | 持久状态与恢复 |
| --- | --- | --- |
| CSRF/Session/RBAC/格式/MIME/大小预检失败 | 固定 400/401/403/413/415/422 | 尚无 pending；清临时字节；不产生上传成功事件。 |
| staging 写入中断、空间不足 | 固定 503；绝不回显磁盘路径 | 无 DB 行或只留临时文件；超龄且查无 DB 行后按 operation ID 隔离，不自动永久删除。 |
| pending DB 事务失败 | 固定 503 | 不调用 Put；临时文件当次清理，崩溃后由维护回收。 |
| Put 中断/目标已存在或最终发布失败 | 固定 503 | 保留 pending 与可核验的 staging/incoming/最终对象，维护核验后前滚；有限次失败后标 failed，目标冲突不得覆盖。 |
| ready/audit DB 提交失败 | 固定 503，绝不返回元数据成功 | 重新查询状态；pending 的完整对象由维护核验后前滚，已 ready 不删除；事件与 ready 同事务。 |
| ready 已提交但 staging 清理失败 | 成功返回 ready 元数据；仅产生受控维护告警 | ready 与正式对象均保持不变；reconcile 按 operation ID 核对后只清 staging，绝不回滚 ready 或删除正式对象。 |
| 删除前 Logo 引用或权限变化 | 409/403 | 保持 ready、字节和引用不变；core→media 锁避免竞态。 |
| deleting 提交后 Delete 失败/进程崩溃 | 固定 503；对外内容不可见 | delete_failed/deleting，维护幂等重试；超过 5 次报警，不丢 tombstone。 |
| Delete 成功但 deleted/audit 提交失败 | 固定 503 | 保持 deleting，维护重复 Delete（不存在即成功）并完成单次审计。 |
| 内容流发出后中断/超时 | 中断连接，客户端展示失败而非完整文件 | 元数据不修改；不补传未经再次授权的剩余字节。 |

## 8. Local Storage 单实例部署与启动防护

Local Storage 只支持**一个正在服务同一数据库的 Go API 实例**；不能让两个实例分别挂载各自本地目录共同对外提供 Media，即使通过负载均衡按请求分流也不行。多个 Next 前端实例不能代替媒体后端的共享存储：若后续需要多个 Go 实例，必须先评审并实施共享持久存储和 Provider 一致性策略，本期禁止通过复制 Local 根目录或容器副本数绕过检查。

Docker 使用单独命名卷 `media_data`，仅挂载到单实例 API 和显式维护 CLI 的 `/var/lib/goadmin/media`，绝不挂载到 Next、PostgreSQL 或静态资源目录；容器运行用户必须对卷拥有独占读写权限，不能靠放宽为 world-writable 解决。`MEDIA_STORAGE_ROOT` 必须是此绝对路径；本地隔离测试使用每次新建的临时根。首次绑定前在目标卷内实测 no-replace 原子发布、文件及目录 fsync、跨目录同设备、断电/进程中断后的行为；能力不足则拒绝启用，不退化为普通 rename。服务启动对 ready 对象完整扫描的默认预算为 10 分钟，超限保持 Media 不就绪并产生受控告警；在 100 个最大尺寸文件的隔离样本上记录启动耗时与磁盘峰值，确认运维窗口能够承受后再部署。

Migration 7 的单行 `media_storage_binding.root_id` 与 `<MEDIA_STORAGE_ROOT>/.goadmin-media-root` 中的 UUID 严格匹配。**普通 API 启动只检查，不初始化**；初次绑定必须由经授权的显式维护命令确认数据库身份、唯一锁及私有空根（不得已有对象或未知文件），生成一个 root ID 后执行固定顺序：①在根内独占创建 marker 临时文件，写入该 ID，`fsync` 文件；②以 no-replace 原子方式发布 `.goadmin-media-root`，`fsync` 根目录；③在 DB 事务内断言 binding 不存在并插入**同一个** root ID，连同操作人/目标的审计事件提交；④重新读回两边一致性后完成。DB 不可用、文件/目录 fsync 不支持或 no-replace 不可用时拒绝初始绑定；只有 marker 耐久提交后才尝试 DB，绝不采取“先写 DB 后补 marker”的正常路径。即使命令退出状态不明，也必须重读 DB 与 marker，不能重新生成 root ID。备份恢复保持这一对标识一致；不同 root ID、标识缺失但 DB 已绑定、或根已有对象但 DB 未绑定时一律 fail closed，不自动修复/重新绑定。

| 绑定故障/重启观察 | 启动行为 | 唯一允许的人工审计恢复方向 |
| --- | --- | --- |
| marker 已发布、DB 写入失败 | 拒绝服务，保留 marker 和所有字节；不自动删除 marker | 核验确为同一初次绑定、DB 仍无 binding 且根无未知内容后，用**原** root ID 完成受控 DB 插入并记录审计；否则隔离取证。 |
| DB 已有 binding、marker 创建失败（非正常顺序，可能是遗留/恢复故障） | 拒绝服务，绝不生成新 ID 或自动补 marker | 核验该 root 的来源和同代次备份后，人工恢复**原** marker 与原始字节；无法证明时停止，不在替换目录上写一个匹配 ID。 |
| 初始化进程崩溃/提交结果未知 | 若只有临时 marker、只有正式 marker、或 DB/marker 不一致，均拒绝服务；两边已耐久且相同才进入核验门禁 | 确认唯一锁已释放，核验 DB 提交结果与根内容；按上述对应单边状态恢复，绝不通过重跑命令生成新 ID/清理未知文件。 |
| DB 已绑定但根被替换/marker 丢失 | 拒绝服务，包括新根恰好为空 | 从可证明的同代次备份恢复原根/marker；不允许仅补 marker 欺骗绑定。 |
| DB 与 marker root ID 不同 | 拒绝服务，不选择任一方自动覆盖另一方 | 人工核对备份代次、对象清单、审计和操作人，恢复**原**成对数据；无法证明则保持离线。 |

人工维护须有明确的已认证超级管理员身份、DB 目标确认、固定动作、审计事务和可复核记录；若 DB 尚不可用先保存外部事件/变更记录，待 DB 恢复后补录，不得把无审计的自动修复当作成功。以上不授权删除或重新绑定未知根。

API 进程在接受任何业务请求前，使用**独占的 PostgreSQL 专用连接**获取 DB 级固定 advisory session lock（与第 7 节 reconcile 的维护锁为不同 key），锁由该连接持续持有直到进程停止；第二实例无论 root 相同或不同都无法获得该锁，**整个实例启动失败，不对外监听**。锁连接的心跳/每次 Media 操作入口检查所有权与 binding，失去连接或锁即拒绝新请求、取消在途 Media 上下文、使实例不就绪并受控退出；写入在提交 ready 前再校验持有权，断线不能“继续用本地盘写成功”。不得仅依赖部署声明的副本数。发布配置同时要求显式 `MEDIA_STORAGE_ROOT`、挂载为持久卷且不公开、单副本部署策略；启动集成测试要以两个独立 API 进程/不同根竞争同一隔离库，断言仅一方可服务，锁丢失时原实例停止 Media，恢复接管须核对 binding 和残留操作。维护命令验证 binding，但只争抢维护锁，不冒充 API 实例；因此可在安全维护窗口与现有 API 一起运行。

## 9. PostgreSQL 与文件备份恢复（仅设计，不实现备份系统）

`media_files`（含 pending、ready、deleted tombstone）、`security_events`、`system_settings.media_file_id` 和 `media_storage_binding` 组成**数据库元数据**，`objects/` 是对应**字节备份**；二者必须属于同一个可追溯的备份代次，不能只备份一侧。备份时先让 Media 上传/删除/Logo 引用变更及 reconcile 进入维护静默状态，等待在途操作完成；随后取得 PostgreSQL 一致性备份和本地私有 root 的一致性快照（含 root ID），记录代次、DB 备份时间、root ID、对象数量及每个 ready 行的 ID/key/大小/SHA-256 清单，验证两份备份可读后才恢复写入。PDF/TXT/图片同样纳入；备份权限不能通过公开 URL 提供。

**正常重启与备份恢复走同一个门禁**：启动先取得第 8 节的 API 单实例锁、检查 marker 与 DB 的 root binding（恢复还须核对同一备份代次），绑定不一致立即停止且不对外监听。绑定通过后，在开始接受 Media 流量前，启动核验器在 DB 事务中生成新的 `active_verify_generation`，将 binding 设为 `checking`、清空 `verified_at`；此时旧 `media_files.verified_generation` 全部失效。核验器逐条对每个 `ready` 最终对象以 Provider `OpenVerified` 的不可变快照核对**完整**大小/SHA-256，并按第 7 节 core→media 锁顺序写入当前 `verified_generation`；分批有界读取 DB，完整遍历全部 ready 行，记录数量/键映射，恢复时还须有界轮转扫描存储孤儿直到全部扫描完。`checking` 期间列表、单项元数据及内容一律受控 503，不展示任何未核验 ready 行；所有上传、删除、reconcile 存储变更与 Logo 引用变更也暂不开放，避免扫描期间状态变化。核验器走完所有行/必要的对象目录后才将 binding 设为 `complete` 并写 `verified_at`，随后打开 Media 路由。所有普通列表/元数据/内容查询均要求 binding 为 `complete`、行 `status=ready AND verified_generation=active_verify_generation`；漏标的 ready 永不可见，不能只按 status 查询。新上传的 ready 事务仅在门禁 complete 且代次未变化时写入同一个 generation。

DB 有 ready 行但文件**确定**缺失、大小不符或 SHA-256 错误：同一事务把该行标 `unavailable`、清空 `verified_generation`，保留历史、审计和 Logo 关联，记录固定告警/修复清单；不在普通列表或内容接口返回它。局部损坏被明确隔离且剩余所有 ready 行已完成本代次核验后，可将 binding 设为 `complete`，只开放其他已验证对象；Logo 指向 unavailable 时只显示受控占位。若 DB/存储根不可用、核验 I/O 结果不确定、扫描未完整、进程中止或报告写入失败，binding 保持 `checking` 或设 `failed`，**整个 Media 门禁保持关闭**；下一次启动必须生成新代次并完整重验，不沿用部分结果。运行期间下载再发现摘要不符也要标 unavailable、清除代次、报警；尚未重新核验的 ready 永不能因旧结果进入列表。只能从匹配代次的可靠备份补回并重新验证后，由人工审核的恢复命令改回 ready 且写当前代次，不凭猜测补文件。

恢复时在隔离/维护目标先恢复 PostgreSQL 元数据和版本（含 tombstone、审计、Logo FK、binding），再恢复同一代次的存储快照和 marker；逐项核对数量、键、大小和摘要。存储有最终文件但 DB 无记录：不要自动插入 ready；在门禁扫描中只登记孤儿，后续维护可按 opaque key 隔离 `quarantine`，保留至少 24 小时并复查元数据/备份代次后人工裁定；无法校验的文件不可见。删除 tombstone 仍保留，不能把旧文件重新发布。恢复报告包含代次、数量、长度/摘要不符、缺失及孤儿统计，不暴露敏感路径；报告不可持久化则不开放门禁。恢复/备份流程将在 Phase 3.3 实施时以**隔离数据库和临时根**演练；本次只制定步骤，不建立备份系统，也不操作现有数据库或容器。

## 10. 动态菜单与前端交互

Migration 7 扩展 DB `menus_component_key_check`，后端 `pageRegistry` 注册 `media → /admin/media → media:view`，后端图标白名单和前端 `AdminNav` 图标表一致；菜单编辑页增加合法页面映射。`menus-init` 增加 `system_media`（如 `Images` 图标，排序在 Settings 后），按现有 `ON CONFLICT DO NOTHING` 规则只补缺，不覆盖已有菜单、角色关联或位置。隔离测试可显式执行；日后持久化库升级须经备份和人工许可再执行一次。非 super-admin 需同时被分配菜单和 `media:view` 才在 `/menus/my` 可见；直接调用媒体 API 的权限永远由 Go 独立校验。

`/admin/media` 支持分页/搜索/类型过滤、列表与网格、XHR 的真实“浏览器到 Next 已发送字节”进度/取消及后端处理中状态、受控图片预览、PDF/TXT **仅元数据展示和附件下载**、删除确认、空/错误/重试状态。响应式桌面和窄屏布局、键盘/触屏可操作；`media:upload`、`media:delete` 决定相应命令可见性，但最终鉴权仍在服务端。用户被撤销 Session/权限时立即处理 401/403；客户端不保存文件私有 URL、Session Token 或 CSRF Token 到浏览器存储。

## 11. 测试矩阵与验收

| 层级 | 必须验证的场景 | 环境与断言 |
| --- | --- | --- |
| Go 单元 | 文件名/路径穿越、双后缀、MIME 与扩展名冲突、篡改/截断、图片尺寸炸弹、空文件、未知类型、SHA-256、随机键碰撞处理、状态机、配置范围；Put 必须携带稳定 operation ID 并校验 staging/incoming/key 一一映射；LocalMaintenance 拒绝任意路径与未核对的孤儿；Provider `OpenVerified` 必须只返回与 DB 摘要相符的不可变快照 | 纯临时目录/内存流；不依赖真实持久化库。 |
| Proxy 单元 | Node Runtime 下精确 Media 路径/UUID/方法、multipart 流与 Cookie/Origin/CSRF、无 Content-Length 和伪造 Content-Length 都受界、超额取消/双向断连、二进制响应/不合法头、上游晚失败、上传首字节 15s 与下载校验 40s/首字节 45s/传输空闲 15s/总计 90s 独立计时、不可信 Forwarded 不透传、现有 1 MiB JSON 规则不变 | Node HTTP 测试上游；不能仅 mock `fetch`。 |
| PostgreSQL 集成 | 隔离库 v1→v7、重复 migrate 数据保持、Down 空库成功/任一 tombstone/审计/授予拒绝、schema/约束/FK/权限/菜单、ready 代次门禁分页/内容、非授权 401/403、Logo 选择与删除并发无死锁且仅一种合法结果、审计事务、并发上传/删除与 claim CAS、NULL/首次调度/重试/人工重置约束 | 真实独立命名 PostgreSQL 测试库 + 独立临时存储根；故障注入 DB/Provider。 |
| 崩溃恢复集成 | pending 前、pending 已提交、Put 中、发布后、ready 失败/提交成功但响应丢失逐点杀死**仅测试子进程**，重启运行 dry-run/apply；**ready 已提交但 staging 删除失败**时只清 staging；并发 reconcile、超时租约、失败五次停止与人工告警；扫描 cursor 轮转/数量时间磁盘上界、无行清理必须再查 DB | 每次比对 operation ID/DB 状态/临时及最终字节/审计次数；已 ready 的正式对象必须保持；真实隔离 PostgreSQL。 |
| 文件系统集成 | 重启后字节/校验和一致、超限、符号链接/遍历/同名覆盖拒绝、断流/磁盘满/对象丢失、目标存在拒绝覆盖、占用配额、超龄临时与孤儿隔离/再核查回收；断电模拟、进程在 `.incoming` fsync 前后/原子发布后中断、目标目录或源目录 fsync 失败 | 仅进程创建的临时 root；逐点断言 DB 不提前 ready、不能覆盖对象；重启仅隔离测试进程，根保留至测试结束。 |
| 完整性/TOCTOU | 验证源对象后把源对象替换或损坏，下载仍只发送同一个已验证快照；快照复制中断/配额不足/摘要不符在响应头前失败；未来 Provider 契约按同等语义测试 | 真实临时文件及受保护的下载快照；对客户端收到的字节独立计算 SHA-256 并与 DB 值精确比较。 |
| 部署与恢复演练 | 同库双 Go 实例（相同根、不同根）竞争启动、丢失 DB 锁后拒绝 Media；初次绑定 marker→DB 故障矩阵五类；普通重启及成对备份恢复都须换核验代次，checking/failed 不展示，单行损坏 unavailable、其余已验证对象可开放；root ID/代次不匹配、DB 有行文件缺失/损坏、文件有而 DB 无行 | 隔离库 + 测试 root；恢复未校验前与失败后不能把异常文件显示为 ready，不碰持久化库。 |
| Go HTTP/API | 真实 Session/权限/CSRF 上传/下载/删除；普通路由 10/15s、Media 上传 60s、下载快照 40s/首字节 45s/首字节后空闲 15s/总计 90s 及全局 75/100s 硬限；慢速上传/下载、客户端取消、服务端超时；错误格式及固定 413/415；绝无磁盘路径或敏感头泄露 | 独立真实 HTTP 进程与隔离 DB/文件；测试专用短化时钟，不伪造授权或假设 Context 能替代连接期限。 |
| Playwright 桌面+移动 | 登录→赋权/菜单→XHR 实际进度与提交状态→搜索/筛选→图片安全预览、PDF/TXT 无内联/仅附件且下载字节一致→刷新/独立测试进程重启后仍在→删除/引用冲突；无权限/CSRF/过大/非法 MIME；设置页选 Logo | 独立端口的真实 Go + Next + PostgreSQL + 临时目录；扩展现有 `verify-phase21.mjs` 隔离机制，保留 Phase 1–3.2 回归。 |

验收命令预定：Go 单元、`RUN_DB_TESTS=1 go test -count=1 ./tests`（只指向隔离库）、前端 lint/typecheck/unit、`make e2e-phase33`（新增随机库及临时 storage root，runner 仅清理自己创建的资源）、`make check`、`git diff --check`。在实现前审查测试脚本对具体数据库/路径的目标识别和失败清理。验收报告必须记载真实命令及结果、数据库/容器保持不变、权限负例、桌面/移动实测；失败不能标记通过。本次仅规划，**上述测试和迁移均未执行**。

## 12. 实施顺序与风险

1. 人工审定本修订计划的锁序、操作 ID/恢复机制、维护命令与代理时序；25/10 MiB、五类白名单、本地私有存储已作为确定约束。
2. 在隔离库新增并验证 Migration 7（含 v6→v7、重复执行、空库 down/up）；现有迁移 1–6 不动。
3. 实现配置、Provider 与临时文件安全、内容验证及状态机；补齐单元/故障注入测试。
4. 实现 SQL Repository、事务/审计/恢复和真实 PostgreSQL 集成测试，然后接 Handler、Session/RBAC/CSRF 与 OpenAPI。
5. 扩展 Next 精确流式代理、前端数据服务和媒体页；接固定菜单与 Settings Logo 选择；补充无权限/并发/大文件回归。
6. 用独立库、独立文件根及独立进程运行桌面/移动 E2E、`make check` 和验收；另行请求人工批准任何持久化数据库升级或部署操作。

| 风险 | 缓解与验收门槛 |
| --- | --- |
| DB 与对象非原子导致孤儿、丢失或半删除 | pending/deleting 状态、幂等恢复与故障注入；监控残留数量，不能只依赖请求内 `defer`。 |
| 现有代理全量缓冲/5s 与 Go 10/15s 超时 | 媒体专用流式分支；全局 75/100s 硬上限、外层 Controller 收紧普通 API 10/15s；慢速/取消/不支持 Controller 场景必须通过真实 HTTP 测试。 |
| 文件嗅探无法识别所有恶意文件或 PDF 主动内容 | 保守白名单、解码/大小保护、文档附件下载、私有内容和可选部署级恶意软件扫描；不承诺防病毒。 |
| 断电后目录元数据未持久化或发布覆盖已有对象 | `.incoming` 大小/摘要/fsync → no-replace 原子发布 → 目标/源目录 fsync → DB ready；平台不支持则拒绝写入，注入故障逐点验收。 |
| 存储 root 权限、symlink、磁盘耗尽及错误多副本 | 私有根/防遍历/配额；DB 绑定 root ID 加 API 生命周期独占锁；锁丢失即 Media 不就绪，只有一实例可对同库服务 Local 文件。 |
| DB 与文件备份代次不一致或损坏 | 静默窗口成对备份、恢复顺序、逐对象 SHA-256 核对、异常行 unavailable/孤儿隔离；检查不通过不能直接展示 ready。 |
| Logo 私有内容与公开品牌展示诉求冲突 | 仅后台授权可预览；不把媒体自动公开，另行审批公开交付策略。 |
| 持久化库 v1 与新二进制版本不一致 | 只在隔离库测试；正式上线前备份、审核 2–7 升级和存储备份/回滚预案，不在本次执行。 |

## 13. 独立验收任务

1. **M7/配置**：仅新增版本 7 SQL、Media 配置与隔离升级/Down 保护测试；已有 1–6 和持久化库不动。验收为迁移/约束/dirty/readiness 实测。
2. **Local Provider/恢复**：固定 root binding、私有卷、原子发布、不可变校验快照、有界维护命令；以临时卷/隔离 DB 验证崩溃点、配额、重启门禁和单实例锁。
3. **Go Media API**：Handler/Service/Repository、实时 Session/RBAC/CSRF、五个明确路径、审计及 Logo 锁序；每条 API 配真实 PostgreSQL 和文件字节测试。
4. **Next 传输**：独立流式上传/下载代理分支、请求头/路径白名单和双向取消；真实 Node 上游测 26 MiB、60/90 秒分段超时，旧 JSON/认证代理回归。
5. **后台 UI**：媒体页、菜单与 Settings Logo 选择，桌面/移动的真实进度、附件下载和权限/错误态；不伪造上传完成。
6. **最终验收**：隔离 E2E、私有 Docker 卷持久化、成对备份/恢复演练、`make check`/`make integration`/差异检查和报告；只操作自建测试资源，不部署或升级现有运行栈。

残余风险为恶意文件检测并非防病毒、磁盘/DB 非原子故障可能需人工处理、私有 Logo 不能直接用于公开站点。Phase 3.3 编码已获批准；现有持久化数据库迁移、现有运行容器变更和不可逆数据操作**未获授权**。
