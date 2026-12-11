// Experimental D4 vertex marking. All constraints are translation differences.
// Disconnected contact components retain independent gauges (rollback union-find).
import {A2_TILE_LOOPS,NoA2Marking,a2Transform} from './a2-tiling-engine.js';
const V=[[-1,1,-1,-1],[0,2,-1,-1],[1,1,-1,-1],[1,0,0,-1],[2,0,0,0],[2,-1,0,1],[1,-1,1,1],[0,0,1,1],[-1,-1,1,1],[-2,-1,1,0],[-3,-1,1,-1],[-3,0,1,-2],[-2,0,0,-2],[-2,1,-1,-2]];
const R=[[1,-1,1,1],[1,1,-1,1],[-1,1,1,1],[-1,-1,-1,1]],F=[[1,-1,-1,1],[-1,-1,1,1],[-1,1,-1,1],[1,1,1,1]];
const zero=()=>[0,0,0,0], add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),eq=(a,b)=>a.every((x,i)=>x===b[i]),act=(A,v)=>A.map(r=>r.reduce((s,x,i)=>s+x*v[i],0)/2);
const project=([x,y,z,w])=>[-x-y,x+w,y-w];
const lift=(v,k)=>{if(k>=6)v=act(F,v);for(let i=0;i<k%6;i++)v=act(R,v);return v;};
const base=A2_TILE_LOOPS.turtle, origin=V[9];
const indexed=base.map((_,j)=>sub(V[(9-j+14)%14],origin));
for(let j=0;j<14;j++)if(!eq(project(indexed[j]),sub(base[j],base[0])))throw Error('D4 boundary alignment failed');
export class D4TurtleMarking extends NoA2Marking {
  constructor(){super();this.lateFilter=true;this.cache=new Map();this.reset();}
  reset(context=[]){this.vertices=new Map();this.parent=[];this.weight=[];this.size=[];this.frames=[];this.prunes=0;this.checks=0;for(const p of context)this.push(p);}
  data(p){if(p.tile!=='turtle')throw Error('D4 marking currently supports Turtle only');const sym=p.orientation.symmetry,key=JSON.stringify(sym);if(!this.cache.has(key)){
    const wanted=indexed.map(v=>a2Transform(project(v),sym));const options=Array.from({length:12},(_,k)=>indexed.map(v=>lift(v,k))).filter(vs=>vs.every((v,i)=>eq(project(v),wanted[i])));if(options.length!==1)throw Error('D4 orientation alignment failed: '+key);this.cache.set(key,options[0]);}
    return this.cache.get(key).map(v=>[add(project(v),p.translation).join(','),v]);
  }
  find(i){let d=zero();while(this.parent[i]!==i){d=add(d,this.weight[i]);i=this.parent[i];}return [i,d];}
  constraints(p){const roots=new Map();for(const [key,v] of this.data(p))for(const [i,u] of this.vertices.get(key)??[]){const [root,d]=this.find(i),t=add(d,sub(u,v));if(roots.has(root)&&!eq(roots.get(root),t))return null;roots.set(root,t);}return roots;}
  compatible(p,context,count=true){if(count)this.checks++;const ok=this.constraints(p)!==null;if(!ok&&count)this.prunes++;return ok;}
  push(p){const roots=this.constraints(p);if(!roots)throw Error('Inconsistent D4 placement');const i=this.parent.length,frame={changes:[],keys:[]};this.parent.push(i);this.weight.push(zero());this.size.push(1);
    // t_i - t_root = offset. Unite by size; record exact inverse operations.
    for(const [root,offset] of roots){const [a,d]=this.find(i), [b,e]=this.find(root);if(a===b)continue;const w=add(offset,sub(e,d));if(this.size[a]<=this.size[b]){frame.changes.push([a,b,this.size[b]]);this.parent[a]=b;this.weight[a]=w;this.size[b]+=this.size[a];}else{frame.changes.push([b,a,this.size[a]]);this.parent[b]=a;this.weight[b]=w.map(x=>-x);this.size[a]+=this.size[b];}}
    for(const [key,v] of this.data(p)){if(!this.vertices.has(key))this.vertices.set(key,[]);this.vertices.get(key).push([i,v]);frame.keys.push(key);}this.frames.push(frame);
  }
  pop(){const f=this.frames.pop();if(!f)throw Error('D4 rollback underflow');for(const key of f.keys){const a=this.vertices.get(key);a.pop();if(!a.length)this.vertices.delete(key);}for(const [a,b,size] of f.changes.reverse()){this.parent[a]=a;this.weight[a]=zero();this.size[b]=size;}this.parent.pop();this.weight.pop();this.size.pop();}
  stats(){return {...super.stats(),prunes:this.prunes,checks:this.checks,supportSites:this.vertices.size};}
}
export class CombinedTurtleMarking extends NoA2Marking {
 constructor(straight){super();this.straight=straight;this.d4=new D4TurtleMarking();this.lateFilter=true;}
 compatible(p,c,count=true){return this.straight.compatible(p,c,count)&&this.d4.compatible(p,c,count);}
 reset(c=[]){this.straight.reset(c);this.d4.reset(c);}
 push(p){this.straight.push(p);this.d4.push(p);}
 pop(p){this.d4.pop(p);this.straight.pop(p);}
 score(p){return this.straight.score(p);}
 stats(){return {...this.straight.stats(),d4Prunes:this.d4.prunes,d4Checks:this.d4.checks};}
}
