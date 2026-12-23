# Weather-Aware Truck Routing

React + Django take-home assessment. Priority: correctness and clarity over extra features.

## Read first

- `spec/README.md`: requirements, data model, API contract and screen.
- `docs/decisions.md`: choices, and what the owner has not confirmed yet (ask before building on it).
- `docs/plan.md`: tasks in order. Where it differs from the code, `docs/decisions.md` wins.

## Commands (repo root)

- `npm run db`: start PostgreSQL in Docker
- `npm run check`: format, lint, typecheck and tests
- `npm run format`: apply Prettier and Ruff formatting
- `npm run graph`: rebuild the knowledge graph

## Conventions

- Follow the layer rules in `docs/architecture.md`.
- Risk and ranking rules live in `backend/safety/`, which must not import Django. Extend it,
  do not rewrite it.
- Trip planning steps live in `backend/trips/services/`; third-party calls in `backend/providers/`.
- Views only validate input, call services and serialize output.
- Frontend code is layered under `frontend/src/` (components, hooks, services, constants, types),
  imported through the `@/` alias, with tests in `src/__tests__/` mirroring the source.
- Every risk rule and ranking tie-break has a test.
- Missing weather is never scored as Low. Gaps follow R19: fetch again, fill a short gap with the
  worse neighbouring hour (flagged as estimated), then use a neighbouring cell, else it is an error.
- When code and spec disagree, fix one of them in the same change.
- API keys stay in `backend/.env`; never commit them or paste them in chat.

## graphify

A local knowledge graph lives in `graphify-out/` (not committed). For codebase questions, try
`graphify query "<question>"` first. The post-commit hook keeps it current.
