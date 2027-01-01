# Loot feature checklist

[Back to Loot](../README.md) · [Roadmap](../ROADMAP.md)

This development log preserves milestones and outstanding validation tasks across versions. See the README for current installation and permissions.

## Intelligence · Beta

- [x] AI-01 · Find related saves using distinctive words, topics and available OCR text.
- [x] AI-02 · Compare a reference image or card thumbnail with local photos and video posters using bundled MobileNet features.
- [x] AI-03 · Group similar saves on demand and turn selected results into a personal collection.
- [x] AI-04 · Apply Indonesian search phrases such as `video dari YouTube yang belum dibuka` in the popup and library.
- [x] AI-05 · Detect and translate card text with browser-provided local language models where available.
- [x] ASR-01 · Review and attach timed speech recognition results from a user-selected media file. Experimental. Requires local audio track recognition and a supported language pack.

See the [P8 guide](INTELLIGENCE.md) and [local transcription requirements](local-transcription.md). Browser language packs may require an initial download. No cloud fallback is used.

## Collection management · Beta

- [x] LIB-06 · Create, rename and remove personal collections. Assign cards individually or in bulk. Backups include empty collections and memberships on active cards.
- [x] LIB-07 · Drag a card into a collection. Hold Ctrl or Command to keep it in the current collection as well.
- [x] LIB-08 · Combine search operators with keywords in the popup and library. Try `source:youtube type:video -is:opened`.
- [x] LIB-09 · Check selected or filtered links on demand. This sends HEAD requests to destination sites without cookies. Only HTTP 404 and 410 are flagged as dead. Nothing is deleted automatically.
- [x] LIB-10 · Review the last open time and open count per card, or clear this local history.
- [x] LIB-11 · Sort by personal open count, most recent open or save date.
- [x] LIB-12 · Override card titles locally, search original and custom titles, and restore originals.

See the [collection guide](COLLECTIONS.md) for examples and privacy details. Open counts, last open times and link checks stay out of JSON backups.

## Quick capture · Beta

- [x] **CAP-02** · Press Alt + Shift + S (suggested shortcut) or use **Simpan → Simpan halaman ini**. The menu shows the actual binding or a shortcut setup action. **Activate the extension** opens the popup.
- [x] **CAP-03** · Select text and choose **Simpan kutipan ke Loot** to keep a quote with its source.
- [x] **CAP-04** · Hover over a supported image and click **+ Loot**.
- [x] **CAP-05** · Choose **Simpan → Pilih area layar** and drag to save a crop. Press Escape to cancel.
- [x] **CAP-06** · Choose **Simpan posisi video** to set or update one playback position on YouTube or a supported HTML5 video page. Open the card normally to resume.
- [x] **CAP-07** · Pick unsaved web tabs in the current window and save them together.
- [x] **CAP-08** · Look for a check mark on the Loot icon or **Simpan** button when the current page is in your collection.
- [ ] Validate capture, keyboard shortcuts, video playback and restricted pages on Chrome and Edge.

See the [quick capture guide in Indonesian](CAPTURE.md) for examples and limitations.

## Unreleased mobile save sync

