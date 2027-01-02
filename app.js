/* NoteVault — markdown notes, vanilla JS + localStorage. */
"use strict";

const KEY = "notevault-v1";
const SORT_KEY = "notevault-sort-v1";
const THEME_KEY = "notevault-theme-v1";
const SEEDED_KEY = "notevault-seeded-v1"; // the welcome note is seeded once only
const $ = (id) => document.getElementById(id);

let notes = load();
let activeId = notes.length ? notes[0].id : null;
let activeTag = null; // tag filter for the note list, null = show all
let trashView = false; // viewing the trash bin instead of live notes
let savedAt = null; // when the last autosave happened, null = nothing saved yet this visit
let sortMode = loadSortMode();
const THEMES = ["dark", "light"];
let theme = loadTheme();

/*
 * Theme: a saved choice wins; otherwise follow the OS preference
 * (prefers-color-scheme); the default is the existing dark theme.
 * The choice is a `light` class on <body>, so every color comes from
 * the CSS variables and the whole UI — editor, preview, code blocks — flips.
 */
function loadTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (THEMES.includes(saved)) return saved;
  } catch { /* fall through */ }
  try {
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) return "light";
  } catch { /* fall through */ }
  return "dark";
}
function applyTheme() {
  document.body.classList.toggle("light", theme === "light");
  const btn = $("themeBtn");
  btn.textContent = theme === "light" ? "🌙 Dark theme" : "☀️ Light theme";
  btn.setAttribute("aria-pressed", String(theme === "light"));
  btn.title = (theme === "light" ? "Switch to dark theme" : "Switch to light theme") + " — press T";
}
function toggleTheme() {
  theme = theme === "light" ? "dark" : "light";
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* private mode */ }
  applyTheme();
}

/* Sort modes: pinned notes always stay on top, the mode orders the rest. */
const SORTS = {
  updated: { label: "Recently updated", cmp: (a, b) => b.updated - a.updated },
  created: { label: "Recently created", cmp: (a, b) => b.created - a.created },
  az: { label: "Title A–Z", cmp: (a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { sensitivity: "base" }) },
};
function titleOf(n) { return (n.title || "").trim() || "Untitled"; }
function loadSortMode() {
  try {
    const m = localStorage.getItem(SORT_KEY);
    if (SORTS[m]) return m;
  } catch { /* fall through */ }
  return "updated";
}
function sortNotes(list) {
  const cmp = SORTS[sortMode].cmp;
  return [...list].sort((a, b) => (b.pinned - a.pinned) || cmp(a, b));
}

function load() {
  let parsed;
  try { parsed = JSON.parse(localStorage.getItem(KEY)) || []; }
  catch { return []; }
  for (const n of parsed) {
    if (!Array.isArray(n.tags)) n.tags = [];
    n.tags = [...new Set(n.tags.filter((t) => typeof t === "string")
      .map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10))];
    n.pinned = n.pinned === true; // notes gained a pin flag; older saves lack it
    /* Notes gained a created stamp; older saves fall back to their update time. */
    n.created = typeof n.created === "number" ? n.created : n.updated;
    /* Notes gained a trash flag; older saves are all live notes. */
    n.deleted = n.deleted === true;
    n.deletedAt = typeof n.deletedAt === "number" ? n.deletedAt : null;
  }
  return parsed;
}
function save() { localStorage.setItem(KEY, JSON.stringify(notes)); }
const active = () => notes.find((n) => n.id === activeId) || null;

/*
 * Trash bin: soft-deleted notes stay in the vault with `deleted` set,
 * so they can be restored; only "delete forever" removes them for good.
 * The trash view lists deleted notes, most recently deleted first.
 */
const liveNotes = () => notes.filter((n) => !n.deleted);
const trashedNotes = () => notes.filter((n) => n.deleted);
function visibleNotes() { return trashView ? trashedNotes() : liveNotes(); }
function trashNote(n) {
  if (!n || n.deleted) return;
  n.deleted = true;
  n.deletedAt = Date.now();
  n.updated = Date.now();
  save();
}
function restoreNote(n) {
  if (!n || !n.deleted) return;
  n.deleted = false;
  n.deletedAt = null;
  n.updated = Date.now();
  save();
}
function deleteNoteForever(n) {
  if (!n) return;
  notes = notes.filter((x) => x.id !== n.id);
  save();
}
function emptyTrash() {
  const count = trashedNotes().length;
  if (!count) return;
  if (!confirm(`Empty the trash? This permanently deletes ${count} note${count === 1 ? "" : "s"}.`)) return;
  notes = liveNotes();
  if (trashView) activeId = null;
  save(); renderAll();
}
/* After a delete/restore, point at the first note in the current view. */
function pickActiveAfterChange() {
  const list = visibleNotes();
  activeId = list.length ? list[0].id : null;
}
function toggleTrashView() {
  trashView = !trashView;
  activeTag = null;
  pickActiveAfterChange();
  renderAll();
}

/* Minimal, safe markdown subset: escape first, then format. */

/*
 * Tables: a header row of pipe-separated cells followed by a separator
 * row (`| --- | :---: | ---: |`) starts a table; the pipe rows after it
 * are body rows until a line that is not a matching pipe row. Alignment
 * comes from the separator colons: `:---` left, `:---:` centre, `---:`
 * right, plain `---` default. A header whose next line is not a valid
 * separator of the same width is just a paragraph — so a stray `|` in
 * prose never becomes a table.
 */
