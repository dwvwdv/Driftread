# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段三〇一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段三二一」），把最舊的那一段（屆時為三〇一～三一〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段三〇一：後台側邊欄分組，儲存與清理工具搬到獨立頁面（PR #363，2026-12-23）

### 為什麼

使用者回饋後台「太過於雜亂」，希望重新設計得更順手。盤點後兩個問題最明顯：側邊欄是 11 個沒有分組的平鋪項目，每個階段加一頁就往下接一項；「總覽」一頁疊了探索開關、統計、排程器、儲存快照、容量趨勢、來源入庫量、文章上限、到期刪除、資料庫維護、手動觸發與健康度警示，要捲很久才看得到健康度。這是後台重新設計的第一個 PR，先處理資訊架構。

### 改了什麼

- 側邊欄依用途分成四組：「狀態」（總覽、儲存與容量）、「信息源」（候選審核、信息源管理、匯入、批量清理）、「探索」（待探索來源、探測與目錄）、「設定」（全域設定、執行設定、MCP 連線）。每組是 `role="group"` 並帶組名；768–1023px 的圖示窄欄放不下組名，改用分隔線區分。各項目換成能分辨的圖示（原本有三項共用放大鏡）。
- 新頁 `/manage/storage`「儲存與容量」：文章儲存量、每日容量趨勢、來源入庫量與各表用量、每來源文章上限、文章到期刪除、資料庫容量與維護從總覽搬過來，有自己的重新整理按鈕。
- 總覽只留自動探索開關、發現統計、排程器狀態、手動觸發與健康度警示。排程器狀態裡「正文縮減未啟用」的說明改指向「執行設定」，不再要使用者改 `ARTICLE_RETENTION_ENABLED`。
- CHANGELOG 歸檔階段二八一～二九〇。

### 沒做什麼

- 各頁內容本身沒有重排；全域設定、候選審核與信息源管理的版面整理留給後續 PR。
- 沒有改任何 API、資料表或設定；舊的 `/manage/dashboard` 網址照常可用。

### 驗證

- 前端 `ng test` 1003 passed（總覽的儲存相關測試搬到新頁的 spec，另補新頁失敗狀態與側邊欄分組測試）、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器上的窄欄與抽屜樣式（沙箱沒有瀏覽器 session 可登入後台）

## 階段三〇二：「全域設定」拆成「探測方向」與「AI 來源評審」兩頁（PR #364，2026-12-23）

### 為什麼

後台重新設計的第二步。「全域設定」頁同時放探測方向（決定探索往哪裡找）與 AI 來源評審（決定候選要不要收錄），兩件事用途不同、各有一顆儲存按鈕，放在同一頁容易按錯，也很難從名稱猜到評審設定在這裡。

### 改了什麼

- 新路由 `/manage/discovery-profiles`「探測方向」放在側邊欄「探索」組，`/manage/source-review`「AI 來源評審」放在「信息源」組、候選審核下方；「設定」組只剩執行設定與 MCP 連線。
- 兩頁共用同一個元件，由路由 `data.section` 決定顯示哪個表單；仍讀同一份 `GET /admin/settings`，各自保存版本與草稿，行為與原本一樣。評審頁不再讀起始網站佇列狀態。
- 儲存按鈕「儲存全域設定」改成「儲存探測方向」。
- 舊網址 `/manage/settings` 轉到探測方向。

### 沒做什麼

- 沒有改 API、資料表或設定格式；表單欄位與驗證不變。

### 驗證

- 前端 `ng test` 1004 passed（評審相關測試改在評審頁執行，另補兩頁各只顯示自己表單的測試）、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作（沙箱無法登入後台）

## 階段三〇三：後台側邊欄的候選審核顯示待審核數（PR #365，2026-12-23）

### 為什麼

後台重新設計的第三步。待審核候選是後台最常需要處理的事，但要點進總覽或候選審核才看得到還有多少，回到其他頁就看不到。

### 改了什麼

