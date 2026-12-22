# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段一一一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段一三一」），把最舊的那一段（屆時為一一一～一二〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段一一一：CHANGELOG 歸檔階段九十一～一百（PR #173，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「一一一」時，最近兩段是一〇一～一一〇與一一一起，九十一～一百要搬到歸檔。

### 做了什麼

- 階段九十一～一百原文搬到 `changelog-archive/stages-91-100.md`；這段沒有相對連結，不需要調整。
- 開頭說明改為「目前為階段一〇一起」，下次的例子改為寫下階段一二一時搬一〇一～一一〇；歸檔索引加上一筆。

### 沒做的事

- 沒有改寫任何舊條目的內容。

### 驗證

- `scripts/check_docs.py` 通過。
- 歸檔內容與 master 原文逐字比對一致。

## 階段一一二：列表上的切換按鈕念出文章標題，狀態交給 aria-pressed（PR #174，2026-12-22）

### 為什麼

我的閱讀與來源頁每一列都有兩個只有圖示的切換按鈕（稍後讀／收藏、已讀）。它們的 `aria-label` 只寫動作，例如每一列都叫「加入稍後讀」，螢幕閱讀器使用者用按鈕清單瀏覽時分不出是哪一篇；而且標籤會隨狀態變成「移出稍後讀」，同時又帶 `aria-pressed`，念出來變成「移出稍後讀，已按下」，狀態講了兩次、意思相反。

### 做了什麼

- 我的閱讀每列：`aria-label` 改為「稍後讀：文章標題」「已讀：文章標題」，不再隨狀態改變，狀態只由 `aria-pressed` 表達。
- 來源頁每列：同樣改為「收藏：文章標題」「已讀：文章標題」。
- 這四個按鈕加上 `title`，滑鼠停留時顯示目前會做的動作（例如「移出稍後讀」「標為已讀」）。

### 沒做的事

- 閱讀頁的收藏／稍後讀按鈕有可見文字，維持原樣。

### 驗證

- 前端 `ng test` 全部通過（756 項，原本檢查舊標籤的測試改為檢查標題、`aria-pressed` 與 `title`）；`ng build` 通過（initial total 412.30 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際螢幕閱讀器朗讀。

## 階段一一三：我的訂閱與來源目錄的卡片按鈕念出來源名稱（PR #175，2026-12-22）

### 為什麼

延續上一個階段：我的訂閱每張卡片有「閱讀」「重新命名」「靜音」「取消訂閱」與資料夾選單，來源目錄每張卡片有「訂閱」。這些控制項的名稱都一樣，螢幕閱讀器使用者用按鈕或表單清單瀏覽時，看到的是一排「取消訂閱」，分不出是哪個來源，按錯會直接退訂。

### 做了什麼

- 我的訂閱：「閱讀」「重新命名」「靜音／取消靜音」「取消訂閱」的 `aria-label` 改為動作加上卡片顯示的名稱（自訂名稱優先），例如「取消訂閱「某部落格」」；「閱讀」有未讀時再加「，N 篇未讀」。資料夾選單的隱藏標籤改為「「某部落格」的資料夾」。
- 來源目錄：「訂閱」按鈕改為「訂閱「來源標題」」。
- 可見文字不變，accessible name 以可見文字開頭（WCAG 2.5.3）。

### 沒做的事

- 猜你喜歡一次只顯示一張卡，按鈕不會混淆，沒有改。

### 驗證

- 前端 `ng test` 全部通過（758 項，新增兩項：我的訂閱卡片四個動作的名稱、來源目錄的訂閱按鈕；未讀數測試改為新名稱）；`ng build` 通過（initial total 412.30 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際螢幕閱讀器朗讀。

## 階段一一四：我的閱讀可以把某一天以前的文章一次標為已讀（PR #176，2026-12-22）

### 為什麼

我的閱讀只有兩種批次已讀：「目前頁面全部已讀」與整個範圍「全部已讀」。常見的情況是讀完最近幾天，想把更早累積的文章一次清掉、但保留今天還沒看的，現在只能一篇一篇按，或是連今天的一起清掉。後端的 `POST /me/reads/mark-all` 其實早就支援 `before`，只是前端沒有用。

### 做了什麼

