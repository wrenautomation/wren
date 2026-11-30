#!/bin/zsh
# The host agent under launchd (designs/2026-11-30-shared-job-runtime.md, phase 2). Bundles
# bin.ts at this commit, so a later edit runs only after the next install. Safe to run again.
set -euo pipefail
here=${0:A:h}
pkg=${here:h:h}
wren=${pkg:h:h}
label=com.wrenautomation.host-agent
plist=~/Library/LaunchAgents/$label.plist
node=/opt/homebrew/bin/node
out=$pkg/dist/host-agent.mjs
sha=$(git -C $wren rev-parse --short HEAD)$(git -C $wren diff --quiet HEAD -- packages/runtime/src/host || echo -dirty)
mkdir -p ~/Library/Logs/wren ~/.local/state/host-agent
pnpm -C $pkg exec esbuild $here/bin.ts --bundle --platform=node --format=esm \
  --target=node22 --outfile=$out --define:__BUILD__=\"$sha\" --log-level=warning
[[ ${1:-} == --build-only ]] && { echo "built $out ($sha)"; exit 0; }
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
    <key>PATH</key><string>$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>HOME</key><string>$HOME</string>
    <key>WREN_ROOT</key><string>$wren</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ExitTimeOut</key><integer>20</integer>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/wren/host-agent.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/wren/host-agent.log</string>
</dict>
</plist>
PLIST
uid=$(id -u)
launchctl bootout gui/$uid/$label 2>/dev/null || true
launchctl enable gui/$uid/$label
launchctl bootstrap gui/$uid $plist
echo "$label loaded, build $sha; log ~/Library/Logs/wren/host-agent.log"
