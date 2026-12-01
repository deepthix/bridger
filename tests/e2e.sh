#!/bin/bash
# End-to-end test of relay + CLI on localhost: a room of 3 fake users (Ruben, Adam, Lea) with listeners.
# Runs its own relay on a separate port + data dir, so it never touches a dev server on 7895.
export PATH=/opt/homebrew/bin:$PATH
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; BR="$ROOT/plugin/bin/bridger"
P=${PORT:-7899}; T=/tmp/bt; rm -rf $T /tmp/bridger-test-data; mkdir -p $T/ruben $T/adam $T/lea $T/x
pkill -f "BRIDGER_TEST_RELAY" 2>/dev/null
PORT=$P BRIDGER_DATA=/tmp/bridger-test-data node "$ROOT/server/server.mjs" BRIDGER_TEST_RELAY > $T/server.log 2>&1 &
SRV=$!
sleep 0.7; export BRIDGER_SERVER=http://localhost:$P
R() { (cd $T/ruben && BRIDGER_HOME=$T/homeR "$BR" "$@"); }
A() { (cd $T/adam && BRIDGER_HOME=$T/homeA "$BR" "$@"); }
L() { (cd $T/lea && BRIDGER_HOME=$T/homeL "$BR" "$@"); }
(cd $T/ruben && BRIDGER_HOME=$T/homeR exec "$BR" watch > $T/watchR.txt 2>&1) & W1=$!
(cd $T/adam && BRIDGER_HOME=$T/homeA exec "$BR" watch > $T/watchA.txt 2>&1) & W2=$!
(cd $T/lea && BRIDGER_HOME=$T/homeL exec "$BR" watch > $T/watchL.txt 2>&1) & W3=$!
sleep 0.7
fails=0; check() { if grep -q -- "$2" "$1"; then echo "  ok: $3"; else echo "  FAIL: $3 (no '$2' in $1)"; fails=$((fails+1)); fi; }
echo "### open"; R open --name Ruben --topic "Migration du type Money" | tee $T/open.txt
LINK=$(grep -o "http://localhost:$P/j/[^ ]*" $T/open.txt)
echo "### join x2"; A join "$LINK" --name Adam | tee $T/joinA.txt; L join "$LINK" --name Lea | tee $T/joinL.txt
echo "### join again same folder"; A join "$LINK" | tee $T/rejoin.txt
echo "### same name gets a suffix"; (cd $T/x && BRIDGER_HOME=$T/homeX "$BR" join "$LINK" --name adam) | tee $T/joinX.txt
(cd $T/x && BRIDGER_HOME=$T/homeX "$BR" leave)
sleep 2
echo "### sends"
R send "Salut à tous, je bosse sur l'API --watch reste dans le texte
ligne 2" | tee $T/s1.txt
A send "@Lea tu peux regarder le schéma ?" | tee $T/s2.txt
L send --to Adam,Ruben "Oui, je regarde" | tee $T/s3.txt
R send "@Personne coucou" | tee $T/s4.txt
sleep 2.5
echo "### status"; R status | tee $T/status.txt
echo "### read (ruben)"; R read | tee $T/readR.txt
echo "### lock + join refused"; R lock; (cd /tmp && BRIDGER_HOME=$T/homeY "$BR" join "$LINK" --name Eve) | tee $T/locked.txt
echo "### lea leaves"; L leave; sleep 1
echo "### non-host delete refused"; A forget --delete | tee $T/del.txt
echo "### close"; A close "fini"; sleep 2.5
echo "### send after close"; L send "encore ?"; R send "encore ?" | tee $T/after.txt
echo "### log"; R log | tee $T/log.txt
echo "=== watch Ruben"; cat $T/watchR.txt; echo "=== watch Adam"; cat $T/watchA.txt; echo "=== watch Lea"; cat $T/watchL.txt
echo "=== checks"
check $T/open.txt "Up to 5" "invite allows 5"
check $T/joinL.txt "Ruben, Adam + you (3/5)" "Lea sees the room"
check $T/joinL.txt "Topic: Migration" "topic shown on join"
check $T/rejoin.txt "already joined" "re-join is a no-op"
check $T/joinX.txt '"adam2"' "duplicate name suffixed"
check $T/s1.txt "Listening now: Adam, Lea" "presence on send"
check $T/s2.txt "Sent #.* to Lea" "@mention routes"
check $T/s4.txt "Nobody called @Personne" "unknown mention refused"
check $T/watchA.txt "texte ⏎ ligne 2" "--words kept in text"
check $T/watchL.txt "to you only" "Lea notified of @Lea"
check $T/watchR.txt "+1 message(s) between other members" "Ruben not woken by Adam→Lea, but told"
check $T/watchA.txt "to you and Ruben" "multi --to"
check $T/locked.txt "locked" "lock refuses joins"
check $T/del.txt "Only the host" "non-host cannot delete"
check $T/after.txt "has been cut" "send after cut refused"
check $T/watchR.txt "Bridge cut by Adam" "cut notified"
check $T/status.txt "listening" "status shows presence"
kill $W1 $W2 $W3 $SRV 2>/dev/null
echo "=== $fails failure(s)"; [ $fails -eq 0 ]
