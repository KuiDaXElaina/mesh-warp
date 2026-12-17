import { createIdentityWarpGrid, setWarpGridPoint, sampleWarpGrid } from 'mesh-warp';

// 將中心控制點往右推 10% 圖寬、往上推 5% 圖高。
const grid = setWarpGridPoint(createIdentityWarpGrid(), 12, 0.1, -0.05);
const width = 800;
const height = 600;
for (const [u, v] of [[0, 0], [0.375, 0.5], [0.5, 0.5], [1, 1]]) {
  const [du, dv] = sampleWarpGrid(grid, u, v);
  console.log(`原座標 (${u * width}, ${v * height}) → 變形後 (${(u + du) * width}, ${(v + dv) * height})`);
}
