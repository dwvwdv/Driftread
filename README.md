# Driftread 漂流閱讀

RSS 推薦平台 — 挖掘你心儀的資訊源。

核心是「猜你喜歡」：從你訂閱與偏好的訊號中，推出你還不知道但可能喜歡的 RSS 源。

## 技術架構

| 層級 | 技術 |
|------|------|
| Frontend | Angular 21（僅 CDK，UI 為自建 Offbeat 元件庫）+ nginx |
| Backend | Python 3.12 / FastAPI |
| Database | Supabase Cloud（PostgreSQL + Auth）|
| 部署 | Docker image 推至 GHCR，以 docker-compose 運行 |

## 主要功能

- **信息源瀏覽**：分頁、分類 / tag 篩選、關鍵字搜尋
- **全文閱讀**：文章全文快取在平台內，直接讀
- **猜你喜歡**：依 category / tags / language 加權評分，推薦未訂閱的 feed
- **用戶系統**：Supabase Auth 登入（目前不開放註冊），每個帳號可開啟驗證器 App 的兩步驟驗證；訂閱、已讀、收藏、稍後讀
- **Auto-discover**：貼任意網址，自動找出 RSS、Atom、RSS 1.0 或 JSON Feed
- **主動發現新的 RSS 源**：平台自己從文章外連、blogroll 與目錄頁挖出候選源，探測驗證後進後台審核佇列，核准即入庫。**預設關閉**，啟用前請先讀 [`docs/SECURITY.md`](docs/SECURITY.md)
- **來源收錄評審**：外部 agent 管理 MCP 或 Jev 審核候選樣本，後台可開啟「跳過人工覆核」自動收錄；預設關閉，詳見 [`docs/SOURCE_REVIEW.md`](docs/SOURCE_REVIEW.md)
- **OPML 匯入 / 匯出**：與 Feedly / Inoreader 互通
- **自動定期抓取**：獨立 `worker` 容器輪詢到期佇列，抓取間隔依實際更新狀況自適應（有新文章就縮短、沒動靜就拉長），並以 ETag / Last-Modified 避免重複下載
- **Feed 健康度監測**：連續失敗計數與原因，達 10 次自動封存
- **個人閱讀出口**：每日閱讀、個人 RSS（可產生私人網址放進一般 RSS 閱讀器）、唯讀 MCP，見 [`docs/CONSUMPTION_SURFACES.md`](docs/CONSUMPTION_SURFACES.md)
- **瀏覽器擴充**：`extension/` 目錄，用 Driftread 帳號登入後可在任何網站一鍵加入 feed，並離線閱讀最近的摘要
- **開放 API**：`POST /api/admin/feeds/from-url` 供外部腳本匯入

完整功能與 API 清單見 [`docs/FEATURES.md`](docs/FEATURES.md)。

## 文件

