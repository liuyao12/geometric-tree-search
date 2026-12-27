import {marks,profile,arrow,outline,inside,drawMarks,explanations,initialMode} from './pythagorean-marks.js';
import {examples,colors,pairKey,registerPair,fourGrid,J,mul,plus} from './pythagorean-grid.js?v=pair1';
const $=id=>document.getElementById(id);
const query=new URL(location.href);
registerPair(query.searchParams.get("tiling"));
let id=Object.hasOwn(examples,query.searchParams.get('tiling'))?query.searchParams.get('tiling'):'pair-3-4-5';
let mode=initialMode('arrows');
let grid,strip,selected,d=0,omit=0,overlay,zoom=1,timer,flight=0;
const originalNames={'time-a':'Thin rhombus','time-b':'Wide rhombus','time-c':'Square'};
const names=kind=>grid.fixed?({'time-a':'Gold rhombus','time-b':'Green rhombus','time-c':'Square'})[kind]:originalNames[kind];
const math=s=>'\\('+s+'\\)';
const display=s=>'<div class="equation">\\['+s+'\\]</div>';
let typesetting=Promise.resolve();
function update(el,html){
  const m=window.MathJax;
  if(m?.typesetClear)m.typesetClear([el]);
  el.innerHTML=html;
  typesetting=typesetting.catch(console.error).then(async()=>{
    if(m?.startup?.promise){
      await m.startup.promise;
      if(el.isConnected)await m.typesetPromise([el]);
    }
  });
}
function press(parent,key,value){
  for(const b of $(parent).children)b.setAttribute('aria-pressed',String(b.dataset[key]===String(value)));
}
function state(tile){return tile.strips.find(v=>v.d===d)}
function setStrip(t){
  selected=t;
  const line=state(t).line;
  strip=grid.tiles.filter(v=>state(v)?.line===line).sort((a,b)=>state(a).order-state(b).order);
  showStep();
}
function stop(){
  clearInterval(timer);timer=null;$('play').textContent='Play strip';
}
function modeInfo(){
  document.querySelectorAll('[data-mark]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mark===mode)));
  $('edgeNote').textContent=grid.fixed&&mode==='notches'?'Schematic notches encode edge labels. The shapes are counted before adding these marks.':explanations[mode];
  $('stripHelp').textContent=mode==='plain'&&grid.fixed?'Follow the colored strip. The same square orbit sets the weights for every tile.':mode==='plain'?'Select a tile or step along the strip. Each black segment is a separate round trip.':
    'Select a tile or step along the strip. The red edge passes its label to the next tile. Compare the two sides below.';
  $('openAtlas').href=$('atlas').href='./atlas.html?tiling='+id+'&marks='+mode;
}
function outgoing(t){return marks(t).sides.find(e=>e.out&&e.d===d)}
function seam(){
  const neighbor=strip[strip.indexOf(selected)+1];
  $('seam').hidden=mode==='plain'||!neighbor;
  if($('seam').hidden)return;
  const out=outgoing(selected),incoming=marks(neighbor).sides.find(e=>!e.out&&e.d===d);
  if(out.key!==incoming.key||out.state!==incoming.state){
    $('seam').hidden=true;return;
  }
  update($('leaving'),math(out.state));update($('entering'),math(incoming.state));
  // Rotate the two copies together so the positive wall direction points right.
  $('comparison').innerHTML=[incoming,out].map((edge,k)=>{
    const normalized={...edge,p:[10,0],q:[250,0]};
    const y=k?55:23,limit=k?77:1;
    const line=pts=>pts.map(([x,v])=>x+','+(y-v)).join(' L');
    const path=line(mode==='notches'?profile(normalized):[normalized.p,normalized.q]);
    const head=mode==='arrows'?'<path d="M'+line(arrow(normalized,.045))+'" stroke="#a42c16" fill="none" stroke-width="3"/>':'';
    return '<path d="M10,'+limit+' L'+path+' L250,'+limit+' Z" fill="'+colors[k?selected.kind:neighbor.kind]+'" stroke="#536761"/>'+
      '<path d="M'+path+'" stroke="#a42c16" fill="none" stroke-width="2.5"/>'+head;
  }).join('');
}
function showStep(){
  const {start,end,max,change}=state(selected);
  $('stepName').textContent=names(selected.kind)+(change===0?' · skip':'');
  update($('stepMath'),math(start+(change<0?change:'+'+change)+'='+end));
  update($('range'),'Allowed labels '+math('0\\ldots '+max));
  $('prev').disabled=selected===strip[0];$('next').disabled=selected===strip.at(-1);
  if($('next').disabled)stop();
  seam();drawPatch();
}
function advance(n){
  const t=strip[strip.indexOf(selected)+n];
  if(t){selected=t;showStep()}else stop();
}
function chooseDirection(value,t){
  stop();d=value;
  press('directions','d',d);
  setStrip(t||grid.tiles.find(tile=>state(tile)));
}
function stage(canvas,origin,scale){
  const {width:w,height:h}=canvas.getBoundingClientRect(),dpi=Math.min(2,devicePixelRatio||1);
  canvas.width=Math.round(w*dpi);canvas.height=Math.round(h*dpi);
  const ctx=canvas.getContext('2d');
  ctx.setTransform(dpi,0,0,dpi,0,0);ctx.lineJoin='round';
  const to=([x,y])=>[w/2+(x-origin[0])*scale,h/2-(y-origin[1])*scale];
  const path=t=>{
    ctx.beginPath();outline(t,mode).forEach((v,k)=>k?ctx.lineTo(...to(v)):ctx.moveTo(...to(v)));ctx.closePath();
  };
  function tile(t,line=0.8,edge='#204448'){
    const [x,y]=to(t.center);
    if(x < -scale||y < -scale||x>w+scale||y>h+scale)return;
    path(t);ctx.fillStyle=colors[t.kind];ctx.fill();ctx.strokeStyle=edge;ctx.lineWidth=line;ctx.stroke();
  }
  function segment(p,q,width,color,dots){
    ctx.beginPath();ctx.moveTo(...to(p));ctx.lineTo(...to(q));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    if(dots)for(const v of [p,q]){ctx.fillStyle=color;ctx.beginPath();ctx.arc(...to(v),width*1.18,0,2*Math.PI);ctx.fill()}
  }
  return {ctx,to,tile,path,segment,w,h,scale,origin};
}
let visible=[];
function drawPatch(){
  if(!selected)return;
  const canvas=$('patch');
  const s=Math.max(canvas.clientWidth/23,Math.min(canvas.clientWidth/9,canvas.clientHeight/7))*zoom*1.48;
  const scene=stage(canvas,selected.center,s);
  const {ctx,to,w,h,tile,segment}=scene;
  visible=[];
  for(const t of grid.tiles){
    const [x,y]=to(t.center);
    if(x < -s||y < -s||x>w+s||y>h+s)continue;
    visible.push({t,points:outline(t,mode).map(to)});tile(t);
  }
  ctx.fillStyle='rgba(251,250,240,.49)';ctx.fillRect(0,0,w,h);
  for(const t of strip)tile(t,1.6,'#163743');
  tile(selected,5,'#fff');tile(selected,2.7,'#091e30');
  if(mode!=='plain'){
    drawMarks(ctx,visible.map(v=>v.t),to,s,mode,outgoing(selected));
    return;
  }
  if(grid.fixed)return;
  for(const t of strip){
    const offset=mul(t.time/(2*grid.c),J(grid.e[d]));
    segment(plus(t.center,mul(-1,offset)),plus(t.center,offset),selected===t?3.4:1.8,'#102634',true);
  }
}
$('patch').onclick=event=>{
  const rect=event.currentTarget.getBoundingClientRect();
  const x=event.clientX-rect.left,y=event.clientY-rect.top;
  const pick=visible.find(item=>inside([x,y],item.points));
  if(pick)chooseDirection(state(pick.t)?d:pick.t.i,pick.t);
};
$('minus').onclick=()=>{zoom=Math.max(.68,zoom/1.25);drawPatch()};
$('plus').onclick=()=>{zoom=Math.min(2.2,zoom*1.25);drawPatch()};
$('reset').onclick=()=>{zoom=1;chooseDirection(d)};
$('next').onclick=()=>{stop();advance(1)};
$('prev').onclick=()=>{stop();advance(-1)};
$('play').onclick=()=>{
  if(timer)return stop();
  if(selected===strip.at(-1)){selected=strip[0];showStep()}
  $('play').textContent='Pause';timer=setInterval(()=>advance(1),900);
};
function flights(){
  cancelAnimationFrame(flight);flight=0;$('bounce').textContent='Run the billiards';
  const {a,b,c}=grid;
  update($('flights'),[a,b,c].map((v,k)=>{
    const skew=[b,a,0][k]/c*90,high=v/c*90,left=100-(90+skew)/2;
    return '<div><svg viewBox="0 0 200 120" aria-label="'+originalNames[Object.keys(colors)[k]]+'"><path fill="'+Object.values(colors)[k]+'" stroke="#173746" stroke-width="1.5" d="M'+left+' '+(60+high/2)+'h90l'+skew+' '+(-high)+'h-90Z"/><path d="M100 '+(60-high/2)+'v'+high+'" stroke="#173746" stroke-width="2"/><circle cx="100" cy="60" r="5" fill="#102634" stroke="white" data-time="'+v+'"/></svg>'+math(v)+' ticks</div>';
  }).join(''));
}
$('bounce').onclick=()=>{
  if(flight){flights();return}
  $('bounce').textContent='Reset billiards';
  const start=performance.now(),circles=[...$('flights').querySelectorAll('circle')];
  function frame(now){
    const elapsed=(now-start)*grid.c/4600;
    for(const circle of circles){
      const v=+circle.dataset.time, t=Math.min(1,elapsed/v);
      const offset=t<.25?-2*t:t<.75?2*t-1:2-2*t;
      circle.setAttribute('cy',60+90*v/grid.c*offset);
    }
    if(elapsed<grid.c)flight=requestAnimationFrame(frame);
    else{flight=0;$('bounce').textContent='Run again'}
  }
  flight=requestAnimationFrame(frame);
};
function count(){
  const size=+$('window').value;
  const tiles=grid.tiles.filter(t=>t.center.every(x=>Math.abs(x)<size/2));
  const squares=tiles.filter(t=>t.kind==='time-c').length;
  update($('sampleShare'),'Squares in this window '+math(squares+'/'+tiles.length+'\\approx '+(100*squares/tiles.length).toFixed(2)+'\\%')+' · limiting share '+math((100*grid.squareFraction).toFixed(2)+'\\%'));
  const greens=tiles.filter(t=>t.kind==='time-b').length;
  update($('counted'),math(examples[id].join(':'))+' triple &nbsp; · &nbsp; '+math(size+'\\times '+size)+' window &nbsp; · &nbsp; '+(greens?math(squares+'/'+greens+'\\approx '+(squares/greens).toFixed(4)):'No green tile yet'));
}
$('window').oninput=count;
function drawPeriod(){
  if(!overlay)return;
  const {tiles,period,project}=overlay;
  const canvas=$('repeat'),v=period?project(period):[0,0];
  if(period&&overlay.c>17){
    // Show both ends at readable magnification when the period is long.
    const size=Math.min(canvas.clientWidth/12,canvas.clientHeight/6);
    const focus=tiles[0];
    const {ctx,w,h}=stage(canvas,focus.center,size);
    for(const sign of [-1,1]){
      ctx.save();
      ctx.beginPath();ctx.rect(sign<0?0:w/2+2,0,w/2-2,h);ctx.clip();
      ctx.translate(sign*w/4,0);
      const to=([x,y])=>[w/2+size*(x-focus.center[0]),h/2-size*(y-focus.center[1])];
      for(const t of tiles){
        ctx.beginPath();outline(t,mode).forEach((p,k)=>k?ctx.lineTo(...to(p)):ctx.moveTo(...to(p)));
        ctx.closePath();ctx.fillStyle=colors[t.kind];ctx.fill();ctx.strokeStyle='#204448';ctx.lineWidth=.8;ctx.stroke();
      }
      drawMarks(ctx,tiles,to,size,mode);
      ctx.beginPath();ctx.arc(w/2,h/2,5,0,Math.PI*2);ctx.fillStyle='#173746';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=1.75;ctx.stroke();
      ctx.restore();
    }
    return;
  }
  const scale=Math.min(canvas.clientWidth/(Math.abs(v[0])+5),canvas.clientHeight/(Math.abs(v[1])+4),45);
  const focus=tiles[0];
  const scene=stage(canvas,plus(focus.center,mul(.5,v)),scale);
  for(const t of tiles)scene.tile(t);
  if(!period){
    drawMarks(scene.ctx,tiles,scene.to,scale,mode);
    return;
  }
  const target=focus.coords[0].map((n,k)=>n+period[k]).join(',');
  const other=tiles.find(t=>t.keys[0]===target&&t.i===focus.i&&t.j===focus.j);
  if(!other)throw Error('Period partner is outside the displayed grid.');
  const {ctx,w,h}=scene;
  ctx.fillStyle='rgba(254,253,242,.5)';ctx.fillRect(0,0,w,h);
  for(const t of [focus,other])scene.tile(t,2.6,'#102634');
  drawMarks(ctx,tiles,scene.to,scale,mode);
  scene.segment(focus.center,other.center,4,'white');
  scene.segment(focus.center,other.center,2,'#102634',true);
}
function witness(n){
  omit=n;press('omit','omit',n);
  overlay=omit<0?grid:fourGrid(id,{radius:grid.c>17?13:38,omit});
  const tuples=['r,t,1,1,1,s','r,1,1,1,t,s','rt,t,1,t,t,s','rt,t,t,1,t,s'];
  update($('period'),math(examples[id].join(':'))+' triple &nbsp; · &nbsp; '+(omit<0?'All four balances hold. No nonzero translation preserves this tiling.':
    'Periodic grid with '+math('G=('+tuples[n]+')')+'. '+(grid.c>17?'The right window shows a translated copy of the left, omitting the space in between.':'The line joins corresponding centers.')+' The translation is '+math('p=Pu')+' with lift '+math('u=('+overlay.period.join(',')+')')+'.'));
  drawPeriod();
}
function choose(key){
  const next=fourGrid(key,{radius:26});
  id=key;grid=next;
  $('customError').textContent='';
  $('decoder').hidden=!grid.fixed;
  $('geometryNote').textContent=grid.fixed?'One square and one rhombus. Two colors distinguish the rhombus orientations.':'A square and two different rhombi. Each tile supplies its own normal return time.';
  press('geometries','shapes',grid.fixed?'two':'three');
  for(const b of $('triples').children){
    b.hidden=b.dataset.id.startsWith('pair-')&&!grid.fixed;
    b.setAttribute('aria-pressed',String(examples[b.dataset.id].join()===examples[id].join()));
  }
  showOrbit();
  query.searchParams.set('tiling',id);history.replaceState(null,'',query);
  modeInfo();
  chooseDirection(d);
  const {a,b,c,D,x,templates}=grid;
  update($('legend'),Object.keys(colors).map((kind,i)=>'<span><i style="background:'+colors[kind]+'"></i>'+names(kind)+(grid.fixed?' · weight ':' ')+math([a,b,c][i])+(grid.fixed?'':' ticks')+'</span>').join(''));
  update($('catalogue'),display('c^2+b^2+2a(a+b)+2a(a+c)='+templates+'.'));
  update($('ratio'),display('x=\\frac{'+b*c+'+\\sqrt{'+D+'}}{'+2*a*a+'}\\approx '+x.toFixed(6)));
  flights();count();witness(omit);
}
let tracing=0;
function showOrbit(){
  cancelAnimationFrame(tracing);tracing=0;
  if(!grid.fixed)return;
  const {a,b,c,squareFraction}=grid,p=b-a,q=b+a;
  $('legA').value=a;$('legB').value=b;
  update($('shotRead'),'Triple '+math('('+[a,b,c].join(',')+')')+' · '+math('a^2+b^2=c^2'));
  update($('shotSlope'),math('('+p+','+q+')'));
  update($('shotTime'),math(2*c+'\\sqrt{2}'));
  update($('shotHits'),math(4*b));
  update($('shotShare'),math((100*squareFraction).toFixed(2)+'\\%'));
  $('shareBar').style.width=(100*squareFraction)+'%';
  // Start halfway up the left wall. Fold the exact wall event times.
  const fold=z=>1-Math.abs(1-z%2);
  const point=t=>[100*fold(2*p*t),100*(1-fold(.5+2*q*t))];
  const times=[0];
  for(let i=1;i<=2*p;i++)times.push(i/(2*p));
  for(let i=1;i<=2*q;i++)times.push((i-.5)/(2*q));
  times.sort((a,b)=>a-b);
  const path=$('trajectory'),button=$('runOrbit');
  path.setAttribute('d','M'+times.map(t=>point(t).join(',')).join('L'));
  path.setAttribute('stroke-width',Math.max(.12,Math.min(1.6,45/q)));
  path.setAttribute('pathLength','1');
  path.setAttribute('stroke-dasharray','1 1');
  function position(t){
    const [x,y]=point(t);
    $('particle').setAttribute('cx',x);$('particle').setAttribute('cy',y);
    path.setAttribute('stroke-dashoffset',1-t);
  }
  function reset(){
    cancelAnimationFrame(tracing);tracing=0;position(1);button.textContent='Trace orbit';
  }
  reset();
  button.onclick=()=>{
    if(tracing)return reset();
    const start=performance.now();
    button.textContent='Show all';
    const run=now=>{
      const t=Math.max(0,Math.min(1,(now-start)/8000));
      position(t);
      if(t<1)tracing=requestAnimationFrame(run);else reset();
    };
    tracing=requestAnimationFrame(run);
  };
}
for(const b of $('triples').children)b.onclick=()=>{
  const [a,leg]=examples[b.dataset.id];
  choose(grid.fixed?pairKey(a,leg):b.dataset.id);
};
for(const b of $('geometries').children)b.onclick=()=>{
  if(b.dataset.shapes==='two')choose(pairKey(grid.a,grid.b));
  else choose(Object.keys(examples).find(k=>k.startsWith('pyth-')&&examples[k][0]===grid.a&&examples[k][1]===grid.b)||'pyth-345');
};
$('custom').onsubmit=event=>{
  event.preventDefault();
  const key=pairKey(+$('legA').value,+$('legB').value);
  if(key)choose(key);
  else $('customError').textContent='Enter coprime legs in increasing order with a whole hypotenuse within the demo range.';
};
for(const b of $('directions').children)b.onclick=()=>chooseDirection(+b.dataset.d);
for(const b of $('omit').children)b.onclick=()=>witness(+b.dataset.omit);
for(const button of document.querySelectorAll('[data-mark]'))button.onclick=()=>{
  mode=button.dataset.mark;query.searchParams.set('marks',mode);history.replaceState(null,'',query);
  modeInfo();seam();drawPatch();drawPeriod();
};
choose(id);
new ResizeObserver(drawPatch).observe($('patch'));
new ResizeObserver(drawPeriod).observe($('repeat'));
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