function parseTableRow(line) {
  const t = line.trim();
  if (!t.includes("|")) return null;
  if (/^#{1,6}\s/.test(t)) return null; // headings are headings, even with a `|`
  const cells = t.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  return cells.length ? cells : null;
}
function parseTableSep(line) {
  const cells = parseTableRow(line);
  if (!cells) return null;
  return cells.every((c) => /^:?-+:?$/.test(c)) ? cells : null;
}

function renderMarkdown(src) {
  const esc = src.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  /* Reference-style links: a definition line (`[docs]: https://… "title"`)
     anywhere in the note (outside a code fence) is collected and hidden,
     and `[text][docs]`, the collapsed `[docs][]` and the image form
     `![alt][docs]` resolve through it, as in standard markdown. Labels
     match case-insensitively with runs of whitespace collapsed, the
     first definition of a label wins, only http(s) targets count (like
     inline links), and a reference with no definition stays literal. */
  const refs = new Map();
  const refKey = (label) => label.trim().replace(/\s+/g, " ").toLowerCase();
  /* Footnotes: a definition line (`[^source]: the note`) anywhere in
     the note (outside a code fence) is collected and hidden, and a
     `[^source]` reference in the text becomes a numbered superscript
     link to a footnote list gathered at the foot of the preview, as
     in standard markdown. Numbers follow first-reference order (not
     definition order), the first definition of a label wins, a
     definition nobody references is not shown, and a reference with
     no definition stays literal text. Labels are letters, digits,
     `-` and `_`, so they are safe to use in the anchor ids. */
  const footnotes = new Map(); // label -> definition text
  const footnoteOrder = []; // labels in first-reference order
  const footnoteRefs = new Map(); // label -> references seen so far
  let renderingFootnotes = false; // a reference inside a definition stays literal
  let fenced = false;
  const lines = esc.split("\n").map((line) => {
    if (/^```(\S*)\s*$/.test(line)) { fenced = !fenced; return line; }
    if (fenced) return line;
    const fnDef = /^\s{0,3}\[\^([A-Za-z0-9_-]+)\]:\s+(.+)$/.exec(line);
    if (fnDef) {
      if (!footnotes.has(fnDef[1])) footnotes.set(fnDef[1], fnDef[2].trim());
      return "";
    }
    const def = /^\s{0,3}\[([^\]]+)\]:\s*(https?:\/\/[^\s]+)(?:\s+(?:"([^"]*)"|'([^']*)'))?\s*$/.exec(line);
    if (!def) return line;
    if (!refs.has(refKey(def[1]))) {
      refs.set(refKey(def[1]), { url: def[2], title: def[3] || def[4] || "" });
    }
    return "";
  });
  const inline = (s) => s
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    /* Underscore emphasis too: `__bold__` and `_italic_`, like ** and *.
       The single-underscore rule needs a non-word character (or the
       start) before it and no word character after the closing one,
       so snake_case_names in prose stay literal. */
    .replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/(^|[^A-Za-z0-9_])_([^_\n]+)_(?![A-Za-z0-9_])/g, "$1<em>$2</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    /* Strikethrough: `~~text~~` renders as <del>, like bold and italic. */
    .replace(/~~([^~]+)~~/g, "<del>$1</del>")
    /* Highlight: `==text==` renders as <mark>, for the line that matters. */
    .replace(/==([^=]+)==/g, "<mark>$1</mark>")
    /* Images first: `![alt](url)` would otherwise match the link rule below and leave a stray `!`. Only http(s) URLs, like links.
       Both take an optional quoted title -- `[text](url "title")`
       and `![alt](url "title")` -- shown as the hover tooltip, as in
       standard markdown; without one they render exactly as before.
       A quote inside the alt text or URL is neutralised so it can
       never break out of its attribute. */
    .replace(/!\[([^\]]*)\]\((https?:[^)\s]+)(?:\s+(?:"([^"]*)"|'([^']*)'))?\)/g,
      (m, alt, url, dq, sq) => '<img src="' + url.replace(/"/g, "%22") + '" alt="' + alt.replace(/"/g, "&quot;") + '"'
        + ((dq || sq) ? ' title="' + (dq || sq).replace(/"/g, "&quot;") + '"' : "") + ">")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)(?:\s+(?:"([^"]*)"|'([^']*)'))?\)/g,
      (m, text, url, dq, sq) => '<a href="' + url.replace(/"/g, "%22") + '" target="_blank" rel="noopener"'
        + ((dq || sq) ? ' title="' + (dq || sq).replace(/"/g, "&quot;") + '"' : "") + ">" + text + "</a>")
    /* Reference links and images resolve through the definitions
       collected above; an unknown label is left exactly as written. */
    .replace(/(!?)\[([^\]]+)\]\[([^\]]*)\]/g, (m, bang, text, label) => {
      const ref = refs.get(refKey(label || text));
      if (!ref) return m;
      const title = ref.title ? ' title="' + ref.title.replace(/"/g, "&quot;") + '"' : "";
      const url = ref.url.replace(/"/g, "%22");
      return bang
        ? '<img src="' + url + '" alt="' + text.replace(/"/g, "&quot;") + '"' + title + ">"
        : '<a href="' + url + '" target="_blank" rel="noopener"' + title + ">" + text + "</a>";
    })
    /* Footnote references become numbered superscript links. The
       first reference to a label carries the anchor id the footnote's
       back-link returns to; repeats get their own id so ids stay
       unique, and every reference shows the same number. */
    .replace(/\[\^([A-Za-z0-9_-]+)\]/g, (m, label) => {
      if (renderingFootnotes || !footnotes.has(label)) return m;
      if (!footnoteOrder.includes(label)) footnoteOrder.push(label);
      const seen = (footnoteRefs.get(label) || 0) + 1;
      footnoteRefs.set(label, seen);
      const number = footnoteOrder.indexOf(label) + 1;
      const refId = "fnref-" + label + (seen > 1 ? "-" + seen : "");
      return '<sup><a href="#fn-' + label + '" id="' + refId + '">' + number + "</a></sup>";
    })
    /* Angle-bracket autolinks, as in standard markdown: <https://…>
       and <name@example.com> become links showing the address itself.
       The source is already escaped, so the brackets arrive as
       &lt; / &gt;; only http(s) URLs and real email shapes match, so
       <not a link> and other schemes stay literal text. This runs
       before the bare-URL rule below so the address inside the
       brackets is wrapped once, not twice. */
    .replace(/&lt;(https?:\/\/[^\s]+?)&gt;/g,
      (m, url) => '<a href="' + url.replace(/"/g, "%22") + '" target="_blank" rel="noopener">' + url + "</a>")
    .replace(/&lt;([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})&gt;/g,
      '<a href="mailto:$1">$1</a>')
    /* Bare URLs auto-link too: a pasted https:// address becomes a link
       without the [text](url) syntax. Only a URL at the start or after
       whitespace/a bracket matches, so the address inside an existing
       link's href="..." (or an image's src) is never re-wrapped, and
       trailing sentence punctuation stays outside the link. */
    .replace(/(^|[\s(\[{])(https?:\/\/[^\s<]+)/g, (m, before, url) => {
      let trail = "";
      const count = (ch) => url.split(ch).length - 1;
      while (/[.,;:!?]$/.test(url)
        || (url.endsWith(")") && count(")") > count("("))
        || (url.endsWith("]") && count("]") > count("["))) {
        trail = url.slice(-1) + trail;
        url = url.slice(0, -1);
      }
      return before + '<a href="' + url + '" target="_blank" rel="noopener">' + url + "</a>" + trail;
    })
    /* Bare email addresses auto-link too, as mailto: links. Like bare
       URLs, only an address at the start or after whitespace/a bracket
       matches, so an address inside an existing link's href or link
       text is never re-wrapped; the pattern ends at the top-level
       domain, so trailing sentence punctuation stays outside. */
    .replace(/(^|[\s({])([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g,
      '$1<a href="mailto:$2">$2</a>');
  let html = "", inList = false, inOrdered = false, inCode = false, codeLang = "", codeBuf = [];
  /* Blockquotes: consecutive `> ` lines gather into one <blockquote>. */
  let inQuote = false, quoteBuf = [];
  const closeQuote = () => {
    if (!inQuote) return;
    html += "<blockquote>" + quoteBuf.map((q) => "<p>" + inline(q) + "</p>").join("") + "</blockquote>";
    inQuote = false; quoteBuf = [];
  };
  /* Indexed loop: a table header needs to peek at the next line (the
     separator row) and consume the body rows that follow it. */
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    /* Fenced code block: ```lang opens, ``` closes; inside, text stays raw. */
    const fence = /^```(\S*)\s*$/.exec(line);
    if (fence) {
      closeQuote();
      if (inCode) {
        html += codeBlockHtml(codeBuf.join("\n"), codeLang);
        inCode = false; codeBuf = [];
      } else {
        if (inList) { html += "</ul>"; inList = false; }
        if (inOrdered) { html += "</ol>"; inOrdered = false; }
        inCode = true; codeLang = fence[1] || "";
      }
      continue;
    }
    if (inCode) { codeBuf.push(line); continue; }
    /* A `> ` line joins the open quote; any other line closes it first.
       (The source is already HTML-escaped, so `>` arrives as `&gt;`.) */
    const quote = /^&gt;\s?(.*)$/.exec(line);
    if (quote) {
      if (inList) { html += "</ul>"; inList = false; }
      if (inOrdered) { html += "</ol>"; inOrdered = false; }
      inQuote = true;
      if (quote[1].trim()) quoteBuf.push(quote[1]);
      continue;
    }
    if (inQuote) closeQuote();
    /* Horizontal rule: a line of three or more -, * or _ characters. */
    if (/^(\*\*\*+|---+|___+)\s*$/.test(line)) {
      if (inList) { html += "</ul>"; inList = false; }
      if (inOrdered) { html += "</ol>"; inOrdered = false; }
      html += "<hr>";
      continue;
    }
    /* Bullet lists: `-`, `*` and `+` markers all open one, as in
       standard markdown — only `-` used to, so a pasted `* item`
       list rendered as plain paragraphs. A `***` rule is already
       handled above, and `**bold**` has no space after the marker,
       so neither is mistaken for a bullet. */
    if (/^\s*[-*+]\s+/.test(line)) {
      if (inOrdered) { html += "</ol>"; inOrdered = false; }
      if (!inList) { html += "<ul>"; inList = true; }
      /* Task list: `- [ ]` / `- [x]` renders as a (read-only) checkbox. */
      const task = /^\s*-\s+\[([ xX])\]\s+(.*)$/.exec(line);
      if (task) {
        html += '<li class="task"><input type="checkbox" disabled' + (task[1].toLowerCase() === "x" ? " checked" : "") + '> ' + inline(task[2]) + "</li>";
      } else {
        html += "<li>" + inline(line.replace(/^\s*[-*+]\s+/, "")) + "</li>";
      }
      continue;
    }
    /* Ordered list: `1. ` lines gather into an <ol>. The first item's
       number is the author's starting point, so a list that begins at
       `3.` (continuing steps after a paragraph, say) keeps it via the
       start attribute instead of restarting at 1. */
    const ordered = /^\s*(\d+)\.\s+/.exec(line);
    if (ordered) {
      if (inList) { html += "</ul>"; inList = false; }
      if (!inOrdered) {
        const start = parseInt(ordered[1], 10);
        html += start > 1 ? '<ol start="' + start + '">' : "<ol>";
        inOrdered = true;
      }
      html += "<li>" + inline(line.replace(/^\s*\d+\.\s+/, "")) + "</li>";
      continue;
    }
    /* Table: a header row plus a separator row of the same width opens a
       <table>; the pipe rows after it are body rows. Cells run through
       inline() like any other text, so **bold** and `code` work in cells. */
    const header = parseTableRow(line);
    const sep = header && i + 1 < lines.length ? parseTableSep(lines[i + 1]) : null;
    if (header && sep && sep.length === header.length) {
      if (inList) { html += "</ul>"; inList = false; }
      if (inOrdered) { html += "</ol>"; inOrdered = false; }
      const aligns = sep.map((s) => (s.startsWith(":") && s.endsWith(":") ? "center" : s.endsWith(":") ? "right" : s.startsWith(":") ? "left" : ""));
      const alignAttr = (a) => a ? ' style="text-align:' + a + '"' : "";
      const rowHtml = (tag, cells) => "<tr>" + cells.map((c, j) => "<" + tag + alignAttr(aligns[j]) + ">" + inline(c) + "</" + tag + ">").join("") + "</tr>";
      let table = "<table><thead>" + rowHtml("th", header) + "</thead><tbody>";
      i++; // consume the separator row
      while (i + 1 < lines.length) {
        const row = parseTableRow(lines[i + 1]);
        if (!row || row.length !== header.length) break;
        table += rowHtml("td", row);
        i++;
      }
      table += "</tbody></table>";
      html += table;
      continue;
    }
    if (inList) { html += "</ul>"; inList = false; }
    if (inOrdered) { html += "</ol>"; inOrdered = false; }
    /* Headings h1-h6: one to six `#` then a space. Seven or more, or
       no space (`#tag`), stays a paragraph, as in standard markdown. */
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      html += "<h" + level + ">" + inline(heading[2]) + "</h" + level + ">";
    }
    else if (line.trim()) html += "<p>" + inline(line) + "</p>";
  }
  if (inList) html += "</ul>";
  if (inOrdered) html += "</ol>";
  if (inQuote) closeQuote();
  if (inCode) html += codeBlockHtml(codeBuf.join("\n"), codeLang); // unclosed fence still renders as code
  /* The footnote list itself, in first-reference order, each entry
     linking back to its first reference. The definition text runs
     through inline() like any other text, so links and emphasis
     work inside a footnote. */
  if (footnoteOrder.length) {
    renderingFootnotes = true;
    html += '<hr><ol class="footnotes">' + footnoteOrder.map((label) =>
      '<li id="fn-' + label + '">' + inline(footnotes.get(label)) +
      ' <a href="#fnref-' + label + '" aria-label="Back to reference">\u21a9</a></li>'
    ).join("") + "</ol>";
  }
  return html || '<p style="color:var(--muted)">Preview appears here…</p>';
}

/*
 * Tiny syntax highlighter for fenced code blocks: keywords, strings,
 * numbers, comments and function names, in the GitHub-dark palette.
 * It runs on already-escaped text, so it can never inject markup.
 * `#` comments are only treated as comments for languages that use
 * them (Python, shell, …) — CSS `#id` selectors stay code.
 */
const CODE_KEYWORDS = new Set(("const let var function return if elif else for while do switch case break continue new class extends implements super this self typeof instanceof in of try catch except finally throw throws import from export default async await def lambda with as pass global nonlocal assert del yield print public private protected static final void int long short byte float double boolean char enum struct typedef namespace using true false null undefined True False None and or not is").split(" "));
const HASH_COMMENT_LANGS = new Set(["py", "python", "rb", "ruby", "sh", "bash", "zsh", "shell", "yml", "yaml", "toml", "r", "pl", "perl"]);
const NO_HASH_LANGS = new Set(["js", "javascript", "ts", "typescript", "java", "c", "h", "cpp", "c++", "cs", "csharp", "go", "rust", "rs", "php", "swift", "kotlin", "kt", "scala", "css", "html", "xml", "svg"]);
/* groups: 1 comment, 2 string, 3 number, 4 function name, 5 plain word */
const TOKEN_RE_HASH = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\\n]|\\.)*`)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)(?=\s*\()|\b([A-Za-z_$][\w$]*)\b/g;
const TOKEN_RE_NOHASH = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\\n]|\\.)*`)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)(?=\s*\()|\b([A-Za-z_$][\w$]*)\b/g;

function highlightCode(code, lang) {
  const l = (lang || "").toLowerCase();
  const re = (HASH_COMMENT_LANGS.has(l) || !NO_HASH_LANGS.has(l)) ? TOKEN_RE_HASH : TOKEN_RE_NOHASH;
  return code.replace(re, (m, com, str, num, fn, word) => {
    if (com) return '<span class="tok-com">' + com + "</span>";
    if (str) return '<span class="tok-str">' + str + "</span>";
    if (num) return '<span class="tok-num">' + num + "</span>";
    if (fn) return '<span class="' + (CODE_KEYWORDS.has(fn) ? "tok-kw" : "tok-fn") + '">' + fn + "</span>";
    if (word) return CODE_KEYWORDS.has(word) ? '<span class="tok-kw">' + word + "</span>" : word;
    return m;
  });
}

function codeBlockHtml(code, lang) {
  const safeLang = (lang || "").replace(/[^a-z0-9-]/gi, "");
  const cls = safeLang ? ' class="language-' + safeLang + '"' : "";
  return "<pre><code" + cls + ">" + highlightCode(code, lang) + "</code></pre>";
}

function allTags() {
  const set = new Set();
  for (const n of visibleNotes()) for (const t of n.tags) set.add(t);
  return [...set].sort();
}

function renderTagFilter() {
  const bar = $("tagFilter");
  bar.innerHTML = "";
  const tags = allTags();
  if (!tags.length) { bar.hidden = true; return; }
  bar.hidden = false;
  for (const t of tags) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tagchip" + (activeTag === t ? " on" : "");
    chip.textContent = "#" + t;
    chip.title = activeTag === t ? "Clear tag filter" : "Show only notes tagged " + t;
    chip.addEventListener("click", () => {
      activeTag = activeTag === t ? null : t;
      renderList(); renderTagFilter();
    });
    bar.appendChild(chip);
  }
  if (activeTag) {
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "tagchip clear";
    clear.textContent = "✕ clear";
    clear.addEventListener("click", () => { activeTag = null; renderList(); renderTagFilter(); });
    bar.appendChild(clear);
  }
}

