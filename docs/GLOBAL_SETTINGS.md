# 全域設定管理

## 自動探索暫停與啟用

後台「總覽」及「待探索來源」頁有共用的自動探索開關，不需重啟 API／worker。`discovery.control` 存 `{ "enabled": true|false }`，預設 true 以保留既有部署意圖；真正執行仍須部署主開關 `FEED_DISCOVERY_ENABLED=true`，後台與 MCP 都不能繞過它。部署未開放時顯示原因，不能透過按鈕啟用爬取。

暫停保留候選、待探索 URL 與背景 queued 工作；worker 不再啟動 discovery 工作。執行中的探索 cycle 每秒重讀開關，關閉或讀取失敗即取消 coroutine，不把暫停計成來源抓取失敗。已送出的網路請求、已提交到 thread 的同步資料庫操作仍可能完成；暫停回應表示設定已儲存，不代表所有遠端 I/O 已停止。啟用後依既有排程接續，不清空佇列，也不強制立即跑一輪。

暫停同樣作用於文章入庫路徑（#114）：排程 RSS refresh、`/admin/feeds/refresh-due` 與使用者 discover/import 照常保存文章，但不解析外連、不建立或更新 `discovery_targets`／referrer。`upsert_articles()` 以 200 篇為一批，每批寫入前讀一次開關（不逐篇查詢）；已讀到「啟用」的那一批可以完成，下一批起生效；讀取失敗視同暫停，不讓 refresh 失敗。這些版本留在待抽取佇列，恢復後由 backlog 補抽。代價：尚未抽取的版本不符合正文縮減條件，暫停越久，可縮減的正文越少（見 [CRAWLER_OPERATIONS.md](CRAWLER_OPERATIONS.md#預覽與縮減正文)）。管理員手動 seed 網站種子（`POST /api/admin/discovery/targets`）屬明確的人工操作，不受暫停限制。

