import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const here=dirname(fileURLToPath(import.meta.url))
const frontend=process.argv[2]? resolve(process.argv[2]) : dirname(here)
const output=process.argv[3]? resolve(process.argv[3]):join(here,'preview.html')
const local=createRequire(join(frontend,'package.json'))
const modules=join(frontend,'node_modules')
const types=join(modules,'@types')
const scratch=mkdtempSync(join(tmpdir(),'sr-ui-'))
try{
  const config=join(scratch,'tsconfig.json')
  writeFileSync(config,JSON.stringify({
    compilerOptions:{strict:true, noEmit:true, skipLibCheck:true, noUnusedLocals:true,noUnusedParameters:true,
      moduleResolution:'bundler',module:'ESNext',target:'ES2023', lib:['ES2023','DOM'],jsx:'react-jsx',
      resolveJsonModule:true,types:[],typeRoots:[types],allowArbitraryExtensions:true,
      paths:{react:[join(types,'react/index.d.ts')],'react/*':[join(types,'react/*.d.ts')],'react-dom/*':[join(types,'react-dom/*.d.ts')]}},
    files:[join(here,'main.tsx'),join(here,'style.d.ts')]
  }))
  execFileSync(process.execPath,[join(modules,'typescript/bin/tsc'),'-p',config,'--pretty','false'],{cwd:scratch,stdio:'inherit'})
  process.env.NODE_ENV='production'
  const {build}=await import(pathToFileURL(local.resolve('vite')).href)
  const built=await build({configFile:false,envDir:false,publicDir:false,root:here,base:'./',
    cacheDir:join(scratch,'cache'),logLevel:'error',resolve:{alias:{
      'react-dom':join(modules,'react-dom').replaceAll('\\','/'),react:join(modules,'react').replaceAll('\\','/')
    }},build:{write:false,sourcemap:false,target:'es2022',modulePreload:false,cssCodeSplit:false}})
  const files=(Array.isArray(built)?built:[built]).flatMap(g=>g.output)
  const get=ext=>{
    const found=files.filter(f=>f.fileName.endsWith(ext))
    assert.equal(found.length,1,ext+' count')
    return found[0].code??found[0].source
  }
  const script=get('.js')
  const css=get('.css')
  assert(!/<\/(?:style|script)/i.test(css))
  const credits=['react','react-dom','scheduler'].map(k=>k+'\n'+readFileSync(join(modules,k,'LICENSE'),'utf8')).join('\n')
  const page=get('.html').replace(/<script[^>]*src=[^>]+><\/script>/,'')
    .replace(/<link[^>]*rel="stylesheet"[^>]*>/,()=>'<style>'+css+'</style>')
    .replace('</body>',()=>'<script>'+script.replaceAll(/<\/script/gi,'<\\/script')+'</script>\n<!--\n'+credits+'\n--></body>')
  assert(page.includes('<style>')&&page.includes('data-mode="standalone"')&&!page.includes('<script type="module"'))
  writeFileSync(output,page,{flag:'wx'})
  console.log('TypeScript / Vite OK',Buffer.byteLength(page),'bytes')
}finally{rmSync(scratch,{recursive:true,force:true})}