/*
 * Relative timestamps: "just now", "5 min ago", "3 hours ago",
 * "2 days ago", "3 weeks ago" — a list date reads at a glance, and
 * anything older than a few weeks falls back to the plain date.
 * The full date stays on hover (title attribute) where it is used.
 */
function relativeTime(ts, now) {
  if (typeof ts !== "number" || !ts) return "";
  const mins = Math.max(0, Math.floor((now - ts) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return mins + (mins === 1 ? " min ago" : " mins ago");
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs + (hrs === 1 ? " hour ago" : " hours ago");
  const days = Math.floor(hrs / 24);
  if (days < 7) return days + (days === 1 ? " day ago" : " days ago");
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return weeks + (weeks === 1 ? " week ago" : " weeks ago");
  return new Date(ts).toLocaleDateString();
}

/*
 * List snippet: the first non-empty line of the body, with its markdown
 * markers stripped, cut to 60 characters — so the list shows what a note
 * is about, not just its title. Links and images show as their plain
 * text (`[docs](https://…)` reads as `docs`, `![alt](url)` as `alt`),
 * and a task-list `[ ]` marker is dropped, so the snippet never shows
 * raw markup. An empty body has no snippet.
 */
function noteSnippet(body) {
  const line = (body || "").split("\n").map((l) => l.trim()).find((l) => l);
  if (!line) return "";
  const plain = line
    .replace(/^#{1,6}\s+/, "").replace(/^>\s?/, "")
    .replace(/^[-*+]\s+/, "").replace(/^\d+\.\s+/, "")
    .replace(/^\[([ xX])\]\s+/, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<((?:https?:\/\/[^\s>]+)|(?:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}))>/g, "$1")
    .replace(/[*_`~]/g, "");
  return plain.length > 60 ? plain.slice(0, 60).trimEnd() + "…" : plain;
}

function renderList() {
  const q = $("search").value.trim().toLowerCase();
  /* Clear-search button: only shown while a search or tag filter is active. */
  $("clearSearchBtn").hidden = !(q || activeTag);
  const ul = $("noteList");
  ul.innerHTML = "";
  /* In the trash, most recently deleted first; live notes use the chosen sort. */
  const ordered = trashView
    ? [...visibleNotes()].sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0))
    : sortNotes(visibleNotes());
  let shown = 0;
  for (const n of ordered) {
    /* Search covers titles, bodies and tag names, so typing a tag finds
       its notes just like the one-click tag filter does. */
    if (q && !(n.title + " " + n.body + " " + n.tags.join(" ")).toLowerCase().includes(q)) continue;
    if (activeTag && !n.tags.includes(activeTag)) continue;
    shown++;
    const li = document.createElement("li");
    const cls = [];
    if (n.id === activeId) cls.push("active");
    if (n.pinned) cls.push("pinned");
    if (n.deleted) cls.push("trashed");
    li.className = cls.join(" ");
    const strong = document.createElement("strong");
    strong.textContent = (n.pinned ? "📌 " : "") + (n.title || "Untitled");
    const snippet = noteSnippet(n.body);
    const small = document.createElement("small");
    /* Relative time at a glance ("Edited 3 hours ago"); the exact date
       is one hover away. Trashed notes show when they were deleted. */
    const now = Date.now();
    if (trashView && n.deletedAt) {
      small.textContent = "Deleted " + relativeTime(n.deletedAt, now);
      small.title = "Deleted " + new Date(n.deletedAt).toLocaleString();
    } else {
      small.textContent = "Edited " + relativeTime(n.updated, now);
      small.title = "Edited " + new Date(n.updated).toLocaleString();
    }
    li.append(strong);
    /* A one-line preview of the body under the title, when there is one. */
    if (snippet) {
      const prev = document.createElement("span");
      prev.className = "snippet";
      prev.textContent = snippet;
      li.appendChild(prev);
    }
    li.appendChild(small);
    if (n.tags.length) {
      const tagRow = document.createElement("div");
      tagRow.className = "tags";
      for (const t of n.tags) {
        /* A tag chip is also a filter: click it to show only notes with
           that tag — the same one-click filter as the tag bar above the
           list. Clicking the active tag again clears the filter. */
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "tag";
        chip.textContent = "#" + t;
        chip.title = activeTag === t ? "Clear tag filter" : "Show only notes tagged " + t;
        chip.addEventListener("click", (e) => {
          e.stopPropagation();
          activeTag = activeTag === t ? null : t;
          renderList(); renderTagFilter();
        });
        tagRow.appendChild(chip);
      }
      li.appendChild(tagRow);
    }
    li.addEventListener("click", () => { activeId = n.id; renderAll(); });
    ul.appendChild(li);
  }
  /*
   * A list with nothing to show says so — a blank sidebar looks broken
   * and hides whether the vault is empty or the filter matched nothing.
   */
  if (!shown) {
    const li = document.createElement("li");
    li.className = "no-match";
    li.textContent = trashView
      ? "Trash is empty"
      : (q || activeTag)
        ? "No notes match — clear the search or tag filter"
        : "No notes yet — click + New note";
    ul.appendChild(li);
  }
}

function renderTags() {
  const n = active();
  const bar = $("tagChips");
  bar.innerHTML = "";
  if (n) for (const t of n.tags) {
    const chip = document.createElement("span");
    chip.className = "tag editable";
    chip.textContent = "#" + t + " ";
    const x = document.createElement("button");
    x.type = "button"; x.className = "tagx"; x.textContent = "✕";
    x.title = "Remove tag " + t;
    x.addEventListener("click", () => removeTag(t));
    chip.appendChild(x);
    bar.appendChild(chip);
  }
  $("tagInput").disabled = !n || n.deleted;
  $("tagInput").value = "";
  $("tagInput").placeholder = n ? "Add tag… press Enter" : "";
}

function normTag(raw) {
  return raw.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 20);
}

function addTag(raw) {
  const n = active();
  const t = normTag(raw);
  if (!n || !t || n.tags.includes(t) || n.tags.length >= 10) return;
  n.tags.push(t); n.updated = Date.now();
  notes.sort((a, b) => b.updated - a.updated);
  save(); renderAll();
}

function removeTag(t) {
  const n = active();
  if (!n) return;
  n.tags = n.tags.filter((x) => x !== t);
  if (activeTag === t && !notes.some((x) => x.tags.includes(t))) activeTag = null;
  n.updated = Date.now();
  notes.sort((a, b) => b.updated - a.updated);
  save(); renderAll();
}

function renderEditor() {
  const n = active();
  /* A trashed note is read-only: restore it or delete it forever. */
  const trashed = !!(trashView && n && n.deleted);
  $("noteTitle").value = n ? n.title : "";
  $("editor").value = n ? n.body : "";
  $("preview").innerHTML = renderMarkdown(n ? n.body : "");
  $("noteTitle").disabled = $("editor").disabled = !n || trashed;
  $("delBtn").disabled = !n;
  $("delBtn").textContent = trashed ? "Delete forever" : "Delete";
  $("restoreBtn").hidden = !trashed;
  $("exportBtn").disabled = !n || trashed;
  $("copyBtn").disabled = !n || trashed;
  $("duplicateBtn").disabled = !n || trashed;
  $("pinBtn").disabled = !n || trashed;
  $("pinBtn").textContent = n && n.pinned ? "📌 Pinned" : "📌 Pin";
  $("pinBtn").classList.toggle("on", !!(n && n.pinned));
  renderTags();
  renderCounts();
}

/* Live word / character / line count for the open note, shown in the footer. */
function countWords(text) {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}
/*
 * Reading time: ~200 words per minute, rounded up, at least 1 minute
 * for a non-empty note; 0 (no estimate shown) for an empty one.
 */
function readingTimeMinutes(text) {
  const words = countWords(text);
  return words ? Math.max(1, Math.ceil(words / 200)) : 0;
}
function renderCounts() {
  const n = active();
  if (!n) { $("counts").textContent = "No note open"; return; }
  const body = n.body;
  const lines = body ? body.split("\n").length : 0;
  const mins = readingTimeMinutes(body);
  $("counts").textContent = countWords(body) + " words · " + body.length + " characters · " + lines + " lines"
    + (mins ? " · ~" + mins + " min read" : "")
    /* Autosave confirmation: every keystroke saves, so the footer says
       when it last did — "Saved just now" right after typing. */
    + (savedAt ? " · Saved " + relativeTime(savedAt, Date.now()) : "");
}

function togglePin() {
  const n = active();
  if (!n) return;
  n.pinned = !n.pinned;
  save(); renderAll();
}

/*
 * Duplicate the open note: a fresh copy with the same body and tags,
 * titled "<title> (copy)", unpinned, with new timestamps. The copy
 * opens right away so it can be edited — a template or draft can be
 * reused without copy-paste. Trashed notes can't be duplicated;
 * restore them first.
 */
function duplicateNote() {
  const n = active();
  if (!n || n.deleted) return;
  const copy = {
    id: Date.now() + Math.floor(Math.random() * 1000),
    title: ((n.title.trim() || "Untitled") + " (copy)").slice(0, 80),
    body: n.body,
    tags: [...n.tags],
    pinned: false,
    deleted: false,
    deletedAt: null,
    created: Date.now(),
    updated: Date.now(),
  };
  notes.unshift(copy);
  activeId = copy.id;
  save(); renderAll();
  $("noteTitle").focus();
}

function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50)
    || "untitled-note";
}

/* The .md text for a note: title as an H1 unless the body already opens with it. */
function noteMarkdown(n) {
  const title = n.title.trim();
  const body = n.body.replace(/^\s+/, "");
  if (!title) return body;
  if (body.split("\n")[0] === "# " + title) return body;
  return "# " + title + (body ? "\n\n" + body : "\n");
}

function downloadFile(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadText(filename, text) {
  downloadFile(filename, text, "text/markdown;charset=utf-8");
}

function exportActiveNote() {
  const n = active();
  if (!n) return;
  downloadText(slugify(n.title) + ".md", noteMarkdown(n));
}

/*
 * Copy the open note as markdown to the clipboard. Uses the async
 * clipboard API when available, with a hidden-textarea fallback for
 * browsers or contexts without clipboard access. The button briefly
 * confirms the result, then goes back to its normal label.
 */
async function copyActiveNote() {
  const n = active();
  if (!n) return;
  const text = noteMarkdown(n);
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch { /* fall through to the fallback */ }
  if (!ok) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
  }
  const btn = $("copyBtn");
  btn.textContent = ok ? "✓ Copied" : "Copy failed";
  setTimeout(() => { btn.textContent = "📋 Copy"; }, 1500);
}

/*
 * Export all notes: the whole vault travels as one .json bundle
 * { app, version, exportedAt, count, notes } so it can be backed up or
 * moved to another browser in a single file. Each note keeps its id,
 * title, body, tags, pin and timestamps.
 */
function serializeVault() {
  return JSON.stringify({ app: "notevault", version: 1, exportedAt: new Date().toISOString(), count: notes.length, notes }, null, 2);
}
function exportAllNotes() {
  downloadFile("notevault-all-notes-" + new Date().toISOString().slice(0, 10) + ".json", serializeVault(), "application/json;charset=utf-8");
}

/*
 * Turn one .md file's text into a note. The first "# ..." heading becomes
 * the title (the rest is the body); without one, the filename is the title.
 * Returns the new note.
 */
function importMarkdownText(text, filename) {
  const lines = text.replace(/^\uFEFF/, "").split("\n");
  let title = "";
  let body = text;
  const first = lines.findIndex((l) => l.trim() !== "");
  if (first !== -1 && /^#\s+/.test(lines[first])) {
    title = lines[first].replace(/^#\s+/, "").trim().slice(0, 80);
    body = lines.slice(first + 1).join("\n").replace(/^\s+/, "");
  } else {
    title = (filename || "").replace(/\.(md|markdown)$/i, "").replace(/[-_]+/g, " ").trim().slice(0, 80);
  }
  const n = { id: Date.now() + Math.floor(Math.random() * 1000), title, body, tags: [], pinned: false, deleted: false, deletedAt: null, created: Date.now(), updated: Date.now() };
  notes.unshift(n);
  return n;
}

/*
 * Import a .json bundle written by Export all, closing the backup loop:
 * the bundle is recognised by its app marker, every entry is sanitised
 * the same way load() sanitises saved notes, and the notes merge into
 * the vault (tags, pins, trash state and timestamps kept) instead of
 * replacing it. An id that already exists here gets a fresh one, so
 * importing your own backup never overwrites or duplicates an id.
 * Returns the imported notes, or null when the text is not a bundle.
 */
function parseVaultBundle(text, now) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || parsed.app !== "notevault" || !Array.isArray(parsed.notes)) return null;
  const stamp = typeof now === "number" ? now : Date.now();
  const clean = [];
  for (const n of parsed.notes) {
    if (!n || typeof n !== "object" || Array.isArray(n)) continue;
    const updated = typeof n.updated === "number" && Number.isFinite(n.updated) ? n.updated : stamp;
    clean.push({
      id: typeof n.id === "number" && Number.isFinite(n.id) ? n.id : null,
      title: typeof n.title === "string" ? n.title : "",
      body: typeof n.body === "string" ? n.body : "",
      tags: Array.isArray(n.tags)
        ? [...new Set(n.tags.filter((t) => typeof t === "string")
            .map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10))]
        : [],
      pinned: n.pinned === true,
      deleted: n.deleted === true,
      deletedAt: typeof n.deletedAt === "number" && Number.isFinite(n.deletedAt) ? n.deletedAt : null,
      created: typeof n.created === "number" && Number.isFinite(n.created) ? n.created : updated,
      updated,
    });
  }
  return clean;
}
function importVaultText(text) {
  const imported = parseVaultBundle(text);
  if (!imported) return null;
  const taken = new Set(notes.map((n) => n.id));
  let fresh = Date.now();
  for (const n of imported) {
    if (n.id === null || taken.has(n.id)) {
      while (taken.has(fresh)) fresh++;
      n.id = fresh++;
    }
    taken.add(n.id);
  }
  notes = [...imported, ...notes];
  return imported;
}

function renderAll() { renderTagFilter(); renderList(); renderEditor(); renderTrashButtons(); }

/* Trash button shows how many notes are in the bin and lights up in the trash view. */
function renderTrashButtons() {
  const count = trashedNotes().length;
  $("trashBtn").textContent = "🗑️ Trash" + (count ? " (" + count + ")" : "");
  $("trashBtn").classList.toggle("on", trashView);
  $("emptyTrashBtn").hidden = !(trashView && count);
}

function touch() {
  const n = active();
  if (!n) return;
  n.title = $("noteTitle").value;
  n.body = $("editor").value;
  n.updated = Date.now();
  notes.sort((a, b) => b.updated - a.updated);
  save();
  savedAt = Date.now(); // the footer confirms the autosave happened
  $("preview").innerHTML = renderMarkdown(n.body);
  renderCounts();
  renderList();
}

/*
 * New note: a fresh live note, so leave the trash view to show it.
 * The N shortcut below calls the same function.
 */
function createNewNote() {
  if (trashView) { trashView = false; activeTag = null; }
  const n = { id: Date.now(), title: "", body: "", tags: [], pinned: false, deleted: false, deletedAt: null, created: Date.now(), updated: Date.now() };
  notes.unshift(n); activeId = n.id; save(); renderAll();
  $("noteTitle").focus();
}
$("newBtn").addEventListener("click", createNewNote);
/* Theme toggle: flips dark/light and remembers the choice. */
$("themeBtn").addEventListener("click", toggleTheme);
$("pinBtn").addEventListener("click", togglePin);
$("duplicateBtn").addEventListener("click", duplicateNote);
$("exportBtn").addEventListener("click", exportActiveNote);
$("copyBtn").addEventListener("click", copyActiveNote);
$("exportAllBtn").addEventListener("click", exportAllNotes);
$("importBtn").addEventListener("click", () => $("importFile").click());
$("importFile").addEventListener("change", () => {
  const files = [...$("importFile").files];
  if (!files.length) return;
  let firstNew = null;
  let pending = files.length;
  for (const file of files) {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      if (/\.json$/i.test(file.name)) {
        const imported = importVaultText(text);
        if (!imported) alert(`"${file.name}" is not a NoteVault .json bundle, so nothing was imported from it.`);
        else if (!firstNew) firstNew = imported.find((n) => !n.deleted) || null;
      } else {
        const n = importMarkdownText(text, file.name);
        if (!firstNew) firstNew = n;
      }
      if (--pending === 0) {
        if (firstNew) {
          /* Imported live notes show in the vault, so leave the trash view. */
          if (trashView) { trashView = false; activeTag = null; }
          activeId = firstNew.id;
        }
        save(); renderAll();
      }
    };
    reader.readAsText(file);
  }
  $("importFile").value = ""; // allow re-importing the same file later
});
/*
 * Delete: a live note goes to the trash (soft delete); a trashed note is
 * deleted forever, after a confirm. Restore moves a trashed note back.
 */
$("delBtn").addEventListener("click", () => {
  const n = active();
  if (!n) return;
  if (trashView && n.deleted) {
    if (!confirm(`Permanently delete "${titleOf(n)}"? This cannot be undone.`)) return;
    deleteNoteForever(n);
  } else {
    trashNote(n);
  }
  pickActiveAfterChange();
  save(); renderAll();
});
$("restoreBtn").addEventListener("click", () => {
  const n = active();
  if (!n || !n.deleted) return;
  restoreNote(n);
  pickActiveAfterChange();
  save(); renderAll();
});
$("trashBtn").addEventListener("click", toggleTrashView);
$("emptyTrashBtn").addEventListener("click", emptyTrash);
$("noteTitle").addEventListener("input", touch);
$("editor").addEventListener("input", touch);
/*
 * Tab in the editor inserts two spaces instead of moving focus away —
 * code blocks and nested lists need indentation, and without this the
 * Tab key jumps out of the textarea mid-thought. Shift+Tab outdents
 * the touched lines by the same step. The caret lands after the
 * spaces, and touch() saves the edit like any other keystroke.
 */
/*
 * Ctrl/Cmd+B, Ctrl/Cmd+I, Ctrl/Cmd+`, Ctrl/Cmd+Shift+X and
 * Ctrl/Cmd+Shift+H wrap the editor selection in **bold**, *italic*,
 * `code`, ~~strikethrough~~ or ==highlight==
 * markers (or unwrap it when it is already wrapped), so
 * formatting never means typing the markers by hand. With nothing
 * selected, the marker pair is inserted and the caret lands between
 * them, ready to type. Pure: returns the new text and selection.
 */
function wrapSelection(text, start, end, marker) {
  const selected = text.slice(start, end);
  const m = marker.length;
  /* A single * must not match half of a **bold** pair: Ctrl+I on bold
     text adds italic around it (***both***) instead of stripping a star. */
  const boldPair = marker === "*" && (selected.startsWith("**") || text.slice(start - 2, start) === "**");
  if (!boldPair && selected.length >= 2 * m && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(m, -m);
    return { value: text.slice(0, start) + inner + text.slice(end), start, end: start + inner.length };
  }
  if (!boldPair && start >= m && text.slice(start - m, start) === marker && text.slice(end, end + m) === marker) {
    return { value: text.slice(0, start - m) + selected + text.slice(end + m), start: start - m, end: end - m };
  }
  return {
    value: text.slice(0, start) + marker + selected + marker + text.slice(end),
    start: start + m,
    end: end + m,
  };
}
/*
 * Ctrl/Cmd+K turns the editor selection into a markdown link, so
 * linking never means typing the brackets by hand. Selected text
 * becomes the link text with the "https://" placeholder selected,
 * ready to type or paste the address over; a selected URL becomes
 * the address with "link text" selected instead; with nothing
 * selected a whole link skeleton is inserted, link text selected.
 * Pure: returns the new text and selection.
 */
function makeLinkSelection(text, start, end) {
  const selected = text.slice(start, end);
  if (/^https?:\/\/\S+$/.test(selected)) {
    const value = text.slice(0, start) + "[link text](" + selected + ")" + text.slice(end);
    return { value, start: start + 1, end: start + 10 };
  }
  if (selected) {
    const value = text.slice(0, start) + "[" + selected + "](https://)" + text.slice(end);
    const urlStart = start + selected.length + 3;
    return { value, start: urlStart, end: urlStart + 8 };
  }
  const value = text.slice(0, start) + "[link text](https://)" + text.slice(end);
  return { value, start: start + 1, end: start + 10 };
}
/*
 * Ctrl/Cmd+Shift+Q toggles the selected lines as a blockquote: every
 * line the selection touches gains a "> " prefix, and pressing it
 * again (when every touched non-empty line is already quoted) strips
 * the prefixes. With nothing selected it quotes the current line.
 * Pure: returns the new text and a selection covering the touched lines.
 */
function quoteSelection(text, start, end) {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  /* A selection ending exactly at a line start does not touch that line. */
  const effectiveEnd = end > start && text[end - 1] === "\n" ? end - 1 : end;
  let lineEnd = text.indexOf("\n", effectiveEnd);
  if (lineEnd === -1) lineEnd = text.length;
  const block = text.slice(lineStart, lineEnd);
  const lines = block.split("\n");
  const quoted = lines.every((l) => l.trim() === "" || l.startsWith("> ") || l === ">");
  const next = lines.map((l) => {
    if (l.trim() === "") return l;
    return quoted ? l.replace(/^> ?/, "") : "> " + l;
  }).join("\n");
  return {
    value: text.slice(0, lineStart) + next + text.slice(lineEnd),
    start: lineStart,
    end: lineStart + next.length,
  };
}
/*
 * Ctrl/Cmd+Shift+8 toggles the selected lines as a bullet list: every
 * line the selection touches gains a "- " prefix (after any indent it
 * already has, so nested items stay nested), and pressing it again
 * (when every touched non-empty line is already a bullet, whatever
 * marker it uses) strips the markers. With nothing selected it lists
 * the current line. Blank lines are left alone.
 * Pure: returns the new text and a selection covering the touched lines.
 */
function listSelection(text, start, end) {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  /* A selection ending exactly at a line start does not touch that line. */
  const effectiveEnd = end > start && text[end - 1] === "\n" ? end - 1 : end;
  let lineEnd = text.indexOf("\n", effectiveEnd);
  if (lineEnd === -1) lineEnd = text.length;
  const block = text.slice(lineStart, lineEnd);
  const lines = block.split("\n");
  const listed = lines.every((l) => l.trim() === "" || /^\s*[-*+]\s+/.test(l));
  const next = lines.map((l) => {
    if (l.trim() === "") return l;
    if (listed) return l.replace(/^(\s*)[-*+]\s+/, "$1");
    const indent = l.match(/^\s*/)[0];
    return indent + "- " + l.slice(indent.length);
  }).join("\n");
  return {
    value: text.slice(0, lineStart) + next + text.slice(lineEnd),
    start: lineStart,
    end: lineStart + next.length,
  };
}
/*
 * Ctrl/Cmd+Shift+7 toggles the selected lines as a numbered list:
 * every line the selection touches gains a "1. ", "2. ", … prefix in
 * order (after any indent it already has, so nested items stay
 * nested, and a bullet marker is replaced rather than stacked), and
 * pressing it again (when every touched non-empty line is already
 * numbered) strips the numbers. Blank lines are left alone and do
 * not consume a number. With nothing selected it numbers the
 * current line.
 * Pure: returns the new text and a selection covering the touched lines.
 */
function orderedListSelection(text, start, end) {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  /* A selection ending exactly at a line start does not touch that line. */
  const effectiveEnd = end > start && text[end - 1] === "\n" ? end - 1 : end;
  let lineEnd = text.indexOf("\n", effectiveEnd);
  if (lineEnd === -1) lineEnd = text.length;
  const block = text.slice(lineStart, lineEnd);
  const lines = block.split("\n");
  const numbered = lines.every((l) => l.trim() === "" || /^\s*\d+\.\s+/.test(l));
  let nextNumber = 1;
  const next = lines.map((l) => {
    if (l.trim() === "") return l;
    if (numbered) return l.replace(/^(\s*)\d+\.\s+/, "$1");
    const indent = l.match(/^\s*/)[0];
    const content = l.slice(indent.length).replace(/^(\d+\.|[-*+])\s+/, "");
    return indent + (nextNumber++) + ". " + content;
  }).join("\n");
  return {
    value: text.slice(0, lineStart) + next + text.slice(lineEnd),
    start: lineStart,
    end: lineStart + next.length,
  };
}
/*
 * Ctrl/Cmd+Shift+9 toggles the selected lines as a task list: every
 * line the selection touches gains a "- [ ] " prefix (after any
 * indent it already has, so nested items stay nested, and a bullet
 * or numbered marker is replaced rather than stacked), and pressing
 * it again (when every touched non-empty line is already a task,
 * ticked or not) strips the markers. Blank lines are left alone,
 * and with nothing selected it tasks the current line.
 * Pure: returns the new text and a selection covering the touched lines.
 */
function taskListSelection(text, start, end) {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  /* A selection ending exactly at a line start does not touch that line. */
  const effectiveEnd = end > start && text[end - 1] === "\n" ? end - 1 : end;
  let lineEnd = text.indexOf("\n", effectiveEnd);
  if (lineEnd === -1) lineEnd = text.length;
  const block = text.slice(lineStart, lineEnd);
  const lines = block.split("\n");
  const tasked = lines.every((l) => l.trim() === "" || /^\s*[-*+]\s+\[[ xX]\]\s+/.test(l));
  const next = lines.map((l) => {
    if (l.trim() === "") return l;
    if (tasked) return l.replace(/^(\s*)[-*+]\s+\[[ xX]\]\s+/, "$1");
    const indent = l.match(/^\s*/)[0];
    const content = l.slice(indent.length).replace(/^(\d+\.|[-*+])\s+(\[[ xX]\]\s+)?/, "");
    return indent + "- [ ] " + content;
  }).join("\n");
  return {
    value: text.slice(0, lineStart) + next + text.slice(lineEnd),
    start: lineStart,
    end: lineStart + next.length,
  };
}
/*
 * Shift+Tab in the editor outdents the touched lines: up to two
 * leading spaces (the same step Tab inserts) come off every line the
 * selection touches, or just the current line with nothing selected.
 * A leading tab counts as one step too. Lines with no indent are left
 * alone, and the selection shifts with the text it covered.
 * Pure: returns the new text and selection.
 */
function outdentSelection(text, start, end) {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  /* A selection ending exactly at a line start does not touch that line. */
  const effectiveEnd = end > start && text[end - 1] === "\n" ? end - 1 : end;
  let lineEnd = text.indexOf("\n", effectiveEnd);
  if (lineEnd === -1) lineEnd = text.length;
  const lines = text.slice(lineStart, lineEnd).split("\n");
  const removals = lines.map((l) => (l.startsWith("\t") ? 1 : Math.min(2, l.match(/^ */)[0].length)));
  const next = lines.map((l, i) => l.slice(removals[i])).join("\n");
  /* Only indent actually before the selection end shifts it: a caret
     sitting inside the last line's indent clamps to that line's start. */
  const last = lines.length - 1;
  const lastLineStart = lineStart + lines.slice(0, last).reduce((sum, l) => sum + l.length + 1, 0);
  const countedLast = end > effectiveEnd ? removals[last] : Math.min(removals[last], effectiveEnd - lastLineStart);
  const removedBeforeEnd = removals.slice(0, last).reduce((sum, n) => sum + n, 0) + countedLast;
  return {
    value: text.slice(0, lineStart) + next + text.slice(lineEnd),
    start: Math.max(lineStart, start - removals[0]),
    end: end - removedBeforeEnd,
  };
}
/*
 * Ctrl/Cmd+Alt+1 to Ctrl/Cmd+Alt+6 set the touched lines as headings
 * of that level: an existing heading marker is replaced rather than
 * stacked, and pressing the same level again (when every touched
 * non-empty line is already that level) strips the markers back to
 * plain text. With nothing selected it heads the current line.
 * Blank lines are left alone, and a "#tag" with no space after the
 * hashes is not a heading, so it gains a marker like plain text.
 * Pure: returns the new text and a selection covering the touched lines.
 */
function headingSelection(text, start, end, level) {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  /* A selection ending exactly at a line start does not touch that line. */
  const effectiveEnd = end > start && text[end - 1] === "\n" ? end - 1 : end;
  let lineEnd = text.indexOf("\n", effectiveEnd);
  if (lineEnd === -1) lineEnd = text.length;
  const block = text.slice(lineStart, lineEnd);
  const lines = block.split("\n");
  const marker = "#".repeat(level) + " ";
  const headed = lines.every((l) => l.trim() === "" || l.startsWith(marker));
  const next = lines.map((l) => {
    if (l.trim() === "") return l;
    const content = l.replace(/^#{1,6}\s+/, "");
    return headed ? content : marker + content;
  }).join("\n");
  return {
    value: text.slice(0, lineStart) + next + text.slice(lineEnd),
    start: lineStart,
    end: lineStart + next.length,
  };
}
$("editor").addEventListener("keydown", (e) => {
  /* Alt+digit can type a special character on some layouts, so match
     the physical key too. */
  if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey &&
      /^Digit[1-6]$/.test(e.code || "")) {
    e.preventDefault();
    const ta = $("editor");
    const next = headingSelection(ta.value, ta.selectionStart, ta.selectionEnd,
      Number(e.code.slice("Digit".length)));
    ta.value = next.value;
    ta.selectionStart = next.start;
    ta.selectionEnd = next.end;
    touch();
    return;
  }
  /* Shift+9 is "(" on many layouts, so match the physical key too. */
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === "(" || e.key === "9" || e.code === "Digit9")) {
    e.preventDefault();
    const ta = $("editor");
    const next = taskListSelection(ta.value, ta.selectionStart, ta.selectionEnd);
    ta.value = next.value;
    ta.selectionStart = next.start;
    ta.selectionEnd = next.end;
    touch();
    return;
  }
  /* Shift+7 is "&" on many layouts, so match the physical key too. */
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === "&" || e.key === "7" || e.code === "Digit7")) {
    e.preventDefault();
    const ta = $("editor");
    const next = orderedListSelection(ta.value, ta.selectionStart, ta.selectionEnd);
    ta.value = next.value;
    ta.selectionStart = next.start;
    ta.selectionEnd = next.end;
    touch();
    return;
  }
  /* Shift+8 is "*" on many layouts, so match the physical key too. */
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === "*" || e.key === "8" || e.code === "Digit8")) {
    e.preventDefault();
    const ta = $("editor");
    const next = listSelection(ta.value, ta.selectionStart, ta.selectionEnd);
    ta.value = next.value;
    ta.selectionStart = next.start;
    ta.selectionEnd = next.end;
    touch();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === "q" || e.key === "Q")) {
    e.preventDefault();
    const ta = $("editor");
    const next = quoteSelection(ta.value, ta.selectionStart, ta.selectionEnd);
    ta.value = next.value;
    ta.selectionStart = next.start;
    ta.selectionEnd = next.end;
    touch();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "k" || e.key === "K")) {
    e.preventDefault();
    const ta = $("editor");
    const next = makeLinkSelection(ta.value, ta.selectionStart, ta.selectionEnd);
    ta.value = next.value;
    ta.selectionStart = next.start;
    ta.selectionEnd = next.end;
    touch();
    return;
  }
  /* Strikethrough and highlight need Shift too, so plain Ctrl/Cmd+X
     stays Cut and plain Ctrl/Cmd+H stays browser history. */
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "b" || e.key === "B" || e.key === "i" || e.key === "I" || e.key === "`" || (e.shiftKey && (e.key === "x" || e.key === "X" || e.key === "h" || e.key === "H")))) {
    e.preventDefault();
    const ta = $("editor");
    const marker = (e.key === "b" || e.key === "B") ? "**" : (e.key === "`" ? "`" : ((e.key === "x" || e.key === "X") ? "~~" : ((e.key === "h" || e.key === "H") ? "==" : "*")));
    const next = wrapSelection(ta.value, ta.selectionStart, ta.selectionEnd, marker);
    ta.value = next.value;
    ta.selectionStart = next.start;
    ta.selectionEnd = next.end;
    touch();
    return;
  }
  if (e.key !== "Tab") return;
  e.preventDefault();
  const ta = $("editor");
  if (e.shiftKey) {
    const next = outdentSelection(ta.value, ta.selectionStart, ta.selectionEnd);
    if (next.value !== ta.value) {
      ta.value = next.value;
      ta.selectionStart = next.start;
      ta.selectionEnd = next.end;
      touch();
    }
    return;
  }
  const start = ta.selectionStart, end = ta.selectionEnd;
  ta.value = ta.value.slice(0, start) + "  " + ta.value.slice(end);
  ta.selectionStart = ta.selectionEnd = start + 2;
  touch();
});
$("search").addEventListener("input", renderList);
/* Esc in the search box clears the search and tag filter — same as the ✕ button. */
$("search").addEventListener("keydown", (e) => {
  if (e.key === "Escape") clearSearchFilter();
});
/*
 * Keyboard shortcut: press N anywhere except while typing in a field to
 * open a fresh note, so starting a note never needs the mouse. Ctrl/Cmd/
 * Alt+N are left alone for the browser, and Esc in the title box leaves
 * it again (the editor keeps focus for writing).
 */
function isTypingTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || "").toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable === true;
}
function newNoteShortcut(event) {
  if (!event || (event.key !== "n" && event.key !== "N")) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  return !isTypingTarget(event.target);
}
/*
 * Same idea for the theme: press T anywhere except while typing to flip
 * the whole UI between dark and light, so switching themes never needs
 * the mouse either. Ctrl/Cmd/Alt+T are left alone for the browser
 * (reopen closed tab).
 */
/*
 * Same idea for search: press / anywhere except while typing to jump to
 * the search box, so filtering the vault never needs the mouse either.
 * Ctrl/Cmd/Alt+/ are left alone for the browser.
 */
function searchShortcut(event) {
  if (!event || event.key !== "/") return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  return !isTypingTarget(event.target);
}
function themeShortcut(event) {
  if (!event || (event.key !== "t" && event.key !== "T")) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  return !isTypingTarget(event.target);
}
document.addEventListener("keydown", (e) => {
  if (newNoteShortcut(e)) {
    e.preventDefault();
    createNewNote();
    return;
  }
  if (searchShortcut(e)) {
    e.preventDefault();
    const search = $("search");
    search.scrollIntoView({ block: "nearest" });
    search.focus();
    return;
  }
  if (themeShortcut(e)) {
    e.preventDefault();
    toggleTheme();
  }
});
$("noteTitle").addEventListener("keydown", (e) => {
  if (e.key === "Escape") $("noteTitle").blur();
});
/*
 * Clear the search and tag filter in one click — the empty-list message
 * tells users to clear the filter, but the search box had no button for
 * it (only the tag bar's ✕ clear covered tags).
 */
