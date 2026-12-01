# Phase 2.1 验收报告

Phase: Phase 2.1：认证基础设施与安全契约

验收日期：2026-11-12。项目：`/Library/My/Go/goadmin`。

## 完成的功能

保留 Gin + GORM + PostgreSQL + Next.js Monorepo 和模块化单体架构；未重新初始化工程。
实现固定路径同源代理、Cookie 生命周期、安全配置校验、真实 CSRF 中间件、可信代理边界、
统一错误目录、动态 Migration readiness、8 张后续业务表的版本化 SQL，以及自动化验证。
未实现完整 Auth Service、登录页面、管理员 CRUD、RBAC/菜单管理页面或 Dashboard。

认证通信链路：浏览器相对路径请求 → Next Route Handler → server-only 固定 Go 上游 → PostgreSQL。
Next 不连接数据库。代理仅接受明确列出的基础设施、认证和四类资源路径，支持五种 HTTP 方法；
不允许任意 URL、任意嵌套路径或编码路径。必要请求头及两种应用 Cookie 按白名单转发，
Host、Forwarded、X-Forwarded-*、X-Real-IP、Authorization、客户端请求 ID 不转发。
Go 生成权威请求 ID，Next 将其带回；状态码、原始请求体、JSON/二进制/空响应和独立的
多个 Set-Cookie 保留。请求体上限 1 MiB；上游请求和响应读取使用 5 秒超时，失败返回脱敏 503。

## 新增文件

- `backend/internal/core/security/security.go`
- `backend/internal/core/security/security_test.go`
- `backend/internal/core/response/response_test.go`
- `backend/internal/router/security_test.go`
- `backend/migrations/migrate_test.go`
- `backend/migrations/000002_auth_foundation.up.sql`
- `backend/migrations/000002_auth_foundation.down.sql`
- `frontend/app/api/v1/[...path]/route.ts`
- `frontend/tests/proxy.test.ts`
- `frontend/tests/e2e/security.spec.ts`
- `scripts/verify-phase21.mjs`
- `docs/PHASE21_ACCEPTANCE.md`

## 修改文件

- `backend/internal/core/config/config.go`
- `backend/internal/core/config/config_test.go`
- `backend/internal/core/database/database.go`
- `backend/internal/core/response/response.go`
- `backend/internal/bootstrap/app.go`
- `backend/internal/router/router.go`
- `backend/migrations/migrate.go`
- `backend/tests/database_test.go`
- `backend/api/openapi.json`
- `frontend/lib/backend.ts`
- `frontend/app/api/v1/health/route.ts`
- `frontend/tests/openapi.test.ts`
- `.env.example`
- `docker-compose.yml`
- `Makefile`
- `README.md`
- `TASKS.md`
- `docs/ARCHITECTURE.md`
- `docs/DATABASE.md`
- `docs/API.md`
- `docs/DEVELOPMENT.md`
- `docs/DEPLOYMENT.md`

本清单相对于本阶段开始时的工作区，不表示这些文件原先都受 Git 跟踪。
现有 Phase 1 文件多为未跟踪状态，未覆盖或回退用户工作；未修改依赖版本、根 `.env`、
已应用的 Migration 1 或 DEVELOPMENT_SPEC.md。规范无须改写，本次范围以 Phase 2.1 请求为准。
构建二进制、Next 缓存及浏览器测试输出为忽略的生成物，不列为源码变更。

## Cookie、CSRF 与可信代理

Session/CSRF Cookie 均为 host-only、Path=/、HttpOnly，默认 SameSite=Lax，可选 Strict，
不允许 None。Session 默认 12h，CSRF 默认 1h；设置 Max-Age/Expires，注销使用相同作用域清除。
生产必须 Secure=true、HTTPS 精确 Origin，以及至少 32 字节 CSRF_SECRET；非法配置拒绝启动。
开发空密钥会生成进程级随机密钥，重启后旧 CSRF 失效；多副本必须共享受管密钥。
Session Cookie 不可由 JavaScript 读取；CSRF Token 仅经 JSON 返回并建议存内存，不存 localStorage。

