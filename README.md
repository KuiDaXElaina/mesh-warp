# mesh-warp

以 TypeScript 計算二維網格的局部變形。移動少數控制點，就能用 Catmull-Rom 雙三次插值取得任意位置的平滑位移。適合編輯器、插畫變形與 2D 動畫的頂點計算。

套件提供 ESM 與型別宣告，無執行期相依套件。它只計算座標，不讀寫圖片，也不需要 DOM、Canvas 或 WebGL。

## 從原始碼開始

使用 Node.js 22 與 npm，在專案根目錄執行以下指令。

```sh
npm ci
npm test
npm run example
npm pack
```

在另一個專案中執行 `npm install <本機套件檔路徑>`，指定上一步產生的 `.tgz` 檔案。

## 將圖片中心往右上方移動

```js
import { createIdentityWarpGrid, setWarpGridPoint, sampleWarpGrid } from 'mesh-warp';

const original = createIdentityWarpGrid(4, 4);
const center = 2 * (original.cols + 1) + 2;
const edited = setWarpGridPoint(original, center, 0.1, -0.05);
const [du, dv] = sampleWarpGrid(edited, 0.5, 0.5);
console.log([(0.5 + du) * 800, (0.5 + dv) * 600]); // [480, 270]
```

在 800 × 600 的圖片上，中心從 (400, 300) 移到 (480, 270)。此處假設原點在左上角，向下為正。取樣回傳的是位移量，計算新座標時要加回原本的比例座標。

## 資料格式與 API

`MeshWarpGrid` 的 `cols`、`rows` 表示格數。控制點由左至右、由上至下排列，索引從零開始。每個點儲存一組相對寬高的位移 `[du, dv]`。編輯函式回傳新網格，請保留回傳值。

| 函式 | 行為 |
| --- | --- |
| `createIdentityWarpGrid(cols = 4, rows = 4)` | 建立零位移網格。格數四捨五入後限制在 2 至 12，預設有 25 個控制點。 |
| `hasNonZeroWarp(grid)` | 任一位移分量絕對值大於 0.00001 時回傳 true。相容既有介面，缺少網格時也回傳 false，若需區分未載入狀態，請先檢查輸入。 |
| `sampleWarpGrid(grid, u, v)` | 將輸入限制在 0 至 1，邊界外沿用最近控制點。插值可能超出鄰近控制點的位移範圍。 |
| `setWarpGridPoint(grid, index, du, dv, symmetry = false)` | 設定位移。對稱模式同步更新左右兩點，中心線的水平位移鎖為零。 |
| `applyBrushToWarpGrid(grid, u, v, du, dv, radius, symmetry = false)` | 依控制點變形後的位置計算平滑衰減，比例半徑最小為 0.04。鏡像筆刷重疊時兩者的作用會相加。 |
| `resampleWarpGrid(grid, cols, rows)` | 在新控制點位置取樣，格數限制同建立網格。改變密度可能改變曲線，尤其降採樣時會失去細節。 |

請傳入有限數值、有效索引和完整網格。單點與筆刷編輯會將修改後的位移分量限制在 ±0.5，並取到小數點後五位。重新取樣也會取到小數點後五位。大幅拉動可能造成網格摺疊，渲染端應自行處理。

## 貢獻與授權

修改演算法時請附最小輸入、預期座標及誤差容許值，並執行 `npm test`。採用 MIT 授權，詳見 LICENSE。
