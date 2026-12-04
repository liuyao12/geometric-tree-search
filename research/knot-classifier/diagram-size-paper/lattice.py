"""Oriented polygon paths on the square lattice; y increases upwards."""
import regina


def edges(corners):
    return list(zip(corners, corners[1:]+corners[:1]))


def direction(a,b):
    return tuple((v>u)-(v<u) for u,v in zip(a,b))


def crossing_data(corners):
    segments=edges(corners)
    crossings={}
    for i,(a,b) in enumerate(segments):
        if a[1]!=b[1]:continue
        for j,(c,d) in enumerate(segments):
            if c[0]==d[0] and min(a[0],b[0])<c[0]<max(a[0],b[0]) and min(c[1],d[1])<a[1]<max(c[1],d[1]):
                p=(c[0],a[1])
                assert p not in crossings
                crossings[p]=(i,j)
    return crossings


def link_from_polygon(corners,over):
    crossings=crossing_data(corners)
    assert set(crossings)==set(over)
    labels=sorted(crossings)
    if not labels:return regina.Link(1), labels
    visits=[[] for p in corners]
    signs=[]
    for k,p in enumerate(labels,1):
        h,v=crossings[p]
        top,low=(v,h) if over[p]=="v" else (h,v)
        t=direction(corners[top],corners[(top+1)%len(corners)])
        u=direction(corners[low],corners[(low+1)%len(corners)])
        signs.append(t[0]*u[1]-t[1]*u[0])
        for e,mark in ((top,k),(low,-k)):
            a=corners[e]
            visits[e].append((abs(p[0]-a[0])+abs(p[1]-a[1]),mark))
    word=[mark for row in visits for _,mark in sorted(row)]
    link=regina.Link.fromData(signs,[word])
    assert link.size()==len(labels) and link.isClassical()
    return link,labels


def gridlink(grid):
    x,o=grid["x"],grid["o"]
    assert sorted(x)==sorted(o)==list(range(len(x)))
    p=[];row=0
    for _ in x:
        p.extend([(x[row],row),(o[row],row)]);row=x.index(o[row])
    assert row==0 and len(set(p))==2*len(x)
    return link_from_polygon(p,{p:"v" for p in crossing_data(p)})[0]
