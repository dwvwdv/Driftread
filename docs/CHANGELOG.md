# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段二三一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段二五一」），把最舊的那一段（屆時為二三一～二四〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段二三一：CHANGELOG 歸檔階段二一一～二二〇（PR #293，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「二三一」時，最近兩段是二二一～二三〇與這一段，二一一～二二〇要歸檔

### 做了什麼

- 二一一～二二〇原文搬到 `changelog-archive/stages-211-220.md`，內容逐字不變（這一段沒有需要補 `../` 的相對連結）
- 開頭改為「目前為階段二二一起」、下一次的例子改成二四一，歸檔索引最上方加一行

### 驗證

- 與 master 上的原文 diff 只差結尾空行；`scripts/check_docs.py` 通過

## 階段二三二：信息源頁顯示這個來源的未讀數（PR #294，2026-12-22）

### 為什麼

在信息源頁看不出這個來源還有幾篇沒讀；「這個來源全部已讀」也只看已載入的列，前 20 篇都讀過但更早的還有未讀時，按鈕不會出現

### 做了什麼

- 已訂閱時「在我的閱讀中看」旁加上未讀數（與我的訂閱頁相同的標記，`aria-label` 一併唸出），來源是導覽列同一份未讀統計，在別處讀過會即時更新
- 「這個來源全部已讀」改成有未讀數或已載入的列有未讀時就出現
- 未訂閱、靜音或未登入時沒有未讀數，維持原樣
- FEATURES 的 `/feeds/:id` 補上；spec 覆蓋未讀數顯示與已載入列都讀過時仍可全部已讀

### 驗證

- 前端 `ng test`（949 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二三三：離線閱讀支援 m／f／s 與快捷鍵說明，各頁說明補上 /（PR #295，2026-12-22）

### 為什麼

離線閱讀列表能用 `j`／`k` 移動，但標已讀、收藏、稍後讀仍要按按鈕；上一輪加的快捷鍵說明也還沒涵蓋這一頁。另外任何頁面都能用 `/` 搜尋，新加的四頁說明卻沒列出

### 做了什麼

- 離線閱讀：這台裝置上有登入中的 session 時（列上有按鈕時），焦點所在的列可用 `m`／`f`／`s` 切換已讀、收藏與稍後讀，走既有的離線排隊；三個按鈕標上 `aria-keyshortcuts`
- 離線閱讀的標題列加上「快捷鍵」按鈕與 `?` 說明（共用 `ShortcutHelp`）
- 信息源頁、每日閱讀、收藏的說明加上 `/` 搜尋，搜尋頁加上 `/` 回到搜尋框
- FEATURES 的 `/me/offline` 補上；spec 覆蓋三個鍵、不存在的列與沒有 session 時不作用

### 驗證

- 前端 `ng test`（950 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器與離線狀態下的操作

## 階段二三四：後台信息源管理可以依名稱或網址搜尋（PR #296，2026-12-22）

### 為什麼

後台「信息源管理」的使用中分頁以每頁 50 筆依下次抓取時間排列，收錄數千個來源後，要找某一個來源封存或調整設定只能一頁一頁翻

### 做了什麼

- `GET /admin/feeds` 新增 `search`：名稱或網址包含該文字（`ilike`、不分大小寫），前後空白忽略、空白字串視同沒給，上限 200 字（超過 422）；文字經 `escape_postgrest_literal` 包成字面值後才進 `.or_()`，與公開目錄搜尋相同，`,`、`(`、`)` 不會變成 filter 語法
- 後台使用中分頁上方多一個搜尋框：按搜尋或 Enter 從第 1 頁重讀，Esc 或「清除」回到全部；搜尋框放在讀取狀態之外，重讀時不會消失；沒有結果時說明搜尋條件
- 封存後的補位、分頁都沿用目前的搜尋條件
- FEATURES 的 API 與 `/manage/feeds` 路由、SECURITY 防線總覽的 DB 查詢列補上；backend 測試覆蓋字面值轉義、空白與長度上限，前端 spec 覆蓋從第 1 頁搜尋、沒有結果的說明與清除

### 驗證

