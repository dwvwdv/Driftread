# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段二四一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段二六一」），把最舊的那一段（屆時為二四一～二五〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段二四一：CHANGELOG 歸檔階段二二一～二三〇（PR #303，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「二四一」時，二二一～二三〇要歸檔

### 做了什麼

- 二二一～二三〇原文搬到 `changelog-archive/stages-221-230.md`，內容逐字不變（這一段沒有需要補 `../` 的相對連結）
- 開頭改為「目前為階段二三一起」、下一次的例子改成二五一，歸檔索引最上方加一行

### 驗證

- 與 master 上的原文 diff 只差結尾空行；`scripts/check_docs.py` 通過

## 階段二四二：支援 RSS 1.0（RDF）feed（PR #304，2026-12-22）

### 為什麼

RSS 1.0（`rdf:RDF` 根元素）仍是許多老牌網站、日本的部落格與新聞入口的預設輸出；解析器只認 RSS 2.0 與 Atom，這類 feed 一律以「Unknown feed format」失敗，無法匯入或抓取。另外有些 RSS 2.0 feed 沿用 RSS 1.0 的習慣，只用 `dc:date` 標日期，文章因此沒有發布時間

### 做了什麼

- `rss_parser.py` 新增 `_parse_rdf()`：讀 RSS 1.0 命名空間的 channel 與同層的 item，標題／連結／摘要／`content:encoded` 與 RSS 2.0 同樣處理（純文字標題、相對網址補全、沒有標題時取內文開頭），作者與日期取 `dc:creator`／`dc:date`，語言取 `dc:language`；沒有 `<link>` 時退回 `rdf:about`
- RSS 2.0 項目沒有 `pubDate` 時改讀 `dc:date`
- 自動偵測：`services/feed_discovery.py` 的 `FEED_CONTENT_TYPES` 與瀏覽器擴充的 `content.js` 都接受 `application/rdf+xml`
- `docs/CRAWLER_OPERATIONS.md` 新增「支援的格式」；backend 測試覆蓋 RDF 的欄位、時區換算、相對網址與 `dc:date`，以及 HTML 的 rdf alternate link；擴充測試覆蓋偵測

### 驗證

- backend `pytest`（含真 PostgreSQL）2109 passed、4 skipped；`node --test extension/tests/*.test.js`（58 passed）；`scripts/check_docs.py` 通過
- 未驗證：真實 RSS 1.0 來源的匯入與排程抓取、瀏覽器中的擴充偵測

## 階段二四三：支援 JSON Feed（PR #305，2026-12-22）

### 為什麼

micro.blog 與不少靜態網站產生器提供 JSON Feed（jsonfeed.org），有些只提供它；解析器把內容當 XML，一律以「Malformed feed XML」失敗

### 做了什麼

- `rss_parser.py` 新增 `_parse_json_feed()`：`parse_feed()` 遇到以 `{` 開頭（可帶 BOM）的內容時改走 JSON；驗證 `version` 是 jsonfeed.org 的版本，所有欄位逐一檢查型別，型別不對就略過；標題純文字化、相對網址補全、沒有標題時取內文開頭，與其他格式一致
- `content_html` 為正文；只有 `content_text` 的貼文轉義後依空行分段成 `<p>`；作者依序取項目的 `authors`／`author`，沒有就用來源層級的；日期取 `date_published`，沒有則 `date_modified`；沒有 `url` 時用 `external_url`，再沒有才用 http(s) 的 `id`
- 自動偵測：`application/feed+json` 的 alternate link 列為候選（後端與瀏覽器擴充）；一般 `application/json` 的 link 不收，因為 WordPress 每頁都用它宣告 REST API，會在候選上限內擠掉真正的 feed；直接貼上的網址若回應 `application/json` 則嘗試解析（新增 `FEED_RESPONSE_TYPES`）
- 後台匯入頁與「解析失敗」狀態的說明不再只寫 RSS／Atom；`docs/CRAWLER_OPERATIONS.md` 的「支援的格式」補上 JSON Feed，SECURITY 防線總覽的「XML 解析」列補上 JSON 的處理
- 測試覆蓋欄位對應、純文字貼文、作者預設、非字串欄位、非 JSON Feed 與過深巢狀的拒絕、alternate link 的取捨與擴充偵測

