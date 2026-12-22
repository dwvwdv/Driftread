# 變更紀錄歸檔：階段六十一～七十

原文搬移自 [CHANGELOG.md](../CHANGELOG.md)，僅調整相對連結。

## 階段六十一：高寫入表 Autovacuum 調參、容量逼近時追趕清理與有條件人工 VACUUM（PR #122，issue #120，2026-12-10）

#120 的 P1／P2。P0（PR #121）讓存活文章窗口可控，但空間回收仍依賴預設 Autovacuum 門檻（`articles` 約 7,086 dead tuples 才觸發），容量逼近時也沒有比反覆 `VACUUM FULL` 更好的操作路徑。本次讓一般回收跟上寫入，把「接近配額時怎麼做」變成有界、可觀測、預設安全的流程。

**做了什麼**

- migration `20261210070000_db_maintenance.sql`：只對 `articles`、`article_revisions` 設 reloptions（vacuum scale 0.05／threshold 500，另依寫入型態設 insert／analyze scale），不動資料庫預設、其他 schema 與 cost limit。`table_storage_stats()` 補上 `database_bytes`、`reltuples`、analyze 相關計數、各表生效中的 Autovacuum 參數與 `vacuum_trigger_dead`；新增 service-only 的 `database_capacity()`、`reloption_or_setting()` 與私有 `db_maintenance_runs`（部分唯一索引限一筆 running）。
- `DATABASE_QUOTA_MB`（api + worker，預設 500）定義容量等級。容量 ≥ 80% 且本批滿 500 時，已啟用的 TTL／每來源上限在同一輪最多再跑 3 批；每批前重讀設定，容量探測失敗不追趕。只加快已核准的政策，不開啟新刪除。
- `GET /admin/maintenance/plan`：容量、等級、14 天平均淨成長與預估到達配額天數、兩張表的 Autovacuum 狀態與最近維護紀錄；`measure=true` 才以 `DATABASE_URL` 執行 `pgstattuple_approx`（heap + TOAST）。`POST /admin/maintenance/runs` 在背景執行 `VACUUM (ANALYZE)` 或 `VACUUM (FULL, ANALYZE)`：固定語句與兩表 allowlist、獨立 autocommit 連線、等鎖 3 秒、statement timeout、`client_connection_check_interval`、session advisory lock，失敗只記 SQLSTATE、不重試。
- VACUUM FULL 預設關閉（`DB_VACUUM_FULL_ENABLED`，只有明確 true 才開），每次請求由伺服器重新量測，需同時滿足：可回收 ≥ 16 MiB 且 ≥ 表大小 20%、配額餘裕 ≥（表大小 − 可回收量）× 1.2、同表 24 小時內無成功 FULL；不符時留下 `skipped` 紀錄並回 409 與原因碼。沒有任何排程。
- 後台總覽新增「資料庫容量與維護」卡片：容量等級與告警、成長預估、各表 dead tuples／觸發門檻／最近 Autovacuum、按需量測、人工 VACUUM（確認後背景執行並輪詢）、FULL 按鈕只在開啟時出現且條件不符時停用，以及最近紀錄。`apiMessage` 支援 `detail.message` 結構化錯誤。
- 環境變數三處同步；FEATURES、CRAWLER_OPERATIONS、RUNBOOK（部署順序、7–14 天對照 SQL、有條件 FULL 步驟、pg_repack 評估、回滾）、SECURITY（#37 與改動規則 13）、TODO 一併更新。

**設計決策**