- backend `pytest`（含真 PostgreSQL，2100 passed、4 skipped）；前端 `ng test`（951 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：真 Supabase／PostgREST 上的 `ilike` 查詢與實際後台畫面

## 階段二三五：猜你喜歡可以復原上一張的選擇（PR #297，2026-12-22）

### 為什麼

猜你喜歡一張接一張按，誤按「不喜歡」是常見的事；不喜歡會壓低同類來源的推薦，但卡片一按就換下一張，沒有辦法收回，只能到那個來源的頁面再改

### 做了什麼

- 按過喜歡／不喜歡／跳過之後，頁首下方顯示「已不喜歡「來源名稱」」與「復原（z）」；按下回到那一張，並把該來源的回饋恢復成按之前的狀態：原本有別的回饋就恢復那一種，原本沒有就清除本機紀錄、登入時呼叫既有的 `DELETE /me/feed-feedback/{feed_id}`
- `RecommendationService` 新增 `feedbackOf()` 與 `restore()`，清除沿用同一個「每個來源最多一個進行中請求」的機制，不會與先前的 PUT 亂序
- 只能復原最近一次；換新的一批、讀取中或冷卻中時不顯示
- FEATURES 的 `/recommendations` 補上；spec 覆蓋 `z` 與按鈕復原、恢復成原本的回饋或清除、只能一步，以及 service 對伺服器的呼叫順序

### 驗證

- 前端 `ng test`（953 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面與真 API 的 DELETE

## 階段二三六：搜尋結果的標題標出搜尋的字詞（PR #298，2026-12-22）

### 為什麼

搜尋結果只在摘要片段標出命中的字，標題原樣顯示；但搜尋的標題權重最高，很多結果是因為標題命中才排在前面，掃過列表時看不出來

### 做了什麼

- `shared/highlight.ts` 新增 `queryTerms()`（依搜尋框說明的語法取出要找的字：引號片語整段、一般字詞逐一，略過 `-` 排除的與 `or`）與 `markTerms()`（不分大小寫的字面比對，長的先比，片語優先於其中的單字）
- 文章與來源結果的標題用 `<mark>` 標出（插值、不用 `[innerHTML]`）；標題保留原本的顏色，已讀的仍然變淡，只用背景標示
- 伺服器的英文詞幹比對（run → running）在標題上可能標不到，只會少標、不會標錯；中日文直接用子字串比對
- FEATURES 的 `/search` 補上；spec 覆蓋語法解析、片語優先、中文與沒有命中，以及搜尋頁標題的標示

### 驗證

- 前端 `ng test`（957 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二三七：沒有標題的 feed 項目改用內文開頭當標題（PR #299，2026-12-22）

### 為什麼

Mastodon、Bluesky 橋接、狀態頁等微網誌型 feed 的項目刻意不給 `<title>`，解析器一律填 `Untitled`；訂閱這類來源後，我的閱讀、搜尋與每日閱讀整排都是「Untitled」，無從分辨

### 做了什麼

- `rss_parser.py` 新增 `_fallback_title()`：RSS 與 Atom 的項目沒有標題（或只有空白）時，取純文字摘要（沒有摘要時取正文轉成的純文字）的開頭，空白收成一格，超過 80 字元截斷加「…」；完全沒有文字才維持 `Untitled`
- 來源本身的標題規則不變
- 已入庫的這類項目在下次重抓時由既有入庫 RPC 以新標題更新；依 [CONTENT_MODEL](CONTENT_MODEL.md) 的規則，標題改變會為每篇新增一筆 `article_revisions`（一次性，之後標題穩定就不再寫入），正文雜湊不變所以不重做外連抽取
- `docs/CRAWLER_OPERATIONS.md` 新增「沒有標題的項目」；測試覆蓋 RSS 的 HTML 摘要、空白標題、超長截斷、完全沒有文字，以及 Atom 的 HTML content

### 驗證

- backend `pytest`（含真 PostgreSQL）2102 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實微網誌 feed 的重抓與正式資料庫的標題更新

## 階段二三八：RSS 的作者欄位只顯示名字，不顯示 e-mail 位址（PR #300，2026-12-22）

