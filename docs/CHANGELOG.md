# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段二五一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段二七一」），把最舊的那一段（屆時為二五一～二六〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段二五一：CHANGELOG 歸檔階段二三一～二四〇（PR #313，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「二五一」時，二三一～二四〇要歸檔

### 做了什麼

- 二三一～二四〇原文搬到 `changelog-archive/stages-231-240.md`，只把一個指向 `CONTENT_MODEL.md` 的相對連結補上 `../`
- 開頭改為「目前為階段二四一起」、下一次的例子改成二六一，歸檔索引最上方加一行

### 驗證

- 與 master 上的原文 diff 只差那個連結與結尾空行；`scripts/check_docs.py` 通過

## 階段二五二：文章裡嵌入的影片改成連結，不再無聲消失（PR #314，2026-12-22）

### 為什麼

Angular 的 sanitizer 會把 `<iframe>` 整個移除；以 YouTube、Vimeo 影片為主體的文章打開後只剩前後文字，讀者看不出這裡原本有影片

### 做了什麼

- `shared/lazy-images.ts` 新增 `prepareArticleBody()` 與 `articleBody` pipe（取代上一輪的 `lazyImages`），在同一次惰性解析裡做兩件事：延遲載入圖片的網址搬到 `src`，以及把 http(s)（含 `//` 開頭）的 `<iframe>` 換成「嵌入內容：網域」的連結；不是網址的 iframe 照舊移除
- 只在正文含 `<img` 與延遲載入屬性、或含 `<iframe` 時才解析，其他正文原樣通過
- 連結段落有虛線框（`_prose.scss` 的 `.embed-link`），連結沿用既有規則開新分頁
- frontend README 與 FEATURES 的 `/articles/:id` 補上；spec 覆蓋 YouTube、`//` 開頭的 Vimeo、`javascript:` 被移除，以及與延遲載入圖片同時存在

### 沒做的事

- 不直接嵌入播放器：要開放 iframe 得繞過 sanitizer 或維護白名單，風險與維護成本都高

### 驗證

- 前端 `ng test`（965 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中真實含影片的文章

## 階段二五三：沒寫時區的發布時間依來源語言解讀（PR #315，2026-12-22）

### 為什麼

不少中文與日文 feed 的日期不帶時區（`2024-05-01 10:00:00`），寫的是當地時間；解析器把它當 UTC，文章頁顯示的發布時間晚了 8～9 小時，新文章的時間還會跑到未來（時間流排序已由 `timeline_at` 夾住，但顯示的時間是錯的）

### 做了什麼

- `rss_parser.py`：`_parse_date()` 多一個沒有時區時使用的預設時區；RSS 2.0、RSS 1.0 與 JSON Feed 依來源的語言決定：`zh*` 為 UTC+8，`ja`／`ko` 為 UTC+9，其他維持 UTC
- 有寫時區的日期一律照寫的；RFC 822 的 `-0000`（Python 解析成沒有時區）規格上是 UTC，維持 UTC
- 沒有時區的日期過去依伺服器本機時區解讀（容器是 UTC），現在明確指定，不再受主機設定影響
- Atom 規格要求日期帶時區，不套用
- `docs/CRAWLER_OPERATIONS.md` 補上；測試覆蓋中文、日文、英文、明確時區與 `-0000`

### 沒做的事

- 已入庫的文章不會改時間：依 [CONTENT_MODEL](CONTENT_MODEL.md)「發布時間與寫入放大」的規則，只有發布時間不同的重送不寫入，保留第一次取得的時間；只有之後新進來的文章會是正確時間

### 驗證

- backend `pytest`（含真 PostgreSQL）2120 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實中文、日文來源的重抓結果

## 階段二五四：個人 RSS 的項目標出來源與作者（PR #316，2026-12-22）

### 為什麼

個人 RSS（`GET /api/me/rss`）把所有訂閱來源混在一起，每個項目只有標題、連結、摘要與時間；匯入其他 RSS 閱讀器後看不出一篇文章來自哪個來源、誰寫的

### 做了什麼

- `services/consumption.py` 的 `rss_remix()`：每個項目加上 `<category>`（來源名稱）與 `dc:creator`（作者，沒有作者時用來源名稱），根元素宣告 Dublin Core 命名空間；都經既有的 `_xml()` 轉義
- RSS 2.0 的 `<source>` 規格要求來源 feed 的網址，publication 資料沒有這個欄位，所以不用
- `docs/CONSUMPTION_SURFACES.md` 補上；測試覆蓋有作者、只有來源、兩者都沒有

