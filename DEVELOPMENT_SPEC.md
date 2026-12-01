# GoAdmin Kit — 通用后台管理系统开发规范

**项目名称：** GoAdmin Kit
**项目定位：** 可复用、可扩展的 Go + Next.js 通用后台管理系统脚手架
**项目目标：** 一次开发，多个项目复用。后续创建新项目时，可以直接基于本项目启动，不再重复开发用户、登录、权限、菜单、文件管理等基础功能。

---

# 一、项目目标

开发一套真正可以投入实际项目使用的通用后台系统。

它不是单纯的后台 UI 模板，而是一套完整的全栈基础工程，包括：

1. Go 后端 API。
2. Next.js 管理后台。
3. PostgreSQL 数据库。
4. 用户认证系统。
5. RBAC 角色权限系统。
6. 动态菜单系统。
7. 文件上传与媒体管理。
8. 系统配置管理。
9. 操作日志和登录日志。
10. 统一 API 规范。
11. Docker 部署环境。
12. 可复用的业务模块开发规范。

未来新项目只需要在基础框架上增加自己的业务模块。

例如：

- WhatsBazi：文章、页面、SEO、关键词模块。
- SEO 工具：项目、关键词、排名监控模块。
- SaaS 项目：订阅、套餐、账单模块。
- 电商项目：商品、订单、支付模块。

以上业务模块不属于通用核心，不要提前开发。

**第一阶段只把通用后台做好。**

# 二、技术选型

采用 Monorepo，一个 Git 仓库管理前后端。

## 2.1 后端

| 技术 | 选择 |
|---|---|
| 开发语言 | Go |
| Web 框架 | Gin |
| ORM | GORM |
| 数据库 | PostgreSQL |
| 数据库迁移 | golang-migrate |
| API 规范 | REST API |
| API 文档 | OpenAPI 3.0 |
| 日志 | slog 或 Zap |
| 参数校验 | validator |
| 配置管理 | 环境变量 + 配置文件 |
| 测试 | Go testing |
| API 错误处理 | 统一错误响应 |

## 2.2 前端

| 技术 | 选择 |
|---|---|
| 框架 | Next.js |
| 路由 | App Router |
| 开发语言 | TypeScript |
| UI | shadcn/ui |
| CSS | Tailwind CSS |
| 图标 | Lucide |
| 表格 | TanStack Table |
| 表单 | React Hook Form |
| 表单校验 | Zod |
| HTTP 请求 | 封装统一 API Client |
| 状态管理 | 优先使用 React 原生状态，需要时再引入 Zustand |

使用稳定的正式版本，不使用 Canary、Beta 或实验性功能作为核心依赖。

## 2.3 基础设施

| 技术 | 用途 |
|---|---|
| PostgreSQL | 业务数据库 |
| Docker | 容器化 |
| Docker Compose | 本地开发和部署 |
| Nginx 或 Caddy | 反向代理，可按部署环境选择 |
| 本地文件存储 | 开发环境媒体文件 |
| S3 兼容存储 | 后续支持 |

第一版不强制引入 Redis、Kafka、ClickHouse 等基础设施。

# 三、整体架构

采用：

**模块化单体架构（Modular Monolith）+ 轻量 DDD + 分层架构。**

不采用微服务架构。

Go 后端负责所有核心业务逻辑、权限验证和数据库操作。

Next.js 负责管理后台 UI、路由、页面渲染和交互。

数据库只能由 Go 后端访问，前端不得直接访问 PostgreSQL。

整体关系：

```text
                  Browser
                     |
                     |
              Next.js Admin
                     |
                     | REST API / JSON
                     |
                Go Backend
                     |
          -----------------------
          |          |          |
       Handler    Service   Middleware
                     |
                 Repository
                     |
                 PostgreSQL
```

生产环境建议统一通过一个域名访问：

```text
https://admin.example.com/
https://admin.example.com/api/v1/
```

由反向代理将 `/api/v1` 转发给 Go API，其余请求交给 Next.js。