### 為什麼

RSS 2.0 把 `<author>` 定義成 e-mail，Blogger 等平台輸出 `noreply@blogger.com (王小明)`；這整串原樣存進作者欄位，文章頁、列表與「這位作者的文章」搜尋都帶著位址，有些來源還會因此公開作者的真實信箱

### 做了什麼

- `rss_parser.py` 新增 `_clean_author()`：`位址 (名字)` 只留名字；只有位址時不存（有 `dc:creator` 就用它）；沒有 `@` 的一般寫法照原樣保留（例如 `Alice (editor)`）
- Atom 的 `<author><name>` 本來就是名字，不受影響
- 已入庫的文章在下次重抓時更新作者，依版本規則每篇新增一次版本；`docs/CRAWLER_OPERATIONS.md` 的段落改名為「沒有標題的項目與作者欄位」並補上說明
- 測試覆蓋帶名字的位址、只有位址、退回 `dc:creator` 與一般含括號的名字

### 驗證

- backend `pytest`（含真 PostgreSQL）2103 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實 Blogger 等來源的重抓結果

## 階段二三九：feed 標題裡的 &amp;、&#8217; 等轉義不再原樣顯示（PR #301，2026-12-22）

### 為什麼

很多 feed 把標題放在 CDATA 裡並且先做 HTML 轉義（`<![CDATA[Tom &amp; Jerry]]>`），Atom 的 `type="html"` 標題也是轉義過的 HTML；XML 解析後轉義仍在，解析器直接存，畫面上就出現「Tom &amp; Jerry」「It&#8217;s」或殘留的 `<em>`

### 做了什麼

- `rss_parser.py` 新增 `_title_text()`，來源標題與 RSS／Atom 項目標題都改用它：沿用摘要的 `_plain_text()`，確定是 HTML 時才去掉標籤，再解碼實體、收斂空白；本來就是文字的標題（例如 `Use <p> for paragraphs`）照舊
- 已入庫的文章在下次重抓時更新標題，依版本規則每篇新增一次版本
- `docs/CRAWLER_OPERATIONS.md` 的段落改為「標題與作者欄位」並補上說明；測試覆蓋 CDATA 轉義、實體與標籤、本來就是文字的角括號，以及 Atom `type="html"` 的雙重轉義

### 驗證

- backend `pytest`（含真 PostgreSQL）2104 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實來源的重抓結果

## 階段二四〇：feed 項目的相對網址補成絕對網址（PR #302，2026-12-22）

### 為什麼

有些靜態網站產生器把項目連結寫成路徑（`<link>/2024/05/post/</link>`）。原樣存下後，文章頁的「原文」在 Driftread 自己的網域上打開那個路徑，同一篇文章也會和它的絕對網址版本被當成不同文章

### 做了什麼

- `rss_parser.py` 新增 `_absolute_link()`：RSS 的 `<link>` 與 Atom link 的 `href` 沒有 scheme 時，以來源網站網址（channel `<link>`／Atom alternate link）`urljoin` 補成絕對網址，結果必須是 http(s)
- `<guid>`（不一定是網址）與 Atom `<id>`（常是 `tag:` URI）只作為後備，不做解析；網站網址不是 http(s) 時維持原樣
- `docs/CRAWLER_OPERATIONS.md` 的段落改為「標題、作者與文章網址」；測試覆蓋 RSS 與 Atom 的相對連結、guid／id 後備、已有 scheme 的連結與沒有網站網址的情況

### 沒做的事

- 已用相對網址入庫的文章不會改名：文章以 `(feed_id, url)` 為唯一鍵，重抓後會以絕對網址成為新的一篇，舊的那篇隨保存期限自然淘汰；一次性的資料清理需要正式資料庫，不在這次範圍

### 驗證

- backend `pytest`（含真 PostgreSQL）2106 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實使用相對連結的來源

## 階段二四一：CHANGELOG 歸檔階段二二一～二三〇（PR #303，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「二四一」時，二二一～二三〇要歸檔

### 做了什麼

