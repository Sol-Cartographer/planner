# Read by the scripts beside it. With the command line tools in use, as they are until someone changes that with `xcode-select`,
# Xcode has to be named.
xcodebuild -version >/dev/null 2>&1 || export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
