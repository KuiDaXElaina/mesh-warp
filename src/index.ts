/**
 * 2D 網格變形器（Warp Deformer / 液化微調）純函式引擎
 * 採雙三次 Catmull-Rom 內插：精確通過每顆控制點，且拖曳單點或軟筆刷皆可產生平滑無折角的自然曲線。
 * 無 DOM / React / WebGL 相依，可直接於單元測試與渲染引擎共用。
 */

export interface MeshWarpGrid {
  /** 控制網格欄數（每列控制點數為欄數加一） */
  cols: number;
  /** 控制網格列數 */
  rows: number;
  /** 每個控制點在圖層本地比例座標系中的位移 [du, dv]，長度為 (cols + 1) * (rows + 1) */
  offsets: Array<[number, number]>;
}

/** 建立零位移的初始控制網格 */
export function createIdentityWarpGrid(cols = 4, rows = 4): MeshWarpGrid {
  const c = Math.max(2, Math.min(12, Math.round(cols)));
  const r = Math.max(2, Math.min(12, Math.round(rows)));
  const count = (c + 1) * (r + 1);
  const offsets: Array<[number, number]> = Array.from({ length: count }, () => [0, 0]);
  return { cols: c, rows: r, offsets };
}

/** 判斷網格是否帶有實際變形量 */
export function hasNonZeroWarp(grid: MeshWarpGrid | undefined | null): boolean {
  if (!grid || !Array.isArray(grid.offsets) || grid.offsets.length === 0) return false;
  for (let i = 0; i < grid.offsets.length; i++) {
    const p = grid.offsets[i];
    if (p && (Math.abs(p[0]) > 1e-5 || Math.abs(p[1]) > 1e-5)) return true;
  }
  return false;
}

/** 一維 Catmull-Rom 三次樣條（t ∈ [0, 1]） */
function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * 依據雙三次 Catmull-Rom 樣條取樣 (u, v) ∈ [0, 1]² 處的位移偏移 [du, dv]（佔圖層寬高比例）。
 * 在控制點整數格點上精確等於該控制點的 offset 值。
 */
export function sampleWarpGrid(
  grid: MeshWarpGrid,
  u: number,
  v: number
): [number, number] {
  const cols = Math.max(1, Math.round(grid.cols));
  const rows = Math.max(1, Math.round(grid.rows));
  const stride = cols + 1;
  const offsets = grid.offsets;
  if (!Array.isArray(offsets) || offsets.length < stride * (rows + 1)) {
    return [0, 0];
  }

  const cu = Math.max(0, Math.min(1, u)) * cols;
  const cv = Math.max(0, Math.min(1, v)) * rows;

  const ix = Math.min(cols - 1, Math.floor(cu));
  const iy = Math.min(rows - 1, Math.floor(cv));
  const fx = cu - ix;
  const fy = cv - iy;

  const getPt = (gx: number, gy: number): [number, number] => {
    const cx = Math.max(0, Math.min(cols, gx));
    const cy = Math.max(0, Math.min(rows, gy));
    return offsets[cy * stride + cx] || [0, 0];
  };

  let rx0 = 0, rx1 = 0, rx2 = 0, rx3 = 0;
  let ry0 = 0, ry1 = 0, ry2 = 0, ry3 = 0;

  for (let m = -1; m <= 2; m++) {
    const p0 = getPt(ix - 1, iy + m);
    const p1 = getPt(ix, iy + m);
    const p2 = getPt(ix + 1, iy + m);
    const p3 = getPt(ix + 2, iy + m);
    const vx = catmullRom1D(p0[0], p1[0], p2[0], p3[0], fx);
    const vy = catmullRom1D(p0[1], p1[1], p2[1], p3[1], fx);
    if (m === -1) { rx0 = vx; ry0 = vy; }
    else if (m === 0) { rx1 = vx; ry1 = vy; }
    else if (m === 1) { rx2 = vx; ry2 = vy; }
    else { rx3 = vx; ry3 = vy; }
  }

  return [
    catmullRom1D(rx0, rx1, rx2, rx3, fy),
    catmullRom1D(ry0, ry1, ry2, ry3, fy),
  ];
}

/**
 * 切換網格密度（例如 3×3 → 6×6）時重取樣控制點，近似保留原變形，降低密度可能損失細節。
 */
