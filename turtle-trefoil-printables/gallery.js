import * as T from './three.module.min.js';
const $=id=>document.getElementById(id);
const viewport=$('viewport');
const names=['hat','turtle','trefoil','hexagon'];
const title=s=>s[0].toUpperCase()+s.slice(1);
const notes={
  all:'The four tiles share the beveled profile of the Turtle’s raised triangle.',
  hat:'On face B, the Pinwheel stripes turn through the same tight corner as the Turtle’s triangle.',
  turtle:'Turn the Turtle over to see three straight stripes cross on face B.',
  trefoil:'The raised triangle on face A traces the three crossings on face B.',
  hexagon:'Six identical ramps carry the stripes from one face to the other.',
  board:'The grooves and triangular recesses seat the raised stripes. This board also fits the original set.'
};
import {loadSet,geometryFor} from './geometry.js';
function model(data){
  const group=new T.Group(),g=geometryFor(data);
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.78,flatShading:true,
    polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}));
  mesh.castShadow=true;mesh.receiveShadow=true;
  group.add(mesh);
  if(data.regions.length>1){
    const edge=new T.LineSegments(new T.EdgesGeometry(g,63),
      new T.LineBasicMaterial({color:'#473b29',transparent:true,opacity:.24}));
    edge.raycast=()=>{};
    group.add(edge);
  }
  return group;
}
function mount({models,patches,board}){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
  renderer.setPixelRatio(T.MathUtils.clamp(devicePixelRatio,1.5,2));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-label','3D tiles. Drag to rotate, or focus and use the arrow keys.');
  canvas.tabIndex=0;
  $('loading').remove(); viewport.append(canvas);
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.1,3000);
  camera.position.z=900;
  const world=new T.Group(),group=new T.Group();
  scene.add(world);world.add(group);
  scene.add(new T.HemisphereLight(0xfffcf5,0xdcd9cf,1.62));
  const key=new T.DirectionalLight(0xfffaf1,2.1);
  key.position.set(-250,330,590);key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);key.shadow.radius=4;
  key.shadow.camera.far=1600;key.shadow.bias=-.00016;
  scene.add(key);
  const fill=new T.DirectionalLight(0xe4f0ff,.87);
  fill.position.set(350,-180,240);scene.add(fill);
  const floor=new T.Mesh(new T.PlaneGeometry(1500,1500),new T.ShadowMaterial({opacity:.22}));
  floor.receiveShadow=true;world.add(floor);
  const pieces={board:model(board)};
  for(const name of names)pieces[name]=model(models[name]);
  const angles={hat:-30,turtle:60,trefoil:0,hexagon:30,board:0};
  const patchName=id=>title(id.split('-')[0])+' around a '+title(id.split('-')[2]);
  for(const id in patches)$('sample').add(new Option(patchName(id),id));
  let mode='all',back=false,zoom=1,objects=[],timer=null,spanX=1,spanY=1;
  const selected=(id,yes)=>$(id).setAttribute('aria-pressed',String(yes));
  function draw(){renderer.render(scene,camera)}
  function resize(){
    const w=viewport.clientWidth,h=viewport.clientHeight;
    if(!w||!h)return;
    renderer.setSize(w,h,false);
    const scale=.92*Math.min(w/spanX,h/spanY);
    camera.left=-(camera.right=w/(2*scale));camera.bottom=-(camera.top=h/(2*scale));
    camera.zoom=zoom;camera.updateProjectionMatrix();draw();
  }
  function reset(){
    world.rotation.set(mode==='patch'?-.28:-.47,0,0);zoom=1;resize();
  }
  function centered(name,x,y){
    const item=pieces[name].clone();
    item.rotateZ(angles[name]*Math.PI/180);
    if(back)item.rotateOnWorldAxis(new T.Vector3(0,1,0),Math.PI);
    const bounds=new T.Box3().setFromObject(item,true);
    const mid=bounds.getCenter(new T.Vector3());
    item.position.set(x-mid.x,y-mid.y,-mid.z);
    item.userData.name=name;
    group.add(item);objects.push(item);
    return bounds.getSize(new T.Vector3());
  }
  function stop(){
    clearInterval(timer);timer=null;
    $('run').textContent=$('count').value===$('count').max?'Replay':'Play';
  }
  function reveal(n){
    $('count').value=n;
    objects.forEach((obj,i)=>obj.visible=i<n);
    $('total').textContent=n+' / '+objects.length;
    $('step').disabled=n>=objects.length;
    if(n>=objects.length||!timer)stop();
    draw();
  }
  function show(next,side=false,keepView=false){
    stop();mode=next;back=side;
    const patch=mode==='patch',single=!patch&&mode!=='all';
    const count=keepView?Number($('count').value):null;
    selected('models',!patch);selected('patch',patch);selected('a',!back);selected('b',back);
    $('faces').hidden=mode==='board';
    $('a').textContent=patch?'Front':'Face A';$('b').textContent=patch?'Back':'Face B';
    $('all').hidden=!single;
    $('sceneName').hidden=patch;
    $('sceneName').textContent=single?title(mode):'All four tiles';
    $('sample').hidden=$('playback').hidden=!patch;
    $('base').parentElement.hidden=back;
    for(const row of document.querySelectorAll('.file')){
      row.querySelector('button').setAttribute('aria-pressed',String(row.dataset.name===mode));
    }
    group.clear();objects=[];
    floor.position.z=-3;
    if(patch){
      const id=$('sample').value;
      for(const [name,values] of patches[id]){
        const item=pieces[name].clone();
        item.applyMatrix4(new T.Matrix4().set(...values));
        if(back){
          item.rotateOnWorldAxis(new T.Vector3(0,1,0),Math.PI);
          item.position.set(-item.position.x,item.position.y,4-item.position.z);
        }
        group.add(item);objects.push(item);
      }
      const visible=$('base').checked&&!back;
      if(visible)group.add(pieces.board.clone());
      floor.position.z=visible?-5.1:-1;
      spanX=300;spanY=329;
      $('count').max=objects.length;
      reveal(count||objects.length);
      $('note').textContent=back?'The patch is turned over with the board removed.':'Replay a saved arrangement or move the slider to place tiles one by one.';
    }else if(single){
      const size=centered(mode,0,0);
      spanX=size.x*1.1;spanY=size.y*1.1;
      $('note').textContent=notes[mode];
    }else{
      names.forEach((name,i)=>centered(name,i%2?36:-36,i<2?32:-32));
      spanX=140;spanY=119;
      $('note').textContent=notes.all;
    }
    const radius=Math.max(spanX,spanY)*.78;
    Object.assign(key.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius});
    key.shadow.camera.updateProjectionMatrix();
    if(keepView)resize();else reset();
    if(single&&viewport.getBoundingClientRect().top<0)viewport.parentElement.scrollIntoView({block:'start'});
  }
  $('models').onclick=()=>show('all');$('patch').onclick=()=>show('patch');
  $('sample').onchange=()=>show('patch');
  $('all').onclick=()=>show('all',back);
  $('base').onchange=()=>show('patch',back,true);
  $('a').onclick=()=>show(mode,false,true);$('b').onclick=()=>show(mode,true,true);
  $('count').oninput=()=>{stop();reveal(Number($('count').value))};
  $('step').onclick=()=>{stop();reveal(Number($('count').value)+1)};
  $('run').onclick=()=>{
    if(timer){stop();return}
    if($('count').value===$('count').max)reveal(1);
    timer=setInterval(()=>reveal(Number($('count').value)+1),380);
    $('run').textContent='Pause';
  };
  document.querySelectorAll('.file').forEach(row=>{
    row.querySelector('button').onclick=()=>show(row.dataset.name,mode!=='patch'&&row.dataset.name!=='board'&&back);
  });
  function magnify(factor){
    zoom=T.MathUtils.clamp(zoom*factor,.42,6);
    camera.zoom=zoom;camera.updateProjectionMatrix();draw();
  }
  $('plus').onclick=()=>magnify(1.24);$('minus').onclick=()=>magnify(1/1.24);$('reset').onclick=reset;
  const pointers=new Map();
  let moved=false;
  function rotate(x,y){
    world.rotation.z+=x*.009;
    world.rotation.x=T.MathUtils.clamp(world.rotation.x+y*.008,-1.48,1.48);draw();
  }
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,[e.clientX,e.clientY]);moved=pointers.size>1;
  };
  canvas.onpointermove=e=>{
    if(!pointers.has(e.pointerId))return;
    const [x,y]=pointers.get(e.pointerId);
    if(pointers.size===1){
      if(!moved&&Math.hypot(e.clientX-x,e.clientY-y)<4)return;
      rotate(e.clientX-x,e.clientY-y);
    }else{
      const [a,b]=Array.from(pointers).find(([id])=>id!==e.pointerId)[1];
      magnify(Math.hypot(e.clientX-a,e.clientY-b)/Math.max(1,Math.hypot(x-a,y-b)));
    }
    pointers.set(e.pointerId,[e.clientX,e.clientY]);moved=true;
  };
  canvas.onpointercancel=e=>pointers.delete(e.pointerId);
  canvas.onpointerup=e=>{
    pointers.delete(e.pointerId);
    if(moved||mode!=='all')return;
    const rect=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},camera);
    const hit=ray.intersectObjects(objects,true)[0];
    if(hit)show(hit.object.parent.userData.name,back);
  };
  canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.0015))};
  canvas.onkeydown=e=>{
    const d={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[e.key];
    if(d){e.preventDefault();rotate(...d)}
  };
  if(matchMedia('(pointer:coarse)').matches)$('hint').textContent='Drag to rotate · Pinch to zoom';
  new ResizeObserver(resize).observe(viewport);
  addEventListener('pagehide',stop);
  show('all');
}
try{
  mount(await loadSet());
}catch(error){
  console.error(error);
  const image=new Image();image.src='models/both-faces.png';image.alt='Both sides of the Hat, Turtle, Trefoil and Hexagon';
  viewport.replaceChildren(image);
  document.querySelectorAll('button').forEach(b=>b.disabled=true);
  $('hint').textContent='3D unavailable. Showing both faces.';
  $('sceneName').textContent='All four tiles';
  document.querySelector('aside p').textContent='Downloads are available below.';
}
