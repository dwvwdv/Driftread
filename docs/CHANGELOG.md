# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段三一一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段三三一」），把最舊的那一段（屆時為三一一～三二〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

- [階段三〇一～三一〇（後台側邊欄分組與儲存頁、設定拆頁、待審核數徽章、依帳號的兩步驟驗證、從前台進後台、管理員頁、候選分頁總數、來源設定表單、升級步驟、排隊中的候選可手動審核，2026-12-23）](changelog-archive/stages-301-310.md)
- [階段二九一～三〇〇（待審核上限、探測同 feed 去重、候選最近標題、Go 格式錯誤字串、起始網站未入佇列提示、語言誤標修正、語言名稱、繁簡不分搜尋與標題標示、執行設定搬到後台，2026-12-23）](changelog-archive/stages-291-300.md)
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

## 階段三一一：候選審核提醒哪些評審一直沒有外部 Agent 領取（PR #373，2026-12-23）

### 為什麼

正式環境的 44 筆候選卡在外部 Agent 的「等待評審領取」好幾個小時，頁面上只看得到每張卡片的狀態，看不出是整體沒有 Agent 接上。#372 讓這些候選可以手動審核，但管理者要先知道原因，才會想到手動處理或改用 Jev。

### 改了什麼

- 候選審核頁在狀態訊息下方提示：這一頁有幾筆外部 Agent 評審處在「等待領取」超過一小時，並說明沒有透過管理 MCP 接上 Agent 時不會有人領，可以手動審核或到「AI 來源評審」改用 Jev。只用已讀到的評審資料計算，不新增 API。
- CHANGELOG 歸檔階段二九一～三〇〇。

### 沒做什麼

- 沒有判斷是否真的有 MCP 連線在用（那要另外讀授權清單）；一小時內沒被領走就提示。

### 驗證

- 前端 `ng test` 1030 passed、`ng build` 通過
- `scripts/check_docs.py` 通過

## 階段三一二：瀏覽器擴充說明開了兩步驟驗證的帳號要在驗證後複製 token（PR #374，2026-12-23）

### 為什麼

#366 之後，開了兩步驟驗證的帳號只用密碼取得的 token（`aal1`）會被 API 拒絕。擴充把所有 401／403 都說成「登入已失效，請重新連線」，使用者重新貼同一種 token 只會一直失敗，看不出要先在網站輸入驗證碼。

### 改了什麼

- `offline-client.js` 在 401／403 時先讀 API 的 `detail`；是兩步驟驗證的那句時，說明「請在 Driftread 輸入驗證碼後，再複製一次 Access Token 連線」。其他情況照舊。仍然只清除失敗的那個帳號。
- `extension/README.md` 的連線步驟補上這一點。

### 沒做什麼

- 擴充沒有自己的登入流程，token 仍由使用者從網站複製。

### 驗證

- `node --test extension/tests/*.test.js` 63 passed（新增兩步驟驗證、一般過期與沒有內容的 401／403 測試）
- `scripts/check_docs.py` 通過

## 階段三一三：後台概覽在目錄還空時提供「匯入起始來源」（PR #375，2026-12-23）

### 為什麼

正式環境重新開站後只有 1 個來源，RUNBOOK 第 5 步要管理者進 Server 用 `curl` 帶 `ADMIN_API_KEY` 匯入倉庫裡的中文種子。這和「設定能在後台直接調整、不用進 Server」的方向相反，也是目錄與猜你喜歡一直很空的原因之一。

### 改了什麼

- 新端點 `GET／POST /api/admin/discovery/starter-seeds`：GET 回傳內建種子的數量與目前使用中的來源數；POST 讀 image 內的 `backend/seeds/chinese_feeds.json` 與 `chinese_targets.json`，沿用既有的匯入與種子邏輯（依 URL upsert、網站仍走 SSRF 守門與 denylist）。請求內容不影響匯入什麼。
- 後台概覽在使用中的來源少於 10 個時顯示「目錄還很空」卡片，按「匯入起始來源」後先確認，再顯示結果並重新整理概覽。
- RUNBOOK、CRAWLER_OPERATIONS、FEATURES 補上這個入口。

### 沒做什麼

- 種子清單沒有擴充，內容仍是原本的 5 個來源與 4 個網站。
- 不會自動匯入，仍由管理者決定要不要按。

### 驗證

- `pytest tests/test_admin_discovery.py` 77 passed（新增狀態與「只用內建檔案」的測試，並納入 API key 檢查的參數化）
- `ng test` 1032 passed、`ng build` 無 warning
- `scripts/check_docs.py` 通過

