# Working on this repo as an AI agent

Read `README.md` first, then this.

## Ground rules

1. Static HTML, CSS, JavaScript ES Modules; no production build or network dependencies.
2. The UI is in index.html and src/. The exact educational inputs are in materials/.
3. Stay in scope; do not add unrelated concerns to this repo.

## Verify every change

```
npm test
npm run dev
# Open the local URL and verify the 10 lines, 131786 RUB total and invoice download.
```

## Branches & PRs

The default branch is **PR-only**. Use a feature branch and open a pull request. See `CONTRIBUTING.md`.

## Do not touch / Secrets

- Preserve original educational data, the bundled invoice, and the explicit mock-state labels. Keep private task links and credentials outside the repository.
- There are no secrets in this repo and there never should be. Keys live in a separate service.