### 驗證

- backend `pytest`（含真 PostgreSQL）2121 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：匯入實際 RSS 閱讀器後的顯示

## 階段二五五：沒有標題的來源以網站主機名稱命名（PR #317，2026-12-22）

### 為什麼

channel 沒有 `<title>` 的 feed 匯入後一律叫「Untitled」，目錄、我的訂閱與搜尋裡可能有好幾個同名來源，看不出各自是哪個網站

### 做了什麼

- `rss_parser.py` 新增 `_feed_title()`：RSS 2.0、RSS 1.0、Atom 與 JSON Feed 的來源標題空白時，改用網站網址的主機名稱（去掉 `www.`），連網站網址都沒有才是 `Untitled`
- 來源標題在匯入時寫入，已存在的來源不受影響
- `docs/CRAWLER_OPERATIONS.md` 補上；測試覆蓋 RSS、Atom 與完全沒有網址的情況

### 驗證

- backend `pytest`（含真 PostgreSQL）2122 passed、4 skipped；`scripts/check_docs.py` 通過

## 階段二五六：OPML 匯入沒有標題的 feed 時改用 outline 的名稱（PR #318，2026-12-22）

### 為什麼

OPML 匯入建立新來源時以 feed 自己的標題為準（outline 名稱可能是別的閱讀器的暱稱）；但 feed 根本沒有標題時，之前存成「Untitled」、上一輪起是主機名稱，都比檔案裡 outline 的名稱差

### 做了什麼

- `ParsedFeed` 新增 `has_title`：來源標題是替代名稱（主機名稱或 `Untitled`）時為 False，四種格式都會設定
- `routers/opml.py`：feed 有自己的標題時照舊用它（outline 名稱另存為這位讀者的自訂名稱）；沒有時改用 outline 的名稱，再沒有才用替代名稱或網址
- `docs/CRAWLER_OPERATIONS.md` 補上；測試覆蓋沒有標題與有標題的兩種 feed，以及 `has_title`

### 驗證

- backend `pytest`（含真 PostgreSQL）2124 passed、4 skipped；`scripts/check_docs.py` 通過

## 階段二五七：仍叫「Untitled」的來源在抓取時補上 feed 的標題（PR #319，2026-12-22）

### 為什麼

來源標題只在匯入時寫入；之前匯入、當時沒有標題（或在新的命名規則之前）的來源永遠叫「Untitled」，即使 feed 後來有了標題

### 做了什麼

- `services/feed_refresh.py` 新增 `_name_untitled_feed()`：排程抓取成功、存的標題正好是 `Untitled`、且 feed 這次有自己的標題（`has_title`）時，把標題更新成 feed 的標題（收斂空白、最多 200 字）
- 只替換 `Untitled` 這個佔位名稱，更新條件含 `title = 'Untitled'`，期間有人改名就不覆蓋；任何其他標題都不動
- 用獨立的一次更新，不改 `finish_feed_refresh` 的欄位白名單，所以不需要 migration；失敗只記 log，不影響抓取結果
- `docs/CRAWLER_OPERATIONS.md` 補上；測試覆蓋佔位名稱被更新、真正的標題不動、feed 沒有標題時不動，以及條件式更新

### 驗證

- backend `pytest`（含真 PostgreSQL）2127 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：正式資料庫中既有 Untitled 來源的實際更新

## 階段二五八：來源缺少的描述與網站網址在抓取時補上（PR #320，2026-12-22）

### 為什麼

與標題一樣，來源的描述與網站網址只在匯入時寫入；匯入當時沒有這些資訊的來源，目錄裡一直沒有描述、信息源頁也沒有網站連結

### 做了什麼

- `services/feed_refresh.py` 新增 `_fill_feed_metadata()`：排程抓取成功後，存的描述或網站網址是空的而 feed 有提供時補上；描述去掉標籤、解碼實體、收斂空白、最多 1000 字，網站網址只收 http(s)、最多 2048 字
- 每個欄位各自以「仍是 NULL」為條件更新，已有值（包括後台設定的）一律不動；不改 `finish_feed_refresh` 白名單、不需要 migration；失敗只記 log
- `docs/CRAWLER_OPERATIONS.md` 補上；測試覆蓋兩個欄位的補值與轉換、條件式更新、已有值不動與非 http(s) 網址被略過

