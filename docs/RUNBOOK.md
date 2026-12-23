# 部署與回滾 Runbook

給要實際操作 `docker-compose.yml` 這份部署的人看的操作手冊，記錄「照什麼順序做」。
背景與技術細節（RLS 決策、schema 設計理由）在 `docs/FEATURES.md` 第 5 節與
`docs/SECURITY.md`；這份文件只管操作順序。

## 前提

- 正式環境：https://driftread.lazyrhythm.com（2026-12-23 以 2026-12 版部署，16 支 migration 已套用）。
- 三個服務（`api`、`worker`、`frontend`）都是同一組 image 建構出來的兩個 repo
  （`driftread-api`、`driftread-frontend`），由 `.github/workflows/{backend,frontend}.yml`
  推到 GHCR。
- **每個 image 都同時打上 `:latest` 與 `:sha-<commit sha>` 兩個 tag**（見下方「回滾」）。
- `api` 在 `main.py` 的 lifespan 裡開機時自動跑 `migrate.py::run_migrations()` 與
  `backfill.py::run_backfills()`，兩者都用同一把 PostgreSQL advisory lock
  （`migrate.py::acquire_migration_lock`）序列化，並各自把「跑過了嗎」記在
  `driftread._migrations`——多個 `api` replica 同時開機、或 `worker`／`api` 前後開機，
  不會重複套用或互相競跑。migration／backfill 因此**不需要**手動照順序一個個跑，
  `docker compose up -d` 開 `api` 就會自動處理，`worker` 的 `depends_on: api: condition:
  service_healthy` 保證它一定晚於 migration 完成才啟動。
- `frontend` 的 Supabase 設定（`SUPABASE_URL` / `SUPABASE_ANON_KEY`）是容器啟動時由
  `frontend/docker-entrypoint.d` 寫進 `env.js`，不是 build time 編進 JS bundle——換帳號、
  換 project 只需要改 `.env` 再 `docker compose up -d frontend`，不必重新 build image。
  `SUPABASE_ANON_KEY` 若是 `sb_secret_` 開頭或 role 為 `service_role` 的 JWT，`frontend` 容器會
  拒絕啟動（`docker compose logs frontend` 會看到 `refusing to publish`），請改填 anon／publishable key。

## 一般部署（沒有動 DB schema／RLS／Supabase Dashboard 設定）

1. `git pull`（或改 `docker-compose.yml` 指到想要的 tag，見下方「回滾」）。
2. `docker compose pull`
3. `docker compose up -d`
   - `api` 開機時自動跑新 migration（若有）與健康檢查；`worker`／`frontend` 都
     `depends_on: api: condition: service_healthy`，會自動等 `api` 準備好才起。
4. `docker compose logs -f api` 確認 `Applying migration: ...` / `Applied: ...`
   （若這次沒有新 migration 則不會出現）且沒有例外往外拋、健康檢查轉綠。

5. `python3 scripts/smoke_check.py https://driftread.lazyrhythm.com`（正式環境；其他部署換成自己的網址）：對首頁、`env.js`、`/api/health`、信息源目錄、猜你喜歡、`robots.txt` 與一個不存在的私人 RSS 網址各發一個 GET（`robots.txt` 回成首頁表示前端映像還是舊的；私人 RSS 回成首頁表示 nginx 沒把它轉到 API，回 FastAPI 預設的 `Not Found` 表示後端映像還是舊的），任何一項失敗就以非零結束；只讀公開頁面與端點、不需要金鑰、不印出回應內容，只用 Python 標準函式庫，主機上不必另外安裝。`env.js` 帶有伺服器金鑰時會直接標出

日常沒有 schema 變動時，這五步就是全部流程。

## 會動到 Supabase Dashboard 設定的部署（schema exposure／grant／RLS）

`backend/migrations/*.sql` 涵蓋得到的部分（建表、RLS policy、function 權限）都會在
`api` 開機時自動套用。**Supabase Dashboard 的 Data API「Exposed Schemas」清單不是**——
沒有程式碼路徑能改這項設定，純粹是 Dashboard 手動步驟（Settings → API → Exposed schemas）。

目前的狀態：`driftread` schema 的 RLS policy／grant 已經由 migration 010 / 011 就緒
（見 `docs/FEATURES.md` 第 5 節），但「Exposed Schemas 是否已加入 `driftread`」是
`TODO.md` Phase 0 仍列為待確認的一項——這件事沒辦法從程式碼驗證，只能到 Dashboard 親自看。
**在把這份 compose 部署指到一個新的 Supabase project 之前，先確認這項設定**，否則
`backend/database.py::get_client()` 的 scoped client（固定 `schema="driftread"`）對
PostgREST 的每一次查詢都會是空的 exposed-schema 錯誤，而不是慢慢才發現的資料缺失。

正確順序（新增一個會擴大 exposed schema 或改變 grant 的 migration 時）：

1. **先**確認／調整 Supabase Dashboard 的 Exposed Schemas 與必要的 `anon`／`authenticated`
   grant——這步永遠手動、永遠先做，因為新 migration 套用後如果 API 還沒被允許看到
   新的 schema／表，任何依賴它的請求都會直接壞掉，而不是優雅降級。
2. **再** deploy 帶著新 migration 的 `api` image（走上面「一般部署」四步）。
3. 部署後跑一次 Supabase Dashboard 的 Advisors 頁（Database → Advisors）與一次
   「新舊 backend 部署順序」的手動走查——`TODO.md` Phase 0 最後一項——確認沒有非預期的
   公開存取或缺 grant。

**相容性 view 的收尾**：migration 010 把 `_migrations` 從 `public` 搬進 `driftread` schema
時，保留了一個 `public._migrations` 的 `security_invoker` view 當作相容橋樑，避免舊版
（改用 `driftread` schema 之前的）backend 重啟時把它當空 table 誤建一份新的 ledger。
**這個 view 目前仍然保留著**（`TODO.md` Phase 0 明確記著這項尚未執行）。要移除它，前提是
「所有仍在跑的 backend 版本都已經是讀 `driftread._migrations` 的版本」——確認方式是看
`docker compose ps` / 部署紀錄，確定沒有任何舊版 image 還在跑，才手動下
`DROP VIEW public._migrations;`。順序反了（view 移除在舊版本淘汰之前）會讓還沒升級完的
舊版 backend 在下次重啟時把 ledger 誤判成空的，重新跑一次它以為沒跑過的舊 migration。

## 每日容量歷史

#64 新增 `20261013115249_article_storage_history.sql`，由 API 啟動時的 runner 套用；沒有新 exposed schema、Dashboard 設定或環境變數。先備份並停舊 worker，更新 API 並確認 ledger／healthy，再啟動同版 worker／frontend。

