"""Render the 47-step certificate. Requires Pillow, DejaVu fonts, and ffmpeg with libx264.

Run python render-3370.py beside 3370-frames.json and 3370-height15.json.
Use --font-dir and --ffmpeg for installations outside the normal search paths.
"""
import argparse
import hashlib
import json
import math
import os
import shutil
import subprocess
import tempfile
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


HERE = Path(__file__).resolve().parent
W, H, FPS = 1280, 720, 24
PAPER, INK, MUTED, LINE = "#faf8f2", "#17322e", "#50635c", "#d7dbd2"
TEAL, PALE = "#00756b", "#d4e9dd"
RUST, BLUSH = "#aa4224", "#f6dfce"
SW, SH = 464, 416
MODEL_W, MODEL_H = 206, 153
S = 3
LANCZOS = Image.Resampling.LANCZOS
FONT_DIR = None


@lru_cache(maxsize=None)
def font(size, style="regular"):
    files = {"regular": "DejaVuSans.ttf", "bold": "DejaVuSans-Bold.ttf",
             "serif": "DejaVuSerif.ttf"}
    filename = files[style]
    return ImageFont.truetype(str(FONT_DIR / filename) if FONT_DIR else filename, size)


def lettering(d, at, text, size=18, fill=INK, style="regular", anchor="la"):
    d.text(at, text, font=font(size, style), fill=fill, anchor=anchor)


def ease(x):
    x = min(1, max(0, x))
    return x * x * (3 - 2 * x)


def polyline(d, points, fill, width):
    if len(points) < 2:
        return
    points = [(round(x), round(y)) for x, y in points]
    d.line(points, fill=fill, width=width, joint="curve")
    r = (width - 1) / 2
    for x, y in (points[0], points[-1]):
        d.ellipse((x-r, y-r, x+r, y+r), fill=fill)


def trim(points, distance):
    """Start an arc the specified arclength away from an undercrossing."""
    for i, (a, b) in enumerate(zip(points, points[1:])):
        length = math.dist(a, b)
        if length > distance:
            r = distance / length
            return [(a[0]+(b[0]-a[0])*r, a[1]+(b[1]-a[1])*r), *points[i+1:]]
        distance -= length
    return []


def map_point(p):
    return ((SW/2 + .433*(p[0]-500))*S, (SH/2 - .433*(p[1]-500))*S)


def rounded_circle(points, u):
    """Round the certificate's simple rectangle by a radial planar isotopy."""
    if len(points) != 5 or points[0] != points[-1]:
        raise ValueError("The final isotopy expects the certificate's rectangle")
    cx = (min(x for x,y in points) + max(x for x,y in points)) / 2
    cy = (min(y for x,y in points) + max(y for x,y in points)) / 2
    rx = max(x for x,y in points) - cx
    ry = max(y for x,y in points) - cy
    if any(abs(abs(x-cx)-rx) > .01 or abs(abs(y-cy)-ry) > .01 for x,y in points):
        raise ValueError("Unexpected final polygon")
    angles = [2*math.pi*i/320 for i in range(320)]
    angles += [math.atan2(y-cy,x-cx) % (2*math.pi) for x,y in points[:-1]]
    path = []
    for a in sorted(angles):
        co, si = math.cos(a), math.sin(a)
        rect_r = 1 / max(abs(co)/rx, abs(si)/ry)
        r = (1-u)*rect_r + u*215
        path.append(((1-u)*cx+u*500 + r*co, (1-u)*cy+u*500 + r*si))
    return path + path[:1]


