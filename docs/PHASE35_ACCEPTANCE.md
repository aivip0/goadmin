# GoAdmin Kit — Phase 3.5 Profile Acceptance

Phase: 3.5 Profile

完成的功能:

- 新增基于当前登录 Session 的个人资料读取和更新，只允许更新本人邮箱与显示名称；邮箱唯一冲突返回 409。
- 新增当前密码校验和密码修改。复用现有 Argon2id 实现；通过同一事务复核 Session 与密码哈希、递增 `auth_version`、撤销该用户全部 Session、写入审计事件。
- 密码变更成功后清除当前浏览器 Session/CSRF Cookie；用户需以新密码重新登录。
- 新增本人有效 Session 的分页列表、指定 Session 撤销、撤销其他 Session；操作外来 Session 返回与不存在相同的 404。Session 列表只含 UUID、当前会话标志及创建/活动/过期 UTC 时间。
- 使用既有 `auth_login_limits` 增加按用户持久化的密码重验证限流：每分钟最多 5 次，成功与失败校验均计入；无永久账号锁定。
- 所有写操作通过既有 CSRF/Origin 中间件；审计与业务更新同事务提交。自助接口无新增全局 RBAC 权限，不接受目标 user ID。
- 新增响应式 `/admin/profile`，提供资料、密码与 Session 管理，含校验、确认、加载/错误/空状态、分页和小屏布局。Session 不写入 Local/Session Storage。

新增文件:

- `backend/internal/modules/profile/model.go`
- `backend/internal/modules/profile/service.go`
- `backend/internal/modules/profile/repository.go`
- `backend/internal/modules/profile/handler.go`
- `backend/internal/modules/profile/service_test.go`
- `backend/tests/profile_test.go`
- `frontend/app/admin/profile/page.tsx`
- `frontend/tests/e2e/profile.spec.ts`
- `docs/PHASE35_ACCEPTANCE.md`

修改文件:

- `backend/internal/modules/auth/repository.go`：导出事务内 Session 验证入口，沿用 Auth 的 user -> Session 锁顺序。
- `backend/internal/bootstrap/app.go`：注册 Profile 路由与服务。
- `frontend/lib/backend.ts`：增加精确 Profile 路径/HTTP 方法白名单。
- `frontend/components/admin-shell.tsx`：个人资料入口，支持无业务权限的本人自助页面。
- `frontend/services/admin.ts`：展示通用 429 提示。
- `frontend/tests/proxy.test.ts`、`frontend/tests/openapi.test.ts`、`backend/api/openapi.json`：代理契约与 OpenAPI。
- `scripts/verify-phase21.mjs`、`Makefile`：Profile 独立 E2E 开关及 `e2e-phase35` 目标；测试管理员只在随机测试数据库初始化。
- `docs/PHASE3_ROADMAP.md`、`docs/ARCHITECTURE.md`、`docs/DATABASE.md`、`docs/API.md`、`docs/DEVELOPMENT.md`、`docs/COMPLETION_AUDIT.md`、`TASKS.md`：更新 Phase 3.5 范围、架构、接口、测试和状态。

数据库变更:

- 无新 Migration、无新权限、无新数据表或 Session 元数据。
- 复用 `admin_users`、`admin_sessions`、`auth_login_limits`、`security_events`（embedded schema v8）。
- 不修改 Migration 1–8；不对持久化开发数据库执行 Migration。持久化开发数据库仍保持 schema v1/clean。

API 接口:

- `GET /api/v1/admin/profile`
- `PUT /api/v1/admin/profile`
- `PUT /api/v1/admin/profile/password`
- `GET /api/v1/admin/profile/sessions?page=1&page_size=20`
- `DELETE /api/v1/admin/profile/sessions/{id}`
- `POST /api/v1/admin/profile/sessions/revoke-others`

错误状态：400 输入/分页错误；401 Session 失效；403 CSRF/Origin 拒绝；404 Session 不存在或不属于当前用户；409 邮箱冲突；422 当前密码错误或密码校验失败；429 持久化重验证限流；503 通用服务失败。错误体不含 SQL/内部基础设施信息。资料、密码、Cookie、Token、Token 哈希不写入审计请求数据或 API JSON。