- 參數依 issue 在 2026-10-29 的唯讀量測（35,181 篇、4,083 dead tuples）。2026-12-10 以唯讀查詢檢查正式環境時，`driftread` 各表的列數與實體檔案皆為 0（最後一次 autoanalyze 停在 2026-11-06，PR #121 的 migration 也尚未套用），無法重測；所以門檻保守、可用新 migration 調整，並把 7–14 天對照寫成部署後的驗收步驟，而不是在此宣稱已驗證。
- 維護走 `DATABASE_URL` 而非 RPC：VACUUM 不能在交易內執行，且需要表擁有者權限，不能 `SET ROLE service_role`。為此把表名限制在 allowlist、SQL 固定化，記錄在 SECURITY #37。
- worker 不拿 `DATABASE_URL`（維持既有最小權限），所以「提高 VACUUM 頻率」靠 per-table Autovacuum 門檻達成，人工 VACUUM 只在 api 端；追趕只用 service_role 可讀的 `database_capacity()`。
- 不在 migration 安裝 `pgstattuple`：擴充由維運人員在 Dashboard 啟用；沒有時量測回報原因碼，FULL 也因此維持不可執行（fail-closed）。
- 「FULL 未啟用」回 409 而非 403：後台把 401／403 視為登入過期會直接登出。

**與 PR #123（階段六十）合併時的調整**

- PR #123 的 `20261210000300_lean_pipeline.sql` 已刪除 `article_discoveries`（與 `sync_changes`），本 PR 原本對它下的 `ALTER TABLE ... SET` 會讓 migration 在開機時失敗。改為只調 `articles`、`article_revisions`；`db_maintenance_runs.table_name` 的 CHECK、服務層 allowlist、API Literal、前端型別與測試同步縮為兩張表，`table_storage_stats()` 的固定清單也移除兩個已不存在的表名。本 migration 檔名排在 `20261210000300` 之後，套用順序由檔名保證。
- PR #123 另有 `DRIFTREAD_STORAGE_LIMIT_MB` 儲存護欄（量 `driftread` schema 檔案大小，超過就暫停排程抓取）。它和本 PR 的 `DATABASE_QUOTA_MB`（量整個資料庫，只顯示等級與讓 TTL／cap 追趕）用途不同，兩者並存；CRAWLER_OPERATIONS 寫明差異，護欄觸發後可改用後台的有條件 VACUUM FULL 縮檔。
- 環境變數衝突取 PR #123 的新 retention 預設（14 天／1000 篇／60 分鐘）再加上本 PR 的兩個變數；本條目改編號為階段六十一，並依 CHANGELOG 開頭規則把階段四十一～五十原文搬到 `changelog-archive/stages-41-50.md`（只改相對連結）。

**沒做的事／已知限制**

- 正式環境的 7–14 天前後對照（存活資料、可重用空間、歸還 bytes、I/O、寫入延遲）需部署且有資料後執行，留在 TODO。
- 不整合 `pg_repack`、不做日期分區；需要時依 RUNBOOK 人工評估。索引膨脹不量測，可回收量是保守估計。
- 追趕只在滿批時觸發，每輪上限 2,000 篇；受保護文章不受影響，所以 TTL／cap 仍不是配額硬上限。

驗證：backend `pytest` 本機 Python 3.12 + PostgreSQL 16 共 1833 項，1832 通過；唯一失敗的 `test_sync_postgres.py::test_personal_search_selective_query_uses_gin_before_projection` 在未改動的 master 上本機同樣因 5 秒 statement timeout 失敗（CI 使用 PostgreSQL 17）。新增 `test_db_maintenance_postgres.py` 在真 PostgreSQL 上實際執行 VACUUM／VACUUM FULL、pgstattuple、鎖逾時與 advisory lock。frontend `npm test` 57 files／607 tests 通過，`npm run build` 通過（既有 initial bundle 514.67 kB 預算警告不變）。合併 PR #123 後重跑：backend 1864 項通過（同一個 GIN 測試因本機逾時排除），新 migration 在 `20261210000300` 之後套用與重放皆通過；frontend 57 files／607 tests 與 build 通過；`scripts/check_docs.py` 通過。**未驗證**：正式 Supabase 套用、Supabase 上 `pgstattuple_approx` 的角色權限、Docker 部署與實機瀏覽器。

