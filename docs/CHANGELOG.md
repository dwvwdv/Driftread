# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段一四一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段一六一」），把最舊的那一段（屆時為一四一～一五〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段一四一：CHANGELOG 歸檔階段一二一～一三〇（PR #203，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「一四一」時，最近兩段是一三一～一四〇與一四一起，一二一～一三〇要搬到歸檔

### 做了什麼

- 階段一二一～一三〇原文搬到 `changelog-archive/stages-121-130.md`；這段沒有相對連結，不需要調整
- 開頭說明改為「目前為階段一三一起」，下次的例子改為寫下階段一五一時搬一三一～一四〇；歸檔索引加上一筆

### 沒做的事

- 沒有改寫任何舊條目的內容

### 驗證

- `scripts/check_docs.py` 通過
- 歸檔內容與 master 原文逐字比對一致

## 階段一四二：收藏頁的分頁寫進網址，從文章返回仍在稍後閱讀（PR #204，2026-12-22）

### 為什麼

和階段一四〇的每日閱讀同一個問題：在「稍後閱讀」分頁點開文章，按返回會回到「收藏」分頁，每看完一篇都要再切一次

### 做了什麼

- 切到稍後閱讀時網址帶 `?tab=later`（取代目前的瀏覽紀錄）；收藏是預設分頁，不寫入
- 開頁時依網址決定分頁，第一次讀取就讀對的那一類
- FEATURES 的前端路由補上這件事

### 沒做的事

- 「載入更多」載到的頁數沒有記住，返回後仍從第一頁開始

### 驗證

- 前端 `ng test` 與 `ng build` 通過，新增讀回分頁與寫回網址兩項測試；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一四三：我的訂閱的「只看這些來源」寫進網址，從來源頁返回仍套用（PR #205，2026-12-22）

### 為什麼

和階段一四〇、一四二同一類問題：在我的訂閱按「只看這些來源」篩出需要留意或內容重複的來源後點進其中一個，返回時篩選消失，整理重複訂閱時每看一個都要再按一次

### 做了什麼

- 篩選寫進網址 `?only=attention` 或 `?only=duplicates`（取代目前的瀏覽紀錄），關掉時移除
- 開頁時讀回篩選；換帳號時仍會關掉重複來源篩選，網址一併更新
- FEATURES 的前端路由補上這件事

### 沒做的事

- 沒有記住捲動位置

### 驗證

- 前端 `ng test` 與 `ng build` 通過，新增讀回篩選、寫回網址、換帳號關掉篩選三項測試；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一四四：猜你喜歡從「看詳細」返回時接著同一張卡片（PR #206，2026-12-22）

### 為什麼

猜你喜歡一次只顯示一張卡片，按「看詳細」（或 `o`）進來源頁再返回，頁面會重新取一批推薦、從第一張開始：剛才看的那張不見了，還多花一次有頻率上限的請求（每個 IP 每分鐘 20 次，同一個 NAT 後的人共用）

### 做了什麼

- `RecommendationService` 在記憶體裡記住目前這一批與看到第幾張，綁定登入的帳號（未登入也算一種），30 分鐘後失效
- 頁面開啟時有可用的記憶就直接接著顯示，不發請求；取新一批、喜歡、不喜歡、跳過、訂閱後前進都會更新記憶
- FEATURES 的前端路由補上這件事

### 沒做的事

- 沒有存到 localStorage，重新整理或關掉分頁後仍是新的一批
- 這段時間內在別處訂閱或回饋過的來源仍留在記住的那一批裡；推薦本身會在下一批排除它們

### 驗證

- 前端 `ng test` 與 `ng build` 通過，新增接著顯示、記住進度、帳號與過期判斷三項測試；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一四五：後台總覽的健康度與發現統計讀取失敗時標示未知，不再寫成沒有問題（PR #207，2026-12-22）

### 為什麼

