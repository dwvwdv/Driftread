# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段二九一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段三〇一」），把最舊的那一段（屆時為二九一～三〇〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

- [階段二八一～二九〇（CHANGELOG 歸檔、依最近有新文章排序、近期沒有新文章標示、最新一篇日期、搜尋來源狀態、MCP 訂閱最新時間、podcast 與 JSON Feed 附件連結、集數長度、標籤合併重複，2026-12-23）](changelog-archive/stages-281-290.md)
- [階段二七一～二八〇（抓取失敗的說明、到發現頁找新 feed、一次取消停止更新的訂閱、猜你喜歡排後失敗來源、最新一篇日期、部署煙霧測試、空庫第一批來源、空目錄的下一步、env.js 註解，2026-12-23）](changelog-archive/stages-271-280.md)
- [階段二六一～二七〇（CHANGELOG 歸檔、複製 feed 網址、描述存成純文字、擴充請伺服器探測、清理第三方標題與網址、來源健康提示、猜你喜歡排後沒有文章的來源、訂閱篩選寫進網址、抓取失敗標示，2026-12-23）](changelog-archive/stages-261-270.md)
- [階段二五一～二六〇（CHANGELOG 歸檔、嵌入影片改成連結、沒寫時區的日期、RSS 混編帶分類與作者、沒有標題的來源、Untitled 來源補名稱、補描述與網站網址、描述純文字、發現頁最近標題，2026-12-22）](changelog-archive/stages-251-260.md)
- [階段二四一～二五〇（CHANGELOG 歸檔、RSS 1.0 與 JSON Feed、影音與 podcast 摘要、發現頁說明、Atom 純文字正文、正文相對網址與 srcset、延遲載入圖片，2026-12-22）](changelog-archive/stages-241-250.md)
- [階段二三一～二四〇（CHANGELOG 歸檔、信息源頁未讀數、離線 m／f／s、後台信息源搜尋、猜你喜歡復原、搜尋標題標示、沒有標題的項目、RSS 作者、標題轉義、相對網址，2026-12-22）](changelog-archive/stages-231-240.md)
- [階段二二一～二三〇（CHANGELOG 歸檔、信息源頁隱藏已讀與 m／f、每日閱讀／搜尋／收藏逐篇標已讀與收藏、快捷鍵說明、訂閱來源排序、每日閱讀隱藏已讀、測試警告清理，2026-12-22）](changelog-archive/stages-221-230.md)
- [階段二一一～二二〇（CHANGELOG 歸檔、目錄排序、來源內搜尋、作者／分類／來源名稱連結、v 標已讀、瀏覽器設定、搜尋結果訂閱、這個來源全部已讀，2026-12-22）](changelog-archive/stages-211-220.md)
- [階段二〇一～二一〇（CHANGELOG 歸檔、未讀數定時重讀、最近搜尋、標題權重、新文章提示、最新優先搜尋、每日閱讀 [ ]、我的訂閱篩選、收藏已讀狀態與移出已讀的，2026-12-22）](changelog-archive/stages-201-210.md)
- [階段一九一～二〇〇（CHANGELOG 歸檔、ReaderWalk 拆分、猜你喜歡預先抓下一張、登出刪除閱讀位置、黑體正文、中日文二元切詞搜尋與命中片段、捲過自動已讀、搜尋範圍說明、分頁標題未讀數，2026-12-22）](changelog-archive/stages-191-200.md)
- [階段一八一～一九〇（CHANGELOG 歸檔、讀到一半的標示、每日閱讀已讀狀態與整天已讀、其他頁的已讀同步未讀數、分享原文連結、JWKS 連不上回 503、閱讀進度條、u 返回列表，2026-12-22）](changelog-archive/stages-181-190.md)
- [階段一七一～一八〇（CHANGELOG 歸檔、文章頁在收藏／搜尋／每日閱讀往下讀並先載入下一頁、各列表 j／k、離線上下篇、猜你喜歡最新標題、從上次的位置繼續，2026-12-22）](changelog-archive/stages-171-180.md)
- [階段一六一～一七〇（CHANGELOG 歸檔、重新命名與表單的焦點、時間流下一頁與返回選取、信息源頁／搜尋／收藏的返回記憶、文章頁在來源頁往下讀，2026-12-22）](changelog-archive/stages-161-170.md)
- [階段一五一～一六〇（CHANGELOG 歸檔、API 與擴充錯誤訊息改成中文、不再顯示 nginx 錯誤頁原文、欄位驗證說明、登入錯誤、搜尋分頁標題，2026-12-22）](changelog-archive/stages-151-160.md)
- [階段一四一～一五〇（CHANGELOG 歸檔、收藏分頁與訂閱篩選寫進網址、猜你喜歡接著同一張、總覽與找不到的狀態、unused import 清理、序列化警告守門、導覽 aria-current，2026-12-22）](changelog-archive/stages-141-150.md)
- [階段一三一～一四〇（CHANGELOG 歸檔、離線與後台列表按鈕的無障礙名稱、閱讀流收藏與 f、各頁讀取失敗的錯誤與重試、每日閱讀日期寫進網址，2026-12-22）](changelog-archive/stages-131-140.md)
- [階段一二一～一三〇（每日閱讀時間、主內容焦點、前端與擴充拒用 service_role key、擴充彈出視窗與偵測強化、任何頁面 `/` 搜尋、信息源頁返回，2026-12-22）](changelog-archive/stages-121-130.md)
- [階段一一一～一二〇（列表與卡片按鈕的無障礙名稱、這天以前已讀、閱讀頁文字大小／下一篇未讀／快捷鍵說明、OPML 匯入頻率上限、評審清單批次讀取，2026-12-22）](changelog-archive/stages-111-120.md)
- [階段一〇一～一一〇（CHANGELOG 歸檔、後台／watchdog／評審／MCP 測試補齊、快捷鍵失效修正、閱讀頁來源名稱與 v／f、未讀數與收藏來源，2026-12-22）](changelog-archive/stages-101-110.md)
- [階段九十一～一百（閱讀頁標為未讀、稍後讀真實狀態、目錄篩選與 Auto-discover 網址、分頁標題、日期分段、測試補齊，2026-12-22）](changelog-archive/stages-91-100.md)
- [階段八十一～九十（閱讀頁上下篇與快捷鍵、每日閱讀 Offbeat 化、篩選寫進網址、閱讀時間與圖片延遲載入，2026-12-22）](changelog-archive/stages-81-90.md)
- [階段七十一～八十（測試擋住對外連線、匯入時決定語言、關鍵字靜音、收藏分頁、儲存空間洞察，2026-12-11 ~ 12-22）](changelog-archive/stages-71-80.md)
- [階段六十一～七十（Autovacuum 調參、閱讀流快捷鍵與資料夾、依賴釘版、映像與 nginx 加固、內容重複的訂閱，2026-12-10 ~ 12-11）](changelog-archive/stages-61-70.md)
- [階段五十一～六十（後台批量清理與 MCP、Offbeat v1、正文縮減、每來源上限、14 天 TTL、精簡管線，2026-10-18 ~ 12-10）](changelog-archive/stages-51-60.md)
- [階段四十一～五十（管理登入與 Telegram OTP、來源評審與 MCP、容量歷史、來源診斷，2026-10-12 ~ 10-17）](changelog-archive/stages-41-50.md)
- [階段三十一～四十（閱讀流 reconciliation、JWKS、全文搜尋、推薦回饋到文章版本上限，2026-09-07 ~ 10-12）](changelog-archive/stages-31-40.md)
- [階段二十一～三十（訂閱與閱讀、部署 runbook、個人化隔離，2026-08-18 ~ 09-03）](changelog-archive/stages-21-30.md)
- [階段十一～二十（PR #25–#34 與 schema 隔離、runtime config，2026-07-30 ~ 08-17）](changelog-archive/stages-11-20.md)
- [階段一～十（PR #1–#24，2026-05-07 ~ 07-30）](changelog-archive/stages-01-10.md)

---

## 階段二九一：待審核候選到達上限時自動停止探測（PR #353，2026-12-23）

### 為什麼

使用者要求：「後台加個設置，待審核數量到達N時，自動停止探測 / 該功能預設啟用，可在後台隨時關閉，另外N也可以在後台自行設定」。正式環境部署後約一個半小時就累積 44 個待審核候選，審核跟不上時繼續探測只會讓佇列越來越長

### 做了什麼

- 新的全域設定 `discovery.backlog`（`services/settings.py` 的 `DiscoveryBacklogValue`）：`enabled` 預設 true、`max_pending` 預設 100（1–10000）。沒有資料列就用預設，所以不需要 migration
- `services/discovery_control.py` 新增 `pending_review_count()`（`status = 'pending'` 的精確數量）與 `backlog_state()`；`GET /admin/discovery/control` 與 MCP `get_discovery_control` 多回一個 `backlog`，讀取失敗時為 null 而不影響開關本身
- `services/discovery.py` 每輪在探測前讀一次：已達上限就跳過探測，`CycleSummary`／`DiscoveryCycleSummary` 多一個 `backlog_paused`；採集、自動入庫與已核准候選的入庫照常，所以審核後數字下降、下一輪自動恢復。讀不到就視同已達上限，記 `backlog` 錯誤
- 後台「自動探索」卡片顯示待審核數與上限（達上限時以警示色說明探測暫停中），可勾選關閉並修改上限，用 `PUT /admin/settings/discovery.backlog` 帶版本存檔，失敗時保留草稿
- 文件：GLOBAL_SETTINGS 新增「待審核上限」、FEATURES、ADMIN_CLEANUP 的 MCP 表、RUNBOOK 部署說明
- 依規則把階段二七一～二八〇歸檔到 `changelog-archive/stages-271-280.md`

### 沒做什麼

- 只停止探測：目錄與外連採集只增加待探索網址，不產生候選，繼續跑；使用者說的是「停止探測」
- 不計入 `awaiting_human`（模型評審後的人工覆核），那是來源評審自己的佇列
- 預設 100：正式環境目前 44 個，一般一天的審核量內；可在後台隨時調整

### 驗證

- backend `pytest`（含真 PostgreSQL）2170 passed、5 skipped；前端 `ng test` 989 passed、`ng build` 通過（414.54 kB）；`scripts/check_docs.py` 通過
- 未驗證：正式環境 worker 實際跳過探測（需部署後觀察 `worker_runs` 的 `backlog_paused`）

## 階段二九二：探測不再把同一個網站的同一份 feed 收成好幾個候選（PR #354，2026-12-23）

### 為什麼

正式環境的 44 個待審核候選裡，有 6 組是同一個網站的同一份 feed：`/rss` 與 `/feed`、`feed.xml` 與 `feed.atom`、`atom.xml` 與 `rss.xml`。審核的人要拒絕重複的那一個，待審核上限（階段二九一）也被它們佔掉名額。另外有幾個候選的標題只寫「RSS」「Atom 1.0」「RSS: XML Feed」，看不出是哪個網站

### 做了什麼

- `services/feed_discovery.py` 的常見路徑 fallback 找到第一個可用的就停（`/feed`、`/rss` 通常是同一份），順帶少發幾個請求
- 頁面宣告的多個 feed 驗證後，以「頻道標題 + 最新三篇標題」判斷是否為同一份內容，相同的只留第一個；沒有文章可比時不合併。不同語言版本、筆記與文章這類標題不同的 feed 照樣分開
- 連結標題只寫格式時（`_GENERIC_LINK_TITLE`）改用 feed 自己的頻道標題
- 探測與使用者的 Auto-discover 共用這段，兩邊都受益；FEATURES 補上規則

### 沒做什麼

- 不清理已經在佇列裡的重複候選，交給審核
- 留言 feed 仍依網址判斷：`is_comment_feed()` 刻意不看標題關鍵字（見它的 docstring），標題含「Comments Feed」的候選照舊進審核，由收錄前的內容檢查處理

### 驗證

- backend `pytest`（含真 PostgreSQL）2172 passed、5 skipped；`scripts/check_docs.py` 通過

## 階段二九三：待審核候選顯示探測時看到的最近三篇標題（PR #355，2026-12-23）

### 為什麼

審核候選時卡片只有標題、網址和來源證據，要判斷內容得一個個打開網站；正式環境已累積四十幾個待審核。探測驗證 feed 時其實已經解析出最新幾篇標題（Auto-discover 在階段二〇〇前後就拿來顯示），只是沒有存進候選

### 做了什麼

- migration `20261223120000_candidate_sample_titles.sql`：`discovery_candidates.sample_titles text[] NOT NULL DEFAULT '{}'`，CHECK 最多三筆；ledger 清空重跑安全（`IF NOT EXISTS` 與存在性檢查的 `DO` 區塊），結尾 `NOTIFY pgrst`
- `record_candidates()` 寫入新候選時帶前三筆，逐筆 `sanitize_text()`（上限 200 字），清理後是空的丟掉；已存在的候選只更新 `last_seen_at`，不動標題
- `list_review_candidates` 本來就回傳 `c.*`，不用改函式；`FeedCandidate` 回應模型加欄位
- 後台候選卡片在 feed 網址下以純文字清單列出，舊 API 沒有欄位時不顯示
- FEATURES、RUNBOOK 補上

### 沒做什麼

- 不回填既有候選：要重新抓每個 feed，等於多跑一輪探測
- 不在卡片上顯示文章連結，避免審核時誤點第三方網址

### 驗證

- backend `pytest`（含真 PostgreSQL）2173 passed、5 skipped；前端 `ng test` 990 passed、`ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：正式環境套用 migration（部署由使用者決定）

## 階段二九四：標題裡的 Go 樣板錯誤字樣不再顯示（PR #356，2026-12-23）

### 為什麼

正式環境的待審核候選出現「Ryan Prior%!s(<nil>)%!s(<nil>)」：網站的 Go 樣板少了欄位，把格式錯誤印進 feed 標題。同一份 feed 的文章標題也可能帶著，進了目錄就一直顯示

### 做了什麼

- `rss_parser.py` 的 `_plain_text()` 解碼實體後去掉 `_FORMAT_ERROR_RE` 比對到的字樣：`%!` 加上可選的動詞字母，後面接 `(<nil>)`、`(MISSING)`、`(NOVERB)`、`(BAD…)` 或 `(EXTRA …)`；只比對 Go 實際會印的這幾種，「100%! sure (really)」這類一般文字不受影響
- 標題、摘要與來源描述都經過 `_plain_text()`，探測候選的標題也來自同一個解析結果
- CRAWLER_OPERATIONS 補上一句

### 沒做什麼

- 不改已經入庫的標題與候選；文章下次重抓時依既有規則以新標題更新

### 驗證

- backend `pytest`（含真 PostgreSQL）2174 passed、5 skipped；`scripts/check_docs.py` 通過

## 階段二九五：全域設定頁提示哪些探測方向的起始網站還沒加入佇列（PR #357，2026-12-23）

### 為什麼

探測方向的起始網站只在儲存設定時加入待探測佇列，讀取頁面刻意不寫入。正式環境 2026-12-23 查：設定列存在（七組繁中方向、九個網站），但待探測佇列裡沒有任何一個，七組方向都沒在探測，候選全部來自唯一來源的文章外連（多半是英文部落格）。設定頁沒有任何地方看得出這件事

### 做了什麼

- `services/settings.py` 新增 `profile_seed_status()`：讀已儲存的啟用方向，取起始網站的 host（`normalize_host`，略過 denylist），以 `.in_()` 查 `discovery_targets`，回傳 `{enabled_hosts, queued, missing}`；不查 DNS、不寫入
- `GET /admin/settings/discovery-profile-seeds`（管理權限）
- 全域設定頁在儲存按鈕上方，有缺的起始網站且沒有未儲存變更時，列出網站並提示按「套用目前設定」；儲存成功後重新讀取，讀取失敗就不顯示
- GLOBAL_SETTINGS、FEATURES 補上

### 沒做什麼

- 不自動加入佇列：「讀取頁面不會自行寫入」是既有設計，加入佇列仍由管理員按一次
- 不檢查已加入但被封鎖或已探測完的狀態；那些在待探索來源頁看得到

### 驗證

- backend `pytest`（含真 PostgreSQL）2176 passed、5 skipped；前端 `ng test` 992 passed、`ng build` 通過；`scripts/check_docs.py` 通過

## 階段二九六：宣告成英文的中文部落格改標成中文（PR #358，2026-12-23）

### 為什麼

正式環境唯一的來源「阮一峰的网络日志」在目錄與猜你喜歡標成 `en`：它經 FeedBurner 發布，feed 宣告 `<language>en</language>`，語言規則「先信宣告」就照單全收，選中文篩選時反而找不到。WordPress 預設的 `en-US` 也是同一種情況，中文部落格很常沒改

### 做了什麼

- `services/language.py` 新增 `_script_contradiction()`：宣告是非中日韓語言、且取樣文字（標題、描述、前 12 篇標題與摘要）至少一半的字母是漢字、假名或諺文時，回傳文字的語言（沿用既有的 `_script_language()`）。用文字所屬的 Unicode 區段判斷，不用統計偵測器
- `resolve_feed_language()`：有矛盾時用文字的語言；既有值只是重複宣告（`existing == declared`）時也更正，這樣已經存成 `en` 的來源在下次有新文章的排程抓取時改成 `zh`
- 不動的情況：與宣告不同的既有值（視為人工設定）、宣告成中日韓語言的（漢字很多的日文正是只看文字會判錯的地方）、中日韓文字不到一半的混合內容
- FEATURES 補上例外

### 驗證

- backend `pytest`（含真 PostgreSQL）2178 passed、5 skipped；`scripts/check_docs.py` 通過
- 未驗證：正式環境的阮一峰來源要等下次有新文章的抓取才會更正（部署由使用者決定）

## 階段二九七：語言代碼改顯示中文名稱（PR #359，2026-12-23）

### 為什麼

目錄的語言選單、信息源頁、猜你喜歡卡片、搜尋與偏好設定都直接印出 `en`、`zh`、`ja` 這類代碼，正式環境的猜你喜歡卡片右上角就是一個「EN」，讀者要自己猜是什麼

### 做了什麼

- 新增 `shared/language-name.ts`：`languageName()` 與 `languageName` pipe，以 `Intl.DisplayNames(['zh-Hant-TW'], {type: 'language'})` 把代碼轉成繁體中文名稱；瀏覽器不支援、代碼不合法（`RangeError`）或沒有名稱時照原樣顯示
- 套用在目錄與搜尋的語言選單、搜尋結果的來源列、信息源頁的語言連結（含 aria-label）、猜你喜歡卡片與偏好設定的語言選項；網址參數、API 與資料庫仍用代碼
- 測試：pipe 的單元測試（`en`／`zh`／`ja`、空值、未知與不合法的代碼）；既有頁面測試照常通過
- FEATURES 補上

### 驗證

- 前端 `ng test` 994 passed、`ng build` 通過；`scripts/check_docs.py` 通過

## 階段二九八：搜尋不分繁簡（PR #360，2026-12-23）

### 為什麼

讀者用繁體輸入，但不少中文來源是簡體：正式環境唯一的來源「阮一峰的网络日志」整份都是簡體，搜「半導體」「密碼學」什麼都找不到，只有改打簡體才行

### 做了什麼

- migration `20261223130000_cjk_fold_search.sql`：新增 `driftread.cjk_fold()`（`translate()`，一個繁體字換一個簡體字），`search_document()` 先 fold 再切二元詞，並照 `20261222130000_search_title_weight` 的作法 drop／加回 `articles`、`feeds` 的 `search_vector`、重建 index 與 `article_publications` view；結尾 `NOTIFY pgrst`
- `services/cjk_fold_data.py`：字表，取自 OpenCC（Apache License 2.0）的 `TSCharacters` 合成 `TWVariantsRev`，每字取第一個候選，約 4100 字；檔頭記來源與授權
- `services/search_text.py`：新增 `cjk_fold()`；`websearch_query()` 先 fold；`cjk_snippet()` 在 fold 後的文字找詞、在原文標示（一字換一字，位置相同），繁體查詢會在簡體摘要上標出命中
- 測試：fold 的單元測試、snippet 跨繁簡標示；真 PostgreSQL 比對整張字表的 SQL 與 Python 結果，繁體查詢找到簡體文章、異體字「臺」也能 fold；既有查詢改寫的期待值改成 fold 後的形式
- FEATURES（全文搜尋的繁簡段落與已知限制）、RUNBOOK（部署與回滾）

### 沒做什麼

- 只換字、不換詞：「軟體」找不到「软件」、「資訊」找不到「信息」。詞彙轉換要詞典與斷詞，SQL 端做不到一致的規則，留待之後評估
- 前端的標題標示不 fold：字表放進前端 bundle 約 8 KB，換來的只是簡體標題上的標示
- 一對多的字（「乾」「幹」→「干」）可能多出不相關的命中，接受

### 驗證

- backend `pytest`（含真 PostgreSQL）2186 passed、5 skipped；`scripts/check_docs.py` 通過
- 未驗證：正式環境套用 migration（部署由使用者決定）

## 階段二九九：繁體查詢也在簡體標題上標出命中的詞（PR #361，2026-12-23）

### 為什麼

階段二九八讓繁體查詢找得到簡體文章，摘要片段也會標示，但搜尋結果的標題由前端依查詢詞標示，「半導體」對不上「半导体」，標題看不出為什麼命中

### 做了什麼

- `services/search_text.py` 新增 `cjk_title_terms()`：在 fold 後的標題裡找查詢的中文詞，回傳標題裡的實際寫法（只回寫法與查詢不同的，相同的前端本來就會標）
- 文章與來源的搜尋結果多一個 `title_terms`（`routers/search.py` 在補 CJK 片段時一併算）
- 前端搜尋頁把 `title_terms` 和查詢詞一起交給 `markTerms()`；舊 API 沒有欄位時照舊；前端不需要字表
- FEATURES 更新已知限制

### 驗證

- backend `pytest`（含真 PostgreSQL）2188 passed、5 skipped；前端 `ng test` 995 passed、`ng build` 通過；`scripts/check_docs.py` 通過

## 階段三〇〇：執行期設定可以在後台直接修改，不用改 .env（PR #362，2026-12-23）

### 為什麼

使用者要求：「很多設定都應該在後台可以直接調整，而不是寫到.env，每次調整還要進Server」。抓取頻率、探索批次、正文縮減、容量上限這些都只能改 `.env` 再重建容器

### 做了什麼

- `services/runtime_config.py`：登記 30 個可在後台修改的設定（`KNOBS`：型別、預設值、範圍、分組與中文說明），每個程序快取後台覆寫；`load()` 讀不到時保留上一次的值
- `env_utils`：`env_int`／`env_float`／`env_flag` 先查覆寫，新增 `env_opt_in`（會刪資料的開關，仍是 fail-closed）與 `env_str`；`retention`、`db_maintenance`、`feed_discovery` 原本直接讀 `os.getenv` 的三個開關改用它們。既有讀取點不用改，`.env` 照舊是後備
- `services/settings.py`：註冊 `runtime.overrides`（`RuntimeOverridesValue`，只接受登記過的名稱、型別嚴格、檢查範圍），存檔後在本程序立即套用；`GET /admin/settings/runtime` 列出每個設定的預設、`.env`、覆寫與生效值
- API 每 30 秒重讀；worker 每個 loop 每輪開始前重讀，tick 秒數改成每輪計算；排程抓取與正文縮減的 loop 改成一律啟動、每輪檢查開關，在後台開關不用重啟 worker
- 後台新增「執行設定」頁（`/manage/runtime`）：依分組列出，留空沿用 `.env`／預設並顯示目前生效值與來源，開啟會刪資料的開關前先確認，存檔失敗保留草稿
- 測試：覆寫優先順序、各型別、不合法的值、讀取失敗保留舊值、API 端點與存檔；worker 測試改成新的 loop 啟動方式，並補「開關關閉時不執行」；前端頁面測試
- 文件：GLOBAL_SETTINGS 新增「執行設定」、README 與 `.env.example` 註明、FEATURES、CRAWLER_OPERATIONS、RUNBOOK

### 沒做什麼

- 密鑰、連線、`CORS_ORIGINS`、OAuth origin、`MANAGE_OWNER_USER_ID`、`LOG_LEVEL` 與部署主開關 `FEED_DISCOVERY_ENABLED` 仍只在 `.env`：前者是密鑰或啟動時就要的值，主開關是維運端的上限（後台另有自動探索開關）
- 後台頁面是先做功能，整體後台的資訊架構會在接下來重新設計後台的 PR 一起整理

### 驗證

- backend `pytest`（含真 PostgreSQL）2211 passed、5 skipped；前端 `ng test` 1000 passed、`ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：正式環境 worker 實際讀到後台覆寫（部署由使用者決定）

## 階段三〇一：後台側邊欄分組，儲存與清理工具搬到獨立頁面（PR #363，2026-12-23）

### 為什麼

使用者回饋後台「太過於雜亂」，希望重新設計得更順手。盤點後兩個問題最明顯：側邊欄是 11 個沒有分組的平鋪項目，每個階段加一頁就往下接一項；「總覽」一頁疊了探索開關、統計、排程器、儲存快照、容量趨勢、來源入庫量、文章上限、到期刪除、資料庫維護、手動觸發與健康度警示，要捲很久才看得到健康度。這是後台重新設計的第一個 PR，先處理資訊架構。

### 改了什麼

- 側邊欄依用途分成四組：「狀態」（總覽、儲存與容量）、「信息源」（候選審核、信息源管理、匯入、批量清理）、「探索」（待探索來源、探測與目錄）、「設定」（全域設定、執行設定、MCP 連線）。每組是 `role="group"` 並帶組名；768–1023px 的圖示窄欄放不下組名，改用分隔線區分。各項目換成能分辨的圖示（原本有三項共用放大鏡）。
- 新頁 `/manage/storage`「儲存與容量」：文章儲存量、每日容量趨勢、來源入庫量與各表用量、每來源文章上限、文章到期刪除、資料庫容量與維護從總覽搬過來，有自己的重新整理按鈕。
- 總覽只留自動探索開關、發現統計、排程器狀態、手動觸發與健康度警示。排程器狀態裡「正文縮減未啟用」的說明改指向「執行設定」，不再要使用者改 `ARTICLE_RETENTION_ENABLED`。
- CHANGELOG 歸檔階段二八一～二九〇。

### 沒做什麼

- 各頁內容本身沒有重排；全域設定、候選審核與信息源管理的版面整理留給後續 PR。
- 沒有改任何 API、資料表或設定；舊的 `/manage/dashboard` 網址照常可用。

### 驗證

- 前端 `ng test` 1003 passed（總覽的儲存相關測試搬到新頁的 spec，另補新頁失敗狀態與側邊欄分組測試）、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器上的窄欄與抽屜樣式（沙箱沒有瀏覽器 session 可登入後台）

## 階段三〇二：「全域設定」拆成「探測方向」與「AI 來源評審」兩頁（PR #364，2026-12-23）

### 為什麼

後台重新設計的第二步。「全域設定」頁同時放探測方向（決定探索往哪裡找）與 AI 來源評審（決定候選要不要收錄），兩件事用途不同、各有一顆儲存按鈕，放在同一頁容易按錯，也很難從名稱猜到評審設定在這裡。

### 改了什麼

- 新路由 `/manage/discovery-profiles`「探測方向」放在側邊欄「探索」組，`/manage/source-review`「AI 來源評審」放在「信息源」組、候選審核下方；「設定」組只剩執行設定與 MCP 連線。
- 兩頁共用同一個元件，由路由 `data.section` 決定顯示哪個表單；仍讀同一份 `GET /admin/settings`，各自保存版本與草稿，行為與原本一樣。評審頁不再讀起始網站佇列狀態。
- 儲存按鈕「儲存全域設定」改成「儲存探測方向」。
- 舊網址 `/manage/settings` 轉到探測方向。

### 沒做什麼

- 沒有改 API、資料表或設定格式；表單欄位與驗證不變。

### 驗證

- 前端 `ng test` 1004 passed（評審相關測試改在評審頁執行，另補兩頁各只顯示自己表單的測試）、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作（沙箱無法登入後台）

## 階段三〇三：後台側邊欄的候選審核顯示待審核數（PR #365，2026-12-23）

### 為什麼

後台重新設計的第三步。待審核候選是後台最常需要處理的事，但要點進總覽或候選審核才看得到還有多少，回到其他頁就看不到。

### 改了什麼

- 側邊欄「候選審核」旁顯示待審核數（超過 999 顯示 999+），滑過或用螢幕閱讀器可聽到「待審核 N 項，其中 M 項待複審」；待複審是待審核的一部分，不相加。圖示窄欄模式把數字放在圖示右上角。
- `AdminService.reviewQueue()` 讀 `/admin/discovery/stats` 與 `status=awaiting_human&page_size=1` 的總數；失敗回 null，不跳錯誤提示，因為所在的頁面會自己回報錯誤。
- 進後台與每次換頁時重讀，最多每 10 秒一次。

### 沒做什麼

- 沒有新增 API；沒有在處理完一筆候選後立刻更新數字（換頁時更新）。

### 驗證

- 前端 `ng test` 1006 passed（補數字、待複審說明、零筆與讀取失敗不顯示的測試）、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器上的樣式（沙箱無法登入後台）

## 階段三〇四：每個帳號都能開兩步驟驗證，開了就要在登入時輸入驗證碼（PR #366，2026-12-23）

### 為什麼

使用者要求「哪個帳號開了 2FA，登入前就要做驗證」。原本只有後台有 Telegram OTP，綁在 `MANAGE_OWNER_USER_ID` 一個帳號上，一般帳號只有密碼。這是第三項改進的第一步：先讓每個帳號都能開，下一步再把後台權限改成依帳號並用同一套驗證取代 Telegram。

### 改了什麼

- 採用 Supabase Auth MFA 的 TOTP（驗證器 App），不自己保存金鑰。
- 後端：`auth.py` 在 token 的 `aal` 不是 `aal2` 時查 `services/mfa.py`，帳號有已驗證的 factor 就回 401 `這個帳號已開啟兩步驟驗證，請先完成驗證`。查詢走 `DATABASE_URL` 的固定語句，每個帳號快取 30 秒；查不到回 503，不當成沒開。只在前端加步驟擋不住直接拿 `aal1` token 呼叫 API，所以檢查放在後端。
- 登入頁：密碼正確且帳號開了 TOTP 時，接著要求 6 位數代碼；可以「改用其他帳號」。已登入但這次還沒輸入代碼的 session（例如在別台裝置剛開啟）打開登入頁會直接停在代碼這一步，其他頁面上方會提示並帶回登入頁；API 回這個 401 時前端也會切到這個狀態。
- 新頁 `/me/security`「帳號安全」：開啟時顯示 QR code 與金鑰，輸入第一個代碼完成；已開啟時確認後可關閉。開始設定前會清掉之前沒完成的設定。帳號選單與行動版選單加入連結。
- 後台登入頁：管理員帳號若開了 TOTP，先輸入驗證器代碼，再寄 Telegram 驗證碼（下一步會拿掉 Telegram）。
- 新增語意 token `--qr-backdrop`，讓 QR code 在深色主題也印在白底上。
- 順手修掉 #363／#365 讓後台側邊欄樣式超過 4 kB 預算的警告：數字徽章改用全域 `.ob-chip`，新增全域 `.ob-sr-only`，窄欄的組與組之間改用間距區隔。

### 沒做什麼

- 後台權限仍是 `MANAGE_OWNER_USER_ID` 加 Telegram OTP；前台進後台的入口與依帳號的後台權限留給下一個 PR。
- 沒有復原碼。弄丟驗證器時，由管理者在 Supabase Dashboard 刪掉該帳號的 factor。
- 瀏覽器擴充貼的 Access Token 若來自開了 TOTP 的帳號，要在完成驗證後再複製（`aal2`）；擴充本身沒有改。

### 驗證

- backend `pytest`（含真 PostgreSQL）2222 passed、5 skipped；新增 `tests/test_mfa_enforcement.py`
- 前端 `ng test` 1020 passed、`ng build` 通過且沒有樣式預算警告
- `scripts/check_docs.py` 通過
- 未驗證：真的 Supabase 專案上的 TOTP 綁定與驗證、Dashboard 的 MFA 開關（沙箱沒有可登入的瀏覽器 session，也不碰正式環境）

## 階段三〇五：有後台權限的帳號從前台直接進後台，改用帳號自己的驗證器代碼取代 Telegram（PR #367，2026-12-23）

### 為什麼

使用者的第三項改進：「擁有後臺權限的帳號，應該要可以在前台直接切入後台；2FA 的驗證也需要改成根據帳號來做」。上一個 PR（#366）讓每個帳號都能開驗證器 App 的兩步驟驗證，這個 PR 把後台接上去。使用者確認了做法：後台權限要求帳號自己開了兩步驟驗證，不保留只用密碼進後台的路徑。

### 改了什麼

- 新 migration `20261223140000_admin_accounts.sql`：`driftread.admin_users`（RLS 零 policy、撤銷所有 Data API roles）。管理員是 `MANAGE_OWNER_USER_ID`（一定是）或名單裡的帳號。
- `services/manage_auth.py` 改寫：`admin()` 確認是管理員且 session 是 `aal2`；`elevate()` 另要求 JWT `amr` 有 5 分鐘內的 `totp`，才發 8 小時的管理 session。`require_session` 與來源評審 OAuth 同意都改用 `admin()`，每個後台請求重新確認，被移除的管理員或已不是 `aal2` 的 session 立即失效。登出不要求仍是管理員。
- API：新增 `GET /manage/auth/access`（`{is_admin}`）與 `POST /manage/auth/elevate`；移除 `/manage/auth/request`、`/verify` 與 Vault／pg_net 的 Telegram 送信。
- 前台：有後台權限的帳號在帳號選單與行動版選單看到「後台」。
- `/manage/login` 改寫：未登入先帳密登入；已登入的管理員直接到輸入代碼；每次進後台都要求一組新的代碼；沒開兩步驟驗證的管理員帶到「帳號安全」；沒有權限的帳號顯示無權限；可以改用其他帳號。

### 沒做什麼

- 新增、移除管理員的後台頁面留給下一個 PR；目前 `admin_users` 只能直接在資料庫新增。
- `manage_login_state` 表不再使用但先保留，不在這個 PR 刪表。
- Supabase Vault 裡的 Telegram 設定沒有動（其他 app 也在用）。

### 驗證

- backend `pytest`（含真 PostgreSQL）2215 passed、5 skipped（Telegram OTP 相關測試改寫成依帳號的版本）
- 前端 `ng test` 1023 passed、`ng build` 通過且沒有樣式預算警告
- `scripts/check_docs.py` 通過
- 未驗證：真的 Supabase 專案上的 `aal2`／`amr` 內容與進後台流程（沙箱沒有可登入的瀏覽器 session，也不碰正式環境）

## 階段三〇六：後台新增「管理員」頁，可以加入或移除有後台權限的帳號（PR #368，2026-12-23）

### 為什麼

#367 讓 `driftread.admin_users` 決定誰能進後台，但只能直接改資料庫。使用者說的是「擁有後臺權限的帳號」，這一頁讓管理員自己在後台管理名單。

### 改了什麼

- API：`GET／POST /manage/auth/admins` 與 `DELETE /manage/auth/admins/{user_id}`，只接受後台管理 session，機器 key 不能改名單。
- 加入：以 Email 找已存在、非匿名的帳號（不分大小寫），不建立帳號；名單會標出還沒開兩步驟驗證、因此還不能進後台的人。
- 移除：固定管理員與自己不能移除；移除時同一個交易刪掉對方的管理 session，並撤銷對方的 ChatGPT 來源評審連線。
- 前端 `/manage/admins` 放在側邊欄「設定」組；探測與目錄、MCP 連線換了圖示，讓每項都分得出來。

### 沒做什麼

- 沒有稽核紀錄頁，只保存 `created_by`。
- 沒有邀請或建立帳號的流程，註冊仍維持關閉。

### 驗證

- backend `pytest`（含真 PostgreSQL）2220 passed、5 skipped
- 前端 `ng test` 1027 passed、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：正式 Supabase 的 `auth.users` 查詢與實際瀏覽器操作（不碰正式環境）

## 階段三〇七：候選審核的分頁顯示總數，AI 指標收進可展開的區塊（PR #369，2026-12-23）

### 為什麼

後台重新設計的下一步，整理最常用、也最長的候選審核頁。切換分頁前看不到各分頁有幾筆；每張候選卡片把 AI 的四項指標、判斷依據代碼、理由與模型資訊全部攤開，一頁十幾張卡片時很難掃過去。

### 改了什麼

- 「待審核」「待複審」「已保留」按鈕帶上總數，例如「待審核（44）」。總數和側邊欄徽章共用 `AdminService.reviewQueue()`（新增已保留數），每次讀清單時一起更新；讀不到時只顯示名稱。
- 卡片保留 AI 建議、評審理由與操作按鈕；信心、品質、垃圾機率、相關性與判斷依據代碼收進預設收合的「評審指標與依據」。

### 沒做什麼

- 審核流程、按鈕與批次操作沒有改；手動審核設定的位置也沒動。

### 驗證

- 前端 `ng test` 1028 passed、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器上的版面（沙箱無法登入後台）

## 階段三〇八：信息源管理的來源設定表單排成欄位，每筆來源少兩行（PR #370，2026-12-23）

### 為什麼

後台重新設計的後續。信息源管理的「來源設定」表單沒有任何版面，標籤和選單擠在同一行、說明文字散在欄位之間；使用中分頁每筆來源最多五行，最近抓取、下次抓取與解析統計各佔一行，一頁 50 筆很長。

### 改了什麼

- 來源設定改成有框的區塊，四個欄位依寬度排成格線，每個欄位是「標籤、控制項、說明」，儲存與取消並排。
- 使用中分頁每筆來源：最近抓取與下次抓取合成一行，解析統計接在抓取狀態後面、以小字顯示。
- 移除 #366 新增的全域 `.ob-sr-only`，改用原本就有的 `.ob-visually-hidden`。

### 沒做什麼

- 欄位、驗證與 API 都沒有改；已封存與健康度偏低分頁不變。

### 驗證

- 前端 `ng test` 1029 passed、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器上的版面（沙箱無法登入後台）

## 階段三〇九：RUNBOOK 補上從 12-23 上午版本升級的步驟（PR #371，2026-12-23）

### 為什麼

上午部署後，master 又多了四支 migration，並把後台登入從 Telegram 驗證碼改成帳號自己的兩步驟驗證。各自的說明分散在 RUNBOOK 的五個段落，下一次部署時要自己拼出順序，也容易漏掉「先開 Supabase 的 TOTP」與「管理員先開兩步驟驗證」。

### 改了什麼

- RUNBOOK 新增「從 2026-12-23 上午的版本升級」：列出四支 migration、部署前要確認的兩件登入相關的事、部署指令、部署後的檢查（含開啟兩步驟驗證與進後台）與回滾的注意事項。

### 沒做什麼

- 只改文件，沒有程式碼；沒有部署。

### 驗證

- `scripts/check_docs.py` 通過


## 階段三一〇：AI 評審還在排隊時，候選也能直接手動審核（PR #372，2026-12-23）

### 為什麼

正式環境 2026-12-23 下午的 44 筆待審核候選，最新評審全是外部 Agent 的 `ready`（等待領取）。沒有接上管理 MCP 的 Agent 時，這些評審永遠不會被領走，而候選審核頁只在「沒有評審」或「評審失敗／暫緩」時提供手動審核，管理者完全動不了這 44 筆。2026-10-16 重新設計 AI 決策卡片時刻意禁止在途評審被手動繞過，前提是評審會在合理時間內完成；外部 Agent 引擎讓這個前提不再成立。

### 改了什麼

- 候選的最新評審是 `requested`、`preparing` 或 `ready` 且還沒有結果時，卡片與批次操作都提供手動收錄、保留與拒絕，標題改成「AI 還沒有決策」。
- 評審中（`leased`）與失效結果維持原本的限制；還沒有結果時也不能「同意 AI 決策」。
- 後端不用改：人工決定與模型結果原本就在資料庫層互斥，人工決定之後才送達的結果會標成 `overridden`（`tests/test_source_review_postgres.py::test_manual_candidate_action_fences_claimed_model` 已覆蓋）。

### 沒做什麼

- 沒有自動取消排隊中的評審；手動決定後，那筆評審之後若被領取，結果會被擋下。
- 沒有改 `source.review` 的設定；要讓 AI 自動評審，仍需要接上外部 Agent 或改用 Jev。

### 驗證

- 前端 `ng test` 1029 passed（新增等待中的三種狀態可以手動審核的測試，評審中與失效維持阻擋）、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：正式環境的實際操作（不碰正式環境）
