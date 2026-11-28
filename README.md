# STEP Studio

可安裝的 3D 檢視器，支援在手機、平板和桌面瀏覽器開啟本機模型。

| 用途 | 支援格式 |
| --- | --- |
| 工程 CAD | STEP / STP、IGES / IGS、Open CASCADE BREP |
| 網頁與 AR | GLB、glTF 2.0、USDZ |
| 建模與交換 | OBJ、FBX、Collada（DAE） |
| 3D 列印與掃描 | STL、3MF、PLY（網格和點雲） |

從檔案選擇器選取模型，或在桌面拖放到檢視區。模型若有外部相依檔案，請一併選取，例如 glTF 的 `.bin` 和貼圖，或 OBJ 的 `.mtl` 和貼圖。支援 glTF 的 Draco 和 Meshopt 幾何壓縮。各格式的專用材質、動畫及擴充功能會依解析器而異，檢視器顯示模型的靜態畫面。

手機上以單指拖曳旋轉、雙指捏合縮放、雙指拖曳平移。「檢視」集中標準視角和符合視窗，「顯示設定」提供邊線和重設圖檔。模型結構面板可以顯示或隱藏個別物件。雙擊或快點兩下模型可選取物件，並切換透視、隱藏，或開啟抓取移動後直接拖曳。爆炸圖提供 0%、20%、40%、60%、80%、100% 六段，可選向外、沿當前畫面上下或左右分離，適用於含多個物件的模型。背景可切換為糖果、深色、淺色和白色。

「重設圖檔」會還原模型的移動、透視、隱藏、爆炸和視角，或還原 2D 圖層可見性與縮放。視角和爆炸圖可各自收合，也可在「顯示設定」隱藏整個群組。圖形結構或圖層面板可獨立收合。

點「量測」後在 2D 圖面或 3D 模型表面選兩點，即可讀取兩點直線距離。DXF／DWG 讀取圖檔宣告的單位，STEP／IGES 與 glTF 模型以 mm 顯示，其餘格式使用原始模型單位。量測結果取決於點選位置，適合快速查看尺寸。

按右上角「更新」可檢查新版。新版套用後頁面會重新載入，可再次開啟原本的模型。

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

## 2D 圖面

可用同一個檔案選擇器開啟文字版 DXF 和 DWG。DWG 在裝置上以 WebAssembly 轉換成 DXF，2D 檢視器顯示模型空間。可拖曳平移、捏合或用滾輪縮放，以及開關個別圖層。支援常見線條、曲線、圖塊和部分標註。紙空間配置、外部參照、二進位 DXF 和部分特殊字型不在目前支援範圍。

DWG 轉換 worker 使用 GPL-3.0 的 [LibreDWG Web v0.9.4](https://github.com/mlightcad/libredwg-web/tree/v0.9.4)，建置方式與對應原始碼見上游版本及本 repo 的 `src/dwg.worker.js`。2D 檢視器使用 MPL-2.0 的 [dxf-viewer 1.0.51](https://www.npmjs.com/package/dxf-viewer/v/1.0.51)。授權條款和 DejaVu Sans 字型授權置於 `public/licenses/`。
