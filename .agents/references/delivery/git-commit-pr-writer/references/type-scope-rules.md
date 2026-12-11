# Type & Scope Rules

## Type selection (primary intent)
- feat: new user-visible capability, new API, new behavior
- fix: bug fix, correctness issue, regression
- refactor: internal change without behavior change
- perf: measurable performance improvement
- test: add/adjust tests only
- docs: documentation only
- chore: tooling, deps, housekeeping (no runtime behavior)
- build: build system/deps for build
- ci: CI pipeline only
- style: formatting only (lint/prettier)

Heuristic:
- If behavior changes AND bug exists => prefer fix
- If behavior changes AND adds capability => prefer feat
- If only code movement/rename without behavior change => refactor
- If only formatting => style

## Scope selection (choose the most meaningful boundary)
Prefer (in order):
1) service name (user-service, auth-service, payment-service)
2) bounded context/module (auth, billing, orders)
3) top-level package (frontend, api, infra)
4) directory name that reviewers recognize

Rules:
- scope must be short (1–2 words), lowercase, no spaces
- avoid overly generic scopes (core, common) unless truly central
- if change is cross-cutting, use the dominant surface (e.g., api)

## Subject line guidance
- Outcome-oriented verb phrase:
  - add/support/enable/prevent/fix/avoid/remove/align/migrate
- Avoid vague verbs:
  - update/modify/changes/adjust
- Keep it short and searchable