export function resampleWarpGrid(
  grid: MeshWarpGrid,
  newCols: number,
  newRows: number
): MeshWarpGrid {
  const c = Math.max(2, Math.min(12, Math.round(newCols)));
  const r = Math.max(2, Math.min(12, Math.round(newRows)));
  const offsets: Array<[number, number]> = [];
  for (let y = 0; y <= r; y++) {
    const v = y / r;
    for (let x = 0; x <= c; x++) {
      const u = x / c;
      const [du, dv] = sampleWarpGrid(grid, u, v);
      offsets.push([Number(du.toFixed(5)), Number(dv.toFixed(5))]);
    }
  }
  return { cols: c, rows: r, offsets };
}

/**
 * 設定單一控制點位移；開啟 symmetry 左右對稱時，同步鏡像修改對側控制點 (cols - c, r)。
 */
export function setWarpGridPoint(
  grid: MeshWarpGrid,
  idx: number,
  du: number,
  dv: number,
  symmetry = false
): MeshWarpGrid {
  const cols = Math.max(1, Math.round(grid.cols));
  const rows = Math.max(1, Math.round(grid.rows));
  const stride = cols + 1;
  const c = idx % stride;
  const r = Math.floor(idx / stride);
  const clampedDu = Number(Math.max(-0.5, Math.min(0.5, du)).toFixed(5));
  const clampedDv = Number(Math.max(-0.5, Math.min(0.5, dv)).toFixed(5));
  const mirrorC = cols - c;
  const mirrorIdx = r * stride + mirrorC;

  const nextOffsets = grid.offsets.map((p, i): [number, number] => {
    if (i === idx) {
      return [symmetry && mirrorIdx === idx ? 0 : clampedDu, clampedDv];
    }
    if (symmetry && i === mirrorIdx) {
      return [Number((-clampedDu).toFixed(5)), clampedDv];
    }
    return [p[0], p[1]];
  });
  return { cols, rows, offsets: nextOffsets };
}

/**
 * 軟筆刷液化推拉：以 (centerU, centerV) 為圓心、radius（UV 空間 最小 0.04）為影響半徑，
 * 依平滑衰減權重將 (deltaU, deltaV) 施加至周邊所有控制點；symmetry 為 true 時同步鏡像施力。
 */
export function applyBrushToWarpGrid(
  grid: MeshWarpGrid,
  centerU: number,
  centerV: number,
  deltaU: number,
  deltaV: number,
  radius: number,
  symmetry = false
): MeshWarpGrid {
  const cols = Math.max(1, Math.round(grid.cols));
  const rows = Math.max(1, Math.round(grid.rows));
  const r = Math.max(0.04, radius);
  const nextOffsets: Array<[number, number]> = new Array(grid.offsets.length);

  for (let y = 0; y <= rows; y++) {
    const baseV = y / rows;
    for (let x = 0; x <= cols; x++) {
      const baseU = x / cols;
      const idx = y * (cols + 1) + x;
      const cur = grid.offsets[idx] || [0, 0];
      const pu = baseU + cur[0];
      const pv = baseV + cur[1];

      let addU = 0;
      let addV = 0;

      const dist1 = Math.hypot(pu - centerU, pv - centerV);
      if (dist1 < r) {
        const q = 1 - dist1 / r;
        const w = q * q * (3 - 2 * q);
        addU += deltaU * w;
        addV += deltaV * w;
      }

      if (symmetry) {
        const dist2 = Math.hypot(pu - (1 - centerU), pv - centerV);
        if (dist2 < r) {
          const q2 = 1 - dist2 / r;
          const w2 = q2 * q2 * (3 - 2 * q2);
          addU += -deltaU * w2;
          addV += deltaV * w2;
        }
      }

      if (Math.abs(addU) <= 1e-7 && Math.abs(addV) <= 1e-7) {
        nextOffsets[idx] = [cur[0], cur[1]];
      } else {
        const nu = Math.max(-0.5, Math.min(0.5, cur[0] + addU));
        const nv = Math.max(-0.5, Math.min(0.5, cur[1] + addV));
        nextOffsets[idx] = [Number(nu.toFixed(5)), Number(nv.toFixed(5))];
      }
    }
  }

  return { cols, rows, offsets: nextOffsets };
}
