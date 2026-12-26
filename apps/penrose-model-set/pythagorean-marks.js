// Edges 0,1,2,3 of a positively oriented tile are i-in, j-in, i-out, j-out.
// Measure both copies of a shared edge along the same positive unit vector.
export function edges(t){
  return t.strips.flatMap((strip,index)=>[false,true].map(out=>{
    const side=index+(out?2:0), next=(side+1)%4;
    const from=out?next:side,to=out?side:next;
    const state=out?strip.end:strip.start;
    return {side,out,d:strip.d,state,max:strip.max,p:t.points[from],q:t.points[to],
      key:t.keys[from]+'|'+t.keys[to]};
  })).sort((a,b)=>a.side-b.side);
}
const cache=new WeakMap();
export function marks(t){
  if(!cache.has(t)){
    const sides=edges(t);
    const notches=sides.flatMap(edge=>{
      const pts=profile(edge);
      if(edge.out)pts.reverse();
      return pts.slice(0,-1);
    });
    cache.set(t,{sides,notches});
  }
  return cache.get(t);
}
function along({p,q},u,v=0){
  const dx=q[0]-p[0],dy=q[1]-p[1];
  return [p[0]+dx*u-dy*v,p[1]+dy*u+dx*v];
}
// Schematic, with a wider base and state-dependent position for legibility.
// On the thinnest displayed rhombus, atan(.052/.28) < asin(5/13)/2.
export function profile(edge){
  if(edge.state===null)return [edge.p,edge.q];
  const mid=.385+.23*edge.state/edge.max;
  const points=[edge.p];
  for(const sign of [1,-1]){
    const peak=mid-sign*.105;
    points.push(along(edge,peak-.087),along(edge,peak,.052*sign),along(edge,peak+.087));
  }
  points.push(edge.q);
  return points;
}
export function arrow(edge,size=.09){
  const x=.23+.54*edge.state/edge.max;
  return [along(edge,x-size*.72,size*.72),along(edge,x+size*.6),along(edge,x-size*.72,-size*.72)];
}
export function outline(t,mode){
  return mode==='notches'&&t.strips?marks(t).notches:t.points;
}
export function inside(p,polygon){
  let yes=false;
  for(let k=0,j=polygon.length-1;k<polygon.length;j=k++){
    const a=polygon[k],b=polygon[j];
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;
  }
  return yes;
}
export function drawMarks(ctx,tiles,to,scale,mode,focus){
  if(mode==='plain')return;
  ctx.save();
  ctx.lineCap=ctx.lineJoin='round';
  if(mode==='arrows'){
    const seen=new Set();
    ctx.beginPath();
    for(const tile of tiles)for(const edge of marks(tile).sides){
      if(edge.state===null||seen.has(edge.key))continue;
      seen.add(edge.key);
      const [a,b,c]=arrow(edge,Math.min(.16,Math.max(.075,5.3/scale))).map(to);
      ctx.moveTo(...a);ctx.lineTo(...b);ctx.lineTo(...c);
    }
    ctx.lineWidth=Math.min(2,Math.max(.95,scale*.038));
    ctx.strokeStyle='#122f3c';ctx.stroke();
  }
  if(focus){
    const path=mode==='notches'?profile(focus):[focus.p,focus.q];
    ctx.beginPath();path.forEach((p,k)=>k?ctx.lineTo(...to(p)):ctx.moveTo(...to(p)));
    ctx.lineWidth=3.2;ctx.strokeStyle='#a42c16';ctx.stroke();
    if(mode==='arrows'){
      const [a,b,c]=arrow(focus,Math.min(.16,Math.max(.075,5.3/scale))).map(to);
      ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.lineTo(...c);ctx.stroke();
    }
  }
  ctx.restore();
}
export const explanations={
  plain:'Hiding the marks preserves this arrangement. With no matching rules, each shape can also tile periodically.',
  arrows:'Read each edge along its arrow. A higher label moves the arrowhead farther along the edge. Both neighbors must agree.',
  notches:'Enlarged schematic. A higher label shifts the pair of cuts along the edge. The paper uses tiny cuts with distinct slopes.'
};
export function svgArrows(tiles){
  const seen=new Set(),paths=[];
  for(const tile of tiles)for(const edge of marks(tile).sides){
    if(edge.state===null||seen.has(edge.key))continue;
    seen.add(edge.key);
    paths.push('M'+arrow(edge).map(([x,y])=>x+','+(-y)).join('L'));
  }
  return '<path fill="none" stroke="#122f3c" stroke-width=".035" stroke-linecap="round" stroke-linejoin="round" d="'+paths.join('')+'"/>';
}
export function initialMode(fallback){
  const value=new URL(location.href).searchParams.get('marks');
  return Object.hasOwn(explanations,value)?value:fallback;
}
