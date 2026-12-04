"""Check each move and its displayed crossing labels. Run with Python and Regina 7.4.1."""
import json
from pathlib import Path
import runpy
import sys

import regina

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "diagram-size-paper"))
from lattice import edges, link_from_polygon

def checked(condition, message):
    if not condition:
        raise ValueError(message)

def braid(strands, word):
    positions = list(range(strands))
    visits = [[] for _ in positions]
    signs = []
    for index, generator in enumerate(word, 1):
        checked(0 < abs(generator) < strands, "Invalid generator")
        a = abs(generator) - 1
        b = a + 1
        sign = 1 if generator > 0 else -1
        signs.append(sign)
        visits[positions[a]].append(sign * index)
        visits[positions[b]].append(-sign * index)
        positions[a], positions[b] = positions[b], positions[a]
    word = []
    strand = 0
    while True:
        word.extend(visits[strand])
        strand = positions.index(strand)
        if strand == 0:
            break
    checked(len(word) == 2 * len(signs), "Expected one knot component")
    return regina.Link.fromData(signs, [word])

def crossing_word(link):
    strand = link.component(0)
    result = []
    for _ in range(2 * link.size()):
        crossing = strand.crossing()
        result.append((crossing.index(), strand.strand(), crossing.sign()))
        strand = strand.next()
    return result

def check_picture(link, drawing, flips=()):
    points = [tuple(p) for p in drawing["corners"]]
    crossings = drawing["crossings"]
    checked(len(points)>=4 and all(len(p)==2 and all(type(x) is int for x in p) for p in points),
            "Invalid lattice corners")
    checked(len(crossings) == link.size(), "Crossing count differs")
    if link.size()==0:
        checked(len(points)==4 and len(set(points))==4 and
                len({abs(a[0]-b[0])+abs(a[1]-b[1]) for a,b in edges(points)})==1,
                "The final drawing must be one square")
    horizontal, vertical = set(), set()
    for a, b in edges(points):
        checked(a != b and (a[0] == b[0] or a[1] == b[1]), "Invalid grid edge")
        used, line = (vertical, a[0]) if a[0] == b[0] else (horizontal, a[1])
        checked(line not in used, "Two segments occupy the same grid line")
        used.add(line)
    over = {}
    index = {}
    for i, (x, y, axis) in enumerate(crossings):
        checked(axis in ("h", "v"), "Invalid overpass")
        over[x,y] = ("h" if axis == "v" else "v") if i in flips else axis
        index[x,y] = i
    drawing_link, labels = link_from_polygon(points, over)
    actual = [(index[labels[i]], s, sign) for i,s,sign in crossing_word(drawing_link)]
    expected = crossing_word(link)
    checked(not expected or any(expected == seq[k:]+seq[:k] for seq in (actual, actual[::-1])
                                for k in range(len(seq))), "Crossing order, sign, or overpass differs")

def main():
    evidence = json.loads((HERE/"weaving-moves.json").read_text())
    examples = json.loads((HERE/"weaving-shadow-results.json").read_text())["examples"]
    expected = {(v["p"], v["q"], method): sites for v in examples
                for method, sites in (("gcts", v["switches"]), ("euclidean", v["euclidean"]["switches"]))}
    seen = set()
    pictures = evidence["drawings"]
    count = 0
    for case in evidence["reductions"]:
        p,q,method = case["p"],case["q"],case["method"]
        key = p,q,method
        checked(key not in seen and case["sites"] == expected[key], "Unexpected switch list")
        seen.add(key)
        word = [i if i % 2 else -i for i in range(1,p)] * q
        knot = braid(p,word)
        original = pictures[case["start"]]
        flips = []
        check_picture(knot, original)
        for site in case["sites"]:
            knot.change(knot.crossing(site))
            flips.append(site)
            check_picture(knot, original, flips)
        for record in case["steps"]:
            move = record["move"]
            checked(move[0] in ("r1","r2","r3") and 0 <= move[1] < knot.size(), "Invalid move")
            checked(getattr(knot,move[0])(knot.crossing(move[1]),*move[2:]), "Illegal Reidemeister move")
            check_picture(knot,pictures[record["drawing"]])
            count += 1
        checked(knot.size()==0 and knot.countComponents()==1, "Wrong endpoint")
    checked(seen==set(expected), "Incomplete examples")
    b4 = runpy.run_path(str(HERE/"weaving-b4-verify.py"))
    cert = json.loads((HERE/"weaving-b4-witness.json").read_text())["witness"]
    b4["verify"](cert)
    movie = evidence["fourBraid"]
    checked(movie["sites"]==cert["sites"], "Wrong four-braid sites")
    source = cert["certificate"]
    words = [(3,b4["WEAVE"]*4)]
    for n in range(len(source["steps"])+1):
        words.append((4,b4["replay_source"]({**source,"steps":source["steps"][:n]})))
    checked(len(words)==len(movie["source"]), "Wrong source path")
    for (n, word), i in zip(words,movie["source"]):
        check_picture(braid(n,word),pictures[i])
    marked = braid(4,cert["word"])
    flips = []
    for site in movie["sites"]:
        flips.append(site)
        marked.change(marked.crossing(site))
        check_picture(marked,pictures[movie["source"][-1]],flips)
    targets = cert["targetPath"][1:]+[{"strands":3,"word":b4["WEAVE"]*2}]
    checked(len(targets)==len(movie["target"]), "Wrong target path")
    for step, i in zip(targets,movie["target"]):
        check_picture(braid(step["strands"],step["word"]),pictures[i])
    print(f"{len(seen)} reductions, {count} elementary moves, all displayed states and the four-braid witness verified.")

if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with Python assertions enabled.")
    main()
