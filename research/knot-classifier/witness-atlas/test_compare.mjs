import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {braidDeterminant} from "./compare.mjs";

const load = name => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const catalog = load("catalog.json");
const distances = load("distances.json");
for (const record of catalog.edges) {
  const q = catalog.knots.find(knot => knot.id === record.start).q;
  const braid = Array.from({length: q}, () => [1, -2]).flat();
  const bounds = distances.edges[record.id];
  assert.equal(braidDeterminant({strands: 3, braid}).toString(), bounds.source_determinant);
  const site = record.moves[0][1];
  braid[site] *= -1;
  assert.equal(braidDeterminant({strands: 3, braid}).toString(), bounds.target_determinant);
}
assert.equal(braidDeterminant({strands: 1, braid: []}), 1n);
assert.equal(braidDeterminant({strands: 2, braid: [1]}), 1n);
assert.equal(braidDeterminant({strands: 3, braid: [1, 1, 1, -2]}), 3n);
assert.equal(braidDeterminant({strands: 2, braid: [-1, -1, -1]}), 3n);
assert.equal(braidDeterminant({strands: 3, braid: Array.from({length:47}, () => [1,-2]).flat()}),
  44140595050111976641n);
for (const spec of [{strands: 2, braid: [2]}, {strands: 2, braid: [1, 1]}, {strands: 0, braid: []}]) {
  assert.throws(() => braidDeterminant(spec));
}