確認管理首頁「容量成長趨勢」收到第一筆每日紀錄、`storage` 工作與 heartbeat 正常；worker 隨常駐的來源評審設定監看執行容量採樣，refresh／discovery／retention 全關也不退出；完全停用 worker 的操作見 [README 部署步驟](../README.md#步驟)。`GET /api/admin/retention/history?days=30` 必須由管理 session 或既有機器 API Key 授權，不登入不能讀。觀察至少 24 小時、兩筆不同日採樣後再驗證成長率；同日重啟不得覆寫採樣，不應手動清 ledger 或補造歷史。部署驗收仍由 #83 追蹤。正文縮減自 #117 起在 Compose 預設開啟，首次啟用與回滾見 [Compose 預設開啟正文縮減](#compose-預設開啟正文縮減117)。

## 每表容量與來源入庫觀測（#114）

`20261022020000_storage_observability.sql` 只新增欄位、唯讀 RPC 與兩個索引，由 API 啟動時的 runner 套用；沒有 Dashboard 設定或環境變數。照一般順序先更新 API、確認 ledger 後再更新 worker：新版 worker 的 heartbeat 會寫入新欄位 `config`，若 worker 先於 migration 啟動，heartbeat 寫入失敗只記 log、不停止抓取，但後台會顯示心跳過期，套用 migration 後即恢復。

`article_revisions(recorded_at)` 以一般 `CREATE INDEX` 建立，建立期間會短暫擋住該表寫入（也就是文章更新），表越大越久；在離峰時段部署。新索引約占「版本列數 × 數十 bytes」，可在後台「每表容量與 MVCC」確認。部署後確認：

1. 管理首頁「排程器狀態」顯示「正文縮減排程（worker 實際設定）」；顯示「狀態未知」代表 worker 尚未更新或沒有心跳，不代表已停用。
2. 「每表容量與 MVCC」即時表有資料；下一次每小時採樣後當天的表快照補上，隔一個 UTC 日才有第一個區間增量。
3. 「來源入庫量與版本更新」列出最近 24 小時（可切換 7 天）的來源；超過門檻只是提示，處置（限額、節流、封存、retention）需另行決定。

## Compose 預設開啟正文縮減（#117）

沒有 migration、Dashboard 設定或新環境變數；只改 `docker-compose.yml` 的預設值（`api` 與 `worker` 都是 `${ARTICLE_RETENTION_ENABLED:-true}`）。`.env` 沒有這個變數的部署，更新 compose 檔並重建 worker 後就會開始排程縮減。2026-10-22 查詢時，正式資料庫的 ledger 停在 `20261020132503_cleanup_cascade_indexes.sql`：PR #115、#116 的 migration 尚未套用，同一次部署會一起套用，`article_revisions(recorded_at)` 索引注意事項見上一節。

**部署前**

1. 決定是否要縮減。不要的話先在 `.env` 寫 `ARTICLE_RETENTION_ENABLED=false`，再更新 compose 檔。
2. 確認資料庫備份可還原；縮減後的正文只能從備份或原站取回。
3. 預覽：`POST /api/admin/retention/run?retention_days=30&limit=200`（不帶 `dry_run` 就是預覽），記下 `eligible` 與 `content_bytes`。2026-10-22 正式環境符合條件的只有 74 篇。
4. 記下基準：管理首頁「容量成長趨勢」「每表容量與 MVCC」、`articles` 的 heap／TOAST／index。

**部署**：照一般順序 `docker compose up -d api`，確認 healthy 與 ledger 後 `docker compose up -d worker frontend`。用 `docker compose config | grep ARTICLE_RETENTION_ENABLED` 確認 `api` 與 `worker` 的值一致。

**部署後**

1. 管理首頁「排程器狀態」的「正文縮減排程（worker 實際設定）」應顯示已啟用、14 天、1000 篇、60 分鐘（`20261210000300` 起的預設）；`retention` 最近一次 run 的 summary 有 `eligible`／`compacted`／`content_bytes`，失敗時 `error` 只記例外類別。佇列裡還沒有 retention 工作時，worker 啟動後就排入並執行第一批；之後由 durable 佇列每 60 分鐘一次，重啟 worker 不會多跑。
2. 24–72 小時內每天比對：每來源新增篇數（24 小時／7 天）、版本更新數、`articles` 的 heap／TOAST／index 與資料庫總量。縮減只把空間標成可重用，總量不會下降，只會讓 TOAST 成長放慢。**不要把 `VACUUM FULL` 排成每日例行工作**；需要時照下方「資料庫接近 Supabase 容量上限」手動在離峰執行。
3. 舊站時期每天需要縮減約 2,100 篇而預設只有 200 篇（[當時估算](CRAWLER_OPERATIONS.md#compose-預設開啟與容量模型117)）；目前預設每天最多 24,000 篇，並有儲存護欄，見 [容量上限](CRAWLER_OPERATIONS.md#容量上限)。

**回滾**：在 `.env` 設 `ARTICLE_RETENTION_ENABLED=false` 後 `docker compose up -d worker`（只重建 worker 即可停止排程，`api` 一併重建讓兩邊一致）。已縮減的正文不會因回滾還原，需要時從備份取回。

## 每來源文章上限

`20261022120000_article_cap.sql` 新增 `feeds.article_cap`、`feeds.article_cap_evicted_through`、`enforce_article_cap` RPC、`article_cap` 工作種類，並改寫入庫守門 trigger；由 API 啟動時套用。沒有 Dashboard 設定或環境變數。全域設定 `article.cap` 在資料庫沒有這一列時**預設啟用、每來源 1000 篇**，新版 worker 一啟動就會排入並執行第一批（佇列的下一輪從那時起算每 60 分鐘）。規則見 [CRAWLER_OPERATIONS](CRAWLER_OPERATIONS.md#每來源文章上限)。

**部署前**

1. 確認資料庫備份可還原；被刪除的文章、版本、來源證據與已讀紀錄只能從備份取回。
2. 預覽（唯讀，可在部署前對正式資料庫執行；未計入「保留待抽取」，是上限估計）：

   ```sql
   WITH ranked AS (
     SELECT a.feed_id, row_number() OVER (PARTITION BY a.feed_id ORDER BY a.timeline_at DESC, a.id DESC) AS rn
     FROM driftread.articles a
     WHERE a.staged_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM driftread.user_bookmarks b WHERE b.article_id = a.id)
       AND NOT EXISTS (SELECT 1 FROM driftread.fact_articles f WHERE f.article_id = a.id))
   SELECT count(DISTINCT feed_id) AS feeds, count(*) AS articles FROM ranked WHERE rn > 1000;
   ```

   2026-10-22 的結果約為 8 個來源、8,680 篇。
3. 記下基準：管理首頁「容量成長趨勢」「每表容量與 MVCC」與 `articles` 的 heap／TOAST／index。

**部署**：不要直接 `docker compose pull && docker compose up -d`，那會讓新 worker 立刻開始刪除。依序：

1. `docker compose up -d api`，確認 healthy 與 ledger 有 `20261022120000_article_cap.sql`。舊版 worker 不認得 `article_cap`，不會刪任何東西。
2. 若想先停用或改上限，這時用 API 設定（舊版前端沒有這張卡片）：`PUT /api/admin/settings/article.cap`，body `{"value":{"enabled":false,"max_per_feed":1000},"expected_version":0}`。想用後台卡片的話，先 `docker compose up -d frontend`，在「儲存與容量 → 每來源文章上限」儲存。
3. `docker compose up -d worker frontend`。

**部署後**

1. 後台卡片按「預覽下一批」，或 `POST /api/admin/retention/article-cap/run`（不帶 `dry_run` 就是預覽）。
2. 後台「各排程最近一次執行」只顯示 `article_cap` 的狀態與時間；刪除數在 `GET /api/admin/operations` 的 `latest_runs.article_cap.summary.deleted`，或按卡片的「預覽下一批」看剩下多少。每批最多 500 篇，約 18 小時清完既有超量。`skipped_feeds` 偶爾大於 0 是正在入庫的來源被略過，下一輪會處理。
3. 刪除不會讓資料庫檔案變小；比對 24–72 小時的容量成長應趨緩。仍需回收空間時照下一節手動 `VACUUM FULL`，不要排成例行工作。

**回滾**：在後台關閉開關（或 `PUT` `enabled:false`）即可停止排程，不需重建容器。已刪除的文章不會還原。水位線會繼續擋下比它更舊、尚未入庫的項目；若要讓某來源能重新收回舊文章，執行 `UPDATE driftread.feeds SET article_cap_evicted_through = NULL WHERE id = '<feed id>';`。應用程式回滾到舊版時，migration 是純加法，舊程式碼忽略新欄位；守門 trigger 仍在資料庫中生效。

## 文章到期刪除（TTL，#120）

`20261030010000_article_ttl.sql` 由 API 的 migration runner 套用，新增 `article_ttl` 工作種類、service-only RPC 與私有 `article_ttl_reingest_guard`，更新文章入庫守門。沒有 Dashboard／環境變數變更；**缺少 `article.ttl` 設定時預設停用、14 天，不會因升級自行刪除**。完整日期與保護規則見 [文章到期刪除](CRAWLER_OPERATIONS.md#文章到期刪除ttl120)。

**部署與第一次啟用**

1. 確認備份可還原並記錄基準：存活文章數、到期量、每表 heap／TOAST／index、estimated dead tuples、last_autovacuum 與 DB 總量。完整文章、版本、來源證據與已讀紀錄的刪除無法自行還原。
2. 停止舊 worker，先更新 API，確認 healthy 與 ledger 有上述 migration，再更新 frontend。新版後台應顯示 TTL 停用；如果已有設定列，以 `GET /api/admin/settings` 回傳值與版本為準，migration 不覆寫管理員設定。
3. 在「儲存與容量 → 文章到期刪除」填保存天數、按預覽，或呼叫 `POST /api/admin/retention/article-ttl/run?days=14&limit=500`。不帶 `dry_run` 就是唯讀預覽；先核對 `expired`／`protected`、本批 `eligible` 及 `reads_affected`。**訂閱與已讀不保護文章**，收藏／稍後讀、人工引用及後台暫存才保護。今天才收到的舊日期文章也可能已到期。
4. 更新並啟動 worker，仍維持 TTL 關閉。確定保存政策後在後台開啟、確認並儲存；或 `PUT /api/admin/settings/article.ttl`，body 為 `{"value":{"enabled":true,"days":14},"expected_version":<目前版本>}`。不存在設定列的版本為 0。第一個 queued 批次到期時即可執行，之後每小時一批、每批最多 500 篇；不要假定儲存後還有一小時緩衝。
5. 若要排程外執行，後台先預覽再確認「確認並刪除這一批」，或明確呼叫 `POST /api/admin/retention/article-ttl/run?days=14&limit=500&dry_run=false`。手動執行不受排程開關限制，但仍有相同保護與批次限制。預覽不凍結候選，執行時會重查並行收藏等條件。

**部署後觀測與配額逼近**

- `GET /api/admin/operations` 的 `latest_runs.article_ttl` 應有狀態與 summary；後台也列出最近一輪。失敗沿用 queue 的有界重試，只有錯誤類別，不回傳原始連線錯誤。`skipped_feeds` 表示來源正忙，後續批次再處理。
- `article_ttl_24h.deleted` 是最近 24 小時成功排程的刪除總數；`average_delay_seconds` 是文章超過期限到被刪除的平均延遲，沒有刪除時為 null，不包含手動執行。吞吐上限約 12,000 篇／天，需與實際到期量比對；若 backlog 持續上升，先確認 worker、開關、失敗／鎖競爭與受保護比例，必要時以有界手動批次追趕，不直接放大交易或新增 FULL 排程。
- 連續 7–14 天觀察存活資料、dead tuples、每表容量／Autovacuum 次數、I/O 與入庫延遲。一般 VACUUM 回收的是表內可重用空間，`pg_database_size()` 沒立刻下降不代表失敗；接近配額時先暫停不必要寫入並評估活資料窗口與方案容量。per-table Autovacuum 調參與前後對照步驟見 [Autovacuum 調參與資料庫維護](#autovacuum-調參與資料庫維護120)。

**停用與回滾**：在後台儲存關閉，或以上述版本化 API 寫 `enabled:false`，worker 不再開始新批次；已送入資料庫的那一批仍可能完成。其他排程不受影響，已刪資料只能從備份還原。停用後 TTL 不再拒絕舊日期的新項目，也忽略無日期 URL hash 快取；cap 水位線及人工刪文 tombstone 仍各自生效。重新啟用 TTL 會繼續使用私有快取，延長保存天數也不清除它。

若明確要讓某來源的無日期項目重新入庫，先停用 TTL，再以維運連線重設該來源快取；不需要清掉整張表：

```sql
DELETE FROM driftread.article_ttl_reingest_guard WHERE feed_id = '<feed id>'::uuid;
```

此操作不還原已刪文章，也不清除 `feeds.article_cap_evicted_through` 或人工刪文標記。每來源快取只保存最近 1000 個無日期／未來日期 URL hash；超過此數量且持續重送的特殊來源，擠出的舊項目仍可能被重新收回。若應用程式回滾到沒有 TTL 的版本，**先關閉持久化 `article.ttl`**，再停止新 worker／回退程式；資料庫 guard 仍存在，單回退 image 不會取消已儲存的入庫期限。

## Autovacuum 調參與資料庫維護（#120）

`20261210070000_db_maintenance.sql` 由 API 的 migration runner 套用：對 `articles`、`article_revisions` 設定 Autovacuum reloptions（必須在 `20261210000300_lean_pipeline.sql` 之後套用，檔名排序已保證），擴充 `table_storage_stats()`，新增 `database_capacity()`、`reloption_or_setting()` 與私有 `db_maintenance_runs`。`ALTER TABLE ... SET (...)` 只取 SHARE UPDATE EXCLUSIVE 鎖，不重寫表、不擋讀寫。沒有 Dashboard 設定；新增環境變數 `DATABASE_QUOTA_MB`（api + worker，預設 500）與 `DB_VACUUM_FULL_ENABLED`（只給 api，預設 false）。設計見 [Autovacuum 調參與資料庫維護](CRAWLER_OPERATIONS.md#autovacuum-調參與資料庫維護120)。

**部署順序**

1. 記錄基準（下方 SQL），確認備份可還原。
2. 停止舊 worker，更新 API，確認 healthy 與 ledger 有這支 migration；再更新 worker 與 frontend。worker 先於 migration 啟動時，`database_capacity()` 不存在，容量探測失敗視為沒有壓力，只是不追趕。
3. 後台「儲存與容量 → 資料庫容量與維護」應顯示容量等級、兩張表「已調整 Autovacuum」與觸發門檻。`DATABASE_QUOTA_MB` 要同時進 api 與 worker 容器（compose 兩個區塊都有）；方案配額不是 500 MB 時兩邊一起改。
4. 要量測可重用空間時，先在 Supabase Dashboard → Database → Extensions 啟用 `pgstattuple`（migration 不自動安裝擴充），再按「量測可重用空間」。若回報沒有權限，代表 `DATABASE_URL` 的角色不能執行 `pgstattuple_approx`，FULL 會一直維持不可執行，這是預期的安全結果。

**7–14 天前後對照**：部署前記錄一次、之後每天同時段記錄一次，存成表格比較。不要只比 `pg_database_size()`：

```sql
SELECT now(), pg_database_size(current_database()) AS db_bytes;
SELECT c.relname, pg_total_relation_size(c.oid) total, pg_relation_size(c.oid) heap,
       pg_indexes_size(c.oid) idx, c.reltuples::bigint, s.n_live_tup, s.n_dead_tup,
       s.autovacuum_count, s.last_autovacuum, s.n_tup_ins, s.n_tup_upd, s.n_tup_del
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
LEFT JOIN pg_stat_user_tables s ON s.relid=c.oid
WHERE n.nspname='driftread' AND c.relname IN ('articles','article_revisions');
-- 啟用 pgstattuple 後：表內可重用空間（heap；TOAST 另以 reltoastrelid 量測）
SELECT * FROM extensions.pgstattuple_approx('driftread.articles'::regclass);
```

- **存活資料**：`n_live_tup` 與 `total − 可重用空間`；應隨 TTL／cap 趨穩。
- **可重用空間**：`approx_free_space + dead_tuple_len`；一般 VACUUM 後 dead 轉為 free，之後的寫入重用它，檔案不一定縮小。
- **真正歸還磁碟的 bytes**：只有 FULL／repack 或表尾整頁被截斷時才會出現，看 `db_maintenance_runs` 的前後大小。
- **頻率與延遲**：`autovacuum_count` 每日增量、`last_autovacuum`，以及入庫延遲（後台「排程器狀態」各輪耗時）與 Supabase Dashboard 的 Disk IO。若 Autovacuum 每小時多次、I/O 吃緊，把對應表的 `autovacuum_vacuum_threshold` 調高（新 migration），不要改全資料庫預設。

**容量告警時**：後台出現 80%／90% 提示時，已啟用的 TTL／cap 會在每輪多跑最多 3 批。先確認存活資料是否還在成長（TTL 是否已開、受保護比例、高入庫來源），必要時手動 `VACUUM (ANALYZE)` 讓空間盡快可重用；仍不足才評估下一節。

### 有條件 VACUUM FULL（#120 P2）

預設不可用，也沒有排程。只有在 7–14 天的觀察證明「Autovacuum／一般 VACUUM + TTL 控制新增量 + 表內重用」仍不足以避開容量告警時才開啟：

1. 確認備份、選低流量時段。FULL 期間該表的 API 讀寫全部等待（2026-10-13 對 472 MB 的 `articles` 約一分多鐘）。
2. 在 api 設 `DB_VACUUM_FULL_ENABLED=true` 並重啟 api（worker 不需要）。
3. 後台按「量測可重用空間」，確認目標表顯示可回收量且沒有原因碼，再按「VACUUM FULL」並確認。伺服器會重新量測；回收量不足 16 MiB 或 20%、配額餘裕不足以容納（表大小 − 可回收量）× 1.2、24 小時內做過，都會拒絕並留下 `skipped` 紀錄。
4. 等鎖超過 3 秒（有長交易或其他鎖）會以 `55P03` 失敗、10 分鐘未完成以 `57014` 中止，都不自動重試；先查 `pg_stat_activity` 再決定是否重來。客戶端斷線時伺服器會在 5 秒內取消語句，仍以 `pg_stat_progress_cluster` 確認。
5. 完成後把 `DB_VACUUM_FULL_ENABLED` 改回 false。

**pg_repack 評估**：Supabase 支援 `pg_repack`（正式環境可用 1.5.2，未安裝），鎖住時間比 FULL 短，但需要獨立 CLI、主鍵或唯一 NOT NULL 索引，以及約目標表加索引兩倍的額外空間。容量接近 500 MB 時同樣不能假定安全，本版不整合；需要時照 [Supabase 文件](https://supabase.com/docs/guides/database/extensions/pg_repack) 由人工離峰執行。若長期仍需經常實體縮檔，應另案評估依日期分區 + DROP 過期 partition，牽涉 article_id、FK、唯一約束與收藏保護，不在此版重構。

**回滾**：reloptions 可用新 migration 執行 `ALTER TABLE driftread.articles RESET (autovacuum_vacuum_scale_factor, autovacuum_vacuum_threshold, autovacuum_vacuum_insert_scale_factor, autovacuum_analyze_scale_factor);`（另兩張表同理）。回退 image 不影響 reloptions、`database_capacity()` 與 `db_maintenance_runs`，舊版程式碼不讀它們；舊版 `table_storage_stats()` 的呼叫者會忽略新增欄位。

## 收錄前來源身分檢查

`20261015040607_source_mirror_gate.sql` 新增 `feeds.admitted_at`（已抓取過的既有來源回填為已收錄）與 service-only RPC `find_mirror_sources`，由 API 啟動時的 runner 套用；沒有 Dashboard 設定或環境變數。照一般順序先更新 API、確認 ledger 後再更新 worker。worker 先於 migration 啟動時，讀到的來源沒有 `admitted_at` 欄位，排程維持原本行為、不做檢查，也不會寫入不存在的欄位。行為見 [SOURCE_MODEL.md](SOURCE_MODEL.md#收錄前的來源身分檢查)。

## 資料庫接近 Supabase 容量上限

Free plan 的資料庫上限是 500 MB，超額可能進入唯讀。先區分存活資料增加與 MVCC 舊版本；`DELETE` 和正文縮減後，一般 VACUUM／Autovacuum 主要把空間回收為表內可重用，不保證檔案立即變小。先觀察容量、dead tuples、VACUUM 頻率及實際寫入延遲；TTL／cap 控制存活窗口，不等於物理縮檔。

1. 用 `pg_total_relation_size` 找出最大的表，並逐來源加總 `pg_column_size(articles.*)`；先處理重複或非文章來源（別名 feed、留言 feed、套件發版通知等）。
2. 刪除前確認該來源沒有訂閱、已讀與收藏。保留 feed 列並設 `archived_at`，只刪文章：feed 列是之後同 URL 再匯入的墓碑；刪除 feed 會讓 `discovery_candidates.feed_id` 變成 NULL。文章刪除會 cascade 清掉 revisions、已讀與收藏。
3. 大量清理後優先讓 Autovacuum 處理（兩張高 churn 表已調低門檻）；必要時在後台「資料庫容量與維護」執行一般 `VACUUM (ANALYZE)`，它走交易外的獨立連線，不能放進 PL/pgSQL／PostgREST RPC 交易。要再調參數時只改 Driftread 的個別表，不改其他 schema 或全資料庫預設。
4. 已進入唯讀模式時，Supabase 會設定 `default_transaction_read_only`；清理用的連線先執行 `SET SESSION CHARACTERISTICS AS TRANSACTION READ WRITE`。

只有確認可回收 bloat 顯著、一般回收與存活資料治理仍不足、且有備份、額外磁碟空間與離峰維護窗口時，才人工評估 `VACUUM (FULL, ANALYZE)`。它會重寫表並持有 `ACCESS EXCLUSIVE` 鎖；2026-10-13 對 472 MB 的 `articles` 約一分多鐘，期間該表 API 讀寫等待。不要以接近固定容量數字為唯一觸發，也不新增每日／每週排程。`pg_repack` 同樣需要額外空間、權限與獨立工具，接近配額時不能假定安全。客戶端逾時不代表伺服器維護已停止，須以 `pg_stat_activity`／`pg_stat_progress_cluster` 確認。

歷史紀錄：2026-10-13 DB 551 MB，刪除 18,435 篇後 FULL 降至 195 MB；2026-10-29 的另一次 FULL 只回收 0.09 MiB（#120）。前者不是固定重整必然有收益的證據。後台的量測、人工 VACUUM 與有條件 FULL 見 [Autovacuum 調參與資料庫維護](#autovacuum-調參與資料庫維護120)。

## issue #63 非 AI 功能升級

本批新增佇列、來源／正文政策、文章版本、人工事件、個人熱度與消費出口；不新增環境變數或 exposed schema。完整模型分別見 [BACKGROUND_JOBS.md](BACKGROUND_JOBS.md)、[PUBLICATION.md](PUBLICATION.md) 與 [CONSUMPTION_SURFACES.md](CONSUMPTION_SURFACES.md)。

本批最後一支 `20261009000700_incremental_sync.sql` 在所有 DDL／grants 之後送出 `NOTIFY pgrst, 'reload schema'`；通知在 migration 交易成功提交後才送達，讓 PostgREST 更新 publication／事件／熱度／sync 物件快取，不依賴額外的 DDL event trigger。部署驗收仍須實際呼叫新增 RPC／API，不能只以 `/api/health` 判定 Data API 已完成非同步 reload。

#82 的 `20261012000000_article_revision_retention.sql` 排在這批之後、同一次部署一起套用：它為 `article_revisions` 加上「每篇最多 10 版」的清理 trigger，結尾同樣送出 schema reload。正式環境若在套用 20261009 系列之後才套用它，migration 會一次刪掉既有的超量舊版本（只動版本歷史，不碰文章與使用者資料）。部署後 24 小時觀察 `article_revisions` 的列數，每篇應不超過 10 列。

1. 備份資料庫並保留 `driftread._migrations` ledger，記下目前三個 image SHA。
2. `docker compose stop worker`，等待正常停機；不要混跑舊記憶體排程 worker 與新佇列 worker。
3. 取得同一版本 api／worker 與 frontend image，先更新 `api`，等 migration／backfill 完成與 `/api/health` healthy。
4. 更新 `worker`、`frontend`；worker 的停止寬限為 30 秒，API 的 MCP session manager 與 watchdog 由同一 lifespan 啟停。
5. 在管理頁確認佇列、heartbeat、來源角色與健康。以兩個永久帳號走查訂閱、已讀、收藏、熱度、日報、RSS、MCP 與擴充 account switch；切換 `summary_only`／`private` 後確認搜尋與所有出口立即遵守政策。原始 articles 的匿名 Data API SELECT 現在應拒絕，前端經 backend 閱讀。
6. Dashboard Advisors 與正式環境的 publication／新增表 grants 仍需部署者實際確認。

本批 migration 已在隔離 PostgreSQL 17 驗證 baseline 升級及新增 migration 重跑。**不要清空歷史 ledger 作為升級方式**：完整清空後重播所有舊檔，會先遇到既有 006→010 public trigger dependency 問題；本批沒有修改已合併 migration，也不把新增檔可重跑宣稱為完整歷史 reset 已通過。正式 Supabase、Docker 與實際瀏覽器走查尚未驗證。

回滾應先停 worker，再依下節切回同版 image；新增資料不刪除。raw articles grants／正文與來源限制屬權限收緊，不應為恢復舊匿名 client 任意放寬。舊 RPC 保持原 return contract 並轉接 publication，回滾後仍需確認舊讀取端相容；離線擴充清除 cache 後才換回舊版。

## 後台 Telegram 兩步驟驗證

> 這一段是 2026-10 的舊做法，已由下方「後台改用帳號自己的兩步驟驗證」取代；保留給還在舊版的部署對照。

1. 在 Supabase `auth.users` 確認指定管理員為既有永久帳號且已有密碼，把其 UUID 填入部署 `.env` 的 `MANAGE_OWNER_USER_ID`。不以 Email／user_metadata 動態授權；空白時後台拒絕登入。
2. 確認 Vault 中既有 `telegram_bot_token` / `telegram_chat_id` 可由 `DATABASE_URL` 角色讀取，`telegram_chat_id` 為本人私人 chat（正整數）；確認 `pg_net` 已啟用、可對 Telegram 外連，`pgcrypto` 安裝於 `extensions`。本專案沿用 seamless_track 設定，不需要複製 Bot Token 到環境變數，不變更 reference schema。
3. 先部署 API，讓 `20261012020000_manage_telegram_auth.sql` 自動建表、撤銷 Data API 存取。再部署同版 frontend；worker 不使用管理員 UUID。`DATABASE_URL` 現在同時用於每次後台驗證，不能僅在 migration 時提供。
4. 瀏覽 `/manage` → `/manage/login`，輸入管理員帳密後確認本人 Telegram 收到 OTP，再輸入完成；確認一般帳號不能發送 OTP、錯碼／過期碼不能进入後台、重送舊碼失效、登出後台後舊管理 token 不可用。
5. 確認 `/login` 沒有註冊入口、舊 `/admin` 前端入口不再提供後台。共用 Supabase Auth 全域註冊未關閉，其他應用不受影響。
6. `/api/admin/*` 仍供既有腳本／擴充以 `X-API-Key` 存取，這是獨立機器授權，不宣稱它也經 Telegram OTP。需要撤銷舊瀏覽器曾使用的 key 時，在 `.env` 旋轉 `ADMIN_API_KEY` 並同步更新整合設定。

本機 PostgreSQL 測試用假的 Vault／pg_net 送信端；正式 Telegram 收件、實際瀏覽器與 Docker image 部署須在上述步驟驗收。
回滾 frontend／API 至舊版將恢復舊 API Key 後台入口；新增表可保留，管理 session 到期不會授權舊後台。

## 來源收錄評審升級（#96）

此批不變更 Supabase Dashboard 的 exposed schema；新增 service-only 表、RPC 與候選版本欄位。部署仍由 #83 追蹤，先備份並停舊 worker，再升級 API 套 migration，healthy 後啟動同版 worker／frontend。

1. 套用 `20261013040000_source_review.sql`、`20261013040010_source_review_queue.sql`、`20261013040020_ai_receipts.sql`，保留原 migration ledger；最後 DDL 後 reload PostgREST schema。
2. API 設定獨立的 `SOURCE_REVIEW_MCP_KEY`（不能與 `ADMIN_API_KEY` 相同）；Jev 引擎需要 `JEV_API_KEY`，compose 只傳給 backend api／worker。前端不接收這兩個 key。
3. 預設 `source.review.enabled=false`，升級不會自動付費或新啟動爬取。來源採樣另受 `FEED_DISCOVERY_ENABLED` 約束；確認主開關與 robots 政策後才從 `/manage/source-review` 啟用評審。
4. 先在人工覆核模式驗證候選樣本、租約、結果與人工覆寫，再依實際評測結果開啟「跳過人工覆核」。既有待覆核任務仍需明確處理。
5. 用標準 MCP client 的專用 key 測試 request／claim／packet／submit；確認普通管理 key、個人 token 無法使用管理 MCP，原個人唯讀 MCP 仍正常。
6. 驗證 Jev receipt／用量、未知請求暫停與預算，確認 disabled 時不再發付費請求；正式模型回應、中文品質、代理連線及成本需實際部署另驗收。

回滾前先關閉 `source.review` 並停 worker；舊應用忽略新欄位，但不理解評審政策，可能重新使用原 referrer 自動入庫。因此回滾時保持 `FEED_DISCOVERY_AUTO_PROMOTE_MIN_REFERRERS=0` 或停用 discovery，不能把舊版視為仍有模型把關。新增資料保留，不移除人工覆寫與分析歷史。

## 來源管道診斷與恢復（#106）

文章計數後續修復新增 `20261017135504_atomic_feed_article_counts.sql`：先停舊 worker，由 API 開機套 migration，API healthy 後更新同版 worker；沒有前端或 Dashboard 設定變更。此 migration 不批次更新歷史計數，既有落差由刷新（含 304）或管理員明確執行 `reconcile_feed_article_count(uuid)` 修復。回滾應用保留 RPC；舊版 Python 仍可能寫回過時 COUNT，不能宣稱混跑時也有新版一致性保證。

先停止舊 worker，再由 API 開機套用 `20261016122206_source_diagnostics_recovery.sql`，healthy 後啟動同版 worker／frontend，最後刷新 ChatGPT MCP 工具說明。新欄位是 API／worker 必要依賴，不能先啟動新版 worker；不需要修改 Dashboard、環境變數或金鑰。migration 不批次重排、重抓或修復正式資料。

驗收先讀 `review_policy.queue` 及一般候選清單，以少量 stale／舊 Jev 缺金鑰候選重新申請，確認 `request_action`、目前政策與引擎、舊紀錄保留及未建立 paid retry key；相同有效任務回 reused。只對原失敗做無付款的外部引擎轉交，不能用此步驟測試正式付費重送。後台逐一重抓歷史原因不明來源並比對診斷／精確文章數／公開列表、詳情與瀏覽器，參見 [調查紀錄](ISSUE_106.md)。

回滾應用時保留新增欄位與 RPC。舊 worker 不寫 `last_fetch_result`，因此需將診斷視為歷史結果；新 SQL 的恢復與預設示範樣本門檻仍生效。不刪除評審或 receipt 歷史，也不解除既有封存／人工覆寫。

## 來源評審批次與待複審

先更新 API，開機套用 `20261016033310_review_candidate_listing.sql`（最新評審索引、唯讀列表 RPC、人工覆核版本檢查），healthy 後更新同版 frontend／worker。沒有新增環境變數、資料表或 Dashboard 設定；既有候選／評審歷史保留。舊版 API 的 resolve 呼叫仍可用，但只能處理最新待人工覆核的結果。

ChatGPT 刷新 MCP 工具列表後應有九個工具。先呼叫唯讀 `list_source_review_candidates`，確認不建立租約，再以少量任務驗收批次領取／提交、部分失敗與已過期租約重領。候選頁確認「待複審」跨頁總數、全選與批次覆核。明確重試仍可能產生費用，不以正式任務任意做失敗測試。

回滾應用時保留 migration；新增 RPC／索引不影響舊列表，較嚴格的覆核檢查繼續生效。回滾到沒有新工具的 API 後，重新刷新 ChatGPT 工具列表。

管理連線期限另需 `20261016050000_review_oauth_expiry.sql`：API 先套 nullable grant／refresh 期限 migration，再升級 frontend，既有授權保持原期限；MCP 連線頁可改未來日期或永久。有效永久授權仍可立即撤銷，access token 仍短效。回滾到不理解 null 期限的舊 API 前，先用新版後台將有效永久授權改回有限日期。若資料庫仍有永久授權的 null 歷史列，回滾時依原 OAuth 回滾流程撤銷授權並清空 SOURCE_REVIEW_OAUTH_BASE_URL，保持 OAuth 停用直到再次升級；僅撤銷但讓舊版繼續提供列表仍可能序列化失敗。不要為回滾放寬 OAuth 私有表權限。

批次／單筆明確重試另需 `20261016050100_review_retry_fencing.sql`，新 API 依選定評審 ID 原子驗證最新終態，舊前端缺少 `expected_review_ids` 的批次重試會回 422，需一同升級前端。

人工決策介面重新設計需先升級 API 套用 `20261016090000_review_human_judgment.sql`，再更新 frontend。新增 nullable `source_reviews.human_review` 與 service_role-only judgment RPC，保留原 AI result；待複審查詢包含尚未人工決定的 AI 拒收／暫緩結果。驗收 AI 建議拒收時「拒絕決策」的最終結果為收錄，以及混合批次逐筆採納；不要對正式候選隨意執行寫入測試。回滾應用保留新欄位與稽核記錄，舊 resolve API 仍有效。

近期收錄另需同版 API 套用 `20261016140000_recent_admissions.sql`，再更新 frontend／worker。新增 service-only `feed_admissions` 與有界唯讀清單 RPC，候選新增 feed 時同交易記錄方式；無新環境變數或 Dashboard 設定，不回填舊來源。驗收最新 10 筆與各收錄方式、無紀錄顯示，以及候選成功收錄後的區塊刷新。回滾應用保留表及 RPC，舊三參數入庫呼叫仍相容；勿以目前設定推測或改寫歷史方式。

## ChatGPT Web 來源評審 OAuth（#100）

1. 備份並停舊 worker，升級 API，開機套用 `20261014010000_source_review_oauth.sql`；保留 ledger，healthy 後啟動同版 worker／frontend。新表撤銷所有 Data API roles（含 service_role），沿用既有 privileged `DATABASE_URL`，不需要修改 Supabase Dashboard 的 OAuth server／Exposed Schemas。
   OAuth 啟用後，資料庫備份／還原必須包含私有 `driftread.review_oauth_registration_key`：匿名 DCR 的 client ID 由此持久金鑰驗證，不能在重啟或清理時重建。已同意 client 的 metadata 保留，過期 grant／token 清理不會要求刪除並重建 ChatGPT 連線。
2. `.env` 填 `SOURCE_REVIEW_OAUTH_BASE_URL=https://正式網域`，只填 HTTPS origin；重新建立 API 容器讓環境變數載入。此值只傳 API，worker 不用；空白停用 OAuth，原 `SOURCE_REVIEW_MCP_KEY` 保留。代理必須使用同版 nginx 的 `/.well-known/` API forwarding、no-referrer／禁止 frame headers，外層 TLS 與 public origin 一致。
3. 用未帶 token 的 MCP request 確認 401 `WWW-Authenticate` 指向 public origin 的 resource metadata；確認 `/.well-known/oauth-authorization-server` 與 `/.well-known/oauth-protected-resource/api/admin/mcp` 回傳 JSON，不能是 Angular HTML。metadata／工具 scopes 含 `source:review`、`offline_access`。
4. ChatGPT 自訂 MCP 填 `https://正式網域/api/admin/mcp/`，選 OAuth；Client ID／Client Secret 留白，採 DCR public client。以管理員帳號登入並輸入驗證器代碼 → 來源評審同意頁 → 回 ChatGPT 掃描九個工具。API key、普通 Supabase JWT 或「無驗證」都不能取代此流程。
5. 呼叫 `review_policy` 確認有效政策；如要採樣，還需 `FEED_DISCOVERY_ENABLED` 和 `source.review.enabled` 皆啟用，引擎 `external_agent`。人工覆核可依既有設定跳過，不因新增 OAuth 改變政策或批次放行舊結果。
6. 驗證 refresh、`/manage/mcp-connections` 撤銷與後台登出後舊 token 失效（包括管理 token 已過期／清除的登出），普通帳號不能授權；同意期間的 JWT 自動刷新仍能回跳，來源評審 token 無法改設定／人工覆寫／一般管理 REST。OAuth MCP 驗證每 IP 每分鐘 60 次、每 process 4 個並發，超額依 429 的 Retry-After 重試。驗收本人 ChatGPT 帳號、正式 Telegram 與 Supabase session，不以假的 JWT／隔離 PostgreSQL 測試冒稱已連上 Web。

回滾前撤銷已有 grants、清空 OAuth origin 並重建 API；回滾到只支援機器 key 的版本時，Web OAuth 無法使用。新增私有表保留，原個人唯讀 MCP 與管理機器 key 不變。程式、PR 合併與正式驗收分開由 #100／#83 記錄。

如果 discovery 已成功，但進入 `/api/review-oauth/authorize` 回 `invalid_request`／`Unsupported request parameters`，確認 API 已包含授權附加參數相容性修復：舊版固定白名單會拒絕客戶端額外參數，新版依 RFC 6749 忽略不識別的提示，繼續驗證既有安全欄位。可提供網址路徑與參數名稱協助診斷，勿記錄或貼出 state、授權碼、token 或完整授權 URL。

## 精簡管線（2026-12 重新開站）

新增 `20261210000100_scheduler_poll.sql`、`20261210000200_review_scheduling_cost.sql`、`20261210000300_lean_pipeline.sql`。前提是舊站資料已清空、重新開站；三支都只動 `driftread` schema，不碰同一 Supabase 專案的其他 schema。

**順序**：`docker compose stop worker api` → `docker compose pull` → `docker compose up -d api`（開機套 migration，等 healthy）→ `docker compose up -d worker frontend`。**不要混跑舊版**：舊 API 的 `/me/sync` 呼叫已刪除的 `personal_sync_snapshot(uuid,bigint,uuid[])` 會 500；舊 worker 仍能寫入，但不會用到新的計數、指紋與護欄。

**`20261210000300` 是破壞性 migration**：刪除 `sync_changes`、`sync_clock`、`article_discoveries` 與 5 個同步 trigger，並重建 `articles.search_vector`（generated column 改寫 + GIN 重建，期間持有 `articles` 的 ACCESS EXCLUSIVE 鎖）。空庫或小庫數秒內完成；若在有大量文章的資料庫上套用，要排離峰並預留時間。既有擴充／PWA 的 v1 同步游標會被視為 reset，下一次同步整批替換快取，不需要使用者操作。

**部署後**

1. `docker compose config | grep -E 'DRIFTREAD_STORAGE_LIMIT_MB|FEED_REFRESH_CONCURRENCY|ARTICLE_RETENTION_'` 確認 `api` 與 `worker` 一致（250／10／14 天／1000／60）。同專案其他 schema 的用量大時，把護欄調低到「500 MB − 其他 schema 用量 − 安全餘裕」。
2. worker log 不應出現 `Feed refresh paused`；出現時代表 `driftread` 的檔案大小已達護欄，排程抓取會一直暫停直到處理：先看後台每表容量，確認 cap／TTL／正文縮減已把存活資料降下來，再調高門檻或照「資料庫接近 Supabase 容量上限」離峰執行 `VACUUM (FULL, ANALYZE)`；只做清理不會讓檔案變小，也就不會自動恢復。
3. 後台「排程器狀態」的 refresh run 應在 tick 內處理多批來源；`last_fetch_result.items_unchanged=true` 的來源代表項目指紋相同而略過入庫。
4. 擴充或 PWA 按一次同步，確認回應帶新游標，第二次同步 `changed=false`。

**回滾**：舊版程式碼依賴被刪除的表與函式簽章，回滾應用程式碼前必須另寫 migration 重建它們；本版不提供 down migration。

## 使用者資料夾（PR #125）

`20261211010000_user_folders.sql` 由 API 的 migration runner 套用，只新增：`user_folders` 表、`user_feeds.folder_id`（可為 NULL）、複合外鍵 `user_feeds_folder_fkey` 與一個部分索引。加外鍵時對 `user_feeds` 短暫持有 SHARE ROW EXCLUSIVE 鎖並驗證既有列；套用當下所有 `folder_id` 都是 NULL，驗證不需要掃描比對。`ON DELETE SET NULL (folder_id)` 需要 PostgreSQL 15 以上，套用前在 Supabase SQL Editor 用 `SHOW server_version;` 確認。沒有新的環境變數或 Dashboard 設定；新表已在 migration 內開 RLS、建 owner policy 並給 `authenticated`／`service_role` 權限。

**回滾**：舊版程式碼不讀 `folder_id` 與 `user_folders`，可以直接回滾應用程式；不需要刪表。

## 閱讀與搜尋的加法 migration（PR #131、#132、#135、#136、#140、#142）

`20261211080000_stream_folder_filter.sql`、`20261211090000_duplicate_subscriptions.sql`、`20261211100000_stream_mute_keywords.sql`、`20261211110000_search_subscribed.sql`、`20261222100000_bookmark_pages.sql`、`20261222110000_ingest_bytes.sql` 由 API 的 migration runner 套用。前兩支、第四支與第五支只新增 service-only 函式，第六支以相同簽章 `CREATE OR REPLACE` 後台用的 `source_ingest_activity`，回傳多一個欄位與一份清單；`stream_mute_keywords` 新增 `user_mute_keywords` 表（RLS owner-only），並以相同簽章 `CREATE OR REPLACE` 三支閱讀流函式（`list_reading_publications`、`list_reading_publications_by_folder`、`reading_stream_unread_counts`），只多一個靜音條件。沒有新的環境變數或 Dashboard 設定。

照一般順序先更新 API、確認 ledger，再更新 worker 與 frontend。舊版前端不呼叫新端點，新版 API 對舊前端相容。

**回滾**：舊版程式碼不讀新表與新函式，可以直接回滾應用程式；靜音條件留在資料庫函式裡，沒有設定關鍵字的使用者結果與舊版相同。

## 中文搜尋的二元切詞與標題權重（PR #258、#266）

`20261222120000_cjk_search.sql` 由 API 的 migration runner 套用。它重建 `articles` 與 `feeds` 的 `search_vector`（STORED generated column）與兩個 GIN index，並照原樣重建 `article_publications` view：drop 欄位再加回來會重寫整張表，套用期間兩張表持有 ACCESS EXCLUSIVE 鎖，讀寫都會等。表的大小受每來源文章上限與正文縮減控制，正式環境預期幾秒內完成；仍建議在 worker 停止時套用（一般升級流程本來就先停 worker）。沒有新的環境變數或 Dashboard 設定。

`20261222130000_search_title_weight.sql` 緊接著用同樣的方式再重建一次這兩個欄位，把標題那一段標成權重 A，讓標題命中排在前面；重寫的成本與鎖同上，兩支會在同一次部署依序套用。

**回滾**：舊版程式碼不改寫查詢，搭配新的索引時中文詞查不到（英文與其他有空白的語言照常），不會報錯；需要回到舊行為時回滾 image 後再新增一支 migration 改回 `to_tsvector('simple', …)`，不要改這支檔案。

## 文章搜尋依時間排序與來源內搜尋（PR #268、#275）

`20261222140000_search_recent.sql` 與 `20261222150000_search_feed.sql` 由 API 的 migration runner 套用，只新增 service-only 函式 `search_publications_recent`、`search_feed_publications`，不動資料表。舊版前端不帶 `sort`，行為不變。沒有新的環境變數或 Dashboard 設定。

**回滾**：舊版程式碼不呼叫新函式，可以直接回滾應用程式。

## 來源的最新文章時間（PR #344）

`20261223100000_feed_latest_article.sql` 由 API 的 migration runner 套用：`feeds` 新增可為 NULL 的 `latest_article_at`，以相同簽章 `CREATE OR REPLACE` 既有的 `count_feed_articles()` trigger 函式（insert 時在原本更新 `article_count` 的同一個 UPDATE 裡一併寫入），並以既有文章回填一次。加欄位不重寫表；回填只更新有文章的來源，2026-12-23 正式庫為空時幾乎不花時間。沒有新的環境變數或 Dashboard 設定。

**回滾**：舊版程式碼不讀這個欄位，可以直接回滾應用程式；trigger 多寫一個欄位不影響舊版。

## 待審核上限（PR #353）

沒有 migration、環境變數或 Dashboard 設定：`discovery.backlog` 沒有資料列時就是預設的「啟用、上限 100」，新版 API／worker 一啟動就生效。2026-12-23 查正式庫有 44 個待審核候選，還沒到上限，部署後探測照常；到 100 個時 worker 自動跳過探測，審核或在後台「自動探索」卡片調高、關閉上限後下一輪恢復。

**回滾**：舊版不讀這個設定；若之後在後台存過，`app_settings` 會多一列，舊版的設定 API 只列出已註冊 key，不受影響。

## 候選的最近標題（PR #355）

`20261223120000_candidate_sample_titles.sql` 由 API 的 migration runner 套用：`discovery_candidates` 新增 `sample_titles text[] NOT NULL DEFAULT '{}'`（最多三筆的 CHECK）。加有預設值的欄位不重寫表，2026-12-23 正式庫約 50 列。新版 worker 寫入候選時會帶這個欄位，所以照一般順序先讓 API 套用 migration 再啟動 worker；舊候選保持空陣列，不回填。沒有新的環境變數或 Dashboard 設定。

**回滾**：舊版程式碼不讀也不寫這個欄位，有預設值，可以直接回滾應用程式。

## 搜尋不分繁簡（PR #360）

`20261223130000_cjk_fold_search.sql` 由 API 的 migration runner 套用：新增 `driftread.cjk_fold()`、以相同簽章 `CREATE OR REPLACE` `search_document()`，再照 `20261222130000_search_title_weight` 的作法 drop 並加回 `articles`／`feeds` 的 `search_vector`、重建 GIN index 與 `article_publications` view。這會重寫兩張表：2026-12-23 正式庫只有 1 個來源、6 篇文章，幾乎不花時間；資料量大時在離峰套用。套用期間搜尋 RPC 會短暫等鎖。沒有新的環境變數或 Dashboard 設定。

**回滾**：舊版程式碼的查詢不 fold，但索引已經 fold，繁體查詢會找不到繁體內容；要回滾應用程式時，另寫一支 migration 把 `search_document()` 改回不 fold 並重建欄位。

## 執行設定搬到後台（PR #362）

沒有 migration、環境變數或 Dashboard 設定：`runtime.overrides` 沒有資料列時等於沒有覆寫，一切照 `.env`。照一般順序部署即可。行為上的差別只有一個：worker 的排程抓取與正文縮減 loop 一律啟動、每輪檢查開關，所以 `.env` 設 `FEED_REFRESH_ENABLED=false` 或沒開縮減時，後台「總覽」仍會看到這兩個 loop 的 heartbeat，但不會執行。部署後到後台「執行設定」確認列出的 `.env` 值與預期相同；那是 API 容器的值，worker 容器若設得不同，在後台設定一次就能讓兩邊一致。

**回滾**：舊版不讀 `runtime.overrides`，回滾後回到只看 `.env`；在後台改過的值不會生效，需要的話寫回 `.env`。


## 兩步驟驗證改成依帳號（PR #366）

沒有 migration 與環境變數，但 API 開始在每個沒有完成兩步驟驗證的請求查 `auth.mfa_factors`，`DATABASE_URL` 一定要能連（缺少或連不上時，已登入的請求回 503）。

1. Supabase Dashboard → Authentication → Multi-Factor：確認 **TOTP (App Authenticator)** 的 Enroll 與 Verify 都開著（新專案預設開）。這個 Supabase 專案也給其他 app 用，開關是整個專案共用。
2. 照一般順序部署 API 與 frontend。舊版 frontend 沒有驗證碼步驟，所以要一起更新；帳號都還沒開 TOTP 時，新舊版本行為一樣。
3. 用一般帳號到「帳號安全」開啟兩步驟驗證，登出再登入，確認密碼後會要求 6 位數代碼、錯碼不能登入；在另一個瀏覽器保留的舊 session 會看到「還沒有輸入驗證碼」的提示，個人頁面讀不到資料。
4. 管理員帳號若也開了，`/manage/login` 會先要驗證器代碼，再寄 Telegram 驗證碼（下一版改成只用驗證器代碼，見下一段）。
5. 回滾：回到上一版 API 與 frontend 即可，已綁定的 factor 留在 Supabase，舊版不檢查。要讓某個帳號回到只用密碼，在 Supabase Dashboard → Authentication → Users 刪掉它的 factor。


## 後台改用帳號自己的兩步驟驗證（PR #367）

後台不再寄 Telegram 驗證碼：管理員帳號以自己驗證器 App 的代碼進入後台。新增 migration `20261223140000_admin_accounts.sql`（`driftread.admin_users`，空表），環境變數不變。

**部署前**（不做會進不了後台）

1. 先部署上一段的版本，或直接部署這一版也可以：管理員帳號（`MANAGE_OWNER_USER_ID`）要先在前台「帳號安全」開啟兩步驟驗證。沒開的話，`/manage/login` 會說明並帶到「帳號安全」，開完再回來即可，不會被鎖在外面。
2. Supabase Dashboard → Authentication → Multi-Factor 的 TOTP 要開著（上一段第 1 步）。

**部署**

1. 照一般順序部署 API（開機套用 migration）與 frontend；兩者要一起更新，舊版 frontend 會呼叫已移除的 `/manage/auth/request`。
2. 用管理員帳號登入前台，帳號選單應出現「後台」；點進去輸入驗證器代碼，進入總覽。一般帳號的選單沒有「後台」，直接開 `/manage` 會看到沒有權限。
3. ChatGPT 的來源評審 OAuth 同意頁走同一套登入，順手確認一次。
4. 要讓其他帳號也能進後台：到後台「設定 → 管理員」以 Email 加入，對方開了兩步驟驗證後就能從前台「後台」進入。
5. 已登入的舊管理 session 若是 `aal1`（Telegram 時代取得），下一個後台請求會被拒絕，重新從「後台」進入即可。

**回滾**：回到上一版 API 與 frontend 會恢復 Telegram 驗證碼（Vault 設定沒有動）。`admin_users` 表留著不影響舊版。`manage_login_state` 從這一版起不再使用，表先保留。

## 從 2026-12-23 上午的版本升級

2026-12-23 09:37 部署後，正式資料庫的 ledger 停在 `20261222150000_search_feed.sql`。下一次部署會依序套用五支 migration，細節在上方各段：`20261223100000_feed_latest_article`、`20261223120000_candidate_sample_titles`、`20261223130000_cjk_fold_search`（重寫 `articles`／`feeds` 的搜尋欄位，資料少時很快）、`20261223140000_admin_accounts`、`20261223150000_personal_rss_links`（個人 RSS 私人網址的空表）。這次有兩件事會影響登入，要先做。

**部署前**

1. Supabase Dashboard → Authentication → Multi-Factor：確認 TOTP 的 Enroll 與 Verify 都開著（見「兩步驟驗證改成依帳號」）。
2. 後台不再用 Telegram 驗證碼。部署後，管理員帳號要先在前台「帳號安全」開啟兩步驟驗證才能進後台；沒開也不會被鎖在外面，`/manage/login` 會帶過去開。
3. 環境變數不用改。`.env` 裡原本的抓取、探索、正文縮減設定照常生效，之後可以改到後台「執行設定」覆寫。

**部署**

1. `git pull`
2. `docker compose stop worker api`
3. `docker compose pull`
4. `docker compose up -d api`，`docker compose logs -f api` 看到五支 `Applied:` 且健康檢查轉綠
5. `docker compose up -d worker frontend`（frontend 要一起更新：舊版會呼叫已移除的 Telegram 端點）

**部署後**

1. `python3 scripts/smoke_check.py https://你的網址` 全部 OK。
2. 以管理員帳號登入前台 → 帳號選單「帳號安全」開啟兩步驟驗證 → 帳號選單出現「後台」→ 輸入驗證器代碼進入總覽。
3. 後台「執行設定」列出的 `.env` 值與預期相同；「探測方向」若有起始網站還沒加入待探測佇列，按「套用目前設定」。
4. 想讓其他帳號也能進後台，到「設定 → 管理員」以 Email 加入，對方開了兩步驟驗證後就能進入。
5. 目錄還很空時，後台「概覽」會出現「匯入起始來源」，按下並確認即可加入內建的中文來源與待探測網站（等同「精簡管線」第 5 步的兩支 curl）。
6. 瀏覽器擴充（0.3.0）：重新載入未封裝的 `extension/`，在設定頁用 Email、密碼與驗證碼連線一次，確認 popup 能同步；這個登入流程只在測試裡驗證過，沒在真 Chrome 跑過。
7. 個人 RSS 私人網址：在「每日閱讀」頁下方產生網址，用瀏覽器或閱讀器開一次，確認回的是 RSS；再到 `docker compose logs api` 確認那次請求的路徑顯示成 `/api/rss/personal/[redacted]`。這版 nginx 多了一個 location：設定已在 CI 以 image 跑過 `nginx -t`（#399），`smoke_check.py` 也會確認這個路徑轉到 API。

**回滾**：五支 migration 都只新增欄位、函式或表，可以只回退 image；但 `20261223130000_cjk_fold_search` 之後回退會讓繁體查詢找不到繁體內容（見「搜尋不分繁簡」），回退後台登入則會恢復 Telegram 驗證碼（見「後台改用帳號自己的兩步驟驗證」）。

## 從 2026-10 版一次升級到 2026-12 版

正式資料庫的 ledger 停在 `20261022120000_article_cap.sql` 時，一次部署會依序套用十六支 migration：`20261030010000_article_ttl` 到 `20261222150000_search_feed`。各支的細節在上方對應段落；這裡只列一次升級的順序。

**部署前**

1. 確認資料庫備份可還原。`20261210000300_lean_pipeline` 會刪表，見「精簡管線」。
2. `git pull` 取得新的 `docker-compose.yml`。新的預設值（儲存護欄 250 MB、資料庫配額 500 MB、抓取並發 10、正文縮減 14 天／每批 1000 篇／每 60 分鐘）只有在 compose 檔更新後才會生效；`.env` 有寫同名變數時以 `.env` 為準。
3. `.env` 的 `DATABASE_URL` 用 Supabase 的 session pooler（port 5432）或直連字串；migration 的 advisory lock、`SET ROLE service_role` 與 VACUUM 維護都需要 session 連線，不要用 transaction pooler（port 6543）。
4. 在 Supabase SQL Editor 用 `SHOW server_version;` 確認 15 以上（`user_folders` 需要）。

**部署**

1. `docker compose stop worker api`（不要讓舊 worker 與新 schema 混跑）
2. `docker compose pull`
3. `docker compose up -d api`，用 `docker compose logs -f api` 看到十六支 `Applied:` 且健康檢查轉綠
4. `docker compose up -d worker frontend`

**部署後**

1. `python3 scripts/smoke_check.py https://你的網址` 全部 OK（見「一般部署」第 5 步）。
1. `docker compose config | grep -E 'DRIFTREAD_STORAGE_LIMIT_MB|DATABASE_QUOTA_MB|FEED_REFRESH_CONCURRENCY|ARTICLE_RETENTION_'` 確認 `api` 與 `worker` 一致。
2. worker log 沒有 `Feed refresh paused`。
3. 後台「儲存與容量」：每來源文章上限已啟用、文章到期刪除預設停用（沒有設定列時不會自行刪除）、「資料庫容量與維護」顯示兩張表已調整 Autovacuum。
4. Supabase Dashboard → Database → Advisors 跑一次，確認沒有新的公開存取或缺 grant。
5. 精簡管線重新開站後 `driftread` 是空的（2026-12-23 查正式庫：0 個來源、0 篇文章），目錄與猜你喜歡會是空白。後台「概覽」在使用中的來源少於 10 個時會出現「匯入起始來源」按鈕，按下等同下面兩支指令。也可以用倉庫裡的種子手動補上第一批來源（細節見 [CRAWLER_OPERATIONS](CRAWLER_OPERATIONS.md#中文內容)），`ADMIN_API_KEY` 取自 `.env`：

   ```bash
   curl -fsS -X POST https://你的網址/api/admin/feeds \
     -H "X-API-Key: $ADMIN_API_KEY" -H 'Content-Type: application/json' \
     --data @backend/seeds/chinese_feeds.json
   curl -fsS -X POST https://你的網址/api/admin/discovery/targets \
     -H "X-API-Key: $ADMIN_API_KEY" -H 'Content-Type: application/json' \
     --data @backend/seeds/chinese_targets.json
   ```

   第一支只寫中繼資料並設為立即到期，worker 下一個 tick 抓第一批文章；第二支是網站種子，仍要探測與審核。兩支都以 URL upsert，重跑不會重複建立。

**回滾**：`20261210000300_lean_pipeline` 之後不能只回退 image，見「精簡管線」的回滾說明。

## 更新後端依賴

`backend/requirements.txt` 寫正式映像需要的套件與允許範圍，`backend/requirements-dev.txt` 在它之上加測試工具（pytest），`backend/constraints.txt` 寫兩者實際安裝的確切版本。Docker 映像用 `pip install -r requirements.txt -c constraints.txt`，CI 用 `-r requirements-dev.txt -c constraints.txt`，所以只要 `constraints.txt` 沒改，重建映像就裝到同一組版本。

更新時在 Python 3.12（與 Docker 相同）的乾淨 venv 裡：

```bash
python3.12 -m venv /tmp/deps && /tmp/deps/bin/pip install -r backend/requirements-dev.txt
/tmp/deps/bin/pip freeze --exclude pip --exclude setuptools --exclude wheel
```

把輸出換掉 `constraints.txt` 註解以下的內容，跑完 backend 測試再開 PR；只想升級單一套件時，直接改那一行並確認測試通過。新增依賴時加進對應的 requirements 檔並在 `constraints.txt` 釘版本，`tests/test_dependency_constraints.py` 會擋下沒有釘版本的套件，也會擋下把 pytest 放回正式依賴。

**映像內容**：`backend/.dockerignore` 排除 `tests/`、`pytest.ini` 與本機快取，映像以 uid 10001 的 `app` 使用者執行。api 與 worker 都不寫檔案系統；若之後要掛 volume 或寫入暫存檔，記得處理權限。

## 更新前端依賴

`frontend/package-lock.json` 決定 CI 與 Docker（`npm ci`）裝到的版本。只升級範圍內的版本時：

```bash
cd frontend
npx -y npm@11 install          # 沒有 lockfile 時重新解析；有 lockfile 時用 npx -y npm@11 update
npx -y npm@11 audit --omit=dev # 正式 bundle 用到的套件應為 0
npm ci && npm test && npm run build
```

Node 22 內建的 npm 10.9 在解析 `jsdom` 的選用 peer `@napi-rs/canvas` 時會丟 `Cannot read properties of null (reading 'edgesOut')`，`npm audit fix`、`npm update` 都會失敗，所以解析用 npm 11；產生的 lockfile 仍是 v3，CI 與 Docker 的 npm 10 照常 `npm ci`。執行期套件（`@angular/*`、`@supabase/auth-js`、`rxjs`、`tslib`）的版本要逐一確認，想升級時另開 PR；`npm run build` 的 Initial total 若變大，通常代表其中之一被一起升級了。

## 回滾

批量清理與待探索管理需先停止舊 worker，再套用 `20261018033131_admin_cleanup.sql` 與 `20261018034910_discovery_control.sql`，然後部署 worker／frontend；MCP 新權限須重新同意。部署順序、可選 key 與資料處置語義見 [後台清理](ADMIN_CLEANUP.md#部署與驗證)。回滾應用不會還原永久刪除資料；保留新 schema 與 migration ledger，勿回放舊 publication view 蓋掉文章暫存條件。

Image 只有兩種 tag：`latest`（永遠指向最後一次成功的 push）與
`sha-<40 字元 commit sha>`（每次 push 到 `main`/`master` 都會多一個，永久保留、不會被覆寫）。
`docker-compose.yml` 目前寫死 `:latest`，代表**沒有額外動作的情況下，回滾等於「把
壞掉的版本重新推一次」**——不是真的回到舊 image。要回滾到指定 commit：

1. 找出想回滾到的 commit sha（`git log` 或 GitHub Actions 該次 workflow run 的 commit）。
   `api`／`worker` 用同一個 image，只需要一個 sha；`frontend` 是另一個 repo 的 image，
   通常和 backend 同一個 sha 一起改，但兩邊各自最後一次改動的 commit 不一定相同，
   混用 sha 時留意這點。
2. 改 `docker-compose.yml` 裡 `api`、`worker`、`frontend` 三個 `image:` 欄位，把
   `:latest` 換成 `:sha-<sha>`，執行 `docker compose up -d`。
   回滾完之後要嘛把三個欄位改回 `:latest`，要嘛就放著——下一次正常部署會照 CI 推的
   `:latest` 覆寫回去。
3. **回滾只回滾應用程式碼，不會回滾資料庫 schema。** migration 是只進不退的——沒有
   `down` migration 機制（見 `backend/migrations/*.sql` 只有正向 SQL）。如果要回滾的目標
   commit 早於某個已經在生產環境套用過的 migration，**先確認**那個 migration 是否為
   純加法（新增 table／column／index，不刪東西）——純加法的話舊版程式碼通常能安全地
   忽略新欄位而正常運作；如果 migration 動過既有欄位的型別、刪過欄位，或改過 RLS
   policy，回滾應用程式碼前得先手動評估資料庫端要不要一起處理，這件事沒有自動化，
   純加法以外的 migration 回滾必須逐一個案判斷。
4. 回滾後同樣跑一次「一般部署」第 4 步的健康檢查與 log 確認。

## 環境變數檢查

新增／移除／修改環境變數的三處同步規則見 `AGENTS.md` 的「環境變數維護」
（`.env.example` / `docker-compose.yml` / `scripts/gen_env.py`）。`scripts/gen_env.py`
本身只會檢查「必要變數是否為空」並補上有預設值的變數，不會幫你判斷該填什麼——`SUPABASE_URL`
／`SUPABASE_KEY`／`SUPABASE_ANON_KEY`／`DATABASE_URL`／`SUPABASE_JWT_SECRET` 五個一定要
手動從 Supabase Dashboard 填。