- [x] Show the Instagram account name from a photo or video credit when available. YouTube cards display just the video title and remain searchable by channel. Both changes apply to existing saves in the popup, list and gallery.
- [x] Sign in to the account you use on your phone. Open **Loot → Sync** and click **Cek** next to the platform. Loot checks Instagram Saved (All posts), TikTok Favorites, YouTube Watch later or X Bookmarks. If you take over a temporary tab, Loot leaves it open.
- [x] TikTok checks use the signed-in account automatically. From the Videos section of your own profile, **Cek** selects Favorites in place. Loot reads new Favorites already visible on your profile. When TikTok needs a fresh page, **Cek** opens one active tab so the profile and Favorites can load. After a successful check, Loot returns to your previous tab and closes the temporary one. Interacting with it or switching tabs keeps it open. Scheduled checks only read open lists. If Loot can't identify your account, open your own profile and click **Cek** again.
- [x] Check once to establish a starting point. A recent desktop save can also provide this starting point on Instagram, TikTok or X. After saving in the mobile app, click **Cek** again to collect new entries.
- [x] Optionally select **Sync → Jadwal otomatis** for startup or checks every 15, 30 or 60 minutes. Each of the four schedules starts off. Scheduled checks only read items already displayed in an open list. They never open, reload, scroll or switch tabs.
- [x] Read up to 50 entries per list or 500 loaded Watch Later videos. A partially loaded playlist can miss additions at the end. Use the import tools for older saves. An Instagram preview may be requested from the platform's image CDN without cookies or a referrer.
- [ ] Verify the four lists end to end with real mobile and desktop accounts. Site layouts and refresh behavior vary.

## Unreleased desktop capture

- [x] Cache small local thumbnails for YouTube, X and TikTok. Missing YouTube covers are retried when a card becomes visible in the popup or collection. Open an older X or TikTok video card to pick up its poster. If the browser cannot read the displayed image, Loot can request a cover from the platform's image CDN without cookies or a referrer. The CDN receives the image or video identifier. Loot keeps the original link even if that request fails.

- [x] Use **Save** on an Instagram post or Reel, **Bookmark** on X, **Watch later** on YouTube, or **Add to Favorites** on TikTok in this browser. Loot copies the post when it can identify the target and see the site's confirmation.
- [x] Select TikTok, Instagram, YouTube or X in the popup or collection before your first save. On a TikTok, YouTube or X tab, **Loot → Sync** shows pending or failed capture attempts. TikTok captures new Favorites from the For You feed and individual posts when a matching ID is available.
- [x] Reuse existing cards and keep personal edits. Removing a save on the site leaves the Loot copy intact. A fresh save can restore a trashed card.
- [x] Save a local TikTok thumbnail from the video frame or its cover. When the For You feed has no permalink, Loot checks the clicked control and its player. It can recognize a fresh “Added to Favorites” message even when the button only shows an icon and a count. For up to 4.5 seconds from the initial press, Loot can also match the video ID from the browser's timing entry for TikTok's own Favorite action. Loot never stores the request URL or repeats the action.
- [x] Save a TikTok video directly from its permalink with comments open. Loot keeps the link, checks the matching player and Favorite button for a caption and cover, and tries another available cover if the first fails. To repair a saved video, open the Loot popup on its video tab or open the card from Loot.
- [x] Open an incomplete Instagram, X or TikTok video card from the popup or collection to fill missing details from the original post. Loot checks that the post still matches the saved ID and keeps your notes.
- [ ] Validate these experimental flows on live accounts. Indonesian and English controls are supported. Site variants, missing permalinks or blocked previews can limit capture.

## Available in 0.32.0

### Capture and sync

