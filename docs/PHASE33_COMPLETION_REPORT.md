# Phase 3.3 Media 实施与验收记录

日期：2026-11-13。结论：**Phase 3.3 功能、数据一致性、Docker 卷和 HTTP 专项验收通过；生产部署 NO-GO；Phase 3.4 开发 GO**。生产部署仍需目标环境的断电/备份演练与运维容量确认。本报告不授权升级现有持久化数据库或重启现有容器。

## 已实现

- Migration 7 增加 `media_files`、单实例 root binding、Logo 引用、`media:view/upload/delete`、菜单组件及审计目标；SQL down 在存在历史、授权或关联时拒绝清除。未修改 Migration 1–6。
- Go Handler → Service → SQL Repository → Local Storage：Session/实时 RBAC/现有 CSRF、限额和文件类型校验、受控名称、私有对象、大小及 SHA-256、不可替换原子硬链接与目录 fsync、校验后的独立下载快照、tombstone、启动逐个 ready 对象核验。PDF/TXT 仅附件下载，图片可私有预览。`admin media-bind` 显式绑定空根；`admin media-reconcile` 有界恢复 pending/deleting、清理部分暂存及隔离超龄无行临时文件。
- Media 连接级超时预算只匹配已注册的上传路径和合法 UUID 内容 GET；未注册子路由保持普通 API 10/15 秒预算，有单元回归测试。
- Next Node 同源显式路由代理流式上传/下载；媒体页列表、筛选、XHR 浏览器到代理上传进度、预览、下载、删除、错误/加载态和响应式布局。Settings 可选择已验证图片作为 Logo；菜单和按钮遵循实时权限。
- Docker Compose 为 API 配置独立私有 `media_data` 卷，`media-init` 一次性任务将新卷根限定为 app 用户的 `0700`；`MEDIA_STORAGE_ROOT` 默认留空，需要审批升级和显式初始化后启用。没有把卷挂给 Next 或数据库。
- 本轮有界维护扩展：每次 `media-reconcile` 最多扫描一个对象分片、50 个最终对象，采用持久化游标、24 小时宽限和 `app_metadata(core)` 锁下的 DB 归属复核；无归属对象仅以 no-replace 操作移入私有 quarantine，**不自动删除**。`media-retry` 要求数据库名、文件 UUID、预期状态的显式环境变量确认；只接受 `failed`/`delete_failed`，验证 root binding 与实时权限，拒绝活动 claim、ready、deleted 和重复重试，审计 `media_retry`。过期 claim 可以清除并重排。

## 文件清单

新增：`backend/migrations/000007_media.{up,down}.sql`、`backend/internal/modules/media/{model,storage,repository,service,handler,deadlines,reconcile}.go`、模块单元测试（含 `deadlines_test.go`、本轮 `volume_test.go`）、`backend/tests/media_test.go`、`frontend/app/admin/media/page.tsx`、`frontend/services/media.ts`、`frontend/tests/e2e/{media,media-http}.spec.ts`、本报告及 `docs/COMPLETION_AUDIT.md`。

修改：`backend/internal/{bootstrap,core/config,core/response,modules/menus,modules/settings}`、`backend/cmd/admin`、`backend/api` OpenAPI、`backend/tests` 版本/权限回归、`frontend/lib/backend.ts`、前端菜单/设置及代理/OpenAPI 测试、`scripts/verify-phase21.mjs`、`Makefile`、`.env.example`、`docker-compose.yml`、`deploy` Dockerfile、`docs/{ARCHITECTURE,DATABASE,API,DEVELOPMENT,PHASE3_ROADMAP,PHASE33_IMPLEMENTATION_PLAN}.md`。工作区大部分文件原本就未被 Git 跟踪，不能用 `git diff --stat` 当作完整清单；没有重置既有修改。

## API 与数据规则

`POST /api/v1/admin/media` 上传一个 multipart `file`；`GET /api/v1/admin/media` 分页/搜索；`GET /api/v1/admin/media/:id` 元数据；`GET /api/v1/admin/media/:id/content` 私有流式内容（`download=1` 强制附件）；`DELETE /api/v1/admin/media/:id` 保留 tombstone。最大图片 10 MiB、PDF/TXT 25 MiB、整个 multipart 26 MiB。仅 PNG/JPG/WebP/PDF/TXT。错误使用固定 envelope，内容接口使用受控 MIME、`nosniff`、CSP 和 Content-Disposition；Range 拒绝为 416。数据库只保存元数据和 Token 无关的散列摘要，不保存文件字节。

