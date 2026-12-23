# 安全加固紀錄

PR #14–#21（2026-07-23 ~ 07-30）是一連串安全與正確性修補，來源是同一個「持續改善專案」的排程任務，
每筆各自獨立、都有回歸測試。這份文件把「修了什麼、為什麼會發生、現在的防線長怎樣」記在一起，
避免同類問題再被引入。

---

## 逐筆紀錄

### #14 — PostgREST filter 注入 + N+1 upsert（07-23）

- **問題**：`GET /api/feeds?search=` 與 `GET /api/recommendations` 直接把使用者輸入插進 PostgREST 的 `.or_()` filter 字串。PostgREST 的 filter 語法把 `,` `(` `)` 當結構字元，所以精心構造的 `search`，或（透過 `PUT /me/preferences` 完全可控、當時無長度限制的）`preferred_categories` 條目，可以附加額外的 filter 條件而不只是比對文字。
- **修法**：
  - 新增 `backend/utils.py::escape_postgrest_literal()`（依 PostgREST 的 quoted-literal 規則加引號並轉義），用於 feeds 搜尋。
  - `recommendations.py` 的分類條件從手拼 `.or_()` 改為 `.in_("category", [...])`，完全避開字串插值。
  - `UserPreferences.preferred_categories` / `preferred_languages` 各限 50 筆（縱深防禦）。
- **附帶**：`discover.py` 的 `/discover/import` 與 `admin.py` 的 refresh 原本每篇文章一次 `upsert()` HTTP round trip（50 篇 = 50 次循序請求）。抽成 `services/articles.py::upsert_articles()`，先依 URL 去重（同批重複 URL 會讓 Postgres 拋 `ON CONFLICT DO UPDATE command cannot affect row a second time`），再以 200 篇為一批 upsert。

### #15 — SSRF 守門沒裝在會落庫的端點（07-24）

- **問題**：`services/feed_discovery.py` 有私網 / loopback / link-local 的 host 守門（`_is_safe_host`），但只接在候選探索端點 `POST /discover`。真正**抓取並持久化**的端點都沒呼叫它：`POST /discover/import`（免認證）、`POST /admin/feeds/from-url`、`PATCH /admin/feeds/{id}/refresh`、`POST /me/import/opml`。任何 client 可以指向內部位址（例如雲端 metadata IP `169.254.169.254`），伺服器會去抓；若回應解析得出 RSS/Atom，還會寫進公開的 `feeds` 表。
- **修法**：守門改名為公開的 `services.feed_discovery.validate_fetch_url`，在每個直接呼叫 `fetch_and_parse()` 的地方之前呼叫。OPML 匯入逐 outline 套用（被拒的進既有 `failed` 清單，不讓整個請求失敗），並把單次請求處理的 outline 上限訂為 200（原本無上限且循序抓取）。同時停止把抓取失敗的原始例外文字回傳給 client（會洩漏內部主機名與錯誤成因）。
- **附帶**：`docker-compose.yml` 的 api 服務 `environment:` 漏了 `SUPABASE_JWT_SECRET`，而 `.env.example` 與 `scripts/gen_env.py` 早就要求它 —— 缺這個會讓 `auth._verify_token` 對每個請求丟 500。
- **後續修補（同 PR review）**：重新驗證 redirect 目標，補上經由轉址繞過守門的缺口。

### #16 — `fetch_and_parse` 無上限緩衝回應（07-25）

- **問題**：`backend/rss_parser.py::fetch_and_parse` 是所有真實 feed 匯入路徑實際使用的函式（discover import、admin refresh / from-url、OPML 匯入），它直接 `client.get()` 並把整個 response body 讀進記憶體，**沒有大小上限** —— 而 `services/feed_discovery._fetch` 早就有串流 + 5 MiB 上限。一個通過 SSRF 守門的公開主機只要回傳超大 body，就是直接的記憶體耗盡向量。
- **修法**：`feed_discovery._fetch` 改名為公開的 `fetch_with_cap`，讓 `fetch_and_parse` 委派給它，兩條路徑共用同一份「串流 + byte cap + redirect 重驗」實作，不再各寫一份而漸行漸遠。加上回歸測試 `test_fetch_and_parse_rejects_oversized_response`。
- **附帶**：`DiscoverRequest.url` / `DiscoverImportRequest.feed_url` 加 `max_length=2048`；admin 列表端點的 `limit` 加上界。

### #17 — 全站沒有 request body 上限（07-26）

- **問題**：FastAPI / Starlette 會在任何 route 或 pydantic 驗證執行**之前**就把 request body 完整緩衝進記憶體。#14–#16 加的欄位長度限制都是在那之後才生效。也就是說任何 JSON POST 端點——包含公開免認證的 `POST /api/discover`、`POST /api/discover/import`——完全沒有 payload 大小限制。
- **修法**：`backend/main.py` 新增 `MaxBodySizeMiddleware`，在讀 body 之前檢查 `Content-Length`，超過 `MAX_REQUEST_BODY_BYTES`（6 MiB，比 OPML 的 5 MiB 上限寬鬆，不影響正常匯入）直接回 `413`。註冊在 `CORSMiddleware` **之後**，因此是最外層（Starlette 先執行最後加入的 middleware），在 CORS 與路由做任何事之前就擋掉。
- **已知限制（#27 已修）**：只檢查 `Content-Length` header，涵蓋一般 JSON / multipart client；以 chunked transfer-encoding 串流且不帶 `Content-Length` 的請求不在此檢查範圍。

### #18 — 公開探索端點沒有 rate limit（07-27）

- **問題**：`POST /api/discover` 與 `/api/discover/import` 公開免認證，每次都會對 client 指定的 URL 發出外連請求。SSRF 守門管得住「打去哪」，管不住「打多少」——可以無限迴圈呼叫，把伺服器當成免費的網路掃描器 / 放大器。
- **修法**：`backend/rate_limit.py` —— process 內的 sliding window 限流器（每 IP 每端點 20 requests / 60s），以 FastAPI dependency factory `rate_limit(name)` 提供，沿用 `routers/admin.py::_require_api_key` 的既有模式。兩個端點透過 `dependencies=[Depends(rate_limit(...))]` 掛上，在 route 邏輯與 DB 存取之前生效。刻意做成 process-local（`dict` / `deque`，不用 Redis）：compose 只跑單一後端容器，分散式限流是沒用的複雜度。
- **後續修補（同 PR review）**：
  - 阻止 `X-Forwarded-For` 偽造。`main.py` 加 `ProxyHeadersMiddleware(trusted_hosts="*")`，因為 compose 不對外發布 api 的 port，唯一可能的 peer 就是 nginx；`frontend/nginx.conf` 用 `proxy_set_header X-Forwarded-For $remote_addr`（**不是** `$proxy_add_x_forwarded_for`，後者會把 client 自己帶的值串在前面）。缺這組設定時，每個請求看到的 client 都是 nginx 容器位址，限流會把所有真實使用者算成同一人。
  - 限流器記憶體上界：`MAX_TRACKED_CLIENTS = 10_000`。

### #19 — OPML 上傳的 XML entity expansion（07-28）

- **問題**：`POST /api/me/import/opml` 用原生 `xml.etree.ElementTree.fromstring()` 解析不可信上傳，未關閉 DTD entity 宣告與外部 entity 參照。任何登入使用者（此端點只要有效 bearer token，無需特殊權限）可上傳一個小小的 billion-laughs `DOCTYPE` 檔案耗盡單一後端容器的記憶體 / CPU，或嘗試 XXE。
- **修法**：改用 `defusedxml.ElementTree.fromstring`（預設 `forbid_entities=True`、`forbid_external=True`），直接拒絕並拋 `DefusedXmlException`。

### #20 — `.single()` 讓「查不到」變成 500（07-29）

- **問題**：`GET /api/feeds/{id}`、`GET /api/articles/{id}` 與 admin 的 `archive` / `unarchive` / `refresh` 都用 `.select(...).eq("id", ...).single().execute()`，再 `if not result.data: raise HTTPException(404)`。對真實的 supabase / postgrest-py client 而言那是死碼：`.single()` 送 `Accept: application/vnd.pgrst.object+json`，0 筆命中時 PostgREST 回 `406`（`PGRST116`），postgrest-py 對非 2xx 一律拋 `APIError`，永遠不會以 `data=None` 正常返回。`main.py` 沒有對應的 exception handler，於是變成未處理的 `500`。
- **重現**：對任何格式合法但不存在的 UUID 打 `GET /api/feeds/{uuid}` → 500 而非 404，公開端點無需認證即可觸發。
- **修法**：5 處全部改為 `.maybe_single()`（0 筆時回 `data=None` 不拋錯），既有的 404 分支才真正可達。加上回歸測試斷言 not-found 路徑呼叫 `.maybe_single()` 且從不呼叫 `.single()`——原本的測試用裸 `MagicMock()` 當 db，兩種方法都會靜默通過，抓不到這個 bug。
- **後續修補（同 PR review）**：`maybe_single()` 有可能回傳裸 `None` 而非 `data=None` 的物件，一併防守。

### #21 — 遠端 feed XML 的 entity expansion（07-30）

- **問題**：`rss_parser.parse_feed()` 仍用原生 `xml.etree.ElementTree.fromstring` 解析遠端抓來的 RSS / Atom。#19 修掉了 OPML 上傳的同一個漏洞類別，但 feed 解析器本身（`fetch_and_parse()` 與 `discover_feeds()` 使用）被漏掉了。
- **嚴重度高於 #19**：OPML 上傳需要認證，feed 解析卻可經由完全公開的 `/api/discover` 觸發。任何匿名呼叫者都能指向自己控制的 feed URL 供應 billion-laughs payload。既有的 SSRF 守門與下載 byte cap 都幫不上——cap 限制的是**下載**的位元組數，不是 entity 展開**後**的大小。
- **修法**：改用 `defusedxml` 的 `fromstring`（已是專案依賴，`routers/opml.py` 已用同樣 import 形式），並把 `xml.etree.ElementTree.ParseError` 與 `defusedxml.common.DefusedXmlException` 都正規化成 `ValueError`。這順帶補掉第二個潛在缺口：`services/feed_discovery.py` 的 `discover_feeds` / `_validate_feed` 只 `except ValueError`（預期「不是合法 feed」以此形式浮現），但格式錯誤的 XML 原本拋的是未被攔截的 `ET.ParseError`（`SyntaxError` 子類，不是 `ValueError`），會以未處理例外的形式穿過公開的 `/api/discover`。

### #22 — discover 候選連結未經 SSRF 驗證（07-30）

- **問題**：`discover_feeds()` 對使用者給的 URL 呼叫了 `validate_fetch_url()`，但從那個頁面 HTML 抽出來的候選 feed 連結沒有。`_extract_feed_links()` 用 `urljoin(base_url, href)` 產生候選，絕對路徑的 `href` 會直接覆蓋 base，因此可以指向任何位址；`_validate_feed()` 再把它交給 `fetch_with_cap()`，而後者當時只驗證 **redirect hop**，不驗證初始 URL。
- **嚴重度**：`/api/discover` 公開免認證。攻擊者只要架一個正常的公開頁面，內含
  `<link rel="alternate" type="application/rss+xml" href="http://169.254.169.254/latest/meta-data/">`，伺服器就會去請求那個內部位址。#15 修的是「呼叫端忘記守門」，這次是「守門位置不對」——連結不是使用者打的，是遠端內容給的。
- **修法**：把守門移到唯一的抓取瓶頸點，`fetch_with_cap()` 對**初始 URL 與每個 redirect hop** 都跑 `validate_fetch_url()`，而不再依賴每個呼叫端各自記得。重複驗證一個已驗證過的 URL 只多一次 DNS 查詢。
- **測試**：`test_discover_feeds_rejects_private_alternate_link` 斷言 `MockTransport` 從未收到往 `169.254.169.254` 的請求（修法前這個測試會失敗，實際觀察到該請求）。
- **附帶**：`MAX_HTML_BYTES`（2 MiB）從未被任何程式碼引用——`discover_feeds` 的第一次抓取一律用 `MAX_FEED_BYTES`。這個常數是死碼，卻讓人以為有一道 2 MiB 的 HTML 上限。已刪除，文件改為記載實際的單一 5 MiB 上限。
- **已知限制：DNS rebinding 仍可繞過守門（#25 已修）**。`_is_safe_host()` 用 `socket.getaddrinfo()` 解析主機名做判斷，但接下來 `client.stream()` 連線時 httpx 會**獨立再解析一次**。攻擊者控制的 domain 可以在驗證那次回公開 IP、在連線那次回 `169.254.169.254` 之類的位址（短 TTL 或多筆 A 記錄輪替），於是 `/api/discover` 這條公開免認證路徑仍可能發出內部請求。
  這是 check-then-fetch 這種守門形式的固有弱點，從 #15 引入守門起就存在，不是這次改動造成的。真正關掉的做法是 pin-and-connect：解析一次、只連到那個已驗證的 IP，同時保留原始 hostname 給 HTTP `Host` 標頭與 TLS SNI（httpx 自訂 transport + `sni_hostname` request extension）。`services/feed_discovery.py::PinnedTransport` 在 #25 落地了這個修法，細節見 SECURITY.md 的 #25 條目。

