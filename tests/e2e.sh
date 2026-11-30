#!/bin/bash
# End-to-end test of relay + CLI on localhost: two fake users, two listeners.
export PATH=/opt/homebrew/bin:$PATH
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; BR="$ROOT/plugin/bin/bridger"
T=/tmp/bt; rm -rf $T /tmp/bridger-test-data; mkdir -p $T/ruben $T/adam
pkill -f 'server/server.mjs' 2>/dev/null; pkill -f 'bridger watch' 2>/dev/null
PORT=7895 BRIDGER_DATA=/tmp/bridger-test-data node "$ROOT/server/server.mjs" > $T/server.log 2>&1 &
sleep 0.7; export BRIDGER_SERVER=http://localhost:7895
R() { (cd $T/ruben && BRIDGER_HOME=$T/homeR "$BR" "$@"); }
A() { (cd $T/adam && BRIDGER_HOME=$T/homeA "$BR" "$@"); }
(cd $T/ruben && BRIDGER_HOME=$T/homeR "$BR" watch > $T/watchR.txt 2>&1 &)
(cd $T/adam && BRIDGER_HOME=$T/homeA "$BR" watch > $T/watchA.txt 2>&1 &)
sleep 0.7
echo "### open"; R open --name Ruben | tee $T/open.txt
LINK=$(grep -o 'http://localhost:7895/j/[^ ]*' $T/open.txt)
echo "### join"; A join "$LINK" --name Adam
echo "### join again (must fail)"; (cd /tmp && BRIDGER_HOME=$T/homeX "$BR" join "$LINK" --name Eve)
sleep 2.5
echo "### sends"; R send "Salut Adam, je bosse sur l'API
ligne 2"; printf 'Reçu.\nVoici mon plan' | A send
sleep 2.5
echo "### status"; R status
echo "### read (adam)"; A read
echo "### close"; R close "fini"; sleep 2.5
echo "### send after close"; A send "encore ?"
echo "### log"; A log
echo "=== watch Adam"; cat $T/watchA.txt; echo "=== watch Ruben"; cat $T/watchR.txt
echo "=== server"; cat $T/server.log
pkill -f 'bridger watch'; pkill -f 'server/server.mjs'
