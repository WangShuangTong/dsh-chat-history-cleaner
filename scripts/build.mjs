/**
 * Build the two plugin artifacts:
 * - lib/index.js   Host half (ESM, Node, fully bundled, no runtime deps)
 * - lib/client.js  browser half wrapped in the DSH `__ModuleLoader__.load`
 *                  factory protocol; React/ReactDOM stay platform modules.
 */

import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const PACKAGE = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const OUT = join(ROOT, 'lib')

mkdirSync(OUT, { recursive: true })

await build({
  entryPoints: [join(ROOT, 'src', 'host', 'index.ts')],
  outfile: join(OUT, 'index.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  sourcemap: true,
  logLevel: 'warning',
})

await build({
  entryPoints: [join(ROOT, 'src', 'client', 'index.tsx')],
  outfile: join(OUT, 'client.js'),
  bundle: true,
  platform: 'browser',
  format: 'cjs',
  target: 'es2022',
  jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom'],
  sourcemap: true,
  banner: {
    js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PACKAGE.name)}, factory: (require) => {\nvar module = { exports: {} };\nvar exports = module.exports;`,
  },
  footer: {
    js: 'return module.exports;\n} });',
  },
  logLevel: 'warning',
})

const client = readFileSync(join(OUT, 'client.js'), 'utf8')
if (!client.includes('__ModuleLoader__.load')) throw new Error('client bundle is missing the module loader wrapper')
if (!client.includes(PACKAGE.name)) throw new Error('client bundle is missing its package id')
if (!client.includes('react/jsx-runtime')) throw new Error('client bundle did not keep React as a platform module')
const host = readFileSync(join(OUT, 'index.js'), 'utf8')
if (!host.includes('/dsh-chat-history')) throw new Error('host bundle is missing its route prefix')

console.log(`built ${PACKAGE.name}@${PACKAGE.version}: lib/index.js, lib/client.js`)
