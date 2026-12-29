// Run with Node 24 in a checkout with frontend dependencies and Playwright Chromium.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright-core')
const root = resolve(import.meta.dirname, '..')
const output = resolve(process.argv[2] || join(root, 'dist/road-reviews'))
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
assert.match(revision, /^[a-f0-9]{40}$/)
if (process.env.REVISION) assert.equal(revision, process.env.REVISION)
const sites = { exit5a: 'Exit 5A outside', exit5aInner: 'Exit 5A inside', palm: 'Palm', i5: 'I-5', strand: 'Silver Strand', coronado: 'Coronado' }
const cameras = ['driver', 'aerial', 'profile']

// Deliberately skip the game entry, private release config and public directory.
const server = await createServer({
  root, configFile: false, publicDir: false, envFile: false, appType: 'custom',
  esbuild: { jsx: 'automatic' },
  define: { __REVIEW_COMMIT__: JSON.stringify(revision), __STAGING_ASSET_RELEASE__: 'null' },
  optimizeDeps: { entries: ['src/reviews/Reviews.tsx', 'src/reviews/roadStudy.ts'],
    include: ['react', 'react-dom/client', 'react/jsx-runtime'] },
  plugins: [{
    name: 'review-entry',
    resolveId(id) { if (id === '/review-entry.js') return '\0review-entry.js' },
    load(id) {
      if (id === '\0review-entry.js') return `
        import { createElement } from 'react'
        import { createRoot } from 'react-dom/client'
        import Reviews from '/src/reviews/Reviews.tsx'
        createRoot(document.getElementById('root')).render(createElement(Reviews))
      `
    },
  }],
  server: { host: '127.0.0.1', hmr: false, fs: { allow: [root] } },
})
server.middlewares.use((request, response, next) => {
  const path = request.url.split('?')[0]
  if (path !== '/' && path !== '/capture') return next()
  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="icon" href="data:,"><style>body{margin:0}</style>
    ${path === '/capture' ? '<canvas width="1280" height="720"></canvas>' :
      '<div id="root"></div><script type="module" src="/review-entry.js"></script>'}`)
})

async function saveStill(name, data) {
  const { channels } = await sharp(data).stats()
  assert.ok(channels.slice(0, 3).some(c => c.stdev > 8), `${name} appears blank`)
  await writeFile(join(output, name + '.jpg'), data)
}

// Read WebGL pixels in the rendering task, before the back buffer can be cleared.
async function capture(page, site) {
  const { info, stills, clip } = await page.evaluate(async ({ site, cameras }) => {
    const { renderStudy, disposeStudy, studyInfo } = site.startsWith('exit5a')
      ? await import('/src/reviews/exit5aStudy.ts') : await import('/src/reviews/roadStudy.ts')
    const canvas = document.querySelector('canvas')
    const stills = cameras.map(camera => {
      renderStudy(canvas, site, camera, 0.36)
      return canvas.toDataURL('image/jpeg', 0.92).split(',')[1]
    })
    const stream = canvas.captureStream(12)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
    const chunks = []
    const result = new Promise((resolve, reject) => {
      recorder.ondataavailable = event => chunks.push(event.data)
      recorder.onerror = event => reject(event.error)
      recorder.onstop = () => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result.split(',')[1])
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(new Blob(chunks, { type: 'video/webm' }))
      }
    })
    recorder.start()
    for (let i = 0; i <= 30; i++) {
      renderStudy(canvas, site, 'driver', 0.12 + 0.72 * i / 30)
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    recorder.stop()
    const clip = await result
    stream.getTracks().forEach(track => track.stop())
    disposeStudy(canvas)
    return { info: studyInfo(site), stills, clip }
  }, { site, cameras })

  assert.ok(info.laneCount > 0 && info.length > 0 && info.gradeMin <= info.gradeMax, site)
  assert.equal(new Set(stills).size, cameras.length, `${site} has repeated views`)
  for (const [i, data] of stills.entries()) {
    await saveStill(`${site}-${cameras[i]}`, Buffer.from(data, 'base64'))
  }
  const video = Buffer.from(clip, 'base64')
  assert.ok(video.length > 4096, `Missing ${site} sweep`)
  await writeFile(join(output, site + '.webm'), video)
  console.log(site, info)
  return info
}

async function smoke(page, name, base) {
  const control = id => page.getByTestId(id)
  const canvas = control('study-canvas')
  await page.goto(base)
  await canvas.waitFor()
  await control('camera-aerial').click()
  await control('site-i5').click()
  await control('camera-profile').click()
  await control('decision').waitFor()
  await canvas.scrollIntoViewIfNeeded()
  await saveStill(name, await page.screenshot({ type: 'jpeg', quality: 90 }))
  const decision = name === 'desktop' ? ['approve', 'Approved'] : ['changes', 'Changes requested']
  await control(decision[0]).click()
  const saved = control('decision').filter({ hasText: decision[1] })
  await saved.waitFor()
  await page.reload()
  await control('site-i5').click()
  await control('camera-profile').click()
  await saved.waitFor()

  // Exercise only this disposable browser's archive, with a synthetic image.
  await canvas.evaluate(async element => {
    const { saveLive } = await import('/src/reviews/archive.ts')
    const jpeg = await new Promise(resolve => element.toBlob(resolve, 'image/jpeg'))
    await saveLive({ jpeg, world: 1, revision: 'a'.repeat(64), x: 1, y: 5, z: 40, mph: 60, grounded: 4 })
  })
  await page.goto(base + '?live')
  await control('live-frame').evaluate(image => image.decode())
  console.log(`${name}: study controls, saved decision and local image readback passed`)
}

function report(rows) {
  const shot = (id, title) => `<figure>
    <a href="${id}.jpg"><img src="${id}.jpg" alt="${title}"></a>
    <figcaption>${title}</figcaption></figure>`
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Road studies · ${revision.slice(0, 10)}</title>
    <style>
      body{margin:0 auto;padding:3vw;max-width:1480px;background:#10171c;color:#e8f0f2;font:16px/1.45 system-ui}
      section{border-top:1px solid #36505e;margin-top:2rem}h2{margin-bottom:0}
      div{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
      img,video{width:100%;display:block;border-radius:6px}figure{margin:0}figcaption{margin-top:.5rem}
      code,figcaption{color:#81e2cc;overflow-wrap:anywhere}p{max-width:80ch}
    </style>
    <h1>Road studies</h1><code>${revision}</code>
    <p>Editor drafts and synthetic road sections in Chromium. These views do not show the installed map,
    a multiplayer session, wheel contact or suspension. Compare matching filenames between revisions.</p>
    <p>Stills use 36% progress. Select an image for full resolution. The videos move the camera from
    12% to 84% of the camera range. Playback speed depends on the capture machine.</p>
    ${Object.entries(rows).map(([site, info]) => `<section>
      <h2>${sites[site]}</h2>
      <p>${info.laneCount} lanes · ${info.length.toFixed(1)} m ·
        grade ${info.gradeMin.toFixed(2)}% to ${info.gradeMax.toFixed(2)}%</p>
      <div>${cameras.map(c => shot(site + '-' + c, sites[site] + ' · ' + c)).join('')}
        <figure><video controls muted playsinline loop preload="none" poster="${site}-driver.jpg"
          src="${site}.webm"></video><figcaption>Driver sweep</figcaption></figure></div>
    </section>`).join('')}
    <section><h2>Reviews controls</h2>
      <p>Browser viewport checks with isolated local storage. Physical device testing remains separate.</p>
      <div>${shot('desktop', 'Desktop · 1440 × 900')}${shot('mobile', 'Phone layout · 390 × 844')}</div>
    </section></html>`
}

let browser
try {
  await mkdir(output, { recursive: true })
  await server.listen()
  const base = server.resolvedUrls.local[0]
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' })
  const errors = []
  async function open(options) {
    const page = await browser.newPage({ ...options, serviceWorkers: 'block' })
    page.on('pageerror', error => { console.error(error); errors.push(error.message) })
    await page.route('**/*', route => {
      const url = route.request().url()
      return url.startsWith(base) || url.startsWith('blob:' + base) ? route.continue() : route.abort()
    })
    return page
  }

  const page = await open({ viewport: { width: 1280, height: 720 } })
  const rows = {}
  for (const site of Object.keys(sites)) {
    await page.goto(base + 'capture')
    rows[site] = await capture(page, site)
  }
  await page.close()
  for (const [name, options] of Object.entries({
    desktop: { viewport: { width: 1440, height: 900 } },
    mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  })) {
    const ui = await open(options)
    await smoke(ui, name, base)
    await ui.close()
  }
  assert.deepEqual(errors, [])
  await writeFile(join(output, 'index.html'), report(rows))
  console.log(`Road studies for ${revision} saved in ${output}`)
} finally {
  await browser?.close()
  await server.close()
}
