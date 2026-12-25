#!/bin/bash
# Puts Focus into an Obsidian vault.
#
#   tools/install.sh "<path to the vault>"            the newest release
#   tools/install.sh --build "<path to the vault>"    this folder as it is now, to try a change
#
# This folder can hold work that is not finished, so nobody gets it without asking for it. The vault's
# path can also come from OBSIDIAN_VAULT. Focus's saved settings in the vault are left alone.
set -euo pipefail

release="https://github.com/Sol-Cartographer/planner/releases/latest/download"
files=(main.js manifest.json styles.css)
root="$(cd "$(dirname "$0")/.." && pwd)"

builds=false
if [ "${1:-}" = "--build" ]; then
  builds=true
  shift
fi
vault="${1:-${OBSIDIAN_VAULT:-}}"

if [ -z "$vault" ]; then
  echo "Usage: tools/install.sh [--build] \"<path to the vault>\"" >&2
  exit 1
fi
# A folder that is not there is said so, with its name in brackets: a vault's
# name can end in a space, which is invisible otherwise.
if [ ! -d "$vault" ]; then
  echo "No such folder: [$vault]" >&2
  echo "Check the name exactly, including any space at its end." >&2
  exit 1
fi
if [ ! -d "$vault/.obsidian" ]; then
  echo "Not an Obsidian vault (no .obsidian folder): $vault" >&2
  exit 1
fi

# All three files are there before the first one goes into the vault, so that it never holds half of a version.
if $builds; then
  (cd "$root" && npm run build --silent)
  from="$root/build/plugin"
  version="as it is in this folder ($(git -C "$root" describe --tags --dirty))"
else
  from="$(mktemp -d)"
  trap 'rm -rf "$from"' EXIT
  for file in "${files[@]}"; do
    if ! curl --fail --silent --show-error --location --output "$from/$file" "$release/$file"; then
      echo "The newest release could not be fetched, so nothing was changed." >&2
      exit 1
    fi
  done
  version="$(node -p 'require(process.argv[1]).version' "$from/manifest.json")"
fi

destination="$vault/.obsidian/plugins/$(node -p 'require(process.argv[1]).id' "$from/manifest.json")"
mkdir -p "$destination"
for file in "${files[@]}"; do
  cp "$from/$file" "$destination/"
done

echo "Focus $version is now in: $destination"
echo "Quit Obsidian and open it again, because it goes on running the copy it has loaded."
echo "The first time, turn Focus on under Settings, Community plugins."