## 階段六十二：閱讀流鍵盤快捷鍵（PR #124，2026-12-11）

「我的閱讀」是主要閱讀入口，但只能用滑鼠逐篇點標題、點勾勾，一次看幾十篇時操作成本高。這次只改前端，沿用既有的已讀 API 與文章頁，不新增後端端點。

- `j`／`k` 在目前列表上下移動選取，第一次按 `j` 選第一篇、`k` 選最後一篇；到底再按 `j` 會觸發「載入更多」，下一次按鍵接著往下走。選取以文章 id 追蹤，而非索引：重新載入、「隱藏已讀」把選取的那篇濾掉時，游標不會悄悄跳到別篇，而是回到未選取。
- `o`／`Enter` 開啟站內文章頁，`v` 在新分頁開原文（只允許 `http(s)`，`noopener,noreferrer`），`m` 切換已讀（沿用 `toggleRead` 的樂觀更新與失敗回滾，pending 中不重送），`r` 重新整理，`?` 開關說明面板，`Esc` 先關說明、再取消選取。頁首新增「快捷鍵」按鈕，面板與按鍵處理共用同一份清單，避免說明與實作脫節。
- 在輸入框／下拉選單／contenteditable 內打字、按著 Ctrl／Cmd／Alt，或確認對話框（CDK overlay）開著時一律不攔截，瀏覽器與系統快捷鍵不受影響。

### 沒做的事

- 沒有收藏鍵：閱讀流的 API 回應不帶 `is_bookmarked`，要做需另改 publication 查詢與回應形狀，留待之後。
- 沒有「移到下一篇時自動標已讀」：已讀仍由使用者明確操作，避免捲動瀏覽就把未讀吃掉。
- 其他列表（來源文章、搜尋、收藏）暫不加快捷鍵，先在主要入口驗證手感。

### 驗證

- 新增 8 個 `reading-stream.spec.ts` 案例：上下移動與邊界、`k` 從尾端開始、`m` 切換已讀、`o` 導向文章頁、`v` 只開 `http(s)`、輸入框與修飾鍵不攔截、隱藏已讀後選取不錯位、`?`／`Esc` 順序。

## 階段六十三：使用者資料夾與 OPML 保留資料夾（PR #125，2026-12-11）

訂閱多了以後，「我的訂閱」只有一長串卡片，OPML 匯入也會把原本閱讀器的分組丟掉。這次補上 TODO.md「資料夾與來源控制」剩下的三項與「OPML 匯入保留原始 folder 結構」。

- 新 migration `20261211010000_user_folders.sql`：`user_folders`（名稱 1–100 字、`(user_id, lower(btrim(name)))` 唯一、`position` 排序、RLS owner policy）與 `user_feeds.folder_id`。模型固定為「一個訂閱最多一個資料夾」，用 `(user_id, folder_id)` 複合外鍵指向 `user_folders(user_id, id)`，資料庫層就擋掉指到別人的資料夾；刪除資料夾用 `ON DELETE SET NULL (folder_id)`，訂閱留著回到未分類（需要 PostgreSQL 15 以上，Supabase 與 CI 17 都符合）。
- API：`/me/folders` 的 GET／POST／PATCH／DELETE 與 `PUT /me/folders/order`（`routers/folders.py`）。排序必須送完整清單，漏列、重複或含別人的資料夾一律 400，避免兩個分頁同時排序時只套用一半。每人最多 100 個資料夾。`PATCH /me/feeds/{feed_id}` 新增 `folder_id`，與 `custom_title`、`muted` 一樣只改 body 帶到的欄位；`GET /me/feeds` 多回 `folder_id`。
- OPML 匯出：資料夾依使用者排序成為父 outline，未分類留在最上層，有自訂名稱時以自訂名稱命名，空資料夾不輸出。
- OPML 匯入：不含 `xmlUrl` 的 outline 是資料夾，巢狀資料夾以「 / 」合併成單層名稱，名稱不分大小寫對應既有資料夾、找不到才新建；outline 名稱和目錄標題不同時成為匯入者自己的 `custom_title`。已經有資料夾或自訂名稱的訂閱保留使用者原本的設定，檔案只補空缺。資料夾超過上限時，那些來源留在未分類並在 failed 說明。
- 行為改變：OPML 新收錄的來源，目錄標題改取 feed 本身的標題（取不到才用 outline 名稱）。目錄是所有人共用的，匯出檔裡可能是別人的自訂名稱，不該變成大家看到的名稱。
- 前端「我的訂閱」：上方新增資料夾欄位；有資料夾時依資料夾分組顯示（各組可上移、下移、重新命名、刪除，刪除前確認並說明訂閱會移到未分類），其餘在「未分類」；每張卡片多一個資料夾下拉選單。資料夾 id 不在清單裡（別的分頁刪了）時當成未分類顯示，不會讓卡片消失。

