# NoteVault

**Markdown notes that live in your browser.** Write on the left, see the rendered preview live on the right — with instant search and zero setup.

![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![License](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)
![Status](https://img.shields.io/badge/status-actively%20building-brightgreen?style=for-the-badge)

## Features

- 🗑️ Trash bin with restore — deleting a note moves it to the trash instead of wiping it; restore it from the Trash view, delete it forever from there, or empty the whole bin (with a confirm); trashed notes show how long ago they were deleted, most recent first
- 🕐 Relative timestamps in the note list — "Edited 3 hours ago" instead of a full date string (hover for the exact date); trashed notes show "Deleted … ago" the same way
- 📝 List preview — each note shows a one-line snippet of its body under the title (first line, markdown markers stripped — links and images show as their plain text — cut at 60 characters), so notes can be told apart without opening them
- 🌓 Dark/light theme toggle — switch the whole UI (editor, preview, code blocks) between dark and light; your choice is remembered, otherwise it follows your OS setting. Press **T** anywhere (except while typing) to flip the theme without the mouse
- ✍️ Split editor with **live markdown preview** (headings h1–h6, bold, italic (both `**`/`*` and `__`/`_` forms; `snake_case` stays literal), strikethrough, `==highlight==`, inline code, fenced code blocks with syntax highlighting, bullet lists (`-`, `*` or `+` markers) and numbered lists (a list starting at `3.` keeps its starting number), task-list checkboxes, links (bare `https://…` URLs, bare email addresses and angle-bracket autolinks `<https://…>` / `<name@example.com>` auto-link too; `[text](url "title")` shows the title as a hover tooltip; reference-style `[text][id]` links resolve through `[id]: url "title"` definitions anywhere in the note, which stay hidden in the preview), images (`![alt](url "title")` and `![alt][id]` likewise), blockquotes, horizontal rules, tables with column alignment, footnotes (`[^label]` references gather into a numbered list at the foot of the preview, with back-links))
- 🔢 Word & character count — live word, character and line count for the open note in the editor footer, plus a "~N min read" estimate (~200 wpm)
- ↕️ Sort options — order the list by recently updated, recently created, or title A–Z (pinned notes always stay on top); your choice is remembered
- 📌 Pin notes — pin important notes to the top of the list (📌 button in the toolbar, gold border in the list)
- 🔎 Instant full-text search across titles, bodies and tag names — a ✕ button by the search box (shown only while filtering) clears the search and the tag filter in one click; Esc in the search box clears it too
- ⌨️ Keyboard shortcut — press **N** anywhere (except while typing) to start a new note; Esc leaves the title box again. Press **/** anywhere to jump to the search box. Press **T** anywhere to switch the theme. Tab in the editor inserts two spaces instead of moving focus away, so code blocks and nested lists can be indented, and Shift+Tab outdents the touched lines by the same step. Ctrl/Cmd+B, Ctrl/Cmd+I, Ctrl/Cmd+`, Ctrl/Cmd+Shift+X and Ctrl/Cmd+Shift+H wrap the selection in **bold**, *italic*, `code`, ~~strikethrough~~ or ==highlight== markers (press again to unwrap; plain Ctrl/Cmd+X stays Cut and plain Ctrl/Cmd+H stays browser history), Ctrl/Cmd+Shift+Q toggles the selected lines as a blockquote, Ctrl/Cmd+Shift+8 toggles them as a bullet list, Ctrl/Cmd+Shift+7 toggles them as a numbered list (numbered in order, press again to strip), Ctrl/Cmd+Shift+9 toggles them as a task list (`- [ ]`, press again to strip), Ctrl/Cmd+Alt+1 to Ctrl/Cmd+Alt+6 set the touched lines as headings of that level (an existing marker is replaced, pressing the same level again strips it), and Ctrl/Cmd+K turns the selection into a markdown link (the address placeholder is left selected, ready to type over)
- 👋 Welcome note — a short getting-started note appears on the very first visit only; deleting every note leaves an empty vault instead of bringing it back
- 🪧 Empty-list message — when a search or tag filter matches nothing (or the vault or trash is empty), the list says so instead of going blank
- 🏷️ Tags on notes with one-click tag filtering — click a tag chip on a note in the list (or in the filter bar) to show only notes with that tag; click again to clear
- 📋 Copy note — one click copies the open note as markdown to the clipboard (with a fallback for browsers without clipboard access) and briefly confirms "✓ Copied"
- 📄 Duplicate note — one click copies the open note (same body and tags, titled "… (copy)", unpinned) and opens the copy, so a template or draft can be reused without copy-paste; trashed notes can't be duplicated
- 📤 Export the open note as a `.md` file, and import `.md` files as new notes (first `#` heading becomes the title)
- 📦 Export all notes — download the whole vault as one `.json` bundle (every note with its tags, pin and timestamps) for backup or moving browsers; Import merges such a bundle back in (tags, pins and trash state kept, clashing ids renumbered instead of overwriting), so the backup can actually be restored
- 💾 Auto-save to `localStorage` on every keystroke — the editor footer confirms it with "Saved just now" (then "Saved N mins ago")
- 🛡️ Safe rendering — HTML is escaped before formatting, no injection
- 📱 Responsive layout

## Run it

Open `index.html` in any browser, or:

```bash
python3 -m http.server 8000   # http://localhost:8000
```

## Roadmap

Export all notes as a single .json bundle → trash bin with restore → markdown tables in the preview. The roadmap is now complete — full plan: [ROADMAP.md](ROADMAP.md).

## License

MIT — see [LICENSE](LICENSE).
