import {Grid,rng} from "../../research/knot-classifier/grid-exchange/grid.mjs";
import {coloring,isCrossing} from "../../research/knot-classifier/grid-exchange/one-crossing.mjs";
import {selectPointBranch} from "../../assets/gcts-point-branching.js";

export function checkedGrid(x,o) {
  const n=x?.length;
  if (!Array.isArray(x) || !Array.isArray(o) || n<2 || n>32 || o.length!==n)
    throw Error("Enter two equally long lists of 2 to 32 columns.");
  for (const values of [x,o]) {
    if (new Set(values).size!==n || !values.every(c=>Number.isInteger(c) && c>=0 && c<n))
      throw Error("Each list must use every column from 1 to the grid size exactly once.");
  }
  if (x.some((v,r)=>v===o[r])) throw Error("The two corners in a row must occupy different columns.");
  const g=new Grid(x.slice(),o.slice());
  let r=0, length=0;
  do { r=g.xr[o[r]]; length++; } while (r!==0);
  if (length!==n) throw Error("This grid contains a link. Enter one closed component.");
  return g;
}

export function visits(g) {
  const result=[];
  let r=0;
  do {
    const a=g.x[r], b=g.o[r], next=g.xr[b];
    for(let c=a+Math.sign(b-a);c!==b;c+=Math.sign(b-a))
      if((g.xr[c]<r)!==(g.or[c]<r) && g.xr[c]!==r && g.or[c]!==r)
        result.push({site:r*g.n+c,over:false});
    for(let y=r+Math.sign(next-r);y!==next;y+=Math.sign(next-r))
      if((g.x[y]<b)!==(g.o[y]<b) && g.x[y]!==b && g.o[y]!==b)
        result.push({site:y*g.n+b,over:true});
    r=next;
  } while(r!==0);
  return result;
}

function firstPass(word,base,over) {
  const seen=new Set(), sites=[];
  for(let i=0;i<word.length;i++) {
    const visit=word[(base+i)%word.length];
    if(seen.has(visit.site)) continue;
    seen.add(visit.site);
    if(visit.over!==over) sites.push(visit.site);
  }
  return sites;
}

// Moving the base point past a visit swaps which visit to this site is first.
export function descending(g) {
  const word=visits(g), crossings=word.length/2;
  let cost=firstPass(word,0,true).length, best=cost, base=0, over=true;
  for(let k=0;k<word.length;k++) {
    if(cost<best) { best=cost; base=k; over=true; }
    if(crossings-cost<best) { best=crossings-cost; base=k; over=false; }
    cost+=word[k].over ? 1 : -1;
  }
  return {kind:"traversal",base,over,sites:firstPass(word,base,over)};
}

export function bounds(g,signature=null,cataloguedPrime=false) {
  const traversal=descending(g), fox=coloring(g,[3,5,7,11,13,17,19,23,29,31,37,41,43,47]);
  const word=visits(g), pairs=new Map(),next=[],seen=new Set();
  let writhe=0,circles=word.length?0:1;
  word.forEach(({site,over},i)=>{
    if(pairs.has(site)) {
      const j=pairs.get(site);
      next[i]=(j+1)%word.length;next[j]=(i+1)%word.length;
    } else pairs.set(site,i);
    if(!over) {
      const r=Math.floor(site/g.n),c=site%g.n;
      writhe+=Math.sign(g.o[r]-g.x[r])*Math.sign(g.xr[c]-g.or[c]);
    }
  });
  for(let i=0;i<next.length;i++) if(!seen.has(i)) {
    circles++;
    for(let j=i;!seen.has(j);j=next[j])seen.add(j);
  }
  const diagramBound=Math.max(0,(Math.abs(writhe)-circles+1)/2);
  const lower=Math.max(fox||cataloguedPrime?1:0,diagramBound,signature===null?0:Math.abs(signature)/2);
  if(lower>traversal.sites.length) throw Error("The diagram disagrees with its lower bound.");
  return {lower,signature,cataloguedPrime,fox,traversal,writhe,circles,diagramBound};
}

function smallCorner(g,r,t) {
  const e=g.elbow(r,t);
  return Math.abs(e.col-e.farCol)===1 && Math.abs(e.farRow-r)===1 && g.canReduce(r,t,e);
}

export function applyMove(g,m) {
  const {kind,a,b}=m;
  if(!Number.isInteger(a)||!Number.isInteger(b)) throw Error("Invalid move index.");
  if(kind==="d" && a>=0 && a<g.n && (b===0||b===1) && smallCorner(g,a,b)) return g.reduce(a,b);
  if((a===0||a===1) && b>=0 && b<g.n-1 &&
     ((kind==="e" && g.legal(a,b)) || (kind==="x" && isCrossing(g,a,b)))) return g.exchange(a,b);
  throw Error("This move is illegal on its input grid.");
}

