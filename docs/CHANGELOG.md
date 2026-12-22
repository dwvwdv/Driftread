# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段九十一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段一百一十一」），把最舊的那一段（屆時為九十一～一百）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段九十一：閱讀頁可以標為未讀，並加上 m／s 快捷鍵（PR #153，2026-12-22）

### 為什麼

打開文章就會標為已讀，但閱讀頁沒有辦法改回未讀。讀到一半想留著之後再讀，只能回到我的閱讀找到那一列再按，從搜尋或收藏進來的文章更是要另外找。我的閱讀的 `m`（切換已讀）到了閱讀頁也不能用。

### 做了什麼

- 閱讀頁登入後多一個「標為未讀／標為已讀」按鈕，`m` 切換、`s` 切換稍後讀（與我的閱讀的鍵位一致）。
- 文章在我的閱讀已載入的列表裡時，經由 `ReadingStreamService.markRead／markUnread`，列表與未讀數一起變，並沿用它的在途鎖與回滾；不在列表裡時直接呼叫 API，樂觀更新、失敗回滾並提示。開啟時的自動已讀失敗也會把按鈕改回未讀。
- 換文章時重設已讀狀態與在途鎖。

### 沒做的事

- 閱讀頁沒有快捷鍵說明面板；按鈕的 title 標出鍵位。

### 驗證

- 前端 `ng test` 全部通過（新增四項：開啟後顯示已讀並可標未讀、在閱讀流裡時經由服務、失敗回滾與提示、`m`／`s` 對應）；`ng build` 通過（initial total 412.16 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段九十二：我的閱讀的稍後讀按鈕顯示真實狀態，也能移出（PR #154，2026-12-22）

### 為什麼

PR #150 讓我的閱讀每列可以加入稍後讀，但閱讀流的資料沒有收藏狀態，按鈕只能標出「這頁加入的」文章：在別處已經加入的文章看起來仍是未加入，加入後也不能從列表移出。要在閱讀流的三支函式加欄位得改回傳型別（DROP 後重建），風險比較大。

### 做了什麼

- 新增 `POST /me/bookmarks/lookup`：body 是最多 200 個文章 UUID，以 `user_id` 與 `.in_("article_id", …)` 查 `user_bookmarks`，回 `{favorite, read_later}`；空清單不查資料庫。`tests/test_me_isolation.py` 補一項。
- 我的閱讀在列出現時（第一頁、載入更多、重新載入）只查一次新出現的列，每次最多 200 個；查詢失敗時那些列維持「加入」並允許之後重查。
- 稍後讀按鈕改為切換：已加入的列顯示實心圖示與「移出稍後讀」，按下移出；加入與移出都是樂觀更新、失敗回滾並提示，在途中重複按不重送，在途的切換優先於晚到的查詢結果。換帳號時清掉狀態並丟掉晚到的回應。

### 沒做的事

- 閱讀流函式的回傳欄位不變；多一次輕量的查詢換取不動三支函式。
- 收藏（favorite）的狀態也一併回傳，但列表目前只顯示稍後讀。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16）；新增兩項端點測試（依類型分組並去重、200 上限與 UUID 驗證、空清單不查、未登入 401）與隔離測試。
- 前端 `ng test` 全部通過（我的閱讀新增四項：查一次並顯示已加入、加入再移出各一個請求、在途重複按與失敗回滾、`s`）；`ng build` 通過（initial total 412.16 kB）；`scripts/check_docs.py` 通過。
- 未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。沒有新 migration。

## 階段九十三：來源目錄的篩選與頁碼寫進網址（PR #155，2026-12-22）

### 為什麼

來源目錄（`/`）的搜尋、分類、語言、標籤與頁碼只存在元件裡。翻到第三頁、點進一個來源再返回，目錄回到第一頁、條件全部清空。未登入時按訂閱會先去登入，登入後也是回到 `/` 的第一頁。另外連續改條件時沒有擋掉較慢回來的舊回應，畫面可能顯示上一組條件的結果。

### 做了什麼

