# 變更紀錄（PR 逐筆）

本檔以 PR 為單位記錄 Driftread 的變更，**依合併時間由舊到新排序，新條目一律加在檔案最下方**。
「當前狀態」請看 [FEATURES.md](FEATURES.md)；安全加固細節看 [SECURITY.md](SECURITY.md)。

> 註：`master` 是本專案的預設分支（CI 同時接受 `main` / `master`）。

> **本檔只保留最近兩個十位段的階段（目前為階段四十一起）**；更早的階段依十位段原文歸檔在 [changelog-archive/](changelog-archive/)。
> 跨入新的十位段時（例如寫下第一個「階段六十一」），把最舊的那一段（屆時為四十一～五十）整段搬到
> `changelog-archive/stages-NN-NN.md` 並更新下方索引——**只搬不改**，歸檔內容就是當時的紀錄（相對連結補上 `../`）。
> 彙整某段期間的變更時若跨過本檔最舊的階段，要連同對應的歸檔檔一起讀。
> 撰寫規則（一個 PR 一個條目、review 修復併入同一條目）見 [AGENTS.md](../AGENTS.md) 的「Changelog 維護」。

## 歸檔索引

- [階段三十一～四十（閱讀流 reconciliation、JWKS、全文搜尋、推薦回饋到文章版本上限，2026-09-07 ~ 10-12）](changelog-archive/stages-31-40.md)
- [階段二十一～三十（訂閱與閱讀、部署 runbook、個人化隔離，2026-08-18 ~ 09-03）](changelog-archive/stages-21-30.md)
- [階段十一～二十（PR #25–#34 與 schema 隔離、runtime config，2026-07-30 ~ 08-17）](changelog-archive/stages-11-20.md)
- [階段一～十（PR #1–#24，2026-05-07 ~ 07-30）](changelog-archive/stages-01-10.md)

---

## 階段四十一：關閉 Driftread 自助註冊，後台移至 /manage 並加入 Telegram OTP（PR #94，2026-10-12）

原後台以共享 API Key 解鎖分頁，沒有帳號綁定與第二因素。依使用者指定，改為既有 Supabase 帳密登入 + 本人 Telegram OTP，限定唯一管理員 UUID，沿用 seamless_track 的 Vault 固定私人收件人，reference schema 未修改。

- 移除 Driftread 註冊切換與 `AuthService.signUp`；依使用者確認不關閉共用 Supabase Auth 的全域註冊。
- 前端 `/admin` 入口移除，後台改 `/manage`，登入 `/manage/login`。OTP 5 分鐘、重送 60 秒、最多錯 5 次後鎖 15 分鐘；管理 session 8 小時，綁帳號與 Supabase session，每次後台呼叫驗證、登出撤銷。API Key 不再提供給瀏覽器。
- owner row lock 原子消耗 OTP／建立 session，錯誤嘗試先提交再回錯誤。OTP bcrypt、管理 token SHA-256；新表 RLS 並撤銷所有 Data API roles（含 service_role）存取。既有 privileged DATABASE_URL 執行驗證，Vault 密鑰留在 SQL，pg_net 非同步送信並確認 Telegram 成功回應。
- 新增 `MANAGE_OWNER_USER_ID`，同步 `.env.example`、compose api、gen_env missing 檢查。部署者需填指定帳號 UUID；空白時拒絕管理登入。正式部署與驗收順序見 [RUNBOOK](RUNBOOK.md#後台-telegram-兩步驟驗證)。
- 既有 `/api/admin/*` 機器 API Key 接口保留供腳本／擴充使用；它仍是獨立授權，不經 OTP。帶管理登入 header 時不回退到 key。若要所有機器接口也強制 OTP，需另設整合認證；本次未變更該契約，也未旋轉既有 key。

### 驗證與部署界限

- 完整 backend：1026 tests 通過，包含隔離 PostgreSQL 17 的真 bcrypt、並發 OTP 一次消耗、重送冷卻、錯誤次數提交／鎖定、過期／換 session／撤銷與 Data API grants；migration runner 與新增檔重跑通過。
- Frontend：34 files、296 tests 通過；production build 通過，initial 507.91 kB 相對既有 500 kB warning budget 超出 7.91 kB，未修改預算。覆蓋無註冊入口、兩階段登入、錯碼與 cooldown、redirect、reload 還原、帳號／session 切換與登出。
- 文件檢查與 `git diff --check` 通過。唯讀查詢確認正式 Supabase 指定帳號為永久帳號且已有密碼、Vault 收件為私人 chat、pg_net／pgcrypto 既有設定；未部署正式 schema／API／frontend，未以本人帳密走查、未發送正式 Telegram 測試 OTP。真 PG 測試使用假的 Vault／pg_net 送信端，不能當成已驗證實際 Telegram 收件。
- 整合 master 已合併的 PR #93（文章版本保存上限），保留最新 migration reload 測試，真 PG 全套重跑通過；階段編號接續為四十一，依專案規則原文歸檔二十一～三十（僅相對連結調整）。
- Review 事件 hook 工具不可用；沒有建立替代輪詢排程。

### Review 過程中修掉的問題

- 原本只有同一組驗證碼錯滿 5 次才上鎖，`issue()` 每次發新碼都把 `attempts` 歸零：知道密碼的人每組只猜 4 次、等 60 秒重送，就能無限猜下去（本機真 PostgreSQL 重現：錯 12 次仍未鎖定，下一組照樣登入成功）。改為錯誤次數跨重送累計，只在上一輪鎖定期滿時歸零，驗證成功時清零。新增 `test_resend_does_not_reset_wrong_attempts`（錯 4 次 → 重送 → 再錯 1 次即鎖定）與 `test_success_and_expired_lock_reset_wrong_attempts`；原程式碼下兩項都會失敗。
- 已知取捨：錯誤次數沒有隨時間衰減，本人隔天再打錯也會延續計數，達 5 次仍會鎖 15 分鐘；成功登入一次即歸零，不另加衰減邏輯。

## 階段四十二：可替換來源收錄評審、管理 MCP 與可選人工覆核（PR #97，#96，2026-10-13）

原主動發現只提供人工候選審核及 referrer 數達標直接入庫，無法用內容樣本判斷來源價值。依使用者批准新增來源評審，作為 #84–#87 共用 AI 基礎的第一個用途，後續分類、事件與摘要可以沿用版本與付費請求語義。

- 在 `/manage/settings` 設定外部 agent／Jev 引擎、政策與門檻，人工覆核可關閉；新有效通過結果直接入庫，既有待人工結果不批次放行。人工 hold／reject／approve 與來源 metadata 始終優先。
- 專用 `/api/admin/mcp/` 使用獨立機器 key，提供 policy／request／claim／packet／submit；個人 MCP 保持原唯讀權限。官方 SDK protocol tests 驗證完整流程、strict inputs、結構化結果及無參數工具相容性。
- 候選樣本走有界 SSRF／robots／DB host-block gate，不公開 preview articles。以快照、policy／candidate version、lease token 和同交易入庫保護並發。原人工批准改為原子 RPC，不再把新核准留在半提交 approved；舊 approved recovery 保留。重複 URL 只連結，不覆寫人工整理來源。
- `source_review` queue 隨 discovery 主開關啟用，後台設定熱更新；啟用評審時阻止 referrer 自動入庫繞過。樣本／provider 工作有界退避，預算等待不發送付費請求，人工封鎖與逾期結果無法寫入。
- Jev 固定官方 endpoint／版本，以獨立品質、相關性與垃圾訊號評分，不生成文字理由。receipt 保存回應後才解析，並發安全預留滾動 minute/hour/day 預算；unknown／429／5xx 額外發送最多一次。分析結果連結 receipt、provider input／prompt／rubric hash 與 adapter version。
- 新增離線 development／holdout 比較工具；隨附資料是合成測試，不冒稱已校準的正式 gold set。快照／原始回應／快取有保存期，API watchdog 在停用評審後仍清理有限 payload。
- 新增 `SOURCE_REVIEW_MCP_KEY`、`JEV_API_KEY`，同步 `.env.example`／compose／gen_env；新增三支 service-only、RLS 零 policy、SECURITY INVOKER migration，最後一支送 schema reload。操作與回滾見 [來源評審](SOURCE_REVIEW.md) 與 [RUNBOOK](RUNBOOK.md#來源收錄評審升級96)。

### 驗證與範圍

- 本機 backend 1014 passed／130 skipped；前端 318 tests 通過，production build 通過並保留既有 initial bundle warning（507.91 kB／500 kB），沒有放寬預算。文件檢查、diff check、環境 key 產生冪等性及離線示例 CLI 通過。
- 程式 commit `a547647` 的 GitHub CI 全數通過：backend 1144 passed（含 PostgreSQL 17.11 的真 SQL／角色／交易／migration 重跑）、frontend 318 tests／production build、文件與兩個 Docker image build；PR workflow 未推送正式 image。
- 本機沒有 PostgreSQL 測試資料庫，真 SQL fixture／角色／交易／migration 重跑未在本機執行，交 GitHub CI 的 PostgreSQL 17 service 驗證。普通沙箱的 asyncio 跨執行緒喚醒限制，以 repo 外的 selector bounded polling runner 完成測試，不修改產品 async 邏輯。
- 正式 Supabase、Docker、實際瀏覽器／Jev key、付費 API 與中文評審品質未驗證；正式部署銜接 #83。未發送通知或使用正式資料庫。
- 本批只提供來源評審需要的 #84–#87 部分：文章／Story 模型 analysis publication 合成、其他模型能力／付費服務、分類／事件／推薦 gold sets 與 #88–#91 的 embedding／事件／生成摘要仍待後續實作。來源評審不取代個人推薦，不將外部 agent 的模型／prompt／成本冒稱已由本後台驗證。
- Review 事件 hook 工具不可用，沒有建立替代輪詢排程。

### CI 過程中修掉的問題

- 真 PostgreSQL fixture 發現收錄 INSERT 指定六欄但只有五個值，補上 `next_fetch_at=now()`，確保新收錄會進抓取排程。
- 政策熱更新測試的 helper 原本領取全域最舊準備任務，會誤取先建立的其他 review；改為指定 request 回傳 ID，並檢查 candidate ID，保留原本的過期任務重排與人工結果不自動放行 assertions。
- 人工保留／拒絕原本是無條件 PostgREST 更新，可能在模型已收錄後顯示拒絕成功。改為候選鎖與版本檢查的原子 RPC；已收錄時回 409，前端提示前往來源管理並重讀，不動既有 feed。補上真 PostgreSQL 兩種順序的鎖等待、rollback、版本與 alias 測試。
- Jev 認證錯誤或無效回應原本永久命中 failed receipt，修正 key 後也無法明確重試。新增 server-only 任務 retry key、已知終態失敗的新 generation 及 durable receipt binding；保留舊費用與回應，預算照常生效，背景重跑與 unknown 不解除原重試上限。
- Review 修正後本機 backend 1024 passed／142 skipped、前端 323 tests／production build 通過；最新 head PostgreSQL CI 結果由 PR 追蹤。

### 後續 review 修正

- 模型建議的分類與標籤原本原樣寫進新來源；開啟跳過人工覆核時，外部 agent 自創的分類（例如 `Technology` 對上既有 `科技`）會直接進公開目錄與推薦分類。新增 `source_review_known_category()`／`source_review_known_tags()`：分類必須已被某個來源或探測方向使用、標籤必須已被某個來源使用，否則捨棄。自動收錄與「覆核通過」都套用；人工「核准」時指定的分類不受限。沒有改為讓模型從清單中選擇，也沒有在 MCP 暴露分類清單（不在此 PR 範圍）。
- `request_due_source_reviews` 原本以 `request_source_review(cid,true)` 重新排入，連帶替每個排程任務產生 `paid_retry_key`，與「只有明確重試才有 retry key」的契約不符。`request_source_review` 新增 `p_paid_retry`（預設沿用 `p_retry`），排程傳 `false`；同一支未合併的 migration 內先 `DROP` 舊的兩參數版本，避免重載歧義。
- 結果快取 90 天後清空 `result` 但保留 identity，同輸入的明確重試會一直拿到 `receipt_cache_expired`。`reserve_ai_retry` 對「完成但 result 已清除」的 receipt 也建立新 generation；背景工作仍不靜默重新付費。候選頁提示改為說明重試會重新付費。
- 驗證：本機 PostgreSQL 16 執行 `test_source_review_postgres.py`、`test_ai_runtime_postgres.py` 共 51 passed；四個新測試在修正前皆失敗。PostgreSQL 17 交 CI。

## 階段四十三：每日文章容量歷史與平均成長率（PR #95，2026-10-13）

#64 的正文縮減與即時容量統計已由 PR #65 完成，但即時快照無法回答文章數與 DB 用量每天增加多少。本次補上獨立 `storage` queue 工作、每日持久化採樣與管理首頁歷史顯示。

- 任一既有 scheduler 啟用時，每小時檢查並保存 UTC 每天第一筆成功的 aggregate；交易 advisory lock 防止並行採樣／重試覆寫，同日已有紀錄不再掃描文章。保留最近 90 個 UTC 日，不補造停機期間的資料；沒有新增環境變數、不啟用正文縮減，全部 scheduler 關閉仍正常退出。
- `GET /api/admin/retention/history?days=30` 只讀已存紀錄，最多 90 天；兩筆採樣跨滿 24 小時才提供平均每日淨增量，按實際時間計算，保留負增量。後台顯示文章數、table／index／total／database bytes、採樣區間與最近 30 天表格；紀錄不足、沒有紀錄與載入失敗各自呈現，舊請求不得蓋掉重新整理的結果。
- 新表 RLS 零 policy、僅 service_role 存取，RPC 使用 INVOKER 與固定 search_path；新 migration 由 Supabase CLI 2.81.3 產生時間戳後移到既有 backend runner 目錄。既有 migration 不修改。
- 依使用者指示關閉 #68–#80，結案附註明確將正式部署驗收留在 #83；文件同步結案狀態。

### 驗證與部署界限

- PostgreSQL 17.10 的完整 backend：1188 tests 通過；新 SQL fixture 驗證每日去重、同日不重掃、90 天保存邊界、RLS／role grants、migration 重跑與兩個獨立連線的採樣競跑；最新 migration 的 schema reload 測試通過。
- Frontend：34 files、327 tests 通過，production build 成功。initial bundle 511.70 kB，超出既有 500 kB warning budget 11.70 kB，未修改預算；沒有 component style budget 警告。
- Chromium：以假的 Supabase／管理 session 與 API aggregate 走查 1280px／390px 的歷史表格、負增量與展開操作，無 JavaScript 錯誤；修正表格的 intrinsic width 撐大手機 grid，表格可水平捲動而整頁不溢出。這不表示已驗證正式認證或資料庫。
- 文件檢查與 `git diff --check` 通過；未部署正式 Supabase／Docker，正式跨日採樣與備份／dry-run 仍由 #83 追蹤。沒有修改既有 retention eligibility、刪文章 row、quota 預測或外部通知。
- Review 事件 hook 工具不可用，沒有建立替代輪詢排程。

### Review 過程中修掉的問題

- `storage` 已在 queue kinds 註冊，但舊 `worker_runs_kind_check` 仍只接受三種 scheduler，實際 INSERT 會被拒絕；best-effort recorder 吞掉錯誤，讓採樣的成功／失敗從 recent runs 消失。補上同支未合併 migration 的可重跑約束更新，保留原三種 kind、最新 master 的 source_review，並接受 storage，未知 kind 仍拒絕。真 PostgreSQL fixture 使用 service_role 驗證五種工作的 running → failed／succeeded 寫入與讀回；修正前會明確因 storage 的 CHECK violation 失敗。
- 整合已合併 PR #97：保留來源評審與 storage 的 timeout、loop、前端服務與型別，合併衝突已解；將本 PR 未合併的 migration 重命名為 `20261013115249_article_storage_history.sql`（由 CLI 產生），排在來源評審三支 migration 之後，避免後者重新設定 kind whitelist 時移除 storage。完整 migration chain 的 fixture 同時驗證 source_review 與 storage；本 PR 階段順延至四十三。

## 階段四十四：ChatGPT Web 來源評審 OAuth 與管理員授權（PR #101，#100，2026-10-14）

管理 MCP 原本只接受專用 X-API-Key，ChatGPT Web 新增連線介面無法提供自訂 header，選 OAuth／混合／無驗證皆不能直接接入。依使用者指示補窄權限 OAuth，沿用單管理員帳密＋Telegram 驗證，不更換既有服務 hosting 或共用 Supabase Auth 配置。

- OAuth discovery、public client DCR、S256 PKCE 與精確 callback／client／resource 綁定；public origin 只來自新 `SOURCE_REVIEW_OAUTH_BASE_URL`，同步 env 範本／compose api／gen_env。空白停用 OAuth，原專用機器 key 保留，拒絕混合憑證與普通 JWT。
- `/manage/mcp-authorize` 顯式同意／拒絕，登入回跳保留 opaque request；`/manage/mcp-connections` 顯示授權、期限、撤銷及歷史。前端檢查官方 ChatGPT callback、account switch／離頁在途回應、重複提交與清單 race；沒有把 key 或 OAuth token 放進前端設定。
- 五個 MCP 工具維持來源評審權限，`securitySchemes` 宣告來源評審與 offline_access。OAuth 不授權全域設定、人工覆寫或一般管理 REST；人工覆核開關沿用既有政策。
- 一次性 code、15 分鐘 access、30 天 grant、refresh 輪替與重放提交後撤銷；每次檢查目前管理員、Supabase session、帳號停用、resource／到期／撤銷。後台登出同步撤銷該登入 session grants，OTP session 自然到期不阻斷仍有效的 OAuth grant。
- 六張 OAuth 私有表保存憑證 hash／replay fencing 與持久 DCR 簽名金鑰，RLS 零 policy，撤銷所有 Data API roles（含 service_role），沿用 privileged DATABASE_URL。簽名金鑰須保留原值並隨資料庫備份；bearer 憑證仍只存 hash。新增可重跑 timestamp migration；本機 Supabase CLI 不可用，按既有 runner 命名規範建立，不改已合併 migration。
- nginx forwarding discovery，避免回傳 Angular HTML；no-referrer 與 X-Frame-Options DENY 保護同意頁。公開 DCR／authorize／token 有界 body／參數／限流與容量，有界清理保留必要的 replay digest。

### 驗證與界限

- 本機 backend（含 review 修復）1101 passed／183 skipped；OAuth HTTP 與官方 MCP SDK 的 key／OAuth、scope／metadata、錯誤與業務邊界測試通過。真 PostgreSQL 包含 code／refresh 競跑、重放撤銷、登出／同意競跑、角色／RLS、migration 重跑及 HTTP linking→工具→refresh→撤銷，交 CI PostgreSQL 17 驗證。
- 程式 commit `873bd46` 的 GitHub CI 全部成功：backend 1263 passed（含 PostgreSQL 17 的全部 SQL／角色／競跑與 HTTP linking fixture）、frontend 364 tests／build、docs 與兩個 Docker image build。PR workflow 未推送正式 image。
- 前端（含追加 review 修復）37 files／372 tests 通過，production build 通過；initial 511.81 kB／500 kB 保留既有 warning，不放寬預算。文件與 diff 檢查通過。普通沙箱執行緒喚醒限制以 repo 外 bounded selector runner 驗證，不更改產品 async 邏輯、不新增權限要求。
- 獨立 review 發現同意頁原本只接受 source:review，會拒絕正常 offline_access grant；改為 scope allowlist 並補測試。installed SDK 驗證 metadata、DCR、code／refresh request shape 相容。
- 真實 ChatGPT Web、本人帳密／Telegram、正式 Supabase、TLS／nginx／Docker 部署未驗收，交 #83。隔離 HTTP 測試的 browser JWT identity 與 MCP 業務資料使用假資料，不能冒稱已接上正式 Web。ChatGPT 客戶端自己的工具批准策略不由 OAuth 同意取代；MCP 不建立常駐 agent。
- 本批只提供官方 ChatGPT callbacks／public client／DCR，不實作任意 callback、CIMD URL 抓取、client_credentials 或一般用途 OAuth provider；其他 AI roadmap 範圍不變。Review 事件 hook 工具不可用，依使用者更新指示建立 PR #101 每小時檢查，持續至合併或關閉；無新進展時不通知。

### Review 過程中修掉的問題

- 接受 P1：公開 DCR 原先每次新增 client，匿名呼叫可耗盡 100 筆配額並阻斷合法連線至清理。改為 HMAC 簽名的公開 metadata，匿名註冊零 client 記錄，只有管理員同意才保存；待授權請求仍有 10 分鐘期限、容量上限與 IP 限流。
- 接受 P2：grant 清理後連帶移除閒置 client，會令 ChatGPT 快取的 client ID 無法重新授權。已同意 client 改為保留，token／grant 仍按原期限失效；原 client ID 相容。
- 新增 120 次匿名註冊後仍可同意／交換 token、閒置 61 天清理後同 ID 重新授權、簽名篡改與金鑰跨連線持久化、同意重放及最大 metadata 的 PostgreSQL 回歸測試。issued client ID 限 2,048 字元，避免索引大小限制；簽名 metadata 不加密且不包含 bearer 憑證。
- 接受追加 P2：前端比較完整 JWT 導致正常自動刷新被誤判為切換帳號，同意已消耗卻不回跳。改以穩定 user ID／auth session ID 與管理 token 隔離成功回應，舊 JWT 的延遲 401 不能清除新憑證；真帳號／登入／管理 session 切換仍拒收舊結果。
- 接受追加 P2：管理 token 過期／清除後，明確登出沒有撤銷 30 天 OAuth grant。改以已驗證 owner／Supabase session 撤銷該登入全部管理 sessions 與 grants，不依賴可選管理 token；沿用 consent 列鎖，其他登入與 owner 隔離，補空／已清理 token 的登出與同意競跑真 SQL 測試。
- 接受追加 P1：形狀正確的偽造 bearer 可在未認證前大量新建 DB 連線，佔滿共用 threadpool。加入進 DB 前每 IP 每分鐘 60 次驗證與每 process 4 個名額、獨立驗證執行緒池；超額立即 429／Retry-After，不排隊，取消請求仍待實際 worker 結束才釋放名額。補 IP 隔離、偽造 forwarded header、取消／過載及機器 key 不受驗證池阻塞的回歸。

## 階段四十五：清除重複來源並在收錄前以內容判斷鏡像與留言 feed（PR #99，2026-10-15）

正式 Supabase 用到 551 MB，超過 Free plan 的 500 MB，會被切成唯讀。唯讀查詢的結果是：跨 feed 的文章重複全部來自同站別名 feed（Ars Technica、TIME 各收了 `/feed`、`/feed/`、`/rss` 三個），同一 feed 內的重複全部來自留言 feed（truenas 一篇文章最多存成 70 列 `#comment-N`）。這幾個來源都在 2026-07-31～08-04 經由候選收錄進來，早於 10-08 加入的 URL 守門。另外 pub.dev 的套件發版通知占了 13,667 篇（33%）。

### 正式資料清理（直接在 Supabase 執行，不在 diff 內）

- 經使用者確認後，用單一 statement 封存 10 個 feed，並刪除它們的 18,435 篇文章：pub.dev、TIME 的 `/feed`、`/rss`（保留 `/feed/`）、Ars 的 `/feed/`、`/rss`（保留 `/feed`），以及 truenas、cyberinsider、iso20022、x402、gdpr.eu 的留言 feed。revisions 與 discoveries 透過 cascade 一起刪除。這些來源的訂閱、已讀、收藏都是 0。保留 feed 列當墓碑：直接刪除 feed 會讓 `discovery_candidates.feed_id` 變成 NULL，之後可能再被收錄。
- 對 `articles`、`article_revisions`、`article_discoveries` 跑 `VACUUM (FULL, ANALYZE)`。資料庫從 551 MB 降到 195 MB（articles 472 → 137 MB）。實際刪除的資料只有約 60 MB，**其餘約 290 MB 是 UPDATE 造成的 bloat**，所以空間仍會長回去。處理步驟寫進 [RUNBOOK](RUNBOOK.md#資料庫接近-supabase-容量上限)。
- 對應的 `discovery_candidates` 仍是 `imported`，沒有改。

### 入口守門

- 新增 `items_look_like_comments()` 與 `find_mirror_source()`（`services/source_identity.py`），以及 service-only RPC `find_mirror_sources`（migration `20261015040607_source_mirror_gate.sql`）。鏡像判斷看新 feed 項目的 canonical URL 和既有來源文章的**雙向**重疊（各 80%），分類 feed 才不會被當成主 feed 的鏡像；不以 host 合併。設計與套用範圍見 [SOURCE_MODEL.md](SOURCE_MODEL.md#收錄前的來源身分檢查)。
- `/discover/import`、`/me/import/opml`、`/admin/feeds/from-url` 原本完全沒有留言 feed 或別名檢查。現在建立來源前都會檢查：留言 feed 拒絕；鏡像來源在使用者路徑改為訂閱既有來源，在管理 API 回 409。前端沿用回傳 feed 的 id 標記訂閱，不需要修改。
- 候選收錄與管理 JSON 匯入不抓取，因此在排程抓取存入文章前檢查（直到來源存了 5 篇），命中就封存並記錄 `last_failure_reason`。已經有人訂閱的來源不封存。
- 查詢失敗時放行並記 warning，避免 worker 早於 migration 啟動時排程中斷。

### 沒做的事

- 沒有加入以標題判斷留言 feed（例如「Comments Feed」）：`is_comment_feed()` 的既有決策是不靠標題關鍵字；gdpr.eu 那種 0 篇文章的來源不會產生資料。
- 沒有做 `TODO.md` 的「重複來源管理畫面」與後台的批次清除功能；這次清理直接在資料庫執行。
- pub.dev 這類「不是文章」的來源沒有自動判斷規則，仍靠收錄評審。
- 沒有處理 UPDATE 造成的 bloat 本身（例如調整 autovacuum 或減少不必要的文章 UPDATE）；先用容量歷史觀察成長速度。

### 驗證

- 本機 PostgreSQL 16 的完整 backend：1205 passed、0 skipped。新增的真 PostgreSQL fixture 驗證鏡像、fragment 正規化、分類 feed 子集不命中、封存與 private 來源排除，以及 anon／authenticated 無法執行；單元測試涵蓋門檻、fail-open、首次抓取封存、已訂閱不封存，以及三條匯入路徑。PostgreSQL 17 交給 CI。
- 用正式資料唯讀驗證：拿每個啟用中來源最新 50 篇比對其他來源，清理後沒有任何重疊，現有來源不會被誤判。
- 未部署；正式環境套用 migration 後的實際攔截，要等下一次有人匯入別名或留言 feed 才看得到。

### Review 過程中修掉的問題

- **並行競跑**：同一批收錄的別名（正式資料裡 Ars 三個別名在同一秒建立）會在同一輪 `refresh_due()` 並行抓取，兩邊都在對方寫入前完成檢查而一起放行。改為檢查與寫入文章共用一把 process 內的 `asyncio.Lock`；新增的測試在拿掉鎖時會失敗。沒有改成資料庫鎖：文章寫入是多次 PostgREST 呼叫，無法放進同一個交易；跨 process 的情況寫進 SOURCE_MODEL 的限制。
- **門檻太寬**：兩個方向都以新 feed 的樣本數當分母，60% 門檻下，占主 feed 六成以上的分類 feed 會被對應到主 feed；反過來，匯入主 feed 時也可能被對應到既有的分類 feed，使用者會漏掉其他分類的文章。門檻提高到 80%；真鏡像在兩邊都正常抓取時接近 100%。
- **「最新文章」的定義**：原本用 `published_at DESC NULLS LAST`，最近沒有日期的文章會排在有舊日期的文章後面，內容相同的新別名因此被放行。改用專案既有的 `timeline_at` 排序與索引，並補真 PostgreSQL 測試。
- **證據不足就永遠不再檢查**：第一次抓取時項目少於門檻的來源會正常寫入並設定 `last_fetched_at`，之後就不再檢查。改為來源存滿 5 篇之前，每次排程抓取都重新檢查。

### 討論後不修

- **先訂閱就略過檢查**：候選收錄或 JSON 匯入建立的來源，若在第一次排程抓取前就被使用者訂閱，會略過檢查。新來源一建立就排定立即抓取，這段時間最多一個 tick（預設 5 分鐘）。要涵蓋這種情況，得在封存時把訂閱搬到鏡像來源，而這會批次改動使用者資料，代價和它防止的情況不成比例。
- 修正後本機 PostgreSQL 16 完整 backend：1208 passed、0 skipped。

### 第二輪 review

- **解除封存後立刻被重新封存**：被檢查擋下的來源沒有任何文章，原本「存了 5 篇前都再檢查」的條件會讓管理者解除封存後的下一次抓取又把它封存，SOURCE_MODEL 寫的復原流程實際不能用。改為新增 `feeds.admitted_at`：存滿 5 篇時寫入；管理者解除 `Excluded before admission` 這類封存時也寫入，視為人工覆核。migration 把已抓取過的既有來源回填為已收錄；worker 先於 migration 啟動時沿用原本行為，不寫不存在的欄位。
- **同一份 OPML 裡的別名**：兩個新網址都只建立 metadata、還沒有文章，目錄比對看不出相同，兩個都會被建立並訂閱，之後又因為有訂閱而略過排程檢查。匯入過程改為保留已處理 outline 的項目並互相比對，只訂閱第一個。
- **排程檢查沒有套用 URL 規則**：管理 JSON 匯入只建 metadata，完全依賴排程檢查；項目連結不是 `#comment-N` 的明確留言端點（`/comments/feed`、`?withcomments=1`）原本會被收錄。排程檢查改為先套 `is_comment_feed()`。
- **不修：既有來源的寫入也納入鎖**：新別名與既有來源同一輪到期時，新別名可能看不到既有來源本輪才抓到的項目。但鎖只保證互斥、不保證先後，新別名仍可能先拿到鎖，所以納入鎖解決不了這個問題，反而會讓整個 worker 的文章寫入全部序列化。這個落差與既有來源抓取間隔造成的落差相同，由 80% 門檻吸收。
- 修正後本機 PostgreSQL 16 完整 backend：1215 passed、0 skipped。

### 第三輪 review

- **小視窗 feed 會被提早標成已收錄**：檢查看的是這次抓到的項目，`admitted_at` 卻依累積存了幾篇來寫入。永遠只顯示最新 3 篇的別名，每次都因樣本不足無法判斷，累積到 5 篇後卻被標成已收錄，之後再也不檢查。改為只有某次抓取本身有 5 個以上項目（檢查真的判斷過）才寫入；更新測試，修正前會失敗。
- **不修：兩位使用者同時匯入同一站的不同別名**：需要兩個請求落在同一次外部抓取的幾秒內，屬於 AGENTS.md「Code Review 原則」列出的極端 timing；要涵蓋得把抓取後的檢查、建立、寫入、訂閱全部序列化。發生時只多一個重複來源，可用 RUNBOOK 清理。

### 協作規範

- PR #101 在 `AGENTS.md`「分支與 PR」加入的每小時 PR 檢查，是使用者給 Codex 的指示（Codex 沒有事件 hook）。依使用者要求標註為「僅 Codex 適用」；Claude Code 仍以事件 hook 訂閱為準。

### 與 master 整合

- 合併 PR #101 後，它的 `20261014010000_source_review_oauth.sql` 排在本 PR 原本的 migration 之後。比照階段四十三的作法，把本 PR 尚未合併的 migration 改名為 `20261015040607_source_mirror_gate.sql`，讓它排在所有已合併的 migration 之後，結尾的 schema reload 仍是最後一支。兩支 migration 動的是不同的表，沒有相依關係。PR #101 的條目佔用了階段四十四，本條目順延為階段四十五。

## 階段四十六：候選評審改為批次讀取，避免後台驗證連線超額（PR #102，2026-10-15）

候選頁原本在載入清單後，為每筆候選立即發出一次評審讀取；預設 20 筆就會同時進行 20 次管理驗證，各自建立 PostgreSQL 連線。正式 Supavisor 日誌在 2026-10-15 09:34:03 與 09:34:39 UTC 各記錄六次 `EMAXCONNSESSION`，session pool 上限為 15。每個失敗請求各自提示，而通知最多顯示三則，因此進頁時反覆看到三則「後台驗證服務暫時無法使用」。離線以原始前端類別重現了 20 個並行評審讀取與三則可見通知。

- 新增管理批次摘要 API，每次接受 1–50 個候選 UUID，以 PostgREST 關聯查詢各取最新一筆；沿用既有管理認證與摘要欄位過濾，不取得全域前 100 筆後再篩選，也不替每筆候選另查人工覆寫狀態。
- 前端改為清單一次、當頁評審一次；預設單頁從 21 個 HTTP 請求降為兩個。重載取消舊批次，並保留人工操作與舊回應的版本圍欄；批次失敗明確標示相關列為讀取失敗。
- 相同內容與等級的通知在顯示期間去重，螢幕閱讀器也只宣告一次；不延長通知停留時間，關閉或到期後可以再次提示。
- 不調高正式連線池、不修改全域 `DATABASE_URL`、不快取或略過管理認證；不新增 migration 或環境變數。全域 URL 仍供 migration 的跨交易 session advisory lock 使用。

### 驗證與部署界限

- 後端全套 1134 passed、186 skipped：本機未設定 `DRIFTREAD_TEST_DATABASE_URL`，真 PostgreSQL 測試交 CI。沙箱跨執行緒喚醒問題以 repo 外 selector bounded polling runner 完成測試，未改產品程式。批次 API 測試涵蓋管理認證只執行一次、1–50 個 UUID、真正 PostgREST client 產生的單次嵌入請求與摘要敏感欄位過濾；MockTransport 只驗證請求／回應契約，不冒稱已驗證真 PostgREST 執行。
- 前端 38 個測試檔、384 tests 通過，production build 通過；initial bundle 511.81 kB／500 kB 保留既有 warning。回歸測試涵蓋 20／50 筆僅一次批次、空頁、缺評審、失敗後恢復、換頁／操作取消舊回應，以及通知去重與關閉／到期後重新提示。獨立 review、文件檢查與 `git diff --check` 通過。
- 正式 Supabase 唯讀查詢確認關聯與 service_role 讀取權限齊全，並以等價 SQL 取得 20 個候選各自最新的評審。尚未部署或走查真實登入、PostgREST HTTP 與瀏覽器；部署時先升級 API，再升級 frontend。

## 階段四十七：OAuth 授權接受附加參數，修復 ChatGPT 連線中斷（PR #103，2026-10-15）

使用者已能完成 ChatGPT OAuth discovery，但進入 Driftread 授權時收到 `invalid_request`／`Unsupported request parameters`。授權端點的固定白名單會在驗證前拒絕任何額外參數；以帶附加提示的標準授權請求可重現，違反 RFC 6749 §3.1 對不識別參數應忽略的規定。使用者實際請求的附加參數名稱尚未取得，不能宣稱已重播正式瀏覽器請求。

- 授權端點忽略不識別的參數，仍精確驗證 client、官方 callback、resource、scope 與 S256 PKCE；提示不授權、不作為登入憑證、不反射至 callback、不額外抓取 URL。其他端點的輸入契約不變。
- 在解析前限制原始 query 為 8,192 bytes，保留最多 20 欄位及任何重複參數拒絕；不藉相容性修復開放無界輸入。
- 回歸測試涵蓋附加提示下錯誤的已知參數仍遭拒絕、重複附加鍵／過長 query／超量欄位；真 PostgreSQL 同意與 token 交換、HTTP linking→MCP→refresh→撤銷增加附加參數，驗證 resource／scope 與 callback 不被改寫。
- 不新增環境變數、migration 或 Supabase 設定；不修改正式部署。正式 ChatGPT Web 再次授權驗收仍由 #83 追蹤。

### 驗證與部署界限

- 本機 backend 全套 1133 passed／187 skipped；未設定本機 PostgreSQL，真 SQL 的附加參數與完整 HTTP linking 回歸交 CI PostgreSQL 17 驗證。修復前以同樣的標準授權欄位加一個 `audience` 提示，可重現相同錯誤。
- OAuth 目標測試 53 passed／36 skipped，獨立 review、文件檢查與 `git diff --check` 通過。沿用 repo 外 bounded selector runner 處理沙箱執行緒喚醒限制，不修改產品 async 行為。
- 未修改 frontend，不需要新增部署設定；正式環境需更新 API image 後，從 ChatGPT 重新開始授權。尚未代替使用者驗證正式瀏覽器／Telegram 流程。
- Review 事件 hook 工具不可用，依使用者與 AGENTS.md 的指示建立 PR #103 每小時檢查，直到合併或關閉；無新進展時不通知。

## 階段四十八：批次來源評審、待複審與可調連線有效期限（PR #104，2026-10-16）

首次 ChatGPT MCP 評審可用，但「查看任務」缺少唯讀入口、領取與提交只能逐筆；候選頁也無法集中處理等待人工覆核的結果。新增完整批次流程與待複審視圖，並依使用者補充在來源發現時提前排除留言 feed，減少無效抓取與評審成本。

- 管理 MCP 從五個擴為九個工具：唯讀候選／最新結果清單、批次申請、批次領取與批次提交。清單最多 50 筆，批次申請／提交 1–50 筆，領取預設 3、最多 5 筆；各筆保留獨立租約、快照與原有冪等政策。
- 新管理批次 REST 每批驗證一次；回報每筆成功或安全錯誤，部分失敗不回滾已成功項目。前端提供當頁全選、AI 申請／明確重試、人工批次覆核，保留失敗項目選取並阻擋舊回應覆蓋。既有人工作業核准／保留／拒絕限制同時兩個請求，避免再次耗盡管理驗證連線。
- 「待複審」依各候選最新 `awaiting_human` 評審在 SQL 端先過濾，再計數與分頁。候選仍用既有 status，不搬動歷史資料；覆核在候選鎖內驗證最新任務、結果、版本及狀態，防止過時選取收錄舊結果。
- alternate、直接 URL 與 redirect 發現路徑排除 `comments/feed/` 等明確留言端點；不占候選數，也不把政策排除當暫時錯誤重試。保留既有候選寫入／評審申請防線，不更動已收錄來源的泛用抓取政策。
- 獨立 subagent 實測正式政策與錯誤，未領取或修改正式任務。依其發現補上穩定 MCP 業務錯誤碼、工具操作規則、移除領取租約後額外候選 GET，並讓 ready 清單包含尚可重領的過期租約且排除舊政策／版本／耗盡任務。
- MCP 連線頁新增逐條編輯到期時間與永久有效。新 grant 仍預設 30 天；只有明確 null 才永久，access 仍最多 15 分鐘。修改時同步未使用 refresh 的期限，避免延長 grant 後連線仍被舊 token 期限中斷。永久授權仍可撤銷，並保留 owner、原 Supabase session、登出與 replay 檢查；過期／撤銷不復活。新增 `20261016050000_review_oauth_expiry.sql`，調整 grant／refresh nullable，保留 access 必須有期限的約束與既有私有表權限。
- Review 發現批次重試只傳候選 ID，可能取消 worker 已建立的新任務。新增 `20261016050100_review_retry_fencing.sql`，單筆與批次明確重試依選定 review ID，在政策→候選→任務鎖內驗證最新終態，衝突回 409，不取消新租約或多建付費重試 key。
- 新 migration `20261016033310_review_candidate_listing.sql` 加入索引與 service_role-only RPC／較嚴格覆核檢查；不新增環境變數、不變更權限範圍、不強制 MCP 付費重試。永久授權的回滾需先處理 null 歷史或停用 OAuth，詳見 RUNBOOK。既有有效分類／標籤詞彙查詢留為 P3 後續改善，未知建議仍依原政策捨棄。

### 驗證與部署界限

- 本機 PostgreSQL 17 跑完整 backend：1413 passed、0 skipped；frontend 38 files／439 tests 通過，production build 通過（既有 initial bundle warning：511.82 kB／500 kB）。文件檢查與 git diff --check 通過。測試需開啟本機 socket 執行權限；未修改產品 async 行為。
- 正式 MCP 舊版唯讀測試成功；新工具以官方 SDK、本機隔離 PostgreSQL 17 與單元測試驗證。真實 ChatGPT／瀏覽器、正式 Supabase／PostgREST、Telegram 與正式部署尚未驗收。
- 先更新 API 套用 migration，healthy 後更新 frontend／worker，再刷新 ChatGPT 工具列表；不直接部署或合併 master。
- GitHub review 事件 hook 工具不可用；依 AGENTS.md 既有 Codex 規範建立 PR #104 每小時追蹤，合併或關閉後停止，無新進展不通知。

## 階段四十九：來源管道診斷、AI 人工決策與近期收錄（PR #107、#105，2026-10-16）

#106 的零文章、stale 與 provider 設定失敗屬於不同問題。本次先用正式唯讀 SQL 核對：214 個來源的文章快取與實際關聯數全部一致，零文章已從較早快照的 100 個降至 40 個，其中 36 個封存、3 個啟用且歷史原因不明、1 個啟用且抓取失敗但錯誤文字空白；不能把封存與准入排除當成新抓取故障。時間點、至少十個來源證據及可重跑的唯讀 SQL 見 [調查紀錄](ISSUE_106.md)。

- 一般申請原本會沿用 stale／failed 任務，造成 MCP「申請成功」但未重新入列。現在在既有政策→候選→任務鎖內重建 stale／舊政策未完成任務，並允許舊 Jev 缺金鑰失敗轉交目前的 external_agent；以 `request_action` 區分新建、重排與沿用。保留舊任務、人工決定、租約隔離及 receipt，不建立普通恢復的 paid retry key；其他失敗與付費結果未知不自動重買。管理頁提供安全重新申請，`review_policy.queue` 以各 pending 候選最新任務提供積壓／缺金鑰訊號，沒有新增通知外送。
- `last_fetch_result` 記錄嘗試中、逾時、HTTP／解析錯誤、空 feed、缺網址、准入排除、寫入失敗與文章變化，含解析／批內重複／新增／總數。原始外連與 DB 例外不進新診斷；後台區分歷史原因未知及等待抓取，顯示下次時間。保存／計數失敗會退避，不接受未知精確計數為 0、不保存未完成抓取的新 validator。零文章排程與管理單筆更新重新下載 body；管理更新成功時重算文章快取，未對正式資料執行修復。
- 完整符合 WordPress 預設起始文章的樣本不滿足有效內容門檻，SQL 提交時再次確認實際證據，沒有提示的舊快照也適用；只剩示範內容時暫緩，不封鎖 host，保留人工核准。同標題真實文章與僅有摘要來源不一概當成垃圾。
- 新 migration `20261016122206_source_diagnostics_recovery.sql` 可重跑；新增函式為 INVOKER 且僅 service_role 可執行。先停舊 worker，由 API 套 migration、healthy 後更新 worker／frontend，再刷新 MCP 說明；不新增環境變數或 Dashboard 設定。

### 驗證與尚待驗收

- 本機 PostgreSQL 17 完整後端 1433 passed、0 skipped；前端 38 files／441 tests 通過，production build 通過（既有 initial bundle warning：511.82 kB／500 kB），文件一致性與 `git diff --check` 通過。新增 SQL 測試包含 migration 重跑、角色權限、並行重排、政策升版、人工優先、跨引擎恢復、預設內容與候選→評審→准入→刷新→真實文章入庫→公開詳情的整合流程；第三方 HTTP 回應使用替身，資料庫操作經測試轉接器執行真實 SQL。
- 正式 Supabase 僅執行唯讀查核，未更新 schema／來源／評審／receipt，也未觸發 Jev。正式網站網域未列入環境網路政策，正式 PostgREST／瀏覽器、三個歷史原因不明來源的重新抓取、Docker 部署及 ChatGPT 新版工具刷新均未驗證。#106 保持開啟追蹤；不批次刪除或合併歷史別名、不還原較早 100 個來源的歷史原因。
- GitHub review 事件 hook 工具不可用；建立 PR 後檢查現有 review，並依既有 Codex 專案規範設定每小時追蹤，合併或關閉後停止，無新進展不通知。

### PR #105：AI 人工決策與近期收錄

舊頁面把 AI 已完成評審的候選同時放上「核准／拒絕」與「覆核通過／不通過」，混淆是否認同 AI 與最後收錄來源兩件事。評審結果也混在來源小字中，不易看出 MCP 已經做了什麼。改以 AI 建議為卡片主體，再由人工同意或拒絕該判定，清楚顯示即將發生的處置。

- MCP／Jev、AI 收錄／不收錄／暫緩建議、理由、評分與時間分層呈現，理由完整保留、已知代碼中文化、未知代碼保留原文；以文字加色條辨識，不只靠顏色。設定區收合，僅供無 AI 決策／已保留來源的手動操作。
- 有效 AI 結果只顯示「同意決策／拒絕決策」。AI 建議不收錄時，同意會拒收、拒絕會改為收錄，寫入前確認實際後果。AI abstain 的不同意需明選人工收錄或不收錄，不能把拒絕 AI 一律當拒收來源。批次逐筆依各自 AI 結果計算，混合建議不硬套同一個 final decision。
- 新增管理單筆／批次 judgment API 與 `source_reviews.human_review`；AI `result` 不變，另存人工同意／不同意、原 AI 判定、最終處置與時間。新 SQL 在候選／評審鎖內驗證最新任務、候選版本、有效結果與人工覆寫；原 resolve 保留相容並推導同一人工紀錄，MCP 不取得人工決策權限。
- 待複審視圖涵蓋最新且版本一致、尚無人工決策的 AI 拒收與暫緩；不把 result=null 的服務錯誤混為 AI 判定。AI 建議收錄但被政策暫緩時，UI／SQL 均不允許直接同意收錄。失效或在途結果禁止重複手動繞過，失敗／暫緩且無 AI 決策保留人工備援；已保留節點仍可透過獨立「調整人工決定」改為收錄。
- 新 migration `20261016090000_review_human_judgment.sql` 僅擴充既有表與 service_role-only RPC，不修改已合併 migration，不新增環境變數，不回填歷史人工意圖、不重新評審或改動正式候選。
- 候選頁新增「近期收錄」獨立區塊與頁首跳轉，顯示最新 10 個目錄來源、時間、AI 自動／人工同意或推翻 AI／人工直接／排程收錄方式與引擎；可收合、單獨重載，成功收錄後只刷新一次。錯誤保留上次清單，不影響候選操作。
- 新 migration `20261016140000_recent_admissions.sql` 在候選真正新增 feed 的同一交易保存 service-only 首次收錄證據；重新發現／連結既有來源不覆寫，評審清理不丟失方式。管理唯讀清單最多 50 筆，以 `feeds.created_at` 表示進入目錄時間，不混用來源抓取檢查的 `feeds.admitted_at`。歷史及 JSON／URL／OPML 等其他匯入未記錄方式，標示「歷史／其他管道（未記錄）」，不以目前政策推測。

### 驗證與部署界限

- 整合主分支來源診斷後，本機 PostgreSQL 17 完整 backend：1519 passed、0 skipped；frontend 39 files／480 tests 通過，production build 通過（既有 initial bundle warning：511.85 kB／500 kB，元件樣式預算通過）。文件檢查與 git diff --check 通過。
- 實際 Chromium／Playwright 以本機假資料驗證桌機 1440px、手機 390px 與深／淺主題，無水平溢位或頁面錯誤；驗證拒絕 AI 拒收會提議收錄、取消不送寫入、abstain 明選與混合批次不帶硬編碼最終處置；近期收錄六種標記、頁內跳轉、收合不重查、讀取失敗保留舊清單與單獨重新整理均通過。模擬 409 走錯誤恢復，未對正式環境寫入，不能當作正式登入／API 已部署驗收。
- 獨立 subagent 檢查決策語義、批次、鎖、權限與回歸測試，未發現新增阻擋問題。部署先更新 API 套用 migration，再更新 frontend；來源評審 MCP 九個工具與權限範圍保持不變。
- GitHub review事件hook工具不可用；依AGENTS.md既有規範建立PR #105每小時追蹤，合併或關閉後停止，無新進展不通知。

## 階段五十：小批次 MCP 驗收與文章計數交易修復（PR #108，2026-10-17）

使用者要求對 #106 實際處理少量來源後確認。本次正式 MCP 僅提交三筆（收錄／拒收留言／暫緩各一），新收錄來源由 worker 成功入庫 10 篇且計數一致；兩筆舊 Jev 缺金鑰失敗普通申請成功轉 external_agent 並進入 ready，積壓 186→184，未建立 paid retry key。具體來源、時間點與界限見 [調查紀錄](ISSUE_106.md)。

- 正式查核發現 Notebookcheck News、NBC Sports 各少算一篇，兩者皆為 ingest_failed。只重算這兩筆衍生計數，不清除失敗、不改文章或訂閱；22:01（UTC+8）全目錄 442 個來源的快取與實際合計皆為 40,510，逐來源落差 0。
- 本機以舊 SQL 重現成功入庫後快取 0／實際 1。計數原本在 Python 完成整輪最後才寫回；分批提交後的失敗留下已入庫文章與舊計數。新 migration `20261017135504_atomic_feed_article_counts.sql` 在每批入庫交易內，以來源列鎖重算計數，保留原版本／provenance 原子性；Python 不再回寫先前讀取的 COUNT。鎖只涵蓋有限 SQL 批次，不跨外連、抽取或語言判定。
- 新 service_role-only／INVOKER 重算 RPC 供刷新（含 304）與 discover/import 修復歷史落差；未知計數禁止當 0。上輪入庫失敗時，已有文章也無條件下載，以免 validator 掩蓋未完成入庫。診斷與安全日誌記錄固定失敗階段，不保存原始例外。唯讀 audit 腳本另列所有非零／零計數落差及零文章來源診斷。
- 本機 PostgreSQL 18.4 完整 backend：1531 passed、0 skipped；新增真 SQL 回歸覆蓋部分批次失敗、metadata 失敗後恢復、鎖等待、重算、重複入庫不膨脹、rollback、權限與 migration 重跑。原版／修正版對照分別為 0／1 與 1／1。未修改 frontend；文件檢查與 git diff --check 通過。
- 未部署新 migration／API／worker，不直接合併 master。先停舊 worker，由 API 套 migration 並 healthy 後啟動同版 worker。舊正式 ingest_failed 無階段，尚無證據能定位每次底層例外；不把本機注入例外當作正式根因。其餘 184 筆缺金鑰任務、歷史留言／別名、零文章逐筆分類、正式網站與 API／瀏覽器驗收仍由 #106 追蹤。

- GitHub review 事件 hook 工具不可用；依 AGENTS.md 的既有 Codex 規範設定 PR #108 每小時追蹤，合併或關閉後停止，無新進展不通知。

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
