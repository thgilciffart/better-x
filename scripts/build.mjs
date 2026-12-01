import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const source = join(root, 'extension')
const output = join(root, 'dist')

const manifest = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'))
if (!manifest.version || !manifest.name) throw new Error('extension/manifest.json is missing a name or version')
if (!Array.isArray(manifest.content_scripts) || !manifest.content_scripts.length) {
  throw new Error('extension/manifest.json declares no content script')
}
for (const script of manifest.content_scripts.flatMap(entry => entry.js ?? [])) {
  if (!existsSync(join(source, script))) throw new Error(`manifest references a missing file: ${script}`)
}

await rm(output, { recursive: true, force: true })
await mkdir(output, { recursive: true })
await cp(source, output, {
  recursive: true,
  filter: path => !path.includes('_metadata'),
})

const fonts = ['arabic', 'cjk', 'emoji', 'hangul', 'hebrew', 'latin', 'math']
  .filter(name => existsSync(join(output, `vendor/xeet/fonts/${name}.bin`)))
await writeFile(join(output, 'build.json'), JSON.stringify({
  name: manifest.name,
  version: manifest.version,
  fonts,
  builtAt: new Date().toISOString(),
}, null, 2) + '\n')

console.log(`built ${manifest.name} ${manifest.version} into dist/ (${fonts.length ? fonts.join(', ') : 'no'} font packs bundled)`)