| 文件 | 內容 |
|------|------|
| [`docs/FEATURES.md`](docs/FEATURES.md) | 當前功能、API 端點、資料表、生效中的各項限制 |
| [`docs/CHANGELOG.md`](docs/CHANGELOG.md) | 逐 PR 變更紀錄與架構演進（最近兩個十位段；更早的在 [`docs/changelog-archive/`](docs/changelog-archive/)） |
| [`docs/SECURITY.md`](docs/SECURITY.md) | 安全加固紀錄、目前的防線總覽與改動時的注意事項 |
| [`docs/RUNBOOK.md`](docs/RUNBOOK.md) | 部署與回滾操作順序 |
| [`docs/CRAWLER_OPERATIONS.md`](docs/CRAWLER_OPERATIONS.md) | 增量抽取、中文種子、資料量監控與正文保存操作 |
| [`docs/GLOBAL_SETTINGS.md`](docs/GLOBAL_SETTINGS.md) | 共用設定表、語言／分類探測方向與版本管理 |
| [`docs/SOURCE_REVIEW.md`](docs/SOURCE_REVIEW.md) | 來源評審、管理 MCP、可選人工覆核與 Jev 付費請求 |
| [`docs/BACKGROUND_JOBS.md`](docs/BACKGROUND_JOBS.md) | 持久化佇列、租約、重試、停機與 API watchdog |
| [`docs/CONTENT_MODEL.md`](docs/CONTENT_MODEL.md) | 文章版本、來源證據與 backfill 時間語義 |
| [`docs/SOURCE_MODEL.md`](docs/SOURCE_MODEL.md) | 來源角色、正文政策與來源健康度 |
| [`docs/PUBLICATION.md`](docs/PUBLICATION.md) | 共用閱讀權限與查詢／帳號綁定 cursor |
| [`docs/NON_AI_INTELLIGENCE.md`](docs/NON_AI_INTELLIGENCE.md) | 人工 Fact／Story、個人熱度與推薦 |
| [`docs/CONSUMPTION_SURFACES.md`](docs/CONSUMPTION_SURFACES.md) | 個人日報、RSS、唯讀 MCP 與離線同步 |
| [`extension/README.md`](extension/README.md) | 瀏覽器擴充安裝與設定 |
| [`AGENTS.md`](AGENTS.md) | 開發規範、文件與 changelog 維護規則、PR／Code Review 原則（Claude Code 與 Codex 共用；`CLAUDE.md` 只 import 它） |

---

## 部署（Docker Compose）

### 前置條件

- Docker + Docker Compose
- 一個 Supabase Cloud 專案
- 一個對外的反向代理，接在外部 Docker network `web_network` 上（compose 不對外發布 port）

### 步驟

```bash
# 1. 產生 .env（會從 .env.example 複製，並自動產生 ADMIN_API_KEY）
python3 scripts/gen_env.py

# 2. 依腳本提示，手動填入 Supabase 相關變數
#    SUPABASE_URL / SUPABASE_KEY / SUPABASE_ANON_KEY / DATABASE_URL / SUPABASE_JWT_SECRET

# 3. 建立反向代理用的外部 network（若尚未存在）
docker network create web_network

# 4. 啟動
docker compose up -d
```

Compose 有三個服務：

| 服務 | 內容 |
|------|------|
| `api` | FastAPI。不發布 port，只能透過 `frontend` 的 nginx 容器存取（`/api/` 反向代理到 `api:8000`）|
| `worker` | 背景排程器，執行自動抓取、主動發現與可選正文縮減迴圈，各有開關與 tick，共用 event loop 與停止訊號。與 `api` 共用 image，以 `worker.py` 執行；不對外服務。來源評審由獨立設定熱更新；其他排程皆關時仍持續監看，不需啟用探索。`on-failure` 在錯誤時重新啟動。管理介面提供 heartbeat 與近期執行狀態。|
| `frontend` | Angular build 產物 + nginx。接 `web_network` 供外部反向代理 |

資料庫 migration 由後端啟動時的 `backend/migrate.py` 自動套用 `backend/migrations/*.sql`。
`worker` 以 `depends_on: api: service_healthy` 等 migration 落地後才開始輪詢，自己不跑 migration。
Driftread 的 table / function / migration ledger 全部位於專屬 `driftread` schema；migration 010
會在同一個 transaction 內搬移既有 `public` 資料、設定 Data API exposure、最小 grants 與 RLS，
接著 backend 才以 schema-scoped Supabase client 開始服務。

首次套用 migration 010 是一次性切換，不能讓舊版 `public`-scoped API / worker 同時運行：

```bash
docker compose stop worker api
docker compose pull api worker
docker compose up -d api
docker compose up -d worker frontend
```

新 API 啟動時會用 PostgreSQL advisory lock 序列化 migration 與 ledger-backed backfill；worker
仍須等 API healthcheck 成功才啟動。migration 保留的 `public._migrations` view 只供舊 migration
runner 安全重試，不是舊版 runtime 的 table 相容層。