- 條件與頁碼寫進網址：`q`、`category`、`language`、`tag`、`page`、`size`。進入頁面時同步讀取並只載入一次；每次改條件或翻頁以 `replaceUrl` 更新，不增加瀏覽紀錄；網址在頁面開著時改變（例如點導覽列回到 `/`）時跟著網址走。不合法的頁碼與每頁筆數改用預設值。
- `loadFeeds()` 加上世代序號，較慢回來的舊回應直接丟掉。
- 未登入按訂閱時，登入後回到目前這一頁目錄（`router.url`），而不是 `/`。

### 沒做的事

- 頁碼與條件變更不新增瀏覽紀錄，所以瀏覽器返回不會一頁一頁倒退。

### 驗證

- 前端 `ng test` 全部通過（新增六項：網址條件一次載入、不合法頁碼與筆數、條件與翻頁寫回網址且網址回聲不重載、網址改變時跟隨、丟掉晚到的舊回應、登入後回到同一頁）；`ng build` 通過（initial total 412.16 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段九十四：Auto-discover 可以用網址預填，匯入後直接連到閱讀（PR #156，2026-12-22）

### 為什麼

在 Auto-discover 匯入一個來源後，畫面只顯示「已匯入」，讀者得自己去我的訂閱或目錄找剛加的來源才能開始讀。想從書籤小工具或分享連結帶著網址打開 Auto-discover，也沒有辦法預先填入。

### 做了什麼

- 匯入成功後記住回傳的來源 id，卡片顯示「已匯入並訂閱」，並提供「在我的閱讀中看」（`/me/stream?feed=<id>`）與來源頁連結。
- `/discover?url=…` 預先填入網址（去頭尾空白、最多 2048 字），但**不會**自動發出探測：探測會讓伺服器去抓那個網址，只應由讀者自己按下開始。

### 沒做的事

- 沒有提供書籤小工具本身；擴充功能已經有一鍵加入。
- 已收錄的候選照舊顯示「已收錄，前往查看」與訂閱按鈕。

### 驗證

- 前端 `ng test` 全部通過（新增兩項：預填網址但不呼叫探測、匯入後的兩個連結）；`ng build` 通過（initial total 412.16 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段九十五：舊的收藏清單端點加上 500 筆上限（PR #157，2026-12-22）

### 為什麼

PR #140 之後前端改用 `GET /me/bookmarks/page` 分頁，但舊的 `GET /me/bookmarks` 仍一次回傳整份清單，`list_bookmark_publications` 沒有 LIMIT。它還留著給 service worker 快取的舊版前端，沒有理由繼續無上限。

### 做了什麼

- `GET /me/bookmarks` 在 RPC 呼叫加上 `.limit(500)`（函式本身依收藏時間新到舊排序），只回最新 500 筆。沒有改 SQL 函式，不需要 migration。

### 沒做的事

- 沒有移除這個端點；確定沒有舊前端在用之後再另案移除。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16）；既有的清單與隔離測試改為經過 `limit`，並斷言上限是 500。`scripts/check_docs.py` 通過。

## 階段九十六：文章與來源頁的分頁標題改成內容本身的名稱（PR #158，2026-12-22）

### 為什麼

其他路由都有固定標題，`/feeds/:id` 與 `/articles/:id` 卻沒有：分頁、瀏覽紀錄與螢幕報讀器看到的是上一頁留下的標題（例如從我的閱讀點進文章，標題仍是「我的閱讀」）。開了好幾篇文章分頁時也分不出哪個是哪篇。

### 做了什麼

- 兩個路由加上通用標題（「文章」「信息源」），換頁時不會沿用上一頁的標題。
- 內容載入後用 `Title.setTitle()` 改成文章標題或來源名稱，格式與其他頁相同（「名稱 — 漂流閱讀 Driftread」）；新函式 `pageTitle()` 收起多餘空白、最多 120 字，空標題退回通用名稱。`document.title` 只是文字，不會解析標記。

### 驗證

