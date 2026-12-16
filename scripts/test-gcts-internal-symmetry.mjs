import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {distinctPointOrientations,selectPointBranch} from '../assets/gcts-point-branching.js';
import * as moduleEngine from '../assets/a2-tiling-engine.js';

const triple=loop=>loop.map(([x,y])=>[x,y,-x-y]);
const hex=triple([[2,2],[-2,4],[-4,2],[-2,-2],[2,-4],[4,-2]]);
const trefoil=triple([[1,0],[2,0],[2,1],[0,2],[-1,1],[-2,2],[-3,2],[-2,0],[0,-1],[0,-2],[1,-3],[2,-2]]);
const row=(age,...ids)=>({introducedAt:age,legal:ids.map(id=>({id}))});
const opts={placementKey:p=>p.id[0]};
const forced=selectPointBranch([row(0,'b','c'),row(1,'a0','a1')],()=>assert.fail(),opts);
assert.equal(forced.forced,true);
assert.equal(forced.moves[0].placement.id,'a0');
assert.ok(selectPointBranch([row(1,'a','a'),row(2)],()=>assert.fail(),opts).dead);
const full=selectPointBranch([row(0,'a1','b'),row(0,'a2','c')],()=>0,{...opts,restrictToPoint:false});
assert.equal(full.moves.length,3);
const d=selectPointBranch([row(0,'a1','b','a2'),row(0,'a2','c')],()=>0,{...opts,isAdjacent:p=>p.id==='c'});
assert.deepEqual(d.moves.map(m=>m.placement.id),['c','a1']);
const support=(tile,x,w)=>({tile,occupancy:[{point:[x,2],weight:w},{point:[x+1,2],weight:2}]});
assert.equal(distinctPointOrientations([support('a',2,1),support('a',0,1),support('b',0,1),support('a',0,2)]).length,3);
globalThis.requestAnimationFrame=cb=>setImmediate(cb);

async function test(E){
 const {tileOrientations,solveA2Tiling,NoA2Marking,SparseA2Marking}=E;
 const counts=(tile,loop,options)=>tileOrientations(tile,loop,options).length;
 assert.equal(counts('hat',E.A2_TILE_LOOPS.hat),12);
 assert.equal(counts('turtle',E.A2_TILE_LOOPS.turtle),12);
 assert.equal(counts('hex',hex),1);
 assert.equal(counts('foil',trefoil),4);
 assert.equal(counts('foil',trefoil,{allowReflections:false}),2);
 assert.equal(counts('foil',trefoil.slice(4).concat(trefoil.slice(0,4))),4);
 assert.equal(counts('hex',hex,{marking:new SparseA2Marking([])}),1);
 const marked=new SparseA2Marking([{tile:'hex',point:[0,0,0],component:0,value:1}]);
 assert.equal(counts('hex',hex,{marking:marked}),12);
 const frames=tileOrientations('hex',hex,{anchored:true});
 assert.equal(frames.length,12);
 const options={boundary:hex,tiles:['hex'],customTiles:{hex},marking:new NoA2Marking(),auditFrontierGraph:true};
 const events=[];
 const result=await solveA2Tiling({...options,onEvent:e=>events.push(e)});
 assert.equal(result.result,'yes');
 assert.equal(result.stats.nodes,1);
 assert.equal(events[0].orientationCount,1);
 assert.equal(events.find(e=>e.type==='trial').forced,true);
 // A saved noncanonical anchor still denotes its original world-space tile.
 const seed=frames[4],translation=[7,-5,-2];
 const r=await solveA2Tiling({...options,maximize:true,completePointGrowth:true,
  fixedInitialPlacements:true,initialPlacements:[{tile:'hex',orientation:seed,translation}],targetPlacements:3});
 assert.equal(r.result,'yes');
 assert.deepEqual(r.placements[0].loop,seed.loop.map(p=>p.map((x,i)=>x+translation[i])));
 const e=[];
 await solveA2Tiling({...options,marking:marked,onEvent:x=>e.push(x)});
 assert.equal(e[0].orientationCount,12);
}
await test(moduleEngine);
// Check the live widget's embedded engine without running the UI.
const url=new URL('../assets/gcts-tiler-standalone.js',import.meta.url);
if(existsSync(url)){
 const source=readFileSync(url,'utf8');
 const start=source.indexOf('const memo = (() =>');
 const end=source.indexOf('})();',source.indexOf('return {A2_TILE_LOOPS,tileOrientations',start));
 assert.ok(start>=0&&end>start);
 await test(Function(source.slice(start,end+5)+'\nreturn E;')());
}
console.log('OK: internal symmetries, marked frames, fixed seeds, complete domains and siblings');