後台總覽的「健康度警示」讀取失敗時把清單設成空的，接著顯示「沒有健康度偏低的信息源」，管理員會以為一切正常，正好漏看最該看的警示；「發現管線」統計讀取失敗時整塊直接消失，也沒有說明。同頁的排程器、儲存量與容量歷史早已在失敗時寫「狀態未知」

### 做了什麼

- 健康度警示讀取失敗時顯示「健康度狀態未知：目前無法取得信息源健康度」
- 發現統計讀取失敗時顯示「發現統計未知：目前無法取得統計資料」
- 兩者仍只影響各自的區塊，不擋住頁面其他部分；按頁首的重新整理會重讀
- spec 覆蓋失敗時標示未知、成功且為空時仍顯示沒有偏低的來源

### 沒做的事

- 沒有加個別區塊的重試按鈕，沿用頁首的重新整理

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一四六：文章頁與信息源頁遇到已移除的項目時說找不到，不再只給重試（PR #208，2026-12-22）

### 為什麼

文章會因每來源文章上限或保存期限被刪除，收藏以外的舊連結（搜尋結果、每日閱讀、外部分享、瀏覽紀錄）就會打開已不存在的文章；信息源也可能被刪除或網址打錯。這兩頁之前一律顯示「無法載入文章／信息源」與「重試」，看起來像暫時的連線問題，按重試永遠不會成功

### 做了什麼

- 新增 `isMissing()`：404 與 422（網址裡的 id 不是 UUID）視為找不到
- 文章頁找不到時顯示「找不到這篇文章，可能已經移除」與「回到我的閱讀」，分頁標題為「找不到文章」
- 信息源頁找不到時顯示「找不到這個信息源」與「去信息源看看」，分頁標題為「找不到信息源」
- 其他錯誤（伺服器錯誤、斷線）維持原本的錯誤訊息與「重試」
- spec 覆蓋 404、422 與 500 三種情況

### 沒做的事

- 離線閱讀的單篇頁沒有改，它讀的是本機快取

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一四七：移除 backend 沒用到的 import（PR #209，2026-12-22）

### 為什麼

用 pyflakes 掃 backend（不含測試）時找到四個沒用到的 import：`routers/admin.py` 的 `FeedCreate`、`routers/me.py` 的 `Bookmark`、`services/discovery_config.py` 的 `os`、`services/source_review.py` 的 `DiscoveryError`。它們讓人以為這些模組還依賴那些型別或例外，追程式時會走錯路

### 做了什麼

- 移除這四個 import；先確認沒有任何程式或測試從這些模組間接取用它們
- `routers/admin.py` 的 `AUTO_ARCHIVE_FAILURE_THRESHOLD` 保留，它標了 `noqa` 是刻意給既有呼叫端重新匯出

### 沒做的事

- 沒有把 pyflakes 加進 CI，那會多一個開發依賴，之後要加再另外決定
- 測試檔裡沒用到的 import 沒有一起清

### 驗證

- backend `pytest` 全數通過（2031 passed、4 skipped，含真 PostgreSQL 測試）；pyflakes 只剩刻意保留的那一項；`scripts/check_docs.py` 通過

## 階段一四八：前端開啟 `noUnusedLocals`，移除沒用到的 import 與變數（PR #210，2026-12-22）

### 為什麼

延續階段一四七在 backend 清掉沒用到的 import：前端以 `noUnusedLocals` 檢查時找到五處（`services/feed.ts` 的 `Feed`、`services/me.ts` 的 `ArticleSummary` 與 `Feed`、一個 spec 裡沒用到的解構變數，以及 `App` 只為了建立 `ThemeService` 而存在的私有欄位）。前端已經是 `strict`，把這項也交給編譯器檢查，之後不必再靠人工掃

### 做了什麼

- `tsconfig.json` 開啟 `noUnusedLocals`，`ng build` 與 `ng test` 都會檢查，app 與 spec 共用這份設定
- 移除上面的 import 與變數；`App` 改在 constructor 呼叫 `inject(ThemeService)`，仍在啟動時套用儲存的主題

