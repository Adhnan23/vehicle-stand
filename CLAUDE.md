# CallHire

- Git commits and pull requests: never add AI attribution (no `Co-Authored-By`, no "Generated with" line).
- Never commit `.dev.vars` or `.prod.secrets.json`.
- The site stays out of search engines (`noindex`), because it shows drivers' phone numbers.
- The printed QR address `https://go.karots.lk/v` must never change.
- Run `bun run check` and `npm test` before `bun run deploy`.
- Files served under `/files`, `/fonts` and `/img` are cached for a year: rename them when they change.
