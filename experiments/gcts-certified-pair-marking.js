// Experimental sound lifted marking. The finite-core proof is independent of learned rules.
export function createCertifiedPairMarking(E,tiles,{proofNodes=100,maxTestsPerFailure=4,proofMillis=80}={}){
 const orientations=Object.fromEntries(tiles.map(t=>[t,E.tileOrientations(t,E.A2_TILE_LOOPS[t])]));
 const k=p=>p.join(","),add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]);
 const sk=s=>s.sign+":"+s.permutation.join(",");
 const apply=(p,s)=>s.permutation.map(i=>s.sign*p[i]);
 const inv=s=>({sign:s.sign,permutation:[0,1,2].map(i=>s.permutation.indexOf(i))});
 const compose=(a,b)=>({sign:a.sign*b.sign,permutation:a.permutation.map(i=>b.permutation[i])});
 const bySym=Object.fromEntries(tiles.map(t=>[t,new Map(orientations[t].map(o=>[sk(o.symmetry),o]))]));
 const id=p=>`${p.tile}:${p.orientation.index}:${k(p.translation)}`;
 const templateList=Object.values(orientations).flatMap(os=>os.flatMap(o=>[...o.occupancy.values()].map(a=>({o,a}))));
 function relative(a,b){
  const x=inv(a.orientation.symmetry),o=bySym[b.tile].get(sk(compose(x,b.orientation.symmetry)));
  if(!o)throw Error("Orientation action not closed");
  return {tile:b.tile,index:o.index,delta:apply(sub(b.translation,a.translation),x)};
 }
 function token(a,r){return `${a}|${r.tile}|${r.index}|${k(r.delta)}`}
 function canon(a,b){const ab=relative(a,b),ba=relative(b,a),u=token(a.tile,ab),v=token(b.tile,ba);return {ab,ba,key:u<v?u:v}}
 function makePlacement(tile,index,translation){return {tile,orientation:orientations[tile][index],translation}}
 function pointEntries(p){return [...p.orientation.occupancy.values()].map(e=>[k(add(e.point,p.translation)),e.weight])}
 function proof(pair,budget=proofNodes,ms=proofMillis){
  const sums=new Map(),used=new Set();let checks=0,nodes=0;const start=Date.now();
  for(const p of pair){if(used.has(id(p)))return {status:"possible",reason:"duplicate"};used.add(id(p));for(const [x,w] of pointEntries(p)){const v=(sums.get(x)||0)+w;if(v>12)return {status:"impossible",reason:"capacity",nodes,checks};sums.set(x,v)}}
  const core=[...sums].filter(([,w])=>w>0&&w<12).map(([x])=>x);
  // Every infinite tiling extending the pair completes this finite core.
  // No edge-sharing rule, marking, finite outer boundary or growth order.
  const cache=new Map();
  function domain(x){
   if(cache.has(x))return cache.get(x);
   const p=x.split(",").map(Number),d=[],seen=new Set(),remaining=12-(sums.get(x)||0);
   for(const {o,a} of templateList){if(a.weight>remaining)continue;const tr=sub(p,a.point),q={tile:o.tile,orientation:o,translation:tr},name=id(q);if(used.has(name)||seen.has(name))continue;seen.add(name);
    const entries=pointEntries(q);if(entries.every(([x,w])=>(sums.get(x)||0)+w<=12))d.push({name,entries});
   }
   cache.set(x,d);return d;
  }
  // Cache all domains against the fixed pair, not the changing search state.
  for(const x of core){if(Date.now()-start>ms)return {status:"unknown",reason:"time",nodes,checks};const d=domain(x);if(!d.length)return {status:"impossible",reason:"dead-point",point:x,nodes,checks};}
  const allowed=q=>!used.has(q.name)&&q.entries.every(([x,w])=>(sums.get(x)||0)+w<=12);
  function search(){
   if(nodes>=budget||Date.now()-start>ms)return null;
   nodes++;let best=null;
   for(const x of core){if((sums.get(x)||0)===12)continue;const d=cache.get(x).filter(q=>{checks++;return allowed(q)});if(!d.length)return false;if(!best||d.length<best.length)best=d;if(best.length===1)break;}
   if(!best)return true;
   for(const q of best){used.add(q.name);for(const [x,w] of q.entries)sums.set(x,(sums.get(x)||0)+w);
    const r=search();for(const [x,w] of q.entries){const v=sums.get(x)-w;if(v)sums.set(x,v);else sums.delete(x)}used.delete(q.name);
    if(r!==false)return r;
   }
   return false;
  }
  const res=search();return {status:res===false?"impossible":res===true?"possible":"unknown",reason:"finite-core",nodes,checks,coreSize:core.length};
 }
 const rules=new Map(tiles.map(t=>[t,new Map()])),certificates=new Map(),tested=new Map();let contacts=new Map(),cache=new Map(),revision=0,prunes=0,proofs=0,unknown=0,possible=0,impossible=0;
 function entries(p){
  const name=id(p);if(cache.has(name))return cache.get(name);const out=new Map([[name,1]]);
  for(const r of rules.get(p.tile).values()){
   const sym=p.orientation.symmetry,o=bySym[r.tile].get(sk(compose(sym,orientations[r.tile][r.index].symmetry)));
   if(!o)throw Error("Orientation action not closed");
   const q={tile:r.tile,orientation:o,translation:add(p.translation,apply(r.delta,sym))},qname=id(q);
   if(qname!==name)out.set(qname,0);
  }
  if(cache.size>=4096)cache.clear();cache.set(name,out);return out;
 }
 function push(p){for(const [x,value] of entries(p)){const old=contacts.get(x);if(old&&old.value!==value)throw Error("Certified marking conflict in accepted patch");contacts.set(x,{value,count:(old?.count||0)+1})}}
 function pop(p){for(const [x] of entries(p)){const old=contacts.get(x);if(!old)throw Error("Unbalanced marking rollback");if(old.count===1)contacts.delete(x);else contacts.set(x,{value:old.value,count:old.count-1})}}
 function learn(context,candidate,{failedBranch=[],failurePoint=null,shouldStop=()=>false}={}){
  const patch=[...context,candidate,...failedBranch],unique=[...new Map(patch.map(p=>[id(p),p])).values()];
  const point=failurePoint?(typeof failurePoint==="string"?failurePoint.split(",").map(Number):failurePoint):candidate.translation;
  const distance=p=>Math.max(...sub(p.translation,point).map(Math.abs));
  const sorted=unique.sort((a,b)=>distance(a)-distance(b));
  const pairs=[];
  for(let i=0;i<sorted.length;i++)for(let j=0;j<i;j++){
   const a=sorted[i],b=sorted[j];const aa=new Set(pointEntries(a).map(([x])=>x));if(!pointEntries(b).some(([x])=>aa.has(x)))continue;
   const {ab,ba,key}=canon(a,b);if(!tested.has(key))pairs.push({a,b,ab,ba,key,priority:distance(a)+distance(b)+(id(a)===id(candidate)||id(b)===id(candidate)?-3:0)});
  }
  pairs.sort((a,b)=>a.priority-b.priority);
  let added=0,nt=0;
  for(const p of pairs){if(nt>=maxTestsPerFailure||shouldStop())break;if(tested.has(p.key))continue;nt++;proofs++;
   const fixed=[makePlacement(p.a.tile,bySym[p.a.tile].get("1:0,1,2").index,[0,0,0]),makePlacement(p.ab.tile,p.ab.index,p.ab.delta)];
   const cert=proof(fixed);tested.set(p.key,cert.status);if(cert.status==="unknown"){unknown++;continue}if(cert.status==="possible"){possible++;continue}impossible++;
   // The pair alone, with all other tiles removed, was independently refuted.
   rules.get(p.a.tile).set(token(p.a.tile,p.ab),p.ab);rules.get(p.b.tile).set(token(p.b.tile,p.ba),p.ba);
   certificates.set(p.key,{first:p.a.tile,second:p.ab,proof:cert});added++;
  }
  if(added){revision++;cache.clear();return {revision,added,certificates:certificates.size}}
  return null;
 }
 const api={entries,compatible(p,context,count=true){for(const [x,v] of entries(p)){const old=contacts.get(x);if(old&&old.value!==v){if(count)prunes++;return false}}return true},push,pop,reset(context=[]){contacts=new Map();for(const p of context)push(p)},learn,rememberFrontierFailure(){},frontierCompatible(){return true},score(){return 0},proof,certificates,stats(){return {revision,supportSites:certificates.size,certifiedPairs:certificates.size,proofs,unknown,possible,impossible,prunes,failures:certificates.size,support:[]}},get revision(){return revision},get contacts(){return contacts}};
 return api;
}
