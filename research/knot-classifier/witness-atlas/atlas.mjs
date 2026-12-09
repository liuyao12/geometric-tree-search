import {drawDiagram} from "./diagram.mjs";
import {drawLocalMove, localCaption} from "./local-move.mjs";

const $ = id => document.getElementById(id);
const registry = "https://raw.githubusercontent.com/liuyao12/geometric-tree-search/witness-registry/";
const issueURL = "https://github.com/liuyao12/geometric-tree-search/issues/new";
const records = new Map(), community = new Map(), curatedMovies = new Map();
const fourSwitchTargets = new Map();
const deltaEdgeId = "edge-81b5f9ce126219e08d1598331f337a604e65d539730ca0b6bb81044c202bf03f";
let catalogue, drawings, distances, moonPath, bridgeControl, familyPath, selected, knot, movie, moves = [], step = 0, timer, loadSerial = 0;
let registryStatus = "", points = [], animationFrame = 0, savedEditor = "";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const short = id => id.slice(0, 13);
const knotFor = id => catalogue.knots.find(k => k.id === id);
const seedProofs = id => catalogue.proofs.filter(p => p.start === id);
const formula = (q) => "\\(W(3," + q + ")\\)";
const sourceName = start => typeof start === "string" ?
  (start.startsWith("after:") ? "Endpoint of " + short(start.slice(6)) : start) :
  (start?.braid ? "Closed braid on " + start.strands + " strands (" + start.braid.length + " crossings)" : "Signed planar diagram");
