# 變更紀錄歸檔：階段七十一～八十

原文搬移自 [CHANGELOG.md](../CHANGELOG.md)，僅調整相對連結。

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
