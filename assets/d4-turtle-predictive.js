// Experimental finite-valued D4 fixture extension, learned from a 169-tile patch.
// Not certified for all extendable planar tilings. Prediction coordinates scaled by 4.
import {D4TurtleMarking} from "./d4-turtle-marking.js";
export const TURTLE_FIXTURE_RESIDUALS=[
[[[0,0,0,0],[4,-4,0,-4]],[[0,0,12,0],[0,0,0,0],[-2,2,10,2],[-4,4,0,4],[-2,2,2,2]]],
[[[2,-2,-2,-2],[4,-4,0,-4],[2,-2,-6,-2]],[[-2,2,6,2],[4,-4,0,-4],[-2,2,2,2],[-4,4,0,4],[2,-2,-2,-2]]],
[[[2,-2,6,-2],[4,-4,0,-4],[2,-2,2,-2]],[[-4,4,0,4],[-2,2,-6,2],[-2,2,-2,2]]],
[[[-1,1,9,1],[3,-3,-3,-3],[1,-1,7,-1],[-1,1,-3,1],[1,-1,-1,-1]],[[-3,3,3,3],[-1,1,-7,1],[1,-1,-9,-1],[-1,1,1,1],[1,-1,3,-1]]]];
const segments=[[0,10],[2,8],[0,6],[4,12]];
const pv=[[-1,1,-1,-1],[0,2,-1,-1],[1,1,-1,-1],[1,0,0,-1],[2,0,0,0],[2,-1,0,1],[1,-1,1,1],[0,0,1,1],[-1,-1,1,1],[-2,-1,1,0],[-3,-1,1,-1],[-3,0,1,-2],[-2,0,0,-2],[-2,1,-1,-2]];
const pr=[[1,-1,1,1],[1,1,-1,1],[-1,1,1,1],[-1,-1,-1,1]],pf=[[1,-1,-1,1],[-1,-1,1,1],[-1,1,-1,1],[1,1,1,1]];
const plus=(a,b)=>a.map((x,i)=>x+b[i]),minus=(a,b)=>a.map((x,i)=>x-b[i]),times=(a,n)=>a.map(x=>x*n),same=(a,b)=>a.every((x,i)=>x===b[i]),apply=(m,v)=>m.map(r=>r.reduce((s,x,i)=>s+x*v[i],0)/2);
const proj=([x,y,z,w])=>[-x-y,x+w,y-w],gcdP=(a,b)=>b?gcdP(b,a%b):Math.abs(a);
const orientP=(v,k)=>{if(k>=6)v=apply(pf,v);for(let i=0;i<k%6;i++)v=apply(pr,v);return v;};
const localVertices=pv.map((_,j)=>minus(pv[(9-j+14)%14],pv[9]));
const intersect=(a,b)=>a.filter(v=>b.some(w=>same(v,w)));
const intersectAt=(field,k,vs)=>field.set(k,field.has(k)?intersect(field.get(k),vs):vs);
export class PredictiveD4TurtleMarking extends D4TurtleMarking {
 reset(context=[]){this.records=[];this.localCache=new Map();this.stateFields=null;this.resultCache=new Map();this.predictionPrunes=0;this.cacheHits=0;this.predictionChecks=0;super.reset(context);}
 local(p){
  const sym=p.orientation.symmetry,key=JSON.stringify(sym);
  if(!this.localCache.has(key)){
   const vs=super.data({...p,translation:[0,0,0]}).map(e=>e[1]);
   const k=Array.from({length:12},(_,i)=>i).find(i=>localVertices.every((v,j)=>same(orientP(v,i),vs[j])));
   if(k===undefined)throw Error("Predictive D4 orientation mismatch");
   const field=new Map();
   for(const v of vs)intersectAt(field,proj(v).join(),[times(v,4)]);
   for(const [j,[a,b]] of segments.entries()){
    const d=minus(vs[b],vs[a]),n=proj(d).reduce(gcdP,0);
    for(const [side,l] of [[0,-1],[1,n+1]]){
     const z=plus(times(vs[a],4),times(d,4*l/n));
     const values=TURTLE_FIXTURE_RESIDUALS[j][side].map(r=>plus(z,orientP(r,k)));
     if(values.some(v=>!v.every(Number.isInteger)||!same(proj(v),proj(z))))throw Error("Invalid fixture residual "+j+" "+side);
     intersectAt(field,proj(z).map(x=>x/4).join(),values);
    }
   }
   this.localCache.set(key,field);
  }
  return [...this.localCache.get(key)].map(([key,vs])=>[plus(key.split(",").map(Number),p.translation).join(),vs]);
 }
 // Each exact-vertex connected component has its own translation gauge.
 fields(){
  if(this.stateFields)return this.stateFields;
  const fields=new Map();
  for(let i=0;i<this.records.length;i++){
   const [root,d]=this.find(i),shift=times(d,4);
   if(!fields.has(root))fields.set(root,new Map());
   const field=fields.get(root);
   for(const [key,vs] of this.records[i])intersectAt(field,key,vs.map(v=>plus(v,shift)));
  }
  return this.stateFields=fields;
 }
 invalidate(){this.stateFields=null;this.resultCache.clear();}
 compatible(p,context,count=true){
  const id=p.id??p.orientation.index+"@"+p.translation.join();
  if(count)this.checks++;
  let reason=this.resultCache.get(id);
  if(reason!==undefined){if(count)this.cacheHits++;}
  else{
   const roots=super.constraints(p);
   if(!roots)reason=1;
   else{
    reason=0;const local=this.local(p),fields=this.fields();
    if(local.some(([,vs])=>!vs.length))reason=2;
    if(!reason&&roots.size===1){
     const [root,d]=roots.entries().next().value,shift=times(d,4),field=fields.get(root);
     for(const [key,vs] of local){const old=field?.get(key);if(old&&!vs.some(v=>old.some(w=>same(plus(v,shift),w)))){reason=2;break;}}
    }else if(!reason&&roots.size>1){
     const merged=new Map(local);
     for(const [root,d] of roots){const shift=times(d,-4);for(const [key,vs] of fields.get(root)??[]){intersectAt(merged,key,vs.map(v=>plus(v,shift)));if(!merged.get(key).length){reason=2;break;}}if(reason)break;}
    }
   }
   this.resultCache.set(id,reason);if(count)this.predictionChecks++;
  }
  if(count&&reason===1)this.prunes++;
  if(count&&reason===2)this.predictionPrunes++;
  return reason===0;
 }
 push(p){if(!this.compatible(p,[],false))throw Error("Inconsistent predictive placement");super.push(p);this.records.push(this.local(p));this.invalidate();}
 pop(p){this.records.pop();super.pop(p);this.invalidate();}
 stats(){return {...super.stats(),predictionPrunes:this.predictionPrunes,predictionChecks:this.predictionChecks,cacheHits:this.cacheHits};}
}

 // Experimental binary relations, indexed into the endpoint residual arrays.
