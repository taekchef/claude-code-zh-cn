#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PAYLOAD_BASE="${PREFLIGHT_BASE:-origin/main}"
SKIP_PAYLOAD_SOURCE=0
RUN_RELEASE_STATE=0
VERIFY_LEGACY=0

usage() {
  cat <<'EOF'
Usage: bash scripts/preflight.sh [--base <git-ref>] [--skip-payload-source] [--release-state] [--skip-release-state] [--verify-legacy]

Runs the local preflight suite. Tag/GitHub Release checks are opt-in because they
only make sense during maintainer release closeout.

Options:
  --verify-legacy        Recheck historical npm packages and translation sentinels
  --base <git-ref>       Base ref for payload/source guard. Default: origin/main
  --skip-payload-source  Skip the PR-diff payload/source guard, useful outside PR branches
  --release-state        Run tag/release checks for maintainer release closeout
  --skip-release-state   Keep release-state skipped; accepted for CI/backward compatibility
  -h, --help             Show this help
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --base)
      if [ "$#" -lt 2 ]; then
        echo "preflight: --base requires a git ref" >&2
        exit 2
      fi
      PAYLOAD_BASE="$2"
      shift 2
      ;;
    --skip-payload-source)
      SKIP_PAYLOAD_SOURCE=1
      shift
      ;;
    --verify-legacy)
      VERIFY_LEGACY=1
      shift
      ;;
    --release-state)
      RUN_RELEASE_STATE=1
      shift
      ;;
    --skip-release-state)
      RUN_RELEASE_STATE=0
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "preflight: unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

cd "$REPO_ROOT"

step() {
  printf '\n==> %s\n' "$1"
}

run() {
  printf ' '
  printf '+ %q' "$@"
  printf '\n'
  "$@"
}

