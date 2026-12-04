const W = 8
const C1 = (0.01 * 255) ** 2
const C2 = (0.03 * 255) ** 2
const gray = (img, i) => 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2]

// Mean SSIM over non-overlapping 8×8 grayscale windows. Deterministic, no dependencies.
export function ssim(a, b) {
  if (a.width !== b.width || a.height !== b.height) throw new Error('size mismatch')
  let total = 0, n = 0
  for (let y = 0; y + W <= a.height; y += W) {
    for (let x = 0; x + W <= a.width; x += W) {
      const pa = [], pb = []
      for (let j = 0; j < W; j++) for (let k = 0; k < W; k++) {
        const i = ((y + j) * a.width + (x + k)) * 4
        pa.push(gray(a, i)); pb.push(gray(b, i))
      }
      const ma = pa.reduce((s, v) => s + v, 0) / pa.length
      const mb = pb.reduce((s, v) => s + v, 0) / pb.length
      let va = 0, vb = 0, cov = 0
      for (let t = 0; t < pa.length; t++) {
        va += (pa[t] - ma) ** 2; vb += (pb[t] - mb) ** 2; cov += (pa[t] - ma) * (pb[t] - mb)
      }
      const d = pa.length - 1
      va /= d; vb /= d; cov /= d
      total += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma ** 2 + mb ** 2 + C1) * (va + vb + C2))
      n++
    }
  }
  return n ? total / n : 1
}

export function applyMasks(img, rects) {
  for (const { x, y, w, h } of rects) {
    for (let j = Math.max(0, y); j < Math.min(img.height, y + h); j++) {
      for (let k = Math.max(0, x); k < Math.min(img.width, x + w); k++) {
        const i = (j * img.width + k) * 4
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 128
      }
    }
  }
}
