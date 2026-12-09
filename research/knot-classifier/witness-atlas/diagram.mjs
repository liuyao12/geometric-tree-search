// The checked crossing array is in Regina's current label order.
export function drawDiagram(canvas, picture, flips, nextSite, labels, switching) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return [];
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr);
  if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0,0,width,height);
  if (!picture) return [];
  const {corners, crossings} = picture;
  const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
  const xmin = Math.min(...xs), xmax = Math.max(...xs);
  const ymin = Math.min(...ys), ymax = Math.max(...ys);
  const scale = Math.min((width - 55) / (xmax - xmin + 1), (height - 64) / (ymax - ymin + 1),
    crossings.length ? 80 : 150);
  const X = x => width / 2 + (x - (xmax + xmin) / 2) * scale;
  const Y = y => height / 2 + 9 - (y - (ymax + ymin) / 2) * scale;
  ctx.lineWidth = Math.max(1.55, Math.min(scale * .19, 5.5));
  ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#183c38";
  ctx.beginPath();
  corners.forEach(([x,y], i) => i ? ctx.lineTo(X(x),Y(y)) : ctx.moveTo(X(x),Y(y)));
  ctx.closePath();ctx.stroke();
  const changed = new Set(flips), gap = Math.min(scale * .36, ctx.lineWidth * 1.85);
  const points = crossings.map(([x,y,axis], i) => {
    const cx = X(x), cy = Y(y), phase = switching?.site === i ? switching.progress : 0;
    const horizontal = ((axis === "h") !== changed.has(i)) !== (phase > .5);
    const opening = gap * Math.abs(1 - 2 * phase);
    if (!opening) return [cx,cy];
    ctx.clearRect(cx-opening,cy-opening,2*opening,2*opening);
    ctx.beginPath();
    ctx.moveTo(cx-(horizontal?opening:0),cy-(horizontal?0:opening));
    ctx.lineTo(cx+(horizontal?opening:0),cy+(horizontal?0:opening));ctx.stroke();
    return [cx,cy];
  });
  if (points[nextSite]) {
    const [x,y] = points[nextSite];
    ctx.strokeStyle = "#b35230";ctx.lineWidth = 2;ctx.beginPath();
    ctx.arc(x,y,Math.min(scale*.47,Math.max(gap+2,6)),0,2*Math.PI);ctx.stroke();
  }
  if (labels) {
    ctx.font = "600 12px system-ui";ctx.lineWidth = 3;ctx.strokeStyle = "#fcfdf9";ctx.fillStyle = "#643520";
    points.forEach(([x,y],i) => {ctx.strokeText(String(i),x+3,y-4);ctx.fillText(String(i),x+3,y-4);});
  }
  return points;
}