### 驗證

- backend `pytest`（含真 PostgreSQL）2115 passed、4 skipped；`node --test extension/tests/*.test.js`（59 passed）；前端 `ng test`（957 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：真實 JSON Feed 來源的匯入與排程抓取

## 階段二四四：YouTube 等影音 feed 的項目有了摘要與縮圖（PR #306，2026-12-22）

### 為什麼

YouTube 頻道的 feed（Atom）以及不少影片、相片 feed 把唯一的說明放在 Media RSS 的 `<media:group><media:description>`，旁邊是 `<media:thumbnail>`；解析器只讀 `summary`／`content`／`description`，這類項目入庫時沒有摘要也沒有正文，列表沒有預覽、文章頁只剩原文連結

### 做了什麼

- `rss_parser.py` 新增 `_media_fallback()`：RSS 項目或 Atom entry 完全沒有摘要與正文時，取 `media:group` 內或項目上的 `media:description` 當摘要（空白收成一格），正文由縮圖（只收 http(s) 網址）加上轉義後依空行分段的描述組成；本來就有文字的項目不受影響
- `docs/CRAWLER_OPERATIONS.md` 的「支援的格式」補上；測試覆蓋 YouTube 形式的 `media:group`、描述中的角括號轉義、已有摘要時不覆蓋、非 http(s) 縮圖被略過，以及 RSS 項目直接帶 `media:*`

### 沒做的事

- 不嵌入影片播放器，正文只有縮圖與描述，影片仍從原文連結觀看
- 已入庫的空白項目在下次重抓時才會補上（版本規則照舊，每篇新增一次版本）

### 驗證

- backend `pytest`（含真 PostgreSQL）2117 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實 YouTube 頻道 feed 的抓取與文章頁的縮圖顯示

## 階段二四五：podcast 單集用 iTunes 標籤補上摘要（PR #307，2026-12-22）

### 為什麼

不少 podcast feed 的單集沒有 `<description>`，介紹只寫在 `itunes:summary` 或 `itunes:subtitle`；這些單集入庫時沒有摘要，列表看不出每集在講什麼

### 做了什麼

- `rss_parser.py`：RSS 項目沒有摘要、正文，Media RSS 也沒有描述時，改用 `itunes:summary`，再沒有則 `itunes:subtitle`，同樣轉成純文字；本來就有 `<description>` 的單集不受影響
- `docs/CRAWLER_OPERATIONS.md` 的「支援的格式」補上；測試覆蓋兩個標籤與已有描述時不覆蓋

### 驗證

- backend `pytest`（含真 PostgreSQL）2118 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實 podcast feed 的抓取

## 階段二四六：發現頁與擴充的說明不再只寫 RSS／Atom（PR #308，2026-12-22）

### 為什麼

前兩輪讓解析器支援 RSS 1.0 與 JSON Feed，但發現頁的副標題、找不到時的說明、擴充彈出視窗與 README 仍寫「RSS / Atom feed」，使用者會以為其他格式不能用

### 做了什麼

- 發現頁副標題改為「找出可用的 feed（RSS、Atom、RSS 1.0 或 JSON Feed）」，找不到時改說「沒有找到 feed」
- 擴充彈出視窗的空狀態改為「此頁面沒有偵測到 feed」
- README 與 FEATURES 的 Auto-discover 描述一併更新

### 驗證

- 前端 `ng test`（957 passed）與擴充 `node --test`（59 passed）通過；`scripts/check_docs.py` 通過

## 階段二四七：Atom 的純文字正文不再被當成 HTML（PR #309，2026-12-22）

### 為什麼

