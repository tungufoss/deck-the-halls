# Try Deck the halls with your own room

Use Codex, Claude Code or another coding assistant with GitHub access. No hosted solver, web app or MCP server is required. You run the software locally in your own fork; sharing is entirely optional.

## 1. Gather measurements

Start with existing architectural drawings (floor plans, elevations, sections and, where available, electrical drawings). For Iceland:

- [Reykjavík](https://skjalasafn.reykjavik.is/fotoweb/)
- [Garðabær](https://www.map.is/gardabaer/)
- [Kópavogur](https://www.map.is/kopavogur/?teikningar=)
- [Hafnarfjörður](https://www.map.is/hafnarfjordur/?teikningar=)
- [Mosfellsbær](https://www.map.is/moso/)
- [Seltjarnarnes](https://map.is/seltjarnarnes)

Elsewhere, check your municipality's building archive. A hand-drawn sketch and measuring tape work equally well. Confirm frame details, opening sashes, cable wrapping lengths and socket locations rather than assuming architectural drawings are current.

## 2. Fork and ask your assistant

Fork [deck-the-halls](https://github.com/tungufoss/deck-the-halls), clone your fork and open it in Codex or Claude Code. Copy this prompt:

> Read AGENTS.md and community/README.md. Help me model my own decorative lighting layout. Ask me for room geometry, socket locations, products and preferences, using my drawings or sketches as private reference. If I already have lights installed, ask me to sketch the current routing and record approximate coverage as a baseline. Generate a neutral JSON instance and validate it, then show me a schematic to verify. Try solving locally if my configuration is supported; do not invent a solution. Ask whether I want to share only the reviewed JSON via a pull request, or file an issue if functionality is missing. Do not publish personal information.

## 3. Create and verify an instance

Use [the schema](scenario.schema.json) and [synthetic example](examples/single-window.json). All distances are metres. Use local coordinates relative to an arbitrary origin, not geographical coordinates. Vertices represent junctions; segments represent physically traversable cable paths with measured lengths (which may exceed projected distances). Mark required/optional/avoid/connection segments. Outlets refer to vertices; products specify the power lead, each branch's lit length and unlit lead, quantity and optionally price/currency. Use neutral identifiers; lighting need not be Twinkly.

For an existing layout, sketch where the lights actually run. Record each observed pass on a segment with normalized start/end fractions (0 at the segment's from vertex and 1 at its to vertex). Include repeated passes, gaps and approximate product counts where known. Mark estimated layouts approximate. Leave unknown layouts absent; do not fill them with invented data. A proposed layout may be recorded in the same way after solving. These observations measure coverage, not proof of a continuous feasible route.

Run:

```bash
python -m pip install jsonschema
python community/validate.py community/examples/single-window.json
python community/validate.py community/submissions/yourusername-living-room.json
```

Ask your assistant to render a local schematic for review. Compare required coverage, uncovered length (target minus covered), repeated length, avoid and connection coverage, equipment counts and purchase cost on the same geometry. Do not equate approximate observed savings with proven optimum. A lower product count can matter substantially for expensive lighting systems.

## 4. Try solving locally (optional)

Install the package and Node dependencies as described in the root README. The existing native configuration is `living-room.yaml`; JSON is also accepted by the YAML parser. The neutral community schema is a benchmark interchange format, **not yet a direct solver input**. The present generator assumes aspects of the original window geometry and uniform branch lengths and includes Twinkly-specific scenarios. Do not silently substitute product specifications or geometry. For compatible cases, keep a separate native JSON configuration locally and use:

```bash
npm run check -- --config path/to/native-config.json
npm run solve -- --config path/to/native-config.json
python check_plan.py --config path/to/native-config.json
```

These commands write local site outputs; do not commit them. If adaptation is needed, open the feature-gap issue template with a minimal non-identifying example, or propose a separate code PR. Generalizing conversion and solver support is a future task. A valid unsolved instance is welcome.

## 5. Share only if comfortable

Review the JSON yourself. Remove addresses, exact geographic coordinates, names, private identifiers, contact information and metadata. Do not commit raw plans, photos or sketches, even to a public fork; keep them outside the checkout. A GitHub PR is public and associated with your account. Schema validation cannot guarantee anonymity.

If you want Helga to use the submitted instance for research, make a branch in your fork, add only the reviewed JSON under `community/submissions/` named `<githubusername>-<shortname>.json` (e.g. `yourusername-bedroom.json`) and open a PR to the upstream repository. Include explicit permission to use the instance for research and publish the abstracted data/results; do not include anything you would not want public. No obligation to share or to solve. If you solved with a native configuration, include the exact sanitized input in the optional `nativeConfig` field of the same JSON. The first shared instance, [tungufoss-living-room.json](submissions/tungufoss-living-room.json), demonstrates this. Extract it for the native solver with `python -c 'import json; print(json.dumps(json.load(open("community/submissions/tungufoss-living-room.json"))["nativeConfig"]))' > native-config.json`. Review nested fields for private information too. Baseline and proposed coverage are optional and must not be invented. The repository's software licence is currently pending; do not assume a specific licence for contributions.

If something is missing, open an upstream issue or submit a separate code PR. Describe the limitation and the smallest safe example rather than posting private drawings.

Draft instances may use `"status": "draft"` and empty product or outlet arrays when equipment or outlet details are unknown. Document uncertainties in `notes` without personal details. A confirmed unlit room has an empty baseline; a room whose existing lighting is unknown has no baseline. Do not treat draft validation as solver readiness.

## Compare layouts and record preferences offline

From the checkout, run:

```bash
python -m pip install jsonschema
python community/visualise.py
```

Open the generated `community-preview.html` directly in a browser. No server or solver runs. Select a room and compare its recorded baseline, proposed layout and any additional alternatives. You can also pass specific JSON files and an output path:

```bash
python community/visualise.py community/submissions/tungufoss-kitchen.json -o kitchen-preview.html
```

Additional computed layouts belong in the optional `alternatives` array, each with a unique neutral `id` and a `layout` following the same pass format as the baseline. Only insert real solver results or explicitly approximate observations. The viewer does not generate solutions or certify route feasibility. Drafts without solutions remain visible.

Choose a preferred layout and optionally describe why (e.g. symmetry, fewer products or easier installation). Download the updated JSON, review it for private information and replace the corresponding file in your fork if you wish to contribute. The preference records the selected layout ID and optional reason; it is independent of the mathematical objective. The generated HTML is local output, not a contribution.

### Wall-local symmetry

Each corner partitions the unfolded graph into independent wall planes. Routing can cross corners where permitted, but symmetry comparisons must never pair edges across walls. The viewer reports required coverage and reflected mismatch separately for each wall. Only geometrically matching edges of the same target class are compared; asymmetric geometry is not penalized merely for lacking a counterpart. The mismatch is the length of the symmetric difference between covered intervals after reflection. This is an evaluation metric, not a claim of a symmetry-optimized route.

### Routing preferences and outlet assignment

Connection edges exist to make continuous routes legal; their lit length never earns required or optional frame coverage. Prefer excess lights on frame edges to excess lights on the floor: the game-room search uses a connection penalty of 0.20 per metre, a repeated required-frame penalty of 0.10 per metre, an optional unique-coverage reward of 0.05 per metre, and an extra 1.00 per metre on connection edges touching a wall boundary. These weights are stored in the instance's `routingPreferences` and can be revised. Each controller chooses any socket with a free receptacle; branches of the same controller share its socket and splitter. The solver compares all legal socket assignments and diversifies its sampled beam with local-route seeds, but does not require separate sockets or prohibit corner crossings. The objective is a heuristic trade-off, not a global certificate.

Repeated window types can also form a `typeSymmetryGroups` group, independent of wall boundaries. Each group lists unfolded x ranges for matching window assemblies; matching required and optional edges are compared by translated geometry. A type mismatch penalty and an optional type coverage bonus encourage consistent treatment of the group. A window-completeness penalty discourages partially lighting unrelated windows; an entirely omitted window earns no coverage but has no partial-window penalty. These are soft preferences, not forced omission scenarios. The game-room comparison lists product inventories only.