### 沒做的事

- 「我的閱讀」還不能依資料夾篩選，要改 `list_reading_stream`／`reading_stream_unread_counts` 的參數，留待下一步。
- 資料夾不支援巢狀與拖曳排序；排序用上移／下移按鈕。

### 驗證

- 新增 `tests/test_folders.py`（15 項：資料夾 CRUD、排序完整清單、搬移訂閱、OPML 匯出分組與匯入對應資料夾、保留既有設定、目錄標題來源）、`tests/test_user_folders_postgres.py`（6 項，真 PostgreSQL：重放、名稱唯一、複合外鍵、刪資料夾保留訂閱、刪使用者連帶刪除、`authenticated` 只看得到自己的資料夾且 `anon` 無權限）；`test_me_isolation.py` 補資料夾端點的跨使用者隔離。
- 新增 9 個 `my-feeds.spec.ts` 案例：分組與未知資料夾、新增、搬移與回未分類、上下移與失敗回復、刪除確認與取消、重新命名、畫面上的分組標題與下拉選單。
- 本機 backend `pytest` Python 3.13 + PostgreSQL 16 共 1888 項通過（排除 PR #122 已記錄、本機 5 秒逾時的 `test_personal_search_selective_query_uses_gin_before_projection`）；frontend `ng test` 57 files／624 tests 通過，`ng build` 通過（既有 initial bundle 預算警告由 514.72 kB 變 516.88 kB）；`scripts/check_docs.py` 通過。**未驗證**：正式 Supabase 套用 migration 與實機瀏覽器操作。

## 階段六十四：我的訂閱標出需要留意的來源（PR #126，2026-12-11）

來源網址失效或網站停更時，讀者只會覺得「這個來源好久沒文章」，要自己去猜原因。「我的訂閱」現在直接標出來。只改前端，判斷只用 `GET /me/feeds` 原本就回傳的 `archived_at`、`last_ok_at`、`last_fetch_result`、`article_count`、`created_at`。

- `shared/subscription-health.ts` 分三種：已封存（連續 10 次抓取失敗被系統停用，或管理員封存）是「已停止更新」；最近一次抓取失敗、而且 2 天以上沒有成功（或從未成功）是「抓取失敗」，會寫出幾天；抓取正常但沒有任何文章，或最近一次是空 feed，是「近期沒有新文章」。
- 刻意保守：單次失敗不標；剛加入不到一天、或還沒抓過的來源不算「沒有文章」；儲存護欄暫停抓取時最後一筆紀錄仍是成功，所以不會把所有來源都標成失敗。
- 頁首顯示「有 N 個來源需要留意」，可切換只看這些來源（與資料夾分組並存）；全部處理完後篩選自動解除。卡片上加上標籤與一句說明。
- TODO 把 PR #125 已完成、但另一處還沒打勾的「OPML export 保留 folder 與自訂名稱」補勾，並把「失效來源、長期未更新來源與重複來源的管理畫面」拆成已完成的前兩者與待做的重複來源。

