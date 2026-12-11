# NoteVault — Build Roadmap

Each item lands as one complete, tested change.

- [x] Core app: notes CRUD, live markdown preview, search, localStorage
- [x] Tags for notes with tag filtering
- [x] Export a note as a .md file (and import .md files)
- [x] Pin important notes to the top
- [x] Word/character count in the editor footer
- [x] Code blocks with syntax coloring in preview
- [x] Sort options (updated / created / A–Z)
- [x] Dark/light theme toggle
- [x] Export all notes as a single .zip-free bundle (.json) — one file with every note (ids, titles, bodies, tags, pins, timestamps) for backup or moving browsers
- [x] Trash bin with restore (soft delete)
- [x] Polish: blockquotes (`> ...`) and horizontal rules (`---`) in the markdown preview — quoted lines gather into one styled blockquote, a `---` line becomes an `<hr>`
- [x] Polish: copy the open note as markdown to the clipboard — one click, with a brief "Copied" confirmation and a fallback for browsers without clipboard access
- [x] Polish: ordered lists (`1. ...`) in the markdown preview — numbered lines gather into an `<ol>`, mixing freely with bullet lists, quotes and code blocks
- [x] Polish: reading-time estimate in the editor footer — "~N min read" at ~200 wpm, shown next to the word count
- [x] Polish: images (`![alt](url)`) in the markdown preview — http(s) images render as `<img>` (constrained to the preview width), other schemes stay literal text
- [x] Polish: task lists (`- [ ]` / `- [x]`) in the markdown preview — they render as real read-only checkboxes, mixing freely with plain bullet items
- [x] Polish: click a tag chip on a note in the list to filter by that tag — the same one-click filter as the tag bar, clicking the active tag again clears it
- [x] Polish: duplicate the open note — one click copies its body and tags into a new note titled "… (copy)" and opens it, so a template or draft can be reused without copy-paste
- [x] Polish: strikethrough (`~~text~~`) in the markdown preview — renders as `<del>`, mixing freely with bold, italic and inline code
- [x] Polish: empty note list shows a message — "No notes match — clear the search or tag filter" when a search or tag filter matches nothing, "Trash is empty" in an empty bin, "No notes yet — click + New note" in an empty vault — instead of a blank sidebar
- [x] Polish: relative timestamps in the note list — "Edited 3 hours ago" / "Deleted 2 days ago" at a glance instead of a full date string, with the exact date on hover; anything older than a few weeks falls back to the plain date
- [x] Polish: tables (`| col |`) in the markdown preview — a header row plus a `| --- |` separator renders as a real `<table>`, with `:---:` / `---:` alignment, and inline formatting works inside cells
- [x] Polish: one-line body preview in the note list — each note shows the first non-empty line of its body under the title (markdown markers stripped, cut to 60 characters with an ellipsis), so notes can be told apart without opening them
- [x] Polish: autosave indicator in the editor footer — every keystroke saves, and the footer now confirms it with "Saved just now" (then "Saved N mins ago"), so there is no doubt the note persisted; nothing shows until the first edit of the visit
- [x] Polish: clear-search button — a ✕ button appears by the search box only while a search or tag filter is active, clearing both in one click; the empty-list message tells users to clear the filter, but the search box had no button for it (only the tag bar's ✕ clear covered tags)
- [x] Polish: keyboard shortcut — press N anywhere (except while typing) to start a new note, so writing never needs the mouse; Esc in the search box clears the search and tag filter, and Esc in the title box leaves it again
- [x] Polish: search also matches tag names — typing a tag name in the search box now finds its notes, like the one-click tag filter; previously only titles and bodies were searched
- [x] Polish: T toggles the theme — press T anywhere (except while typing) to flip between dark and light, the same anywhere-but-typing rule as the N shortcut, so switching themes never needs the mouse; the theme button's tooltip names the shortcut
- [x] Polish: Tab in the editor inserts two spaces instead of moving focus away — code blocks and nested lists need indentation, and the Tab key used to jump out of the textarea mid-thought; Shift+Tab is left alone, the caret lands after the spaces, and the edit autosaves like any other keystroke
- [x] Polish: the welcome note seeds on the very first visit only — deleting every note and coming back used to resurrect it, since an empty vault re-seeded on every load; a seeded flag records the first visit, so an empty vault after that stays empty
- [x] Polish: list snippets show link and image text, not markup — a first line of `[docs](https://…)` or `![alt](url)` previews as `docs` / `alt`, and a task-list `[ ]` marker is dropped, so the snippet reads as plain text instead of raw markdown
- [x] Polish: / focuses the search box — same anywhere-but-typing rule as the N and T shortcuts, so filtering the vault never needs the mouse
- [x] Polish: Ctrl/Cmd+B and Ctrl/Cmd+I in the editor wrap the selection in **bold** / *italic* markers (pressing again unwraps), and with nothing selected insert the marker pair with the caret between them — formatting no longer means typing the markers by hand; the edit autosaves like any other keystroke
- [x] Polish: headings h4–h6 (`####` to `######`) in the markdown preview — deeper sections render as real headings like h1–h3, while seven `#` or `#tag` without a space stays plain text
- [x] Polish: underscore emphasis (`__bold__` / `_italic_`) in the markdown preview — renders as `<strong>` / `<em>` like `**` and `*`, while `snake_case_names` stay literal (the single-underscore rule needs a word boundary on both sides)
- [x] Polish: Ctrl/Cmd+K in the editor turns the selection into a markdown link — selected text becomes the link text with the `https://` placeholder selected ready to type over, a selected URL becomes the address with "link text" selected, and with nothing selected a whole link skeleton is inserted; the edit autosaves like any other keystroke
