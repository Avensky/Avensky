import {createRequire} from 'node:module'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'
import {mkdirSync,copyFileSync,cpSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const here=fileURLToPath(new URL('.',import.meta.url))
const front=resolve(here,'../../frontend')
const req=createRequire(join(front,'package.json'))
const {build}=await import(pathToFileURL(req.resolve('vite')))
const [exe,home,brz]=process.argv.slice(2)
const out=join(resolve(exe,'..'),'client')
const layout=JSON.parse(readFileSync(join(here,'local.json')))
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
assert.equal(sha(home),layout.objects.at(-1).model.source_sha256)
assert.equal(sha(brz),'3f6b5f2ebd6c5bbf7f1badfcc6d4d04e4b97d229dcbfe578516a1df0ece06f9d')
mkdirSync(out)
await build({
  root:front,configFile:false,publicDir:false,
  resolve:{alias:[
    {find:/^\.\/src\//,replacement:front.replaceAll('\\','/')+'/src/'},
    {find:/^three$/,replacement:join(front,'node_modules/three/build/three.module.js').replaceAll('\\','/')},
    {find:'three',replacement:join(front,'node_modules/three').replaceAll('\\','/')}
  ]},
  build:{outDir:out,emptyOutDir:false,rollupOptions:{
    input:join(here,'trial.ts'),output:{entryFileNames:'app.js'}
  }}
})
copyFileSync(join(here,'index.html'),join(out,'index.html'))
copyFileSync(home,join(out,'home.glb'))
copyFileSync(brz,join(out,'brz.glb'))
cpSync(join(front,'node_modules/three/examples/jsm/libs/draco/gltf'),join(out,'draco'),{recursive:true})
