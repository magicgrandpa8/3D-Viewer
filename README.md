# STEP Studio

可安裝的 3D 檢視器，支援在手機、平板和桌面瀏覽器開啟本機模型。

| 用途 | 支援格式 |
| --- | --- |
| 工程 CAD | STEP / STP、IGES / IGS、Open CASCADE BREP |
| 網頁與 AR | GLB、glTF 2.0、USDZ |
| 建模與交換 | OBJ、FBX、Collada（DAE） |
| 3D 列印與掃描 | STL、3MF、PLY（網格和點雲） |

從檔案選擇器選取模型，或在桌面拖放到檢視區。模型若有外部相依檔案，請一併選取，例如 glTF 的 `.bin` 和貼圖，或 OBJ 的 `.mtl` 和貼圖。支援 glTF 的 Draco 和 Meshopt 幾何壓縮。各格式的專用材質、動畫及擴充功能會依解析器而異，檢視器顯示模型的靜態畫面。

手機上以單指拖曳旋轉、雙指捏合縮放、雙指拖曳平移。工具列提供標準視角、符合視窗及邊線。模型結構面板可以顯示或隱藏個別物件。

瀏覽器需支援 WebGL 2。模型在裝置上處理，首次線上載入並完成資源快取後可離線開啟本機模型。Android 可從支援 PWA 的瀏覽器安裝，iPhone 可在 Safari 的分享選單選擇「加入主畫面」。大型組件和高密度掃描檔的載入能力取決於裝置可用記憶體。

## 本機開發

使用 Node.js 22.12 以上版本。

```sh
npm ci
npm run dev
```

使用 `npm run build` 產生可部署的 `dist/`，並用 `npm run preview` 驗證正式版本與離線功能。遠端部署需使用 HTTPS。

## GitHub Pages

在 Settings → Pages 將來源選擇為 GitHub Actions。推送到 `main` 或手動執行 Deploy STEP Studio 工作流程即可部署。
