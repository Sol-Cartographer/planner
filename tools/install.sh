#!/bin/bash
# Builds Focus and copies it into an Obsidian vault's plugin folder.
#
#   tools/install.sh "<path to the vault>"
#
# The vault path can also come from OBSIDIAN_VAULT. Only main.js, manifest.json
# and styles.css are copied, so the plugin's saved settings in the vault are
# left alone. Run it again after any change to update the installed copy.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
vault="${1:-${OBSIDIAN_VAULT:-}}"

if [ -z "$vault" ]; then
  echo "Usage: tools/install.sh \"<path to the vault>\"" >&2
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

# The plugin's name is said once, in manifest.json.
id="$(node -p "JSON.parse(require('fs').readFileSync('$root/manifest.json', 'utf8')).id")"
destination="$vault/.obsidian/plugins/$id"

(cd "$root" && npm run build --silent)
mkdir -p "$destination"
cp "$root/build/plugin/main.js" "$root/build/plugin/manifest.json" "$root/build/plugin/styles.css" "$destination/"

echo "Installed into: $destination"
echo "In Obsidian: Settings, Community plugins, turn on Focus (reload the app if it was already on)."
