---
id: deployment
title: Deploy, update and restore
sidebar_position: 1
---

# Deploy, update and restore {#deployment}

Install Git and Docker with Compose v2 supporting `--wait`. The first source build fetches dependencies. The optional launcher requires Python 3.10+ (use python3 or py if appropriate).

```sh
git clone https://github.com/qiujie8092916/ShortStudio.git
cd ShortStudio
python scripts/start_studio.py
```

The launcher creates data and private.env in `.shortstudio` under your home directory and reuses existing settings. Read AUTH_USERNAME and AUTH_PASSWORD there and open the [local workspace](http://127.0.0.1:8000/app/shorts). Use `--init-only` to generate settings without starting Docker.

## Manual installation {#manual}

Create an empty data directory outside the checkout. Copy .env.example to a private.env outside the repository. Set STUDIO_DATA to an absolute path and choose a strong AUTH_PASSWORD. Replace the example file path below. Keep using the same settings for subsequent commands.

```sh
docker compose --env-file /path/to/private.env -f compose.yaml config --quiet
docker compose --env-file /path/to/private.env -f compose.yaml up -d --build --wait
```

The default binding is loopback. Change STUDIO_PORT if occupied. Check `/health`. Once the corresponding GHCR image is published, substitute deploy/image/compose.yaml for compose.yaml and omit `--build` to use it. Choose one installation method.

## Update and restore {#restore}

Stop writes and the service. Back up the full STUDIO_DATA tree, private configuration and external media. Test a copy with a separate directory, port and Compose project name before updating and rebuilding. Restore matching code and data together on rollback. Never mount the same data in two running instances. For domain access configure a reverse proxy with HTTPS, upload limits and streaming.