### 沒做的事

- 沒有開 `noUnusedParameters`：callback 的位置參數常常只用到後面幾個，開了要大量改名，收益不大

### 驗證

- `tsc -p tsconfig.app.json` 與 `tsconfig.spec.json` 無錯誤；前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過

## 階段一四九：收藏查詢回應的型別修正，Pydantic 序列化警告改為讓測試失敗（PR #211，2026-12-22）

### 為什麼

逐條看 backend 測試的警告時找到兩個真的問題：`POST /me/bookmarks/lookup` 把資料庫回來的字串直接 `append` 進型別為 `list[UUID]` 的欄位，`append` 不經過驗證，回應序列化時 Pydantic 發出「serializer warnings」，輸出剛好仍是正確的字串，但型別與宣告不符，換個欄位型別就可能輸出錯的東西；`scripts/gen_env.py` 讀既有 `.env` 時沒有關檔

### 做了什麼

- `bookmark_lookup` 改成用模型建構子產生回應，id 會經過驗證轉成 UUID
- `gen_env.py` 讀 `.env` 改用 `with open(...)`
- `backend/pytest.ini` 把「Pydantic serializer warnings」設為錯誤：之後任何回應模型與實際放進去的值不符，測試會直接失敗而不是只留一行警告。先確認還原這次修正時對應的測試確實會失敗

### 沒做的事

- 其餘警告來自第三方套件（starlette testclient 對 httpx 的棄用提示、pytest-asyncio 的設定提示）或測試專用的短 HMAC key，不影響產品行為，沒有處理

### 驗證

- backend `pytest` 全數通過（2031 passed、4 skipped，含真 PostgreSQL 測試）；`scripts/check_docs.py` 通過

## 階段一五〇：導覽列的目前頁面標上 `aria-current="page"`（PR #212，2026-12-22）

### 為什麼

前台與後台的導覽連結只用 `is-active` class 改變外觀，螢幕閱讀器念導覽列時聽不出現在在哪一頁

### 做了什麼

- 前台頂部導覽、行動版選單與後台側欄的每個 `routerLinkActive` 連結都加上 `ariaCurrentWhenActive="page"`，由 Angular 在連結作用中時加上 `aria-current="page"`，離開時移除
- spec 檢查切到搜尋頁後，只有指向 `/search` 的連結帶 `aria-current`

### 沒做的事

- 沒有改導覽的外觀

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際螢幕閱讀器朗讀

## 階段一五一：CHANGELOG 歸檔階段一三一～一四〇（PR #213，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「一五一」時，最近兩段是一四一～一五〇與一五一起，一三一～一四〇要搬到歸檔

### 做了什麼

- 階段一三一～一四〇原文搬到 `changelog-archive/stages-131-140.md`；這段沒有相對連結，不需要調整
- 開頭說明改為「目前為階段一四一起」，下次的例子改為寫下階段一六一時搬一四一～一五〇；歸檔索引加上一筆

### 沒做的事

- 沒有改寫任何舊條目的內容

### 驗證

- `scripts/check_docs.py` 通過
- 歸檔內容與 master 原文逐字比對一致

## 階段一五二：一般使用者看得到的 API 錯誤訊息改成中文，OPML 解析錯誤不再帶出解析器內部訊息（PR #214，2026-12-22）

### 為什麼

前端把 API 回傳的 `detail` 直接顯示在錯誤訊息或 toast 裡，但幾個一般使用者會碰到的錯誤仍是英文：Auto-discover 匯入失敗的「Failed to fetch feed」「Comment feeds cannot be imported」「Feed not available」，OPML 匯入的「OPML file too large」「Invalid OPML: …」「OPML missing <body>」，以及資料夾、靜音關鍵字與「只搜尋訂閱的來源」的錯誤。其中「Invalid OPML: …」還把 XML 解析器的例外文字原樣帶給使用者

