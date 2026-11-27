# dsh-chat-history-cleaner

A DSH plugin that deletes chat history safely: a Session menu action for one conversation, and a Settings → Session history page for project-scoped bulk cleanup. Deleted sessions move to a recoverable trash first; permanent deletion is a separate action.

[中文 README](README.md)

## Features

- **Session menu**: right-click / “…” → **Delete session…** → move to trash.
- **Find by title and resume**: the Settings → Session history search box matches session titles within the selected project. It includes open, running, and archived sessions; **Open** returns to that conversation, restoring an archived session first when needed.
- **Settings → Session history**:
  - filter by project (all projects, each project, no project directory);
  - search by title, filter by deletable / archived / blocked, sort by updated / size / title;
  - select many sessions and move them to trash;
  - restore or permanently delete trash entries, including emptying the trash.
- **Deletable by default**: open/running sessions appear under “All” or “Blocked”; deleting one explains why instead of opening a confirmation that cannot succeed.
- **Recoverable trash** under `~/.dsh/trash/chat-history/`; restore moves the session back to its project directory.
- **Safety**: running or open sessions and subagent sessions are refused; deleting a parent moves its subagent descendants into the same trash entry.
- **Local only**: the Host routes use a per-process random token; no external service.

## Install

Requires DSH 0.2.2-rc.1 or a later 0.2.x. The release tarball is prebuilt.

### Plugin page

Open DSH → Settings → Plugins → **Add plugin** and paste:

```text
https://github.com/WangShuangTong/dsh-chat-history-cleaner/releases/latest/download/dsh-chat-history-cleaner.tgz
```

### CLI

```sh
dsh plugin --profile <profile> add https://github.com/WangShuangTong/dsh-chat-history-cleaner/releases/latest/download/dsh-chat-history-cleaner.tgz
```

### From source

```sh
git clone https://github.com/WangShuangTong/dsh-chat-history-cleaner.git
cd dsh-chat-history-cleaner
pnpm install
pnpm run check
```

Then add the absolute directory from the plugin page, or `dsh plugin --profile <profile> add /absolute/path/to/dsh-chat-history-cleaner`. Requires Node 24 and pnpm.

## Usage

- **One session**: Session row menu → “Delete session…“ → “Move to trash”.
- **Find by title and resume**: Settings → Session history → select a project → type in the title search box; **Open** returns to that session. Search includes open, running, and archived sessions; an archived session is restored before opening.
- **By project**: the project dropdown scopes the list, filter counts, and batch delete to that project.
- **Recover or purge**: Settings → Session history → Trash.
- Sessions still held open by the Desktop Host cannot be deleted; switch away/close them or restart Desktop. Running turns must finish or stop first.

## Configuration

Override the row in the profile's `cordis.patch.yml` (a patch replaces the whole config, so keep every key):

```yaml
- id: chat-history-cleaner
  config:
    debug: false
    maxBatch: 200
    toastMs: 4000
    # trashDir: /absolute/trash/directory
```

| Key | Default | Meaning |
|---|---|---|
| `debug` | `false` | Client diagnostics |
| `maxBatch` | `200` | Maximum sessions / trash entries per request |
| `toastMs` | `4000` | Toast lifetime in milliseconds |
| `trashDir` | `<DSH home>/trash/chat-history` | Absolute trash root; must not overlap the sessions root |

## Security and limits

- Only the shipped JSONL persistence backend is supported; other backends return `unsupported-storage`.
- The plugin validates the stored-session catalog and the real artifact path, moves only the session directory, and rejects symlinks/junctions and path traversal.
- Batch moves roll back on failure; trash metadata is written atomically.
- Open/running sessions and subagent sessions cannot be deleted directly.
- Projection caches are derived data and are not restored; they rebuild on the next cold read.
- The UI copy is fixed at page load; reload after switching the interface language.
- Trash cleanup is manual; empty it when you no longer need the entries.

## Development

```sh
pnpm install
pnpm run typecheck
pnpm run test
pnpm run build
pnpm run check
```

See [README.md](README.md) for the source layout.

## License

[MIT](LICENSE)
