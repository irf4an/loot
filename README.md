<h1 align="center">Loot.</h1>

<p align="center"><strong>Save across the web. Find it all with one search.</strong></p>

<p align="center">
  Keep posts, videos, quotes, and screenshots in one searchable browser library.<br>
  Your collection lives on your device. Start without an account.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.35.0-174C39" alt="Version 0.35.0" />
  <img src="https://img.shields.io/badge/browser-Chrome%20%26%20Edge-4285F4" alt="Chrome and Edge" />
  <img src="https://img.shields.io/badge/storage-local%20first-15805D" alt="Local storage by default" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-orange" alt="PolyForm Noncommercial 1.0.0" /></a>
  <img src="https://img.shields.io/badge/interface-Indonesian-555555" alt="Indonesian interface" />
</p>

<p align="center">
  <a href="#showcase">Showcase</a> ·
  <a href="#highlights">Highlights</a> ·
  <a href="#interface">Interface</a> ·
  <a href="#features">Features</a> ·
  <a href="#how-to-install">How to Install</a> ·
  <a href="#privacy-and-sync">Privacy and Sync</a> ·
  <a href="#development">Development</a>
</p>

---

## Showcase

![Loot gallery showing saved posts, videos, and web pages alongside collections and filters](docs/images/gallery.png)

*Demo collection from Loot Showcase. The interface is in Indonesian. The sign-out control shown in the demo is absent from the local edition.*

## Highlights

- **Save where you browse.** Use a site's own bookmark button, highlight a quote, or press `Alt+Shift+S` to save the current page.
- **Find a post by the picture.** Search for a word printed on a poster or an object in a photo, even when the caption leaves it out.
- **Pick up where you stopped.** Save a video timestamp or keep an article's text for offline reading.
- **Rediscover old saves.** Browse a monthly recap, revisit neglected cards, or let **Acak** pick one at random.

---

## Interface

### Extension popup

Open Loot to search your recent saves. Use **Simpan** to capture something new, **Sync** to check a site's saved list, or **Buka koleksi** to open the full library.

<p align="center">
  <img src="docs/images/popup.png" width="340" alt="Loot popup with search, recent saves, and quick actions" />
</p>

### Search inside images

Remember the festival name but not who posted it? Search for `PENDAR`. Loot can read the lettering on the poster. With optional object recognition enabled, searching for `kucing` (cat) can also find a photo whose caption only mentions an afternoon nap.

<p align="center">
  <img src="docs/images/poster.png" width="310" alt="PENDAR matched in text extracted from a concert poster" />
  &nbsp;&nbsp;
  <img src="docs/images/cat.png" width="310" alt="Cat photo found by the predicted label kucing" />
</p>

<details>
<summary>Find a save when you remember the idea but not the wording</summary>

With local semantic search enabled, try `naik gunung` (go hiking). In this collection, the search brings up **Mendaki puncak Bromo** even though the caption uses different words.

![Semantic search for naik gunung returning a saved Mount Bromo post](docs/images/search.png)

</details>

---

## Features

### Supported sources

| Source | What to save |
| --- | --- |
| Facebook | Saved posts and Reels |
| Threads | Saved posts, photos, and videos |
| Instagram | Saved posts and Reels |
| TikTok | Favorites |
| YouTube | Watch Later videos |
| X / Twitter | Bookmarks |
| Web | Pages, selected text, images, screenshots, and browser bookmarks |

Enable each source separately in **Buka koleksi → Pengaturan**. Social capture depends on the site's interface, your signed-in session, and the content visible to your browser.

### Capture and organize

- [x] Save selected tabs together, capture a screen region, or paste a screenshot.
- [x] Switch between **Daftar** (list) and **Galeri** (gallery).
- [x] Drag cards into collections, edit titles, add notes, pin favorites, and manage tags.
- [x] Check for broken links on demand and review potential duplicates.

### Search and revisit

- [x] Combine keywords and filters. Try `source:youtube type:video -is:opened` for videos you haven't opened.
- [x] Search text in screenshots, compare similar images, and find related saves locally.
- [x] Attach subtitles, search timed excerpts, and jump to a YouTube timestamp.
- [x] Extract key points from selected cards and follow each point back to its source.