def diagram(frame, site, switch=False, swapped=None, blend=1, rounding=0):
    image = Image.new("RGB", (SW*S, SH*S), PAPER)
    d = ImageDraw.Draw(image)
    ink, pale = (RUST, BLUSH) if switch else (TEAL, PALE)
    cross = {c["id"]: c for c in frame["crossings"]}
    active = set(site.get("crossings", []))
    active_arcs = set(site.get("arcs", []))
    points = {i: map_point(c["point"]) for i,c in cross.items()}
    radius = {}
    for i,(x,y) in points.items():
        gap = min((math.dist((x,y),p) for j,p in points.items() if i != j), default=70*S)
        radius[i] = min(6.5*S, max(2.2*S, gap*.36))
        if i in active:
            r = 12*S if switch else 8*S
            d.ellipse((x-r,y-r,x+r,y+r), fill=pale, outline=ink, width=S)
    if "circle" in frame:
        pts = rounded_circle(frame["circle"], rounding) if rounding else frame["circle"]
        polyline(d, [map_point(p) for p in pts], ink, 4*S)
    for arc in frame["arcs"]:
        pts = [map_point(p) for p in arc["points"]]
        for end in ("from", "to"):
            i, branch = arc[end]
            under = float(branch != cross[i]["overBranch"])
            if swapped == i:
                under = max(0,2*blend-1) if under else max(0,1-2*blend)
            if end == "to":
                pts.reverse()
            pts = trim(pts, radius[i]*under)
        pts.reverse()
        if arc["id"] in active_arcs:
            polyline(d, pts, ink, round(3.4*S))
        else:
            polyline(d, pts, INK, round(2.8*S))
    if switch:
        for i in active:
            # Colour only the short pieces at the site. Keep the exact gaps.
            for arc in frame["arcs"]:
                for end in ("from", "to"):
                    if arc[end][0] != i:
                        continue
                    data = arc["points"] if end == "from" else arc["points"][::-1]
                    a, b = map_point(data[0]), map_point(data[1])
                    length = math.dist(a,b)
                    if not length:
                        continue
                    f = arc[end][1] != cross[i]["overBranch"]
                    if swapped == i:
                        f = max(0,2*blend-1) if f else max(0,1-2*blend)
                    start = radius[i]*f
                    stop = min(length*.8, 10*S)
                    if start < stop:
                        polyline(d, [(a[0]+(b[0]-a[0])*s/length,
                                      a[1]+(b[1]-a[1])*s/length) for s in (start,stop)], ink, 3*S)
    return image.resize((SW,SH), LANCZOS)


def switch_detail(frame, site, u):
    """Enlarge the actual four rays at the switched crossing, preserving orientation."""
    crossing = next(c for c in frame["crossings"] if c["id"]==site["crossings"][0])
    im = Image.new("RGB",(MODEL_W*S,MODEL_H*S),BLUSH)
    d = ImageDraw.Draw(im)
    center = (MODEL_W*S/2, MODEL_H*S/2)
    for arc in frame["arcs"]:
        for end in ("from","to"):
            label, branch = arc[end]
            if label!=crossing["id"]:
                continue
            a,b = (arc["points"][:2] if end=="from" else arc["points"][-2:][::-1])
            dx,dy = b[0]-a[0],a[1]-b[1]
            length = math.hypot(dx,dy)
            dx,dy = dx/length,dy/length
            goes_over = branch==crossing["overBranch"]
            gap = 12*S*(max(0,1-2*u) if goes_over else max(0,2*u-1))
            ray = 1/max(abs(dx)/(83*S),abs(dy)/(60*S))
            polyline(d,[(center[0]+dx*r,center[1]+dy*r) for r in (gap,ray)],
                     RUST if goes_over else INK,5*S)
    return im.resize((MODEL_W,MODEL_H),LANCZOS)