这样可以简化 Cookie、跨域和认证配置。

# 四、项目目录结构

必须采用以下目录组织方式。

```text
go-admin-kit/
│
├── backend/
│   ├── cmd/
│   │   ├── api/
│   │   │   └── main.go
│   │   └── worker/
│   │       └── main.go
│   │
│   ├── internal/
│   │   ├── bootstrap/
│   │   │
│   │   ├── core/
│   │   │   ├── config/
│   │   │   ├── database/
│   │   │   ├── errors/
│   │   │   ├── logger/
│   │   │   ├── middleware/
│   │   │   ├── response/
│   │   │   └── storage/
│   │   │
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── roles/
│   │   │   ├── permissions/
│   │   │   ├── menus/
│   │   │   ├── settings/
│   │   │   ├── media/
│   │   │   ├── audit/
│   │   │   └── dashboard/
│   │   │
│   │   ├── router/
│   │   └── providers/
│   │
│   ├── migrations/
│   ├── tests/
│   ├── go.mod
│   └── Makefile
│
├── frontend/
│   ├── app/
│   │   ├── (auth)/
│   │   │   └── login/
│   │   │
│   │   ├── (admin)/
│   │   │   └── admin/
│   │   │       ├── page.tsx
│   │   │       ├── users/
│   │   │       ├── roles/
│   │   │       ├── permissions/
│   │   │       ├── menus/
│   │   │       ├── settings/
│   │   │       ├── media/
│   │   │       └── audit-logs/
│   │   │
│   │   └── layout.tsx
│   │
│   ├── components/
│   │   ├── ui/
│   │   ├── layout/
│   │   ├── forms/
│   │   └── tables/
│   │
│   ├── features/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── roles/
│   │   ├── menus/
│   │   ├── settings/
│   │   └── media/
│   │
│   ├── hooks/
│   ├── lib/
│   ├── services/
│   ├── types/
│   ├── public/
│   └── package.json
│
├── deploy/
│   ├── docker/
│   └── nginx/
│
├── scripts/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── API.md
│   ├── MODULE_DEVELOPMENT.md
│   ├── DEPLOYMENT.md
│   └── DEVELOPMENT.md
│
├── docker-compose.yml
├── .env.example
├── Makefile
└── README.md
```

目录可以在实际开发中合理调整，但必须保持模块边界清晰。

# 五、Go 后端开发规范

## 5.1 模块采用统一分层

每个业务模块按照以下结构：

```text
users/
├── handler.go
├── service.go
├── repository.go
├── model.go
├── dto.go
├── routes.go
└── errors.go
```

职责：

| 文件 | 职责 |
|---|---|
| handler.go | HTTP 请求处理 |
| service.go | 业务逻辑 |
| repository.go | 数据库读写接口及实现 |
| model.go | 数据库模型 |
| dto.go | 请求和响应数据结构 |
| routes.go | 路由注册 |
| errors.go | 模块业务错误 |

依赖关系：

```text
Handler
   |
   v
Service
   |
   v
Repository Interface
   |
   v
Repository Implementation
   |
   v
Database
```

要求：

- Handler 不得直接操作数据库。
- Service 不得依赖 Gin Context。
- Repository 不负责业务决策。
- 模块之间通过公开的 Service 接口或明确的依赖接口协作。
- 不允许循环依赖。
- 不允许把所有业务代码堆积到一个文件。
- 不允许为了形式而创建大量没有实际价值的抽象层。

## 5.2 模块注册

每个模块必须有明确的初始化和路由注册入口。

在 bootstrap 中统一初始化依赖。

新增业务模块时，不应需要修改大量无关模块。

第一版采用编译期模块注册，不做动态 Go 插件加载。

# 六、通用功能模块

第一版必须实现以下功能。

## 6.1 用户认证 Auth

功能：

- 管理员登录。
- 管理员退出。
- 获取当前登录用户。
- 修改密码。
- 忘记密码的接口预留。
- 登录失败次数限制。
- 登录频率限制。
- 会话失效。
- 管理员状态检查。

认证方案：

