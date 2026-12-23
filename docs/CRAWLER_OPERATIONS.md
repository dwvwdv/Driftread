# 擷取、中文來源與正文保存

這一版先處理 #64 的資料生命週期，以及 #63 中可獨立落地的來源品質與監控。AI 分類／摘要佇列、語意推薦與跨 worker 的原子佇列認領仍待後續工作。

## 部署順序

本版新增 `backend/migrations/20261008031540_crawler_lifecycle.sql`、`20261008034852_global_settings.sql` 與 `20261008120957_blogroll_attempt_gate.sql`。由現有 migration runner 在 API 啟動時套用，worker 必須等 API healthy。升級前先備份資料庫，停止舊 worker，再更新 API 與 worker；不要混跑舊版文章寫入程式。新的寫入 RPC 是必要依賴，缺少 migration 時不會退回不安全的普通 upsert。

```bash
docker compose stop worker api
docker compose pull api worker frontend
docker compose up -d api
docker compose up -d worker frontend
```

遷移只新增欄位、索引、RPC 與私有監控表，不在部署時縮減任何正文。排程縮減在 `docker-compose.yml` 預設開啟（#117），程式碼層未設定時仍視為關閉；第一次啟用前先確認備份可還原、預覽一個小批次，見 [Compose 預設開啟與容量模型](#compose-預設開啟與容量模型117)。

## 文章與 discovery 分開完成

正文與摘要的 SHA256 是來源版本。相同版本與相同中繼資料不重寫文章；已縮減的版本再次出現在 RSS 中，也不會寫回完整正文。來源正文／摘要有變化時，會重新保存內容、重設抽取狀態與版本保存期；只修改標題／作者／日期則保留抽取成果。

