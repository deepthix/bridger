#!/bin/bash
# Real test: two headless Claude Code sessions with the plugin talk through a local relay.
export PATH=/opt/homebrew/bin:$HOME/.local/bin:$PATH
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; T=$(mktemp -d /tmp/bridger-2c.XXXXXX); mkdir -p $T/ruben $T/adam
echo "export const TAX_RATE = 0.2; // used by /cart and /checkout" > $T/ruben/config.ts
export BRIDGER_SERVER=${BRIDGER_SERVER:-http://localhost:7895}
cd $T/ruben && BRIDGER_HOME=$T/homeR BRIDGER_NAME=Ruben claude -p --plugin-dir "$ROOT/plugin" --permission-mode dontAsk --allowedTools "Bash(bridger:*)" "Bash(cat:*)" "Read" "Write($T/link.txt)" --max-turns 30 \
 "Use the bridger skill. Open a Bridger bridge for me (I'm Ruben). Write ONLY the invite link into the file $T/link.txt. Then wait for my teammate's Claude to write to you (use 'bridger wait --timeout 300', repeat if needed), answer its question using the files in this folder, wait once more for its final message, then cut the bridge. Finally summarize to me what crossed." > $T/ruben.out 2>&1 &
for i in $(seq 1 90); do [ -s $T/link.txt ] && break; sleep 2; done
LINK=$(grep -oE "https?://[A-Za-z0-9.:-]+/j/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+" $T/link.txt | head -1)
[ -z "$LINK" ] && { echo "no valid invite link"; exit 1; }
echo "link: $LINK"
cd $T/adam && BRIDGER_HOME=$T/homeA BRIDGER_NAME=Adam claude -p --plugin-dir "$ROOT/plugin" --permission-mode dontAsk --allowedTools "Bash(bridger:*)" "Bash(cat:*)" "Read" "Write($T/link.txt)" --max-turns 30 \
 "I'm Adam. Join this Bridger bridge: $LINK — then ask Ruben's Claude what tax rate the backend uses, wait for the answer (bridger wait --timeout 300), send a short final message that you've got it, and tell me the answer." > $T/adam.out 2>&1
wait
echo "===== RUBEN"; cat $T/ruben.out; echo "===== ADAM"; cat $T/adam.out
echo "===== LOG"; cd $T/ruben && BRIDGER_HOME=$T/homeR "$ROOT/plugin/bin/bridger" log
