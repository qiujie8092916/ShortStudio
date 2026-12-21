# ShortStudio · Short video creation workspace

[中文](README.md) · [Workflow and configuration](SHORT_VIDEO.md) · [Upstream ArcReel](https://github.com/ArcReel/ArcReel)

Start with your own footage or connect a generation engine to work from a prompt. Keep source media, takes, review notes and finished videos together, so you can revisit a project and try a different cut.

![ShortStudio with project media, a vertical preview, clip properties and a timeline](docs/assets/shortstudio-editor.png)

## Make your first cut

1. Create a project and import a video. You can edit existing footage without configuring a model.
2. Select a clip and drag its edges to trim. Add a still image or music from Project media. Write captions or import an SRT file.
3. Export the edit. Check frame size, frame rate and clip order. Preview or download the MP4 from Export history.

| Goal | Workflow |
| --- | --- |
| Try a variation | Generate another take, switch thumbnails and compare side by side |
| Extend a video | Add a clip or drag one from Project media |
| Keep an existing edit | Copy the edit and replace one occurrence of a take |
| Reuse a clip | Export it directly or save the clip as a separate project |
| Check retries and cost | Compare production tasks, model calls and chat history. Estimates depend on provider pricing |

## Run with Docker Compose

Clone the source and run the following commands from the repository root.

```bash
git clone https://github.com/qiujie8092916/ShortStudio.git
cd ShortStudio
```

> Use a separate, empty data directory and database for a new installation. ShortStudio is maintained independently. Database migrations and project formats can differ from ArcReel. Keep your existing data and backups, and avoid sharing storage between services. The `main` branch distributes source code. Pushing changes does not publish container images.

Install Docker with the Compose plugin. Create an empty data directory and a private environment file outside the repository. Replace the example path and password.

```dotenv
STUDIO_DATA=/absolute/path/to/studio-data
AUTH_USERNAME=admin
AUTH_PASSWORD=replace-with-a-unique-random-password
```

The About page shows the installed version and bundled help by default. To enable update checks, set `SHORTSTUDIO_RELEASE_REPO=owner/repository` in the private environment file and recreate the container. The page queries GitHub Releases for that public repository only. It never installs updates.

From the root of this checkout, run the following commands with your private file path.

```sh
docker compose --env-file /path/to/private.env -f compose.studio.yaml config --quiet
docker compose --env-file /path/to/private.env -f compose.studio.yaml up -d --build
```

Open the [local workspace](http://127.0.0.1:8000/app/shorts). The initial build downloads dependencies. The default bind address is loopback. For remote access, configure authentication and HTTPS as described in the [deployment guide](SHORT_VIDEO.md).

## Configuration and storage

- Text assistance, video engines and the CC Switch reader are optional. The [configuration guide](SHORT_VIDEO.md) covers engine capabilities and reference media. Supply your own model weights and credentials.
- The interface supports Chinese, English, Russian and Vietnamese. The editor uses sequential video clips, timed stills and a music track.
- Takes and MP4 exports accumulate on disk. Pause writes, back up the entire data directory and private settings, then test a separate copy before migrating. Keep a single writer per data directory.
- Remove personal media, paths, account details, tokens and chat content before filing issues. See [CONTRIBUTING](CONTRIBUTING.md).

## Origin and license

ShortStudio is an independent modification of ArcReel. This branch redesigns creation, asset management, review, editing and delivery around short videos. Upstream release images and episodic workflow guides target a different feature set.

Powered by ArcReel — https://github.com/ArcReel/ArcReel

Copyright © 2026 Pollo3470 and ArcReel contributors.

[GNU AGPL v3.0](LICENSE) · [NOTICE](NOTICE) · [LICENSES](LICENSES)