- [x] Save posts, videos, and Reels with Facebook’s built-in Save button.
- [x] Capture Threads posts from the bookmark icon or the Save menu (experimental).
- [x] Pick up photos that load just after a Threads save. Opening an older Threads card from Loot also retries a missing photo in the tab you open.
- [x] Save directly to Loot when a post has no native Save or Unsave option.
- [x] Import recent saves from the Facebook and Threads mobile apps using the same account in your browser.
- [x] Read Indonesian and English text on up to five accessible photos per Facebook or Threads post, including synced saves. Video covers are skipped.
- [x] Right-click an image on a web page and choose **Simpan gambar ke Loot**. Find the compressed copy under **Web → Filter → Gambar**. Use **Lihat gambar** to view it locally or click the card to open the source.
- [x] Select a passage and right-click **Simpan kutipan ke Loot**. Different passages on the same page get separate cards. Use **Filter → Kutipan**, **Baca lengkap** and **⋯ → Salin kutipan**. Opening a card asks the browser to locate the passage on the original page.
- [x] Open **Koleksi** and press **Ctrl+V** after taking a screenshot with **Win+Shift+S**, or drag one or more image files from File Explorer onto the page. Find the copies under **Lokal**. PNG, JPEG, WebP and AVIF are supported up to 12 MiB and 40 megapixels per file. Identical compressed copies are saved once. Use the web image menu when you want to keep the source URL.
- [x] Optionally check for new saves at startup or at a chosen interval. Schedules start disabled. Automatic checks never open tabs.
- [x] Choose a schedule for each platform in Sync (15, 30 or 60 minutes, startup only, or off). Manual checks remain available if a platform requires a full page.
- [x] Merge duplicate saves and prefer the full Facebook post when Loot can match it to a Reel or photo.
- [x] Group matching Facebook and Threads posts into one card with both original links. Loot compares long captions, standalone links and identical local photo previews on your device. Split a pair from the card menu at any time.
- [x] Save a whole page or a link from the context menu independently of its images and quotes.
- [x] After enabling bookmarks, bookmark a page with the browser star or **Ctrl+D**. Loot automatically saves new HTTP and HTTPS bookmarks in this profile and follows title and URL edits. Deleting a bookmark keeps its Loot copy. Removing a card from Loot leaves the browser bookmark alone.
- [x] See the site icon, a searchable description and a local cover when available. Loot reads previews from the matching active page. If access is restricted or no matching tab is open, the bookmark still saves.
- [x] Bring in existing bookmarks with **Koleksi → Pengaturan → Sumber data → Impor bookmark lama**. Importing again skips duplicates and respects deleted cards. Loot never opens archived pages to build previews.
- [x] Bring in older or mobile saves through **Koleksi → Pengaturan → Sumber data → Impor dari media sosial**. Choose a platform for a three-step guide. Import Instagram or TikTok JSON, YouTube playlist CSVs from Google Takeout, or an X bookmark file. Instagram, TikTok and X also accept pasted links.
- [ ] API-based YouTube and X account integrations are not configured in the public beta. Use file imports or browser saves instead.

**Extension permissions**

Enable access only for features you use. Automatic bookmark capture starts after you grant bookmark access.

Loot reads the clicked image in the active tab and may retry the same image anonymously. If the site blocks direct access, Loot can briefly capture the visible tab in memory and crop a fully visible image. Only the crop is stored or analyzed. If the image cannot be identified safely, open it at full size and try again. Site overlays, protected pages and some embedded frames can prevent capture.

### Browse and rediscover