- 二二一～二三〇原文搬到 `changelog-archive/stages-221-230.md`，內容逐字不變（這一段沒有需要補 `../` 的相對連結）
- 開頭改為「目前為階段二三一起」、下一次的例子改成二五一，歸檔索引最上方加一行

### 驗證

- 與 master 上的原文 diff 只差結尾空行；`scripts/check_docs.py` 通過

## 階段二四二：支援 RSS 1.0（RDF）feed（PR #304，2026-12-22）

### 為什麼

RSS 1.0（`rdf:RDF` 根元素）仍是許多老牌網站、日本的部落格與新聞入口的預設輸出；解析器只認 RSS 2.0 與 Atom，這類 feed 一律以「Unknown feed format」失敗，無法匯入或抓取。另外有些 RSS 2.0 feed 沿用 RSS 1.0 的習慣，只用 `dc:date` 標日期，文章因此沒有發布時間

### 做了什麼

- `rss_parser.py` 新增 `_parse_rdf()`：讀 RSS 1.0 命名空間的 channel 與同層的 item，標題／連結／摘要／`content:encoded` 與 RSS 2.0 同樣處理（純文字標題、相對網址補全、沒有標題時取內文開頭），作者與日期取 `dc:creator`／`dc:date`，語言取 `dc:language`；沒有 `<link>` 時退回 `rdf:about`
- RSS 2.0 項目沒有 `pubDate` 時改讀 `dc:date`
- 自動偵測：`services/feed_discovery.py` 的 `FEED_CONTENT_TYPES` 與瀏覽器擴充的 `content.js` 都接受 `application/rdf+xml`
- `docs/CRAWLER_OPERATIONS.md` 新增「支援的格式」；backend 測試覆蓋 RDF 的欄位、時區換算、相對網址與 `dc:date`，以及 HTML 的 rdf alternate link；擴充測試覆蓋偵測

### 驗證

- backend `pytest`（含真 PostgreSQL）2109 passed、4 skipped；`node --test extension/tests/*.test.js`（58 passed）；`scripts/check_docs.py` 通過
- 未驗證：真實 RSS 1.0 來源的匯入與排程抓取、瀏覽器中的擴充偵測

## 階段二四三：支援 JSON Feed（PR #305，2026-12-22）

### 為什麼

micro.blog 與不少靜態網站產生器提供 JSON Feed（jsonfeed.org），有些只提供它；解析器把內容當 XML，一律以「Malformed feed XML」失敗

### 做了什麼

- `rss_parser.py` 新增 `_parse_json_feed()`：`parse_feed()` 遇到以 `{` 開頭（可帶 BOM）的內容時改走 JSON；驗證 `version` 是 jsonfeed.org 的版本，所有欄位逐一檢查型別，型別不對就略過；標題純文字化、相對網址補全、沒有標題時取內文開頭，與其他格式一致
- `content_html` 為正文；只有 `content_text` 的貼文轉義後依空行分段成 `<p>`；作者依序取項目的 `authors`／`author`，沒有就用來源層級的；日期取 `date_published`，沒有則 `date_modified`；沒有 `url` 時用 `external_url`，再沒有才用 http(s) 的 `id`
- 自動偵測：`application/feed+json` 的 alternate link 列為候選（後端與瀏覽器擴充）；一般 `application/json` 的 link 不收，因為 WordPress 每頁都用它宣告 REST API，會在候選上限內擠掉真正的 feed；直接貼上的網址若回應 `application/json` 則嘗試解析（新增 `FEED_RESPONSE_TYPES`）
- 後台匯入頁與「解析失敗」狀態的說明不再只寫 RSS／Atom；`docs/CRAWLER_OPERATIONS.md` 的「支援的格式」補上 JSON Feed，SECURITY 防線總覽的「XML 解析」列補上 JSON 的處理
- 測試覆蓋欄位對應、純文字貼文、作者預設、非字串欄位、非 JSON Feed 與過深巢狀的拒絕、alternate link 的取捨與擴充偵測

### 驗證

- backend `pytest`（含真 PostgreSQL）2115 passed、4 skipped；`node --test extension/tests/*.test.js`（59 passed）；前端 `ng test`（957 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：真實 JSON Feed 來源的匯入與排程抓取