Atom 的 `<content type="text">` 是純文字，解析器卻直接存成 HTML：內文提到 `<script>` 之類的字會被前端的 sanitizer 當成標籤吃掉，空行分段也全部擠成一段

### 做了什麼

- `rss_parser.py` 新增 `_atom_html()`：`type="text"` 的正文轉義後依空行分段成 `<p>`；`html`／`xhtml` 照舊。規格上沒寫 type 時預設是文字，但有些產生器在 HTML 正文上省略 type，所以沒寫 type 且看起來是 HTML 的仍當 HTML
- 帶 `src` 的 `<content>`（正文在外部檔案，例如影片）明確不當正文，即使元素裡夾著文字
- 摘要的處理不變（純文字摘要不會被升級成正文）
- `docs/CRAWLER_OPERATIONS.md` 的「支援的格式」補上；測試覆蓋純文字的轉義與分段、沒寫 type 的 HTML、外部 `src`

### 驗證

- backend `pytest`（含真 PostgreSQL）2119 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實使用純文字正文的 Atom 來源

## 階段二四八：文章裡的相對圖片與連結以原文網址補全（PR #310，2026-12-22）

### 為什麼

很多自架部落格的正文用相對網址放圖片與連結（`<img src="/images/a.png">`）。文章頁直接渲染時，這些網址指向 Driftread 自己的網域，圖片全部破圖、連結打開 Driftread 的空白頁

### 做了什麼

- `shared/content-links.ts` 的 `decorate()` 多一個 base 參數：`img`／`iframe`／`source`／`video`／`audio` 的 `src`、`video` 的 `poster` 與 `a` 的 `href` 若是相對網址（包含 `//` 開頭），以文章原文網址補成絕對網址，結果必須是 http(s)；錨點（`#…`）、`data:`、`mailto:` 等已有 scheme 的不動；base 不是 http(s) 時完全不處理
- 補全後的連結沿用既有規則開新分頁
- 文章頁（正文與摘要）與離線文章頁傳入 `[obContentBase]`；在前端渲染時處理，已入庫的文章不必重抓、也不會產生新版本
- frontend README 的文章內容渲染段落與 FEATURES 的 `/articles/:id` 補上；spec 覆蓋各種相對寫法、不動的情況與無效的 base

### 已知限制

- 相對網址的圖片在補全前，瀏覽器可能已對 Driftread 自己的網域發出一次（失敗的）請求；不影響顯示，也不帶任何使用者資料

### 驗證

- 前端 `ng test`（959 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中真實文章的圖片顯示

## 階段二四九：正文圖片 srcset 裡的相對網址也補全（PR #311，2026-12-22）

### 為什麼

上一輪補全了 `src` 的相對網址，但支援 `srcset` 的瀏覽器會優先從 `srcset` 挑圖；Hugo 等產生器輸出的 `srcset` 也常是相對網址，這類圖片補了 `src` 仍然破圖

### 做了什麼

- `decorate()` 也處理 `img`／`source` 的 `srcset`：逐個候選把相對網址以原文網址補全，保留 `1x`、`800w` 等描述；已是絕對網址的候選不動，沒有變化時不改寫屬性
- frontend README 補上；spec 覆蓋混合相對與絕對候選、描述保留

### 驗證

- 前端 `ng test`（960 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中真實文章的圖片顯示

## 階段二五〇：延遲載入網站的文章圖片可以顯示（PR #312，2026-12-22）

### 為什麼

許多網站用 JavaScript 延遲載入圖片：真正的網址放在 `data-src`（或 `data-original`、`data-lazy-src`、`data-actualsrc`），`src` 是透明佔位圖或乾脆沒有。feed 正文原樣帶著這種寫法，沒有網站的腳本，圖片永遠是空白；Angular 的 sanitizer 還會把 `data-*` 屬性整個拿掉

### 做了什麼

