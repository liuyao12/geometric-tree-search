import {applyMove,bounds,checkedGrid,search,verify,visits} from "./lattice-search.mjs";
import {draw} from "./lattice-draw.mjs";

const $=id=>document.getElementById(id);
const names={"0_1":"Unknot","3_1":"Trefoil","4_1":"Figure-eight","5_1":"Cinquefoil","5_2":"Three-twist knot","6_1":"Stevedore"};
const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,"");
const cleanId=s=>s.replace(/([an])_/,"$1");
let catalogue=[], byName=new Map(), start=null, chosen=null, evidence, best, upper;
let frame=null, iterator=null, mode="idle", replaying=false, view="space";
let clock=0, tick=0, transition=0, counted=0, backtracks=0, seedUsed=17, runLimits=null;
let yaw=.49, drag=null;
const reduced=matchMedia("(prefers-reduced-motion: reduce)");

function message(error="") {$("error").hidden=!error;$("error").textContent=error;}
function storageUrl(id) {
  const url=new URL(location.href);
  if(id) url.searchParams.set("knot",cleanId(id)); else url.searchParams.delete("knot");
  history.replaceState(null,"",url);
}
function listMatches() {
  const term=norm($("find").value), list=$("matches");
  const candidates=catalogue.filter(([id,,,,dt])=>!term ||
    [id,dt,names[id]].some(s=>s&&norm(s).includes(term))).slice(0,22);
  list.replaceChildren(...candidates.map(([id])=>{
    const op=document.createElement("option");op.value=cleanId(id);op.label=names[id]??cleanId(id);return op;
  }));
}
function load(g,id=null,sig=null) {
  const b=bounds(g,sig,id!==null && id!=="0_1"); verify(g,b.traversal);
  stopClock();iterator=null;mode="idle";replaying=false;start=g;chosen=id;
  evidence=b;best=b.traversal;upper=best.sites.length;counted=backtracks=0;runLimits=null;
  const name=id?(names[id]??cleanId(id)):"Custom grid";
  $("name").textContent=name;$("grid-size").textContent=(id?cleanId(id)+"  /  ":"")+"Grid size "+g.n;
  $("board").setAttribute("aria-label",name+" on a size "+g.n+" lattice");
  $("xs").value=g.x.map(x=>x+1).join(", ");$("os").value=g.o.map(x=>x+1).join(", ");
  $("find").value=id?cleanId(id):"";storageUrl(id);message();
  $("log").replaceChildren();addLog("Starting grid · "+g.n+" rows, "+visits(g).length/2+" planar crossings.");
  show({kind:"ready",g,depth:0,spent:0});report();buttons();
}
function lookup(text) {
  const item=byName.get(norm(text));
  if(!item) { message("Choose a listed table ID or enter the X and O columns below.");return; }
  try {load(checkedGrid(item[1],item[2]),item[0],item[3]);} catch(e){message(e.message);}
}
function parseColumns(text) {
  const s=text.trim().replace(/^\[(.*)\]$/,"$1");
  if(!/^\d+(?:[\s,]+\d+)*$/.test(s)) throw Error("Use whole column numbers separated by spaces or commas.");
  return s.split(/[\s,]+/).map(v=>Number(v)-1);
}
function setting(id) {
  const el=$(id),v=el.valueAsNumber;
  if(!el.checkValidity()||!Number.isInteger(v)) throw Error("Check the "+el.parentElement.firstChild.textContent.toLowerCase()+" setting.");
  return v;
}
function report() {
  const exact=evidence.lower===upper;
  $("verdict").textContent=exact?"Exact · "+upper:"Between "+evidence.lower+" and "+upper;
  const reasons=[];
  if(evidence.diagramBound>0 && evidence.diagramBound===evidence.lower)
    reasons.push("Writhe "+evidence.writhe+" and "+plural(evidence.circles,"Seifert circle")+" give lower bound "+evidence.lower+".");
  else if(evidence.signature!==null && Math.abs(evidence.signature)/2===evidence.lower && evidence.lower>0)
    reasons.push("KnotInfo signature "+evidence.signature+" gives lower bound "+evidence.lower+".");
  else if(evidence.fox) reasons.push("A nonconstant Fox coloring modulo "+evidence.fox.prime+" proves nontriviality.");
  else if(evidence.cataloguedPrime) reasons.push("KnotInfo lists this knot as prime, giving lower bound 1.");
  else if(upper>0) reasons.push("No positive lower bound was established here.");
  reasons.push(best.kind==="grid"?"A checked grid path uses "+plural(upper,"crossing change")+".":"A checked traversal uses "+plural(upper,"crossing change")+".");
  $("evidence").textContent=reasons.join(" ");
}
function plural(n,word){return n+" "+word+(n===1?"":"s");}
function buttons() {
  const busy=mode==="run"||mode==="fast", active=!!iterator;
  $("run").disabled=!start;
  $("run").textContent=busy?"Pause":mode==="pause"?(replaying?"Resume replay":"Resume search"):mode==="done"?"Run again":"Run search";
  $("step").disabled=!start||busy||mode==="done";
  $("finish").disabled=!start||mode==="fast"||mode==="done"||replaying;
  $("replay").disabled=!best||busy||(active&&replaying);
  $("save").disabled=!best;
}
function stopClock(){cancelAnimationFrame(tick);tick=0;clock=0;}
function addLog(text,kind="") {
  const log=$("log"),li=document.createElement("li");li.textContent=text;li.className=kind;
  log.prepend(li);if(log.childElementCount>80)log.lastElementChild.remove();
}
function moveName(m) {
  if(m.kind==="d")return "Contract the "+(m.b===0?"X":"O")+" corner in row "+(m.a+1);
  return (m.kind==="x"?"Change crossing":"Exchange")+" at "+(m.a===0?"rows ":"columns ")+(m.b+1)+" and "+(m.b+2);
}
function describe(e) {
  switch(e.kind) {
    case "ready":return ["Ready","Run the search to watch it build a grid proof."];
    case "pass":return ["New pass","Allow "+plural(e.k,"crossing change")+" and "+plural(e.pass,"exchange")+" between contractions."];
    case "move":return [e.move.kind==="x"?"Crossing change":e.move.kind==="e"?"Exchange":"Contraction",moveName(e.move)+"."];
    case "back":return ["Backtrack","Undo: "+moveName(e.move).toLowerCase()+". "+e.reason];
    case "witness":return ["Witness","Reached the elementary square. Looking for a cheaper path."];
    case "done":return ["Finished",e.ending==="square"?"The grid path reached the elementary square and meets the lower bound.":
      e.ending==="budget"?"Node limit reached. The best checked witness is available to replay.":
      e.ending==="lowcap"?"The crossing-change limit is below the lower bound. The traversal witness is available.":
      "Bounded grid passes exhausted. The best checked witness is available to replay."];
    case "replayStart":return ["Witness replay",best.kind==="grid"?"Replay the verified moves from the original grid.":"Replay the switches on the original diagram."];
    case "flip":return ["Crossing change","Lift the horizontal strand at row "+(Math.floor(e.site/start.n)+1)+", column "+(e.site%start.n+1)+"."];
    case "proofEnd":return ["Verified",best.kind==="grid"?"The last grid is the elementary square.":"Every crossing is first met "+(best.over?"over":"under")+". This traversal proves the unknot."];
    default:return ["Search",""];
  }
}
function show(e,quiet=false) {
  frame=e;transition=performance.now();
  const [kind,detail]=describe(e);
  if(e.nodes!==undefined) {counted=e.nodes;backtracks=e.backs;}
  $("nodes").textContent=counted.toLocaleString();$("backs").textContent=backtracks.toLocaleString();
  $("spent").textContent=e.spent;
  $("event-type").textContent=kind;$("move-text").textContent=detail;
  $("event-type").parentElement.dataset.kind=e.kind;
  if(!quiet && e.kind!=="ready")addLog(kind+" · "+detail,e.kind);
  paint();
}
function paint(now=performance.now()) {
  if(!frame)return;
  const span=mode==="fast"||reduced.matches?0:Math.min(300,Number($("speed").value)*.8);
  const t=span?Math.min(1,Math.max(0,(now-transition)/span)):1;
  draw($("board"),frame,view,t*t*(3-2*t),yaw);
}
function startSearch() {
  stopClock();
  try {runLimits={seed:setting("seed"),maxChanges:setting("budget"),nodeCap:setting("nodes-max")};}
  catch(e){message(e.message);return false;}
  seedUsed=runLimits.seed;message();best=evidence.traversal;upper=best.sites.length;
  report();counted=backtracks=0;replaying=false;iterator=search(start,runLimits,evidence);
  $("log").replaceChildren();addLog("Run started · seed "+seedUsed+".");
  return true;
}
function* witnessFrames(proof) {
  let g=start,spent=0,depth=0,flipped=new Set();
  yield {kind:"replayStart",g,spent,depth};
  if(proof.kind==="grid") {
    for(const m of proof.moves) {
      const from=g;g=applyMove(g,m);spent+=Number(m.kind==="x");
      yield {kind:"move",g,from,move:m,depth:++depth,spent};
    }
  } else for(const site of proof.sites) {
    flipped=new Set(flipped).add(site);yield {kind:"flip",g,site,flipped,depth:++depth,spent:++spent};
  }
  return {kind:"proofEnd",g,depth,spent,flipped};
}
function advance(quiet=false) {
  const {value:e,done}=iterator.next();
  if(e.proof) {
    upper=verify(start,e.proof);best=e.proof;report();
  }
  if(done) {iterator=null;mode="done";stopClock();}
  if(!quiet||done||e.kind==="witness")show(e);
  else {counted=e.nodes;backtracks=e.backs;}
  if(done)buttons();
  return done;
}
function animate(now) {
  tick=0;
  try {
    if(mode==="fast" && iterator) {
      const until=performance.now()+7;
      while(iterator && performance.now()<until)advance(true);
      $("nodes").textContent=counted.toLocaleString();
      $("backs").textContent=backtracks.toLocaleString();
    } else if(mode==="run" && iterator && now-clock>=Number($("speed").value)) {
      clock=now;advance();
    }
    paint(now);
    if(mode==="run"||mode==="fast"||performance.now()-transition<325)tick=requestAnimationFrame(animate);
  } catch(e){iterator=null;mode="done";message("Search error: "+e.message);buttons();}
}
function schedule(){if(!tick)tick=requestAnimationFrame(animate);}
$("run").onclick=()=>{
  if(mode==="run"||mode==="fast") {mode="pause";buttons();return;}
  if(!iterator && !startSearch())return;
  mode="run";clock=-Infinity;buttons();schedule();
};
$("step").onclick=()=>{
  if(!iterator && !startSearch())return;
  mode="pause";advance();buttons();schedule();
};
$("finish").onclick=()=>{
  if(!iterator && !startSearch())return;
  mode="fast";$("move-text").textContent="Computing remaining branches…";buttons();schedule();
};
$("replay").onclick=()=>{
  stopClock();verify(start,best);iterator=witnessFrames(best);replaying=true;mode="run";clock=-Infinity;
  addLog("Starting witness replay.");buttons();schedule();
};
$("save").onclick=()=>{
  const proof={version:"lattice-unknot-v1",name:chosen,coordinates:"zero-based row and column indices",
    source:{x:start.x,o:start.o},upper:verify(start,best),witness:best,
    lower:{value:evidence.lower,knotInfoSignature:evidence.signature,knotInfoPrime:evidence.cataloguedPrime,fox:evidence.fox,
      writhe:evidence.writhe,seifertCircles:evidence.circles,sliceBennequinBound:evidence.diagramBound},
    searchLimits:runLimits};
  const url=URL.createObjectURL(new Blob([JSON.stringify(proof,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download=(chosen??"custom-grid")+"-witness.json";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
for(const v of ["space","plane"]) $(v).onclick=()=>{
  view=v;$("orbit-note").hidden=view==="plane";$("board").classList.toggle("flat",view==="plane");
  for(const id of ["space","plane"])$(id).setAttribute("aria-pressed",String(id===view));paint();
};
$("board").onpointerdown=e=>{
  if(view==="space"){drag={x:e.clientX,yaw};$("board").setPointerCapture(e.pointerId);}
};
$("board").onpointermove=e=>{if(drag){yaw=drag.yaw+(e.clientX-drag.x)*.009;paint();}};
$("board").onlostpointercapture=()=>{drag=null;};
$("board").onkeydown=e=>{
  if(view==="space" && ["ArrowLeft","ArrowRight"].includes(e.key)){
    e.preventDefault();yaw+=e.key==="ArrowLeft"?-.15:.15;paint();
  }
};
$("find").onfocus=e=>e.target.select();
$("find-form").onsubmit=e=>{e.preventDefault();lookup($("find").value);};
$("find").oninput=listMatches;
document.querySelectorAll("[data-pick]").forEach(b=>b.onclick=()=>lookup(b.dataset.pick));
$("grid-form").onsubmit=e=>{
  e.preventDefault();
  try {load(checkedGrid(parseColumns($("xs").value),parseColumns($("os").value)));}catch(err){message(err.message);}
};
new ResizeObserver(()=>paint()).observe($("board"));
async function init() {
  try {
    const response=await fetch("lattice-catalogue.json");if(!response.ok)throw Error("catalogue download");
    catalogue=await response.json();
    for(const item of catalogue) for(const alias of [item[0],item[4],names[item[0]]])
      if(alias)byName.set(norm(alias),item);
    byName.set("figure8",byName.get("figureeight"));byName.set("unknot",byName.get("01"));
    listMatches();
    if(!start){
      const wanted=new URLSearchParams(location.search).get("knot")??"3_1";
      if(byName.has(norm(wanted)))lookup(wanted);
      else {lookup("3_1");message("That table ID was not found. Showing the trefoil.");}
    }
  } catch {
    if(!start)load(checkedGrid([4,0,1,2,3],[1,2,3,4,0]));
    message("The named catalogue could not load. Custom grid search is available.");
  }
}
init();
