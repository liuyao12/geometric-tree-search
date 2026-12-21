import {NoA2Marking} from './a2-tiling-engine.js?v=internal-symmetry-1';

// Coordinates use the axial basis, with a counterclockwise vertex loop.
// Subdivide the six long Hexagon edges to include flat boundary sites.
const rays=[[1,0],[1,1],[0,1],[-1,2],[-1,1],[-2,1],[-1,0],[-1,-1],[0,-1],[1,-2],[1,-1],[2,-1]];
function direction([x,y],[u,v]){
  const d=rays.findIndex(([a,b])=>a===u-x&&b===v-y);
  if(d<0)throw Error('Subdivide the edge into primitive steps');
  return d;
}
export function notchMarks(loop){
  const gcd=(a,b)=>b?gcd(b,a%b):a;
  const vertices=loop.flatMap(([x,y],k)=>{
    const [u,v]=loop[(k+1)%loop.length],dx=u-x,dy=v-y;
    const steps=gcd(Math.abs(dx),Math.abs(dy));
    return Array.from({length:steps},(_,i)=>[x+i*dx/steps,y+i*dy/steps]);
  });
  const n=vertices.length;
  const sectors=vertices.map((p,k)=>{
    const next=direction(p,vertices[(k+1)%n]);
    const prev=direction(p,vertices[(k+n-1)%n]);
    const w=(prev-next+12)%12;
    if(![3,4,6,8,9].includes(w))throw Error('Expected a counterclockwise kite-grid tile');
    return {p,d:next,w,unit:w%3===0?3:4};
  });
  return sectors.map(({p,d,w,unit},k)=>{
    const next=sectors[(k+1)%n].w===9, prev=sectors[(k+n-1)%n].w===9;
    if(w===4&&next&&prev)throw Error('Ambiguous mark');
    // Zero denotes an unassigned site, not a third equality class.
    const m=w===4?Number(next)-Number(prev):0;
    return {p,d,w,unit,m};
  });
}
// Compare the angle grids first, then match the single signed scalar.
// Apply at EVERY common boundary point after the usual capacity test.
export function notchFits(a,b){
  return a.unit===b.unit && (a.d-b.d)%a.unit===0 && a.m*b.m>=0;
}


export class NotchMarking extends NoA2Marking {
  constructor(){
    super();
    this.rank=1;
    this.extension=0;
    this.lateFilter=true;
    this.templates=new WeakMap();
    this.cache=new WeakMap();
    this.prunes=0;
    this.reset();
  }
  sites(placement){
    if(this.cache.has(placement))return this.cache.get(placement);
    // The engine normalizes each transformed loop to counterclockwise order.
    const {orientation,translation:[x,y]}=placement;
    if(!this.templates.has(orientation))this.templates.set(orientation,notchMarks(orientation.loop));
    const sites=this.templates.get(orientation).map(site=>{
      const u=x+site.p[0],v=y+site.p[1];
      return [[u,v,-u-v].join(','),site];
    });
    this.cache.set(placement,sites);
    return sites;
  }
  entries(p){
    const marks=new Map();
    for(const [key,site] of this.sites(p))if(site.m)marks.set(key+'|0',site.m);
    return marks;
  }
  conflict(p){
    for(const [key,site] of this.sites(p)){
      const stack=this.contacts.get(key);
      if(stack)for(const other of stack){
        if(!notchFits(site,other))return site.m*other.m<0?'Opposite notch signs':'Incompatible corner angles';
      }
    }
    return null;
  }
  compatible(p,context,count=true){
    if(!this.conflict(p))return true;
    if(count)this.prunes++;
    return false;
  }
  reset(context=[]){
    this.contacts=new Map();
    for(const p of context)this.push(p);
  }
  push(p){
    for(const [key,site] of this.sites(p)){
      if(!this.contacts.has(key))this.contacts.set(key,[]);
      this.contacts.get(key).push(site);
    }
  }
  pop(p){
    for(const [key] of this.sites(p)){
      const stack=this.contacts.get(key);
      stack.pop();
      if(!stack.length)this.contacts.delete(key);
    }
  }
  stats(){return {...super.stats(),frozen:true,prunes:this.prunes};}
}

export function drawNotch(ctx,x,y,m,r){
  ctx.save();
  ctx.beginPath();
  ctx.arc(x,y,r,0,2*Math.PI);
  ctx.fillStyle=m>0?'#1060b6':'#d9332d';
  ctx.fill();
  if(r>=4){
    ctx.strokeStyle='#fff';
    ctx.lineWidth=r*.21;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x-r*.51,y);ctx.lineTo(x+r*.51,y);
    if(m>0){ctx.moveTo(x,y-r*.51);ctx.lineTo(x,y+r*.51);}
    ctx.stroke();
  }
  ctx.restore();
}