- 側邊欄「候選審核」旁顯示待審核數（超過 999 顯示 999+），滑過或用螢幕閱讀器可聽到「待審核 N 項，其中 M 項待複審」；待複審是待審核的一部分，不相加。圖示窄欄模式把數字放在圖示右上角。
- `AdminService.reviewQueue()` 讀 `/admin/discovery/stats` 與 `status=awaiting_human&page_size=1` 的總數；失敗回 null，不跳錯誤提示，因為所在的頁面會自己回報錯誤。
- 進後台與每次換頁時重讀，最多每 10 秒一次。

### 沒做什麼

- 沒有新增 API；沒有在處理完一筆候選後立刻更新數字（換頁時更新）。

### 驗證

- 前端 `ng test` 1006 passed（補數字、待複審說明、零筆與讀取失敗不顯示的測試）、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器上的樣式（沙箱無法登入後台）

## 階段三〇四：每個帳號都能開兩步驟驗證，開了就要在登入時輸入驗證碼（PR #366，2026-12-23）

### 為什麼

使用者要求「哪個帳號開了 2FA，登入前就要做驗證」。原本只有後台有 Telegram OTP，綁在 `MANAGE_OWNER_USER_ID` 一個帳號上，一般帳號只有密碼。這是第三項改進的第一步：先讓每個帳號都能開，下一步再把後台權限改成依帳號並用同一套驗證取代 Telegram。

### 改了什麼

- 採用 Supabase Auth MFA 的 TOTP（驗證器 App），不自己保存金鑰。
- 後端：`auth.py` 在 token 的 `aal` 不是 `aal2` 時查 `services/mfa.py`，帳號有已驗證的 factor 就回 401 `這個帳號已開啟兩步驟驗證，請先完成驗證`。查詢走 `DATABASE_URL` 的固定語句，每個帳號快取 30 秒；查不到回 503，不當成沒開。只在前端加步驟擋不住直接拿 `aal1` token 呼叫 API，所以檢查放在後端。
- 登入頁：密碼正確且帳號開了 TOTP 時，接著要求 6 位數代碼；可以「改用其他帳號」。已登入但這次還沒輸入代碼的 session（例如在別台裝置剛開啟）打開登入頁會直接停在代碼這一步，其他頁面上方會提示並帶回登入頁；API 回這個 401 時前端也會切到這個狀態。
- 新頁 `/me/security`「帳號安全」：開啟時顯示 QR code 與金鑰，輸入第一個代碼完成；已開啟時確認後可關閉。開始設定前會清掉之前沒完成的設定。帳號選單與行動版選單加入連結。
- 後台登入頁：管理員帳號若開了 TOTP，先輸入驗證器代碼，再寄 Telegram 驗證碼（下一步會拿掉 Telegram）。
- 新增語意 token `--qr-backdrop`，讓 QR code 在深色主題也印在白底上。
- 順手修掉 #363／#365 讓後台側邊欄樣式超過 4 kB 預算的警告：數字徽章改用全域 `.ob-chip`，新增全域 `.ob-sr-only`，窄欄的組與組之間改用間距區隔。

### 沒做什麼

- 後台權限仍是 `MANAGE_OWNER_USER_ID` 加 Telegram OTP；前台進後台的入口與依帳號的後台權限留給下一個 PR。
- 沒有復原碼。弄丟驗證器時，由管理者在 Supabase Dashboard 刪掉該帳號的 factor。
- 瀏覽器擴充貼的 Access Token 若來自開了 TOTP 的帳號，要在完成驗證後再複製（`aal2`）；擴充本身沒有改。

### 驗證

- backend `pytest`（含真 PostgreSQL）2222 passed、5 skipped；新增 `tests/test_mfa_enforcement.py`
- 前端 `ng test` 1020 passed、`ng build` 通過且沒有樣式預算警告
- `scripts/check_docs.py` 通過
- 未驗證：真的 Supabase 專案上的 TOTP 綁定與驗證、Dashboard 的 MFA 開關（沙箱沒有可登入的瀏覽器 session，也不碰正式環境）

## 階段三〇五：有後台權限的帳號從前台直接進後台，改用帳號自己的驗證器代碼取代 Telegram（PR #367，2026-12-23）

### 為什麼

使用者的第三項改進：「擁有後臺權限的帳號，應該要可以在前台直接切入後台；2FA 的驗證也需要改成根據帳號來做」。上一個 PR（#366）讓每個帳號都能開驗證器 App 的兩步驟驗證，這個 PR 把後台接上去。使用者確認了做法：後台權限要求帳號自己開了兩步驟驗證，不保留只用密碼進後台的路徑。

