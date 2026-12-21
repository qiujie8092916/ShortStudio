---
id: providers
title: AI capabilities and network access
sidebar_position: 3
---

# AI capabilities and network access {#providers}

## Choose a capability {#choose}

Open Settings → AI capabilities for storage, protocols and status. Connection checks do not submit jobs. Text assistance needs compatible `/health` and `/text` endpoints. Video uses `/v1/models` and asynchronous `/v1/videos`. Use `text-video-json` for silent text-only generation or a compatible `tela` service for images, motion or audio. Online means the probe succeeded.

## Configuration and costs {#configure}

Expand **Configure a local service**, select a protocol, host and port. Merge the example into private.env on the server, add real secrets there and repeat the deployment command. Docker Desktop can reach the host through host.docker.internal. Provider defaults do not register motion adapters. Engine preference is browser-local.

The bundled catalog works offline. Manual checks and `SHORTSTUDIO_CATALOG_SYNC=1` contact the ArcReel catalog on GitHub. Providers may receive media and charge for requests. Check the final prompt and inputs before submission. Production tasks track progress. Model calls show individual attempts, including retries. One task can have zero or many calls.