TMP_DIR=""
cleanup() {
  if [ -n "$TMP_DIR" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT

step "No packaging artifacts committed (pack-staging/*.tgz)"
# 打包/下载残留（pack-staging/、*.tgz）绝不该进仓库
if git ls-files | grep -qE '(^|/)(pack-staging/|.*\.tgz$)'; then
  echo "  误提交了打包残留（pack-staging/ 或 *.tgz），请 git rm --cached 后重试：" >&2
  git ls-files | grep -E '(^|/)(pack-staging/|.*\.tgz$)' | sed 's/^/    /' >&2
  exit 1
fi

step "Shell syntax check"
run bash -n install.sh
run bash -n uninstall.sh
run bash -n doctor.sh
run bash -n install-remote.sh
run bash -n uninstall-remote.sh
run bash -n plugin/bin/doctor
run bash -n plugin/bin/claude-launcher
run bash -n plugin/hooks/session-start
run bash -n plugin/hooks/notification
run bash -n plugin/profile/claude-code-zh-cn.sh
run bash -n plugin/skill-i18n/translate-skills.sh

step "JavaScript syntax check"
run node --check bun-binary-io.js
run node --check plugin/bun-binary-io.js
run node --check plugin/patch-cli.js
run node --check plugin/hooks/notification.js
run node --check plugin/hooks/session-start.js
run node --check plugin/scripts/zh-cn-doctor.js
run node --check plugin/scripts/build-overlay.js
run node --check plugin/skills/zh-cn-setup/scripts/setup.js
run node --check scripts/check-payload-sources.js
run node --check scripts/check-pr-autoclose-keywords.js
run node --check scripts/check-support-boundary.js
run node --check scripts/check-translation-sentinels.js
run node --check scripts/generate-plugin-support-window.js
run node --check scripts/generate-support-matrix.js
run node --check scripts/version-patches.js
run node scripts/sync-patch-sets.js --check
run node --check scripts/generate-upstream-text-diff.js
run node --check scripts/install-json-helper.js
run node --check scripts/prepare-native-failure-handoff.js
run node --check scripts/prepare-native-release-closeout.js
run node --check scripts/promote-native-candidate.js
run node --check scripts/sync-doc-derived-counts.js
run node --check scripts/sync-readme-support-window.js
run node --check scripts/verify-release-state.js
run node --check scripts/verify-upstream-compat.js
run node --check scripts/verify-native-install.js
run node --check scripts/patch-bytecode.js
run node --check scripts/patch-aot.js
run node --check plugin/scripts/patch-bytecode.js
run node --check plugin/scripts/patch-aot.js
run node --check scripts/zh-cn-doctor.js
run node --check plugin/skill-i18n/scan.js
run node --check plugin/skill-i18n/translate.js
run node --check plugin/skill-i18n/apply.js
run node --check plugin/skill-i18n/restore.js
run node --check plugin/skill-i18n/lib/frontmatter.js
run node --check plugin/skill-i18n/lib/collect.js
run node --check plugin/skill-i18n/lib/cjk.js
run node --check plugin/skill-i18n/lib/cache.js
run node --check plugin/skill-i18n/lib/metadata.js

if [ "$SKIP_PAYLOAD_SOURCE" -eq 1 ]; then
  step "Check payload source edits"
  echo "Skipped by --skip-payload-source"
else
  step "Check payload source edits"
  run node scripts/check-payload-sources.js --base "$PAYLOAD_BASE"
fi

step "Check PR auto-close keywords"
run node scripts/check-pr-autoclose-keywords.js

step "Check support boundary"
run node scripts/check-support-boundary.js

step "Check plugin support window drift"
run node scripts/generate-plugin-support-window.js --write
run git diff --exit-code plugin/support-window.json

step "Run tests"
run node --test --test-concurrency=4 tests/*.test.js

if [ "$RUN_RELEASE_STATE" -eq 1 ]; then
  step "Verify release state"
  run node scripts/verify-release-state.js --github-repo taekchef/claude-code-zh-cn
else
  step "Verify release state"
  echo "Skipped by default; run with --release-state for maintainer release gate"
fi

if [ "$VERIFY_LEGACY" -eq 1 ]; then
  step "Recheck historical npm packages"
  TMP_DIR="$(mktemp -d)"
  # The generator runs the compatibility checks and propagates any verification failure.
  run node scripts/generate-support-matrix.js --packages-dir "$TMP_DIR/packages"
  sed -n '/^## Compatibility Matrix/,$p' docs/support-matrix.md

  step "Check translation sentinels"
  VERSION="$(node -e 'const config=require("./scripts/upstream-compat.config.json"); process.stdout.write(config.support.npm.stable.representatives.slice(-1)[0]);')"
  PACK_OUTPUT="$TMP_DIR/npm-pack-output.txt"
  printf '+ npm pack @anthropic-ai/claude-code@%s --silent\n' "$VERSION"
  if ! (cd "$TMP_DIR" && npm pack @anthropic-ai/claude-code@${VERSION} --silent --cache "$TMP_DIR/npm-cache" >"$PACK_OUTPUT"); then
    echo "preflight: npm pack failed for @anthropic-ai/claude-code@$VERSION" >&2
    exit 1
  fi
  TARBALL="$(tail -n 1 "$PACK_OUTPUT")"
  run tar -xzf "$TMP_DIR/$TARBALL" -C "$TMP_DIR"
  printf '+ node patch-cli.js %q cli-translations.json >/dev/null\n' "$TMP_DIR/package/cli.js"
  node patch-cli.js "$TMP_DIR/package/cli.js" cli-translations.json >/dev/null
  run node scripts/check-translation-sentinels.js "$TMP_DIR/package/cli.js"
else
  step "Check support matrix against recorded npm results (no historical downloads)"
  run node scripts/generate-support-matrix.js --recorded
fi
run git diff --exit-code docs/support-matrix.md

step "Check README support window drift"
run node scripts/sync-readme-support-window.js --check

step "Check doc derived counts"
run node scripts/sync-doc-derived-counts.js --check

printf '\npreflight: OK\n'
