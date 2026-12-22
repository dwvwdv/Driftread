# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段一八一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段二〇一」），把最舊的那一段（屆時為一八一～一九〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段一八一：CHANGELOG 歸檔階段一六一～一七〇（PR #243，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「一八一」時，最近兩段是一七一～一八〇與一八一起，一六一～一七〇要搬到歸檔

### 做了什麼

- 階段一六一～一七〇原文搬到 `changelog-archive/stages-161-170.md`；這段沒有相對連結，不需要調整
- 開頭說明改為「目前為階段一七一起」，下次的例子改為寫下階段一九一時搬一七一～一八〇；歸檔索引加上一筆

### 沒做的事

- 沒有改寫任何舊條目的內容

### 驗證

- `scripts/check_docs.py` 通過
- 歸檔內容與 master 原文逐字比對一致

## 階段一八二：我的閱讀與收藏的列表標出讀到一半的文章（PR #244，2026-12-22）

### 為什麼

階段一八〇讓文章頁記得讀到哪裡，但要打開文章才知道；在稍後閱讀或我的閱讀裡，看不出哪幾篇是讀到一半、可以接著讀的

### 做了什麼

- `ReadingProgressService` 改成每個分頁只讀一次 localStorage、以 signal 保存，列表逐列查詢不必每次解析儲存內容；寫入時同步更新
- 我的閱讀與收藏／稍後閱讀的每一列，若這位讀者在這篇有存位置，就在右側標出「讀到 N%」
- FEATURES 的 `/articles/:id` 補上；spec 覆蓋收藏頁與我的閱讀各自的標記

### 沒做的事

- 信息源頁、搜尋與每日閱讀的列表沒有加；另一個分頁讀到的位置要重新整理後才會出現

### 驗證

- 前端 `ng test`（878 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中的列表版面

## 階段一八三：每日閱讀帶上已讀狀態，已讀的文章變淡，文章頁可跳下一篇未讀（PR #245，2026-12-22）

### 為什麼

每日閱讀是一天的讀物清單，但列表看不出哪幾篇已經讀過；階段一七六讓文章頁能在這一天裡往下讀，也因為沒有已讀狀態而不能用「下一篇未讀」跳過讀過的

### 做了什麼

- `GET /me/digest` 每篇多帶呼叫者自己的 `is_read`：組好當天的文章後，以一次 `user_article_reads` 查詢（`user_id` 加上這些文章 id）取得；當天沒有文章就不查。MCP 的 digest 工具共用同一個函式，也一併帶上
- 每日閱讀的已讀文章標題變淡（與信息源頁、搜尋相同），點開時先把那一列標成已讀並更新返回記憶
- 文章頁走每日閱讀時，「下一篇未讀」與 `n` 可用；打開或切換已讀時同步更新記住的那一天
- 修正 FEATURES：階段一七七與一七九的說明誤加在 API 表的 `/me/bookmarks`、`/me/digest`、`/recommendations` 列，移回前端路由表；API 表的 `/me/digest` 與 CONSUMPTION_SURFACES 補上 `is_read`
- 測試：digest 帶已讀、空的一天不查已讀、`test_me_isolation.py` 新增 digest 已讀查詢的跨使用者隔離；前端 spec 覆蓋已讀變淡、點開標已讀，以及文章頁的下一篇未讀與同步

### 沒做的事

- 沒有改 `list_personal_publications` 的 SQL，所以沒有新 migration；已讀改由應用層查詢補上
- 每日閱讀沒有「標為已讀」按鈕

### 驗證

- 後端 pytest（含 PostgreSQL，2042 passed、4 skipped）；前端 `ng test`（879 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：正式 Supabase 與實際瀏覽器操作

## 階段一八四：每日閱讀可以把這一天全部標為已讀（PR #246，2026-12-22）

### 為什麼

階段一八三讓每日閱讀帶上已讀狀態，但瀏覽完一天、決定其餘不讀時，只能一篇篇打開；我的閱讀早就有「目前頁面全部已讀」

### 做了什麼

