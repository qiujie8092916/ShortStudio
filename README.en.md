# ShortStudio · Short video creation workspace

[中文](README.md) · [Workflow and configuration](SHORT_VIDEO.md)

Start with your own footage or connect a generation engine to work from a prompt. Keep source media, takes, review notes and finished videos together, so you can revisit a project and try a different cut.

![ShortStudio with project media, a vertical preview, clip properties and a timeline](docs/assets/shortstudio-editor.png)

[First cut](website/i18n/en/docusaurus-plugin-content-docs/current/guide/getting-started.md) · [Manual setup and restore](website/i18n/en/docusaurus-plugin-content-docs/current/ops/deployment.md) · [AI capabilities](website/i18n/en/docusaurus-plugin-content-docs/current/guide/providers.md) · [Troubleshooting](website/i18n/en/docusaurus-plugin-content-docs/current/guide/faq.md)

## Get started

Install Git and Docker with Compose v2 supporting `--wait`. The first source build fetches dependencies. The optional launcher requires Python 3.10+ (use python3 or py if appropriate).

```sh
git clone https://github.com/qiujie8092916/ShortStudio.git
cd ShortStudio
python scripts/start_studio.py
```

The launcher creates data and private.env in `.shortstudio` under your home directory and reuses existing settings. Read AUTH_USERNAME and AUTH_PASSWORD there and open the [local workspace](http://127.0.0.1:8000/app/shorts). Use `--init-only` to generate settings without starting Docker.

**0.1.0 · First independent version** · Self-hosted · 中文 / English / Русский / Tiếng Việt

Choose **Try a sample** → **Import and edit**, trim one second, add a caption and export MP4. The local sample needs no GPU, model or API key. You can also import MP4, MOV or M4V up to 200 MiB.

<details>
<summary>First login and sample video</summary>

![First login and sample video](docs/assets/welcome-en.png)

</details>

| Goal | Requirements |
| --- | --- |
| Assets, editing, captions and export | Workspace only |
| Writing assistance | Compatible /text service |
| Video generation | Compatible tela or text-video-json endpoint. Bring your own model and check costs. |

## Feedback and contributions

Automatic catalog checks default to off. Back up data, external media and private settings. Review the diagnostics preview in Settings → About and remove media, conversations and secrets before reporting. See the [changelog](CHANGELOG.md) and [contributing guide](website/i18n/en/docusaurus-plugin-content-docs/current/dev/contributing.md).

## Origin and license

ShortStudio is an independent modification of ArcReel. This branch redesigns creation, asset management, review, editing and delivery around short videos. Upstream release images and episodic workflow guides target a different feature set.

Powered by ArcReel — https://github.com/ArcReel/ArcReel

Copyright © 2026 Pollo3470 and ArcReel contributors.

[GNU AGPL v3.0](LICENSE) · [NOTICE](NOTICE) · [LICENSES](LICENSES)