部署主開關 `FEED_DISCOVERY_ENABLED` 與持久化暫停開關（[自動探索暫停與啟用](GLOBAL_SETTINGS.md#自動探索暫停與啟用)）都開啟時，入庫後只解析仍待抽取的文章（相同版本不重複解析）；任一關閉則文章照常保存、只留在待抽取佇列，也不解析 HTML。比對既有來源與候選時只查這批外連實際出現的 host（`known_discovery_hosts`，最多 1000 個），不再載入整個 frontier；候選一次批次寫入，完成／重試標記以 `mark_article_discovery` 一次送出並以版本 hash 防止覆寫較新的版本。只有全部可處理外連及 referrer 寫入成功，才記錄該版本已抽取。零外連文件也可完成。失敗、佇列容量不足或新 host 預算不足會留下待處理狀態，舊資料以最早尚未抽取的版本優先補齊，不再只看最新文章。

單篇解析仍有 **512 KiB UTF-8 與 500 個 anchor** 上限。超限文件可保存已看到的線索，但不宣告完整抽取，也不允許縮減正文；延後 24 小時重試，讓其他文章繼續前進。這些文件需要後續更完整的分段抽取，並非已完成覆蓋。

frontier 預算在同一個共享索引內扣除。現有 Compose 使用單一 worker；多個並行 worker 或手動觸發使用不同索引時，總容量仍是軟上限。

單次 feed 採集的文章與首頁共用新增 host 名額，既有目標的 referrer 不占新增名額。文章 backlog 可以在下一個 tick 繼續處理；首頁另以 `last_blogroll_attempt_at` 與原有 `FEED_DISCOVERY_HARVEST_INTERVAL_HOURS` 限頻。資料庫原子認領在發出網路請求前記錄嘗試，失敗亦等待完整間隔，並避免並行採集重複抓首頁。首頁採集仍預設關閉。

## 中文內容

使用既有管理匯入功能：

- `backend/seeds/chinese_feeds.json` → `POST /api/admin/feeds`，收錄 TechNews、INSIDE、泛科學、報導者、Openbook，明確指定 `language=zh`、category 與 tags。
- `backend/seeds/chinese_targets.json` → `POST /api/admin/discovery/targets`，補入環境資訊中心、故事、經理人、愛料理的網站種子。網站種子仍需探測與審核，不代表已確認有效 RSS。
- 後台「概覽」在使用中的來源少於 10 個時提供「匯入起始來源」，一次執行上面兩步（`/api/admin/discovery/starter-seeds`）。

兩個端點皆使用 `X-API-Key`；檔案不會在啟動時自動匯入。來源匯入以 URL upsert，相同 URL 會更新提供的中繼資料，不另建 feed。

探測方向現由後台「探測方向」頁（`/manage/discovery-profiles`）管理，支援多組語言、分類、網站與名額。原先兩個中文 seed 環境變數已移除；共用設定表、版本處理與名額規則見 [GLOBAL_SETTINGS.md](GLOBAL_SETTINGS.md)。

候選會排除明確的留言 RSS，並合併慣用 `/feed`、`/rss`、`/atom` 尾端斜線別名；不會把同一 host 的所有 feed 合成一個。hold／reject 也會約束別名，保留審核決策。

## 支援的格式

RSS 2.0、Atom、JSON Feed 1.0／1.1（以 `{` 開頭的內容；`content_html` 為正文，只有 `content_text` 時轉義後分段成正文，作者取 `authors`／`author`，項目沒有時用來源層級的）與 RSS 1.0（RDF Site Summary，`rdf:RDF` 根元素；項目與 channel 同層，日期與作者取 Dublin Core 的 `dc:date`／`dc:creator`，語言取 `dc:language`）。RSS 2.0 項目沒有 `pubDate` 時改用 `dc:date`。完全沒寫時區的日期（`2024-05-01 10:00:00`）依來源語言解讀：中文 UTC+8、日文與韓文 UTC+9，其他語言 UTC；有寫時區（含 RFC 822 的 `-0000`）時一律照寫的。Atom 的 `<content type="text">` 是純文字，轉義後依空行分段成正文（沒寫 type 時依規格也是文字，但看起來是 HTML 的仍當 HTML）；`<content src="…">` 不視為正文。項目完全沒有摘要與正文時，改用 Media RSS（YouTube 頻道 feed 等）的 `media:description`（`media:group` 內或項目上）當摘要，並以 http(s) 的 `media:thumbnail` 加上轉義分段的描述組成正文；RSS 項目仍沒有文字時，再退回 podcast 的 `itunes:summary`／`itunes:subtitle` 當摘要。項目帶有 http(s) 的音檔或影片附件（RSS `<enclosure>`、Atom `<link rel="enclosure">`、JSON Feed 的第一個音檔或影片 `attachments`；RSS 有合理的 `itunes:duration` 時連結文字附上約幾分鐘，依宣告的類型、沒有類型時依副檔名判斷；圖片與文件不算）時，正文最後加上「收聽這一集的音檔」／「觀看這一集的影片」連結，只有純文字節目說明的項目會先把說明轉義成段落；正文已經連到同一個網址時不重複加。HTML 的自動偵測、Auto-discover 與瀏覽器擴充都接受 `application/rdf+xml` 與 `application/feed+json` 的 alternate link；一般 `application/json` 的 link 不收（WordPress 每頁都用它宣告 REST API，會在候選上限內擠掉真正的 feed），但直接貼上回應為 `application/json` 的 JSON Feed 網址可以匯入。

## 標題、作者與文章網址

來源本身沒有標題時，以網站網址的主機名稱（去掉 `www.`）命名，連網站網址都沒有才是 `Untitled`；`ParsedFeed.has_title` 標出這是替代名稱，OPML 匯入時改用 outline 的名稱。來源標題只在匯入時寫入；仍叫 `Untitled` 的來源在排程抓取成功、feed 已有自己的標題時，會以那個標題更新一次（條件式更新，任何人設定過的標題都不動）。來源描述（RSS／RDF 的 channel `description`、Atom 的 `subtitle`、JSON Feed 的 `description`）在解析時就轉成純文字（確定是 HTML 才去標籤，實體一律解碼、空白收斂），所以各匯入路徑寫入與搜尋索引的都是文字；已經存進資料庫的舊描述不回頭改，前端顯示時另以 `plainText` pipe 處理。來源的描述與網站網址同理：空白時以 feed 提供的值補上一次（最多 1000 字；網站網址只收 http(s)），已有值的不動。

項目的 `<link>`（Atom 的 link `href`）若是相對路徑（`/2024/05/post/`），`_absolute_link()` 以來源的網站網址（RSS 的 channel `<link>`、Atom 的 alternate link）補成絕對網址；只在網站網址是 http(s) 時處理，`<guid>`、Atom `<id>` 與已有 scheme 的網址不動。


來源與項目的標題都經 `_title_text()` 轉成純文字：CDATA 裡被 HTML 轉義的標題（`Tom &amp; Jerry`）或 Atom `type="html"` 的標題，XML 解析後仍帶著轉義，現在與摘要相同處理——確定是 HTML 時才去掉標籤、解碼實體、空白收成一格；`Use <p> for paragraphs` 這類本來就是文字的標題不受影響。網站樣板缺欄位時印出的 Go 格式錯誤字樣（`%!s(<nil>)`、`%!d(MISSING)`、`%!(EXTRA …)`）在轉純文字時一併去掉，標題、摘要與來源描述都適用。


Mastodon、Bluesky 橋接等微網誌型 feed 的項目常常刻意不給 `<title>`。`rss_parser.py` 的 `_fallback_title()` 改用該項目純文字摘要的開頭（空白收成一格，超過 80 字元截斷並加「…」）當標題；連摘要都沒有時才是 `Untitled`。已入庫的項目在下次重抓時由入庫 RPC 以新標題更新：標題改變照 [CONTENT_MODEL](CONTENT_MODEL.md) 的規則每篇新增一筆版本（一次性），正文雜湊不變所以不重做外連抽取。

RSS 2.0 的 `<author>` 規格上是 e-mail，常見寫法是 `noreply@blogger.com (Name)`。`_clean_author()` 只留括號裡的名字；只有位址、沒有名字時不存作者（再退回 `dc:creator`），避免位址出現在每篇文章與作者搜尋裡；其他寫法照原樣保留。作者改變同樣照版本規則每篇新增一次版本。

## 預覽與縮減正文

`GET /api/admin/retention/stats` 回傳目前文章、完整正文、僅摘要、待抽取、已縮減數量，以及文章表、索引、合計與整個資料庫的 bytes。它是即時快照。管理首頁同時顯示每日歷史與成長率（見下節）。

預覽預設為 `dry_run=true`：

```text
POST /api/admin/retention/run?retention_days=14&limit=1000
X-API-Key: <admin key>
```

回傳 `dry_run`、`eligible`、`compacted`、`content_bytes`。只有明確使用 `dry_run=false` 才修改正文；手動執行不受排程開關限制。`content_bytes` 是原始正文 bytes，並非磁碟回收量；PostgreSQL 仍需正常 vacuum，檔案也不一定立刻縮小。

條件同時成立才縮減（`20261210000300_lean_pipeline.sql` 起）：目前正文版本超過保存天數（`content_revision_at`；未追蹤版本的舊資料退回 `fetched_at`）、正文尚未縮減、沒有任何使用者**收藏或稍後讀**（`user_bookmarks`）。部署開啟主動發現時（`FEED_DISCOVERY_ENABLED=true`，**包含後台暫停期間**），另外要求目前版本已完成外連抽取，讓探勘不會失去還沒讀過的正文：暫停是暫時的，暫停期間縮減掉的正文在恢復後只剩摘要可解析，卻會被標成已抽取。部署關閉主動發現時不等待抽取，否則沒有任何正文會符合條件（#117 的第一個問題）。長時間暫停會讓正文保留更久，由儲存護欄兜底。**已讀與訂閱不再保護正文**：它們代表「讀過」或「關注來源」，不是「要保存」，而受保護的部分正是無上限成長的部分。

套用是一條集合式 UPDATE：交易 advisory lock 序列化，先以 `FOR UPDATE OF a SKIP LOCKED` 選出文章（正在入庫或被其他交易鎖住的列本輪略過），再以新的語句快照重新檢查收藏，保護在途提交的收藏。縮減僅將 `content` 設為 NULL 並記 `content_compacted_at`，保留 article ID、URL、標題、摘要與其他欄位；不刪除文章或使用者關聯。搜尋只索引標題＋摘要（見[容量上限](#容量上限)），縮減不改變搜尋結果。閱讀頁顯示保存期限提示與原文連結。

套用後無法由這些欄位自行還原原始正文；需要備份或原站重新取回。未來新增的收藏不會還原正文。也不要回退到會無條件 upsert 正文的舊版 worker。

自動排程的開關：

| 變數 | 預設 | 範圍／用途 |
|---|---|---|
| `ARTICLE_RETENTION_ENABLED` | Compose `true`；程式碼 `false` | 程式碼只認明確 `true/1/yes/on`，拼錯或未設定都是關閉；`docker-compose.yml` 以 `${ARTICLE_RETENTION_ENABLED:-true}` 補上預設，`.env` 明確設 `false` 時仍停用 |
| `ARTICLE_RETENTION_DAYS` | `14` | 7–3650 天 |
| `ARTICLE_RETENTION_BATCH_SIZE` | `1000` | 每輪 1–1000 篇 |
| `ARTICLE_RETENTION_INTERVAL_MINUTES` | `60` | 最多 10080 分鐘；每次只做一批（每天最多 24,000 篇） |

## 容量上限

2026-12 重新開站時，Supabase 專案是與其他正式產品共用的 Free Plan（整個專案 500 MB），超過配額整個專案會變唯讀。`driftread` 因此要自己守住上限，而不是靠營運者手動清理。

**儲存護欄**：每輪排程抓取前呼叫 service-only 的 `schema_storage_bytes()`（`driftread` schema 內所有表與 materialized view 的 `pg_total_relation_size` 總和，只讀 catalog），超過 `DRIFTREAD_STORAGE_LIMIT_MB`（預設 250，`0` 關閉）就暫停抓取並記 warning log。讀取、同步、正文縮減、cap／TTL 與後台手動操作照常。量的是檔案大小，也就是 Supabase 配額實際計算的數字；刪除與縮減只讓空間在檔案內可重用、不讓檔案變小，所以**暫停後不會自己恢復**：營運者要調高門檻（確認同專案其他 schema 仍有餘裕），或在清理完成後照 [RUNBOOK](RUNBOOK.md#資料庫接近-supabase-容量上限) 離峰執行 `VACUUM (FULL, ANALYZE)` 讓檔案縮小，下一輪就恢復。之所以不用「扣掉可重用空間」的估計值：沒有 `pgstattuple`／`pg_freespacemap` 這類擴充就只能用統計值推估，在共用專案上不新增擴充；暫停期間檔案不再成長，正是護欄要保證的事。worker 每輪都記 warning log 並附上這兩個處理方式。查詢失敗時該輪 refresh 直接失敗並記在 `worker_runs`（fail closed）：容量滿了會讓同專案的其他產品一起變唯讀，寧可少抓一輪。

**每篇文章的空間**：

| 項目 | 之前 | 現在 |
|---|---|---|
| `search_vector` | 標題＋摘要＋**正文**，有正文的列平均 5.9 KB（比正文 4.1 KB 還大） | 標題＋摘要前 500 字元＋作者，與縮減後的文章一致 |
| 索引 | 另有與 `UNIQUE(feed_id,url)` 重複的 `articles_feed_id_idx`、摘要 expression GIN | 移除重複索引；單一 GIN |
| 每次寫入的附帶列 | `article_discoveries` 證據列、`sync_changes` ledger 列 | 兩張表移除 |
| 正文保存 | 30 天、只縮減無人訂閱來源，實際上從未執行 | 14 天、每小時 1000 篇 |

**每次排程抓取的資料庫往返**（以一個有 20 個項目、內容沒變的來源為例）：

| 步驟 | 之前 | 現在 |
|---|---|---|
| 記錄嘗試 | UPDATE＋`sync_clock` 列鎖 | `begin_feed_refresh` 一次 |
| 計數 | 入庫前後各一次 `count(*)`，304 也重算 | `articles` 的 statement trigger 增量維護 `feeds.article_count`，入庫 RPC 回傳新增數 |
| 入庫 | 每次呼叫 RPC、逐列比對 hash | 項目指紋（URL＋hash 的排序後 sha256）與上次相同就整個略過 |
| 外連解析 | 入庫前解析每篇 HTML | 只解析入庫後仍待抽取的文章；發現關閉時完全不解析 |
| 收尾 | UPDATE＋`record_source_fetch`＋sync trigger | `finish_feed_refresh` 一次（欄位白名單，時間只前進） |

指紋略過只在「非強制、非准入檢查、上次不是 `ingest_failed`、來源已有文章」時生效；`last_fetch_result.items_unchanged=true` 標示這種完成。

**抓取吞吐**：`refresh_due` 在 tick 的 80% 時間預算內連續處理多批到期來源（每批 `FEED_REFRESH_BATCH_SIZE`，並發 `FEED_REFRESH_CONCURRENCY`，預設 10），同一輪每個來源最多嘗試一次；批次未滿或預算用完就停止。以前每個 tick 只處理一批 50 個，到期佇列大於 50 時只能等下一個 5 分鐘。

### Compose 預設開啟與容量模型（#117）

> 本節是 2026-10 舊站的量測與當時的提案，保留作為決策證據；其中「縮減必須等抽取」「200 篇／天」「`search_vector` 含正文」等問題已由[容量上限](#容量上限)的設計處理。

**為什麼只改 Compose 預設**：issue 指定的是「Compose 範例部署」預設開啟。`retention_enabled()` 的 fail-closed 邊界（未設定、拼錯都關閉）保留不動，不經 Compose 直接執行 `worker.py` 的部署語意不變。`api` 與 `worker` 兩個區塊用同一個預設，避免兩個容器的設定互相矛盾；實際排程只在 worker，後台手動縮減不受此開關限制。`scripts/gen_env.py` 只回報、從不把這個變數寫進 `.env`，`.env.example` 也只放註解，所以新 `.env` 交給 Compose 預設，既有 `.env` 裡明確的 `false` 不會被升級或重跑腳本覆寫。開關與 refresh／discovery／來源評審彼此獨立（`tests/test_deploy_defaults.py`、`tests/test_operations.py`）。

**開啟旗標不等於問題解決**，原因有三：

1. **縮減必須等目前版本完成外連抽取**。`FEED_DISCOVERY_ENABLED=false`（Compose 預設）或探索暫停時，新入庫的正文不會被標記為已抽取，因此永遠不符合條件。這種部署開啟 retention 實際上不會縮減新文章；是否允許縮減未抽取版本（代價是那些正文的外連不會被探勘）仍待使用者決定。
2. **每天 200 篇追不上入庫量**。下表以 2026-10-22 約 07:20 UTC 對正式資料庫的唯讀查詢為準（時間點快照，非固定日產量）。
3. **縮減不刪文章列**。縮減後每篇仍留約 1.4 KB 的列（標題、摘要、由標題與摘要重算的 `search_vector`），加上索引、版本與來源證據；這部分會隨文章數持續成長，且 PostgreSQL 一般 VACUUM 後檔案不會立刻變小。

| 量測 | 值 |
|---|---|
| 資料庫／`articles` 合計／`articles` 索引 | 523.9 MB／337.4 MB／86.3 MB |
| 文章數；有正文；已縮減 | 38,766；14,680；3,311（2026-10-21 08:06–08:09 UTC 的手動縮減，正式環境沒有任何 retention 排程紀錄） |
| 新增：最近 24 小時／7 天 | 3,945／23,085；24 小時新文章中 55% 有正文 |
| 單列平均大小（`pg_column_size`，含 TOAST 壓縮後） | 有正文 11.9 KB（正文 4.1 KB、`search_vector` 5.9 KB）；無正文 1.4 KB |
| 每日新增列資料 | 2026-10-20 約 37.6 MiB、10-21 約 32.4 MiB（不含索引；索引平均約 2.2 KB／篇） |
| 目前超過 30 天且符合條件 | 74 篇（第一次排程只會縮減這些，遠低於 200） |
| 最大單一來源 | DEV Community 7 天 2,648 篇、52.5 MiB（約 20 KB／篇，7 天文章列資料約三分之一）；其他前 10 名皆 ≤ 4.1 MiB |

**穩態估算**（每日 N≈4,000 篇、55% 有正文、縮減可省約 10.5 KB／篇、約 95% 不受保護）：

- 每日新增約 33 MiB 列資料＋約 8.5 MiB 索引 ≈ **41 MiB／天**。保存天數 D 內的正文窗口約 D × 41 MiB：D=30 約 1.2 GiB，D=7 約 290 MiB。**500 MB 的 Free Plan 在目前入庫量下，30 天正文保存不可能成立**；即使最短 7 天，也只剩約 180 MiB 給其他資料與已縮減的舊列。
- 縮減後永久殘留約 1.4 KB 列＋索引＋版本與來源證據（`article_revisions` 約 54 MB、`article_discoveries` 約 30 MB），合計約 3.5–4.5 KB／篇，即 **約 13–17 MiB／天的無上限成長**。只靠正文縮減，DB 仍會在數週到一個多月內再次碰到 500 MB。
- 排程速率：每天需要縮減約 2,100 篇（4,000 × 55% × 95%）才跟得上；預設 200 篇／天只有約 10%。現在 backlog 很小（74 篇），但 2026-10-16 單日入庫 10,692 篇（5,739 篇有正文），約 2026-11-15 起會一次進入可縮減範圍，以 200 篇／天要將近一個月，同時每天又新增約 2,100 篇，永遠追不上。

**追趕設計（提案，未改預設）**：縮減 RPC 在交易內逐篇鎖住來源列直到 commit，同一來源的 refresh 入庫會等它；所以加速優先「縮短間隔、維持批次」，而不是放大批次。`ARTICLE_RETENTION_INTERVAL_MINUTES=60` 搭配批次 200，每天最多 4,800 篇，單次鎖定時間與現在相同，足以追上上述 backlog 與日增量。`30 days／200／1440` 預設值本次未改，需使用者決定。

**入庫治理選項（提案，未實作；不封存、不刪除既有文章）**

| 方案 | 預估效果（以上表為準） | 資料完整性／閱讀價值 | 實作成本 |
|---|---|---|---|
| 每來源每日入庫預算（例如 200 篇），超額記錄而非靜默丟棄 | DEV 919→200、SMH 310→200、The West 207→200，24 小時新增約 −21%（−836 篇）；DEV 的列資料約佔 7 天總量 1/3，影響最大 | 超額項目不入庫，需要記錄超額數與被略過的 URL，否則無法追溯；對高產量投稿平台是主動選擇少收 | 中：`ingest_article_batch` 前計數、超額 ledger、後台設定與告警 |
| 高位元組來源只存摘要（把既有 `fulltext_policy=summary_only` 從「只影響閱讀」延伸到「入庫不存正文」） | DEV 一個來源即約 −7 MiB／天（7 天文章列資料約 1/3） | 列與 URL 全保留，閱讀頁導向原文；外連探勘只能用摘要；已訂閱來源要另外決定 | 低–中：入庫時依來源政策清掉 content，與縮減共用語意 |
| `search_vector` 只索引標題＋摘要 | 有正文的列 `search_vector` 平均 5.9 KB，比正文本身（4.1 KB）還大；改成只索引標題摘要，有正文的列約省 45% | 正文仍可閱讀，但全文搜尋不再命中正文詞彙（縮減後的文章本來就不命中） | 中：generated column 改寫需重建欄位與 GIN 索引，大表要離峰 |
| 舊文章列到期 | 讓低頻來源也能依保存時間淘汰歷史，與篇數上限並用 | 會失去歷史文章與其已讀訊號；收藏、人工引用與暫存受保護 | **已實作可選的 14 天 TTL，預設關閉**，見 [文章到期刪除](#文章到期刪除ttl120)；原有篇數政策見 [每來源文章上限](#每來源文章上限) |
| 保留完整 feed reader，改用付費方案 | Pro 方案 8 GB：不縮減約半年；30 天縮減下約 1.2 GiB 窗口＋每天 13–17 MiB，約一年以上 | 不流失任何 RSS 項目 | 低：成本由方案費用承擔 |

建議預設（待決定）：先對 DEV Community 這類高位元組來源啟用「入庫只存摘要」，同時把 retention 間隔改為 60 分鐘、保存天數評估 14 天；每來源預算先只做告警（現有 24 小時 500 篇門檻），觀察 7 天後再決定是否硬性限額。

觀測面：`GET /api/admin/operations/ingest?hours=24|168` 與後台「來源入庫量與版本更新」的 24 小時／7 天切換，列出每來源新增篇數與超門檻來源；每來源位元組目前沒有 API，需用 RUNBOOK 的逐來源 `pg_column_size` 查詢。全站容量警戒沿用「容量成長趨勢」與每表容量面板。

## 每來源文章上限

#117、#118 之後使用者決定的政策：每個來源預設最多保留 **1000 篇**，超過就刪除最舊的文章。正文縮減讓每篇變小，篇數上限限制每來源的未受保護文章數；另可選擇下方的 TTL，淘汰未達篇數上限的低頻來源歷史。

**為什麼用篇數而不是天數**：同樣 1000 篇，高頻來源（DEV Community 約 800 篇／日）只留約一天，低頻來源（TIME 約 6 篇／日）可留數個月。2026-10-22 正式資料庫唯讀查詢：378 個來源、每來源中位數 20.5 篇，只有 8 個來源超過 1000 篇，合計多出 8,680 篇、約 45 MB 列資料，其中約 36 MB 來自 DEV 一個來源。天數制會連低頻來源的歷史一起砍掉。

**規則**（全部在 `enforce_article_cap` RPC 內，見 `migrations/20261022120000_article_cap.sql`）：

- 依 `timeline_at`（`least(coalesce(published_at, discovered_at), discovered_at)`）由新到舊排名，保留最新的上限篇數，刪除更舊的。未來日期會被壓回首次抓取時間，不會永遠排在最新。
- **受保護的文章不刪除，也不計入上限**：任何使用者的收藏或稍後讀（`user_bookmarks`），後台人工事件引用（`fact_articles`，含已排除的連結），以及管理員在[後台清理](ADMIN_CLEANUP.md#預覽暫存與刪除)暫存中的文章（`staged_at`，承諾可用原 ID 還原）。若收藏算進上限，收藏夠多時被擠掉的反而會是新文章。
- **已讀紀錄不受保護**，隨文章一起 cascade 刪除；否則讀得多的使用者會讓整個來源無法淘汰。訂閱的來源同樣套用上限。
- 探索實際在跑時（`FEED_DISCOVERY_ENABLED=true` 且後台沒有暫停，與探索排程用同一個 `can_start`），尚未完成外連抽取的版本保留到上限的 1.5 倍，超過仍照刪。探索關閉或暫停時沒有東西會完成抽取；封存的來源也不會被採集。這三種情況不啟用這層保護，否則上限會默默變成 1.5 倍。
- 每來源可在後台「來源設定」覆寫上限（`feeds.article_cap`，100–100000，留空用全域）；全域值與開關在 `article.cap` 設定（見 [GLOBAL_SETTINGS](GLOBAL_SETTINGS.md)）。

**不讓刪掉的文章被抓回來**：文章以 `(feed_id, url)` 判斷重複，刪掉後只要 URL 仍在 feed 裡，下一次 refresh 就會當新文章再寫一次。既有的 `article_cleanup_tombstones` 是一個 URL 一筆，用在自動淘汰會無限成長；改為每個來源一個水位線 `feeds.article_cap_evicted_through`（已刪除文章中最新的 `timeline_at`）。入庫 trigger 對「該來源尚不存在、`timeline_at` 不晚於水位線」的新列直接略過，這些列本來也會在下一輪被刪。已存在的列（受保護或保留待抽取）照常更新。沒有發布日期的項目以抓取時間計，所以若來源反覆列出已刪除的無日期項目，仍會被當新文章收回；正常 feed 只列最近 20–100 項，不會碰到。調高上限不會清除水位線，比水位線舊、從未入庫的項目仍會被略過。

**排程與鎖**：worker 的 `article_cap` 週期工作每 60 分鐘一批、每批最多刪 500 篇（程式碼常數，非設定），依超出量由大到小處理來源。每輪先以交易 advisory lock 序列化，重疊的第二輪直接回傳 0。逐來源先不加鎖排名，沒有可刪的（超量全是受保護或保留待抽取）就不鎖；有可刪的才 `FOR UPDATE SKIP LOCKED` 鎖住來源列（與 `ingest_article_batch` 同順序）並在鎖內重新排名，正在入庫的來源本輪略過、下輪再處理，不會讓 refresh 等待。文章列同樣先 `SKIP LOCKED` 再以新的語句快照重新檢查保護條件，與正文縮減的作法相同：在途的收藏插入會持有 FK 的 KEY SHARE 鎖，該文章本輪跳過，收藏照常提交。批次維持 500，限制單輪鎖住來源列的時間。第一次上線約 18 批（18 小時）清完既有的 8,680 篇；之後每日約千餘篇，每小時一批足夠。

**操作**：後台「儲存與容量」的「每來源文章上限」卡片可切換開關、調整全域上限與預覽下一批（預覽不刪除，以表單上尚未儲存的上限計算）。降低上限或重新啟用時會要求確認；「來源設定」新增、調低或清除單一來源的覆寫時也會確認（清除會改用全域上限，可能比原覆寫低）。`POST /api/admin/retention/article-cap/run` 預設 dry-run，明確 `dry_run=false` 才刪除，`max_per_feed` 只套用到沒有覆寫的來源；開關只控制排程，管理者仍可手動預覽或執行。回傳 `feeds_over_cap`、`excess`（以快取的 `article_count` 計，含受保護文章，是上限估計）、`eligible`、`deleted`、`skipped_feeds`。worker 每輪的結果記在 `worker_runs`，後台總覽的「各排程最近一次執行」列出 `article_cap` 的狀態，刪除數在 `GET /api/admin/operations` 的 `latest_runs.article_cap.summary`。

**閱讀端**：高流量來源的舊文章會定期消失。整頁標已讀（`POST /me/reads/mark-all` 帶 `article_ids`）先略過已不存在的文章再寫入，不會因為頁面上一篇已被刪除就整批 409；單篇標已讀或收藏一篇已刪除的文章仍回錯誤，離線重送則回報 `unavailable`。

**刪除不可還原**。刪除會連帶清掉 `article_revisions`、已讀紀錄與同步快取中的那篇文章；PostgreSQL 刪除後檔案不會立刻縮小，空間由之後的新文章重用，所以效果是「容量停止成長」，不是 Dashboard 數字立刻下降。部署前的備份、預覽查詢與回滾見 [RUNBOOK](RUNBOOK.md#每來源文章上限)。

新增數改由入庫 RPC 依 `INSERT ... RETURNING (xmax = 0)` 回報（`20261210000300_lean_pipeline.sql`），不再是抓取前後的篇數差，淘汰與 refresh 交錯也不會讓自適應間隔誤判。

## 文章到期刪除（TTL，#120）

TTL 會永久刪除整篇文章，與正文縮減及每來源篇數上限分開控制。`article.ttl` 的預設為 `{ "enabled": false, "days": 14 }`，新舊部署都不會因升級而自行開啟；保存天數接受 1–3650 的整數，不新增環境變數。後台「儲存與容量」可儲存開關與天數、預覽下一批，並在明確確認後手動執行。啟用或縮短已啟用政策的天數時，也會先要求確認。版本衝突或儲存失敗會重新載入目前設定，保留管理員的草稿。

**日期與保護規則**：只有 `timeline_at < now() - make_interval(days => days)` 的文章到期，恰好在邊界上的文章保留。`timeline_at` 是 `least(coalesce(published_at, discovered_at), discovered_at)`：缺少發布日期與未來日期使用首次發現時間；今天才抓到、但發布時間很舊的文章會立即符合 TTL，不額外保留抓取後 14 天。舊資料的 `discovered_at` 已由首次 `fetched_at` 回填。比較使用 `timestamptz` 的同一時間點，來源時區不改變期限；持續 refresh 的 `last_seen_at` 不會續期。

任何使用者的**收藏／稍後讀**（`user_bookmarks`）、**人工事件引用**（`fact_articles`，含已排除的連結）與**後台暫存**（`staged_at`）都保護文章。與 article cap 相同，訂閱本身及已讀紀錄不保護文章，已讀紀錄隨文章 cascade 刪除；版本與搜尋索引隨文章清除；同步快照的摘要 digest 隨之改變，client 下一次同步就會替換快取。尚未完成外連抽取的版本也會到期，TTL 不依賴 Discovery 開關或抽取完成狀態。仍開著舊文章的頁面之後操作可能得到不存在／離線 `unavailable`；整頁標已讀沿用先略過不存在 ID 的行為。

**分批與並行**：`article_ttl` 為獨立工作種類，每 60 分鐘最多刪 500 篇（程式碼常數；每輪 timeout 900 秒）。每次 claim 與執行前讀取設定，停用或設定讀取失敗時不啟動新批次，queued 工作保留；已進入同步資料庫執行的那一批仍可能完成。關閉 TTL 不關閉 article cap、正文縮減、Refresh、Discovery 或來源評審。交易 advisory lock 防止兩輪 TTL 重複執行；先選候選，再以 `FOR UPDATE SKIP LOCKED` 取得來源列，鎖內重查，文章列鎖定後以新語句快照再次檢查收藏／引用／暫存。與 cap／入庫共用先來源、後文章的鎖順序，忙碌來源本輪略過，之後重試。來源篇數由 `articles` 的 statement trigger 維護。

理論吞吐為 500 × 24 = **12,000 篇／天**，高於 #117 觀察的約 4,000 篇每日入庫；清理 backlog 的粗估天數為待刪量 ÷（12,000 − 每日新增到期量）。這不是保證：鎖競爭、失敗、受保護資料與停機會降低速率，需看每輪結果及實際成長。收藏與人工引用無保存期限，所以 TTL 也不是資料庫容量硬上限。

**防止 RSS 立即重新匯入**：沿用 `guard_removed_article`，保留人工刪文 tombstone 與 article-cap 水位線。TTL 啟用時，只對尚不存在的文章檢查目前期限，已過期的發布日期項目不再入庫，連從未入庫的舊日期歷史也略過；仍存在的受保護文章可以繼續 upsert。TTL 不建立永久日期水位線，停用後不再套用期限，延長保存天數後新期限內的歷史可再入庫，但仍受獨立的 cap／人工刪除政策限制。

缺少日期或未來日期的項目若刪完重抓，首次發現時間會重設，無法只靠日期辨認。私有 `article_ttl_reingest_guard` 因此每來源只保存最近 **1000 個**此類 TTL 刪除 URL 的 hash，不留原始 URL，也不逐篇新增永久 tombstone。TTL 關閉時忽略此快取，重啟時繼續使用；若來源長期重送超過 1000 個無日期項目，已擠出快取的舊項目可能再次入庫。延長天數不自動清除此快取；人工重設方式與回滾契約見 [RUNBOOK](RUNBOOK.md#文章到期刪除ttl120)。

**API 與觀測**：

```text
POST /api/admin/retention/article-ttl/run?days=14&limit=500
X-API-Key: <admin key>
```

預設 `dry_run=true`，只有明確 `dry_run=false` 才刪除。`days` 未提供時用已儲存的天數，`limit` 為 1–1000、預設 500；手動預覽／執行不受排程開關限制，後台預覽用表單的草稿天數。回應中的 `expired` 是全站到期總量，`protected` 是其中受保護量，`eligible` 是本批最多處理的候選數，`deleted` 是實際刪除數，`skipped_feeds` 是忙碌而略過的來源數。`reads_affected` 在預覽時計本批候選的已讀紀錄數，套用時計實際刪除文章的已讀紀錄數；`deletion_delay_seconds` 是本批實際刪除文章超過截止時間的秒數總和，預覽為 0。預覽不鎖定未來結果，套用時會重查，因此在途收藏或入庫可能讓結果改變。

`worker_runs`／heartbeat 與後台「各排程最近一次執行」包含 `article_ttl`。`GET /api/admin/operations` 的 `latest_runs.article_ttl.summary` 提供最近一輪明細；`article_ttl_24h` 提供最近 24 小時成功排程的刪除總數 `deleted` 與按刪除篇數加權的平均到期延遲 `average_delay_seconds`（無刪除時為 null），不包含排程外手動執行。資料庫失敗仍沿用 queue 的有界重試與錯誤類別紀錄。

**容量維護**：DELETE 產生的空間由一般 VACUUM／Autovacuum 回收後供後續寫入重用，不承諾 `pg_database_size()` 立刻下降。高寫入表的 Autovacuum 門檻、容量逼近時的追趕批次與人工 VACUUM 見 [Autovacuum 調參與資料庫維護](#autovacuum-調參與資料庫維護120)；沒有任何 VACUUM FULL 排程。

## 每日容量歷史

worker 隨常駐的來源評審設定監看另跑 `storage` 佇列工作，每小時檢查一次；資料庫只保存 UTC 每天第一筆成功的採樣。即使 refresh／discovery／retention 三種排程全部關閉，worker 仍監看獨立評審設定並需要 Supabase client。沒有新增開關或環境變數，也不會因此啟用正文縮減。

`record_article_storage_snapshot` 在交易 advisory lock 下去重，當天已有採樣就不再掃描文章。成功採樣與去重都是安全可重跑；資料庫故障沿用 queue 的三次重試／退避，失敗不停止採集。`article_storage_snapshots` 僅保存日期、採樣時間與既有即時快照的九項 aggregate，不留正文、URL 或使用者資料。保留最近 90 個 UTC 日，每次檢查刪除更早紀錄；停機不補造歷史。

`GET /api/admin/retention/history?days=30` 僅讀已保存紀錄，`days` 範圍 1–90；與其他管理端點共用管理 session／機器 API Key 驗證。回傳 `observed_at`、`retention_days`、按日期升序的 `points` 與 `growth`。不在 GET 中採樣、不因開管理頁增加掃描成本。

至少兩次採樣、跨滿 24 小時才有 `growth`；否則為 null。成長率是查詢視窗內最早與最新採樣的差，除以實際 elapsed days，包含文章數、table／index／total／database bytes。缺日使用實際間隔，負增量保留，不視為錯誤。它是期間平均淨變化，不是新增文章吞吐量、清理回收量或 quota 預測；database bytes 也包含其他 schema。即時快照與最近 30 天歷史各自載入，後台標示最近採樣時間與計算區間，無紀錄、資料不足與載入失敗分開呈現。

部署需新增容量歷史 migration，順序見 [RUNBOOK](RUNBOOK.md#每日容量歷史)。只有 service_role 可讀寫私有 RLS 表並呼叫 INVOKER RPC，PUBLIC／anon／authenticated 無權限。

## 每表容量與 MVCC 觀測

#114 E：資料庫逼近 500 MB 時，要分清「有效資料成長」與「VACUUM 已回收、可在表內重用但檔案沒縮小的空間」，不能把相鄰兩日快照的差額都歸因於 bloat，也不應把 `VACUUM FULL` 當例行任務（`ACCESS EXCLUSIVE` 鎖、重建暫存空間與逾時風險，手動步驟見 [RUNBOOK](RUNBOOK.md#資料庫接近-supabase-容量上限)）。

`20261022020000_storage_observability.sql` 在既有每日採樣的同一列新增 `tables` 快照（同一 advisory lock、UTC 每日去重與 90 天保存期）。`table_storage_stats()` 只讀 catalog 與 `pg_stat_user_tables`／`pg_stat_database`，不掃表內容；取 `driftread` schema 依總量前 25 大的表，並固定包含 `articles`、`article_revisions`、`article_discoveries`、`sync_changes`、`discovery_targets`、`background_jobs`。每表保存 heap（`pg_table_size` 扣掉 TOAST）、TOAST（含其索引）、index、合計 bytes，`n_live_tup`、`n_dead_tup`、累積 `n_tup_ins／upd／del／hot_upd`、`last_vacuum`、`last_autovacuum`、`vacuum_count`、`autovacuum_count`，以及資料庫層級的 `stats_reset`。部署當天已採樣過的日子會在下一次每小時檢查補一次表快照，不重掃文章、不改當天 aggregate。

`GET /api/admin/retention/tables?days=7`（`days` 1–90）回傳即時的 `current`（同一函式，GET 不寫入）與相鄰兩筆已保存表快照之間的 `intervals`（最新在前，缺日保留實際間隔）。區間增量是累積計數相減：任一計數變小（單表重設、crash recovery）或 `stats_reset` 改變時，該表的 INSERT／UPDATE／DELETE／HOT 為 null（後台顯示「無法計算」），不顯示負數；新出現的表也不相減。容量變化保留負值。`n_dead_tup` 與比例是 PostgreSQL 的估計值，代表可被 VACUUM 回收的舊列版本；表內空閒空間要另外用 `pgstattuple` 量測，見下一節。`20261210070000_db_maintenance.sql` 之後的快照另含 `database_bytes`、`reltuples`、`n_mod_since_analyze`、`n_ins_since_vacuum`、analyze 時間／次數，以及各表**生效中**的 Autovacuum 參數（reloptions 覆寫或伺服器預設）與 `vacuum_trigger_dead`（下一次 Autovacuum 的 dead tuple 門檻 = threshold + scale_factor × reltuples）；之前保存的快照沒有這些欄位。

## Autovacuum 調參與資料庫維護（#120）

#120 P1／P2：先讓 PostgreSQL 的一般回收跟上寫入，再用 TTL／cap 控制存活窗口；固定週期 `VACUUM FULL` 不是完成條件，也沒有排程。

**每表 Autovacuum**：`20261210070000_db_maintenance.sql` 只對兩張高 churn 表設定 reloptions，不改資料庫預設、其他 schema 或 cost limit（原本的第三張 `article_discoveries` 已由 `20261210000300_lean_pipeline.sql` 移除）：

| 表 | vacuum scale／threshold | 其他 | 理由 |
|----|------------------------|------|------|
| `articles` | 0.05／500 | insert scale 0.05、analyze scale 0.05 | 2026-10-29 量測 35,181 列、4,083 dead tuples（10.4%），預設門檻 50 + 0.2 × 35,181 ≈ 7,086 讓 dead space 等好幾天；新門檻約 2,259 |
| `article_revisions` | 0.05／500 | insert scale 0.1 | 以插入為主，dead tuples 來自每篇 10 版的修剪 trigger |

threshold 500 讓小表不會每幾筆寫入就 vacuum。數值以 issue 的 2026-10-29 唯讀量測為基準；2026-12-10 再查正式環境時 `driftread` 各表已沒有資料，無法重測，部署後要照 [RUNBOOK](RUNBOOK.md#autovacuum-調參與資料庫維護120) 做 7–14 天前後對照。回復預設用 `ALTER TABLE ... RESET (...)`。

**容量等級**：`DATABASE_QUOTA_MB`（預設 500，低於 50 或格式錯誤時退回 500）對照 `pg_database_size()`（含其他 schema，與 Supabase 配額同口徑）：< 80% 正常、≥ 80% `warning`、≥ 90% `critical`、≥ 100% `exceeded`。`database_capacity()` 是 service-only INVOKER RPC，只讀 catalog 大小，不掃表。它和[容量上限](#容量上限)的儲存護欄 `DRIFTREAD_STORAGE_LIMIT_MB` 是兩條獨立的線：護欄量 `driftread` schema 的檔案大小，超過就暫停排程抓取；這裡量整個資料庫，只用來顯示等級與讓已啟用的 TTL／cap 追趕，不暫停任何東西。護欄觸發後若要縮檔，可用後台的有條件 VACUUM FULL（見下方）取代手動 SQL。

### 容量逼近時的追趕

worker 的 TTL 與每來源上限排程，在**各自已啟用**且本批 `eligible` 達滿批 500 時，若容量達 `warning` 以上，同一輪最多再跑 3 批（每輪最多 2,000 篇，仍是同一個 RPC、同樣的保護與鎖）。每一批前重讀設定，關閉或改了天數／上限就停止；容量探測失敗視為沒有壓力，不會多刪。回應的 `catchup_batches` 記錄多跑的批數；`expired`／`protected`、`feeds_over_cap`／`excess` 是第一批的快照，其他計數為加總。這只加快已核准政策的執行，不會開啟任何刪除功能。

### 後台量測與人工 VACUUM

`GET /api/admin/maintenance/plan` 回傳容量、等級、最近 14 天平均淨成長與預估到達配額天數（成長 ≤ 0 或歷史不足時為 null），以及這兩張表的大小、dead tuples、`vacuum_trigger_dead`、是否已調參、最近 Autovacuum、最近 20 筆維護紀錄。預設只讀 catalog；`measure=true` 才用 `DATABASE_URL` 連線對每張表的 heap 與 TOAST 執行 `pgstattuple_approx`（60 秒 statement timeout、3 秒等鎖），回報空閒空間、dead tuple 位元組與掃描比例。索引不量測，所以可回收量是保守估計。`pgstattuple` 需要在 Supabase Dashboard 手動啟用；未安裝、無權限、被鎖或沒有 `DATABASE_URL` 時，該表回傳原因碼，不影響其他欄位。

`POST /api/admin/maintenance/runs`，body `{"table": "<表>", "action": "vacuum" | "vacuum_full"}`，回 202 後在背景執行，後台每 5 秒輪詢 plan 直到結束。`table` 只接受上述兩張表，SQL 是固定語句加 `psycopg2.sql.Identifier`，不接受任何其他輸入。

- `vacuum`：`VACUUM (ANALYZE)`，SHARE UPDATE EXCLUSIVE 鎖、不擋讀寫；30 分鐘 statement timeout。只需要 `DATABASE_URL`。
- `vacuum_full`：`VACUUM (FULL, ANALYZE)`，ACCESS EXCLUSIVE 鎖、重寫整張表。`DB_VACUUM_FULL_ENABLED` 預設關閉（只有 true/1/yes/on 會開啟）；開啟後每次請求仍由伺服器**重新量測**，以下任一條件不符就記一筆 `skipped` 並回 409 與原因：已量到可回收空間（`free_space_unmeasured`）、可回收量 ≥ 16 MiB 且 ≥ 表大小 20%（`reclaim_too_small`）、配額餘裕 ≥（表大小 − 可回收量）× 1.2（`insufficient_headroom`，重寫期間新舊兩份並存）、同表 24 小時內沒有成功的 FULL（`cooldown`）。等鎖 3 秒、statement timeout 10 分鐘，失敗不自動重試。

兩種動作都用獨立的 autocommit 連線（VACUUM 不能在交易內執行，所以不走 RPC），設定 `client_connection_check_interval` 讓 API 程序消失時伺服器取消語句，並以 session advisory lock 保證同時只有一個維護作業。需要 session 模式連線（Supabase pooler 的 5432 埠），交易模式 pooler 不保留 SET。私有 `db_maintenance_runs` 記錄表名、動作、狀態、原因碼、前後表／資料庫大小與 SQLSTATE（不存例外文字）；部分唯一索引保證最多一筆 `running`，超過 45 分鐘仍為 `running` 的紀錄會在下一次請求時標為 `interrupted`，紀錄保留 180 天。

## 來源入庫量與版本異常

#114 D 與 B 的最後一點：只做觀察與後台標示，**不**限制每來源每日入庫量、不節流、不封存、不啟用 retention；那些是待使用者決定的產品政策。

`GET /api/admin/operations/ingest?limit=10&hours=24`（`limit` 1–50；`hours` 只接受 24 或 168，#117）呼叫 `source_ingest_activity(hours, limit, …門檻)`，回傳最近 24 小時或 7 天：

- `top_ingest`：新增文章最多的來源，含其中 `backfill`（舊文回填）篇數，區分刊登時間與入庫時間。
- `top_bytes`：依新文章實際儲存大小排序的來源（migration `20261222110000_ingest_bytes`）。每筆的 `new_article_bytes` 是視窗內首次入庫的文章現在的 `pg_column_size(title + summary + content)`，也就是 TOAST 壓縮後的大小；已縮減正文的文章只計剩下的部分，不含索引、版本紀錄與 MVCC 空間，所以加總不等於資料庫成長量。用途是回答「誰在吃空間」：一個每天幾百篇短訊的來源與每天幾篇長文的來源，篇數排名看不出差別。每篇新文章多一次主鍵查詢（函式原本就以主鍵關聯文章取 `fetched_at`）。所有清單的每筆都帶這個欄位。
- `top_revisions`：版本更新（`revision_number > 1`）最多的來源，含被更新的文章數、與前一版比較的正文變更數與僅中繼資料變更數（前一版已清除者兩者都不計）。
- `flagged`／`flagged_sources`：在截斷前對**全部**來源套用門檻的結果。只靠「每篇平均版本」超標的來源，總更新數未必排得進 `top_revisions`；所以超標總數與清單（最多 `limit` 筆）由 SQL 另外計算，不從兩份前 N 名推算。門檻值只在 Python 定義、以參數傳入；判斷式只在 SQL 寫一次，每筆回傳 `alerts`（超標原因），API 原樣顯示。

查詢只走新索引 `article_revisions(recorded_at)` 的時間範圍，再以主鍵關聯文章，不全表掃描 `article_revisions` 或 `articles`。每篇新文章入庫時都會在同一交易記錄版本，之後的版本更新，所以新增篇數即使第 1 版已被 10 版上限清掉仍是精確值；版本更新數在單篇一天超過 10 次時是下限。`article_revisions` 只新增不更新，額外索引不影響 HOT 更新。

標示門檻（`backend/services/ingest_activity.py`，也列在 [FEATURES](FEATURES.md#6-生效中的限制與門檻)）：24 小時新增 ≥ 500 篇；版本更新 ≥ 200 次；或至少 30 次更新且每篇平均 ≥ 3 次。7 天視窗只有新增篇數門檻乘以 7；版本更新的兩個門檻不變：每篇只保留 10 個版本，版本數在長視窗內有上限，放大門檻會讓同一個持續重送的來源在 7 天裡反而不被標示。因此 7 天視窗也會標示「每篇每天一版、連續一週」這類較慢但持續的重送。超過門檻只在後台列出原因與筆數，請人工判斷是真實新聞量還是來源反覆重送相同項目。

## 來源抓取診斷（#106）

時間欄位分別表示：`last_fetch_at` 是外連開始嘗試，`last_ok_at` 是 HTTP 抓取／解析成功（包含 304），`last_fetched_at` 是既有刷新完成時間（也包含准入排除）。`last_ok_at` 不代表文章已成功入庫；寫入失敗仍保留傳輸成功的證據，並另外記錄失敗、退避與下次嘗試。

`feeds.last_fetch_result` 保存最新一次的有界診斷，公開 API 僅提供安全結果碼、時間與計數，不保存原始外連／DB 例外或回應內容。舊來源維持 null，不能事後推測歷史原因。後台使用中及封存列表會區分等待首次抓取、歷史原因未知、准入排除、空內容、解析／傳輸／寫入失敗，並顯示未封存來源的 `next_fetch_at`。

| `outcome` | 語義 |
|---|---|
| `in_progress` | 已開始；尚無完成結果，可能仍執行或中斷，不能宣稱成功 |
| `fetch_timeout`／`http_error`／`fetch_failed`／`parse_failed` | 逾時、HTTP 錯誤（附狀態碼）、其他抓取錯誤、RSS／Atom 解析失敗 |
| `ingest_failed` | 抓取成功，但文章保存、計數或完成狀態寫入未完成；不保存本輪新 validator |
| `excluded` | 准入檢查排除並封存；管理端另外提供既有排除原因 |
| `empty_feed` | RSS／Atom 解析成功但零項目；傳輸成功與有文章可讀分開呈現 |
| `no_usable_entries` | 所有解析項目皆缺少網址，沒有可入庫項目 |
| `unchanged`／`updated`／`not_modified` | 文章總數未增加、增加、HTTP 304 |

有 body 時記錄 `entries_seen`、`missing_url`、`duplicate_entries`（同批完全相同網址）；成功完成另外記 `upserted`（含更新）、`new_articles`（入庫 RPC 回報的實際新增列數）與 `total_articles`；項目指紋未變而略過入庫時另記 `items_unchanged`。這些不是跨來源去重數；鏡像准入排除仍由來源身分檢查負責，不能把「無新增」都說成被判重。

零文章來源或上次 `ingest_failed` 的排程會略過 validator、重新下載 body，避免 304 掩蓋未完成的入庫；其他排程維持 conditional GET。後台單筆「更新文章」一律重新下載。

`20261017135504_atomic_feed_article_counts.sql` 將計數維護移到每批最多 200 篇的 `ingest_article_batch` 交易內：先鎖來源，再保存文章與 provenance，最後精確重算 `article_count`。後續批次、語言判定或完成狀態更新失敗，不會讓已提交文章留下舊計數。Python 不再將先前讀到的 COUNT 寫回；刷新及 discover/import 共用 service-only、INVOKER 的 `reconcile_feed_article_count`，以相同來源鎖重算並回傳整數。這不把 DB 錯誤偽裝成抓取成功，原失敗狀態與退避仍保留，未知計數不當 0。

`20261210000300_lean_pipeline.sql` 起，`article_count` 由 `articles` 的 statement-level AFTER INSERT／DELETE trigger（transition table）增量維護，migration 一次對齊既有值；所有寫入／刪除文章的路徑（入庫、cap、TTL、後台清理）都先鎖來源列，因此並發增量不會遺失。304 與指紋略過直接使用已維護的計數，不再 `count(*)`；`reconcile_feed_article_count` 保留給 discover/import 與人工修復。

`last_fetch_result.stage` 使用固定階段碼：`admission`、`ingest`、`language`、`completion_update`，成功為 `complete`（舊版另有 `record_fetch`、`count_before`、`count_after`、`count_reconcile`，計數改由 trigger 維護後移除；舊列仍可能留著這些值）。失敗日誌只記來源 ID 與階段，不記原始例外或憑證。舊版 `ingest_failed` 沒有階段，不能事後推斷其底層例外。全目錄唯讀核對與各時間點證據見 [#106 調查](ISSUE_106.md)。

## Worker 監控

`GET /api/admin/operations?limit=20`（需 `X-API-Key`）提供 worker heartbeat、最近迴圈與最近失敗數。refresh、discovery、retention、storage 分別記錄，每 30 秒更新 heartbeat；超過 90 秒視為 stale。正在執行但 heartbeat 過期的 run 在讀取時呈現 interrupted；尚無紀錄呈現未知。這是近期執行視窗，不是每日累積報表。

近期視窗常被頻繁的 refresh 填滿，所以另回傳 `latest_runs`：每種 kind 在保存期內最近一次 run，沒有則為 null；由 `latest_worker_runs(kinds)` RPC 一次取回（每個 kind 一次 `worker_runs(kind, started_at DESC)` 索引的 LIMIT 1 查詢），不為每個 kind 各發一次 PostgREST 請求。每個 worker loop 的 heartbeat 另帶 `config`：該 worker 程序實際生效的（含後台執行設定的覆寫，見 [GLOBAL_SETTINGS](GLOBAL_SETTINGS.md#執行設定)）`FEED_REFRESH_ENABLED`、`FEED_DISCOVERY_ENABLED`，以及 `ARTICLE_RETENTION_ENABLED`／保存天數／批次／間隔（只有布林與整數，無密鑰）。`worker_config` 取最新一筆帶設定的 heartbeat，標示回報時間與是否過期；舊版 worker 不帶設定時為 null，後台顯示「狀態未知」，不當成已停用。排程縮減啟用時一律直接套用（`mode=apply`），不做 dry-run；後台手動縮減仍預設 dry-run。API 容器的環境變數可能與 worker 不同，所以不從 API 讀取。

監控寫入失敗會記錄 log，不停掉擷取。私有表不開放 anon／authenticated。run 與 heartbeat 保留 30 天，每小時最多清除 1000 筆過期紀錄。狀態查詢最多回傳 100 個 run、200 個 worker。主要文章寫入／抽取移到 thread，但其他短同步 DB 操作仍可能短暫延遲 event loop，heartbeat 並非獨立程序的存活探針。

## 驗證

後端使用 `pytest`，前端使用 `npm test -- --watch=false` 與 `npm run build`。Backend CI 使用 PostgreSQL 17 service，設定 `DRIFTREAD_TEST_DATABASE_URL` 讓 `tests/test_postgres_lifecycle.py` 自動建立專用隔離資料庫、用實際 runner 執行完整 migration chain 與 SQL fixtures，並以獨立連線驗證未提交收藏／已讀／訂閱的 FK 鎖、新正文與舊抽取完成標記、正文縮減與相同版本 refresh 的競態。另驗證真正的 anon 拒絕與 owner RLS。只有 localhost 的 `*_test` 資料庫可作為建立測試資料庫的入口；不使用正式 `DATABASE_URL`。本地未提供測試 URL 時會 skip，CI 必須執行。
