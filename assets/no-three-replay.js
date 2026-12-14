import {selectPointBranch} from './gcts-point-branching.js'

const el = id => document.getElementById(id)
const circle = (x,y,r,color,extra='') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" ${extra}/>`
const diamond = (x,y,r,color,extra='') => `<path d="M${x} ${y-r}l${r} ${r} -${r} ${r} -${r} -${r}Z" fill="${color}" ${extra}/>`
const stroke = (color,w) => `stroke="${color}" stroke-width="${w}"`
const notes = [
  'The two gold dots occupy opposite corners of a rectangle. Each row and column is full.',
  'Rings mark the original cells. Diamonds mark the other two legal cells.',
  'The two gold diamonds complete a different board. Every row and column is full again.'
]
function swap(view) {
  const fixed = [[6],[1,2],[3,5],[0,6],[1,3],[4,5],[0]]
  const pos = i => 24+42*i
  let svg = ''
  for (let j=0;j<7;j++) {
    const t=pos(j)
    svg+=`<path d="M24 ${t}h252M${t} 24v252" ${stroke('#598575',1)}/>`
  }
  svg+='<rect x="108" y="24" width="84" height="252" fill="#ffc976" fill-opacity=".07" stroke="#ffd58c" stroke-width="2" stroke-dasharray="5 5"/>'
  fixed.forEach((cols,r)=>cols.forEach(c=>{svg+=circle(pos(c),pos(r),6.5,'#e3f3e8')}))
  for(const [x,y] of [[108,24],[192,276]]) {
    if(view!==2)svg+=circle(x,y,9,view===0?'#ffce7e':'#174c3d',stroke('#ffce7e',3))
    if(view!==0)svg+=diamond(300-x,y,11,view===2?'#ffce7e':'#174c3d',stroke('#ffce7e',3))
  }
  el('board').innerHTML=svg
  el('board').setAttribute('aria-label',notes[view])
  el('swap-note').textContent=notes[view]
  for(const b of el('swap').children)b.setAttribute('aria-pressed',Number(b.dataset.view)===view)
}
for(const b of el('swap').children)b.onclick=()=>swap(Number(b.dataset.view))
swap(1)

// Row and column names carry no coordinates. All forbidden combinations
// other than axis conflicts are pairs in this particular reduced instance.
const rows='ABCDEFGH',cols='PQRSTUVW'
const moves='AP AQ BQ BR CR CS DS DP ET EU FU FV GV GW HW HT'.split(' ').map(id=>({id}))
const incompatible=['EU BQ','EU CR','EU HW','DP CR','DP GV','DP HW'].map(x=>x.split(' '))
const touches=(a,b)=>a[0]===b[0]||a[1]===b[1]
const line=(a,b)=>incompatible.some(pair=>pair.includes(a)&&pair.includes(b))

function search(seed) {
  const random=()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32
  const paths=[]
  function visit(required,domain,placed,history) {
    if(!required.length) {
      paths.push([...history,{placed,domain}])
      return
    }
    const frontier=required.map(axis=>({axis,introducedAt:0,legal:domain.filter(p=>p.id.includes(axis))}))
    const prev=placed.at(-1)
    const branch=selectPointBranch(frontier,random,{isAdjacent:p=>prev&&touches(p.id,prev)})
    if(branch.dead)return
    for(const {placement:{id},frontier:{axis}} of branch.moves) {
      const frame={placed,domain,axis,id,forced:branch.forced}
      const remaining=required.filter(a=>!id.includes(a))
      const next=domain.filter(p=>!touches(id,p.id)&&!line(id,p.id))
      visit(remaining,next,[...placed,id],[...history,frame])
    }
  }
  visit([...(rows+cols)],moves,[],[])
  return paths
}
const cell=(i)=>52+41*i
const label=(x,y,t)=>`<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" fill="#22382e" font-size="15" font-weight="600">${t}</text>`
let seed=9,paths=search(seed),path=0,step=0
function draw(){
  const {placed,domain,axis,id,forced}=paths[path][step]
  const open=domain.map(p=>p.id)
  const cut=moves.map(p=>p.id).filter(x=>placed.some(y=>line(x,y))&&!placed.some(y=>touches(x,y)))
  let svg=''
  for(let i=0;i<8;i++){
    const t=cell(i)
    if(rows[i]===axis)svg+=`<rect x="31.5" y="${t-20.5}" width="328" height="41" fill="#fdf0cc"/>`
    if(cols[i]===axis)svg+=`<rect y="31.5" x="${t-20.5}" height="328" width="41" fill="#fdf0cc"/>`
    svg+=label(13,t,rows[i])+label(t,13,cols[i])
  }
  for(let i=0;i<=8;i++){
    const t=cell(i)-20.5
    svg+=`<path d="M31.5 ${t}h328M${t} 31.5v328" ${stroke(i===4?'#719586':'#c8d7d0',i===4?2:1)}/>`
  }
  for(const {id:m} of moves){
    const i=rows.indexOf(m[0]),j=cols.indexOf(m[1]),x=cell(j),y=cell(i)
    const shape=i===j?circle:diamond
    if(placed.includes(m))svg+=shape(x,y,11,'#174c3d')+circle(x,y,3,'white')
    else if(cut.includes(m))svg+=`<path d="M${x-6} ${y-6}l12 12m0 -12l-12 12" ${stroke('#ad451f',2.5)}/>`
    else if(open.includes(m)) {
      if(id===m)svg+=circle(x,y,16,'#ffda87')
      svg+=shape(x,y,9,'white',stroke(i===j?'#174c3d':'#007767',2.6))
    }
  }
  el('matrix').innerHTML=svg
  el('matrix').setAttribute('aria-label',`Placed: ${placed.join(', ')||'none'}. Available: ${open.join(', ')||'none'}. Excluded by lines: ${cut.join(', ')||'none'}.`)
  const previous=paths[path][step-1]
  const lost=previous?.domain.map(p=>p.id).filter(x=>line(previous.id,x))||[]
  const status=previous?`Placed ${previous.id}. ${lost.length?'A retained point on each new line rules out '+lost.join(', ')+'. ':''}`:''
  const choices=open.filter(m=>m.includes(axis))
  const point=(rows.includes(axis)?'row ':'column ')+axis
  el('event').textContent=!id?(placed.includes('AP')?'Original board restored':'Alternative board completed'):
    forced?'Forced move · '+id:(path?'Sibling branch · ':'First draw · ')+id
  el('message').textContent=status+(!id?'Every deficit is filled. Switch completions to return to the root and follow the other sibling.':
    forced?`Only ${id} remains on ${point}. The search must place it before making another choice.`:
    path?`Back at the root, the search keeps the same ${point}. It now tries ${id}, the sibling of ${choices.find(x=>x!==id)}.`:
    `The search fixes ${point}. It will try ${id} in gold and keep ${choices.find(x=>x!==id)} as the other branch. Each placement fills a row and a column.`)
  el('stage').textContent=`${step} of 8 placed · ${open.length} legal ${open.length===1?'cell':'cells'}`
  el('prev').disabled=step===0
  el('next').disabled=!id
  el('again').disabled=step===0
  el('next').textContent=id?'Place '+id:'Complete'
}
el('prev').onclick=()=>{if(step>0)step--;draw()}
el('next').onclick=()=>{if(step<8)step++;draw()}
el('again').onclick=()=>{step=0;draw()}
el('other').onclick=()=>{path=1-path;step=0;draw()}
el('redraw').onclick=()=>{paths=search(++seed);path=step=0;draw()}
draw()