- 新增 `shared/lazy-images.ts`：`promoteLazyImages()` 與 `lazyImages` pipe。正文同時含 `<img` 與這幾個屬性時，才用 `DOMParser` 解析成惰性文件（不執行腳本、不載入資源），把 `src` 缺少或看起來是佔位圖（`data:`、placeholder、blank、spacer、1x1 等）的圖片換成真正的網址；已有正常 `src` 的不動；其他正文原樣通過
- 文章頁的正文與摘要、離線文章頁的摘要在 `[innerHTML]` 綁定前先經過這個 pipe，之後仍由 sanitizer 檢查網址，並由上一輪的相對網址補全處理
- frontend README 的文章內容渲染與 FEATURES 的 `/articles/:id` 補上；spec 覆蓋四種屬性與佔位圖判斷、保留正常 `src`、一般正文原樣通過，以及解析過程不會執行任何腳本

### 驗證

- 前端 `ng test`（963 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中真實延遲載入網站的文章

## 階段二五一：CHANGELOG 歸檔階段二三一～二四〇（PR #313，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「二五一」時，二三一～二四〇要歸檔

### 做了什麼

- 二三一～二四〇原文搬到 `changelog-archive/stages-231-240.md`，只把一個指向 `CONTENT_MODEL.md` 的相對連結補上 `../`
- 開頭改為「目前為階段二四一起」、下一次的例子改成二六一，歸檔索引最上方加一行

### 驗證

- 與 master 上的原文 diff 只差那個連結與結尾空行；`scripts/check_docs.py` 通過

## 階段二五二：文章裡嵌入的影片改成連結，不再無聲消失（PR #314，2026-12-22）

### 為什麼

Angular 的 sanitizer 會把 `<iframe>` 整個移除；以 YouTube、Vimeo 影片為主體的文章打開後只剩前後文字，讀者看不出這裡原本有影片

### 做了什麼

- `shared/lazy-images.ts` 新增 `prepareArticleBody()` 與 `articleBody` pipe（取代上一輪的 `lazyImages`），在同一次惰性解析裡做兩件事：延遲載入圖片的網址搬到 `src`，以及把 http(s)（含 `//` 開頭）的 `<iframe>` 換成「嵌入內容：網域」的連結；不是網址的 iframe 照舊移除
- 只在正文含 `<img` 與延遲載入屬性、或含 `<iframe` 時才解析，其他正文原樣通過
- 連結段落有虛線框（`_prose.scss` 的 `.embed-link`），連結沿用既有規則開新分頁
- frontend README 與 FEATURES 的 `/articles/:id` 補上；spec 覆蓋 YouTube、`//` 開頭的 Vimeo、`javascript:` 被移除，以及與延遲載入圖片同時存在

### 沒做的事

- 不直接嵌入播放器：要開放 iframe 得繞過 sanitizer 或維護白名單，風險與維護成本都高

### 驗證

- 前端 `ng test`（965 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中真實含影片的文章

## 階段二五三：沒寫時區的發布時間依來源語言解讀（PR #315，2026-12-22）

### 為什麼

不少中文與日文 feed 的日期不帶時區（`2024-05-01 10:00:00`），寫的是當地時間；解析器把它當 UTC，文章頁顯示的發布時間晚了 8～9 小時，新文章的時間還會跑到未來（時間流排序已由 `timeline_at` 夾住，但顯示的時間是錯的）

### 做了什麼

- `rss_parser.py`：`_parse_date()` 多一個沒有時區時使用的預設時區；RSS 2.0、RSS 1.0 與 JSON Feed 依來源的語言決定：`zh*` 為 UTC+8，`ja`／`ko` 為 UTC+9，其他維持 UTC
- 有寫時區的日期一律照寫的；RFC 822 的 `-0000`（Python 解析成沒有時區）規格上是 UTC，維持 UTC
- 沒有時區的日期過去依伺服器本機時區解讀（容器是 UTC），現在明確指定，不再受主機設定影響
- Atom 規格要求日期帶時區，不套用
- `docs/CRAWLER_OPERATIONS.md` 補上；測試覆蓋中文、日文、英文、明確時區與 `-0000`

