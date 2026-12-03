#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "Error: Building an iOS .ipa requires macOS with Xcode installed."
  echo "Use GitHub Actions (.github/workflows/build-native.yml -> build-ios on macos-15) or run 'npm run ios:ipa' on a Mac."
  exit 1
fi

npm run cap:sync:ios

IOS_APP_DIR="$ROOT_DIR/ios/App"
BUILD_DIR="$ROOT_DIR/ios/build"
DERIVED_DIR="$BUILD_DIR/DerivedData"
IPA_PATH="$BUILD_DIR/NeuroPace-v1.0.0-ios-unsigned.ipa"

rm -rf "$DERIVED_DIR" "$BUILD_DIR/Payload"
mkdir -p "$BUILD_DIR"

if [[ -f "$IOS_APP_DIR/Podfile" ]]; then
  (cd "$IOS_APP_DIR" && pod install)
  xcodebuild \
    -workspace "$IOS_APP_DIR/App.xcworkspace" \
    -scheme App \
    -configuration Release \
    -sdk iphoneos \
    -destination "generic/platform=iOS" \
    -derivedDataPath "$DERIVED_DIR" \
    CODE_SIGN_IDENTITY="" \
    CODE_SIGNING_REQUIRED=NO \
    CODE_SIGNING_ALLOWED=NO \
    build
else
  xcodebuild \
    -project "$IOS_APP_DIR/App.xcodeproj" \
    -scheme App \
    -configuration Release \
    -sdk iphoneos \
    -destination "generic/platform=iOS" \
    -derivedDataPath "$DERIVED_DIR" \
    CODE_SIGN_IDENTITY="" \
    CODE_SIGNING_REQUIRED=NO \
    CODE_SIGNING_ALLOWED=NO \
    build
fi

APP_BUNDLE="$DERIVED_DIR/Build/Products/Release-iphoneos/App.app"
if [[ ! -d "$APP_BUNDLE" ]]; then
  echo "Error: Built App.app not found at $APP_BUNDLE"
  exit 1
fi

mkdir -p "$BUILD_DIR/Payload"
cp -R "$APP_BUNDLE" "$BUILD_DIR/Payload/App.app"
(cd "$BUILD_DIR" && zip -qr "$IPA_PATH" Payload)
rm -rf "$BUILD_DIR/Payload"

echo "Created unsigned iOS IPA: $IPA_PATH"
ls -lh "$IPA_PATH"