const CORRELATIONS=[[1,3,[[0,0],[1,1],[2,0],[3,2],[3,3],[1,4],[4,3]]],[2,6,[[0,0],[1,0],[2,1],[1,2],[2,3],[2,4]]],[3,5,[[0,0],[1,1],[2,0],[3,0],[4,1],[1,2]]]];
export class CorrelatedD4TurtleMarking extends PredictiveD4TurtleMarking {
 reset(c=[]){this.relationRecords=[];this.relationCache=new Map();this.relationResults=new Map();this.networks=null;this.correlationPrunes=0;super.reset(c);}
 edges(p){
  const key=JSON.stringify(p.orientation.symmetry);
  if(!this.relationCache.has(key)){
   const vs=super.data({...p,translation:[0,0,0]}).map(e=>e[1]);
   const k=Array.from({length:12},(_,i)=>i).find(i=>localVertices.every((v,j)=>same(orientP(v,i),vs[j])));
   const ends=[];
   for(const [j,[a,b]] of segments.entries()){const d=minus(vs[b],vs[a]),n=proj(d).reduce(gcdP,0);
    for(const [side,l] of [[0,-1],[1,n+1]]){const z=plus(times(vs[a],4),times(d,4*l/n));ends.push([proj(z).map(x=>x/4),TURTLE_FIXTURE_RESIDUALS[j][side].map(r=>plus(z,orientP(r,k)))]);}}
   this.relationCache.set(key,CORRELATIONS.map(([i,j,pairs])=>[ends[i][0],ends[j][0],pairs.map(([a,b])=>[ends[i][1][a],ends[j][1][b]])]));
  }
  return this.relationCache.get(key).map(([a,b,r])=>[plus(a,p.translation).join(),plus(b,p.translation).join(),r]);
 }
 // Queue-based arc consistency; each revision uses small finite domains.
 propagate(field,edges,initial=null){
  const adj=new Map();for(let i=0;i<edges.length;i++)for(const k of edges[i].slice(0,2)){if(!adj.has(k))adj.set(k,[]);adj.get(k).push(i);}
  const queue=initial?Array.from(new Set(initial.flatMap(k=>adj.get(k)??[]))):edges.map((_,i)=>i),pending=new Set(queue);
  for(let head=0;head<queue.length;head++){
   const i=queue[head];pending.delete(i);const [a,b,r]=edges[i],A=field.get(a),B=field.get(b);
   if(!A?.length||!B?.length)return false;
   const allowed=r.filter(([u,v])=>A.some(w=>same(u,w))&&B.some(w=>same(v,w)));
   if(!allowed.length)return false;
   const na=A.filter(u=>allowed.some(([v])=>same(u,v))),nb=B.filter(u=>allowed.some(([,v])=>same(u,v)));
   for(const [k,old,next] of [[a,A,na],[b,B,nb]])if(next.length<old.length){field.set(k,next);for(const e of adj.get(k))if(e!==i&&!pending.has(e)){queue.push(e);pending.add(e);}}
  }
  return true;
 }
 componentNetworks(){
  if(this.networks)return this.networks;
  const networks=new Map();for(const [root,field] of this.fields())networks.set(root,{field:new Map(field),edges:[]});
  for(let i=0;i<this.relationRecords.length;i++){const [root,d]=this.find(i),shift=times(d,4);
   for(const [a,b,r] of this.relationRecords[i])networks.get(root).edges.push([a,b,r.map(([u,v])=>[plus(u,shift),plus(v,shift)])]);}
  for(const n of networks.values())if(!this.propagate(n.field,n.edges))throw Error("Inconsistent stored correlation network");
  return this.networks=networks;
 }
 compatible(p,c,count=true){
  if(!super.compatible(p,c,count))return false;
  const id=p.id??p.orientation.index+"@"+p.translation.join();
  let ok=this.relationResults.get(id);
  if(ok===undefined){
   const roots=super.constraints(p),networks=this.componentNetworks();
   const field=new Map(this.local(p)),edges=this.edges(p);
   for(const [root,d] of roots){const n=networks.get(root),shift=times(d,-4);
    for(const [k,vs] of n.field)intersectAt(field,k,vs.map(v=>plus(v,shift)));
    for(const [a,b,r] of n.edges)edges.push([a,b,r.map(([u,v])=>[plus(u,shift),plus(v,shift)])]);}
   ok=[...field.values()].every(v=>v.length)&&this.propagate(field,edges);
   this.relationResults.set(id,ok);
  }
  if(!ok&&count)this.correlationPrunes++;return ok;
 }
 invalidate(){super.invalidate();this.networks=null;this.relationResults.clear();}
 push(p){super.push(p);this.relationRecords.push(this.edges(p));}
 pop(p){this.relationRecords.pop();super.pop(p);}
 stats(){return {...super.stats(),correlationPrunes:this.correlationPrunes};}
}
