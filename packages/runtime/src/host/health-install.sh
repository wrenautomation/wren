#!/bin/zsh
# Queue health checker under launchd, every 5 min (designs/2026-12-04-queue-health.md). Bundles
# health-bin.ts at this commit, like install.sh. Safe to run again.
set -euo pipefail
here=${0:A:h}
pkg=${here:h:h}
wren=${pkg:h:h}
label=com.wrenautomation.queue-health
plist=~/Library/LaunchAgents/$label.plist
node=/opt/homebrew/bin/node
out=$pkg/dist/queue-health.mjs
mkdir -p ~/Library/Logs/wren ~/.local/state/queue-health
pnpm -C $pkg exec esbuild $here/health-bin.ts --bundle --platform=node --format=esm \
  --target=node22 --outfile=$out --log-level=warning
[[ ${1:-} == --build-only ]] && { echo "built $out"; exit 0; }
cat > $plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array><string>$node</string><string>$out</string></array>
  <key>WorkingDirectory</key><string>$wren</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>HOME</key><string>$HOME</string>
    <key>WREN_ROOT</key><string>$wren</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>300</integer>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/wren/queue-health.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/wren/queue-health.log</string>
</dict>
</plist>
PLIST
uid=$(id -u)
launchctl bootout gui/$uid/$label 2>/dev/null || true
launchctl enable gui/$uid/$label
launchctl bootstrap gui/$uid $plist
echo "$label loaded; log ~/Library/Logs/wren/queue-health.log"
