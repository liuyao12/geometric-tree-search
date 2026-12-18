// Hat fc0303fc. The drawing follows whole steps. Only endpoints on the
// polygon boundary participate in matching, separately for the two faces.
import {A2_TILE_LOOPS,tileOrientations,NoA2Marking,a2Sub,a2Key,a2Add,a2Transform} from './a2-tiling-engine.js?v=internal-symmetry-1';

const lines = [
  [0,0, 1,1,[0,1,1]],
  [1,1,-1,2,[1,1]],
  [4,1,-2,1,[0,0]],
  [0,6,-1,-1,[0]]
];
const templates = new Map();

export function hatStripeData(symmetry,translation) {
  const {permutation:p,sign} = symmetry;
  const key = sign+':'+p.join();
  let template = templates.get(key);
  if (!template) {
    const flip = Number(p[0]>p[1]) ^ Number(p[0]>p[2]) ^ Number(p[1]>p[2]);
    const segments = [[],[]], boundary = new Map();
    for (const [x,y,dx,dy,faces] of lines) {
      const points = Array.from({length:faces.length+1}, (_,j) => {
        const a=x+j*dx, b=y+j*dy;
        return a2Transform([a,b,-a-b],symmetry);
      });
      faces.forEach((f,j) => {
        const face = f^flip;
        segments[face].push([points[j],points[j+1]]);
        for (const i of [j,j+1]) {
          // (2,2) is the sole interior junction in the original frame.
          if (x+i*dx===2 && y+i*dy===2) continue;
          const point=points[i], k=a2Key(point);
          if (!boundary.has(k)) boundary.set(k,{point,m:0});
          const slot=boundary.get(k);
          if (!face) slot.m++;
        }
      });
    }
    template = {segments,boundary:[...boundary.values()]};
    templates.set(key,template);
  }
  const shift = q => a2Add(q,translation);
  return {
    segments:template.segments.map(side=>side.map(edge=>edge.map(shift))),
    boundary:new Map(template.boundary.map(({point,m})=>[a2Key(shift(point)),m]))
  };
}

// Every marked Hat corner carries one arm per quarter turn. Each incident
// pose gets one bit. A mask is supported if more Hats at this same point
// can complete both face pairs without exceeding any geometric capacity.
let stripeSupports;
function hatBoundarySupports() {
  if (stripeSupports) return stripeSupports;
  const rows=[], local=new Map(), supported=new Set();
  for (const o of tileOrientations('hat',A2_TILE_LOOPS.hat)) {
    const boundary=hatStripeData(o.symmetry,[0,0,0]).boundary;
    const entries=[];
    for(const [key,{point,weight}] of o.occupancy) {
      if(weight===12) continue;
      const front=boundary.get(key)??0;
      const bit=boundary.has(key)?1n<<BigInt(rows.length):0n;
      entries.push({point,weight,front,bit});
      if(!bit) continue;
      const sites=Array.from(o.occupancy.values(),v=>[a2Key(a2Sub(v.point,point)),v.weight]);
      rows.push({sites,weight,front,bit});
    }
    local.set(o.index,entries);
  }
  const used=new Map();
  function visit(start,weight,front,mask) {
    if(front>2 || weight/3-front>2) return;
    if(weight===12) {
      // Every subset can be encountered, in any insertion order.
      for(let s=mask;s;s=(s-1n)&mask) supported.add(s);
      return;
    }
    for(let i=start;i<rows.length;i++) {
      const r=rows[i];
      if(r.sites.some(([k,w])=>(used.get(k)??0)+w>12)) continue;
      for(const [k,w] of r.sites) used.set(k,(used.get(k)??0)+w);
      visit(i+1,weight+r.weight,front+r.front,mask|r.bit);
      for(const [k,w] of r.sites) used.set(k,used.get(k)-w);
    }
  }
  visit(0,0,0,0n);
  return stripeSupports={local,supported};
}

export function stripePairLabels(front,back) {
  const label=(name,n,sign)=>name+'  '+(n?sign+n:'0')+'  ·  '+
    (n===2?'paired':n===1?'needs '+sign+'1':n===0?'empty':'conflict');
  return [label('Front',front,'+'),label('Back',back,'−')];
}

export class HatStripeMarking extends NoA2Marking {
  lateFilter=true;
  cache=new WeakMap();
  totals=new Map();
  prunes=0;
  supports=hatBoundarySupports();
  contributions(p) {
    if(p.tile!=='hat') throw Error('The stripe rule requires Hats only');
    if(!this.cache.has(p)) {
      const entries=this.supports.local.get(p.orientation.index);
      this.cache.set(p,entries.map(({point,front,weight,bit})=>
        [a2Key(a2Add(point,p.translation)),front,weight,bit]));
    }
    return this.cache.get(p);
  }
  compatible(p,context,count=true) {
    for(const [k,m,w,bit] of this.contributions(p)) {
      const old=this.totals.get(k);
      if(!old) continue;
      const [sum,weight,mask]=old;
      // A blank corner cannot share a marked site. A back-only arm is
      // still marked, even though its front value is zero.
      if(!bit && !mask) continue;
      const front=sum+m, back=(weight+w)/3-front;
      if(!bit || !mask || front>2 || back>2 || (mask&bit) ||
         !this.supports.supported.has(mask|bit)) {
        if(count)this.prunes++;
        return false;
      }
    }
    return true;
  }
  change(p,sign) {
    for(const [k,m,w,bit] of this.contributions(p)) {
      const [sum,weight,mask]=this.totals.get(k)??[0,0,0n];
      const u=sum+sign*m,v=weight+sign*w;
      if(!v)this.totals.delete(k);
      else this.totals.set(k,[u,v,mask^bit]);
    }
  }
  reset(ps=[]){this.totals.clear();for(const p of ps)this.push(p)}
  push(p){this.change(p,1)}
  pop(p){this.change(p,-1)}
  stats(){return {...super.stats(),supportSites:this.totals.size,prunes:this.prunes}}
}