const kindNames = {edge:"Reusable crossing", proof:"Unknotting proof", path:"Knot-to-knot path"};
let mathQueue = Promise.resolve();
function typeset(element) {
  if (window.MathJax?.typesetPromise) {
    mathQueue = mathQueue.then(() => window.MathJax.typesetPromise([element])).catch(() => {});
  }
}
function element(tag, text, className) {
  const el = document.createElement(tag); el.textContent = text;
  if (className) el.className = className;
  return el;
}
function action(text, fn) {
  const b = element("button", text); b.type = "button"; b.onclick = fn; return b;
}
function option(value,text) { return new Option(text,value); }
function showError(message) { $("load-error").textContent = message; $("load-error").hidden = !message; }
async function json(url, options) {
  const r = await fetch(url, options);
  if (!r.ok) throw new Error("Could not load " + new URL(url,location.href).pathname + " (" + r.status + ").");
  return r.json();
}
function rawRecord(record) {
  return Object.fromEntries(["kind","start","credit","source","target","moves"]
    .filter(k => Object.hasOwn(record,k)).map(k => [k,record[k]]));
}
function registryFile(dir, id) {
  if (!/^(edge|proof|path)-[0-9a-f]{64}$/.test(id)) throw Error("Invalid record identifier.");
  return registry + dir + "/" + id + ".json";
}
async function getRecord(id) {
  if (!records.has(id)) {
    if (!community.has(id)) throw Error("This record is absent from the current catalogue.");
    const parsed = await json(registryFile("records",id));
    if (parsed.id !== id) throw Error("The stored record does not match its identifier.");
    records.set(id, parsed);
  }
  return records.get(id);
}
async function expand(sequence, stack = new Set()) {
  const result = [];
  for (const m of sequence) {
    if (m[0] !== "use") { result.push(m); continue; }
    if (stack.has(m[1])) throw Error("Circular edge reference.");
    const edge = await getRecord(m[1]);
    result.push(...await expand(edge.moves, new Set([...stack,m[1]])));
  }
  return result;
}
function moveName(move) {
  if (!move) return "Starting diagram";
  const [op,i] = move;
  const names = {switch:"Switch crossing ",r1:"Remove a curl at crossing ",r2:"Remove a bigon at crossing ",
    r3:"Slide a strand across crossing ",r1up:"Insert a curl near crossing ",r2up:"Insert a bigon near crossing "};
  if (op === "r1up" && i === -1) return "Insert a curl on the circle";
  return (names[op] || op+" ") + i;
}
function stop() {
  clearInterval(timer); timer = null; $("play").textContent = "Play";
}
function paint(previous = null) {
  cancelAnimationFrame(animationFrame);
  animationFrame = 0;
  const canvas = $("drawing"), ghost = $("ghost"), frame = movie?.frames[step];
  const labels = $("labels").checked, nextSite = moves[step]?.[1];
  const picture = frame && movie.drawings[frame.drawing];
  const adjacent = previous !== null && Math.abs(step-previous) === 1;
  const index = adjacent ? Math.min(previous,step) : Math.max(0,step-1);
  const move = moves[index], reverse = adjacent && previous > step;
  const source = movie?.frames[index], sourcePicture = source && movie.drawings[source.drawing];
  const switchMove = move?.[0] === "switch";
  const horizontal = switchMove && sourcePicture &&
    ((sourcePicture.crossings[move[1]][2] === "h") !== source.flips.includes(move[1]));
  const local = $("local-drawing"), model = $("local-model");
  model.hidden = !picture || !move;
  if (!model.hidden) $("local-action").textContent = localCaption(move, reverse);
  $("crossings").textContent = picture ? picture.crossings.length + " crossings in this diagram" : "";
  canvas.setAttribute("aria-label",picture ? $("crossings").textContent + ". " + moveName(moves[step-1]) : "Drawing unavailable");
  function settle() {
    animationFrame = 0;
    ghost.style.opacity = "0";
    canvas.style.opacity = "1";
    points = drawDiagram(canvas,picture,frame?.flips || [],nextSite,labels);
    if (!model.hidden) drawLocalMove(local, move, step > index ? 1 : 0, horizontal);
  }
  if (!picture || !adjacent || reducedMotion.matches) { settle(); return; }
  const old = movie.frames[previous], before = movie.drawings[old.drawing];
  // Switching changes only the overpass. The other moves can have wholly
  // different lattice layouts, so blend those checked drawings separately.
  const switchInPlace = switchMove && old.drawing === frame.drawing;
  points = [];
  if (!switchInPlace) {
    drawDiagram(ghost,before,old.flips,reverse ? null : move[1],labels);
    drawDiagram(canvas,picture,frame.flips,reverse ? move[1] : null,labels);
  }
  const startTime = performance.now();
  function tick(now) {
    const t = Math.min(1, Math.max(0,(now-startTime)/960));
    if (t === 1) { settle(); return; }
    const smooth = t*t*(3-2*t), phase = reverse ? 1-smooth : smooth;
    drawLocalMove(local, move, phase, horizontal);
    if (switchInPlace) {
      ghost.style.opacity = "0";
      canvas.style.opacity = "1";
      drawDiagram(canvas,sourcePicture,source.flips,move[1],labels,{site:move[1],progress:phase});
    } else {
      ghost.style.opacity = String(1-smooth);
      canvas.style.opacity = String(smooth);
    }
    animationFrame = requestAnimationFrame(tick);
  }
  tick(startTime);
}
function update(previous = null) {
  const n = moves.length;
  $("seek").value = step; $("position").textContent = step + " / " + n;
  $("prev").disabled = !step; $("next").disabled = step >= n;
  $("step-name").textContent = moveName(moves[step-1]);
  $("step-hint").textContent = step < n ? "Next move: " + moveName(moves[step]) + "." :
    {proof:"Endpoint: one crossing-free circle.", path:"The final diagram matches the specified target.",
      edge:"Endpoint: this labelled diagram can start another certificate."}[selected.kind];
  const list = $("move-list");
  list.querySelector("[aria-current]")?.removeAttribute("aria-current");
  list.children[step-1]?.firstChild.setAttribute("aria-current","step");
  const url = new URL(location.href);
  url.search = ""; url.searchParams.set("record",selected.id);
  if (step) url.searchParams.set("step",step);
  const permalink = new URL(url); permalink.hash = ""; $("permalink").href = permalink.href;
  history.replaceState(null,"",url);
  paint(previous);
  if (step >= n) stop();
}
function seek(n, animate = true) {
  if (!selected) return;
  const previous = step;
  step = Math.max(0,Math.min(n,moves.length)); update(animate ? previous : null);
}
function buildSidebar() {
  $("knots").replaceChildren();
  for (const k of catalogue.knots) {
    const b = action("",()=>selectRecord(seedProofs(k.id)[0].id));
    b.dataset.knot = k.id; b.setAttribute("aria-label","Three-strand weave with "+k.q+" repeats");
    b.append(element("span",formula(k.q)),element("small",seedProofs(k.id).length+" proofs"));
    $("knots").append(b);
  }
  typeset($("knots"));
  $("start").replaceChildren(...catalogue.knots.map(k=>option(k.id,k.q+" repeats"+(k.alias?" · "+k.alias:""))));
  $("seed-count").textContent = catalogue.proofs.length+" proofs on "+catalogue.knots.length+" knots";
}
function showDistanceCatalogue() {
  const counts = Object.values(distances.knots);
  const exact = Object.values(distances.edges).filter(d => d.lower === 1 && d.upper === 1).length;
  const pairs = counts.length * (counts.length - 1) / 2;
  const explanation = new Set(counts).size === counts.length
    ? "The " + counts.length + " catalogue knots have different determinants, distinguishing all " + pairs + " pairs. " : "";
  $("seed-distances").textContent = explanation + "For " + exact + " reusable crossing records the endpoint determinants differ. The switch therefore realizes the exact distance of one.";
  const list = $("knot-determinants");
  list.replaceChildren(...catalogue.knots.map(k =>
    element("li", "\\(\\det W(3," + k.q + ")=" + distances.knots[k.id] + "\\)")));
  typeset(list);
  const example = distances.example.record;
  const watch = $("watch-pair");
  watch.href = "?record=" + encodeURIComponent(example.id) + "#catalogue";
  $("watch-moon-path").href = "?record=" + encodeURIComponent(moonPath.record.id) + "#catalogue";
  $("watch-bridge-control").href = "?record=" + encodeURIComponent(bridgeControl.record.id) + "#catalogue";
  for (const [id, path] of fourSwitchTargets) {
    const prefix = path.unknotStep === undefined ? "watch-" : "watch-via-unknot-";
    $(prefix+path.namedTarget).href = "?record=" + encodeURIComponent(id) + "#catalogue";
  }
}
function populateSelector() {
  for (const b of $("knots").children) b.setAttribute("aria-pressed",String(b.dataset.knot === knot?.id));
  const sel = $("witness"); sel.replaceChildren();
  if (knot) {
    for (const [i,p] of seedProofs(knot.id).entries()) sel.add(option(p.id,(i+1)+" · sites "+p.sites.join(", ")));
    $("start").value = knot.id;
    $("site").max = 2*knot.q-1;
  }
  if (![...sel.options].some(o => o.value === selected.id)) sel.add(option(selected.id,kindNames[selected.kind]));
  sel.value = selected.id; sel.disabled = sel.options.length<2;
}
function recordCaption() {
  $("record-type").textContent = kindNames[selected.kind];
  const start = knot ? formula(knot.q) : sourceName(selected.start);
  let heading = start;
  if (selected.id === deltaEdgeId) heading = "\\(12\\mathrm n430\\) to \\(8_{12}\\)";
  if (selected.kind === "path") {
    const target = knotFor(selected.target);
    heading = selected.id === distances.example.record.id ? "Cinquefoil to trefoil" :
      start + " to " + (target ? formula(target.q) : sourceName(selected.target));
    if (selected.id === moonPath.record.id) heading = "\\(4_1 \\mathbin{\\#} 4_1\\) to \\(8_{16}\\)";
    if (selected.id === bridgeControl.record.id) heading = "\\(8_{18}\\) to the figure-eight";
    if (selected.id === familyPath.record.id) heading = "\\(8_{18}\\) to \\(10_{17}\\) through the unknot";
    if (fourSwitchTargets.has(selected.id)) {
      const path = fourSwitchTargets.get(selected.id);
      heading = "\\(8_{18}\\) to \\(8_{" + path.namedTarget.split("_")[1] + "}\\)";
      if (path.unknotStep !== undefined) heading += " through the unknot";
    }
  }
  $("current-knot").textContent = heading; typeset($("current-knot"));
  if (knot && selected.kind === "proof" && !community.has(selected.id)) {
    const upper = Math.min(...seedProofs(knot.id).map(p=>p.switches));
    const bounds = upper === knot.lower ? "\\(u="+upper+"\\)" : "\\("+knot.lower+"\\leq u\\leq "+upper+"\\)";
    $("bound").replaceChildren(document.createTextNode(selected.switches+" crossing changes in this witness. Ordinary unknotting number: "+bounds+". "));
    const a=element("a","Proof of the bounds"); a.href=knot.lower_source; $("bound").append(a); typeset($("bound"));
  } else if (fourSwitchTargets.has(selected.id)) {
    const path = fourSwitchTargets.get(selected.id);
    const throughUnknot = path.unknotStep !== undefined;
    $("bound").textContent = "Ordinary Gordian distance \\(3\\leq d_G\\leq4\\). " + (throughUnknot
      ? "This four-switch upper witness passes through a crossing-free circle at frame \\(" + path.unknotStep +
        "\\). Every switch is on an eight-crossing drawing. "
      : "All four switches occur on the same fifteen-crossing drawing. Four is optimal among single drawings with at most sixteen crossings. ");
    const proof = element("a", throughUnknot ? "Lower bound and census for separate drawings" : "Lower bound and single-drawing census");
    proof.href = "../learned-reidemeister/moon-table.html#" + (throughUnknot ? "independent-fifteen" : "sixteen");
    $("bound").append(proof);
    typeset($("bound"));
  } else if (selected.id === familyPath.record.id) {
    $("bound").textContent = "Exact Gordian distance \\(d_G=3\\). The first two switches use a stored unknotting proof. An unmarked GCTS search supplied the last switch. ";
    const proof = element("a","Family and lower-bound proof");
    proof.href = "../learned-reidemeister/moon-table.html#rational-family";
    $("bound").append(proof);
    typeset($("bound"));
  } else if (selected.id === bridgeControl.record.id) {
    $("bound").textContent = "Exact Gordian distance \\(d_G=3\\). The replay uses three crossing changes. " +
      "The signed sixth-root obstruction rules out paths with two or fewer. ";
    const proof = element("a","Read the shortest-distance proof");
    proof.href = "../learned-reidemeister/moon-table.html#target-search";
    $("bound").append(proof);
    typeset($("bound"));
  } else if (selected.id === moonPath.record.id) {
    const o = moonPath.obstruction;
    $("bound").textContent = "Exact Gordian distance \\(d_G=" + o.lower + "\\). The two switches pass through the figure-eight knot. " +
      "The Alexander colouring dimensions \\(" + o.start.colouring_dimension + "\\) and \\(" + o.end.colouring_dimension + "\\) rule out a shorter path. ";
    const proof = element("a","Why two switches are necessary");
    proof.href = "#moon-obstruction";
    proof.onclick = () => {$("moon-obstruction").open = true;};
    $("bound").append(proof);
    typeset($("bound"));
  } else if (selected.distance || distances.edges[selected.id]) {
    const d = selected.distance || distances.edges[selected.id];
    const exact = d.lower === d.upper;
    const value = exact ? "d_G=" + d.upper : d.lower + "\\leq d_G\\leq " + d.upper;
    $("bound").textContent = (exact ? "Exact Gordian distance " : "Certified bounds ") + "\\(" + value + "\\). " +
      "The endpoint determinants are \\(" + d.source_determinant + "\\) and \\(" + d.target_determinant + "\\). " +
      "The replay uses " + selected.switches + (selected.switches === 1 ? " crossing change." : " crossing changes.");
    typeset($("bound"));
  } else {
    $("bound").textContent = selected.switches+" crossing change"+(selected.switches===1?"":"s")+
      (selected.kind==="edge"?" between checked diagrams.":" to the unknot.");
  }
  $("credit").textContent = "Credit: "+selected.credit;
  $("endpoint-section").hidden = selected.kind === "proof";
  $("endpoint-title").textContent = selected.kind === "edge" ? "Exact endpoint and crossing reference" : "Starting diagram and checked target";
  const endpoint = selected.kind === "edge" ? {use:["use",selected.id], continue_from:"after:"+selected.id, endpoint:selected.target_diagram}
    : {start:selected.start, target:selected.target, endpoint:selected.target_diagram};
  $("endpoint-data").textContent = JSON.stringify(endpoint,null,2);
  if (typeof selected.source==="string" && /^https?:\/\//i.test(selected.source)) {
    const a=element("a","Source");a.href=selected.source;$("credit").append(" · ",a);
  }
  $("move-list").replaceChildren(...moves.map((m,i)=>{
    const item=document.createElement("li");item.append(action(moveName(m),()=>{stop();seek(i+1);}));return item;
  }));
  const links=$("edge-links");links.replaceChildren();
  for (const id of selected.dependencies || []) {
    const a=element("a","View reused crossing "+short(id));a.href="?record="+encodeURIComponent(id);
    a.onclick=e=>{e.preventDefault();selectRecord(id);};links.append(a," ");
  }
  if (selected.kind === "edge") {
    const uses=catalogue.proofs.filter(p=>p.dependencies.includes(selected.id)).length+
      [...community.values()].filter(r=>r.dependencies?.includes(selected.id)).length;
    links.append(document.createTextNode("Referenced by "+uses+" catalogue witness"+(uses===1?"":"es")+". ID: "+selected.id));
  }
  $("use-record").textContent = selected.kind==="edge"?"Reuse this crossing":"Use in a contribution";
  $("save-record").textContent = {edge:"Download crossing", proof:"Download proof", path:"Download path"}[selected.kind];
  $("continue-edge").disabled=selected.kind!=="edge";
  $("make-proof").disabled = selected.kind === "edge";
}
async function selectRecord(id, initial = 0) {
  const serial=++loadSerial;stop();showError("");
  try {
    const r=await getRecord(id), sequence=await expand(r.moves);
    let visual=null;
    if (drawings.paths[id]) visual={frames:drawings.paths[id],drawings:drawings.drawings};
    else if (curatedMovies.has(id)) visual = curatedMovies.get(id);
    else if (community.get(id)?.movie) {
      try {visual=await json(registryFile("movies",id));} catch {visual=null;}
    }
    if (serial!==loadSerial) return;
    selected=r; moves=sequence; knot=knotFor(r.start); movie=visual;
    populateSelector();recordCaption();renderLibrary();
    $("frame-message").hidden=!!movie;
    $("frame-message").textContent=movie?"":"This record passed the move checker. Its lattice drawings are unavailable; the move list can still be replayed.";
    $("seek").max=moves.length;$("seek").disabled=!moves.length;$("play").disabled=!moves.length;
    seek(Number.isSafeInteger(initial)?initial:0,false);
  } catch(e) {if(serial===loadSerial)showError(e.message);}
}
function renderLibrary() {
  if (!catalogue) return;
  const mode=$("collection").value, box=$("records");box.replaceChildren();
  const k=knot||knotFor($("start").value)||catalogue.knots[0];
  const list=mode==="local" ? catalogue.edges.filter(r=>r.start===k.id) :
    [...community.values()].filter(r=>mode==="all"||mode===r.kind);
  $("registry-status").textContent=mode==="local" ?
    list.length+" reusable first crossings for the weave with "+k.q+" repeats. "+registryStatus : registryStatus;
  if (!list.length && mode!=="local") box.textContent="No matching contributions in the loaded register.";
  for (const record of list) {
    const label=mode==="local"?"Crossing "+record.moves[0][1] :
      kindNames[record.kind]+" · "+(record.start_name||sourceName(record.start))+
      (record.kind === "path" && record.target_name ? " to " + record.target_name : "")+" · "+record.credit;
    box.append(action(label,async()=>{await selectRecord(record.id);$("catalogue").scrollIntoView();}));
  }
}
async function refresh() {
  $("refresh").disabled=true;
  try {
    const response=await fetch(registry+"index.json?v="+Date.now(),{cache:"no-store"});
    if(!response.ok) throw Error("The registry returned "+response.status);
    const index=await response.json();
    if(!Array.isArray(index.records))throw Error("Missing record index");
    community.clear();for(const r of index.records)community.set(r.id,r);
    registryStatus=community.size+" checked community record"+(community.size===1?"":"s")+".";
  } catch {registryStatus="The community register could not be loaded. Use Refresh to try again.";}
  $("refresh").disabled=false;renderLibrary();
}
function draft(kind,start,operations) {return {kind,start,credit:$("by").value.trim(),moves:operations};}
function setEditor(value) {
  $("payload").value=JSON.stringify(value,null,2);$("submit-status").textContent="";
  $("issue-link").hidden=true;savedEditor=$("payload").value;
}
function edit(value) {
  if ($("payload").value.trim() && savedEditor!==$("payload").value && !confirm("Replace the edited witness JSON?"))return;
  setEditor(value);location.hash="contribute";
}
function reuse() {
  if (!selected)return;
  if(selected.kind==="edge") {
    const sample=catalogue.proofs.find(p=>p.dependencies.includes(selected.id));
    if(sample) edit(draft("proof",sample.start,sample.moves));
    else if(selected.target) edit({...draft("path",selected.start,[["use",selected.id]]),target:selected.target});
    else edit(draft("proof",selected.start,[["use",selected.id]]));
  } else {
    const value = draft(selected.kind, selected.start, selected.moves);
    if (Object.hasOwn(selected,"target")) value.target = selected.target;
    edit(value);
  }
}
function payload() {
  const v=JSON.parse($("payload").value);
  if(!v || typeof v!=="object" || !Object.hasOwn(kindNames,v.kind) || !v.start || !Array.isArray(v.moves))
    throw Error("Supply a record kind, a starting diagram and a list of moves.");
  if(v.kind === "path" && !v.target) throw Error("Specify the target diagram for this path.");
  if(v.kind !== "path" && !v.moves.length) throw Error("This kind of witness requires at least one move.");
  v.credit=$("by").value.trim() || v.credit;
  if(typeof v.credit!=="string" || !v.credit.trim())throw Error("Add a contributor credit first.");
  if(new TextEncoder().encode(JSON.stringify(v,null,2)).length>60000)throw Error("The issue intake accepts up to 60,000 bytes of JSON.");
  return JSON.stringify(v,null,2);
}
function notice(text,error=false) {const n=$("submit-status");n.textContent=text;n.dataset.error=String(error);}
function prepare() {
  const a=$("issue-link");a.hidden=true;
  try {
    const body=payload(), data=JSON.parse(body), url=new URL(issueURL);
    let title = "Knot witness: " + kindNames[data.kind] + " · " + sourceName(data.start);
    if (data.kind === "path") title += " to " + sourceName(data.target);
    url.searchParams.set("title",title);
    const withBody=new URL(url);withBody.searchParams.set("body",body);
    if(withBody.href.length<=7500) {
      a.href=withBody.href;notice("Your JSON is ready. Open the prefilled issue, then choose Create on GitHub.");
    } else {
      a.href=url.href;notice("Copy the JSON below, open the issue and paste it into the body before choosing Create.");
    }
    a.hidden=false;
  } catch(e) {notice(e.message,true);}
}
function download() {
  const blob=new Blob([JSON.stringify(rawRecord(selected),null,2)+"\n"],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=element("a","");
  a.href=url;a.download=selected.id+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$("prev").onclick=()=>{stop();seek(step-1);};
$("next").onclick=()=>{stop();seek(step+1);};
$("seek").oninput=()=>{stop();seek(Number($("seek").value),false);};
$("play").onclick=()=>{
  if(timer){stop();return;}
  if(step===moves.length)seek(0,false);
  $("play").textContent="Pause";timer=setInterval(()=>seek(step+1),1450);
};
$("witness").onchange=()=>selectRecord($("witness").value);
$("labels").onchange=()=>paint();$("collection").onchange=renderLibrary;$("refresh").onclick=refresh;
$("save-record").onclick=download;$("use-record").onclick=reuse;$("make-proof").onclick=reuse;
$("start").onchange=()=>{$("site").max=knotFor($("start").value).q*2-1;$("site").value=0;};
$("make-edge").onclick=()=>{
  if (!$("site").reportValidity() || !Number.isInteger($("site").valueAsNumber)) return;
  edit(draft("edge",$("start").value,[["switch",$("site").valueAsNumber]]));
};
$("continue-edge").onclick=()=>{if(selected?.kind==="edge")edit(draft("proof","after:"+selected.id,[]));};
$("make-braid").onclick=()=>edit(draft("edge",{strands:2,braid:[1,1,1]},[["switch",0]]));
$("make-path").onclick=()=>{
  const {start,target,moves} = distances.example.record;
  edit({...draft("path",start,moves),target});
};
$("send").onclick=prepare;
for(const field of [$("payload"),$("by")])field.addEventListener("input",()=>{$("issue-link").hidden=true;notice("");});
$("copy").onclick=async()=>{
  try {await navigator.clipboard.writeText(payload());notice("Copied the submission JSON.");}
  catch(e){notice("Copy unavailable: "+e.message,true);}
};
$("drawing").onclick=e=>{
  if(step!==0 || !knot || !points.length)return;
  const rect=$("drawing").getBoundingClientRect(), x=e.clientX-rect.left,y=e.clientY-rect.top;
  const distances=points.map(([cx,cy])=>Math.hypot(cx-x,cy-y)),nearest=Math.min(...distances);
  if(nearest<=13){$("start").value=knot.id;$("site").value=distances.indexOf(nearest);
    $("step-hint").textContent="Crossing "+$("site").value+" selected for a contribution. Use “Make a single crossing change” below.";}
};
new ResizeObserver(()=>{if(selected)paint();}).observe($("stage"));
reducedMotion.addEventListener("change",()=>{if(selected)paint();});
async function init(){
  const params=new URLSearchParams(location.search),id=params.get("record");
  let targets, viaUnknot;
  [catalogue,drawings,distances,moonPath,bridgeControl,targets,viaUnknot,familyPath] = await Promise.all([json("catalog.json"),json("frames.json"),json("distances.json"),json("moon-path.json"),
    json("../learned-reidemeister/moon-bridge-new-control.json"),json("moon-four-paths.json"),json("moon-eight-paths.json"),json("moon-family-path.json")]);
  for (const path of [...targets,...viaUnknot]) fourSwitchTargets.set(path.record.id,path);
  for(const r of [...catalogue.proofs,...catalogue.edges])records.set(r.id,r);
  for(const {record,movie:frames} of [distances.example,moonPath,bridgeControl,...targets,...viaUnknot,familyPath]) {
    records.set(record.id,record);
    curatedMovies.set(record.id,frames);
  }
  buildSidebar();showDistanceCatalogue();
  const target=id||seedProofs("W3-7")[0].id;
  if(records.has(target)){await selectRecord(target,Number(params.get("step")));await refresh();}
  else {await refresh();await selectRecord(target,Number(params.get("step")));}
}
init().catch(e=>showError(e.message));