### 驗證

- backend `pytest`（含真 PostgreSQL）2129 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：正式資料庫的實際補值

## 階段二五九：來源描述裡的標籤與 &amp; 不再原樣顯示（PR #321，2026-12-22）

### 為什麼

來源描述在匯入時直接存 feed 給的文字，不少 feed 在描述裡放 HTML 或轉義過的實體；目錄卡片、猜你喜歡與信息源頁以插值顯示，畫面上出現 `<p>`、`&amp;` 等字樣

### 做了什麼

- 新增 `shared/plain-text.ts` 的 `plainText` pipe：沿用既有的 `stripHtml()`（確定是 HTML 才去掉標籤、解碼實體、收斂空白），結果仍以插值顯示
- 信息源目錄、猜你喜歡卡片與信息源頁的來源描述都經過這個 pipe；搜尋的來源結果原本就用 `stripHtml`
- spec 覆蓋標籤、實體與本來就是文字的角括號

### 驗證

- 前端 `ng test`（966 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二六〇：發現頁的候選 feed 顯示最近的文章標題（PR #322，2026-12-22）

### 為什麼

發現頁只顯示候選 feed 的名稱與網址；一個網站常有好幾個 feed（全站、分類、留言以外的子 feed），匯入前看不出各自放了什麼

### 做了什麼

- `services/feed_discovery.py`：`DiscoveryCandidate` 新增 `sample_titles`，取自驗證 feed 時已經解析的內容（不多發請求），最多 3 筆、收斂空白、每筆最多 200 字、略過 `Untitled`
- `POST /api/discover` 的每個候選回傳 `sample_titles`；前端發現頁的卡片在網址下方列出這些標題（插值顯示、超長截斷），清單帶有說明用的 `aria-label`
- FEATURES 的 API 與 `/discover` 路由補上；backend 測試覆蓋標題的挑選與 API 回傳，前端 spec 覆蓋卡片上的清單

### 驗證

- backend `pytest`（含真 PostgreSQL）2130 passed、4 skipped；前端 `ng test`（967 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面與真實網站的探測

## 階段二六一：CHANGELOG 歸檔階段二四一～二五〇（PR #323，2026-12-23）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「二六一」時，二四一～二五〇要歸檔

### 做了什麼

- 二四一～二五〇原文搬到 `changelog-archive/stages-241-250.md`，這一段沒有相對連結，內容未改
- 開頭改為「目前為階段二五一起」、下一次的例子改成二七一，歸檔索引最上方加一行

### 驗證

- 與 master 上的原文 diff 只差結尾空行；`scripts/check_docs.py` 通過

## 階段二六二：信息源頁可以複製 feed 網址（PR #324，2026-12-23）

### 為什麼

信息源頁只顯示網站首頁網址；想把來源帶到其他 RSS 閱讀器（或手機上的另一個 app）的人拿不到 feed 本身的網址，只能自己去網站找

### 做了什麼

- `feed-detail` 的中繼資料列新增「複製 feed 網址」按鈕，用 `navigator.clipboard` 複製 `feed.url`，成功與失敗都以 toast 告知
- feed 網址不是 http(s) 時（`isWebUrl()` 不通過）不顯示按鈕
- spec 覆蓋複製的內容與提示；FEATURES 的 `/feeds/:id` 補上

### 沒做的事

- 沒有加到目錄卡片與猜你喜歡卡片：卡片空間有限，進信息源頁就能複製

### 驗證

- 前端 `ng test`（968 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器的剪貼簿權限

## 階段二六三：來源描述在匯入時就存成純文字（PR #325，2026-12-23）

### 為什麼

階段二五九讓前端以純文字顯示來源描述，但資料庫裡存的仍是 feed 原樣給的 HTML 與轉義實體：`/search/feeds` 的描述索引收進 `p`、`amp` 這類字，API 與擴充拿到的描述也帶著標籤

### 做了什麼

- `rss_parser.py`：RSS、RSS 1.0、Atom 的 `subtitle` 與 JSON Feed 的來源描述都經過既有的 `_plain_text()`（確定是 HTML 才去標籤、實體解碼、空白收斂）；一般匯入、Auto-discover 匯入、後台匯入、OPML 匯入與評審資料包都拿到純文字
- `services/feed_refresh.py` 補空白描述時直接用解析好的文字，移除重複的去標籤邏輯與用不到的 `html`／`re` import
- 測試：解析層覆蓋轉義的 HTML、Atom 的 html subtitle 與本來就是文字的角括號；補描述的測試改用解析後的值
- CRAWLER_OPERATIONS 補上