- 前端 `ng test` 全部通過（新增 `pageTitle` 兩項、閱讀頁與來源頁各一項）；`ng build` 通過（initial total 412.30 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段九十七：我的閱讀的時間流依日期分段（PR #159，2026-12-22）

### 為什麼

我的閱讀是一條很長的時間流，往下捲時只能看每列的時間戳記判斷讀到哪一天，「今天的看完了沒」很難一眼看出。

### 做了什麼

- 時間流在日期改變的地方插入一個小標題：今天、昨天、今年的「M 月 D 日」、更早的「YYYY 年 M 月 D 日」，以讀者的當地時間計算（新函式 `dayLabel()`，`shared/day-label.ts`）。日期取自列上顯示的發布時間，沒有時沿用抓取時間。
- 近期熱度是依熱度排序，不是依時間，所以不分段。標題只是 `<h2>` 文字，不影響 j/k 選取與列的順序。

### 沒做的事

- 時間流依 `timeline_at` 排序，少數文章的發布時間與排序位置不同時，同一天的標題可能出現兩次；沒有為此重新排序。

### 驗證

- 前端 `ng test` 全部通過（`dayLabel` 三項、我的閱讀一項：日期改變處才有標題）；`ng build` 通過（initial total 412.30 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段九十八：資料回填在真 PostgreSQL 上的測試（PR #160，2026-12-22）

### 為什麼

`backfill.py` 在 api 開機時執行一次性的摘要純文字化回填，原本只有 `_repair()` 的單元測試，伺服器端 cursor 的逐列走訪、分批 `execute_batch` 寫回、ledger 判斷「只跑一次」與沒有 `DATABASE_URL` 時跳過都沒有測到（覆蓋率 51%）。這段在新部署或 ledger 被清空時會對整張 `articles` 寫入，出錯就是大範圍的資料問題。

### 做了什麼

- 新增 `tests/test_backfill_postgres.py`（真 PostgreSQL）：把批次大小調到 2、放 5 筆，讓迴圈中途與結尾的寫回都跑到；驗證含標記的摘要變純文字並把原文搬進 `content`、已有正文的保留正文、純文字的不動、ledger 留一筆；之後再寫回標記內容並重跑，確認不會再改。另一項驗證沒有 `DATABASE_URL` 時只記錄警告。
- `backfill.py` 的覆蓋率從 51% 到 95%。沒有改程式碼。
- `backend/.gitignore` 加上 `.coverage`，本機量測覆蓋率的產物不會被誤提交。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16）；`scripts/check_docs.py` 通過。

## 階段九十九：來源目錄篩選的測試補齊（PR #161，2026-12-22）

### 為什麼

`GET /feeds` 的語言篩選有測試，但分類、標籤與文字搜尋三條路徑沒有（`routers/feeds.py` 覆蓋率 90%，缺的正是這三段）。文字搜尋是公開、免登入的端點，使用者字串會進 PostgREST 的 `.or_()`，只靠 `escape_postgrest_literal` 擋住逗號與括號；這正是 docs/SECURITY.md 要守的地方，應該有測試釘住。

### 做了什麼

- `tests/test_feeds.py` 新增兩項：分類走 `eq`、標籤走陣列 `contains`、帶逗號與括號的搜尋字串必須以跳脫後的 literal 進 `.or_()`，以及分頁換算成 `range(10, 19)`；超過 200 字的搜尋回 422。沒有改程式碼。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16）；`scripts/check_docs.py` 通過。

## 階段一百：人工事件 API 的錯誤對應與列表測試補齊（PR #162，2026-12-22）

### 為什麼

`routers/events.py` 把資料庫的三個 SQLSTATE 對應成 409／404／400，但只有 409 有測試；404、400、其他錯誤不得被誤報成用戶端錯誤、讀取不存在的事件與列表的 `kind`／`limit` 篩選都沒有測到（覆蓋率 83%）。錯誤回應不得帶出資料庫的原始訊息，這也只在 409 驗過。

### 做了什麼

