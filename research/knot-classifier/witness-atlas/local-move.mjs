// Standard local projections. The boundary points stay fixed as the strands move.
// The full lattice pictures before and after the move are drawn by diagram.mjs.
const paper = "#fcfdf9", moving = "#a3472c", strand = "#183c38";

export function localStrands(move, progress, horizontalOver = true) {
  const [kind] = move;
  const line = (y, slope = 0) => u => [8 + 144*u, y + slope*(u-.5)];
  const fixed = at => ({at, color:strand});
  const active = at => ({at, color:moving});
  const middle = u => 4*u*(1-u);
  if (kind === "switch") {
    // Redraw only the overpassing strand's bridge. At the crossing change
    // the gap closes completely, then opens on the other strand.
    const horizontal = fixed(line(39)), vertical = active(u => [80, 7+64*u]);
    const over = horizontalOver !== (progress > .5) ? horizontal : vertical;
    const under = over === horizontal ? vertical : horizontal;
    return [under, {...over, clearance:Math.abs(1 - 2*progress)}];
  }
  if (kind === "r1" || kind === "r1up") {
    const curl = kind === "r1up" ? progress : 1-progress;
    const reflect = kind === "r1up" && move[4] === -1 ? -1 : 1;
    const at = u => {
      const s = 2*u-1;
      return [80 + 72*((1-2.4*curl)*s + 2.4*curl*s**3), 39 + 30*reflect*curl*(1-s*s)];
    };
    // For a loop the two visits to its crossing have parameters ±root.
    // Cut a short gap in only one visit, capped before the cusp degeneracy.
    if (2.4*curl <= 1) return [active(at)];
    const root = Math.sqrt(1 - 1/(2.4*curl));
    const gap = Math.min(root*.15, .025);
    const under = (1-root)/2;
    return [active(u => at((under-gap)*u)), active(u => at(under+gap+(1-under-gap)*u))];
  }
  if (kind === "r2" || kind === "r2up") {
    const bigon = kind === "r2up" ? progress : 1-progress;
    return [fixed(line(35)), {...active(u => [8+144*u, 60-49*bigon*middle(u)]), clearance:1}];
  }
  if (kind === "r3") {
    const direction = move[2] === 1 ? -1 : 1;
    return [fixed(line(39,57)), {...fixed(line(39,-57)), clearance:1},
      {...active(u => [8+144*u, 39+direction*16*(2*progress-1)*middle(u)]), clearance:1}];
  }
  return [];
}

export function drawLocalMove(canvas, move, progress, horizontalOver) {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(canvas.clientWidth*ratio), h = Math.round(canvas.clientHeight*ratio);
  if (!w || !h) return;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(w/160,0,0,h/78,0,0);
  ctx.fillStyle = paper;
  ctx.fillRect(0,0,160,78);
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  for (const path of localStrands(move, progress, horizontalOver)) {
    ctx.beginPath();
    ctx.moveTo(...path.at(0));
    for (let i=1;i<=90;i++) ctx.lineTo(...path.at(i/90));
    if (path.clearance) {
      ctx.lineWidth = 3.4+7*path.clearance;
      ctx.strokeStyle = paper;
      ctx.stroke();
    }
    ctx.lineWidth = 3.4; ctx.strokeStyle = path.color; ctx.stroke();
  }
}

export function localCaption(move, reverse) {
  const kind = move[0];
  if (kind === "switch") return "Switch the crossing";
  if (kind === "r3") return "Slide past the crossing";
  const inserting = kind.endsWith("up") !== reverse;
  return (inserting ? "Insert" : "Remove") + (kind.startsWith("r1") ? " a curl" : " a bigon");
}