## 階段三一四：待辦與來源評審文件改指向新的後台兩步驟驗證（PR #376，2026-12-23）

### 為什麼

#367 起後台改用帳號自己的驗證器代碼，但 `TODO.md` 的部署驗收項目還要求確認 Telegram 收件，`SOURCE_REVIEW.md` 也連到已標為舊做法的 RUNBOOK 段落，照著做會驗收一個已經移除的流程。

### 改了什麼

- `TODO.md`：註明 Telegram OTP 已由 #366／#367 取代；部署驗收項目改成驗證器代碼、前台入口與管理員名單，連到 RUNBOOK 新段落。
- `SOURCE_REVIEW.md` 的部署手冊連結改指向新段落。

### 沒做什麼

- RUNBOOK 的舊 Telegram 段落保留（已標註舊做法，給還在舊版的部署對照）；`manage_login_state` 表也還留著。

### 驗證

- `scripts/check_docs.py` 通過

## 階段三一五：手機上信息源頁的訂閱與回饋按鈕改成靠左排列（PR #377，2026-12-23）

### 為什麼

在正式站用 500px 寬看信息源頁時，按鈕區換到標題下方後仍沿用桌面的靠右排列：「訂閱」與「在這個來源裡搜尋」寬度不同，各自浮在不一樣的位置，回饋框也只有內容寬，看起來像版面壞掉。

### 改了什麼

- `feed-detail.scss`：640px 以下按鈕區佔滿整列、橫向靠左換行，回饋框佔滿一列。桌面版不變。

### 沒做什麼

- 沒有本機截圖驗證新樣式（沙箱裡沒有可連的後端資料）；問題是在正式站的舊版截圖確認的，部署後要再看一次。

### 驗證

- `ng build` 通過、無 warning
- `scripts/check_docs.py` 通過

## 階段三一六：觸控裝置上隱藏鍵盤快捷鍵按鈕與提示（PR #378，2026-12-23）

### 為什麼

在正式站用手機寬度檢查時，「猜你喜歡」卡片下方列著「快捷鍵：l 喜歡、d 不喜歡…」，信息源頁與閱讀頁也有「快捷鍵」按鈕。沒有鍵盤的手機按不到這些鍵，只是佔掉畫面，還讓人以為是沒用的功能。

### 改了什麼

- 新增全域 class `.ob-keyboard-only`，在 `(hover: none) and (pointer: coarse)`（沒有滑鼠或觸控板的觸控裝置）隱藏。
- 套在 8 個頁面的「快捷鍵」按鈕（我的閱讀、搜尋、每日摘要、收藏、離線閱讀、信息源、閱讀頁）與「猜你喜歡」提示裡的快捷鍵那一句；「不喜歡會降低同類來源的推薦…」的說明照常顯示。

### 沒做什麼

- 快捷鍵本身沒有停用：接上實體鍵盤、媒體查詢不再判定為純觸控時按鈕會回來。
- 沒有在真手機上截圖驗證（沙箱無法開本機頁面）；jsdom 不評估媒體查詢，所以也沒有單元測試。

### 驗證

- `ng test` 1032 passed、`ng build` 無 warning
- `scripts/check_docs.py` 通過

## 階段三一七：分頁標籤列旁邊不再出現垂直捲軸（PR #379，2026-12-23）

### 為什麼

正式站搜尋頁的「文章／來源」分頁列右側多了一條小的垂直捲軸。`ob-tabs` 的標籤用負 margin 壓在列的底線上，往下溢出 1px；`overflow-x: auto` 會讓 `overflow-y` 也變成 `auto`，瀏覽器就畫出垂直捲軸。所有用 `ob-tabs` 的頁面（搜尋、收藏、後台候選等）都一樣。

### 改了什麼

- `ui/tabs/tabs.ts`：底線改用 inset `box-shadow`，標籤不再用負 margin，並明確設 `overflow-y: hidden`。選中標籤的強調線照樣蓋在底線上，標籤多時仍可橫向捲動。

### 沒做什麼

- 沒有本機截圖驗證（沙箱沒有瀏覽器可開本機頁面）；問題是在正式站 500px 截圖確認的，部署後再看一次。

### 驗證

- `ng test` 1032 passed、`ng build` 無 warning
- `scripts/check_docs.py` 通過

## 階段三一八：瀏覽器擴充改用帳號登入並自動續期（PR #380，2026-12-23）

### 為什麼

擴充只能貼網站的 Supabase Access Token：要從開發者工具複製，約一小時就過期，開了兩步驟驗證的帳號還得先在網站輸入驗證碼。實際上等於每小時要重新連線一次，離線閱讀與一鍵加入 feed 很難日常使用。

