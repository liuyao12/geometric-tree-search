// Hat fc0303fc. The drawing follows whole steps. Only endpoints on the
// polygon boundary participate in matching, separately for the two faces.
import {NoA2Marking,a2Key,a2Add,a2Transform} from './a2-tiling-engine.js?v=internal-symmetry-1';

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

export class HatStripeMarking extends NoA2Marking {
  // Additive counts cannot use the equality cache. Filter each complete
  // point domain before testing for dead points and forced moves.
  lateFilter=true;
  cache=new WeakMap();
  totals=new Map();
  prunes=0;
  contributions(p) {
    if(p.tile!=='hat') throw Error('The stripe rule requires Hats only');
    if(!this.cache.has(p)) {
      const points=hatStripeData(p.orientation.symmetry,p.translation).boundary;
      // The second number is the ordinary geometric weight, not a marking.
      const values=[];
      for(const {point,weight} of p.orientation.occupancy.values()){
        const k=a2Key(a2Add(point,p.translation));
        if(points.has(k)) values.push([k,points.get(k),weight]);
      }
      this.cache.set(p,values);
    }
    return this.cache.get(p);
  }
  compatible(p,context,count=true) {
    for(const [k,m,w] of this.contributions(p)) {
      const [sum,weight]=this.totals.get(k)??[0,0];
      const front=sum+m, arms=(weight+w)/3;
      // A quarter turn carries one arm. At closure the chosen face must
      // have exactly two. Until then enough open quadrants must remain.
      if (arms===4 ? front!==2 : front>2 || front+4-arms<2) {
        if(count)this.prunes++;
        return false;
      }
    }
    return true;
  }
  change(p,sign) {
    for(const [k,m,w] of this.contributions(p)) {
      const [sum,weight]=this.totals.get(k)??[0,0];
      const u=sum+sign*m,v=weight+sign*w;
      if(u<0||u>2||v/3-u>2||v/3-u<0)throw Error('Invalid arm count at '+k);
      if(!v)this.totals.delete(k);
      else this.totals.set(k,[u,v]);
    }
  }
  reset(ps=[]){this.totals.clear();for(const p of ps)this.push(p)}
  push(p){this.change(p,1)}
  pop(p){this.change(p,-1)}
  stats(){return {...super.stats(),supportSites:this.totals.size,prunes:this.prunes}}
}
