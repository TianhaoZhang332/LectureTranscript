#!/bin/bash
# 在 Mac 上拉取服务器备份。
# 安装为每日任务：pull-backups.sh --install ubuntu@HOST 密钥文件
# 手动拉取：LL_HOST=ubuntu@HOST LL_KEY=密钥文件 pull-backups.sh
set -euo pipefail
umask 077
label=local.lecturelive.pull-backups
app="$HOME/Library/Application Support/LectureLive Server Backup"
plist="$HOME/Library/LaunchAgents/$label.plist"

if [[ "${1:-}" == --install ]]; then
  [[ $# -eq 3 && -f "$3" ]] || { echo "用法：pull-backups.sh --install ubuntu@HOST 密钥文件" >&2; exit 2; }
  mkdir -p "$app" "$HOME/Library/LaunchAgents"
  # 安装独立副本，切换分支或移动仓库不影响定时任务。
  install -m 700 "$0" "$app/pull-backups.sh"
  rm -f "$plist"
  pb() { /usr/libexec/PlistBuddy -c "$1" "$plist" >/dev/null; }
  pb "Add :Label string $label"
  pb "Add :ProgramArguments array"
  pb "Add :ProgramArguments:0 string /bin/bash"
  pb "Add :ProgramArguments:1 string $app/pull-backups.sh"
  pb "Add :EnvironmentVariables dict"
  pb "Add :EnvironmentVariables:LL_HOST string $2"
  pb "Add :EnvironmentVariables:LL_KEY string $3"
  pb "Add :RunAtLoad bool true"
  pb "Add :StartCalendarInterval dict"
  pb "Add :StartCalendarInterval:Hour integer 10"
  pb "Add :StartCalendarInterval:Minute integer 0"
  pb "Add :StandardOutPath string $app/pull.log"
  pb "Add :StandardErrorPath string $app/pull.log"
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$plist"
  echo "已安装，每天 10:00 和登录时拉取。"
  exit 0
fi

: "${LL_HOST:?设置 LL_HOST}" "${LL_KEY:?设置 LL_KEY}"
dest="${LL_DEST:-$HOME/LectureLive-Backups}"
keep_days="${KEEP_DAYS:-90}"
mkdir -p "$dest"
chmod 700 "$dest"
log() { echo "$(date '+%F %T') $*"; }

newest() { find "$dest" -maxdepth 1 -type f -name 'lecturelive-*.dump' -mtime -2 | sort | tail -1; }
finish() {
  code=$?
  if [[ $code -ne 0 ]]; then
    log "拉取失败（$code）"
    # 偶尔断网不打扰，超过两天没有新备份才提醒。
    if [[ -z "$(newest)" ]]; then
      osascript -e 'display notification "超过两天没有新备份，请检查服务器和网络。" with title "LectureLive 备份异常"' || true
    fi
  fi
}
trap finish EXIT

pull() {
  rsync -rt --ignore-existing --include='lecturelive-*.dump' --exclude='*' \
    -e "ssh -i '$LL_KEY' -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=15 -o ServerAliveInterval=15" \
    "$LL_HOST:/opt/lecturelive/backups/" "$dest/"
}
# 刚唤醒时网络可能还没恢复。
pull || { sleep "${RETRY_SECONDS:-60}"; pull; }

latest="$(newest)"
[[ -n "$latest" ]] || { log "服务器上没有两天内的备份"; exit 1; }
[[ "$(head -c 5 "$latest")" == PGDMP ]] || { log "文件损坏 $latest"; exit 1; }
find "$dest" -maxdepth 1 -type f -name 'lecturelive-*.dump' -mtime "+$keep_days" -delete
log "已同步，最新 $(basename "$latest")，共 $(find "$dest" -name 'lecturelive-*.dump' | wc -l | tr -d ' ') 份"
