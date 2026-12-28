#!/bin/bash
# Puts Focus onto the iPhone that is connected to this Mac, and opens it; `npm run phone` does the same. It takes Xcode 27, and
# XcodeGen (`brew install xcodegen`). Where it takes a person, it says what to do and ends, to be run again after that.
#
# A free Apple Account is enough. What is signed with one opens for seven days, and every run begins them anew:
# https://developer.apple.com/help/account/basics/about-your-developer-account
set -euo pipefail
cd "$(dirname "$0")/.."
. ios/xcode.sh

signing=ios/signing.xcconfig
app=build/ios/xcode/Build/Products/Debug-iphoneos/Focus.app
said=build/ios/phone.txt # by the tool that ran last
mkdir -p build/ios

stop() {
  echo "$1" >&2
  exit 1
}

quietly() { "$@" >"$said" 2>&1; }

says() { grep -qiE "$1" "$said"; }

# Apple's tools talk to programmers. This is what the person can do about it.
explain() {
  if says 'developer mode'; then
    stop "Turn on Settings > Privacy & Security > Developer Mode on the iPhone, restart it, tap Enable, and run this again."
  elif says 'is locked|be unlocked|unlock the device'; then
    stop "Unlock the iPhone and run this again."
  elif says 'no (valid )?account|unable to log in|session has expired'; then
    stop "In Xcode, sign in with your Apple Account under Settings > Apple Accounts (a free one is enough), and run this again."
  fi
  grep -i 'error:' "$said" | sort -u | head -5 >&2 || true
  stop "That did not work. All that was said is in $said."
}

devices=$(xcrun devicectl list devices --quiet --json-output -)

# The number of each iPhone within reach and whether it trusts this Mac, all in one line. A cable goes before the network.
phones() {
  node -e '
    const { devices } = JSON.parse(require("fs").readFileSync(0)).result;
    const near = devices.map(({ properties }) => ({ ...properties.hardware, ...properties.connection }))
      // A simulator is an iPhone on this same machine, and one that was here before is still listed.
      .filter((one) => one.productType?.startsWith("iPhone") && one.transportType !== "sameMachine")
      .filter((one) => one.pairingState !== "paired" || one.state !== "unavailable");
    const onCable = near.filter((one) => one.transportType === "wired");
    const each = new Map((onCable.length ? onCable : near).map((one) => [one.udid, one.pairingState]));
    console.log(...[...each].flat());
  ' <<<"$devices"
}

read -r phone trust others <<<"$(phones)"
[ -n "$phone" ] || stop "Connect your iPhone to this Mac with a cable, unlock it and run this again."
[ -z "$others" ] || stop "Connect only the iPhone that is to get Focus, with a cable, and run this again."

if [ "$trust" != paired ]; then
  echo "Unlock the iPhone, and tap Trust if it asks."
  quietly xcrun devicectl manage pair --device "$phone" ||
    stop "Tap Trust and run this again. If the iPhone does not ask, pair it in Device Hub (Xcode > Open Developer Tool)."
fi

echo "Getting the iPhone ready. Keep it unlocked for a moment."
# This fails while the iPhone is locked or Developer Mode is off, and says so sooner than a build.
quietly xcrun devicectl device info ddiServices --device "$phone" || explain

# Xcode may tell Apple about this iPhone, and get from there whatever signing takes. A new iPhone keeps it busy for some minutes.
build() {
  quietly ios/build.sh -destination "id=$phone" -destination-timeout 300 \
    -allowProvisioningUpdates -allowProvisioningDeviceRegistration "$@"
}

# The teams that Xcode knows, each as its number and its name, or the one that somebody picked in the project.
teams() {
  local settings
  sed -n 's/.*DEVELOPMENT_TEAM = \(.*\);/\1 picked/p' ios/Focus.xcodeproj/project.pbxproj 2>/dev/null | grep -m 1 . && return
  settings=$(defaults export com.apple.dt.Xcode - | plutil -extract IDEProvisioningTeamByIdentifier json -o - - 2>/dev/null) ||
    return 0
  node -e '
    const teams = Object.values(JSON.parse(process.argv[1])).flat();
    for (const team of new Map(teams.map(({ teamID, teamName }) => [teamID, teamName]))) console.log(...team);
  ' "$settings"
}

if [ ! -f "$signing" ]; then
  known=$(teams)
  if [ -z "$known" ]; then
    # Xcode asks Apple about teams once it has something to sign, so it is told to sign for a team that nobody has.
    build DEVELOPMENT_TEAM=none || says 'no account for team' || explain
    known=$(teams)
  fi
  # The one that was named, or all of them.
  known=$(grep -x "[^ ]* ${1:-.*}" <<<"$known") ||
    stop "Open ios/Focus.xcodeproj, choose Focus and Signing & Capabilities, pick your name under Team, and run this again."
  if [ "$(wc -l <<<"$known")" -gt 1 ]; then
    echo "Copy the line with the team that is to sign Focus; the free one is called Personal Team:" >&2
    while read -r _ name; do printf '  npm run phone -- %q\n' "$name"; done <<<"$known" >&2
    exit 1
  fi
  team=${known%% *}
  printf '%s\n' "DEVELOPMENT_TEAM = $team" "FOCUS_ID = $(sed -n 's/^FOCUS_ID = //p' ios/shared/names.xcconfig).$team" >"$signing"
fi
id=$(cat ios/shared/names.xcconfig "$signing" | sed -n 's/^FOCUS_ID = //p' | tail -1)

# For as long as the old profiles are good, Xcode signs with them, and the seven days would not begin anew.
profiles="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
if [ -d "$profiles" ]; then
  thrown=$(find "$profiles" -type f -exec grep -qF "$id" {} \; -print -delete)
  [ -z "$thrown" ] || echo "Threw away the old signing profiles of Focus in $profiles. Xcode makes new ones."
fi

echo "Building Focus, which can take some minutes. If codesign asks for the Mac's password, type it and choose Always Allow."
build || explain

put() { quietly xcrun devicectl device install app --device "$phone" "$app"; }
# Without a cable the connection may be gone after the build. The first call then fails and brings it back.
put || put || explain

# The app and its widget each have a profile. What counts is the one that ends first.
ends=$(for profile in "$app"/embedded.mobileprovision "$app"/PlugIns/*/embedded.mobileprovision; do
  security cms -D -i "$profile" 2>/dev/null | plutil -extract ExpirationDate raw -o - -
done | sort | head -1)
day=$(node -p 'new Date(process.argv[1]).toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" })' "$ends")
echo "Focus is on the iPhone and opens until $day. Run this again before then; your notes and settings stay."

if quietly xcrun devicectl device process launch --device "$phone" "$id"; then exit; fi
if says 'explicitly trusted'; then
  stop "On the iPhone, open Settings > General > VPN & Device Management, tap your account, tap Trust, and open Focus."
fi
echo "Unlock the iPhone and open Focus."
