// Dynamic programming over grid size and a budget of one crossing change.
// Only ordinary commutations, destabilizations, and a cross-commutation
// of four distinct, alternating endpoints are admitted.

export function isCrossing(g,axis,i) {
  const p=axis?g.xr:g.x,q=axis?g.or:g.o,j=(i+1)%g.n;
  const lo=Math.min(p[i],q[i]),hi=Math.max(p[i],q[i]),u=p[j],v=q[j];
  return u!==lo && u!==hi && v!==lo && v!==hi && ((lo<u && u<hi)!==(lo<v && v<hi));
}
export function *crossings(g) {
  for(const axis of [0,1]) for(let i=0;i<g.n;i++) {
    if(isCrossing(g,axis,i))
      yield {move:["x",axis,i],grid:g.exchange(axis,i)};
  }
}
function *reductions(g) {
  for(let row=0;row<g.n;row++) for(const type of [0,1]) if(g.canReduce(row,type))
    yield {move:["d",row,type],grid:g.reduce(row,type)};
}
// Assign one Fox colour to each vertical strand. A horizontal underpass
// updates its travelling colour to twice the overstrand minus its old value.
export function coloring(g,primes=[3,5,7,11,13]) {
  const matrix=[];
  for(let row=0;row<g.n;row++) {
    const from=g.x[row],to=g.o[row],step=Math.sign(to-from);
    let coeff=Array(g.n).fill(0);coeff[from]=1;
    for(let c=from+step;c!==to;c+=step) if((g.xr[c]<row)!==(g.or[c]<row)) {
      coeff=coeff.map(v=>-v);coeff[c]+=2;
    }
    coeff[to]--;matrix.push(coeff);
  }
  for(const prime of primes) {
    const mod=x=>(x%prime+prime)%prime, a=matrix.map(r=>r.map(mod)),pivots=[];
    for(let c=0;c<g.n;c++) {
      const r=pivots.length,k=a.findIndex((v,i)=>i>=r && v[c]!==0);
      if(k<0)continue;
      [a[r],a[k]]=[a[k],a[r]];
      let inv=1;while(mod(inv*a[r][c])!==1)inv++;
      a[r]=a[r].map(v=>mod(v*inv));
      for(let i=0;i<a.length;i++) if(i!==r && a[i][c]) {
        const factor=a[i][c];a[i]=a[i].map((v,j)=>mod(v-factor*a[r][j]));
      }
      pivots.push(c);
    }
    if(pivots.length+1>=g.n)continue;
    const free=a[0].findIndex((v,c)=>!pivots.includes(c));
    const colors=Array(g.n).fill(0);colors[free]=1;
    pivots.forEach((c,i)=>{colors[c]=mod(-a[i][free]);});
    if(new Set(colors).size<2) throw Error("Expected a nonconstant Fox coloring");
    return {prime,colors};
  }
  return null;
}

export function crossingLayer({n,reps,grid,classOf,zero,previous,distances,walk}) {
  function value(g,remaining) {
    if(g.n===2)return 0;
    if(g.n===n)return (remaining?one:zero)[classOf(g)];
    return previous.value(g,remaining);
  }
  const seeds=[];
  for(let cls=0;cls<reps.length;cls++) {
    const g=grid(reps[cls]);
    if(zero[cls]>=0 || [...crossings(g)].some(x=>zero[classOf(x.grid)]>=0) ||
       [...reductions(g)].some(x=>value(x.grid,1)>=0)) seeds.push(cls);
  }
  const one=distances(reps.length,seeds,walk);
  function route(g,remaining) {
    if(g.n===2)return [];
    if(g.n<n)return previous.route(g,remaining);
    if(remaining && value(g,0)>=0)return route(g,0);
    const d=value(g,remaining);
    if(d<0) throw Error("No route in this layer");
    if(d>0) {
      for(const {axis,i} of g.exchanges()) {
        const child=g.exchange(axis,i);
        if(value(child,remaining)===d-1)return [["e",axis,i],...route(child,remaining)];
      }
    } else {
      if(remaining) for(const x of crossings(g)) if(value(x.grid,0)>=0)return [x.move,...route(x.grid,0)];
      for(const x of reductions(g)) if(value(x.grid,remaining)>=0)return [x.move,...route(x.grid,remaining)];
    }
    throw Error("No descending certificate edge");
  }
  const summary={size:n,classes:reps.length,zero:0,oneWithColoring:0,upperBoundOnly:0,noBoundedRoute:0};
  const certificates=[],unreached=[];
  // Try concrete upper bounds for the few diagrams outside the one-crossing
  // layer. An unsuccessful probe has no negative mathematical implication.
  function extraChanges(g,extra) {
    if(value(g,1)>=0)return route(g,1);
    if(!extra)return null;
    for(const change of crossings(g)) {
      const tail=extraChanges(change.grid,extra-1);
      if(tail)return [change.move,...tail];
    }
    return null;
  }
  for(let cls=0;cls<reps.length;cls++) {
    if(zero[cls]>=0){summary.zero++;continue;}
    const g=grid(reps[cls]);
    if(one[cls]<0){
      summary.noBoundedRoute++;
      const upper=extraChanges(g,1)??extraChanges(g,2);
      unreached.push({x:g.x,o:g.o,upper});continue;
    }
    const moves=route(g,1),fox=coloring(g);
    if(moves.filter(m=>m[0]==="x").length!==1) throw Error("Expected one crossing change");
    summary[fox?"oneWithColoring":"upperBoundOnly"]++;
    certificates.push({x:g.x,o:g.o,moves,fox});
  }
  return {value,route,summary,certificates,unreached};
}
