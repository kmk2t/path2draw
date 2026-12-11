#!/usr/bin/env bash
set -u

root=${CLAUDE_PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}
data=${CLAUDE_PLUGIN_DATA:-${XDG_CACHE_HOME:-$HOME/.cache}/rakugaki}
mkdir -p "$data" 2>/dev/null || exit 0
log=$data/ensure-p2d.log
lock=$data/ensure-p2d.lock
checked=$data/ensure-p2d.checked
package=path2draw
registry=https://registry.npmjs.org/
semver='^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'
latest_lookup_interval_minutes=60

say() { printf '%s %s\n' "$(date '+%Y-%m-%dT%H:%M:%S%z')" "$*" >> "$log" 2>/dev/null; }

follow_latest=false
pinned=$(sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$root/.claude-plugin/plugin.json" 2>/dev/null | head -n 1)
if [ -z "$pinned" ]; then
  follow_latest=true
elif ! [[ "$pinned" =~ $semver ]]; then
  say "the version in $root/.claude-plugin/plugin.json is not valid ($pinned); nothing to do"
  exit 0
fi

have=$(p2d --version 2>/dev/null | head -n 1)
[ -n "$pinned" ] && [ "$have" = "$pinned" ] && exit 0
if [ "$follow_latest" = true ] && [ -n "$have" ] && [ -n "$(find "$checked" -maxdepth 0 -mmin "-$latest_lookup_interval_minutes" 2>/dev/null)" ]; then
  exit 0
fi

stale_lock_minutes=15
clear_stale_lock() {
  if [ -d "$lock" ] && [ -n "$(find "$lock" -maxdepth 0 -mmin "+$stale_lock_minutes" 2>/dev/null)" ]; then
    rmdir "$lock" 2>/dev/null
  fi
}

clear_stale_lock
if ! mkdir "$lock" 2>/dev/null; then
  say "another install is running; skipped"
  exit 0
fi

install() {
  # A folder without package.json: in a project, pnpm may refuse to run because of its packageManager.
  cd "$data" || return 0

  # pnpm only when its global bin folder is on PATH: otherwise it refuses, and p2d would not be found.
  local pm view pnpm_bin=
  if command -v pnpm > /dev/null 2>&1; then
    pnpm_bin=$(pnpm bin -g 2> /dev/null)
  fi
  if [ -n "$pnpm_bin" ] && [[ ":$PATH:" == *":$pnpm_bin:"* ]]; then
    pm=(pnpm add -g)
    view=(pnpm view)
  elif command -v npm > /dev/null 2>&1; then
    pm=(npm install -g)
    view=(npm view)
  else
    say "neither pnpm (with its global bin folder on PATH) nor npm is installed; not installed"
    return 0
  fi
  local npmjs_registry=("npm_config_registry=$registry")

  local target=$pinned
  if [ "$follow_latest" = true ]; then
    target=$(env "${npmjs_registry[@]}" "${view[@]}" "$package" version 2>> "$log" | tail -n 1)
    if ! [[ "$target" =~ $semver ]]; then
      say "could not read the latest version of $package (${target:-nothing}); not installed"
      return 0
    fi
    touch "$checked"
    if [ "$have" = "$target" ]; then
      say "p2d $have is the latest version; not installed again"
      return 0
    fi
  fi

  say "p2d is ${have:-not installed}; installing $package@$target"
  pm+=("$package@$target" --ignore-scripts)
  say "running: ${pm[*]}"
  env "${npmjs_registry[@]}" "${pm[@]}" >> "$log" 2>&1
  local code=$?
  if [ "$code" -ne 0 ]; then
    say "failed with exit code $code; the next session tries again"
    return 0
  fi
  hash -r
  say "installed; p2d --version: $(p2d --version 2>/dev/null | head -n 1)"
}

{
  install
  rmdir "$lock" 2> /dev/null
} < /dev/null > /dev/null 2>&1 &
disown 2>/dev/null
exit 0
