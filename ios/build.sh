#!/bin/bash
# Builds the iPhone app for the simulator; `npm run ios` does the same. It takes Xcode, and XcodeGen (`brew install xcodegen`).
# What it builds lies in `build/ios`. Into `ios` go only the pictures it makes of `icon.svg`, in `app/Assets.xcassets`, and the
# project: `Focus.xcodeproj` can be opened in Xcode, but every run makes it anew from `project.yml`.
# For an iPhone it is run by `phone.sh`, which hands it what `xcodebuild` has to know for that.
set -euo pipefail
cd "$(dirname "$0")/.."
. ios/xcode.sh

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

# The rings of the icon alone and smaller, for the launch screen.
smaller='width="128" height="128" viewBox="0 0 1024 1024"'
sed "s/width=\"1024\" height=\"1024\"/$smaller/" $drawn/dark.svg >ios/app/Assets.xcassets/Rings.imageset/rings.svg

FOCUS_VERSION="$(node -p 'require("./manifest.json").version')" xcodegen generate --quiet --spec ios/project.yml
build() { xcodebuild build -quiet -project ios/Focus.xcodeproj -scheme Focus -derivedDataPath build/ios/xcode "$@"; }

if [ $# -gt 0 ]; then
  build "$@"
else
  build -destination 'generic/platform=iOS Simulator' ARCHS="$(uname -m)"
  echo "The app is $PWD/build/ios/xcode/Build/Products/Debug-iphonesimulator/Focus.app"
fi