### #24 — 自主發現：從「使用者觸發」變成「自我驅動」的外連（07-30）

主動發現新 RSS 源這個功能把對外面向的性質整個換掉了：以前每一次外連都是某個人剛剛
按下按鈕觸發的，而且吃 rate limit；現在有一個無人看管、依自己排程持續對第三方網站
發請求的迴圈。以下六點是為此做的設計與仍存在的風險。

**1. 自主放大 / 濫用**

路徑上沒有人，也沒有 `rate_limit()`（端點由 `X-API-Key` 把關，真正的量能上限是批次與
並發參數）。給運維人員自己估算流量的算式：

> 每輪 `PROBE_BATCH_SIZE`(20) × (1 robots + 1 首頁 + 最多 7 條 fallback 路徑 + N 個
> alternate link 驗證) ≈ 200 個請求。`TICK_SECONDS` 900 ⇒ 約 800 req/h，分散在約 80 個
> 不同 host 上，每個 host ≤ 0.5 req/s。

上限：`PROBE_BATCH_SIZE`、`PROBE_CONCURRENCY`(3)、`HOST_DELAY_SECONDS`(2)、
`FEED_DISCOVERY_ENABLED` **預設 false**，以及 `POST /admin/discovery/run` 在停用時回
**503**。最後這點是刻意與 `/admin/feeds/refresh-due` 不同的：refresh 的 flag 只管 worker，
因為手動刷新我們自己已經擁有的源在排程關掉時仍然合理；但對一個主動探測第三方的爬蟲，
「已停用」必須真的是停用，否則那是個運維人員在站方寫信來時無法背書的說法。

`DISCOVERY_USER_AGENT` 應帶上聯絡網址，讓被抓取的站方能找到你要求停止。已查證
`urllib.robotparser` 的 `Entry.applies_to` 只看第一個 `/` 之前的字，所以加括號註記不會
破壞 robots 的 UA 匹配。

**2. ⚠ DNS rebinding（#22 已記錄但未修的繞過）在這裡嚴重得多**

以前攻擊者要主動 POST 一個 URL 到公開端點，並吃掉 20 req/60s 的配額。現在待探測佇列是
**從第三方文章 HTML 填的**：只要讓一個連結出現在任何被收割 feed 的任何文章裡，就能讓
迴圈依自己的排程、無人看管地、最多 `PROBE_MAX_ATTEMPTS` 次去抓那個 host（每次 robots
加上最多 8 個探測請求）。那是很多次獨立的 DNS 解析，而攻擊者只需要其中一次落在內網位址；
check-then-fetch 的窗口在每個請求的每個 hop 都會重新打開。

過渡緩解（都不足以關掉這個洞，只是縮小它）：

- 待探測佇列的 host 有唯一性，同一個 host 不會被反覆排入；
- 解析到私有位址記為失敗，3 次後 `exhausted`；
- `normalize_host()` 在**寫進資料庫之前**就拒絕 IP literal、無點 host 與
  `.local` / `.internal` / `.onion` 等保留 TLD；
- 整個迴圈預設關閉。

**這提高了 pin-and-connect 修法的優先度。建議在任何環境把 `FEED_DISCOVERY_ENABLED`
設為 true 之前先落地那個修法**（解析一次、只連到那個已驗證的 IP，同時保留原始 hostname
給 `Host` 標頭與 TLS SNI）。

**3. 待探測佇列無限膨脹**

一個灌水 feed 每篇 500 個 anchor × 20 篇文章就能排入上千個 host，而每個被探測的 host 又
可能產出約 7 個候選。上限：`HARVEST_MAX_LINKS_PER_FEED`(200，單一 feed 每輪貢獻的網域數)、
`MAX_ANCHORS_PER_DOC`(500)、`MAX_HARVEST_HTML_BYTES`(512 KiB，單篇實際解析的量)、
`MAX_OPML_FEEDS_PER_SOURCE`(500)、`MAX_FRONTIER_SIZE`(50k pending —— 超過後仍累積既有目標
的證據但不再新增目標)、`discovery_targets.url` 的 UNIQUE，以及終態列會離開 partial index。

清理指令見 [FEATURES.md 第 5 節](FEATURES.md)。候選是 `ON DELETE SET NULL` 參照待探測列，
所以刪除終態列不會毀掉審核歷史（尤其是拒絕紀錄）。

**4. denylist 被 redirect 繞過（本次修掉）**

denylist 套用在我們收割到的 host 上，但 `fetch_with_cap_response()` 會跟隨最多 5 次
redirect，而本次改動前每個 hop 只重跑私有位址檢查。於是 `blog.example.com` 可以 302 到
`facebook.com`，任何不在清單上的短網址可以轉去任何地方。

修法是新的 `allow_url` hook：choke point 對**初始 URL 與每個 hop** 都評估一次，且順序在
`validate_fetch_url()` 之後 —— 政策層疊在安全邊界之上，不是取代它。這是 #22 同一個教訓
換個地方出現：**檢查放在唯一的瓶頸點，不要放在各 call site**，因為 call site 會被漏掉，
而 5 次 redirect 等於 5 次逃脫機會。

**4b. 入庫覆寫既有 feed 的 metadata**

候選在佇列裡等待期間，同一個 feed URL 可能已被手動、由擴充或由 OPML 匯入。初版的入庫是
無條件 `upsert(on_conflict="url")`，於是一次無害的重複核准就會把人工整理過的標題、網站、
分類與標籤，換成抓來的值與這次呼叫的空白預設。改為先查再寫：已存在就只把候選標成
`imported` 並指向既有列，一個欄位都不動。

**5. 儲存不受信任的第三方標題 / URL**

候選的 `title` 與 `website_url` 來自遠端 HTML/XML，核准後會進到 `feeds.title` —— 一張
**公開、全世界可讀**的表（004 的 read policy），由 Angular 渲染給每個訪客。Angular 預設會
轉義插值，那處理掉了標記；這裡要處理的是轉義處理不了的東西：

- `sanitize_text()` 移除 C0/C1 控制字元、零寬字元與 **bidi override**。標題裡的 bidi
  override 能在審核者眼前把網域視覺反轉，於是按下核准的人看到的和實際存下的不是同一個
  東西。長度截斷到 200。
- `sanitize_http_url()` 強制 http(s) scheme，讓 `javascript:` 永遠進不了資料庫，更不會
  進到 href。
- 審核 UI **只用插值，絕不 `[innerHTML]`**，而且把我們自己正規化出來的 `source_host`
  顯示在標題**旁邊**，讓偽裝的標題騙不到人。

（既有、面積大得多、不在本次範圍：`article-reader.html` 的 `a.content` 用了
`[innerHTML]`。）

**6. robots / 禮貌性**

預設開啟，且**三個對外階段都套政策**：blogroll 一跳、目錄頁抓取、以及探測。政策由
`services/crawl_policy.py::make_gate()` 產生後傳進 choke point —— 初版只在探測階段掛了政策，
於是另外兩個階段在 `RESPECT_ROBOTS=true` 之下照樣裸奔，正是規則 9 想防的那種「各 call site
各寫一份就會漏」。現在建立政策與使用政策分開，新增階段漏不掉。

**denylist 只套在探測階段。** 收割與目錄讀的是我們自己選的地方（管理員設定的目錄頁、已在
catalog 裡的 feed 的首頁），而 denylist 回答的是「這個 host 值得被收錄成部落格嗎」—— 對
「要從哪裡讀清單」是錯的問題，而且套上去會永久擋死預設目錄清單（它就放在 github.com）。
這兩個階段仍過 URL 形狀檢查與 robots，它們抽出來的連結也照常過 denylist。

RFC 9309 語義：4xx ⇒ 全允許、5xx ⇒ 全拒絕、不可達 ⇒ 拒絕。`Crawl-delay` 尊重但夾在 30 秒 ——
一句 `Crawl-delay: 86400` 不能釘住一個探測槽位一整天。robots.txt 走同一個有 SSRF gate 與
位元組上限的 choke point；**絕不呼叫 `RobotFileParser.read()`**，它會自己 `urlopen` 並繞過
上述全部（已加測試釘住）。cache 有界（2000 origin、LRU）且有 TTL（1 小時），理由同
`rate_limit.py::MAX_TRACKED_CLIENTS`。

「不准」分成永久與暫時兩種，`RobotsDecision.transient` 帶這個資訊：解析出的 `Disallow` 是
站台叫我們別來（終態），而 5xx 或不可達只是站台此刻壞了（退避重試）。兩者混為一談的話，
一次短暫的 503 就會讓那個目標被永久歸檔，站台修好也不會再被看一眼。

`FEED_DISCOVERY_RESPECT_ROBOTS=false` 是給爬自己財產的運維人員用的，合規責任由你自負；
另外它會移除「站台是否可達」的信號，讓重試判斷變粗糙（見 FEATURES.md 第 2c 節的決策表）。

**另外兩點**

- 四張新表開 RLS 但**刻意不建任何 policy**，連 SELECT 都沒有 —— anon key 洩漏也無法列舉
  待探測佇列或候選清單。誰連到誰是 scraping 敏感資料。
- 本次設計刻意讓第三方字串完全不進 PostgREST filter：host 集合都從我們自己的列在記憶體裡
  建（`HostIndex`），候選查詢逐 URL 用 `.eq(...).maybe_single()` 而不是一次 `.in_(...)`。
  **相關的既存暴露，本次未改，記為後續**：`routers/discover.py:41` 把遠端 HTML 抽出的 URL
  直接餵進 `.in_("url", feed_urls)`。（已於 #25 修掉，改為同樣的逐 URL `.eq(...).maybe_single()`。）

### #25 — pin-and-connect：DNS rebinding 的 check-then-fetch 缺口（07-30）

