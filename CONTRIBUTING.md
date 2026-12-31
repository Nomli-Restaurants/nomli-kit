# Contributing

You need [Bun](https://bun.com) 1.4 or newer and Node.js 22.22 or newer.

```sh
bun install
bun run lint
bun run typecheck
bun run test
bun run build
```

`bun run pack-packages out` builds the npm tarballs into `out`.

- Open an issue before a large change, so we can agree on the approach first.
- Add a test that fails without your change.
- Text that people see belongs in `packages/kit/src/strings`, `packages/kit-cli/src/strings.ts` or
  `packages/kit-starter/app/strings.ts`.
- Never commit a real key or token, not even in a test.

This repository is exported from the one Nomli works in. We apply an accepted pull request there, and
it comes back here with the next export.

Report a security problem as described in [SECURITY.md](SECURITY.md), not in an issue.
