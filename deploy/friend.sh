#!/usr/bin/env bash
# Sekai server: give friends their own Sekai on this server. Each friend gets a separate library,
# password and connections (AniList, Steam, Spotify…) at their own address on your tailnet.
#
#   sudo sekai-friend add alex        make a Sekai for alex (asks for their password, prints their link)
#   sudo sekai-friend list            who has one, their links, and whether each is running
#   sudo sekai-friend password alex   set a new password for alex
#   sudo sekai-friend remove alex     stop alex's Sekai (their data is kept; add it to delete it too)
#   sudo sekai-friend move alex       give alex a new link that can't clash with Yotei, Kintore, Tabi or the hub
#   sudo sekai-friend link alex tabi  put a Tabi button in alex's Sekai menu (or kintore; add "off" to take it away)
#   sudo sekai-friend anilist alex    let alex connect AniList (shows what to make on AniList, then asks for its ID)
#   sudo sekai-friend relay alex on   alex's blocked sources (MangaFire…) go through your PC too, like yours (off to stop)
#
# The first run also installs the `sekai-friend` command, so `sudo bash /opt/sekai/deploy/friend.sh add alex` works too.
set -euo pipefail
DIR=/opt/sekai
FRIENDS=$DIR/friends
OWNER=$(stat -c %U "$DIR")
say() { printf '\n\033[1;33m== %s\033[0m\n' "$*"; }
die() { echo "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "Run it with sudo:  sudo sekai-friend $*"
as() { runuser -u "$OWNER" -- "$@"; }

setup() {
  ln -sf "$DIR/deploy/friend.sh" /usr/local/bin/sekai-friend
  mkdir -p "$FRIENDS"; chown "$OWNER" "$FRIENDS"; chmod 711 "$FRIENDS"
  cat > /etc/systemd/system/sekai-friend@.service <<UNIT
[Unit]
Description=Sekai for %i
After=network-online.target
Wants=network-online.target

[Service]
User=$OWNER
WorkingDirectory=$DIR/app
Environment=SEKAI_SERVER=1
Environment=NODE_ENV=development
Environment=OMNIREADER_BUNDLED=1
Environment=SEKAI_INSTANCE=%i
EnvironmentFile=$FRIENDS/%i.env
ExecStart=/usr/bin/node --import tsx server/index.ts
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
  # Lets "Update now" in your Sekai restart your friends' copies onto the new version too.
  echo "$OWNER ALL=(root) NOPASSWD: /usr/bin/systemctl restart sekai-friend@*" > /etc/sudoers.d/sekai-friend
  chmod 440 /etc/sudoers.d/sekai-friend
  visudo -cf /etc/sudoers.d/sekai-friend >/dev/null || { rm -f /etc/sudoers.d/sekai-friend; echo "Skipped the update rule (sudoers check failed)."; }
  systemctl daemon-reload
}

dns() { tailscale status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))'; }
valid() { [[ "${1:-}" =~ ^[a-z][a-z0-9-]{0,19}$ ]] || die "Use a short lowercase name, like alex or sam-k (letters, numbers, dashes)."; }
envval() { sed -n "s/^$2=//p" "$FRIENDS/$1.env"; }

setpass() {
  say "Choose a password for $1's Sekai (at least 8 characters). Give it to them privately."
  (cd "$DIR/app" && as env DATA_DIR="$FRIENDS/$1/data" node --import tsx scripts/set-password.ts < /dev/tty)
}

# A free secure (https) port for a friend. 8443-8446 and 10000 belong to Yotei, Kintore, Tabi and the hub,
# so friends start at 9101 and skip anything Tailscale is already serving.
free_https() {
  local used p=9101
  used="$(tailscale serve status --json 2>/dev/null | python3 -c 'import json,sys
try: d=json.load(sys.stdin)
except Exception: d={}
print(" ".join(k.rsplit(":",1)[-1] for k in (d.get("TCP") or {})))' 2>/dev/null) $(grep -hs '^HTTPS_PORT=' "$FRIENDS"/*.env | cut -d= -f2)"
  while [ $p -le 9199 ]; do
    case " $used " in *" $p "*) p=$((p + 1)) ;; *) echo $p; return ;; esac
  done
  die "No free secure port between 9101 and 9199."
}
port_busy() { ss -ltn 2>/dev/null | awk '{print $4}' | grep -q ":$1$"; }