- 文章時間排序下，每個日期標題（今天／昨天／日期）旁加上「這天以前已讀」：確認後把該日第一篇與更早的文章標為已讀，沿用目前的來源或資料夾篩選，包含尚未載入的部分。
- 界線用該日第一篇文章自己的 `timeline_at`（伺服器 `before` 比較的欄位），不用那天的午夜：頁面載入後才進來、還沒顯示過的較新文章不會被一起標掉。
- `ReadingStreamService.markAllReadInScope` 的範圍多一個 `before`；本地只翻轉時間在界線以前的已載入文章，計算方式與伺服器相同（`timeline_at`，舊後端沒有時退回 `published_at`／`fetched_at`）。前端 `StreamArticle` 補上後端本來就回傳的 `timeline_at`。
- 按鈕的 `aria-label` 為「把「昨天」與更早的文章標為已讀」；`docs/FEATURES.md` 同步。

### 沒做的事

- 「我的近期熱度」排序沒有日期標題，也沒有這個動作。
- 沒有加快捷鍵。

### 驗證

- 前端 `ng test` 全部通過（新增三項：服務送出 `before` 且只翻轉界線以前的列、日期標題按鈕確認後以該日第一篇的時間呼叫、取消確認時不動作）；`ng build` 通過（initial total 412.30 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作與真 Supabase 上 `before` 的比較（後端與 SQL 未改動，既有測試覆蓋）。

## 階段一一五：閱讀頁可以調整正文文字大小（PR #177，2026-12-22）

### 為什麼

閱讀頁的正文固定是 17px。在手機上讀長文或在大螢幕上離得比較遠時，只能用瀏覽器縮放整頁，連導覽列與按鈕一起變大，換頁後又要再調一次。

### 做了什麼

- 閱讀頁的工具列加上 A−／A+ 兩個按鈕（群組標籤「文字大小」），也可以用 `-`、`+`（或 `=`）切換；共四段：0.9、1（原本的大小）、1.15、1.3 倍，到頭時按鈕停用。
- 新增 `services/reader-text-size.ts`：選擇存在瀏覽器的 localStorage，回到預設大小時刪掉這筆；讀到不在四段裡的值時回到預設。存在本機而不是帳號，因為適合的大小取決於當下的螢幕。
- 只放大正文：在 `.prose` 上依倍數重新定義 `--text-sm`～`--text-xl`，所以文章裡的標題、引言與程式碼維持原本的比例，標題、中繼資料與其他頁面不受影響。
- `docs/FEATURES.md` 的閱讀頁路由說明補上這個控制，以及前幾個階段加的來源名稱與 `v`／`f`。

### 沒做的事

- 沒有行高、字型或欄寬的設定。
- 離線閱讀頁沒有這個控制。

### 驗證

- 前端 `ng test` 全部通過（新增四項：服務的上下界、記住選擇與回到預設時清除、忽略非法值；閱讀頁按鈕與 `+`／`=`／`-` 改變 `--read-scale` 且到頭停用）；`ng build` 通過（initial total 412.30 kB，元件樣式未超出預算）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器中的排版效果。

## 階段一一六：閱讀頁可以直接跳到我的閱讀的下一篇未讀（PR #178，2026-12-22）

### 為什麼

從我的閱讀進到文章後，`j` 與「下一篇」會依序走過列表裡的每一篇，包括已經讀過的；沒有開「只看未讀」時，讀完一篇想接著讀下一篇新的，常要連按好幾次 `j` 或回到列表找。

### 做了什麼

- 閱讀頁底部的上一篇／下一篇之間，在下一篇已讀時多一個「下一篇未讀」，顯示那篇的標題；下一篇本身就是未讀時不重複顯示。
- 新增 `n`：跳到列表中往下第一篇未讀（下一篇未讀時就是下一篇），後面沒有未讀時不動作；和 `j`／`k` 一樣取代瀏覽紀錄，返回仍回到我的閱讀。
- 三個按鈕同時出現時各佔三分之一寬。`docs/FEATURES.md` 同步。

### 沒做的事

- 只看已載入到我的閱讀的文章，不會為了找下一篇未讀去載入更多。

### 驗證

- 前端 `ng test` 全部通過（新增兩項：跳過已讀並顯示按鈕、下一篇未讀時 `n` 走到下一篇、後面沒有未讀時不動作）；`ng build` 通過（initial total 412.30 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

## 階段一一七：離線閱讀頁也可以調整文字大小（PR #179，2026-12-22）

### 為什麼

階段一一五讓閱讀頁可以調整正文大小，但離線閱讀頁（沒有網路時讀快取摘要的地方，常在通勤的手機上用）仍固定大小，同一個人在兩個頁面看到的字不一樣大。