- **問題**：`validate_fetch_url()`（`socket.getaddrinfo()`）與實際的 `client.stream()` 連線各自獨立解析同一個 hostname。#22 記載的已知限制、#24 第 2 點標記為「應優先修」的正是這個 check-then-fetch 窗口：攻擊者控制的 domain 可以用短 TTL 或多筆 A 記錄，讓驗證那次解析回公開 IP、連線那次解析回 `169.254.169.254`（或任何內網位址）。#24 上線後風險更高——待探測佇列從第三方文章 HTML 自動填入，不再需要攻擊者主動打 API。
- **修法**：在傳輸層而非呼叫端修。新增 `services/feed_discovery.py::PinnedTransport`（`httpx.AsyncHTTPTransport` 的子類）：`handle_async_request()` 對 `request.url.host` 做**單次** `socket.getaddrinfo()`（`_resolve_pinned_ips()`），驗證解析出的**每一筆**位址都不是 private / loopback / link-local / multicast / reserved（與 `_is_safe_host()` 同樣保守——任何一筆不安全就整個拒絕，不是只挑安全的那筆連），再把連線目標換成驗證過的 IP，同時把原始 hostname 塞進 `extensions["sni_hostname"]` 供 TLS SNI 使用（`Host` 標頭已在 httpx 組請求時就用原始 hostname 設好，不受影響）。新增 `ssrf_safe_client()` 工廠函式，是全專案唯一該用來建構會抓外部 URL 的 `AsyncClient` 的地方；6 個既有的 `httpx.AsyncClient(...)` 建構點（`feed_discovery.discover_feeds`、`rss_parser.fetch_and_parse` / `fetch_and_parse_conditional`、`robots._fetch`、`directory_sources._fetch`、`link_harvest._fetch_blogroll`）全部改用它——單一工廠而非逐一手改 call site，是規則 9 同一個教訓。
- **`validate_fetch_url()` / `_is_safe_host()` 本身不動**：既有的 check-then-fetch 語意保留在呼叫端（仍然是 `allow_url` 政策層跑之前的第一道門），新的傳輸層解析是**第二道獨立的門**，決定的是真正的連線目標——兩道門之間不再有「驗證用一個 IP、連線用另一個 IP」的落差，因為傳輸層自己的解析結果就是它自己拿去連線的那個。
- **已知限制**：`_resolve_pinned_ips()` 每次呼叫只解析一次，但 `fetch_with_cap_response()` 對每個 redirect hop 都會重新進入這個傳輸層（每個 hop 都是新的一次 `client.stream()` 呼叫），所以每個 hop 各自有自己的單次解析——這是預期行為，不是遺漏。
- **附帶修掉 `routers/discover.py:41`**（#24 附帶記錄的既存暴露，當時未改）：`feed_url` 是從遠端 HTML 的 `<link rel="alternate">` 抽出的第三方字串，原本整批塞進 `.in_("url", feed_urls)`，與 #14 修的 `.or_()` 注入同一類問題（只是經由 `.in_()` 的 list 序列化而非手拼字串）。改為逐一 `.eq("url", feed_url).maybe_single()`，match `services/discovery_candidates.py` 既有的作法，第三方字串完全不進 PostgREST filter 語法。
- **PR review（自動化 code review，九輪）抓出十二個問題，同一輪補上**：

  第一輪：

  1. **P1 — 連線池的 key 被換成了 IP**。`PinnedTransport` 把 `request.url.host` 換成解析出的 IP 再交給底層 transport，這連帶讓 httpcore 的連線池 key 也變成那個 IP。兩個**不同的原始 hostname**如果剛好指到同一個共用主機 / CDN IP（同 IP、不同租戶），就會在池裡撞在一起——第二個 hostname 的請求可能被送進一條「TLS session 是用第一個 hostname 的 SNI 建立的」既有連線，等於繞過了以 hostname 為單位的 TLS 身分驗證。修法：`ssrf_safe_client()` 把 `PinnedTransport(limits=httpx.Limits(max_keepalive_connections=0))` 接上——關掉 keep-alive 重用後，沒有連線會活過它服務的那一個請求，池裡不會留下任何東西可以撞。（`limits` 必須傳進 `PinnedTransport(...)` 建構子本身，不能傳給 `httpx.AsyncClient(**kwargs)`——一旦 `transport` 是明確給的，`AsyncClient` 會完全略過 `limits`／`verify`／`cert`／`http2`／`proxy` 這些參數，只有它自己組預設 transport 時才會套用；這是實作時另外抓到的一個坑，記在 `ssrf_safe_client()` 的 docstring 裡。）
  2. **P1 — `routers/discover.py` 的逐 URL 查詢沒有上限**。把 `.in_()` 改成逐 URL `.eq().maybe_single()` 解決了 filter 注入，但候選數量本身沒有上限——`_extract_feed_links()` 對 `<link rel="alternate">` 的掃描不設限，惡意頁面可以塞進成千上萬個宣告，讓公開免認證的 `/api/discover` 一次觸發同樣多次的驗證抓取（`discover_feeds()` 既有行為）加上（本次新增的）DB 查詢。第一輪修法是 `soup.find_all("link", limit=...)`（見下方第二輪第 4 點，這個做法本身又被抓出問題，第二輪換掉了）。
  3. **P2 — 只取第一筆解析位址會丟失 dual-stack 的 fallback**。未 pin 之前，httpx/httpcore 的預設連線邏輯會依序嘗試 `getaddrinfo()` 回傳的每一筆位址；只回傳 `ips[0]` 等於拿掉了這個 fallback——例如某環境 IPv6 實際不通但仍解析得出 AAAA，若那筆剛好排在前面，抓取會直接失敗而不會退回還可用的 IPv4。修法：`_resolve_pinned_ip()` 改名 `_resolve_pinned_ips()`，回傳**全部**驗證過的位址（驗證邏輯不變：任何一筆不安全就整個拒絕）；`PinnedTransport.handle_async_request()` 依序嘗試，只有連線層失敗才換下一筆重試（見第二輪第 5 點——第一輪只接 `httpx.ConnectError` 沒接對）。全站每個請求都是不帶 body 的 GET（見 `fetch_with_cap_response`），重試沿用同一個 `Request` 物件是安全的——沒有已被消耗一部分的 request stream 需要顧慮。

  第二輪（對第一輪修法的 review）：

  4. **P2 — 用 `find_all("link", limit=50)` 限制掃描數，會在真正的 feed 宣告前就停手**。BeautifulSoup 用 `"html.parser"` 解析時，整份文件（已受 `MAX_FEED_BYTES` 位元組上限約束）在 `find_all` 執行前就已經全部解析進記憶體——`limit=` 只影響回傳幾個元素，不影響解析成本，所以拿它限制掃描數量並沒有真的省到什麼，卻會讓一個 `<head>` 裡有 50 個以上 stylesheet / icon / preload 之類無關 `<link>` 標籤、真正 feed 宣告排在更後面的正常頁面，直接漏掉那個宣告。修法：把 cap 從「掃描的 `<link>` 標籤數」改成「篩選後、符合 `rel="alternate"` 且是 feed content-type 的候選數」——迴圈照樣跑過所有標籤（便宜，反正已經解析好了），只在候選數蒐集到 `MAX_FEED_LINK_CANDIDATES` 時才 `break`，惡意頁面全部標籤都合格的最壞情況仍然一樣被限制住。
  5. **P2 — 位址 fallback 沒接住連線逾時**。`PinnedTransport` 第一輪只 `except httpx.ConnectError`，但 `httpx.ConnectTimeout` 不是 `ConnectError` 的子類——兩者是 `httpx.TransportError` 下的兩個平行分支（`TimeoutException` vs `NetworkError`），不是父子關係。而「封包被默默丟棄」（逾時）其實比「立刻拒絕連線」更是「這條路由實際不通」（例如壞掉的 IPv6）在真實世界最常見的樣子，第一輪的 fallback 因此漏接了它原本要解決的那個情境裡最典型的失敗形態。修法：`except (httpx.ConnectError, httpx.ConnectTimeout)`。

  第三輪（對第二輪修法本身又抓出的問題）：

  6. **P1 — 位址 fallback 沒有共用一個 deadline，攻擊者可用 DNS answer 放大單次請求耗時**。`PinnedTransport` 依序嘗試每個驗證過的位址，但每次呼叫底層 transport 都拿到**完整**的連線逾時設定——沒有東西在嘗試之間遞減剩餘時間。惡意 DNS 可以讓一個 hostname 解析出一長串「公開但打不通」的位址（都通過 SSRF 檢查，因為每個都是真正的公開 IP，只是連不上），一次公開免認證的 `/api/discover` 請求就可能被拖到約「位址數 × 逾時秒數」那麼久——比 pin 之前的行為差。真正正確的修法是共用一個 deadline、逐次遞減每次嘗試分到的剩餘時間，但那需要正確組出 httpx 內部 `timeout` extension 的 dict 形狀，這個 sandbox 沒有網路能裝 httpx 對著真正的函式庫驗證，做錯的後果是每個請求的逾時設定被默默弄壞（比現在這個問題更糟，而且無聲無息）。改採風險小很多的作法：新增 `MAX_PINNED_CONNECT_ATTEMPTS = 2`，最多只嘗試前兩筆驗證過的位址——涵蓋這個 fallback 原本要處理的現實情境（一筆 AAAA、一筆 A），把最壞情況的放大倍率從「攻擊者控制的任意位址數」壓到一個固定的小常數。

  第四輪（對第三輪修法本身又抓出的問題）：

  7. **P2 — 位址上限的截斷沒有顧到位址族**。第三輪的 `ips[:MAX_PINNED_CONNECT_ATTEMPTS]` 是照 `getaddrinfo()` 回傳順序直接截斷——如果一個 resolver 對同一個 hostname 回傳兩筆以上 AAAA 記錄、排在唯一一筆 A 記錄前面，兩個嘗試名額會被 IPv6 佔滿，在 IPv6 實際不通的環境裡，又把第 3 點（dual-stack fallback）原本要解決的情境重新弄壞一次——只是這次不是「只回傳一筆」，而是「回傳的順序讓上限截斷到同一個族」。修法：新增 `_pick_pinned_ips(ips, limit)`，依「先出現的族優先」交錯排列（例如 IPv6、IPv4、IPv6、IPv4……，各自保留族內原始順序）後再截斷，確保只要有兩個以上族存在，上限之內一定各占到至少一個名額。這是純函式、不涉及任何 httpx／httpcore 內部細節，可以在沒有網路的環境裡放心驗證正確性。

  第五輪：

  8. **P2 — 回傳前沒有還原 `request.url`**。`httpx.Client._send_single_request()` 拿到 transport 回傳的 response 後才設定 `response.request = request`，然後才用 `response.request.url` 的 host 當 cookie domain 去解析回應帶的 `Set-Cookie`——這一步發生在 `PinnedTransport.handle_async_request()` **回傳之後**，而 `request` 是同一個被本函式改過 `url` 的物件。如果回傳前沒把 `request.url` 還原成原始 hostname，Set-Cookie 就會被歸檔到那次連線用的 IP 底下；`fetch_with_cap_response()` 手動 redirect 迴圈的下一 hop 用同一個 `client`、對真正的 hostname 建立新請求時，找不到存在 IP 底下的 cookie，帶 cookie 才能過關的重新導向鏈（例如某些反爬蟲挑戰）就會在這裡斷掉。修法：整個重試迴圈包進 `try/finally`，在 `finally` 裡把 `request.url` 還原成 `original_url`——`finally` 保證在 `return`／`raise` 真正把控制權交還呼叫端之前執行，所以呼叫端（不管是拿到 response 還是抓到例外）看到的 `request.url` 永遠是原始 hostname，不會是曾經用過的 pinned IP。

  第六輪：

  9. **P2 — 明確 `transport=` 可能讓環境代理設定失效或被繞過**。`httpx.AsyncClient` 是否要走 `HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY`，取決於 `trust_env` 這個 client 層級參數——這一步和 `limits`／`verify`／`cert` 不同，**不會**因為給了明確的 `transport=` 就被跳過：`Client.__init__` 會照樣讀環境變數組出 `self._mounts`，而 `_transport_for_url()` 對命中 pattern 的 URL 一律回傳 mount 到的 proxy transport，優先於 `self._transport`（也就是 `PinnedTransport`）。這代表如果某個部署在容器／host 層級自己設了代理環境變數（Driftread 自身完全沒有文件記載或支援這件事），這次 PR 修的整個 pin-and-connect 可能在那個環境裡被靜靜繞過——因為實際命中 mount 時走的是 httpx 自己組出來的、沒有 pinning 的 proxy transport，而不是 `PinnedTransport`。修法：`ssrf_safe_client()` 補上 `trust_env=False`——`trust_env` 是唯一一個「即使給了明確 transport 仍然有效」的 client 層級參數，關掉它讓這批 fetch 完全不依賴環境代理設定，把行為變成明確、可預期的：永遠直連。這符合專案目前本來就沒有記載代理支援的現實，而不是依賴對 httpx 內部 mount 與 transport 優先順序的準確理解（這個 sandbox 沒有網路能對著真正的函式庫驗證那個細節）。

  第七輪：

  10. **P2 — `_resolve_pinned_ips()` 在事件迴圈裡做同步阻塞的 DNS 查詢**。`socket.getaddrinfo()` 是阻塞呼叫；直接在 `async def` 函式裡呼叫它並不會把控制權交還事件迴圈，而是整個卡住——不只卡住這次請求所在的 coroutine，是卡住這個 worker process 裡**所有**並發中的請求與背景迴圈，直到 DNS 查詢回來為止（或逾時）。`PinnedTransport.handle_async_request()` 對每個候選 feed 連結、每個 fallback path 都各呼叫一次，而這條路徑正是完全公開、免認證的 `POST /api/discover` 會觸發的——攻擊者只要指向一個回應很慢（或乾脆不回應）的 DNS 伺服器，一次請求就能讓整個 worker 的事件迴圈卡住數秒到數十秒，波及所有其他使用者的請求，是真正的服務層級 DoS。`validate_fetch_url()`／`_is_safe_host()` 呼叫 `socket.getaddrinfo()` 也有同樣的既有問題，但那是本 PR 之前就存在、呼叫點遍布整個專案（把它們改成 async 會牽動每一個呼叫端）的既有型態，不在本次修法範圍——只處理本 PR 新增、範圍完全自足的 `_resolve_pinned_ips()`。修法：改成 `async def`，用 `await asyncio.to_thread(socket.getaddrinfo, host, None)` 把阻塞呼叫丟到執行緒池，讓事件迴圈在等待期間可以繼續處理其他工作；唯一呼叫端 `PinnedTransport.handle_async_request()` 已經是 `async def`，補上 `await` 即可，不需要改動任何其他呼叫路徑。

  第八輪（對第七輪修法本身又抓出的問題）：

  11. **P1 — `asyncio.to_thread()` 把阻塞的 DNS 查詢丟到執行緒池後，等待本身沒有上限**。第七輪把同步的 `socket.getaddrinfo()` 換成 `await asyncio.to_thread(...)`，解決了「卡住整個事件迴圈」的問題，但 `to_thread()` 本身不帶任何逾時——在 pin-and-connect 之前，DNS 解析是 httpcore 在連線階段內部做的，天生就受連線逾時約束；換成獨立的一次解析後，這層約束消失了。攻擊者控制、回應很慢（或乾脆不回）的 DNS 伺服器，可以讓 `_resolve_pinned_ips()` 卡到系統 resolver 自己的逾時（往往遠長於 httpx 配置的 12–15 秒），而且是對每個候選 feed 連結、每個 fallback path 各卡一次，公開免認證的 `/api/discover` 因此仍能被單一請求佔用遠超預期的時間。修法：`_resolve_pinned_ips()` 加上可選的 `timeout` 參數，把 `to_thread()` 呼叫包進 `asyncio.wait_for(..., timeout)`，逾時就拋 `DiscoveryError`。`PinnedTransport.handle_async_request()` 從 `request.extensions["timeout"]["connect"]` 取值傳進去——這正是 `httpx.Client.build_request()` 幫每個請求組好的 `Timeout.as_dict()`，也就是呼叫端原本設定的那個連線逾時，而不是另外發明一個新常數；沒有這個 extension 的請求（例如測試手動建構的 `httpx.Request`）維持原本的不設限行為。已對著實際安裝的 httpx（0.28.1）驗證過 `build_request()` 確實會填好這個 extension，外加涵蓋「逾時會提前中止」與「transport 正確把值傳給 resolver」兩條回歸測試。

  第九輪（對第八輪修法本身又抓出的問題）：

  12. **P1 — `asyncio.wait_for()` 逾時後，執行緒池裡的阻塞查詢還在跑，會塞滿整個執行緒池**。第八輪的 `asyncio.wait_for(to_thread(...), timeout)` 只是不再*等待*那個 `to_thread()` 工作——`socket.getaddrinfo()` 沒有任何合作式取消點，逾時後它仍在原本被丟進去的那個執行緒裡繼續跑，直到系統 resolver 自己放棄為止。`asyncio.to_thread()` 一律把工作丟進 process 共用的預設執行緒池（大小通常是 `min(32, cpu核數+4)`），而這個池是全 app 每一處 `to_thread()` 呼叫共用的。攻擊者只要開多個並發的公開 `/api/discover` 請求、各自指向回應很慢或乾脆不回的 DNS，被放棄的查詢就會逐一佔滿那個共用池的每一條執行緒——之後不管是同一支程式碼對健康 feed 的解析，還是 app 裡任何其他呼叫 `asyncio.to_thread()` 的阻塞工作，都會被排在那些已被放棄、卻還占著執行緒的查詢後面，遲遲拿不到執行緒可以真正開始跑。修法：新增專屬、大小固定（`DNS_RESOLVER_MAX_WORKERS = 8`）的 `concurrent.futures.ThreadPoolExecutor`（`_dns_resolver_executor`），`_resolve_pinned_ips()` 改用 `loop.run_in_executor(_dns_resolver_executor, socket.getaddrinfo, host, None)` 而非 `asyncio.to_thread()`（後者固定用預設執行緒池，沒有指定 executor 的介面）。這不能讓被放棄的查詢真正消失——沒有任何純 Python 手段能安全中斷一個正在執行的 blocking 系統呼叫——但把占用範圍限制在這一個小池子裡，不會波及 app 裡其他所有共用預設執行緒池的阻塞工作。新增回歸測試：先用 `threading.Barrier` 讓 `DNS_RESOLVER_MAX_WORKERS` 個假造的慢查詢確實佔滿專屬池的每一條執行緒，再斷言一個不相關的 `asyncio.to_thread()` 呼叫仍然立刻完成，證明兩個池互不影響。

