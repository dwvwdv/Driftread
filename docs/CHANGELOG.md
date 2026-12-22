# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段一九一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段二一一」），把最舊的那一段（屆時為一九一～二〇〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段一九一：CHANGELOG 歸檔階段一七一～一八〇（PR #253，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「一九一」時，最近兩段是一八一～一九〇與一九一起，一七一～一八〇要搬到歸檔

### 做了什麼

- 階段一七一～一八〇原文搬到 `changelog-archive/stages-171-180.md`；這段沒有相對連結，不需要調整
- 開頭說明改為「目前為階段一八一起」，下次的例子改為寫下階段二〇一時搬一八一～一九〇；歸檔索引加上一筆

### 沒做的事

- 沒有改寫任何舊條目的內容

### 驗證

- `scripts/check_docs.py` 通過
- 歸檔內容與 master 原文逐字比對一致

## 階段一九二：文章頁的上一篇／下一篇邏輯拆成 ReaderWalk（PR #254，2026-12-22）

### 為什麼

階段一六九到一八三陸續讓文章頁能在信息源頁、收藏、搜尋與每日閱讀裡往下讀並先載入下一頁，這些邏輯全部堆在 `ArticleReader`，元件長到 738 行，和已讀、收藏、捲動位置等其他職責混在一起，之後再加一種列表都得在大元件裡找位置

### 做了什麼

- 新增 `components/article-reader/reader-walk.ts` 的 `ReaderWalk`（由 `ArticleReader` 自己的 `providers` 提供，每個文章頁一份）：解析導覽 state、找出要走的列表、上一篇／下一篇／下一篇未讀、在最後一篇時載入下一頁、已讀變更時同步記住的列表，以及切換文章時帶的 state
- `ArticleReader` 只把自己的文章與在時間流的位置交給它，模板與對外的 `prevInStream`／`nextInStream`／`nextUnreadInStream`／`walkLabel` 名稱不變；元件減到 566 行
- 行為沒有改變，既有的 spec 全部照舊通過

### 沒做的事

- 時間流自己的「讀到最後一篇先載入下一頁」與選取同步仍留在元件，因為它們直接操作 `ReadingStreamService`
- 沒有新增功能

### 驗證

- 前端 `ng test`（891 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過

## 階段一九三：猜你喜歡預先抓下一張卡片的最新文章標題（PR #255，2026-12-22）

### 為什麼

階段一七九的最新文章標題在換到下一張卡片時才開始抓，標題晚一下才出現，卡片的高度跟著跳動

### 做了什麼

- 顯示一張卡片時，一併抓它後面那一張的標題；每個來源仍只抓一次，換卡片時通常已經抓好
- FEATURES 的 `/recommendations` 改寫；spec 改為驗證預先抓下一張

### 沒做的事

- 只往後預抓一張；一次推薦 50 張不一次全抓

### 驗證

- 前端 `ng test`（891 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中換卡片的畫面

## 階段一九四：登出時刪除這位讀者在瀏覽器裡記的閱讀位置（PR #256，2026-12-22）

### 為什麼

階段一八〇把讀到一半的位置依讀者存在 localStorage。換帳號不會看到別人的位置，但登出後那些紀錄仍留在瀏覽器裡，共用電腦上看得出這位讀者在讀哪些文章；離線閱讀的私人快取在登出時本來就會清除，這份資料應該同樣處理

### 做了什麼

- `ReadingProgressService.forget(owner)` 刪除這位讀者的全部位置，並寫回 localStorage
- 導覽列的「登出」先刪除位置，再清除離線快取、登出（登出失敗時已刪除的位置不會回來，與離線快取相同）
- FEATURES 的 `/articles/:id` 補上；spec 覆蓋只刪這位讀者、寫回儲存，以及登出順序

### 沒做的事

- session 自然過期（沒有按登出）時不刪除，下次同一位讀者登入仍可接著讀

### 驗證

- 前端 `ng test`（892 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一九五：文章頁可以把正文改成黑體（PR #257，2026-12-22）

### 為什麼

正文預設用明體（serif）字型組合。沒有安裝繁體中文明體的電腦（例如預設的 Windows）會退回舊式的細明體，長文讀起來吃力；有些讀者在螢幕上也偏好黑體

### 做了什麼

- A−／A+ 旁多一個「黑體」切換鈕（`aria-pressed` 表示狀態），按下後正文改用介面的黑體組合，再按一次改回明體
- 選擇存在瀏覽器的 localStorage，與文字大小相同；文章頁與離線文章頁共用
- 實作上只覆寫正文欄的 `--font-read`，標題、程式碼等原本另外指定字型的地方不受影響
- FEATURES 的 `/articles/:id` 補上；spec 覆蓋服務的切換與記憶、按鈕狀態，以及文章頁套用到正文欄

### 沒做的事

- 沒有更多字型選項，也沒有載入網路字型（維持零 webfont 請求）

