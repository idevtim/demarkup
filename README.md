# DeMarkup

Copy a web page, article or single element as Markdown, or save it as a `.md` file. DeMarkup runs locally in Chrome.

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/demarkup/dmajejnedpjiecfnpmmemkgnkideecfg)** · [Download latest release](https://github.com/idevtim/demarkup/releases/latest)

<p align="center">
  <img src="images/screenshot.png" alt="DeMarkup 1.1.1 open over a sample article, showing Main Content, Full Page, Copy as Markdown, Download .md and Pick Element" width="820">
</p>

<details>
<summary>See the element picker, Markdown output and settings</summary>

![Pick Element preserves a selected heading as a Markdown heading](store/02-pick-element.png)

![A downloaded Markdown file preserves a JavaScript code block and nested list](store/03-code-and-lists.png)

![Copy for LLM includes the source URL, with an estimated token count in the popup](store/04-copy-for-llm.png)

![DeMarkup settings alongside a file with YAML front matter and reference links](store/05-settings.png)

</details>

## Features

- **Copy with a shortcut** — press `Ctrl+Shift+M` / `Cmd+Shift+M`
- **Smart content extraction** — pulls the main content, strips nav, ads, and clutter
- **Full page mode** — toggle to convert the entire page instead
- **Pick Element** — click a heading, link or other element to copy it as Markdown
- **Selection support** — right-click to convert just highlighted text
- **Download as .md** — save Markdown files named after the page
- **Word/character/token counts** — useful for LLM context budgeting
- **Copy for LLM** mode — adds page title and URL as context, strips images and noise
- **YAML front matter** — optional metadata header
- **Configurable** — bullet style, heading style, link style
- **Optional debug logging** — record diagnostic events on this device for bug reports
- **Privacy-first** — no API calls, no tracking, everything runs locally

## Install

### Chrome Web Store (recommended)

[Install DeMarkup](https://chromewebstore.google.com/detail/demarkup/dmajejnedpjiecfnpmmemkgnkideecfg) from the Chrome Web Store, then pin the extension to your toolbar.

### Load unpacked (development)

1. Clone this repo
2. Open `chrome://extensions/` in Chrome
3. Enable **Developer mode** (top right)
4. Click **Load unpacked** and select the `demarkup/` folder
5. Pin the extension to your toolbar

## Usage

- **Click the icon** to open the popup, then click "Copy as Markdown" or "Download .md"
- **Pick Element** highlights the element under your pointer. Click to copy it or press `Esc` to cancel.
- **Keyboard shortcut**: `Ctrl+Shift+M` (Windows/Linux) or `Cmd+Shift+M` (Mac)
- **Right-click** any page for "Copy page as Markdown" or select text and right-click for "Copy selection as Markdown"

## Settings

Click the gear icon in the popup or go to the extension's options page:

- **YAML front matter** — prepend title, URL, and date
- **LLM mode** — add context header for pasting into LLMs
- **Bullet style** — `-`, `*`, or `+`
- **Heading style** — ATX (`# Heading`) or Setext (underline)
- **Link style** — inline or reference

## Bug Reports

If something doesn't convert correctly on a particular page:

1. In **Settings → Debug Logs**, clear any existing logs. Versions before 1.1.1 may have saved page URLs.
2. Enable **Record debug logs on this device** and reproduce the issue.
3. Turn logging off, then click **Export Logs**.
4. Review the file before attaching it to a [bug report](https://github.com/idevtim/demarkup/issues/new?template=bug_report.md).

Logging is off by default. New records contain timestamps, action names, outcomes and counts. They omit page URLs, titles and Markdown.

## Project Structure

```
demarkup/
├── background/
│   └── service-worker.js    # Context menus, shortcuts, message routing
├── content/
│   └── content.js           # HTML extraction, cleanup, Turndown conversion
├── popup/
│   ├── popup.html           # Extension popup UI
│   ├── popup.js             # Copy/download actions, mode toggle
│   └── popup.css
├── options/
│   ├── options.html          # Settings page
│   ├── options.js            # Settings persistence
│   └── options.css
├── lib/
│   ├── turndown.js           # Vendored Turndown.js (do not edit)
│   ├── turndown-plugin-gfm.js # Vendored GFM plugin (do not edit)
│   └── logger.js             # Debug logging with export
├── icons/
│   ├── icon-16.png
│   ├── icon-24.png
│   ├── icon-32.png
│   ├── icon-48.png
│   └── icon-128.png
└── manifest.json
```

## Tech

- Manifest V3
- [Turndown.js](https://github.com/mixmark-io/turndown) for HTML-to-Markdown conversion
- [turndown-plugin-gfm](https://github.com/mixmark-io/turndown-plugin-gfm) for tables and strikethrough
- No build step — plain JS, HTML, CSS loaded directly by Chrome
- No external API calls — everything runs in-browser
- Permissions: `activeTab`, `clipboardWrite`, `storage`, `contextMenus`, `scripting`

## Privacy

DeMarkup collects nothing. No analytics, no telemetry, no network requests —
conversion happens entirely in your browser, and page content goes only to your
clipboard or a file you download.

See [PRIVACY.md](PRIVACY.md) for the full policy.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and guidelines.

## License

[MIT](LICENSE)

The bundled fonts (DM Sans, Instrument Serif) are redistributed under the SIL
Open Font License — see [fonts/LICENSE.md](fonts/LICENSE.md).