### #26 — `validate_fetch_url()` 本身仍同步阻塞事件迴圈（08-02）

- **問題**：#25 第七輪的教訓明確記下「`validate_fetch_url()` / `_is_safe_host()` 呼叫 `socket.getaddrinfo()` 也有同樣的既有問題，但… 呼叫點遍布整個專案… 不在本次修法範圍」——那次只修了 `PinnedTransport` 新增的**第二道**解析（pin-and-connect 用的那次），沒有動**第一道**：`validate_fetch_url()` 本身。它在每一條抓取路徑最前面同步呼叫 `socket.getaddrinfo()`，包括完全公開、免認證的 `POST /api/discover`、`POST /api/discover/import`——這是所有 fetch 路徑的**第一個**動作，比 `PinnedTransport` 早執行。攻擊者只要指向一個回應很慢（或乾脆不回應）的 DNS 伺服器，一次請求就能讓整個 worker 的事件迴圈卡住，波及所有其他使用者的請求，是 #25 第七輪同一個服務層級 DoS，只是換了個尚未修補的呼叫點。
- **修法**：把 `_is_safe_host()` 改成 `async def`，解析透過 `_resolve_pinned_ips()` 已在用的同一個專屬、固定大小的 `_dns_resolver_executor`（`loop.run_in_executor(...)`），而非直接在事件迴圈裡呼叫，並帶上可選的 `timeout`（新常數 `DNS_VALIDATION_TIMEOUT_SECONDS = 10.0`——這裡沒有一個現成的、呼叫端配置好的連線逾時可以借用：`validate_fetch_url()` 執行時通常還沒有 httpx client 或 request 物件存在，部分呼叫端如 `routers/opml.py` 的逐 outline 迴圈甚至沒有 `timeout` 變數在作用域內）。`validate_fetch_url()` 隨之改成 `async def`，兩個既有呼叫端（`fetch_with_cap_response()`、`discover_feeds()`）改傳入各自函式簽章上原本就有的 `timeout` 參數；其餘沒有現成 timeout 可傳的呼叫端（`services/feed_refresh.py`、`services/discovery_probe.py`、`routers/admin.py`、`routers/admin_discovery.py`、`routers/discover.py`、`routers/opml.py`）維持用預設值，全部 12 個呼叫點都已在 `async def` 函式裡，只需加上 `await`。
- **不動的部分**：`_is_safe_host()` / `validate_fetch_url()` 的判斷邏輯（private / loopback / link-local / multicast / reserved 檢查）與 #25 記載的 pin-and-connect（`PinnedTransport` 的第二道獨立解析）完全不動——這次只是把既有的第一道門從同步搬成非同步，不改變它判斷什麼、也不改變它與 pin-and-connect 之間「兩道各自獨立的門」的關係。
- **測試**：`backend/tests/test_feed_discovery.py` 新增兩個回歸測試，沿用 #25 第九輪驗證阻塞行為的手法——`test_is_safe_host_runs_dns_resolution_off_the_event_loop` 用 `threading.Event` 讓假造的慢 `getaddrinfo()` 卡住，斷言事件迴圈仍能同時完成一個無關的 `asyncio.to_thread()` 工作，並斷言解析確實發生在 `pinned-dns-resolve` 執行緒（`_dns_resolver_executor` 的 thread name prefix），不是事件迴圈本身；`test_is_safe_host_rejects_dns_timeout` 斷言逾時回傳 `False`（`validate_fetch_url()` 因此拋 `DiscoveryError`），不是掛住或洩漏例外。既有測試（`test_normalize_url_*`、`test_is_safe_host_rejects_oversized_label_without_crashing`）全部改成 `async def` + `await`——`unittest.mock.patch()` 對已改成 `async def` 的目標會自動改用 `AsyncMock`，既有的 `return_value=` / `side_effect=`（含同步函式與例外實例）不必跟著改寫就能繼續正確運作。沒有網路能在這個 sandbox 安裝依賴跑 `pytest`（與 #25 同樣的既有限制），改用 `python3 -m py_compile` 與 `ruff check` 驗證語法與風格。

### #27 — `MaxBodySizeMiddleware` 只擋 `Content-Length`，chunked body 能繞過 6 MiB 上限（08-04）

- **問題**：#17 補上的 body size 上限只檢查請求宣告的 `Content-Length` header，在 body 被讀取前擋掉超額請求。它從一開始就記錄了這個已知限制：以 chunked transfer-encoding 送出、不帶 `Content-Length` 的請求完全不受這道檢查約束。FastAPI/Starlette 在任何 route 或 pydantic 驗證執行前，仍會把整個 body 緩衝進記憶體——公開免認證的 `POST /api/discover`、`POST /api/discover/import` 因此仍是無上限的記憶體耗盡向量，只是換了個不帶 `Content-Length` 的請求形狀而已。
- **第一版修法（CI 抓到問題）**：最初讓包裝過的 `receive()` 逐則 ASGI `http.request` 訊息累加位元組數，超過 `MAX_REQUEST_BODY_BYTES` 就拋自訂例外，指望它一路冒出 `self.app(...)` 讓外層 `try/except` 接住並回 413。這個假設是錯的：FastAPI 的 body 解析（`request.json()` / `request.body()` 那段）本身包了一層寬鬆的 `except Exception`，把讀 body 過程中冒出的任何例外（含這個自訂例外）都吞掉、轉成它自己的 `HTTPException(400, "There was an error parsing the body")` 送出——這是本專案沒有網路裝 `pytest` 前一直沒能實際跑過這條路徑而漏看的細節。CI（`.github/workflows/backend.yml` 的 `Test` job）第一次真的裝了完整依賴跑測試，新測試斷言 413 卻收到 400，當場抓到。
- **修法**：不再依賴例外能不能原封不動地穿過 FastAPI 內部、活到我們自己的 `except` 為止——那是依賴套件的實作細節，不是這個介面承諾過的行為。改成：`limited_receive()` 累計超過上限時，不拋例外，而是回傳 `{"type": "http.disconnect"}`（之後每次呼叫都直接回同一個訊息，不再碰真正的 `receive`）；同時包一層 `guarded_send()`，一旦進入「已超額」狀態就吞掉 app 想送出的每一則訊息（不管是 FastAPI 自己那個 400、或任何其他錯誤處理器的產物），確保它們都到不了真正的 ASGI channel。`self.app(...)` 呼叫外圍仍有 `try/except Exception`（超額時吞掉、非超額時照常往外拋，維持既有的錯誤處理行為不變），但 413 真正送出的地方是 `finally` 區塊：只要判定超額而 `guarded_send` 期間沒有任何回應真的送出去過，就用**原始、未包裝**的 `send` 送出唯一、真正抵達 client 的 413。`Content-Length` 過大時仍走原本「讀 body 前」的早期回絕路徑，不受此次改動影響。
- **測試**：`backend/tests/test_main.py` 新增 `test_oversized_chunked_body_without_content_length_rejected`——用產生器（generator）當 `httpx` 的請求內容，讓 client 端不知道長度而不送出 `Content-Length`；斷言收到 `413`、送出的請求確實沒有 `content-length` header（證明真的走了新的路徑而非舊的 header 檢查），且 `mock_db.table` 從未被呼叫（route 邏輯沒被觸發）。這個測試在 CI 裡實際跑過兩次：第一版實作跑出 `assert 400 == 413` 失敗，改用 send-guard 設計後重推、CI 轉綠，是這一輪唯一一次能在裝有完整依賴的環境下驗證過（而非只靠推理）的部分。沒有網路能在本 sandbox 安裝依賴，改用 CI 本身當驗證環境，本機仍以 `python3 -m py_compile` 與 `ruff check` 驗證語法與風格。
- **已知且刻意的範圍界線（同一輪 code review 抓到）**：串流計數只看得到 route 真的去要的 bytes——沒有宣告 body 欄位的 route（`GET /api/health`、或任何在 body 欄位被解析**之前**就被 auth dependency 擋下的請求）從頭到尾不會呼叫 `receive()`，宣告了一個超大 chunked body 但沒人讀它，不會被這道檢查轉成 413。**沒有跟進到「不管 route 讀不讀都主動把 stream 榨乾」**，是刻意的取捨而非漏改：要做到那樣，這個 middleware 得在背景搶著把 ASGI 的 `receive`（原本是單一消費者的 channel）讀乾淨，同時還要跟 app 自己可能發生的 `receive()` 呼叫協調誰先拿到哪一則訊息——複雜度與潛在的訊息順序 bug，遠不成比例地換來一個已經被其他層擋住的風險：本專案的 `api` 容器從不對外開 port（見 `main.py` 的 `ProxyHeadersMiddleware` 註解），唯一入口是 nginx，而 `frontend/nginx.conf` 沒有覆寫 `client_max_body_size`，代表 nginx 用內建預設值 **1 MiB**（比這裡的 6 MiB 更嚴）先擋一輪，chunked 與一般請求一視同仁；本機開發或未來若有其他方式直接打中 backend，才會真的碰到這個邊界。

### #28 — `GET /api/recommendations` 的 `liked` / `disliked` 未驗證格式，非法值變成未接住的 500（08-05）

- **問題**：`feeds.id` 是 `UUID` 欄位（`migrations/001_initial_schema.sql`）。本專案其他每個接 feed/article id 的端點（`/feeds/{feed_id}`、`/articles/{article_id}`、`/me/*`）都把該參數宣告成 `UUID`，FastAPI/pydantic 因此會在任何 DB 呼叫之前就把格式錯誤的值擋成乾淨的 `422`。唯獨 `GET /api/recommendations` 的 `liked` / `disliked` 兩個 query 參數宣告成 `list[str]`，只限制了陣列長度（`max_length=50`），沒有限制每個字串本身要長得像 UUID。這個端點是公開免認證（`get_optional_user`）、有 rate limit 但沒有其他門檻，任何人都能打。像 `GET /api/recommendations?liked=not-a-uuid` 這樣的請求會直接帶著這個字串走到 `.table("feeds").in_("id", liked)`，以及 `_sample_feeds()` 傳給 `sample_feed_candidates` RPC（migration 007）、型別是 `uuid[]` 的 `p_excluded_ids` 參數——兩處都會讓 Postgres 端擲出 cast 例外，而 `backend/` 全專案沒有任何一個地方對 `postgrest`/`APIError` 掛 `exception_handler`，未接住的例外變成一個裸的 FastAPI `500`，而不是輸入驗證該給的 `4xx`。
- **和既有紀錄的差異**：#14 / #25 的 filter-injection 是「字面上合法的字串裡挾帶 `,`／`(`／`)` 等 PostgREST 保留字元、扭曲查詢語意」；這裡是另一種失效模式——字串格式本身就通不過型別轉換，會在 DB 端直接炸掉，不是查詢語意被劫持。#20 是「`.single()` 對查無資料回的例外沒接住」，成因是查詢結果為空，不是請求輸入本身沒驗證，且該處已經修過；這個端點的 `liked`/`disliked` 缺口在那次修補範圍之外，一直沒補。
- **修法**：`liked`、`disliked` 的型別從 `list[str]` 改成 `list[UUID]`，比照本專案其他所有 id 參數的既有慣例——FastAPI 在路由函式執行前就會驗證每個元素，格式錯誤直接回 `422`，兩個 DB 呼叫點都不會被觸發。兩個實際使用處（組 `excluded` 集合、`.in_("id", ...)`）改成呼叫端呼叫 `str(u)` 轉回字串，同樣沿用其餘 router 一貫的 `str(feed_id)` 寫法。
- **測試**：`backend/tests/test_recommendations.py` 新增 `test_malformed_id_in_liked_or_disliked_is_rejected`（對 `liked`、`disliked` 各跑一次），斷言帶入 `not-a-uuid` 回 `422`，且 `mock_db.table` / `mock_db.rpc` 都沒被呼叫過——證明是請求驗證擋下，不是等 DB 呼叫失敗才處理。沒有網路能在本 sandbox 安裝依賴跑 `pytest`（與 #25/#26/#27 同樣的既有限制），改用 `python3 -m py_compile` 與 `ruff check` 驗證語法與風格，實際執行結果交給 CI（`.github/workflows/backend.yml` 的 `Test` job）驗證。

