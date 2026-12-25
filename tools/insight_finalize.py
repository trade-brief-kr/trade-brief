"""모델이 작성한 오늘의 핵심을 게시 전 검증용 JSON으로 정리한다."""
import argparse
import re
import sys
from datetime import date
from pathlib import Path

from insight_validate import (
    IDS, NO_NEWS, check_key, empty_departments, is_date, json_text, load_previous,
    load_report, objects, parse_object, previous_checks,
)

# 연도가 있는 날짜 전체를 먼저 소비해 뒤의 월·일을 다른 해로 다시 읽지 않는다.
CHECK_DATE = re.compile(
    r"(?<!\d)(?:(\d{4})[.-](\d{1,2})[.-](\d{1,2})"
    r"|(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일"
    r"|(\d{1,2})\.(\d{1,2})(?!\s*(?:%|퍼센트|달러)|(?:억|만|조|배|원|톤)(?![가-힣])))"
    r"(?!\d)"
)


def check_date(match, today):
    year, month, day, ky, km, kd, dm, dd = match.groups()
    month, day = int(month or km or dm), int(day or kd or dd)
    if year or ky:
        years = [int(year or ky)]
    else:
        # 2월 29일은 인접한 윤년 사이가 최대 8년이다. 거리가 같으면 올해를 우선한다.
        span = 8 if (month, day) == (2, 29) else 1
        years = range(today.year - span, today.year + span + 1)
    candidates = []
    for y in years:
        try:
            candidates.append(date(y, month, day))
        except ValueError:
            continue
    return min(candidates, key=lambda d: (abs(d - today), d.year != today.year), default=None)


def expired(check, today):
    if not isinstance(check, dict) or not isinstance(check.get("text"), str):
        return False
    for match in CHECK_DATE.finditer(check["text"]):
        when = check_date(match, today)
        if when is not None and when < today:
            return True
    return False


def clean_schedule(items, day):
    result, seen = [], {}
    for item in items:
        if not isinstance(item, dict) or not isinstance(item.get("text"), str):
            result.append(item)  # 형식 오류는 검증기에 전달
            continue
        when = item.get("date")
        if when != "" and not is_date(when):
            result.append(item)
            continue
        if when and when < day:
            continue
        key = (when, item["text"].strip())
        if key in seen:
            first = seen[key]
            if isinstance(first.get("dept"), list) and isinstance(item.get("dept"), list):
                for dept_id in item["dept"]:
                    if dept_id not in first["dept"]:
                        first["dept"].append(dept_id)
                if item.get("main") is True:
                    first["main"] = True
                if item.get("short") and not first.get("short"):
                    first["short"] = item["short"]
                continue
        seen[key] = item
        result.append(item)

    def sort_key(item):
        when = item.get("date") if isinstance(item, dict) else None
        return when if is_date(when) else "~"

    return sorted(result, key=sort_key)


def finalize(raw, day, report, prev):
    fence = re.fullmatch(r"\s*```(?:json)?\s*(.*?)\s*```\s*", raw, re.S | re.I)
    data = parse_object(fence[1] if fence else raw)
    today = date.fromisoformat(day)
    data.setdefault("order", prev.get("order") or IDS)
    empty = empty_departments(report)
    for dept in objects(data.get("departments")):
        dept_id = dept.get("id")
        if dept_id in empty:
            dept["core"] = NO_NEWS
        stat = dept.get("stat")
        if isinstance(stat, dict) and (stat.get("value") is None or not str(stat["value"]).strip()):
            del dept["stat"]

        old = previous_checks(prev, dept_id)
        old_keys = {check_key(c) for c in old} - {""}
        checks = dept.get("checks")
        if checks is None:
            checks = []
        if not isinstance(checks, list):
            continue
        checks = [c for c in checks if not expired(c, today)]
        if not checks and dept.get("core") == NO_NEWS:
            checks = [c.copy() for c in old if check_key(c) and not expired(c, today)]
        for check in objects(checks):
            if check_key(check) in old_keys:
                check.update(carried=True, carriedFrom=prev["date"])
        dept["checks"] = checks

    if isinstance(data.get("schedule"), list):
        data["schedule"] = clean_schedule(data["schedule"], day)
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", required=True)
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--prev", type=Path)
    args = parser.parse_args()
    try:
        data = finalize(args.input.read_text(encoding="utf-8"), args.date,
                        load_report(args.date), load_previous(args.date, args.prev))
        args.output.write_text(json_text(data), encoding="utf-8")
    except (ValueError, OSError) as exc:
        print(f"후처리 실패: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