### 改了什麼

- 新 migration `20261223140000_admin_accounts.sql`：`driftread.admin_users`（RLS 零 policy、撤銷所有 Data API roles）。管理員是 `MANAGE_OWNER_USER_ID`（一定是）或名單裡的帳號。
- `services/manage_auth.py` 改寫：`admin()` 確認是管理員且 session 是 `aal2`；`elevate()` 另要求 JWT `amr` 有 5 分鐘內的 `totp`，才發 8 小時的管理 session。`require_session` 與來源評審 OAuth 同意都改用 `admin()`，每個後台請求重新確認，被移除的管理員或已不是 `aal2` 的 session 立即失效。登出不要求仍是管理員。
- API：新增 `GET /manage/auth/access`（`{is_admin}`）與 `POST /manage/auth/elevate`；移除 `/manage/auth/request`、`/verify` 與 Vault／pg_net 的 Telegram 送信。
- 前台：有後台權限的帳號在帳號選單與行動版選單看到「後台」。
- `/manage/login` 改寫：未登入先帳密登入；已登入的管理員直接到輸入代碼；每次進後台都要求一組新的代碼；沒開兩步驟驗證的管理員帶到「帳號安全」；沒有權限的帳號顯示無權限；可以改用其他帳號。

### 沒做什麼

- 新增、移除管理員的後台頁面留給下一個 PR；目前 `admin_users` 只能直接在資料庫新增。
- `manage_login_state` 表不再使用但先保留，不在這個 PR 刪表。
- Supabase Vault 裡的 Telegram 設定沒有動（其他 app 也在用）。

### 驗證

- backend `pytest`（含真 PostgreSQL）2215 passed、5 skipped（Telegram OTP 相關測試改寫成依帳號的版本）
- 前端 `ng test` 1023 passed、`ng build` 通過且沒有樣式預算警告
- `scripts/check_docs.py` 通過
- 未驗證：真的 Supabase 專案上的 `aal2`／`amr` 內容與進後台流程（沙箱沒有可登入的瀏覽器 session，也不碰正式環境）

## 階段三〇六：後台新增「管理員」頁，可以加入或移除有後台權限的帳號（PR #368，2026-12-23）

### 為什麼

#367 讓 `driftread.admin_users` 決定誰能進後台，但只能直接改資料庫。使用者說的是「擁有後臺權限的帳號」，這一頁讓管理員自己在後台管理名單。

### 改了什麼

- API：`GET／POST /manage/auth/admins` 與 `DELETE /manage/auth/admins/{user_id}`，只接受後台管理 session，機器 key 不能改名單。
- 加入：以 Email 找已存在、非匿名的帳號（不分大小寫），不建立帳號；名單會標出還沒開兩步驟驗證、因此還不能進後台的人。
- 移除：固定管理員與自己不能移除；移除時同一個交易刪掉對方的管理 session，並撤銷對方的 ChatGPT 來源評審連線。
- 前端 `/manage/admins` 放在側邊欄「設定」組；探測與目錄、MCP 連線換了圖示，讓每項都分得出來。

### 沒做什麼

- 沒有稽核紀錄頁，只保存 `created_by`。
- 沒有邀請或建立帳號的流程，註冊仍維持關閉。

### 驗證

- backend `pytest`（含真 PostgreSQL）2220 passed、5 skipped
- 前端 `ng test` 1027 passed、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：正式 Supabase 的 `auth.users` 查詢與實際瀏覽器操作（不碰正式環境）

## 階段三〇七：候選審核的分頁顯示總數，AI 指標收進可展開的區塊（PR #369，2026-12-23）

### 為什麼

後台重新設計的下一步，整理最常用、也最長的候選審核頁。切換分頁前看不到各分頁有幾筆；每張候選卡片把 AI 的四項指標、判斷依據代碼、理由與模型資訊全部攤開，一頁十幾張卡片時很難掃過去。

### 改了什麼