## 已运行的验证

| 命令/环境 | 结果 |
| --- | --- |
| `RUN_DB_TESTS=1 ... make integration`，一次性 `goadmin-media-test-20261113` PostgreSQL，随机 schema | 通过：v1→v7、重复迁移、down 保护、真实 Media 上传/恢复/删除/篡改隔离及历史 RBAC/Settings 回归。 |
| `RUN_DB_TESTS=1 MEDIA_BACKUP_CONTAINER=goadmin-media-test-20261113 ... go test -count=1 -run TestMediaPostgreSQLAndStorage -v ./tests` | 通过：随机 schema 的 pg_dump/pg_restore 与私有根文件成对复制；恢复后的独立 Media 服务启动核验并返回完全相同字节。 |
| `go test -count=1 ./internal/modules/media` | 通过：原子 no-replace、摘要、快照与源文件变化隔离、symlink/非法键、类型验证。 |
| `PATH=<Node 24 bin> ... make e2e-phase33`，真实隔离 PostgreSQL/Go/Next/Playwright | 桌面 9/9、移动端 9/9，共 18/18；登录、RBAC、菜单、Settings、Media 文件/Logo/CSRF/非法类型回归。无效 PNG 旧测试图片导致一次失败，改为生成有效 PNG 后重跑全绿。 |
| 两个自建一次性 Docker 卷挂载/再挂载/复制及 SHA-256 比对 | 相同字节；只验证卷字节持久性和拷贝，不等同于数据库一致性备份。测试卷已删除。 |
| `PATH=<Node 24 bin> make check`（沙箱外，因 Node 代理单测需要 loopback bind） | 通过：Go race/vet、ESLint、TypeScript、26 个前端单测、Go/Next 构建、只读运行栈 smoke。沙箱内第一次因 `listen EPERM 127.0.0.1` 失败，不是产品测试失败。 |
| `git diff --check` | 通过；当前项目的大量文件未被 Git 跟踪，此命令不校验未跟踪内容。 |

## 最终可靠性专项：命令、结果和证据

以下 PostgreSQL 专项全部使用一次性 tmpfs 容器 `goadmin-media-reliability-20261113`（本机端口 15434）内的随机隔离 schema/数据库。测试结束后容器自动移除；本轮独立 Docker Media 卷也已按精确名称移除。没有连接、迁移或删除现有持久化开发数据库。

