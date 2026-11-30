#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKTREE_ROOT="${ROOT_DIR}/.worktrees"

usage() {
  cat <<'EOF'
NeuroPace Git Worktree 管理工具

用法:
  bash scripts/worktree.sh list
  bash scripts/worktree.sh add <name> [branch]
  bash scripts/worktree.sh remove <name>
  bash scripts/worktree.sh merge <name>
EOF
}

cmd="${1:-}"

case "$cmd" in
  list)
    git -C "$ROOT_DIR" worktree list
    ;;

  add)
    name="${2:-}"
    if [[ -z "$name" ]]; then
      echo "错误: 请指定 worktree 名称，例如: bash scripts/worktree.sh add ui-polish" >&2
      exit 1
    fi
    branch="${3:-feat/${name}}"
    wt_dir="${WORKTREE_ROOT}/${name}"

    if [[ -e "$wt_dir" ]]; then
      echo "Worktree 已存在: $wt_dir"
      exit 0
    fi

    mkdir -p "$WORKTREE_ROOT"

    if git -C "$ROOT_DIR" show-ref --verify --quiet "refs/heads/${branch}"; then
      git -C "$ROOT_DIR" worktree add "$wt_dir" "$branch"
    else
      git -C "$ROOT_DIR" worktree add -b "$branch" "$wt_dir" main
    fi

    # 共享根目录 node_modules，避免每个 worktree 重复安装依赖
    if [[ -d "${ROOT_DIR}/node_modules" && ! -e "${wt_dir}/node_modules" ]]; then
      ln -s "${ROOT_DIR}/node_modules" "${wt_dir}/node_modules"
    fi

    echo "已创建 worktree: ${wt_dir} (分支: ${branch})"
    ;;

  remove)
    name="${2:-}"
    if [[ -z "$name" ]]; then
      echo "错误: 请指定要移除的 worktree 名称" >&2
      exit 1
    fi
    wt_dir="${WORKTREE_ROOT}/${name}"

    if [[ -L "${wt_dir}/node_modules" ]]; then
      rm -f "${wt_dir}/node_modules"
    fi

    if [[ -d "$wt_dir" ]]; then
      git -C "$ROOT_DIR" worktree remove --force "$wt_dir"
    fi
    git -C "$ROOT_DIR" worktree prune
    echo "已移除 worktree: ${wt_dir}"
    ;;

  merge)
    name="${2:-}"
    if [[ -z "$name" ]]; then
      echo "错误: 请指定要合并回 main 的 worktree 名称" >&2
      exit 1
    fi
    branch="${3:-feat/${name}}"
    current_branch="$(git -C "$ROOT_DIR" rev-parse --abbrev-ref HEAD)"
    if [[ "$current_branch" != "main" ]]; then
      echo "错误: 请先确保根目录处于 main 分支 (当前: ${current_branch})" >&2
      exit 1
    fi
    git -C "$ROOT_DIR" merge --no-ff "$branch" -m "merge: integrate ${branch} into main"
    echo "已将分支 ${branch} 并入 main"
    ;;

  *)
    usage
    exit 1
    ;;
esac
