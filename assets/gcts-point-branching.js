// Quotient internal symmetries before constructing any point domains.
// Use the same origin for weights and decorations. The returned representatives
// retain their input frames, so no world-space placement is translated here.
export function distinctPointOrientations(orientations, {
  entries = orientation => orientation.occupancy.values(),
  decoration = () => null
} = {}) {
  const seen = new Set();
  function compare(a, b) {
    for (let i = 0; i < a.point.length; i++) {
      const difference = a.point[i] - b.point[i];
      if (difference) return difference;
    }
    return 0;
  }
  return orientations.filter(orientation => {
    const support = Array.from(entries(orientation)).filter(e => e.weight > 0).sort(compare);
    if (!support.length) return false;
    const origin = support[0].point;
    const weights = support.map(({point,weight}) =>
      [point.map((x,i) => x - origin[i]), weight]);
    const key = JSON.stringify([orientation.tile, weights, decoration(orientation, origin)]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Geometry-free GCTS scheduling over frontier points and legal placement IDs.
// Callers supply complete domains and restore point introduction ages on rollback.
export function selectPointBranch(frontier, random = Math.random, { restrictToPoint = true, isAdjacent, placementKey } = {}) {
  // For filters depending on the original frame, take the quotient after
  // filtering. A single global representative keeps shared incidences equal.
  if (placementKey) {
    const representatives = new Map();
    frontier = frontier.map(point => {
      const legal = new Set();
      for (const placement of point.legal) {
        const key = placementKey(placement);
        if (!representatives.has(key)) representatives.set(key, placement);
        legal.add(representatives.get(key));
      }
      return {...point, legal: [...legal]};
    });
  }
  const dead = frontier.find(point => point.legal.length === 0);
  if (dead) return { dead, forced: false, moves: [] };
  const forced = frontier.find(point => point.legal.length === 1);
  if (forced) return { dead: null, forced: true, moves: [{ placement: forced.legal[0], frontier: forced }] };
  let oldest = Infinity;
  for (const point of frontier) oldest = Math.min(oldest, point.introducedAt);
  const pool = new Map();
  for (const point of frontier) {
    if (point.introducedAt !== oldest) continue;
    for (const placement of point.legal) {
      if (!pool.has(placement.id)) pool.set(placement.id, { placement, frontier: point });
    }
  }
  let moves = [...pool.values()];
  for (let i = moves.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [moves[i], moves[j]] = [moves[j], moves[i]];
  }
  if (isAdjacent) {
    const nearby = [], others = [];
    for (const move of moves) {
      (isAdjacent(move.placement) ? nearby : others).push(move);
    }
    moves = [...nearby, ...others];
  }
  if (restrictToPoint && moves.length) {
    const point = moves[0].frontier;
    const alternatives = new Set(point.legal.map(placement => placement.id));
    moves = moves.filter(move => alternatives.has(move.placement.id))
      .map(move => ({ ...move, frontier: point }));
  }
  return { dead: null, forced: false, moves };
}