### 做了什麼

- A−／A+ 抽成 `components/text-size/text-size.ts`，閱讀頁與離線閱讀頁共用，選擇也共用（同一個 localStorage 值）。離線快取裡找不到文章時不顯示。
- 依 `--read-scale` 重新定義字級 token 的規則從閱讀頁的元件樣式搬到全域的 `src/styles/_prose.scss`，任何設定了 `--read-scale` 的 `.prose` 都會跟著縮放；沒有設定時數值與原本相同。
- `docs/FEATURES.md` 的離線閱讀路由說明同步。

### 沒做的事

- 離線閱讀頁沒有快捷鍵，所以沒有加 `-`／`+`。

### 驗證

- 前端 `ng test` 全部通過（新增兩項：唯讀快取也能調整並套用到文章、找不到文章時不顯示控制；閱讀頁原本的測試不變仍通過）；`ng build` 通過（initial total 412.54 kB，多出的是全域 prose 規則）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器排版。

## 階段一一八：閱讀頁的快捷鍵說明（PR #180，2026-12-22）

### 為什麼

閱讀頁的快捷鍵已經有九個（j／k／n／v／m／s／f／+／-），但只有上一篇／下一篇按鈕上看得到 `k`／`j`，其餘只藏在按鈕的 title 裡。我的閱讀有 `?` 叫出說明，閱讀頁按 `?` 卻沒有反應。

### 做了什麼

- 閱讀頁按 `?` 或頁尾的「快捷鍵」按鈕，在頁尾下方展開快捷鍵列表，`Esc` 或再按一次收起；按鈕帶 `aria-expanded`／`aria-controls`。
- 列表與按鍵處理共用同一份定義；未登入時不列只有登入才有作用的 m／s／f。
- `docs/FEATURES.md` 的閱讀頁說明同步。

### 沒做的事

- 沒有做全站共用的快捷鍵面板；我的閱讀與閱讀頁各自列自己的鍵。

### 驗證

- 前端 `ng test` 全部通過（新增一項：`?` 開啟、未登入不列 m、`Esc` 關閉、頁尾按鈕開啟與 `aria-expanded`）；`ng build` 通過（initial total 412.54 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

## 階段一一九：OPML 匯入加上頻率上限（PR #181，2026-12-22）

### 為什麼

一個 OPML 檔案最多會讓伺服器抓 200 個使用者指定的網址，但 `POST /me/import/opml` 是少數會外連卻沒有 `rate_limit()` 的端點。已登入帳號重複上傳同一個檔案，就能把伺服器變成對第三方網站的放大器，倍數比 `/discover` 大得多（見 `docs/SECURITY.md` #38）。

### 做了什麼

- `routers/opml.py` 加上獨立配額：每個 client IP 每 10 分鐘 5 個檔案（`OPML_IMPORTS_PER_WINDOW`／`OPML_IMPORT_WINDOW_SECONDS`），超過回 `429` 並帶 `Retry-After`，在讀檔與資料庫工作之前就擋下。
- 我的訂閱遇到 429 時顯示「OPML 匯入太頻繁，請 N 秒後再試」，取代後端的英文訊息。
- `docs/SECURITY.md` 新增 #38 並更新防線總覽；`docs/FEATURES.md` 的 API 表與限制表同步。

### 沒做的事

- 沒有改單檔 200 個 outline 的上限，也沒有把匯入改成背景工作。
- rate limit 仍是單一 process、以 client IP 計算，與其他端點相同。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16），新增一項：第 6 次上傳回 429、帶 `Retry-After`、沒有碰資料庫。
- 前端 `ng test` 全部通過（新增一項：429 時的提示與 importing 狀態解除）；`ng build` 通過；`scripts/check_docs.py` 通過。

## 階段一二〇：後台評審清單改成一次讀取所有候選（PR #182，2026-12-22）

### 為什麼

後台的來源評審清單（`GET /admin/source-reviews`，一頁最多 100 筆）為了在每筆摘要上標出人工決定，對頁面上每個不同的候選各查一次 `discovery_candidates`。一頁 100 筆、各屬不同候選時就是 101 次往返 Supabase，清單越長越慢；而摘要其實只需要 `manual_override` 這一個欄位。

### 做了什麼