Some intelligence features are experimental. Browser translation and speech recognition depend on device support and may require language packs.

[Capture guide](docs/CAPTURE.md) · [Collections](docs/COLLECTIONS.md) · [Intelligence](docs/INTELLIGENCE.md) · [Feature checklist and pending QA](docs/FEATURES.md)

---

## How to Install

### Requirements

A desktop version of Chrome or Edge. The repository includes the runtime assets, so installing from source requires no build or npm dependencies.

### Installation Steps

1. Clone the repository into a folder you plan to keep.

   ```sh
   git clone https://github.com/irf4an/loot.git
   ```

2. Open `chrome://extensions` or `edge://extensions`.
3. Enable **Developer mode** and click **Load unpacked**.
4. Select the **loot** folder containing [manifest.json](manifest.json).
5. Pin Loot to your toolbar.

### Quick Start

1. Open an article, select a sentence, right-click, and choose **Simpan kutipan ke Loot**.
2. Open Loot and search for a word from the sentence.
3. Click **Buka koleksi** to organize the saved quote or open its source.

To capture social posts, enable a source in **Pengaturan**, grant site access, and reload that site's open tabs. If the suggested shortcut is unavailable, assign **Simpan halaman aktif ke Loot** in `chrome://extensions/shortcuts`.

---

## Privacy and Sync

| Goal | What to do |
| --- | --- |
| Keep everything on this browser | Use the default installation. No Loot account is required. |
| Collect posts saved on your phone | Sign in to the same social account on desktop. Use **Sync → Cek** once to establish a starting point, then check again after saving on mobile. Some checks open a temporary tab. |
| Share a library between computers | Follow the [self-hosting guide](docs/SELF-HOSTING.md) to build a separate edition with your own Cloudflare Worker, D1 database, and Google OAuth client. |

**Sync → Cek** reads saved lists from social sites. It does not back up your library. Self-hosted sync is optional. The server operator can read synced content because the data is not end-to-end encrypted.

Browser bookmark access is optional. The inline Web button needs access to HTTP and HTTPS sites. You can leave it off and use the context menu. Running a link check contacts the destination sites.

### Backups and updates

Use **Kelola → Ekspor** to export a private JSON backup before moving folders, switching editions, or uninstalling. Restore it through **Kelola → Impor**. The backup can contain notes, screenshots, and extracted text.

To update a clean clone, run `git pull --ff-only` in the same folder and click **Reload** in the extensions manager. Moving the folder can change the extension ID. Local and self-hosted installations use separate storage.

Upgrading from 0.33.0 disconnects the former hosted service. Existing server copies remain there.

---

## Development

Use Node.js 25 and npm from the repository root.

```sh
npm ci
npm run check
npm run qa:source
```

The last command runs a smoke test in a temporary Edge profile on Windows. See [testing and packaging](docs/TESTING.md) for release checks.

<details>
<summary>Explore the source tree</summary>

| Folder | Contents |
| --- | --- |
| [src/ui](src/ui/) | Popup, library, recap and shared styles |
| [src/background](src/background/) | Scheduling, bookmarks, capture and phone sync |
| [src/content](src/content/) | Scripts and menus injected into web pages |
| [src/platforms](src/platforms/) | Facebook, Threads, Instagram, TikTok, YouTube and X integrations |
| [src/core](src/core/) | Card data, media storage, backups and site registrations |
| [src/intelligence](src/intelligence/) | Search, summaries, OCR and image recognition |
| [assets](assets/) | Local models, language packs and runtime dependencies |
| [cloud](cloud/) | Optional self-hosted sync |
| [scripts](scripts/) and [tests](tests/) | Build tools, benchmarks and extension tests |
| [docs](docs/) | Architecture, setup and testing guides |

HTML pages and worker entry points live next to the manifest. Load the repository root in Chrome.

</details>

[Architecture](docs/ARCHITECTURE.md) · [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md)

## License

Loot's original code is available under the [PolyForm Noncommercial License 1.0.0](LICENSE). You may use, modify, and share it for permitted noncommercial purposes under the license terms. Commercial use requires separate permission. Bundled models, language data, and runtimes have their own [licenses and attribution](MODEL-LICENSE.md).