### 改了什麼

- 設定頁新增 Email、密碼與驗證碼欄位；Access Token 收進「改貼 Access Token」作為後備。
- `offline-client.js`：從 API 同源的 `env.js` 讀 Supabase 位址與 anon key（拒絕伺服器金鑰與非 HTTPS），用密碼登入建立擴充自己的 session；帳號有已驗證的 TOTP 時做 challenge／verify。access token 到期前一分鐘或遇到 401 時用 refresh token 續期一次並重試；續期失敗視同登入失效。同一輪同步的請求改讀最新 token，避免重送已輪替的 refresh token。
- `storage-coordinator.js` 新增 `refresh` 動作，只更新同一個 connectionId 的 token。
- 中斷連線、改連其他帳號或候選登入沒被採用時，呼叫 Supabase `/logout?scope=local` 結束擴充自己的 session（預設的 global 會連網站一起登出）；改用 token 連線時會清掉舊的 refresh token。
- popup 改在 `connectionId` 變更時重繪，續期換 token 不會讓清單閃一下。
- manifest 版本 0.3.0；README、SECURITY #45、CONSUMPTION_SURFACES、TODO 同步。

### 沒做什麼

- 沒有 OAuth／PKCE：Driftread 目前只有密碼登入。
- 擴充 session 只在瀏覽器關閉時從本機消失；伺服器端的 refresh token 要等登出或到期。
- 沒在真 Chrome 與真 Supabase 驗證登入流程（沙箱跑不了瀏覽器擴充）；Supabase Auth 的 REST 呼叫依官方 API 形狀寫，部署後要實際登入一次。

### 驗證

- `node --test extension/tests/*.test.js` 72 passed（新增 `sign-in.test.js` 6 個、`options-feedback.test.js` 3 個）
- `scripts/check_docs.py` 通過

## 階段三一九：升級步驟補上起始來源按鈕與擴充登入的驗收（PR #381，2026-12-23）

### 為什麼

RUNBOOK「從 2026-12-23 上午的版本升級」寫在 #375、#380 之前，部署後的驗收沒有提到後台的「匯入起始來源」與擴充的新登入方式，後者還沒在真 Chrome 驗證過，最需要部署後實際試一次。

### 改了什麼

- RUNBOOK 該段「部署後」加上兩步：目錄很空時按「匯入起始來源」、重新載入擴充並用 Email 登入一次。

### 沒做什麼

- 部署本身仍由使用者決定，這裡只更新文件。

### 驗證

- `scripts/check_docs.py` 通過

## 階段三二〇：個人 RSS 可以產生私人網址，放進一般 RSS 閱讀器訂閱（PR #382，2026-12-23）

### 為什麼

`/me/rss` 需要 Authorization header，Feedly、Inoreader 等閱讀器帶不了，只能在每日閱讀頁下載一次性的檔案（`CONSUMPTION_SURFACES.md` 記為「未實作可放進一般 RSS reader 的永久 token URL」）。私人網址是 RSS 服務常見的做法。

### 改了什麼

- migration `20261223150000_personal_rss_links.sql`：`user_rss_links`（每個帳號一列，只存 token 的 SHA-256），RLS 開啟、沒有 policy，只給 service_role。
- `routers/consumption.py`：`GET／POST／DELETE /api/me/rss/link`（狀態、產生或換掉、停用）與公開的 `GET /api/rss/personal/{token}`（先檢查格式、查無一律 404、每 IP 每分鐘 30 次、`last_used_at` 最多每小時寫一次）。
- 前端 `personal-rss-link` 元件放在每日閱讀頁下方：產生後顯示一次網址與「複製」，重新產生先確認舊網址會失效，可停用；切換帳號會清掉畫面上的網址。
- SECURITY #46、FEATURES、CONSUMPTION_SURFACES、RUNBOOK（升級段落改成五支 migration）。

### 沒做什麼

- 網址不會因為開啟兩步驟驗證或改密碼自動失效，要手動重新產生；被停權的帳號在這條路徑不會被擋（寫在 SECURITY #46 的限制）。
- 沒有每個來源或資料夾的私人網址，只有一份個人總 RSS。

### 驗證

- backend `pytest`（含真 PostgreSQL）2233 passed（新增 5 個測試函式）
- `ng test` 1036 passed（新增 `personal-rss-link.spec.ts` 4 個）、`ng build` 無 warning
- `scripts/check_docs.py` 通過
- 未在正式環境驗證（新 migration 隨下次部署套用）

## 階段三二一：Angular 升到 21.2.28，修掉 sanitizer 繞過等安全公告（PR #383，2026-12-23）