### #29 — Supabase schema 隔離、migration ledger 與匿名帳號 RLS（08-12）

- **問題一：沒有 App schema 隔離。** Driftread 的 10 張業務表、3 個 function 與 `_migrations`
  全在共用專案的 `public`，和其他 App 的資料混在一起；Python client 也沒有 schema scope。
- **問題二：migration ledger 可從 Data API 寫入。** `public._migrations` 沒開 RLS，且 `anon` /
  `authenticated` 持有 CRUD grants。公開 key 的持有者能偽造 migration 執行紀錄，讓 backend
  跳過或重跑 schema change。
- **問題三：匿名登入共用 authenticated role。** 這個 Supabase project 啟用了 Anonymous
  Sign-In；原本只用 `TO authenticated AND user_id = auth.uid()`，因此匿名帳號也能使用四張
  `user_*` 表。Driftread 的產品流程只有 email/password，這不是預期授權模型。
- **修法**：migration 010 在 backend 啟動、client 建立前，將全部 Driftread objects 原地搬入
  `driftread` schema；完整限定 SQL 名稱、設定 PostgREST exposed schemas、最小 grants 與 default
  privileges。backend 用 `ClientOptions(schema="driftread")` 固定 scope。`_migrations` 開 RLS、
  不建 policy，並撤銷 anon/authenticated 全部 table privilege。四張 owner policy 同時檢查
  `(select auth.uid())` 與 JWT `is_anonymous is false`；因 backend 使用會繞過 RLS 的 service-role
  client，`auth.py` 也要求 `is_anonymous` 明確為 false，才允許任何 privileged query。三個
  function 固定 `search_path=pg_catalog`，trigger function 與抽樣 RPC 都撤銷
  PUBLIC/anon/authenticated execute。
- **部署安全**：搬表與 client 切換不能分開部署。migration 010 由新 backend 在 lifespan 最前面
  執行；成功後才建立 scoped client 並通過 healthcheck，worker 又必須等待 API healthy 才啟動。
  migration 與 backfill 共用 session-level advisory lock，避免多個 API replica 競跑 ledger / DDL。
  一次性切換前必須停止舊版 API / worker；`public._migrations` 相容 view 只保護舊 migration runner，
  並且在 ledger 搬移後、任何歷史 migration 執行前就建立，讓 006–008 失敗時仍可安全回滾舊
  image；它不提供舊 runtime 所需的業務 table 相容性。
  `supabase/1_create_schema.sql`、`2_migrate_tables.sql`、`3_rls_policies.sql` 保留為可審核的三層
  定義，010 是相同 SQL 的可部署版本。

### #30 — `POST /api/discover/import` 免認證即可寫入全域 `feeds` catalog（09-03）

- **問題**：`routers/discover.py::discover_and_import` 用 `get_optional_user`，未登入呼叫者一樣能通過。這個端點會抓取呼叫者指定的 URL，把回應解析出的 `title`／`description`／`website_url`／`language`——全是第三方文字，遠端 feed 想回什麼就回什麼——直接 `upsert` 進公開、無使用者範圍的 `feeds` catalog 表，供所有使用者的目錄瀏覽／發現／猜你喜歡共用。#18 加的 rate limit（每 IP 每分鐘 20 次）只限制單一位址的速率，擋不住輪換 IP 的長期灌入；每次成功呼叫都會在全域目錄留下一筆難以歸責的紀錄（無 `created_by`，且來源 URL 本身也是攻擊者選的）。管理端已經有專門處理「未經信任來源」的候選審核佇列（`services/discovery_candidates.py` 的 `feed_candidates` 表與 `/admin/discovery/candidates` 的 approve／hold／reject 流程），但那條路徑只餵給自主爬蟲（`services/discovery.py`），這個使用者觸發的匯入端點完全繞過它。
- **修法**：`user` 參數改用 `get_current_user`（必要、非 optional），未帶合法 bearer token 直接 `401`，在任何抓取或 DB 呼叫之前擋下——比照 TODO.md「Auth 與安全」列出的兩個選項裡較不影響現有回應介面的一個（要求登入，而非另外接進候選審核佇列，避免把目前同步回傳 `Feed` 的介面改成非同步的「已提交待審」）。原本「已登入才順便訂閱」的 `if user:` 分支跟著拿掉——`user` 現在保證存在，訂閱一律發生。`POST /discover`（只回傳候選清單，從不寫入）維持不需要登入。
- **前端**：`Discover.importFeed()` 未登入時不再直接呼叫 `/discover/import`，改為導向 `/login?redirect=/discover`（與既有 `subscribeExisting()` 對已存在 feed 的處理一致）；按鈕文字對應改成「登入以匯入並訂閱」。
- **測試**：`backend/tests/test_discover.py` 新增 `test_discover_import_requires_authentication`（未帶 token 斷言 `401` 且 `mock_db.table` 從未被呼叫）與 `test_discover_import_succeeds_for_authenticated_user`（帶合法 token 驗證整條匯入＋自動訂閱路徑）；既有的私網 URL／metadata URL／rate limit 系列測試補上合法 bearer token，讓它們繼續驗證各自原本要測的行為（URL 驗證、rate limit），而不是被新加的 401 蓋過去。`frontend/src/app/components/discover/discover.spec.ts` 新增對應案例，比照 `subscribeExisting` 的既有測試。沒有網路能在本 sandbox 安裝依賴跑 `pytest`／`npm test`（與本專案歷史多輪修法同樣的既有限制），改用 `python3 -m py_compile` 驗證語法，實際執行結果交給 CI。

### #31 — JWT 驗證改為支援 Supabase JWKS（ES256／RS256），保留 HS256 相容（09-09）

- **背景**：不是修一個已發生的漏洞，是補 TODO.md「Auth 與安全」最後兩個未完成項目——`auth.py`
  從一開始就只認 HS256 shared secret。Supabase 目前預設把新專案的 JWT signing key 改成非對稱
  （ES256，也支援 RS256），HS256 secret 屬於逐步淘汰的舊路徑；只認 HS256 意味著已經／即將
  輪替到新式 signing key 的專案會拿到完全驗證不了的 token，是可預期會發生、而不是「萬一」的
  相容性缺口。
- **改動**：`_verify_token` 先讀 token header 的 `alg` 再決定路徑——`HS256` 一律用
  `SUPABASE_JWT_SECRET`；`ES256`／`RS256` 一律改用 `jwt.PyJWKClient` 向 JWKS 端點（預設
  `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`，可用 `SUPABASE_JWKS_URL` 覆寫）取得該
  `kid` 的公鑰驗證；其餘 `alg` 一律 401。兩條路徑的驗證方式與金鑰來源都是寫死的，不會因為
  token header 內容而互相借用——不會重開「alg 混淆」（把 header 的 `alg` 換成 HS256、拿公鑰
  當 HMAC secret 偽造簽章）這類洞。Rotation／cache refresh 交給 `PyJWKClient` 自己的機制：
  `cache_keys=True` 快取 JWKS 文件 300 秒，快取裡找不到的 `kid` 觸發一次無條件重新抓取。
  `requirements.txt` 的 `pyjwt` 加上 `[crypto]` extra——非對稱演算法需要 `cryptography`，
  只用 HS256 時這個套件不是必要依賴。
- **測試**：見 `docs/CHANGELOG.md` 階段三十二。本 sandbox 無法 `pip install` 完整依賴跑
  `pytest`，改用獨立 venv（`cryptography`／`cffi` 從 uv 本地 wheel cache 離線裝）搭配最小
  fastapi 替身模組，直接呼叫 `auth._verify_token()` 手動重現全部案例並逐一斷言，交給 CI 的
  `backend.yml` 跑完整測試套件與 FastAPI 接線。

## 32. 非 AI 消費出口共用權限與持久化狀態（issue #63）

來源角色與正文政策集中在 `article_publications`：所有 reader、搜尋、閱讀流、收藏、日報、RSS、MCP 與同步出口沿用同一 projection。原始 `articles` 撤銷 anon／authenticated SELECT，避免從 Data API 繞過限制；搜尋命中、rank 與片段也按許可內容重查。所有 service-role 個人查詢仍顯式帶呼叫者 user_id，cursor 的帳號／查詢 fingerprint 不取代授權。詳細契約與 archived 行為見 [PUBLICATION.md](PUBLICATION.md)。

佇列、告警、版本證據、人工事件與同步 ledger 均開 RLS、零公開 policy、撤銷 PUBLIC／anon／authenticated 權限。RPC 為 service-only `SECURITY INVOKER`。原本的同步 invalidation trigger（窄範圍 `SECURITY DEFINER`）與其 ledger 已由 `20261210000300_lean_pipeline.sql` 移除，同步改為比對快照 digest，snapshot RPC 仍只有 service_role 可執行，不讓 owner 呼叫任意 user 的 snapshot（詳見 [CONSUMPTION_SURFACES.md](CONSUMPTION_SURFACES.md)）。文章版本上限的清理 trigger（`prune_article_revisions`）是目前唯一的同類例外：同樣鎖定 `search_path`、撤銷所有角色的 EXECUTE，只刪除剛寫入那篇文章超過保留數的舊版本，service_role 仍沒有 DELETE 權限，詳見 [CONTENT_MODEL.md](CONTENT_MODEL.md)。

MCP 在既有 API 程序使用官方 SDK，逐請求驗證永久使用者 JWT，唯讀工具由 server 認證決定 user_id，檢查 Origin；RSS 使用 Bearer header 且不接受 URL token。離線擴充採 session token、帳號／連線 generation，排除跨帳號在途回應與 pending replay；快取／連線寫入統一由 service worker 協調，只接受本擴充 popup／options 頁面的 mutation message，避免網站 content script 修改私人資料。本地只保存有期限的摘要與原文連結，斷線或切帳號後不能由舊頁面的延遲寫入復活快取；連線契約與測試見 [extension README](../extension/README.md)。正文與來源撤權後依 authoritative snapshot 清掉 cache。安裝瀏覽器的真實 lifecycle 仍須部署走查。

MCP 的同步 JWT 驗證交由 FastAPI／Starlette 共用的有界 threadpool 執行，冷 JWKS 或金鑰輪替的 HTTPS 不阻塞事件迴圈。每次請求仍獨立驗證、通過後才設定該 request 的身份及資料庫 client；認證失敗維持 401／403 與 Bearer challenge，不會進入 MCP 工具或資料庫。

工作 lease token 與續租／完成檢查防止舊 attempt 覆寫新佇列狀態；交付為 at-least-once，不宣稱可撤回已提交的業務 side effects，見 [BACKGROUND_JOBS.md](BACKGROUND_JOBS.md)。人工事件公開結果仍重新經 projection；任何集合 membership 都不能擴張出版或使用者權限。

離線 preflight 不授權後續寫入；專用 replay RPC 鎖定来源、本人訂閱與文章，同交易檢查 publication／mute 後寫狀態。撤權拒絕、鎖繁忙完整回滾且保留 pending，由真 PostgreSQL 的撤權先後順序及批次抓取競態驗證，契約見 [CONSUMPTION_SURFACES.md](CONSUMPTION_SURFACES.md)。

### #33 — 瀏覽器後台改為帳密與 Telegram OTP

> 已由 #43 取代：後台改用帳號自己的 TOTP，以下為當時的紀錄。

