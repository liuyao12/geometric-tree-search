// Run with Node.js: node weaving-shadow.mjs
import assert from "node:assert/strict";
import { selectPointBranch } from "../../../assets/gcts-point-branching.js";
import { rng } from "../grid-exchange/grid.mjs";

function gcd(a, b) { return b ? gcd(b, a % b) : a; }

// Trace the closed braid itself, independently of the word formula in the proof.
function traversal(p, q) {
  const positions = Array.from({length: p}, (_, i) => i);
  const visits = positions.map(() => []);
  let site = 0;
  for (let row = 0; row < q; row++) {
    for (let i = 1; i < p; i++, site++) {
      const left = positions[i-1], right = positions[i];
      visits[left].push({site, over: i % 2 === 1});
      visits[right].push({site, over: i % 2 === 0});
      positions[i-1] = right;
      positions[i] = left;
    }
  }
  const order = [];
  let strand = 0;
  do {
    order.push(...visits[strand]);
    strand = positions.indexOf(strand);
  } while (strand !== 0);
  assert.equal(order.length, 2*(p-1)*q);
  return order;
}

function endpoints(order) {
  const ends = Array.from({length: order.length/2}, () => []);
  order.forEach(({site}, i) => ends[site].push(i));
  return ends;
}

function intersect([a,b], [c,d]) {
  return (a<c && c<b) !== (a<d && d<b);
}

// Each age-zero slot accepts one site. Sites increase by slot to remove
// permutation duplicates. The only additional incompatibility is interleaving.
// Positive support is the slot itself, so distinct slots have no adjacency.
function search(ends, size, seed, limit) {
  const random = rng(seed), values = Array(size).fill(null);
  let nodes = 0, dead = 0;
  function visit() {
    if (nodes >= limit) return null;
    nodes++;
    const frontier = [];
    for (let k = 0; k < size; k++) {
      if (values[k] !== null) continue;
      const legal = [];
      for (let s = k; s <= ends.length-size+k; s++) {
        if (values.some((v,j) => v !== null && (
          (j<k ? s-v < k-j : v-s < j-k) || intersect(ends[s], ends[v])
        ))) continue;
        legal.push({id:k*ends.length+s, k, s});
      }
      frontier.push({introducedAt:0, legal});
    }
    if (!frontier.length) return values.slice();
    const branch = selectPointBranch(frontier, random);
    if (branch.dead) dead++;
    for (const {placement:{k,s}} of branch.moves) {
      values[k] = s;
      const found = visit();
      values[k] = null;
      if (found || nodes >= limit) return found;
    }
    return null;
  }
  const chords = visit();
  return {chords, nodes, dead};
}

// Successive removal of p rows or q columns. The stride is always that
// of the original diagram, so the resulting site IDs can be switched in it.
function euclideanChords(p,q) {
  const stride = p-1, free = [];
  while (p>1 && q>1) {
    if (q>p) { q %= p; continue; }
    p -= q;
    for (let t=0;t<q;t++) free.push(t*stride+p-1);
  }
  for (let i=1;i<p;i++) free.push(i-1);
  return free.sort((a,b)=>a-b);
}

// Lift an exterior lobe over the rest, meeting its own crossings first
// on top, or reflect every prescribed choice on that lobe. Keep the cheaper
// choice and erase the lobe. Its closing crossing is free in both choices.
function switches(order, chords) {
  const free = new Set(chords), chosen = [];
  let current = order;
  while (current.length) {
    let arc = current, closing = null;
    if (free.size) {
      const marks = current.flatMap(({site}, i) => free.has(site) ? [i] : []);
      const j = marks.findIndex((i,k) =>
        current[i].site === current[marks[(k+1)%marks.length]].site);
      assert.ok(j >= 0, "Protected chords interleave");
      const start = marks[j], end = marks[(j+1)%marks.length];
      closing = current[start].site;
      arc = start<end ? current.slice(start+1,end) :
        current.slice(start+1).concat(current.slice(0,end));
      free.delete(closing);
    }
    const above = [], below = [], removed = new Set();
    if (closing !== null) removed.add(closing);
    for (const {site,over} of arc) {
      if (removed.has(site)) continue;
      removed.add(site);
      (over ? below : above).push(site);
    }
    chosen.push(...(above.length <= below.length ? above : below));
    current = current.filter(({site}) => !removed.has(site));
  }
  assert.equal(free.size,0);
  assert.ok(chosen.length <= (order.length/2-chords.length)/2);
  return chosen.sort((a,b)=>a-b);
}

function validate(ends, free, p) {
  assert.equal(new Set(free).size, p-1);
  for (let i=0;i<free.length;i++) {
    for (let j=0;j<i;j++) assert.ok(!intersect(ends[free[i]],ends[free[j]]));
  }
}

const examples = [];
for (const [p,q] of [[3,2],[3,7],[4,3],[4,5],[5,2],[5,3],[5,7],
                       [6,5],[7,3],[7,5],[8,5],[9,4],[10,3],[11,4]]) {
  const order=traversal(p,q), ends=endpoints(order);
  const result=search(ends,p-1,17,200000);
  if (result.chords) validate(ends,result.chords,p);
  const free=euclideanChords(p,q);
  validate(ends,free,p);
  examples.push({p,q,seed:17,...result,
    switches:result.chords ? switches(order,result.chords) : null,
    euclidean:{chords:free, switches:switches(order,free)},
    budget:(p-1)*(q-1)/2});
}
let audited = 0;
for (let p=2;p<=32;p++) for (let q=2;q<=32;q++) {
  if (gcd(p,q)!==1) continue;
  const order=traversal(p,q), free=euclideanChords(p,q);
  validate(endpoints(order),free,p);
  switches(order,free);
  audited++;
}
console.log(JSON.stringify({nodeLimit:200000, examples,
  euclideanAudit:{maxStrands:32,maxRows:32,diagrams:audited}},null,2));