### 沒做的事

- 已存進資料庫的舊描述不回頭改：要改就得對 `feeds` 跑 backfill，前端顯示已經處理；空白描述仍由排程抓取補上

### 驗證

- backend `pytest`（含真 PostgreSQL）2132 passed、4 skipped；`scripts/check_docs.py` 通過

## 階段二六四：擴充在網頁沒宣告 feed 時可以請伺服器探測（PR #326，2026-12-23）

### 為什麼

擴充只看網頁的 `<link rel="alternate">`；不少網站沒宣告卻有 `/feed`、`/rss.xml`，popup 只說「沒有偵測到 feed」，使用者得另外打開 Driftread 的發現頁貼網址

### 做了什麼

- popup 的空狀態在分頁是 http(s) 網頁且已連線時，多一個「請 Driftread 找找看」按鈕：按下才把分頁網址送到使用者自己連線的 Driftread 伺服器的 `POST /discover`（既有的 SSRF 守門、常見路徑與驗證都在伺服器端）
- 找到的 feed 用原本的清單呈現，可直接「加入 Driftread」，並列出階段二六〇加入的最近文章標題（`textContent`，不經 innerHTML）；沒找到顯示「Driftread 也沒找到 feed」，失敗可重試並在 title 顯示原因
- `chrome://` 等非網頁分頁不提供按鈕；manifest 權限不變（`activeTab` 在打開 popup 時就給了分頁網址）
- 擴充測試覆蓋：按下前不送出、探測結果以文字呈現並可匯入、沒找到與失敗重試、非網頁不提供；README 與 FEATURES 補上

### 驗證

- `node --test extension/tests/*.test.js`（62 passed）；`scripts/check_docs.py` 通過
- 未驗證：Chrome 實際載入與 popup 畫面

## 階段二六五：匯入時清理 feed 自己的標題與網站網址（PR #327，2026-12-23）

### 為什麼

候選審核早就把第三方標題與網址先清理再入庫（SECURITY #5），但 Auto-discover、OPML、後台從網址匯入與排程補標題／網站網址都直接寫入 feed 給的值：標題可帶 bidi override 與零寬字元，網站網址可以是 `javascript:`（OPML 還會退回檔案裡的 `htmlUrl`）。前端擋得住執行，API、MCP 與擴充拿到的仍是原值

### 做了什麼

- 新增 `services/source_visibility.py::clean_fetched_metadata()`：標題套 `sanitize_text()`（清空時退回 feed 網址）、網站網址套 `sanitize_http_url()`
- `import_readable_source()` 送進 RPC 前一律清理（涵蓋 Auto-discover 與 OPML 匯入），後台從網址匯入也呼叫它
- `feed_refresh` 的 `_name_untitled_feed`、`_fill_feed_metadata` 改用同兩個函式，移除用不到的 `urlsplit` import
- SECURITY 新增 #41 並更新「目前的防線總覽」；新增 `test_source_visibility_metadata.py` 與後台匯入的測試

### 沒做的事

- 已存進資料庫的舊值不回頭改；後台 JSON 批次匯入是管理者自己填的欄位，維持原樣

### 驗證

- backend `pytest`（含真 PostgreSQL）2136 passed、4 skipped；`scripts/check_docs.py` 通過

## 階段二六六：信息源頁說明來源已停止更新或抓取失敗（PR #328，2026-12-23）

### 為什麼

我的訂閱的卡片會標出已封存、持續抓取失敗或近期沒有文章的來源，但從文章、搜尋或猜你喜歡點進信息源頁時沒有任何說明，只看到文章停在很久以前

### 做了什麼

- `feed-detail` 用既有的 `subscriptionHealth()`（`GET /feeds/{id}` 已回傳 `archived_at`、`last_fetch_result`、`last_ok_at`）在標題下方顯示 warning 提示
- 已封存的來源對沒訂閱的人只說不會再有新文章，對訂閱者沿用我的訂閱的說明（建議取消訂閱或改訂其他網址）
- spec 覆蓋健康的來源不顯示、封存來源對兩種人的說明；FEATURES 的 `/feeds/:id` 補上

### 驗證

