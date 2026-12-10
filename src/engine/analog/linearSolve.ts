/**
 * Solve A * x = b in-place using Gaussian elimination with partial pivoting.
 * Operates on pre-allocated flat row-major Float64Array buffers to avoid GC pressure.
 * Returns true if solved cleanly, false if singular.
 */
export function solveLinearSystem(
  n: number,
  a: Float64Array,
  b: Float64Array,
  x: Float64Array
): boolean {
  if (n === 0) return true;

  for (let col = 0; col < n; col++) {
    // Find pivot row
    let pivotRow = col;
    let maxVal = Math.abs(a[col * n + col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(a[row * n + col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = row;
      }
    }

    if (maxVal < 1e-18 || !Number.isFinite(maxVal)) {
      return false;
    }

    if (pivotRow !== col) {
      for (let k = col; k < n; k++) {
        const tmp = a[col * n + k];
        a[col * n + k] = a[pivotRow * n + k];
        a[pivotRow * n + k] = tmp;
      }
      const tmpB = b[col];
      b[col] = b[pivotRow];
      b[pivotRow] = tmpB;
    }

    const diag = a[col * n + col];
    for (let row = col + 1; row < n; row++) {
      const factor = a[row * n + col] / diag;
      if (factor === 0) continue;
      a[row * n + col] = 0;
      for (let k = col + 1; k < n; k++) {
        a[row * n + k] -= factor * a[col * n + k];
      }
      b[row] -= factor * b[col];
    }
  }

  for (let row = n - 1; row >= 0; row--) {
    let sum = b[row];
    for (let k = row + 1; k < n; k++) {
      sum -= a[row * n + k] * x[k];
    }
    const diag = a[row * n + row];
    if (Math.abs(diag) < 1e-18 || !Number.isFinite(sum / diag)) {
      return false;
    }
    x[row] = sum / diag;
  }

  return true;
}
