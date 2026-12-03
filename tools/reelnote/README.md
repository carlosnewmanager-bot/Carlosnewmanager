# 卡洛斯｜短影音研究室

本目錄是主品牌官網之外的獨立 Sites Worker 專案，沿用「自媒體下載AI自動化」工作台的公開 IG 媒體擷取與瀏覽器轉錄方式。官網是 GitHub Pages 靜態 HTML/CSS/JS；Notion 整合需要伺服器，所以研究室獨立部署於私人 Sites。

使用目前的 ChatGPT 帳號登入；Notion 固定為卡洛斯的連線與營運首頁下經確認建立的「卡洛斯｜短影音研究庫」。帳號、目的地和 connector action 在伺服器指定，不接受瀏覽器改寫。沒有使用 OpenAI API，也不會把 ChatGPT 訂閱當成 API 額度。

## 使用

1. 貼上 Reel 連結，填研究標題，送出「產生雙語逐字稿並同步 Notion」。
2. 公開影音可讀時自動取得；IG 未提供時，附上同一支影片的 MP4 / M4A 後重試。
3. Whisper / Marian / OpenCC 在瀏覽器產生繁中與英文逐字稿，第一次需下載約 200 MB 模型。支援四分鐘以內影音；請保持頁面開啟。這不是背景雲端轉錄。
4. 同步後從其他裝置登入，按「重新整理」，讀取 Notion 中同一份結果。原片不存入 Notion；未成功同步的逐字稿只留在當前頁面記憶體，關閉會遺失。
5. 「複製 ChatGPT 研究指令」可將文字貼到自己的 ChatGPT 延伸研究；不會自動呼叫 ChatGPT。

## 開發與部署

Node 22+，不需要安裝依賴。`npm run build` 產生 `dist/server/index.js`；`npm test` 驗證帳號目的地、同步重複提交、跨裝置讀取合約與錯誤處理。測試中的 Notion 是 fixture，不能證明正式站授權或實際寫入。`npm run dev` 僅提供無 Notion 權限的畫面預覽。

`.openai/hosting.json` 保存本研究室 Sites ID 與 Notion connector 宣告。發布前必須確認 eligibility、將相同 source commit 推送 Sites source repository，封裝 manifest 與 Worker 後使用 Sites 私人發布工具。GitHub Pages 不能執行這個 Worker。

同一個執行個體內阻擋同片同時送出，並於每次寫入前查 Notion 查重；Notion 不提供唯一鍵交易，因此不同執行個體同時首次寫入仍可能產生重複紀錄。寫入回應不確定時先重新整理，不自動重送。

實機 iPhone Safari 的模型記憶體、IG 公開影音可用性、正式站 Notion 授權與第一支真實影片仍須各自驗收。模型翻譯可能不精準，引用前請核對原片。
