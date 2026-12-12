# Glance help

Glance is a local Markdown reader. It opens one file at a time, or a folder with
a browsable tree, and renders the document without sending it anywhere.

## Get new versions

Use **Help > Get New Versions** to open the
[Glance website](https://glance.niranjans.tech/) in your browser and download a
new version.

## Open something

- Use **File > Open File...** (`Ctrl/Cmd+O`) to pick one or more Markdown files.
- Use **File > Open Folder...** (`Ctrl/Cmd+Shift+E`) to open a project folder.
- Drag a file or folder anywhere onto the window.
- On Windows, right-click a Markdown file and choose **Open with Glance**, or
  drop a file or folder onto the Glance icon. If Glance is already open, the
  path opens in the existing window.
- Click a file in the sidebar, or follow a relative link inside a document.

When a folder opens, its root `README.md` is shown automatically if it has one.
The sidebar lists the folder's Markdown and text files. Folders with no README
open with an empty reading pane until you choose a file.

## Move around

- The sidebar holds the folder tree, or the files opened during this session.
  Opened files keep an `x` in either view; use it to close the file from the
  session without closing the window. While **View > Reopen Last Folder** is on,
  Glance remembers the last document and opened files for the next launch.
- **View > Back** and **View > Forward** move through the documents opened in
  this session.
- The contents rail follows the headings in the open document. Click an entry
  to jump to it. Use **View > Table of Contents** or `Ctrl/Cmd+Shift+O` to turn
  the rail on and off.
- **View > Switch to File** (`Ctrl/Cmd+1` through `Ctrl/Cmd+9`) opens the nth
  file in the sidebar. The most recently opened files come first.

## Find and search

- `Ctrl/Cmd+F` finds text in the open document. Press `Enter` for the next
  match and `Shift+Enter` for the previous one. `Aa` matches case.
- `Ctrl/Cmd+Shift+F` searches the open folder, or the files opened this session
  when no folder is open. Click a result to open it at the matching line.

## Quick Open

Use **View > Quick Open** or `Ctrl/Cmd+P` to find a Markdown file by its path.
Type a few letters, such as `inst` for `install.md`. Letters match in order,
without regard to case; spaces separate terms, so `api auth` can find
`docs/api/auth.md`. Each result shows its filename and folder to distinguish
files with the same name. Up and Down move through the results and wrap at
the ends. Press `Enter` or click a result to open it.

An empty query shows recently opened files first, then the remaining files
alphabetically. Up to 50 results appear. Press `Esc` to close and restore
focus, or click outside to return to the document.

Folder mode searches the cached tree of `.md`, `.markdown`, and `.mdown`
files. Hidden files and folders, `node_modules`, `dist`, `build`, and symlinks
are excluded. With live reload enabled, additions, renames, and deletions
update the list automatically. Without a folder open, Quick Open lists
Markdown files from the session and recent files; open a folder to search
its full tree.

## Open in an editor (Windows)

Glance is read-only. Use **File > Open in Editor** or `Ctrl+E` to open the
current file in your code editor while keeping Glance open. The File menu
shows the chosen or detected editor's name. This action is disabled when no
file is open.

On first use, Glance checks standard install locations for VS Code, Cursor,
VS Code Insiders, VSCodium, Sublime Text, and Notepad++, in that order. If
none is found, it uses Notepad. It remembers the detected editor and checks
again if that executable disappears.

Use **File > Choose Editor...** to select an existing `.exe` file. Your choice
is saved between launches. **File > Use Detected Editor** restores automatic
selection. If a chosen executable is moved or removed, Glance falls back to
automatic detection.

VS Code, Cursor, Insiders, VSCodium, Sublime Text, and Notepad++ open at the
source line of the heading highlighted in the contents rail. At the top of
the document, or when no contents heading is active, Glance requests line 1.
Notepad and other custom editors receive just the file path.

Save your edits in the editor to see them in Glance with **View > Live Reload**
enabled. Glance keeps its reading position. **File > Show in Explorer** reveals
the current file, and **File > Copy File Path** copies its full path. These
actions also require an open file. `Ctrl+Shift+E` remains Open Folder.

## Export and print (Windows)

Use **File > Export as PDF...** or **File > Export as HTML...** to save the
current document. The native save dialog starts in the last successful export
folder, or the document's folder on first use. **File > Print...**
(`Ctrl+Alt+P`) opens the native print dialog. These actions require an open
document. `Ctrl+P` still opens Quick Open.

PDF and printed output always use the light palette, with only the document
visible. Code wraps on paper, and external links include their URLs unless
the link text already shows them. PDFs use A4, or Letter for an en-US or en-CA
locale, with the filename and page numbers in the footer. Heading bookmarks
and tagged PDF output are enabled.

HTML export is one file with no JavaScript. It includes its reading and print
styles, uses the system light or dark preference, and embeds the bundled
reading fonts when they fit the size budget. Math assets are included only
when needed. Diagrams have separate light and dark images; print uses light.
Links within the document still work. Relative links to other files become
plain text because those documents are not included.

Local images are embedded up to 5 MB each and 25 MB total. Missing, unsupported,
or oversized images keep their alt text, with a note in the export summary.
Remote HTTPS images remain references in HTML, so they need a connection to
appear. Glance does not fetch remote images for export or print; PDFs and
printed pages use their alt text instead.

The completion notice offers **show in folder** and **dismiss** and disappears
after a few seconds. Exporting uses a separate snapshot, leaving the reading
position, theme, and contents rail unchanged. If a save fails, the notice
explains the error and Glance leaves no partial output file.

## Appearance

- `Ctrl/Cmd+T` switches between the light and dark themes. The first launch
  follows the operating system; after that, Glance remembers your choice.
- `Ctrl/Cmd+B` hides or shows the sidebar.
- `F11` toggles full screen.

## Reading controls (Windows)

**View > Reading** changes the document without resizing the sidebar, header,
contents rail, search fields, or notices.

- **Larger Text** (`Ctrl+=` or `Ctrl+Plus`) and **Smaller Text** (`Ctrl+-`)
  change text size in 10% steps, from 80% to 200%. `Ctrl+0` resets it to 100%.
  Hold `Ctrl` and use the mouse wheel over the reading pane for the same
  control. Over a Mermaid diagram, this gesture keeps its diagram-only zoom.
  A brief notice shows the new percentage.
- **Width** offers Narrow (600px), Default (720px), Wide (920px), and Full.
  Full uses the available pane with 48px side padding. Smaller windows constrain
  the column to the space available. Wide code and tables still scroll inside
  their containers.
- **Line Spacing** offers Compact (1.5), Default (1.65), and Relaxed (1.85) for
  prose. Headings, code, and tables keep their own spacing.

Text size, width, and line spacing are saved for the next launch. **Reset
Reading Settings** restores their defaults and exits focus mode. These
controls replace the old window-wide zoom shortcuts. Print and export always
use their own default size, width, and spacing.

**View > Focus Mode** (`Ctrl+Alt+F`) hides the sidebar, header, and contents
rail. Quick Open, find, search, history, theme, and reading shortcuts still
work. Search opens over the document while focus mode is active. `Esc` closes
an open search, find, Quick Open, help, or temporary notice first; when none
is open, it exits focus mode. The sidebar and contents preference return to
their previous states. Focus mode resets when Glance is launched again.

Reading changes retain the block at the top of the viewport, including when
images above it load later. Width changes refit diagrams without rendering
them again, and text-size changes also scale math and diagrams.

## Live reload

When **View > Live Reload** is on, Glance watches the open file and redraws it
after each save. Scroll position is kept when it still makes sense. The tree
also refreshes when files are added, renamed, or removed in an open folder.
Turn live reload off in the View menu if you prefer to refresh manually with
`Ctrl/Cmd+R`.

## Rendering

Glance handles standard Markdown plus the GitHub-style features below.

### Code

Fenced code blocks are syntax highlighted. Hover a block, or press `Tab` until
its **copy** control is focused, then press `Enter` to copy the original source.
The control briefly changes to **copied**.

### Mermaid diagrams

Use a fenced block marked `mermaid`:

```mermaid
flowchart LR
  A[Open a file] --> B[Read it]
```

Diagrams render locally and follow the light or dark theme. Use **zoom in**
and **zoom out** above a diagram to change its size without resizing the text.
**fit** fits its width to the reading pane; **reset** returns to 100%.
Hold `Ctrl` while using the mouse wheel, or pinch on a precision touchpad, to
zoom around the pointer. Click and drag to pan a large diagram; ordinary wheel
and two-finger scrolling also move through it without changing the zoom.
Large diagrams scroll horizontally and vertically inside their frame. The
zoom level is kept during theme changes and live reload when the diagram's
source is unchanged. Zoom controls do not appear in exports or print.
If a diagram cannot be rendered, Glance leaves the
original Mermaid source visible with a quiet notice instead of breaking the
page. Mermaid blocks do not get a copy control.

### Math

Inline math uses `$...$` and display math uses `$$...$$`. Currency such as
`$5 and $10` stays ordinary text. Invalid expressions remain visible in a muted
monospace style, and long display equations scroll horizontally.

### Alerts

Start a blockquote with one of GitHub's alert markers:

- `[!NOTE]`
- `[!TIP]`
- `[!IMPORTANT]`
- `[!WARNING]`
- `[!CAUTION]`

The marker becomes a small lowercase label beside the quote. A blockquote
without a marker remains a normal quote.

### Footnotes

Write a reference with `[^1]` and define it later with `[^1]: The note.` The
same convention works for IDs such as `[^setup]`. Clicking a reference jumps to
the note, and the **back** link returns to the reference.

### Emoji

Emoji shortcodes such as `:warning:`, `:rocket:`, and `:sparkles:` render as
Unicode characters. Shortcodes inside code blocks are left alone.

## Images and links

Relative images are read from the open file's folder and displayed in the
document. A leading slash starts at the folder root. Images outside the opened
folder are not served.

Relative Markdown links open other documents in the app when they stay inside
the open folder. Web links open in your default browser. Other files are handed
to their usual desktop application.

## Supported files

Glance opens `.md`, `.markdown`, `.mdown`, and `.txt` files. The Windows
installer registers the three Markdown extensions for **Open with Glance**;
`.txt` files can still be opened from inside the app. A single file's folder
becomes the boundary for its relative images and links; a folder stays the
boundary while it is open.

## Keyboard shortcuts

| Action | Shortcut |
|---|---|
| Open file | `Ctrl/Cmd+O` |
| Open folder | `Ctrl/Cmd+Shift+E` |
| Quick Open | `Ctrl/Cmd+P` |
| Open in Editor (Windows) | `Ctrl+E` |
| Print (Windows) | `Ctrl+Alt+P` |
| Find in document | `Ctrl/Cmd+F` |
| Search files | `Ctrl/Cmd+Shift+F` |
| Back / forward | `Alt+Left` / `Alt+Right` (macOS: `Cmd+[` / `Cmd+]`) |
| Toggle sidebar | `Ctrl/Cmd+B` |
| Toggle theme | `Ctrl/Cmd+T` |
| Toggle contents | `Ctrl/Cmd+Shift+O` |
| Toggle live reload | `Ctrl/Cmd+Shift+L` |
| Switch to the nth file | `Ctrl/Cmd+1` through `Ctrl/Cmd+9` |
| Larger / smaller / reset text (Windows) | `Ctrl+=` or `Ctrl+Plus` / `Ctrl+-` / `Ctrl+0` |
| Focus mode (Windows) | `Ctrl+Alt+F` |
| Reload the app | `Ctrl/Cmd+R` |
| Full screen | `F11` |
| Help | `F1` |

## Frontmatter and docs folders

YAML frontmatter starts with `---` on the first line and ends with `---` or
`...`. Glance shows a quiet summary of the title, date, and up to three tags.
Click the summary, or focus it and press Enter, to show all values. Long values
have a **show more** action. The expanded preference is remembered. Find can
expand metadata temporarily while its current match is inside the block.

The frontmatter title appears with the filename in the window title. Quick Open
also matches titles and tags, after filename matches. Folder search includes the
original frontmatter text. Invalid YAML appears as a code block with a notice.
Frontmatter is limited to 32KB; custom YAML tags and anchors are not accepted.
Unclosed blocks, TOML, and JSON are treated as ordinary document content.

At the bottom of a folder-mode document, **linked from** lists other Markdown
files linking to it. A repeated source shows its link count. Click a row to open
the source at the link line; Back returns to the document you were reading.
There is no backlinks section for single-file mode or files with no backlinks.

Use **Tools > Check Links** (`Ctrl+Alt+L`) for the **links** sidebar view. It checks
local Markdown links, anchors, images, path casing, and directories without a
README. Paths outside the open root are reported without being read. External
URLs are never requested. Use Up/Down and Enter to navigate results, **copy
report** for a plain text report, and Esc to return to the document.

The index shares the folder tree's exclusions and refreshes with live reload.
It caches unchanged documents and skips unreadable files or files over 2MB.
Single-file mode checks only the open document's outgoing links; target headings
inside its allowed directory are checked on demand. A target that cannot be
indexed due to exclusions or size is not checked for heading validity.

Backlinks are excluded from print and export. Frontmatter does not print;
HTML/PDF export includes a small title/date/tags block when title or date exists.

## Troubleshooting

- **Could not open the editor.** Use **File > Use Detected Editor** to retry
  detection, or **File > Choose Editor...** to select an installed editor's
  executable. Glance never uses the Markdown file's default app for this action.
- **Quick Open cannot find a file.** Open its containing folder, check the
  supported Markdown extensions and exclusions above, and enable live reload
  if the file was recently added or renamed.
- **A diagram shows its source instead of drawing.** The Mermaid syntax is
  invalid or uses something the strict renderer cannot draw. The notice names
  the fallback; fix the source and save.
- **Math appears muted instead of rendered.** The expression is invalid, or it
  uses a command Glance does not allow. Currency is not treated as math.
- **A relative image or link does not open.** It points outside the open folder
  or the file no longer exists. Reopen the containing folder and try again.
- **The document did not update after a save.** Check that **View > Live
  Reload** is on, then use `Ctrl/Cmd+R` once.
- **The folder tree is stale.** It refreshes after a short delay when files
  change. Use **File > Open Folder...** again if a network drive did not report
  the change.
- **Open with Glance is missing.** Reinstall a Windows build from 0.1.3 or
  later; development launches do not register file associations. Windows can
  still ask which app to use the first time, so choose Glance there.
- **Open with lists Electron instead of Glance.** Reinstall the 0.1.3 Windows
  build. It writes Glance into the executable's product metadata and removes the
  old `electron.exe` entry left by development launches.

## Privacy

Glance reads local files only. Rendered HTML is sanitized, external links are
handed to your browser, and the app does not fetch remote assets. Mermaid,
KaTeX, fonts, and the other rendering libraries are bundled with the app.
