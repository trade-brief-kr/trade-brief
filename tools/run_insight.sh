#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
export TZ=Asia/Seoul
export CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
for cmd in python3 flock timeout; do
  command -v "$cmd" >/dev/null || { echo "$cmd 명령 없음" >&2; exit 2; }
done

exec 9>>/tmp/trade-brief-insight.lock
flock -n 9 || { echo "다른 오늘의 핵심 생성이 실행 중" >&2; exit 3; }
for v in $(compgen -e | grep -E '^(DATA_GO_KR|GH_|GITHUB_|GIT_CONFIG_)|KEY|TOKEN|SECRET|PASSWORD' || true); do
  unset "$v"
done

# 검증기와 후처리기를 직접 불러와 모든 시도에 같은 입력과 규칙을 적용한다.
cd "$ROOT/tools"
exec python3 -B - "$@" <<'PYTHON'
"""일일 핵심 생성, 재시도, 사용량 기록과 검증 통과본 저장."""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from insight_validate import (
    DAILY, ROOT, SAMPLE, daily_dates, is_date, json_text, load_previous,
    load_report, read_object, report_path, validate,
)
from insight_finalize import finalize

KST = ZoneInfo("Asia/Seoul")
RUNS = Path("/tmp/trade-brief-insight-runs")
USAGE_LOG = Path("/workspace/trade-brief-insight-usage.log")
TEMPLATE = ROOT / "tools/insight_prompt.md"
COMMANDS = {"claude": "claude-work", "codex": "codex"}


def save(day, result=None):
    """완성된 파일을 같은 파일시스템에서 교체하고 인덱스를 마지막에 공개한다."""
    dates = set(daily_dates()) | {day}
    if SAMPLE.is_file():
        sample_day = read_object(SAMPLE)["date"]
        if not is_date(sample_day):
            raise ValueError("예시 날짜 오류")
        dates.add(sample_day)
    index = DAILY / "index.json"
    content = json_text({"latest": max(dates), "dates": sorted(dates)})
    if result is None and index.is_file() and index.read_text(encoding="utf-8") == content:
        return
    DAILY.mkdir(parents=True, exist_ok=True)
    target = DAILY / f"{day}.json"
    with tempfile.TemporaryDirectory(dir=DAILY) as tmp:
        new_index = Path(tmp) / "index.json"
        new_index.write_text(content, encoding="utf-8")
        backup = Path(tmp) / "old.json"
        if result is not None:
            new = Path(tmp) / target.name
            new.write_text(json_text(result), encoding="utf-8")
            if target.exists():
                shutil.copy2(target, backup)
            new.replace(target)
        try:
            new_index.replace(index)
        except OSError:
            if result is not None:
                if backup.exists():
                    backup.replace(target)
                else:
                    target.unlink()
            raise


def make_prompt(day, prev):
    text = TEMPLATE.read_text(encoding="utf-8")
    values = {"DATE": day, "REPORT_PATH": "report.json", "OUTPUT_PATH": "insight.json",
              "PREV_PATH": "prev-insight.json" if prev else "없음",
              "PREV_DATE": prev.get("date", "없음")}
    for key, value in values.items():
        text = text.replace("{{" + key + "}}", value)
    return text


def invoke(engine, seconds, work, log):
    command = ["timeout", "--kill-after=60", str(seconds), COMMANDS[engine]]
    if engine == "claude":
        command += ["-p", "--model", "opus", "--effort", "high", "--tools", "Read Write",
                    "--disallowedTools", "WebSearch WebFetch Bash", "--permission-mode",
                    "acceptEdits", "--no-session-persistence", "--output-format", "json"]
        output = "claude-output.json"
    else:
        command += ["exec", "--skip-git-repo-check", "--ephemeral", "--json",
                    "-c", 'model_reasoning_effort="high"', "-s", "workspace-write",
                    "-C", str(work), "-o", str(log / "codex-last-message.txt"), "-"]
        output = "codex-events.jsonl"
    with (log / "prompt.md").open("rb") as prompt, (log / output).open("wb") as out, \
            (log / f"{engine}.log").open("wb") as err:
        return subprocess.run(command, cwd=work, stdin=prompt, stdout=out, stderr=err).returncode


def codex_usage(path):
    totals = {}
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if not isinstance(event, dict) or event.get("type") != "turn.completed":
            continue
        if not isinstance(event.get("usage"), dict):
            continue
        for key, count in event["usage"].items():
            if isinstance(count, int):
                totals[key] = totals.get(key, 0) + count
    return totals


def metrics(engine, usage, response):
    usage = {k: v for k, v in usage.items() if type(v) is int}
    inputs = usage.get("input_tokens")
    outputs = usage.get("output_tokens")
    read = usage.get("cache_read_input_tokens", usage.get("cached_input_tokens"))
    creation = usage.get("cache_creation_input_tokens")
    total = usage.get("total_tokens")
    if total is None and inputs is not None and outputs is not None:
        total = inputs + outputs
        # Codex의 input_tokens에는 캐시 조회분이 이미 포함되어 있다.
        if engine == "claude":
            total += (read or 0) + (creation or 0)
    return dict(input_tokens=inputs, output_tokens=outputs, cache_read_tokens=read,
                cache_creation_tokens=creation, total_tokens=total,
                cost_usd=response.get("total_cost_usd"))


