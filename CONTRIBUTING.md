# Contributing to nodemailer-mailkube-transport

Thanks for helping improve **nodemailer-mailkube-transport**, the [Mailkube](https://mailkube.com)
transport for Nodemailer. Contributions of all kinds are welcome: bug reports, fixes, docs, and
features.

By contributing you agree that your contributions are licensed under the project's
[Apache License 2.0](LICENSE) (inbound = outbound). **No CLA and no sign-off are required.**
Please also read our [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

Requires Node.js 22.12+, the floor this package publishes in `engines.node`. The pinned dev
toolchain is in `.nvmrc` (`nvm use` picks it up); CI reads that same file, so matching it locally
is the closest you get to reproducing a CI run.

```bash
git clone https://github.com/mailkube/nodemailer-mailkube-transport
cd nodemailer-mailkube-transport

npm install
pre-commit install                            # prettier + eslint + jscpd hooks
pre-commit install --hook-type commit-msg     # Conventional Commits hook
```

## Quality gates

Every change must pass the same checks CI runs (see
[.rules/SOLID_DRY_KISS.md](.rules/SOLID_DRY_KISS.md)):

```bash
npm run lint            # eslint: complexity (KISS) + jsdoc (docs) + type-checked SOLID smells
npm run format:check    # prettier formatting
npm run typecheck       # tsc --noEmit, strict, test/types included
npm test                # vitest + the 90% coverage gate
npx --yes jscpd@4 --config .jscpd.json .   # duplication (DRY) gate, blocks at > 1%
./scripts/check-rule-index.sh              # every .rules/*.md indexed in AGENTS.md
```

`pre-commit run --all-files` runs the format, lint and jscpd hooks in one shot.

Tests drive the real SDK over a stub `fetch`, and the integration tests run the transport inside
Nodemailer's own `createTransport()` and `sendMail()`. Nothing sends real mail and no API key is
needed. Each change starts with a test that fails for the reason the change addresses.

This package ships no `examples/` directory: every snippet in `README.md` and `docs/` has a test in
`test/transport.test.ts` instead.

## Commit & PR conventions

This project follows **[Conventional Commits](https://www.conventionalcommits.org/)**. A CI check
enforces the **PR title** (PRs are **squash-merged** using it), and it drives releases: only
`feat:`, `fix:`, and `perf:` cut a new version. See [.rules/RELEASE.md](.rules/RELEASE.md).

Suggested scopes: `config`, `payload`, `transport`, `errors`, `ci`, `deps`, `docs`.

```text
feat(payload): map the list headers
fix(errors): keep the request id on a timeout
docs: document the refused fields
```

## Reporting bugs / requesting features

Open an issue using the templates. For **security vulnerabilities**, do not open a public issue:
follow [SECURITY.md](SECURITY.md) instead.
