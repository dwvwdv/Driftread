# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段一二一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段一四一」），把最舊的那一段（屆時為一二一～一三〇）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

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

## 階段一二一：CHANGELOG 歸檔階段一〇一～一一〇（PR #183，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「一二一」時，最近兩段是一一一～一二〇與一二一起，一〇一～一一〇要搬到歸檔。

### 做了什麼

- 階段一〇一～一一〇原文搬到 `changelog-archive/stages-101-110.md`；這段沒有相對連結，不需要調整。
- 開頭說明改為「目前為階段一一一起」，下次的例子改為寫下階段一三一時搬一一一～一二〇；歸檔索引加上一筆。

### 沒做的事

- 沒有改寫任何舊條目的內容。

### 驗證

- `scripts/check_docs.py` 通過。
- 歸檔內容與 master 原文逐字比對一致。

## 階段一二二：每日閱讀標出每篇文章的時間（PR #184，2026-12-22）

### 為什麼

每日閱讀列出某一天的文章，但每列只有標題、來源與摘要，看不出一篇是早上還是晚上進來的。後端的日報每筆其實帶著 `timeline_at`（日報就是用它切出那一天），前端的型別沒有宣告，也沒有顯示。

### 做了什麼

- 每列前面顯示 `HH:mm`，以日報所選的 IANA 時區計算（用 `Intl.DateTimeFormat` 的 `timeZone`），所以和那一天的切法一致，不會因為瀏覽器所在時區不同而錯一天。沒有 `timeline_at` 時退回 `published_at`，兩者都沒有就不顯示；瀏覽器不認得那個時區時也不顯示。
- 用 `<time datetime>` 標記原始時間；`DigestItem` 補上 `timeline_at`／`published_at`；`docs/FEATURES.md` 同步。

### 沒做的事

- 沒有加已讀狀態或依來源分組。

### 驗證

- 前端 `ng test` 全部通過（新增一項：Asia/Taipei 時區下 `01:05Z` 顯示 `09:05`、退回 `published_at`、`datetime` 屬性；原本的測試確認沒有時間時不顯示）；`ng build` 通過（initial total 412.54 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

## 階段一二三：站內換頁後鍵盤焦點移到主要內容（PR #185，2026-12-22）

### 為什麼

Angular 換頁不會重新載入頁面，鍵盤焦點留在剛按下的連結上；那個連結通常隨著舊頁面一起消失，焦點掉回文件開頭，螢幕閱讀器也沒有任何提示，鍵盤使用者要從頁首重新 Tab 過導覽列才回到內容。

### 做了什麼

- 一般頁面的外框（`public-layout`）在每次換頁後把焦點移到 `<main>`（原本就為「跳到主要內容」設好 `tabindex=-1`），下一次 Tab 與閱讀游標從新頁面的內容開始。
- 第一個頁面不動焦點，交給瀏覽器；只有查詢參數改變時（我的閱讀的篩選、搜尋字詞都寫在網址裡）也不動，焦點留在剛操作的控制項上。用 `preventScroll`，不影響返回時路由還原的捲動位置。
- `<main>` 被程式設定焦點時不畫焦點框。

### 沒做的事

- 沒有用 live region 朗讀新頁面的標題：文章頁的標題要等內容載入後才設定，換頁當下讀到的會是舊標題。
- 後台外框沒有改。

### 驗證

- 前端 `ng test` 全部通過（新增一項：第一頁與只改查詢參數時焦點不動，換到另一個路徑時焦點在 `<main>`）；`ng build` 通過（initial total 412.54 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際螢幕閱讀器與各瀏覽器的焦點框表現。

## 階段一二四：frontend 容器拒絕公開 service_role／secret key（PR #186，2026-12-22）

### 為什麼

`frontend` 容器把 `SUPABASE_ANON_KEY` 原樣寫進每位訪客都能下載的 `env.js`。`.env` 裡 backend 用的 `SUPABASE_KEY`（service_role）就在旁邊，兩者一填錯，可以繞過 RLS 的金鑰就公開在網路上，而網站照常運作，完全沒有提示（見 `docs/SECURITY.md` #39）。TODO 的「檢查 public client 僅使用 publishable key」也還沒有任何自動檢查。

### 做了什麼

- `frontend/docker-entrypoint.d/15-render-driftread-env.sh` 產生 `env.js` 前檢查 key：`sb_secret_` 開頭，或舊式 JWT payload 的 `role` 是 `service_role`，就印出原因（不印 key）並結束，nginx 不啟動、不產生 `env.js`。輸出與範本路徑可用 `DRIFTREAD_ENV_OUT`／`DRIFTREAD_ENV_TEMPLATE` 覆寫，只為了測試；容器內預設不變。
- `scripts/gen_env.py` 對同樣的情況與「和 `SUPABASE_KEY` 相同」提出警告。
- 新增 `backend/tests/test_frontend_env_guard.py`，實際執行這支 sh：兩種伺服器 key 都拒絕、錯誤輸出不含 key、不產生檔案；anon JWT、publishable key、無法解析的值與空值照常輸出。
- `docs/SECURITY.md` #39 與防線總覽、`docs/RUNBOOK.md` 部署說明、`TODO.md` 對應項目（部分完成）同步。

