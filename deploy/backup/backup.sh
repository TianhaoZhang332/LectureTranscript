#!/bin/bash
# 服务器每日备份：导出数据库，确认归档可读后才落盘，再清理过期文件。
# 由 lecturelive-backup.timer 以 root 运行，文件归部署目录的所有者，仅其可读。
set -euo pipefail
umask 077
app="${APP_DIR:-/opt/lecturelive}"
keep_days="${KEEP_DAYS:-14}"
out="$app/backups"
owner="$(stat -c %u:%g "$app")"
cd "$app"
install -d -m 700 -o "${owner%:*}" -g "${owner#*:}" "$out"

file="$out/lecturelive-$(date -u +%Y%m%dT%H%M%SZ).dump"
tmp="$file.partial"
trap 'rm -f "$tmp"' EXIT
docker compose exec -T db pg_dump -U postgres -d transcript \
  --format=custom --no-owner --no-privileges </dev/null > "$tmp"
docker compose exec -T db pg_restore --list < "$tmp" | grep 'TABLE DATA public users' > /dev/null
chown "$owner" "$tmp"
mv "$tmp" "$file"

# 只有本次备份成功才会执行到这里，连续失败时不会删掉旧备份。
find "$out" -maxdepth 1 -type f -name 'lecturelive-*.dump' -mtime "+$keep_days" -delete
echo "备份完成 $(basename "$file") $(stat -c %s "$file") 字节"
