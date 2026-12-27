#!/bin/bash
# Builds the iPhone app for the simulator; `npm run ios` does the same. It takes Xcode, and XcodeGen (`brew install xcodegen`).
# What it builds lies in `build/ios`, but for the project itself: `ios/Focus.xcodeproj` can be opened in Xcode from then on.
set -euo pipefail
cd "$(dirname "$0")/.."

# With the command line tools in use, as they are until someone changes that with `xcode-select`, Xcode has to be named.
xcodebuild -version >/dev/null 2>&1 || export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer

node esbuild.config.mjs --app --out=build/ios/page

# The icon, three times. The first goes by way of a format without an alpha channel, because the App Store takes none with one:
# `pbm` is black and white by name, but `sips` writes every colour into it. Behind the dark one iOS puts a ground of its own, and
# it gives the tinted one a colour by how light each part is.
drawn=build/ios/icon
mkdir -p $drawn
sips -s format pbm ios/app/icon.svg --out $drawn/light.pbm >/dev/null
sed '/<rect/d' ios/app/icon.svg >$drawn/dark.svg
sed 's/#FF8A3D/#FFFFFF/' $drawn/dark.svg >$drawn/tinted.svg
for picture in light.pbm dark.svg tinted.svg; do
  sips -s format png $drawn/$picture --out ios/app/Assets.xcassets/AppIcon.appiconset/${picture%.*}.png >/dev/null
done

FOCUS_VERSION="$(node -p 'require("./manifest.json").version')" xcodegen generate --quiet --spec ios/project.yml
xcodebuild build -quiet -project ios/Focus.xcodeproj -scheme Focus -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath build/ios/xcode ARCHS="$(uname -m)"

echo "The app is $PWD/build/ios/xcode/Build/Products/Debug-iphonesimulator/Focus.app"