### 沒做的事

- 重複來源偵測與合併的管理畫面。
- 「沒有文章」以目前保存的文章判斷；文章保留期（預設 14 天）以前的更新紀錄不在資料庫裡，所以不顯示「幾個月沒更新」這種長期數字。

### 驗證

- 新增 `subscription-health.spec.ts` 8 項（健康、封存優先、單次失敗不標、持續失敗與天數、從未成功、暫停不誤報、沒有文章、新來源寬限）與 `my-feeds.spec.ts` 2 項（數量、標籤、只看這些來源、篩選自動解除）。

## 階段六十五：後端依賴釘版本（PR #127，2026-12-11）

`backend/requirements.txt` 只有下限（例如 `fastapi>=0.115.0`），Docker 映像每次建置都會裝當下最新版。上游一發新版，沒有人改程式，正式映像的行為也可能改變，而且無法從 git 看出差異（本機測試已出現 Starlette 對 `httpx` 測試客戶端的棄用警告）。

- 新增 `backend/constraints.txt`：在 Python 3.12（與 Docker 映像相同）的乾淨環境由 `requirements.txt` 解出的 62 個確切版本，含間接依賴。
- Dockerfile 與 backend CI 改用 `pip install -r requirements.txt -c constraints.txt`；CI 的 pip 快取同時以兩個檔案為鍵。
- 新增 `tests/test_dependency_constraints.py`：`requirements.txt` 每個套件都要在 `constraints.txt` 有 `==` 版本、版本要落在宣告的範圍內，Docker 與 CI 都要帶 `-c constraints.txt`。
- RUNBOOK 新增「更新後端依賴」，以及 PR #125 的「使用者資料夾」部署說明（純新增、需要 PostgreSQL 15 以上、可直接回滾應用程式）。

### 沒做的事

- 沒有把 `pytest` 從正式映像拆出（目前與執行期依賴同一個 `requirements.txt`）。
- 沒有自動升級機制（例如 Dependabot）；升級照 RUNBOOK 手動產生。

### 驗證

- 以 Python 3.12 依 `constraints.txt` 的版本組合跑 backend 全部測試：1888 項通過（排除本機逾時的同一個 GIN 測試），新增的 3 項通過；`scripts/check_docs.py` 通過。**未驗證**：Docker 映像在 CI 以外的實際建置。

## 階段六十六：前端只打包 Supabase 的登入模組（PR #128，2026-12-11）

`ng build` 一直有 initial bundle 超過 500 kB 警告（516.88 kB）。拆解 stats 後，首屏 chunk 裡 `@supabase/*` 約 197 kB，其中 realtime、phoenix、storage、PostgREST、iceberg、functions 合計約 100 kB，前端完全沒用到：資料都走自己的 `/api/`，Supabase 只拿來登入與換 token。

- `AuthService` 從 `createClient()` 改成直接建立 `@supabase/auth-js` 的 `GoTrueClient`；`package.json` 以 `@supabase/auth-js` 取代 `@supabase/supabase-js`（鎖在原本解出的 2.105.4，沒有順便升級）。
- 新增 `authClientOptions()`，照 supabase-js 原本傳給登入模組的設定組出端點（`<url>/auth/v1`）、`apikey`／`Authorization` header、`sb-<子網域>-auth-token` storage key、`persistSession`／`autoRefreshToken`／`detectSessionInUrl` 與 implicit flow。storage key 不變，**已登入的使用者升級後不會被登出**。
- 結果：initial 由 516.88 kB 降到 410.33 kB（傳輸量估計 129.95 → 105.60 kB），預算警告消失；預算維持 500 kB 不放寬。

### 沒做的事