- 每日閱讀有未讀文章時，摘要列旁顯示「這天全部已讀（N 篇）」；按下後先把列表顯示為已讀，再以一次 `POST /me/reads/mark-all` 帶上當天未讀的 id（每天最多 100 篇，在端點的 500 筆上限內），失敗時還原並提示
- 寫入進行中按鈕停用；換日期或換帳號後才回來的結果不提示
- FEATURES 的 `/me/digest` 補上；spec 覆蓋一次請求、樂觀更新與失敗還原

### 沒做的事

- 沒有確認對話框：範圍就是畫面上這一天，按鈕寫明篇數
- 我的閱讀已載入的列表與未讀數不會即時同步，回到我的閱讀重新整理後才會反映

### 驗證

- 前端 `ng test`（881 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一八五：在其他頁面標的已讀，我的閱讀與導覽列的未讀數會跟上（PR #247，2026-12-22）

### 為什麼

我的閱讀把已載入的列保留 5 分鐘，導覽列的未讀數也只在打開我的閱讀時重讀。在每日閱讀按「這天全部已讀」、在信息源頁切換已讀，或在文章頁讀一篇不在已載入時間流裡的文章之後，導覽列的未讀數不變，回到我的閱讀那些列也還顯示未讀

### 做了什麼

- 新增 `ReadEvents`：每日閱讀、信息源頁與文章頁在伺服器確認已讀／未讀後發出通知；頁面不必依賴 `ReadingStreamService`
- `ReadingStreamService` 收到通知後，更新已載入的列（自己有寫入進行中的列維持那筆寫入），並記下確認時間，讓之前發出的頁面請求不會把它蓋回；未讀數改為重新讀取，因為它不知道那些文章是否算在內
- FEATURES 的我的閱讀流補上；spec 覆蓋列與未讀數同步、進行中的寫入不被覆蓋，以及每日閱讀與信息源頁發出通知

### 沒做的事

- 另一個分頁（瀏覽器分頁）的變更不會同步
- 信息源頁的收藏切換與收藏頁沒有類似的同步

### 驗證

- 前端 `ng test`（883 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一八六：文章頁可以分享或複製原文連結（PR #248，2026-12-22）

### 為什麼

在手機或安裝的 App 裡讀到想傳給別人的文章，只能先開原文再從瀏覽器分享；桌面上也得自己選取頁尾的網址複製

### 做了什麼

- 文章頁頁尾、原文網址旁多一個按鈕：瀏覽器有系統分享選單（Web Share API）時是「分享」，打開分享選單；沒有時是「複製連結」，複製後提示
- 分享的是原文網址，因為那是任何人（不論有沒有帳號）都打得開的頁面；網址不是網頁位址時改用這一頁
- 關掉分享選單不算錯誤；複製失敗時提示
- FEATURES 的 `/articles/:id` 補上；spec 覆蓋複製、複製失敗，以及分享選單與關閉不提示

### 沒做的事

- 沒有快捷鍵；沒有分享到特定服務的按鈕

### 驗證

- 前端 `ng test`（886 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際手機上的分享選單與桌面瀏覽器的剪貼簿權限

## 階段一八七：JWKS 端點連不上時回 503 而非 401，錯誤不再帶出外連訊息（PR #249，2026-12-22）

### 為什麼

ES256／RS256 token 的驗證要向 Supabase 的 JWKS 端點取金鑰。端點連不上時，`auth.py` 把 PyJWT 的例外訊息（含外連網址與 socket 錯誤）原樣放進 401 的回應，違反 AGENTS 的「錯誤回應不得帶出原始外連例外文字」；而且那是暫時中斷，回 401 會讓 MCP 用戶端與前端當成需要重新登入

### 做了什麼

- `PyJWKClientConnectionError` 改回 503「暫時無法驗證登入，請稍後再試」與 `Retry-After: 5`，log 只記例外類型
- 其他 `PyJWKClientError`（例如找不到對應的 `kid`）維持 401，訊息固定，不帶程式庫原文
- MCP 端點只在 401／403 附 `WWW-Authenticate: Bearer`；503 改帶原本的 `Retry-After`，不讓用戶端為一次中斷重新授權
- SECURITY.md 新增 #40；測試覆蓋 503、回應與 log 不含錯誤原文、未知 `kid` 的固定訊息，以及 MCP 的 503 不附 challenge

### 沒做的事

