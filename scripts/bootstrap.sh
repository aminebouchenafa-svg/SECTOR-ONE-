#!/usr/bin/env bash
# Prépare le projet Xcode sur un Mac.
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v xcodegen >/dev/null 2>&1; then
  echo "XcodeGen n'est pas installé. Installez-le avec : brew install xcodegen"
  exit 1
fi
xcodegen generate
echo "Tests du module métier (SectorOneCore) :"
swift test --package-path Packages/SectorOneCore
open SectorOne.xcodeproj
