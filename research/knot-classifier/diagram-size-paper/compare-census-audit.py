"""Compare the two recomputations with the published archive. See CENSUS-AUDIT.txt."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile


ROOT = "research/knot-classifier/"
ARCHIVE_SHA = "adbf0cbde3aa8cf702370b6e4ed0103b751f8ce7cecda61c655a20fc802a380a"
NEGATIVE = ("10_6", "10_11", "10_47", "10_51", "10_54", "10_61", "10_76",
            "10_77", "10_79", "10_100", "11a_14")
POSITIVE = {"13n_1587": 153, "13n_3370": 225}
COMPOSITE = "7_1#mirror(7_1)"


def require(value, message):
    if not value:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_bytes())


def rows(census, n, parts):
    entries = sorted(census["shards"], key=lambda row: row["index"])
    require([(r["index"], r["parts"], r["n"]) for r in entries] ==
            [(i, parts, n) for i in range(parts)], f"Missing or incorrect shard at size {n}")
    counts, targets = Counter(), defaultdict(Counter)
    for r in entries:
        counts.update(r["counts"])
        require(r["targets"].keys() == census["targets"].keys(), "Inconsistent target set")
        for name, result in r["targets"].items():
            targets[name].update(result)
    require(dict(counts) == census["counts"] and targets == census["targets"],
            f"Aggregate disagrees with shard ledger at size {n}")
    return entries


def compare(archive, results):
    require(hashlib.sha256(archive.read_bytes()).hexdigest() == ARCHIVE_SHA, "Wrong baseline archive")
    with ZipFile(archive) as z:
        def prior(name):
            return json.loads(z.read(ROOT + name))
        original = prior("diagram-size-paper/census-15.json")
        lower = {n: prior(f"grid-exchange/two-change-shadows-{n}.json") for n in range(10, 15)}
        sum14 = prior("diagram-size-paper/census-14.json")
        catalogue = z.read(ROOT + "grid-exchange/two-change-catalog-inputs.json")
    ref = rows(original, 15, 64)
    repeated = read(results / "reproduction-15.json")
    require(rows(repeated, 15, 64) == ref, "Original-program rerun differs at a 15-crossing shard")
    for n, baseline in lower.items():
        require(read(results / f"reproduction-{n}.json") == baseline, f"Earlier layer differs at {n}")
    ref14 = rows(sum14, 14, 16)
    require(ref14 == rows(read(results / "reproduction-composite-14.json"), 14, 16),
            "Composite-only reproduction differs at size 14")

    # Check the native straight-through traversal independently for all input streams.
    streams = read(results / "traversals.json")
    wanted = {(15, f"{i}/64"): (r["counts"]["maps"], r["counts"]["shadows"], r["sha256"])
              for i, r in enumerate(ref)}
    for n, r in lower.items():
        wanted[n, "all"] = (r["counts"]["quarticMaps"], r["counts"]["knotShadows"], r["knotShadowStreamSha256"])
    require(len(streams) == len(wanted) and
            {(r["n"], r["residue"]): (r["maps"], r["shadows"], r["shadowSHA256"])
             for r in streams} == wanted, "Straight-through traversal differs")
    catalogue_sha = hashlib.sha256(catalogue).hexdigest()
    sizes = {name: len(record["pd"]) for name, record in json.loads(catalogue).items()}
    strata = []
    for n in range(10,16):
        second = read(results / f"independent-{n}.json")
        config = second["inputs"]
        require((config["n"], config["prime"], config["A"], config["catalogue"]) ==
                (n, 65537, 3, catalogue_sha), f"Incorrect independent inputs at {n}")
        canonical = json.dumps(config, sort_keys=True, separators=(",", ":")).encode()
        identity = hashlib.sha256(canonical).hexdigest()
        strata_rows = rows(second, n, config["parts"])
        require(all(r["identity"] == identity for r in strata_rows), "Mixed independent inputs")
        if n == 15:
            require(config["parts"] == 64, "Incorrect top-layer partition")
            for a, b in zip(ref, strata_rows):
                require(a["counts"] == b["counts"] and a["sha256"] == b["sha256"], "Independent stream differs")
                for name in (*NEGATIVE, *POSITIVE):
                    require(a["targets"][name].get("witness", 0) == b["targets"][name].get("witness_2", 0),
                            f"Two-switch count differs at {b['index']}, {name}")
                require(a["examples"].keys() == b["examples"].keys(), "Independent example set differs")
                for key, old in a["examples"].items():
                    new = b["examples"][key]
                    require(all(old[k] == new[k] for k in ("code", "mask", "flips")) and
                            old["encoding"] == new["sourceEncoding"], f"Independent witness differs: {key}")
        else:
            counts = lower[n]["counts"]
            require(second["counts"] == {"maps":counts["quarticMaps"], "shadows":counts["knotShadows"]},
                    f"Independent map counts differ at {n}")
            original_streams = ([r["sha256"] for r in ref14] if n == 14
                                else [lower[n]["knotShadowStreamSha256"]])
            require([r["sha256"] for r in strata_rows] == original_streams, f"Independent stream differs at {n}")
        by_name = second["targets"]
        expected = {name for name in (*NEGATIVE, *POSITIVE) if sizes[name] <= n}
        if n >= 14:
            expected.add(COMPOSITE)
        require(set(by_name) == expected, f"Missing or extra independent target at {n}")
        for name, tally in by_name.items():
            if name == COMPOSITE:
                require(tally.get("exactSourceJones", 0) == 0, f"Surviving composite source at {n}")
            else:
                hits = POSITIVE.get(name, 0) if n == 15 else 0
                require((tally.get("witness", 0), tally.get("witness_2", 0), tally.get("undecided", 0))
                        == (hits, hits, 0), f"Exclusion or control failed at {n}, {name}")
                require(all(tally.get(key, 0) == 0 for key in ("witness_0", "witness_1", "source_unresolved")),
                        f"Shorter witness or inconclusive source at {n}, {name}")
        counts = second["counts"]
        strata.append(dict(crossings=n, maps=counts["maps"], knotShadows=counts["shadows"],
                           signedAssignments=counts["shadows"] * (1<<n), independentShards=config["parts"]))
    regression = read(results / "kernel-tests.json")
    require((regression["exhaustiveMasks"], regression["largerMasks"], regression["residueComparisons"])
            == (8472, 679, 10773), "Independent kernel regression missing")
    return {"scope":"Fixed-diagram crossing-change witnesses through 15 crossings",
            "originalVerificationArchiveSHA256":ARCHIVE_SHA, "matchedOriginalShardsAt15":64,
            "independentlyMatchedShadowStreams":len(streams), "censusBySize":strata,
            "independentlyMatchedFirstWitnessesAt15":sum(len(r["examples"]) for r in ref),
            "excludedTwoSwitchTargets":list(NEGATIVE), "unresolvedUnknottingCandidates":0,
            "positiveTwoSwitchOccurrencesAt15":POSITIVE, "compositeExactSourceJonesMatchesAt14And15":0,
            "method":"Original-program rerun, independent interlacement Jones implementation and search, independent straight-through traversal",
            "sharedDependencies":["plantri 5.8", "Regina 7.4.1", "reference knot PD codes"],
            "kernelRegression":{k:regression[k] for k in ("exhaustiveMasks","largerMasks","residueComparisons")}}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("published_archive", type=Path)
    p.add_argument("results", type=Path)
    p.add_argument("output", type=Path)
    a = p.parse_args()
    a.output.write_text(json.dumps(compare(a.published_archive, a.results), indent=2) + "\n")