### 沒做的事

- 瀏覽器擴充的 key 由使用者自己填，不經過這個容器，沒有檢查；TODO 項目維持未完成。
- JWT 只解 payload、不驗簽，目的只是認出填錯的 key。

### 驗證

- backend 全部通過（含本機 PostgreSQL 16）。本機沒有 `envsubst`，四個「照常輸出」的案例在沙箱裡被 skip；另用一個暫時的 `envsubst` 替身跑過六個案例全部通過，CI 的 runner 有真的 `envsubst`。
- `scripts/check_docs.py` 通過。
- 未驗證：實際 build 的 nginx 映像（busybox `sh`／`base64`）中執行；腳本只用 POSIX sh 與 `cut`／`tr`／`sed`／`base64 -d`。

## 階段一二五：瀏覽器擴充拒絕把伺服器金鑰當成帳號 token（PR #187，2026-12-22）

### 為什麼

階段一二四讓 frontend 容器不會公開填錯的 service_role key，但 TODO 的「任何 frontend／extension 都不得含 service_role 或 secret key」還剩擴充端。擴充的設定頁要貼「登入帳號的 Access Token」，旁邊說明寫著不要填 service_role key；真的貼錯時，擴充會把它存進瀏覽器的 session storage，並送到使用者填的 API 網址——網址填錯就等於把金鑰交給別人。

### 做了什麼

- `extension/offline.js` 新增純函式 `serverKeyKind()`：`sb_secret_` 開頭回 `secret`，舊式 JWT payload 的 `role` 是 `service_role` 回 `service_role`，其他（含解析不了的值）回 `null`；只解 payload、不驗簽。
- `extension/options.js` 按「連線」時先檢查，是伺服器金鑰就清空欄位、顯示提示，不要求網域權限、不儲存、不送出任何請求。
- `TODO.md` 對應項目打勾；`docs/SECURITY.md` #39 補上擴充端；`extension/README.md` 說明同步。

### 沒做的事

- 一般使用者的帳號 token 本身仍由使用者貼上，PKCE 登入（TODO 另一項）沒有做。

### 驗證

- `node --test extension/tests/*.test.js` 全部通過（50 項，新增兩項：`serverKeyKind` 的各種輸入；設定頁對兩種伺服器金鑰都拒絕、沒有任何請求、session 沒有寫入）；`scripts/check_docs.py` 通過。
- 未驗證：實際在瀏覽器載入擴充。

## 階段一二六：frontend README 補上文字大小與快捷鍵的規則（PR #188，2026-12-22）

### 為什麼

這一輪加的兩個共用機制只寫在程式碼註解與 CHANGELOG 裡：`.prose` 依 `--read-scale` 重新定義字級 token（改 token 時要一起改），以及頁面快捷鍵必須先過 `ignoreShortcut()`、而且不能用 `.cdk-overlay-pane` 判斷對話框（階段一〇三修掉的 bug 就是這樣來的）。`frontend/README.md` 是前端現況文件，下一個加快捷鍵或改字級的人應該在那裡就看到。

### 做了什麼

- 「三條規則」第 3 條補上 `.prose` 的 `--read-scale` 與文字大小控制的位置。
- 新增「鍵盤快捷鍵」一節：掛法、`ignoreShortcut()` 的檢查項目、用 backdrop 而非 pane 判斷對話框的原因、`aria-keyshortcuts` 與說明面板共用清單。

### 沒做的事

- 沒有改程式碼。

### 驗證

- `scripts/check_docs.py` 通過。

## 階段一二七：擴充 popup 的「加入 Driftread」失敗後可以重試，並念出來源名稱（PR #189，2026-12-22）

### 為什麼

擴充 popup 會列出目前頁面偵測到的 feed，每個都有「加入 Driftread」。按下後若失敗（網路中斷、token 過期），按鈕會停在「失敗」並保持停用，只能關掉 popup 再開一次才能重試。頁面上有多個 feed 時，每個按鈕都叫「加入 Driftread」，螢幕閱讀器分不出是哪一個。列表原本用 `innerHTML` 組範本再填文字，雖然標題與網址最後都是 `textContent`，但這段結構不必經過 HTML 解析。

### 做了什麼