def local_model(kind, u):
    """Animated elementary disk pictures; orientation and reflection vary by site."""
    bg = BLUSH if kind == "switch" else PALE
    color = RUST if kind == "switch" else TEAL
    im = Image.new("RGB", (MODEL_W*S, MODEL_H*S), bg)
    d = ImageDraw.Draw(im)

    def sample(f, start=-1, stop=1, count=150):
        return [((MODEL_W/2+x*82)*S,(MODEL_H/2-y*67)*S)
                for x,y in (f(start+(stop-start)*i/count) for i in range(count+1))]

    def stroke(f, color, start=-1, stop=1, bridge=False):
        pts = sample(f, start, stop)
        if bridge:
            polyline(d, pts, bg, 12*S)
        polyline(d, pts, color, 4*S)

    if kind in ("r1", "r1up"):
        t = u if kind == "r1up" else 1-u
        a = -.55 + 2.25*t
        def curve(z):
            return (-.7+1.65*z*z, .94*(z**3-a*z*(1-z*z)))
        stroke(curve, color)
        if a > .02:
            root = math.sqrt(a/(1+a))
            width = min(.13,root*.32,(1-root)*.65)
            stroke(curve, color, root-width,root+width, True)
    elif kind in ("r2", "r2up"):
        t = u if kind == "r2up" else 1-u
        a = .15 + 1.57*t
        stroke(lambda x:(x,-.05), INK)
        stroke(lambda x:(x,.7-a*(1-x*x)), color, bridge=True)
    elif kind == "r3":
        stroke(lambda x:(x,-.70*x), INK)
        stroke(lambda x:(x,.70*x), INK, bridge=True)
        stroke(lambda x:(x,(-.73+1.46*u)*(1-x*x)), color, bridge=True)
    else:
        raise ValueError(kind)
    return im.resize((MODEL_W,MODEL_H), LANCZOS)


MOVES = {
    "r1": ("Remove a curl", "Reidemeister I"),
    "r1up": ("Introduce a curl", "Reidemeister I"),
    "r2": ("Remove a bigon", "Reidemeister II"),
    "r2up": ("Introduce a bigon", "Reidemeister II"),
    "r3": ("Slide a strand across a crossing", "Reidemeister III"),
    "switch": ("Switch a crossing", "Crossing switch"),
}


def timeline(data, certificate):
    operations = certificate["setup"] + [["switch",i] for i in certificate["switches"]] + certificate["afterSwitches"]
    assert len(operations) == len(data["moves"]) == 47 and len(data["frames"]) == 48
    chapters = []
    frame = 0
    for i in range(48):
        if i:
            m = data["moves"][i-1]
            assert m["operation"] == operations[i-1] and (m["before"],m["after"]) == (i-1,i)
            kind = "r1up" if m["kind"] == "curl" else m["kind"]
            title = MOVES[kind][0]
            if kind == "switch":
                title = "Switch crossing " + str(m["operation"][1])
        else:
            kind, title = "start", "Catalogue diagram"
        n = (110 if i==47 else 83 if kind=="switch" else 69 if not i else 52)
        ready = (47 if kind=="switch" else 35 if i else 0)
        chapters.append(dict(step=i, time=frame/FPS, settled=(frame+ready)/FPS, end=(frame+n)/FPS,
                             frame=frame, settledFrame=frame+ready, endFrame=frame+n,
                             title=title, kind=kind, crossings=data["frames"][i]["crossingCount"]))
        frame += n
    return dict(schemaVersion=1, fps=FPS, duration=frame/FPS, totalFrames=frame, chapters=chapters)


