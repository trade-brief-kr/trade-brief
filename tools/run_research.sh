#!/usr/bin/env bash
# 일일 조사 통합 러너: Codex 먼저, 실패(사용량 한도 등)하면 자동으로 Claude로 대체한다.
# 인자는 두 러너에 그대로 전달된다 (--out, --timeout, --check-links, ...).
# 종료 코드: 성공 0 / 실패 시 마지막으로 실행한 러너(Claude)의 종료 코드. 0일 때만 `python3 tools/publish_daily.py` 진행.
# 어느 러너가 썼는지는 마지막 줄 "RESEARCH_ENGINE=codex|claude" 로 출력된다.
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
bash "$DIR/run_codex_research.sh" "$@"; RC=$?
if [ $RC -eq 0 ]; then echo "RESEARCH_ENGINE=codex"; exit 0; fi
echo "[fallback] Codex 실패(rc=$RC) → Claude로 대체 실행" >&2
bash "$DIR/run_claude_research.sh" "$@"; RC=$?
if [ $RC -eq 0 ]; then echo "RESEARCH_ENGINE=claude"; fi
exit $RC