add() {
  local name=$1; valid "$name"; setup
  [ -f "$FRIENDS/$name.env" ] && die "$name already has a Sekai. See: sudo sekai-friend list"
  rm -f "$FRIENDS/$name.env.removed"   # adding someone back reuses their old library
  local n=1; while grep -qs "^PORT=$((3000 + n))$" "$FRIENDS"/*.env || port_busy $((3000 + n)); do n=$((n + 1)); done
  local port=$((3000 + n)) https host; https=$(free_https); host=$(dns)
  mkdir -p "$FRIENDS/$name/data"; chown -R "$OWNER" "$FRIENDS/$name"; chmod 700 "$FRIENDS/$name" "$FRIENDS/$name/data"
  printf 'PORT=%s\nHTTPS_PORT=%s\nDATA_DIR=%s\nAPP_ORIGIN=https://%s:%s\n' "$port" "$https" "$FRIENDS/$name/data" "$host" "$https" > "$FRIENDS/$name.env"
  setpass "$name"
  systemctl enable --now "sekai-friend@$name" >/dev/null
  tailscale serve --bg --https="$https" "$port" >/dev/null
  say "Done: $name's Sekai"
  echo "Link:  https://$host:$https"
  echo
  echo "To let $name in:"
  echo " 1. Tailscale admin (login.tailscale.com/admin/machines) → the sekai machine → ⋯ → Share → invite their email."
  echo " 2. They install Tailscale, accept the invite, then open the link above and sign in with the password you chose."
}

list() {
  local host; host=$(dns); local any=
  for f in "$FRIENDS"/*.env; do
    [ -e "$f" ] || continue; any=1
    local name; name=$(basename "$f" .env)
    printf '%-14s https://%s:%s   %s\n' "$name" "$host" "$(envval "$name" HTTPS_PORT)" "$(systemctl is-active "sekai-friend@$name" || true)"
  done
  [ -n "$any" ] || echo "No friends yet. Add one with: sudo sekai-friend add <name>"
}

remove() {
  local name=$1; valid "$name"
  if [ ! -f "$FRIENDS/$name.env" ]; then
    [ "${2:-}" = "--delete-data" ] && [ -d "$FRIENDS/$name" ] && { rm -rf "${FRIENDS:?}/$name" "$FRIENDS/$name.env.removed"; echo "Deleted $name's library."; return; }
    die "$name doesn't have a Sekai."
  fi
  tailscale serve --https="$(envval "$name" HTTPS_PORT)" off >/dev/null 2>&1 || true
  systemctl disable --now "sekai-friend@$name" >/dev/null 2>&1 || true
  if [ "${2:-}" = "--delete-data" ]; then
    rm -rf "${FRIENDS:?}/$name" "$FRIENDS/$name.env" "$FRIENDS/$name.env.removed"; echo "Removed $name's Sekai and deleted their library."
  else
    mv "$FRIENDS/$name.env" "$FRIENDS/$name.env.removed"
    echo "Stopped $name's Sekai. Their library is kept in $FRIENDS/$name (delete it with: sudo sekai-friend remove $name --delete-data)."
  fi
}

# Older copies got 8443, 8444…, which Yotei, Kintore and Tabi also use. This gives a friend a free one.
move() {
  local name=$1; valid "$name"; [ -f "$FRIENDS/$name.env" ] || die "$name doesn't have a Sekai."
  local old port https host; old=$(envval "$name" HTTPS_PORT); port=$(envval "$name" PORT); host=$(dns)
  case "$old" in 8443|8445|8446|10000) ;; *) say "$name is already on $old, which doesn't clash."; echo "Link:  https://$host:$old"; return ;; esac
  https=$(free_https)
  sed -i "s/^HTTPS_PORT=.*/HTTPS_PORT=$https/; s#^APP_ORIGIN=.*#APP_ORIGIN=https://$host:$https#" "$FRIENDS/$name.env"
  tailscale serve --bg --https="$https" "$port" >/dev/null
  systemctl restart "sekai-friend@$name"
  say "Moved $name's Sekai"
  echo "New link:  https://$host:$https   (send it to $name; their old link now belongs to another app)"
  if [ -f "$FRIENDS/$name/data/anilist-app.json" ]; then
    sed -i "s#\"redirectUri\":\"[^\"]*\"#\"redirectUri\":\"https://$host:$https/anilist/callback\"#" "$FRIENDS/$name/data/anilist-app.json"
    systemctl restart "sekai-friend@$name"
    echo "AniList: change the Redirect URL of \"Sekai ($name)\" at https://anilist.co/settings/developer to"
    echo "         https://$host:$https/anilist/callback"
  fi
  echo "Then run the setup for the app that uses $old again (Yotei 8443, Kintore 8445, Tabi 8446) so it gets its address back."
}

