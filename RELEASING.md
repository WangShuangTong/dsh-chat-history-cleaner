# Releasing

This repository targets public distribution through a GitHub Release tarball and the awesome-dsh-plugin catalog. It does not require npm.

## 1. Prepare

1. Replace every `__OWNER__` and `__REPO__` placeholder in `README.md`, `README.en.md`, `package.json`, and `community/awesome-dsh-plugin.yml`.
2. Confirm the copyright line in `LICENSE`.
3. Run `pnpm run check`.

## 2. Publish the repository

```sh
git init -b main
git add .
git commit -m "feat: recoverable DSH chat history cleaner"
gh repo create <owner>/<repo> --public --source . --remote origin --push
gh repo edit --add-topic dsh-plugin --add-topic deepseek-harness
```

## 3. Publish the release

```sh
pnpm run check
pnpm pack
cp dsh-chat-history-cleaner-0.1.0.tgz dsh-chat-history-cleaner.tgz
gh release create v0.1.0 dsh-chat-history-cleaner.tgz \
  --title "dsh-chat-history-cleaner 0.1.0" \
  --notes "Recoverable DSH chat history cleanup with per-project filtering, restore, and permanent purge."
```

The asset name is deliberately version-free so `latest/download/` keeps working:

```text
https://github.com/<owner>/<repo>/releases/latest/download/dsh-chat-history-cleaner.tgz
```

## 4. Community catalog

The community catalog requires the repository to be at least one day old.

1. Fork `awesome-dsh-plugin/awesome-dsh-plugin`.
2. Add `data/plugins/<owner>__<repo>.yml` using `community/awesome-dsh-plugin.yml`.
3. Open one PR with only that entry file (the catalog allows at most three entries per PR).
4. Keep the `dsh-plugin` topic on the repository.

CI verifies the `dsh.bundle` manifest, the repository age, and the YAML shape. The `tarball:` field points at the version-free Release asset, so future releases keep working without editing the entry.
