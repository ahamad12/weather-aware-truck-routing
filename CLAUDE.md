# Weather-Aware Truck Routing

React + Django take-home assessment. Read `docs/decisions.md` before changing risk or routing
behavior. Priority: correctness and clarity over extra features.

## Commands (repo root)

- `npm run check`: format, lint, typecheck and tests
- `npm run format`: apply Prettier and Ruff formatting
- `npm run graph`: rebuild the knowledge graph

## Conventions

- Follow the layer rules in `docs/architecture.md`.
- Business logic lives in `backend/trips/services/` as plain Python, with no Django request objects.
- Third-party calls live in `backend/trips/clients/`.
- Views only validate input, call services and serialize output.
- Frontend code is layered under `frontend/src/` (components, hooks, services, constants, types),
  imported through the `@/` alias, with tests in `src/__tests__/` mirroring the source.
- Every risk rule and ranking tie-break has a test.

## graphify

A local knowledge graph lives in `graphify-out/` (not committed). For codebase questions, try
`graphify query "<question>"` first. The post-commit hook keeps it current.