### 為什麼

`npm audit --omit=dev` 回報 Angular 21.2.12 有多個高風險公告，其中兩個是 sanitizer 繞過的 XSS（雙向屬性綁定、template／attribute namespace），另有 Service Worker 跨來源轉址時洩漏敏感 header、`formatDate` 的記憶體耗盡。文章內容是第三方 HTML、靠 Angular sanitizer 處理，前兩個和本專案直接相關。

### 改了什麼

- `@angular/*` 升到 21.2.28、`@angular/cli`／`@angular/build` 21.2.34、`@angular/cdk` 21.2.14，都是同一個 minor 內的修補版。
- `package-lock.json` 只重新解析這些套件與它們的相依。
- 跨入新的十位段，階段三〇一～三一〇搬到 `changelog-archive/stages-301-310.md`。

### 沒做什麼

- 沒升到 Angular 22（主版本升級，另開）。
- `parse5` 8.0.1 的 DoS 公告還在：它只被 `@angular/build`、`@angular/cdk` 的 schematics 與測試用的 `jsdom` 在建置／測試時使用，不會進瀏覽器 bundle；`npm audit fix` 目前在這個 lock 上失敗，等上游相依更新。

### 驗證

- `npm ci` 從新的 lock 安裝成功
- `ng test` 1036 passed、`ng build` 無 warning（initial 418.95 → 423.26 kB）
- `npm audit --omit=dev` 從 9 個（6 高）降到 1 個（`parse5`，建置期）
- `scripts/check_docs.py` 通過

## 階段三二二：候選審核的收錄分類欄位提示目錄已有的分類（PR #384，2026-12-23）

### 為什麼

手動收錄時分類是自由輸入，「技術」「科技」「Technology」很容易各打一種，目錄的分類篩選就會出現同一個主題的好幾個選項。TODO 的「受控 vocabulary」還沒做，先讓輸入時看得到現有的分類。

### 改了什麼

- `AdminService.catalogCategories()` 讀公開的 `GET /feeds/categories`，失敗時回空陣列、不跳錯誤。
- 候選審核「手動審核設定」的收錄分類欄位接上 `<datalist>`，輸入時列出目錄已有的分類；仍可輸入新的分類。

### 沒做什麼

- 沒有同義詞合併或強制只能選既有分類（受控 vocabulary 仍在 TODO）。

### 驗證

- `ng test` 1037 passed（新增分類提示測試）、`ng build` 無 warning
- `scripts/check_docs.py` 通過

## 階段三二三：首頁加上連結預覽用的 Open Graph 標籤（PR #385，2026-12-23）

### 為什麼

把網站連結貼到聊天軟體或社群時，預覽讀的是 Open Graph 標籤，而且不會執行 Angular。`index.html` 只有 `<title>` 與 `description`，有些平台的預覽就只剩網址。

### 改了什麼

- `frontend/src/index.html` 加上 `og:type`、`og:site_name`、`og:title`、`og:description`、`og:locale` 與 `twitter:card`，內容描述整個網站。

### 沒做什麼

- 沒有 `og:image`：規格要絕對網址，主機名稱依部署而定，image 不在建置時知道。
- 單篇文章或來源的預覽仍是網站層級的文字（SPA 沒有伺服器端渲染）。

### 驗證

- `ng build` 無 warning
- `scripts/check_docs.py` 通過

## 階段三二四：加上 robots.txt，個人頁、後台與 API 不給搜尋引擎爬（PR #386，2026-12-23）

### 為什麼

nginx 對不存在的檔案回 `index.html`，所以 `/robots.txt` 一直回 200 的 HTML，爬蟲讀不到任何規則，`/manage`、`/me/*`、`/api/*` 都可能被嘗試索引；#382 的私人 RSS 網址也在 `/api/` 下。

### 改了什麼

- `frontend/public/robots.txt`：允許公開頁面，排除 `/api/`、`/manage`、`/me/`、`/login`。

### 沒做什麼

- 沒有 sitemap。robots.txt 只是請求，不是存取控制；私人網址另有 `X-Robots-Tag: noindex`，個人頁本來就要登入。

### 驗證

- `ng build` 後 `robots.txt` 在輸出目錄
- `scripts/check_docs.py` 通過

## 階段三二五：帳號安全頁提醒私人 RSS 網址不會因開啟兩步驟驗證而失效（PR #387，2026-12-23）

### 為什麼

#382 的個人 RSS 私人網址不需要登入（SECURITY #46 的限制），開啟兩步驟驗證或改密碼都不會讓它失效。使用者通常是覺得帳號可能外洩才去開驗證，這時最該知道舊網址還能用。