- 失敗時按鈕改為「失敗，重試」並重新啟用，`title` 顯示錯誤訊息；成功時維持「已加入 ✓」與停用。
- 每個按鈕的 `aria-label` 為「把「feed 標題」加入 Driftread」（沒有標題時用「(無標題)」）。
- 列表改用 `createElement` 建立，頁面提供的標題與網址只以文字放入。
- 新增 `extension/tests/popup-feeds.test.js`。

### 沒做的事

- 沒有改匯入本身的 API 呼叫或錯誤訊息內容。

### 驗證

- `node --test extension/tests/*.test.js` 全部通過（52 項，新增兩項：惡意標題只以文字呈現且按鈕帶名稱、失敗後可重試且第二次成功後停用）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器載入擴充。

## 階段一二八：擴充偵測 feed 時不再因一個壞連結整頁失效，重複開啟也不累積監聽（PR #190，2026-12-22）

### 為什麼

擴充的 `content.js` 掃描目前頁面的 `<link rel="alternate">`。只要其中一個 `href` 解析不成網址（例如 `http://[bad`），`new URL()` 丟出例外，整次偵測失敗，popup 會說「此頁面沒有偵測到 feed」，連正常的那幾個也看不到。同一個 feed 宣告兩次時會列兩次；非 http(s) 的 `href` 也會被列出來。另外 popup 每次打開都把 `content.js` 重新注入目前分頁，每次都再加一個訊息監聽，同一頁開幾次 popup 就有幾個監聽。

### 做了什麼

- 每個連結各自解析，失敗的略過；只列 http(s)；同一個絕對網址只列一次（保留第一個的標題）。
- 以 `globalThis` 上的旗標確保同一頁只註冊一個訊息監聽。
- 新增 `extension/tests/content-detect.test.js`。

### 沒做的事

- 沒有改偵測的類型條件（rss／atom／xml）。

### 驗證

- `node --test extension/tests/*.test.js` 全部通過（54 項，新增兩項：壞連結、重複、`javascript:` 與非 feed 類型的處理；同一頁執行兩次只有一個監聽）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器載入擴充。

## 階段一二九：任何頁面按 / 開啟搜尋（PR #191，2026-12-22）

### 為什麼

搜尋是找舊文章最快的方法，但要先移動到導覽列點「搜尋」，再點一次搜尋框。多數閱讀網站用 `/` 直接跳到搜尋，這裡的快捷鍵說明也沒有任何全站可用的鍵。

### 做了什麼

- 一般頁面的外框（`public-layout`）監聽 `/`：在搜尋頁就聚焦並選取搜尋框；在其他頁面開啟 `/search` 並帶導覽狀態，搜尋頁在畫面渲染後把游標放進搜尋框（在外框把焦點移到 `<main>` 之後，兩者不衝突）。同樣先過 `ignoreShortcut()`，在輸入欄位裡打 `/` 不受影響。
- 我的閱讀與閱讀頁的快捷鍵說明加上 `/ 搜尋`；`docs/FEATURES.md` 同步（順帶補上我的閱讀原本漏列的 `s`）。
- 讀目前導覽狀態改用 Angular 20.2 起的 `router.currentNavigation()` signal，不用已棄用的 `getCurrentNavigation()`。

### 沒做的事

- 後台沒有這個快捷鍵。

### 驗證

- 前端 `ng test` 全部通過（776 項，新增三項：其他頁按 `/` 帶狀態開啟搜尋、在搜尋頁直接聚焦且在輸入框內不攔截、搜尋頁只在帶狀態時聚焦）；`ng build` 通過（initial total 412.54 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

## 階段一三〇：來源頁的「返回」回到上一頁（PR #192，2026-12-22）

### 為什麼

來源頁左上角永遠是「返回信息源」，連到來源目錄。但讀者到來源頁的路很多：我的訂閱的卡片、閱讀頁標題下的來源名稱（階段一〇六起）、收藏清單的來源（階段一一〇起）、搜尋結果。從這些地方進來再按返回，會被帶到來源目錄而不是剛才的頁面，原本的列表與捲動位置也沒了。閱讀頁在階段七十九已經處理過同樣的問題。

### 做了什麼

- 和閱讀頁相同的判斷：從站內其他頁面進來時（瀏覽紀錄的 `navigationId` 大於 1）連結顯示「返回」，一般點擊回到上一頁；直接開啟（分享連結、新分頁）時仍是「返回信息源」連到目錄。
- 按著修飾鍵或中鍵點擊仍照連結開啟目錄。
- `docs/FEATURES.md` 的路由說明同步。

### 沒做的事

- 沒有把這段判斷抽成共用元件；目前只有兩頁使用。

### 驗證

