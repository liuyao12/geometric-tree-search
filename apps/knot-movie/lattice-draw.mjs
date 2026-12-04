const paper="#102c30", strand="#a4e6d2", gridLine="#29464a";
const trial="#ffce78", rollback="#ffa398";

function movingGrid(event,progress) {
  const move=event.move, undo=event.kind==="back";
  if(!move || !event.from || progress>=1)
    return {g:event.g,size:event.g.n,at:i=>i};
  const contracting=move.kind==="d";
  const g=contracting&&undo?event.g:event.from;
  const t=contracting&&undo?1-progress:progress;
  const elbow=contracting?g.elbow(move.a,move.b):null;
  function at(i,axis) {
    if(elbow) {
      const cut=axis===0?move.a:elbow.col;
      const neighbor=axis===0?elbow.farRow:elbow.farCol;
      const end=i===cut?neighbor-Number(neighbor>cut):i-Number(i>cut);
      return i+(end-i)*t;
    }
    if(move.a===axis && (i===move.b || i===move.b+1))
      return i+(2*move.b+1-2*i)*t;
    return i;
  }
  return {g,size:g.n-(contracting?t:0),at,elbow};
}

// Both the animated search and the witness replay use the same planar
// crossing convention. An underpass is a true break in the drawn strand.
export function draw(canvas,event,progress=1) {
  const ctx=canvas.getContext("2d"),box=canvas.getBoundingClientRect();
  const w=box.width,h=box.height;
  if(!w||!h)return;
  const ratio=Math.min(2,window.devicePixelRatio||1);
  const bw=Math.round(w*ratio),bh=Math.round(h*ratio);
  if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,w,h);
  const {g,size,at,elbow}=movingGrid(event,progress);
  const extent=size-1, scale=Math.min((w-44)/(extent+.65),(h-32)/(extent+.65));
  const left=(w-extent*scale)/2, top=(h-extent*scale)/2+5;
  const width=Math.max(1.7,Math.min(7,scale*.145));
  const halfGap=Math.min(scale*.33,width*1.25+2);
  const xs=g.x.map((_,i)=>left+scale*at(i,1));
  const ys=g.x.map((_,i)=>top+scale*at(i,0));
  function line(x1,y1,x2,y2,color,weight) {
    ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);
    ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.stroke();
  }
  ctx.lineCap="butt";
  for(let i=0;i<g.n;i++) {
    line(xs[i],top-4,xs[i],top+extent*scale+4,gridLine,1);
    line(left-4,ys[i],left+extent*scale+4,ys[i],gridLine,1);
  }

  const rows=g.x.map((col,r)=>({p:ys[r],lo:Math.min(xs[col],xs[g.o[r]]),hi:Math.max(xs[col],xs[g.o[r]]),cuts:[]}));
  const cols=g.xr.map((row,c)=>({p:xs[c],lo:Math.min(ys[row],ys[g.or[c]]),hi:Math.max(ys[row],ys[g.or[c]]),cuts:[]}));
  const switches=[];
  for(let r=0;r<g.n;r++) for(let c=0;c<g.n;c++) {
    const row=rows[r],col=cols[c],x=col.p,y=row.p;
    if(x<=row.lo || x>=row.hi || y<=col.lo || y>=col.hi)continue;
    const site=r*g.n+c;
    const horizontal=event.flipped?.has(site) && !(event.kind==="flip" && event.site===site && progress<.5);
    if(horizontal){col.cuts.push(y);switches.push({x,y});}
    else row.cuts.push(x);
    ctx.fillStyle=paper;
    ctx.fillRect(x-halfGap,y-halfGap,2*halfGap,2*halfGap);
  }
  function drawStrands(lines,axis) {
    for(const [i,s] of lines.entries()) {
      const m=event.move;
      const active=m && (m.kind==="d" ? elbow&&i===(axis===0?m.a:elbow.col) : axis===m.a&&(i===m.b||i===m.b+1));
      const color=active?(event.kind==="back"?rollback:trial):strand;
      const stroke=(a,b)=>{
        if(b<=a)return;
        if(axis===0)line(a,s.p,b,s.p,color,width);
        else line(s.p,a,s.p,b,color,width);
      };
      let start=s.lo;
      for(const cut of s.cuts.sort((a,b)=>a-b)) {
        stroke(start,Math.min(s.hi,cut-halfGap));
        start=Math.max(start,cut+halfGap);
      }
      stroke(start,s.hi);
    }
  }
  ctx.lineCap="round";
  drawStrands(rows,0);drawStrands(cols,1);
  // Highlight the continuous horizontal bridge after a traversal switch.
  for(const {x,y} of switches)line(x-halfGap,y,x+halfGap,y,trial,width);
  ctx.font="11px ui-monospace, monospace";ctx.fillStyle="#afc6c0";
  ctx.textAlign="center";ctx.textBaseline="middle";
  const stride=Math.max(1,Math.ceil(20/scale));
  for(let i=0;i<Math.round(size);i+=stride) {
    ctx.fillText(i+1,left+i*scale,top-13);
    ctx.fillText(i+1,left-16,top+i*scale);
  }
}
