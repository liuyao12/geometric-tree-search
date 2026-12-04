// Toroidal oriented grid diagrams. Rows index the columns of their X and O.
export function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ state >>> 15, state | 1);
    x ^= x + Math.imul(x ^ x >>> 7, x | 61);
    return ((x ^ x >>> 14) >>> 0) / 4294967296;
  };
}
const inverse = perm => {
  const ix = [];
  perm.forEach((v,i) => { ix[v] = i; });
  return ix;
};
const distance = (a,b,n) => Math.min(Math.abs(a-b), n-Math.abs(a-b));
const swap = (p,a,b) => p === a ? b : p === b ? a : p;

export class Grid {
  constructor(x,o) {
    this.x=x; this.o=o; this.n=x.length;
    this.xr=inverse(x); this.or=inverse(o);
  }
  // The elbow consists of one mark and its two neighbours along the knot.
  elbow(row,type) {
    const x = type === 0;
    const col = (x ? this.x : this.o)[row];
    const farCol = (x ? this.o : this.x)[row];
    const farRow = (x ? this.or : this.xr)[col];
    return {col,farCol,farRow, dr:distance(row,farRow,this.n), dc:distance(col,farCol,this.n)};
  }
  canReduce(row,type,elbow=this.elbow(row,type)) {
    return this.n > 2 && elbow.dr === 1 && elbow.dc === 1 &&
      (type===0 ? this.x : this.o)[elbow.farRow] !== elbow.farCol;
  }
  anyReduction() {
    for (let r=0;r<this.n;r++) for (const t of [0,1]) if (this.canReduce(r,t)) return true;
    return false;
  }
  reduce(row,type) {
    const e=this.elbow(row,type);
    if (!this.canReduce(row,type,e)) throw Error("Illegal destabilization");
    const x=this.x.slice(), o=this.o.slice();
    (type===0 ? o : x)[e.farRow]=e.farCol;
    const shrink=p=>p.filter((_,i)=>i!==row).map(c=>c-Number(c>e.col));
    return new Grid(shrink(x),shrink(o));
  }
  legal(axis,i) {
    const j=(i+1)%this.n;
    const a=axis===0 ? this.x : this.xr, b=axis===0 ? this.o : this.or;
    const lo=Math.min(a[i],b[i]), hi=Math.max(a[i],b[i]), u=a[j], v=b[j];
    if (u===lo || u===hi || v===lo || v===hi) return false;
    return (lo<u && u<hi) === (lo<v && v<hi);
  }
  exchanges() {
    const out=[];
    for (const axis of [0,1]) for (let i=0;i<this.n;i++)
      if (this.legal(axis,i)) out.push({axis,i});
    return out;
  }
  exchange(axis,i) {
    const j=(i+1)%this.n;
    if (axis===1) return new Grid(this.x.map(c=>swap(c,i,j)),this.o.map(c=>swap(c,i,j)));
    const x=this.x.slice(),o=this.o.slice();
    [x[i],x[j]]=[x[j],x[i]]; [o[i],o[j]]=[o[j],o[i]];
    return new Grid(x,o);
  }
  follow(row,axis,i) { return axis===0 ? swap(row,i,(i+1)%this.n) : row; }
  // Inverse elementary destabilization. The new row and column meet at the
  // opposite mark. br and bc choose before (0) or after (1) the old mark.
  stabilize(row,type,br,bc) {
    const col=(type===0 ? this.x : this.o)[row], nr=row+br, nc=col+bc;
    const grow=p=>{
      const q=p.map(c=>c+Number(c>=nc)); q.splice(nr,0,-1); return q;
    };
    const x=grow(this.x),o=grow(this.o), same=type===0 ? x : o, other=type===0 ? o : x;
    same[row+Number(row>=nr)]=nc; same[nr]=col+Number(col>=nc); other[nr]=nc;
    return new Grid(x,o);
  }
  // Remove duplicate starts under cyclic row/column translations and X/O reversal.
  key() {
    const keys=[];
    for (let r=0;r<this.n;r++) for (const [a,b] of [[this.x,this.o],[this.o,this.x]]) {
      const shift=a[r], pairs=[];
      for(let j=0;j<this.n;j++) {
        const i=(r+j)%this.n;
        pairs.push((a[i]-shift+this.n)%this.n,(b[i]-shift+this.n)%this.n);
      }
      keys.push(pairs.join(","));
    }
    return keys.sort()[0];
  }
}

// The generator alone sees this construction from the elementary square.
export function scramble(n,seed) {
  const random=rng(seed), pick=k=>Math.floor(random()*k);
  let grid=new Grid([0,1],[1,0]);
  const history=[];
  while (grid.n<n) {
    const args=[pick(grid.n),pick(2),pick(2),pick(2)];
    grid=grid.stabilize(...args); history.push(["s",...args]);
    const steps=2*grid.n + pick(4*grid.n);
    for(let j=0;j<steps;j++) {
      const axis=pick(2),i=pick(grid.n);
      if(!grid.legal(axis,i)) continue;
      grid=grid.exchange(axis,i);history.push(["e",axis,i]);
    }
  }
  return {grid,history};
}