- 沒有把登入模組延後載入：`AuthService` 開機就要還原 session，延後只會讓第一個帶 token 的請求變慢。
- `X-Client-Info` header 不再送出（原本是 `supabase-js-web/<版本>`），Supabase Auth 不依賴它。

### 驗證

- `ng test`：59 個檔案、637 項通過（新增 `auth.spec.ts` 3 項）；`ng build` 無預算警告。
- **未驗證**：瀏覽器內對真 Supabase 的實際登入、重新整理後還原 session、token 自動換新（沙箱沒有 Supabase 帳號與瀏覽器）。設定對照 supabase-js 2.105.4 的原始碼逐項比對。

## 階段六十七：後端正式映像不裝測試工具、改用非 root 執行（PR #129，2026-12-11）

後端 Dockerfile 用 `COPY . .` 而且沒有 `.dockerignore`，正式映像裡帶著整個 `tests/`、`pytest.ini` 與本機 `__pycache__`；`requirements.txt` 也把 pytest、pytest-asyncio 當正式依賴裝進去。容器以 root 執行，但 api 與 worker 都不寫檔案系統（只讀程式、migration 與 seeds，資料都在 Supabase）。前端也沒有 `.dockerignore`，本機 build 時會把 `node_modules` 整包送進 build context，映像內又重新 `npm ci`。

- 新增 `backend/requirements-dev.txt`（`-r requirements.txt` 加 pytest、pytest-asyncio），`requirements.txt` 只留正式依賴；CI 改裝 dev 版，pip 快取鍵加上新檔。`constraints.txt` 沿用同一組版本，只改註解。
- 新增 `backend/.dockerignore`（排除測試、pytest 設定、快取）與 `frontend/.dockerignore`（排除 `node_modules`、`dist`、`.angular`）。
- Dockerfile 加 `PYTHONDONTWRITEBYTECODE`／`PYTHONUNBUFFERED`，建立 uid 10001 的 `app` 使用者並以它執行；compose 的 healthcheck 用 python 的 urllib，非 root 也能跑。
- `tests/test_dependency_constraints.py` 改為同時檢查兩個 requirements 檔，並守住「pytest 不在正式依賴」「`tests/` 被 dockerignore」「映像以 `USER app` 執行」。
- AGENTS.md、README 的本機安裝指令與 RUNBOOK「更新後端依賴」改成 `requirements-dev.txt`。

### 沒做的事

- 沒有改成 multi-stage build；`python:3.12-slim` 加純 wheel 依賴已經不需要編譯工具。
- 沒有設 `read_only: true` 或 tmpfs；先觀察非 root 版本在正式機跑一段時間。

### 驗證

- 以 Python 3.12 只裝 `requirements.txt` 的乾淨 venv、排除 `tests/` 的程式目錄，`main`、`worker`、`migrate`、`backfill` 都能匯入，且沒有載入 pytest。
- 依 `requirements-dev.txt` 的版本組合跑 backend 全部測試：1893 項通過；`scripts/check_docs.py` 通過。
- **未驗證**：非 root 映像在正式機實際啟動、套 migration 與 worker 長時間執行（沙箱沒有 Docker）；CI 的 Docker Build 只驗證映像建得起來。

## 階段六十八：前端 nginx 開 gzip、hash bundle 長期快取（PR #130，2026-12-11）

`nginx:alpine` 預設不開 gzip，前端容器把 JS、CSS 與 `/api/` 回來的 JSON 都原樣送出；含 hash 的 bundle 也只有 nginx 預設的 ETag／Last-Modified，瀏覽器回訪時仍會逐一重新驗證。