- 前端 `ng test`（970 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二六七：猜你喜歡不再優先推薦還沒有文章的來源（PR #329，2026-12-23）

### 為什麼

候選抽樣只排除封存與非一般參與的來源，`article_count` 為 0 的來源（剛收錄、或每次都抓不到可用項目）一樣會被推薦；點進去沒有文章，卡片也列不出最新標題

### 做了什麼

- `routers/recommendations.py`：抽到的候選先分出 `article_count == 0` 的列，其餘照原本的評分與探索名額挑選，湊不滿 `limit` 時才把沒有文章的補在最後
- 沒有改 `sample_feed_candidates()`：在 SQL 端排除要新 migration，而且目錄小時會讓回應少於 `limit`
- 測試 helper 的預設 `article_count` 改成 5；新增個人化與匿名兩種情境的測試；FEATURES 的推薦邏輯補上

### 驗證

- backend `pytest`（含真 PostgreSQL）2138 passed、4 skipped；`scripts/check_docs.py` 通過

## 階段二六八：我的訂閱的篩選文字寫進網址（PR #330，2026-12-23）

### 為什麼

階段二〇八加入「篩選來源」時文字只存在頁面上；從篩選結果點進來源頁再按返回，篩選就不見了，排序（`?sort=`）與「只看這些來源」（`?only=`）早就寫進網址、返回會保留

### 做了什麼

- `my-feeds` 的篩選文字從 `?q=` 讀起（最多 100 字，與輸入框相同），輸入與 Esc 清除都以 `replaceUrl` 寫回，不增加瀏覽紀錄；空白時移除參數
- 切換帳號時一併清除篩選文字，與連結帶來的「只看重複」相同
- spec 覆蓋從網址開啟、寫回與清除、切換帳號；FEATURES 的 `/me/feeds` 補上

### 驗證

- 前端 `ng test`（972 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器的返回行為

## 階段二六九：信息源目錄標出抓取失敗與近期沒有文章的來源（PR #331，2026-12-23）

### 為什麼

目錄不列封存的來源，但持續抓取失敗、或抓取正常卻沒有可用文章的來源照樣列出，看起來和正常的一樣；訂閱之後才在我的訂閱看到警告

### 做了什麼

- `feed-list` 以既有的 `subscriptionHealth()`（`GET /feeds` 已回傳所需欄位）判斷每張卡片，在文章數旁顯示 warning chip，`title` 帶我的訂閱的同一句說明
- spec 覆蓋健康的來源不標、失敗的來源標「抓取失敗」；FEATURES 的 `/` 路由補上

### 沒做的事

- 沒有把這類來源移出目錄或排到後面：目錄排序寫在網址裡，由讀者選；猜你喜歡已在階段二六七把沒有文章的來源排到最後

### 驗證

- 前端 `ng test`（973 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二七〇：猜你喜歡的卡片標出抓取失敗的來源（PR #332，2026-12-23）

### 為什麼

階段二六九讓目錄標出持續抓取失敗或近期沒有文章的來源；猜你喜歡的卡片是另一個訂閱入口，同樣的來源在這裡仍看不出問題

### 做了什麼

- `recommendations` 卡片的文章數旁，以既有的 `subscriptionHealth()` 顯示同樣的 warning chip 與說明
- spec 覆蓋健康的來源不標、失敗的來源標「抓取失敗」；FEATURES 的 `/recommendations` 補上

### 驗證

- 前端 `ng test`（974 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二七一：抓取失敗的說明寫出網站的回應（PR #333，2026-12-23）

### 為什麼

「抓取失敗」的說明一律寫「可能網址已失效或網站暫時無法連線」；抓取紀錄其實存了 HTTP 狀態碼，404 代表該找新網址，403 是網站擋抓取，5xx 是對方暫時出錯，讀者要做的事不一樣

### 做了什麼

- `shared/subscription-health.ts`：最近一次失敗是 `http_error` 且有 `http_status` 時，說明改寫成網站的回應（404／410、401／403、429、5xx），其他狀態與其他失敗照舊
- 這段判斷由我的訂閱、信息源頁、目錄與猜你喜歡共用，四處一起更新
- spec 覆蓋各狀態碼與沒有狀態碼的情況；FEATURES 補上

### 驗證

- 前端 `ng test`（975 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二七二：抓取失敗的說明也分辨內容已不是 feed 與逾時（PR #334，2026-12-23）

### 為什麼