- 「待審核」「待複審」「已保留」按鈕帶上總數，例如「待審核（44）」。總數和側邊欄徽章共用 `AdminService.reviewQueue()`（新增已保留數），每次讀清單時一起更新；讀不到時只顯示名稱。
- 卡片保留 AI 建議、評審理由與操作按鈕；信心、品質、垃圾機率、相關性與判斷依據代碼收進預設收合的「評審指標與依據」。

### 沒做什麼

- 審核流程、按鈕與批次操作沒有改；手動審核設定的位置也沒動。

### 驗證

- 前端 `ng test` 1028 passed、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器上的版面（沙箱無法登入後台）

## 階段三〇八：信息源管理的來源設定表單排成欄位，每筆來源少兩行（PR #370，2026-12-23）

### 為什麼

後台重新設計的後續。信息源管理的「來源設定」表單沒有任何版面，標籤和選單擠在同一行、說明文字散在欄位之間；使用中分頁每筆來源最多五行，最近抓取、下次抓取與解析統計各佔一行，一頁 50 筆很長。

### 改了什麼

- 來源設定改成有框的區塊，四個欄位依寬度排成格線，每個欄位是「標籤、控制項、說明」，儲存與取消並排。
- 使用中分頁每筆來源：最近抓取與下次抓取合成一行，解析統計接在抓取狀態後面、以小字顯示。
- 移除 #366 新增的全域 `.ob-sr-only`，改用原本就有的 `.ob-visually-hidden`。

### 沒做什麼

- 欄位、驗證與 API 都沒有改；已封存與健康度偏低分頁不變。

### 驗證

- 前端 `ng test` 1029 passed、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器上的版面（沙箱無法登入後台）

## 階段三〇九：RUNBOOK 補上從 12-23 上午版本升級的步驟（PR #371，2026-12-23）

### 為什麼

上午部署後，master 又多了四支 migration，並把後台登入從 Telegram 驗證碼改成帳號自己的兩步驟驗證。各自的說明分散在 RUNBOOK 的五個段落，下一次部署時要自己拼出順序，也容易漏掉「先開 Supabase 的 TOTP」與「管理員先開兩步驟驗證」。

### 改了什麼

- RUNBOOK 新增「從 2026-12-23 上午的版本升級」：列出四支 migration、部署前要確認的兩件登入相關的事、部署指令、部署後的檢查（含開啟兩步驟驗證與進後台）與回滾的注意事項。

### 沒做什麼

- 只改文件，沒有程式碼；沒有部署。

### 驗證

- `scripts/check_docs.py` 通過


## 階段三一〇：AI 評審還在排隊時，候選也能直接手動審核（PR #372，2026-12-23）

### 為什麼

正式環境 2026-12-23 下午的 44 筆待審核候選，最新評審全是外部 Agent 的 `ready`（等待領取）。沒有接上管理 MCP 的 Agent 時，這些評審永遠不會被領走，而候選審核頁只在「沒有評審」或「評審失敗／暫緩」時提供手動審核，管理者完全動不了這 44 筆。2026-10-16 重新設計 AI 決策卡片時刻意禁止在途評審被手動繞過，前提是評審會在合理時間內完成；外部 Agent 引擎讓這個前提不再成立。

### 改了什麼

- 候選的最新評審是 `requested`、`preparing` 或 `ready` 且還沒有結果時，卡片與批次操作都提供手動收錄、保留與拒絕，標題改成「AI 還沒有決策」。
- 評審中（`leased`）與失效結果維持原本的限制；還沒有結果時也不能「同意 AI 決策」。
- 後端不用改：人工決定與模型結果原本就在資料庫層互斥，人工決定之後才送達的結果會標成 `overridden`（`tests/test_source_review_postgres.py::test_manual_candidate_action_fences_claimed_model` 已覆蓋）。

### 沒做什麼

- 沒有自動取消排隊中的評審；手動決定後，那筆評審之後若被領取，結果會被擋下。
- 沒有改 `source.review` 的設定；要讓 AI 自動評審，仍需要接上外部 Agent 或改用 Jev。

### 驗證

- 前端 `ng test` 1029 passed（新增等待中的三種狀態可以手動審核的測試，評審中與失效維持阻擋）、`ng build` 通過
- `scripts/check_docs.py` 通過
- 未驗證：正式環境的實際操作（不碰正式環境）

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
