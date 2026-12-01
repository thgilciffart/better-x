# better 𝕏

A chrome web extension aimed to making [𝕏](https://x.com) a more pleasant experience.

# Features

- Disabling ads, telemetry[^telemetry] and the 18+ warning
- Removing tracking identifiers in shared links and having a default base url instead (like vxtwitter)
- Directly downloading media
- Adjusting appearance (font, font size, feed width, etc)
- Quiet mode (a debloated theme)
- Disabling navigation tabs
- Hiding posts from countries you name
- Exporting posts as images via [xeet](https://github.com/rauchg/xeet)

# Requirements

- Chrome 120 or newer, or a Chromium-based browser with equivalent extension support

# Installation

## From a zip

1. Download `better-x-v*.zip` from the [versioned releases](https://github.com/thgilciffart/better-x/releases), or `better-x-latest.zip` from the [latest build](https://github.com/thgilciffart/better-x/releases/tag/latest) for the tip of `main`.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and pick the extracted folder.
3. Refresh any open 𝕏 tabs.

Every push to `main` rebuilds the `latest` zip, and every `v*` tag publishes a versioned zip, so a download never waits on a release.

## From source

The repository holds the source; `dist/` is the build output and is not committed.

```sh
npm ci
npm run build          # writes dist/
```

Then load `dist/` from `chrome://extensions` the same way. Run `npm test` for the browser suite — it loads `extension/` directly, so no build is needed to test.

# Credits

- Privacy rules draw on [uBlock Origin's filters](https://github.com/uBlockOrigin/uAssets/blob/master/filters/filters.txt) and its [𝕏 telemetry investigation](https://github.com/uBlockOrigin/uAssets/issues/33072).
- Media selection follows [Cobalt's 𝕏 extractor](https://github.com/imputnet/cobalt/blob/main/api/src/processing/services/twitter.js).
- Quiet Mode takes inspiration from [Cody Collier's video](https://x.com/codycollier/status/2119780776095121848).
- The extension bundles [xeet](https://github.com/rauchg/xeet) under the [Apache 2.0 licence](extension/vendor/xeet/LICENSE).
- Translation badges use the [Grok icon from Dashboard Icons](https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/grok.svg) and the [Google Translate logo from Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Google_Translate_logo.svg).

[^telemetry]: The block list covers endpoints for client events, error logs, attribution, and ad measurement. See the [full telemetry rules](extension/telemetry.json).