CSRF 使用带时间戳、32 字节随机 nonce 的 HMAC-SHA256 签名双提交方案，签名绑定当前 Session。
所有非基础设施业务 API 的状态变更请求（包括未注册的 login）必须同时满足：精确允许的 Origin、
非 cross-site、唯一 Cookie、单个 X-CSRF-Token、Cookie/头一致、签名及有效期正确。
缺失、错误、过期、Session 变化、重复 Cookie、无效 Origin 均拒绝；正常签发请求也拒绝跨站来源。
安全方法不用于业务写入，健康检查/OpenAPI 的既有方法错误行为保持兼容。日志不记录请求体、
Cookie、密码、认证 Token、CSRF Token 或密钥。CSRF 验证不等于认证/授权。

Gin 默认 SetTrustedProxies(nil)，仅显式 IP/CIDR 可启用信任，拒绝 /0。
只有 socket peer 可信时才使用 X-Forwarded-For；Forwarded/X-Real-IP 不是客户端 IP 来源。
Next 不伪造浏览器 IP，因此经 Next 的请求在 Go 端目前表现为 Next peer IP。
后续匿名登录限流必须使用受控网关清洗重建的可信链，不能直接采信浏览器头。

## 数据库变更

readiness 不再写死版本 1；通过 golang-migrate 的嵌入式 source First/Next 找出最新版本。
同时检查数据库连通、core 元数据、schema_migrations 恰有一行、版本相等、dirty=false。
版本落后、超前、缺失或 dirty 均不就绪，HTTP 保留 503/50301 且不泄露 SQL 细节。
仍由 golang-migrate 管理版本，不使用 AutoMigrate，也不在 API 启动时自动迁移。

版本 2 表结构如下；每表均有 UUID 主键和 created_at/updated_at TIMESTAMPTZ，连接时区 UTC。

| 表 | 主要字段与约束 |
| --- | --- |
| admin_users | username/email 大小写不敏感唯一、password_hash、display_name、active/disabled、auth_version、password_changed_at、last_login_at |
| admin_sessions | user_id 外键、唯一 32 字节 token_hash、user_auth_version、expires_at、revoked_at、last_seen_at；有效 Session 与过期清理索引 |
| roles | 唯一 code、name、description、status、is_super_admin、permissions_version；最多一个超级管理员角色 |
| permissions | 唯一 resource:action code、name、description |
| user_roles | user_id/role_id 外键及唯一组合，反向索引 |
| role_permissions | role_id/permission_id 外键及唯一组合，反向索引 |
| menus | parent_id/permission_id 外键、唯一 code、name、path、icon、sort_order、visible、status；禁止自身父节点，树排序索引 |
| role_menus | role_id/menu_id 外键及唯一组合，反向索引 |

没有原始 Session Token 字段，没有种子管理员或公开默认密码。Token 哈希的生成、Session 撤销、
停用用户及 auth_version/permissions_version 的业务写入逻辑由后续服务实现。
最后一个超级管理员保护使用现有 core 单例行作为事务互斥锁；后续所有相关写路径必须先
SELECT FOR UPDATE，再单独查询有效超级管理员数量并拒绝归零。真实 PostgreSQL 已验证锁串行化；
本阶段未冒充已实现完整业务不变量。多级菜单循环仍须后续服务在树修改锁下校验。

本阶段没有迁移现有持久化开发数据库。只在随机 schema 和一次性独立数据库中应用 Migration 2。
Down SQL 仅在隔离测试 schema 测试，未对现有表执行。

## API 接口

唯一新增的真实接口：GET `/api/v1/auth/csrf`，返回 code/message/data，
data 包含 csrf_token/expires_in，同时设置 HttpOnly CSRF Cookie。
OpenAPI 包含该接口，原有健康与 OpenAPI 路径保留。
login/logout/me 的后续请求响应约定详见 API.md，业务端点本阶段未实现。
有效 CSRF 请求访问 login 得到 404 是预期边界，不代表登录成功。