階段二七一只處理 HTTP 狀態碼；網站改版後回 200 但內容變成一般網頁（`parse_failed`），或一直不回應（`fetch_timeout`），說明仍是泛泛的「可能網址已失效」，前者其實要去找新的 feed 網址

### 做了什麼

- `subscriptionHealth()` 改由 `failureReason()` 依失敗結果挑說明：`parse_failed` 說內容已經不是 feed、`fetch_timeout` 說一直沒有在時限內回應；`fetch_failed` 等其他結果照舊
- spec 覆蓋三種結果；FEATURES 補上

### 驗證

- 前端 `ng test`（976 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二七三：停止更新或抓取失敗的來源可以直接到發現頁找新 feed（PR #335，2026-12-23）

### 為什麼

我的訂閱與信息源頁會說明來源已停止更新或抓取失敗（例如網站回應 404），建議「改訂其他網址」，但讀者得自己複製網站網址、打開發現頁貼上

### 做了什麼

- `shared/subscription-health.ts` 新增 `replacementSearchSite()`：已停止更新或抓取失敗、且網站網址是 http(s) 時回傳網站網址；近期沒有文章的不提供
- 我的訂閱的卡片與信息源頁的提示加上「到發現頁找這個網站的新 feed」，連到 `/discover?url=`（只預先填入，不會自動探測）
- spec 覆蓋判斷規則、兩處連結與沒有網站網址時不顯示；FEATURES 補上

### 驗證

- 前端 `ng test`（978 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二七四：我的訂閱可以一次取消訂閱全部已停止更新的來源（PR #336，2026-12-23）

### 為什麼

已封存的來源不會再有新文章，我的訂閱會標出它們並提供「只看這些來源」，但取消訂閱仍要一張卡片一張卡片按，每次各跳一則提示

### 做了什麼

- 「需要留意的來源」提示裡，有已停止更新的來源時多一個「取消訂閱 N 個已停止更新的」按鈕，確認對話框說明已讀與收藏不受影響
- 以 `forkJoin` 逐一呼叫既有的 `DELETE /me/feeds/{id}`（每個失敗各自接住），完成後只移除成功的、同步 `SubscriptionService`，並以一則提示說明數量與失敗數；送出時記下帳號，切換帳號後回來的結果不套用
- 沒有新增批次端點：數量通常不多，既有端點已有隔離測試
- spec 覆蓋部分失敗時的列表、同步與提示；FEATURES 補上

### 驗證

- 前端 `ng test`（979 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段二七五：猜你喜歡也把持續抓取失敗的來源排到最後（PR #337，2026-12-23）

### 為什麼

階段二六七把沒有文章的來源排到最後，階段二七〇讓卡片標出抓取失敗；但持續抓取失敗的來源仍照常參與評分，常常被推薦，然後卡片自己標著「抓取失敗」

### 做了什麼

- `routers/recommendations.py` 新增 `_held_back()`：沒有文章，或最近一次抓取失敗（與前端 `subscription-health.ts` 相同的失敗結果）且 2 天以上沒有成功（或從未成功）的列，只用來補足名額
- 一次失敗但不久前才成功過的來源照常推薦
- 測試覆蓋失敗多天、從未成功、短暫失敗與健康四種列；FEATURES 的推薦邏輯補上

### 驗證

- backend `pytest`（含真 PostgreSQL）2139 passed、4 skipped；`scripts/check_docs.py` 通過

## 階段二七六：信息源頁顯示最新一篇的日期（PR #338，2026-12-23）

### 為什麼

決定要不要訂閱一個來源時，最想知道的是它還有沒有在更新；信息源頁只顯示文章總數，要往下看第一篇的日期才知道

### 做了什麼

- `feed-detail` 的中繼資料列在文章數旁顯示「最新一篇 YYYY-MM-DD」，取已載入列表的第一篇（列表本來就依時間由新到舊），沒有發布時間時用抓到的時間；沒有文章時不顯示
- spec 覆蓋有文章與沒有文章兩種情況；FEATURES 補上

### 沒做的事

- 目錄卡片沒有加：`feeds` 沒有最新文章時間的欄位，要加欄位得新增 migration，等正式環境部署後再考慮

### 驗證

- 前端 `ng test`（980 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二七七：部署後的唯讀煙霧測試腳本（PR #339，2026-12-23）

### 為什麼

