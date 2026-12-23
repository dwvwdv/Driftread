# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段二八一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段三〇一」），把最舊的那一段（屆時為二八一～二九〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段二八一：CHANGELOG 歸檔階段二五一～二七〇（PR #343，2026-12-23）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下「二七一」時就該歸檔二五一～二六〇，當時漏了，現在寫下「二八一」，二五一～二七〇兩段都要歸檔

### 做了什麼

- 二五一～二六〇、二六一～二七〇原文分別搬到 `changelog-archive/stages-251-260.md`、`stages-261-270.md`，只把相對連結補上 `../`
- 開頭改為「目前為階段二七一起」、下一次的例子改成二九一（屆時歸檔二七一～二八〇），歸檔索引最上方加兩行

### 驗證

- 兩份歸檔與 master 上的原文 diff 只差相對連結與結尾空行；`scripts/check_docs.py` 通過

## 階段二八二：信息源目錄可以依最近有新文章排序（PR #344，2026-12-23）

### 為什麼

階段二一四加目錄排序時沒做「最近有新文章」，因為 `feeds` 沒有最新文章時間的欄位；正式環境已部署到最新版，可以再加 migration。挑來源時「還有沒有在更新」比收錄時間更有用

### 做了什麼

- migration `20261223100000_feed_latest_article.sql`：`feeds.latest_article_at`，由既有的 statement-level insert trigger 在更新 `article_count` 的同一個 UPDATE 裡寫入收到的最新 `timeline_at`（只往後移，刪文章不改），並回填既有資料；不多一次列寫入
- `GET /feeds` 回傳 `latest_article_at`，`sort=updated` 依它由新到舊、沒有文章的排最後
- 前端目錄排序多「最近有新文章」，卡片在文章數旁顯示最新一篇的日期；信息源頁改用這個欄位，舊 API 時退回列表第一篇
- 測試：真 PostgreSQL 驗證 trigger 寫入、較舊文章不會往回移、刪除不改且計數仍精確；API 排序與欄位；前端卡片與信息源頁
- FEATURES、RUNBOOK 補上

### 部署

- 新增 1 支 migration，正式環境下次部署由 API 開機自動套用；只加可為 NULL 的欄位，不重寫表

### 驗證

- backend `pytest`（含真 PostgreSQL）2147 passed、5 skipped；前端 `ng test`（982 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：正式環境套用

## 階段二八三：三個月沒有新文章的來源標為近期沒有新文章（PR #345，2026-12-23）

### 為什麼

「近期沒有新文章」原本只在來源一篇文章都沒有時出現；抓取正常、但最新一篇停在半年前的來源看起來和活躍的一樣，猜你喜歡也照常推薦。階段二八二有了 `latest_article_at`，可以直接判斷

### 做了什麼

- `subscriptionHealth()`：抓取沒有失敗、但 `latest_article_at` 超過 90 天時回傳「近期沒有新文章」，說明寫出最新一篇是幾天前；抓取失敗的判斷仍優先。我的訂閱、信息源頁、目錄與猜你喜歡共用
- `routers/recommendations.py` 的 `_held_back()` 同樣把最新一篇超過 90 天的來源只用來補足名額；時間解析抽成 `_parse_at()`
- 前端與後端各補測試；FEATURES 補上

### 驗證

- backend `pytest`（含真 PostgreSQL）2148 passed、5 skipped；前端 `ng test`（983 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：正式環境套用（需要先部署階段二八二的 migration，沒有這個欄位時行為與之前相同）

## 階段二八四：猜你喜歡與我的訂閱顯示最新一篇的日期，我的訂閱的描述改成純文字（PR #346，2026-12-23）

### 為什麼

階段二八二讓目錄與信息源頁顯示最新一篇的日期，猜你喜歡與我的訂閱的卡片還沒有；另外階段二五九把描述改成純文字時漏了我的訂閱，含 HTML 的舊描述在那裡仍顯示 `<p>`、`&amp;`

### 做了什麼

