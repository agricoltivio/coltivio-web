# Contributing to Coltivio Web

Thanks for your interest in contributing. Coltivio is built by a small team of farmers and developers — practical improvements that come from real field experience are especially welcome.

## Before you start

- For bug fixes and small improvements, open a PR directly.
- For new features or larger changes, open an issue first to discuss the approach.

## Setup

**Prerequisites:** Node.js 22.24.0 (see `.node-version`), pnpm 11

```sh
git clone https://github.com/agricoltivio/coltivio-web
cd coltivio-web
pnpm install
```

You'll need a Supabase project (or a local Supabase stack via `supabase start`):

```sh
cp .env.example .env
# fill in VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_URL
```

## Development

```sh
# Web app — http://localhost:4000
pnpm dev

# Run tests
pnpm test

# Typecheck
npx tsc --noEmit
```

## Project structure

```
coltivio-web/
├── src/
│   ├── routes/          # TanStack Router file-based routes
│   │   ├── _authed/     # Auth-gated app routes
│   │   └── index.tsx    # Redirects to /login
│   ├── components/      # Shared UI components
│   ├── api/             # openapi-fetch client + generated types
│   ├── i18n/locales/    # App translations (de, fr, it, en)
│   └── context/         # Supabase auth context
└── public/              # Static assets (logo, screenshots, etc.)
```

## Code style

- TypeScript everywhere — no `any`, avoid `as` casts
- Prefer longer functions over premature abstractions
- Add comments only where logic isn't self-evident
- Run `npx tsc --noEmit` before submitting a PR

## Adding translations

Translations are in `src/i18n/locales/{de,fr,it,en}.json`. Please add entries for all four languages when adding new strings, or mark missing ones with a `// TODO` comment.

## Submitting a PR

1. Fork the repo and create a branch from `main`
2. Make your changes
3. Run `npx tsc --noEmit` and `pnpm test`
4. Open a PR with a clear description of what and why

PRs are merged with **squash merge** — commit history on your branch doesn't matter, only the PR title and description do.

## License

Coltivio is published under the GNU Affero General Public License, version 3,
with an additional app-store distribution permission and a trademark term. See
[NOTICE](NOTICE) for these additional terms and [LICENSE](LICENSE) for the AGPL
text.

Contributions are accepted under the Coltivio Contributor License Agreement,
see [CLA.md](CLA.md). In short: you keep the copyright in your contribution, and
you grant Verein AgriColtivio a perpetual, sublicensable license to distribute
it, including under a future license adopted by the association's general
assembly under Art. 15 of its statutes.

The CLA has to be accepted once, on your first pull request. Contributions are
voluntary and create no claim to remuneration.