- `services/source_review.py::list_reviews` 改成把這一頁的候選 id 去重後，以一次 `in_` 查詢只取 `id,manual_override`；空頁不查。候選已被刪除的評審仍照常列出，`manual_override` 為 `null`，和原本相同。
- `tests/test_source_review_service.py` 改為斷言只有一次候選查詢且 id 已去重排序，並新增空頁不查、候選消失時仍回評審兩項。

### 沒做的事

- 其他單筆操作（請求、領取、送出、判定）仍逐筆讀候選，因為它們本來就只處理一筆。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16）；`scripts/check_docs.py` 通過。
- 未驗證：正式 Supabase 上的實際延遲。

## 階段一二一：CHANGELOG 歸檔階段一〇一～一一〇（PR #183，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「一二一」時，最近兩段是一一一～一二〇與一二一起，一〇一～一一〇要搬到歸檔。

### 做了什麼

- 階段一〇一～一一〇原文搬到 `changelog-archive/stages-101-110.md`；這段沒有相對連結，不需要調整。
- 開頭說明改為「目前為階段一一一起」，下次的例子改為寫下階段一三一時搬一一一～一二〇；歸檔索引加上一筆。

### 沒做的事

- 沒有改寫任何舊條目的內容。

### 驗證

- `scripts/check_docs.py` 通過。
- 歸檔內容與 master 原文逐字比對一致。

## 階段一二二：每日閱讀標出每篇文章的時間（PR #184，2026-12-22）

### 為什麼

每日閱讀列出某一天的文章，但每列只有標題、來源與摘要，看不出一篇是早上還是晚上進來的。後端的日報每筆其實帶著 `timeline_at`（日報就是用它切出那一天），前端的型別沒有宣告，也沒有顯示。

### 做了什麼

- 每列前面顯示 `HH:mm`，以日報所選的 IANA 時區計算（用 `Intl.DateTimeFormat` 的 `timeZone`），所以和那一天的切法一致，不會因為瀏覽器所在時區不同而錯一天。沒有 `timeline_at` 時退回 `published_at`，兩者都沒有就不顯示；瀏覽器不認得那個時區時也不顯示。
- 用 `<time datetime>` 標記原始時間；`DigestItem` 補上 `timeline_at`／`published_at`；`docs/FEATURES.md` 同步。

### 沒做的事

- 沒有加已讀狀態或依來源分組。

### 驗證

- 前端 `ng test` 全部通過（新增一項：Asia/Taipei 時區下 `01:05Z` 顯示 `09:05`、退回 `published_at`、`datetime` 屬性；原本的測試確認沒有時間時不顯示）；`ng build` 通過（initial total 412.54 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

## 階段一二三：站內換頁後鍵盤焦點移到主要內容（PR #185，2026-12-22）

### 為什麼

Angular 換頁不會重新載入頁面，鍵盤焦點留在剛按下的連結上；那個連結通常隨著舊頁面一起消失，焦點掉回文件開頭，螢幕閱讀器也沒有任何提示，鍵盤使用者要從頁首重新 Tab 過導覽列才回到內容。

### 做了什麼

- 一般頁面的外框（`public-layout`）在每次換頁後把焦點移到 `<main>`（原本就為「跳到主要內容」設好 `tabindex=-1`），下一次 Tab 與閱讀游標從新頁面的內容開始。
- 第一個頁面不動焦點，交給瀏覽器；只有查詢參數改變時（我的閱讀的篩選、搜尋字詞都寫在網址裡）也不動，焦點留在剛操作的控制項上。用 `preventScroll`，不影響返回時路由還原的捲動位置。
- `<main>` 被程式設定焦點時不畫焦點框。

### 沒做的事

- 沒有用 live region 朗讀新頁面的標題：文章頁的標題要等內容載入後才設定，換頁當下讀到的會是舊標題。
- 後台外框沒有改。

### 驗證

- 前端 `ng test` 全部通過（新增一項：第一頁與只改查詢參數時焦點不動，換到另一個路徑時焦點在 `<main>`）；`ng build` 通過（initial total 412.54 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際螢幕閱讀器與各瀏覽器的焦點框表現。

## 階段一二四：frontend 容器拒絕公開 service_role／secret key（PR #186，2026-12-22）

### 為什麼

`frontend` 容器把 `SUPABASE_ANON_KEY` 原樣寫進每位訪客都能下載的 `env.js`。`.env` 裡 backend 用的 `SUPABASE_KEY`（service_role）就在旁邊，兩者一填錯，可以繞過 RLS 的金鑰就公開在網路上，而網站照常運作，完全沒有提示（見 `docs/SECURITY.md` #39）。TODO 的「檢查 public client 僅使用 publishable key」也還沒有任何自動檢查。

