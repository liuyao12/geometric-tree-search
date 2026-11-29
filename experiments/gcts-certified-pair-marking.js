// Experimental sound lifted marking. The finite-core proof is independent of learned rules.
export function createCertifiedPairMarking(E,tiles,{proofNodes=150,maxTestsPerFailure=6,proofMillis=50,learnBatch=4}={}){
 const orientations=Object.fromEntries(tiles.map(t=>[t,E.tileOrientations(t,E.A2_TILE_LOOPS[t])]));
 const k=p=>p.join(","),add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]);
 const sk=s=>s.sign+":"+s.permutation.join(",");
 const apply=(p,s)=>s.permutation.map(i=>s.sign*p[i]);
 const inv=s=>({sign:s.sign,permutation:[0,1,2].map(i=>s.permutation.indexOf(i))});
 const compose=(a,b)=>({sign:a.sign*b.sign,permutation:a.permutation.map(i=>b.permutation[i])});
 const bySym=Object.fromEntries(tiles.map(t=>[t,new Map(orientations[t].map(o=>[sk(o.symmetry),o]))]));
 const id=p=>`${p.tile}:${p.orientation.index}:${k(p.translation)}`;
 // Encode bounded local A2 coordinates exactly as integers. The proof checks
 // its coordinate bounds before using the encoding; no approximate tests.
 const STRIDE=1048576,enc=p=>p[0]*STRIDE+p[1],dec=x=>{const q=Math.round(x/STRIDE),r=x-q*STRIDE;return [q,r,-q-r]};
 const maxLocal=Math.max(...Object.values(orientations).flatMap(os=>os.flatMap(o=>[...o.occupancy.values()].flatMap(e=>e.point.map(Math.abs)))));
 const templates=Object.values(orientations).flatMap(os=>os.flatMap(o=>[...o.occupancy.values()].map(a=>({prefix:o.tile+":"+o.index+":",anchor:enc(a.point),weight:a.weight,offsets:[...o.occupancy.values()].map(e=>[enc(sub(e.point,a.point)),e.weight])}))));
 const pairCache=new Map();
 function relative(a,b){
  const x=inv(a.orientation.symmetry),o=bySym[b.tile].get(sk(compose(x,b.orientation.symmetry)));
  if(!o)throw Error("Orientation action not closed");
  return {tile:b.tile,index:o.index,delta:apply(sub(b.translation,a.translation),x)};
 }
 function token(a,r){return `${a}|${r.tile}|${r.index}|${k(r.delta)}`}
 function canon(a,b){const ab=relative(a,b),ba=relative(b,a),u=token(a.tile,ab),v=token(b.tile,ba);return {ab,ba,key:u<v?u:v}}
 function makePlacement(tile,index,translation){return {tile,orientation:orientations[tile][index],translation}}
 function pointEntries(p){return [...p.orientation.occupancy.values()].map(e=>[k(add(e.point,p.translation)),e.weight])}
 function proof(pair,budget=proofNodes,ms=proofMillis,priorityPoint=null){
  const sums=new Map(),used=new Set();let checks=0,nodes=0;const start=Date.now();
  const limit=()=>Date.now()-start>ms;
  if(pair.some(p=>p.translation.some(v=>!Number.isSafeInteger(v)||Math.abs(v)+4*maxLocal>=STRIDE/4)))return {status:"unknown",reason:"coordinate-range",nodes,checks};
  const nameOf=p=>p.tile+":"+p.orientation.index+":"+enc(p.translation);
  for(const p of pair){
   const name=nameOf(p);if(used.has(name))return {status:"possible",reason:"duplicate"};used.add(name);
   const tr=enc(p.translation);
   for(const e of p.orientation.occupancy.values()){const x=tr+enc(e.point),v=(sums.get(x)||0)+e.weight;if(v>12)return {status:"impossible",reason:"capacity",nodes,checks};sums.set(x,v)}
  }
  const core=[...sums].filter(([,w])=>w>0&&w<12).map(([x])=>x);
  // Prefer the observed failure point, then points of high occupancy.
  // The order changes cost only, never the completeness of a certificate.
  const pref=priorityPoint?enc(priorityPoint):null;
  core.sort((x,y)=>Number(y===pref)-Number(x===pref)||(sums.get(y)||0)-(sums.get(x)||0));
  const cache=new Map();
  const fits=(t,x)=>{checks++;for(const [d,w] of t.offsets)if((sums.get(x+d)||0)+w>12)return false;return true};
  const candidateName=(t,x)=>t.prefix+(x-t.anchor);
  function domain(x,firstOnly=false){
   if(cache.has(x))return cache.get(x);
   const d=[],remaining=12-(sums.get(x)||0);
   for(const t of templates){if(t.weight>remaining||used.has(candidateName(t,x))||!fits(t,x))continue;d.push(t);if(firstOnly)return d}
   if(!firstOnly)cache.set(x,d);return d;
  }
  // First look for an immediate local certificate; avoid constructing full
  // candidate lists unless a deeper finite-core proof is needed.
  for(const x of core){if(limit())return {status:"unknown",reason:"time",nodes,checks};if(!domain(x,true).length)return {status:"impossible",reason:"dead-point",point:k(dec(x)),nodes,checks};}
  for(const x of core){if(limit())return {status:"unknown",reason:"time",nodes,checks};domain(x);}
  function search(){
   if(nodes>=budget||limit())return null;
   nodes++;let best=null,at=0;
   for(const x of core){if((sums.get(x)||0)===12)continue;const d=cache.get(x).filter(t=>!used.has(candidateName(t,x))&&fits(t,x));if(!d.length)return false;if(!best||d.length<best.length){best=d;at=x}if(best.length===1)break;}
   if(!best)return true;
   for(const t of best){const name=candidateName(t,at);used.add(name);for(const [d,w] of t.offsets){const x=at+d;sums.set(x,(sums.get(x)||0)+w);}
    const r=search();for(const [d,w] of t.offsets){const x=at+d,v=sums.get(x)-w;if(v)sums.set(x,v);else sums.delete(x)}used.delete(name);
    if(r!==false)return r;
   }
   return false;
  }
  const res=search();return {status:res===false?"impossible":res===true?"possible":"unknown",reason:"finite-core",nodes,checks,coreSize:core.length};
 }

 const rules=new Map(tiles.map(t=>[t,new Map()])),certificates=new Map(),tested=new Map();let contacts=new Map(),cache=new Map(),revision=0,prunes=0,proofs=0,unknown=0,possible=0,impossible=0;const pending=new Map();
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
   const preferred=apply(sub(point,p.a.translation),inv(p.a.orientation.symmetry));const cert=proof(fixed,proofNodes,proofMillis,preferred);tested.set(p.key,cert.status);if(cert.status==="unknown"){unknown++;continue}if(cert.status==="possible"){possible++;continue}impossible++;
   // The pair alone, with all other tiles removed, was independently refuted.
   pending.set(p.key,{first:p.a.tile,second:p.ab,reverse:p.ba,proof:cert});
  }
  // Activate in batches to limit graph rebuilds. A certificate already
  // witnessed inside the current prefix is retained for later activation,
  // rather than invalidating an in-progress graph or throwing during reset.
  if(pending.size<learnBatch)return null;
  const inside=new Set();for(let i=0;i<context.length;i++)for(let j=0;j<i;j++)inside.add(canon(context[i],context[j]).key);
  for(const [key,cert] of pending){
    if(inside.has(key))continue;
    rules.get(cert.first).set(token(cert.first,cert.second),cert.second);
    rules.get(cert.second.tile).set(token(cert.second.tile,cert.reverse),cert.reverse);
    certificates.set(key,cert);pending.delete(key);added++;
  }
  if(added){revision++;cache.clear();return {revision,added,certificates:certificates.size}}
  return null;
 }
 const api={entries,compatible(p,context,count=true){for(const [x,v] of entries(p)){const old=contacts.get(x);if(old&&old.value!==v){if(count)prunes++;return false}}return true},push,pop,reset(context=[]){contacts=new Map();for(const p of context)push(p)},learn,rememberFrontierFailure(){},frontierCompatible(){return true},score(){return 0},proof,certificates,stats(){return {revision,supportSites:certificates.size,certifiedPairs:certificates.size,pendingCertificates:pending.size,proofs,unknown,possible,impossible,prunes,failures:certificates.size,support:[]}},get revision(){return revision},get contacts(){return contacts}};
 return api;
}
