# 家庭記帳 202612080007（雲端整合候選版）

1. 建立獨立 Firebase 專案（不要使用旅遊網站的專案），新增 Web App，已將其公開 Web SDK config 填入 firebase-config.js。不要上傳服務帳戶金鑰。
2. Authentication → Sign-in method → Google → Enable；Authorized domains 加入 kevinchuang0301-dot.github.io。
3. Firestore Database 建立 production mode 資料庫，選定區域。Rules 貼上 firestore.rules 並發布。
4. 建立 personal-finance GitHub Repository，將 index.html、app.js、cloud.js、firebase-config.js、manifest.json、sw.js、三個 icon PNG 上傳至 main 根目錄。Pages 設定 Deploy from a branch / main / root。
5. 使用 Google 登入驗證兩個裝置、同步、不同帳號隔離、離線寫入失敗備份及重新載入。資料初始為空；不自動匯入試用或試算表資料。

雲端初版採每位使用者一份有 revision 的 Firestore 文件，使用交易寫入避免覆蓋。另一裝置更新時要求重新讀取。無離線寫入、無共享帳本；每份文件受 Firestore 1 MiB 上限限制，正式匯入前需驗證容量，必要時拆成集合。登出前須完成同步，失敗時請下載備份。未做線上整合測試。


## 台新簡訊自動匯入
先在同一個 Firebase 專案發布更新後的 `firestore.rules`，再開啟「設定 → 台新簡訊自動匯入」。
此功能不會替使用者安裝 iOS 個人自動化，也不會補匯入舊訊息。設定步驟和可複製的範本在帳本內，不需要網銀密碼或 Google 權杖。
iPhone 僅從指定寄件人收到、符合格式的新台幣刷卡成功通知抽取金額與交易日期時間；不傳送簡訊原文。
接收憑證只可建立待確認草稿，不能讀取帳本、修改草稿或直接新增正式紀錄。確認時使用交易以防重複；停用僅撤銷接收，不刪除待備註。