统一错误目录覆盖 400/401/403/404/409/422/429/500/503；另保留 405，代理提供 413。
所有公开错误脱敏，data=null；后续模块复用既有 response 包。

## 测试结果

| 命令/检查 | 实际结果 |
| --- | --- |
| `make check`（Node 24.12.0） | 通过：Go race 测试、go vet、ESLint 零警告、TypeScript、4 文件 22 项前端测试、Go 三个二进制、Next 生产构建、运行栈 smoke |
| `make integration` | 通过：真实 PostgreSQL 生命周期测试；1→2、重复执行保留数据、全部关系表及约束、行锁竞争、dirty/缺失/落后/超前、隔离 down/up |
| `make e2e-phase21` | 通过：独立测试 DB + 新 Go API + 新 Next 生产服务；桌面/移动 Chrome 共 6 项，4.2 秒 |
| 真实 HTTP 代理测试 | Cookie 白名单、多个 Set-Cookie、POST/PUT/PATCH 请求体、DELETE 204、二进制、非法路径、身份头剥离、体积与错误处理通过 |
| 安全回归 | 缺失/错误/有效 CSRF、无效 Origin、跨站、过期/未来时间、Session 改变/重复、Secure Cookie 与清除、可信/不可信 peer IP 通过 |
| OpenAPI | Swagger Parser 校验通过；明确断言原有 4 路径及新增 CSRF 路径 |
| `git diff --check` | 通过（仓库原有大量未跟踪文件，此命令仅检查已跟踪差异） |

首次完整检查发现旧 OpenAPI 测试仍固定断言 4 个路径，已改为精确核对 5 个路径后完整复跑通过。
沙箱曾拒绝测试 HTTP 监听，授权执行后真实网络测试通过。当前没有测试失败。
Chrome 输出 NO_COLOR/FORCE_COLOR 提示，不影响结果。

## Phase 1 功能与数据安全

原容器保持相同 ID，最终均 healthy，未替换或重启：

- frontend：`de1d74823d0d`
- api：`9b96261f1e2b`
- postgres：`032677a02b7e`

现有 public.schema_migrations 仍为 `1 / dirty=false`。
core UUID 仍为 `651a7af7-3cfa-4b0c-8a42-fa0b69a08ee2`，schema_version=1，
created_at/updated_at 均仍为 `2026-11-12 03:37:51.554507+00`。
public 表仍只有 app_metadata/schema_migrations；无遗留 phase21_test_* schema 或 phase21_e2e_* 数据库。
现有运行栈 smoke 与新源码隔离 E2E 均通过，未改变 Phase 1 页面、健康响应或 OpenAPI 既有路径。

新二进制要求 schema 2，直接连接尚未升级的开发库会正确返回 not-ready；这是必要的版本安全修正。
Compose 配置已更新但没有应用。后续任何持久化升级必须先获准、备份并评审，不能用 make up
绕过本阶段“不自动执行新 Migration”的边界。

## 未完成事项

按范围留给 Phase 2.2—2.4：登录与初始化流程、密码哈希/校验、真实 Session 创建与验证/撤销、
可信限流、完整 Auth Service、管理员/角色/权限/菜单业务及 API 授权、页面和完整业务并发不变量测试。
未迁移持久化开发库，也未部署新版本到原容器；这是明确要求，不是验证遗漏。

## 已知问题

无阻塞本阶段的问题。进入登录开发时必须处理受控代理 IP 来源；不能把 Next peer IP 当作每个用户 IP。
最后超级管理员保护和菜单长环约束必须在后续所有写路径统一实现并测试。
上线前需要真实 HTTPS/网关环境验证 Secure Cookie 与信任链；本地浏览器测试使用 HTTP，
Secure 属性由自动化 Cookie 测试覆盖。Phase 1 已记录的 ESLint 9 开发依赖审计事项本次未升级或重新审计。

## 验收结论

通过。GO：可以进入 Phase 2.2 开发。该结论不表示完整认证已实现或允许自动升级现有持久化数据库。
认证基础设施已真实运行验证，Migration 机制和 PostgreSQL 升级验证通过，现有服务和数据保持安全。