- token 本身的驗證錯誤（過期、簽章不符）仍帶 PyJWT 的訊息，那段文字不含外連內容
- 公開端點的選擇性登入（`get_optional_user`）在 503 時照舊當成未登入

### 驗證

- 後端 pytest（含 PostgreSQL，2044 passed、4 skipped）與 pyflakes 通過；`scripts/check_docs.py` 通過
- 未驗證：正式 Supabase JWKS 端點的實際中斷情境

## 階段一八八：文章頁頂端的閱讀進度條，繼續閱讀時顯示剩下幾分鐘（PR #250，2026-12-22）

### 為什麼

長文章讀到一半時，看不出還剩多少；階段一八〇的「從上次讀到的地方繼續」只寫了百分比，讀者不知道接著讀要花多久

### 做了什麼

- 文章頁的視窗頂端多一條 3px 的進度條，隨捲動填滿（`transform: scaleX`，不觸發版面重算），換文章時歸零；純裝飾，`aria-hidden`
- 「從上次讀到的地方繼續」在知道估計閱讀時間時，補上「剩約 N 分鐘」（無條件進位、至少 1 分鐘）
- FEATURES 的 `/articles/:id` 補上；spec 覆蓋進度條跟著捲動與剩餘分鐘

### 沒做的事

- 其他頁面沒有進度條

### 驗證

- 前端 `ng test`（886 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中進度條與頁首的重疊

## 階段一八九：信息源頁、搜尋與每日閱讀的列表也標出讀到一半的文章（PR #251，2026-12-22）

### 為什麼

階段一八二只在我的閱讀與收藏標出「讀到 N%」，信息源頁、搜尋結果與每日閱讀看不出哪幾篇讀到一半；而且兩個頁面各自寫了一份同樣的查詢與模板

### 做了什麼

- 新增 `shared/read-progress-chip.ts` 的 `ReadProgressChip`（`<app-read-progress [articleId]>`），依目前讀者查 `ReadingProgressService`，有位置才顯示「讀到 N%」
- 我的閱讀與收藏改用它，移除各自的 `progressOf()`；信息源頁（登入時）、搜尋的文章結果與每日閱讀的列也加上
- FEATURES 的 `/articles/:id` 改寫；spec 覆蓋元件顯示、換文章與其他讀者不顯示，原本兩頁的測試照舊通過

### 沒做的事

- 離線閱讀的列表沒有加，那裡的讀者可能是另一個離線帳號

### 驗證

- 前端 `ng test`（888 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中的列表版面

## 階段一九〇：文章頁與離線文章頁按 u 返回列表（PR #252，2026-12-22）

### 為什麼

用 `j`／`k` 在文章頁往下讀之後，要回到列表只能伸手去點「返回」；鍵盤閱讀的流程到最後一步斷掉

### 做了什麼

- 文章頁按 `u` 與點「返回」相同：從站內進來時回上一頁（列表與捲動位置都在），直接開啟時到這篇的信息源頁；快捷鍵說明與「返回」連結的 `aria-keyshortcuts` 一併補上
- 離線文章頁按 `u` 回到離線閱讀
- FEATURES 的 `/articles/:id`、`/me/offline/:id` 補上；spec 覆蓋兩種返回與離線頁

### 沒做的事

- 信息源頁與其他列表頁沒有 `u`

### 驗證

- 前端 `ng test`（891 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一九一：CHANGELOG 歸檔階段一七一～一八〇（PR #253，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「一九一」時，最近兩段是一八一～一九〇與一九一起，一七一～一八〇要搬到歸檔

### 做了什麼

- 階段一七一～一八〇原文搬到 `changelog-archive/stages-171-180.md`；這段沒有相對連結，不需要調整
- 開頭說明改為「目前為階段一八一起」，下次的例子改為寫下階段二〇一時搬一八一～一九〇；歸檔索引加上一筆

### 沒做的事

- 沒有改寫任何舊條目的內容

### 驗證

- `scripts/check_docs.py` 通過
- 歸檔內容與 master 原文逐字比對一致

## 階段一九二：文章頁的上一篇／下一篇邏輯拆成 ReaderWalk（PR #254，2026-12-22）

### 為什麼

