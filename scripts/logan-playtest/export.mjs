import fs from 'node:fs'
import {terrainPatch,validateTerrain} from '../../frontend/src/worldBuilder/document/terrainGrid.ts'
import {addPiece} from '../../frontend/src/worldBuilder/document/layoutDocument.ts'
import {sitePlan} from '../../frontend/src/game/alpha/loganSite.ts'
import assert from 'node:assert/strict'
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url)))
const {x,z}=sitePlan(),fit=read('fit.json')
assert.deepEqual([x,z],fit.modelXZ)
const base=read('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json')
const seeds=read('grids.json')
const objects=seeds.map(({surface,rows},i)=>terrainPatch('logan-fit-'+i,'Logan private terrain '+i,rows,surface==='firm'?'#918d84':'#80945e','terrain-grid',surface))
assert.equal(objects.reduce((n,o)=>n+validateTerrain(o.terrain),0),fit.triangles)
const draft=addPiece({...base.authored_layout,ground:false,objects,spawns:[],repeat:false,base:'replace'},'prefab-logan-home-05',[x,0,z],0)
const home=draft.objects.at(-1)
assert.deepEqual(home.position,[x,0,z])
assert.equal(home.model.source_sha256,read('../assets/manifests/logan-home-05.json')[0].sha256)
console.log(home.id,home.size,draft.objects.length)
fs.writeFileSync(new URL('local.json',import.meta.url),JSON.stringify(draft))