- `tests/test_manual_events.py` 新增五項：`P0002` 回 404、`22023` 回 400，兩者都不含資料庫原文；其他 SQLSTATE 是 500 且不含原文；讀取回空時 404 並確認呼叫 `read_manual_event(p_admin=true)`；列表依 `kind` 篩選、`limit` 傳到查詢，不合法的 `kind` 與超過 100 的 `limit` 回 422。沒有改程式碼。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16）；`scripts/check_docs.py` 通過。

## 階段一〇一：CHANGELOG 歸檔階段七十一～九十（PR #163，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段。階段九十（PR #152）把例子改成「寫下階段九十一時搬七十一～八十」，但寫下階段九十一（PR #153）時沒有照做；現在進到「一〇一」段，最近兩段是九十一～一百與一〇一起，七十一～九十都該歸檔。

### 做了什麼

- 階段七十一～八十搬到 `changelog-archive/stages-71-80.md`，八十一～九十搬到 `changelog-archive/stages-81-90.md`，原文照搬；這兩段沒有相對連結，不需要調整。
- 開頭說明改為「目前為階段九十一起」，下次的例子改為寫下階段一百一十一時搬九十一～一百；歸檔索引加上兩筆。

### 沒做的事

- 沒有改寫任何舊條目的內容，也沒有改歸檔規則本身。

### 驗證

- `scripts/check_docs.py` 通過。
- 歸檔前後的條目逐字比對一致（本檔移除的行數等於兩個歸檔檔的內容行數）。

## 階段一〇二：後台來源列表與中繼資料端點的測試補齊（PR #164，2026-12-22）

### 為什麼

`routers/admin.py` 的覆蓋率只有 81%，沒被測到的正好是後台日常會用的幾條路徑：`source-health` 超過 500 筆時的分頁（PostgREST 單次回傳上限，少一頁會讓不健康的來源看起來健康）、`PATCH /feeds/{id}/source` 的「只寫送來的欄位」與找不到時的 404、封存成功、`/feeds?archived=` 的兩種篩選、`/feeds/unhealthy` 與 `/feeds/archived` 的條件與排序，以及 from-url 匯入抓取失敗與寫入失敗的錯誤回應。

### 做了什麼

- 新增 `backend/tests/test_admin_feed_lists.py`（15 項）：分頁會讀到第二頁、空頁就停；中繼資料更新只送有傳的欄位、空 body 改為讀取、0 筆或 `None` 回應都是 404；封存只改 `archived_at`；兩種 archived 篩選各自只套一個條件；不健康列表依門檻過濾、排除已封存、最差的在前並套用 limit；已封存列表依封存時間新到舊；limit 超出範圍回 422；匯入抓取失敗回固定的 400 訊息、不帶出原始例外文字，upsert 沒有回傳資料時回 500。
- mock 鏈逐一寫到每個 builder 呼叫，篩選條件被改名或拿掉時測試會失敗。

### 沒做的事

- 沒有改任何程式碼；這輪只補測試。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16，1977 項）；`routers/admin.py` 覆蓋率由 81% 升到 97%（本機 `coverage`，不進 CI）；`scripts/check_docs.py` 通過。

## 階段一〇三：顯示過通知後，我的閱讀的快捷鍵不再全部失效（PR #165，2026-12-22）

### 為什麼

我的閱讀的快捷鍵在「有對話框開著」時會停用，判斷方式是頁面上有沒有 `.cdk-overlay-pane`。但通知（toast）也是 CDK overlay：第一則通知出現時建立、之後整個工作階段都保留，所以只要顯示過一次通知（例如按 `s` 跳出「已加入稍後讀」，或標記已讀失敗），j／k／m／s／o 等快捷鍵就全部沒反應，直到重新整理頁面。閱讀頁與猜你喜歡則完全沒有這道檢查，確認對話框開著時按鍵會穿過去。

### 做了什麼