| 项目 | 实际执行命令与环境 | 结果与可核对证据 |
| --- | --- | --- |
| 最终对象孤儿、人工恢复 | `RUN_DB_TESTS=1 POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=15434 POSTGRES_USER=goadmin_test POSTGRES_DB=goadmin_test go test -count=1 -run TestMediaPostgreSQLAndStorage -v ./tests`（在 `backend/`，测试密码仅通过测试环境变量） | PASS：同分片的有归属对象保留，超龄无归属对象移至 `quarantine/object-<key>`；ready 重试拒绝，活动 claim 拒绝、过期 claim 清除，失败记录精确状态重排且 `media_retry` 审计恰好一条。维护只隔离，不销毁未知对象。 |
| 崩溃点逐点注入 | 同一 Go 集成测试通过 `os.Args[0] -test.run=^TestMediaCrashChild$` 分别在 `staging`、`pending`、`partial-incoming`、`published`、`ready-write-failed`、`ready` 调用 `os.Exit(73)`；父进程逐次重启 Media Service、执行 reconcile | PASS：崩溃确为子进程退出；有 DB 行的五种情况恢复 ready 且字节逐一相同、staging 被清理、上传/恢复审计每行一条；DB pending 前的孤儿 staging 经 24 小时宽限隔离。随后 `make integration` 全套通过（包括 v1→v7 迁移和 RBAC/Settings 回归）。这是进程崩溃测试，不冒称宿主机断电测试。 |
| 目标私有 Docker 卷 | `docker compose config --quiet`；用 `goadmin-kit-api:local` 镜像挂载一次性 `goadmin-media-reliability-20261113` 卷，以 app 身份在独立 `docker run --rm ... -e MEDIA_VOLUME_TEST_MODE=write ... -test.run=^TestDisposableDockerVolume$ -test.v` 写入，再由新的独立容器以 `MEDIA_VOLUME_TEST_MODE=read` 重挂载读取 | PASS：新卷初始为 `755 0:0`，验证了 `media-init` 等价的 root `chown app:app && chmod 0700` 后为 `700 100:101`；非 root app 在目标镜像中完成 staging/fsync、原子 no-replace 发布、重复发布拒绝，下一容器 `OpenVerified` 完整 SHA-256 和相同字节。Compose 配置语法通过。未运行 `make up` 或更改现有容器。 |
| 真实 HTTP 慢速/中断/超时 | `PATH=<Node 24 bin> E2E_DB_CONTAINER=goadmin-media-reliability-20261113 POSTGRES_PORT=15434 POSTGRES_USER=goadmin_test POSTGRES_DB=goadmin_test make e2e-phase33-http`（测试密码仅通过环境变量） | PASS：真实 Playwright→Next App Router→延迟转发器→Go→隔离 PostgreSQL/Storage。无 Content-Length 分块慢上传成功；上传中断后列表数量不变；下载首字节延迟 17 秒成功、17 秒空闲被中断且原对象可再读；47 秒首字节延迟触发 45 秒预算、未结束的上传触发 60 秒预算、持续慢读触发 90 秒总预算。桌面 2、移动 1 通过；移动重复的全时钟用例按设计跳过 1 项，耗时 4.4 分钟。 |
| 总回归 | `PATH=<Node 24 bin> make check`；`RUN_DB_TESTS=1 POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=15434 POSTGRES_USER=goadmin_test POSTGRES_DB=goadmin_test make integration`；同一一次性容器 `make e2e-phase33`；`git diff --check` | PASS：Go race/vet，ESLint、TypeScript、26 个前端单测、Go/Next build、只读 smoke；全套真实 PG 集成通过；标准桌面/移动 E2E 18 passed、专项关闭时 4 skipped；差异检查通过。`git diff --check` 不覆盖未跟踪文件，另检查了本轮 Go 文件 `gofmt -l` 无输出。 |

Docker 卷专项执行的完整核心命令如下。`/private/tmp/goadmin-phase33-volume-20261113.test` 由 `CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go test -c -o /private/tmp/goadmin-phase33-volume-20261113.test ./internal/modules/media` 生成；仅挂载本轮一次性命名卷，写/读是不同容器：

```sh
docker run --rm --name goadmin-media-volume-inspect-20261113 --user root --entrypoint /bin/sh -v goadmin-media-reliability-20261113:/var/lib/goadmin/media goadmin-kit-api:local -c 'stat -c "%a %u:%g %n" /var/lib/goadmin/media; id app'
docker run --rm --name goadmin-media-volume-init-20261113 --user root --entrypoint /bin/sh -v goadmin-media-reliability-20261113:/var/lib/goadmin/media goadmin-kit-api:local -ec 'test -d /var/lib/goadmin/media && test ! -L /var/lib/goadmin/media && chown app:app /var/lib/goadmin/media && chmod 0700 /var/lib/goadmin/media'
docker run --rm --name goadmin-media-volume-write-20261113 --entrypoint /tmp/media-volume.test -v goadmin-media-reliability-20261113:/var/lib/goadmin/media -v /private/tmp/goadmin-phase33-volume-20261113.test:/tmp/media-volume.test:ro -e MEDIA_VOLUME_TEST_MODE=write -e MEDIA_VOLUME_TEST_ROOT=/var/lib/goadmin/media goadmin-kit-api:local -test.run=^TestDisposableDockerVolume$ -test.v
docker run --rm --name goadmin-media-volume-read-final-20261113 --entrypoint /tmp/media-volume.test -v goadmin-media-reliability-20261113:/var/lib/goadmin/media -v /private/tmp/goadmin-phase33-volume-20261113.test:/tmp/media-volume.test:ro -e MEDIA_VOLUME_TEST_MODE=read -e MEDIA_VOLUME_TEST_ROOT=/var/lib/goadmin/media goadmin-kit-api:local -test.run=^TestDisposableDockerVolume$ -test.v
```

测试中的 `POSTGRES_PASSWORD` 是仅用于一次性 tmpfs 容器的值，命令记录省略其具体内容；`E2E_DB_CONTAINER` 指向上述一次性容器。最终清理命令为 `docker stop goadmin-media-reliability-20261113`（创建时使用 `--rm`）和 `docker volume rm goadmin-media-reliability-20261113`，均成功返回精确名称。