- 前端 `ng test` 全部通過（778 項，新增兩項：站內進入時回上一頁、直接開啟與修飾鍵點擊不攔截）；`ng build` 通過（initial total 412.54 kB）；`scripts/check_docs.py` 通過。
- 未驗證：實際瀏覽器操作。

## 階段一三一：CHANGELOG 歸檔階段一一一～一二〇（PR #193，2026-12-22）

### 為什麼

開頭的規則是只保留最近兩個十位段；寫下第一個「一三一」時，最近兩段是一二一～一三〇與一三一起，一一一～一二〇要搬到歸檔。

### 做了什麼

- 階段一一一～一二〇原文搬到 `changelog-archive/stages-111-120.md`；這段沒有相對連結，不需要調整。
- 開頭說明改為「目前為階段一二一起」，下次的例子改為寫下階段一四一時搬一二一～一三〇；歸檔索引加上一筆。

### 沒做的事

- 沒有改寫任何舊條目的內容。

### 驗證

- `scripts/check_docs.py` 通過。
- 歸檔內容與 master 原文逐字比對一致。


## 階段一三二：離線閱讀列按鈕的可及名稱帶上文章標題（PR #194，2026-12-22）

### 為什麼

離線閱讀清單每一列都有「標為已讀」「收藏」「稍後讀」三個按鈕，螢幕閱讀器的按鈕清單只聽得到一長串相同的名稱，分不出是哪篇文章；階段一一二（列表）與一一三（卡片）已經修過同樣的問題，這頁漏掉了

### 做了什麼

- 三個按鈕加上 `aria-label`，以畫面上的文字開頭、接著文章標題（例如「收藏：標題」「已收藏：標題」），讓語音操作說出畫面文字仍能命中；收藏與稍後讀保留原本的 `aria-pressed`
- 無標題文章與列標題共用 `titleOf()`，一律顯示「（無標題）」
- spec 檢查三個按鈕的名稱

### 沒做的事

- 沒有改按鈕的樣式或文字

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際螢幕閱讀器朗讀

## 階段一三三：我的閱讀每列可直接收藏，`f` 收藏選取的文章（PR #195，2026-12-22）

### 為什麼

我的閱讀是主要閱讀入口，每列已經能標已讀與加入稍後讀，但收藏只能打開文章才按得到，打開又會把文章標成已讀；文章頁的 `f` 快捷鍵在列表上也沒有對應

### 做了什麼

- 每列在稍後讀按鈕旁加收藏按鈕（星號，`aria-label` 為「收藏：標題」，狀態放 `aria-pressed`），`f` 收藏或取消收藏選取的文章，快捷鍵說明一併列出
- 收藏狀態沿用原本的 `/me/bookmarks/lookup`：它本來就同時回傳收藏與稍後讀，這頁之前只用了稍後讀，所以沒有多一次請求
- 稍後讀與收藏共用同一段切換邏輯（樂觀更新、在途時忽略重複按、失敗回滾、換帳號後丟棄晚到的回應），只有文字不同
- FEATURES 的我的閱讀流段落補上這兩項

### 沒做的事

- 搜尋結果列表沒有加收藏按鈕

### 驗證

- 前端 `ng test` 與 `ng build` 通過，新增收藏切換、`f` 快捷鍵、查詢結果顯示與失敗回滾的測試；`scripts/check_docs.py` 通過
- 未驗證：實際瀏覽器操作

## 階段一三四：後台列表按鈕的可及名稱帶上對象名稱（PR #196，2026-12-22）

### 為什麼

後台的信息源、待探索來源、探索起點與目標、探索方向設定都是一列一組按鈕（「更新文章」「封存」「移除」「停用」「封鎖網域」「編輯」「刪除」），螢幕閱讀器的按鈕清單只聽得到一串相同名稱，按錯就是封存或刪掉別的來源；前台列表（階段一一二、一一三、一三二）已經修過同樣的問題

### 做了什麼

- 信息源（有效、已封存、抓取失敗三個分頁）的「來源設定」「更新文章／更新中」「立即重試／重試中」「封存」「恢復」帶上信息源標題
- 待探索來源的「移除」帶上網域，順便補上 `type="button"`
- 探索起點的「停用／啟用」帶上名稱（沒有名稱時用網址），探索目標的「封鎖網域」帶上網域
- 探索方向的「編輯」「停用／啟用」「刪除」帶上方向名稱
- 名稱都以畫面上的文字開頭；admin-feeds 與 admin-settings 的 spec 檢查名稱

### 沒做的事

- 候選審核卡片的按鈕沒有改：每張卡片本身已經是以標題命名的區塊，選取框也帶標題
- MCP 連線頁的按鈕早已帶上客戶端名稱

### 驗證

- 前端 `ng test` 與 `ng build` 通過；`scripts/check_docs.py` 通過
- 未驗證：實際螢幕閱讀器朗讀
