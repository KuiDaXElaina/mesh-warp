import test from 'node:test';
import assert from 'node:assert/strict';


import {
  createIdentityWarpGrid,
  hasNonZeroWarp,
  sampleWarpGrid,
  resampleWarpGrid,
  setWarpGridPoint,
  applyBrushToWarpGrid,
} from 'mesh-warp';

test('初始網格為零位移且精確插值回傳 [0, 0]', () => {
  const g = createIdentityWarpGrid(4, 4);
  assert.equal(g.offsets.length, 25);
  assert.equal(hasNonZeroWarp(g), false);
  const [du, dv] = sampleWarpGrid(g, 0.37, 0.62);
  assert.equal(du, 0);
  assert.equal(dv, 0);
});

test('雙三次 Catmull-Rom 內插精確通過控制點並平滑過渡', () => {
  const g = createIdentityWarpGrid(4, 4);
  // 中心點 (c=2, r=2) -> idx = 2*5 + 2 = 12
  g.offsets[12] = [0.1, -0.08];
  assert.equal(hasNonZeroWarp(g), true);

  const [exactU, exactV] = sampleWarpGrid(g, 0.5, 0.5);
  assert.ok(Math.abs(exactU - 0.1) < 1e-6);
  assert.ok(Math.abs(exactV - -0.08) < 1e-6);

  // 鄰近中點應有平滑衰減且數值有限
  const [midU, midV] = sampleWarpGrid(g, 0.375, 0.5);
  assert.ok(midU > 0.03 && midU < 0.1);
  assert.ok(midV < -0.02 && midV > -0.08);
});

test('網格由 4×4 加密至 6×6 時保留中心位移', () => {
  const g = createIdentityWarpGrid(4, 4);
  g.offsets[12] = [0.12, 0.06];
  const dense = resampleWarpGrid(g, 6, 6);
  assert.equal(dense.cols, 6);
  assert.equal(dense.rows, 6);
  assert.equal(dense.offsets.length, 49);

  // 中心點 (0.5, 0.5) 應維持幾乎相同位移
  const [du, dv] = sampleWarpGrid(dense, 0.5, 0.5);
  assert.ok(Math.abs(du - 0.12) < 1e-3);
  assert.ok(Math.abs(dv - 0.06) < 1e-3);
});

test('軟筆刷液化僅影響半徑內控制點，半徑外不受影響', () => {
  const g = createIdentityWarpGrid(4, 4);
  const pushed = applyBrushToWarpGrid(g, 0.5, 0.5, 0.08, -0.04, 0.2);

  // 中心控制點 (0.5, 0.5) 全額套用
  assert.ok(Math.abs(pushed.offsets[12][0] - 0.08) < 1e-5);
  assert.ok(Math.abs(pushed.offsets[12][1] - -0.04) < 1e-5);

  // 角落控制點 (0, 0) 距離 0.707 > 0.2，應保持 [0, 0]
  assert.deepEqual(pushed.offsets[0], [0, 0]);
});

test('網格左右對稱：單點拖曳與軟筆刷皆同步鏡像套用至對側', () => {
  const g = createIdentityWarpGrid(4, 4);
  // 左上內點 (c=1, r=1) -> idx = 1*5 + 1 = 6；對稱點 (c=3, r=1) -> idx = 1*5 + 3 = 8
  const symPt = setWarpGridPoint(g, 6, 0.06, -0.04, true);
  assert.deepEqual(symPt.offsets[6], [0.06, -0.04]);
  assert.deepEqual(symPt.offsets[8], [-0.06, -0.04]);

  // 中軸線 (c=2, r=2) -> idx = 12，對稱模式 X 鎖定 0、Y 照常移動
  const centerPt = setWarpGridPoint(g, 12, 0.05, 0.07, true);
  assert.deepEqual(centerPt.offsets[12], [0, 0.07]);

  // 對稱軟筆刷：推左側 (0.25, 0.5) 時右側 (0.75, 0.5) 同步反向水平推開
  const symBrush = applyBrushToWarpGrid(g, 0.25, 0.5, -0.05, 0.02, 0.15, true);
  // (c=1, r=2) -> idx=11；(c=3, r=2) -> idx=13
  assert.ok(Math.abs(symBrush.offsets[11][0] - -0.05) < 1e-5);
  assert.ok(Math.abs(symBrush.offsets[13][0] - 0.05) < 1e-5);
  assert.ok(Math.abs(symBrush.offsets[11][1] - symBrush.offsets[13][1]) < 1e-5);
});

test('非方形網格的每個控制點都能還原原始位移', () => {
  const grid = createIdentityWarpGrid(7, 3);
  grid.offsets = grid.offsets.map((_, i) => [Math.sin(i) / 4, Math.cos(i) / 4]);
  grid.offsets.forEach(([x, y], i) => {
    const [u, v] = sampleWarpGrid(grid, (i % 8) / 7, Math.floor(i / 8) / 3);
    assert.ok(Math.abs(x - u) < 1e-12 && Math.abs(y - v) < 1e-12);
  });
});

test('超出範圍時沿用邊界位移', () => {
  const grid = setWarpGridPoint(createIdentityWarpGrid(), 20, 0.25, 0.125);
  assert.deepEqual(sampleWarpGrid(grid, -1, 2), [0.25, 0.125]);
});

test('格數、單點和筆刷的位移遵守上下限', () => {
  const grid = createIdentityWarpGrid(-3, 20);
  assert.deepEqual([grid.cols, grid.rows, grid.offsets.length], [2, 12, 39]);
  assert.deepEqual(setWarpGridPoint(grid, 0, 1, -1).offsets[0], [0.5, -0.5]);
  assert.deepEqual(applyBrushToWarpGrid(grid, 0, 0, -1, 1, 0.1).offsets[0], [-0.5, 0.5]);
});

test('編輯與重新取樣都不改動原網格或共用其座標陣列', () => {
  const grid = createIdentityWarpGrid();
  const before = structuredClone(grid);
  for (const next of [
    setWarpGridPoint(grid, 1, 0.2, 0),
    applyBrushToWarpGrid(grid, 0, 0, 0.1, 0, 0.4),
    resampleWarpGrid(grid, 3, 5),
  ]) {
    next.offsets[0][0] = 0.45;
    assert.deepEqual(grid, before);
  }
});

test('常數位移在改變密度後維持不變', () => {
  const grid = createIdentityWarpGrid(11, 8);
  grid.offsets = grid.offsets.map(() => [0.15, -0.04]);
  const next = resampleWarpGrid(grid, 3, 2);
  for (const p of next.offsets) assert.deepEqual(p, [0.15, -0.04]);
});

test('筆刷依已移動的控制點位置計算距離', () => {
  const grid = setWarpGridPoint(createIdentityWarpGrid(), 12, 0.15, 0);
  const next = applyBrushToWarpGrid(grid, 0.65, 0.5, 0, 0.03, 0.05);
  assert.deepEqual(next.offsets[12], [0.15, 0.03]);
});
