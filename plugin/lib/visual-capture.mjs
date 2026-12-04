import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PROPS = ['color', 'background-color', 'border-color', 'font-family', 'font-size', 'font-weight', 'line-height', 'border-radius', 'padding']

// Used by product acceptance specs: await captureScreen(page, 'login', { button: '[data-testid=login-submit]' })
export async function captureScreen(page, screen, landmarks, { outDir = 'factory-out/screens' } = {}) {
  mkdirSync(outDir, { recursive: true })
  const data = { screen, landmarks: {} }
  for (const [name, selector] of Object.entries(landmarks)) {
    const el = page.locator(selector).first()
    const box = await el.boundingBox()
    const tokens = await el.evaluate((node, props) => {
      const cs = getComputedStyle(node)
      return Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)]))
    }, PROPS)
    data.landmarks[name] = {
      box: box && { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) },
      tokens,
    }
  }
  await page.screenshot({ path: join(outDir, `${screen}.png`), fullPage: false })
  writeFileSync(join(outDir, `${screen}.json`), JSON.stringify(data, null, 2))
}