只想關閉 RSS 自動刷新時，設 `FEED_REFRESH_ENABLED=false`；外部排程器仍可呼叫
`POST /api/admin/feeds/refresh-due`（需 `X-API-Key`），抓取邏輯相同。此開關只停用 refresh
迴圈，不停止 worker。即使 refresh／discovery／retention 都關閉、來源評審也停用，worker
仍常駐監看評審設定並執行容量採樣，需要可用的資料庫設定。

完全不跑 worker 時，停止該服務，後續部署也維持零個 worker：

```bash
docker compose stop worker
docker compose up -d --scale worker=0
```

單獨 `stop worker` 只停止目前容器；之後不帶 `--scale worker=0` 的完整 `docker compose up -d`
會再次啟動 worker。停用整個服務會一併停止自動刷新、探索、評審準備／Jev 執行、正文縮減與容量採樣；API 仍可服務。

手動探索端點 `POST /api/admin/discovery/run` 仍要求 `FEED_DISCOVERY_ENABLED=true`
且探索未暫停，否則回 503；來源評審政策與探索開關獨立（見下方環境變數說明）。

### 停止

```bash
docker compose down
```

### 環境變數

> 抓取、探索、正文縮減、容量與 User-Agent 這些執行期設定（下表從 `DISCOVERY_USER_AGENT` 起、`FEED_DISCOVERY_ENABLED` 以外的大部分項目）
> 也能在後台「執行設定」直接修改，存檔後一個週期內生效、不用重啟；後台的值優先，留空就用 `.env`，再沒有就用預設值。
> 密鑰、資料庫連線、CORS、OAuth origin、管理員帳號與部署主開關 `FEED_DISCOVERY_ENABLED` 只能在 `.env` 設定。
> 可在後台修改的完整清單與規則見 [GLOBAL_SETTINGS](docs/GLOBAL_SETTINGS.md#執行設定)。

| 變數 | 必填 | 說明 |
|------|------|------|
| `SUPABASE_URL` | ✅ | Supabase 專案 URL（Dashboard → Settings → API）|
| `SUPABASE_KEY` | ✅ | **service_role key**，非 anon key。後端需繞過 RLS 寫入 feeds / articles |
| `SUPABASE_ANON_KEY` | ✅ | 瀏覽器用的 anon / publishable key。**不是給 backend 的** —— `frontend` 容器啟動時把它寫入 `env.js`，供 `AuthService` 讀取 |
| `DATABASE_URL` | ✅ | 直連 PostgreSQL 連線字串，供 migration、兩步驟驗證查詢、後台管理員與 session、永久刪除與後台 VACUUM 維護使用（需 session 連線，port 5432）；需可讀取 Vault、可切換為 service_role（Dashboard → Settings → Database）|
| `SUPABASE_JWT_SECRET` | ✅ | 驗證用戶 `Authorization: Bearer` token（Dashboard → Settings → API → JWT Settings）。仍為必填：專案尚未輪替到 JWT signing key 時送來的 HS256 token 靠它驗證 |
| `SUPABASE_JWKS_URL` | | 覆寫預設的 JWKS 端點（`${SUPABASE_URL}/auth/v1/.well-known/jwks.json`）。多數部署不需要設定；用 ES256／RS256 JWT signing key 的專案送來的 token 會自動走這條路徑驗證，見 `docs/SECURITY.md` |
| `ADMIN_API_KEY` | ✅ | 外部腳本的管理 API 金鑰，由 `gen_env.py` 自動產生；瀏覽器後台與擴充都不使用 |
| `SOURCE_REVIEW_MCP_KEY` | 機器評審 MCP 必填 | 獨立機器評審 key，由 `gen_env.py` 產生；不能與 `ADMIN_API_KEY` 相同，空白停用機器 key 認證 |
| `SOURCE_REVIEW_OAUTH_BASE_URL` | ChatGPT Web MCP 必填 | 正式 HTTPS origin；空白停用 OAuth。沿用後台登入（管理員帳號＋驗證器代碼）授權；[設定方式](docs/SOURCE_REVIEW.md#chatgpt-web-oauth100) |
| `JEV_API_KEY` | Jev 引擎必填 | 只在 backend api／worker 使用；外部 agent 模式不需要 |
| `MANAGE_OWNER_USER_ID` | 後台必填 | 一定有後台權限的帳號（Supabase `auth.users.id`），其他管理員存在 `admin_users`；進後台還要這個帳號自己開了兩步驟驗證。部署順序見 [RUNBOOK](docs/RUNBOOK.md#後台改用帳號自己的兩步驟驗證pr-367) |
| `CORS_ORIGINS` | | 逗號分隔的允許來源，預設 `*` |
| `DISCOVERY_USER_AGENT` | | 所有對外抓取（discover 與 feed 匯入 / refresh）的 User-Agent，預設 `Driftread/1.0` |
| `FEED_REFRESH_ENABLED` | | 是否啟用 RSS 自動刷新迴圈，預設 `true`。設 `false` 只停用 refresh；worker 仍監看評審設定並執行容量採樣，不影響手動刷新 API。停用整個服務見上方操作說明|
| `FEED_REFRESH_TICK_SECONDS` | | 多久掃一次到期佇列，預設 `300`。**這不是抓取頻率** —— 個別 feed 的間隔由 `feeds.fetch_interval_minutes` 自適應決定 |
| `FEED_REFRESH_BATCH_SIZE` | | 單輪最多處理幾個到期 feed，預設 `50` |
| `FEED_REFRESH_CONCURRENCY` | | 單輪同時對外抓取的上限，預設 `10` |
| `DRIFTREAD_STORAGE_LIMIT_MB` | | 儲存護欄：`driftread` schema 超過此 MB 數時暫停排程抓取，預設 `250`，`0` 關閉 |
| `FEED_REFRESH_MIN_INTERVAL_MINUTES` | | 個別 feed 抓取間隔下限，預設 `15` |
| `FEED_REFRESH_MAX_INTERVAL_MINUTES` | | 個別 feed 抓取間隔上限，預設 `1440`（24 小時）|
| `FEED_DISCOVERY_ENABLED` | | 是否啟用主動發現，**預設 `false`**。詳見下方說明 |
| `LOG_LEVEL` | | worker 的日誌等級，預設 `INFO` |
| `ARTICLE_RETENTION_ENABLED` | | 舊正文自動縮減，**Compose 預設 `true`**；`.env` 設 `false` 停用。不經 Compose 執行時未設定視為關閉。見下方說明 |
| `DATABASE_QUOTA_MB` | | 資料庫容量配額，預設 `500`（Supabase Free plan）；api 用於容量告警與預估，worker 在用量 ≥ 80% 時讓已啟用的 TTL／每來源上限追趕清理。見 [資料庫維護](docs/CRAWLER_OPERATIONS.md#autovacuum-調參與資料庫維護120) |
| `DB_VACUUM_FULL_ENABLED` | | 只給 api，**預設 `false`**；開啟後台人工 VACUUM FULL（仍需逐次確認並通過回收量／配額閘門）。見 [RUNBOOK](docs/RUNBOOK.md#有條件-vacuum-full120-p2) |

其餘 15 個 `FEED_DISCOVERY_*` 參數（收割批次、探測並發、禮貌延遲、robots、自動入庫門檻…）
皆有預設值，說明見 [`.env.example`](.env.example)，完整語意見
[`docs/FEATURES.md` 第 2c 節](docs/FEATURES.md)。

> **主動發現為什麼預設關閉**
>
> `FEED_REFRESH_*` 只會碰你自己匯入的源；主動發現會依自己的排程去探測「沒有人要求過的
> 第三方網站」。拉一個新版 image 不該讓你的部署默默變成一台爬蟲，所以這個開關預設是關的，
> blogroll 與目錄兩個對外階段也各自另開。
>
> 啟用前請先讀 [`docs/SECURITY.md`](docs/SECURITY.md) 的 #24，特別是 **DNS rebinding** 那一節 ——
> 那個從 #22 起就記錄但尚未修復的繞過，在無人看管的自主迴圈下嚴重度明顯上升。另外請在
> `DISCOVERY_USER_AGENT` 帶上聯絡網址，讓被抓取的站方找得到你。

> **⚠ 舊正文自動縮減預設開啟（#117）**
>
> `docker-compose.yml` 預設 `ARTICLE_RETENTION_ENABLED=true`：worker 每小時縮減一批（預設
> 1000 篇）超過 14 天、沒有任何人收藏或稍後讀的文章，把正文設成 NULL；部署開啟主動發現時（含後台
> 暫停期間）另外等目前版本完成外連抽取。已讀與訂閱不保護正文。文章 ID、URL、標題、摘要與所有使用者紀錄都保留，
> 不刪文章列；但被縮減的正文**無法從資料庫自行還原**，只能從備份或原站重新取回。一般 VACUUM 後
> 資料庫檔案也不會立刻變小。
>
> 升級到這一版時，`.env` 沒有設定這個變數的既有部署會開始縮減。不想縮減就在 `.env` 寫
> `ARTICLE_RETENTION_ENABLED=false`；明確的 `false` 不會被 `gen_env.py` 或升級覆寫。第一次
> 啟用前先備份，並在後台或 `POST /api/admin/retention/run`（預設 dry-run）預覽，步驟見
> [RUNBOOK](docs/RUNBOOK.md#compose-預設開啟正文縮減117)。容量上限與儲存護欄見
> [CRAWLER_OPERATIONS](docs/CRAWLER_OPERATIONS.md#容量上限)。

> **⚠ 每來源文章上限預設開啟**
>
> 全域設定 `article.cap` 預設啟用、每個來源最多 1000 篇：新版 worker 一啟動就刪除第一批、之後每小時一批
> 超過上限的最舊文章（每批最多 500 篇），連同其版本與已讀紀錄。收藏、稍後讀、後台人工事件引用與後台暫存的文章不刪除、也不
> 計入上限；個別來源可在後台「來源設定」覆寫上限。這是**刪除整篇文章**，無法自行還原。升級前先備份，
> 想停用或改上限，先只更新 `api`，在新版 worker 啟動前以 `PUT /api/admin/settings/article.cap`
> 儲存（舊版前端沒有這張卡片），不要一次 `docker compose up -d` 全部更新；步驟見
> [RUNBOOK](docs/RUNBOOK.md#每來源文章上限)。

> **⚠ 可選的文章到期刪除（#120，預設關閉）**
>
> 後台「儲存與容量」的 `article.ttl` 可設定超過保存天數就永久刪除整篇文章，預設為停用、14 天；
> 開啟後每小時最多刪 500 篇，收藏、稍後讀、人工事件引用與後台暫存受保護。
> **訂閱與已讀不保護文章，已讀紀錄會隨文章刪除，刪除無法自行還原**。
> 第一次啟用前先備份並預覽到期量及已讀影響；儲存開關或手動執行都會要求確認。
> TTL 與篇數上限、正文縮減及各採集開關獨立，不需環境變數或重啟。
> 保存時間依 `timeline_at`，今天才收到的舊發布日期項目也可能已到期；TTL 開啟時會拒絕重新匯入已過期的歷史。
> 詳細保護、防回填與停用／回滾步驟見 [RUNBOOK](docs/RUNBOOK.md#文章到期刪除ttl120)。

> `SUPABASE_KEY` 是 service_role key，**絕對不可暴露給瀏覽器**；瀏覽器只吃
> `SUPABASE_ANON_KEY`。

新增 / 移除環境變數時，必須同步更新 `.env.example`、`docker-compose.yml`、`scripts/gen_env.py` 三處（見 `AGENTS.md` 的「環境變數維護」）。

### 前端 Supabase 設定是 runtime 決定的

`SUPABASE_URL` / `SUPABASE_ANON_KEY` 兩個環境變數同時餵給 `frontend` 容器。
啟動時容器自己的 entrypoint（`frontend/docker-entrypoint.d/15-render-driftread-env.sh`）
把它們渲染進 `env.js`，由 `index.html` 在 Angular bundle 之前載入、寫進
`window.__env`；`AuthService` 透過 `src/app/services/runtime-config.ts` 讀取，
**不會被編進 JS bundle**。

因此 GHCR 上由 CI 建出的官方 `driftread-frontend:latest` 可以直接使用 ——
只要 compose 的 `frontend.environment` 帶了這兩個值，`docker compose up -d`
就會讓註冊 / 登入 / 訂閱 / 已讀 / 收藏 / 稍後讀全部生效，不需要自建 image。

`frontend/src/environments/environment.ts` 的 `supabaseUrl` / `supabaseAnonKey`
只是本地 `ng serve` / 未過 Docker 的 fallback（repo 內留空）；容器裡永遠以
`env.js` 為準。

---

## 本地開發

`.env` 有被 gitignore，全新 clone 不會有這個檔案，所以先產生它（與上面部署段的第 1、2 步相同；已經做過就跳過）：

```bash
python3 scripts/gen_env.py
# 再依提示手動填入 SUPABASE_URL / SUPABASE_KEY / DATABASE_URL / SUPABASE_JWT_SECRET
```

然後兩個服務各開一個 terminal，都從 repo 根目錄開始：

```bash
# Backend（terminal 1）
cd backend
pip install -r requirements-dev.txt -c constraints.txt   # 含 pytest；正式映像只裝 requirements.txt
uvicorn main:app --reload --env-file ../.env   # http://localhost:8000，docs 在 /docs

# Backend 測試（在 backend/ 底下）
pytest
```

```bash
# Frontend（terminal 2）
cd frontend
npm install
npm start                                      # http://localhost:4200
```

前端 development 設定（`frontend/src/environments/environment.development.ts`）預設打
`http://localhost:8000/api`，因此本地開發時後端直接跑在 8000 即可，不需要 nginx。

後端只讀 `os.getenv()`，自己不載入 dotenv，所以 `--env-file` 是必要的 —— 少了它 `SUPABASE_URL` /
`SUPABASE_KEY` 會是空的，server 起得來但每個 API 請求都會失敗。
（`uvicorn[standard]` 已含 python-dotenv，不需額外安裝；也可以改成 `backend/.env` 並傳 `--env-file .env`。）

缺 `DATABASE_URL` 時 migration 只會發出警告，不會中斷啟動。

---

## CI / 部署流程

推送到 `main` / `master` 時，依改動路徑觸發對應 workflow（也支援手動 `workflow_dispatch`）：

| Workflow | 觸發路徑 | 內容 |
|----------|----------|------|
| `.github/workflows/backend.yml` | `backend/**`、`supabase/**` | pytest（含 PostgreSQL service）→ build & push `ghcr.io/dwvwdv/driftread-api` |
| `.github/workflows/frontend.yml` | `frontend/**` | `npm ci` + `npm test` + `npm run build` → build & push `ghcr.io/dwvwdv/driftread-frontend` |
| `.github/workflows/docs.yml` | 每次 PR／push | 文件一致性檢查（`scripts/check_docs.py`） |

Pull request 會跑測試 / build，但不推 image；推送時每個 image 同時打 `:latest` 與 `:sha-<commit>` 兩個 tag。

### 必要的 GitHub Secrets

| Secret | 說明 |
|--------|------|
| `GITHUB_TOKEN` | 自動提供，用於推送 image 至 GHCR |

## 開發規則

分支、PR、環境變數、migration、changelog 與文件維護規則，以及 PR／Code Review 原則，統一寫在 [`AGENTS.md`](AGENTS.md)（Claude Code 與 Codex 共用）。