來源評審、採樣、外部 MCP 提交與 AI metadata 准入只受獨立 `source.review` 政策控制；探索開關及 `FEED_DISCOVERY_ENABLED` 不改寫評審決策，也不強制人工覆核。引用證據自動收錄（`referrer_auto`）仍屬探索管線，SQL 與暫停共用設定列鎖；AI 准入不取得該鎖。既有 RSS 更新及管理員操作照常。評審停用不啟動採樣或付費，skip 只控制有效決策是否需人工覆核，詳見 [來源評審](SOURCE_REVIEW.md#啟用與人工覆核)。

`GET /api/admin/discovery/control` 回傳 `enabled`、`deployment_enabled`、`effective_enabled`、`version`、`updated_at` 與 `backlog`（見下方「待審核上限」）；`PATCH` 接受 `{enabled,expected_version}`，版本衝突回 409。既有 settings PUT 也可儲存此已註冊 key。`POST /api/admin/discovery/run` 在暫停時回 503，在途手動探索遇暫停回 `paused=true`；後台同步停用手動執行按鈕。MCP `get_discovery_control`／`set_discovery_enabled` 提供相同版本與部署限制，要求 `catalog:manage`，只開放此控制項、不接受任意全域設定 key。

## 待審核上限

`discovery.backlog` 存 `{ "enabled": true, "max_pending": 100 }`，**預設啟用、上限 100**：資料庫沒有這一列時就是這個預設，所以部署後立即生效，不需要 migration。`max_pending` 接受 1–10000 的整數。後台「自動探索」卡片顯示目前待審核候選數（`discovery_candidates.status = 'pending'`）與上限，可以關閉或修改上限，存檔沿用設定版本檢查，衝突時保留草稿並重新讀取。

每一輪探索在探測前讀一次設定與待審核數：啟用且待審核數 ≥ 上限時跳過**探測**這一步（`services/discovery.py`，週期摘要 `backlog_paused=true`，worker log 記一行），其他步驟照常：目錄與文章外連採集仍把網址加進待探索佇列，自動入庫與已核准候選的入庫照常執行，所以核准會讓數字下降。審核到低於上限後，下一輪自動恢復探測，不需要手動操作。讀不到設定或數量時視同已達上限、跳過探測並記 `backlog` 錯誤，不在不確定時繼續產生候選。

只看 `pending`：模型評審後等待人工覆核的候選（`awaiting_human`）不計入。這個上限和上方的自動探索開關、部署主開關互不改寫；任何一個關閉都不會探測。`GET /api/admin/discovery/control` 的 `backlog` 回傳 `{enabled,max_pending,pending,paused,version}`，讀取失敗時為 `null`（開關本身照常回傳）；MCP `get_discovery_control` 回傳同一份內容。

升級先停止舊 worker，由 API 套用 `20261018034910_discovery_control.sql`，再啟動新版 worker／frontend；舊 worker 沒有輪詢取消機制。migration 不會把已有暫停改回啟用。沒有新增部署環境變數。

後台的 **探測方向**（`/manage/discovery-profiles`，側邊欄「探索」組）可以新增、編輯、暫停與移除多組語言／分類設定，按「儲存探測方向」後下一輪探測生效，不需重啟 worker。來源評審設定在 **AI 來源評審**（`/manage/source-review`，側邊欄「信息源」組）；兩頁讀同一份設定回應，各自保存版本與草稿。舊網址 `/manage/settings` 轉到探測方向。

每組方向包含名稱、目標語言（例如 `zh-tw`、`en`）、分類、啟用狀態、每輪保留名額與網站種子。預設有繁體中文的科技、商業、科學、社會、文化、環境、生活七組，涵蓋九個網站；可自行新增其他語言與領域。

語言與分類描述想找的內容，以選定網站引導探測；它們不是自動辨識結果，也不是對整個網路的分類搜尋。既有 feed 語言／分類不會被這些設定覆寫，候選仍需審核。名額是每輪保留的探測數，不是比例或文章數；設為 0 只取消保留名額，不停用整組。

啟用組的保留名額合計最多占該輪預算一半。各組依最早到期時間輪流取一個目標，再進下一輪分配；重疊網站的同一目標只取一次。剩餘預算維持原本的 referrer 證據排序，並排除所有正名額啟用組的 seed，避免額外種子溢入一般名額；一般佇列不足時不以這些種子補滿。保留名額只涵蓋 `pending` 且到期的 `source=seed`、完整符合設定 host 的目標。

停用組的專屬網站種子會暫停探測；若同一網站也在其他啟用組中，仍可探測。既有來源抓取與自然外連目標繼續運作。移除整組會移除它的優先／暫停規則，已存在的待探測紀錄仍保留，不等於封鎖網站；需要永久封鎖時使用原有探測目標管理。

儲存設定會將尚不存在的啟用網站種子加入佇列，和設定變更在同一筆交易完成。既有 host 的終態、拒絕、robots 封鎖與來源證據不會被重設。新增設定不代表已找到有效 RSS；已完成的目標不會因再次儲存而重新探測。種子 URL 會轉為網站 origin，深層路徑不限定探測頁面。

## 執行設定

原本只能寫在 `.env` 的執行期設定，現在可以在後台「執行設定」（`/manage/runtime`）直接修改，不用進伺服器或重啟。清單、型別、範圍與說明都定義在 `backend/services/runtime_config.py` 的 `KNOBS`：排程抓取（`FEED_REFRESH_*`）、主動發現（`FEED_DISCOVERY_*`，部署主開關 `FEED_DISCOVERY_ENABLED` 除外）、正文縮減（`ARTICLE_RETENTION_*`）、容量與維護（`DRIFTREAD_STORAGE_LIMIT_MB`、`DATABASE_QUOTA_MB`、`DB_VACUUM_FULL_ENABLED`）與 `DISCOVERY_USER_AGENT`。

- **生效順序**：後台設定 → `.env` → 程式預設值。`env_utils.env_int`／`env_float`／`env_flag`／`env_opt_in`／`env_str` 先查後台覆寫，所以既有的讀取點都不用改；`.env` 照舊是後備，既有部署不用改任何東西。
- **儲存**：`app_settings` 的 `runtime.overrides`（`{"values": {名稱: 值}}`），沿用版本檢查的 `PUT /api/admin/settings/runtime.overrides`；`values` 只接受登記過的名稱，型別嚴格（字串 `"10"` 不算數字），超出範圍回 422。`GET /api/admin/settings/runtime` 列出每個設定的預設值、API 容器的 `.env` 值、後台覆寫與目前生效值。
- **生效時間**：存檔的 API 程序立即套用；其他 API 程序每 30 秒重讀一次；worker 每個 loop 每輪開始前發現快取超過 30 秒就重讀，tick 秒數也改成每輪重新計算。讀取失敗時保留上一次的值，不會因為一時讀不到就退回 `.env`（例如重新開啟管理員已關掉的抓取）。
- **worker 的 loop**：排程抓取與正文縮減的 loop 現在一律啟動，每輪先檢查 `FEED_REFRESH_ENABLED`／`ARTICLE_RETENTION_ENABLED` 再決定是否執行，所以在後台開關不用重啟 worker。主動發現仍只有部署主開關開啟時才啟動 loop。
- **不能在後台改的**：密鑰與連線（`SUPABASE_*`、`DATABASE_URL`、各種 API key）、`CORS_ORIGINS`（啟動時就要）、`SOURCE_REVIEW_OAUTH_BASE_URL`（公開 origin 只能來自部署設定，見 SECURITY.md）、`MANAGE_OWNER_USER_ID`、`LOG_LEVEL` 與部署主開關 `FEED_DISCOVERY_ENABLED`。
- **會刪資料的開關**：`ARTICLE_RETENTION_ENABLED`、`DB_VACUUM_FULL_ENABLED` 沒有覆寫時仍只認 `.env` 明確的 1／true／yes／on；在後台開啟前會先確認。

## 共用儲存與 API

`article.ttl` 為獨立的文章到期刪除設定：`{ "enabled": false, "days": 14 }`，缺少設定列時仍為停用；`days` 接受 1–3650 的整數。後台「儲存與容量」的到期刪除卡片共用版本化設定 API，儲存失敗或 409 時重新載入資料庫目前值、保留草稿。worker 每批前重新讀取，與 `article.cap`、正文縮減環境變數、Refresh、Discovery、來源評審及 skip 政策互不改寫。每小時 500 篇的批次與間隔目前為程式碼常數，不放入設定 JSON；新增未知欄位會被拒絕。日期、保護與防回填契約見 [文章到期刪除](CRAWLER_OPERATIONS.md#文章到期刪除ttl120)。

設定存於 `driftread.app_settings`，以 `key` 對應型別化 JSON `value`，並有 `version` 與 `updated_at`。目前註冊 `discovery.control`（自動探索開關）、`runtime.overrides`（執行設定，見上方）、`discovery.backlog`（待審核上限，見上方）、`discovery.profiles`（value 為 `{ "profiles": [...] }`）、`source.review`（來源評審引擎、政策、門檻及可選人工覆核，見 [來源評審](SOURCE_REVIEW.md)）與 `article.cap`（`{ "enabled": true, "max_per_feed": 1000 }`，每來源文章上限；資料庫沒有這一列時就是這個預設，所以新部署預設啟用；`max_per_feed` 100–100000，來源可用 `feeds.article_cap` 覆寫，worker 每批前重新讀取，見 [每來源文章上限](CRAWLER_OPERATIONS.md#每來源文章上限)），以及上述 `article.ttl`。`article.cap` 的卡片在後台「儲存與容量」，儲存失敗時顯示資料庫目前的值與版本、保留本地修改。探測方向與 AI 來源評審兩頁分別保存版本與草稿，衝突不丟棄尚未儲存的修改。加入新設定類型只需擴充 `SETTING_DEFINITIONS` 與對應表單，不必新增儲存表或 CRUD API。

| API | 用途 |
|---|---|
| `GET /api/admin/settings` | 讀取已註冊設定、預設值、版本與更新時間 |
| `PUT /api/admin/settings/{key}` | 送出 `{value, expected_version}` 儲存設定 |

兩者都需要管理 session 或機器 `X-API-Key`。表和 RPC 只授權 `service_role`，不提供瀏覽器直接存取。API 不列出任意未知 key，避免未來敏感設定意外曝光。Supabase key、連線字串與其他密鑰仍放部署環境變數，不放這張表。

更新使用版本比對；其他管理員先存檔時回 409，管理頁保留尚未儲存的修改，需重新載入最新版再編輯。直接 SQL 更新也會由 trigger 增加版本。設定損壞或資料庫失敗不會默默恢復預設並重新啟動已停用的探測。

最多 30 組、每組 30 個網址、合計 200 個網址；單一網址上限 2048 字元，名額 0–100。網址只允許 HTTP(S)、不含帳密；種子使用英數網域（國際化網域需先轉成 punycode）。停用組保留語法驗證，啟用組另做有並發與時間上限的 DNS／SSRF 檢查。探測時仍會重新套用 SSRF、robots 與原有禮貌限制。

## 升級

`20261008034852_global_settings.sql` 建立表與初始設定，不在 migration 中自動入列種子。第一次使用時可直接按「套用目前設定」，不必先修改預設方向，即可新增缺少的啟用網站；讀取頁面不會自行寫入。探測方向頁會讀 `GET /api/admin/settings/discovery-profile-seeds`（`{enabled_hosts,queued,missing}`，只比對資料庫目前儲存的啟用方向與 `discovery_targets.host`，不查 DNS、不寫入），有起始網站還沒加入待探測佇列、且沒有未儲存的變更時，在儲存按鈕上方列出這些網站並提示按「套用目前設定」；儲存成功後重新讀取。重複套用沿用版本檢查，保留既有目標狀態。既有啟用 discovery 的部署仍受主開關約束，設定不會覆蓋 `FEED_DISCOVERY_ENABLED`。

原先的 `FEED_DISCOVERY_CHINESE_SEED_QUOTA` 與 `FEED_DISCOVERY_CHINESE_SEED_HOSTS` 已移除；若有自訂清單，升級前記錄並在後台建立相應探測方向。其他部署環境變數維持既有管理方式。API migration 必須先完成，worker 才能啟動。