### 做了什麼

- `frontend/docker-entrypoint.d/15-render-driftread-env.sh` 產生 `env.js` 前檢查 key：`sb_secret_` 開頭，或舊式 JWT payload 的 `role` 是 `service_role`，就印出原因（不印 key）並結束，nginx 不啟動、不產生 `env.js`。輸出與範本路徑可用 `DRIFTREAD_ENV_OUT`／`DRIFTREAD_ENV_TEMPLATE` 覆寫，只為了測試；容器內預設不變。
- `scripts/gen_env.py` 對同樣的情況與「和 `SUPABASE_KEY` 相同」提出警告。
- 新增 `backend/tests/test_frontend_env_guard.py`，實際執行這支 sh：兩種伺服器 key 都拒絕、錯誤輸出不含 key、不產生檔案；anon JWT、publishable key、無法解析的值與空值照常輸出。
- `docs/SECURITY.md` #39 與防線總覽、`docs/RUNBOOK.md` 部署說明、`TODO.md` 對應項目（部分完成）同步。

### 沒做的事

- 瀏覽器擴充的 key 由使用者自己填，不經過這個容器，沒有檢查；TODO 項目維持未完成。
- JWT 只解 payload、不驗簽，目的只是認出填錯的 key。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16）。本機沒有 `envsubst`，四個「照常輸出」的案例在沙箱裡被 skip；另用一個暫時的 `envsubst` 替身跑過六個案例全部通過，CI 的 runner 有真的 `envsubst`。
- `scripts/check_docs.py` 通過。
- 未驗證：實際 build 的 nginx 映像（busybox `sh`／`base64`）中執行；腳本只用 POSIX sh 與 `cut`／`tr`／`sed`／`base64 -d`。

## 階段一二五：瀏覽器擴充拒絕把伺服器金鑰當成帳號 token（PR #187，2026-12-22）

### 為什麼

階段一二四讓 frontend 容器不會公開填錯的 service_role key，但 TODO 的「任何 frontend／extension 都不得含 service_role 或 secret key」還剩擴充端。擴充的設定頁要貼「登入帳號的 Access Token」，旁邊說明寫著不要填 service_role key；真的貼錯時，擴充會把它存進瀏覽器的 session storage，並送到使用者填的 API 網址——網址填錯就等於把金鑰交給別人。

### 做了什麼

- `extension/offline.js` 新增純函式 `serverKeyKind()`：`sb_secret_` 開頭回 `secret`，舊式 JWT payload 的 `role` 是 `service_role` 回 `service_role`，其他（含解析不了的值）回 `null`；只解 payload、不驗簽。
- `extension/options.js` 按「連線」時先檢查，是伺服器金鑰就清空欄位、顯示提示，不要求網域權限、不儲存、不送出任何請求。
- `TODO.md` 對應項目打勾；`docs/SECURITY.md` #39 補上擴充端；`extension/README.md` 說明同步。

### 沒做的事

- 一般使用者的帳號 token 本身仍由使用者貼上，PKCE 登入（TODO 另一項）沒有做。

### 驗證

- `node --test extension/tests/*.test.js` 全部通過（50 項，新增兩項：`serverKeyKind` 的各種輸入；設定頁對兩種伺服器金鑰都拒絕、沒有任何請求、session 沒有寫入）；`scripts/check_docs.py` 通過。
- 未驗證：實際在瀏覽器載入擴充。

## 階段一二六：frontend README 補上文字大小與快捷鍵的規則（PR #188，2026-12-22）

### 為什麼

這一輪加的兩個共用機制只寫在程式碼註解與 CHANGELOG 裡：`.prose` 依 `--read-scale` 重新定義字級 token（改 token 時要一起改），以及頁面快捷鍵必須先過 `ignoreShortcut()`、而且不能用 `.cdk-overlay-pane` 判斷對話框（階段一〇三修掉的 bug 就是這樣來的）。`frontend/README.md` 是前端現況文件，下一個加快捷鍵或改字級的人應該在那裡就看到。

### 做了什麼

- 「三條規則」第 3 條補上 `.prose` 的 `--read-scale` 與文字大小控制的位置。
- 新增「鍵盤快捷鍵」一節：掛法、`ignoreShortcut()` 的檢查項目、用 backdrop 而非 pane 判斷對話框的原因、`aria-keyshortcuts` 與說明面板共用清單。

