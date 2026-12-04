"""Encode marked classical diagrams as X/O grids. Each switch is one column exchange."""
import json
from pathlib import Path
import regina
from spherogram import Link
from spherogram.links.orthogonal import OrthogonalLinkDiagram
from lattice import crossing_data, direction, edges, link_from_polygon

ROOT=Path(__file__).resolve().parent


def polygon(link,flips):
    drawing=OrthogonalLinkDiagram(Link(link.pdData()))
    vertices,arrows,crossings=drawing.plink_data()
    verts=[(x//10,-y//10) for x,y in vertices]
    order=[];i=0; succ=dict(arrows)
    while i not in order:
        order.append(i);i=succ[i]
    assert len(order)==len(verts) and i==0
    corners=[verts[i] for i in order]
    lookup=crossing_data(corners); data={}
    for under,over,_,label in crossings:
        v=next(p for p,(h,k) in lookup.items() if {order[h],order[k]}=={arrows[under][0],arrows[over][0]})
        data[v]=("v" if order[lookup[v][1]]==arrows[over][0] else "h",label)
    # Expand coincident rows/columns of disjoint arcs. Each segment now has a
    # private coordinate, which leaves room for the local exchange gadgets.
    segments=edges(corners)
    ranks={}
    for axis in (0,1):
        flat=[i for i,(a,b) in enumerate(segments) if a[axis]==b[axis]]
        for k,i in enumerate(sorted(flat,key=lambda i:(segments[i][0][axis],i))):ranks[i]=k
    pos=[]
    for i in range(len(corners)):
        j=(i-1)%len(corners)
        v,h=(i,j) if segments[i][0][0]==segments[i][1][0] else (j,i)
        pos.append((ranks[v],ranks[h]))
    new={(ranks[v],ranks[h]): data[p] for p,(h,v) in lookup.items()}
    o={p:val for p,(val,k) in new.items()}
    test,labels=link_from_polygon(pos,o)
    if test.sig(False)!=link.sig(False):
        pos=[(-x,y) for x,y in pos]
        new={(-x,y):v for (x,y),v in new.items()}
        test,labels=link_from_polygon(pos,{p:d for p,(d,k) in new.items()})
    assert test.sig(False)==link.sig(False)
    # The orthogonalizer can reorder the PD crossings. Recover the marked
    # sites by a single isomorphism of the oriented cyclic crossing words.
    def word(g):
        s=g.component(0);out=[]
        for _ in range(2*g.size()):
            out.append((s.crossing().index(),s.strand(),s.crossing().sign()))
            s=s.next()
        return out
    a,b=word(test),word(link)
    def match():
        for orient in [b,list(reversed(b))]:
            for start in range(len(b)):
                mapping={}
                for (j,s,sg),(k,t,tg) in zip(a,orient[start:]+orient[:start]):
                    if s!=t or sg!=tg or mapping.setdefault(j,k)!=k:break
                else:
                    if len(set(mapping.values()))==link.size():return mapping
        raise ValueError("The rectilinear diagram changed its crossing word")
    remap=match()
    new={p:(v[0],remap[labels.index(p)]) for p,v in new.items()}
    return pos,new


def make(link,marks):
    corners,data=polygon(link,marks)
    # Each list runs west to east, or north to south. The ports are four
    # units from the centre inside a private square with half-width four.
    elbow_h=[(-4,0),(-3,0),(-3,-2),(0,-2),(0,2),(3,2),(3,0),(4,0)]
    elbow_v=[(0,4),(-2,4),(-2,0),(2,0),(2,-3),(0,-3),(0,-4)]
    switch_v=[(0,4),(0,-1),(-2,-1),(-2,-3),(0,-3),(0,-4)]
    switch_h=[(-4,0),(1,0),(1,-2),(3,-2),(3,0),(4,0)]
    path=[];tags={}
    def point(p):
        if not path or path[-1]!=p:path.append(p)
    for a,b in edges(corners):
        a,b=tuple(t*12 for t in a),tuple(t*12 for t in b)
        point(a);horiz=a[1]==b[1]
        s=sorted(((x*12,y*12,d,k) for (x,y),(d,k) in data.items()
                  if (horiz and y*12==a[1] and min(a[0],b[0])<x*12<max(a[0],b[0]))
                  or (not horiz and x*12==a[0] and min(a[1],b[1])<y*12<max(a[1],b[1]))),
                 key=lambda e:abs(e[0]-a[0])+abs(e[1]-a[1]))
        for x,y,d,k in s:
            if k in marks:
                pattern=switch_h if horiz else switch_v
                # Mark the two vertical run interiors geometrically; make the
                # initial state horizontal-over by already exchanging them below.
                tags[k]=(x,y,d)
            elif d=="h":pattern=elbow_h if horiz else elbow_v
            else:continue
            if (horiz and a[0]>b[0]) or (not horiz and a[1]<b[1]):pattern=pattern[::-1]
            for dx,dy in pattern:point((x+dx,y+dy))
    # Remove collinear vertices. Each retained run becomes one grid row/column.
    poly=[p for i,p in enumerate(path) if direction(path[i-1],p)!=direction(p,path[(i+1)%len(path)])]
    segments=edges(poly)
    assert all(a!=b and (a[0]==b[0])!=(a[1]==b[1]) for a,b in segments)
    cols=[];rows=[];rank={};move=[]
    for axis,ls in ((0,cols),(1,rows)):
        ls.extend(i for i,(a,b) in enumerate(segments) if a[axis]==b[axis])
        # Put the main (upper) segment last among collinear vertical runs, so
        # the half-unit exchange partner immediately follows it.
        def key(i):
            a,b=segments[i];mid=(a[1]+b[1])/2
            main=any(a[0]==x and min(a[1],b[1])<y<max(a[1],b[1]) for x,y,d in tags.values())
            return (a[axis],main if axis==0 else False,mid,i)
        ls.sort(key=key)
        rank.update({e:n for n,e in enumerate(ls)})
    n=len(cols);assert n==len(rows)
    X=[None]*n;O=[None]*n
    for i in rows:
        row=rank[i]
        X[row]=rank[(i-1)%len(poly)];O[row]=rank[(i+1)%len(poly)]
    for k in marks:
        x,y,d=tags[k]
        c=next(rank[i] for i in cols if segments[i][0][0]==x and min(t[1] for t in segments[i])<y<max(t[1] for t in segments[i]))
        assert segments[cols[c+1]][0][0]==x+1
        move.append(c)
        if d=="h":
            X=[c+1 if t==c else c if t==c+1 else t for t in X]
            O=[c+1 if t==c else c if t==c+1 else t for t in O]
    assert len(set(move))==len(marks)
    return dict(x=X,o=O),move


def gridlink(grid):
    X,O=grid["x"],grid["o"];p=[];row=0
    for _ in X:
        p.extend([(X[row],row),(O[row],row)]);row=X.index(O[row])
    assert row==0 and len(set(p))==2*len(X)
    return link_from_polygon(p,{p:"v" for p in crossing_data(p)})[0]


if __name__=="__main__":
    src=json.loads((ROOT/"wz-short.json").read_bytes())
    small=json.loads((ROOT.parent/"grid-exchange/two-change-short-witnesses.json").read_bytes())["13n_1587"]
    for name,encoding,marks in (("sum",src["source"],src["flips"]),("1587",small["puzzleEncoding"],small["flips"])):
        link=regina.Link.tightDecoding(encoding)
        board,move=make(link,marks);g=dict(board)
        for step in range(len(marks)+1):
            got=gridlink(g)
            assert got.sig(False)==link.sig(False),(name,step,got.size(),link.size())
            if step<len(marks):
                link.change(link.crossing(marks[step]))
                c=move[step];g={k:[c+1 if t==c else c if t==c+1 else t for t in arr] for k,arr in g.items()}
        (ROOT/f"{name}-board.json").write_text(json.dumps(dict(grid=board,switches=move),separators=(",",":"))+"\n")
        print(name,len(board["x"]),move,flush=True)