def base(ch, before, after):
    i, k = ch["step"], ch["kind"]
    c = RUST if k=="switch" else TEAL
    im = Image.new("RGB", (W,H), PAPER)
    d = ImageDraw.Draw(im)
    lettering(d,(42,26),"13n3370   /   Unknotting certificate",17,MUTED)
    lettering(d,(40,49),"A two-switch unknotting",40,INK,"serif")
    lettering(d,(1237,56),f"Step {i} of 47" if i else "Starting diagram",22,INK,"bold","ra")
    d.line((42,111,1238,111), fill=LINE,width=2)
    if i:
        for middle, side, state in ((266,"Before",before),(1014,"After",after)):
            number = state["crossingCount"]
            lettering(d,(middle,126),f"{side}   /   State {state['number']}",17,MUTED,anchor="ma")
            lettering(d,(middle,152),f"{number} crossing"+("" if number==1 else "s"),23,INK,"bold","ma")
        lettering(d,(640,252),MOVES[k][1],19,c,"bold","ma")
        lettering(d,(640,459),"Marked crossing enlarged" if k=="switch" else "Local move model",16,MUTED,anchor="ma")
        lettering(d,(640,482),"Site highlighted on diagrams",13,MUTED,anchor="ma")
    else:
        lettering(d,(1014,126),"Catalogue drawing   /   State 0",17,MUTED,anchor="ma")
        lettering(d,(1014,152),"13 crossings",23,INK,"bold","ma")
        lettering(d,(67,194),"Certificate route",30,INK,"serif")
        for j,(n,title) in enumerate((("26","moves to prepare the drawing"),("2","crossing switches"),("19","moves to a single circle"))):
            y = 270+71*j
            lettering(d,(70,y),n,30,RUST if j==1 else TEAL,"bold")
            lettering(d,(145,y+5),title,20,INK)
    d.line((42,600,1238,600), fill=LINE,width=2)
    phase = ("Prepare the drawing" if i<=26 else "Switch the crossings" if i<=28 else "Reduce to a circle")
    lettering(d,(42,622),phase if i else "Complete forward certificate",15,c,"bold")
    lettering(d,(41,649),ch["title"],28,INK,"serif")
    desc = ("Crossing indices start at zero." if k=="switch" else
            "The final diagram has one component." if i==47 else
            "The marked triangle bounds the outer face." if i==42 else
            "The marked curl bounds the outer face." if i==46 else
            "Compare the two diagrams at the marked site." if i else
            "Reidemeister moves preserve the knot type.")
    lettering(d,(1238,656),desc,16,MUTED,anchor="ra")
    for j in range(1,48):
        x = 42+(j-1)*25.48
        d.line((x,704,x+21,704),fill=(RUST if j in (27,28) else TEAL) if j<=i else LINE,width=5)
    return im


