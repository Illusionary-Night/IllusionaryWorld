#!/bin/sh
# 在 tmux 裡跑看守；看守更新完自己結束，這裡把它叫回來。停止：tmux kill-session -t host
cd "$(dirname "$0")/.." || exit 1
export PATH="$HOME/.local/bin:$PATH"
while true; do
  node scripts/host.js 2>&1 | tee -a "$HOME/autoworld.log"
  sleep 10
done