## 階段二四四：YouTube 等影音 feed 的項目有了摘要與縮圖（PR #306，2026-12-22）

### 為什麼

YouTube 頻道的 feed（Atom）以及不少影片、相片 feed 把唯一的說明放在 Media RSS 的 `<media:group><media:description>`，旁邊是 `<media:thumbnail>`；解析器只讀 `summary`／`content`／`description`，這類項目入庫時沒有摘要也沒有正文，列表沒有預覽、文章頁只剩原文連結

### 做了什麼

- `rss_parser.py` 新增 `_media_fallback()`：RSS 項目或 Atom entry 完全沒有摘要與正文時，取 `media:group` 內或項目上的 `media:description` 當摘要（空白收成一格），正文由縮圖（只收 http(s) 網址）加上轉義後依空行分段的描述組成；本來就有文字的項目不受影響
- `docs/CRAWLER_OPERATIONS.md` 的「支援的格式」補上；測試覆蓋 YouTube 形式的 `media:group`、描述中的角括號轉義、已有摘要時不覆蓋、非 http(s) 縮圖被略過，以及 RSS 項目直接帶 `media:*`

### 沒做的事

- 不嵌入影片播放器，正文只有縮圖與描述，影片仍從原文連結觀看
- 已入庫的空白項目在下次重抓時才會補上（版本規則照舊，每篇新增一次版本）

### 驗證

- backend `pytest`（含真 PostgreSQL）2117 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實 YouTube 頻道 feed 的抓取與文章頁的縮圖顯示

## 階段二四五：podcast 單集用 iTunes 標籤補上摘要（PR #307，2026-12-22）

### 為什麼

不少 podcast feed 的單集沒有 `<description>`，介紹只寫在 `itunes:summary` 或 `itunes:subtitle`；這些單集入庫時沒有摘要，列表看不出每集在講什麼

### 做了什麼

- `rss_parser.py`：RSS 項目沒有摘要、正文，Media RSS 也沒有描述時，改用 `itunes:summary`，再沒有則 `itunes:subtitle`，同樣轉成純文字；本來就有 `<description>` 的單集不受影響
- `docs/CRAWLER_OPERATIONS.md` 的「支援的格式」補上；測試覆蓋兩個標籤與已有描述時不覆蓋

### 驗證

- backend `pytest`（含真 PostgreSQL）2118 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實 podcast feed 的抓取

## 階段二四六：發現頁與擴充的說明不再只寫 RSS／Atom（PR #308，2026-12-22）

### 為什麼

前兩輪讓解析器支援 RSS 1.0 與 JSON Feed，但發現頁的副標題、找不到時的說明、擴充彈出視窗與 README 仍寫「RSS / Atom feed」，使用者會以為其他格式不能用

### 做了什麼

- 發現頁副標題改為「找出可用的 feed（RSS、Atom、RSS 1.0 或 JSON Feed）」，找不到時改說「沒有找到 feed」
- 擴充彈出視窗的空狀態改為「此頁面沒有偵測到 feed」
- README 與 FEATURES 的 Auto-discover 描述一併更新

### 驗證

- 前端 `ng test`（957 passed）與擴充 `node --test`（59 passed）通過；`scripts/check_docs.py` 通過

## 階段二四七：Atom 的純文字正文不再被當成 HTML（PR #309，2026-12-22）

### 為什麼

Atom 的 `<content type="text">` 是純文字，解析器卻直接存成 HTML：內文提到 `<script>` 之類的字會被前端的 sanitizer 當成標籤吃掉，空行分段也全部擠成一段

### 做了什麼

- `rss_parser.py` 新增 `_atom_html()`：`type="text"` 的正文轉義後依空行分段成 `<p>`；`html`／`xhtml` 照舊。規格上沒寫 type 時預設是文字，但有些產生器在 HTML 正文上省略 type，所以沒寫 type 且看起來是 HTML 的仍當 HTML
- 帶 `src` 的 `<content>`（正文在外部檔案，例如影片）明確不當正文，即使元素裡夾著文字
- 摘要的處理不變（純文字摘要不會被升級成正文）
- `docs/CRAWLER_OPERATIONS.md` 的「支援的格式」補上；測試覆蓋純文字的轉義與分段、沒寫 type 的 HTML、外部 `src`