- [x] Summarize long cards on demand from the card menu in **Koleksi**. Loot filters noisy OCR for summaries and includes private notes only if you opt in each time. It uses Chrome’s on-device Summarizer when available or a bundled local model with a lexical fallback. Copy the points or save them as a note draft.
- [x] Save a local copy of a social post via **⋯ → Simpan offline**, or use **Pilih** for multiple cards. Search for `is:offline` and choose **Baca offline**. Copies include available text, OCR and up to five photos or a video preview. Captions may be truncated. Videos are not downloaded.
- [x] Manage post copies under **Pengaturan → Postingan offline**. The default 50 MiB budget includes Trash. Opt in to automatically archive larger photos from new Facebook and Threads captures when available. Active copies are included in JSON backups.
- [x] Summarize attached transcripts and saved offline articles locally. Long attachments are sampled across the text. Use **Ringkas artikel** directly in the reader.
- [x] Group highlights by shared topics, spot repeated tool names, and copy excerpts with source links. Unrelated saves stay separate.
- [x] Open large collections faster using URL fast paths, bitmask topic detection, lazy search indexing and shared Smart Collection hints.
- [x] Reduce local AI search memory using an ASCII byte-slice vocabulary table, packed Int8 document vectors, filtered score maps and automatic idle/hidden worker release.
- [x] Update only changed cards, search index entries, duplicate pairs, Smart Collections and semantic vectors after edits, sync updates or Trash changes.
- [x] Group rapid keystrokes on larger collections. The popup counts all matching results and loads 30 at a time as you scroll or tab through them.
- [x] Keep unchanged cards and their previews in place when another item is edited or synced.
- [x] Scroll large collections in both compact and gallery layouts. Above 80 results, only nearby rows are mounted. Use Loot search to find any saved item. Select all still covers all filtered results.
- [x] Browse the 10 latest saves in a compact popup and press `/` to search the entire collection.
- [x] Check Facebook and Threads from one Sync menu and see when either source needs attention.
- [x] Switch between Compact and Gallery views and remember the last view used.
- [x] Show captions, authors, groups, tags, and photo or video previews when available.
- [x] Retry missing previews during manual sync and report how many were recovered.
- [x] Open the original post in one click.
- [x] Search captions, authors, groups, tags, and notes with matching words highlighted.
- [x] Find words and related ideas in image text. Both views show a short **Teks gambar** excerpt when it matches.
- [x] Show the matching photo when a search hits another image in a post. Click the photo count in **Koleksi** to browse the album. Clicking the post still opens its source.
- [x] Use text from images to suggest topics and Smart Collections. Manual topic choices take priority.
- [x] Search for a likely object in a photo using a bundled offline model. Results marked **Perkiraan objek** are estimates based on the center of the image. Labels are in English with selected Indonesian translations.
- [x] Use Memory Search with English and Indonesian synonyms and relative dates.
- [x] Search by meaning with an offline model. **AI lokal** and **Koleksi → Pengaturan → Pencarian semantik** share one preference across the popup and collection. Loot remembers your choice in this browser profile. Keyword search stays available.
- [x] Assign topics automatically and edit them when needed.
- [x] Browse Smart Collections built locally from two or more saves that share topics, tags, or interests such as ramen in Jakarta.
- [x] Toggle **Sumber** and **Filter** independently on desktop. Close both sidebars to use the full collection width in List or Gallery. Active filters stay next to the result count and Loot remembers each panel's state in this browser profile.
- [x] On smaller screens, open **Filter** for additional controls. Below 820 px, sources stay in a row and Smart Collections move into the filter panel.
- [x] Pick 7 or 30 days in **Filter** to see recent interests within your results. Open a topic to see matching saves. **Rekap** opens your monthly or yearly review.
- [x] Keep selections across filters. Loot shows how many selected saves are hidden and blocks removal or restoration until all selected saves are visible.
- [x] Use arrow keys in views, source filters, menus and recap charts. In selection mode, press Ctrl+A to select all filtered results and Ctrl+Enter to extract highlights. Reduced motion follows the system setting.
- [x] Review changes in saved topics compared with the previous month or year. Revisit links without a recorded open in this profile.
- [x] Filter by source, topic, content type, date, and favorites.
- [x] Rediscover a daily Forgotten Gem or filter for links saved at least 30 days ago and unopened in Loot for 30 days. The last open time stays in this browser profile and is excluded from backups.
- [x] Use **Acak** to pick a random save from the current search and filters.

### Manage your collection

