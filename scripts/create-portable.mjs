// The Vite build has one bundled entry and no external assets. Inline that entry
// and its stylesheet so the game also opens directly from a file.
import { readFile, writeFile } from 'node:fs/promises'

const dist = new URL('../dist/', import.meta.url)
const entry = new URL('index.html', dist)
let html = await readFile(entry, 'utf8')
const script = html.match(/<script type="module"[^>]* src="([^"]+)"[^>]*><\/script>/)
const style = html.match(/<link rel="stylesheet"[^>]* href="([^"]+)"[^>]*>/)
if (!script || !style) throw new Error('The portable build requires a single bundled script and stylesheet.')
const [js, css] = await Promise.all([
  readFile(new URL(script[1], dist), 'utf8'),
  readFile(new URL(style[1], dist), 'utf8'),
])
html = html.replace(script[0], () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>`)
html = html.replace(style[0], () => `<style>${css}</style>`)
await writeFile(new URL('AobaBay.html', dist), html)
