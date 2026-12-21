---
id: contributing
title: Contributing Guide
sidebar_position: 2
custom_edit_url: https://github.com/qiujie8092916/ShortStudio/blob/main/CONTRIBUTING.md
---

# Contributing {#contributing}

Reproduce issues with disposable data. Keep private media, diagnostics archives, environment files and credentials out of reports and commits.

## Development {#local-development}

Install Python 3.14, uv, Node.js 26.14+ and pnpm. Follow the README for private configuration. In the development shell set authentication variables and a separate ARCREEL_DATA_DIR. Never share a production database.

```sh
uv sync --locked
pnpm --dir frontend install --frozen-lockfile
pnpm --dir website install --frozen-lockfile
uv run uvicorn server.app:app --host 127.0.0.1 --port 1241
```

In a second terminal run `pnpm --dir frontend dev`.

## Testing {#testing}

`uv run python scripts/gate.py --changed --full` runs the affected checks on Linux. On Windows use WSL2. Use an isolated test directory and avoid paid services.

## Documentation {#docs-maintenance}

Update both languages. Record only sources whose translations you reviewed.

```sh
node website/scripts/translation-lock.mjs status
pnpm --dir website check
pnpm --dir website build
```

## Workflow {#workflow}

Branch from main and submit focused pull requests to ShortStudio. Include steps, test results and sanitized screenshots. Preserve licensing, attribution, NOTICE and links to the original project.

## Release process {#release-process}

Keep version.json, pyproject.toml, frontend/package.json, uv.lock and CHANGELOG.md aligned. Merging source does not publish an image. Before publishing, test import, editing, export and restart in a clean data directory.

Issues are the planned feedback channel. Once enabled, choose an installation, compatibility, bug or feature template. Discussions are optional and remain off. Retain inherited references. Keep raw logs, credentials, media and private settings out of reports.

Maintainers should also align the tag in deploy/image/compose.yaml. Confirm GitHub Actions as the Pages source and check package write permissions. Manually run Publish ShortStudio on main with docs, image or both. Publication requires a full test run. Verify public GHCR visibility, anonymous pulls and both documentation locales after publication. Use a fresh version tag for each release.