- `recommendations` 與 `my-feeds` 卡片的文章數旁顯示「最新 YYYY-MM-DD」（`latest_article_at`，沒有時不顯示；抽樣函式回傳整列 `feeds`，不需要改 SQL）
- `my-feeds` 的描述套用 `plainText` pipe
- spec 覆蓋兩處的日期與我的訂閱的純文字描述；FEATURES 補上

### 驗證

- 前端 `ng test`（985 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二八五：搜尋的來源結果顯示最新一篇與抓取狀態（PR #347，2026-12-23）

### 為什麼

目錄、信息源頁、猜你喜歡與我的訂閱都會顯示最新一篇的日期與「抓取失敗」「近期沒有新文章」，搜尋頁的來源結果是另一個訂閱入口，卻什麼都看不到：`search_feeds()` 的回傳欄位是固定的，沒有這些資料

### 做了什麼

- `routers/search.py`：取得一頁來源結果後，以一次 `feeds` 的 `.in_("id", …)` 查詢補上 `latest_article_at`、`last_ok_at`、`last_fetch_result`（一頁最多 100 筆）；查詢失敗時照常回傳結果，只是沒有這三個欄位
- 前端搜尋頁的來源結果顯示「最新 YYYY-MM-DD」與既有的 warning chip；`subscriptionHealth()` 的參數改成只要求它讀的欄位（`HealthInput`），搜尋結果沒有 `archived_at` 也能用
- 測試：API 補上欄位、查詢失敗時仍回應；前端日期與標示；FEATURES 補上

### 沒做的事

- 沒有改 `search_feeds()` 的回傳型別：改了之後，ledger 清空重跑時較舊的 migration 以 `CREATE OR REPLACE` 定義原本的型別會失敗（`backend/tests` 的重跑測試擋下），而舊 migration 不能修改，所以改成多一次有界查詢

### 驗證

- backend `pytest`（含真 PostgreSQL）2150 passed、5 skipped；前端 `ng test`（986 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二八六：唯讀 MCP 的訂閱清單帶上最新一篇的時間（PR #348，2026-12-23）

### 為什麼

透過唯讀 MCP 讓助理整理訂閱時，常見的問題是「哪些來源已經很久沒更新」；`subscriptions` 工具只回名稱與網址，助理得對每個來源再讀文章才知道。階段二八二已有 `feeds.latest_article_at`

### 做了什麼

- `services/mcp_server.py` 的 `subscriptions` 多回 `latest_article_at`（還沒有文章時為 null），工具說明一併更新；仍只讀呼叫者自己未靜音且 normal 的訂閱
- `tests/test_mcp.py` 的官方 SDK 互通測試確認欄位與查詢；CONSUMPTION_SURFACES 補上

### 驗證

- backend `pytest`（含真 PostgreSQL）2150 passed、5 skipped；`scripts/check_docs.py` 通過
- 未驗證：實際 MCP 用戶端（ChatGPT／Claude）呼叫

## 階段二八七：podcast 的音檔附件在文章頁變成可以點的連結（PR #349，2026-12-23）

### 為什麼

podcast feed 的節目本身只放在 `<enclosure>`；解析器只取節目說明，文章頁看得到說明卻沒有地方聽。階段二四五補了 iTunes 摘要，音檔仍然缺席。正式環境剛重新開站、資料很少，現在改正文規則幾乎不會造成既有文章大量產生新版本

### 做了什麼

- `rss_parser.py` 新增 `_enclosure_link()`／`_with_enclosure()`：RSS `<enclosure>` 與 Atom `<link rel="enclosure">` 是 http(s) 的音檔或影片時（依宣告的類型，沒有類型時依副檔名），在正文最後加上「收聽這一集的音檔」或「觀看這一集的影片」連結；網址經過屬性轉義，非 http(s)、圖片與文件都略過
- 只有純文字說明的項目，說明先轉義成段落再接連結，文章頁才會顯示；正文已經連到同一個網址時不重複加
- 文章內容仍經 Angular sanitizer 呈現，連結由既有的 `decorate()` 改成新分頁開啟；`.enclosure` 沿用嵌入連結的虛線框樣式
- 測試覆蓋 RSS 與 Atom、已有連結、圖片、`javascript:` 網址與依副檔名判斷；CRAWLER_OPERATIONS 補上

