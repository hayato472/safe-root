/** プロジェクトの既存の依存パッケージだけで検査画面を一時ビルドする。 */
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const front = resolve(process.argv[2])
const scratch = resolve(process.argv[3])
const source = join(dirname(fileURLToPath(import.meta.url)), 'ui')
const requireFront = createRequire(join(front, 'package.json'))
const nodeModules = join(front, 'node_modules')
const types = join(nodeModules, '@types')
const config = join(scratch, 'tsconfig.json')
writeFileSync(config, JSON.stringify({
  compilerOptions: {
    strict: true, noEmit: true, skipLibCheck: true, noUnusedLocals: true,
    noUnusedParameters: true, moduleResolution: 'bundler', module: 'ESNext',
    target: 'ES2023', lib: ['ES2023', 'DOM'], jsx: 'react-jsx',
    types: [], typeRoots: [types], paths: {
      react: [join(types, 'react/index.d.ts')],
      'react/*': [join(types, 'react/*.d.ts')],
      'react-dom/*': [join(types, 'react-dom/*.d.ts')]
    }
  },
  files: [join(source, 'main.tsx')]
}))
execFileSync(process.execPath, [join(nodeModules, 'typescript/bin/tsc'), '-p', config, '--pretty', 'false'],
             { cwd: scratch, stdio: 'inherit' })
const { build } = await import(pathToFileURL(requireFront.resolve('vite')).href)
await build({
  root: source, configFile: false, envDir: false, publicDir: false,
  cacheDir: join(scratch, 'cache'), base: '/dev/step9/', logLevel: 'warn',
  resolve: { alias: {
    'react-dom': join(nodeModules, 'react-dom').replaceAll('\\','/'),
    react: join(nodeModules, 'react').replaceAll('\\','/')
  }},
  build: {outDir: join(scratch, 'web'), emptyOutDir: false, sourcemap: false, target: 'es2022'}
})