- 新增 `frontend/src/app/shared/shortcuts.ts` 的 `ignoreShortcut()`：已被處理的事件、按著修飾鍵、在輸入欄位裡打字，或有對話框開著時略過。對話框改用 CDK 的 backdrop（`.cdk-overlay-backdrop`）判斷，只有模態對話框有 backdrop，通知沒有。
- 我的閱讀、閱讀頁、猜你喜歡三頁都改用這個函式，原本各自複製的檢查拿掉。
- 閱讀頁有快捷鍵的按鈕（切換已讀、稍後讀、上一篇、下一篇）加上 `aria-keyshortcuts`，螢幕閱讀器會念出對應的按鍵。

### 沒做的事

- 沒有新增快捷鍵，也沒有改通知元件本身（保留 host 是為了讓同一則通知只念一次）。

### 驗證

- 前端 `ng test` 全部通過（749 項）：新增 `shortcuts.spec.ts`，`reading-stream.spec.ts` 以真的 CDK Overlay 建立無 backdrop 的通知 host 與有 backdrop 的對話框，確認前者不影響快捷鍵、後者會停用、關閉後恢復；舊的判斷方式在這項測試會失敗。
- `ng build` 通過（initial total 412.30 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

## 階段一〇四：閱讀頁加上 v 開原文與 f 收藏快捷鍵（PR #166，2026-12-22）

### 為什麼

我的閱讀用 v 在新分頁開原文、m／s 切換已讀與稍後讀；從列表進到閱讀頁後，m／s 還在，v 卻沒了，收藏也只能用滑鼠點。讀者常見的動作是「讀到一半想看原文或先收起來」，同一組字母在兩頁表現不同容易按錯。

### 做了什麼

- 閱讀頁新增 `v`：在新分頁開原文，只接受 http(s) 網址（`javascript:`、`data:` 等一律不開），與我的閱讀相同；不需登入。
- 閱讀頁新增 `f`：切換收藏（需登入），走原本的樂觀更新與失敗回滾。
- 收藏按鈕與頁尾的原文連結加上提示（title）與 `aria-keyshortcuts`。
- `isWebUrl()` 從 `reading-stream.ts` 搬到 `shared/html.ts`，兩頁共用。

### 沒做的事

- 我的閱讀沒有加 `f`：列表上沒有收藏按鈕，按鍵會改到看不到的狀態。
- 閱讀頁沒有另做快捷鍵說明面板，提示放在按鈕的 title。

### 驗證

- 前端 `ng test` 全部通過（751 項，新增 f 與 v 兩項，含 `javascript:` 網址不開）；`ng build` 通過（initial total 412.30 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

## 階段一〇五：API 程序 watchdog 的失敗隔離與清理頻率測試（PR #167，2026-12-22）

### 為什麼

`services/watchdog.py` 每分鐘呼叫 `watchdog_worker_operations`，每 15 分鐘清一次評審快照與 AI 收據。原本只有一項測試走過「有警示」的路徑，RPC 失敗時迴圈是否繼續、log 是否只記例外型別、兩支清理 RPC 是否互不影響、15 分鐘的節流是否生效都沒有測試；這些出錯時不會有 500，只會讓背景工作安靜地停掉或把連線字串寫進 log。

### 做了什麼

- 新增 `backend/tests/test_watchdog.py`（5 項）：第一支清理 RPC 失敗時第二支照跑；watchdog RPC 失敗時迴圈繼續且 log 只有例外型別、沒有例外訊息；沒有任何事件時不寫 log；清理在 15 分鐘內只跑一次；清理本身失敗不中斷迴圈。
- `asyncio.to_thread` 換成在事件迴圈上直接執行的版本，固定跑幾輪後才停；時鐘只替換 watchdog 模組自己的 `time`，事件迴圈本身仍用真的 `time.monotonic`。

### 沒做的事

- 沒有改 watchdog 本身的程式碼。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16，1982 項）；新測試連跑三次結果一致；`services/watchdog.py` 覆蓋率 86% → 97%（本機 `coverage`）；`scripts/check_docs.py` 通過。

## 階段一〇六：閱讀頁標出文章的來源名稱（PR #168，2026-12-22）

