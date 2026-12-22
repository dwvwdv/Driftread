# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段七十一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段九十一」），把最舊的那一段（屆時為七十一～八十）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

- [階段六十一～七十（Autovacuum 調參、閱讀流快捷鍵與資料夾、依賴釘版、映像與 nginx 加固、內容重複的訂閱，2026-12-10 ~ 12-11）](changelog-archive/stages-61-70.md)
- [階段五十一～六十（後台批量清理與 MCP、Offbeat v1、正文縮減、每來源上限、14 天 TTL、精簡管線，2026-10-18 ~ 12-10）](changelog-archive/stages-51-60.md)
- [階段四十一～五十（管理登入與 Telegram OTP、來源評審與 MCP、容量歷史、來源診斷，2026-10-12 ~ 10-17）](changelog-archive/stages-41-50.md)
- [階段三十一～四十（閱讀流 reconciliation、JWKS、全文搜尋、推薦回饋到文章版本上限，2026-09-07 ~ 10-12）](changelog-archive/stages-31-40.md)
- [階段二十一～三十（訂閱與閱讀、部署 runbook、個人化隔離，2026-08-18 ~ 09-03）](changelog-archive/stages-21-30.md)
- [階段十一～二十（PR #25–#34 與 schema 隔離、runtime config，2026-07-30 ~ 08-17）](changelog-archive/stages-11-20.md)
- [階段一～十（PR #1–#24，2026-05-07 ~ 07-30）](changelog-archive/stages-01-10.md)

---

## 階段七十一：後端測試擋住對外連線（PR #133，2026-12-11）

TODO 的「backend 測試中的 DNS／外部網路依賴全部 mock」一直沒有守門：測試是否偷偷連網只能靠人看。這次在拔掉 DNS 與對外連線的情況下跑完整個 backend 測試，確認目前全部已 mock，再把這個條件變成測試本身的一部分。

- `backend/tests/conftest.py` 在載入時替換 `socket.getaddrinfo`、`socket.socket.connect`／`connect_ex`：對外的名稱解析丟出 `NetworkBlockedInTests`（`socket.gaierror` 的子類，抓取程式會當成解析不到的名稱處理，和離線機器上的行為一致），對外連線直接拒絕。loopback 放行，真 PostgreSQL 測試照常連 `localhost`；IP 字面值的解析不需查詢所以放行，SSRF 測試仍可判斷 metadata 位址，但連線同樣被擋。
- 個別測試自己 patch `socket.getaddrinfo` 時會蓋掉這個守門，既有的 DNS 測試不受影響。
- 新增 `tests/test_network_guard.py`；TODO 一併補勾 PR #127 已完成但漏勾的「backend 依賴可重現安裝」。

### 沒做的事

- 沒有引入 `pytest-socket` 之類的新依賴；幾十行的 conftest 就夠，也不必動 `constraints.txt`。
- 前端與擴充的測試本來就跑在 jsdom／Node 的 mock 環境，這次不動。

### 驗證

- 守門加上後 backend 全部 1909 項通過（含本機 PostgreSQL 16）。第一版把解析失敗做成一般 `OSError` 時有 7 項 SSRF 測試失敗，改成 `gaierror` 子類並放行 IP 字面值後全數通過；`scripts/check_docs.py` 通過。

## 階段七十二：匯入來源時就決定語言（PR #134，2026-12-11）

排程刷新早就用 `services/language.py` 的規則決定來源語言（保留既有值 → feed 宣告的語言正規化成主語言 → 從標題與摘要保守偵測），但 OPML 匯入、Auto-discover 匯入與後台網址匯入建立來源時只存 feed 宣告的原始值。結果是新來源在第一次排程抓取前，語言要嘛是空的、要嘛是 `en-US`／`EN_us` 這類值，不會出現在對應的語言篩選裡，`/feeds/languages` 也會多出一個只活到下次抓取的選項；使用者剛訂閱時的推薦訊號也少了語言。

- 三個匯入路徑改用 `resolve_feed_language(parsed)`。OPML 與後台路徑在 async handler 裡，偵測丟到 thread 執行，不卡 event loop；Auto-discover 本來就整段在 worker thread。
- 樣本上限沿用原模組（最多 12 篇、12,000 字），OPML 每個來源多一次有界的偵測，相較於逐一抓 feed 的時間可忽略。
- TODO「OPML 與網址匯入完成後執行語言偵測」打勾。

### 沒做的事

- 後台網址匯入對既有 URL 仍是 upsert 覆寫 metadata（含語言），這是原本的行為，這次只把寫入的值換成正規化後的結果。
- 收錄評審（`source_review.py`）的候選資料仍存原始宣告值，那是給審核看的證據，不是來源本身的語言。
- 受控 category/tag vocabulary 與分類建議另案處理。

### 驗證

- 三個路徑各新增一項測試（`EN_us` → `en`、`en-GB` → `en`、`ja-JP` → `ja`，OPML 另驗沒有宣告時由中文內容偵測為 `zh`）；既有一項 OPML 測試的假文章補上真實型別的 `title`／`summary`。
- backend 全部 1918 項通過（含本機 PostgreSQL 16）；`scripts/check_docs.py` 通過。

## 階段七十三：「我的閱讀」關鍵字靜音（PR #135，2026-12-11）

來源靜音只能整個來源一起關掉，但常見的困擾是同一個好來源偶爾混進抽獎、贊助或某個不想追的話題。這次加上以標題關鍵字靜音單篇文章，只影響呼叫者自己看到的內容。

- 新表 `user_mute_keywords`（migration `20261211100000_stream_mute_keywords.sql`）：每人最多 50 個，1–100 字，`(user_id, lower(keyword))` 唯一，RLS owner policy 與 grant 比照 `user_folders`。
- `list_reading_publications`、`list_reading_publications_by_folder`、`reading_stream_unread_counts` 以 `CREATE OR REPLACE` 保留原本的簽章，只多一段 `NOT EXISTS`，用 `strpos(lower(title), lower(keyword))` 做字面子字串比對，`%`、`_` 不會被當成萬用字元。簽章不變，ledger 清空後重跑也不會炸。
- `mark_reading_stream_read` 刻意不排除：「全部已讀」的意思是這個範圍都看過了，被靜音的文章一起標記，之後移除關鍵字也不會冒出一批舊未讀。這與來源靜音的選擇相反，因為來源靜音是暫時的，關鍵字是要長期擋掉的內容。
- 「我的近期熱度」走 Python 排序，`routers/mute_keywords.without_muted_titles` 在排序前用同樣的不分大小寫子字串規則濾掉候選；歷史快照在讀取時套用目前的關鍵字。
- `GET/POST/DELETE /me/mute-keywords`，所有查詢都帶 `user_id` 條件，`tests/test_me_isolation.py` 補一項。
- 前端在「偏好設定」底部新增「我的閱讀：靜音關鍵字」區塊（新增、移除、上限提示，寫入等伺服器確認才更新畫面，換帳號時丟掉舊回應），「我的閱讀」頁首加一個連到偏好設定的「靜音關鍵字」按鈕。

### 沒做的事

- 只比對標題，不比對摘要或正文：摘要常是截斷的 HTML，誤殺率高，也讓 SQL 比對成本變大。
- 不支援正規表示式或整字比對；中文沒有天然的字詞邊界，子字串比對對兩種語言都一致。
- 熱門、日報、RSS 輸出與推薦不套用關鍵字靜音，這些是共用或推薦面，與「我的閱讀」的個人時間流不同。
- Python 的 `str.lower()` 與 PostgreSQL 的 `lower()` 在少數 Unicode 字元上可能不同，熱度排序與時間流在這些字元上可能有落差，正常的中英文關鍵字不受影響。

### 驗證

- 新增 `tests/sql/test_stream_mute_keywords.sql` 與 `test_stream_mute_keywords_postgres.py`（真 PostgreSQL：大小寫、`50%_off` 字面比對、資料夾版本、未讀數、別人不受影響、全部已讀含被靜音文章、重複與前後空白被約束擋下、ledger 清空後重跑兩次、三個函式各只有一個 overload、anon／authenticated 不能呼叫）；`test_mute_keywords.py` 涵蓋 API 與熱度過濾。
- backend 全部通過（含本機 PostgreSQL 16）；前端 `ng test` 全部通過、`ng build` 通過（initial total 410.33 kB）；`scripts/check_docs.py` 通過。
- 未驗證：瀏覽器實際操作，以及正式環境套用 migration（部署由使用者決定）。

## 階段七十四：搜尋可以只搜自己訂閱的來源（PR #136，2026-12-11）

文章搜尋原本一律搜整個目錄。目錄越大，想找「我之前在哪個來源看過的那篇」就越難，結果會被沒訂閱的來源淹沒。這次在文章搜尋加上「只搜我訂閱的來源」。

- 新函式 `search_subscribed_publications(p_user_id, ...)`（migration `20261211110000_search_subscribed.sql`）：本體與 `search_publications` 相同，從呼叫者的 `user_feeds` 出發 join。另開函式而不是替 `search_publications` 加參數，因為改簽章會讓 ledger 清空後重跑失敗；只給 service_role。
- 已靜音的訂閱照樣搜得到：靜音只是暫時不想在閱讀流看到，找文章時仍是自己的來源。封存來源與公開搜尋一樣排除。
- `GET /search/articles` 新增 `subscribed_only`；未登入時回 401 而不是空結果。這個旗標只在為 true 時才進 cursor 的 scope，所以上線前發出的公開搜尋 cursor 仍然有效；兩種範圍的 cursor 不能互用。
- 前端 `/search` 的文章分頁在登入時多一個勾選框，切換時重新搜尋、載入更多沿用同一範圍，登出時自動取消；沒有結果時提示「你訂閱的來源裡沒有符合的文章」。

### 沒做的事

- 來源分頁不提供這個選項：自己訂閱的來源在「我的訂閱」就看得到。
- 沒有依資料夾或單一來源縮小搜尋範圍；需要時可在同一個函式加條件，再開新函式名。

### 驗證

- 新增 `tests/sql/test_search_subscribed.sql` 與 `test_search_subscribed_postgres.py`（真 PostgreSQL：只回自己的訂閱、靜音仍命中、封存與別人的訂閱不出現、語言篩選、已讀狀態、keyset 分頁不重複、重跑兩次只有一個 overload、anon／authenticated 不能呼叫）；`test_search.py` 新增兩項（呼叫正確函式並帶呼叫者 id、cursor 不能跨範圍、未登入 401）。
- backend 全部通過（含本機 PostgreSQL 16）；前端 `ng test` 全部通過、`ng build` 通過；`scripts/check_docs.py` 通過。
- 未驗證：瀏覽器實際操作，以及正式環境套用 migration（部署由使用者決定）。

## 階段七十五：RUNBOOK 補上一次升級到 2026-12 版的部署順序（PR #137，2026-12-11）

### 為什麼

正式資料庫的 ledger 停在 `20261022120000_article_cap.sql`（2026-12-11 唯讀查詢），下一次部署會一次套用十支 migration，其中 `20261210000300_lean_pipeline` 會刪表、需要先停舊 api 與 worker。各支的說明散在 RUNBOOK 不同段落，順序要求也不一致（有的寫「一般部署」，有的寫先停 worker），PR #131、#132、#135、#136 的 migration 則完全沒有部署說明。

### 做了什麼

- `docs/RUNBOOK.md` 新增「閱讀與搜尋的加法 migration」：四支 migration 都是加法、沒有新環境變數或 Dashboard 設定、可以直接回滾應用程式。
- 新增「從 2026-10 版一次升級到 2026-12 版」：部署前（備份、更新 compose 檔讓新預設值生效、`DATABASE_URL` 用 session 連線、PostgreSQL 版本）、部署（先停 worker 與 api，api 套完 migration 再起 worker 與 frontend）、部署後的檢查與回滾限制。

### 沒做什麼

- 沒有改程式碼、migration 或環境變數。
- 沒有部署，也沒有寫入正式資料庫；正式環境的查詢只有唯讀 SQL。

### 驗證

- `python3 scripts/check_docs.py`

## 階段七十六：閱讀頁的收藏狀態改成單篇查詢（PR #138，2026-12-22）

### 為什麼

閱讀頁每打開一篇文章，就把「收藏」與「稍後讀」兩份完整清單各抓一次，只為了知道這篇在不在裡面。清單會隨使用者收藏的文章一直變長，而 `list_bookmark_publications` 沒有 LIMIT；一旦超過 PostgREST 的列數上限，較早收藏的文章會被讀成「沒收藏」，按鈕顯示錯誤。另外收藏按鈕失敗時畫面沒有任何反應，也不符合「樂觀更新搭配失敗回滾」的前端規則。

### 做了什麼

- 新增 `GET /me/articles/{article_id}/bookmarks`，以 `user_id` 與 `article_id` 查主鍵，最多讀兩列，回 `{favorite, read_later}`；`tests/test_me_isolation.py` 補一項。
- 閱讀頁改用這個端點，一次請求拿兩個狀態；「點擊優先於在途讀取」的既有保護不變。
- 收藏／稍後讀改成樂觀更新：按下立即切換，失敗時回滾並顯示錯誤訊息；同一類型的寫入還在途中時忽略重複點擊，避免請求順序與按鈕狀態不一致。

### 沒做的事

- 收藏清單頁（`/me/bookmarks`）仍一次讀完整清單，分頁另案處理。
- 沒有新 migration、環境變數或 Dashboard 設定。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16）；新增端點測試（各類型、空結果、UUID 驗證、未登入 401）與隔離測試。
- 前端 `ng test` 全部通過（新增樂觀更新、失敗回滾與訊息、在途重複點擊、失敗後可再操作四項）；`ng build` 通過（initial total 410.33 kB）；`scripts/check_docs.py` 通過。
- 未驗證：瀏覽器實際操作（沙箱沒有瀏覽器），以及正式環境部署（由使用者決定）。

## 階段七十七：watchdog 測試不再間歇失敗（PR #139，2026-12-22）

### 為什麼

`tests/test_queue_worker.py::test_watchdog_records_sweep_and_stops_without_leaking_task` 在 master 上大約四次有三次失敗。測試在 RPC 的 worker thread 裡用 `call_soon_threadsafe` 設定停止事件，這個回呼與 `run_watchdog` 自己的停止檢查誰先跑不固定；檢查先跑時第一輪的清理（`prune_source_reviews`、`prune_ai_receipts`）也會執行，記錄到的呼叫就和斷言不同。產品行為沒有問題，第一輪本來就會做一次清理。

### 做了什麼

- 測試改成替換 `prune_review_payloads`，在事件迴圈上的清理步驟裡設定停止事件，順序固定：一次 watchdog RPC、一次清理、結束。另外斷言清理收到的是同一個 client。

### 沒做的事

- 沒有改 `services/watchdog.py`。

### 驗證

- 這個檔案連跑六次全部通過（修改前在 master 上四次失敗三次）；backend 全部通過（含本機 PostgreSQL 16）；`scripts/check_docs.py` 通過。

## 階段七十八：收藏清單改成分頁載入（PR #140，2026-12-22）

### 為什麼

收藏頁（`/me/bookmarks`）一次讀完整份清單，`list_bookmark_publications` 沒有 LIMIT。清單只會越來越長，每次切換分頁都整份重抓；超過 PostgREST 的列數上限後，較早的收藏會直接消失在畫面上。另外快速切換「收藏」「稍後閱讀」時，較慢回來的舊回應會蓋掉新分頁的清單。

### 做了什麼

- 新函式 `list_bookmark_publications_page`（migration `20261222100000_bookmark_pages.sql`）：以 `(created_at, article_id)` 做 keyset，同一時間收藏的文章用 id 決勝；`limit` 夾在 1–100；只給 service_role。沿用 migration 013 的 `user_bookmarks_user_type_created_idx`，不新增索引。另開函式名，舊函式簽章不動，ledger 清空重跑也不需要 DROP。
- 新增 `GET /me/bookmarks/page`（預設 50 筆），cursor 綁定呼叫者與收藏類型，拿收藏的 cursor 去翻稍後閱讀會回 400；`tests/test_me_isolation.py` 補一項。舊的 `GET /me/bookmarks` 保留給舊版前端。
- 前端收藏頁改成分頁，底部「載入更多」；每次重新載入（切換分頁、換帳號）都換一個世代序號，晚到的舊回應直接丟掉，不會出現在錯的分頁或被接到新清單後面；載入更多時跳過已經顯示過的文章。
- `docs/RUNBOOK.md` 的加法 migration 段落與「一次升級到 2026-12 版」改為十一支。

### 沒做的事

- 沒有移除舊的 `GET /me/bookmarks` 與 `list_bookmark_publications`，等確定沒有舊前端在用再另案移除。
- 收藏頁沒有搜尋或依來源篩選。

### 驗證

- 新增 `tests/sql/test_bookmark_pages.sql` 與 `test_bookmark_pages_postgres.py`（真 PostgreSQL：與舊函式同序、逐筆翻頁剛好每筆一次且同時間收藏不重複、類型與擁有者範圍、limit 下限、封存來源與舊函式一致、重跑兩次只有一個 overload、anon／authenticated 不能呼叫）；`test_me.py` 新增三項（cursor 只在滿頁時出現且保留微秒、cursor 不能跨收藏類型、參數驗證與未登入 401）。
- backend 全部通過（含本機 PostgreSQL 16）；前端 `ng test` 全部通過（新增翻頁、在途重複點擊、切換分頁後晚到的兩種回應）；`ng build` 通過（initial total 410.33 kB）；`scripts/check_docs.py` 通過。
- 未驗證：瀏覽器實際操作與正式環境套用 migration（部署由使用者決定）。

## 階段七十九：閱讀頁返回原本的列表，搜尋條件寫進網址（PR #141，2026-12-22）

### 為什麼

閱讀頁的「返回信息源」永遠回到文章的來源頁。但讀者多半是從「我的閱讀」、搜尋、收藏或日報點進文章，按返回卻被帶到另一個頁面，原本讀到哪裡就不見了。搜尋頁的狀態只存在元件裡，從文章按瀏覽器返回、重新整理或分享連結，都只會看到空白的搜尋頁。

### 做了什麼

- 閱讀頁依 Angular 寫在瀏覽紀錄裡的 `navigationId` 判斷是不是從站內進來：是的話按鈕顯示「返回」，一般點擊時回到上一頁（列表與捲動位置都還在）；直接開啟的連結仍是「返回信息源」。連結本身還是指向來源頁，所以 Ctrl／⌘／Shift 點擊或中鍵照樣在新分頁開來源。
- 搜尋條件寫進網址（`q`、`tab=feeds`、`lang`、`mine=1`）。新關鍵字新增一筆瀏覽紀錄，所以瀏覽器返回會回到上一次搜尋；切換分頁、語言與「只搜我訂閱的來源」只取代目前這筆。網址與畫面狀態一致時不會重複發請求；回到沒有條件的 `/search` 會清掉舊結果與在途請求。
- `mine=1` 要等登入狀態還原後才決定：有登入就只搜訂閱，沒登入就搜全部，不會送出一個必定 401 的請求。
- 搜尋頁在登入狀態還原時原本會在第一次 effect 執行就重搜一次；現在第一次只記錄身分，避免直接開啟搜尋連結時同一個搜尋發兩次。

### 沒做的事

- 「我的閱讀」與來源頁的篩選沒有寫進網址；它們的狀態本來就保存在 service 裡，返回時還在。
- 登出時「只搜我訂閱的來源」會取消，但網址的 `mine=1` 不會立刻移除；下次操作時才更新。

### 驗證

- 前端 `ng test` 全部通過（閱讀頁返回四項：站內返回、直接開啟、沒有瀏覽紀錄狀態、修飾鍵點擊；搜尋網址七項：直接開啟、來源分頁、新增與取代瀏覽紀錄、網址追上狀態時不重搜、返回到前一次與空白搜尋、等待登入還原、沒登入時退回全部來源）；`ng build` 通過（initial total 410.33 kB）；`scripts/check_docs.py` 通過。
- 只改前端，backend 沒有變動。
- 未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段八十：後台可以看出哪些來源最佔空間（PR #142，2026-12-22）

### 為什麼

#117 想回答「誰在吃資料庫空間」，但 `/admin/operations/ingest` 只有篇數。每天幾百篇短訊的來源與每天幾篇長文的來源在篇數排名上看不出差別，而 500 MB 額度真正在意的是位元組。這是 #117 剩下三項裡唯一不需要先決定產品政策的一項。

### 做了什麼

- `source_ingest_activity` 以相同簽章 `CREATE OR REPLACE`（migration `20261222110000_ingest_bytes.sql`）：每筆多 `new_article_bytes`（視窗內首次入庫的文章現在的 `pg_column_size(title + summary + content)`，即 TOAST 壓縮後的大小），結果多一份依大小排序的 `top_bytes`。只對視窗內的新文章做主鍵查詢，函式原本就這樣關聯文章，不掃全表。
- `services/ingest_activity.py` 傳遞新欄位；資料庫還是舊函式時兩者預設為 0 與空清單，新 API 對未套用 migration 的資料庫相容。
- 後台儲存觀察頁多一段「新文章佔用空間最多」，小於 1 MiB 用 KiB 顯示；舊 API 沒有 `top_bytes` 時不顯示這段。
- RUNBOOK 的加法 migration 段落與一次升級清單改為十二支；TODO 的 #117 拆出已完成的位元組 API。

### 沒做的事

- 不節流、不設每來源每日預算、不改成只存摘要；這些仍待使用者決定政策，數字只供觀察。
- 位元組不含索引、版本紀錄與 MVCC 空間，加總不等於資料庫成長量，文件與畫面都有寫明。

### 驗證

- 新增 `tests/sql/test_ingest_bytes.sql` 與 `test_ingest_bytes_postgres.py`（真 PostgreSQL：長文來源以實際大小排在短訊來源前、視窗前入庫但視窗內被修訂的舊文章不計、`top_ingest` 每筆也帶大小、limit 套用到 `top_bytes`、重跑兩次只有一個 overload，並在新函式上重跑原本的 `test_storage_observability.sql`）；`test_ingest_activity.py` 新增一項（傳遞與舊函式相容的預設值）。
- backend 全部通過（含本機 PostgreSQL 16）；前端 `ng test` 全部通過（新增大小排名、舊 API 不顯示、`formatSize`）；`ng build` 通過（initial total 410.33 kB）；`scripts/check_docs.py` 通過。
- 未驗證：瀏覽器實際操作與正式環境套用 migration（部署由使用者決定）。

## 階段八十一：閱讀頁可以直接切換到我的閱讀的上一篇／下一篇（PR #143，2026-12-22）

### 為什麼

從「我的閱讀」一篇一篇讀下去，每讀完一篇都要返回列表再點下一篇。閱讀流本來就有 `j`／`k` 快捷鍵，進到閱讀頁後就沒有了。另外閱讀頁直接呼叫 `MeService.markRead`，閱讀流的那一列與未讀數要等回到列表重新載入才會變。

### 做了什麼

- 文章在 `ReadingStreamService` 已載入的列表裡時，閱讀頁底部顯示上一篇與下一篇（含標題），`j`／`k` 也能切換；在輸入框裡打字或按著修飾鍵時不觸發。切換用 `replaceUrl`，所以「返回」仍回到我的閱讀，不會一篇一篇倒退。
- 閱讀頁改為追蹤路由參數：同一個元件切換文章時重新載入，並以世代序號丟掉較慢回來的上一篇回應；收藏按鈕的狀態與在途鎖在換文章時重設。
- 文章在閱讀流裡時改由 `ReadingStreamService.markRead` 標記已讀，列表與未讀數立即更新（沿用它的樂觀更新與回滾）；不在閱讀流裡的文章照舊。

### 沒做的事

- 只走已載入的頁面；走到最後一篇時不會自動載入下一頁，回到列表時閱讀流自己會載。
- 搜尋、收藏與來源頁沒有上一篇／下一篇；它們的列表狀態在元件裡，閱讀頁拿不到。
- 「隱藏已讀」是閱讀流元件自己的顯示篩選，閱讀頁照完整列表的順序走。

### 驗證

- 前端 `ng test` 全部通過（新增五項：顯示前後篇並以 replaceUrl 導覽、`j`／`k` 與輸入框／修飾鍵、不在閱讀流或未登入時不顯示、已讀經由閱讀流標記、路由切換重新載入並丟掉晚到的舊回應）；`ng build` 通過（initial total 410.33 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段八十二：每日閱讀頁改用 Offbeat 元件，token 更新不再清空頁面（PR #144，2026-12-22）

### 為什麼

每日閱讀頁是全站唯一沒用 Offbeat 元件庫的頁面：裸 `h1`、行內樣式、沒有 OnPush，摘要直接輸出，舊資料留下的 HTML 標籤會以文字整段顯示。更實際的問題是載入 effect 以 session 物件為鍵，Supabase 每次更新 token 都會換一個 session 物件，頁面就被清空重抓，正在下載的個人 RSS 也被取消。

### 做了什麼

- effect 改以使用者 id 為鍵（與收藏、我的訂閱等頁面相同），同一個讀者的 token 更新不再重抓或取消 RSS 下載；換帳號與登出照舊清空並取消在途請求。
- 改用 `ob-page-header`、`ob-list-row`、`ob-loading`、`ob-error`（含重試）、`ob-empty`，樣式移到 SCSS 並只用語意 token；OnPush。
- 新增前一天／後一天按鈕，日期欄位設 `max`，不能選到未來；日期以 UTC 計算字串，換日光節約時間不會跳日或重複。
- 摘要以 `stripHtml` 轉成純文字預覽（最多兩行），來源名稱以等寬小字顯示；沒有文章時提供前往我的閱讀的按鈕。

### 沒做的事

- 時區仍是自由輸入欄位（預設瀏覽器時區），沒有做成下拉選單。
- 後端 `/me/digest` 沒有變動。

### 驗證

- 前端 `ng test` 全部通過（新增三項：token 更新不重抓也不取消 RSS、日期切換含閏年與不超過今天、列表純文字預覽與第三方標題不當 HTML）；`ng build` 通過（initial total 410.33 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段八十三：猜你喜歡加上「不喜歡」與快捷鍵（PR #145，2026-12-22）

### 為什麼

推薦邏輯與 `RecommendationService` 早就支援三種回饋：喜歡、不喜歡（明確負面，降低同類別與標籤）、跳過（只是短期降權）。但卡片只有「喜歡」與「跳過」兩個按鈕，讀者真的不想再看到某類來源時只能跳過，這類來源的類別與標籤不會被扣分，過一陣子又會推回來。

### 做了什麼

- 卡片加上「不喜歡」按鈕，呼叫既有的 `RecommendationService.dislike()`，同樣推進到下一張。
- 加上快捷鍵：`l` 喜歡、`d` 不喜歡、`x` 跳過、`o` 看詳細；在輸入框裡、按著修飾鍵、讀取中、冷卻中或錯誤時不作用。按鈕的 title 標出快捷鍵，卡片下方一行說明不喜歡與跳過的差別。

### 沒做的事

- 沒有改後端評分或回饋 API。
- 不喜歡之後沒有「復原」按鈕；讀者之後在來源頁按喜歡會覆蓋同一筆回饋（每人每個來源只留最新立場）。

### 驗證

- 前端 `ng test` 全部通過（新增兩項：不喜歡回報正確的來源並推進、快捷鍵對應與輸入框／修飾鍵／看完後不作用）；`ng build` 通過（initial total 410.33 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段八十四：我的閱讀的篩選寫進網址，我的訂閱可以直接打開單一來源（PR #146，2026-12-22）

### 為什麼

我的閱讀的篩選（來源、資料夾、只看未讀、隱藏已讀、近期熱度）只存在元件裡。從文章按返回時元件會重建，篩選全部回到預設，讀者每讀一篇就得重新選一次來源。我的訂閱列出所有來源與資料夾，卻沒有辦法直接打開「只看這個來源」的閱讀流。

### 做了什麼

- 篩選寫進網址：`feed`、`folder`、`unread=1`、`hide=read`、`mode=heat`。頁面建立時同步讀取（`queryParamMap` 訂閱當下就會發出），第一次載入就套用，不會先載一次全部再重載；每次切換篩選以 `replaceUrl` 更新，不增加瀏覽紀錄。
- 網址在頁面還開著時改變（例如篩選中點了導覽列的「我的閱讀」）時跟著網址走；只有「隱藏已讀」不同時不重新請求，因為它只是畫面上的篩選。
- 網址裡不像 UUID 的來源或資料夾 id 直接忽略，不送到 API；近期熱度模式忽略資料夾，與原本切換模式時的行為一致。
- 我的訂閱裡每個未靜音的來源與每個資料夾多一個「閱讀」連結，打開只看它的我的閱讀。靜音的來源不會出現在閱讀流裡，所以不顯示。

### 沒做的事

- 捲動位置沒有另外保存：返回時閱讀流會重新載入第一頁，捲動還原由 Router 處理，超出第一頁的位置不保證。
- 來源頁（`/feeds/:id`）沒有加連到我的閱讀的連結。

### 驗證

- 前端 `ng test` 全部通過（新增六項：網址篩選一次載入、熱度模式忽略資料夾、不合法 id 忽略、每個篩選寫回網址、網址改變時跟隨且隱藏已讀不重載、我的訂閱只對未靜音來源顯示閱讀連結）；`ng build` 通過（initial total 410.33 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段八十五：來源頁可以直接打開這個來源的我的閱讀（PR #147，2026-12-22）

### 為什麼

上一個 PR 讓我的閱讀的篩選寫進網址，我的訂閱也有了「閱讀」連結。來源頁是另一個常見入口（從搜尋、目錄或推薦點進來），已訂閱的讀者在這裡卻只能看公開的文章列表，沒有未讀狀態篩選、沒有「全部已讀」，要回到我的閱讀再手動選來源。

### 做了什麼

- 已訂閱的來源頁在訂閱按鈕旁多一個「在我的閱讀中看」，連到 `/me/stream?feed=<id>`。未訂閱時不顯示，因為我的閱讀只包含自己的訂閱。

### 沒做的事

- 靜音中的訂閱也會顯示這個連結，但我的閱讀不列靜音來源，打開會是空的；來源頁目前讀不到靜音狀態，靜音的人通常也知道自己靜音了，所以沒有另外查詢。

### 驗證

- 前端 `ng test` 全部通過（新增一項：未訂閱不顯示、已訂閱時連結指向該來源）；`ng build` 通過（initial total 410.33 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段八十六：從文章返回我的閱讀時保留已載入的頁面（PR #148，2026-12-22）

### 為什麼

我的閱讀元件在每次進入頁面時都會重建，並從第一頁重新載入。讀者往下載入了好幾頁、點進一篇文章再返回，列表又只剩第一頁，捲動位置也就回不去了。前幾個 PR 已經讓返回回到我的閱讀、篩選寫進網址、閱讀頁經由閱讀流標記已讀，剩下的缺口就是這一個。

### 做了什麼

- `ReadingStreamService` 記錄目前第一頁對應的篩選與載入時間（載入中或失敗時清掉，換帳號時重設），提供 `hasFreshPage(filters, maxAgeMs)`。
- 我的閱讀首次載入時，若服務已有同一組篩選、五分鐘內載入的列表，就沿用全部已載入的頁面，只重新抓資料夾與未讀數；否則照舊完整載入。`r` 與重新整理按鈕一律重載。
- 已讀狀態仍是最新的：閱讀頁對在閱讀流裡的文章經由服務標記已讀（PR #143）。

### 沒做的事

- 五分鐘內在別的裝置或別的頁面造成的變化（新文章、從搜尋進去讀的已讀）要等重新整理或超過五分鐘才看得到。
- 鍵盤選取（j/k 的游標）沒有保留，返回後從頭開始。

### 驗證

- 前端 `ng test` 全部通過（新增四項：重建時沿用列表且只重抓未讀數、超過五分鐘重載、篩選必須完全相同且載入中不算、手動重新整理一律重載）；`ng build` 通過（initial total 410.33 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作與實際捲動還原（沙箱沒有瀏覽器）。

## 階段八十七：閱讀頁顯示閱讀時間，正文圖片延遲載入、外部連結開新分頁（PR #149，2026-12-22）

### 為什麼

閱讀頁直接把清理過的正文放進頁面：長文裡的每張圖都在打開時一起下載，正文裡的連結會讓讀者整頁離開，回來時已讀到的位置就不見了。讀者也看不出一篇文章大概要讀多久。

### 做了什麼

- 新指令 `ObContentLinks`（`shared/content-links.ts`）：放在 `[innerHTML]` 的同一個元素上，渲染後替圖片與 iframe 加 `loading="lazy"`（圖片另加 `decoding="async"`），替絕對的 http(s) 連結加 `target="_blank"` 與 `rel="noopener noreferrer"`；頁內錨點與相對連結不動。只設屬性，不解析也不插入標記，sanitizer 的輸出仍是頁面上唯一的內容。閱讀頁與離線閱讀頁都套用；內容換篇時重新處理。
- 新函式 `readingMinutes()`（`shared/reading-time.ts`）：中日韓文字依字數（每分鐘約 400 字）、其他文字依詞數（每分鐘約 220 詞）估算，最少 1 分鐘，沒有文字時不顯示。閱讀頁在作者與日期後顯示「約 N 分鐘」。
- `frontend/README.md` 的文章內容規則補上這個指令。

### 沒做的事

- 沒有改 sanitizer 或後端儲存的正文。
- 閱讀時間只是粗估，不考慮圖片與程式碼區塊。

### 驗證

- 前端 `ng test` 全部通過（新增 `readingMinutes` 四項、`decorate`／指令重新處理兩項、閱讀頁顯示閱讀時間與連結處理兩項）；`ng build` 通過（initial total 412.16 kB，多 1.8 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段八十八：我的閱讀可以直接把文章加入稍後讀（PR #150，2026-12-22）

### 為什麼

我的閱讀是快速瀏覽標題的地方，看到想晚點讀的文章，卻得先點進閱讀頁才能按「稍後讀」，進去又會被標成已讀。這讓「先挑、晚點讀」的用法很不順。

### 做了什麼

- 每列多一個「加入稍後讀」按鈕，快捷鍵 `s` 套用在 j/k 選取的文章，快捷鍵說明同步列出。呼叫既有的 `POST /me/bookmarks`（upsert），不會把文章標成已讀。
- 加入成功後該列的圖示變成實心並停用，顯示「已加入稍後讀」；在途中重複按不會重送，失敗時提示並可再試。換帳號或登出時清掉這頁的標記，晚到的成功回應不會標到新帳號的列上。

### 沒做的事

- 閱讀流的資料沒有收藏狀態（三支閱讀流函式的回傳欄位不變），所以只標出在這頁加入的文章；在別處已加入的文章仍顯示可按，再按一次是無害的 upsert。
- 沒有在列表上移除稍後讀；移除仍在收藏頁或閱讀頁做。

### 驗證

- 前端 `ng test` 全部通過（新增三項：只送一次並標記該列、失敗後可再試、`s` 套用在選取的文章）；`ng build` 通過（initial total 412.16 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段八十九：搜尋結果醒目標示命中的字詞（PR #151，2026-12-22）

### 為什麼

搜尋 API 的片段由 PostgreSQL `ts_headline` 產生，命中的字詞前後已經有 `<b>…</b>`。前端一直把片段丟進 `stripHtml`，標記跟著被移掉，結果列表看不出這筆為什麼符合，長文的片段尤其難判斷。

### 做了什麼

- 新函式 `highlightSegments()`（`shared/highlight.ts`）把片段拆成一般文字與命中字詞；其他像標籤的殘留丟掉、HTML entity 解碼（與 `stripHtml` 相同，沿用匯出的 `decodeEntities`），空白收成一個但保留片段邊緣的空白，英文不會黏在一起、中文也不會多出空格。
- 文章與來源兩個分頁的結果改以 `@for` 插值輸出，命中字詞包在 `<mark>`（`--accent-soft` 底、`--text-strong` 字），從不使用 `[innerHTML]`；沒有片段時照舊顯示摘要預覽。

### 沒做的事

- 沒有改後端的 `ts_headline` 參數或回傳格式。
- 原文本身若含有字面的 `<b>` 文字（解碼後），會被當成命中標記；這需要來源把 `&lt;b&gt;` 寫在內文裡，實務上很少見。

### 驗證

- 前端 `ng test` 全部通過（`highlightSegments` 三項：英文空白、中文、其他標籤／entity／空值；搜尋頁一項：`<mark>` 只包命中字詞、`<i>` 不被渲染成元素）；`ng build` 通過（initial total 412.16 kB）；`scripts/check_docs.py` 通過。
- 只改前端；未驗證：瀏覽器實際操作（沙箱沒有瀏覽器）。

## 階段九十：CHANGELOG 歸檔階段五十一～七十（PR #152，2026-12-22）

### 為什麼

`docs/CHANGELOG.md` 開頭的規則是只保留最近兩個十位段，跨入新十位段時把最舊的一段搬到歸檔。寫下階段七十一與八十一時都沒有搬，本檔仍從階段五十一開始，比規則多了兩段。這個條目是第一個「九十」段的階段，所以保留七十一起的兩段。

### 做了什麼

- 階段五十一～六十搬到 `changelog-archive/stages-51-60.md`，六十一～七十搬到 `changelog-archive/stages-61-70.md`，原文照搬，只把相對連結補上 `../`。
- 開頭說明改為「目前為階段七十一起」，下次的例子改為寫下階段九十一時搬七十一～八十；歸檔索引加上兩筆。

### 沒做的事

- 沒有改寫任何舊條目的內容。

### 驗證

- `scripts/check_docs.py` 通過（歸檔裡的相對連結都存在）。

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
