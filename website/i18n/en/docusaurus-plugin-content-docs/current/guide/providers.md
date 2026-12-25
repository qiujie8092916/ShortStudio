---
id: providers
title: AI capabilities and network access
sidebar_position: 3
---

# AI capabilities and network access {#providers}

## Choose a capability {#choose}

Open Settings → Providers and sign in or add an API key. For OpenAI, select a signed-in Codex connection and click **Fetch models**. Refreshing the list preserves which models you enabled or disabled. In Settings → Default models, select text and image models separately. Codex Image supports text-to-image generation. Project-specific models take priority over these defaults.

## Configuration and costs {#configure}

To generate video from a reference clip, open Settings → Providers, add a custom provider and select Tela. Enter the service URL and API key. If the service requires no key, select **This provider needs no key**. Fetch and enable the video model. In Settings → Default models, check the connection and choose an engine for new drafts. This preference is saved to your account. Docker Desktop can reach the host at `host.docker.internal`. You can set prices in the model details or generate videos without setting a price.

The bundled catalog works offline. Manual checks and `SHORTSTUDIO_CATALOG_SYNC=1` contact the ArcReel catalog on GitHub. Providers may receive media and charge for requests. Check the final prompt and inputs before submission. Production tasks track progress. Model calls show individual attempts, including retries. One task can have zero or many calls.
