// Dual of four families of lines, expressed in physical coordinates.
// Integer lift addresses are exact. Grid intersections use floating point.
export const examples = {
  'pyth-345': [3,4,5], 'pyth-51213': [5,12,13], 'pyth-81517': [8,15,17]
};
// The same counters can also act on fixed octagonal edge directions.
export function pairKey(a,b){
  if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||a>=b||b>1000)return null;
  const c=Math.sqrt(a*a+b*b);
  if(c>1000||!Number.isInteger(c))return null;
  const gcd=(u,v)=>v?gcd(v,u%v):u;
  if(gcd(a,b)!==1)return null;
  const key='pair-'+a+'-'+b+'-'+c;
  examples[key]=[a,b,c];
  return key;
}
export const pairPresets=[[3,4],[5,12],[8,15],[16,63],[33,56]].map(([a,b])=>pairKey(a,b));
export function registerPair(key){
  const match=/^pair-(\d{1,4})-(\d{1,4})-(\d{1,4})$/.exec(key);
  return !!match && Math.hypot(+match[1],+match[2]).toFixed(0)===match[3] &&
    pairKey(+match[1],+match[2])===key;
}
export const colors = {'time-a':'#efae47','time-b':'#339d92','time-c':'#fff3d8'};
export const det = ([u,v],[x,y])=>u*y-v*x;
export const plus = ([x,y],[a,b])=>[x+a,y+b];
export const mul = (t,[x,y])=>[t*x,t*y];
export const J = ([x,y])=>[-y,x];
const dot = ([x,y],[a,b])=>x*a+y*b;
const frac = x=>x-Math.floor(x);
const pairs = [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]];
const positive = [1,0,3,2], negative = [2,3,1,0];

export function parameters([a,b,c],omit=-1,fixed=false){
  const r=c/a, s=b/a, D=b*b*c*c+4*a**4, x=(b*c+Math.sqrt(D))/(2*a*a), t=r*s+1;
  const G = [[r,t,1,1,1,s],[r,1,1,1,t,s],[r*t,t,1,t,t,s],[r*t,t,t,1,t,s]][omit] || [r*x,x,1,1,x,s];
  const [A,B,C,F,E]=G;
  const N=[[1,0],[0,A],[-F/A,B],[-E/A,C]];
  const basis=fixed?[[c,0],[c*Math.SQRT1_2,c*Math.SQRT1_2],[0,c],[-c*Math.SQRT1_2,c*Math.SQRT1_2]]:[[c,0],[b,a],[0,c],[-a,b]];
  const e=basis.map(v=>mul(1/c,v));
  const project=u=>mul(1/c, basis.reduce((sum,v,i)=>plus(sum,mul(u[i],v)),[0,0]));
  const p=project(N.map(v=>v[0])), q=project(N.map(v=>v[1]));
  // N(PN)^(-1) makes the image of a grid cell close to the cell itself.
  const L=N.map(([u,v])=>mul(1/det(p,q),[u*q[1]-v*p[1],v*p[0]-u*q[0]]));
  const period=omit<0?null:omit%2?[0,c,a,a]:[c,0,-a,-a];
  return {a,b,c,D,x,G,L,e,project,period,fixed,squareFraction:2*x/((r+2)*x+s+2),templates:c*c+b*b+2*a*(2*a+b+c)};
}

export function fourGrid(id,{radius=12,phase=0,omit=-1}={}){
  const triple=examples[id];
  const par=parameters(triple,omit,id.startsWith('pair-')), {a,b,c,L,e,project}=par;
  const shifts=[.137,.419,.793,.263].map((v,i)=>v+phase*[.21731,-.38217,.41323,-.16871][i]);
  const tiles=[], bound=radius+9;
  const ranges=L.map(n=>Math.ceil(bound*Math.hypot(...n)+2));
  for(const [i,j] of pairs){
    const determinant=det(L[i],L[j]);
    const kind=positive[i]===j?'time-a':j-i===2?'time-c':'time-b';
    const time=kind==='time-a'?a:kind==='time-c'?c:b;
    for(let k=-ranges[i]; k<=ranges[i]; k++)for(let l=-ranges[j]; l<=ranges[j]; l++){
      const y=mul(1/determinant,plus(mul(l+shifts[j],J(L[i])),mul(-k-shifts[i],J(L[j]))));
      if(dot(y,y)>bound*bound)continue;
      const f=L.map((n,h)=>dot(n,y)-shifts[h]);
      const z=f.map(Math.floor); z[i]=k-1; z[j]=l-1;
      const center=plus(project(z),mul(.5,plus(e[i],e[j])));
      if(dot(center,center)>radius*radius)continue;
      if(f.some((v,h)=>h!==i&&h!==j&&Math.abs(v-Math.round(v))<1e-9))
        throw Error('Nearly concurrent lines. Shift the phase slightly.');
      const coords=[z,...[[i],[i,j],[j]].map(set=>z.map((u,h)=>u+Number(set.includes(h))))];
      const keys=coords.map(v=>v.join(','));
      const strips=[i,j].map((d,h)=>{
        const other=h?i:j, upper=d<2?c:b;
        const change=positive[d]===other?a:negative[d]===other?-upper:0;
        const line=h?l:k;
        // Immediately before crossing, the arriving stream has fractional part 1.
        // Between crossings the weighted phases have zero relative drift.
        const before=u=>u===other?1:frac(Math.sign(u-d)*f[u]);
        const raw=a*(1-before(positive[d]))+upper*before(negative[d]);
        const start=d===omit?null:Math.floor(raw+1e-10);
        const end=start===null?null:start+change;
        if(start!==null&&(start<0||end<0||start>=a+upper||end>=a+upper))
          throw Error('Ambiguous strip phase.');
        return {d,line,start,end,change,order:det(L[d],y),max:a+upper-1};
      });
      tiles.push({kind,time,i,j,coords,keys,id:i+''+j+':'+keys[0],points:coords.map(project),center,strips});
    }
  }
  tiles.sort((p,q)=>dot(p.center,p.center)-dot(q.center,q.center));
  return {...par,tiles,construction:par.fixed?'Two-shape four-grid':'Pythagorean four-grid',phase};
}