- 後台移至 `/manage`，不再接受、保存或顯示 Admin API Key；Driftread 自助註冊入口／呼叫一併移除。共用 Supabase 專案的全域註冊功能維持原設定。
- `MANAGE_OWNER_USER_ID` 限定唯一永久帳號。發送 OTP 必須是驗證過的 JWT，`amr` 中含 5 分鐘內的 password 登入，且 `session_id` 仍在 `auth.sessions`、帳號未被停用。權限不讀 user_metadata。
- 固定讀 Vault 的 `telegram_bot_token` / `telegram_chat_id`，只接受正整數私人收件人，拒絕 group chat；不接受 client 指定 bot／收件人。密鑰不離開 PostgreSQL。SQL 使用參數綁定，DB 例外不記錄原始參數或 Vault 資料。
- bcrypt 保存 OTP，SHA-256 保存 256-bit 隨機管理 token。OTP 5 分鐘、重送 60 秒、錯 5 次鎖 15 分鐘；錯誤次數跨重送累計，只有驗證成功或鎖定期滿才歸零，避免「每組猜 4 次再重送」繞過鎖定；owner row lock 序列化重送／猜碼與一次性消耗。錯誤嘗試先 commit 再回 403，不會因 exception rollback 取消累計。
- 只有 pg_net 回應 HTTP 200 且 Telegram `ok=true` 才發管理 session；驗證碼過期、舊 challenge、換 Supabase session、重用 OTP 均拒絕。管理 session 8 小時，登出後台刪除；每次管理 API 驗有效 Supabase session，因此登出／撤銷／停用帳號後，即使原 JWT 尚未過期也拒絕。
- 新表 RLS 無公開 policy，顯式移除 migration 010 預設授予 service_role 的 ALL。只由已有的 privileged DATABASE_URL 使用，不增 SECURITY DEFINER function，不把 Vault 開放給 Data API。
- **既有機器 API Key 路徑仍是獨立管理授權**，持有 `ADMIN_API_KEY` 的腳本／擴充不需 OTP。帶 Authorization 或 X-Manage-Session 時不得回退到 key；若需要所有接口都強制 OTP，須另處理機器／擴充認證。舊分頁的 key 會移除，但既有 key 本身不因此撤銷；部署可旋轉並同步更新整合設定。
- `pg_net` 佇列與 Telegram 回應可能短暫保留 OTP 文字，屬既有 Vault／PostgreSQL 管理員信任範圍；不記錄 OTP 與管理 token。瀏覽器管理 token 使用 sessionStorage，仍受同源 script 信任限制。

## 每日容量歷史權限（#64）

`article_storage_snapshots` 只留日期與 aggregate，不含正文、URL、使用者身份；RLS 零 policy，PUBLIC／anon／authenticated 撤銷表與採樣 RPC 權限，僅 backend service_role 存取。採樣 RPC 為 `SECURITY INVOKER`、固定 `pg_catalog` search_path；歷史 API 沿用後台管理 session／機器 API Key 驗證，查詢視窗最多 90 天。GET 僅讀歷史，不觸發採樣或縮減。真 PostgreSQL fixture 覆蓋權限拒絕、同日去重與保存期邊界。

#114 的每表統計與來源入庫觀測沿用同一界線：`table_storage_stats`、`source_ingest_activity` 為 `SECURITY INVOKER`、固定 `pg_catalog` search_path，PUBLIC／anon／authenticated 無 EXECUTE；只讀 catalog／統計與版本 metadata，不回傳正文。`latest_worker_runs` 同為 SECURITY INVOKER、只有 service_role 可執行。`source_ingest_activity` 的視窗、筆數與門檻參數在 SQL 內驗證（1–168 小時、1–50 筆、門檻須為正數）。worker heartbeat 的 `config` 只寫布林與整數設定，不含密鑰；後台以文字插值顯示來源標題與 URL，不以 HTML 渲染。

## 33. 來源評審管理 MCP 與付費請求（#96）

來源評審是獨立管理入口，不擴張個人唯讀 MCP 的權限。`/api/admin/mcp/` 逐請求驗證獨立 `SOURCE_REVIEW_MCP_KEY`，不接受使用者 Bearer／管理 session，也不接受與全站 `ADMIN_API_KEY` 相同的設定。機器身分由伺服器指定；工具禁止額外引擎、任意 URL、人工 resolve 或修改全域政策的參數，Origin 檢查及 request body 上限沿用 API 防線。

候選樣本視為不可信資料：只抓已入列候選 feed URL，強制 robots、denylist、每 hop SSRF 及大小上限，不將未通過的樣本插入公開文章。有限 snippet 與版本／快照 hash 綁定租約；接受模型結果仍由 SQL 驗證有效樣本、政策門檻、候選版本與人工覆寫。人工決定不能被遲到模型覆蓋；來源角色及正文權限不由評審工具修改，原閱讀 publication 契約保留。

新增表開 RLS 並撤銷 PUBLIC／anon／authenticated 權限，業務 RPC 為 service-only `SECURITY INVOKER`。入庫在交易內 `INSERT ON CONFLICT DO NOTHING`，既有來源 metadata 不被重複核准覆寫。Jev 固定官方 endpoint、禁止 redirects，key 只在 backend；付費預算原子預留，回應先 durable 再解析，unknown 額外發送有界。保存期與停用後本地清理、線上成本邊界見 [來源評審](SOURCE_REVIEW.md)。正式 Jev 呼叫與部署仍需另行驗收。

### #35 — ChatGPT Web 的窄權限來源評審 OAuth

管理 MCP 除專用機器 key 外，可使用本服務獨立發出的來源評審 OAuth token；拒絕混合憑證、普通 Supabase JWT、管理 session 與一般管理 key。授權／撤銷只接受唯一管理員的有效帳密＋Telegram session，scope 不擴張到設定、人工覆寫或管理 REST。所有工具維持原有業務 fencing。

授權碼、access／refresh token 與授權請求只保存 SHA-256，S256 PKCE、註冊 callback／client／resource 精確綁定；code 一次消耗，refresh 旋轉與重放撤銷以 grant row lock 序列化，撤銷先提交再回錯誤。每次請求檢查目前 owner、Supabase session、停用、到期與撤銷；後台登出撤銷同登入 session 的 grants，不把管理 session 自然到期誤作 OAuth 的續期。

管理員可透過帶管理 session 的後台 PATCH 修改本人有效 grant 的期限或明確設為 null 永久；一般管理 key 與來源評審 MCP token 不能執行。修改與 refresh／撤銷共用 grant row lock，連帶更新未消耗 refresh 的期限；不恢復過期／撤銷 grant，access 仍最多 15 分鐘且每次核對目前 grant。永久不略過 owner、Supabase session、登出與 replay 檢查，已撤銷永久授權於 30 天後清理。

明確登出以已驗證 owner／Supabase session 刪除該登入的全部管理 sessions，再撤銷同登入 grants；不依賴管理 token 尚未過期或存在。與 consent 共用管理 session 的列鎖，避免空 token 登出和同意競跑留下有效 grant，其他登入不受影響。前端在途回應綁定 user ID／auth session ID／管理 token，正常 JWT refresh 不視為帳號切換，舊 JWT 的延遲 401 不清除新憑證。

管理 MCP 只接受完整格式的 OAuth access token，進資料庫前限制來源 IP 每 60 秒 60 次驗證；獨立 4 執行緒池配合立即拒絕的 4 個名額，不將匿名驗證排入共用 threadpool。429 帶 Retry-After；HTTP 取消後仍由實際 worker 完成才釋放名額，避免透過反覆取消繞過並發限制。

OAuth 授權 query 依 RFC 6749 §3.1 忽略不識別參數，避免客戶端附加提示阻斷登入；提示不作為權限或身分依據，不存入 grant、不反射至 callback，也不觸發外連。原始 query 限 8,192 bytes／20 欄位且拒絕所有重複鍵；已知的 resource、scope、callback、client 與 S256 PKCE 繼續精確驗證，不能以額外 `audience` 取代 resource。

