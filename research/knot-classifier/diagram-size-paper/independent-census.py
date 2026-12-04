"""Audit prime shadow witnesses from plantri streams with the interlace Jones kernel.

Usage: python independent-census.py SIZE PLANTRI INTERLACE_LIBRARY OUTPUT_DIRECTORY
Optional: --parts 64 --workers 3 --shards 4,5 --compare census-15.json.
Starting from an empty directory, completed residues may be resumed with the
same inputs. A subset run writes individual receipts and no whole-census claim.
"""
import argparse
from collections import Counter, defaultdict
import concurrent.futures
import ctypes
import fcntl
from functools import lru_cache
import hashlib
from importlib.metadata import version
import itertools
import json
import os
from pathlib import Path
import subprocess
import time

import numpy as np
import regina


HERE = Path(__file__).resolve().parent
CATALOGUE = HERE.parent / "grid-exchange" / "two-change-catalog-inputs.json"
SUM = "7_1#mirror(7_1)"
CONTROLS = ("13n_1587", "13n_3370")
NEGATIVES = ("10_6", "10_11", "10_47", "10_51", "10_54", "10_61",
             "10_76", "10_77", "10_79", "10_100", "11a_14")
PRIME, A = 65537, 3
SHADOWS = {10:364, 11:1610, 12:7202, 13:34659, 14:170692, 15:864590}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def dump(path, obj):
    tmp = path.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(obj, sort_keys=True, indent=1)+"\n")
    tmp.replace(path)


def residue(poly):
    return sum(int(str(poly[i])) * pow(A, -2*i, PRIME)
               for i in range(poly.minExp(), poly.maxExp()+1)) % PRIME


def unsigned_targets(n):
    table = json.loads(CATALOGUE.read_bytes())
    links = {name:regina.Link.fromPD(table[name]["pd"]) for name in (*NEGATIVES, *CONTROLS)
             if len(table[name]["pd"]) <= n}
    if n >= 14:
        torus = regina.ExampleLink.torus(2,7)
        mate = regina.Link(torus)
        mate.reflect()
        torus.composeWith(mate)
        links[SUM] = torus
    return links


def identify(reference, candidate, reference_homfly):
    # All named prime references here are catalogue diagrams of minimum size.
    if candidate.size() < reference.size():
        return "shorter"
    if candidate.sig() == reference.sig():
        return "diagram"
    if str(candidate.homflyAZ()) not in reference_homfly:
        return "homfly"
    for degree in (3,4,5):
        if cover_signature(candidate.sig(), degree) != cover_signature(reference.sig(), degree):
            return f"cover{degree}"
    # Only identical combinatorial triangulations certify equality (up to mirror)
    # by knot complement determination. A different triangulation is inconclusive.
    try:
        a, b = complement_signature(candidate.sig()), complement_signature(reference.sig())
        if a and a == b:
            return "complement"
    except (regina.ReginaException, RuntimeError, ValueError):
        pass
    return "unresolved"


@lru_cache(maxsize=16384)
def cover_signature(sig, degree):
    g = regina.Link.fromSig(sig).group()
    return tuple(sorted(str(h.abelianisation()) for h in g.enumerateCovers(degree)))


@lru_cache(maxsize=8192)
def complement_signature(sig):
    t = regina.SnapPeaTriangulation(regina.Link.fromSig(sig).complement()).canonise()
    return t.isoSig() if t.size() and t.isValid() else None


@lru_cache(maxsize=32768)
def is_unknot(sig):
    link = regina.Link.fromSig(sig)
    return link.countComponents()==1 and (not link.size() or
           (link.jones()==regina.Link(1).jones() and link.complement().isSolidTorus()))


def change_mask(link, bits):
    while bits:
        bit = bits & -bits
        link.change(link.crossing(bit.bit_length()-1))
        bits ^= bit