- `frontend/nginx.conf` 在 server 層開 gzip（level 5、1 KB 以上、`gzip_proxied any`），類型限 CSS、JS、JSON、manifest、SVG、純文字；刻意不含 `text/event-stream`，壓縮串流會讓 nginx 緩衝。
- 新增 `chunk|main|polyfills|styles-<8 碼 hash>.(js|css)` 的 location，回 `Cache-Control: public, max-age=31536000, immutable`，並照既有寫法重複兩個安全 header（location 層的 `add_header` 會蓋掉 server 層）。`index.html`、`env.js`、`ngsw.json` 與 service worker 仍是 `no-cache`，部署新版不會被舊快取卡住。
- 實測：首屏最大的 chunk 由 385 KB 降到 114 KB 傳輸量。

### 沒做的事

- 沒有開 brotli（官方 `nginx:alpine` 沒有該模組）；外層若是 Cloudflare 本來就會對瀏覽器壓縮，這次主要省的是 origin 到外層代理那一段與沒有外層代理的部署。
- 沒有幫 API 回應加快取 header；那些內容多半是個人資料。

### 驗證

- 本機 nginx 1.24 以改了 root 與 upstream 的同一份設定 `nginx -t` 通過，`curl` 確認：hash bundle 有 gzip 與一年快取、`index.html`／`env.js`／SPA fallback 仍是 `no-cache`、`/api/` JSON 有 gzip、安全 header 都還在。
- **未驗證**：正式 `nginx:alpine` 映像內實際執行（沙箱沒有 Docker），以及外層 Cloudflare 的行為。

## 階段六十九：「我的閱讀」依資料夾篩選（PR #131，2026-12-11）

PR #125 加了使用者資料夾，但「我的閱讀」只能依單一來源篩選，資料夾只在「我的訂閱」分組時用得到。這次補上閱讀流的資料夾篩選。

- 新 migration `20261211080000_stream_folder_filter.sql` 新增 `list_reading_publications_by_folder` 與 `mark_reading_stream_read_by_folder`，比原函式多 `p_folder_id`（某個資料夾）與 `p_unfiled`（未分類）。條件經過呼叫者自己的 `user_feeds`，帶別人的資料夾 id 只會得到空結果。只給 service_role 執行。
- `GET /me/stream` 多 `folder_id`／`unfiled`，`POST /me/reads/mark-all` 的 body 也是；兩者同時給回 422。只有帶資料夾條件時才呼叫新 RPC，其他請求的路徑完全不變。資料夾條件也進了 cursor scope，換資料夾後舊 cursor 會被拒絕；沒帶資料夾的 cursor scope 與之前相同，已發出的 cursor 照常可用。
- `GET /me/stream/unread-counts` 的每個來源多帶 `folder_id`，由後端另查一次 `user_feeds`（帶 `user_id` 條件，隔離測試守住）補上。
- 前端「我的閱讀」在有資料夾時多一個資料夾選單（每個資料夾與「未分類」顯示未讀數）；選了資料夾後來源選單只列該資料夾的來源，原本選的來源不在新資料夾裡就清掉；「全部已讀」改為「此資料夾全部已讀」並只送出該資料夾範圍。資料夾清單只在第一次載入與手動重新整理時讀，切換篩選不重抓；選中的資料夾在別處被刪掉時退回全部資料夾。

### 為什麼另開新函式而不是替原函式加參數

一開始直接替 `list_reading_publications`／`mark_reading_stream_read` 加參數（DROP 舊簽章再建新的），但 ledger 清空重跑時，較早的 migration 會用 `CREATE OR REPLACE` 把舊簽章建回來，變成兩個 overload，`20261009000300` 裡 `list_reading_stream` 的位置參數呼叫就會撞上「function is not unique」；未讀數 RPC 改回傳欄位則會在重跑時撞上「cannot change return type」。`test_publication_postgres` 與 `test_excerpt_postgres` 的重跑測試都抓到了，所以改成另取新名字、未讀數的資料夾改由後端補。新函式的查詢與原函式逐行對應，SQL fixture 比對兩者在不帶資料夾時結果一致。

### 沒做的事