- [x] Pin posts, mark favorites, and add private notes.
- [x] Select multiple items and recover deleted saves from Trash for 30 days.
- [x] Keep saves local to each browser profile by default. Settings show extension storage and IndexedDB image payloads separately.
- [x] Automatically move old previews, albums, video thumbnails and screenshot copies to IndexedDB. Identical images share storage. Photos in Trash stay available until the last copy expires or is permanently deleted.
- [x] Load collection previews as cards approach the viewport.
- [x] Export a self-contained JSON backup with images and restore older backups. Import accepts files up to 128 MiB. Keep a backup before switching profiles or uninstalling Loot.
- [x] Use **Koleksi → Pengaturan → Koleksi lama → Pindai sekarang** to analyze missing text or labels on locally stored images. Stop at any time and run it again to finish pending work. Old low-resolution previews may miss small print.
- [x] Choose **Baca teks dalam gambar** (on by default) and **Kenali objek dengan AI** (off by default) independently under **Koleksi → Pengaturan**. Existing OCR preferences and search results are preserved. Enable object recognition to analyze new images or scan older ones for missing labels.
- [x] Optionally pause manual scans of older images on battery power. Connect a charger to resume. If power status is unavailable, turn off **Mode hemat baterai** to continue. New saves and sync remain unaffected.
- [x] Optionally pause manual scans of older images while the device is active or locked. Scans resume after 60 seconds of inactivity on an unlocked device. New saves and sync keep their priority. The optional Chrome idle permission is requested only when enabled.
- [x] Prioritize new saves over the manual scan and pause for 750 ms between queued images. OCR scales its input and adjusts light text on dark backgrounds locally.
- [x] Keep a compressed, viewable copy of imported screenshots. JSON backups contain these images, social previews, recognized text and labels. Keep backups private.
- [x] Choose a light, dark, or system theme.

## Local QA

- [x] Run a repeatable [usability and performance audit](UX-AUDIT.md) with `npm run benchmark:ux` on Windows using 1,000 synthetic saves in an isolated Edge profile.

- [x] Add synthetic regression tests for shared collection filters, clipboard and file imports, transcript storage, summaries, Wrapped, and version 1 backups.
- [x] Add an isolated Edge check for the extracted extension. Run `npm run package -- --qa` and then `npm run qa:zip` on Windows. The QA build stays in `dist/qa/` so the previous release archive is preserved.

## In progress

- [ ] Validate the [Wave 2 features](INTEGRATION-WAVE-2.md) on real devices.
  - [ ] **Rekap** opens Internet Wrapped with monthly and annual trends, sources, topics and creators. Select a chart entry to see the related saves.
  - [ ] Verify group quality in **Pilih → Ambil poin** with real saves, attached transcripts, and offline articles. Private notes are excluded.
  - [ ] Attach UTF-8 WebVTT or SRT subtitles from a video card's menu. Search timed excerpts in the collection and jump to a matching YouTube timestamp. Both the file and the processed transcript must fit within 2 MiB.
- [ ] Verify the [Wave 2 integration](INTEGRATION-WAVE-2.md) for YouTube, Instagram, X and TikTok links from the context menu and browser bookmarks. Check source filters in the popup and collection, available author names and YouTube links that open at the saved timestamp.
- [ ] Verify **Tautan di kartu** for copying or saving links from captions, quotes and photo OCR, including alternate URLs for an existing save.
- [ ] Validate offline articles (OFF-01 and OFF-02). Select **Simpan artikel offline** on a web page. The popup shows the size of each saved copy. Choose **Koleksi → Filter → Salinan offline**, then **Baca offline** to read local text, including headings, lists, quotes and code. Each copy is limited to 1 MiB.
- [ ] Validate offline social posts (OFF-03) after restart, at the storage limit and after a backup restore.
- [ ] Verify that both Threads Save controls capture the right post and skip canceled or failed saves.
- [ ] Test the order of Threads saves from desktop and mobile, including repeated syncs and expired sessions.
- [ ] Check photo and video preview recovery on real Facebook and Threads accounts.
- [ ] Evaluate cross-platform matches on real reposts, especially cropped photos and rewritten captions.
- [ ] Test the bookmark star, Ctrl+D, right-click capture, repeated imports and restricted site access in a Chrome test profile.
- [ ] Evaluate keyword and semantic search on everyday Indonesian and English collections.
- [ ] Check OCR quality on real synced photos, including small text and compressed thumbnails.
- [ ] Check album completeness and object labels on real Facebook and Threads posts.

## Planned for evaluation

- [ ] Share directly to Loot from Android apps.
- [ ] Verify local speech recognition support, language packs and memory usage on real devices.
- [ ] Check first-run behavior, stale tabs and missing list entries on real Instagram, TikTok, YouTube and X accounts.
