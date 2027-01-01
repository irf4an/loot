// Registered only after an explicit user action. Shared by settings, popup and build.
const lootSites = {
  "Web": {
    "id": "loot-web",
    "matches": [
      "http://*/*",
      "https://*/*"
    ],
    "js": [
      "src/content/quick-clip.js"
    ],
    "runAt": "document_idle"
  },
  "Facebook": {
    "id": "loot-facebook",
    "matches": [
      "https://facebook.com/*",
      "https://www.facebook.com/*",
      "https://web.facebook.com/*",
      "https://m.facebook.com/*"
    ],
    "js": [
      "src/core/scan.js",
      "src/content/video.js",
      "src/content/identity.js",
      "src/platforms/facebook/facebook.js",
      "src/platforms/threads/threads.js",
      "src/content/menu.js",
      "src/content/saved.js"
    ],
    "css": [
      "src/content/menu.css"
    ],
    "runAt": "document_start"
  },
  "Threads": {
    "id": "loot-threads",
    "matches": [
      "https://threads.com/*",
      "https://www.threads.com/*",
      "https://threads.net/*",
      "https://www.threads.net/*"
    ],
    "js": [
      "src/core/scan.js",
      "src/content/video.js",
      "src/content/identity.js",
      "src/platforms/facebook/facebook.js",
      "src/platforms/threads/threads.js",
      "src/content/menu.js",
      "src/content/saved.js"
    ],
    "css": [
      "src/content/menu.css"
    ],
    "runAt": "document_start"
  },
  "Instagram": {
    "id": "loot-instagram",
    "matches": [
      "https://instagram.com/*",
      "https://www.instagram.com/*",
      "https://m.instagram.com/*"
    ],
    "js": [
      "src/platforms/instagram/instagram.js",
      "src/core/scan.js",
      "src/content/video.js",
      "src/content/native-capture.js"
    ],
    "runAt": "document_start"
  },
  "X": {
    "id": "loot-x",
    "matches": [
      "https://x.com/*",
      "https://www.x.com/*",
      "https://mobile.x.com/*",
      "https://m.x.com/*",
      "https://twitter.com/*",
      "https://www.twitter.com/*",
      "https://mobile.twitter.com/*",
      "https://m.twitter.com/*"
    ],
    "js": [
      "src/platforms/x/x-post.js",
      "src/core/scan.js",
      "src/content/video.js",
      "src/content/native-capture.js"
    ],
    "runAt": "document_start"
  },
  "YouTube": {
    "id": "loot-youtube",
    "matches": [
      "https://youtube.com/*",
      "https://www.youtube.com/*",
      "https://m.youtube.com/*"
    ],
    "js": [
      "src/platforms/youtube/youtube.js",
      "src/core/scan.js",
      "src/content/video.js",
      "src/content/native-capture.js"
    ],
    "runAt": "document_start"
  },
  "TikTok": {
    "id": "loot-tiktok",
    "matches": [
      "https://tiktok.com/*",
      "https://www.tiktok.com/*",
      "https://m.tiktok.com/*"
    ],
    "js": [
      "src/platforms/tiktok/tiktok.js",
      "src/core/scan.js",
      "src/content/video.js",
      "src/content/native-capture.js"
    ],
    "runAt": "document_start"
  }
}
if (typeof module!=='undefined') module.exports = lootSites
