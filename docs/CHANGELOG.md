# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段一五一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段一七一」），把最舊的那一段（屆時為一五一～一六〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段一六一：CHANGELOG 歸檔階段一四一～一五〇（PR #223，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「一六一」時，最近兩段是一五一～一六〇與一六一起，一四一～一五〇要搬到歸檔

### 做了什麼

- 階段一四一～一五〇原文搬到 `changelog-archive/stages-141-150.md`；這段沒有相對連結，不需要調整
- 開頭說明改為「目前為階段一五一起」，下次的例子改為寫下階段一七一時搬一五一～一六〇；歸檔索引加上一筆

### 沒做的事

- 沒有改寫任何舊條目的內容

### 驗證

- `scripts/check_docs.py` 通過
- 歸檔內容與 master 原文逐字比對一致

## 階段一六二：我的訂閱的重新命名欄位加上名稱，開關時焦點跟著移動（PR #224，2026-12-22）

### 為什麼

在我的訂閱按「重新命名」後，按鈕被輸入框取代，鍵盤焦點掉回頁面開頭，要再按很多次 Tab 才找得到輸入框；輸入框只有 placeholder（來源原名），螢幕閱讀器念不出它是做什麼的。取消或儲存後輸入框消失，焦點又一次掉回頁面開頭

### 做了什麼

- 輸入框加上 `aria-label`「「來源名稱」的顯示名稱，留空使用原名」
- 開啟編輯時焦點移到輸入框並選取既有文字；取消或儲存成功後焦點回到同一個來源的「重新命名」按鈕
- spec 檢查名稱與焦點的來回

### 沒做的事

- 資料夾的重新命名沒有一起改

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際螢幕閱讀器朗讀

## 階段一六三：資料夾的重新命名與刪除按鈕念出資料夾名稱，編輯時焦點跟著移動（PR #225，2026-12-22）

### 為什麼

階段一六二留下的資料夾版本：我的訂閱每個資料夾標題旁的「重新命名」「刪除」按鈕沒有可及名稱，螢幕閱讀器的按鈕清單分不出是哪個資料夾的（同一列的「上移」「下移」早已帶名稱），按錯「刪除」就刪掉別的資料夾；重新命名的輸入框只叫「資料夾名稱」，開關編輯時焦點同樣掉回頁面開頭

### 做了什麼

- 「重新命名」「刪除」按鈕加上「重新命名資料夾「名稱」」「刪除資料夾「名稱」」
- 輸入框名稱改為「資料夾「名稱」的新名稱」
- 開啟編輯時焦點移到輸入框並選取文字；取消、名稱沒變或儲存成功後焦點回到該資料夾的「重新命名」按鈕
- spec 檢查名稱與焦點的來回

### 沒做的事

- 刪除資料夾後的焦點位置沒有特別處理

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際螢幕閱讀器朗讀

## 階段一六四：後台「來源設定」表單開啟時捲動並聚焦，取消後回到原本那一列（PR #226，2026-12-22）

### 為什麼

後台信息源管理一頁 50 列，按清單下方某一列的「來源設定」時，表單出現在頁面最上方，畫面沒有捲動、焦點也留在原本的按鈕上，看起來像按了沒反應；取消後表單消失，焦點掉回頁面開頭

### 做了什麼

- 開啟表單時捲到表單並把焦點放在標題「來源設定：名稱」上（標題 `tabindex="-1"`，表單以 `aria-labelledby` 取這個標題當名稱）
- 按「取消」後焦點回到同一列的「來源設定」按鈕；儲存成功後清單會重新讀取，焦點不另外處理
- spec 檢查焦點的來回

### 沒做的事

- 沒有改表單的位置或樣式

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一六五：文章頁讀到時間流已載入的最後一篇時先載入下一頁（PR #227，2026-12-22）

### 為什麼

從我的閱讀點進文章後可以用「下一篇」或 `j` 一路往下讀，但只限時間流已經載入的那一頁：讀到第一頁的最後一篇，「下一篇」就消失，看起來像沒有文章了，必須回到列表按「載入更多」再點進來

### 做了什麼

- `ReadingStreamService` 記住目前列表的篩選，新增 `continueLoaded()`，用同樣的篩選接著載入下一頁；我的近期熱度只有一份快照，不分頁
- 文章頁在讀到已載入的最後一篇、且時間流還有下一頁時呼叫它；同一個列表長度只試一次，下一頁失敗時不會一直重試
- FEATURES 的前端路由補上這件事；spec 覆蓋載入、不需要載入的兩種情況，以及沿用篩選

### 沒做的事

- 「下一篇未讀」只在已載入的範圍內找，下一頁載入後才會出現

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一六六：我的閱讀的鍵盤選取在打開文章再返回後保留，並跟著文章頁往下讀移動（PR #228，2026-12-22）

### 為什麼

在我的閱讀用 `j`／`k` 選到一篇、按 `o` 打開，返回後選取消失，再按 `j` 又從第一篇開始；在文章頁用 `j` 或「下一篇」往下讀了幾篇後返回，也回不到最後讀的那篇。選取只存在頁面元件裡，離開頁面就沒了

### 做了什麼

- 選取改存在 `ReadingStreamService.selectedId`，頁面只是讀寫它；換帳號時清空
- 文章頁讀到時間流裡的文章時，把選取移到這篇；返回我的閱讀時就停在最後讀的那篇，`j` 從它往下
- FEATURES 的我的閱讀流段落補上這件事；spec 覆蓋頁面重開後保留選取，以及文章頁移動選取

### 沒做的事

- 返回時不另外捲動到選取的那一列，捲動位置仍交給路由器還原；再按一次 `j` 或 `k` 會把它捲進畫面

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一六七：信息源頁從文章返回時保留已載入的文章（PR #229，2026-12-22）

### 為什麼

在信息源頁按「載入更多」往下翻了幾頁，打開一篇文章再返回，頁面只重新抓第一頁，路由器還原的捲動位置超出列表長度，讀者回到頂端附近，得重新翻頁找到剛才的位置。來源資訊也是非同步載入，整頁在載入中時捲動還原就已經失效

### 做了什麼

- `ArticleService` 記住這個分頁最後一個信息源頁顯示的來源資訊、已載入的文章與下一頁 cursor（只留一筆，綁定讀者，10 分鐘後失效）
- 信息源頁建立時若有同一來源、同一讀者的紀錄，就直接顯示，不重抓文章；來源資訊在背景重新整理，失敗時保留原本畫面，來源已刪除時仍顯示找不到
- 登入時點開文章，該列先標成已讀（文章頁本來就會標已讀），返回時不會顯示成未讀
- FEATURES 的 `/feeds/:id` 補上這件事；spec 覆蓋返回時不重抓、已讀標記、背景重新整理失敗、換讀者時重新載入，以及紀錄的到期與綁定

### 沒做的事

- 在文章頁收藏或取消收藏，返回時那一列的收藏狀態要等紀錄失效或重新整理才會更新
- 10 分鐘內返回看不到這段時間新抓到的文章；按瀏覽器重新整理會重新載入

### 驗證

- 前端 `ng test`（830 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中的捲動位置還原
