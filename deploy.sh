#!/bin/sh
# Lernspiele auf julie ausliefern (statt GitHub Pages).
#   ./deploy.sh live [branch]   -> https://lernen.juliejulie.duckdns.org       (Standard: main)
#   ./deploy.sh test [branch]   -> https://lernen-test.juliejulie.duckdns.org  (Standard: aktueller Branch)
# Ausgeliefert wird der committete Stand des Branches (git archive), nicht die Arbeitskopie.
# Der Ordner server/ (PocketBase-Hooks) bleibt draußen; der wird von Hand nach /root/lernspiele/pb_hooks kopiert.
set -eu
ziel=${1:-}
case "$ziel" in
  live) ordner=lernen;      branch=${2:-main} ;;
  test) ordner=lernen-test; branch=${2:-$(git rev-parse --abbrev-ref HEAD)} ;;
  *) echo "Aufruf: $0 live|test [branch]" >&2; exit 1 ;;
esac
stand=$(git rev-parse --short "$branch")
echo "Liefere $branch ($stand) nach $ordner aus …"
tmp=/tmp/lernspiele-$ordner-$$
git archive --format=tar "$branch" -- . ':!server' ':!deploy.sh' ':!.gitignore' \
  | ssh julie "mkdir -p $tmp && tar -x -C $tmp && echo '$branch $stand' > $tmp/version.txt \
      && sudo rsync -a --delete $tmp/ /root/home-assistant/caddy/config/$ordner/ && rm -rf $tmp"
echo "Fertig: https://$( [ "$ordner" = lernen ] && echo lernen || echo lernen-test ).juliejulie.duckdns.org/"