RUNBOOK 的部署後檢查只有看 `docker compose logs`；容器健康不代表網站從外面看得到、`env.js` 填對了、API 經過 nginx 轉得到。正式環境即將一次套用 16 支 migration，需要一個部署完馬上跑、結果一眼看懂的檢查

### 做了什麼

- 新增 `scripts/smoke_check.py`：對首頁、`env.js`、`/api/health`、`/api/feeds`、`/api/recommendations` 各發一個 GET，逐項印 OK／FAIL 與原因，任何失敗以 1 結束
- 只讀公開端點、不需要金鑰、不印出回應內容；`env.js` 若含伺服器金鑰（與 frontend 容器拒絕發佈的同一組樣式）會標出但不印出金鑰；猜你喜歡回 429 視為路由正常
- 只用標準函式庫，主機上不必安裝套件
- `backend/tests/test_smoke_check.py` 覆蓋全部通過、伺服器金鑰、未渲染的 `env.js`、API 失敗、連不上與參數錯誤
- RUNBOOK 的一般部署與 2026-10→12 升級的部署後檢查加入這一步，AGENTS.md 的專案結構補上

### 驗證

- backend `pytest`（含真 PostgreSQL）2144 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：對實際部署執行（正式環境尚未部署）

## 階段二七八：升級清單補上空庫的第一批來源（PR #340，2026-12-23）

### 為什麼

正式庫在精簡管線重新開站後是空的（2026-12-23 唯讀查詢：0 個來源、0 篇文章）；照 RUNBOOK 升級完，目錄與猜你喜歡會是空白，種子檔與匯入端點只寫在 CRAWLER_OPERATIONS，升級清單沒提

### 做了什麼

- RUNBOOK「從 2026-10 版一次升級到 2026-12 版」的部署後檢查加上第 5 步：用 `backend/seeds/chinese_feeds.json` 與 `chinese_targets.json` 呼叫既有的 `POST /api/admin/feeds`、`POST /api/admin/discovery/targets`，附上 curl 指令與 upsert、立即到期的說明
- 只改文件，沒有改成開機自動匯入：要不要上線就放這批來源是部署者的決定

### 驗證

- `scripts/check_docs.py` 通過；指令的端點、請求格式與種子檔的欄位已對照 `routers/admin.py`、`models.py`
- 未驗證：對正式環境執行

## 階段二七九：空目錄與空的我的閱讀給出下一步（PR #341，2026-12-23）

### 為什麼

剛上線的站目錄是空的，但信息源頁照樣說「找不到符合條件的信息源」，像是篩選出錯；我的閱讀沒有訂閱時只連到目錄，那時目錄可能也是空的

### 做了什麼

- `feed-list`：沒有任何條件時的空結果改說「目錄裡還沒有信息源」，並連到發現頁貼網址加入第一個來源；有條件時維持原本的訊息與「清除條件」
- `reading-stream`：沒有訂閱時的空狀態多一個「試試猜你喜歡」
- spec 覆蓋空目錄的訊息與連結；FEATURES 補上

### 驗證

- 前端 `ng test`（981 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二八〇：env.js 不再把金鑰印兩次，RUNBOOK 記下正式網址（PR #342，2026-12-23）

### 為什麼

2026-12-23 部署後檢查正式站的 `env.js`：範本開頭的註解裡也寫了 `${SUPABASE_URL}`／`${SUPABASE_ANON_KEY}`，envsubst 連註解一起替換，anon key 在檔案裡出現兩次；註解裡的破折號在 nginx 沒有帶 charset 時顯示成亂碼。anon key 本來就是公開的，不是外洩，但檔案內容與註解的說法不符

### 做了什麼

- `frontend/env.template.js` 的註解改成純 ASCII、不含任何占位符，並寫明原因
- `backend/tests/test_frontend_env_guard.py` 新增：渲染後金鑰只出現一次、整份是 ASCII（需要 envsubst，CI 有）
- RUNBOOK 的「前提」記下正式網址與部署日期，一般部署第 5 步的煙霧測試填入正式網址

### 驗證

- backend 相關測試通過（envsubst 的案例在本機略過、CI 執行）；以等效的字串替換確認渲染結果金鑰只出現一次且為 ASCII；`scripts/check_docs.py` 通過
- 正式站在 2026-12-23 以瀏覽器確認 `/api/health`、`/api/feeds`、`/api/search/articles` 與首頁正常；沙箱的網路不允許直接連線正式網址，`smoke_check.py` 未能從這裡執行
