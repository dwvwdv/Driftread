# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段三二一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段三四一」），把最舊的那一段（屆時為三二一～三三〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

- [階段三一一～三二〇（評審沒人領取的提醒、擴充兩步驟驗證說明、匯入起始來源、待辦改指向新驗證、手機版面三項、擴充帳號登入、升級驗收、個人 RSS 私人網址，2026-12-23）](changelog-archive/stages-311-320.md)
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

## 階段三三一：私人 RSS 網址的 token 不寫進存取紀錄（PR #393，2026-12-23）

### 為什麼

#382 的私人 RSS 網址把 token 放在路徑裡，閱讀器每幾分鐘輪詢一次，nginx 與 uvicorn 的 access log 每次都會記下完整網址。能讀 log 的人就能拿到可用的網址；SECURITY #46 當時把這列為限制。

### 改了什麼

- `backend/log_filters.py`：掛在 `uvicorn.access` logger 的 filter，把 `/api/rss/personal/<token>` 換成 `/api/rss/personal/[redacted]`；`main.py` 啟動時安裝（重複安裝不會掛兩次）。
- `frontend/nginx.conf`：`/api/rss/personal/` 獨立一個 location，`access_log off`，其餘 proxy 設定與 `/api/` 相同（API 的每 IP 限流依賴 `X-Forwarded-For`）。
- SECURITY #46 的限制改寫。

### 沒做什麼

- 沒有改用 header 或 query：RSS 閱讀器只能給網址；query 一樣會進 log。
- 沒在本機跑 `nginx -t`（沙箱沒有 nginx）；新增的 location 照抄既有 `/api/` 區塊的指令。

### 驗證

- backend `pytest` 全部通過（新增 `tests/test_log_filters.py` 3 個）
- `scripts/check_docs.py` 通過

### 其他

- 跨入新的十位段，階段三一一～三二〇搬到 `changelog-archive/stages-311-320.md`。

## 階段三三二：升級驗收補上私人 RSS 網址與 nginx 設定的確認（PR #394，2026-12-23）

### 為什麼

#382 與 #393 加了私人 RSS 網址與對應的 nginx location，但 RUNBOOK 的升級段落沒有對應的驗收步驟；nginx 設定也沒有在沙箱驗證過語法。

### 改了什麼

- RUNBOOK「從 2026-12-23 上午的版本升級」的部署後步驟加第 7 項：產生並開一次私人網址、確認 API log 已遮蔽 token、frontend 容器正常啟動。

### 驗證

- `scripts/check_docs.py` 通過

## 階段三三三：每日閱讀頁的標題列加上「RSS 訂閱網址」按鈕（PR #395，2026-12-23）

### 為什麼

#382 把私人 RSS 網址放在每日閱讀頁最下方；當天文章多的時候要捲過整份清單才看得到，標題列只有「下載個人 RSS」。

### 改了什麼

- 標題列在「下載個人 RSS」旁加「RSS 訂閱網址」，按下捲到頁尾的那一區（`aria-controls` 指向該區）。

### 驗證

- `ng test` 1038 passed（新增按鈕捲動測試）、`ng build` 無 warning
- `scripts/check_docs.py` 通過

## 階段三三四：後台可以整理分類，把同一主題的不同寫法合併（PR #396，2026-12-23）

### 為什麼

分類是自由輸入（匯入、收錄、來源編輯各打一次），「科技」「Technology」「技術」很容易同時存在，前台的分類篩選就會分散成好幾個選項。#384 讓收錄時看得到既有分類，但已經分散的分類沒有辦法整理。

### 改了什麼

- `GET /api/admin/feeds/categories`：所有來源（含已封存，避免恢復後舊寫法又出現）的分類與來源數。
- `POST /api/admin/feeds/categories/rename`：`{from, to}`，`to` 經同一套第三方文字清理；改成既有名稱就是合併，留空清除分類。
- 後台「信息源管理」頁尾新增可展開的「分類整理」：打開才讀取，每個分類一列，可輸入新名稱（有既有分類的提示），套用前確認並說明會不會合併。
- FEATURES API 表、TODO 受控 vocabulary 項目的進度。

