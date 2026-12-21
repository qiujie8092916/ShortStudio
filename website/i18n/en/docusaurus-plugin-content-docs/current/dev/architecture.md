---
id: architecture
title: Architecture and extensions
sidebar_position: 1
---

# Architecture and extensions {#architecture}

The React workspace calls FastAPI services backed by Python domain modules. See [Contributing](./contributing.md) for setup.

## From an idea to an export {#overview}

`frontend/src/components/shorts` displays clips and versions by project. `server/routers/generation/shorts.py` handles drafts, service status and generation. Extend capabilities, input validation and execution together in `server/services/shorts.py`. Models, tools and text sessions use separate permissions.

An edit references media, trim points, captions and audio settings. Rendering produces a separate deliverable. Count model calls separately from imports and local renders. Back up the project files and database together.

## Extension boundaries {#extensions}

Stored formats and migration sequences retain upstream conventions. Update validators, frontend types, fixtures and live browser tests together. See [historical decisions](https://github.com/qiujie8092916/ShortStudio/tree/main/docs/adr) and the [current glossary](https://github.com/qiujie8092916/ShortStudio/blob/main/GLOSSARY.md).