### 改了什麼

- 帳號安全頁在兩步驟驗證已開啟時加一行說明，連到每日閱讀頁重新產生網址。

### 沒做什麼

- 不自動讓網址失效：已經在閱讀器訂閱的人會突然收不到，交給使用者決定。

### 驗證

- `ng test` 1037 passed（帳號安全測試確認連結指向每日閱讀）、`ng build` 無 warning
- `scripts/check_docs.py` 通過

## 階段三二六：記下正式專案 security advisors 的結果（PR #388，2026-12-23）

### 為什麼

TODO 的「遷移完成後執行 Supabase database advisors」一直標著「需要連到真的 Supabase 專案才能執行」。這次用唯讀方式對正式專案跑了 security advisors，把結論記下來，下一個人不用重跑一次才知道哪些是刻意的。

### 改了什麼

- `TODO.md` 該項補上結果：`driftread` 的發現都符合設計（系統表只給 service_role、公開目錄、RLS owner-only）；專案層級的「洩漏密碼保護未開」與「Postgres 有安全修補」需要擁有者在 Dashboard 決定。

### 沒做什麼

- 沒有改任何 Supabase 設定或升級資料庫：專案也給其他 app 使用，且屬於正式環境操作。
- 新舊 backend 部署順序測試仍未做，項目維持未勾。

### 驗證

- `scripts/check_docs.py` 通過

## 階段三二七：部署後煙霧測試多檢查 robots.txt（PR #389，2026-12-23）

### 為什麼

#386 加的 `robots.txt` 只有在新的前端映像才會有；舊映像下 nginx 會用 `index.html` 回 200，看狀態碼分不出來。部署後跑 `scripts/smoke_check.py` 就能確認前端映像真的換了。

### 改了什麼

- `smoke_check.py` 新增「robots.txt」檢查：要 200、內容是規則（含 `Disallow: /api/`），回成網站首頁時說明可能是舊的前端映像。

### 沒做什麼

- 沒有替 #382 的私人 RSS 路由加檢查：新舊 API 對不存在的 token 都回 404，分不出來。

### 驗證

- `pytest tests/test_smoke_check.py` 通過（新增 1 個測試）
- `scripts/check_docs.py` 通過

## 階段三二八：README 的功能說明跟上目前的登入與擴充（PR #390，2026-12-23）

### 為什麼

README 的「主要功能」還寫著可以註冊，沒提到兩步驟驗證、個人 RSS 私人網址，`ADMIN_API_KEY` 也還說是給擴充用的；擴充從 #380 起改用帳號登入，早就不用這把金鑰。

### 改了什麼

- 「用戶系統」改成目前不開放註冊、可開兩步驟驗證。
- 新增「個人閱讀出口」一行，連到 CONSUMPTION_SURFACES。
- 擴充說明改成用帳號登入、可離線閱讀；`ADMIN_API_KEY` 說明拿掉擴充。

### 沒做什麼

- 只改 README，其餘文件已在各自的 PR 更新。

### 驗證

- `scripts/check_docs.py` 通過

## 階段三二九：擴充的設定頁與 popup 顯示目前連線的帳號（PR #391，2026-12-23）

### 為什麼

擴充可以換帳號，但設定頁打開時只預填 API 網址，popup 也看不出同步的是哪個帳號；有兩個帳號的人很難確認現在連的是哪一個。

### 改了什麼

- 連線時記下帳號標示：用 Email 登入就是那個 Email；貼 token 時從 token 的 `email` claim 讀（只解碼不驗證，僅供顯示，`DriftreadOffline.tokenEmail`）。和其他連線資料一樣存在 session storage、中斷連線時清除。
- 設定頁上方顯示「目前連線：…」或「目前沒有連線帳號」；popup 的「帳號連線」旁顯示同一個標示。

### 沒做什麼

- manifest 版本維持 0.3.0（#380 的版本還沒發布）。

### 驗證

- `node --test extension/tests/*.test.js` 74 passed（新增設定頁顯示與 `tokenEmail` 測試）
- `scripts/check_docs.py` 通過

## 階段三三〇：「生效中的限制與門檻」補上私人 RSS 網址的限流（PR #392，2026-12-23）

### 為什麼

#382 的私人 RSS 網址用自己的限流（每 IP 每分鐘 30 次，比預設的 20 次寬，讓閱讀器輪詢不易撞到），但 FEATURES 的限制表沒有列，查限制時會以為是預設值。

### 改了什麼

- `docs/FEATURES.md` 限制表新增一列。

### 驗證

- `scripts/check_docs.py` 通過
