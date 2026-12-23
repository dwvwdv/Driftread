# 功能與 API 清單（當前狀態）

本檔描述 Driftread **目前** 有哪些功能、API、資料表與限制。
變更歷程請看 [CHANGELOG.md](CHANGELOG.md)，安全設計看 [SECURITY.md](SECURITY.md)。

---

## 1. 功能總覽

| 功能 | 狀態 | 說明 | 相關程式 |
|------|------|------|----------|
| 信息源瀏覽 | ✅ | 分頁、分類 / 語言 / tag 組合篩選（可從卡片上的 tag 直接點擊篩選）、關鍵字搜尋。來源語言存 ISO-639-1 主語言（`en`、`zh`…），規則在 `services/language.py`：保留既有值，否則用 feed 宣告的語言，再否則從標題與摘要保守偵測，信心不足就留空。例外是宣告成非中日韓語言、但取樣文字有一半以上是中日韓文字時（WordPress 預設 `en-US`、FeedBurner 預設 `en` 的中文部落格），改用文字的語言；既有值若只是重複這個宣告也一併更正，與宣告不同的既有值（人工設定）不動，宣告成中日韓語言的不會被改；排程刷新、Auto-discover 匯入、OPML 匯入與後台網址匯入都用同一套規則，新來源一建立就在正確的語言篩選裡。畫面上的語言以繁體中文名稱顯示（`en` → 英文、`zh` → 中文，`shared/language-name.ts` 用瀏覽器內建的 `Intl.DisplayNames`，不認得的代碼照原樣），目錄與搜尋的語言選單、信息源頁、猜你喜歡卡片與偏好設定都一樣；網址與 API 仍用代碼 | `routers/feeds.py`、`components/feed-list` |
| 文章預覽與全文閱讀 | ✅ | feed 詳情帶完整文章列表（cursor 分頁「載入更多」，登入後每篇可直接切換已讀／收藏）；閱讀頁顯示快取的全文（`content` 走 `[innerHTML]` 由 DomSanitizer 過濾，`summary` 是純文字預覽）| `routers/articles.py`、`rss_parser.py`、`components/feed-detail`、`components/article-reader` |
| 猜你喜歡 | ✅ | 以訂閱、偏好與已登入者的持久化回饋（喜歡／不喜歡／跳過、收藏來源）推出未訂閱的 feed，以「喜歡 / 不喜歡 / 跳過」按鈕表態（無滑動手勢；快捷鍵 `l`／`d`／`x`，`o` 看詳細），卡片附「推薦理由」，另有「再推薦一批」 | `routers/recommendations.py`、`components/recommendations` |
| 用戶系統 | ✅ | Supabase Auth（email / password）；JWT 由後端驗證，依 token `alg` 分流 HS256 shared secret 或 JWKS（ES256／RS256，見 `docs/SECURITY.md` #31）。前端 Supabase 設定由 `frontend` 容器啟動時 render 進 `env.js`（runtime config），官方 GHCR image 帶對的環境變數即可用，見第 4 節 | `auth.py`、`services/auth.ts`、`services/runtime-config.ts` |
| 訂閱 / 已讀 / 收藏 / 稍後讀 | ✅ | 均為 per-user，資料表開 RLS owner policy。訂閱狀態由前端 `SubscriptionService` 統一管理（單一快取，樂觀更新 + 失敗回滾），feed 詳情、目錄卡片與 Discover 已收錄結果都可直接訂閱；未登入操作會先導向登入頁，登入後回到原頁面並完成訂閱。「我的訂閱」每筆訂閱可設定自訂顯示名稱（`custom_title`），只影響該使用者自己看到的名稱，不改動 feed 目錄本身的標題；每筆訂閱也可靜音／暫停（`muted_at`），靜音後仍在「我的訂閱」列表中（可隨時取消靜音），但不再出現在「我的閱讀」的文章時間流與未讀數裡，不必真的取消訂閱。使用者可建立、重新命名、上下調整順序與刪除自己的資料夾（每人最多 100 個，名稱不分大小寫不可重複），每筆訂閱最多放在一個資料夾，「我的訂閱」依資料夾分組顯示、沒放的在「未分類」；刪除資料夾只把訂閱移回未分類。OPML 匯出保留資料夾與自訂名稱，匯入時把 outline 群組對應成使用者資料夾。需要留意的來源會在卡片上標出：已封存的是「已停止更新」，最近一次抓取失敗且 2 天以上沒有成功的是「抓取失敗」（失敗是 HTTP 狀態時，說明寫出網站的回應：404／410 網址已不存在、401／403 拒絕抓取、429 限制次數、5xx 伺服器出錯；回應已不是 feed 或一直逾時也會說明；已停止更新或抓取失敗、且有 http(s) 網站網址的來源附「到發現頁找這個網站的新 feed」，連到預先填好網址的 `/discover?url=`，信息源頁的提示也有），抓取正常但沒有文章、或最新一篇（`latest_article_at`）已超過 90 天的是「近期沒有新文章」；頁首顯示數量並可只看這些來源，有已停止更新的來源時可在確認後一次取消訂閱全部（逐一呼叫 `DELETE /me/feeds/{id}`，失敗的保留並以一則提示說明）。抓取只是暫停（例如儲存護欄）時最後一筆仍是成功，不會誤報。內容重複的訂閱也會標出：兩個訂閱最新 100 篇裡共用至少 5 篇、且占較小一方 80% 以上時，卡片寫出和哪個來源重複（幾乎相同，或一方的文章大多也在另一方），頁首顯示組數並可只看這些來源；只提示，留哪個由使用者自己取消訂閱 | `routers/me.py`、`services/subscription.ts`、`components/my-feeds`、`components/feed-detail`、`components/feed-list`、`components/discover`、`components/bookmarks` |
| **我的閱讀流** | ✅ | 跨所有已訂閱來源聚合的文章時間流，主要閱讀入口（`/me/stream`）。cursor 分頁（不一次載入全部）、總未讀數與各來源未讀數、「只看未讀」／「隱藏已讀」／來源篩選、資料夾篩選（有資料夾時才出現，每個資料夾與「未分類」顯示未讀數，選了資料夾後來源選單只列該資料夾的來源；只在文章時間排序下提供，切到「我的近期熱度」會清掉資料夾條件）、單篇標記已讀／未讀（樂觀更新 + 失敗回滾）、每列可直接收藏或加入稍後讀（不必打開文章，狀態以 `/me/bookmarks/lookup` 一次查一頁）、目前頁面全部已讀與明確範圍（單一來源／整個閱讀流，帶確認對話框）全部已讀；文章時間排序下每個日期標題有「這天以前已讀」，把該日第一篇與更早的文章（沿用目前的來源／資料夾範圍，以該篇的 `timeline_at` 為界）標為已讀。鍵盤快捷鍵：`j`／`k` 上下篇、`o`／`Enter` 開文章、`v` 新分頁開原文（未讀的同時標為已讀）、`m` 切換已讀、`s` 稍後讀、`f` 收藏、`r` 重新整理、`?` 說明（輸入框內與按修飾鍵時不攔截）；`j`／`k` 的選取在打開文章再返回後保留，文章頁用上一篇／下一篇往下讀時選取跟著移動；任何一般頁面按 `/` 都會開啟搜尋並把游標放進搜尋框。關鍵字靜音：標題含使用者設定的關鍵字（不分大小寫、字面比對，每人最多 50 個，在「偏好設定」管理）的文章不出現在文章時間流、「我的近期熱度」與未讀數，「全部已讀」仍會一併標記。在每日閱讀、信息源頁或文章頁（不在已載入時間流裡的文章）標的已讀／未讀，伺服器確認後會同步到我的閱讀已載入的列，並重新讀取導覽列的未讀數。頁面開著時，登入後每五分鐘重新讀取一次未讀數（每分鐘檢查一次是否已過五分鐘），分頁從背景切回來且上次讀取超過一分鐘時也會重讀；只更新數字，列表仍等讀者自己重新整理；這種背景重讀發現未讀數比之前多時，列表上方顯示「有新文章進來」與「重新整理」，重新載入列表後消失（讀者自己重新整理或標記時不顯示）。「我的訂閱」保留來源管理（訂閱清單、OPML）| `routers/me.py`、`routers/mute_keywords.py`、`migrations/015_reading_stream.sql`、`migrations/20261211080000_stream_folder_filter.sql`、`migrations/20261211100000_stream_mute_keywords.sql`、`services/reading-stream.ts`、`components/reading-stream` |
| Auto-discover | ✅ | 貼任意網址自動找出 RSS、Atom、RSS 1.0 或 JSON Feed（使用者觸發） | `services/feed_discovery.py`、`routers/discover.py` |
| **主動發現新的 RSS 源** | ✅ | 平台自己挖：文章外連 / blogroll / 目錄頁 → 待探測佇列 → 探測 → 候選審核佇列 → 入庫。**預設關閉**（`FEED_DISCOVERY_ENABLED`）| `services/link_harvest.py`、`directory_sources.py`、`discovery_probe.py`、`discovery_candidates.py`、`discovery.py`、`robots.py` |
| **來源收錄評審** | ✅ | 外部 agent 管理 MCP 或 Jev 評審有限候選樣本；後台可開啟跳過人工覆核直接收錄，人工覆寫優先；評審與探索部署／暫停開關完全獨立。預設關閉，見 [SOURCE_REVIEW.md](SOURCE_REVIEW.md) | `services/source_review.py`、`review_provider.py`、`admin_review_mcp.py` |
| OPML 匯入 / 匯出 | ✅ | 與 Feedly / Inoreader 互通；保留使用者資料夾與自訂名稱 | `routers/opml.py` |
| **自動定期抓取** | ✅ | `next_fetch_at` 驅動的到期佇列 + 自適應間隔 + conditional GET；由獨立 `worker` 容器輪詢 | `services/feed_refresh.py`、`worker.py` |
| Feed 健康度與自動封存 | ✅ | 連續失敗計數 + 原因；達 10 次自動封存 | `services/feed_refresh.py` |
| 後台手動匯入（JSON） | ✅ | `POST /api/admin/feeds`，需 admin key。只寫 metadata，排入到期佇列由排程器抓文章 | `routers/admin.py`、`components/admin` |
| 開放 API 匯入 | ✅ | `POST /api/admin/feeds/from-url`，供外部腳本 / 擴充使用 | `routers/admin.py` |
| 瀏覽器擴充 | ✅ | 任何網站一鍵加入 feed（Chromium 系，開發版載入）；網頁沒宣告 feed 時可按鈕請伺服器探測 | `extension/` |
| **行動裝置閱讀出口（PWA）** | ✅ | 可安裝到主畫面（manifest + `@angular/service-worker`，SW 只快取 app shell、不快取 `/api/`）；`/me/offline` 依帳號在 IndexedDB 保存 `/me/sync` 最近 100 篇摘要，離線閱讀與已讀／收藏／稍後讀排隊，重新連線經 `/me/sync/operations` 重送；切換帳號／登出清空私人快取（[設計](CONSUMPTION_SURFACES.md#行動裝置閱讀出口pwa)）| `frontend/ngsw-config.json`、`frontend/src/app/offline/`、`components/offline-reading` |
| 全文搜尋 | ✅ | 文章（標題／摘要前 500 字／作者）與 Feed（名稱／描述）分開搜尋，PostgreSQL tsvector + GIN index，cursor 分頁依相關度排序，附命中摘要片段；登入後文章搜尋可勾「只搜我訂閱的來源」；文章可改成「最新優先」排序；信息源頁可「在這個來源裡搜尋」；中文不分繁簡（搜「半導體」也找到「半导体」） | `routers/search.py`、`migrations/020_full_text_search.sql`、`migrations/20261211110000_search_subscribed.sql`、`migrations/20261222120000_cjk_search.sql`、`migrations/20261222130000_search_title_weight.sql`、`migrations/20261222140000_search_recent.sql`、`migrations/20261222150000_search_feed.sql`、`migrations/20261223130000_cjk_fold_search.sql`、`services/search_text.py`、`services/cjk_fold_data.py`、`components/search` |
| **兩步驟驗證（TOTP）** | ✅ | 每個帳號可在「帳號安全」（`/me/security`）綁定驗證器 App；開啟後登入時要輸入 6 位數代碼，API 拒絕沒完成驗證的 session（`aal1`），見 [SECURITY.md #42](SECURITY.md#42--依帳號的兩步驟驗證開了-totp-的帳號不能只靠密碼使用-api12-23) |

## 1b. 非 AI 功能與操作索引

| 功能 | 入口與文件 |
|---|---|
| PostgreSQL 工作佇列、租約重試、停機與 API watchdog | 管理首頁觀測；[BACKGROUND_JOBS.md](BACKGROUND_JOBS.md) |
| 獨立可選的文章到期刪除（TTL） | 後台「儲存與容量」設定、預覽／確認執行，預設停用、14 天；[文章到期刪除](CRAWLER_OPERATIONS.md#文章到期刪除ttl120) |
| 資料庫容量與維護 | 高 churn 表的 Autovacuum 調參、容量等級／預估、容量逼近時 TTL／cap 追趕、後台量測可重用空間與人工 VACUUM，有條件 VACUUM FULL 預設關閉；[Autovacuum 調參與資料庫維護](CRAWLER_OPERATIONS.md#autovacuum-調參與資料庫維護120) |
| 文章版本、來源證據、發佈／發現／backfill | [CONTENT_MODEL.md](CONTENT_MODEL.md) |
| normal／signal_only／private 來源與正文政策 | 管理來源表單；[SOURCE_MODEL.md](SOURCE_MODEL.md) |
| 全出口共用 publication 與 query-bound cursor | [PUBLICATION.md](PUBLICATION.md) |
| 人工 Fact／Story、永久排除、別名及個人熱度 | 管理 API、保留人工關係的原子合併、閱讀流時間／熱度選擇；[NON_AI_INTELLIGENCE.md](NON_AI_INTELLIGENCE.md) |
| 確定性日報、私人 RSS、官方 SDK 唯讀 MCP、離線同步 | [CONSUMPTION_SURFACES.md](CONSUMPTION_SURFACES.md)、[擴充說明](../extension/README.md) |

以上描述程式實作；正式部署驗證另見 [RUNBOOK.md](RUNBOOK.md)，不代表已上線。來源 AI 評審預設關閉；embedding、自動語意聚合未實作。

## 2. 推薦邏輯（猜你喜歡）

近期已讀弱訊號與探索邊界的最新規則另見[個人來源推薦](NON_AI_INTELLIGENCE.md#個人來源推薦)。

`GET /api/recommendations` 的評分方式（`Signals` / `_score`）分五個來源，依 TODO.md
推薦回饋持久化訂下的強弱排序給不同權重：

| 訊號來源 | category | tag | language |
|----------|----------|-----|----------|
| 訂閱、`user_preferences`（強正向） | +3 | +2 | +1 |
| 喜歡（`user_feed_feedback` liked，或 query 帶的 `liked`）（正向） | +2 | +1 | +1 |
| 收藏／稍後讀文章所屬來源（中度正向，同一來源不論收藏幾篇只算一次） | +1 | +0.5 | — |
| 不喜歡（`user_feed_feedback` disliked，明確負向） | −3 | −2 | — |
| 跳過（`user_feed_feedback` skipped，僅 14 天內，短期負向） | −1 | −1 | — |

訊號來源：已登入者的訂閱 feed（category / tags / language）、`user_preferences`、
`user_feed_feedback`（喜歡／不喜歡／跳過）與收藏文章所屬來源，一次查齊；未登入者只吃 query
帶的 `liked` / `disliked` / `skipped`（`skipped` 只用來排除，不影響評分——匿名呼叫端沒有時間戳
可供伺服器端判斷「短期」）。已訂閱、喜歡過與明確不喜歡的 feed 一律排除；跳過只在 14 天內排除，
過期後恢復正常參與推薦（不是永久排除，符合 TODO.md「短期降權，不等同明確不喜歡」）。
`liked` / `disliked` / `skipped` 各上限 50 筆，`limit` 為 1–50（預設 10）。

抽到的候選裡 `article_count` 為 0 的來源（剛收錄還沒抓到文章，或每次都抓不到可用項目），最新一篇已超過 90 天的來源，以及最近一次抓取失敗且 2 天以上沒有成功的來源（與前端「近期沒有新文章」「抓取失敗」標示同一套門檻），不參與評分，只在其他候選湊不滿 `limit` 時補在最後。

回應每筆附一個簡短的推薦理由（`reason`，可能是 `null`），依訂閱／喜歡／收藏的優先順序，解釋這筆
候選命中了哪個 category 或哪些 tag——不喜歡／跳過只影響排序，不會產生理由。

候選池的抽樣透過 DB function `sample_feed_candidates()`（migration 007）在資料庫端隨機抽樣，
而非應用層 `.limit()` 後才 shuffle —— PostgREST 的 query builder 沒有 random order，單純
`.limit(n)` 在候選數大於抓取量的目錄上永遠只會拿到同一批「預設排序的前 n 筆」，應用層 shuffle
只能重排這固定的一批，永遠碰不到表裡其餘的列。四種候選池形狀（無過濾 / category 命中 /
category 不命中 / 無 category）各對應一個 `p_mode` 字面值，由後端程式碼決定、不接受呼叫端輸入，
不會重開 SECURITY.md #14 修過的 PostgREST filter injection 那類洞。

抽樣機制本身：migration 007 原本是 `ORDER BY random()`，對符合條件的列做全表排序再取前 N 筆，
目錄變大後這個排序成本會持續變貴。migration 018 改為每列存一個索引化的 `sample_key`
（`double precision DEFAULT random()`），每次呼叫從一個隨機 pivot 值開始做有界的索引範圍掃描，
掃到 `LIMIT` 就停止；pivot 落在 key 空間尾端時，用第二個有界掃描從頭補滿剩餘的 `p_limit`。
兩段掃描都是索引掃描而非全表排序，呼叫成本不再隨目錄大小線性成長。

## 2b. 自動抓取管道

匯入後不需要任何人介入，feed 會持續進新文章。

**到期佇列**：`select_due_feeds()` 取 `archived_at IS NULL AND next_fetch_at <= now()`，
依 `next_fetch_at` 排序，命中 partial index `feeds_next_fetch_at_idx`。已封存的源永不入列。

**自適應間隔**（`next_interval()`，純函式）：

| 本輪結果 | 下次間隔 |
|----------|----------|
| 有新文章 | `max(下限, 現值 / 2)` |
| 無新文章（304 或 count 差值為 0）| `min(上限, max(現值, 下限) × 2)` |
| 抓取失敗 | 同上（加倍退避）|

新 feed 起始 60 分，夾在 `FEED_REFRESH_MIN/MAX_INTERVAL_MINUTES`（預設 15 分 ~ 24 小時）之間。

**conditional GET**：`feeds.etag` / `feeds.last_modified` 存上一輪的 validator，下一輪帶
`If-None-Match` / `If-Modified-Since`。304 視為「成功但無變更」——更新 `last_fetched_at`
與排程，不動文章、**不計失敗**。304 未回帶 validator 時保留舊值，否則後續每輪都會退回無條件抓取。

> 「有沒有新文章」一律以入庫 RPC `ingest_feed_items` 回報的 **`inserted`（實際新增列數）** 判定，
> 不用被碰到的列數（`touched`，含更新既有列）—— RSS feed 每輪都回同一批最新文章，
> 拿它判斷會讓每個源都被視為永遠活躍、退避失效。項目指紋（URL＋內容 hash）與上次相同時
> 整個略過入庫，視為無新增。

**執行者**：`worker` 容器每 `FEED_REFRESH_TICK_SECONDS` 掃一輪；也可用
`POST /api/admin/feeds/refresh-due` 手動踢，或由外部排程器驅動（此時可不啟用 worker）。
單輪並發由 `asyncio.Semaphore` 限制，逐 feed 隔離例外 —— 一個壞源不會拖垮整批。每個 tick 在
80% 的時間預算內連續消化多批到期來源（同一輪每個來源最多嘗試一次），並在開始前檢查
[儲存護欄](CRAWLER_OPERATIONS.md#容量上限)：`driftread` schema 超過 `DRIFTREAD_STORAGE_LIMIT_MB` 時暫停抓取。

單筆管理更新會無條件下載；零文章或上次入庫失敗的排程也重新下載。文章計數由 `articles` 的 statement-level trigger 增量維護（同一個 insert trigger 也更新 `feeds.latest_article_at` 為收到的最新 `timeline_at`，只會往後移；刪文章不改它，代表「看過的最新一篇」），所有文章寫入／刪除路徑都先鎖來源列；刷新（含 304）直接使用維護中的計數，discover/import 與人工修復仍可用 `reconcile_feed_article_count` 重算，應用層不寫回舊計數。最新抓取結果、失敗階段與欄位語義見 [來源抓取診斷](CRAWLER_OPERATIONS.md#來源抓取診斷106)。來源評審的 stale／舊引擎設定失敗恢復與最新佇列統計見 [評審恢復](SOURCE_REVIEW.md#恢復與佇列診斷106)。

## 2c. 主動發現管道

增量版本抽取、中文種子優先名額、worker 狀態與正文縮減的現行行為及操作方式，見 [CRAWLER_OPERATIONS.md](CRAWLER_OPERATIONS.md)。文章以內容 hash 追蹤抽取，失敗保留待處理工作；正文縮減在 Compose 部署預設開啟（程式碼層未設定時仍關閉），每小時一批、超過 14 天且沒有收藏／稍後讀的正文清成 NULL（部署開啟主動發現時，含後台暫停期間，另等外連抽取完成），保留文章身份與使用者關聯。另有**每來源文章上限**（全域設定 `article.cap`，預設啟用、每來源 1000 篇，來源可覆寫）：worker 每小時刪除超過上限的最舊文章，收藏、稍後讀與人工事件引用的文章不刪除也不計入，已讀紀錄隨文章刪除，見 [每來源文章上限](CRAWLER_OPERATIONS.md#每來源文章上限)。

> ⚠ **預設關閉。** 這是唯一一個會主動對「沒人要求過的第三方網站」發出請求的迴圈，
> 啟用前請先讀 [SECURITY.md 的自主發現章節](SECURITY.md)，特別是 DNS rebinding 那一節。
> `FEED_DISCOVERY_ENABLED=false` 時 worker 不跑這個迴圈，且 `POST /api/admin/discovery/run`
> 直接回 **503** —— 這個 flag 是真的 kill switch，與只管 worker 的 `FEED_REFRESH_ENABLED` 不同。

後台總覽與待探索頁另提供持久化暫停／啟用，不需重啟；暫停保留佇列、取消在途探索，阻擋自動收錄，仍保留部署開關上限。暫停也涵蓋 RSS refresh／匯入時的文章外連採集（#114）：文章照常入庫，但不寫 `discovery_targets`／referrer。REST／MCP 及執行語義見 [探索控制](GLOBAL_SETTINGS.md#自動探索暫停與啟用)。

四個階段，由 `services/discovery.py::run_cycle()` 依序驅動，worker 與
`POST /api/admin/discovery/run` 共用同一個入口。

**1. 收割（harvest）**——把已知的東西挖出線索。

| 來源 | 網路請求 | 開關 |
|------|----------|------|
| 既有 feed 的文章外連（讀 `articles.content`）| **零**（refresh worker 早就抓好快取了）| 隨主開關 |
| 既有 feed 的網站首頁（blogroll / 友情連結）| 每個 feed 每個收割間隔最多嘗試一次，失敗亦計入 | `FEED_DISCOVERY_BLOGROLL_ENABLED`（預設關）|
| `discovery_sources` 的目錄頁 | 每個來源一次 | `FEED_DISCOVERY_DIRECTORY_ENABLED`（預設關）|

文章外連挖掘是免費的，也是這個迴圈會自我複利的原因：源越多 → 文章越多 → 外連越多
→ 候選越多 → 核准後源又更多。

抽出的網址先過 `normalize_host()`：非 http(s)、IP literal、無點 host、超長 label、
`.local` / `.internal` / `.onion` 等保留 TLD 一律在**寫進資料庫之前**就丟掉。

正規化後的 host 是**去重鍵**，但**不是要抓的位址**：待探測列另存 `origin_of()` 算出的原始
scheme 與 authority。`http://www.legacy.org/post` 會以 `legacy.org` 去重、以
`http://www.legacy.org/` 抓取 —— 不少站只服務 `www.` 而讓 apex 解析失敗，也還有少數是
http-only，重建成 `https://<host>/` 會讓它們白白重試到 `exhausted`。

接著過
denylist（社群、影音、程式碼託管、百科、電商、短網址、CDN…），比對用後綴，但**部落格
平台的子網域例外**：`substack.com` 這個 apex 被封，`someone.substack.com` 保留，因為在
那些平台上子網域「就是」站點。已知遺漏：`medium.com/feed/@user` 是有效的，但 origin
正規化到不了，所以 `medium.com` 直接封掉。

`rel="nofollow"` **刻意忽略** —— 那是排名指令不是爬取指令，而 blogroll 連結常被 nofollow，
尊重它等於丟掉最好的信號。

**目錄來源的兩種形態**（`discovery_sources.kind`）：

- `links_page`：HTML 頁，每個外部 `<a href>` 變成一個待探測 host。
- `opml`：OPML/XML，每個 `outline/@xmlUrl` 本身就是 feed URL，直接成為待探測目標。
  用 `defusedxml` 解析（同 OPML 上傳的 billion-laughs / XXE 加固）。這條路以 **URL** 去重
  而非 host，因為一個站可以合法地有多個 feed；被封鎖的 host 因此要額外明確擋掉。

> **聚合站（HN / Reddit / lobste.rs）不需要任何新程式。** 把它們的 RSS 用
> `POST /api/admin/feeds` 當成普通 feed 收進來，文章外連挖掘就會自動撿走每個被投稿的
> 網域。刻意不寫這些站的 HTML 爬蟲：結構說變就變，每個都是獨立的維護負擔。

**2. 探測（probe）**——`services/discovery_probe.py`

到期佇列取 `status='pending' AND next_probe_at <= now()`，依
`referring_feed_count DESC, next_probe_at` 排序（命中 `discovery_targets_due_idx`）。
排序把證據放在時間之前是刻意的：探測預算是稀缺資源，永遠先花在最多不同來源背書的 host。

順序：`validate_fetch_url()`（SSRF，最先跑，在任何網路請求與 DB 寫入之前）→ denylist 複驗
→ robots.txt → 既有的 `discover_feeds()` 四階段掃描。同一個網站的重複候選在掃描時就合併（Auto-discover 共用）：
頁面宣告的多個 feed 若頻道標題與最新幾篇標題都相同（同一份內容的 RSS 與 Atom 版），只留第一個；
常見路徑（`/feed`、`/rss`…）是同一份主 feed 的不同網址，第一個可用的就停；連結標題只寫格式（`RSS`、`Atom 1.0`、`RSS Feed`）時改用頻道標題。

robots.txt 依 RFC 9309：2xx 照解析、4xx 全允許（多數站根本沒有）、5xx 全拒絕但算可達、
傳輸錯誤則不可達。`Crawl-delay` 尊重但夾在 30 秒，否則一句 `Crawl-delay: 86400` 就能釘住
一個探測槽位一整天。

**「不准」也分兩種**，這決定了目標是終態還是重排：

| robots.txt 的情況 | 結果 | attempts |
|-------------------|------|----------|
| 解析出 `Disallow` 規則 | `blocked`，終態 | 不增加（拒絕是答案不是故障，重試只會讓我們更失禮）|
| 5xx（站暫時壞掉）| `failed`，退避重試 | +1 |
| 傳輸錯誤 / 不可達 | `failed`，退避重試 | +1 |

5xx 依 RFC 9309 確實要當成「此刻不准」，但那是站台壞了，不是站台叫我們別來 —— 若把它記成
永久排除，站台修好之後就再也不會被看一眼。

**三個對外階段都套政策**：blogroll 一跳、目錄頁抓取、以及探測。政策由
`services/crawl_policy.py::make_gate()` 產生，經 `allow_url` 傳進唯一的 fetch choke point，
對初始 URL 與每個 redirect hop 都評估。

但**denylist 只套在探測**。收割與目錄階段讀的是「我們自己選的地方」——管理員設定的目錄頁，
或已經在 catalog 裡的 feed 的首頁；而 denylist 回答的是另一個問題：「這個 host 值得被收錄成
部落格嗎？」。把它套上去會永久擋死預設目錄清單（那份清單就放在 github.com）。這兩個階段仍
然過 URL 形狀檢查與 robots，而它們**抽出來的連結**照常過 denylist。

禮貌延遲也涵蓋「robots.txt → 首頁」這一段：探測剛對同一個 host 抓過 robots.txt，若不算進去，
這兩個請求會背靠背送出。

**「空結果代表什麼」**：`discover_feeds()` 預設吞掉自己的抓取錯誤後回 `[]`，所以光看回傳值，
「這站沒有 feed」和「這站掛了」長得一模一樣 —— 前者無止境重試是純浪費，後者不重試會丟掉真正
的源。探測階段因此傳 `raise_on_fetch_error=True`，直接拿到目標自己的抓取結果：

| `discover_feeds` 的結果 | 意思 | 目標狀態 |
|--------------------------|------|----------|
| 拋例外 | 這個頁面抓不到 | `failed`，退避重試 |
| `[]` | 抓到了，但它沒有宣告 feed | `done`，終態，不重試 |
| 有候選 | 找到 feed | `done`，記錄候選 |

> 早期版本是拿 robots.txt 那次抓取當可達性探針（反正幾毫秒前才打過同一個 host）。那不成立：
> `/robots.txt` 回 404 只證明伺服器回應了**那個**請求，不代表目標頁抓得到，於是首頁正在逾時
> 的站也會被判成「沒有 feed」而永不重看。改用目標自己的結果之後，這個判斷也不再依賴 robots
> 是否啟用。

**待探測目標的狀態機**（`discovery_targets.status`）：

| 狀態 | 意義 |
|------|------|
| `pending` | 可探測（或等 `next_probe_at`）——唯一會被探測的狀態 |
| `done` | 已探測且可達；`feeds_found` 可能是 0 |
| `blocked` | robots.txt 有 `Disallow` 規則，或命中 denylist |
| `exhausted` | 連續不可達達 `FEED_DISCOVERY_PROBE_MAX_ATTEMPTS` 次 |
| `rejected` | 管理員封鎖，**永不重新排入** |

重試退避從 `FEED_DISCOVERY_PROBE_RETRY_HOURS` 起逐次加倍，上限 30 天。

**3. 候選審核（candidates）**——`services/discovery_candidates.py`

探測到的 feed URL 進 `discovery_candidates`，帶來源 host、「幾個不同的既有源連到這裡」，以及探測驗證時看到的最新三篇標題（`sample_titles`，清理後存，後台候選卡片以純文字列出，方便不開網站就判斷內容；20261223120000 之前的候選是空陣列）。
`status` 為 `pending` / `held` / `approved` / `rejected` / `imported`。來源評審任務狀態另存在 `source_reviews`，不混入候選 status。候選頁提供「待審核／待複審／已保留」；待複審以最新且未人工處置的有效 AI 評審在伺服器端篩選與分頁，支援當頁批次申請、重試及同意／拒絕 AI 決策。AI 結果以獨立卡片顯示，原始判定與人工最終處置分開保存。另有可收合的「近期收錄」區塊，獨立列出最新 10 個目錄來源及收錄方式；無可靠紀錄的歷史／其他匯入管道明確標示未記錄，詳見 [近期收錄與收錄方式](SOURCE_REVIEW.md#近期收錄與收錄方式)。來源發現於抓取前排除明確留言 feed（含 redirect），避免無效候選與評審成本。

**被拒的候選永不重新提議** —— 而它「本來一定會」回來，因為同一批文章每輪都還連著同一個
feed。所以寫入路徑從不 upsert 覆蓋 `status`，而是先查再插，既有列的更新一律加上
`.eq("status","pending")` 圍欄。拒絕時可勾選一併封鎖整個 host：這會把**該 host 的每一列**都設為 `rejected`（不只是眼前那一列 ——
待探測列以 URL 唯一，一個 host 可能有好幾列），而收割會跳過任何已存在於 `discovery_targets`
的 host，那就是封鎖永久生效的機制，不需要第五張表。

人工核准與入庫由 `promote_discovery_candidate` RPC 在同一交易處理；失敗一起回滾，不留下半提交的核准。舊版留下的 `approved` 仍由 `promote_approved()` 恢復。候選版本與人工覆寫保護 in-flight 模型結果，詳見 [來源評審](SOURCE_REVIEW.md)。

**自動入庫**：`FEED_DISCOVERY_AUTO_PROMOTE_MIN_REFERRERS` 設為 N 時，被 N 個以上不同既有源
連到的候選跳過人工審核直接入庫。**預設 0 = 永不自動**。migration 006 的 trigger 會持續更新
pending 候選的 `referring_feed_count`，所以這個門檻對「事後累積的證據」有反應，而不是看發現
當時的快照。

後台 `source.review.enabled=true` 時，這條 referrer 自動入庫路徑停用，由來源評審政策接管；新結果是否等待人工由 `skip_human_review` 決定，既有人工待覆核不批次放行。

**4. 入庫（promote）**

只寫 `feeds` 的 metadata 並設 `next_fetch_at = now()`，**絕不 inline 抓文章** —— 首次抓文由
既有的 refresh worker 負責（同 `POST /admin/feeds` 的做法）。`feeds.title` 是 NOT NULL 而候選
標題可能為空，此時退回我們自己算出的 host，而不是遠端文字。

**已存在的 feed 只連結、不覆寫。** 候選在佇列裡等待期間，同一個 URL 可能已被手動、由擴充
或由 OPML 匯入。此時入庫只把候選標成 `imported` 並指向既有列，不動它的標題、網站、分類與
標籤 —— 否則一次無害的重複核准就會用抓來的值和空白預設覆蓋掉人工整理過的資料。

核准時選的分類與標籤會一併寫進候選列（`approved_category` / `approved_tags`），與入庫同交易提交。來源 URL 衝突時使用 `INSERT ... ON CONFLICT DO NOTHING` 再讀既有列，避免並發核准覆寫人工整理資料。核准與後台 JSON 匯入的標籤都經 `normalize_tags()`（`services/discovery_candidates.py`）：清理控制字元與方向字元、去掉空白，只差大小寫或全半形的重複（`AI`／`ai`／`ＡＩ`）只留第一個寫法，避免同一個標籤在目錄裡分成兩個篩選。

第三方文字（`title` / `website_url`）寫入前過 `sanitize_text()` / `sanitize_http_url()`：
移除控制字元、零寬字元與 bidi override，並強制 http(s) scheme。詳見 SECURITY.md。

## 3. API 端點

所有端點前綴 `/api`。認證欄位：**公開** = 無需認證；**用戶** = 需 `Authorization: Bearer <Supabase JWT>`，帳號開了兩步驟驗證時 token 必須是 `aal2`，否則回 401 `這個帳號已開啟兩步驟驗證，請先完成驗證`；**Admin** = 瀏覽器需 Supabase Bearer token + `X-Manage-Session`（管理員帳號以自己的驗證器代碼進入後台後取得），外部腳本／擴充仍可單獨使用 `X-API-Key`。帶任一管理登入 header 時絕不回退到 API Key。

### Feeds / Articles（公開）

| Method | 路徑 | 說明 |
|--------|------|------|
| GET | `/feeds` | 列表；支援分頁、`category`、`language`、`tag`（單一 tag，對 `tags` 陣列做 contains）、`search`（`search` 上限 200 字），四個篩選條件彼此 `AND` 疊加；`sort` 為 `newest`（預設，最新收錄）／`articles`（文章最多）／`updated`（最近有新文章，依 `latest_article_at`，還沒有文章的排最後）／`title`（名稱），一律再依 id 決勝讓分頁穩定，其他值回 422 |
| GET | `/feeds/categories` | 所有分類（供 Feed 目錄的分類篩選與偏好設定 UI） |
| GET | `/feeds/languages` | 所有語言（供 Feed 目錄的語言篩選與偏好設定 UI） |
| GET | `/feeds/{feed_id}` | feed 詳情 + 最新 10 篇文章摘要（不存在回 404） |
| GET | `/feeds/{feed_id}/articles` | 該 feed 的完整文章列表，keyset（cursor）分頁（`cursor`／`limit`，上限 100）。帶有效 Supabase token 時，每篇文章一併回傳呼叫者自己的 `is_read`／`is_bookmarked`（收藏類型固定 `favorite`），未登入則兩者皆為 false |
| GET | `/articles/{article_id}` | 單篇可閱讀文章（含來源名稱 `feed_title`）；正文是否回傳依來源政策決定，不可見來源回 404 |
| GET | `/recommendations` | 猜你喜歡（帶 token 時個人化）。**有 rate limit**：每個 client IP 20 requests / 60 秒，獨立配額，超過回 `429` 並帶 `Retry-After`（migration 007 起每次呼叫最多對 `feeds` 做三次資料庫端隨機抽樣，比原本單純的 `.limit()` 貴得多，因此補上；抽樣本身自 migration 018 起是索引範圍掃描，不再是全表排序，見上方第 2 節）|
| GET | `/health` | 健康檢查（compose healthcheck 使用） |

### Search（公開，有 rate limit）

全文搜尋按 publication 的許可內容決定命中與片段，見 [PUBLICATION.md](PUBLICATION.md)。候選索引見第 5 節 `search_vector`（PostgreSQL tsvector + GIN index，`simple` config，漢字與假名切成二元詞，
取代 `%keyword%` 全表掃描）。文章搜尋與 Feed 搜尋是兩個獨立端點，回傳形狀也不同——不是
單一「搜尋全部」端點。兩者各自獨立配額：**每個 client IP 每端點 20 requests / 60 秒**，
超過回 `429` 並帶 `Retry-After`（同 `/recommendations`——每次呼叫都是排序＋對分頁結果算
`ts_headline` 的真實 DB 工作，不能無限制對外開放）。

| Method | 路徑 | 說明 |
|--------|------|------|
| GET | `/search/articles` | 搜尋文章標題／摘要前 500 字／作者（`20261210000300` 起不含正文）。`q`（必填，1–200 字）、`language` 可選、cursor 分頁（`cursor`／`limit`，上限 100，依相關度 `rank` 排序，同分再依日期／id 決勝）。帶有效 token 時每筆帶呼叫者自己的 `is_read`／`is_bookmarked`；`subscribed_only=true` 只搜呼叫者自己訂閱的來源（含已靜音的訂閱，不含封存來源；未登入回 401，cursor 不能跨範圍沿用）；`sort=recent` 改依 `timeline_at` 由新到舊（`search_publications_recent()`，cursor 是時間與 id，不能與相關度排序互相沿用，其他值回 422）；`feed_id=<uuid>` 只搜這一個來源、新的在前（`search_feed_publications()`，含封存來源，忽略 `subscribed_only`／`language`／`sort`；cursor 綁定來源與呼叫者）；每筆附命中摘要片段（`ts_headline`，從 summary／content 中實際命中查詢的那個取；前端把片段裡的 `<b>` 標記轉成以插值輸出的 `<mark>` 醒目顯示，不走 `[innerHTML]`） |
| GET | `/search/feeds` | 搜尋 Feed 名稱／描述，排除已封存來源；每筆附 `latest_article_at`、`last_ok_at`、`last_fetch_result`，前端據此顯示最新一篇的日期與抓取失敗／近期沒有新文章的標示。參數形狀同上 |

### Discover（公開，有 rate limit）

| Method | 路徑 | 說明 |
|--------|------|------|
| POST | `/discover` | 從網址找出候選 feed（不落庫）；每個候選附上驗證時看到的最新文章標題 `sample_titles`（最多 3 筆，略過沒有標題的） |
| POST | `/discover/import` | 抓取並匯入指定 feed URL；留言 feed 回 422，與既有來源內容相同時改訂閱既有來源（見 [SOURCE_MODEL.md](SOURCE_MODEL.md#收錄前的來源身分檢查)） |

兩者各自獨立配額：**每個 client IP 每端點 20 requests / 60 秒**，超過回 `429` 並帶 `Retry-After`。
`url` / `feed_url` 上限 2048 字。

### 個人化（需用戶 token）

| Method | 路徑 | 說明 |
|--------|------|------|
| GET | `/me/feeds` | 我的訂閱，每筆帶呼叫者自己的 `custom_title`／`muted_at`／`folder_id`（見下方「訂閱／已讀／收藏／稍後讀」） |
| GET | `/me/duplicate-feeds` | 我的訂閱中內容重複的配對（`feed_id`／`other_feed_id`／`shared`／`sample`／`other_sample`／`kind`）：只比對呼叫者自己的 normal 訂閱，各取最新 100 篇的 canonical URL，共用至少 5 篇且占較小一方 80% 才列出；`kind` 為 `mirror`（也占較大一方 80%）或 `subset`；最多 200 組 |
| POST | `/me/feeds/{feed_id}` | 訂閱（204） |
| DELETE | `/me/feeds/{feed_id}` | 取消訂閱（204） |
| PATCH | `/me/feeds/{feed_id}` | 設定／清除自訂顯示名稱（`custom_title`）、靜音狀態（`muted`）與／或資料夾（`folder_id`，`null` 代表未分類；204）。欄位互相獨立，只有請求 body 實際帶到的欄位才會被更動；空白字串正規化成清除；未訂閱該 feed、或 `folder_id` 不是自己的資料夾回 404 |
| GET | `/me/folders` | 我的資料夾，依使用者排序 |
| POST | `/me/folders` | 新增資料夾（`name`，1–100 字，連續空白會合併），排在最後；同名（不分大小寫）409，超過 100 個 400 |
| PATCH | `/me/folders/{folder_id}` | 重新命名；不是自己的資料夾 404，同名 409 |
| PUT | `/me/folders/order` | 以完整清單（`folder_ids`）設定順序；漏列、重複或含別人的資料夾回 400，不會只套用一半 |
| DELETE | `/me/folders/{folder_id}` | 刪除資料夾（204），其中的訂閱保留並回到未分類 |
| GET | `/me/mute-keywords` | 我的靜音關鍵字（`id`／`keyword`／`created_at`），依建立時間排序 |
| POST | `/me/mute-keywords` | 新增靜音關鍵字（`keyword`，1–100 字，連續空白合併）；同字（不分大小寫）409，超過 50 個 400 |
| DELETE | `/me/mute-keywords/{keyword_id}` | 移除自己的靜音關鍵字（204） |
| POST | `/me/articles/{article_id}/read` | 標記已讀（204） |
| DELETE | `/me/articles/{article_id}/read` | 標記未讀（204） |
| GET | `/me/reads` | 已讀的 article id 列表，cursor pagination |
| POST | `/me/reads/mark-all` | 批次標已讀：帶 `article_ids` 為明確清單（目前頁面，已被文章上限刪除的 id 會略過，`marked` 只算實際存在的），省略則依 `feed_id`／`before`／`folder_id`／`unfiled` 篩選（明確範圍；`folder_id` 與 `unfiled` 同時給回 422），全部皆空即整個閱讀流全部標已讀。回傳 `{marked}` |
| GET | `/me/stream` | 我的閱讀流：跨所有已訂閱來源的文章時間流，cursor pagination（`cursor`／`limit`，上限 100），可用 `feed_id`／`unread_only` 篩選，`folder_id` 只看自己某個資料夾、`unfiled=true` 只看未分類（兩者同時給回 422，別人的資料夾 id 只會得到空結果），每筆帶 `is_read`／`read_at` |
| GET | `/me/stream/unread-counts` | 總未讀數與各已訂閱來源的未讀數，每個來源帶所在的 `folder_id`（`null` 為未分類）|
| GET | `/me/bookmarks` | 收藏 / 稍後讀（依 `bookmark_type`）最新的 500 筆；舊端點，前端改用下面的分頁版 |
| GET | `/me/bookmarks/page` | 收藏 / 稍後讀的 keyset 分頁，最新收藏在前；`bookmark_type`、`cursor`、`limit`（1–100，預設 50）；cursor 綁定呼叫者與收藏類型；每筆帶來源名稱 `feed_title`（每頁多一次 `feeds` 查詢）與呼叫者自己的 `is_read`（每頁多一次帶 `user_id` 條件的 `user_article_reads` 查詢） |
| POST | `/me/bookmarks/remove-read` | 「移出已讀的」：刪除呼叫者某一類收藏（`bookmark_type`，預設 `read_later`）中自己已讀的文章，回傳 `{ removed }`；分頁掃描自己的收藏（每次 1000 筆）、每 200 個 id 查一次已讀並刪除，每個查詢與刪除都帶 `user_id`；不是整體原子操作，進行中才讀的文章留到下次 |
| POST | `/me/bookmarks/lookup` | body `{article_ids}`（最多 200 個 UUID），回呼叫者在其中有收藏與稍後讀的 id `{favorite, read_later}`；給沒有收藏狀態的列表（我的閱讀）一次查詢一頁 |
| GET | `/me/articles/{article_id}/bookmarks` | 呼叫者自己對單篇文章的收藏狀態 `{favorite, read_later}`；閱讀頁用它取代讀兩份完整清單，文章不存在時回兩個 false |
| POST | `/me/bookmarks` | 加入收藏（204） |
| DELETE | `/me/bookmarks/{article_id}` | 移除收藏（204） |
| GET | `/me/feed-feedback` | 猜你喜歡的持久化回饋清單（`feed_id`／`feedback_type`／`created_at`） |
| PUT | `/me/feed-feedback/{feed_id}` | 設定對該 feed 目前的立場（`liked`／`disliked`／`skipped`，同 feed 只留最新一筆，204） |
| DELETE | `/me/feed-feedback/{feed_id}` | 清除對該 feed 的回饋（204） |
| GET | `/me/preferences` | 取得偏好 |
| PUT | `/me/preferences` | 更新偏好（`preferred_categories` / `preferred_languages` 各上限 50 筆） |
| POST | `/me/import/opml` | 匯入 OPML（檔案上限 5 MiB、單檔最多處理 200 個 outline；每個 client IP 每 10 分鐘 5 個檔案，超過回 `429` 並帶 `Retry-After`）；留言 feed 列入 failed，鏡像來源改訂閱既有來源。不含 `xmlUrl` 的 outline 視為資料夾（巢狀以「 / 」合併成單層名稱），不分大小寫對應既有資料夾或新建；outline 名稱和目錄標題不同時成為自己的 `custom_title`。已有資料夾或自訂名稱的訂閱保留原設定。新收錄來源的目錄標題改取 feed 本身的標題，檔案裡的名稱只當成匯入者的自訂名稱 |
| GET | `/me/export/opml` | 匯出 OPML：資料夾依使用者排序成為父 outline，未分類留在最上層，有自訂名稱時以它命名 |
| GET | `/me/personal-heat` | 個人熱度 snapshot；篩選、完整度與歷史契約見 [NON_AI_INTELLIGENCE.md](NON_AI_INTELLIGENCE.md) |
| GET | `/me/personal-heat/history` | 本人最近的熱度快照索引，最多 100 筆 |
| GET | `/me/personal-heat/history/{snapshot_id}` | 本人快照重新套用目前閱讀權限／訂閱／回饋；非本人或過期回 404 |
| POST | `/me/personal-heat/history/repair` | 補算本人最近至多 20 筆 source-time 證據，保留當時健康觀測 |
| GET | `/me/digest` | 指定日期／IANA timezone 的確定性日報，最多 100 篇，每篇帶呼叫者自己的 `is_read`（一次查詢整天的已讀） |
| GET | `/me/rss` | Bearer 認證的私人摘要 RSS，最多 100 篇 |
| GET／POST／DELETE | `/me/rss/link` | 私人 RSS 訂閱網址：GET 只回是否存在與時間，POST 產生（或換掉）並只在當下回傳 token，DELETE 停用 |
| GET | `/rss/personal/{token}` | 不需要 Authorization 的個人 RSS（最近 50 篇），token 即憑證；格式不符或不存在一律 404，每 IP 每分鐘 30 次 |
| GET | `/me/sync` | 帳號綁定的快照 digest cursor 與有界 authoritative snapshot（快照改變才回 items） |
| POST | `/me/sync/operations` | 離線 intent 的同交易授權／冪等寫入；失權 404，鎖繁忙 503 且保留 queue；見 [CONSUMPTION_SURFACES.md](CONSUMPTION_SURFACES.md) |

日報、RSS、同步契約及同 FastAPI 程序的 `/api/mcp/` 唯讀 MCP 工具見 [CONSUMPTION_SURFACES.md](CONSUMPTION_SURFACES.md)。MCP 使用官方 SDK；提供讀取工具不需要啟用任何 AI 功能。

### Admin（管理 session 或機器 API Key）

批量清理、分組證據、暫存／還原與刪除、待探索管理及六個新 MCP 工具見 [後台清理](ADMIN_CLEANUP.md)。

| Method | 路徑 | 說明 |
|--------|------|------|
| GET | `/admin/feeds` | 分頁列出**全部** feed（含已封存），依 `next_fetch_at` 排序。`archived` 可選 true / false 過濾；`search`（最多 200 字，前後空白忽略）只列名稱或網址包含該文字的 feed（不分大小寫，以 `escape_postgrest_literal` 當作字面值）；`page_size` 預設 50、上限 200 |
| GET | `/admin/cleanup/items` | 來源／文章分組清單、搜尋及狀態；最多 50 筆 |
| POST | `/admin/cleanup/batch` | 1–50 個明確 ID 的預覽、暫存、還原或永久刪除；預設 dry-run，正式刪除走 DATABASE_URL、service_role 與 45 秒交易上限 |
| GET | `/admin/settings/runtime` | 執行設定：每個可在後台修改的環境設定的預設值、API 容器的 `.env` 值、後台覆寫與生效值；修改用 `PUT /admin/settings/runtime.overrides`，見 [GLOBAL_SETTINGS](GLOBAL_SETTINGS.md#執行設定) |
| GET | `/admin/settings/discovery-profile-seeds` | 已儲存的啟用探測方向中，起始網站還沒加入待探測佇列的有哪些（唯讀），見 [GLOBAL_SETTINGS](GLOBAL_SETTINGS.md#升級) |
| GET／PATCH | `/admin/discovery/control` | 查看／暫停／啟用探索；帶 expected_version，部署主開關仍為上限。GET 另回 `backlog`（待審核數、上限、是否因此跳過探測），上限以 `PUT /admin/settings/discovery.backlog` 修改，見 [GLOBAL_SETTINGS](GLOBAL_SETTINGS.md#待審核上限) |
| GET | `/admin/discovery/pending-targets` | 待探索來源及精確總數，最多 50 筆 |
| POST | `/admin/discovery/targets/remove` | 單筆／批次取消待探索 URL，保留 removed 標記 |
| POST | `/admin/feeds` | 批次匯入 feed（JSON）。只寫 metadata 並設 `next_fetch_at = now()` |
| POST | `/admin/feeds/from-url` | 從網址匯入單一 feed（開放 API 入口）。同上，文章交給排程器；留言 feed 回 422，與既有來源內容相同回 409 |
| POST | `/admin/feeds/{feed_id}/refresh` | 重抓該 feed，更新文章、健康度與排程 |
| POST | `/admin/feeds/refresh-due` | 手動跑一批到期佇列（不像 worker 連續消化多批）。`limit` 1–500、`max_concurrency` 1–20，未指定時吃 env 預設 |
| PATCH | `/admin/feeds/{feed_id}/archive` | 封存 |
| PATCH | `/admin/feeds/{feed_id}/unarchive` | 解除封存 |
| GET | `/admin/feeds/categories` | 所有來源（含已封存）的分類與各自的來源數，多的排前面 |
| POST | `/admin/feeds/categories/rename` | `{from, to}` 把某個分類在所有來源改名；改成既有名稱即合併，`to` 留空清除分類。回 `{updated}` |
| GET | `/admin/feeds/tags` | 所有來源（含已封存）的標籤與各自的來源數 |
| POST | `/admin/feeds/tags/rename` | `{from, to}` 把某個標籤在所有來源改名；改成既有標籤即合併（每個來源只留一份），`to` 留空移除標籤。回 `{updated}` |
| GET | `/admin/feeds/unhealthy` | 健康度低於門檻的 feed，差的排前面。`threshold` 預設 50、`limit` 預設 200（上限 1000） |
| GET | `/admin/feeds/archived` | 已封存的 feed，`limit` 預設 200（上限 1000） |
| PATCH | `/admin/feeds/{feed_id}/source` | 更新名稱、分類、標籤、語言、來源角色、signal_group、first_party、正文政策與文章上限覆寫 `article_cap`（100–100000，明確 null 改回全域設定）；名稱與標籤拒絕 null，語言須是 `zh`、`en` 這類代碼（`zh-TW` 收斂成 `zh`），null 清除；回傳管理用來源資料；見 [SOURCE_MODEL.md](SOURCE_MODEL.md) |
| GET | `/admin/feeds/source-health` | 包含沒有近期文章的來源健康快照 |

人工 `/admin/events*`、Story merge 與公開 `/events/{id}` 的契約見 [NON_AI_INTELLIGENCE.md](NON_AI_INTELLIGENCE.md)。`GET /admin/operations` 的佇列、近期工作與失聯／恢復事件見 [BACKGROUND_JOBS.md](BACKGROUND_JOBS.md)。

### Admin — 主動發現（管理 session 或機器 API Key）

| Method | 路徑 | 說明 |
|--------|------|------|
| POST | `/admin/discovery/targets` | 種子網址進待探測佇列。`urls` 1–500 筆、每筆上限 2048 字。單筆失敗進 `rejected` 陣列而不讓整批失敗；已 `rejected` 的 host **不會**被重新排入 |
| GET／POST | `/admin/discovery/starter-seeds` | 內建中文起始來源（`backend/seeds/`）的數量與目前使用中來源數；POST 依 URL upsert 這些來源並把網站種子排進待探測佇列，內容只來自 image 內的檔案 |
| GET | `/admin/discovery/targets` | 分頁列出待探測佇列，可用 `status` 過濾，依證據數排序。`page_size` 上限 200 |
| PATCH | `/admin/discovery/targets/{id}/block` | 永久封鎖該 host（設為 `rejected`）|
| GET | `/admin/discovery/candidates` | 候選審核佇列。`status` 預設 `pending`，另支援 `awaiting_human` 最新待複審視圖；`min_referrers` 可過濾證據數 |
| GET | `/admin/discovery/recent-admissions` | 唯讀近期目錄收錄與方式，獨立於候選分頁；`limit` 預設 10、1–50 |
| POST | `/admin/discovery/candidates/{id}/approve` | 核准入庫，可帶 `category` / `tags`。只寫 metadata，文章交給排程器。已被拒的候選回 **409** |
| POST | `/admin/discovery/candidates/{id}/reject` | 拒絕，可帶 `note`；`block_host=true` 一併封鎖整個網域 |
| GET | `/admin/discovery/sources` | 目錄來源清單 |
| POST | `/admin/discovery/sources` | 新增目錄來源（`kind` 為 `links_page` 或 `opml`），依 `url` upsert |
| PATCH | `/admin/discovery/sources/{id}` | 調整 `enabled` / `interval_hours` |
| POST | `/admin/discovery/sources/reload-defaults` | 從 `backend/seeds/discovery_sources.json` 重新載入預設清單（冪等，不會重設既有列的開關與間隔）|
| POST | `/admin/discovery/run` | 手動跑一輪。`harvest_limit` 1–100、`probe_limit` 1–200、`max_concurrency` 1–10、`directory_limit` 1–20，未指定時吃 env 預設。**`FEED_DISCOVERY_ENABLED=false` 時回 503** |
| GET | `/admin/operations` | 私有 worker heartbeat 與近期執行；`limit` 1–100，預設 20；另含各 kind 最近一次 run（`latest_runs`）與 worker 實際解析的排程設定（`worker_config`，含 `ARTICLE_RETENTION_ENABLED`），及 `article_ttl_24h` 最近 24 小時成功排程刪除／平均到期延遲；見 [Worker 監控](CRAWLER_OPERATIONS.md#worker-監控) |
| GET | `/admin/operations/ingest` | 最近 24 小時或 7 天新增文章最多、新文章佔用空間最多（`top_bytes`，每筆附 `new_article_bytes`）與版本更新最多的來源，以及對全部來源計算的超標總數與清單，只供觀察；`limit` 1–50、預設 10；`hours` 24 或 168、預設 24；見 [來源入庫量與版本異常](CRAWLER_OPERATIONS.md#來源入庫量與版本異常) |
| GET | `/admin/settings` | 共用全域設定與版本，包含探測方向、來源評審、article cap 與 TTL 政策 |
| PUT | `/admin/settings/{key}` | 型別驗證與版本比對的設定儲存，衝突回 409 |
| GET | `/admin/source-reviews` | 有界評審列表，可依 `candidate_id` 過濾 |
| POST | `/admin/source-reviews/latest` | 批次讀取 1–50 個 `candidate_ids` 各自最新的評審摘要，沒有評審者省略；沿用管理認證 |
| POST | `/admin/source-reviews/candidates/{id}/request` | 申請候選評審，不 inline 抓取 |
| POST | `/admin/source-reviews/batch/request` | 批次申請／明確重試 1–50 個候選，逐筆回報部分失敗，管理認證只執行一次 |
| POST | `/admin/source-reviews/batch/resolve` | 批次人工覆核 1–50 個最新待複審結果，逐筆回報；鎖內檢查版本與狀態 |
| GET | `/admin/source-reviews/usage` | 付費請求計數、成本與未知／暫停狀態，不含原始 payload |
| GET | `/admin/source-reviews/{id}` | 讀取有界評審資料包與結果，不簽發租約 |
| POST | `/admin/source-reviews/{id}/judgment` | 人工同意／不同意 AI；同意由伺服器推導最終處置，不同意必須與 AI 不同 |
| POST | `/admin/source-reviews/batch/judgment` | 1–50 筆逐項採納／推翻各自 AI 決策，保留部分失敗結果 |
| POST | `/admin/source-reviews/{id}/resolve` | 明確人工通過／拒絕／保留 |
| POST | `/admin/source-reviews/{id}/retry` | 明確重新評審，不解除人工覆寫 |

管理評審 MCP `/api/admin/mcp/` 使用獨立專用機器 key 或本服務發出的窄權限 OAuth token；普通管理 key／Supabase JWT／管理 session 不可替代。工具與 ChatGPT Web 設定見 [SOURCE_REVIEW.md](SOURCE_REVIEW.md#管理-mcp-與權限)。
| GET | `/admin/retention/stats` | 文章分類計數、表／索引／資料庫 bytes 快照 |
| GET | `/admin/retention/history` | 每日容量歷史與實際時間平均成長率；`days` 1–90、預設 30；見 [容量歷史](CRAWLER_OPERATIONS.md#每日容量歷史) |
| GET | `/admin/retention/tables` | 每表 heap／TOAST／index、live／dead tuples 與 vacuum 的即時快照，以及相鄰每日採樣的 INSERT／UPDATE／DELETE 增量（統計重設時為 null）；`days` 1–90、預設 7；見 [每表容量與 MVCC 觀測](CRAWLER_OPERATIONS.md#每表容量與-mvcc-觀測) |
| POST | `/admin/retention/run` | 預設 dry-run 的正文縮減；`retention_days` 7–3650、`limit` 1–1000，明確 `dry_run=false` 才套用 |
| POST | `/admin/retention/article-cap/run` | 預設 dry-run 的每來源文章上限；`max_per_feed` 100–100000（預設 `article.cap`，只套用到沒有覆寫的來源）、`limit` 1–1000（預設 500），明確 `dry_run=false` 才刪除；開關只控制排程；見 [每來源文章上限](CRAWLER_OPERATIONS.md#每來源文章上限) |
| POST | `/admin/retention/article-ttl/run` | 預設 dry-run 的完整文章 TTL；`days` 1–3650（預設 `article.ttl`，14 天）、`limit` 1–1000（預設 500），明確 `dry_run=false` 才永久刪除；開關控制自動排程與 TTL 入庫政策，停用時仍可手動執行；回傳到期／保護／本批候選與已讀影響，見 [文章到期刪除](CRAWLER_OPERATIONS.md#文章到期刪除ttl120) |
| GET | `/admin/maintenance/plan` | 容量／配額／等級、14 天平均淨成長與預估到達配額天數、兩張高 churn 表的大小／dead tuples／Autovacuum 觸發門檻、最近 20 筆維護紀錄；`measure=true` 才以 `DATABASE_URL` 執行 `pgstattuple_approx` 並回報可重用空間與 VACUUM FULL 條件；見 [資料庫維護](CRAWLER_OPERATIONS.md#後台量測與人工-vacuum) |
| POST | `/admin/maintenance/runs` | body `{table, action}`，`table` 限 `articles`／`article_revisions`，`action` 為 `vacuum` 或 `vacuum_full`；回 202 後背景執行。沒有 `DATABASE_URL` 回 503；FULL 未啟用、條件不符或已有作業執行中回 409 與 `detail.reasons` |
| GET | `/admin/discovery/stats` | 各狀態的計數 |

## 4. 前端路由

前後台是兩棵獨立的路由樹，掛在兩個不同的 layout 下。前台完全不知道後台存在——
公開導覽列沒有任何通往 `/manage` 的連結。

### 前台（`PublicLayout`）

| 路徑 | 元件 |
|------|------|
| `/` | `feed-list`（沒有任何篩選卻沒有結果時說明目錄還沒有信息源，並連到發現頁；持續抓取失敗或近期沒有文章的來源，卡片的文章數旁標出「抓取失敗」／「近期沒有新文章」（與我的訂閱同一套判斷，滑過看說明）；搜尋、分類、語言、標籤、排序（最新收錄／文章最多／最近有新文章／名稱，「清除條件」不重設；卡片在文章數旁顯示最新一篇的日期）與頁碼寫在網址 `?q=&category=&language=&tag=&sort=&page=&size=`，從來源頁返回或登入後回到同一頁目錄）|
| `/feeds/:id` | `feed-detail`（分頁標題是來源名稱；中繼資料列顯示最新一篇的日期（`latest_article_at`，舊 API 沒有時用列表第一篇的發布或抓到時間）；來源已封存、持續抓取失敗或近期沒有文章時，標題下方以提示說明（與我的訂閱卡片同一套判斷，停止更新的來源只對訂閱者建議取消訂閱）；「複製 feed 網址」把來源的 feed 網址複製到剪貼簿，方便貼到其他 RSS 閱讀器（不是 http(s) 網址時不顯示）；分類、語言與標籤連到依它們篩選的信息源目錄（`/?category=`、`/?language=`、`/?tag=`）；「在這個來源裡搜尋」連到 `/search?feed=`；「快捷鍵」按鈕或 `?` 顯示這一頁的快捷鍵說明（Esc 關閉）；登入後焦點在某列標題時 `m` 切換已讀、`f` 切換收藏（與我的閱讀相同）；文章區可勾「隱藏已讀」，只顯示已載入列中的未讀（只影響這一頁的顯示，返回記憶與上一篇／下一篇仍含全部；都讀過時顯示說明）；已訂閱時「在我的閱讀中看」旁顯示這個來源的未讀數（與導覽列同一份統計）；已訂閱且這個來源有未讀（未讀數或已載入的列）時，文章區標題旁有「這個來源全部已讀」（確認後以 `POST /me/reads/mark-all` 的 `feed_id` 範圍標記，包含未載入的；畫面上的列一併標成已讀並通知我的閱讀）；已訂閱時多一個「在我的閱讀中看」，連到只看這個來源的我的閱讀；從站內其他頁面進來時「返回」回到上一頁，直接開啟時仍是「返回信息源」；打開文章再用返回（瀏覽器返回／前進）回來時，10 分鐘內同一位讀者會看到原本已載入的每一頁文章；從連結或導覽列進來一律重新載入，捲動位置由路由器還原，來源資訊在背景重新整理；文章列表可用 `j`／`k` 在標題間移動焦點，Enter 打開）|
| `/articles/:id` | `article-reader`（分頁標題是文章標題；從站內其他頁面進來時，「返回」回到上一頁並保留列表與捲動位置；直接開啟時仍是「返回信息源」。文章在「我的閱讀」已載入的列表裡時，底部顯示上一篇／下一篇，`j`／`k` 也能切換；讀到已載入的最後一篇而時間流還有下一頁時，會用同樣的篩選先載入下一頁，下一篇不會停在頁尾；下一篇已讀時另外顯示「下一篇未讀」，`n` 直接跳過已讀的文章，切換時取代瀏覽紀錄，所以返回仍回到我的閱讀；文章不在我的閱讀裡、而是從信息源頁、收藏／稍後閱讀、每日閱讀或搜尋的文章結果打開時（未登入也一樣），上一篇／下一篇與 `j`／`k`／`n` 改走那個列表已載入的文章（列表以導覽 state 傳給文章頁，從分享連結或其他頁面打開則沒有），讀到信息源頁、收藏列表或搜尋結果已載入的最後一篇而還有下一頁時，文章頁先把下一頁載入記住的列表，返回時那些列也在；返回時信息源頁與搜尋結果的列也顯示剛讀過的已讀狀態；已讀也經由閱讀流標記，列表與未讀數同步更新。打開時標為已讀，登入後可「標為未讀」（`m`），`s` 切換稍後讀；標題下方顯示來源名稱與估計閱讀時間，作者名稱連到在這個來源裡以片語搜尋該作者（`/search?q="作者"&feed=`）；`v` 新分頁開原文、`f` 切換收藏、`u` 返回列表（直接開啟時到信息源頁）；A−／A+ 或 `-`／`+` 調整正文文字大小（四段，存在瀏覽器的 localStorage），「黑體」把正文從明體改成黑體（同樣存在 localStorage，離線文章頁共用）；`?` 或頁尾的「快捷鍵」顯示這頁的快捷鍵（未登入時只列不需帳號的）；正文的圖片延遲載入，外部連結開新分頁，圖片與連結的相對網址以原文網址補成絕對網址，延遲載入網站放在 `data-src` 等屬性的圖片網址會搬到 `src`，嵌入的影片播放器（無法直接顯示）改成「嵌入內容：網域」的連結；頁尾的「分享」在有系統分享選單的裝置（手機、安裝的 App）打開分享選單，其他瀏覽器改為「複製連結」，分享的是原文網址；讀到一半離開的文章，再打開時標題下方提供「從上次讀到的地方繼續」（知道篇幅時一併顯示剩約幾分鐘），視窗頂端有一條隨捲動填滿的進度條，讀到的位置依讀者與文章存在瀏覽器的 localStorage，最多 200 篇，讀完或還在開頭的不保留，登出時刪除這位讀者的全部位置；我的閱讀、收藏、信息源頁、搜尋與每日閱讀的列表會在這些文章標上「讀到 N%」）|
| `/recommendations` | `recommendations`（一次一張卡片；文章數旁顯示最新一篇的日期；持續抓取失敗或近期沒有文章的來源，文章數旁標出與目錄相同的提示；這一批與看到第幾張留在分頁的記憶體裡 30 分鐘，從「看詳細」返回接著同一張，不另外發推薦請求；換帳號或過期後重新取一批；卡片下方列出該來源最新 3 篇文章的標題（每個來源只抓一次，並預先抓下一張的，抓不到就不顯示）；按過喜歡／不喜歡／跳過之後，頁首下方顯示剛才的動作與「復原」（快捷鍵 `z`），回到那一張並把該來源的回饋恢復成按之前的狀態（原本沒有回饋就清除，登入時一併刪除伺服器上的那筆）；只能復原最近一次，換新的一批後不能復原）|
| `/discover` | `discover`（`?url=` 只預先填入網址，不會自動發出探測；每張候選卡列出這個 feed 最近的文章標題，匯入前就能判斷內容；匯入後顯示「在我的閱讀中看」與來源頁連結）|
| `/search` | `search`（文章／來源兩個分頁，各自獨立分頁與篩選；分頁標題是「搜尋「字詞」」，瀏覽紀錄分得出每次搜尋）；搜尋條件寫在網址 `?q=&tab=feeds&lang=&mine=1&sort=recent`（文章分頁的排序選單：依相關度／最新優先；`feed=<id>` 從信息源頁的「在這個來源裡搜尋」進來，只搜那個來源，顯示來源名稱與「搜尋全部來源」，此時不顯示排序與只搜訂閱），返回、重新整理或分享連結都會重跑同一個搜尋；新關鍵字新增一筆瀏覽紀錄，切換分頁與篩選只取代目前這筆；`mine=1` 在沒登入時改搜全部來源；打開結果再用返回（瀏覽器返回／前進）回來時，10 分鐘內同一位讀者、同一個搜尋會直接顯示原本已載入的每一頁結果；從連結或導覽列進來一律重新搜尋；搜尋框下方說明語法（多個詞全部符合、引號片語、`-` 排除、`or`），以 `aria-describedby` 連到輸入框；還沒輸入關鍵字時列出這個瀏覽器最近送出的 8 個搜尋（存在 localStorage，不分大小寫去重，按一下重跑，「清除」或登出時刪除）；文章與來源結果的標題標出搜尋的字詞（引號片語整段、`-` 排除的與 `or` 不標，不分大小寫的字面比對，英文詞形變化可能標不到）；文章結果的來源名稱連到信息源頁；來源結果每列有「訂閱」（已訂閱時顯示「已訂閱」；未登入先到登入頁，登入後回到這個搜尋並完成訂閱）；文章列表可用 `j`／`k` 在標題間移動焦點，Enter 打開；「快捷鍵」按鈕或 `?` 顯示這一頁的快捷鍵說明；登入後文章結果每列有收藏與已讀切換按鈕，焦點在標題時 `f`／`m` 也可切換（失敗時復原；未登入不顯示） |
| `/login` | `login`（密碼正確且帳號開了兩步驟驗證時，接著要求驗證器的 6 位數代碼；已登入但這次還沒輸入代碼的 session 也直接顯示這一步）|
| `/me/stream` | `reading-stream`（主要閱讀入口——聚合所有已訂閱來源的文章時間流，見下；篩選寫在網址 `?feed=&folder=&unread=1&hide=read&mode=heat`，從文章返回、重新整理都保留，切換篩選取代目前的瀏覽紀錄；時間流在日期改變處標出「今天／昨天／日期」（近期熱度沒有）；每列的來源名稱連到信息源頁；每列可直接加入或移出稍後讀（快捷鍵 `s`），列上的狀態由 `POST /me/bookmarks/lookup` 依新出現的列查詢；五分鐘內載入過同一組篩選時，回到頁面沿用已載入的所有頁，只重新整理未讀數，`r` 與重新整理按鈕一律重載；勾選「捲過自動已讀」（預設關閉，存在瀏覽器）後，往下捲出畫面頂端的未讀列約一秒後合併成一次 `POST /me/reads/mark-all` 標為已讀，離開頁面時立即送出；從未出現在畫面上的列不算，「隱藏已讀」開著時不自動標記；有未讀時分頁標題是「(12) 我的閱讀」，超過 999 顯示 999+，隨標記已讀即時更新）|
| `/me/feeds` | `my-feeds`（來源管理：依資料夾分組的訂閱清單、資料夾管理、需要留意的來源、內容重複的訂閱、OPML；不再是主要閱讀入口。每個未靜音的來源與每個資料夾都有「閱讀」連到只看它的我的閱讀；「只看這些來源」寫在網址 `?only=attention` 或 `?only=duplicates`，從來源頁返回仍套用；清單上方的「篩選來源」依名稱（自訂名稱優先）或網址即時篩選、不分大小寫，Esc 清除，文字寫進網址的 `?q=`（從來源頁返回仍保留，切換帳號時清除）；旁邊的排序選單可選依訂閱順序、依名稱或未讀多的在前（作用於每個資料夾內，寫在網址 `?sort=name|unread`，與 `only` 並存）；任何一種篩選開著時，沒有符合來源的資料夾整個隱藏）|
| `/me/bookmarks` | `bookmarks`（收藏／稍後閱讀兩個分頁；在稍後閱讀時網址帶 `?tab=later`，從文章返回仍在同一個分頁；返回時 10 分鐘內先顯示原本已載入的列，再於背景用一次請求重新讀回（最多 100 筆），期間在別處移除的收藏會消失；文章頁移除收藏時也同步更新記住的列表；已讀的文章標題變淡，打開文章時記住的列表先標成已讀，背景重讀後以伺服器為準；「快捷鍵」按鈕或 `?` 顯示這一頁的快捷鍵說明；每列有已讀切換按鈕，焦點在標題時按 `m` 也可切換（失敗時復原）；稍後閱讀有已讀的列時顯示「移出已讀的」，確認後移出全部已讀的稍後讀（含未載入的）並重新讀取；文章列表可用 `j`／`k` 在標題間移動焦點，Enter 打開）|
| `/me/digest` | `daily-digest`（登入後的每日摘要；前一天／後一天切換（快捷鍵 `[`／`]`，輸入框內不攔截），不能選未來的日期；選的日期與改過的時區寫在網址 `?day=&tz=`，從文章返回仍是同一天（今天與瀏覽器時區不寫入）；摘要以純文字預覽顯示，來源名稱連到信息源頁；每篇前面標出日報時區的時間；瀏覽器返回時 10 分鐘內直接顯示同一天的列表、不重新請求；文章列表可用 `j`／`k` 在標題間移動焦點，Enter 打開；已讀的文章標題變淡，打開時就標成已讀；可勾「隱藏已讀」只顯示未讀（只影響畫面，返回記憶與上一篇／下一篇仍含全部；都讀過時顯示說明）；「快捷鍵」按鈕或 `?` 顯示這一頁的快捷鍵說明；每列有已讀切換按鈕，焦點在標題時按 `m` 也可切換（失敗時復原）；有未讀時可按「這天全部已讀」一次標記（`POST /me/reads/mark-all` 帶當天未讀的 id，失敗時還原））|
| `/me/offline` | `offline-reading`（PWA 離線閱讀：本機快取的最近 100 篇摘要、離線標記排隊，見 [行動裝置閱讀出口](CONSUMPTION_SURFACES.md#行動裝置閱讀出口pwa)；列表可用 `j`／`k` 在標題間移動焦點，Enter 打開；登入中時焦點所在的列可用 `m`／`f`／`s` 切換已讀、收藏與稍後讀；「快捷鍵」按鈕或 `?` 顯示快捷鍵說明）|
| `/me/offline/:id` | `offline-article`（單篇離線摘要，連線時連到 `/articles/:id`；與閱讀頁共用 A−／A+ 文字大小；底部顯示離線列表中的上一篇／下一篇，`j`／`k` 也能切換，切換時取代瀏覽紀錄；`u` 回到離線閱讀）|
| `/me/security` | `account-security`（帳號安全：開啟兩步驟驗證時顯示 QR code 與金鑰、輸入第一個代碼完成；已開啟時可確認後關閉）|
| `/me/preferences` | `preferences`（猜你喜歡的分類與語言權重、靜音關鍵字；「這個瀏覽器」一區集中只存在本機的設定與紀錄：捲過自動已讀、正文黑體、最近搜尋與讀到一半的位置的筆數與清除）|
| `**` | 轉回 `/` |

### 後台（`AdminLayout`，`canMatch: [adminGuard]`）

側邊欄依用途分成「狀態」「信息源」「探索」「設定」四組；寬度 768–1023px 改成只有圖示的窄欄，組與組之間以分隔線區分。「候選審核」旁顯示待審核候選數（讀 `/admin/discovery/stats` 與待複審的總數，換頁時重讀、最多每 10 秒一次；讀不到時不顯示、不跳錯誤）。

| 路徑 | 元件 | 內容 |
|------|------|------|
| `/manage/login` | `admin-unlock` | 進入後台：未登入時先用帳密登入，接著一律輸入這個帳號驗證器的 6 位數代碼；已登入的管理員直接到代碼這一步；沒有開兩步驟驗證的管理員帳號導向「帳號安全」，沒有權限的帳號顯示無權限；獨立於後台 guard |
| `/manage` | → `/manage/dashboard` | |
| `/manage/dashboard` | `admin-dashboard` | 自動探索開關、發現統計、排程器狀態（含最近 24 小時 TTL 刪除與平均延遲）、手動觸發一輪、健康度警示 |
| `/manage/storage` | `admin-storage` | 文章儲存量、每日容量趨勢、來源入庫量與各表用量、每來源文章上限設定與預覽、TTL 開關／天數／預覽與確認刪除、資料庫容量等級／預估、各表 Autovacuum 狀態、量測可重用空間與人工 VACUUM |
| `/manage/candidates` | `admin-candidates` | 候選審核：待審核／待複審／已保留分頁標出各自總數（待複審是待審核的一部分）；每張卡片先顯示 AI 建議與理由，信心、品質等指標與判斷依據收在「評審指標與依據」裡 |
| `/manage/feeds` | `admin-feeds` | 使用中 / 已封存 / 健康度偏低；使用中分頁上方可依名稱或網址搜尋（按搜尋或 Enter 從第 1 頁重讀，Esc／清除回到全部） |
| `/manage/cleanup` | `admin-cleanup` | 相似來源／文章分組與批量暫存、還原、刪除 |
| `/manage/pending-sources` | `admin-pending-sources` | 待探索來源、重試時間與單筆／批次移除 |
| `/manage/frontier` | `admin-frontier` | 種子網址、待探測佇列與封鎖、目錄來源 |
| `/manage/import` | `admin-import` | 單一網址匯入、JSON 批次匯入 |
| `/manage/discovery-profiles` | `admin-settings`（`section: profiles`）| 探測方向：新增／編輯擷取方向、起始網站與名額，列出尚未加入待探測佇列的起始網站 |
| `/manage/source-review` | `admin-settings`（`section: review`）| AI 來源評審：引擎、門檻、預算、樣本數與收錄規準 |
| `/manage/settings` | → `/manage/discovery-profiles` | 舊網址 |
| `/manage/runtime` | `admin-runtime` | 執行設定：可在後台覆寫的執行期設定，留空沿用 `.env`，見 [執行設定](GLOBAL_SETTINGS.md#執行設定) |
| `/manage/admins` | `admin-admins` | 管理員名單（標出固定管理員、自己、誰還沒開兩步驟驗證），以 Email 加入既有帳號、確認後移除 |
| `/manage/mcp-authorize` | `admin-mcp-authorize` | 管理員確認 ChatGPT 來源評審 OAuth 授權；登入回跳保留 request |
| `/manage/mcp-connections` | `admin-mcp-connections` | 授權期限、使用狀態與撤銷 |

前台的帳號選單與行動版選單在帳號有後台權限時顯示「後台」（讀 `GET /manage/auth/access`，每個帳號登入後問一次）。
`adminGuard` 等待 Supabase session 還原，再檢查目前帳號／登入 session 綁定的管理 session。
真正授權仍在後端：只允許管理員帳號（`MANAGE_OWNER_USER_ID` 或 `admin_users`）、已完成兩步驟驗證（`aal2`）的有效 Supabase session 與未過期的管理 session。
`/admin` 前端入口已移除，不設舊入口轉址。管理 token 只存該分頁的 sessionStorage；登出後台會撤銷伺服器 session。

註冊頁與 `AuthService.signUp` 已移除，Driftread 只提供既有帳號帳密登入。Supabase Auth 由其他應用共用，未修改專案全域註冊設定。

### 後台登入 API

| Method | Path（`/api` 前綴） | 說明 |
|--------|---------------------|------|
| GET | `/manage/auth/access` | 回 `{is_admin}`：登入帳號是否為管理員（`MANAGE_OWNER_USER_ID` 或 `admin_users`），只決定前台要不要顯示「後台」；每 IP 每 60 秒 30 次，`Cache-Control: no-store` |
| GET | `/manage/auth/admins` | 管理員名單：`user_id`、`email`、`owner`（`MANAGE_OWNER_USER_ID`）、`has_mfa`、`created_at`、`is_me`；只接受後台管理 session，不接受 `ADMIN_API_KEY` |
| POST | `/manage/auth/admins` | body `{email}`，把已存在的永久帳號加入 `admin_users`（不分大小寫）；找不到 404、已是管理員 409；每 IP 每 60 秒 20 次；只接受後台管理 session |
| DELETE | `/manage/auth/admins/{user_id}` | 移除管理員，同時刪掉對方的管理 session、撤銷對方的來源評審 OAuth grant；固定管理員與自己不能移除（400）；只接受後台管理 session |
| POST | `/manage/auth/elevate` | 管理員帳號、`aal2` 的 Supabase session，且 JWT `amr` 有 5 分鐘內的 `totp`，才回傳 8 小時有效的管理 token；帳號沒開兩步驟驗證回 403、代碼太舊回 401；每 IP 每 60 秒 10 次 |
| POST | `/manage/auth/logout` | 帶已驗證管理員的登入 token，撤銷同 Supabase session 的全部管理 sessions 與來源評審 OAuth grants；`X-Manage-Session` 可省略或已過期 |

驗證碼的檢查與錯誤次數限制由 Supabase Auth 負責。管理 session 綁定取得它的 Supabase session；之後每個後台請求都重新確認帳號仍是管理員、session 仍是 `aal2` 且仍存在。資料庫缺設定或失敗一律拒絕管理登入，不授予降級 session。

### 來源評審 OAuth

OAuth discovery 在 origin 的 `/.well-known/oauth-authorization-server` 與 `/.well-known/oauth-protected-resource/api/admin/mcp`，不在 `/api` 前綴下。以下端點仍以 `/api` 為前綴；grant 操作只接受瀏覽器管理 session，不接受普通管理機器 key。

管理 MCP OAuth bearer 驗證每 IP 每 60 秒最多 60 次，進資料庫前限制每 process 最多 4 個並發，獨立執行緒池；超額回 429／Retry-After，不排隊。

| 方法 | 路徑 | 說明 |
|------|------|------|
| POST | `/review-oauth/register` | 有界 public-client DCR，只允許官方 ChatGPT callbacks |
| GET | `/review-oauth/authorize` | 驗證 client／redirect／resource／scope／S256 後轉向後台同意頁；忽略不識別附加參數，query 最多 8,192 bytes／20 欄位，拒絕重複鍵 |
| POST | `/review-oauth/token` | 有界 form 的 code 交換／refresh 輪替，不接受其他 grant type |
| POST | `/review-oauth/revoke` | RFC 7009，持有本 client token 可撤銷其 grant |
| GET／POST | `/review-oauth/consent/{request_id}` | 管理員＋管理 session 讀取／明確同意或拒絕 |
| GET | `/review-oauth/grants` | 管理員授權歷史、到期與撤銷狀態 |
| PATCH | `/review-oauth/grants/{id}` | 管理員＋管理 session 修改本人有效連線期限；含時區未來日期或明確 null 永久，不恢復過期／撤銷授權 |
| DELETE | `/review-oauth/grants/{id}` | 撤銷本人來源評審 grant（含永久授權） |

權限、保存與客戶端契約集中在 [SOURCE_REVIEW.md](SOURCE_REVIEW.md#chatgpt-web-oauth100)。

### 佈景主題

深色為預設（Offbeat 的原生形態），淺色以 Nord Snow Storm 當表面、Polar Night 當文字，
刻意不使用純白。優先序：`:root`（深）→ `@media (prefers-color-scheme: light)`（僅在
使用者未明確選擇時）→ `:root[data-theme='light'|'dark']`（使用者選擇，永遠最優先）。
選擇存在 `localStorage['driftread_theme']`，並由 `index.html` 的 inline script 在
first paint 前套用，避免淺色使用者每次載入都閃一下深色。

前端設定在 `frontend/src/environments/`：`apiUrl` 正式為 `/api`（走 nginx 代理，不需要 runtime
注入，各部署都一樣）。`supabaseUrl` / `supabaseAnonKey` 供瀏覽器端 Supabase Auth 使用（**anon
key，不是 service_role**），repo 內留空，只作為本地 `ng serve` 未過 Docker 時的 fallback。

容器裡的真實值走 **runtime config**，不是編進 bundle：`frontend` 容器啟動時，
`docker-entrypoint.d/15-render-driftread-env.sh` 把 `SUPABASE_URL` / `SUPABASE_ANON_KEY` 兩個
環境變數渲染進 `env.js`；`index.html` 在 Angular bundle 之前以一般（非 module）`<script>` 載入
它，寫進 `window.__env`；`AuthService` 透過 `services/runtime-config.ts` 讀取，缺值時才退回
`environment.ts`。因此官方 GHCR frontend image 不需要自建，只要 compose 帶上這兩個環境變數即可
讓登入 / 訂閱 / 已讀 / 收藏 / 稍後讀生效。見 [README 的說明](../README.md#前端-supabase-設定是-runtime-決定的)。

## 5. 資料表

由 `backend/migrations/*.sql` 定義，全部位於專屬 `driftread` schema。後端啟動時
`migrate.py` 自動套用（以 `driftread._migrations` 表追蹤）。migration 010 負責把既有
`public` objects 原地搬入專屬 schema，同時設定 Data API exposure、grants 與 RLS。

**資料回填**（非 schema 變更）走 `backend/backfill.py`，在 migration 之後由同一個 lifespan 呼叫，記在同一張 `driftread._migrations` 表。放在 Python 而非 SQL 是因為它需要解析器自己的 `html.unescape()` 語意（2231 個具名實體、C1 的 Windows-1252 代換、單次掃描），在 PL/pgSQL 重寫過一版，每一輪 review 都會冒出新的不一致——直接呼叫解析器才不會漂移。

| 表 | 來源 migration | 內容 |
|----|----------------|------|
| `article_cleanup_tombstones` | 20261018033131 | 私有 feed＋URL 刪除標記，防止文章重新入庫；同 migration 新增 `articles.staged_at` 與 discovery target 的 `removed` 狀態，見 [後台清理](ADMIN_CLEANUP.md) |
| `article_ttl_reingest_guard` | 20261030010000 | 每來源一列、最多 1000 個無日期／未來日期 TTL 刪文 URL hash；RLS 零 policy、service-only，TTL 停用時忽略，來源刪除時 cascade；見 [文章到期刪除](CRAWLER_OPERATIONS.md#文章到期刪除ttl120) |
| `app_settings` | 20261008034852 | service-only 的型別化版本設定；`discovery.control`、`discovery.profiles`、`source.review`、`article.cap`、`article.ttl`，見 [全域設定](GLOBAL_SETTINGS.md) |
| `db_maintenance_runs` | 20261210070000 | 管理員執行的 VACUUM／VACUUM FULL 紀錄：表名、動作、狀態、原因碼、前後大小、SQLSTATE；部分唯一索引限一筆 `running`；RLS 零 policy、service-only，保留 180 天；見 [資料庫維護](CRAWLER_OPERATIONS.md#後台量測與人工-vacuum) |
| `manage_login_state` / `manage_sessions` | 20261012020000 | `manage_login_state` 是舊 Telegram OTP 的狀態，已不再讀寫；`manage_sessions` 存管理 token SHA-256 hash；RLS 無 policy，所有 Data API roles（含 service_role）均撤銷存取，只由 backend 直連 PostgreSQL 使用 |
| `admin_users` | 20261223140000 | `MANAGE_OWNER_USER_ID` 以外的管理員帳號（`user_id`、`created_at`、`created_by`），在後台「管理員」頁新增與移除；RLS 無 policy，所有 Data API roles 均撤銷存取，只由 backend 直連 PostgreSQL 讀取 |
| `review_oauth_registration_key` / `review_oauth_clients` / `review_oauth_requests` / `review_oauth_grants` / `review_oauth_codes` / `review_oauth_tokens` | 20261014010000 | 持久 DCR 簽名金鑰、管理員同意後保留的 ChatGPT client、待同意請求、窄權限 grant 與 token hash／重放 fencing；grant／refresh 的 null 到期表示管理員明確設定永久，access 仍短效；匿名 DCR 不新增 client 記錄；RLS 零 policy，撤銷所有 Data API roles，僅 privileged DATABASE_URL 使用 |
| `feeds` | 001 + 003 + 005 + 006 | RSS 源本體（title / url / category / tags / language / archived_at…）＋健康度欄位 `consecutive_failures`、`last_failure_at`、`last_failure_reason`、`health_score`＋排程欄位 `next_fetch_at`、`fetch_interval_minutes`、`etag`、`last_modified`＋收割游標 `last_harvested_at`、`next_harvest_at`＋`search_vector`（020，generated tsvector，供全文搜尋）＋文章上限覆寫 `article_cap` 與淘汰水位線 `article_cap_evicted_through`（20261022120000） |
| `articles` | 001 + 005 | 快取文章，`feed_id` 外鍵 cascade delete。唯一鍵在 005 從全域 `UNIQUE(url)` 改為 `UNIQUE(feed_id, url)`。**`content` 存 HTML、`summary` 一律存純文字**（舊資料列由 `backfill.py` 回填，見下）＋`search_vector`（020，generated tsvector，供全文搜尋；`20261210000300` 起只含標題＋摘要前 500 字元＋作者，不含正文） |
| `user_feeds` | 002 + 021 + 022 + 20261211010000 | 訂閱關係＋`custom_title`（021，該使用者對這個訂閱的自訂顯示名稱，NULL 代表沿用 feed 原本的 title；只在這段 (user, feed) 關係內生效，不寫回 `feeds.title`）＋`muted_at`（022，靜音時間戳，NULL 代表未靜音；`list_reading_stream`／`reading_stream_unread_counts` 排除已靜音的訂閱，`GET /me/feeds` 與取消訂閱不受影響）＋`folder_id`（20261211010000，使用者自己的資料夾，NULL 代表未分類；複合外鍵 `(user_id, folder_id)` → `user_folders(user_id, id)`，刪除資料夾時只清 `folder_id`） |
| `user_folders` | 20261211010000 | 使用者自己的資料夾：名稱（1–100 字，`(user_id, lower(btrim(name)))` 唯一）、排序 `position`；RLS owner policy，與其他使用者表相同只給 `authenticated` 自己的列，後端用 service_role 並在應用層加 `user_id` 條件；使用者刪除時一併刪除 |
| `user_rss_links` | 20261223150000 | 私人 RSS 訂閱網址：每個帳號一列，只存 token 的 SHA-256（唯一）、`created_at`、`last_used_at`（最多每小時更新一次）；RLS 開啟、沒有 policy，anon／authenticated 無權限，只給 service_role；使用者刪除時一併刪除 |
| `user_mute_keywords` | 20261211100000 | 使用者自己的「我的閱讀」靜音關鍵字（1–100 字，`(user_id, lower(keyword))` 唯一）；`list_reading_publications`／`list_reading_publications_by_folder`／`reading_stream_unread_counts` 以 `strpos(lower(title), lower(keyword))` 排除命中的文章，`mark_reading_stream_read` 刻意不排除；RLS owner policy，後端用 service_role 並在應用層加 `user_id` 條件；使用者刪除時一併刪除 |
| `user_article_reads` | 002 | 已讀回報。一列的存在即代表「已讀」，`DELETE` 即「標為未讀」——沒有另外的已讀/未讀狀態欄位或新表。`GET /me/stream` 的 `is_read`／`GET /me/reads` 都直接查這張表 |
| `user_bookmarks` | 002 | 收藏 / 稍後讀（`bookmark_type` 區分） |
| `user_preferences` | 002 | `preferred_categories` / `preferred_languages` |
| `user_feed_feedback` | 019 | 猜你喜歡的持久化回饋。`PRIMARY KEY (user_id, feed_id)`——一個使用者對一個 feed 只留最新立場（`feedback_type`：`liked` / `disliked` / `skipped`），不是逐筆事件記錄 |
| `discovery_targets` | 006 | 待探測佇列。`url` UNIQUE（不是 host —— 一個站可以有多個 feed），`host` 另建索引供去重；`status` / `attempts` / `next_probe_at` / `referring_feed_count` |
| `discovery_target_referrers` | 006 | `(target_id, feed_id)` 主鍵的分帳表，讓「幾個**不同**的既有源連到這裡」精確且重複收割時冪等 |
| `discovery_candidates` | 006 + 20261013040000 + 20261223120000 | 候選審核佇列，`feed_url` 唯一；`sample_titles` 最多三篇最新標題；`review_version`／`manual_override` 保護人工決定，核准與入庫交易原子化 |
| `source_reviews` / `analysis_results` | 20261013040000 | service-only 評審任務／有限快照與分析紀錄；見 [SOURCE_REVIEW.md](SOURCE_REVIEW.md) |
| `feed_admissions` | 20261016140000 | service-only 首次候選收錄方式、引擎及候選／評審 ID；不因評審清理或既有 feed 重連而變更，無證據的歷史／其他匯入不回填 |
| `ai_request_receipts` / `ai_request_attempts` / `ai_request_retry_bindings` | 20261013040020 | service-only 邏輯付費請求、有限 raw response、明確重試綁定、並發安全預算與用量摘要 |
| `discovery_sources` | 006 | 管理員維護的目錄頁清單（`links_page` / `opml`）|
| `_migrations` | `migrate.py` 自建 | 已套用的 migration 檔名；RLS 開啟、anon/authenticated 無 table privilege |
| `background_job_kinds` / `background_jobs` / `worker_alerts` | 20261009000000 / 20261009000100 | service-only 的佇列與 watchdog；見 [BACKGROUND_JOBS.md](BACKGROUND_JOBS.md) |
| `article_storage_snapshots` | 20261013115249、20261022020000 | UTC 每日第一筆 aggregate 與每表容量／MVCC 統計（`tables`），保留 90 天；RLS 零 policy、service-only；見 [容量歷史](CRAWLER_OPERATIONS.md#每日容量歷史)、[每表容量與 MVCC 觀測](CRAWLER_OPERATIONS.md#每表容量與-mvcc-觀測)。同 migration 為 `worker_heartbeats` 新增 worker 自行回報的排程設定 `config`，並新增 `article_revisions(recorded_at)`、`worker_runs(kind, started_at DESC)` 索引 |
| `article_revisions` | 20261009000100、20261012000000、20261021100000 | service-only 版本 metadata／hash（多入口證據表 `article_discoveries` 已於 20261210000300 移除），每篇最多保留 10 個版本；只有 `pubDate` 改變的重送不建立版本；`articles` 同時新增 canonical_url、discovered_at、timeline_at、backfill；見 [CONTENT_MODEL.md](CONTENT_MODEL.md) |
| `article_publications`（view） | 20261009000300 | security_invoker、service-only 的閱讀 projection；見 [PUBLICATION.md](PUBLICATION.md) |
| `event_objects` / `fact_articles` / `story_facts` / `event_relations` | 20261009000500 | service-only 人工集合、永久排除、關係與別名；見 [NON_AI_INTELLIGENCE.md](NON_AI_INTELLIGENCE.md) |
| `user_heat_snapshots` | 20261009000650 | RLS 零 policy、service-only、沒有全文的本人熱度證據；最多 100 筆、30 日讀取／修復範圍，過期實體於本人下次 capture 清除；見 [NON_AI_INTELLIGENCE.md](NON_AI_INTELLIGENCE.md) |

來源 migration `20261009000200` 為 `feeds` 新增角色、鏡像群、first_party、正文政策及抓取／成功時間；設計與權限見 [SOURCE_MODEL.md](SOURCE_MODEL.md)。`20261015040607` 新增 `feeds.admitted_at`（收錄檢查完成時間）與 service-only RPC `find_mirror_sources`；見 [收錄前的來源身分檢查](SOURCE_MODEL.md#收錄前的來源身分檢查)。`20261211090000` 新增 service-only RPC `list_duplicate_subscriptions`，用同樣的 canonical URL 比對找出同一位使用者訂閱裡內容重複的配對（收錄檢查刻意放行的分類 feed 與主 feed 也會在這裡被指出）。

Migration 007 額外定義 DB function `sample_feed_candidates(p_excluded_ids, p_categories, p_mode, p_limit)`
（不建新表）：供 `routers/recommendations.py` 抽樣候選池，見上方第 2 節。migration 018 為
`feeds` 加上索引化的 `sample_key`（`double precision DEFAULT random()`）欄位並改寫這個
function 的抽樣機制，欄位定義與呼叫介面本身沒變。

Migration 011 / 014 分別定義 `list_feed_categories()` / `list_feed_languages()`（不建新表）：
db-side dedup，供 `GET /feeds/categories`、`GET /feeds/languages` 與偏好設定 UI 使用。兩者皆
`REVOKE ALL FROM PUBLIC, anon, authenticated`，只有 service_role 能 EXECUTE，同
`sample_feed_candidates` 的鎖法。

目前文章列表／閱讀流／收藏／文章搜尋使用 `list_feed_publications`、`list_reading_publications`（帶資料夾條件時改用 `list_reading_publications_by_folder`，範圍已讀對應 `mark_reading_stream_read_by_folder`）、`list_bookmark_publications`（收藏頁分頁用 `list_bookmark_publications_page`）、`search_publications`；個人消費出口使用 `list_personal_publications`。排序為 `timeline_at,id`，搜尋加上 rank，cursor 綁定 endpoint／user／query。舊 `list_reading_stream`、`list_feed_articles`、`search_articles` 保持原 return contract 作為相容 wrapper，不代表可以繞過 publication。未讀數與範圍已讀同樣依 projection 與本人未靜音訂閱決定；詳見 [PUBLICATION.md](PUBLICATION.md)。

這些 RPC 都是 service-only `SECURITY INVOKER`，後端顯式帶 user_id；RLS 是縱深防禦而非 service-role 查詢隔離本身。個人同步改為快照 digest，不再有同步 trigger 或 ledger（見 [CONSUMPTION_SURFACES.md](CONSUMPTION_SURFACES.md#同步與離線快取的限制)）。

Migration 020（全文搜尋）為 `articles`／`feeds` 各加一個 `search_vector`
`GENERATED ALWAYS AS ... STORED` tsvector 欄位（固定用 `simple` config，不對任何語言做
stemming——理由見該 migration 開頭註解：查詢與建索引必須用同一個 config 才能命中，而
Driftread 的搜尋橫跨多語言文件，加上部分語言本來就沒有內建斷詞字典，統一 `simple` 是可預測的
fallback），各自搭一個 GIN index。送進 `to_tsvector` 的文字先經過 `bounded_search_text()`
截到 100,000 字元——`articles.content` 沒有欄位層級的長度上限，Postgres 的 tsvector 本身有
約 1 MiB 的序列化大小限制，不截斷理論上會讓超大文章寫入時直接報錯（PR #59 review，P1）。
`articles.content`（原始 HTML，供 reader 頁 `[innerHTML]` 呈現，不像 `title`／`summary`／
`author` 已經是 `rss_parser.py::_plain_text()` 產生的純文字）與 `feeds.description`
（`rss_parser.py::_text()` 只回傳解碼後的文字，不保證是純文字——發佈者若跳脫 HTML，
XML unescape 後一樣是真標記）都先過 `strip_html_for_search()` 才進 `to_tsvector`，避免
tag 名稱、屬性、class、連結網址變成可搜尋詞彙（PR #59 review，P2）。標籤比對是
quote-aware 的——同 `frontend/src/app/shared/html.ts` 的 `ATTRS`／`TAG_RE`，屬性值裡的
字面 `>`（例如 `title="2 > 1"`）不會被誤判成標籤收尾；`<script>`／`<style>` 元素連內容
一併整個砍掉（同 `rss_parser.py` 的 `_DROP_WHOLE_RE`），不是只拆標籤留下 JS／CSS 內容
（PR #59 review，第四、五輪 P2）。收尾比對額外接受「字串結尾」當成收尾點之一
（`(?:</\1\s*>|$)`），因為送進來的內容已經先被 `bounded_search_text()` 截到 100,000
字元，截斷點可能剛好落在 script／style 元素中間、把收尾標籤切掉，只認字面收尾標籤會讓
這種（截斷造成的）未閉合元素被一般標籤 pass 誤判成普通內容，內容原封不動留在索引裡
（PR #59 review，第十輪 P2）。標籤處理區分區塊／行內——區塊標籤（`p`／`li`／`div`／
`h1`-`h6`／`br` 等，照抄 `rss_parser.py::_BLOCK_TAGS`）換成空白，其餘標籤（含行內標記
如 `em`／`a`／`span`）直接移除不留分隔，避免把 `micro<em>soft</em>` 這類行內標記中間的
詞拆成兩個索引詞，CJK 文字被行內標籤包住時尤其明顯；標籤拆完後再解 XML 預定義的
`&amp;`／`&lt;`／`&gt;` 與 `&nbsp;` 四種無歧義 entity（刻意不做完整具名 entity 表，
理由同 `frontend/src/app/shared/html.ts::decodeEntities()` 的既有教訓，見該處註解）
（PR #59 review，第八輪 P2）。並定義兩個 DB function：

**中文與日文（`20261222120000_cjk_search`）**：`simple` 的 parser 把一整段沒有空白的漢字當成一個詞，「台灣半導體產業發展」只會產生一個 token，搜「半導體」找不到。這支 migration 不引入中文斷詞 extension（Supabase 不保證有 zhparser／pg_jieba），改用不依賴詞典的二元切詞：`driftread.search_document()` 把連續的漢字、平假名、片假名（含 ー、々、〇）切成重疊的二元詞（「半導體」→「半導 導體」），單一個字保留原字，另外把每個 CJK 字各接一份在後面，讓單字查詢（「貓」）找得到「黑貓」；`articles`／`feeds` 的 `search_vector` 都改用它。查詢端由 `services/search_text.py::websearch_query()` 用同一套規則改寫，每個含 CJK 的詞包成片語（「半導體」→ `"半導 導體"`，`websearch_to_tsquery` 轉成 `'半導' <-> '導體'`），開頭的 `-`、引號片語與 `or` 照舊；`/search/articles`、`/search/feeds` 與 MCP `search` 都經過它。兩邊規則必須一致，`tests/test_cjk_search_postgres.py` 拿同一批字串比對 Python 與 SQL 的結果。已知限制：二元詞相鄰就算命中，跨詞邊界的組合也會命中（「灣半」）；命中摘要的 `ts_headline` 不認得二元詞，所以 `routers/search.py` 在片段沒有任何標示時，改用 `cjk_snippet()` 從文章摘要（來源則是去掉標籤的描述）取第一個中文詞前後約 100 字並以 `<b>` 標示，片段裡已經標了其他詞（例如同一查詢的英文字）就保留原片段，標題命中而摘要沒有該詞時仍顯示摘要開頭；韓文本來用空白分詞，不切。切詞是 plpgsql 逐字處理，一篇 500 字的中文摘要約多 1 ms 寫入時間。

**繁簡不分（`20261223130000_cjk_fold_search`）**：索引與查詢在切詞前都把繁體字換成簡體字。`driftread.cjk_fold()` 用 `translate()` 一個字換一個字，`search_document()` 先 fold 再切詞；查詢端 `websearch_query()` 用 `services/cjk_fold_data.py` 的同一張表 fold，`cjk_snippet()` 在 fold 後的文字裡找詞、在原文上標示（一字換一字，位置不變），所以繁體查詢會在簡體摘要裡標出命中。字表取自 OpenCC（Apache License 2.0）的 `TSCharacters` 加上 `TWVariantsRev`（台灣異體字先轉成標準字），每個繁體字只取第一個簡體候選，約 4100 個字；`tests/test_cjk_search_postgres.py` 比對 SQL 與 Python 的結果。標題的標示：每筆結果帶 `title_terms`（`cjk_title_terms()`，在 fold 後的標題找查詢的中文詞，回傳標題裡實際寫法與查詢不同的那些，例如繁體查詢在簡體標題找到的「半导体」），前端把它們和查詢詞一起標示，前端本身不需要字表。已知限制：只換字、不換詞，「軟體」與「软件」、「資訊」與「信息」這類用詞不同的找不到彼此；一對多的字（例如「乾」「幹」都可能是「干」）可能多出不相關的命中；日文漢字也會被換成簡體，但索引與查詢一起換，不影響結果。

**標題權重（`20261222130000_search_title_weight`）**：`search_vector` 的標題那一段標成權重 A（其餘為預設的 D），`ts_rank_cd` 依預設權重 `{0.1, 0.2, 0.4, 1.0}` 計分，所以標題命中的文章與來源排在只有摘要或描述命中的前面；命中範圍與切詞規則不變。

- `search_publications` 使用原始 GIN 索引篩選候選，再以許可內容的向量重新檢查命中、rank 與片段，杜絕禁止正文洩漏；`search_articles` 只保留舊 return contract 的 wrapper。
- `search_feeds` 搜尋名稱／描述，排除封存及非 normal 來源；兩種搜尋都保持既有 rate limit 與至多 100 列的分頁限制。

詳細權限、keyset 與 query-bound cursor 契約見 [PUBLICATION.md](PUBLICATION.md)。

`services/feed_refresh.py::refresh_one()` 的三處 `feeds.update(...)`（抓取失敗／304 not
modified／成功更新）都只依賴 side effect、不讀取回應內容，改用
`returning="minimal"`——同 `services/articles.py::upsert_articles()` 已經解過的同一類
問題，`feeds.search_vector`（generated tsvector）否則會在排程刷新每個 feed 時都被
PostgREST 序列化回傳一次（PR #59 review，第十輪 P2）。

RLS：五張 `user_*` 表為 permanent-user owner-only policy（002 的四張＋019 的
`user_feed_feedback`；同時檢查 `auth.uid()` 與 JWT `is_anonymous = false`）；
`feeds` 的 public read policy 限 normal 角色（來源 migration）；原始 `articles` 的 anon／authenticated SELECT 已撤銷，所有文章出口使用僅 service_role 可讀的 `article_publications` projection，見 [PUBLICATION.md](PUBLICATION.md)。
**四張 `discovery_*` 表開 RLS 但刻意不建任何 policy（006）** —— 連 SELECT 都沒有，所以 anon 與
authenticated 看不到任何列也寫不進去，只有 service_role 能繞過。這與 004 對公開 catalog 開 public
read 是相反的刻意選擇：誰連到誰是 scraping 敏感資料，anon key 洩漏不該能列舉待探測佇列。
後端使用 **service_role key** 繞過 RLS 進行寫入，權限改由 JWT 與管理 session 驗證控管；外部腳本／擴充仍有 `ADMIN_API_KEY` 路徑。管理員名單與管理 session 使用直連 PostgreSQL，service_role 不可讀寫。

索引：`feeds(category)`、`feeds(archived_at)`、`feeds(health_score)`、
`feeds(next_fetch_at) WHERE archived_at IS NULL`（partial，供到期佇列）、
`feeds(next_harvest_at) WHERE archived_at IS NULL`（partial，供收割佇列）、`articles(feed_id)`、
`articles(published_at DESC)`、`user_feeds(user_id)`、`user_feeds(feed_id)`、
`user_article_reads(user_id)`、
`user_article_reads(user_id, read_at DESC, article_id DESC)`（012，供 `GET /me/reads` 的 keyset pagination）、
`user_bookmarks(user_id, bookmark_type)`、
`user_bookmarks(user_id, bookmark_type, created_at DESC)`（013，供 `GET /me/bookmarks` 的
`ORDER BY created_at DESC` 免額外排序）、
`user_feed_feedback(user_id)`（019，供 `GET /me/feed-feedback` 與推薦端的 `_load_signals`）、
`discovery_targets(referring_feed_count DESC, next_probe_at) WHERE status='pending'`（partial，供探測佇列）、
`discovery_targets(host)`、`discovery_targets(status)`、
`discovery_candidates(referring_feed_count DESC, discovered_at DESC) WHERE status='pending'`（partial，供審核佇列）、
`discovery_candidates(status)`、`discovery_candidates(target_id)`、
`discovery_target_referrers(feed_id)`、`discovery_sources(next_harvest_at) WHERE enabled`、
`user_article_reads(user_id, read_at DESC, article_id DESC)`（012，供 `GET /me/reads` 的 keyset
分頁）、`articles(feed_id, published_at DESC)`（012）、`articles(feed_id, fetched_at DESC)`（013，
`list_reading_stream`／`mark_reading_stream_read` 在未解析出 `published_at` 而落到 `fetched_at`
排序/篩選時使用；`user_feeds` 與 `user_article_reads` 既有的複合主鍵已經覆蓋這兩張表在閱讀流查詢
中的存取模式，不需要另外的 index）、`articles(search_vector) USING GIN`、
`feeds(search_vector) USING GIN`（020，供 `search_articles`／`search_feeds` 取代 `%keyword%`
全表掃描）。

清理待探測佇列（終態列可安全刪除 —— 候選是 `ON DELETE SET NULL`，審核歷史不受影響）：

```sql
DELETE FROM discovery_targets
 WHERE status IN ('done','exhausted','blocked')
   AND updated_at < now() - interval '180 days';
```

## 6. 生效中的限制與門檻

| 項目 | 值 | 位置 |
|------|-----|------|
| Request body | 6 MiB（超過回 413，含未宣告 `Content-Length` 的 chunked 請求） | `main.py::MAX_REQUEST_BODY_BYTES` |
| 對外抓取回應上限 | 5 MiB（feed 與 discover 的 HTML 共用同一個上限） | `services/feed_discovery.py::MAX_FEED_BYTES` |
| OPML 檔案 | 5 MiB | `routers/opml.py::MAX_OPML_BYTES` |
| 每位使用者資料夾 | 100 個 | `routers/folders.py::MAX_FOLDERS` |
| OPML outline 數 | 200 | `routers/opml.py::MAX_OPML_OUTLINES` |
| OPML 匯入頻率 | 5 個檔案 / 600s / IP | `routers/opml.py::OPML_IMPORTS_PER_WINDOW` |
| Rate limit | 20 req / 60s / IP / 端點 | `rate_limit.py` |
| 個人 RSS 私人網址 | 30 req / 60s / IP；`last_used_at` 最多每小時寫一次；每帳號一條 | `routers/consumption.py::personal_rss` |
| Rate limiter 追蹤上限 | 10,000 clients | `rate_limit.py::MAX_TRACKED_CLIENTS` |
| 自動封存門檻 | 連續失敗 10 次 | `services/feed_refresh.py::AUTO_ARCHIVE_FAILURE_THRESHOLD`（`routers/admin.py` re-export）|
| 排程掃描間隔 | 300 秒（`FEED_REFRESH_TICK_SECONDS`）| `services/feed_refresh.py::tick_seconds()` |
| 單輪處理上限 | 50 個 feed（`FEED_REFRESH_BATCH_SIZE`，端點可指定 1–500）| `services/feed_refresh.py::batch_size()` |
| 單輪並發抓取上限 | 10（`FEED_REFRESH_CONCURRENCY`，端點可指定 1–20）| `services/feed_refresh.py::concurrency()` |
| 每個 tick 的消化時間預算 | tick 的 80%（預設 240 秒），每個來源每輪最多嘗試一次 | `services/feed_refresh.py::refresh_due()` |
| 儲存護欄 | `driftread` schema 250 MB（`DRIFTREAD_STORAGE_LIMIT_MB`，0 關閉）；超過即暫停排程抓取 | `services/feed_refresh.py::storage_limit_bytes()` |
| 正文縮減排程 | 14 天、每批 1000 篇、每 60 分鐘（`ARTICLE_RETENTION_*`）；只保護收藏／稍後讀 | `services/retention.py` |
| 外連 host 查詢 | 每次最多 1000 個 host；完成／重試標記每次最多 400 篇 | `migrations/20261210000300_lean_pipeline.sql` |
| 個別 feed 抓取間隔 | 15 分 ~ 1440 分，起始 60 分 | `services/feed_refresh.py::next_interval()` |
| 留言 feed 判斷 | 至少 3 個項目、80% 以上連結為 `#comment-N` | `services/source_identity.py::items_look_like_comments()` |
| 鏡像來源判斷 | 至少 5 個項目（取前 100），雙向重疊各 80%；`admitted_at` 寫入前（某次抓取的項目達 5 個且通過檢查，或管理者解除封存）每次排程抓取都檢查 | `services/source_identity.py::find_mirror_source()` |
| Admin feed 列表 `page_size` | 預設 50、上限 200 | `routers/admin.py::list_all_feeds` |
| URL 欄位長度 | 2048 | `models.py`（discover 請求） |
| `search` 長度 | 200 | `routers/feeds.py` |
| `page_size`（feeds） | 預設 20、上限 100 | `routers/feeds.py` |
| Admin 列表 `limit` | 預設 200、上限 1000 | `routers/admin.py` |
| 對外抓取 User-Agent | `DISCOVERY_USER_AGENT`，預設 `Driftread/1.0` | `services/feed_discovery.py::user_agent()` |
| 偏好清單長度 | 各 50 | `models.py::UserPreferences` |
| Article upsert 批次 | 200 / 批 | `services/articles.py` |
| 每篇文章保留的版本數 | 10（含 current，寫入新版本時同交易清掉更舊的）| `migrations/20261012000000_article_revision_retention.sql` |
| 每來源文章上限 | 預設 1000 篇、啟用（`article.cap`，100–100000）；來源覆寫 `feeds.article_cap` 同範圍；受保護文章不計入；探索實際在跑時，未封存來源的未抽取版本保留到 1.5 倍 | `services/settings.py::ArticleCapValue`、`migrations/20261022120000_article_cap.sql` |
| 文章上限排程 | 每 60 分鐘一批、每批最多刪 500 篇（程式碼常數）| `services/article_cap.py::TICK_SECONDS`、`BATCH_SIZE` |
| 文章 TTL | 預設停用、14 天（`article.ttl`，1–3650 天）；嚴格早於截止時間才刪，收藏／稍後讀、人工引用、暫存受保護；訂閱與已讀不保護 | `services/settings.py::ArticleTtlValue`、`migrations/20261030010000_article_ttl.sql` |
| TTL 排程／防回填快取 | 每 60 分鐘最多刪 500 篇、timeout 900 秒；每來源最多 1000 個無日期／未來日期 URL hash；手動批次上限 1000 | `services/article_ttl.py`、`migrations/20261030010000_article_ttl.sql` |
| 容量配額與等級 | `DATABASE_QUOTA_MB` 預設 500（< 50 或格式錯誤退回 500）；≥ 80% warning、≥ 90% critical、≥ 100% exceeded | `services/db_capacity.py` |
| TTL／cap 追趕 | 容量 ≥ 80% 且本批滿 500 時，同一輪最多再跑 3 批；每批前重讀設定，容量探測失敗不追趕 | `services/article_ttl.py`、`services/article_cap.py::CATCHUP_BATCHES` |
| 高 churn 表 Autovacuum | articles／article_revisions：vacuum scale 0.05、threshold 500；articles insert／analyze scale 0.05，article_revisions insert 0.1；其他表與資料庫預設不變 | `migrations/20261210070000_db_maintenance.sql` |
| 人工 VACUUM | 限上述兩張表；VACUUM 30 分鐘、FULL 10 分鐘 statement timeout，等鎖 3 秒，量測 60 秒；同時最多一個作業；不自動重試 | `services/db_maintenance.py` |
| VACUUM FULL 條件 | `DB_VACUUM_FULL_ENABLED` 預設關；需量到可回收量 ≥ 16 MiB 且 ≥ 表大小 20%、配額餘裕 ≥（表大小 − 可回收量）× 1.2、同表 24 小時內無成功 FULL | `services/db_maintenance.py::assess_full` |
| 來源入庫觀察視窗 | 最近 24 小時（預設）或 7 天；列出前 `limit`（1–50，預設 10）個來源 | `services/ingest_activity.py::WINDOW_HOURS`、`WINDOW_CHOICES` |
| 新增量標示門檻 | 單一來源 24 小時新增 ≥ 500 篇；7 天視窗為 ≥ 3,500 篇（只標示，不限額） | `services/ingest_activity.py::INGEST_ALERT_NEW_ARTICLES` |
| 版本更新標示門檻 | 單一來源在視窗內版本更新 ≥ 200 次，或至少 30 次且每篇平均 ≥ 3 次；24 小時與 7 天視窗相同，不隨視窗放大（每篇只保留 10 版，放大會讓 7 天漏掉 24 小時已標示的來源），所以 7 天也會標示較慢但持續的重送（只標示，不節流或封存；版本數為下限） | `services/ingest_activity.py::REVISION_ALERT_*` |
| 每表容量快照範圍 | `driftread` 依總量前 25 大的表，另固定包含 articles、article_revisions、discovery_targets、background_jobs（已移除的 article_discoveries、sync_changes 自 20261210070000 起移出固定清單）；與每日容量同樣保存 90 天 | `migrations/20261022020000_storage_observability.sql`、`migrations/20261210070000_db_maintenance.sql` |
| **主動發現總開關** | **關**（`FEED_DISCOVERY_ENABLED`）| `services/discovery_config.py` |
| 發現週期間隔 | 900 秒（`FEED_DISCOVERY_TICK_SECONDS`）| `discovery_config.py::tick_seconds()` |
| 單輪收割 feed 數 | 10（`..._HARVEST_BATCH_SIZE`）| `discovery_config.py` |
| 每個 feed 掃描文章數 | 20（`..._HARVEST_ARTICLES`）| `discovery_config.py` |
| 同一 feed 再收割間隔 | 168 小時（`..._HARVEST_INTERVAL_HOURS`）；文章 backlog 可於下個 tick 補抽取，首頁嘗試另行限頻 | `discovery_config.py` |
| 單一 feed 每輪貢獻新網域上限 | 200（`..._HARVEST_MAX_LINKS_PER_FEED`），文章與首頁共用；已存在目標的 referrer 不占新增名額 | `discovery_config.py` |
| 單篇文件解析的 anchor 上限 | 500 | `services/link_harvest.py::MAX_ANCHORS_PER_DOC` |
| 單篇文章實際解析的 HTML | 512 KiB | `services/link_harvest.py::MAX_HARVEST_HTML_BYTES` |
| blogroll / 目錄階段 | **各自預設關**（`..._BLOGROLL_ENABLED` / `..._DIRECTORY_ENABLED`）| `discovery_config.py` |
| 單輪目錄來源數 | 3（`..._DIRECTORY_BATCH_SIZE`）| `discovery_config.py` |
| 單一 OPML 目錄取用 feed 數 | 500 | `services/directory_sources.py::MAX_OPML_FEEDS_PER_SOURCE` |
| 單輪探測目標數 / 並發 | 20 / 3（`..._PROBE_BATCH_SIZE` / `..._PROBE_CONCURRENCY`）| `discovery_config.py` |
| 探測放棄門檻 / 重試基礎間隔 | 3 次 / 24 小時（逐次加倍，上限 30 天）| `discovery_probe.py::MAX_RETRY_HOURS` |
| 同站請求間隔 | 2 秒（`..._HOST_DELAY_SECONDS`），robots 的 `Crawl-delay` 更大時以它為準 | `discovery_config.py` |
| `Crawl-delay` 上限 | 30 秒 | `services/robots.py::MAX_CRAWL_DELAY_SECONDS` |
| robots.txt 大小 / 快取 | 512 KiB / 1 小時、2000 origin LRU | `services/robots.py` |
| 待探測佇列上限 | 50,000 個 pending（`..._MAX_FRONTIER_SIZE`）| `discovery_config.py` |
| 自動入庫門檻 | **0 = 關閉**（`..._AUTO_PROMOTE_MIN_REFERRERS`）| `discovery_config.py` |
| 候選標題長度 | 200 | `services/discovery_candidates.py::MAX_TITLE_LEN` |
| 種子網址批次 | 1–500 筆 | `models.py::SeedTargetsRequest` |

## 7. 技術棧與依賴

| 層 | 內容 |
|----|------|
| Frontend | Angular 21（**僅 `@angular/cdk`**：overlay / a11y；UI 為自建 Offbeat 元件庫，見 `frontend/src/app/ui/` 與 `frontend/src/styles/`）、`@angular/service-worker`（PWA app shell）、`@supabase/auth-js`（只用登入與 session，不含 realtime／storage／PostgREST）、nginx 提供靜態檔與 `/api/` 代理（gzip 壓縮靜態檔與 API JSON；含 hash 的 bundle 快取一年、入口檔每次重新驗證）|
| Backend | FastAPI、pydantic v2、httpx、supabase-py、pyjwt、beautifulsoup4、defusedxml、psycopg2-binary、uvicorn |
| DB | Supabase Cloud（PostgreSQL + Auth） |
| 測試 | Backend：pytest + pytest-asyncio，`backend/tests/`（23 個測試檔、474 個測試）。Frontend：Vitest（`@angular/build:unit-test`，jsdom，無需瀏覽器），`*.spec.ts` 與被測檔同目錄；`frontend.yml` 的 Build job 在 `npm run build` 前先跑 `npm test` |
| 部署 | GHCR image + docker-compose（`api` / `worker` / `frontend`；worker 與 api 共用同一個 image，只換 `command`），前端接外部 `web_network` 供反向代理。每個 image 同時打 `:latest` 與 `:sha-<commit sha>` 兩個 tag，供回滾指定版本用，見 `docs/RUNBOOK.md` |

`worker` 容器跑兩個獨立迴圈（refresh 與 discovery），共用同一個 event loop 與同一個 stop
event，各有自己的開關與 tick。兩者皆停用時 worker 記一行 log 後 exit 0（`restart: on-failure`
因此讓它維持停機）；某個迴圈死掉則回非零讓 compose 重啟。
