# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段二七一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段二九一」），把最舊的那一段（屆時為二七一～二八〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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