# A button in a friend's Sekai menu over to another app on this server they also use (Tabi or Kintore).
link() {
  local name=$1 app=${2:-} state=${3:-on}; valid "$name"; [ -f "$FRIENDS/$name.env" ] || die "$name doesn't have a Sekai."
  local label port host; host=$(dns)
  case "$app" in
    tabi) label=Tabi; port=8446 ;;
    kintore) label=Kintore; port=8445 ;;
    *) die "Which app? sudo sekai-friend link $name tabi   (or kintore)" ;;
  esac
  local links; links=$(envval "$name" SEKAI_LINKS | tr ',' '\n' | grep -v "^$label|" | paste -sd, - || true)
  [ "$state" = off ] || links="${links:+$links,}$label|https://$host:$port"
  sed -i '/^SEKAI_LINKS=/d' "$FRIENDS/$name.env"
  [ -z "$links" ] || echo "SEKAI_LINKS=$links" >> "$FRIENDS/$name.env"
  systemctl restart "sekai-friend@$name"
  if [ "$state" = off ]; then say "Took the $label button out of $name's Sekai."
  else say "$name's Sekai now has a $label button (in the sidebar, and under More on a phone)."; fi
}

# AniList sends people back to one address per AniList app, so each friend's Sekai needs its own
# (made in your AniList settings under Developer). Their AniList login stays theirs; you never see it.
anilist() {
  local name=$1 id=${2:-} cb; valid "$name"; [ -f "$FRIENDS/$name.env" ] || die "$name doesn't have a Sekai."
  cb="$(envval "$name" APP_ORIGIN)/anilist/callback"
  if [ -z "$id" ]; then
    say "Turn on AniList for $name's Sekai"
    echo "1. Open https://anilist.co/settings/developer and press Create New Client."
    echo "2. Name:          Sekai ($name)"
    echo "   Redirect URL:  $cb"
    echo "3. Save, then copy the number under ID."
    echo
    [ -t 0 ] || die "Then run:  sudo sekai-friend anilist $name <ID>"
    read -rp "Paste the ID here: " id
  fi
  [[ "$id" =~ ^[1-9][0-9]{0,19}$ ]] || die "That doesn't look like an AniList client ID (it's just a number, like 12345)."
  mkdir -p "$FRIENDS/$name/data"
  printf '{"clientId":"%s","redirectUri":"%s"}' "$id" "$cb" > "$FRIENDS/$name/data/anilist-app.json"
  chown "$OWNER" "$FRIENDS/$name/data/anilist-app.json"; chmod 600 "$FRIENDS/$name/data/anilist-app.json"
  systemctl restart "sekai-friend@$name"
  say "AniList is on for $name. They can connect it now: Settings, AniList, Connect."
}

# Sites like MangaFire refuse this server. Your Sekai reaches them through your PC's home internet
# (Settings › Blocked sources); this lets a friend's copy use the same route whenever yours is.
relay() {
  local name=$1 state=${2:-on}; valid "$name"; [ -f "$FRIENDS/$name.env" ] || die "$name doesn't have a Sekai."
  sed -i '/^SEKAI_SHARE_RELAY=/d; /^SEKAI_OWNER_DATA=/d' "$FRIENDS/$name.env"
  case "$state" in
    on) printf 'SEKAI_SHARE_RELAY=1\nSEKAI_OWNER_DATA=%s\n' "$DIR/data" >> "$FRIENDS/$name.env"
        systemctl restart "sekai-friend@$name"
        say "$name's blocked sources now go through your PC whenever yours do."
        echo "That needs 'Use my PC's internet for manga sources' on in your Sekai (Settings › Blocked sources), and your PC on." ;;
    off) systemctl restart "sekai-friend@$name"; say "$name's Sekai connects to sources directly again." ;;
    *) die "On or off?  sudo sekai-friend relay $name on" ;;
  esac
}

case "${1:-}" in
  relay) relay "${2:-}" "${3:-}" ;;
  anilist) anilist "${2:-}" "${3:-}" ;;
  link) link "${2:-}" "${3:-}" "${4:-}" ;;
  add) add "${2:-}" ;;
  list) list ;;
  password) valid "${2:-}"; [ -f "$FRIENDS/$2.env" ] || die "$2 doesn't have a Sekai."; setpass "$2"; systemctl restart "sekai-friend@$2" ;;
  remove) remove "${2:-}" "${3:-}" ;;
  move) move "${2:-}" ;;
  *) sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//' ;;
esac