### 沒做的事

- 沒有改程式碼。

### 驗證

- `scripts/check_docs.py` 通過。

## 階段一二七：擴充 popup 的「加入 Driftread」失敗後可以重試，並念出來源名稱（PR #189，2026-12-22）

### 為什麼

擴充 popup 會列出目前頁面偵測到的 feed，每個都有「加入 Driftread」。按下後若失敗（網路中斷、token 過期），按鈕會停在「失敗」並保持停用，只能關掉 popup 再開一次才能重試。頁面上有多個 feed 時，每個按鈕都叫「加入 Driftread」，螢幕閱讀器分不出是哪一個。列表原本用 `innerHTML` 組範本再填文字，雖然標題與網址最後都是 `textContent`，但這段結構不必經過 HTML 解析。

### 做了什麼

- 失敗時按鈕改為「失敗，重試」並重新啟用，`title` 顯示錯誤訊息；成功時維持「已加入 ✓」與停用。
- 每個按鈕的 `aria-label` 為「把「feed 標題」加入 Driftread」（沒有標題時用「(無標題)」）。
- 列表改用 `createElement` 建立，頁面提供的標題與網址只以文字放入。
- 新增 `extension/tests/popup-feeds.test.js`。

### 沒做的事

- 沒有改匯入本身的 API 呼叫或錯誤訊息內容。

### 驗證

- `node --test extension/tests/*.test.js` 全部通過（52 項，新增兩項：惡意標題只以文字呈現且按鈕帶名稱、失敗後可重試且第二次成功後停用）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器載入擴充。

## 階段一二八：擴充偵測 feed 時不再因一個壞連結整頁失效，重複開啟也不累積監聽（PR #190，2026-12-22）

### 為什麼

擴充的 `content.js` 掃描目前頁面的 `<link rel="alternate">`。只要其中一個 `href` 解析不成網址（例如 `http://[bad`），`new URL()` 丟出例外，整次偵測失敗，popup 會說「此頁面沒有偵測到 feed」，連正常的那幾個也看不到。同一個 feed 宣告兩次時會列兩次；非 http(s) 的 `href` 也會被列出來。另外 popup 每次打開都把 `content.js` 重新注入目前分頁，每次都再加一個訊息監聽，同一頁開幾次 popup 就有幾個監聽。

### 做了什麼

- 每個連結各自解析，失敗的略過；只列 http(s)；同一個絕對網址只列一次（保留第一個的標題）。
- 以 `globalThis` 上的旗標確保同一頁只註冊一個訊息監聽。
- 新增 `extension/tests/content-detect.test.js`。

### 沒做的事

- 沒有改偵測的類型條件（rss／atom／xml）。

### 驗證

- `node --test extension/tests/*.test.js` 全部通過（54 項，新增兩項：壞連結、重複、`javascript:` 與非 feed 類型的處理；同一頁執行兩次只有一個監聽）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器載入擴充。

## 階段一二九：任何頁面按 / 開啟搜尋（PR #191，2026-12-22）

### 為什麼

搜尋是找舊文章最快的方法，但要先移動到導覽列點「搜尋」，再點一次搜尋框。多數閱讀網站用 `/` 直接跳到搜尋，這裡的快捷鍵說明也沒有任何全站可用的鍵。

### 做了什麼

- 一般頁面的外框（`public-layout`）監聽 `/`：在搜尋頁就聚焦並選取搜尋框；在其他頁面開啟 `/search` 並帶導覽狀態，搜尋頁在畫面渲染後把游標放進搜尋框（在外框把焦點移到 `<main>` 之後，兩者不衝突）。同樣先過 `ignoreShortcut()`，在輸入欄位裡打 `/` 不受影響。
- 我的閱讀與閱讀頁的快捷鍵說明加上 `/ 搜尋`；`docs/FEATURES.md` 同步（順帶補上我的閱讀原本漏列的 `s`）。
- 讀目前導覽狀態改用 Angular 20.2 起的 `router.currentNavigation()` signal，不用已棄用的 `getCurrentNavigation()`。

### 沒做的事

- 後台沒有這個快捷鍵。

### 驗證

- 前端 `ng test` 全部通過（776 項，新增三項：其他頁按 `/` 帶狀態開啟搜尋、在搜尋頁直接聚焦且在輸入框內不攔截、搜尋頁只在帶狀態時聚焦）；`ng build` 通過（initial total 412.54 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