测试结果:

- `cd backend && go test ./...`：通过。
- 隔离 PostgreSQL 17（新建 `goadmin-phase35-pg`，未绑定宿主目录或命名持久卷；Docker 自动创建的匿名数据卷随 `--rm` 容器清理）完整执行 `RUN_DB_TESTS=1 APP_ENV=test POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=15435 POSTGRES_USER=phase35 POSTGRES_PASSWORD=<隔离测试密码> POSTGRES_DB=phase35 POSTGRES_SSLMODE=disable go test ./... -count=1`：通过。测试 helper 在专用数据库中创建随机 schema，执行 v1 到 embedded v8 升级，运行 Auth/IAM/Menu/Settings/Media/Logs/Profile 集成测试并清理该 schema。Profile 覆盖重复邮箱冲突无部分更新、真实第二用户的 Session 所有权隔离、并发密码修改只允许一个提交、当前/其他 Session 撤销、密码变更即时失效和审计事件。
- `cd frontend && npm run lint`：通过。
- `cd frontend && npm run typecheck`：通过。
- `cd frontend && npm test`：通过，4 个测试文件、28 项测试，包括真实本地 HTTP 代理路径/方法契约及 OpenAPI 校验。
- `cd frontend && npm run build`：通过；Next.js 16.4.6 Webpack production build，含 `/admin/profile`。
- Profile 真实 E2E（`E2E_PROFILE=1`，独立随机数据库、真实 Go API + Next.js + Playwright）：通过，桌面与移动各一条完整 Profile 场景；2 项 Profile 场景及 6 项通用安全/状态检查通过，共 8 项通过、18 项其他阶段用例按开关跳过。验证了 HttpOnly Cookie、JavaScript 不可读、CSRF 错误拒绝、资料更新、本人 Session 列表、指定会话撤销、撤销其他会话、错误当前密码拒绝、密码变更后所有旧会话失效及新密码重新登录。
- Phase 3.4 Auth/Logs 独立真实桌面/移动 E2E 回归：通过，10 项通过、16 项其他阶段用例按开关跳过。
- `PATH=<Node 24.12.0> make check`：通过。包括 Go race tests、`go vet`、前端 lint/typecheck/28 项 Vitest、Go/Next production build，以及对现有服务的只读 HTTP smoke。
- `git diff --check`：通过；针对本阶段新增文件的尾部空白扫描无结果。

验证中遇到并处理：首次 E2E 检查发现 Profile-only 启动器未初始化隔离管理员；修复后发现密码输入框测试标签需精确匹配，并修正了标签语义。合并所有历史阶段用例并共享同一个测试管理员时，桌面一轮后该账号的既有限流可能影响移动轮次；未调低限流阈值。最终 Profile E2E 与 Phase 3.4 Auth/Logs E2E 分开运行并各自通过，测试用例不跳过本阶段场景。

未完成事项:

- Phase 3.6 Articles Demo 未开始，需单独授权。
- 本阶段不增加管理员资料字段、Session 设备/IP 信息、多因素认证或安全设置占位项。
- 全历史套件共享单一测试账号时，登录限流会影响跨项目累计；当前按阶段独立数据库运行 E2E，后续可在隔离测试夹具层优化账号隔离，不能通过放宽生产限流修复。

已知问题:

- 当前持久化开发数据库是 schema v1，而已运行代码需要 schema v8；本阶段未升级该库，也未修改或重启现有容器。生产部署或持久化环境升级仍需单独审核、备份、迁移窗口与回滚预案。
- Profile 自助写入使用既有 core 元数据锁，按统一 core -> user -> Session 锁顺序与 IAM 协调；并发由事务串行化，首次 Profile 以外的 Auth/IAM/RBAC 安全行为由现有回归测试覆盖。

验收结论:

**GO — Phase 3.5 功能验收完成。** 认证、Session、CSRF、审计及错误语义复用既有设施，实测个人资料可更新，Session 可查询和撤销，密码更新后旧 Session 立即失效。无 schema 变更；持久化数据库与既有运行容器保持未改动。本 GO 仅表示隔离环境中的功能验收通过，不构成生产部署或数据库迁移授权。Phase 3.6 不在本次授权范围。
