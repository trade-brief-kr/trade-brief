#!/usr/bin/env bash
set -euo pipefail
export TZ=Asia/Seoul
cd "$(dirname "${BASH_SOURCE[0]}")/.."
day=$(date +%F)
push=1
usage() { echo "사용법: bash tools/publish_insight.sh [--date YYYY-MM-DD] [--no-push]"; }
while (($#)); do
  case "$1" in
    --date) [[ $# -ge 2 ]] || { usage >&2; exit 2; }; day=$2; shift 2 ;;
    --no-push) push=0; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
done
if [[ ! $day =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || [[ $(date -d "$day" +%F 2>/dev/null) != "$day" ]]; then
  usage >&2
  exit 2
fi
exec 9>>/tmp/trade-brief-insight-publish.lock
flock -w 120 9 || { echo "다른 오늘의 핵심 게시가 실행 중" >&2; exit 3; }

validate_insight() {
  local file="beta/data/insight/$day.json"
  [[ -f $file ]] || { echo "$file 없음 — 게시하지 않음" >&2; exit 5; }
  python3 -B tools/insight_validate.py --date "$day" --input "$file" ||
    { echo "$day 오늘의 핵심 검증 실패 — 게시하지 않음" >&2; exit 5; }
}

# 생성 도구로 추가한 파일만 열거해 다른 도구의 변경은 건드리지 않는다.
tools=(tools/insight_validate.py tools/insight_finalize.py
       tools/insight_prompt.md tools/run_insight.sh tools/publish_insight.sh
       tools/INSIGHT_DAILY.md)
allowed_path() {
  local path
  [[ $1 == beta/* ]] && return 0
  for path in "${tools[@]}"; do
    [[ $1 == "$path" ]] && return 0
  done
  return 1
}
check_staged() {
  local path
  while IFS= read -r -d '' path; do
    if ! allowed_path "$path"; then
      echo "게시 범위 밖의 파일이 스테이징됨 — 중단: $path" >&2
      exit 6
    fi
  done < <(git diff --cached --no-renames --name-only -z)
  # 프로세스 치환으로 실행한 git diff 자체가 실패해도 게시를 중단한다.
  wait "$!" || { echo "스테이징 목록 조회 실패 — 중단" >&2; exit 6; }
}

validate_insight
check_staged
git pull --rebase --autostash origin main || { echo "원격 변경 반영 실패 — 게시 중단" >&2; exit 6; }
validate_insight
check_staged
git ls-files -z --modified --others --exclude-standard | while IFS= read -r -d '' path; do
  if ! allowed_path "$path"; then
    echo "경고: 게시 범위 밖 변경은 제외합니다: $path" >&2
  fi
done

git add -A -- beta/ "${tools[@]}"
check_staged
if git diff --cached --quiet; then
  echo "게시할 변경 없음"
  exit 0
fi
git commit -m "Beta insight $day"
if ((push)) && ! git push origin main; then
  echo "푸시 실패 — 원격 변경 반영 후 한 번 더 시도" >&2
  git pull --rebase --autostash origin main || exit 6
  validate_insight
  git push origin main || exit 6
fi