### 沒做的事

- 已入庫的文章不會改時間：依 [CONTENT_MODEL](CONTENT_MODEL.md)「發布時間與寫入放大」的規則，只有發布時間不同的重送不寫入，保留第一次取得的時間；只有之後新進來的文章會是正確時間

### 驗證

- backend `pytest`（含真 PostgreSQL）2120 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：真實中文、日文來源的重抓結果

## 階段二五四：個人 RSS 的項目標出來源與作者（PR #316，2026-12-22）

### 為什麼

個人 RSS（`GET /api/me/rss`）把所有訂閱來源混在一起，每個項目只有標題、連結、摘要與時間；匯入其他 RSS 閱讀器後看不出一篇文章來自哪個來源、誰寫的

### 做了什麼

- `services/consumption.py` 的 `rss_remix()`：每個項目加上 `<category>`（來源名稱）與 `dc:creator`（作者，沒有作者時用來源名稱），根元素宣告 Dublin Core 命名空間；都經既有的 `_xml()` 轉義
- RSS 2.0 的 `<source>` 規格要求來源 feed 的網址，publication 資料沒有這個欄位，所以不用
- `docs/CONSUMPTION_SURFACES.md` 補上；測試覆蓋有作者、只有來源、兩者都沒有

### 驗證

- backend `pytest`（含真 PostgreSQL）2121 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：匯入實際 RSS 閱讀器後的顯示

## 階段二五五：沒有標題的來源以網站主機名稱命名（PR #317，2026-12-22）

### 為什麼

channel 沒有 `<title>` 的 feed 匯入後一律叫「Untitled」，目錄、我的訂閱與搜尋裡可能有好幾個同名來源，看不出各自是哪個網站

### 做了什麼

- `rss_parser.py` 新增 `_feed_title()`：RSS 2.0、RSS 1.0、Atom 與 JSON Feed 的來源標題空白時，改用網站網址的主機名稱（去掉 `www.`），連網站網址都沒有才是 `Untitled`
- 來源標題在匯入時寫入，已存在的來源不受影響
- `docs/CRAWLER_OPERATIONS.md` 補上；測試覆蓋 RSS、Atom 與完全沒有網址的情況

### 驗證

- backend `pytest`（含真 PostgreSQL）2122 passed、4 skipped；`scripts/check_docs.py` 通過

## 階段二五六：OPML 匯入沒有標題的 feed 時改用 outline 的名稱（PR #318，2026-12-22）

### 為什麼

OPML 匯入建立新來源時以 feed 自己的標題為準（outline 名稱可能是別的閱讀器的暱稱）；但 feed 根本沒有標題時，之前存成「Untitled」、上一輪起是主機名稱，都比檔案裡 outline 的名稱差

### 做了什麼

- `ParsedFeed` 新增 `has_title`：來源標題是替代名稱（主機名稱或 `Untitled`）時為 False，四種格式都會設定
- `routers/opml.py`：feed 有自己的標題時照舊用它（outline 名稱另存為這位讀者的自訂名稱）；沒有時改用 outline 的名稱，再沒有才用替代名稱或網址
- `docs/CRAWLER_OPERATIONS.md` 補上；測試覆蓋沒有標題與有標題的兩種 feed，以及 `has_title`

### 驗證

- backend `pytest`（含真 PostgreSQL）2124 passed、4 skipped；`scripts/check_docs.py` 通過

## 階段二五七：仍叫「Untitled」的來源在抓取時補上 feed 的標題（PR #319，2026-12-22）

### 為什麼

來源標題只在匯入時寫入；之前匯入、當時沒有標題（或在新的命名規則之前）的來源永遠叫「Untitled」，即使 feed 後來有了標題

### 做了什麼

