const byId = id => document.getElementById(id);
const replay = byId("which"), method = byId("method"), seek = byId("seek");
const four = "four-braid";
let evidence, cases, frames = [], position = 0, timer = 0;

const moveNames = {r1:"Remove a curl", r2:"Remove a bigon", r3:"Slide a strand across a crossing"};
function switchFrames(drawing, sites) {
  return sites.map((site, i) => ({
    drawing, flips:sites.slice(0,i+1), site,
    text:"Switch crossing "+site+"."
  }));
}

function weavingFrames(record) {
  const steps = [{drawing:record.start, text:"Start at the standard weaving diagram."}];
  steps.push(...switchFrames(record.start,record.sites));
  for(const {move,drawing} of record.steps) {
    const text = moveNames[move[0]]+" at crossing "+move[1]+" of the preceding diagram.";
    steps.push({drawing, site:move[1], text});
  }
  steps.at(-1).text += " The remaining square is the unknot.";
  return steps;
}

function fourBraidFrames(record) {
  const sourceText = ["Start at the eight-crossing diagram of the Turk’s head.",
    "Stabilize the closed braid from three strands to four.",
    "Re-cut the closed braid and apply a braid relation.",
    "Re-cut and commute disjoint generators. The eleven-crossing drawing is ready."];
  const steps = record.source.map((drawing,i)=>({drawing,text:sourceText[i]}));
  steps.push(...switchFrames(record.source.at(-1),record.sites));
  for(const [i,drawing] of record.target.entries()) {
    const text = i===record.target.length-1 ? "Identify the conjugate three-braid as the standard figure-eight." :
      i===record.target.length-2 ? "Destabilize to three strands and use the certified braid identity." :
      "Redraw the closed braid using the certified word equivalence.";
    steps.push({drawing,text});
  }
  return steps;
}

function paint() {
  if(!frames.length)return;
  const canvas=byId("knot"), ctx=canvas.getContext("2d");
  const box=canvas.getBoundingClientRect(), w=box.width,h=box.height;
  if(w<=0||h<=0)return;
  const ratio=Math.min(window.devicePixelRatio||1,2);
  const bw=Math.round(w*ratio), bh=Math.round(h*ratio);
  if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.fillStyle="#ffffff";ctx.fillRect(0,0,w,h);
  const step=frames[position], next=frames[position+1], picture=evidence.drawings[step.drawing];
  const {corners,crossings}=picture;
  const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  const scale=Math.min((w-34)/(maxX-minX+1),(h-26)/(maxY-minY+1));
  const X=x=>w/2+(x-(minX+maxX)/2)*scale;
  const Y=y=>h/2-(y-(minY+maxY)/2)*scale;
  const width=Math.max(1.55,Math.min(5.2,scale*.19));
  const gap=Math.min(width*1.85,scale*.37);
  ctx.strokeStyle="#203c41";ctx.lineWidth=width;ctx.lineJoin="round";ctx.lineCap="round";
  ctx.beginPath();
  corners.forEach(([x,y],i)=>i?ctx.lineTo(X(x),Y(y)):ctx.moveTo(X(x),Y(y)));
  ctx.closePath();ctx.stroke();
  const flipped=new Set(step.flips);
  for(const [i,[x,y,axis]] of crossings.entries()){
    const overH=(axis==="h")!==flipped.has(i), cx=X(x),cy=Y(y);
    ctx.fillStyle="#ffffff";ctx.fillRect(cx-gap,cy-gap,gap*2,gap*2);
    ctx.beginPath();ctx.moveTo(cx-(overH?gap:0),cy-(overH?0:gap));
    ctx.lineTo(cx+(overH?gap:0),cy+(overH?0:gap));ctx.stroke();
  }
  if(next?.site!==undefined) {
    const [x,y]=crossings[next.site];
    ctx.strokeStyle="#aa4828";ctx.lineWidth=Math.max(1.3,width*.54);
    ctx.beginPath();ctx.arc(X(x),Y(y),Math.min(scale*.46,Math.max(6,gap+2)),0,2*Math.PI);ctx.stroke();
  }
  canvas.setAttribute("aria-label","Closed planar knot with "+crossings.length+" crossings. "+step.text);
}

function stop(){clearInterval(timer);timer=0;byId("play").textContent="Play";}
function update() {
  const end=frames.length-1;
  byId("event").textContent=frames[position].text;
  const next=frames[position+1];
  byId("next").textContent=next?.site!==undefined?"Ring marks crossing "+next.site+" for the next move.":"";
  seek.max=end;seek.value=position;
  byId("prev").disabled=position===0;byId("advance").disabled=position===end;
  byId("position").value=position+" / "+end;
  const url=new URL(location.href);
  url.searchParams.set("case",replay.value);
  if(replay.value===four)url.searchParams.delete("method");else url.searchParams.set("method",method.value);
  if(position)url.searchParams.set("step",position);else url.searchParams.delete("step");
  byId("permalink").href=url.href;
  history.replaceState(null,"",url);
  if(position===end)stop();
  paint();
}
function select(start=0) {
  stop();
  const isFour=replay.value===four;
  byId("method-field").hidden=isFour;
  if(isFour){
    frames=fourBraidFrames(evidence.fourBraid);
    byId("notes").textContent="Sites 0, 1 and 6 refer to the eleven-crossing word. The endpoint verifier checks the source, the three switches and the braid equivalences to the figure-eight.";
  }else{
    const record=cases.get(replay.value).get(method.value);
    frames=weavingFrames(record);
    byId("notes").textContent=record.sites.length+" crossing changes on the starting diagram, followed by "+
      record.steps.length+" Reidemeister moves. Crossing indices in a Reidemeister move refer to the diagram immediately before it.";
  }
  byId("paper").href="manuscripts.html#"+(isFour?"three-braids":"slice-genus");
  position=Number.isSafeInteger(start)?Math.max(0,Math.min(start,frames.length-1)):0;
  update();
}
replay.onchange=()=>select();
method.onchange=()=>select();
seek.oninput=()=>{stop();position=Number(seek.value);update();};
byId("prev").onclick=()=>{stop();if(position>0)position--;update();};
byId("advance").onclick=()=>{stop();if(position<frames.length-1)position++;update();};
byId("play").onclick=()=>{
  if(timer){stop();return;}
  if(position===frames.length-1){position=0;update();}
  byId("play").textContent="Pause";
  timer=setInterval(()=>{position++;update();},850);
};
new ResizeObserver(paint).observe(byId("knot"));
async function init(){
  const response=await fetch("learned-reidemeister/weaving-moves.json");
  if(!response.ok)throw Error("Could not load the published move lists.");
  evidence=await response.json();cases=new Map();
  replay.replaceChildren(new Option("Eight-crossing Turk’s head to figure-eight",four));
  for(const record of evidence.reductions){
    const key=record.p+"-"+record.q;
    if(!cases.has(key)){
      cases.set(key,new Map());
      replay.add(new Option("Weaving knot · "+record.p+" strands, "+record.q+" repeats",key));
    }
    cases.get(key).set(record.method,record);
  }
  const params=new URLSearchParams(location.search),chosen=params.get("case");
  replay.value=cases.has(chosen)?chosen:four;
  method.value=params.get("method")==="gcts"?"gcts":"euclidean";
  select(Number(params.get("step")));
  replay.disabled=false;seek.disabled=false;byId("play").disabled=false;
}
init().catch(error=>{const el=byId("replay-error");el.hidden=false;el.textContent=error.message;byId("event").textContent="Replay unavailable.";});