### 沒做什麼

- 標籤（tags）沒有整理工具；同義詞自動對應仍未做。

### 驗證

- backend `pytest` 全部通過（新增 `tests/test_admin_categories.py` 4 個）
- `ng test` 1041 passed（新增 `admin-categories.spec.ts` 3 個）、`ng build` 無 warning
- `scripts/check_docs.py` 通過

## 階段三三五：後台也能整理標籤（PR #397，2026-12-23）

### 為什麼

#396 只處理分類。標籤一樣是自由輸入，「AI」「人工智慧」會同時存在，前台的標籤篩選同樣分散；寫入時的 `normalize_tags()` 只合併大小寫與全半形。

### 改了什麼

- `GET /api/admin/feeds/tags` 與 `POST /api/admin/feeds/tags/rename`：逐一更新含該標籤的來源，改名後再經 `normalize_tags()`，合併時每個來源只留一份；留空移除該標籤。
- 「分類整理」元件改成可用於分類或標籤，信息源管理頁尾多一個「標籤整理」。

### 沒做什麼

- 標籤改名是逐筆更新（PostgREST 無法直接做陣列取代），自架規模的目錄沒問題；沒有新增 migration。

### 驗證

- backend `pytest` 通過（`tests/test_admin_categories.py` 新增 2 個）
- `ng test` 1042 passed、`ng build` 無 warning
- `scripts/check_docs.py` 通過

## 階段三三六：後台可改來源的名稱、分類、標籤與語言（PR #398，2026-12-23）

### 為什麼

收錄後就沒有地方改來源的描述欄位：語言標錯（正式環境唯一的來源被標成英文）、分類寫法和目錄其他來源不一致，都只能等下一次匯入或直接改資料庫。#396／#397 的整理工具只能整批改名，修不了單一來源。

### 改了什麼

- `PATCH /api/admin/feeds/{id}/source` 多收 `title`、`category`、`tags`、`language`。文字經 `sanitize_text()`、標籤經 `normalize_tags()`、語言經 `normalize_language_code()`（`zh-TW` → `zh`，不是代碼回 422）；名稱清理後為空回 422。
- 「信息源管理」的「來源設定」表單多四個欄位，分類提供既有分類的下拉提示，標籤以逗號（含全形逗號、頓號）分隔。
- 抓取本來就只補空白的名稱與描述，語言只在「存的值等於來源自己宣告、又和內文明顯矛盾」時更正，所以手動改的值會保留。

### 沒做什麼

- 描述（description）與網站網址沒有開放編輯，目前沒有修正的需求。
- 沒有新增 migration。

### 驗證

- backend `pytest` 通過（`tests/test_admin_feed_lists.py` 新增 3 組）
- `ng test` 1044 passed、`ng build` 無 warning
- `scripts/check_docs.py` 通過

## 階段三三七：前端 CI 先確認容器能啟動再推 image（PR #399，2026-12-23）

### 為什麼

`frontend/nginx.conf` 與 `env.js` 的產生腳本只在容器啟動時才執行，`npm test` 與 `npm run build` 都碰不到。#393 改了 nginx 設定，當時沙箱沒有 nginx 能驗證；設定寫錯的話，正式環境更新後前端容器會起不來，CI 卻是綠的。

### 改了什麼

- `.github/workflows/frontend.yml`：先建 image（不推），用 image 自己的 entrypoint 跑 `nginx -t`（會先執行 `15-render-driftread-env.sh`），再確認把 `sb_secret_` key 當成 anon key 時容器拒絕啟動，兩項都過才推到 GHCR。
- nginx 在啟動時就會解析 `proxy_pass http://api:8000`，檢查時以 `--add-host api:127.0.0.1` 代替 compose 裡的 api 容器。
- 本機用 nginx 1.x 對目前的 `nginx.conf` 跑過 `nginx -t`，語法通過（補上 #393 當時沒做到的驗證）。

### 沒做什麼

- 沒有真的對 api 發請求；`/api/rss/personal/` 不寫存取紀錄這件事仍要在部署後照 RUNBOOK 升級驗收第 7 步確認。

### 驗證