- `services/feed_refresh.py` 新增 `_name_untitled_feed()`：排程抓取成功、存的標題正好是 `Untitled`、且 feed 這次有自己的標題（`has_title`）時，把標題更新成 feed 的標題（收斂空白、最多 200 字）
- 只替換 `Untitled` 這個佔位名稱，更新條件含 `title = 'Untitled'`，期間有人改名就不覆蓋；任何其他標題都不動
- 用獨立的一次更新，不改 `finish_feed_refresh` 的欄位白名單，所以不需要 migration；失敗只記 log，不影響抓取結果
- `docs/CRAWLER_OPERATIONS.md` 補上；測試覆蓋佔位名稱被更新、真正的標題不動、feed 沒有標題時不動，以及條件式更新

### 驗證

- backend `pytest`（含真 PostgreSQL）2127 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：正式資料庫中既有 Untitled 來源的實際更新

## 階段二五八：來源缺少的描述與網站網址在抓取時補上（PR #320，2026-12-22）

### 為什麼

與標題一樣，來源的描述與網站網址只在匯入時寫入；匯入當時沒有這些資訊的來源，目錄裡一直沒有描述、信息源頁也沒有網站連結

### 做了什麼

- `services/feed_refresh.py` 新增 `_fill_feed_metadata()`：排程抓取成功後，存的描述或網站網址是空的而 feed 有提供時補上；描述去掉標籤、解碼實體、收斂空白、最多 1000 字，網站網址只收 http(s)、最多 2048 字
- 每個欄位各自以「仍是 NULL」為條件更新，已有值（包括後台設定的）一律不動；不改 `finish_feed_refresh` 白名單、不需要 migration；失敗只記 log
- `docs/CRAWLER_OPERATIONS.md` 補上；測試覆蓋兩個欄位的補值與轉換、條件式更新、已有值不動與非 http(s) 網址被略過

### 驗證

- backend `pytest`（含真 PostgreSQL）2129 passed、4 skipped；`scripts/check_docs.py` 通過
- 未驗證：正式資料庫的實際補值

## 階段二五九：來源描述裡的標籤與 &amp; 不再原樣顯示（PR #321，2026-12-22）

### 為什麼

來源描述在匯入時直接存 feed 給的文字，不少 feed 在描述裡放 HTML 或轉義過的實體；目錄卡片、猜你喜歡與信息源頁以插值顯示，畫面上出現 `<p>`、`&amp;` 等字樣

### 做了什麼

- 新增 `shared/plain-text.ts` 的 `plainText` pipe：沿用既有的 `stripHtml()`（確定是 HTML 才去掉標籤、解碼實體、收斂空白），結果仍以插值顯示
- 信息源目錄、猜你喜歡卡片與信息源頁的來源描述都經過這個 pipe；搜尋的來源結果原本就用 `stripHtml`
- spec 覆蓋標籤、實體與本來就是文字的角括號

### 驗證

- 前端 `ng test`（966 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面

## 階段二六〇：發現頁的候選 feed 顯示最近的文章標題（PR #322，2026-12-22）

### 為什麼

發現頁只顯示候選 feed 的名稱與網址；一個網站常有好幾個 feed（全站、分類、留言以外的子 feed），匯入前看不出各自放了什麼

### 做了什麼

- `services/feed_discovery.py`：`DiscoveryCandidate` 新增 `sample_titles`，取自驗證 feed 時已經解析的內容（不多發請求），最多 3 筆、收斂空白、每筆最多 200 字、略過 `Untitled`
- `POST /api/discover` 的每個候選回傳 `sample_titles`；前端發現頁的卡片在網址下方列出這些標題（插值顯示、超長截斷），清單帶有說明用的 `aria-label`
- FEATURES 的 API 與 `/discover` 路由補上；backend 測試覆蓋標題的挑選與 API 回傳，前端 spec 覆蓋卡片上的清單

### 驗證

- backend `pytest`（含真 PostgreSQL）2130 passed、4 skipped；前端 `ng test`（967 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器畫面與真實網站的探測
