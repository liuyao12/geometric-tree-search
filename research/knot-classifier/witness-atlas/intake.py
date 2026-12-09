"""Check JSON from a GitHub issue and publish verified records to an isolated Git branch."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

from verify import Atlas, Invalid


HERE = Path(__file__).resolve().parent
BRANCH = "witness-registry"
PREFIX = "Knot witness:"
ATLAS_URL = "https://liuyao12.github.io/geometric-tree-search/research/knot-classifier/witness-atlas/"
BODY_LIMIT = 60_000


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"


def parse_body(body):
    if not isinstance(body, str) or len(body.encode("utf-8")) > BODY_LIMIT:
        raise Invalid("Submit a JSON object of at most 60,000 UTF-8 bytes.")
    body = body.strip()
    if body.startswith("```"):
        lines = body.splitlines()
        if len(lines) < 3 or lines[0].lower() not in ("```", "```json") or lines[-1] != "```":
            raise Invalid("Use one JSON object, optionally inside one fenced JSON block.")
        body = "\n".join(lines[1:-1])
    def unique(pairs):
        result = {}
        for k, v in pairs:
            if k in result:
                raise Invalid("Duplicate property in the submitted JSON.")
            result[k] = v
        return result
    try:
        data = json.loads(body, object_pairs_hook=unique)
    except Invalid:
        raise
    except (ValueError, RecursionError) as exc:
        raise Invalid("Could not parse this JSON object.") from exc
    if not isinstance(data, dict):
        raise Invalid("The submission must be one JSON object.")
    return data


def endpoint_name(spec, state):
    if isinstance(spec, str):
        return spec
    detail = "Closed braid" if isinstance(spec, dict) and "braid" in spec else "Signed diagram"
    return f"{detail} ({state[8:20]})"


class GitStore:
    def __init__(self, repo, token):
        self.repo = repo
        self.root = "https://api.github.com/repos/" + repo
        self.token = token

    def request(self, route, data=None, method=None, raw=False):
        headers = {
            "Authorization": "Bearer " + self.token,
            "Accept": "application/vnd.github.raw+json" if raw else "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "knot-witness-checker",
        }
        req = Request(self.root + route, data=encode(data).encode() if data is not None else None,
                      method=method, headers=headers)
        with urlopen(req, timeout=35) as response:
            return json.load(response)

    def head(self):
        try:
            return self.request("/git/ref/heads/" + BRANCH)["object"]["sha"]
        except HTTPError as exc:
            if exc.code == 404:
                return None
            raise

    def read(self, head, path):
        return self.request("/contents/" + path + "?ref=" + head, raw=True)

    def index(self, head):
        return self.read(head, "index.json") if head else {"version": 1, "records": []}

    def stage(self, head, files, message):
        tree_input = {"tree": [{"path": path, "mode": "100644", "type": "blob", "content": encode(value)}
                               for path, value in files.items()]}
        if head:
            tree_input["base_tree"] = self.request("/git/commits/" + head)["tree"]["sha"]
        tree = self.request("/git/trees", tree_input)
        commit = self.request("/git/commits", {"message": message, "tree": tree["sha"],
                                               "parents": [head] if head else []})
        return commit["sha"]

    def advance(self, head, commit):
        if head:
            self.request("/git/refs/heads/" + BRANCH, {"sha": commit, "force": False}, method="PATCH")
        else:
            self.request("/git/refs", {"ref": "refs/heads/" + BRANCH, "sha": commit})


def publish(store, record=None, meta=None, movie=None):
    """Optimistic append. Independent issue runs can complete concurrently without lost records."""
    for attempt in range(8):
        head = store.head()
        index = store.index(head)
        files = {}
        if record is None:
            if head:
                return head
            message = "Initialize the public knot witness registry"
        else:
            ident = record["id"]
            if not re.fullmatch(r"[a-zA-Z0-9_-]{3,128}", ident):
                raise RuntimeError("Unsafe verifier-generated record identifier")
            if any(entry["id"] == ident for entry in index["records"]):
                return head
            summary = {key: record[key] for key in
                       ("id", "kind", "switches", "source_state", "target_state", "dependencies", "credit")}
            summary["start_name"] = endpoint_name(record["start"], record["source_state"])
            target = record.get("target", "unknot" if record["kind"] == "proof" else None)
            summary["target_name"] = endpoint_name(target, record["target_state"])
            if "distance" in record:
                summary["distance"] = record["distance"]
            summary.update(meta, record="records/" + ident + ".json", movie=None)
            files[summary["record"]] = record
            if movie is not None:
                summary["movie"] = "movies/" + ident + ".json"
                files[summary["movie"]] = movie
            index["records"].append(summary)
            index["records"].sort(key=lambda item: item["id"])
            message = "Register verified knot witness " + ident
        files["index.json"] = index
        commit = store.stage(head, files, message)
        try:
            store.advance(head, commit)
            return commit
        except HTTPError as exc:
            if exc.code not in (409, 422) or store.head() == head or attempt == 7:
                raise
            time.sleep(0.2 * (attempt + 1))
    raise RuntimeError("Registry update exhausted its retries")


def accepted_edges(store, head, submitted):
    if not head:
        return {}
    registered = {row["id"] for row in store.index(head)["records"] if row["kind"] == "edge"}
    edges = {}
    def visit(ident):
        if ident not in registered or ident in edges:
            return
        if len(edges) >= 128:
            raise Invalid("This submission exceeds the limit of 128 community edge dependencies.")
        edge = store.read(head, "records/" + ident + ".json")
        edges[ident] = edge
        for dependency in edge["dependencies"]:
            visit(dependency)
        if isinstance(edge["start"], str) and edge["start"].startswith("after:"):
            visit(edge["start"][6:])
    for endpoint in ("start", "target"):
        spec = submitted.get(endpoint)
        if isinstance(spec, str) and spec.startswith("after:"):
            visit(spec[6:])
    moves = submitted.get("moves")
    if isinstance(moves, list):
        for move in moves:
            if isinstance(move, list) and len(move) == 2 and move[0] == "use" and isinstance(move[1], str):
                visit(move[1])
    return edges


def atlas_for(accepted):
    return Atlas(json.loads((HERE / "catalog.json").read_text()), accepted_by_id=accepted)


def render_movie(raw, accepted):
    # The optional layout may take substantially longer than mathematical replay.
    with tempfile.TemporaryDirectory() as tmp:
        src, result = Path(tmp, "input.json"), Path(tmp, "movie.json")
        src.write_text(encode([raw, accepted]))
        env = os.environ.copy()
        env.pop("WITNESS_TOKEN", None)
        try:
            subprocess.run([sys.executable, __file__, "--render", str(src), str(result)],
                           check=True, timeout=70, env=env)
            if result.stat().st_size <= 12_000_000:
                return json.loads(result.read_text())
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            print("A checked lattice movie was unavailable for this record.", flush=True)
    return None


def render_child(source, destination):
    from frames import path_for_trace
    raw, accepted = json.loads(Path(source).read_text())
    links, moves = atlas_for(accepted).trace(raw)
    movie = path_for_trace(links, moves)
    movie["moves"] = moves
    Path(destination).write_text(encode(movie))


def receipt(store, number, message, revision):
    # The digest identifies this issue revision; retries do not duplicate a receipt.
    marker = "<!-- knot-witness:" + revision + " -->"
    query = f"/issues/{number}/comments"
    page = 1
    while True:
        comments = store.request(query + f"?per_page=100&page={page}")
        if any(c["user"]["login"] == "github-actions[bot]" and marker in c["body"] for c in comments):
            return
        if len(comments) < 100:
            break
        page += 1
    store.request(query, {"body": message + "\n\n" + marker})


def check_issue(store, issue):
    number = int(issue["number"])
    # Always use the latest issue text, even if an older delivery waited in the queue.
    current = store.request(f"/issues/{number}")
    if not current["title"].lower().startswith(PREFIX.lower()):
        return
    body = current["body"] or ""
    revision = hashlib.sha256(body.encode()).hexdigest()
    try:
        raw = parse_body(body)
        accepted = accepted_edges(store, store.head(), raw)
        record = atlas_for(accepted).check(raw, with_distance=True)
    except (Invalid, RecursionError, UnicodeError) as exc:
        detail = str(exc).replace("\n", " ").replace("\r", " ").replace("@", "＠")[:400]
        receipt(store, number, "The witness did not pass automatic replay. Edit the issue body to check a revision.\n\n    " + detail,
                revision)
        return
    movie = render_movie(raw, accepted)
    meta = {"issue": number, "submitter": current["user"]["login"], "submitted_at": current["updated_at"]}
    publish(store, record, meta, movie)
    ident = record["id"]
    url = ATLAS_URL + "?record=" + quote(ident)
    source = endpoint_name(record["start"], record["source_state"])
    target = endpoint_name(record.get("target"), record["target_state"])
    if record["kind"] == "proof":
        target = "one crossing-free circle"
    distance = record["distance"]
    lower, upper = distance["lower"], distance["upper"]
    interval = f"$d_G={lower}$" if lower == upper else f"${lower} \\le d_G \\le {upper}$"
    receipt(store, number, f"**Verified by Regina.** The path from {source} to {target} uses {upper} crossing change(s). "
            f"The endpoint determinants are {distance['source_determinant']} and {distance['target_determinant']}. "
            f"The certified Gordian distance bounds are {interval}. "
            f"[Open this record in the witness atlas]({url}).\n\nReference: `{ident}`", revision)


def smoke(store):
    # Use real Git objects with an in-memory branch pointer for the synthetic submissions.
    # Only the initial empty registry is published. No synthetic issue or credit reaches visitors.
    raw = json.loads((HERE / "intake-smoke.json").read_text())
    seed = atlas_for({}).check(parse_body("```json\n" + encode(raw) + "```"))
    for broken in (dict(raw, moves=[["switch", 999999]]), dict(raw, target="W3-4")):
        try:
            atlas_for({}).check(broken)
        except Invalid:
            pass
        else:
            raise RuntimeError("Invalid control passed replay")
    head = publish(store)

    class Staged:
        index, read, stage = store.index, store.read, store.stage

        def __init__(self, commit):
            self.commit = commit

        def head(self):
            return self.commit

        def advance(self, previous, commit):
            if self.commit != previous:
                raise RuntimeError("Staging pointer changed unexpectedly")
            self.commit = commit

    staged = Staged(store.stage(head, {"index.json": {"version": 1, "records": []}},
                                "Start isolated witness integration check"))
    meta = {"issue": None, "submitter": "workflow smoke check", "submitted_at": None}
    edge_raw = {"kind": "edge", "credit": raw["credit"], "start": "after:" + raw["moves"][0][1],
                "moves": raw["moves"][1:3]}
    edge = atlas_for({}).check(edge_raw, with_distance=True)
    publish(staged, edge, meta)
    composed = dict(raw, moves=[raw["moves"][0], ["use", edge["id"]], *raw["moves"][3:]])
    accepted = accepted_edges(staged, staged.head(), composed)
    record = atlas_for(accepted).check(composed, with_distance=True)
    if record["id"] != seed["id"] or record["switches"] != 2 or edge["id"] not in record["dependencies"]:
        raise RuntimeError("Referenced community edge changed the proof")
    movie = render_movie(composed, accepted)
    if not movie or len(movie["frames"]) != len(movie["moves"]) + 1:
        raise RuntimeError("Smoke replay did not yield the expected checked frames")
    trial = publish(staged, record, meta, movie)
    saved = staged.read(trial, "records/" + record["id"] + ".json")
    if saved["id"] != record["id"] or staged.read(trial, "movies/" + record["id"] + ".json") != movie:
        raise RuntimeError("Stored witness or movie differs from verified output")
    if publish(staged, record, meta, movie) != trial:
        raise RuntimeError("Submitting the same proof twice changed the registry")
    pair = {"kind": "path", "credit": raw["credit"],
            "start": {"strands": 2, "braid": [1]*5}, "target": {"strands": 2, "braid": [1]*3},
            "moves": [["switch", 0], ["r2", 0]]}
    pair_record = atlas_for({}).check(pair)
    pair_movie = render_movie(pair, {})
    if not pair_movie or len(pair_movie["frames"]) != 3:
        raise RuntimeError("Knot-to-knot replay did not produce three frames")
    pair_commit = publish(staged, pair_record, meta, pair_movie)
    entries = staged.index(pair_commit)["records"]
    pair_summary = next(row for row in entries if row["id"] == pair_record["id"])
    expected = {"lower": 1, "upper": 1, "source_determinant": "5", "target_determinant": "3"}
    saved_pair = staged.read(pair_commit, pair_summary["record"])
    if saved_pair["distance"] != expected or pair_summary["distance"] != expected:
        raise RuntimeError("Registered knot-to-knot distance disagrees with the certificate")
    print(f"Verified two false controls, reuse of a stored single change in a two-switch proof, "
          f"{len(movie['frames'])} replay frames, registry readback and duplicate handling. "
          "Verified and stored a three-frame cinquefoil-to-trefoil path of exact Gordian distance one.")


if __name__ == "__main__":
    if sys.argv[1:2] == ["--render"]:
        render_child(*sys.argv[2:])
    else:
        store = GitStore(os.environ["GITHUB_REPOSITORY"], os.environ["WITNESS_TOKEN"])
        if os.environ["GITHUB_EVENT_NAME"] == "workflow_dispatch":
            smoke(store)
        else:
            event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
            check_issue(store, event["issue"])
