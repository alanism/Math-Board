#!/bin/bash
# Double-click to start Math Board on this Mac. Close this window to stop it.
cd "$(dirname "$0")" || exit 1
case "$(uname -m)" in
  arm64) exec ./math-board-macos-arm64 ;;
  *) exec ./math-board-macos-x64 ;;
esac