### 做了什麼

- 上述訊息改成中文，例如「無法抓取這個 feed，請確認網址是 RSS／Atom」「這是留言的 feed，不能匯入」「OPML 檔案格式不正確」「找不到這個資料夾」
- OPML 格式錯誤只回固定訊息，不再附上解析器的例外文字
- `test_opml.py` 檢查格式錯誤的訊息，以及 entity 展開被擋下時訊息裡沒有解析器細節

### 沒做的事

- 後台 API 的訊息、網址驗證（SSRF 守門）回傳的訊息、OPML 匯入結果裡逐筆的失敗原因、「Invalid cursor」等只有程式錯誤才會看到的訊息沒有改
- 沒有改 HTTP 狀態碼與回應結構；擴充與前端都沒有依賴這些英文字串

### 驗證

- backend `pytest` 全數通過（2031 passed、4 skipped，含真 PostgreSQL 測試）；`scripts/check_docs.py` 通過

## 階段一五三：Auto-discover 的網址錯誤改用讀者看得懂的中文，不回內部訊息（PR #215，2026-12-22）

### 為什麼

延續階段一五二：`POST /discover` 與 `POST /discover/import` 遇到網址驗證或抓取的 `DiscoveryError` 時，把例外文字原樣當成 `detail` 回給讀者，例如「Refusing to connect 'x' to private/loopback address」「DNS resolution failed for 'x'」「Response exceeds 5242880 bytes」。這些是寫給日誌與測試看的英文訊息，帶著主機名稱與內部上限；`/discover` 是公開端點，訊息也不該透露伺服器那端的解析結果細節

### 做了什麼

- `routers/discover.py` 依訊息的固定開頭對應成中文：「請輸入網址」「只支援 http 與 https 網址」「網址缺少網域」「這個網址指向內部網路，不能抓取」「找不到這個網域，請確認網址是否正確」「這個網站不允許抓取」「網頁太大，無法分析」「網址轉址太多次，無法分析」「網址轉址不完整，無法分析」；認不得的訊息一律「無法分析這個網址」，不回原文
- `DiscoveryError` 本身的訊息不變，日誌與其他呼叫端（後台、探索管線）照舊
- `test_discover.py` 檢查私有網址匯入回中文訊息，並逐一檢查對應表與預設值

### 沒做的事

- 後台匯入（`routers/admin.py`）仍回原始訊息，管理員需要那些細節

### 驗證

- backend `pytest` 全數通過（2039 passed、4 skipped，含真 PostgreSQL 測試）；`scripts/check_docs.py` 通過

## 階段一五四：OPML 匯入結果的逐筆失敗原因改成中文（PR #216，2026-12-22）

### 為什麼

階段一五二、一五三把 Auto-discover 與 OPML 的整體錯誤改成中文，但 OPML 匯入成功後，「我的訂閱」列出的逐筆失敗原因仍是英文（「failed to fetch」「comment feeds cannot be imported」「same items as …; subscribed to that feed only」「50 outline(s) skipped …」），網址驗證失敗時還直接附上 `DiscoveryError` 的內部訊息

### 做了什麼

- 階段一五三的訊息對應表搬到 `services/feed_discovery.py` 的 `reader_message()`，Auto-discover 與 OPML 匯入共用
- OPML 逐筆原因改成中文：「無法抓取」「這是留言的 feed，不能匯入」「與 … 的文章相同，只訂閱了那一個」「這個來源目前不開放匯入」「另有 N 個來源沒有匯入：每個檔案最多 200 個」「資料夾超過 100 個的部分沒有建立，那些來源放在未分類」；網址驗證失敗改用 `reader_message()`，仍以「網址: 原因」的格式列出
- `test_opml.py` 的三個斷言跟著改成中文

### 沒做的事

