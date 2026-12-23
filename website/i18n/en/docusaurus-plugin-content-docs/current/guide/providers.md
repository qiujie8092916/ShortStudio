---
id: providers
title: AI capabilities and network access
sidebar_position: 3
---

# AI capabilities and network access {#providers}

## Choose a capability {#choose}

Open Settings → Providers and sign in or add an API key. For OpenAI, select a Codex connection and fetch its models. Refreshing preserves enabled and disabled choices. In Default models, select text and image models separately. Codex Image supports text-to-image generation. Explicit project choices take priority.

## Configuration and costs {#configure}

For reference video, add a custom provider with Tela discovery, enter the URL and supply a key if required. Fetch and enable the video model. Check the connection and choose a default engine for new drafts in Default models. This preference follows your account. Docker Desktop can reach the host at host.docker.internal. Set pricing in model details if needed. Unpriced models can still generate video.

The bundled catalog works offline. Manual checks and `SHORTSTUDIO_CATALOG_SYNC=1` contact the ArcReel catalog on GitHub. Providers may receive media and charge for requests. Check the final prompt and inputs before submission. Production tasks track progress. Model calls show individual attempts, including retries. One task can have zero or many calls.