### 為什麼

閱讀頁的標題下只有作者、日期與閱讀時間，看不出這篇文章是哪個來源的；從我的閱讀進來時左上角只寫「返回」，連來源頁的入口都沒有。共用的文章 projection 其實已經查出 `feed_title`，只是 `Article` 回應模型沒有這個欄位，被 pydantic 丟掉了。

### 做了什麼

- `Article` 回應模型加上 `feed_title: str | None`，`GET /articles/{article_id}` 直接帶出來源名稱，不需要多一次查詢；同一列的 `feed_language`、`feed_archived_at` 仍不回傳。
- 閱讀頁的中繼資料列最前面顯示來源名稱，連到 `/feeds/:id`；名稱是第三方文字，只用插值。
- `docs/FEATURES.md` 的 API 表註明回應含 `feed_title`。

### 沒做的事

- 列表（我的閱讀、搜尋等）本來就有來源名稱，沒有動。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16），新增一項確認 `feed_title` 回傳、其他 feed 欄位不回傳、只查一次 `article_publications`。
- 前端 `ng test` 全部通過（753 項，新增兩項：名稱以文字顯示並連到來源頁、沒有名稱時不顯示）；`ng build` 通過（initial total 412.30 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

## 階段一〇七：來源評審服務的單元測試：對外內容與每次抓取前的再檢查（PR #169，2026-12-22）

### 為什麼

來源評審的 SQL 交易有許多真 PostgreSQL 測試，但 `services/source_review.py` 本身的 Python 部分只有 77% 被走過，沒被測到的正好是會造成資料外洩或越權的地方：清單與摘要是否一律拿掉 `lease_token`／`snapshot`、唯讀的封包讀取是否不帶租約、伺服器端 metadata 的格式檢查，以及每次評審抓取（含 redirect）前重新確認「設定沒改、候選仍待審、沒有人工決定、主機沒被封鎖、租約仍有效」的 `_crawl_database_allowed()`——這道檢查一條分支都沒有測試。

### 做了什麼

- 新增 `backend/tests/test_source_review_service.py`（36 項），用只實作服務實際呼叫的 builder 方法的假 client：
  - SQL 錯誤碼到 HTTP 狀態與訊息的對應、單列 list 的拆包。
  - `list_reviews` 拿掉租約、快照、政策與到期時間，同一個候選只讀一次，limit 夾在 1～100；`latest_reviews` 略過沒有歷史的候選。
  - `request_review`：retry 沒帶 review ID 回 422、留言 feed 在呼叫 RPC 前就回 409、RPC 沒回列回 409。
  - `claim_review` 帶回租約，但 `get_review_packet` 不帶；未知引擎 403；快照過期時不回內容；找不到 404、其他引擎的評審 403。
  - `submit_review`：格式錯誤的 receipt／hash／adapter 版本回 422 且不呼叫 RPC，未知 metadata 鍵被丟掉，文字經過清理，`lease_token`／`snapshot_hash` 不寫進結果。
  - `resolve_review`／`judge_review` 的非法組合在呼叫 RPC 前回 422。
  - `_crawl_database_allowed()` 的 12 種拒絕情況（停用、政策版本改變、候選消失或不再待審、人工決定、候選版本改變、候選被封鎖、主機被封鎖、任務消失、任務狀態不對、租約被換掉、租約過期）與 1 種放行。

### 沒做的事

- 沒有改服務本身的程式碼；評審抓取（`_fetch_snapshot`）的網路部分仍由既有測試覆蓋。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16）；`services/source_review.py` 覆蓋率（只跑評審相關測試）77% → 91%（本機 `coverage`）；`scripts/check_docs.py` 通過。

## 階段一〇八：唯讀 MCP 的 article 工具補上範圍與權利測試（PR #170，2026-12-22）

### 為什麼

