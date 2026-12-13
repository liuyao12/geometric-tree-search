// The JSON contains only generated numerical data and validated catalogue names.
const byId = id => document.getElementById(id);
const B = String.fromCharCode(92);
const math = text => B + '(' + text + B + ')';
const span = values => math(values[0] === values[1] ? String(values[0]) : '[' + values.join(',') + ']');
function knot(name) {
  return name.split('#').map(factor => {
    const m = /^(\d+)_(\d+)(\*)?$/.exec(factor);
    if (!m) throw Error('Invalid knot label');
    const plain = m[1]+'_{'+m[2]+'}';
    return m[3] ? B+'overline{'+plain+'}' : plain;
  }).join(B+'mathbin{'+B+'#}');
}
const exact = interval => interval && interval[0] === interval[1];
const undecided = r => r.old && !exact(r.old);
const certified = r => undecided(r) && !r.disputed && exact(r.interval);
const signed = r => certified(r) && r.test[1] === r.interval[1] && r.test[1] > Math.max(r.test[0],r.old[0]);
const filters = {
  local:r => Boolean(r.local),
  'local-exact':r => r.local && exact(r.local.bounds),
  colouring:r => Boolean(r.colouring),
  sweep:certified, independent:r => certified(r) && exact(r.independent), sign:signed,
  extra:r => undecided(r) && !r.disputed && !certified(r) && exact(r.best),
  partial:r => undecided(r) && !r.disputed && !exact(r.interval) &&
    (r.old[0] < r.interval[0] || r.old[1] > r.interval[1]),
  disputed:r => r.disputed, same:r => undecided(r) && !r.disputed &&
    r.old.every((x,i) => x === r.interval[i]), bad:r => !r.old, all:() => true
};
let all = [], page = 0;
const perPage = 24;
const pdfBase = 'https://iro.uiowa.edu/view/pdfCoverPage?download=true&filePid=13730811910002771&instCode=01IOWA_INST#page=';
let pending = Promise.resolve();
const typeset = nodes => {
  if (window.MathJax && window.MathJax.startup) {
    pending = pending.then(() => MathJax.startup.promise).then(() => {
      const live = nodes.filter(n => n.isConnected);
      if (live.length) return MathJax.typesetPromise(live);
    }).catch(e => console.warn('Typesetting',e));
  }
};
function paragraph(parent,text) {
  const p = document.createElement('p');
  p.textContent = text;
  parent.append(p);
}
function evidence(record, cell) {
  const coords = document.createElement('p');
  coords.append('Printed cells: ');
  for (const [i,[page,row,col,value]] of record.cells.entries()) {
    if (i) coords.append(' · ');
    const a = document.createElement('a');
    a.href = pdfBase + (page+16);
    a.textContent = 'p. '+page+', row '+row+', col. '+col+' ('+value+')';
    coords.append(a);
  }
  cell.append(coords);
  if (record.local) {
    const {certificate:c, polynomials, bounds, before} = record.local;
    const [a,b] = c.simpleSide ? ['Q','P'] : ['P','Q'];
    paragraph(cell,'The local Alexander test improves '+span(before)+' to '+span(bounds)+
      '. In the displayed knot order, the coefficients of '+math('P,Q')+
      ' in descending powers of '+math('z=t+t^{-1}')+' are '+
      polynomials.map(cs=>math('('+cs.join(',')+')')).join(' and ')+'.');
    paragraph(cell,'At '+math('p='+c.p)+', '+math(a)+' has simple root '+math(String(c.root))+
      ' with derivative '+math(String(c.slope))+'. The quadratic '+math('T^2-'+c.root+'T+1')+
      ' is irreducible modulo '+math(String(c.p))+'. For '+math('x='+c.lift)+
      ', the residues of '+math(a+'(x),'+b+'(x)')+' modulo '+math(String(c.modulus))+
      ' are '+math('0,'+c.other)+'. The second has odd valuation '+math(String(c.order))+'.');
  }
  if (record.colouring) {
    const c = record.colouring.certificate;
    paragraph(cell,'Over '+math(B+'mathbb F_{'+c.p+'}')+' at '+math('t='+c.t)+
      ', the reduced Alexander colouring dimensions are '+math(c.reducedNullities.join(', '))+
      '. Their difference gives the lower bound '+math(String(c.lower))+'.');
  }
  if (record.disputed) paragraph(cell,'A physical chirality has a proven bound incompatible with this printed interval. We omit the disputed range from the bounds.');
  paragraph(cell,'The original independent sweep gave '+span(record.independent)+' across the allowed hands.');
  for (const v of record.variants) {
    const names = math(v.pd.map(knot).join(', '+B+';'));
    const earlier = v.known.length ? v.known.map(([s,d]) => s+' '+math(String(d))).join(', ') : '';
    paragraph(cell,names+' (KnotInfo). At the sixth root the separate count tests give '+math(String(v.bounds[0]))+' and their joint sign constraint gives '+math(String(v.bounds[1]))+'. Across all angles the signed lower bound is '+math(String(v.bounds[3]))+'. The geometric path costs '+math(String(v.cost))+'.');
    if (v.path.length) {
      const names=[v.path[0][0],...v.path.map(edge=>edge[1])];
      paragraph(cell,math(names.map(knot).join(B+'longrightarrow'))+'. Replay '+v.path.map(e => e[2].replace('moon-gcts-','')+'['+e[3]+']').join(', ')+'.');
    }
    if (v.fks || v.congruence || earlier) {
      const claims=[];
      if (v.fks) claims.push('Friedl–Kitayama–Suzuki '+(v.fks===3?'exact ':'lower bound ')+math(String(v.fks)));
      if (v.congruence) claims.push('Kanenobu–Moriuchi congruence lower bound '+math(String(v.congruence)));
      if (earlier) claims.push('exact source: '+earlier);
      paragraph(cell,claims.join('. ')+'.');
    }
  }
  if (record.zekovicSourcePair) paragraph(cell,'Zeković distance-one table labels: '+record.zekovicSourcePair.join(', ')+'. The exact-source tag above is restricted to aligned and checked cases.');
}
function render() {
  const terms=byId('query').value.trim().toLowerCase().replaceAll('{','').replaceAll('}','').split(/[\s,]+/).filter(Boolean);
  const keep=filters[byId('filter').value];
  const found=all.filter(r=>keep(r) && terms.every(t=>r.moon.some(k=>k.includes(t))));
  if(terms.length){
    const score=r=>terms.filter(t=>r.moon.includes(t)).length;
    found.sort((a,b)=>score(b)-score(a));
  }
  const pages=Math.max(1,Math.ceil(found.length/perPage));
  page=Math.max(0,Math.min(page,pages-1));
  byId('status').textContent=found.length.toLocaleString()+' matching pairs. Page '+(page+1)+' of '+pages+'.';
  const body=byId('body');
  if (window.MathJax && MathJax.typesetClear) MathJax.typesetClear([body]);
  body.replaceChildren();
  for (const r of found.slice(page*perPage,(page+1)*perPage)) {
    const tr=body.insertRow();
    for (const value of [math(r.moon.map(knot).join(', '+B+';')),r.old?span(r.old):'Reversed',span(r.interval),span(r.local?.bounds || r.colouring?.bounds || r.best)])
      tr.insertCell().textContent=value;
    const btn=document.createElement('button');
    btn.textContent='Details';
    btn.setAttribute('aria-expanded','false');
    tr.insertCell().append(btn);
    let more;
    btn.addEventListener('click',()=>{
      if (more) {if(window.MathJax && MathJax.typesetClear) MathJax.typesetClear([more]);more.remove();more=null;btn.setAttribute('aria-expanded','false');return;}
      more=document.createElement('tr');more.className='case';tr.after(more);
      const cell=more.insertCell();cell.colSpan=5;
      evidence(r,cell);btn.setAttribute('aria-expanded','true');typeset([more]);
    });
  }
  byId('prev').disabled=page===0;byId('next').disabled=page>=pages-1;
  typeset([body]);
}
byId('prev').onclick=()=>{page--;render();};
byId('next').onclick=()=>{page++;render();};
for (const id of ['filter','query']) byId(id).addEventListener(id==='query'?'input':'change',()=>{page=0;render();});
const params=new URLSearchParams(location.search);
byId('filter').value=Object.hasOwn(filters,params.get('scope')) ? params.get('scope') : 'sweep';
byId('query').value=params.get('q') || '';
const load = async path => {
  const response = await fetch(path);
  if (!response.ok) throw Error(response.status);
  return response.json();
};
Promise.all([load('moon-table.json'), load('moon-colouring.json'), load('moon-local.json')])
  .then(([data, supplement, local])=>{
    const additions = new Map(supplement.improved.map(row=>[row.pair.join('|'),row]));
    const tests = new Map(local.improved.map(row=>[row.pair.join('|'),row]));
    all=data.map(row=>({...row,colouring:additions.get(row.moon.join('|')),local:tests.get(row.moon.join('|'))}));
    render();
  })
  .catch(()=>{byId('status').textContent='The catalogue could not load. The data and replay files are also available in the download.';});