采用服务端管理的安全会话，使用随机 Session Token。

Token 仅通过 HttpOnly、Secure、SameSite Cookie 传输。

数据库只保存 Token 的哈希，不保存明文 Token。

要求：

- 密码使用 Argon2id 或 bcrypt 哈希。
- 不允许明文保存密码。
- 不允许将认证 Token 存入 localStorage。
- Cookie 配置必须支持 HTTPS 生产环境。
- 修改密码后使旧会话失效。
- 登录和退出接口必须有必要的安全防护。

## 6.2 管理员 Users

功能：

- 管理员列表。
- 新增管理员。
- 编辑管理员。
- 删除或停用管理员。
- 重置密码。
- 分配角色。
- 搜索和分页。
- 查看最后登录时间。
- 查看账号状态。

管理员字段：

```text
id
username
email
password_hash
display_name
avatar
status
last_login_at
created_at
updated_at
deleted_at
```

用户名和邮箱必须唯一。

禁止删除或停用系统最后一个超级管理员。

## 6.3 角色 Roles

功能：

- 新增角色。
- 编辑角色。
- 删除角色。
- 启用或禁用角色。
- 分配权限。
- 查看角色关联的管理员。

默认角色：

- Super Admin
- Admin
- Editor
- Viewer

角色名称、编码必须唯一。

## 6.4 权限 Permissions

使用 RBAC 权限模型。

权限至少分为：

- 菜单权限。
- 页面访问权限。
- API 权限。
- 操作权限。

权限编码示例：

```text
users.read
users.create
users.update
users.delete

roles.read
roles.create
roles.update
roles.delete

menus.read
menus.create
menus.update
menus.delete

settings.read
settings.update
```

必须在 Go API 服务端检查权限。

前端隐藏菜单或按钮只是 UI 行为，不能代替后端权限验证。

超级管理员拥有全部权限。

## 6.5 动态菜单 Menus

功能：

- 新增菜单。
- 修改菜单。
- 删除菜单。
- 菜单排序。
- 父子级菜单。
- 菜单启用和禁用。
- 图标设置。
- 路由设置。
- 关联权限编码。

菜单字段：

```text
id
parent_id
name
title
icon
path
component
permission_code
sort
visible
status
created_at
updated_at
```

支持多级菜单。

菜单数据由 Go API 提供，Next.js 根据返回数据生成侧边栏。

菜单必须与权限系统关联。

菜单不等于权限，不能仅凭菜单是否显示来判断用户是否有 API 操作权限。

## 6.6 System Settings

管理员可在系统设置中修改后台浏览器入口路径；旧 `/admin` 路径保留兼容跳转。
全局 MFA 默认关闭。启用时必须配置 `SETTINGS_ENCRYPTION_KEY`，管理员下次登录
先使用 TOTP 验证器完成绑定或输入 6 位动态验证码，之后才创建数据库 Session。
数据库仅保存加密后的 TOTP 密钥和带哈希的短期登录挑战，不保存原始密钥、
验证码或 Session Token。

功能：

- 网站名称。
- 网站 Logo。
- 网站描述。
- 默认时区。
- 默认语言。
- 系统基础配置。
- 上传配置。
- 邮件配置预留。

采用 Key-Value 配置模型。

敏感配置必须加密保存，读取时不得向普通前端返回明文密钥。

## 6.7 Media 媒体管理

功能：

- 图片上传。
- 文件上传。
- 媒体列表。
- 文件搜索。
- 文件删除。
- 文件预览。
- 文件 URL。
- 文件类型过滤。
- 文件大小限制。

存储设计：

定义统一 Storage Provider 接口。

第一版实现：

- Local Storage。

后续可以增加：

- Amazon S3。
- Cloudflare R2。
- 其他 S3 兼容存储。

媒体元数据保存到 PostgreSQL。

必须校验真实文件类型、大小和文件名，不得直接信任用户上传的 Content-Type。

上传文件不得执行，禁止目录穿越。

## 6.8 Audit Logs 操作日志

记录：

