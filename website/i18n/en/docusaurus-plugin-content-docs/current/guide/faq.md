---
id: faq
title: Troubleshooting
sidebar_position: 5
---

# Troubleshooting {#faq}

## Startup or import fails {#startup}

Check Docker, port conflicts and data directory permissions. Use the same settings as deployment with `docker compose --env-file /path/to/private.env logs --tail 50 studio`. For import problems check size, browser decoding and free space. Try H.264 video and AAC audio in MP4.

## Missing export or engine {#support}

Check whether the production task has finished, then open the project's export history. You can still import and edit clips without configuring a video model. Include the diagnostics preview from Settings → About, reproduction steps and expected results when reporting problems. Remove private paths, media, conversations and keys. Keep the sanitized report locally if Issues is unavailable.