- 回應結構不變，`failed` 仍是字串清單

### 驗證

- backend `pytest` 全數通過（2039 passed、4 skipped，含真 PostgreSQL 測試）；`scripts/check_docs.py` 通過

## 階段一五五：錯誤訊息不再顯示 nginx 錯誤頁原文或英文通用訊息（PR #217，2026-12-22）

### 為什麼

前端 `apiMessage()` 會把任何非空的文字回應當成錯誤訊息顯示：API 容器重啟或部署中時 nginx 回 502 的 HTML 頁面，整段 `<html>…` 就出現在 toast 裡；FastAPI 沒處理到的例外回純文字「Internal Server Error」也一樣。沒有可用內容時則退回 HttpClient 的「Http failure response for <網址>: 500 …」，英文而且帶出請求網址。backend 對 PostgREST 錯誤的通用訊息（「Resource already exists」「Internal server error」等）也是英文，會蓋掉頁面自己的中文說明

### 做了什麼

- `apiMessage()`：純文字回應只有在非 5xx、不是 HTML、且不超過 200 字時才顯示，否則用呼叫端給的中文說明（例如「訂閱失敗」）；不再退回 HttpClient 的英文訊息
- `backend/errors.py` 的通用訊息改成中文：「資料已經存在」「參照的資料不存在」「缺少必要欄位」「資料不符合限制」「輸入的值格式不正確」「伺服器發生錯誤，請稍後再試」「找不到資料」；狀態碼對應不變
- 測試跟著更新，`http-errors.spec.ts` 新增 nginx HTML、Starlette 純文字、HTML 404 與沒有內容的 500 四種情況

### 沒做的事

- Pydantic 驗證錯誤（422）的欄位訊息仍是英文，前端多半在送出前就先檢查過
- 後台 API 自己的英文訊息沒有改

### 驗證

- 前端 `ng test` 全數通過（812 項）；backend `pytest` 全數通過（2039 passed、4 skipped，含真 PostgreSQL 測試）；`scripts/check_docs.py` 通過

## 階段一五六：常見的欄位驗證錯誤改用中文說明（PR #218，2026-12-22）

### 為什麼

階段一五五留下的一項：FastAPI 回 422 時，前端把 Pydantic 的英文 `msg` 原樣接在欄位名稱後面，例如「name：String should have at most 100 characters」「url：Field required」。前台的資料夾名稱、靜音關鍵字、自訂名稱，以及後台的匯入與設定表單都會碰到

### 做了什麼

- `validationMessage()` 依 Pydantic 穩定的錯誤 `type` 與 `ctx` 改寫常見情況：必填、不能是空的、至少／最多幾個字、至少／最多幾項、不能小於／大於、必須是整數、ID 格式不正確、格式不正確、內容不是有效的 JSON；其他類型保留 Pydantic 原文
- `ValidationDetail` 補上 `ctx` 欄位
- `http-errors.spec.ts` 檢查三種常見錯誤與一個未知類型

### 沒做的事

- 欄位名稱仍是 API 的英文欄位名（例如 `name`），沒有另外對應成中文

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過

## 階段一五七：離線閱讀不再顯示 IndexedDB 的英文錯誤（PR #219，2026-12-22）

### 為什麼

延續階段一五五～一五六的錯誤訊息整理：離線閱讀排入操作失敗時，頁面直接顯示例外的 `message`。排隊本身的拒絕（文章不在快取、待同步已達上限）是寫給讀者的中文，但瀏覽器儲存失敗時拿到的是 IndexedDB 的英文內部訊息，例如「QuotaExceededError」「IndexedDB transaction aborted」

### 做了什麼

- 排隊的拒絕改用 `OfflineQueueError`，只有這類錯誤顯示原文；其他儲存錯誤一律顯示「離線操作儲存失敗」或「無法排入離線操作」
- 原本斷言會顯示「QuotaExceededError」的測試改為斷言中文訊息，另外新增排隊拒絕仍顯示原文的測試