- 操作用户。
- 操作模块。
- 操作类型。
- 请求路径。
- 请求方法。
- IP。
- User Agent。
- 操作结果。
- 时间。

支持后台查询、筛选和分页。

不得记录密码、Session Token、API Secret 等敏感信息。

## 6.9 Login Logs 登录日志

记录：

- 登录账号。
- 登录成功或失败。
- IP。
- User Agent。
- 时间。
- 失败原因分类。

支持搜索和筛选。

## 6.10 Dashboard

提供通用后台首页。

第一版显示：

- 管理员总数。
- 角色总数。
- 最近登录情况。
- 最近操作日志。
- 系统运行状态。
- 数据库连接状态。

不需要开发复杂 BI 分析。

# 七、数据库设计规范

统一使用 PostgreSQL。

要求：

1. 所有表使用统一命名规则。
2. 主键使用 UUID 或统一选定的 ID 方案。
3. 时间字段统一使用 UTC 存储。
4. 业务时间显示由前端时区配置转换。
5. 重要表必须有 created_at 和 updated_at。
6. 需要软删除的表使用 deleted_at。
7. 唯一约束和索引必须在数据库层实现。
8. 数据库结构变更必须使用 Migration。
9. 不允许只依赖 GORM AutoMigrate 管理生产数据库结构。
10. 外键和关联关系必须合理设计。

第一版至少创建以下数据表：

```text
admin_users
admin_sessions
roles
permissions
user_roles
role_permissions
menus
role_menus
system_settings
media_files
audit_logs
login_logs
```

可以根据实际 RBAC 设计合并或调整权限关联表，但必须保证：

- 用户可以拥有多个角色。
- 角色可以拥有多个权限。
- 菜单可以关联权限。
- API 权限可以独立检查。
- 会话可以单独失效。

# 八、API 开发规范

统一 API 前缀：

```text
/api/v1/
```

接口示例：

```text
POST   /api/v1/auth/login
POST   /api/v1/auth/logout
GET    /api/v1/auth/me

GET    /api/v1/users
POST   /api/v1/users
GET    /api/v1/users/:id
PUT    /api/v1/users/:id
DELETE /api/v1/users/:id

GET    /api/v1/roles
POST   /api/v1/roles
PUT    /api/v1/roles/:id
DELETE /api/v1/roles/:id

GET    /api/v1/permissions

GET    /api/v1/menus
POST   /api/v1/menus
PUT    /api/v1/menus/:id
DELETE /api/v1/menus/:id

GET    /api/v1/settings
PUT    /api/v1/settings

GET    /api/v1/media
POST   /api/v1/media/upload
DELETE /api/v1/media/:id

GET    /api/v1/audit-logs
GET    /api/v1/login-logs

GET    /api/v1/dashboard
```

统一响应格式：

成功：

```json
{
  "code": 0,
  "message": "success",
  "data": {}
}
```

失败：

```json
{
  "code": 40001,
  "message": "Invalid request",
  "data": null
}
```

分页：

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "items": [],
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total": 100,
      "total_pages": 5
    }
  }
}
```

所有接口必须：

- 有请求参数校验。
- 有统一错误处理。
- 有权限检查。
- 有明确 HTTP 状态码。
- 有 OpenAPI 文档。
- 有必要的测试。

分页参数统一使用 page 和 page_size。

# 九、Next.js 后台 UI 规范

## 9.1 整体风格

打造现代化、简洁、专业的 SaaS 管理后台。

参考现代管理后台设计：

- 左侧可折叠 Sidebar。
- 顶部 Header。
- 面包屑导航。
- 主内容区。
- 页面标题和操作按钮。
- 统一表格。
- 统一表单。
- 统一弹窗。
- 统一 Toast 消息。
- 支持亮色和暗色模式。

不要做成传统 Bootstrap 风格后台。

## 9.2 必须实现的页面

```text
/login

/admin
/admin/profile

/admin/users
/admin/users/create
/admin/users/:id

/admin/roles
/admin/permissions

/admin/menus

