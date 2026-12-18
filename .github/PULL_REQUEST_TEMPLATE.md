<!--
PR titles MUST follow Conventional Commits (e.g. `fix(payload): ...`). It is CI-enforced and
becomes the squash-merge commit message. Only feat/fix/perf trigger a release.
-->

## What

<!-- Describe the change in 1 or 2 sentences. -->

## Why

<!-- The user-visible problem this solves, or the motivation. -->

## Quality checklist

- [ ] A test was written first and seen failing for the reason this change addresses
- [ ] `npm run lint` passes (complexity, docs, SOLID smells, type-checked)
- [ ] `npm run format:check` passes (prettier)
- [ ] `npm run typecheck` passes (tsc, strict, test/types included)
- [ ] `npm test` passes (coverage ≥ 90%)
- [ ] `npx jscpd --config .jscpd.json .` clean (no new duplication)
- [ ] `README.md` and `docs/` updated if user-visible

## Engineering standards (SOLID / DRY / KISS)

- [ ] Single-responsibility: new or changed units do one thing
- [ ] No duplication introduced; shared logic extracted (DRY)
- [ ] Public APIs documented (JSDoc, `jsdoc/require-jsdoc` passes)
- [ ] Complexity within limit (no `eslint-disable complexity` added)
- [ ] Depends on abstractions where a boundary is crossed (DIP)

## Notes

<!-- Optional: follow-ups, breaking-change details. -->
