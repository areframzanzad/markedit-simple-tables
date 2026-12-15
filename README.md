# MarkEdit Simple Tables

> **Made for older MarkEdit on older macOS.** Works with **MarkEdit 1.20.x** on **macOS 13 Ventura**, where the official interactive tables extension can't run.

Interactive Markdown tables for [MarkEdit](https://github.com/MarkEdit-app/MarkEdit).

| | This extension | Official [MarkEdit-interactive-tables](https://github.com/MarkEdit-app/MarkEdit-interactive-tables) |
| --- | --- | --- |
| MarkEdit version | **1.20.x** (built on the 1.20 extension API) | 1.35 or newer |
| macOS | **13 Ventura** | 15 or newer (latest MarkEdit needs 26) |

MarkEdit 1.20.3 is the last MarkEdit release for macOS 13. This is a small, independent extension that uses only the extension API in that version.

## Features

- Tables are shown as real tables while the cursor is outside them.
- **Sort:** click ⇅ next to a header to sort by that column, and click again to reverse. Numbers sort as numbers, and Persian/Arabic digits are supported.
- **Edit:** click a cell to edit it. Enter or clicking away saves, Tab and Shift+Tab move between cells, and Esc cancels. Changes are written back to the Markdown.
- **Source:** the "Source" button, or moving the cursor into the table with the keyboard, shows the Markdown again.
- **Toggle:** Extensions › Simple Tables › Toggle Interactive Tables turns it on or off.
- Column alignment (`:---`, `:---:`, `---:`), escaped pipes (`\|`), right-to-left text, and light and dark mode are supported. Tables inside code fences are left alone.

Not supported yet:

- adding or deleting rows and columns;
- drag and drop;
- rich formatting inside cells, which are shown as plain text.

Sorting rewrites the row order in the file, and ⌘Z undoes it.

## Install

1. Download `markedit-simple-tables.js` from the [latest release](../../releases/latest).
2. Put it in `~/Library/Containers/app.cyan.markedit/Data/Documents/scripts/`.
3. Quit MarkEdit (⌘Q) and open it again.

From a clone of this repository, `npm run install-script` copies the file there for you.

To uninstall, delete the file from that folder and restart MarkEdit.

## Development

There's no build step: the script is plain CommonJS that loads the CodeMirror modules MarkEdit already ships.

```sh
npm install
npm test
```

The tests run the extension in a simulated browser (jsdom) against `test/sample.md`.

## License

MIT
