# STEP Studio

可安裝的 STEP 3D 檢視器。支援拖放或選取 `.step`／`.stp` 檔案、旋轉、縮放、平移、標準視角、邊線和零件顯示切換。

STEP 檔案使用 Open CASCADE WebAssembly 在裝置上解析，並以 Three.js 顯示。完成首次線上載入與資源快取後，可離線開啟本機模型。瀏覽器需支援 WebGL 2。可透過支援 PWA 的瀏覽器安裝，iOS Safari 可從分享選單加入主畫面。

## 本機開發

使用 Node.js 22.12 以上版本。

```sh
npm ci
npm run dev
```

使用 `npm run build` 產生可部署的 `dist/`，並用 `npm run preview` 驗證正式版本與離線功能。遠端部署需使用 HTTPS。

## GitHub Pages

在 Settings → Pages 將來源選擇為 GitHub Actions。推送到 `main` 或手動執行 Deploy STEP Studio 工作流程即可部署。