### 驗證

- 前端 `ng test`（895 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際在 Windows 等環境的字型呈現

## 階段一九六：中文與日文搜尋找得到詞中的片段（PR #258，2026-12-22）

### 為什麼

全文搜尋一律用 PostgreSQL 的 `simple` 設定，它的 parser 把一整段沒有空白的漢字當成一個詞：「台灣半導體產業發展」只產生一個 token，搜「半導體」、「產業」都找不到，只有輸入整段一模一樣的文字才會命中。Driftread 收錄大量中文來源，這等於中文讀者的搜尋幾乎不能用（在本機 PostgreSQL 重現）

### 做了什麼

- 新 migration `20261222120000_cjk_search.sql`：`driftread.cjk_bigram_text()` 把連續的漢字與假名切成重疊的二元詞（「半導體」→「半導 導體」），`driftread.search_document()` 另外把每個 CJK 字各接一份在後面，讓單字查詢也找得到；`articles` 與 `feeds` 的 `search_vector` 改用它重建，`article_publications` view 照原樣重建。搜尋 RPC 都只比對 `search_vector`，所以不用改
- 查詢端 `services/search_text.py::websearch_query()` 用同一套規則改寫，含 CJK 的詞包成片語，要求二元詞相鄰；`-`、引號片語與 `or` 照舊。文章搜尋、來源搜尋與 MCP `search` 都經過它；沒有 CJK 的查詢原樣送出
- 沒有選中文斷詞 extension：Supabase 不保證能裝 zhparser／pg_jieba，二元切詞不依賴詞典，日文也適用
- 測試：`tests/test_cjk_search_postgres.py` 在真 PostgreSQL 比對 Python 與 SQL 的切詞結果，並驗證詞中片段、單字、否定、片語相鄰、日文、來源搜尋、`search_publications` RPC、migration 重跑與權限；`tests/test_search_text.py` 覆蓋查詢改寫；`tests/test_search.py` 確認兩個端點送出改寫後的查詢
- FEATURES 的「全文搜尋」、RUNBOOK（新段落，一次升級的 migration 數改為十三支）與 TODO 一併更新

### 沒做的事

- 命中摘要的 `ts_headline` 不認得二元詞，中文結果顯示摘要開頭、沒有粗體標示
- 相鄰二元詞就算命中，跨詞邊界的組合（「灣半」）也會命中；排序仍是 `ts_rank_cd`
- 韓文本來以空白分詞，不切二元詞
- 切詞用 plpgsql 逐字處理，本機量測一篇約 520 字的中文文字多約 0.8 ms 寫入時間；沒有改成 C extension

### 驗證

- backend `pytest`（含真 PostgreSQL，2076 passed，4 skipped）；`scripts/check_docs.py` 通過
- 未驗證：正式資料庫套用（重寫 `articles`／`feeds` 兩張表，部署由使用者執行）

## 階段一九七：中文搜尋結果的摘要片段標出命中的詞（PR #259，2026-12-22）

### 為什麼

階段一九六讓中文詞找得到文章，但命中摘要由 `ts_headline` 產生，它照原文斷詞，一整段漢字仍是一個詞，認不得二元詞，所以中文結果只顯示摘要開頭、沒有任何粗體。讀者看不出這篇為什麼符合，詞出現在摘要後段時更是完全看不到

### 做了什麼

- `services/search_text.py` 新增 `cjk_terms()`（查詢裡的中文詞，略過開頭是 `-` 的否定詞）與 `cjk_snippet()`：在文字中找第一個中文詞，取前 30 字起約 100 字，每個中文詞以 `<b>` 標示，其餘文字做 HTML 跳脫，前後被截斷時補「…」
- `routers/search.py` 的文章與來源搜尋在片段沒有任何 `<b>` 時改用它：文章用回傳的摘要，來源用 `rss_parser._plain_text()` 去掉標籤後的描述。片段已經標了其他詞（例如同一查詢的英文字）就保留；文字裡沒有這個詞（只命中標題）時維持原片段
- 前端不用改：`shared/highlight.ts` 原本就只把 `<b>` 當標示並解開 entity
- FEATURES 的「全文搜尋」限制說明一併更新

### 沒做的事

- 混合查詢裡 `ts_headline` 已經標了英文字時，中文詞不會另外標示
- MCP `search` 不回傳片段，不受影響

### 驗證

- backend `pytest`（含真 PostgreSQL，2083 passed，4 skipped）與 `scripts/check_docs.py` 通過；新增 `tests/test_search.py` 兩個端點案例與 `tests/test_search_text.py` 的切片、標示、跳脫案例
- 未驗證：實際瀏覽器畫面

## 階段一九八：我的閱讀可以選擇捲過的文章自動標為已讀（PR #260，2026-12-22）

### 為什麼

