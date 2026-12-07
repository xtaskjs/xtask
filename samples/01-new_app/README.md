# 01-new_app

Node HTTP sample application using `@xtaskjs/core`.

## Run

From the repository root, use Node.js 22 and the workspace version of pnpm.
On Windows, run the commands in WSL.

```bash
pnpm install --frozen-lockfile
pnpm run build --filter=@xtaskjs/core --filter=@xtaskjs/config
pnpm --filter 01-new_app start
```

See the [workspace quick start](../../README.md#quick-start) for the full setup.

## Test URLs

- Health endpoint (JSON):
  - http://127.0.0.1:3000/health

## Notes

- Uses the default `node-http` adapter.

## Manifest Cache

- On first startup, xtaskjs performs a filesystem scan and creates `.xtask-manifest.json`.
- On subsequent startups, xtaskjs loads this manifest directly to speed up boot time.
- Delete `.xtask-manifest.json` to force a full rescan.
- This file is ignored in `.gitignore` for each sample.
## Parallel Load Configuration

- xtaskjs scans autoload candidates in parallel using worker threads.
- By default, it uses all available CPU parallelism.
- Use `npm run start:parallel` in this sample to run with explicit parallel configuration (`XTASK_SCAN_WORKERS=auto`).
- Optional: set `XTASK_SCAN_WORKERS=1` to force single-worker mode for debugging.