人工重试执行边界：先只读核对目标 DB、root marker、对象及 `media_files` 状态；经人工审批后，设置 `ADMIN_INIT_DATABASE`、`MEDIA_RETRY_CONFIRM_DATABASE` 为精确目标库，`MEDIA_RETRY_FILE_ID` 与 `MEDIA_RETRY_CONFIRM_ID` 为同一 UUID，`MEDIA_RETRY_EXPECTED_STATUS` 为观察到的 `failed` 或 `delete_failed`，并设置该环境的 `MEDIA_STORAGE_ROOT`，再执行 `make media-retry`。该命令本身不迁移、不删除对象、不接受路径参数；随后单独执行 `make media-reconcile` 并复核审计与文件摘要。生产库在本轮未执行这些命令。

## 未完成与风险

1. 最终对象扫描每次仅一个分片/50 项；任一分片超过 500 项时保守失败并需人工处理。未知临时文件和下载快照残留的大规模清理、dry-run、可调批量仍非完整恢复工具；人工重试仅精确 `failed`/`delete_failed`，不自动修复不可用/损坏对象。
2. 实际执行的是子进程 `os.Exit(73)` 与 Linux Docker 卷跨容器试验，尚非宿主机强制断电、磁盘满、目录 fsync 失败、跨文件系统能力或生产部署目标存储快照演练；目标环境仍需专项验证。
3. HTTP 专项使用真实浏览器/Next/Go/PG 链路和测试专用延迟转发器；未模拟生产反向代理的特定超时配置、断网或长距离网络抖动。本轮真实链路验证了无 Content-Length 的慢上传，但**未验证无 Content-Length 的媒体超限**；现有代理单测不能替代这项真实链路证据。
4. 已演练小规模隔离数据库+文件根成对恢复，但没有生产级静默窗口、卷快照原子性、大量对象恢复报告或 root ID 不匹配故障矩阵演练；不具备自动备份系统。
5. 仅有磁盘最小可用空间保留，没有可配置总空间配额/并发预留；恶意文件扫描不属于本期，PDF/TXT 下载仍应被客户端视为不可信附件。

## 部署与回滚

当前持久化开发库、其卷及现有运行容器未执行 Migration 7、未重启或替换。将来仅在独立审批、确认数据库名和可恢复的 PostgreSQL+媒体卷成对备份后迁移 v1→v7，创建私有卷，显式绑定 root ID，再启动单 API 实例。禁止共享一库却各用本地目录的多实例。回滚应用版本前保留媒体卷及 metadata；有任何 Media 历史时 Migration 7 Down 必须拒绝，不能为了回滚删除历史。出现 marker/DB 不符或不可确定的 I/O 时停止服务并人工审计恢复，不自动重新绑定。

本轮一次性 PostgreSQL 容器 `goadmin-media-reliability-20261113` 在最终测试后停止并自动移除；同名一次性 Media 测试卷也已清理。此前一次性 `goadmin-media-test-20261113` 已于前轮验收后清理。没有删除持久化项目数据库、数据卷或现有业务数据。

## 分项结论

- **功能验收：GO。** 私有上传/查询/预览/下载/删除及桌面/移动回归通过，没有扩大媒体功能范围。
- **数据一致性验收：GO（隔离环境）。** 六点进程崩溃恢复、对象孤儿保守隔离、精确人工重试、真实 PG 迁移和完整性/审计校验通过；真实断电与大规模恢复仍未证明。
- **存储可靠性验收：GO（本次 Docker 私有卷）。** 目标 API 镜像中的非 root 权限、跨容器重挂载、no-replace、fsync 调用与 SHA-256 验证通过；不等于宿主机断电持久性保证。
- **HTTP 传输验收：GO（隔离真实链路）。** 慢速、取消、首字节、空闲和总预算均验证；生产反向代理的独立配置尚待部署演练。
- **生产部署：NO-GO。** 先完成目标主机断电/备份恢复、实际反向代理与卷容量/权限预检，审批 PostgreSQL 与媒体卷的成对备份及 Migration 7 窗口；不得从本报告推定可直接升级开发/生产库。
- **Phase 3.4 开发：GO。** 四项本轮可靠性缺口已有可复现的实现和测试证据；生产上线条件独立于后续模块开发许可。