### 驗證

- backend `pytest`（含真 PostgreSQL）2119 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實使用純文字正文的 Atom 來源

## 階段二四八：文章裡的相對圖片與連結以原文網址補全（PR #310，2026-12-22）

### 為什麼

很多自架部落格的正文用相對網址放圖片與連結（`<img src="/images/a.png">`）。文章頁直接渲染時，這些網址指向 Driftread 自己的網域，圖片全部破圖、連結打開 Driftread 的空白頁

### 做了什麼

- `shared/content-links.ts` 的 `decorate()` 多一個 base 參數：`img`／`iframe`／`source`／`video`／`audio` 的 `src`、`video` 的 `poster` 與 `a` 的 `href` 若是相對網址（包含 `//` 開頭），以文章原文網址補成絕對網址，結果必須是 http(s)；錨點（`#…`）、`data:`、`mailto:` 等已有 scheme 的不動；base 不是 http(s) 時完全不處理
- 補全後的連結沿用既有規則開新分頁
- 文章頁（正文與摘要）與離線文章頁傳入 `[obContentBase]`；在前端渲染時處理，已入庫的文章不必重抓、也不會產生新版本
- frontend README 的文章內容渲染段落與 FEATURES 的 `/articles/:id` 補上；spec 覆蓋各種相對寫法、不動的情況與無效的 base

### 已知限制

- 相對網址的圖片在補全前，瀏覽器可能已對 Driftread 自己的網域發出一次（失敗的）請求；不影響顯示，也不帶任何使用者資料

### 驗證

- 前端 `ng test`（959 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中真實文章的圖片顯示

## 階段二四九：正文圖片 srcset 裡的相對網址也補全（PR #311，2026-12-22）

### 為什麼

上一輪補全了 `src` 的相對網址，但支援 `srcset` 的瀏覽器會優先從 `srcset` 挑圖；Hugo 等產生器輸出的 `srcset` 也常是相對網址，這類圖片補了 `src` 仍然破圖

### 做了什麼

- `decorate()` 也處理 `img`／`source` 的 `srcset`：逐個候選把相對網址以原文網址補全，保留 `1x`、`800w` 等描述；已是絕對網址的候選不動，沒有變化時不改寫屬性
- frontend README 補上；spec 覆蓋混合相對與絕對候選、描述保留

### 驗證

- 前端 `ng test`（960 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中真實文章的圖片顯示

## 階段二五〇：延遲載入網站的文章圖片可以顯示（PR #312，2026-12-22）

### 為什麼

許多網站用 JavaScript 延遲載入圖片：真正的網址放在 `data-src`（或 `data-original`、`data-lazy-src`、`data-actualsrc`），`src` 是透明佔位圖或乾脆沒有。feed 正文原樣帶著這種寫法，沒有網站的腳本，圖片永遠是空白；Angular 的 sanitizer 還會把 `data-*` 屬性整個拿掉

### 做了什麼

- 新增 `shared/lazy-images.ts`：`promoteLazyImages()` 與 `lazyImages` pipe。正文同時含 `<img` 與這幾個屬性時，才用 `DOMParser` 解析成惰性文件（不執行腳本、不載入資源），把 `src` 缺少或看起來是佔位圖（`data:`、placeholder、blank、spacer、1x1 等）的圖片換成真正的網址；已有正常 `src` 的不動；其他正文原樣通過
- 文章頁的正文與摘要、離線文章頁的摘要在 `[innerHTML]` 綁定前先經過這個 pipe，之後仍由 sanitizer 檢查網址，並由上一輪的相對網址補全處理
- frontend README 的文章內容渲染與 FEATURES 的 `/articles/:id` 補上；spec 覆蓋四種屬性與佔位圖判斷、保留正常 `src`、一般正文原樣通過，以及解析過程不會執行任何腳本

### 驗證

- 前端 `ng test`（963 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中真實延遲載入網站的文章