唯讀 MCP 的五個工具裡，`article` 是唯一會回傳全文的一個：它要先確認文章屬於呼叫者自己、未靜音的訂閱，再依來源政策決定是否附上正文。既有的 `test_mcp.py` 走過協定與 `reading_stream`／`subscriptions`／`search`，但 `article` 一條分支都沒有被執行過，`digest` 也沒有。這兩個工具出錯時會直接變成跨使用者讀取或繞過正文政策。

### 做了什麼

- 新增 `backend/tests/test_mcp_tools.py`（6 項），以替身的 request context 直接呼叫工具函式：
  - `fulltext_allowed` 為真才附正文，否則 `content` 為 `None`；回應只含 excerpt allowlist 的欄位。
  - 訂閱查詢帶呼叫者自己的 `user_id`、文章的 `feed_id` 與 `muted_at is null`。
  - 沒有訂閱（含 `maybe_single()` 回 `None` 的版本）與文章不存在都回同一個「Article not found」，不透露文章是否存在；文章不存在時不查訂閱。
  - `digest` 以呼叫者的 user id 與傳入的日期、時區、limit 呼叫。

### 沒做的事

- 沒有改 MCP 程式碼。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16）；`services/mcp_server.py` 覆蓋率 80% → 97%（剩下非 HTTP scope 的兩行）；`scripts/check_docs.py` 通過。

## 階段一〇九：我的訂閱顯示每個來源與資料夾的未讀數（PR #171，2026-12-22）

### 為什麼

我的訂閱每張卡片與每個資料夾都有「閱讀」連結，但看不出哪個來源有新文章，要一個個點進去才知道。各來源的未讀數其實已經在登入時載入（導覽列的未讀徽章用的就是同一份），也會隨閱讀即時更新，只是這頁沒有用。

### 做了什麼

- 來源卡片的「閱讀」連結後面顯示該來源的未讀數，資料夾的「閱讀」連結顯示資料夾內來源的總和；沒有未讀時不顯示。
- 數字直接來自 `ReadingStreamService.feedCounts()`，不多打任何 API；在別頁標記已讀後回到這頁，數字已經是新的。
- 數字對螢幕閱讀器隱藏，改由連結的 `aria-label` 念出「閱讀，N 篇未讀」，避免念成「閱讀 12」。

### 沒做的事

- 已靜音的來源沒有「閱讀」連結，也不在未讀數裡，維持原樣。
- 沒有依未讀數排序來源卡片。

### 驗證

- 前端 `ng test` 全部通過（755 項，新增兩項：來源連結顯示未讀數且跟著後續變化更新、資料夾加總與 aria-label）；`ng build` 通過（initial total 412.30 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

## 階段一一〇：收藏清單標出每篇文章的來源（PR #172，2026-12-22）

### 為什麼

收藏與稍後讀通常來自許多不同來源，但清單每列只有標題、作者、日期與摘要，看不出是哪個來源的。每列的「移除」按鈕也都叫「移除」，螢幕閱讀器使用者分不出要移除的是哪一篇。

### 做了什麼

- `GET /me/bookmarks/page` 的每筆多一個 `feed_title`：依這一頁出現的來源 id 查一次 `feeds`（一頁最多 100 筆，所以最多 100 個 id），不改 `list_bookmark_publications_page` 的回傳型別。改 RPC 的 `RETURNS TABLE` 需要 `DROP FUNCTION` 的新 migration，正式環境已經落後 12 支，不值得為一個欄位再加一支。
- 收藏頁每列最前面顯示來源名稱並連到來源頁（第三方文字，只用插值）。
- 「移除」按鈕加上 `aria-label`「移除「文章標題」」。
- `docs/FEATURES.md` 的 API 表同步。

### 沒做的事

- 舊的 `GET /me/bookmarks`（只給還被 service worker 快取的舊前端用）沒有加來源名稱。
- 空頁不查 `feeds`。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16），新增兩項：一頁只查一次 `feeds`、id 去重、找不到的來源回 `null`；空頁不查。
- 前端 `ng test` 全部通過（新增一項：名稱以文字顯示並連到來源頁、沒有名稱時不顯示、移除按鈕帶文章標題）；`ng build` 通過（initial total 412.30 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

