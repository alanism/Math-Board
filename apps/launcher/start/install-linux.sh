#!/bin/sh
# Puts Math Board in the app launcher (Omarchy and other Linux desktops). Run once:
#   ./install-linux.sh
set -e
here="$(cd "$(dirname "$0")" && pwd)"
case "$(uname -m)" in aarch64|arm64) bin="math-board-linux-arm64" ;; *) bin="math-board-linux-x64" ;; esac
mkdir -p "$HOME/.local/bin" "$HOME/.local/share/applications" "$HOME/.local/share/icons/hicolor/scalable/apps"
install -m 755 "$here/$bin" "$HOME/.local/bin/math-board"
install -m 644 "$here/math-board.svg" "$HOME/.local/share/icons/hicolor/scalable/apps/math-board.svg"
cat > "$HOME/.local/share/applications/math-board.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Math Board
Comment=Put a real problem into math you can see and check
Exec=$HOME/.local/bin/math-board
Icon=math-board
Terminal=true
Categories=Education;Math;
DESKTOP
echo "Math Board is in your app launcher. Start it from there (or run: math-board)."
