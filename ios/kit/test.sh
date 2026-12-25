#!/bin/sh
# Runs the tests of the kit; `npm run kit` does the same. The compiler's plugin for tests is named here, because the command
# line tools of Swift 6.4 lose it once a test file has been added, and then nothing builds until `.build` is deleted.
swift=$(xcrun --find swift)
plugins="${swift%/bin/swift}/lib/swift/host/plugins/testing"
exec swift test --package-path "$(dirname "$0")" -Xswiftc -plugin-path -Xswiftc "$plugins" "$@"
