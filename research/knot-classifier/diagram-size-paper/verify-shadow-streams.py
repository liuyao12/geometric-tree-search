"""Check complete plantri shadow streams against the published census, without Regina."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path


def check_stream(plantri, traversal, n, residue, expected):
    args = [plantri, "-qdc2m2a", str(n + 2)]
    if residue:
        args.append(residue)
    with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as generator:
        with subprocess.Popen([traversal], stdin=generator.stdout, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE) as checker:
            generator.stdout.close()
            digest = hashlib.file_digest(checker.stdout, "sha256").hexdigest()
            diagnostic = checker.stderr.read().decode().strip()
            if checker.wait():
                raise RuntimeError(f"Traversal failed at {n}, {residue}: {diagnostic}")
        if generator.wait():
            raise RuntimeError(f"Generator failed at {n}, {residue}")
    maps, shadows = map(int, diagnostic.split())
    if (maps, shadows, digest) != expected:
        raise ValueError(f"Stream differs at {n}, {residue}")
    return dict(n=n, residue=residue or "all", maps=maps, shadows=shadows, shadowSHA256=digest)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plantri")
    parser.add_argument("traversal")
    parser.add_argument("published", type=Path, help="Extracted verification.zip root")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    root = args.published / "research/knot-classifier"
    streams = []
    for n in range(10, 15):
        source = json.loads((root / f"grid-exchange/two-change-shadows-{n}.json").read_bytes())
        counts = source["counts"]
        expected = counts["quarticMaps"], counts["knotShadows"], source["knotShadowStreamSha256"]
        streams.append(check_stream(args.plantri, args.traversal, n, None, expected))
    last = json.loads((root / "diagram-size-paper/census-15.json").read_bytes())["shards"]
    if sorted((s["index"], s["parts"], s["n"]) for s in last) != [(i, 64, 15) for i in range(64)]:
        raise ValueError("Missing, repeated or unexpected archive residue")
    for shard in sorted(last, key=lambda s: s["index"]):
        counts = shard["counts"]
        expected = counts["maps"], counts["shadows"], shard["sha256"]
        streams.append(check_stream(args.plantri, args.traversal, 15, f"{shard['index']}/64", expected))
    args.output.write_text(json.dumps(streams, indent=2) + "\n")
    print(f"All {len(streams)} streams reproduced using straight-through traversal.")


if __name__ == "__main__":
    main()