class Screen:
    def __init__(self, n, library):
        self.n = n
        self.links = unsigned_targets(n)
        self.tables = defaultdict(lambda:defaultdict(set))
        self.homfly = defaultdict(set)
        for name, diagram in self.links.items():
            d = regina.Link(diagram)
            for _ in range(2):
                p = d.jones()
                self.tables[residue(p)][str(p)].add(name)
                self.homfly[name].add(str(d.homflyAZ()))
                d.reflect()
        self.hit = np.zeros(PRIME, dtype=bool)
        self.hit[list(self.tables)] = True
        self.composite = {v for v, tab in self.tables.items() if any(SUM in s for s in tab.values())}
        self.flips = np.array([sum(1<<i for i in c) for k in (0,1,2)
                               for c in itertools.combinations(range(n), k)], dtype=np.int32)
        lib = ctypes.CDLL(library)
        self.kernel = lib.interlace_jones
        ptr = ctypes.POINTER(ctypes.c_int)
        self.kernel.argtypes = (ctypes.c_int, ptr, ctypes.c_int, ptr)
        self.kernel.restype = ctypes.c_int
        self.values = np.empty(1<<n, dtype=np.int32)
        self.out = self.values.ctypes.data_as(ptr)
        self.word_type = ctypes.c_int*(2*n)
        self.classify = lru_cache(maxsize=65536)(self._classify)

    def _classify(self, name, sig):
        return identify(self.links[name], regina.Link.fromSig(sig), self.homfly[name])

    def run_shadow(self, base, code, tally, counts, witnesses):
        n = self.n
        word = self.word_type(*(abs(v)-1 for v in base.gaussData()))
        if self.kernel(n, word, A, self.out) != 1:
            raise RuntimeError("Interlace kernel rejected a shadow")
        current = sum((1<<i) for i in range(n) if base.crossing(i).sign()<0)
        # A direct Regina spot check at each shadow tests the field, sign-mask
        # ordering, and normalisation. The assignment varies with the input.
        checksum = int.from_bytes(hashlib.blake2s(code.encode(),digest_size=4).digest(),"big") % (1<<n)
        working = regina.Link(base)
        change_mask(working, current ^ checksum)
        if self.values[checksum] != residue(working.jones()):
            raise ValueError(f"Interlace cross-check failed: {code}, mask {checksum}")
        current = checksum
        # Global simultaneous sign reversal is mirroring. Both mirror Jones
        # polynomials are indexed above. Keep crossing n-1 positive.
        for match in np.flatnonzero(self.hit[self.values[:1<<(n-1)]]):
            mask = int(match)
            value = int(self.values[mask])
            possible = self.flips[self.values[mask ^ self.flips] == 1]
            # The sum exclusion is stronger: test its source at every matching
            # assignment, regardless of possible endpoints or switch budget.
            if len(possible)==0 and value not in self.composite:
                continue
            change_mask(working, current ^ mask)
            current = mask
            reduced = regina.Link(working)
            reduced.simplifyToLocalMinimum()
            names = self.tables[value].get(str(reduced.jones()), ())
            if SUM in names:
                tally[SUM]["exactSourceJones"] += 1
                witnesses.setdefault(SUM+" sourceJones", {"code":code, "mask":mask})
            names = [name for name in names if name != SUM]
            if not names or not len(possible):
                continue
            eligible = []
            for name in names:
                outcome = self.classify(name,reduced.sig())
                tally[name]["source_"+outcome] += 1
                if outcome in ("diagram", "complement", "unresolved"):
                    eligible.append((name,outcome))
            if not eligible:
                continue
            for switch_bits in possible.tolist():
                endpoint = regina.Link(working)
                change_mask(endpoint, switch_bits)
                endpoint.simplifyToLocalMinimum()
                if not is_unknot(endpoint.sig()):
                    continue
                for name, outcome in eligible:
                    status = "undecided" if outcome=="unresolved" else "witness"
                    indices = [i for i in range(n) if switch_bits & (1<<i)]
                    tally[name][status] += 1
                    tally[name][f"{status}_{len(indices)}"] += 1
                    witnesses.setdefault(name+" "+status, {"code":code,"mask":mask,"flips":indices,
                                         "sourceEncoding":working.tightEncoding(),"identification":outcome})


def receipt_digest(row):
    return digest(json.dumps(row,sort_keys=True,separators=(",",":")).encode())


