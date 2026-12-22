# Weather-Aware Truck Routing

React + Django take-home assessment. Read `docs/decisions.md` before changing risk or routing
behavior. Priority: correctness and clarity over extra features.

## Commands (repo root)

- `npm run check`: format, lint, typecheck and tests
- `npm run format`: apply Prettier and Ruff formatting
- `npm run graph`: rebuild the knowledge graph

## Conventions

- Business logic lives in `backend/trips/services/` as plain Python, with no Django request objects.
- Views only validate input, call services and serialize output.
- Frontend code is grouped by feature under `frontend/src/features/`, with tests next to the code.
- Every risk rule and ranking tie-break has a test.

## graphify

A local knowledge graph lives in `graphify-out/` (not committed). For codebase questions, try
`graphify query "<question>"` first. The post-commit hook keeps it current.