class Scene:
    def __init__(self, data, ch):
        i = ch["step"]
        self.chapter = ch
        self.move = data["moves"][i-1] if i else {}
        self.before = data["frames"][max(0,i-1)]
        self.after = data["frames"][i]
        self.base = base(ch,self.before,self.after)
        self.left = diagram(self.before,self.move["siteBefore"],ch["kind"]=="switch") if i else None
        self.right = diagram(self.after,self.move.get("siteAfter",{}),ch["kind"]=="switch")
        self.held = None

    def image(self, t):
        ch = self.chapter
        i, kind = ch["step"], ch["kind"]
        settling = ch["settledFrame"]-ch["frame"]
        rounding = ease((t-54)/38) if i==47 else 0
        if t >= settling and self.held is not None and not rounding:
            return self.held
        im = self.base.copy()
        if self.left is not None:
            im.paste(self.left, (34,181))
        right = self.right
        if i:
            u = ease((t-7)/(settling-7))
            if kind=="switch" and u<1:
                site = self.move["siteAfter"]
                right = diagram(self.after,site,True,swapped=site["crossings"][0],blend=u)
            if rounding:
                right = diagram(self.after,self.move["siteAfter"],rounding=rounding)
            if kind!="switch" and t<9:
                right = Image.blend(Image.new("RGB",right.size,PAPER),right,ease(t/9))
            detail = (switch_detail(self.after,self.move["siteAfter"],u)
                      if kind=="switch" else local_model(kind,u))
            im.paste(detail,((W-MODEL_W)//2,291))
        im.paste(right,(782,181))
        if rounding:
            lettering(ImageDraw.Draw(im),(1014,555),"Planar rounding of the final loop",15,MUTED,anchor="ma")
        if t==settling:
            self.held = im
        return im


def export(data, certificate, geometry_bytes, args):
    schedule = timeline(data,certificate)
    schedule["geometrySHA256"] = hashlib.sha256(geometry_bytes).hexdigest()
    schedule["certificateSHA256"] = data["sourceSHA256"]
    chapters = schedule["chapters"]
    args.output_dir.mkdir(parents=True,exist_ok=True)
    if args.preview:
        for i in args.preview:
            ch = chapters[i]
            scene = Scene(data,ch)
            t = ch["endFrame"]-ch["frame"]-1 if i==47 else ch["settledFrame"]-ch["frame"]
            scene.image(t).save(args.output_dir/f"preview-{i:02d}.png")
        return
    with tempfile.TemporaryDirectory(dir=args.output_dir) as dest:
        out = Path(dest)
        (out/"3370-chapters.json").write_text(json.dumps(schedule,indent=2)+"\n")
        meta = [";FFMETADATA1", "title=A two-switch unknotting of 13n3370"]
        for c in chapters:
            meta += ["[CHAPTER]", f"TIMEBASE=1/{FPS}", f"START={c['frame']}", f"END={c['endFrame']}",
                     f"title={c['step']:02} - {c['title']}"]
        metapath = out/"chapters.ffmeta"
        metapath.write_text("\n".join(meta)+"\n")
        seek = sorted({float(c[k]) for c in chapters for k in ("time","settled")})
        cmd = [args.ffmpeg,"-hide_banner","-loglevel","error","-f","rawvideo","-pix_fmt","rgb24",
               "-s",f"{W}x{H}","-r",str(FPS),"-i","pipe:0","-f","ffmetadata","-i",str(metapath),
               "-map","0:v:0","-map_metadata","1","-map_chapters","1","-c:v","libx264","-threads","3",
               "-preset","fast","-crf","19","-pix_fmt","yuv420p","-g","48",
               "-force_key_frames",",".join(f"{t:.8f}" for t in seek),"-movflags","+faststart",
               str(out/"3370.mp4")]
        proc = subprocess.Popen(cmd,stdin=subprocess.PIPE)
        try:
            for c in chapters:
                scene = Scene(data,c)
                ready = c["settledFrame"]-c["frame"]
                hold = None
                for t in range(c["endFrame"]-c["frame"]):
                    if t<=ready or (c["step"]==47 and t>=55):
                        image = scene.image(t)
                        hold = image.tobytes()
                        if t==ready and c["step"]==27:
                            image.save(out/"3370-poster.png",optimize=True)
                    proc.stdin.write(hold)
                if c["step"]%8==0:
                    print(f"Encoded through state {c['step']}", flush=True)
            proc.stdin.close()
            if proc.wait():
                raise RuntimeError("ffmpeg failed")
        finally:
            if proc.poll() is None:
                proc.terminate()
                proc.wait()
        for f in ("3370-chapters.json","3370-poster.png","3370.mp4"):
            os.replace(out/f,args.output_dir/f)


def main():
    global FONT_DIR
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--geometry",type=Path,default=HERE/"3370-frames.json")
    p.add_argument("--certificate",type=Path,default=HERE/"3370-height15.json")
    p.add_argument("--font-dir",type=Path)
    p.add_argument("--ffmpeg",default=shutil.which("ffmpeg") or "ffmpeg")
    p.add_argument("--output-dir",type=Path,default=HERE)
    p.add_argument("--preview",type=int,nargs="+",help="Render selected settled states as PNGs")
    args = p.parse_args()
    FONT_DIR = args.font_dir
    geom = args.geometry.read_bytes()
    data = json.loads(geom)
    cert = args.certificate.read_bytes()
    if hashlib.sha256(cert).hexdigest()!=data["sourceSHA256"]:
        raise ValueError("The layout and the certificate have different digests")
    export(data,json.loads(cert),geom,args)


if __name__ == "__main__":
    main()
