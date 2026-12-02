# 作業名は初回だけ決める。同じセッションを再開した場合は保存済みの名前を使う。
agent_work_dir() {
  local root="$1" sid="$2" name="${3:-session}" base existing
  [[ "$sid" =~ ^[a-zA-Z0-9_-]+$ ]] || return 1
  base="${XDG_STATE_HOME:-$HOME/.local/state}/agent-work/${root##*/}"
  for existing in "$base"/*--"$sid"; do
    if [[ -d "$existing" ]]; then
      printf '%s\n' "$existing"
      return
    fi
  done
  [[ "$name" != */* && "$name" != .* && -n "$name" ]] || return 1
  printf '%s/%s--%s\n' "$base" "$name" "$sid"
}
