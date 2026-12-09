"""Regression checks for contributor records and cross-proof composition."""
import copy
import json
from pathlib import Path
import unittest

from verify import Atlas, FIELDS, Invalid, braid_diagram, distance_bounds, knot_determinant, labelled


class WitnessTests(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads(Path(__file__).with_name("catalog.json").read_text())
        self.atlas = Atlas(self.catalog)
        seed = next(r for r in self.catalog["proofs"] if r["id"] == "W3-7-01")
        self.proof = {k: v for k, v in seed.items() if k in FIELDS}

    def test_every_seed_and_reference_replays(self):
        self.assertEqual(len(self.catalog["proofs"]), 154)
        for p in self.catalog["proofs"]:
            states, primitive = self.atlas.trace(p)
            self.assertEqual(len(states), len(primitive)+1)
            self.assertEqual(sum(m[0] == "switch" for m in primitive), p["switches"])
            self.assertEqual((states[-1].size(), states[-1].countComponents()), (0, 1))

    def test_chain_new_edges_across_two_records(self):
        primitive_proof = self.atlas.check(self.proof)
        prefix = self.proof["moves"][0][1]
        new_edge = self.atlas.check(dict(kind="edge", start="after:"+prefix,
                                        credit="Example contributor", moves=[["switch", 4]]))
        new_atlas = Atlas(self.catalog, {new_edge["id"]: new_edge})
        chained = copy.deepcopy(self.proof)
        chained["moves"][1] = ["use", new_edge["id"]]
        output = new_atlas.check(chained)
        self.assertEqual(output["id"], primitive_proof["id"])
        self.assertEqual(output["switches"], 3)
        self.assertEqual(set(output["dependencies"]), {prefix, new_edge["id"]})
        states, moves = new_atlas.trace(chained)
        self.assertEqual(moves[:3], [["switch", 0], ["switch", 4], ["switch", 9]])
        self.assertEqual(new_edge["target_diagram"], labelled(states[2]))
        from_middle = dict(self.proof, start="after:"+new_edge["id"], moves=self.proof["moves"][2:])
        self.assertEqual(new_atlas.check(from_middle)["switches"], 1)

    def test_exact_join_required(self):
        with self.assertRaisesRegex(Invalid, "labelled source"):
            self.atlas.check(dict(self.proof, start="W3-8"))
        # The edge cannot be used a second time immediately after its own switch.
        with self.assertRaisesRegex(Invalid, "labelled source"):
            self.atlas.check(dict(self.proof, moves=[self.proof["moves"][0]] + self.proof["moves"]))

    def test_wrong_proof_wrong_source_wrong_target_rejected(self):
        for changes in ({"moves": self.proof["moves"][:-1]}, {"target": "W3-4"},
                        {"id": "invented"}, {"start": {"strands": 2, "braid": []}},
                        {"start": {"signs": [1, 1], "visits": [1, 2, -1, -2]}},
                        {"moves": [["r1", True]]}, {"moves": [["r1", -1]]},
                        {"source": "javascript:alert(0)"}):
            with self.subTest(changes=changes), self.assertRaises(Invalid):
                self.atlas.check(dict(self.proof, **changes))

    def test_cyclic_credit_is_not_proof(self):
        key = "edge-" + 64 * "0"
        edge = dict(kind="edge", credit="Example", start="after:"+key, moves=[["switch", 0]])
        atlas = Atlas(self.catalog, {key: edge})
        with self.assertRaisesRegex(Invalid, "Cyclic"):
            atlas.check(edge)

    def test_content_address_and_exact_target(self):
        edge = dict(kind="edge", start={"strands": 2, "braid": [1, 1, 1]},
                    moves=[["switch", 1]], credit="First contribution")
        record = self.atlas.check(edge)
        explicit = dict(edge, target=record["target_diagram"], credit="Another contributor")
        self.assertEqual(self.atlas.check(explicit)["id"], record["id"])
        with self.assertRaisesRegex(Invalid, "target"):
            self.atlas.check(dict(edge, target="unknot"))
        atlas = Atlas(self.catalog, {record["id"]: dict(record, moves=[["switch", 0]])})
        with self.assertRaisesRegex(Invalid, "identifier"):
            atlas.check(dict(edge, moves=[["use",record["id"]]]))

    def test_curl_insertion_allowed_and_switch_count_enforced(self):
        changes = [["r1up", -1, 0, 0, 1], ["switch", 0], ["r1", 0]]
        original = dict(kind="edge", start="unknot", target="unknot", moves=changes, credit="Example")
        self.assertEqual(self.atlas.check(original)["switches"], 1)
        with self.assertRaisesRegex(Invalid, "exactly one"):
            self.atlas.check(dict(original, moves=[changes[0],changes[2]]))

    def test_pairwise_distance_one(self):
        path = dict(kind="path", credit="Example", start={"strands": 2, "braid": [1]*5},
                    target={"strands": 2, "braid": [1]*3}, moves=[["switch", 0], ["r2", 0]])
        result = self.atlas.check(path)
        self.assertEqual(result["distance"], {"source_determinant": "5", "target_determinant": "3",
                                              "lower": 1, "upper": 1})
        self.assertTrue(result["id"].startswith("path-"))
        self.assertEqual(self.atlas.check(dict(path, target=result["target_diagram"]))["id"], result["id"])
        with self.assertRaisesRegex(Invalid, "target"):
            self.atlas.check({k: v for k, v in path.items() if k != "target"})
        for wrong in ("unknot", "W3-4", {"strands": 2, "braid": [-1]*3}):
            with self.subTest(wrong=wrong), self.assertRaisesRegex(Invalid, "target"):
                self.atlas.check(dict(path, target=wrong))
        with self.assertRaisesRegex(Invalid, "Unknown contribution fields"):
            self.atlas.check(dict(path, distance={"lower": 5}))

    def test_paths_of_distance_zero(self):
        for key in ("unknot", "W3-7"):
            path = dict(kind="path", credit="Example", start=key, target=key, moves=[])
            result = self.atlas.check(path)
            self.assertEqual((result["distance"]["lower"], result["distance"]["upper"]), (0, 0))
            self.assertEqual(len(self.atlas.trace(result)[0]), 1)
        curl = dict(kind="path", credit="Example", start={"signs": [1], "visits": [1,-1]},
                    target="unknot", moves=[["r1", 0]])
        self.assertEqual(self.atlas.check(curl)["distance"]["upper"], 0)
        with self.assertRaisesRegex(Invalid, "target"):
            self.atlas.check(dict(curl, moves=[]))
        with self.assertRaisesRegex(Invalid, "moves"):
            self.atlas.check(dict(curl, kind="proof", moves=[]))

    def test_equal_determinants_leave_a_positive_cost_undecided(self):
        # Both handed trefoils have determinant three. The drawn path gives only an upper bound.
        path = dict(kind="path", credit="Example", start={"strands": 2, "braid": [1]*3},
                    target={"strands": 2, "braid": [-1]*3}, moves=[["switch",i] for i in range(3)])
        bound = self.atlas.check(path)["distance"]
        self.assertEqual(bound, {"lower": 0, "upper": 3, "source_determinant": "3", "target_determinant": "3"})
        with self.assertRaisesRegex(Invalid, "target"):
            self.atlas.check(dict(path, moves=[]))

    def test_edge_reference_with_named_and_after_targets(self):
        key = self.proof["moves"][0][1]
        path = dict(kind="path", start="W3-7", target="after:"+key,
                    moves=[["use",key]], credit="Example")
        checked = self.atlas.check(path)
        self.assertEqual(checked["dependencies"], [key])
        self.assertEqual(checked["distance"]["lower"], 1)
        self.assertEqual(checked["distance"]["upper"], 1)

    def test_fox_cofactors_against_alexander_polynomials(self):
        for edge in self.catalog["edges"]:
            states, _ = self.atlas.trace(edge)
            with self.subTest(edge=edge["id"]):
                for state in states:
                    p = state.alexander()
                    value = sum((-1)**i * int(p[i].stringValue()) for i in range(p.degree()+1))
                    self.assertEqual(knot_determinant(state), abs(value))
                self.assertEqual(distance_bounds(states[0], states[-1], 1)["lower"], 1)
        a, b = braid_diagram(2,[1]*3), braid_diagram(2,[1]*5)
        with self.assertRaisesRegex(Invalid, "zero-switch"):
            distance_bounds(a, b, 0)
        with self.assertRaisesRegex(Invalid, "number of crossing changes"):
            distance_bounds(a, a, -1)


if __name__ == "__main__":
    unittest.main()