階段一六九到一八三陸續讓文章頁能在信息源頁、收藏、搜尋與每日閱讀裡往下讀並先載入下一頁，這些邏輯全部堆在 `ArticleReader`，元件長到 738 行，和已讀、收藏、捲動位置等其他職責混在一起，之後再加一種列表都得在大元件裡找位置

### 做了什麼

- 新增 `components/article-reader/reader-walk.ts` 的 `ReaderWalk`（由 `ArticleReader` 自己的 `providers` 提供，每個文章頁一份）：解析導覽 state、找出要走的列表、上一篇／下一篇／下一篇未讀、在最後一篇時載入下一頁、已讀變更時同步記住的列表，以及切換文章時帶的 state
- `ArticleReader` 只把自己的文章與在時間流的位置交給它，模板與對外的 `prevInStream`／`nextInStream`／`nextUnreadInStream`／`walkLabel` 名稱不變；元件減到 566 行
- 行為沒有改變，既有的 spec 全部照舊通過

### 沒做的事

- 時間流自己的「讀到最後一篇先載入下一頁」與選取同步仍留在元件，因為它們直接操作 `ReadingStreamService`
- 沒有新增功能

### 驗證

- 前端 `ng test`（891 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過

## 階段一九三：猜你喜歡預先抓下一張卡片的最新文章標題（PR #255，2026-12-22）

### 為什麼

階段一七九的最新文章標題在換到下一張卡片時才開始抓，標題晚一下才出現，卡片的高度跟著跳動

### 做了什麼

- 顯示一張卡片時，一併抓它後面那一張的標題；每個來源仍只抓一次，換卡片時通常已經抓好
- FEATURES 的 `/recommendations` 改寫；spec 改為驗證預先抓下一張

### 沒做的事

- 只往後預抓一張；一次推薦 50 張不一次全抓

### 驗證

- 前端 `ng test`（891 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器中換卡片的畫面

## 階段一九四：登出時刪除這位讀者在瀏覽器裡記的閱讀位置（PR #256，2026-12-22）

### 為什麼

階段一八〇把讀到一半的位置依讀者存在 localStorage。換帳號不會看到別人的位置，但登出後那些紀錄仍留在瀏覽器裡，共用電腦上看得出這位讀者在讀哪些文章；離線閱讀的私人快取在登出時本來就會清除，這份資料應該同樣處理

### 做了什麼

- `ReadingProgressService.forget(owner)` 刪除這位讀者的全部位置，並寫回 localStorage
- 導覽列的「登出」先刪除位置，再清除離線快取、登出（登出失敗時已刪除的位置不會回來，與離線快取相同）
- FEATURES 的 `/articles/:id` 補上；spec 覆蓋只刪這位讀者、寫回儲存，以及登出順序

### 沒做的事

- session 自然過期（沒有按登出）時不刪除，下次同一位讀者登入仍可接著讀

### 驗證

- 前端 `ng test`（892 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一九五：文章頁可以把正文改成黑體（PR #257，2026-12-22）

### 為什麼

正文預設用明體（serif）字型組合。沒有安裝繁體中文明體的電腦（例如預設的 Windows）會退回舊式的細明體，長文讀起來吃力；有些讀者在螢幕上也偏好黑體

### 做了什麼

- A−／A+ 旁多一個「黑體」切換鈕（`aria-pressed` 表示狀態），按下後正文改用介面的黑體組合，再按一次改回明體
- 選擇存在瀏覽器的 localStorage，與文字大小相同；文章頁與離線文章頁共用
- 實作上只覆寫正文欄的 `--font-read`，標題、程式碼等原本另外指定字型的地方不受影響
- FEATURES 的 `/articles/:id` 補上；spec 覆蓋服務的切換與記憶、按鈕狀態，以及文章頁套用到正文欄

### 沒做的事

- 沒有更多字型選項，也沒有載入網路字型（維持零 webfont 請求）

### 驗證

- 前端 `ng test`（895 passed）與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際在 Windows 等環境的字型呈現

## 階段一九六：中文與日文搜尋找得到詞中的片段（PR #258，2026-12-22）

### 為什麼

全文搜尋一律用 PostgreSQL 的 `simple` 設定，它的 parser 把一整段沒有空白的漢字當成一個詞：「台灣半導體產業發展」只產生一個 token，搜「半導體」、「產業」都找不到，只有輸入整段一模一樣的文字才會命中。Driftread 收錄大量中文來源，這等於中文讀者的搜尋幾乎不能用（在本機 PostgreSQL 重現）