### 沒做的事

- 同步失敗的訊息本來就是中文，沒有改

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過

## 階段一五八：瀏覽器擴充的錯誤訊息帶上 API 給的原因，連線失敗改成中文說明（PR #220，2026-12-22）

### 為什麼

延續階段一五二～一五七：擴充呼叫個人 API 失敗時只顯示「請求失敗 (400)」，看不出原因，即使 API 已經回了中文的 `detail`（例如「這是留言的 feed，不能匯入」）；網路斷線或 API 網址錯誤時，fetch 自己的「Failed to fetch」直接顯示在設定頁與 popup；離線排隊的「Invalid offline action」也是英文

### 做了什麼

- `offline-client.js` 的 `personalRequest()`：fetch 本身失敗時改成「無法連線到 Driftread，請確認網路與 API 網址」；回應失敗時，若 API 回的是 200 字以內的文字 `detail` 就接在狀態碼後面，nginx 的 HTML 頁或驗證錯誤陣列則只留狀態碼
- `offline.js` 的「Invalid offline action」改成「這篇文章不在離線快取中」，`background.js` 的白名單一併更新
- 新增 `tests/request-errors.test.js`（網路失敗、帶原因、HTML／陣列不帶原因）；`options-feedback.test.js` 兩個以 fetch 拋錯模擬失敗的測試，改為斷言新的中文訊息，狀態保留的斷言不變
- 擴充 README 補上匯入失敗時看得到原因

### 沒做的事

- 401／403 仍是「登入已失效，請重新連線」，不帶 API 原因

### 驗證

- `node --test extension/tests/*.test.js` 全數通過（57 項）；`scripts/check_docs.py` 通過
- 未驗證：Chrome 實際載入擴充操作

## 階段一五九：登入失敗的訊息改用中文（PR #221，2026-12-22）

### 為什麼

延續這一系列的錯誤訊息整理：登入頁與後台登入頁都把 Supabase Auth 回傳的英文 `message` 直接顯示，例如「Invalid login credentials」「Email not confirmed」「Request rate limit reached」；Auth 沒設定時則顯示「Auth not configured」

### 做了什麼

- `AuthService.signIn()` 依 Supabase 穩定的錯誤 `code` 對應中文：「Email 或密碼不正確」「這個帳號的 Email 尚未驗證」「這個帳號目前無法登入」「嘗試次數太多，請稍後再試」「請確認 Email 與密碼的格式」；HTTP 429 也算嘗試次數太多，其他情況「登入失敗，請稍後再試」
- Email 錯誤與密碼錯誤維持同一句，不透露帳號是否存在
- 「Auth not configured」改成「登入服務尚未設定」
- `auth.spec.ts` 檢查對應

### 沒做的事

- 註冊維持關閉，沒有動到註冊相關的流程

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：對真的 Supabase 專案登入

## 階段一六〇：搜尋頁的分頁標題帶上搜尋字詞（PR #222，2026-12-22）

### 為什麼

搜尋條件已經寫在網址（每次新的搜尋各自一筆瀏覽紀錄），但分頁標題永遠是「搜尋」，瀏覽器的上一頁清單與歷史紀錄裡一排都是同一個名字，分不出哪一筆是哪次搜尋；文章頁與信息源頁早已用項目名稱當標題

### 做了什麼

- 有搜尋字詞時，分頁標題為「搜尋「字詞」 — 漂流閱讀 Driftread」，沒有時維持「搜尋」
- 路由器每次導覽後會把標題換回路由自己的「搜尋」，而這頁每次搜尋都是一次導覽，所以在導覽結束後再套用一次
- search spec 新增一項，並在模擬 Router 的測試補上 `events`
- FEATURES 的前端路由補上這件事

### 沒做的事

- 我的閱讀等頁面沒有把篩選或未讀數放進標題

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器的歷史紀錄顯示