/admin/settings

/admin/media

/admin/audit-logs
/admin/login-logs
```

## 9.3 通用 UI 组件

建立可以重复使用的组件：

```text
PageHeader
DataTable
SearchForm
FilterBar
FormDialog
ConfirmDialog
StatusBadge
Pagination
EmptyState
LoadingState
ErrorState
FileUploader
ImagePreview
PermissionButton
```

不要在每个业务页面重复写一套表格和弹窗。

## 9.4 前端开发规范

- 使用 TypeScript 严格模式。
- 统一 API Client。
- 统一类型定义。
- 统一错误提示。
- 统一加载状态。
- 统一空数据状态。
- 统一表单校验。
- 页面组件和业务逻辑适当分离。
- 服务器端不得绕过 Go 后端直接访问数据库。

# 十、模块扩展机制

这是本项目最重要的设计之一。

未来每个项目需要添加自己的业务模块。

例如：

```text
modules/
├── users/
├── roles/
├── menus/
├── media/
│
├── articles/       # 项目扩展
├── products/       # 项目扩展
├── orders/         # 项目扩展
└── keywords/       # 项目扩展
```

通用核心和业务模块必须隔离。

每个模块应当具有：

1. 自己的数据模型。
2. 自己的数据库 Migration。
3. 自己的 Handler。
4. 自己的 Service。
5. 自己的 Repository。
6. 自己的权限定义。
7. 自己的路由注册。
8. 自己的前端页面。
9. 必要的测试。

第一版不需要动态下载或安装插件。

采用编译期模块注册，并提供模块模板。

未来可以考虑 CLI：

```bash
go-admin create my-project
go-admin module create articles
go-admin module create products
```

但 CLI 不属于第一阶段开发范围。

# 十一、安全要求

必须落实：

- 密码安全哈希。
- HttpOnly Cookie。
- HTTPS 生产环境。
- CSRF 防护。
- XSS 防护。
- SQL 注入防护。
- 文件上传校验。
- 登录限流。
- 登录失败限制。
- API 权限验证。
- 敏感配置加密。
- 审计日志脱敏。
- 管理员最后一个超级管理员保护。
- CORS 使用明确白名单，不允许生产环境随意开放。
- 不得把数据库密码和密钥写进源码。
- 提供 `.env.example`，不得提交真实 `.env`。

# 十二、Docker 和部署

提供：

```text
docker-compose.yml
Dockerfile.backend
Dockerfile.frontend
```

开发环境至少能够一条命令启动：

```bash
docker compose up -d --build
```

提供初始化命令：

```bash
make migrate
make seed
make dev
make test
make build
```

具体命令根据最终实现调整。

必须提供：

- PostgreSQL 初始化。
- Migration 执行。
- 默认管理员初始化。
- 默认角色和权限初始化。
- 健康检查接口。
- 日志输出。
- 容器重启策略。
- 数据持久化卷。
- 生产环境部署说明。

默认管理员密码必须通过环境变量或首次初始化流程设置，不得使用固定公开密码。

# 十三、测试要求

不能只生成代码而不验证。

Go：

- Service 单元测试。
- Repository 集成测试。
- Handler API 测试。
- 权限测试。
- 认证测试。

Next.js：

- TypeScript 类型检查。
- ESLint。
- 关键页面构建检查。
- 登录流程测试。
- 权限菜单显示测试。
- 表单校验测试。

重点测试：

1. 未登录不能访问后台。
2. 普通用户不能访问超级管理员接口。
3. 无权限用户不能执行 API 操作。
4. 被禁用的管理员不能登录。
5. 修改密码后旧会话失效。
6. 普通管理员不能删除最后一个超级管理员。
7. 上传不允许的文件类型会被拒绝。
8. 未授权用户不能访问敏感设置。
9. 操作日志不能泄露密码和 Token。

# 十四、开发阶段与验收标准

必须按阶段开发，每个阶段完成后进行实际验证。

## Phase 1：基础工程

实现：

- Monorepo。
- Go API。
- Next.js。
- PostgreSQL。
- Docker Compose。
- 配置管理。
- 数据库 Migration。
- 健康检查。
- API 文档基础结构。

验收：

- Docker 可以启动全部基础服务。
- Go API 可以正常响应。
- Next.js 可以正常访问。
- Go 可以连接 PostgreSQL。
- 数据库 Migration 可以正常执行。

## Phase 2：认证和权限

实现：

- 登录和退出。
- Session。
- 用户管理。
- 角色管理。
- 权限管理。
- 菜单管理。
- API 权限中间件。

验收：

- 可以登录后台。
- 可以创建管理员。
- 可以分配角色。
- 可以分配权限。
- 不同角色看到不同菜单。
- 后端可以拒绝无权限 API 请求。

## Phase 3：通用后台功能

实现：

- Dashboard。
- 系统设置。
- 媒体管理。
- 操作日志。
- 登录日志。
- 个人资料。
- 密码修改。

验收：

- 各功能可以实际操作。
- 数据能正确写入数据库。
- 查询、筛选和分页正常。
- 文件可以上传、预览和删除。
- 日志可以正常记录和查询。

## Phase 4：框架完善

实现：

- 统一 API Client。
- 通用表格组件。
- 通用表单组件。
- 通用弹窗。
- 模块模板。
- OpenAPI 文档。
- 开发文档。
- 部署文档。
- 测试完善。

验收：

- 可以按照模块模板创建一个新模块。
- 新模块可以独立注册路由和权限。
- 模块可以独立执行 Migration。
- 新模块不会污染其他模块。
- 完整项目可以通过构建和测试。

## Phase 5：实际复用验证

创建一个简单的 Demo 业务模块，例如 Articles。

验证：

- 新增文章。
- 编辑文章。
- 删除文章。
- 文章列表。
- 文章权限。
- 菜单注册。
- 数据库 Migration。
- 前后端联调。

这个 Demo 仅用于证明模块扩展机制有效，不需要开发完整 CMS。

# 十五、Codex 开发执行规则

以下规则必须严格执行：

1. 先阅读全部开发文档。
2. 先制定实施计划，再开始编码。
3. 每次只完成一个 Phase。
4. 每个 Phase 完成后运行测试。
5. 不允许跳过验收标准。
6. 不允许只生成空文件或 TODO 就声称功能完成。
7. 不允许为了追求架构复杂度而过度设计。
8. 不允许未经确认随意更换技术栈。
9. 不允许把所有业务逻辑塞进 main.go。
10. 不允许让前端直接操作数据库。
11. 不允许省略数据库 Migration。
12. 不允许用模拟数据冒充已完成的后端功能。
13. 不允许为了测试删除用户数据。
14. 不允许提交真实密钥和生产配置。
15. 每个阶段更新项目文档和 TASKS.md。
16. 遇到设计冲突时，先说明问题和推荐方案，不要擅自大范围重构。

每个 Phase 完成时，输出：

```text
Phase:
完成的功能:
新增文件:
修改文件:
数据库变更:
API 接口:
测试结果:
未完成事项:
已知问题:
验收结论:
```

# 十六、项目最终交付标准

最终项目必须满足：

- Go 后端可以独立运行。
- Next.js 管理后台可以独立运行。
- PostgreSQL 正常工作。
- Docker Compose 可以启动项目。
- 登录、用户、角色、权限真实可用。
- 动态菜单真实可用。
- 媒体上传真实可用。
- 系统配置真实可用。
- 日志真实可用。
- OpenAPI 文档完整。
- Migration 可重复部署。
- 测试通过。
- 文档完整。
- 可以基于项目创建新业务模块。
- 可以将整个项目作为后续项目的 Starter Template。

最终目标：

**开发出一套稳定、简洁、通用、可以长期复用的 Go + Next.js 后台基础框架。**

不要将项目做成 WhatsBazi 专用系统，也不要在第一阶段加入电商、支付、订阅、SEO 等业务模块。

先把基础框架做好，再用真实项目验证它的复用能力。
