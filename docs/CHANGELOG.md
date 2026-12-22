# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段五十一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段七十一」），把最舊的那一段（屆時為五十一～六十）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

- [階段四十一～五十（管理登入與 Telegram OTP、來源評審與 MCP、容量歷史、來源診斷，2026-10-12 ~ 10-17）](changelog-archive/stages-41-50.md)
- [階段三十一～四十（閱讀流 reconciliation、JWKS、全文搜尋、推薦回饋到文章版本上限，2026-09-07 ~ 10-12）](changelog-archive/stages-31-40.md)
- [階段二十一～三十（訂閱與閱讀、部署 runbook、個人化隔離，2026-08-18 ~ 09-03）](changelog-archive/stages-21-30.md)
- [階段十一～二十（PR #25–#34 與 schema 隔離、runtime config，2026-07-30 ~ 08-17）](changelog-archive/stages-11-20.md)
- [階段一～十（PR #1–#24，2026-05-07 ~ 07-30）](changelog-archive/stages-01-10.md)

---

## 階段五十一：後台批量清理、探索管道控制與 MCP（PR #109，2026-10-18）

來源及文章累積相同性質內容後，原後台只能逐筆封存來源，待探索前沿也只有封鎖整個網域，缺少集中整理與單一網址取消。新增兩個管理頁與共用 REST／MCP 操作，處理前先顯示可檢查的分組證據及影響範圍。

- `/manage/cleanup` 依來源分類、網域、標題、文章 canonical URL 或正文 hash 整理，支援搜尋、使用中／暫存篩選、當頁選取及每批最多 50 筆。來源暫存沿用封存，文章暫存保留原 ID、版本與使用者資料，統一 publication 隱藏並可還原。永久刪除必須先暫存及明確確認，前端先 dry-run 顯示文章／訂閱／收藏／已讀影響數；部分業務衝突逐筆回報，保留失敗選取。
- 新私有文章刪除標記與來源列鎖，避免文章被後續或在途 RSS ingestion 重新插回；文章刪除重算來源計數。來源刪除依既有 FK 清除文章及使用者關聯，不轉移／合併個人資料。
- `/manage/pending-sources` 顯示等待探索／重試的 URL、引用證據、發現方式、下次執行及失敗原因，支援單筆／批次移除。removed 標記以 URL 為界，不封鎖同 host 其他 URL、不因收割立即重新入列。worker 執行前重查，候選 INSERT 與取消共用列鎖，晚到更新不能復活；已送出的網路請求仍可能完成。
- 總覽與待探索頁新增共用的自動探索暫停／啟用面板，以 `app_settings.discovery.control` 與版本檢查即時控制 API／worker，不必重啟。保留佇列與既有 RSS 更新；進行中的探索通常在一秒輪詢內取消，已送出的網路／資料庫工作可能完成。取樣與 Jev 停止啟動新工作，在途付費結果仍可保存，但暫停期間 AI 收錄轉待人工；SQL 共享設定列鎖序列化暫停與自動准入。環境變數仍是部署上限，故預設關閉的部署不能由後台自行開啟。
- 管理 MCP 新增 `get_discovery_control`、`set_discovery_enabled`、`list_cleanup_items`、`apply_cleanup_batch`、`list_pending_discovery_targets`、`remove_pending_discovery_targets`。新增獨立 `catalog:manage` OAuth scope、明確同意頁及可選 `CATALOG_MANAGEMENT_MCP_KEY`；既有來源評審 key／grant 不擴權，新的管理 key 也不能執行來源評審。個人唯讀 MCP 保持原範圍。
- migrations `20261018033131_admin_cleanup.sql` 與 `20261018034910_discovery_control.sql` 由 Supabase CLI 建立檔名，再放入專案既有 migration runner；新表 RLS 零公開 policy，RPC 為 INVOKER 且僅授權 service_role。先停舊 worker，由 API 套兩支 migration，再更新 worker／frontend；沒有對正式資料執行清理或啟用額外爬取。操作、限制及部署見 [後台清理](ADMIN_CLEANUP.md)。
- 未加入語意模型、背景自動刪除或跨來源資料合併；分類／同網域只是整理證據，不代表低品質。來源暫存保留既有文章可讀，文章計數仍含暫存實體列。沒有解除 removed 的操作，未阻止管理員未來明確重新匯入已刪來源。

- Review 修正：初始 OAuth challenge 與省略 scope 的註冊預設同步要求 `catalog:manage`，明確指定的窄 scope 及舊 grant 不自動擴權。移除前在目標列鎖內檢查既有候選，已完成探測但尚未更新狀態時回報逐筆衝突；真 PostgreSQL 雙連線驗證候選先寫入與取消先鎖定兩種順序，避免假成功。

驗證：本地 PostgreSQL 17 完整 backend 1563 passed、frontend 42 files／492 tests 與 production build 通過；另驗證 service_role 真實寫入、migration 重跑、刪除 cascade、取消與在途 INSERT／文章 ingestion 的鎖競跑、官方 MCP SDK 的 key／OAuth 權限分隔、控制設定失敗即停止與並行版本衝突、暫停與自動准入／AI 結果的 SQL 鎖，以及前端舊回應與確認取消／失敗選取。自行檢查時補上 removed 後仍可明確封鎖網域的狀態轉換，避免前沿頁顯示封鎖成功卻無效；晚到候選同樣拒絕。文件與 diff 檢查通過。Build 保留既有 initial bundle 警告（511.85 kB／500 kB）；實際瀏覽器畫面未驗證（環境未安裝 Chromium），正式 Supabase／部署與 ChatGPT 重新授權未驗證。review 事件 hook 工具不可用，依 AGENTS.md 建立每小時追蹤，合併／關閉後停止，無新進展不通知。

## 階段五十二：Offbeat token 對齊設計系統 v1（PR #110，2026-10-20）

五個專案（Driftread、Lazyrhythm、WorldPane、LazyEmbed、無感記帳）各自沿用不同時期的 Offbeat 色值，這一輪以 lazyrhythm 的 Offbeat 設計系統（tokens v1）為唯一標準統一。Driftread 是最接近的一個，差在文字 token 只量了 `surface-base`，卡片內（raised）與標題欄（sunken）的小字掉到 AA 以下。

- `_tokens.scss`：深色 `--text-dim` 由舊 dim `#9aa0ad`（sunken 3.29:1）改為 `#b8bdc8`（6.63／5.34／4.58）；深色 `--accent`／`--info-ink` 由 frost1（sunken 4.31:1）改為提亮一階的 `#93c6d4`，frost1 仍是主按鈕與 checkbox 的填色。
- 深色 `--success-ink`／`--caution-ink`／`--special-ink` 不再直接用 Aurora 原色，改為各自提亮的 `*-ink-dark`；`--danger-ink` 由 `#e08b93` 改為 `#f4abb2`。淺色 `success-ink`、`special-ink` 修正為 `#4d683a`、`#755770`。
- 新增 `--border-control`（深 `#838ea6`／淺 `#76859c`，≥ 3:1），幽靈按鈕與 checkbox 外框改用它；`--border` 維持裝飾性的低對比。
- 新增 `--danger-fill-hover`（`#8f3a42`，6.39:1）：危險按鈕 hover 原本換回 aurora_red，snow2 字只剩 3.55:1。
- `frontend/README.md` 的「對比度」補上標準來源與三層底色原則。

- Review 修正：`--border-control` 只在 base／raised 上 ≥ 3:1，幽靈按鈕 hover 換到 sunken 底時外框掉到 2.6:1，hover 時外框改用 `--accent`（sunken 上 4.63:1）；後台 AI 結果區塊本身是 sunken 底，靜止的幽靈按鈕一樣掉到 2.6:1，因此幽靈按鈕改為自帶 `--surface-raised` 底，不再透明，外框對比不再取決於所在容器。後台網域群組的標題欄也是 sunken 底、裡面有 checkbox，問題的根因是設計系統的 `border-control`（`#838ea6`／`#76859c`）只保證 base／raised，因此把它各調一階為 `#919bb1`／`#707e95`，三層底色都 ≥ 3:1；這組值已回寫到 Offbeat 設計系統，五個專案同步更新。

沒做的事：元件結構、圓角（已是 0）、偏移陰影、字族與字級都已符合設計系統，不動；只改色值，不改語意 token 名稱。

驗證：`npm test`（42 files／492 tests）與 `npm run build` 通過；build 的 initial bundle 預算警告（512 kB／500 kB）在本 PR 之前就存在，與色值無關。未在瀏覽器實際目視比對。

## 階段五十三：來源評審與探索開關解耦（PR #112，2026-10-20）

#111 的根因是探索暫停同時阻擋評審排程、採樣與 AI metadata 准入，SQL 還將有效 accept 改為 awaiting_human，覆蓋 skip_human_review 的語義。新增 migration `20261020080000_review_independence.sql`，僅讓 referrer_auto 探索收錄遵守 discovery pause；AI 收錄與人工覆核政策獨立，保留有效樣本、品質／信心／相關性／垃圾門檻、租約、快照、候選版本、人工覆寫及冪等交易。

- worker 常駐監看 source.review，即使 FEED_DISCOVERY_ENABLED=false 也能準備既有候選及執行獨立評審；評審停用時不啟動新採樣或付費，skip 不啟動評審或探索。每 hop 仍驗證政策及來源安全防線，首次抓取沿用 refresh。其他部署排程全關時仍有評審監看及本地容量工作，需要可用 DB；不新增環境變數。
- MCP review_policy 的評審可用性改由 source.review 與引擎憑證決定，探索部署／暫停僅作獨立診斷；探索狀態讀取錯誤不阻止讀取評審政策。後台設定與探索面板說明同步更新。
- 新提交記錄 gate_reason。歷史不自動回填；reconcile_source_review 預設 dry-run，只有舊 policy skip=true／AI accept 與 migration ledger 提交時段等證據明確，且目前政策、候選版本、最新任務、無人工處置、有效快照與原始 analysis_results、品質門檻均通過，才允許逐筆修復。保留原結果，另記 reconciled_discovery_pause；重跑不重複收錄、不重送模型請求。預覽／逐筆 apply 腳本見 scripts/reconcile_source_review_holds.py。
- 2026-10-20 15:11–15:12（UTC+8）正式 Supabase 僅 SELECT 查核：source.review v5 enabled=true／skip=true，discovery.control v2 enabled=false。99 筆 awaiting_human 中，68 筆依舊 SQL 與 ledger 證據屬探索暫停，68 筆均通過目前修復資格預檢；其餘 31 筆為原 policy skip=false，政策版本較舊，不列入修復。沒有人工覆寫、候選變更或過期／缺失快照混入那 68 筆。此為升級前等價查詢預覽，部署後必須再以新 RPC 重新檢查；未更新正式 schema、評審或來源，未將 99 筆無差別放行。
- 本機 PostgreSQL 17.11 完整 backend：1610 passed、0 skipped；frontend 42 files／492 tests 與 production build 通過（既有 initial bundle warning：511.85 kB／500 kB）。覆蓋探索／skip 四格、部署開關與 review.enabled／skip 組合、MCP 官方 SDK 及 REST、品質與租約保護、service_role-only 權限、migration 重跑不改設定、真實舊 SQL 產生 hold 的 dry-run／逐筆 apply 與原始結果冪等、CLI 原因統計及保留人工覆核。文件檢查與 git diff --check 通過。
- 正式部署、Supabase 新 migration／RPC、實際瀏覽器與 Jev 付費請求未驗證；不自動變更正式開關或修復那 68 筆。部署先停舊 worker，由 API 套 migration 並 healthy 後啟動同版 worker／frontend。

- Docker 補充驗證：原 Dockerfile 的線上安裝受容器 DNS／proxy 解析限制而未成功；使用相同 Python 3.12 base、相同 requirements 與原始碼，在暫存 context 以預下載 wheel 離線建置測試 image。容器內 140 項評審／探索／MCP／API／歷史修復 PostgreSQL 測試通過；另兩次重新建立容器並重跑正式 migration runner，確認同一隔離測試 DB 的探索暫停、評審政策、版本與時間戳逐字保留。不是正式部署或正式資料庫重啟驗收。
- GitHub review 事件 hook 工具不可用；已建立 PR #112 每小時追蹤，合併／關閉後停止，無實質新進展不通知。初次查核無 review／未解決 thread，GitHub 自動 review 正在執行。

- Review 修正（P2）：README 與 .env.example 仍誤稱 FEED_REFRESH_ENABLED=false 會讓 worker 退出，RUNBOOK 每日容量段也保留三排程全關即退出的舊契約。同步改為只停 refresh，說明評審監看與容量採樣仍存取 DB；完全停用使用 docker compose stop worker，後續部署使用 --scale worker=0，並註明單次 stop 會被後續完整 up 重新啟動。Compose 與 gen_env 註解同步，沒有變更設定值或執行行為。文件檢查、diff 檢查與 gen_env Python 語法檢查通過；本次僅文件／註解，未重跑既有程式測試、未操作正式容器或資料。

- 主分支同步：納入已合併 PR #110 的 Offbeat token／控制項對比修正，完整保留其歷史條目與樣式；只解決雙方於 changelog 檔尾追加的衝突。#110 已使用階段五十二，因此本 PR 原條目順延為五十三，仍維持一個 PR 一個條目，不新增第二份修復紀錄。來源評審、歷史修復資格與正式開關均未變更。同步後前端 42 files／492 tests 與 production build 通過（initial bundle 512.45 kB／500 kB，延續主分支既有警告），文件與 diff 檢查通過；backend 與先前通過 1610 tests 的版本逐字相同，未重跑後端或 Docker 測試。

## 階段五十四：大量文章來源永久刪除逾時修復（PR #113，2026-10-20）

正式「Українська правда」的永久刪除在 REST 顯示 500，管理 MCP 也失敗。Supabase postgres logs 確認 `apply_cleanup_batch` 的來源 cascade 遇到 statement timeout；回滾量測刪除剩餘 4,990 篇與版本／探索關聯約 7.5 秒，逼近 PostgREST 預設短逾時。清單快取原顯示 5,990 篇，以 dry-run 實際計數作準。

- REST／MCP 共用 cleanup adapter 的正式刪除改透過既有 DATABASE_URL 呼叫同一 INVOKER RPC，SET LOCAL ROLE service_role 保持原權限。連線 5 秒、SQL 45 秒、等鎖 3 秒；逾時／死鎖或連線問題回安全的 503，失敗整批回滾並關閉連線。預覽、暫存、還原、明確 ID／確認與來源列鎖維持原契約。
- 新增 `20261020132503_cleanup_cascade_indexes.sql`（Supabase CLI 產生檔名），補七個來源／文章外鍵索引。保留舊 migration，不改 RLS／公開權限，不調高全域或 Data API 角色逾時。
- 已以 Supabase MCP、service_role 與原 RPC 成功永久刪除指定來源及剩餘 4,990 篇，零訂閱／收藏／已讀受影響；管理 MCP 搜尋為 0，資料庫確認來源、文章與來源探索證據均為 0。七個索引已直接套用正式資料庫；API 部署時 runner 可冪等補記專案 ledger。

驗證：本地 PostgreSQL 18.4 同步 PR #112 後全部 backend **1618 passed**；包含短逾時失敗／回滾後以新 adapter 成功、未暫存仍拒絕、service_role cascade／匿名拒絕、索引重跑、錯誤訊息不洩漏與連線收尾。文件檢查與 diff 檢查通過。正式 security／performance advisors 已讀取，本次七個外鍵未再列缺索引；其餘既有及其他 schema 的告警未擴大處理，參見 [外鍵索引診斷](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys)。未更動 frontend，未執行瀏覽器驗收；API image 尚未部署，須合併並更新 API 才啟用新 adapter。未加入背景刪除、改寫同步 ledger 或修復全站文章計數快取；極大量單批仍受 45 秒上限，逾時需縮小批次。GitHub review 事件 hook 工具不可用，依既有 Codex 規範另設每小時追蹤。

## 階段五十五：探索暫停涵蓋文章入庫，並停止 pubDate 重送的寫入放大（PR #115，issue #114，2026-10-21）

#114 的唯讀診斷指出：後台已暫停自動探索（`discovery.control.enabled=false`），`discovery_targets` 仍持續新增 `article_link`；`article_revisions` 24 小時內 1,704 筆只差 `published_at`，單一來源（Korea Times，15 分鐘間隔）就占 1,589 筆。本 PR 依 issue 建議先修 A、B，並順手處理同一支 SQL 函式裡的 C；D、E 的政策與容量治理需要使用者決定，留給後續。

**A：探索暫停沒有涵蓋文章入庫路徑（已修）**

- 根因成立：`upsert_articles()` 只看部署開關 `FEED_DISCOVERY_ENABLED`，沒看持久化的 `discovery.control`。worker 的 discovery cycle 有被 `can_start()`／`while_enabled()` 擋下，但 RSS refresh 與 discover/import 走的是文章入庫路徑，照常解析外連並經 `harvest_pending_articles()` 寫入 frontier。逐一檢查其他寫 `discovery_targets`／referrer／候選的入口（`link_harvest.harvest_one`、`directory_sources`、`discovery_probe.record_candidates`）都在 discovery cycle 內，已受暫停控制；唯一的例外是管理員手動 seed（`POST /admin/discovery/targets`），屬明確的人工操作，維持不擋。
- 修法：新增 `_discovery_active()`，部署開關與持久化開關都開才做外連解析與採集。每 200 篇一批讀一次開關（不逐篇查詢），已讀到啟用的那一批可以完成、下一批起生效；讀取失敗視同暫停並記 warning，不讓 refresh 失敗。文章本身照常保存，`FEED_REFRESH_ENABLED` 與 `source.review` 都不受影響。
- 副作用（已寫進 GLOBAL_SETTINGS／CRAWLER_OPERATIONS）：暫停期間入庫的版本留在待抽取佇列，恢復後由 backlog 補抽；但正文縮減要求「完整抽取過目前版本」，所以暫停越久，能縮減的正文越少。這和 `FEED_DISCOVERY_ENABLED=false` 的既有行為一致，本 PR 沒有改變縮減條件，列為待決策。

**B：純 `published_at` 變動造成寫入放大（已修）**

- 根因成立：`ingest_article_batch` 的 `ON CONFLICT ... WHERE` 與 `prepare_article_revision()` 都把 `published_at` 算進「有變動」。每次 restamp 都會 UPDATE 文章列（MVCC 舊列、`search_vector`／GIN 維護）、新增版本，並觸發 `sync_articles` → `sync_changes` 的全域失效（`user_id` 為 NULL，所有使用者的增量同步都會被判定有變更）。
- 新 migration `20261021100000_ingest_write_amplification.sql` 只替換 `ingest_article_batch`：正文 hash／標題／摘要／作者都沒變時，`published_at` 的改變（含變成 NULL）不寫入，保留第一次取得的值；原本 NULL、來源補上日期則寫入一次；其他欄位有真正變動時，`published_at` 一併採用來源當下的值。revision trigger 沒改，因為非入庫路徑（抽取標記、正文縮減）本來就不動 `published_at`。
- 代價：只改日期、其他完全不變的純日期更正不再反映。`timeline_at` 取 `least(published_at, discovered_at)`，往後挪的日期本來就不影響時間流排序；往前修正則會遺失。是否接受純日期更正列為待決策，要改只需新增一支 migration 調整 `CASE`。
- `feed_refresh` 的自適應間隔是用文章數差計算 `new_articles`，不看 `touched`，所以 Korea Times 的 15 分鐘間隔來自真實的新文章，本 PR 不影響排程。

**C：`article_discoveries` 每次 refresh 都更新（已修寫入面）**

- 同一支函式的 provenance upsert 改成：觀測 hash 改變立即更新；否則 `last_seen_at` 超過 6 小時才更新。查過 repo 內沒有程式或文件讀 `article_discoveries.last_seen_at`，`(article_id,origin,source_url)` 唯一性與多入口證據不變。15 分鐘間隔的來源寫入量約降為 1/24。

**沒做的事（D、E 與決策清單）**

- 沒有刪除任何文章、索引，也沒有改正文保存語意或縮減條件。沒有加每來源每日入庫上限、異常 revision-rate 偵測或自動封存；issue 的數據顯示近期新增主要是真實新聞（2,800 篇中 2,618 篇發布與入庫相差不到一天），限額屬產品政策。
- 沒有啟用 retention 排程，也沒動 `ARTICLE_RETENTION_ENABLED` 預設值；正式容器的實際值本 PR 無法確認。`VACUUM FULL` 不應成為例行任務的說明與每表 heap／TOAST／index 監控留給後續。
- 待使用者決定：是否接受純日期更正、每來源每日入庫預算與告警、正文保存天數與是否啟用定時 retention、探索暫停期間未抽取版本是否允許縮減（代價是那些正文的外連永遠不會被探勘）。

驗證：本地 PostgreSQL 16 跑完整 backend **1625 passed**（含真 PostgreSQL 測試）。新增 `tests/test_ingest_write_amplification_postgres.py`：先在移除新 migration 的情況下確認 4 個測試中 3 個失敗（重現根因），套用後全過；涵蓋連續 20 次 restamp 不改文章 ctid／版本數／`sync_changes`、標題／正文／摘要／作者變動仍建立版本並帶入新日期、NULL 日期補一次、provenance hash 立即更新與 `last_seen_at` 6 小時節流。`tests/test_articles_service.py` 新增持久化暫停仍入庫但不碰 frontier、開關讀取失敗不影響入庫、每批讀一次開關三個測試。文件檢查通過。**未驗證**：正式環境部署後的寫入量變化（需部署後 24–72 小時比對每小時新增文章、更新、版本、探索 target 與各表容量），未動 frontend。

## 階段五十六：#114 D／E 的容量與入庫觀測，以及 #92 PWA 行動閱讀出口（PR #116，issue #114／#92，2026-10-22）

PR #115 修好 A、B、C 後，#114 剩下的 D、E 需要先能「看見」才能決定政策：營運無法分辨 DB 成長是有效資料還是 VACUUM 已回收、可在表內重用但檔案沒縮小的空間；也看不到哪個來源一天入庫多少、哪個來源反覆產生版本；正式 `worker_runs` 沒有 retention 紀錄，無法確認 worker 容器的 `ARTICLE_RETENTION_ENABLED` 實際值。本 PR 只做唯讀觀測與後台顯示，不改任何產品政策。

**E：每表容量與 MVCC**

- 新 migration `20261022020000_storage_observability.sql` 在既有每日容量採樣的同一列保存 `tables` 快照（同一 advisory lock、UTC 每日去重、90 天保存）：`driftread` 總量前 25 大的表，加上固定的 articles／article_revisions／article_discoveries／sync_changes／discovery_targets／background_jobs，記錄 heap／TOAST／index bytes、live／dead tuples、累積 INSERT／UPDATE／DELETE／HOT、vacuum／autovacuum 時間與次數，以及資料庫 `stats_reset`。只讀 catalog 與統計，不掃表內容；部署當天已採樣的日子會補一次表快照，不重掃文章。
- `GET /admin/retention/tables` 回傳即時快照與相鄰兩日的區間增量。累積計數遇到 stats reset、單表重設或 crash recovery 而變小時，增量為 null（後台顯示「無法計算」），不顯示負數；容量變化保留負值。dead tuples 是估計值，不安裝 `pgstattuple`。

**D 與 B 的最後一點：來源入庫量與版本異常**

- `source_ingest_activity` 只走新增的 `article_revisions(recorded_at)` 索引的時間範圍，再以主鍵關聯文章，不全表掃描。新文章入庫時一定在同一交易記錄版本，所以新增篇數即使第 1 版被 10 版上限清掉仍是精確值；版本更新數在單篇一天超過 10 次時是下限。另外以前一版比較，區分正文變更與僅中繼資料變更，並列出舊文回填篇數，區分刊登時間與入庫時間。
- `GET /admin/operations/ingest` 列出最近 24 小時新增最多與版本更新最多的來源。標示門檻：新增 ≥ 500 篇；版本更新 ≥ 200 次；或至少 30 次且每篇平均 ≥ 3 次。只標示，不限額、不節流、不封存。

**retention 實際狀態**

- 每個 worker loop 的 heartbeat 帶上 worker 自己解析的排程設定（refresh／discovery 部署開關、retention 啟用、mode、天數、批次、間隔；只有布林與整數），`/admin/operations` 回傳最新一筆帶設定的 `worker_config` 與各 kind 最近一次 run（新增 `worker_runs(kind, started_at DESC)` 索引）。舊版 worker 不回報時顯示「狀態未知」，不當成已停用。API 容器的環境可能與 worker 不同，所以不從 API 讀。
- 後台管理首頁新增「來源入庫量與版本更新」「每表容量與 MVCC」面板（寬表在自己的捲動區內，不撐寬 390px 頁面），並在排程器狀態顯示正文縮減排程的實際設定與 retention／storage 最近一次執行。

**沒做的事**

- 沒有每來源每日入庫上限、異常來源節流或封存、retention 啟用或預設值變更，也沒有刪除資料或索引、改 `search_vector`；這些仍待使用者決定。沒有每小時寫入量的時間序列；部署前後 24–72 小時的比對要用這些面板人工觀察。
- 部署注意：`article_revisions(recorded_at)` 以一般 `CREATE INDEX` 建立，建立期間會短暫擋住文章更新，建議離峰部署（見 RUNBOOK）。
- review 修正（Codex P2）：原本超標來源數是從截斷後的兩份前 N 名推算，`limit` 較小時會少算；更嚴重的是只靠「每篇平均版本」超標的來源總更新數未必排得進前 N，會完全看不到。改為由 SQL 在截斷前對全部來源套用門檻，回傳 `flagged_total` 與最多 `limit` 筆的 `flagged` 清單，後台在警示中列出來源名稱；門檻仍只在 `ingest_activity.py` 定義，以參數傳入（migration 尚未合併，直接修改同一支）。SQL fixture 以 `limit=1` 確認不在前 N 名的來源仍被計入，並驗證門檻參數為 0／NULL 時拒絕。
- 既有文件落差：FEATURES 的索引清單列了 `articles(feed_id, fetched_at DESC)`，repo 實際沒有這個索引；本 PR 未修，新增篇數查詢改從 revisions 推導，不依賴它。

驗證：本地 PostgreSQL 16、Python 3.12 完整 backend **1646 passed／0 skipped**（含真 PostgreSQL）。新增 `tests/test_storage_observability_postgres.py` 與 `tests/sql/test_storage_observability.sql`，涵蓋 migration 重跑、快照格式與大小加總、同日補表快照且不重掃文章、CHECK 約束、新增／回填／metadata-only／正文變更計數、limit、24 小時視窗排除、參數驗證、anon／authenticated 無 EXECUTE、SECURITY INVOKER，並以 EXPLAIN 確認兩個新索引可被使用；`test_table_storage.py`、`test_ingest_activity.py`、`test_operations.py` 覆蓋區間增量、reset 處理、門檻判斷、端點認證與上下限、worker 設定回報。frontend 單獨驗證 43 files／499 tests 與 production build 通過（新程式碼都在 lazy chunk，增量出現在共用 chunk）。文件檢查與 `git diff --check` 通過。**未驗證**：瀏覽器實機（含 390px）、Docker 與正式 Supabase 部署。

**#92：行動裝置閱讀出口採 PWA**

形式決定採 PWA 而非 Flutter：沿用既有 Angular 前端、Offbeat 元件庫、Supabase 登入與 publication 讀取層，`/me/sync` 的 invalidation／100 篇 replacement snapshot 與 `/me/sync/operations` 離線重送契約已由 extension 驗證，可直接重用；Flutter 需另維護一套 UI、認證與商店發佈，對單一自架部署成本過高。這部分不新增後端資料模型、API 或 migration。

- 新增 manifest、icon 與 `@angular/service-worker`（21.2.12，與 core 對齊）。SW 只快取 app shell；`/api/**`、`/.well-known/**` 不進 Cache Storage，也不被導覽 fallback 成 index.html，避免共用快取造成跨帳號洩漏。容器啟動時 render 的 `env.js` 排除在 app shell 之外，改為 network-first，換 Supabase 設定後下次連線即生效。SW 以 lazy import 註冊、不用 `provideServiceWorker()`。
- `/me/offline`、`/me/offline/:id`：IndexedDB 以 user_id 分隔保存最近 100 篇摘要（白名單欄位，不存正文），離線可列出與閱讀，摘要走 `[innerHTML]` sanitizer。已讀／收藏／稍後讀樂觀疊加並 coalesce 排隊（最多 100 篇），重新連線先剔除失權操作，再用原帳號 token 重送，最後拉回 authoritative snapshot；404／409 丟棄並回到伺服器狀態，503／網路失敗保留，IndexedDB 寫入失敗立即回滾。
- 帳號隔離：claim 新帳號時同交易刪除其他帳號的快取與佇列；寫入在交易內比對 owner，延遲回應不能寫回；執行期間 session 結束或按登出即清空。`authInterceptor` 改為不覆寫呼叫端已帶的 Authorization，讓重送鎖定佇列主人的 token（既有只有管理 session 會自帶，帶的是同一個 token，行為不變）。
- 頁尾 ONLINE／OFFLINE 與待同步數；nginx 對 index.html、env.js、ngsw.json、SW 檔與 manifest 回 no-cache，manifest 補 MIME（location 層重寫安全 header）。

- review 修正（Codex P2）：`record`／`expired` 是 `computed`，`Date.now()` 不是 reactive dependency；離線頁一直開著或已安裝的 PWA 暫停後恢復時，若快取、模式與網路狀態都沒變，超過 24 小時的摘要仍會繼續顯示。改用時間 signal：快取到期時由計時器更新，頁面回到前景（`visibilitychange`）時也更新。新增兩個測試，修正前皆失敗。
- review 修正（Codex P2）：背景同步原本只在載入快取與離線→線上時判斷，頁面一直在線或休眠後恢復時 `navigator.onLine` 仍為 true，快取會一直停在舊版本直到 24 小時被隱藏。改為回到前景時與頁面在前景時快取滿 15 分鐘的計時器也會背景同步；計時器只在 `updatedAt` 數值改變時重排，同步失敗不會立即重試，已有同步進行時也不重複排入（喚醒時計時器與 visibility 事件會同時觸發）。新增兩個測試，修正前皆失敗。

**`/code-review` 修正（9 項，皆為本 PR 新增的程式）**

- 離線同步改由 `AuthService.currentSession()`（Supabase `getSession()`，過期先刷新）取得 token：恢復前景或重新連線時 signal 可能仍是過期 token，原本會 401 且 `TOKEN_REFRESHED` 同帳號不會重試。
- 同步途中登出或切換帳號：`_syncing` 原本只在世代未變時重設，下一位使用者的同步按鈕會一直停在「同步中」；現在登出／切換時重設，且最後一輪結束時一律清除。新帳號的 `sync()` 原本會併入上一帳號的在途同步並因 `!ok` 被吞掉，現在依世代區分，等舊同步停下後另起一輪。
- 登出時 Supabase sign-out 失敗（離線）而 session 仍在：`clearAll()` 已清掉 owner，原本之後所有寫入都靜默失敗；現在清除 owner 記錄並由 `reclaim()` 重新認領仍登入的使用者。
- 頁尾待同步數與最後同步時間原本讀未過濾的快取，dormant 狀態連線後會顯示上一個帳號的佇列；改為與可見快取一致。
- 後端：各 kind 最近一次 run 由 5 次 PostgREST 請求改為一支 `latest_worker_runs(text[])` RPC（INVOKER、service-only，真 PostgreSQL 測試）；`/admin/retention/tables` 的兩個獨立讀取改並行；門檻判斷式只留 SQL 一份，每筆回傳 `alerts`，Python 只傳門檻值，`>=` 邊界由 SQL fixture 驗證。
- 前端：兩個後台面板共用 `shared/bytes.ts` 的 MiB 格式化。
- 前端新增 5 個測試（刷新後 token、登出中同步、跨帳號不併入、sign-out 失敗後重新認領、dormant 連線後隱藏佇列），修正前皆失敗。

沒做什麼／已知未處理：離線不含正文、沒有應用內新版提示、沒有 server push 撤權（同 extension，24 小時 TTL）。token 在離線期間過期時 Supabase 無法恢復 session，此時只在離線狀態唯讀顯示上次帳號的快取，連線後隱藏、不刪除；共用裝置需先登出。nginx 沒有 CSP，日後加 CSP 需允許 `worker-src`／`manifest-src 'self'`。

驗證（PWA）：新增 55 項 frontend 測試（含 fake-indexeddb 的帳號分隔、切帳號、重送、回滾與 ngsw 設定）。以 Playwright Chromium 對 production build 的 fake API 於 390×844 走查 manifest、SW 註冊、離線重新載入、重新連線重送（原 token）、Cache Storage 無 `/api/`、登出清空 IndexedDB 與無水平溢出。未驗證：nginx 設定（沙箱無 Docker daemon）、真手機安裝（Android／iOS）、真 Supabase 登入與正式部署。

合併與 review 修正後整體驗證：backend **1648 passed**（含真 PostgreSQL）；frontend **54 files／565 tests** 通過，production build 成功，initial bundle 514.41 kB（既有 500 kB 預算警告延續；本 PR 前為 512.45 kB，未放寬預算）。

## 階段五十七：Compose 範例預設開啟正文縮減，並量化高流量來源的容量模型（PR #118，issue #117，2026-10-22）

#117 指出來源數上限（300）不等於寫入與儲存預算：2026-10-22 最近 24 小時約 3,900 篇新文章、全部來自正常 RSS refresh，前三名來源佔 36%，資料庫已逼近 Free Plan 500 MB。使用者明確指定的產品決策是 Compose 範例預設開啟既有的 article retention；收錄限額等政策要求先評估、不擅自決定。

**做了什麼**

- `docker-compose.yml` 的 `api` 與 `worker` 都改為 `ARTICLE_RETENTION_ENABLED: ${ARTICLE_RETENTION_ENABLED:-true}`，兩個容器不會互相矛盾；`.env` 明確的 `false` 仍優先。`30 天／200 篇／1440 分鐘` 未改。
- **程式碼層 fallback 刻意不改**：`services/retention.py::retention_enabled()` 仍只認明確 `true/1/yes/on`。issue 指定的是 Compose 範例預設，不是所有非 Compose 部署的執行語意；拼錯的布林值也不能開啟會移除正文的排程。
- `.env.example` 改成註解的 `# ARTICLE_RETENTION_ENABLED=true` 並寫清楚保留與移除的內容。刻意維持註解：取消註解會讓 `gen_env.py` 把值複製進新 `.env`，等於把 Compose 預設寫死。`gen_env.py` 從 `OPTIONAL_MISC_DEFAULTS` 移除這個變數（它的 Compose 預設與程式碼預設不同，不能再列成同一個「預設值」），改為依 `.env` 現值回報 Compose 預設／已啟用／已停用，且從不寫入。
- `GET /admin/operations/ingest` 新增 `hours`（只接受 24 或 168），後台「來源入庫量與版本更新」加上 24 小時／7 天切換。SQL 早就支援 1–168 小時，不需 migration；7 天的次數門檻乘以 7，每篇平均門檻不變。切換視窗只重抓入庫面板，兩個面板改用各自的 request 計數，避免切換時丟掉每表容量的回應。
- README 醒目說明預設開啟、保留內容、無法自行還原與明確 false 的停用方式；RUNBOOK 新增部署前（備份、dry-run、基準）、部署後（worker 實際設定、retention run summary、24–72 小時追蹤、不排程 `VACUUM FULL`）與回滾步驟；CRAWLER_OPERATIONS 新增容量模型與入庫治理提案。

**評估結論（正式資料庫唯讀查詢，2026-10-22 約 07:20 UTC）**

- 有正文的文章列平均 11.9 KB，其中 `search_vector` 5.9 KB 比正文本身（4.1 KB）還大；無正文 1.4 KB。每日新增約 33 MiB 列資料＋約 8.5 MiB 索引。
- 30 天正文保存在 500 MB 下不成立（窗口約 1.2 GiB）；縮減後每篇仍殘留約 3.5–4.5 KB（列、索引、版本、來源證據），即每天約 13–17 MiB 無上限成長，只靠縮減無法讓容量穩定。
- 每天需要縮減約 2,100 篇才跟得上，預設 200 篇只有約 10%。目前符合條件僅 74 篇，第一次排程影響很小；2026-10-16 單日 10,692 篇的尖峰約 11-15 起進入可縮減範圍。提案改為 60 分鐘間隔、批次維持 200（RPC 在交易內持有來源列鎖，放大批次會拉長 refresh 等待），未改預設。
- **Compose 預設 `FEED_DISCOVERY_ENABLED=false` 時新文章不會完成外連抽取，因此開啟 retention 也不會縮減它們**；正式環境探索開啟（97.7% 已抽取）所以有效。是否允許縮減未抽取版本仍待決定（#114 留下的同一個問題）。
- DEV Community 7 天 2,648 篇、52.5 MiB，約佔 7 天文章列資料的三分之一；issue 統計的 24 小時 907 篇對應 907 個 canonical URL，本次查 7 天 2,648 篇也全是不同 URL，沒有重複 INSERT（另有 `articles(feed_id,url)` 唯一約束）。其他前 10 名來源 7 天都 ≤ 4.1 MiB，問題是「高位元組」而非單純「高篇數」。
- 入庫治理方案（每來源每日預算、高位元組來源只存摘要、`search_vector` 只索引標題摘要、舊列到期、付費方案）的效果、完整性與成本比較寫在 CRAWLER_OPERATIONS。建議先對高位元組來源入庫只存摘要並把 retention 改成 60 分鐘，限額先只告警；全部待使用者決定。

**沒做的事**

- 沒有每來源／全站入庫預算、超額 ledger、只存摘要的入庫政策、`search_vector` 改寫或文章列到期；沒有封存 DEV Community，也沒有刪除或縮減任何既有文章。這些是產品政策，issue 要求先提案。
- 沒有每來源位元組的 API（需逐來源 `pg_column_size`，成本高，留待決定是否需要每日快照）；沒有改 retention 的天數、批次或間隔。
- 正式環境的 `.env` 實際值本 PR 無法確認；若正式 `.env` 沒有這個變數，部署本版後就會開始縮減。部署時同時會套用尚未上線的 PR #115、#116 migration。

**`/code-review` 修正（兩輪合計 14 項，去重後修 11 項）**

- `gen_env.py` 原本直接讀 `.env` 原文判斷：`ARTICLE_RETENTION_ENABLED="true"`、`'yes'` 或 `true  # 註解` 在 Compose 都解析成啟用，腳本卻回報「已停用」，等於對不可逆的縮減報錯狀態。新增 `compose_value()`，依 Compose 的規則去引號、去掉前面有空白的 `#` 註解（以 `docker compose config` 逐一實測對照）；啟用值集中為 `RETENTION_TRUE_VALUES`，測試逐值比對 `retention_enabled()`，避免兩邊定義漂移。
- 7 天視窗原本把三個次數門檻都乘以 7：版本更新數受每篇 10 版上限約束，同一個持續重送的來源在 24 小時被標示、7 天卻消失；每篇平均門檻不放大則讓 7 天對較慢的重送更敏感。改為只放大新增篇數門檻，版本門檻在兩個視窗相同，7 天的標示是 24 小時的超集合，並在 FEATURES、CRAWLER_OPERATIONS 與後台說明寫明語意。
- 後台標題與空狀態原本跟著使用者點的分頁：先部署前端、API 仍是舊版（忽略 `hours`、回 24 小時）時會把一天的資料標成「最近 7 天」。改為依回應的 `window_hours` 標示，載入中才用分頁值。
- 允許視窗的規則只留一份：`ingest_activity.window_error()`，router 與 service 共用，訊息由 `WINDOW_CHOICES` 產生。沒有改用 `Literal[24, 168]`：實測 FastAPI 不會把查詢字串 `"168"` 轉成 Literal 整數，合法請求會被 422。也沒有在 router 攔 `ValueError`，因為 pydantic 的 `ValidationError` 是它的子類，RPC 回傳格式錯誤會被誤報成 422 並帶出內容。
- `IngestActivity.window_hours`／`thresholds` 改為必填，不再與 `thresholds_for()` 各自維護一份 24 小時預設。
- 新增的 worker 測試與既有測試幾乎相同，改為參數化既有測試（discovery 開／關），並多驗證 refresh 與評審照常啟動。
- 文件：`worker.py` docstring、`docs/BACKGROUND_JOBS.md`、`docs/CONTENT_MODEL.md` 仍寫 retention「預設關閉／opt-in only」，與 Compose 新預設不符，已更新；FEATURES 的版本更新門檻列補上 7 天語意。
- 不修：切換 24 小時／7 天時每次重抓。只有管理員手動切換才會觸發，7 天查詢走 `article_revisions(recorded_at)` 索引範圍；加每個視窗的快取還要處理快取失效與「重新整理」語意，成本高於收益。

驗證：本地 PostgreSQL 16、Python 3.12 完整 backend **1663 passed**（含真 PostgreSQL）。新增 `tests/test_deploy_defaults.py`（Compose 兩個服務的預設與排程參數、`.env.example` 不寫死值、程式碼預設仍關閉、`gen_env.py` 在未設定／false／true 下只回報不寫入）；`tests/test_operations.py` 新增明確 false 時 refresh／discovery／評審仍啟動而 retention 不啟動；`tests/test_ingest_activity.py` 新增 7 天視窗門檻、非法視窗在 service 與 endpoint 皆拒絕。retention 對訂閱／收藏／已讀、待抽取與同 hash 競爭的保護沿用既有的 `tests/test_postgres_lifecycle.py` 與 `tests/sql/test_crawler_lifecycle.sql`，未改 SQL。`docker compose config` 實測：無 `.env` 與 `.env` 無此變數時 `api`／`worker` 皆為 `"true"`，`.env` 或 shell 設 `false` 時皆為 `"false"`。frontend **54 files／567 tests** 通過、production build 成功，initial bundle 514.41 kB（與前一版相同；既有 500 kB 預算警告延續）。**未驗證**：實際 Docker 容器運行、正式 Supabase 部署後的縮減與 24–72 小時容量變化、瀏覽器實機。

## 階段五十八：每來源文章上限，預設 1000 篇並保護收藏與人工事件引用（PR #119，issue #117／PR #118 後續，2026-10-22）

#118 把「舊文章列到期」列為待決定的產品政策。使用者決定：每個來源預設最多 1000 篇，超過就淘汰最舊的，收藏的跳過。討論後的修正（皆經使用者同意）：依 `timeline_at` 而非 `published_at` 判斷新舊、受保護文章不計入上限、保護範圍加上人工事件引用、已讀不保護、未抽取版本有 1.5 倍緩衝、每來源一個水位線防止重抓、可每來源覆寫、由 worker 分批執行。

**評估依據（正式資料庫唯讀查詢，2026-10-22）**：資料庫 477 MB、38,445 篇、378 個來源，每來源中位數 20.5 篇；超過 1000 篇的只有 8 個來源，合計多出 8,680 篇、約 45 MB 列資料，其中約 36 MB 來自 DEV Community（2,804 篇、56 MB、24 小時 799 篇）。有收藏的文章 1 篇、有已讀紀錄的 7 篇。篇數制讓高頻來源只留約一天、低頻來源保留數月；天數制會連低頻來源一起砍。

**做了什麼**

- migration `20261022120000_article_cap.sql`：`feeds.article_cap`（100–100000，NULL 用全域）、`feeds.article_cap_evicted_through`、`article_cap` 工作種類與 `worker_runs` kind，以及 `enforce_article_cap(p_default_cap, p_limit, p_dry_run, p_keep_unextracted)`。RPC 依 `timeline_at DESC, id DESC` 排名未受保護的文章，刪除排名超過上限者（開啟保護時未抽取的版本保留到 1.5 倍），依超出量由大到小處理來源，每批上限由參數決定。
- 保護：`user_bookmarks`（收藏與稍後讀）、`fact_articles`（人工事件，含已排除的連結）不刪除也不計入。已讀不保護、訂閱的來源同樣套用——讀得多或有人訂閱就整個來源無法淘汰，不是想要的語意。
- 鎖：交易 advisory lock 序列化整輪；來源列 `FOR UPDATE SKIP LOCKED`（與 `ingest_article_batch` 同順序，正在入庫的來源本輪略過、不讓 refresh 等待）；文章列先 `SKIP LOCKED`，再以新的語句快照重新檢查保護條件後刪除，沿用正文縮減的作法，在途的收藏（持有 FK KEY SHARE）會讓該文章保留。
- 防止重抓：刪除後只要 URL 還在 feed 中就會被重新 INSERT。沒有沿用 `article_cleanup_tombstones`（一 URL 一筆，正式環境已 1,271 筆，自動淘汰會無限成長），改為每來源一個水位線；既有的 `guard_removed_article()` trigger 對「該來源尚不存在且 `timeline_at` 不晚於水位線」的新列回傳 NULL，已存在的列照常 upsert。
- 全域設定 `article.cap`（`{enabled, max_per_feed}`，資料庫沒有這一列時為 `true／1000`，所以新部署預設啟用）；worker 新增常駐的 `article_cap` loop，每 60 分鐘、每批 500 篇，每次 claim 前讀設定，停用時不入列。`p_keep_unextracted` 跟隨探索的實際狀態（部署開關＋後台暫停，與探索排程共用 `can_start`），RPC 另對封存來源不給緩衝：這些情況沒有東西會完成抽取，若照樣保護，上限會默默變成 1.5 倍。
- API：`POST /admin/retention/article-cap/run`（預設 dry-run，`max_per_feed`、`limit` 有界）；`PATCH /admin/feeds/{id}/source` 接受 `article_cap`（明確 null 改回全域），回傳改為 `AdminFeed` 才看得到覆寫值。
- 後台：「總覽」新增「每來源文章上限」卡片（開關、全域上限、預覽下一批；降低上限或重新啟用時確認；儲存失敗顯示資料庫目前值並保留本地修改）；「來源設定」對話框新增文章上限欄位；「各排程最近一次執行」列出 `article_cap`。UI 只預覽，不提供立即刪除按鈕。
- 文件：CRAWLER_OPERATIONS 新增「每來源文章上限」並把治理表的「舊文章列到期」指向它；RUNBOOK 新增部署前預覽 SQL、在新 worker 啟動前停用的方法與回滾（含清除水位線）；GLOBAL_SETTINGS、FEATURES（API、路由、資料表、限制）、BACKGROUND_JOBS、CONTENT_MODEL、README 警告區塊、TODO。

**沒做的事／已知未處理**

- 沒有「立即套用」的後台按鈕，避免誤觸刪除；要排程外執行就用 API 的 `dry_run=false`。
- 批次與間隔是程式碼常數（500 篇、60 分鐘），沒有開放設定：每次刪除會為每篇文章與其已讀紀錄寫同步失效紀錄、持有共用的 sync clock 列鎖，放大批次會拉長其他寫入的等待。第一次上線約 18 小時清完 8,680 篇。
- 沒有發布日期的項目以抓取時間計，若來源反覆列出已刪除的無日期項目仍會被收回；正常 feed 只列最近 20–100 項。調高上限不會清除水位線，比水位線舊、從未入庫的項目仍會被略過（RUNBOOK 有清除方法）。
- refresh 以抓取前後的篇數差計算新增數，淘汰剛好落在同一來源兩次計數之間時新增數偏低、自適應間隔可能多退避一次；淘汰每小時一次且不碰正在寫入的來源，本版不處理。
- 刪除不會讓資料庫檔案變小，空間由之後的新文章重用；仍需回收時照 RUNBOOK 手動 `VACUUM FULL`。理論上 300 個來源都長到 1000 篇仍會超過 500 MB，上限不是硬性的容量保證；以目前分佈短期內碰不到。
- 高位元組來源只存摘要、每日入庫預算、`search_vector` 改寫仍待決定（TODO）。

**`/code-review` 修正（兩輪合計 18 項，去重後修 12 項）**

- 部署順序：README／RUNBOOK 原本叫維運在新版 worker 啟動前「到後台卡片停用」，但卡片在新版前端，而 RUNBOOK 把前端和 worker 一起啟動；worker 啟動時第一批立即執行，不是「一小時內」。改為先只更新 `api`、用 `PUT /api/admin/settings/article.cap` 停用，明確寫「不要一次 `docker compose up -d`」。
- 整頁標已讀：`/me/reads/mark-all` 帶 `article_ids` 時，只要頁面上有一篇已被淘汰，整批 upsert 就因外鍵違反回 409、前端回滾，重新整理前一直失敗。高流量來源每小時都會淘汰，這會在正常使用中發生；改為先查出仍存在的 id 再寫入，`marked` 只算實際寫入的。單篇標已讀／收藏已刪除文章仍回錯誤，離線重送原本就回 `unavailable`，未改。
- 預覽：「預覽下一批」原本用已儲存的上限，管理者在確認刪除前看不到新上限的影響；改以表單上的草稿值呼叫 API 的 `max_per_feed`，並標示預覽用的上限。
- 來源覆寫：在來源設定新增或調低 `article_cap` 不需確認，和全域卡片不一致；改為同樣確認（全域值在該頁未知，所以新增任何覆寫都確認）。
- 探索暫停與封存來源：原本只看部署開關，後台暫停探索或封存的來源都不會完成抽取，上限默默變成 1.5 倍；改用 `can_start`，RPC 對封存來源不給緩衝。
- 鎖：原本先鎖來源列才排名，超量全是受保護或保留待抽取的來源每小時都被鎖到整批 commit，讓它的 refresh 白等；抽出 `article_cap_candidates()`，先不加鎖排名，有可刪的才鎖並在鎖內重新排名。
- 守門 trigger 原本自己重算 `timeline_at`，理由（觸發順序）寫反了：`article_revision_prepare` 依名稱排在 `articles_cleanup_guard` 之前，`NEW.timeline_at` 已算好；改為直接使用，避免兩份公式漂移。
- 後台卡片：load 與儲存／預覽共用一個 sequence，儲存 409 後重新載入期間再按預覽或儲存，載入回應被丟掉、`loading` 卡住、版本過期；改為分開計數，並在載入中停用儲存與預覽。
- `ADD CONSTRAINT worker_runs_kind_check` 改用 `DO` 區塊包住（AGENTS.md 規則）；新增測試的 db mock 改為只提供用到的 builder，不用裸 `MagicMock`；`AdminService.runArticleCap` 補 service spec（`dry_run` 與 `max_per_feed` 參數）；RUNBOOK 原本說在「各排程最近一次執行」看 `deleted`，但那裡不顯示 summary，改指向 `GET /api/admin/operations`。
**Codex review 修正**

- 清除來源覆寫原本不確認，但覆寫高於全域時（例如重要來源設 5000、全域 1000），清空欄位會讓有效上限降低並觸發刪除；改為清除既有覆寫也確認。調高覆寫仍不確認。
- 後台清理「暫存」的文章（`staged_at`）承諾可用原 ID 還原，但原本會被排名為淘汰候選而永久刪除；改為和收藏一樣排除、不計入上限（候選查詢與刪除前重新檢查都加條件），SQL fixture 驗證暫存文章不被刪、不佔名額。
- 不修：整頁標已讀的「查詢仍存在的 id」與「寫入」是兩個請求，淘汰若剛好在這幾毫秒間刪掉其中一篇，該次仍回 409。淘汰每小時一批，觸發需要毫秒級巧合，結果是使用者重按一次即可；改成新 RPC 在同一交易篩選與寫入要多一支 SQL 函式、權限與測試，依 AGENTS.md「極端 timing 的理論 race」不在本 PR 處理。
- 不修：worker 每輪讀兩次設定（`can_start` 一次、action 再確認一次），只是每小時多一次小查詢，換來「claim 後才停用」也會生效。上下限 100／100000 分散在 SQL CHECK、pydantic、service 與前端：各層各自擋是刻意的，集中成單一常數需要 `models.py` 匯入 service 模組、有循環匯入風險；邊界由 SQL fixture 與各層測試守住。

驗證：本地 PostgreSQL 16、Python 3.12 完整 backend **1711 passed**（含真 PostgreSQL；本 PR 前 1669）。新增 `tests/sql/test_article_cap.sql`（預覽不變動、批次預算先刪最舊、受保護文章不刪不計入、已讀 cascade、1.5 倍緩衝與關閉時降到上限、全域預設、水位線擋下已刪項目但允許受保護列更新與新／無日期項目、無水位線來源不受影響、參數與 CHECK 邊界、封存來源不給緩衝）、`tests/test_article_cap_postgres.py`（migration 重跑、正在入庫的來源被略過、只有受保護超量的來源不被鎖、在途收藏讓文章保留、兩輪並行不重複刪、anon／authenticated 無權呼叫）、`tests/test_me.py` 的整頁標已讀略過已刪文章、`tests/test_article_cap.py`（service 參數與契約、探索開關對應保護、設定預設與驗證、API 認證與邊界、worker loop 停用時不 claim）與 `tests/test_source_model.py` 的覆寫設定／清除；既有 worker 啟動測試補上新 loop。frontend **55 files／580 tests** 通過、production build 成功，initial bundle 514.41 kB（與前一版相同；既有 500 kB 預算警告延續）。**未驗證**：實際 Docker 容器、正式 Supabase 套用 migration 與第一輪刪除、瀏覽器實機操作後台卡片。

## 階段五十九：獨立可選的 14 天完整文章 TTL，含預覽與分批排程（PR #121，issue #120，2026-10-30）

原有正文 retention 只縮減 content，每來源 cap 以篇數淘汰；兩者都無法表達「低頻來源也只保留最近 14 天」。本次完成 #120 P0，讓管理員明確選擇到期刪文，升級本身不啟用新刪除政策。

**做了什麼**

- `article.ttl` 持久化設定，預設 `{enabled:false,days:14}`，天數 1–3650；與 cap、正文縮減、Refresh、Discovery、來源評審及 skip 獨立，缺少設定仍停用、讀取失敗不啟動批次。
- migration `20261030010000_article_ttl.sql`：`enforce_article_ttl` 依嚴格早於截止時間的 `timeline_at` 選取到期文章，保護任何收藏／稍後讀、人工事件引用與後台暫存；訂閱與已讀不保護，已讀／版本／來源證據 cascade 並由既有 sync ledger 失效。先候選、後來源 SKIP LOCKED、鎖內重查與文章鎖後二次保護，TTL 交易 advisory lock 防重入。
- 新 `article_ttl` durable 工作種類，每 60 分鐘最多 500 篇、900 秒 timeout，停用保留 queued 工作、不開始新批次；已送入同步 DB 的批次可能完成。理論 12,000 篇／日高於既有約 4,000 篇／日入庫觀察，但仍需持續監測失敗、競爭與實際到期量。
- 防重新匯入不沿用一篇一筆的永久 tombstone。TTL 啟用時，入庫守門拒絕已過期日期的新文章，既有受保護文章仍可更新；私有 `article_ttl_reingest_guard` 每來源最多 1000 個無日期／未來日期 URL hash，避免首次發現時間重設後立即重建。停用忽略 TTL 日期與快取、重啟繼續使用；沒有永久 TTL 日期水位線，cap 與人工刪文仍各自生效。
- `POST /admin/retention/article-ttl/run` 預設 dry-run，提供全站到期／保護量、本批候選、已讀影響、實際刪除、忙碌來源與到期延遲秒數。後台總覽新增開關、天數、草稿預覽及確認後手動執行；啟用／縮短已啟用的保存期另行確認，儲存失敗保留草稿並重讀版本。
- worker heartbeat／最近一輪納入 TTL，管理 operations 提供最近 24 小時成功排程刪除數與加權平均到期延遲。同步更新功能、設定、內容模型、維運、安全與 README；維運指引改為先評估一般回收與活資料，不再以碰到固定容量即反覆 FULL 為操作規則。

**沒做的事／已知限制**

- #120 P1 的正式每表 Autovacuum 量測／調參、7–14 天容量與 I/O／延遲驗證仍待執行；P2 的有條件縮檔也未實作。不修改正式 DB、啟用開關、刪正式資料或新增 VACUUM FULL 排程。
- batch／interval 維持程式碼常數；未開放 per-source TTL 或新增入庫預算／摘要策略。收藏與引用永久受保護，所以 TTL 不保證 500 MB 配額一定足夠。
- TTL 啟用時也拒絕從未入庫但已過期的舊日期歷史，這是避免刪完重抓的期限契約；無日期快取超過 1000 個時，擠出的舊項目可能再入庫。延長天數不自動忘記無日期身份，RUNBOOK 提供停用後人工重設方法。
- 一般 VACUUM 回收的是可重用空間，刪除不承諾 DB 物理檔案立即下降；預覽是即時快照，不凍結執行結果。

驗證：文件一致性 `scripts/check_docs.py` 與 `git diff --check` 通過；backend／frontend 自動化結果於完成全套檢查後補入。**未驗證**：正式 Supabase 套用與刪除、Docker 容器部署、實機瀏覽器及 7–14 天容量趨勢。

## 階段六十：重新開站的精簡管線——控制面輪詢、評審排程、計數／同步／搜尋／正文保存重新設計（PR #123，2026-12-10）

舊站運行兩三個月後因資源與空間耗盡關站（資料庫 551 MB 超過 Free Plan 500 MB，整個共用專案被切成唯讀），資料已清空。這次以「同樣資源下處理量提升兩個數量級」為目標，從歷史 `pg_stat_statements` 與程式碼重新找瓶頸：**控制面輪詢占 82.7% 的語句數**，DB 時間約 67% 落在 5 個函式，最大的一個（29%）是「每分鐘掃完所有待審候選卻什麼都沒做」；空間則是正文 `search_vector`（5.9 KB／篇，比正文還大）、只寫不讀的表，與從未真正執行的正文縮減。

**做了什麼**

- **API 不阻塞事件迴圈**：沒有 `await` 的路由改為 `def`（FastAPI threadpool），其餘同步 supabase-py 呼叫包進 `asyncio.to_thread`。模擬 20–80 ms DB RTT 時同一份程式從 12–45 req/s 變成 330–670 req/s（15–27×，本機 harness）。刻意維持單一 process：記憶體內限流與 OAuth 驗證名額是 per-process，多 worker 會讓限流放寬。
- **Worker 控制面**（`20261210000100_scheduler_poll.sql`）：reconcile＋enqueue＋claim 合併成 `poll_background_job` 一次往返，singleton 沒變時不改寫列；閒置時睡到下一個到期工作（1–900 秒），停用 kind 每 30 秒重讀開關。API watchdog 30→60 秒，評審快照／付費回應清理改每 15 分鐘。見 [BACKGROUND_JOBS](BACKGROUND_JOBS.md#排程輪詢)。
- **來源評審排程**（`20261210000200_review_scheduling_cost.sql`）：trigger 維護的 `source_review_latest`，便宜條件先篩、`blocked()` 只評估通過的列；prune 只拜訪超過 10 筆評審的候選。本機合成資料：無可評審時 65→2.6 ms、申請 10 筆 57–72→4 ms、prune 16–24→4–5 ms。見 [SOURCE_REVIEW](SOURCE_REVIEW.md#排程成本)。
- **抓取管線**（`20261210000300_lean_pipeline.sql`）：
  - `articles` 的 statement-level trigger（transition table）增量維護 `feeds.article_count`，304 與入庫不再 `count(*)`；`ingest_feed_items` 以 `RETURNING (xmax = 0)` 回報實際新增數，取代「抓取前後篇數差」（也修掉 cap／TTL 交錯時新增數偏低的已知問題）。
  - `begin_feed_refresh`／`finish_feed_refresh` 各一次 RPC；finish 只接受白名單欄位（其他 key 回 22023），`last_fetch_at`／`last_ok_at` 只前進。
  - 項目指紋（URL＋內容 hash 排序後 sha256）與上次相同時整個略過入庫，`last_fetch_result.items_unchanged=true`；強制更新、准入檢查、上次入庫失敗與零文章來源不略過。
  - HTML 外連只在入庫後、且主動發現開啟時解析仍待抽取的文章；比對只查這批外連的 host（`known_discovery_hosts` + SQL `url_host()`，與 `normalize_host` 對齊並有 parity 測試），候選與完成標記批次寫入，不再分頁載入整個 frontier 或逐篇 UPDATE。
  - `refresh_due` 在 tick 的 80% 內連續消化多批，每個來源每輪最多一次；`FEED_REFRESH_CONCURRENCY` 5→10。
- **同步改快照 digest**：移除 `sync_changes`、`sync_clock` 與 5 個同步 trigger（含唯一的同步 `SECURITY DEFINER` 例外）。`/me/sync` 每次組出 100 篇有界快照，`md5(items::text)` 不同才回 items；游標 v2 為 `{v,user,digest}`，同帳號 v1 游標視為 reset。所有寫入不再排隊搶全域單列鎖，任何文章寫入也不再讓所有使用者都「有變更」。見 [CONSUMPTION_SURFACES](CONSUMPTION_SURFACES.md#同步與離線快取的限制)。
- **空間**：`search_vector` 只含標題＋摘要前 500 字元＋作者（publication 直接沿用，兩種正文政策同一向量）；刪除重複的 `articles_feed_id_idx` 與只寫不讀的 `article_discoveries`。正文縮減改為集合式 UPDATE、只保護收藏／稍後讀、部署關閉主動發現時不等抽取（後台暫停仍等，避免恢復後只剩摘要可探勘），預設 14 天／1000 篇／每 60 分鐘。新增 `schema_storage_bytes()` 與儲存護欄 `DRIFTREAD_STORAGE_LIMIT_MB`（預設 250，0 關閉）：超過就暫停排程抓取，查詢失敗時該輪 fail closed；量的是檔案大小，暫停後要調高門檻或 VACUUM FULL 才恢復。見 [容量上限](CRAWLER_OPERATIONS.md#容量上限)。
- 環境變數：`DRIFTREAD_STORAGE_LIMIT_MB` 進 `.env.example`、compose（api／worker）與 `gen_env.py`；`tests/test_deploy_defaults.py` 改為直接比對程式預設，避免 compose 與程式再次漂移。
- 文件：FEATURES、CRAWLER_OPERATIONS（新增「容量上限」，#117 節標為歷史證據）、CONSUMPTION_SURFACES、PUBLICATION、BACKGROUND_JOBS、SOURCE_REVIEW、SECURITY、RUNBOOK（新增「精簡管線」部署段）、README、TODO。依開頭規則把階段三十一～四十原文歸檔到 `changelog-archive/stages-31-40.md`（寫下階段五十一時就該搬，當時漏了）。

**取捨與沒做的事**

- **搜尋不再命中只出現在正文的詞**。正文向量比正文本身大，而且縮減後本來就查不到；以標題＋摘要換取每篇約 5.9 KB。
- **已讀與訂閱不再保護正文**。受保護的部分正是無上限成長的部分；閱讀頁會顯示保存期限提示與原文連結。收藏與稍後讀仍永久保護。
- `article_revisions` 保留：後台入庫活動與版本異常偵測依賴它（每篇上限 10 版不變）。
- 沒有做來源分層保留（未訂閱來源只留 K 篇）與每來源入庫預算；`article.cap` 1000 篇與可選 TTL 已提供上限，先觀察重新開站後的實際成長。
- 同步每次都在伺服器組 100 篇快照（舊設計只在有變更時組）；每次是有界的單一查詢，換掉的是所有寫入路徑上的全域鎖。
- 儲存護欄量的是 `driftread` schema，不是整個專案；同專案其他 schema 的用量要由營運者自己扣掉後設定門檻。刪除與縮減後 PostgreSQL 檔案不一定立刻縮小，護欄的效果是「停止成長」。
- 舊 API／worker 不能與新版混跑（舊 `/me/sync` 呼叫已刪除的函式簽章）；本版沒有 down migration，回滾需另寫 migration 重建被刪的表。

**`/code-review` 修正（5 項全修）**

- 儲存護欄的文件原本寫「縮減到門檻以下後自動恢復」，但 `pg_total_relation_size` 在刪除／縮減後不會下降，暫停後實際上不會自己恢復。保留「量檔案大小」（Supabase 配額算的就是它；沒有 `pgstattuple`／`pg_freespacemap` 就只能用統計值推估可重用空間，不在共用專案新增擴充），改為在 `.env.example`、CRAWLER_OPERATIONS、RUNBOOK 與 warning log 寫明恢復方式：調高門檻或離峰 `VACUUM (FULL, ANALYZE)`。沒採納「程式預設改 0」：本 PR 以清空重開為前提，沒有已超過 250 MB 的升級部署。
- `POST /api/admin/feeds/refresh-due` 原本跟 worker 一樣在 240 秒預算內連續消化，外部排程器的請求會撞反向代理逾時；改傳 `budget_seconds=0`，一次請求只跑一批（`limit`），只有 worker 連續消化。
- 正文縮減在後台**暫停**探索時原本不等外連抽取，暫停期間縮減的正文恢復後只剩摘要可解析、卻被標成已抽取，外連永久遺失；改為只看部署開關 `FEED_DISCOVERY_ENABLED`，暫停期間仍等抽取，長時間暫停的成長由儲存護欄兜底。
- 外連候選改成一次批次寫入後，另一個來源在查詢與寫入之間搶先建立同一個 URL 會讓整批 23505、整個 chunk 的抽取進度都沒寫；改為 `upsert(on_conflict=url, ignore_duplicates=True)` 再讀回衝突列的 ID（`test_target_inserted_by_a_concurrent_harvest_does_not_fail_the_batch`）。
- CONTENT_MODEL 的「Discovery provenance」仍描述已刪除的 `article_discoveries`；改寫為移除後的現況與失去的能力（入口歷史不再保存，origin 只驗證不落庫）。RUNBOOK 的 cascade 說明一併修正。

**驗證**

- 本地 PostgreSQL 16、Python 3.12：完整 backend 測試（含真 PostgreSQL fixture）**1803 passed**（review 修正後；retention 的 4 個參數化案例併為 2 個，另新增 1 個 harvest 測試）。frontend 與 extension 沒有改動，未重跑。新增 `tests/test_lean_pipeline_postgres.py`：新增數回報與 trigger 計數一致、4 條連線並發入庫重疊 URL 時計數不遺失、finish 白名單與時間單調、`url_host` 與 `normalize_host` 一致、scoped host 查詢上限、hash 防覆寫的完成標記、無發現時縮減只保留收藏、所有新函式對 anon／authenticated 拒絕。既有 SQL fixture 改為驗證 ledger／clock／trigger 不存在、正文詞不命中、縮減規則與新簽章。
- `20261210000300` 在同一資料庫連續套用兩次通過（ledger 清空重跑）。
- `scripts/check_docs.py` 通過。
- CI 的 backend workflow 通過，含 Docker image build（PR 不推送 image）。
- **未驗證**：compose 實跑、真 Supabase 套用（含 PostgREST schema reload 與 Data API 權限）、正式流量下的 `pg_stat_statements` 前後對照，以及瀏覽器擴充／PWA 對新游標的端對端同步（只有後端單元測試與既有前端測試）。上述 API 與評審的倍數是本機 harness／合成資料，不是正式環境量測。

## 階段六十一：高寫入表 Autovacuum 調參、容量逼近時追趕清理與有條件人工 VACUUM（PR #122，issue #120，2026-12-10）

#120 的 P1／P2。P0（PR #121）讓存活文章窗口可控，但空間回收仍依賴預設 Autovacuum 門檻（`articles` 約 7,086 dead tuples 才觸發），容量逼近時也沒有比反覆 `VACUUM FULL` 更好的操作路徑。本次讓一般回收跟上寫入，把「接近配額時怎麼做」變成有界、可觀測、預設安全的流程。

**做了什麼**

- migration `20261210070000_db_maintenance.sql`：只對 `articles`、`article_revisions` 設 reloptions（vacuum scale 0.05／threshold 500，另依寫入型態設 insert／analyze scale），不動資料庫預設、其他 schema 與 cost limit。`table_storage_stats()` 補上 `database_bytes`、`reltuples`、analyze 相關計數、各表生效中的 Autovacuum 參數與 `vacuum_trigger_dead`；新增 service-only 的 `database_capacity()`、`reloption_or_setting()` 與私有 `db_maintenance_runs`（部分唯一索引限一筆 running）。
- `DATABASE_QUOTA_MB`（api + worker，預設 500）定義容量等級。容量 ≥ 80% 且本批滿 500 時，已啟用的 TTL／每來源上限在同一輪最多再跑 3 批；每批前重讀設定，容量探測失敗不追趕。只加快已核准的政策，不開啟新刪除。
- `GET /admin/maintenance/plan`：容量、等級、14 天平均淨成長與預估到達配額天數、兩張表的 Autovacuum 狀態與最近維護紀錄；`measure=true` 才以 `DATABASE_URL` 執行 `pgstattuple_approx`（heap + TOAST）。`POST /admin/maintenance/runs` 在背景執行 `VACUUM (ANALYZE)` 或 `VACUUM (FULL, ANALYZE)`：固定語句與兩表 allowlist、獨立 autocommit 連線、等鎖 3 秒、statement timeout、`client_connection_check_interval`、session advisory lock，失敗只記 SQLSTATE、不重試。
- VACUUM FULL 預設關閉（`DB_VACUUM_FULL_ENABLED`，只有明確 true 才開），每次請求由伺服器重新量測，需同時滿足：可回收 ≥ 16 MiB 且 ≥ 表大小 20%、配額餘裕 ≥（表大小 − 可回收量）× 1.2、同表 24 小時內無成功 FULL；不符時留下 `skipped` 紀錄並回 409 與原因碼。沒有任何排程。
- 後台總覽新增「資料庫容量與維護」卡片：容量等級與告警、成長預估、各表 dead tuples／觸發門檻／最近 Autovacuum、按需量測、人工 VACUUM（確認後背景執行並輪詢）、FULL 按鈕只在開啟時出現且條件不符時停用，以及最近紀錄。`apiMessage` 支援 `detail.message` 結構化錯誤。
- 環境變數三處同步；FEATURES、CRAWLER_OPERATIONS、RUNBOOK（部署順序、7–14 天對照 SQL、有條件 FULL 步驟、pg_repack 評估、回滾）、SECURITY（#37 與改動規則 13）、TODO 一併更新。

**設計決策**

- 參數依 issue 在 2026-10-29 的唯讀量測（35,181 篇、4,083 dead tuples）。2026-12-10 以唯讀查詢檢查正式環境時，`driftread` 各表的列數與實體檔案皆為 0（最後一次 autoanalyze 停在 2026-11-06，PR #121 的 migration 也尚未套用），無法重測；所以門檻保守、可用新 migration 調整，並把 7–14 天對照寫成部署後的驗收步驟，而不是在此宣稱已驗證。
- 維護走 `DATABASE_URL` 而非 RPC：VACUUM 不能在交易內執行，且需要表擁有者權限，不能 `SET ROLE service_role`。為此把表名限制在 allowlist、SQL 固定化，記錄在 SECURITY #37。
- worker 不拿 `DATABASE_URL`（維持既有最小權限），所以「提高 VACUUM 頻率」靠 per-table Autovacuum 門檻達成，人工 VACUUM 只在 api 端；追趕只用 service_role 可讀的 `database_capacity()`。
- 不在 migration 安裝 `pgstattuple`：擴充由維運人員在 Dashboard 啟用；沒有時量測回報原因碼，FULL 也因此維持不可執行（fail-closed）。
- 「FULL 未啟用」回 409 而非 403：後台把 401／403 視為登入過期會直接登出。

**與 PR #123（階段六十）合併時的調整**

- PR #123 的 `20261210000300_lean_pipeline.sql` 已刪除 `article_discoveries`（與 `sync_changes`），本 PR 原本對它下的 `ALTER TABLE ... SET` 會讓 migration 在開機時失敗。改為只調 `articles`、`article_revisions`；`db_maintenance_runs.table_name` 的 CHECK、服務層 allowlist、API Literal、前端型別與測試同步縮為兩張表，`table_storage_stats()` 的固定清單也移除兩個已不存在的表名。本 migration 檔名排在 `20261210000300` 之後，套用順序由檔名保證。
- PR #123 另有 `DRIFTREAD_STORAGE_LIMIT_MB` 儲存護欄（量 `driftread` schema 檔案大小，超過就暫停排程抓取）。它和本 PR 的 `DATABASE_QUOTA_MB`（量整個資料庫，只顯示等級與讓 TTL／cap 追趕）用途不同，兩者並存；CRAWLER_OPERATIONS 寫明差異，護欄觸發後可改用後台的有條件 VACUUM FULL 縮檔。
- 環境變數衝突取 PR #123 的新 retention 預設（14 天／1000 篇／60 分鐘）再加上本 PR 的兩個變數；本條目改編號為階段六十一，並依 CHANGELOG 開頭規則把階段四十一～五十原文搬到 `changelog-archive/stages-41-50.md`（只改相對連結）。

**沒做的事／已知限制**

- 正式環境的 7–14 天前後對照（存活資料、可重用空間、歸還 bytes、I/O、寫入延遲）需部署且有資料後執行，留在 TODO。
- 不整合 `pg_repack`、不做日期分區；需要時依 RUNBOOK 人工評估。索引膨脹不量測，可回收量是保守估計。
- 追趕只在滿批時觸發，每輪上限 2,000 篇；受保護文章不受影響，所以 TTL／cap 仍不是配額硬上限。

驗證：backend `pytest` 本機 Python 3.12 + PostgreSQL 16 共 1833 項，1832 通過；唯一失敗的 `test_sync_postgres.py::test_personal_search_selective_query_uses_gin_before_projection` 在未改動的 master 上本機同樣因 5 秒 statement timeout 失敗（CI 使用 PostgreSQL 17）。新增 `test_db_maintenance_postgres.py` 在真 PostgreSQL 上實際執行 VACUUM／VACUUM FULL、pgstattuple、鎖逾時與 advisory lock。frontend `npm test` 57 files／607 tests 通過，`npm run build` 通過（既有 initial bundle 514.67 kB 預算警告不變）。合併 PR #123 後重跑：backend 1864 項通過（同一個 GIN 測試因本機逾時排除），新 migration 在 `20261210000300` 之後套用與重放皆通過；frontend 57 files／607 tests 與 build 通過；`scripts/check_docs.py` 通過。**未驗證**：正式 Supabase 套用、Supabase 上 `pgstattuple_approx` 的角色權限、Docker 部署與實機瀏覽器。

## 階段六十二：閱讀流鍵盤快捷鍵（PR #124，2026-12-11）

「我的閱讀」是主要閱讀入口，但只能用滑鼠逐篇點標題、點勾勾，一次看幾十篇時操作成本高。這次只改前端，沿用既有的已讀 API 與文章頁，不新增後端端點。

- `j`／`k` 在目前列表上下移動選取，第一次按 `j` 選第一篇、`k` 選最後一篇；到底再按 `j` 會觸發「載入更多」，下一次按鍵接著往下走。選取以文章 id 追蹤，而非索引：重新載入、「隱藏已讀」把選取的那篇濾掉時，游標不會悄悄跳到別篇，而是回到未選取。
- `o`／`Enter` 開啟站內文章頁，`v` 在新分頁開原文（只允許 `http(s)`，`noopener,noreferrer`），`m` 切換已讀（沿用 `toggleRead` 的樂觀更新與失敗回滾，pending 中不重送），`r` 重新整理，`?` 開關說明面板，`Esc` 先關說明、再取消選取。頁首新增「快捷鍵」按鈕，面板與按鍵處理共用同一份清單，避免說明與實作脫節。
- 在輸入框／下拉選單／contenteditable 內打字、按著 Ctrl／Cmd／Alt，或確認對話框（CDK overlay）開著時一律不攔截，瀏覽器與系統快捷鍵不受影響。

### 沒做的事

- 沒有收藏鍵：閱讀流的 API 回應不帶 `is_bookmarked`，要做需另改 publication 查詢與回應形狀，留待之後。
- 沒有「移到下一篇時自動標已讀」：已讀仍由使用者明確操作，避免捲動瀏覽就把未讀吃掉。
- 其他列表（來源文章、搜尋、收藏）暫不加快捷鍵，先在主要入口驗證手感。

### 驗證

- 新增 8 個 `reading-stream.spec.ts` 案例：上下移動與邊界、`k` 從尾端開始、`m` 切換已讀、`o` 導向文章頁、`v` 只開 `http(s)`、輸入框與修飾鍵不攔截、隱藏已讀後選取不錯位、`?`／`Esc` 順序。

## 階段六十三：使用者資料夾與 OPML 保留資料夾（PR #125，2026-12-11）

訂閱多了以後，「我的訂閱」只有一長串卡片，OPML 匯入也會把原本閱讀器的分組丟掉。這次補上 TODO.md「資料夾與來源控制」剩下的三項與「OPML 匯入保留原始 folder 結構」。

- 新 migration `20261211010000_user_folders.sql`：`user_folders`（名稱 1–100 字、`(user_id, lower(btrim(name)))` 唯一、`position` 排序、RLS owner policy）與 `user_feeds.folder_id`。模型固定為「一個訂閱最多一個資料夾」，用 `(user_id, folder_id)` 複合外鍵指向 `user_folders(user_id, id)`，資料庫層就擋掉指到別人的資料夾；刪除資料夾用 `ON DELETE SET NULL (folder_id)`，訂閱留著回到未分類（需要 PostgreSQL 15 以上，Supabase 與 CI 17 都符合）。
- API：`/me/folders` 的 GET／POST／PATCH／DELETE 與 `PUT /me/folders/order`（`routers/folders.py`）。排序必須送完整清單，漏列、重複或含別人的資料夾一律 400，避免兩個分頁同時排序時只套用一半。每人最多 100 個資料夾。`PATCH /me/feeds/{feed_id}` 新增 `folder_id`，與 `custom_title`、`muted` 一樣只改 body 帶到的欄位；`GET /me/feeds` 多回 `folder_id`。
- OPML 匯出：資料夾依使用者排序成為父 outline，未分類留在最上層，有自訂名稱時以自訂名稱命名，空資料夾不輸出。
- OPML 匯入：不含 `xmlUrl` 的 outline 是資料夾，巢狀資料夾以「 / 」合併成單層名稱，名稱不分大小寫對應既有資料夾、找不到才新建；outline 名稱和目錄標題不同時成為匯入者自己的 `custom_title`。已經有資料夾或自訂名稱的訂閱保留使用者原本的設定，檔案只補空缺。資料夾超過上限時，那些來源留在未分類並在 failed 說明。
- 行為改變：OPML 新收錄的來源，目錄標題改取 feed 本身的標題（取不到才用 outline 名稱）。目錄是所有人共用的，匯出檔裡可能是別人的自訂名稱，不該變成大家看到的名稱。
- 前端「我的訂閱」：上方新增資料夾欄位；有資料夾時依資料夾分組顯示（各組可上移、下移、重新命名、刪除，刪除前確認並說明訂閱會移到未分類），其餘在「未分類」；每張卡片多一個資料夾下拉選單。資料夾 id 不在清單裡（別的分頁刪了）時當成未分類顯示，不會讓卡片消失。

### 沒做的事

- 「我的閱讀」還不能依資料夾篩選，要改 `list_reading_stream`／`reading_stream_unread_counts` 的參數，留待下一步。
- 資料夾不支援巢狀與拖曳排序；排序用上移／下移按鈕。

### 驗證

- 新增 `tests/test_folders.py`（15 項：資料夾 CRUD、排序完整清單、搬移訂閱、OPML 匯出分組與匯入對應資料夾、保留既有設定、目錄標題來源）、`tests/test_user_folders_postgres.py`（6 項，真 PostgreSQL：重放、名稱唯一、複合外鍵、刪資料夾保留訂閱、刪使用者連帶刪除、`authenticated` 只看得到自己的資料夾且 `anon` 無權限）；`test_me_isolation.py` 補資料夾端點的跨使用者隔離。
- 新增 9 個 `my-feeds.spec.ts` 案例：分組與未知資料夾、新增、搬移與回未分類、上下移與失敗回復、刪除確認與取消、重新命名、畫面上的分組標題與下拉選單。
- 本機 backend `pytest` Python 3.13 + PostgreSQL 16 共 1888 項通過（排除 PR #122 已記錄、本機 5 秒逾時的 `test_personal_search_selective_query_uses_gin_before_projection`）；frontend `ng test` 57 files／624 tests 通過，`ng build` 通過（既有 initial bundle 預算警告由 514.72 kB 變 516.88 kB）；`scripts/check_docs.py` 通過。**未驗證**：正式 Supabase 套用 migration 與實機瀏覽器操作。

## 階段六十四：我的訂閱標出需要留意的來源（PR #126，2026-12-11）

來源網址失效或網站停更時，讀者只會覺得「這個來源好久沒文章」，要自己去猜原因。「我的訂閱」現在直接標出來。只改前端，判斷只用 `GET /me/feeds` 原本就回傳的 `archived_at`、`last_ok_at`、`last_fetch_result`、`article_count`、`created_at`。

- `shared/subscription-health.ts` 分三種：已封存（連續 10 次抓取失敗被系統停用，或管理員封存）是「已停止更新」；最近一次抓取失敗、而且 2 天以上沒有成功（或從未成功）是「抓取失敗」，會寫出幾天；抓取正常但沒有任何文章，或最近一次是空 feed，是「近期沒有新文章」。
- 刻意保守：單次失敗不標；剛加入不到一天、或還沒抓過的來源不算「沒有文章」；儲存護欄暫停抓取時最後一筆紀錄仍是成功，所以不會把所有來源都標成失敗。
- 頁首顯示「有 N 個來源需要留意」，可切換只看這些來源（與資料夾分組並存）；全部處理完後篩選自動解除。卡片上加上標籤與一句說明。
- TODO 把 PR #125 已完成、但另一處還沒打勾的「OPML export 保留 folder 與自訂名稱」補勾，並把「失效來源、長期未更新來源與重複來源的管理畫面」拆成已完成的前兩者與待做的重複來源。

### 沒做的事

- 重複來源偵測與合併的管理畫面。
- 「沒有文章」以目前保存的文章判斷；文章保留期（預設 14 天）以前的更新紀錄不在資料庫裡，所以不顯示「幾個月沒更新」這種長期數字。

### 驗證

- 新增 `subscription-health.spec.ts` 8 項（健康、封存優先、單次失敗不標、持續失敗與天數、從未成功、暫停不誤報、沒有文章、新來源寬限）與 `my-feeds.spec.ts` 2 項（數量、標籤、只看這些來源、篩選自動解除）。

## 階段六十五：後端依賴釘版本（PR #127，2026-12-11）

`backend/requirements.txt` 只有下限（例如 `fastapi>=0.115.0`），Docker 映像每次建置都會裝當下最新版。上游一發新版，沒有人改程式，正式映像的行為也可能改變，而且無法從 git 看出差異（本機測試已出現 Starlette 對 `httpx` 測試客戶端的棄用警告）。

- 新增 `backend/constraints.txt`：在 Python 3.12（與 Docker 映像相同）的乾淨環境由 `requirements.txt` 解出的 62 個確切版本，含間接依賴。
- Dockerfile 與 backend CI 改用 `pip install -r requirements.txt -c constraints.txt`；CI 的 pip 快取同時以兩個檔案為鍵。
- 新增 `tests/test_dependency_constraints.py`：`requirements.txt` 每個套件都要在 `constraints.txt` 有 `==` 版本、版本要落在宣告的範圍內，Docker 與 CI 都要帶 `-c constraints.txt`。
- RUNBOOK 新增「更新後端依賴」，以及 PR #125 的「使用者資料夾」部署說明（純新增、需要 PostgreSQL 15 以上、可直接回滾應用程式）。

### 沒做的事

- 沒有把 `pytest` 從正式映像拆出（目前與執行期依賴同一個 `requirements.txt`）。
- 沒有自動升級機制（例如 Dependabot）；升級照 RUNBOOK 手動產生。

### 驗證

- 以 Python 3.12 依 `constraints.txt` 的版本組合跑 backend 全部測試：1888 項通過（排除本機逾時的同一個 GIN 測試），新增的 3 項通過；`scripts/check_docs.py` 通過。**未驗證**：Docker 映像在 CI 以外的實際建置。

## 階段六十六：前端只打包 Supabase 的登入模組（PR #128，2026-12-11）

`ng build` 一直有 initial bundle 超過 500 kB 警告（516.88 kB）。拆解 stats 後，首屏 chunk 裡 `@supabase/*` 約 197 kB，其中 realtime、phoenix、storage、PostgREST、iceberg、functions 合計約 100 kB，前端完全沒用到：資料都走自己的 `/api/`，Supabase 只拿來登入與換 token。

- `AuthService` 從 `createClient()` 改成直接建立 `@supabase/auth-js` 的 `GoTrueClient`；`package.json` 以 `@supabase/auth-js` 取代 `@supabase/supabase-js`（鎖在原本解出的 2.105.4，沒有順便升級）。
- 新增 `authClientOptions()`，照 supabase-js 原本傳給登入模組的設定組出端點（`<url>/auth/v1`）、`apikey`／`Authorization` header、`sb-<子網域>-auth-token` storage key、`persistSession`／`autoRefreshToken`／`detectSessionInUrl` 與 implicit flow。storage key 不變，**已登入的使用者升級後不會被登出**。
- 結果：initial 由 516.88 kB 降到 410.33 kB（傳輸量估計 129.95 → 105.60 kB），預算警告消失；預算維持 500 kB 不放寬。

### 沒做的事

- 沒有把登入模組延後載入：`AuthService` 開機就要還原 session，延後只會讓第一個帶 token 的請求變慢。
- `X-Client-Info` header 不再送出（原本是 `supabase-js-web/<版本>`），Supabase Auth 不依賴它。

### 驗證

- `ng test`：59 個檔案、637 項通過（新增 `auth.spec.ts` 3 項）；`ng build` 無預算警告。
- **未驗證**：瀏覽器內對真 Supabase 的實際登入、重新整理後還原 session、token 自動換新（沙箱沒有 Supabase 帳號與瀏覽器）。設定對照 supabase-js 2.105.4 的原始碼逐項比對。

## 階段六十七：後端正式映像不裝測試工具、改用非 root 執行（PR #129，2026-12-11）

後端 Dockerfile 用 `COPY . .` 而且沒有 `.dockerignore`，正式映像裡帶著整個 `tests/`、`pytest.ini` 與本機 `__pycache__`；`requirements.txt` 也把 pytest、pytest-asyncio 當正式依賴裝進去。容器以 root 執行，但 api 與 worker 都不寫檔案系統（只讀程式、migration 與 seeds，資料都在 Supabase）。前端也沒有 `.dockerignore`，本機 build 時會把 `node_modules` 整包送進 build context，映像內又重新 `npm ci`。

- 新增 `backend/requirements-dev.txt`（`-r requirements.txt` 加 pytest、pytest-asyncio），`requirements.txt` 只留正式依賴；CI 改裝 dev 版，pip 快取鍵加上新檔。`constraints.txt` 沿用同一組版本，只改註解。
- 新增 `backend/.dockerignore`（排除測試、pytest 設定、快取）與 `frontend/.dockerignore`（排除 `node_modules`、`dist`、`.angular`）。
- Dockerfile 加 `PYTHONDONTWRITEBYTECODE`／`PYTHONUNBUFFERED`，建立 uid 10001 的 `app` 使用者並以它執行；compose 的 healthcheck 用 python 的 urllib，非 root 也能跑。
- `tests/test_dependency_constraints.py` 改為同時檢查兩個 requirements 檔，並守住「pytest 不在正式依賴」「`tests/` 被 dockerignore」「映像以 `USER app` 執行」。
- AGENTS.md、README 的本機安裝指令與 RUNBOOK「更新後端依賴」改成 `requirements-dev.txt`。

### 沒做的事

- 沒有改成 multi-stage build；`python:3.12-slim` 加純 wheel 依賴已經不需要編譯工具。
- 沒有設 `read_only: true` 或 tmpfs；先觀察非 root 版本在正式機跑一段時間。

### 驗證

- 以 Python 3.12 只裝 `requirements.txt` 的乾淨 venv、排除 `tests/` 的程式目錄，`main`、`worker`、`migrate`、`backfill` 都能匯入，且沒有載入 pytest。
- 依 `requirements-dev.txt` 的版本組合跑 backend 全部測試：1893 項通過；`scripts/check_docs.py` 通過。
- **未驗證**：非 root 映像在正式機實際啟動、套 migration 與 worker 長時間執行（沙箱沒有 Docker）；CI 的 Docker Build 只驗證映像建得起來。

## 階段六十八：前端 nginx 開 gzip、hash bundle 長期快取（PR #130，2026-12-11）

`nginx:alpine` 預設不開 gzip，前端容器把 JS、CSS 與 `/api/` 回來的 JSON 都原樣送出；含 hash 的 bundle 也只有 nginx 預設的 ETag／Last-Modified，瀏覽器回訪時仍會逐一重新驗證。

- `frontend/nginx.conf` 在 server 層開 gzip（level 5、1 KB 以上、`gzip_proxied any`），類型限 CSS、JS、JSON、manifest、SVG、純文字；刻意不含 `text/event-stream`，壓縮串流會讓 nginx 緩衝。
- 新增 `chunk|main|polyfills|styles-<8 碼 hash>.(js|css)` 的 location，回 `Cache-Control: public, max-age=31536000, immutable`，並照既有寫法重複兩個安全 header（location 層的 `add_header` 會蓋掉 server 層）。`index.html`、`env.js`、`ngsw.json` 與 service worker 仍是 `no-cache`，部署新版不會被舊快取卡住。
- 實測：首屏最大的 chunk 由 385 KB 降到 114 KB 傳輸量。

### 沒做的事

- 沒有開 brotli（官方 `nginx:alpine` 沒有該模組）；外層若是 Cloudflare 本來就會對瀏覽器壓縮，這次主要省的是 origin 到外層代理那一段與沒有外層代理的部署。
- 沒有幫 API 回應加快取 header；那些內容多半是個人資料。

### 驗證

- 本機 nginx 1.24 以改了 root 與 upstream 的同一份設定 `nginx -t` 通過，`curl` 確認：hash bundle 有 gzip 與一年快取、`index.html`／`env.js`／SPA fallback 仍是 `no-cache`、`/api/` JSON 有 gzip、安全 header 都還在。
- **未驗證**：正式 `nginx:alpine` 映像內實際執行（沙箱沒有 Docker），以及外層 Cloudflare 的行為。

## 階段六十九：「我的閱讀」依資料夾篩選（PR #131，2026-12-11）

PR #125 加了使用者資料夾，但「我的閱讀」只能依單一來源篩選，資料夾只在「我的訂閱」分組時用得到。這次補上閱讀流的資料夾篩選。

- 新 migration `20261211080000_stream_folder_filter.sql` 新增 `list_reading_publications_by_folder` 與 `mark_reading_stream_read_by_folder`，比原函式多 `p_folder_id`（某個資料夾）與 `p_unfiled`（未分類）。條件經過呼叫者自己的 `user_feeds`，帶別人的資料夾 id 只會得到空結果。只給 service_role 執行。
- `GET /me/stream` 多 `folder_id`／`unfiled`，`POST /me/reads/mark-all` 的 body 也是；兩者同時給回 422。只有帶資料夾條件時才呼叫新 RPC，其他請求的路徑完全不變。資料夾條件也進了 cursor scope，換資料夾後舊 cursor 會被拒絕；沒帶資料夾的 cursor scope 與之前相同，已發出的 cursor 照常可用。
- `GET /me/stream/unread-counts` 的每個來源多帶 `folder_id`，由後端另查一次 `user_feeds`（帶 `user_id` 條件，隔離測試守住）補上。
- 前端「我的閱讀」在有資料夾時多一個資料夾選單（每個資料夾與「未分類」顯示未讀數）；選了資料夾後來源選單只列該資料夾的來源，原本選的來源不在新資料夾裡就清掉；「全部已讀」改為「此資料夾全部已讀」並只送出該資料夾範圍。資料夾清單只在第一次載入與手動重新整理時讀，切換篩選不重抓；選中的資料夾在別處被刪掉時退回全部資料夾。

### 為什麼另開新函式而不是替原函式加參數

一開始直接替 `list_reading_publications`／`mark_reading_stream_read` 加參數（DROP 舊簽章再建新的），但 ledger 清空重跑時，較早的 migration 會用 `CREATE OR REPLACE` 把舊簽章建回來，變成兩個 overload，`20261009000300` 裡 `list_reading_stream` 的位置參數呼叫就會撞上「function is not unique」；未讀數 RPC 改回傳欄位則會在重跑時撞上「cannot change return type」。`test_publication_postgres` 與 `test_excerpt_postgres` 的重跑測試都抓到了，所以改成另取新名字、未讀數的資料夾改由後端補。新函式的查詢與原函式逐行對應，SQL fixture 比對兩者在不帶資料夾時結果一致。

### 沒做的事

- 「我的近期熱度」不支援資料夾：熱度會存 snapshot 與歷史（`capture_personal_heat`），加條件要一起改歷史格式，這次不碰；切到熱度時清掉資料夾條件。
- 沒有做「一篇文章同時在多個資料夾」，資料模型仍是每筆訂閱最多一個資料夾。

### 驗證

- `tests/sql/test_stream_folder_filter.sql`（真 PostgreSQL）：資料夾與未分類篩選、別人的資料夾得到空結果、來源與資料夾條件同時成立、範圍已讀只動到該資料夾、不帶資料夾時與原函式結果一致；migration 連跑兩次、每支函式只有一個 overload、anon／authenticated 不能執行。
- backend 全部測試：1905 項通過（含本機 PostgreSQL 16 的整合測試）；前端 `ng test` 59 檔 646 項通過、`ng build` 通過，首屏大小不變；`scripts/check_docs.py` 通過。
- **未驗證**：瀏覽器內實際操作與正式 Supabase（PostgreSQL 15）上的 migration（沙箱沒有瀏覽器，也沒有對正式庫寫入）。

## 階段七十：「我的訂閱」標出內容重複的訂閱（PR #132，2026-12-11）

收錄前的鏡像檢查只擋「新來源幾乎就是既有來源」，分類 feed 與主 feed 這種一方包含另一方的情況刻意放行（兩者都是合法來源）。同一個人兩個都訂閱時，閱讀流裡就會看到同一篇兩次，TODO 的「重複來源的管理畫面」一直沒做。

- 新 migration `20261211090000_duplicate_subscriptions.sql` 新增 service-only 的 `list_duplicate_subscriptions(p_user_id)`：只看呼叫者自己訂閱的 normal 來源，各取最新 100 篇的 canonical URL（排序與閱讀流相同，走 `articles_timeline_idx`），兩兩算共用篇數，至少 5 篇且占較小一方 80% 才列出，每組只出現一次，最多 200 組。不回傳任何文章內容。
- `GET /me/duplicate-feeds` 呼叫這支 RPC（帶 `p_user_id`，隔離測試守住），依共用篇數是否也占較大一方 80% 分成 `mirror`（幾乎相同）與 `subset`（一方的文章大多也在另一方）。
- 前端「我的訂閱」頁首顯示「有 N 組訂閱內容重複」，可切換只看這些來源（與「需要留意的來源」互斥）；卡片標「內容重複」並寫出和哪個來源重複、共用幾篇，名稱用使用者的自訂名稱。取消訂閱其中一方時，另一方的標示與篩選會直接消失，不必重新讀取。這個檢查只是提示，失敗時不跳錯誤。

### 沒做的事

- 不做自動合併或「一鍵保留一個」：哪個該留（主 feed 還是分類 feed）取決於使用者，取消訂閱已經是一個按鈕。
- 不改收錄端的鏡像判斷，也不在目錄層級合併來源；這次只處理同一個人的訂閱。
- 閱讀流本身不去重：兩個來源各自的文章仍是兩筆，避免已讀狀態與來源篩選出現「這篇算哪個來源」的歧義。

### 驗證

- `tests/sql/test_duplicate_subscriptions.sql`（真 PostgreSQL）：鏡像、子集、共用太少、無關來源與非 normal 來源的判斷，URL fragment 不會拆開同一篇，配對只出現一次，別人的訂閱不會混進來；migration 連跑兩次，anon／authenticated 不能執行。
- backend `test_me`／`test_me_isolation` 新增分類與隔離測試；前端 `my-feeds.spec.ts` 新增 6 項（計數與篩選、子集方向與自訂名稱、取消訂閱後消失、與需要留意篩選互斥、失敗不跳錯、切換帳號丟掉舊回應）。
- **未驗證**：瀏覽器內實際操作，以及正式 Supabase（PostgreSQL 15）上的 migration 與大量訂閱時的查詢時間（沙箱沒有瀏覽器，也沒有對正式庫寫入）。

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