def record(log, start, day, engine, attempt, rc, valid, usage, response):
    elapsed = int((datetime.now(KST) - start).total_seconds())
    fields = dict(date=day, engine=engine, attempt=attempt, rc=rc, valid=int(valid),
                  elapsed_s=elapsed, **metrics(engine, usage, response))
    line = start.isoformat(timespec="seconds") + " " + " ".join(
        f"{k}={v if v is not None else 'NA'}" for k, v in fields.items())
    print(line, flush=True)
    for key in ("duration_ms", "num_turns"):
        fields[key] = response.get(key)
    (log / "usage.json").write_text(json_text(fields), encoding="utf-8")
    with USAGE_LOG.open("a", encoding="utf-8") as out:
        print(line, file=out)


def generate(args, engine, attempt, log, prompt, report, prev):
    log.mkdir()
    (log / "prompt.md").write_text(prompt, encoding="utf-8")
    errors, warnings = [], []
    response, usage = {}, {}
    result = None
    with tempfile.TemporaryDirectory(prefix="trade-brief-insight-", dir="/tmp") as tmp:
        work = Path(tmp)
        (work / "report.json").write_text(json_text(report), encoding="utf-8")
        if prev:
            (work / "prev-insight.json").write_text(json_text(prev), encoding="utf-8")
        start = datetime.now(KST)
        rc = invoke(engine, args.timeout, work, log)
        if rc:
            errors.append(f"{engine} 실행 실패 rc={rc}")
        try:
            if engine == "claude":
                response = read_object(log / "claude-output.json")
                if isinstance(response.get("usage"), dict):
                    usage = response["usage"]
                if response.get("is_error"):
                    errors.append("Claude is_error=true")
            else:
                usage = codex_usage(log / "codex-events.jsonl")
            if not errors:
                raw = work / "insight.json"
                if raw.is_file() and not raw.is_symlink():
                    text = raw.read_text(encoding="utf-8")
                elif isinstance(response.get("result"), str):
                    text = response["result"]
                else:
                    raise ValueError("insight.json 결과 파일 없음")
                (log / "raw.json").write_text(text, encoding="utf-8")
                result = finalize(text, args.date, report, prev)
                (log / "final.json").write_text(json_text(result), encoding="utf-8")
                errors, warnings = validate(result, args.date, report, prev)
        except (ValueError, OSError) as exc:
            errors.append(str(exc))
    (log / "errors.json").write_text(json_text(errors), encoding="utf-8")
    (log / "warnings.json").write_text(json_text(warnings), encoding="utf-8")
    record(log, start, args.date, engine, attempt, rc, not errors, usage, response)
    for issue in warnings + errors:
        print(issue, file=sys.stderr)
    return result, errors


def run(args):
    day = args.date
    path = report_path(day)
    if not path:
        print(f"{day} 글로벌 보고서가 아직 게시되지 않음 — 생성·게시하지 않음")
        return 4
    report = load_report(day, path)
    prev = load_previous(day)
    target = DAILY / f"{day}.json"
    if target.is_file() and not args.force and not args.prompt_only:
        try:
            errors, _ = validate(read_object(target), day, report, prev)
        except ValueError as exc:
            errors = [str(exc)]
        if not errors:
            save(day)
            print(f"{day} 이미 생성됨")
            return 0

    engines = [e for e, cmd in COMMANDS.items() if not getattr(args, "no_" + e) and shutil.which(cmd)]
    if not engines and not args.prompt_only:
        print("사용 가능한 생성 엔진 없음", file=sys.stderr)
        return 2
    prompt = make_prompt(day, prev)
    while True:
        now = datetime.now(KST)
        logdir = RUNS / f"{day}-{now:%Y%m%d-%H%M%S}"
        try:
            logdir.mkdir(parents=True, mode=0o700)
            break
        except FileExistsError:
            # 같은 초에 다시 실행해도 이전 시도 로그를 덮어쓰지 않는다.
            time.sleep(1 - now.microsecond / 1_000_000)
    (logdir / "prompt.md").write_text(prompt, encoding="utf-8")
    print(f"프롬프트 {logdir / 'prompt.md'}", flush=True)
    if args.prompt_only:
        return 0
    for engine in engines:
        request = prompt
        for attempt in (1, 2):
            log = logdir / f"{engine}-{attempt}"
            result, errors = generate(args, engine, attempt, log, request, report, prev)
            if not errors:
                save(day, result)
                print(f"검증 통과: {day}")
                print(f"RESEARCH_ENGINE={engine}")
                return 0
            request = prompt + "\n## 직전 시도의 오류를 수정해 전체 JSON을 다시 작성한다\n" + json_text(errors)
    print(f"생성 실패 (로그 {logdir})", file=sys.stderr)
    return 10


def main():
    parser = argparse.ArgumentParser(prog="run_insight.sh", description=__doc__)
    parser.add_argument("--date", default=datetime.now(KST).date().isoformat())
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--no-claude", action="store_true")
    parser.add_argument("--no-codex", action="store_true")
    parser.add_argument("--timeout", type=int, default=2400, metavar="SEC")
    parser.add_argument("--prompt-only", action="store_true")
    args = parser.parse_args()
    if not is_date(args.date) or args.timeout < 1:
        parser.error("날짜는 YYYY-MM-DD, 제한 시간은 양의 정수(초) 필요")
    try:
        return run(args)
    except (ValueError, OSError) as exc:
        print(f"실행 환경 오류: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
PYTHON