- workflow YAML 可解析；CI 上的新步驟本身就是這個 PR 的驗證
- `scripts/check_docs.py` 通過

## 階段三三八：後端 CI 先在 image 內 import 各進入點再推（PR #400，2026-12-23）

### 為什麼

測試在 runner 上以 `requirements-dev.txt` 執行，正式 image 只裝 `requirements.txt`、只帶 `.dockerignore` 放行的檔案，並以非 root 身分跑。只有測試環境才有的模組或被排除的檔案，CI 會是綠的，要到正式環境 api 或 worker 起不來才發現。#399 已替前端補上同類檢查。

### 改了什麼

- `.github/workflows/backend.yml`：先建 image（不推），在 image 內 `import main, worker, migrate, backfill`，通過才推到 GHCR。

### 沒做什麼

- 不在 CI 啟動 api 連線資料庫；那部分已由 pytest 的真 PostgreSQL 測試與部署後的 `scripts/smoke_check.py` 涵蓋。

### 驗證

- 本機以空環境變數 import 四個進入點成功
- workflow YAML 可解析；新步驟在這個 PR 的 CI 上執行
- `scripts/check_docs.py` 通過

## 階段三三九：煙霧測試確認私人 RSS 路徑轉到新的 API（PR #401，2026-12-23）

### 為什麼

私人 RSS 在 nginx 有自己的 location（#393，為了不寫存取紀錄）。那段設定錯了，請求會落到前端的 `index.html` 並回 200，閱讀器拿到的是網頁，部署後也沒有任何檢查會發現。

### 改了什麼

- `scripts/smoke_check.py` 多一項：對一個從未發出的 43 字元 token 發 GET，回首頁表示 nginx 沒轉到 API，回 FastAPI 預設的 `Not Found` 表示後端還是沒有這個端點的舊映像，端點自己的 `Not found` 才算通過。
- `fetch()` 遇到 HTTP 錯誤時也讀回應內容（上限 100 KB），才能分辨這兩種 404；仍然不印出內容。
- RUNBOOK 第 5 步與升級驗收第 7 步同步更新。

### 沒做什麼

- 未知 token 只會走到格式檢查與一次查詢，不寫入任何資料；這一項仍是唯讀。

### 驗證

- `tests/test_smoke_check.py` 7 passed（新增 1 個）
- `scripts/check_docs.py` 通過

## 階段三四〇：前端開發工具依賴更新，正式 bundle 的套件弱點歸零（PR #402，2026-12-23）

### 為什麼

`npm audit` 從早上的 1 筆增加到 41 筆（含 3 筆 critical），全是建置與測試工具（`tar`、`cross-spawn`、`proxy-addr`、`hono`、`vitest` 等），另有 `--omit=dev` 仍算進來的 `parse5`（`@angular/cdk` 的依賴）。這些不進使用者下載的 bundle，但會在 CI 與開發機上執行。

### 改了什麼

- 用 npm 11 重新解析 `frontend/package-lock.json`，範圍內升級：全部 41 → 18（critical 0）；`npm audit --omit=dev` 0 筆。
- 執行期套件維持原版本：`@angular/*` 21.2.28／`@angular/cdk` 21.2.14／`@supabase/auth-js` 2.105.4／`rxjs` 7.8.2／`tslib` 2.8.1；重新解析曾把 `auth-js` 帶到 2.121、`tslib` 帶到 2.9，這兩個退回原版本，`ng build` 的 Initial total 與之前相同（423.26 kB）。`package.json` 只把 `tslib` 的下限寫成實際使用的 `^2.8.1`。
- RUNBOOK 新增「更新前端依賴」：npm 10.9 解析失敗的原因與做法。

### 沒做什麼

- 其餘 18 筆都要升到 Angular 22（`@angular/build`、`@angular/cli` 的主版本）才能修，屬於大版本升級，不在這個 PR。
- `@supabase/auth-js` 的升級涉及登入與兩步驟驗證，留給之後單獨的 PR。

### 驗證

- 以 npm 10.9（與 CI／Docker 相同）`npm ci` 成功
- `ng test` 1044 passed、`ng build` 無 warning
- `scripts/check_docs.py` 通過