### 做了什麼

- 新 migration `20261222120000_cjk_search.sql`：`driftread.cjk_bigram_text()` 把連續的漢字與假名切成重疊的二元詞（「半導體」→「半導 導體」），`driftread.search_document()` 另外把每個 CJK 字各接一份在後面，讓單字查詢也找得到；`articles` 與 `feeds` 的 `search_vector` 改用它重建，`article_publications` view 照原樣重建。搜尋 RPC 都只比對 `search_vector`，所以不用改
- 查詢端 `services/search_text.py::websearch_query()` 用同一套規則改寫，含 CJK 的詞包成片語，要求二元詞相鄰；`-`、引號片語與 `or` 照舊。文章搜尋、來源搜尋與 MCP `search` 都經過它；沒有 CJK 的查詢原樣送出
- 沒有選中文斷詞 extension：Supabase 不保證能裝 zhparser／pg_jieba，二元切詞不依賴詞典，日文也適用
- 測試：`tests/test_cjk_search_postgres.py` 在真 PostgreSQL 比對 Python 與 SQL 的切詞結果，並驗證詞中片段、單字、否定、片語相鄰、日文、來源搜尋、`search_publications` RPC、migration 重跑與權限；`tests/test_search_text.py` 覆蓋查詢改寫；`tests/test_search.py` 確認兩個端點送出改寫後的查詢
- FEATURES 的「全文搜尋」、RUNBOOK（新段落，一次升級的 migration 數改為十三支）與 TODO 一併更新

### 沒做的事

- 命中摘要的 `ts_headline` 不認得二元詞，中文結果顯示摘要開頭、沒有粗體標示
- 相鄰二元詞就算命中，跨詞邊界的組合（「灣半」）也會命中；排序仍是 `ts_rank_cd`
- 韓文本來以空白分詞，不切二元詞
- 切詞用 plpgsql 逐字處理，本機量測一篇約 520 字的中文文字多約 0.8 ms 寫入時間；沒有改成 C extension

### 驗證

- backend `pytest`（含真 PostgreSQL，2076 passed，4 skipped）；`scripts/check_docs.py` 通過
- 未驗證：正式資料庫套用（重寫 `articles`／`feeds` 兩張表，部署由使用者執行）

## 階段一九七：中文搜尋結果的摘要片段標出命中的詞（PR #259，2026-12-22）

### 為什麼

階段一九六讓中文詞找得到文章，但命中摘要由 `ts_headline` 產生，它照原文斷詞，一整段漢字仍是一個詞，認不得二元詞，所以中文結果只顯示摘要開頭、沒有任何粗體。讀者看不出這篇為什麼符合，詞出現在摘要後段時更是完全看不到

### 做了什麼

- `services/search_text.py` 新增 `cjk_terms()`（查詢裡的中文詞，略過開頭是 `-` 的否定詞）與 `cjk_snippet()`：在文字中找第一個中文詞，取前 30 字起約 100 字，每個中文詞以 `<b>` 標示，其餘文字做 HTML 跳脫，前後被截斷時補「…」
- `routers/search.py` 的文章與來源搜尋在片段沒有任何 `<b>` 時改用它：文章用回傳的摘要，來源用 `rss_parser._plain_text()` 去掉標籤後的描述。片段已經標了其他詞（例如同一查詢的英文字）就保留；文字裡沒有這個詞（只命中標題）時維持原片段
- 前端不用改：`shared/highlight.ts` 原本就只把 `<b>` 當標示並解開 entity
- FEATURES 的「全文搜尋」限制說明一併更新

### 沒做的事

- 混合查詢裡 `ts_headline` 已經標了英文字時，中文詞不會另外標示
- MCP `search` 不回傳片段，不受影響

### 驗證

- backend `pytest`（含真 PostgreSQL，2083 passed，4 skipped）與 `scripts/check_docs.py` 通過；新增 `tests/test_search.py` 兩個端點案例與 `tests/test_search_text.py` 的切片、標示、跳脫案例
- 未驗證：實際瀏覽器畫面
