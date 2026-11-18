# Security

This plugin deletes local DSH session data. Treat it like any other local file-management tool: it runs with the same operating-system permissions as the DSH Host that loads it.

## Scope

- No network requests are made by the plugin. The Host exposes four local routes under `/dsh-chat-history`; each requires a per-process random token injected into the page.
- Deletion moves a session directory into the user's trash root first; permanent deletion only acts on entries already in that trash.
- Running/open sessions and subagent sessions are refused. Symlinks and path traversal are rejected.
- The plugin does not send session content, titles, paths, or tokens to any external service.

## Reporting

Open a private GitHub Security Advisory on the repository:

`Security` → `Advisories` → `Report a vulnerability`

Please include the version, the operating system, and the exact action that triggered the issue. Do not attach real session logs; a redacted description or synthetic fixture is enough.
