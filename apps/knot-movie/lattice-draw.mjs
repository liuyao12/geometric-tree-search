// Draw the two horizontal levels of the cubic-lattice embedding. At a
// flipped planar crossing the lower strand takes a short rectangular bridge.
const dark="#102c30", mint="#9ce5c8", teal="#56b4af", gold="#ffce78", coral="#ffa398";
const lerp=(a,b,t)=>a+(b-a)*t;

export function draw(canvas,event,view,progress=1,yaw=.49) {
  const ctx=canvas.getContext("2d"),box=canvas.getBoundingClientRect();
  if(!box.width || !box.height) return;
  const ratio=Math.min(2,window.devicePixelRatio||1),w=box.width,h=box.height;
  const bw=Math.round(w*ratio),bh=Math.round(h*ratio);
  if(canvas.width!==bw||canvas.height!==bh) {canvas.width=bw;canvas.height=bh;}
  ctx.setTransform(ratio,0,0,ratio,0,0); ctx.clearRect(0,0,w,h);
  const spatial=view==="space", undo=event.kind==="back", m=event.move;
  const animated=m && event.from && progress<1;
  const g=animated && m.kind==="d" && undo?event.g:animated?event.from:event.g;
  const u=animated?(undo && m.kind==="d"?1-progress:progress):0;
  const elbow=animated && m.kind==="d"?g.elbow(m.a,m.b):null;
  const size=elbow?g.n-u:g.n;
  // At the midpoint of an exchange the two parallel strands project onto
  // the same line. Route the enclosing strand away from the opposite level.
  let detour=-1;
  if(animated && m.kind!=="d") {
    const a=m.a===0?g.x:g.xr,b=m.a===0?g.o:g.or;
    const rank=i=>Math.abs(a[i]-b[i])*g.n+Math.min(a[i],b[i]);
    detour=rank(m.b)>=rank(m.b+1)?m.b:m.b+1;
  }
  const offset=.55*Math.sin(Math.PI*u);
  const rowZ=r=>detour===r&&m?.a===0?-offset:0;
  const colZ=c=>detour===c&&m?.a===1?1+offset:1;
  function map(v,axis) {
    if(!animated) return v;
    if(elbow) {
      const cut=axis===0?m.a:elbow.col, far=axis===0?elbow.farRow:elbow.farCol;
      const end=v===cut?far-Number(far>cut):v-Number(v>cut);
      return lerp(v,end,u);
    }
    if(m.a===axis && (v===m.b||v===m.b+1))
      return lerp(v,2*m.b+1-v,u);
    return v;
  }
  function projection(x,y,z) {
    return spatial?[Math.cos(yaw)*x-Math.sin(yaw)*y,.58*(Math.sin(yaw)*x+Math.cos(yaw)*y)-.815*z]:[x,y];
  }
  const extent=size-1, pad=.6;
  const corners=[];
  for(const x of [-pad,extent+pad])for(const y of [-pad,extent+pad])
    for(const z of [0,spatial?(event.flipped?.size?2.1:1.1):0])corners.push(projection(x,y,z));
  const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  const scale=Math.min((w-32)/(maxX-minX),(h-14)/(maxY-minY));
  function screen(p) {
    const [x,y]=projection(...p);
    return [w/2+(x-(minX+maxX)/2)*scale,h/2+(y-(minY+maxY)/2)*scale];
  }
  function line(a,b,color,lw) {
    ctx.beginPath();ctx.moveTo(...screen(a));ctx.lineTo(...screen(b));
    ctx.lineWidth=lw;ctx.strokeStyle=color;ctx.stroke();
  }
  ctx.lineCap="round";ctx.lineJoin="round";
  for(let k=0;k<g.n;k++) {
    const x=map(k,1),y=map(k,0);
    line([x,-.22,0],[x,extent+.22,0],"#315055",1);
    line([-.22,y,0],[extent+.22,y,0],"#315055",1);
  }
  const focus=undo?coral:gold, pieces=[];
  function active(r,c) {
    if(!m || (!animated && m.kind==="d")) return false;
    if(m.kind==="d")return r===m.a || c===g.elbow(m.a,m.b).col;
    const i=m.a===0?r:c;
    return i===m.b||i===m.b+1;
  }
  // Unit subdivisions give a depth order even where long projected segments overlap.
  function add(a,b,color,layer) {
    const n=Math.max(1,Math.ceil(Math.max(...a.map((v,i)=>Math.abs(v-b[i])))));
    let last=a;
    for(let i=1;i<=n;i++) {
      const next=a.map((v,k)=>lerp(v,b[k],i/n));
      const mid=next.map((v,k)=>(last[k]+v)/2);
      const depth=spatial ? .815*(Math.sin(yaw)*mid[0]+Math.cos(yaw)*mid[1])+.58*mid[2] : layer;
      pieces.push({a:last,b:next,color,depth});
      last=next;
    }
  }
  const flipped=event.flipped??new Set();
  for(let r=0;r<g.n;r++) {
    const y=map(r,0),a=g.x[r],b=g.o[r],from=Math.min(a,b),to=Math.max(a,b);
    const color=active(r,-1)?focus:teal,z=rowZ(r);
    let last=map(from,1);
    for(let c=from+1;c<to;c++) if(flipped.has(r*g.n+c)) {
      const top=event.kind==="flip"&&event.site===r*g.n+c?2*progress:2;
      const layer=top>1?3:1;
      add([last,y,z],[c-.25,y,z],color,0);
      add([c-.25,y,z],[c-.25,y,top],gold,layer);
      add([c-.25,y,top],[c+.25,y,top],gold,layer);
      add([c+.25,y,top],[c+.25,y,z],gold,layer);
      last=c+.25;
    }
    add([last,y,z],[map(to,1),y,z],color,0);
    for(const c of [a,b]) {
      const x=map(c,1);
      if(spatial)add([x,y,z],[x,y,colZ(c)],active(r,c)?focus:"#72b7a7",1);
    }
  }
  for(let c=0;c<g.n;c++) {
    const x=map(c,1);
    add([x,map(g.xr[c],0),colZ(c)],[x,map(g.or[c],0),colZ(c)],active(-1,c)?focus:mint,2);
  }
  pieces.sort((a,b)=>a.depth-b.depth);
  const width=Math.max(2,Math.min(7,scale*.115));
  for(const p of pieces) {
    // Butt-end halos avoid dark seams between contiguous unit subdivisions.
    ctx.lineCap="butt";line(p.a,p.b,dark,width+Math.min(5,width*.9));
    ctx.lineCap="round";line(p.a,p.b,p.color,width);
  }
  if(!spatial) {
    ctx.font="11px ui-monospace, monospace";ctx.fillStyle="#9bb8b3";
    ctx.textAlign="center";ctx.textBaseline="middle";
    for(let i=0;i<Math.round(size);i++) if(size<=15 || i%2===0) {
      ctx.fillText(i+1,...screen([i,-.43,0]));ctx.fillText(i+1,...screen([-.44,i,0]));
    }
  }
}