export function verify(g,proof) {
  if(proof.kind==="traversal") {
    const word=visits(g);
    if(!Number.isInteger(proof.base)||proof.base<0||proof.base>=Math.max(1,word.length)||
       typeof proof.over!=="boolean"||!Array.isArray(proof.sites)) throw Error("Invalid traversal.");
    const needed=firstPass(word,proof.base,proof.over);
    if(needed.length!==proof.sites.length||needed.some((v,i)=>v!==proof.sites[i]))
      throw Error("Crossing list does not give the stated traversal.");
    return needed.length;
  }
  if(proof.kind!=="grid" || !Array.isArray(proof.moves)) throw Error("Invalid grid certificate.");
  let changes=0;
  for(const m of proof.moves) { g=applyMove(g,m); changes+=Number(m.kind==="x"); }
  if(g.n!==2) throw Error("The move list does not end at the elementary square.");
  return changes;
}

function choices(g,left,exchanges) {
  const moves=[];
  function add(kind,a,b) {moves.push({id:moves.length,kind,a,b});}
  for(let r=0;r<g.n;r++) for(let t=0;t<2;t++) if(smallCorner(g,r,t)) add("d",r,t);
  // This bounded search contracts an available corner before any exchanges.
  if(moves.length) return moves;
  for(let a=0;a<2;a++) for(let b=0;b<g.n-1;b++) {
    if(exchanges && g.legal(a,b)) add("e",a,b);
    if(left && isCrossing(g,a,b)) add("x",a,b);
  }
  return moves;
}

// The only frontier obligation at a live path tip is its next grid move.
// All choices for that tip share its support. Budgets and the grid are
// immutable on descent. Store failures only after the siblings are exhausted.
export function* search(start,limits,evidence) {
  const {lower,traversal}=evidence, {seed,maxChanges,nodeCap}=limits;
  const cap=Math.min(maxChanges,traversal.sites.length), random=rng(seed);
  let nodes=0,backs=0, hitLimit=false, endGrid=start;
  let incumbent=null, best=traversal.sites.length;
  const path=[], foxCache=new Map();
  function event(kind,g,depth,spent,more={}) {return {kind,g,depth,spent,nodes,backs,...more};}
  function* visit(g,left,exchanges,pass,failed,spent,changed) {
    if(nodes>=nodeCap) {hitLimit=true;return null;}
    nodes++;
    if(g.n===2) {endGrid=g;return {kind:"grid",moves:path.slice()};}
    const key=g.x.join(",")+"/"+g.o.join(",");
    const state=key+"|"+left+"|"+exchanges;
    if(failed.has(state)) return "This grid and remaining budgets were already explored.";
    if(!left && changed) {
      if(!foxCache.has(key)) foxCache.set(key,Boolean(coloring(g,[3,5,7,11,13])));
      if(foxCache.get(key)) return "A nonconstant Fox coloring rules out a zero-change finish.";
    }
    const moves=choices(g,left,exchanges);
    const branch=selectPointBranch([{introducedAt:path.length,legal:moves}],random);
    for(const {placement:m} of branch.moves) {
      if(nodes>=nodeCap) {hitLimit=true;return null;}
      const child=applyMove(g,m),paid=Number(m.kind==="x");
      path.push(m);
      yield event("move",child,path.length,spent+paid,{from:g,move:m});
      const result=yield* visit(child,left-paid,m.kind==="d"?pass:exchanges-Number(m.kind==="e"),pass,failed,spent+paid,paid>0);
      if(result?.kind==="grid" || hitLimit) return result;
      path.pop(); backs++;
      yield event("back",g,path.length,spent,{from:child,move:m,reason:result});
    }
    failed.add(state);
    return branch.dead?"No allowed grid move remains here.":"All alternatives at this grid were exhausted.";
  }
  for(let pass=0;pass<=2 && !hitLimit;pass++) for(let k=lower;k<=cap && (!incumbent || k<best);k++) {
    path.length=0;
    yield event("pass",start,0,0,{k,pass});
    const found=yield* visit(start,k,pass,pass,new Set(),0,true);
    if(found?.kind==="grid") {
      const upper=verify(start,found);
      best=upper;incumbent=found;
      if(upper===lower) return event("done",endGrid,path.length,upper,{proof:found,upper,ending:"square"});
      yield event("witness",endGrid,path.length,upper,{proof:found,upper});
    }
    if(hitLimit) break;
  }
  return event("done",start,0,0,{proof:incumbent??traversal,upper:verify(start,incumbent??traversal),
    ending:hitLimit?"budget":lower>cap?"lowcap":"bounded"});
}