def scan(job):
    n, i, parts, plantri, library, directory, identity = job
    path = Path(directory)/f"{n}-{i:03d}-of-{parts:03d}.json"
    if path.exists():
        entry = json.loads(path.read_bytes())
        row = entry["row"]
        if row["index"]!=i or row["identity"]!=identity or receipt_digest(row)!=entry["sha256"]:
            raise ValueError(f"Invalid checkpoint {path}")
        return row
    begin = time.monotonic()
    screen = Screen(n,library)
    tallies = {name:Counter() for name in screen.links}
    counts = Counter(maps=0,shadows=0)
    witness = {}
    raw, selected = hashlib.sha256(), hashlib.sha256()
    command = [plantri,"-qdc2m2a",str(n+2),f"{i}/{parts}"]
    with subprocess.Popen(command,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as child:
        for line in child.stdout:
            raw.update(line)
            size, code = line.decode("ascii").split()
            if int(size)!=n: raise ValueError("Wrong shadow size")
            counts["maps"] += 1
            graph = regina.ModelLinkGraph.fromPlantri(code)
            if graph.countTraversals()!=1: continue
            selected.update(line)
            counts["shadows"] += 1
            screen.run_shadow(graph.generateAnyLink(),code,tallies,counts,witness)
        if child.wait()!=0:
            raise RuntimeError(f"plantri failed for residue {i}/{parts}")
    row = dict(n=n,index=i,parts=parts,identity=identity,counts=counts,rawSha256=raw.hexdigest(),
               sha256=selected.hexdigest(),targets=tallies,examples=witness,
               elapsedSeconds=round(time.monotonic()-begin,3))
    dump(path,{"row":row,"sha256":receipt_digest(row)})
    return row


def compare_single(row, baseline):
    if row["counts"]!=baseline["counts"] or row["sha256"]!=baseline["sha256"]:
        raise ValueError(f"Filtered stream disagreement at residue {row['index']}")
    if row["n"]==15:
        for name in (*CONTROLS,*NEGATIVES):
            lhs=row["targets"][name]; rhs=baseline["targets"][name]
            if lhs.get("witness_2",0)!=rhs.get("witness",0) or lhs.get("undecided_2",0)!=rhs.get("undecided",0):
                raise ValueError(f"Endpoint disagreement for {name} at residue {row['index']}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("size",type=int,choices=range(10,16))
    parser.add_argument("plantri",type=Path)
    parser.add_argument("library",type=Path)
    parser.add_argument("directory",type=Path)
    parser.add_argument("--parts",type=int,default=64)
    parser.add_argument("--workers",type=int,default=3)
    parser.add_argument("--shards",help="comma-separated zero-based residues")
    parser.add_argument("--compare",type=Path,help="published partition with the same size and residue count")
    args=parser.parse_args()
    n,parts=args.size,args.parts
    ids=list(range(parts)) if args.shards is None else sorted(map(int,args.shards.split(",")))
    if args.workers<1 or parts<1 or not ids or len(set(ids))!=len(ids) or min(ids)<0 or max(ids)>=parts:
        parser.error("Invalid workers, partitions, or shard list")
    plantri,library=str(args.plantri.resolve()),str(args.library.resolve())
    root=args.directory.resolve()
    root.mkdir(parents=True,exist_ok=True)
    with (root/".lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        manifest={"algorithm":"interlace-census-v1","n":n,"parts":parts,"prime":PRIME,"A":A,
                  "regina":version("regina"),"catalogue":digest(CATALOGUE.read_bytes()),
                  "scanner":digest(Path(__file__).read_bytes()),"library":digest(Path(library).read_bytes()),
                  "plantri":digest(Path(plantri).read_bytes())}
        manifest_file=root/"inputs.json"
        if manifest_file.exists():
            if json.loads(manifest_file.read_text())!=manifest: raise ValueError("Checkpoint inputs differ")
        else:
            if set(root.iterdir())!={root/".lock"}: raise ValueError("First run requires an empty directory")
            dump(manifest_file,manifest)
        identity=receipt_digest(manifest)
        reference=None
        if args.compare:
            data=json.loads(args.compare.read_bytes())
            reference={r["index"]:r for r in data["shards"]}
            if data["n"]!=n or set(reference)!=set(range(parts)) or any(r["parts"]!=parts for r in reference.values()):
                raise ValueError("Reference has different residue partition")
        jobs=[(n,i,parts,plantri,library,str(root),identity) for i in ids]
        rows=[]
        with concurrent.futures.ProcessPoolExecutor(max_workers=args.workers) as pool:
            futures=[pool.submit(scan,j) for j in jobs]
            for future in concurrent.futures.as_completed(futures):
                row=future.result()
                if reference:compare_single(row,reference[row["index"]])
                rows.append(row)
                print(f"{len(rows)}/{len(ids)} residues; {sum(r['counts']['shadows'] for r in rows)} shadows",flush=True)
        if len(ids)!=parts:return
        rows.sort(key=lambda r:r["index"])
        total=Counter();targets=defaultdict(Counter);examples={}
        for row in rows:
            total.update(row["counts"])
            for name,values in row["targets"].items():targets[name].update(values)
            for name,value in row["examples"].items():examples.setdefault(name,value)
        if total["shadows"]!=SHADOWS[n]:raise ValueError("Unexpected total of one-component prime shadows")
        dump(root/"complete.json",{"inputs":manifest,"counts":total,"targets":targets,"examples":examples,"shards":rows})


if __name__=="__main__":
    main()
