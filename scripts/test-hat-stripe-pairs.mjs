// Run with node scripts/test-hat-stripe-pairs.mjs. No atlas needed for the point test.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {A2_TILE_LOOPS,tileOrientations,a2Add,solveA2Tiling} from '../assets/a2-tiling-engine.js?v=internal-symmetry-1';
import {HatStripeMarking,hatStripeData} from '../assets/hat-face-stripes.js';

const frames=tileOrientations('hat',A2_TILE_LOOPS.hat);
const place=(i,x,y)=>({tile:'hat',orientation:frames[i],translation:[x,y,-x-y]});
const m=new HatStripeMarking(), origin='0,0,0';
const poses=[];
for(const o of frames) {
  const data=hatStripeData(o.symmetry,[0,0,0]);
  for(const [k,{point,weight}] of o.occupancy) {
    const p=place(o.index,-point[0],-point[1]);
    const values=[...o.occupancy.values()].map(v=>[a2Add(v.point,p.translation).join(),v.weight]);
    const [f,b]=data.segments.map(side=>side.flat().filter(v=>v.join()===k).length);
    const marked=weight<12 && f+b>0;
    assert.equal(data.boundary.get(k),marked?f:undefined);
    if(marked) assert.equal(weight,3*(f+b));
    poses.push({p,values,weight,marked,f,b});
  }
}
// Enumerate all geometrically possible sets at one point, including blank
// corners. Read the arms from the drawn segments independently of the rule.
const sets=[],supported=new Set();
function enumerate(ids,used,start) {
  if(ids.length) sets.push(ids);
  if(used.get(origin)===12) {
    const group=ids.map(i=>poses[i]);
    if(group.some(r=>r.marked)) {
      assert(group.every(r=>r.marked));
      for(const face of ['f','b'])assert.equal(group.reduce((s,r)=>s+r[face],0),2);
      for(let bits=1;bits<1<<ids.length;bits++)
        supported.add(ids.filter((_,j)=>bits&(1<<j)).join());
    }
    return;
  }
  for(let i=start;i<poses.length;i++) {
    const next=new Map(used);
    for(const [k,v] of poses[i].values) next.set(k,(next.get(k)??0)+v);
    if([...next.values()].some(w=>w>12)) continue;
    enumerate([...ids,i],next,i+1);
  }
}
enumerate([],new Map(),0);
assert.equal(sets.length,7547);
assert.equal(supported.size,1347);
assert.equal(m.supports.supported.size,supported.size);
let mixed=0,third=0,blocked=0,complete=0;
for(const ids of sets) {
  const group=ids.map(i=>poses[i]);
  if(!group.some(r=>r.marked))continue;
  const [f,b]=['f','b'].map(face=>group.reduce((s,r)=>s+r[face],0));
  let mask=0n;
  for(const {p} of group) mask|=m.contributions(p).find(r=>r[0]===origin)[3];
  const possible=group.every(r=>r.marked) && m.supports.supported.has(mask);
  assert.equal(possible,supported.has(ids.join()));
  if(!group.every(r=>r.marked))mixed++;
  else if(f>2||b>2)third++;
  else if(!possible)blocked++;
  else if(f+b===4)complete++;
  for(const order of [group,[...group].reverse()]) {
    const added=[];
    for(const {p} of order) {
      if(!m.compatible(p))break;
      m.push(p);added.push(p);
    }
    // The filter also inspects all other contacts of these Hats.
    if(!possible)assert(added.length<order.length);
    for(const p of added.reverse())m.pop(p);
    assert.equal(m.totals.size,0);
  }
}
// Exclude the twelve orientations of the interior crossing at (2,2).
assert.deepEqual([mixed,third,blocked,complete],[3324,256,1632,495]);
console.log({mixed,third,blocked,complete});
const path=new URL('../output/planar-kite-patches/markings/descent/atlas.json',import.meta.url);
if(existsSync(path)) {
  const {states}=JSON.parse(readFileSync(path));
  assert.equal(states.length,306);
  for(const [,tiles] of states) {
    const ps=tiles.map(t=>place(...t));
    for(const p of ps){assert(m.compatible(p));m.push(p)}
    for(const p of ps.reverse())m.pop(p);
    assert.equal(m.totals.size,0);
  }
  console.log('All 306 plane neighborhoods pass and roll back.');
}
globalThis.requestAnimationFrame=cb=>setImmediate(cb);
const run=await solveA2Tiling({
  tiles:['hat'],boundary:[[0,0,0],[1,0,-1],[0,1,-1]],maximize:true,completePointGrowth:true,
  initialPlacements:[place(0,0,0)],fixedInitialPlacements:true,targetPlacements:45,
  nodeLimit:1100,branchPolicy:'oldest-frontier',requireEdgeSharing:true,randomSeed:73,marking:new HatStripeMarking()
});
console.log(run.result,run.stats.nodes,run.stats.backtracks);
assert.equal(run.result,'yes');
assert.equal(run.placements.length,45);
assert(run.stats.backtracks>0);
