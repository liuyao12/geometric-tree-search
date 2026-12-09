# Contributing a knot witness

A contribution is a JSON object containing `kind`, `start`, `moves` and `credit`. The optional `source` is an HTTPS reference. Supply an optional `target` to have the checker compare that diagram with the endpoint it computes.

Use `"proof"` for a sequence ending in a single crossing-free circle. Its number of crossing changes gives an upper bound for its starting knot. Use `"edge"` for a sequence containing exactly one crossing change. An edge may also include Reidemeister moves before and after that switch. An edge ending at an unnamed diagram can be published and reused.

```json
{
  "kind": "edge",
  "start": "W3-7",
  "credit": "Geometric Tree Search project, named-knot supplement",
  "moves": [["switch", 0]]
}
```

This example has identifier `edge-834c0d2531b40c3086de379efafcd6edbc615c9aef1b9df55efe65f33e725a18`. It supplies the first switch of the seed proof `W3-7-01`. To reuse it within another proof, insert the following move at the matching diagram.

```json
["use", "edge-834c0d2531b40c3086de379efafcd6edbc615c9aef1b9df55efe65f33e725a18"]
```

## Identifying a diagram

- A catalogue key such as `"W3-7"` starts at the registered three-braid closure. Each letter of the braid gives a crossing numbered from zero in top-to-bottom word order.
- `"unknot"` is one crossing-free circle. `"after:edge-…"` starts at a published edge’s exact endpoint.
- `{"strands": 2, "braid": [1,1,1]}` gives the standard trefoil braid. Positive integers denote positive Artin generators and negative integers their inverses. Generators are one-based. The closure must have one component.
- A signed oriented diagram can be supplied as `{"signs":[1], "visits":[1,-1]}`. Here the two arrays describe one positive curl. The signs follow crossing-label order. The oriented traversal uses the positive one-based label for an overpass and the negative label for an underpass. Every overpass and underpass must appear exactly once. The verifier checks planarity. The exact verified endpoint of every edge is also exported in this format.

A reusable edge requires exactly the same crossing labels, crossing signs, strand order and orientation at the join. The starting point of the traversal around the oriented circle is immaterial. The checker derives a SHA-256 ID from the source and the expanded move sequence. Source drawings and checked endpoints have separate IDs. A named target must match the registered drawing after any intervening Reidemeister moves.

## Elementary moves

The following integer indices are **zero-based in the current diagram**. After a removal Regina reindexes the remaining crossings. Each move follows Regina 7.4.1. Strand 0 is the lower strand and strand 1 is the upper strand. The side is 0 for left or 1 for right, as viewed along the oriented arc.

| Array | Operation |
| --- | --- |
| `["switch", i]` | Change crossing `i`. |
| `["r1", i]` | Remove the curl at crossing `i`. |
| `["r2", i]` | Remove a bigon at its canonical Regina crossing. |
| `["r3", i, side]` | Perform the triangle move based at crossing `i` on the selected side. |
| `["r1up", i, strand, side, sign]` | Insert a curl of sign 1 or −1 on the outgoing arc. On a crossing-free circle use `i=-1, strand=0`. |
| `["r2up", i, strand, side, j, otherStrand, otherSide]` | Insert a bigon using the two outgoing arcs on a common face. The first passes over the second. |
| `["use", "edge-…"]` | Replay a previously checked one-switch edge at its exact source. |

Submissions may contain up to 512 move entries and 2,048 expanded elementary moves. The checker accepts diagrams with at most 96 crossings at every step. The public issue form accepts up to 60,000 UTF-8 bytes, including any Markdown fence. The local command accepts JSON files up to 64 KiB. The switch in a reused edge counts in every proof that cites it. The catalogue records the source of each lower bound separately.

## Independent replay

With Python 3.12 and `regina==7.4.1` installed, use:

```sh
python verify.py                            # Replay all seed records.
python verify.py --check contribution.json  # Replay a proposed entry.
```

The second command emits the checked record, including its ID, switch count and exact endpoint. To replay a contribution that uses community edges, pass `--accepted edges.json`, a mapping from published edge IDs to their downloaded records. Referenced edges are rechecked from their raw moves before composition. Local checks read data only.
