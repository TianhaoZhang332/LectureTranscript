#!/bin/bash
# 将根目录 .env 的识别与翻译密钥写入服务器的 .env，然后重启后端。
# 用法：deploy/push-keys.sh ubuntu@HOST [ssh 参数，如 -i KEY]
# 密钥经 SSH 标准输入传输，不出现在命令行或输出中。
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $# -ge 1 ]] || { echo "用法：deploy/push-keys.sh ubuntu@HOST [ssh 参数]" >&2; exit 2; }
host="$1"; shift
dir="${REMOTE_DIR:-/opt/lecturelive}"
[[ "$dir" =~ ^/[A-Za-z0-9._/-]+$ ]] || { echo "REMOTE_DIR 无效" >&2; exit 2; }

keys="$(sed -nE -e 's/^ASSEMBLY_API_KEY=/ASSEMBLYAI_API_KEY=/' \
  -e '/^(ASSEMBLYAI|DEEPSEEK|OPENAI)_API_KEY=.+/p' .env)"
[[ -n "$keys" ]] || { echo ".env 中没有可用的密钥" >&2; exit 1; }
if grep -q '^DEEPSEEK_API_KEY=' <<<"$keys"; then
  keys+=$'\nAPP_TRANSLATION_ENABLED=true'
fi

printf '%s\n' "$keys" | ssh "$@" "$host" "set -eu; cd '$dir'; umask 077
cp .env .env.new
while IFS= read -r line; do
  { grep -v \"^\${line%%=*}=\" .env.new || true; printf '%s\n' \"\$line\"; } > .env.tmp
  mv .env.tmp .env.new
done
mv .env.new .env
sudo docker compose up -d --wait --wait-timeout 120"
echo "已更新：$(sed 's/=.*//' <<<"$keys" | tr '\n' ' ')"