在「我的閱讀」一路往下瀏覽標題時，看過但不想點開的文章只能逐篇按已讀，或用「本頁全部已讀」連還沒看到的也一起標掉。RSS 閱讀器常見的「捲過即已讀」可以讓未讀數反映讀者真的看過的範圍

### 做了什麼

- 控制列多一個「捲過自動已讀」勾選框，預設關閉，選擇存在瀏覽器的 localStorage
- 新的 `shared/scroll-past.ts`（`ScrollPast` 指令）：列先出現在畫面上、再從頂端離開才算捲過；從未出現的列（例如回到頁面時位置已在中段）與往回捲時從底部離開的列都不算。不支援 IntersectionObserver 的瀏覽器等同關閉
- 捲過的未讀列先收集，約一秒後由 `ReadingStreamService.markIdsRead()` 合併成一次 `POST /me/reads/mark-all`；這是從 `markAllReadInView()` 抽出的同一套流程（樂觀更新、未讀數 delta、分批與部分失敗回滾），所以沒有新的競跑規則。離開頁面時立即送出佇列，換帳號或關閉選項時清掉
- 「隱藏已讀」開著時不自動標記，勾選框也停用：已讀的列會立刻消失，畫面上方的列消失會把清單往上拉，接著的列又被判定為捲過，一路連鎖標掉
- FEATURES 的 `/me/stream` 補上；spec 覆蓋指令的觸發條件、服務只送指定的未讀列，以及頁面的預設關閉、合併送出、記憶、隱藏已讀與離開時送出

### 沒做的事

- 只有「我的閱讀」；來源頁、每日閱讀等其他清單沒有這個選項
- 設定依瀏覽器保存，不同步到帳號

### 驗證

- 前端 `ng test`（903 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器捲動（測試用假的 IntersectionObserver）

## 階段一九九：搜尋頁說明實際搜尋的範圍與查詢語法（PR #261，2026-12-22）

### 為什麼

搜尋頁的副標寫「全文搜尋文章標題、摘要、作者與內容」，但階段六十的精簡管線（`20261210000300_lean_pipeline`）起索引只含標題、摘要前 500 字與作者，正文早就不在搜尋範圍內；讀者會以為搜得到內文裡的詞。另外 `websearch_to_tsquery` 支援的引號片語、`-` 排除與 `or` 頁面上沒有任何說明，只有知道的人會用

### 做了什麼

- 副標改成「搜尋文章標題、摘要開頭與作者，或依名稱／描述搜尋信息源」
- 搜尋框下方加一行語法說明（多個詞要全部符合、引號片語、`-` 排除、`or`），以 `aria-describedby` 連到輸入框，螢幕閱讀器聚焦時會讀出
- FEATURES 的功能表與 `/search/articles` 改正搜尋範圍的描述，`/search` 路由列補上說明列，並刪掉一段重複矛盾的「不重新搜尋」
- spec 覆蓋說明列存在且連到輸入框

### 沒做的事

- 沒有把正文加回索引：精簡管線刻意只索引所有正文政策都能顯示的部分，見階段六十

### 驗證

- 前端 `ng test`（904 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二〇〇：我的閱讀的分頁標題顯示未讀數（PR #262，2026-12-22）

### 為什麼

「我的閱讀」常開著放在背景分頁，但分頁標題永遠是「我的閱讀」，要切回來才看得到還有多少沒讀。郵件與閱讀器常見的作法是把未讀數放在標題前面，窄分頁也看得到

### 做了什麼

- 有未讀時分頁標題是「(12) 我的閱讀 — 漂流閱讀 Driftread」，超過 999 顯示「999+」，沒有未讀或未登入時是原本的標題
- 數字跟著 `ReadingStreamService.totalUnread()`，所以標記已讀、全部已讀、捲過自動已讀都會即時更新
- 改篩選是一次導覽（篩選寫在網址），router 會把路由自己的標題放回去，所以在每次 `NavigationEnd` 後重新套用，作法同搜尋頁
- FEATURES 的 `/me/stream` 補上；spec 覆蓋有未讀時的標題與標成已讀後回到原標題

### 沒做的事

- 背景分頁不會自己更新未讀數：頁面沒有定時重新讀取，新文章要重新整理（`r`）後才算進來

### 驗證

- 前端 `ng test`（905 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器分頁

## 階段二〇一：CHANGELOG 歸檔階段一八一～一九〇（PR #263，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「二〇一」時，最近兩段是一九一～二〇〇與二〇一起，一八一～一九〇要搬到歸檔

### 做了什麼

- 階段一八一～一九〇原文搬到 `changelog-archive/stages-181-190.md`；這段沒有相對連結，不需要調整
- 開頭說明改為「目前為階段一九一起」，下次的例子改為寫下階段二一一時搬一九一～二〇〇；歸檔索引加上一筆

### 沒做的事

- 沒有改寫任何舊條目的內容

### 驗證

- `scripts/check_docs.py` 通過
- 歸檔內容與 master 原文逐字比對一致
