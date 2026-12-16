
## Publishing preference

The user checks the 3D tiler on GitHub Pages. After changes to
`apps/3d-lattice-tiler` and its dependencies, publish to the existing GitHub
Pages site and verify the live update, unless the user explicitly asks for
local-only work. Preserve unrelated work when preparing the publication.

## Base GCTS search across projects

Use point-value incidence as the base GCTS model. Frontier points connect to
complete legal placement domains wherever the placement contributes a positive
point value. Markings remove incompatible incidences. The search rule is the same
with and without markings.

Quotient out each tile's internal symmetries before building placement
domains. Transformations that give the same translated point values and
the same active markings of the same tile count as one move, even when
different vertices were chosen as the anchor. Keep distinct translations,
tile types, and markings separate. Apply this rule before forced moves,
random draws, and sibling enumeration.

At each node, detect dead points globally, then exhaust forced moves globally.
Pool distinct moves adjacent to the frontier points with the earliest
chronological introduction step. Within that age group, prefer moves adjacent
to the last placement, meaning that their positive point supports intersect.
Choose randomly among equally preferred moves. After the first draw, fix one
incident frontier point and keep all of its legal moves as sibling alternatives,
including moves outside the adjacency preference. Preserve their randomized
order and restore point ages, domains, and branch state on rollback. Fixed finite
target obligations start at step zero. Geometric corona layers and spatial
distance do not determine point age.

Use `assets/gcts-point-branching.js` when working in the geometric-tree-search
repository. The A2 engine defaults to `branchPolicy: "oldest-frontier"` and
`requireEdgeSharing: false`. The Hat/Turtle demo in `GCTS-I.html` explicitly
enables shared-boundary-segment incidence and fixes a shared segment for sibling
alternatives. Its adjacency preference uses shared boundary segments. Keep this
polygon specialization out of the general point-value baseline. Other scheduling
policies must be named experimental controls. Preserve the original descriptions
and results of historical experiments.

## Materials research retirement

The materials reconstruction and atomistic-growth proof-of-concept lane was
retired at the user's request on 2026-10-31. Preserve the basic 3D lattice tiler,
its geometric catalogues, polyhedral tilings and related crystallography toy
models. Do not recreate retired materials datasets, models or reconstruction
experiments unless the user explicitly requests that work again.

## Repository size and Pages publication

The website is a curated, lightweight algorithm/demo site on `gh-pages`. Never publish the entire `main` checkout: its historical proof and experiment archives exceed the Pages limit. Publish reviewed page changes and their actual runtime dependencies to `gh-pages`, retaining its evidence router, and verify the deployed site. Keep compressed deployment artifacts comfortably below 1 GB (target 750 MB or less). Check file sizes and links before publishing.

Do not commit bulk experiment outputs, repeated proof-search snapshots, large evidence archives, intermediate checkpoints or generated datasets to the algorithm repository. Keep them in external research storage or a dedicated evidence archive, with a small manifest of content hashes, provenance, reproduction commands and durable links. Small regression fixtures and genuinely required browser data are exceptions. Do not delete existing proof certificates or rewrite shared history until an independent archive has been copied and verified. Never upload bulk evidence to Pages as a workaround.