- 「我的近期熱度」不支援資料夾：熱度會存 snapshot 與歷史（`capture_personal_heat`），加條件要一起改歷史格式，這次不碰；切到熱度時清掉資料夾條件。
- 沒有做「一篇文章同時在多個資料夾」，資料模型仍是每筆訂閱最多一個資料夾。

### 驗證

- `tests/sql/test_stream_folder_filter.sql`（真 PostgreSQL）：資料夾與未分類篩選、別人的資料夾得到空結果、來源與資料夾條件同時成立、範圍已讀只動到該資料夾、不帶資料夾時與原函式結果一致；migration 連跑兩次、每支函式只有一個 overload、anon／authenticated 不能執行。
- backend 全部測試：1905 項通過（含本機 PostgreSQL 16 的整合測試）；前端 `ng test` 59 檔 646 項通過、`ng build` 通過，首屏大小不變；`scripts/check_docs.py` 通過。
- **未驗證**：瀏覽器內實際操作與正式 Supabase（PostgreSQL 15）上的 migration（沙箱沒有瀏覽器，也沒有對正式庫寫入）。

## 階段七十：「我的訂閱」標出內容重複的訂閱（PR #132，2026-12-11）

收錄前的鏡像檢查只擋「新來源幾乎就是既有來源」，分類 feed 與主 feed 這種一方包含另一方的情況刻意放行（兩者都是合法來源）。同一個人兩個都訂閱時，閱讀流裡就會看到同一篇兩次，TODO 的「重複來源的管理畫面」一直沒做。

- 新 migration `20261211090000_duplicate_subscriptions.sql` 新增 service-only 的 `list_duplicate_subscriptions(p_user_id)`：只看呼叫者自己訂閱的 normal 來源，各取最新 100 篇的 canonical URL（排序與閱讀流相同，走 `articles_timeline_idx`），兩兩算共用篇數，至少 5 篇且占較小一方 80% 才列出，每組只出現一次，最多 200 組。不回傳任何文章內容。
- `GET /me/duplicate-feeds` 呼叫這支 RPC（帶 `p_user_id`，隔離測試守住），依共用篇數是否也占較大一方 80% 分成 `mirror`（幾乎相同）與 `subset`（一方的文章大多也在另一方）。
- 前端「我的訂閱」頁首顯示「有 N 組訂閱內容重複」，可切換只看這些來源（與「需要留意的來源」互斥）；卡片標「內容重複」並寫出和哪個來源重複、共用幾篇，名稱用使用者的自訂名稱。取消訂閱其中一方時，另一方的標示與篩選會直接消失，不必重新讀取。這個檢查只是提示，失敗時不跳錯誤。

### 沒做的事

- 不做自動合併或「一鍵保留一個」：哪個該留（主 feed 還是分類 feed）取決於使用者，取消訂閱已經是一個按鈕。
- 不改收錄端的鏡像判斷，也不在目錄層級合併來源；這次只處理同一個人的訂閱。
- 閱讀流本身不去重：兩個來源各自的文章仍是兩筆，避免已讀狀態與來源篩選出現「這篇算哪個來源」的歧義。

### 驗證

- `tests/sql/test_duplicate_subscriptions.sql`（真 PostgreSQL）：鏡像、子集、共用太少、無關來源與非 normal 來源的判斷，URL fragment 不會拆開同一篇，配對只出現一次，別人的訂閱不會混進來；migration 連跑兩次，anon／authenticated 不能執行。
- backend `test_me`／`test_me_isolation` 新增分類與隔離測試；前端 `my-feeds.spec.ts` 新增 6 項（計數與篩選、子集方向與自訂名稱、取消訂閱後消失、與需要留意篩選互斥、失敗不跳錯、切換帳號丟掉舊回應）。
- **未驗證**：瀏覽器內實際操作，以及正式 Supabase（PostgreSQL 15）上的 migration 與大量訂閱時的查詢時間（沙箱沒有瀏覽器，也沒有對正式庫寫入）。