function clearSearchFilter() {
  $("search").value = "";
  activeTag = null;
  renderList(); renderTagFilter();
}
$("clearSearchBtn").addEventListener("click", clearSearchFilter);
/* Sort picker: remembered across visits; re-renders the list on change. */
$("sortSelect").value = sortMode;
$("sortSelect").addEventListener("change", () => {
  sortMode = SORTS[$("sortSelect").value] ? $("sortSelect").value : "updated";
  try { localStorage.setItem(SORT_KEY, sortMode); } catch { /* private mode */ }
  renderList();
});
$("tagInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === ",") {
    e.preventDefault();
    addTag($("tagInput").value);
    $("tagInput").value = "";
  }
});

/*
 * The welcome note is for the very first visit only. It used to be
 * re-created on every load while the vault was empty — so deleting
 * every note and coming back resurrected it. A seeded flag records
 * that the first visit already happened; an empty vault after that
 * stays empty, as the empty-list message already says.
 */
if (!notes.length) {
  let seeded = false;
  try { seeded = localStorage.getItem(SEEDED_KEY) === "1"; } catch { /* fall through */ }
  if (!seeded) {
    notes = [{ id: Date.now(), title: "Welcome", tags: ["welcome"], pinned: false, deleted: false, deletedAt: null, created: Date.now(), updated: Date.now(),
      body: "# Welcome to NoteVault\n\nWrite **markdown** on the left, see it *live* on the right.\n\n- Create notes\n- Search instantly\n- Tag notes and filter by tag\n- Everything stays in your browser" }];
    activeId = notes[0].id; save();
    try { localStorage.setItem(SEEDED_KEY, "1"); } catch { /* private mode */ }
  }
}
applyTheme();
renderAll();