### 沒做的事

- 不內嵌播放器：`<audio>` 需要放寬 sanitizer 白名單，與嵌入影片的取捨相同（階段二五二）
- 既有的 podcast 文章在下次抓取時正文會多出連結，各產生一次新版本（依 CONTENT_MODEL 的版本規則）

### 驗證

- backend `pytest`（含真 PostgreSQL）2152 passed、5 skipped；前端 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際 podcast feed 與瀏覽器畫面

## 階段二八八：JSON Feed 的音檔附件也變成文章頁連結（PR #350，2026-12-23）

### 為什麼

階段二八七處理了 RSS 與 Atom 的附件；JSON Feed 的 podcast 把音檔放在 `attachments`，同樣沒有地方聽

### 做了什麼

- `rss_parser.py` 的 JSON Feed 分支讀 `attachments`（只看前 10 筆、逐筆檢查型別），第一個 http(s) 音檔或影片用 `_enclosure_link()`／`_with_enclosure()` 接在正文最後，規則與 RSS 相同；圖片附件略過，`attachments` 不是陣列時忽略
- 測試覆蓋跳過圖片、接上音檔與不合法的 `attachments`；CRAWLER_OPERATIONS 補上

### 驗證

- backend `pytest`（含真 PostgreSQL）2153 passed、5 skipped；`scripts/check_docs.py` 通過
- 未驗證：實際 JSON Feed podcast

## 階段二八九：podcast 連結附上這一集大約多長（PR #351，2026-12-23）

### 為什麼

階段二八七的「收聽這一集的音檔」看不出長度，讀者點下去前不知道要花多少時間；podcast feed 幾乎都有 `itunes:duration`

### 做了什麼

- `rss_parser.py` 新增 `_duration_minutes()`：接受秒數或 `[HH:]MM:SS`，換成四捨五入的分鐘（至少 1 分鐘），格式不對、0 或超過 24 小時就不顯示；RSS 分支把它傳給 `_enclosure_link()`，連結變成「收聽這一集的音檔（約 45 分鐘）」
- Atom 與 JSON Feed 沒有對應欄位，不動；測試涵蓋三種格式與不合法的值

### 驗證

- backend `pytest`（含真 PostgreSQL）2159 passed、5 skipped；`scripts/check_docs.py` 通過
- 未驗證：實際 podcast feed

## 階段二九〇：來源標籤寫入時合併只差大小寫或全半形的重複（PR #352，2026-12-23）

### 為什麼

目錄的標籤篩選是精確比對，後台匯入同一批來源時寫成 `AI` 與 `ai` 就會變成兩個篩選、各自只找到一半的來源；JSON 匯入的標籤也沒有經過核准路徑那套文字清理

### 做了什麼

- `services/discovery_candidates.py` 新增 `normalize_tags()`：每個標籤用 `sanitize_text()` 清理（上限 100 字），去掉空白，NFKC + casefold 後相同的只留第一個寫法；候選核准與自動入庫改用它
- `FeedCreate` 的 `tags` 驗證器呼叫同一個函式，`POST /admin/feeds/import` 匯入的標籤一樣被清理與去重
- FEATURES 補上規則；TODO 的受控 vocabulary 項目註明大小寫部分已處理，同義詞與多語仍未做

### 沒做什麼

- 不改既有資料：已存的重複標籤要等來源下次被匯入或核准；正式環境目前只有一個來源，不值得為此寫 backfill migration
- 篩選仍是精確比對；寫入端統一後就足夠，不在查詢端做不分大小寫的比對

### 驗證

- backend `pytest`（含真 PostgreSQL）2161 passed、5 skipped；`scripts/check_docs.py` 通過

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