public origin 只能來自環境設定，不能信任 Host／forwarded headers；DCR 不抓第三方 URL，只接受官方 ChatGPT HTTPS callbacks，有界 metadata／body／待授權容量與每 IP 限流。token 走 form body 與 Bearer header，不接受 URL token。OAuth credentials 表開 RLS、撤銷所有 Data API roles（含 service_role），沿用後台 privileged DATABASE_URL；不改共用 Supabase Auth 配置。nginx 將 discovery 轉 API、設定 no-referrer 與 X-Frame-Options DENY，避免 HTML fallback、授權請求洩漏與 framed consent。期限、清理及實際 Web 驗收界限見 [SOURCE_REVIEW.md](SOURCE_REVIEW.md#chatgpt-web-oauth100)。

匿名 DCR 使用 HMAC 簽名的公開 client metadata，不建立持久 client 記錄，避免免認證註冊耗盡全域 client 配額。只有管理員明確同意才保存 client；其身分保留供閒置後重新授權，token／grant 仍依原期限失效。唯一簽名金鑰存在同樣封鎖 Data API 的私有表，必須持久保存與備份；它是伺服器驗證簽名所需的私密金鑰，並非可只存 hash 的 bearer 憑證。

### #36 — 來源恢復與抓取診斷（#106）

新增佇列統計及預設樣本檢查函式皆為 INVOKER，撤銷 PUBLIC／anon／authenticated 執行權限，只授權 service_role。普通恢復沿用政策→候選→任務鎖，不解除人工決定、不接受 MCP 強制付費重試，跨引擎只允許缺金鑰舊任務轉交 external_agent。來源樣本的 `default_demo` 僅為提示；提交時 SQL 以不可變快照的實際標題／正文再次檢查，舊版快照沒有提示也適用。

抓取診斷對公開來源只提供安全結果碼、時間及計數；原始外連／DB 例外不進結果、回應或批次錯誤日誌。舊 `last_failure_reason` 僅在管理列表提供，不擴大公開權限；最新抓取結果不含 URL、token、樣本或正文。部署與正式驗證邊界見 [#106 調查](ISSUE_106.md)。

### #37 — 資料庫維護使用 migration 角色的直連（#120）

VACUUM 不能在交易內執行，所以人工 `VACUUM (ANALYZE)`／`VACUUM FULL` 不走 PostgREST RPC，而是以 `DATABASE_URL` 的 autocommit 連線、以表擁有者（migration 角色）身分執行，和管理登入狀態（`services/manage_auth.py`）一樣不切換到 service_role。限制：端點沿用管理 session 或機器 key，不授權任何 MCP；表名只接受 `articles`／`article_revisions` 兩者（pydantic Literal 加服務層再檢查），SQL 是固定語句加 `psycopg2.sql.Identifier`，請求內容不進 SQL；`pgstattuple_approx` 以 `%s::regclass` 參數傳入固定字串。statement／lock timeout 由模組常數設定；FULL 另需預設關閉的 `DB_VACUUM_FULL_ENABLED`、伺服器重新量測的回收量與配額餘裕閘門，避免重寫時超過配額讓資料庫進入唯讀。日誌與 `db_maintenance_runs` 只存 SQLSTATE 或例外類別，不存連線字串或例外文字。`database_capacity()` 與 `reloption_or_setting()` 為 INVOKER、只授權 service_role；`db_maintenance_runs` 開 RLS 零 policy。

### #38 — OPML 匯入的外連次數沒有頻率上限（12-22）

- **問題**：`POST /me/import/opml` 一個檔案最多會讓伺服器對 200 個使用者指定的網址發出抓取（每個都過 SSRF 守門與 5 MiB 上限），但端點沒有 `rate_limit()`。任何已登入帳號重複上傳同一個檔案，就能把伺服器當成對第三方網站的放大器——正是 `rate_limit.py` 為 `/discover` 擋下的情況，只是每次請求的放大倍數大得多。
- **修法**：加上獨立配額的 `rate_limit("opml_import", 5, 600)`：每個 client IP 每 10 分鐘 5 個檔案，超過回 `429` 並帶 `Retry-After`，在讀檔與任何資料庫工作之前就擋下。匯入是偶爾才做的事，5 個檔案足夠修正檔案後重試。前端遇到 429 顯示要等幾秒。
- **限制**：與其他 rate limit 一樣是單一 process、以 client IP 計算；單檔 200 個 outline 的上限不變。
- **測試**：`backend/tests/test_opml.py` 新增第 6 次上傳回 429、帶 `Retry-After` 且沒有碰資料庫；`my-feeds.spec.ts` 新增 429 的提示。

### #39 — 填錯的 service_role key 會被 frontend 容器公開（12-22）

- **問題**：`frontend` 容器啟動時把 `SUPABASE_ANON_KEY` 原樣寫進 `env.js`，每位訪客都能下載。`.env` 裡同時有 backend 的 `SUPABASE_KEY`（service_role），兩者只差幾個字；部署者把 service_role 或新的 `sb_secret_` key 填進 `SUPABASE_ANON_KEY`，就等於把可繞過 RLS 的金鑰公開到網路上，而且一切看起來運作正常，沒有任何警告。
- **修法**：`frontend/docker-entrypoint.d/15-render-driftread-env.sh` 在產生 `env.js` 之前檢查：`sb_secret_` 開頭，或舊式 JWT 的 payload `role` 是 `service_role`，就印出原因（不印 key）並以 1 結束，nginx 不會啟動，`env.js` 不會產生。`scripts/gen_env.py` 產生 `.env` 時也對同樣的情況（以及和 `SUPABASE_KEY` 相同）提出警告。
- **限制**：只擋得住看得出是伺服器端 key 的值；JWT 只解 payload、不驗簽。瀏覽器擴充的 key 由使用者在擴充設定填入，不經過這個容器。
- **後續（擴充）**：瀏覽器擴充的設定頁要貼登入帳號的 Access Token；貼上同樣看得出是伺服器端的 key 時直接拒絕、清空欄位，不儲存也不送出任何請求（`extension/offline.js::serverKeyKind`、`extension/options.js`，`extension/tests/` 覆蓋）。
- **測試**：`backend/tests/test_frontend_env_guard.py` 實際執行這支 sh：兩種伺服器 key 都拒絕、stderr 不含 key、不產生檔案；anon JWT、publishable key、無法解析的值與空值照常輸出（需要 `envsubst`，CI 有）。

### #40 — JWKS 取得失敗的外連錯誤原文回給呼叫者，且被當成登入失效（12-22）

- **問題**：`auth.py::_decode_asymmetric` 把 `PyJWKClientError` 的訊息原樣放進 401 的 `detail`。Supabase 金鑰端點連不上時，這段訊息是 PyJWT 的「Fail to fetch data from the url, err: …」，帶著外連網址與 socket 錯誤，違反「錯誤回應不得帶出原始外連例外文字」。而且這是暫時的服務中斷，不代表 token 失效，回 401 會讓 MCP 用戶端與前端把它當成需要重新登入。
- **修法**：`PyJWKClientConnectionError` 改回 503 `暫時無法驗證登入，請稍後再試` 與 `Retry-After: 5`，log 只記例外類型；其他 `PyJWKClientError`（找不到對應的 `kid` 等）維持 401，`detail` 固定為 `Unable to resolve signing key`。MCP 端點只在 401／403 附 `WWW-Authenticate: Bearer`，503 改帶 `Retry-After`，避免用戶端為了一次中斷重新授權。
- **限制**：token 本身的驗證錯誤（過期、簽章不符）仍帶 PyJWT 的訊息，那段文字不含外連內容。
- **測試**：`backend/tests/test_auth.py` 覆蓋金鑰端點連不上時回 503、回應與 log 都不含錯誤原文、不碰資料庫，以及未知 `kid` 的固定訊息；`backend/tests/test_mcp.py` 覆蓋 MCP 的 503 不附 Bearer challenge。

### #41 — 匯入路徑把 feed 自己的標題與網站網址原樣寫進公開目錄（12-23）

- **問題**：#5 讓候選審核的標題與網站網址先過 `sanitize_text()`／`sanitize_http_url()`，但使用者的 Auto-discover 匯入、OPML 匯入、後台從網址匯入，以及排程替 `Untitled` 來源補標題、補網站網址，都把 feed 自己給的值直接寫進公開的 `feeds` 表：標題可以帶 bidi override 與零寬字元，網站網址可以是 `javascript:`（OPML 還會退回檔案裡的 `htmlUrl`）。前端插值與 Angular 的 URL sanitizer 擋住了執行，但 API、MCP 與擴充的使用者拿到的是原值，也違反「改動時要注意的事」第 10 條
- **修法**：`services/source_visibility.py::clean_fetched_metadata()` 對標題套 `sanitize_text()`（清空時退回 feed 網址）、網站網址套 `sanitize_http_url()`；`import_readable_source()` 送進 RPC 前一律經過它，後台從網址匯入也呼叫它；`feed_refresh` 補標題與網站網址改用同兩個函式
- **限制**：已存進資料庫的舊值不回頭改；後台以 JSON 批次匯入（`POST /admin/feeds`）的欄位是管理者自己填的，不在此範圍
- **測試**：`backend/tests/test_source_visibility_metadata.py` 覆蓋清理規則與 RPC 收到的值；`backend/tests/test_admin.py` 覆蓋後台從網址匯入寫入的標題與網站網址

### #42 — 依帳號的兩步驟驗證：開了 TOTP 的帳號不能只靠密碼使用 API（12-23）

- **問題**：除了後台的 Telegram OTP，一般帳號只有密碼。使用者希望每個帳號都能開兩步驟驗證，開了就在登入時驗證。只在前端加一個輸入驗證碼的步驟不夠：Supabase 對密碼登入一律發 `aal1` 的 token，拿著它直接呼叫 API 就能跳過前端
- **修法**：用 Supabase Auth MFA 的 TOTP（驗證器 App）。`auth.py::_verify_token` 在 token 的 `aal` 不是 `aal2` 時查 `services/mfa.py::has_verified_factor()`：帳號在 `auth.mfa_factors` 有 `status='verified'` 的 factor 就回 401 `這個帳號已開啟兩步驟驗證，請先完成驗證`（附 `X-Driftread-Auth: mfa-required`）。查詢走 `DATABASE_URL` 直連的固定語句、使用者 id 以 `%s` 傳入、每個帳號快取 30 秒；查不到（沒有 `DATABASE_URL`、連線或查詢失敗）一律 503，不當成沒有 factor。`get_optional_user` 遇到這兩種情況照舊視為未登入。前端在密碼正確後若 `nextLevel=aal2` 就要求輸入驗證碼（登入頁與後台登入頁），已登入但還欠驗證的 session 顯示提示並帶回登入頁；`/me/security` 可開啟或關閉（關閉時 Supabase 要求目前是 `aal2`）
- **限制**：Supabase 專案共用，factor 屬於整個帳號，其他也用這個 Supabase 專案的 app 會看到同一個 factor，但只有會檢查 `aal` 的 app 才會要求驗證；剛開啟或關閉的 30 秒內，快取可能還是舊答案。後台仍另需 Telegram OTP（之後改成依帳號的 TOTP）。設定時的金鑰只顯示在畫面上，前端不存、不記 log
- **測試**：`backend/tests/test_mfa_enforcement.py` 覆蓋有 factor 時拒絕 `aal1`／沒有 `aal` 的 token、`aal2` 不查詢、沒有 factor 照常通過、查詢失敗回 503 且 log 不含連線內容、快取、真 PostgreSQL 只認 `verified`；前端 `login.spec.ts`、`admin-unlock.spec.ts`、`auth.interceptor.spec.ts`、`account-security.spec.ts` 覆蓋驗證步驟、錯碼、欠驗證的提示與設定流程

### #43 — 後台改用管理員帳號自己的兩步驟驗證，取代 Telegram OTP（12-23）

- **問題**：後台只允許 `MANAGE_OWNER_USER_ID` 一個帳號，第二步是寄到固定 Telegram 私人 chat 的 OTP。使用者希望有後台權限的帳號能從前台直接進後台，並用 #42 的依帳號兩步驟驗證
- **修法**：管理員是 `MANAGE_OWNER_USER_ID`（一定是）或 `driftread.admin_users` 裡的帳號（RLS 零 policy、撤銷所有 Data API roles，只由 `DATABASE_URL` 直連讀取）。`POST /manage/auth/elevate` 要求管理員帳號、`aal2` 的 Supabase session、JWT `amr` 有 5 分鐘內的 `totp`（前端每次進後台都要求重新輸入代碼），且 Supabase session 仍存在，才發 8 小時的管理 session；帳號沒開兩步驟驗證回 403，不提供只用密碼的路徑。`require_session` 與來源評審 OAuth 同意改用同一個 `manage_auth.admin()`：每個請求都重新確認仍是管理員且仍是 `aal2`，被移除的管理員或關掉兩步驟驗證的 session 立即失效。`GET /manage/auth/access` 只回 `{is_admin}`，前台據此顯示「後台」連結；真正授權仍在 elevate 與每個後台請求。`/manage/auth/request`、`/verify` 與 Vault／pg_net 送信路徑移除
- **限制**：驗證碼的錯誤次數限制由 Supabase Auth 負責，不再有本服務自己的鎖定計數。登出後台不要求仍是管理員，讓被移除的帳號也能結束自己的 session。`admin_users` 的管理見 #44；`manage_login_state` 表保留但不再使用
- **測試**：`backend/tests/test_manage_auth.py` 覆蓋舊端點已移除、非管理員 403、沒開兩步驟驗證 403、代碼超過 5 分鐘 401、owner 與名單權限、`/access` 與限流；`backend/tests/test_manage_auth_postgres.py` 以真 PostgreSQL 覆蓋 session 綁定、失去 `aal2` 或管理員身分後立即失效、移除後仍可登出、Supabase session 撤銷與表權限；前端 `admin-unlock.spec.ts`、`manage-session.spec.ts`、`public-layout.spec.ts` 覆蓋進後台的各個步驟與「後台」連結

### #44 — 後台的管理員名單（12-23）

- **問題**：#43 讓 `admin_users` 決定誰能進後台，但只能直接改資料庫
- **修法**：`/manage/auth/admins` 的列出、加入、移除只接受後台管理 session（`require_session`），`ADMIN_API_KEY` 不能改變誰是管理員。加入只接受已存在、非匿名的帳號，以 Email 不分大小寫比對，不建立帳號；加入不代表能進後台，對方仍要自己開兩步驟驗證。固定管理員（`MANAGE_OWNER_USER_ID`）與自己不能移除，避免把最後一個能進後台的人移掉。移除時同一個交易刪掉對方的管理 session，並撤銷對方的來源評審 OAuth grant：後台請求本來就會重新確認名單，但 OAuth token 只比對 Supabase session，不撤銷的話 ChatGPT 連線會繼續可用。名單的 Email 只回給管理員
- **限制**：沒有稽核紀錄頁，只記 `created_by`
- **測試**：`backend/tests/test_manage_auth_postgres.py` 覆蓋列出、Email 不分大小寫、匿名帳號與不存在的 404、重複 409、固定管理員與自己不能移除、移除後管理 session 消失；`backend/tests/test_manage_auth.py` 覆蓋沒有管理 session（含只帶機器 key）時 401 與參數驗證；前端 `admin-admins.spec.ts`

### #45 — 瀏覽器擴充用帳號登入並自己續期 token（12-23）

- **問題**：擴充只能貼網站的 Access Token，約一小時就過期，使用者得反覆從開發者工具複製 token；複製來的 token 也和網站共用同一個 Supabase session
- **修法**：設定頁可用 Email、密碼與（開了兩步驟驗證時）驗證碼登入。Supabase 位址與 anon key 只從使用者填的 API 同源 `env.js` 讀，拒絕伺服器金鑰與非 HTTPS（本機除外）；擴充建立**自己的** Supabase session，所以續期不會輪替掉網站的 refresh token。密碼與驗證碼只在當次請求使用，不寫入任何 storage；refresh token 和 access token 一樣只放 `chrome.storage.session`（關閉瀏覽器即清除）。續期由 service worker 的 `refresh` 動作寫入，只接受同一個 connectionId，切換帳號後舊連線的續期會被丟棄；同一輪同步的後續請求改讀最新 token，不重送已用過的 refresh token。續期失敗（session 被登出或撤銷）視同 token 失效，清除該帳號。中斷連線、改連其他帳號或候選登入沒被採用時，對 Supabase 呼叫 `/logout?scope=local` 結束擴充自己的 session（不用預設的 global，避免連網站一起登出）
- **限制**：開了兩步驟驗證的帳號，候選登入要一次填好驗證碼；擴充 session 在瀏覽器關閉後才失效（伺服器端 refresh token 仍有效到被登出或過期）。Access Token 貼上方式保留作為後備
- **測試**：`extension/tests/sign-in.test.js`（env.js 解析與伺服器金鑰拒絕、密碼錯誤、兩步驟驗證的 challenge／verify、到期前續期、401 續期重試、撤銷後清除、service worker 拒絕其他連線的續期）、`options-feedback.test.js`（Email 登入不儲存密碼、改用 token 時不留下舊 refresh token 並登出舊 session）

### #46 — 個人 RSS 的私人訂閱網址（12-23）

- **問題**：RSS 閱讀器不能帶 Authorization header，`/me/rss` 只能登入後下載檔案，無法在一般閱讀器訂閱
- **修法**：`POST /api/me/rss/link`（需登入，開了兩步驟驗證的帳號要是 aal2）產生 `secrets.token_urlsafe(32)`，`user_rss_links` 只存 SHA-256；網址只在產生當下回傳一次。公開的 `GET /api/rss/personal/{token}` 先檢查 43 字元 base64url 格式才查資料庫，格式不符與查無一律 404，每 IP 每分鐘 30 次；只讀，內容與 `/me/rss` 相同（normal 來源、只有摘要與原文連結），回應帶 `Cache-Control: private, no-store`、`X-Robots-Tag: noindex`、`Referrer-Policy: no-referrer`。每個帳號一條，重新產生在同一列換掉 hash，舊網址立即失效；`DELETE` 停用；刪除帳號時 cascade 刪除。表開 RLS、沒有 policy，anon／authenticated 都沒有權限
- **限制**：token 在網址路徑裡，會出現在閱讀器的設定與使用者自己的網路紀錄中，這是 RSS 私人網址的共同取捨（本站的 nginx 對這條路徑關閉 access log，API 的 uvicorn access log 以 `backend/log_filters.py` 把 token 換成 `[redacted]`）；拿到網址的人能讀這個帳號訂閱來源的最近摘要（看得出訂閱了哪些來源），不能寫入或讀其他資料。網址不會因為之後開啟兩步驟驗證或改密碼而失效，要手動重新產生或停用。被停權的帳號在這條路徑不會被擋（backend 用 service_role 查不到 `auth.users` 狀態）
- **測試**：`backend/tests/test_consumption.py`（需登入、只存 hash、無 header 讀取只回擁有者的內容、重新產生與停用後舊網址 404、格式不符不查資料庫、限流）；前端 `personal-rss-link.spec.ts`（只在產生後顯示一次、重新產生先確認、切換帳號不顯示上一個帳號的網址）

## 目前的防線總覽

文章 TTL 由預設停用的版本化 `article.ttl` 設定控制；預覽／刪除 API 沿用管理 session 或機器 key，不授權來源評審 MCP。SQL RPC 使用 `SECURITY INVOKER`，撤銷 PUBLIC／anon／authenticated EXECUTE，只允許 service_role；私有防回填 hash 快取開 RLS、零公開 policy、每來源最多 1000 個值。刪除前以來源／文章鎖與新快照重查任何人的收藏、人工引用及暫存保護，不以應用層先查後刪代替交易保護。停用後不開始新批次，已送入同步 DB 的一批仍可能完成；完整契約見 [文章到期刪除](CRAWLER_OPERATIONS.md#文章到期刪除ttl120)。

自動探索增加版本化 runtime 開關，與部署主開關同時成立才可執行；設定損壞／讀取失敗不繼續採集。引用證據自動收錄 RPC 用設定列鎖與暫停序列化；來源評審由獨立且預設關閉的 source.review 控制，AI 准入不受探索暫停影響，不跨外連持鎖。管理 MCP 只可控制此單一設定，OAuth 初始 challenge／DCR 預設明確要求管理 scope 並由同意頁列權限；舊 grant 不自動升權。

後台清理使用 service_role-only／INVOKER RPC，選取 ID 有界且預設 dry-run；永久刪除需暫存及明確確認。管理 MCP 另驗 `catalog:manage`，既有評審憑證不擴權。取消探索及刪文防重新入庫的交易／鎖、OAuth 同意與部署契約見 [後台清理](ADMIN_CLEANUP.md)。

正式永久刪除使用既有 DATABASE_URL，連線後 SET LOCAL ROLE service_role 執行原 INVOKER RPC；不以 migration 角色的額外權限刪資料。SQL／等鎖分別限 45／3 秒，錯誤回滾整筆、日誌僅記 SQLSTATE，不輸出連線字串或原始例外。預覽、暫存與還原保留 Data API 路徑。資料庫維護則因 VACUUM 需要表擁有者權限而以 migration 角色執行固定語句，表名限兩張 allowlist，FULL 預設關閉並有回收量／配額閘門（見 #37）。

文章計數修復 RPC `reconcile_feed_article_count(uuid)` 為 `SECURITY INVOKER`，撤銷 PUBLIC／anon／authenticated EXECUTE，僅 service_role 可執行；與批次入庫共用來源列鎖，不擴大公開寫入權限。`20261210000300_lean_pipeline.sql` 新增的 `ingest_feed_items`、`begin_feed_refresh`、`finish_feed_refresh`、`known_discovery_hosts`、`mark_article_discovery`、`schema_storage_bytes` 與 `url_host` 同樣是 INVOKER、撤銷 PUBLIC／anon／authenticated、僅 service_role 可執行；`finish_feed_refresh` 只接受白名單欄位，其他 key 回 22023，不讓呼叫端以 jsonb 改寫任意來源欄位；計數 trigger 函式是 INVOKER，在寫入者自己的權限下執行（`tests/test_lean_pipeline_postgres.py` 驗證 anon／authenticated 無 EXECUTE）。失敗階段只保存固定碼，日誌不加入原始 DB／外連例外。

| 層 | 機制 | 位置 |
|----|------|------|
| Request 入口 | `Content-Length` > 6 MiB → 413（讀 body 前）；未宣告或宣告不實時改由串流位元組計數兜底，超額同樣 413（見 #27）——最外層 middleware | `main.py::MaxBodySizeMiddleware` |
| Client 識別 | `ProxyHeadersMiddleware(trusted_hosts="*")` + nginx `X-Forwarded-For $remote_addr` | `main.py`、`frontend/nginx.conf` |
| 濫用防護 | 預設每 IP 每端點 20 req / 60s，追蹤上限 10k clients；OPML 匯入每 IP 每 10 分鐘 5 個檔案；管理 MCP OAuth 驗證另限 60 req / 60s 與獨立 4 個並發名額 | `rate_limit.py`、`services/admin_review_mcp.py` |
| 外連目標 | `fetch_with_cap()` 對**初始 URL 與每個 redirect hop**都跑 `validate_fetch_url()`，阻擋私網 / loopback / link-local——本身是 `async def`，解析走專屬、固定大小的執行緒池且受逾時約束，不會卡住事件迴圈（見 #26）；傳輸層 `PinnedTransport` 對實際連線目標做獨立的單次解析並驗證，關閉 #22 記載的 DNS rebinding check-then-fetch 缺口；該解析同樣受呼叫端配置的連線逾時約束，且在同一個專屬、固定大小的執行緒池執行，逾時後即使查詢仍在跑也不會佔用 app 其他地方共用的預設執行緒池（見 #25） | `services/feed_discovery.py` |
| 爬取政策 | `allow_url` hook 掛在同一個 choke point，對初始 URL 與每個 hop 評估 denylist ∧ robots（在 SSRF gate 之後）| `services/feed_discovery.py`、`discovery_probe.py::_make_gate` |
| 外連大小 | `fetch_with_cap()` 串流 + 5 MiB（所有對外抓取共用）；robots.txt 另限 512 KiB | `services/feed_discovery.py`、`services/robots.py` |
| 自主爬取 | 總開關預設關；批次 / 並發 / per-host 延遲上限；robots 遵循；`POST /admin/discovery/run` 在停用時回 503 | `services/discovery_config.py`、`routers/admin_discovery.py` |
| XML 解析 | 全數 `defusedxml`（feed、OPML 上傳、遠端 OPML 目錄三條路徑）；JSON Feed 用標準 `json.loads`（只產生純資料，主體已受 `fetch_with_cap` 大小上限，`RecursionError` 與解析錯誤都正規化成 `ValueError`，欄位逐一檢查型別） | `rss_parser.py`、`routers/opml.py`、`services/directory_sources.py` |
| DB 查詢 | `escape_postgrest_literal()`（公開目錄與後台信息源的搜尋）、`.in_()` 取代手拼 filter、`.maybe_single()`；第三方字串一律不進 filter；id 類參數一律宣告 `UUID` 型別，格式錯誤在進 DB 呼叫前就回 422（見 #28） | `utils.py`、`routers/*`、`services/link_harvest.py::HostIndex` |
| 第三方文字落庫 | `sanitize_text()`（控制字元 / 零寬 / bidi override）、`sanitize_http_url()`（強制 http(s)）；候選審核、各匯入路徑（`clean_fetched_metadata()`）與排程補標題／網站網址都經過 | `services/discovery_candidates.py`、`services/source_visibility.py`、`services/feed_refresh.py` |
| 認證 | Supabase JWT，依 token `alg` 分流：`HS256` 用 `SUPABASE_JWT_SECRET`、`ES256`／`RS256` 用 JWKS（`jwt.PyJWKClient`，見 #31）；永久帳號必須帶 `is_anonymous=false`；帳號開了 TOTP 時 token 必須是 `aal2`（見 #42）；瀏覽器後台需管理員帳號以自己的驗證器代碼取得的管理 session（見 #43）；機器呼叫保留 `X-API-Key`；來源評審 MCP 另接受窄權限 OAuth | `auth.py`、`services/mfa.py`、`routers/admin.py`、`services/manage_auth.py`、`services/review_oauth.py` |
| 資料存取 | 專屬 `driftread` schema + scoped client；五張使用者資料表 RLS permanent-user owner-only；公開 feeds 僅 normal、raw articles 禁止 anon/authenticated SELECT，backend 共用 publication；系統狀態表 RLS 零公開 policy | `database.py`、`migrations/002`、`010`、`019`、`20261009*`，見 #32 |
| 錯誤訊息 | 不回傳原始外連例外文字 | `routers/discover.py`、`routers/admin.py` |
| 前端金鑰 | `frontend` 容器拒絕把 `sb_secret_` 或 `role=service_role` 的 key 寫進公開的 `env.js`（見 #39） | `frontend/docker-entrypoint.d/15-render-driftread-env.sh` |

## 改動時要注意的事

1. **新增任何會抓取使用者提供 URL 的程式碼** → 必須先 `validate_fetch_url()`，並透過 `fetch_with_cap()` / `fetch_and_parse()` 取得內容，不要自己寫 `httpx.get()`。
2. **新增任何 XML 解析** → 用 `defusedxml`，不要用 `xml.etree.ElementTree`。
3. **新增任何 PostgREST filter** → 用 `.in_()` / `.eq()` 等結構化 API；非不得已才用 `.or_()`，並且值一定過 `escape_postgrest_literal()`。
4. **「可能查不到」的單筆查詢** → 用 `.maybe_single()`，不要用 `.single()`。
5. **新增公開免認證端點** → 評估是否要掛 `rate_limit(...)`，特別是會觸發外連或大量 DB 工作的端點。
6. **測試用的 db mock** → 避免裸 `MagicMock()` 讓錯誤的方法名靜默通過（#20 的教訓）。
7. **環境變數** → 依 `AGENTS.md` 的「環境變數維護」同步 `.env.example`、`docker-compose.yml`、`scripts/gen_env.py` 三處（#15 就是漏了 compose 那一處）。
8. **新增任何「自主」（非使用者觸發）的外連迴圈** → 必須有獨立的 enable flag 且**預設關閉**、批次與並發上限、per-host 延遲，並經過 robots 檢查。對應的手動觸發端點要一起尊重那個 flag，否則「已停用」是個沒有意義的說法。
9. **新增任何抓取政策**（denylist、robots、allowlist）→ 掛在 `fetch_with_cap_response()` 的 `allow_url` hook 上，不要在各 call site 各寫一份。#22 與 #24 第 4 點是同一個教訓的兩次出現。
10. **任何寫入公開表的第三方文字** → 先過 `sanitize_text()` / `sanitize_http_url()`，前端只能用插值呈現，並且把我們自己算出的識別資訊（host）顯示在旁邊。
11. **任何用 `asyncio.to_thread()` 把阻塞呼叫丟到執行緒池的地方，若原本的呼叫受某個逾時約束** → 記得把那個逾時一併帶進 `asyncio.wait_for(...)`，不要假設「換成 to_thread 就自動安全」（#25 第八輪的教訓：卡住事件迴圈的問題解決了，但無界等待的問題還在，只是換了個形狀）。
12. **任何 `asyncio.wait_for(...)` 包住的阻塞工作，若逾時後底層呼叫仍可能繼續佔用執行緒** → 評估是否該走專屬、大小固定的 `ThreadPoolExecutor`（`loop.run_in_executor(executor, ...)`）而非 `asyncio.to_thread()`（一律用 process 共用的預設池），把可能累積的占用範圍限制在一個小池子裡，而不是波及 app 其他所有共用預設執行緒池的阻塞工作（#25 第九輪的教訓）。
13. **任何以 `DATABASE_URL` 直連、且不 `SET ROLE service_role` 的語句**（目前有 `services/manage_auth.py` 的管理員與管理 session、`services/mfa.py` 的 factor 查詢與 `services/db_maintenance.py` 的 VACUUM／pgstattuple）→ 只能是固定語句；識別字用 allowlist + `psycopg2.sql.Identifier`，值用 `%s` 參數，請求內容一律不拼進 SQL。需要鎖整張表的操作要預設關閉、人工確認、有 timeout，且不排程（#37）。
14. **新增任何需要登入的路徑** → 一律經過 `get_current_user()`／`get_optional_user()`，不要自己解 JWT：兩步驟驗證的 `aal` 檢查在那裡，繞過它就等於讓開了 TOTP 的帳號只靠密碼（#42）。


## 人工採納／不同意 AI 決策

人工 judgment 沿用管理驗證，來源評審 MCP key／OAuth token 無人工處置權限。同意的最終處置由服務端依鎖內 AI 結果推導；不同意不能提交與 AI 相同的處置，AI abstain 需明確選擇。判定限最新、候選版本一致的有效完成任務，候選必須仍待處理且沒有人工覆寫；保留 AI 原始結果並獨立記錄 human_review，不允許工具提交偽造人工欄位。批次各自驗證及交易，過期頁面或混合狀態不能直接套用同一個收錄結果。

近期收錄清單沿用管理驗證，最多 50 筆，不開放 MCP 人工處置權限。`feed_admissions` 開 RLS、無匿名／一般使用者 policy，僅 service_role 透過中央入庫交易記錄首次方式；回傳只有來源 metadata、時間、方式、引擎及候選／評審 ID，沒有樣本、原始 AI 回應或憑證。既有來源重連不得改寫首次證據，無證據的方式不從目前政策猜測。

## 來源評審與探索的獨立控制（#111）

來源評審採樣及 Jev 工作改由預設關閉的 `source.review.enabled` 獨立授權；保留原每 hop SSRF／robots／denylist、大小、租約及品質檢查。探索關閉不改寫 skip 或 AI 決策，首次抓取仍走 refresh 政策。歷史修復 RPC 為 service_role-only／INVOKER，預設 dry-run，版本、人工決策、有效樣本與 ledger 證據不符均不准入，不擴權管理 MCP。詳見 [歷史待覆核修復](SOURCE_REVIEW.md#探索解耦與歷史待覆核修復111)。
