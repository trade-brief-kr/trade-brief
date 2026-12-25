"""그날의 보고서와 이전 핵심을 기준으로 오늘의 핵심 JSON을 검사한다."""
import argparse
import json
import math
import re
import sys
import unicodedata
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DAILY = ROOT / "beta/data/insight"
SAMPLE = DAILY.with_suffix(".json")
IDS = ["neasia", "mea", "asean", "cis", "india"]
NO_NEWS = "새로 확인할 사항 없음"
FORBIDDEN = (
    "산업부", "과장", "국장", "산업통상자원부", "통상협력총괄과", "동북아통상과",
    "인도통상협력과", "아주통상과", "중동아프리카통상과", "대사관", "KOTRA",
    "코트라", "모니터링 필요", "한국에 대한 시사점",
)
URL = re.compile(r'https?://[^\s<>"]+', re.I)


def is_date(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


def invalid_constant(value):
    raise ValueError(f"JSON에서 허용하지 않는 값 {value}")


def parse_object(text):
    obj = json.loads(text, parse_constant=invalid_constant)
    if not isinstance(obj, dict):
        raise ValueError("최상위 값은 JSON 객체여야 합니다")
    return obj


def read_object(path):
    try:
        return parse_object(Path(path).read_text(encoding="utf-8"))
    except ValueError as exc:
        raise ValueError(f"{path} JSON 오류: {exc}") from exc


def json_text(value):
    return json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n"


def report_path(day, explicit=None):
    if not is_date(day):
        raise ValueError(f"잘못된 날짜 {day}")
    if explicit:
        return Path(explicit)
    archive = ROOT / "data/archive" / f"{day}.json"
    if archive.is_file():
        return archive
    latest = ROOT / "data/report.json"
    if latest.is_file() and read_object(latest).get("date") == day:
        return latest
    return None


def load_report(day, explicit=None):
    path = report_path(day, explicit)
    if not path:
        raise ValueError(f"{day} 보고서 없음")
    report = read_object(path)
    if report.get("date") != day:
        raise ValueError(f"{path} 보고서 날짜 불일치 (기대값 {day})")
    return report


def daily_dates():
    return sorted(p.stem for p in DAILY.glob("*.json") if is_date(p.stem) and p.is_file())


def previous_path(day):
    earlier = [d for d in daily_dates() if d < day]
    if earlier:
        return DAILY / f"{earlier[-1]}.json"
    if SAMPLE.is_file():
        sample_day = read_object(SAMPLE).get("date")
        if is_date(sample_day) and sample_day < day:
            return SAMPLE
    return None


def load_previous(day, explicit=None):
    path = explicit or previous_path(day)
    if not path:
        return {}
    prev = read_object(path)
    if not is_date(prev.get("date")) or prev["date"] >= day:
        raise ValueError(f"{path} 이전 핵심의 date는 {day} 이전이어야 합니다")
    return prev


def objects(items):
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def empty_departments(report):
    return [d.get("id") for d in objects(report.get("departments")) if d.get("issues") == []]


def previous_checks(prev, dept_id):
    for dept in objects(prev.get("departments")):
        if dept.get("id") == dept_id:
            return objects(dept.get("checks"))
    return []


def check_key(check):
    text = check.get("text")
    if not isinstance(text, str):
        return ""
    return "".join(c for c in text if not c.isspace() and not unicodedata.category(c).startswith("P"))


def strings(value, path="$"):
    if isinstance(value, dict):
        for key, item in value.items():
            yield from strings(item, f"{path}.{key}")
    elif isinstance(value, list):
        for i, item in enumerate(value):
            yield from strings(item, f"{path}[{i}]")
    elif isinstance(value, str):
        yield path, value


def url_key(url):
    if not isinstance(url, str) or not URL.fullmatch(url):
        return None
    try:
        if urlsplit(url).hostname:
            return url.rstrip("/")
    except ValueError:
        pass
    return None


def urls(document):
    found = set()
    for _, text in strings(document):
        for match in URL.finditer(text):
            value = match.group()
            # 원문 URL과 문장 안에서 괄호나 구두점으로 끝난 URL을 모두 인식한다.
            for candidate in (value, value.rstrip(".,;:!?)]}'»。’”")):
                key = url_key(candidate)
                if key:
                    found.add(key)
    return found


def permutation(values):
    return isinstance(values, list) and len(values) == len(IDS) and all(i in values for i in IDS)


def validate(data, day, report, prev):
    errors, warnings = [], []
    today_urls = urls(report)
    all_urls = today_urls | urls(prev)
    empty = empty_departments(report)
    schedule_urls = today_urls | {url_key(s.get("url")) for s in objects(prev.get("schedule"))}

    def array(parent, name, path, required=False):
        items = parent.get(name)
        if not isinstance(items, list) or (required and not items):
            errors.append(f"{path}.{name}: {'1개 이상 ' if required else ''}배열 필요")
            return []
        return items

    def fields(item, path, names):
        if not isinstance(item, dict):
            errors.append(f"{path}: 객체 필요")
            return False
        for name in names:
            value = item.get(name)
            if name == "value" and (type(value) is int or isinstance(value, float) and math.isfinite(value)):
                continue
            if not isinstance(value, str) or not value.strip():
                errors.append(f"{path}.{name}: 비어 있지 않은 문자열 필요")
        return True

    def citation(item, path, allowed, names=("text",)):
        if not fields(item, path, (*names, "source", "url")):
            return
        key = url_key(item.get("url"))
        if not key:
            errors.append(f"{path}.url: http(s) URL 필요")
        elif key not in allowed:
            errors.append(f"{path}.url: 허용된 출처에 없는 URL {item['url']}")

    if data.get("date") != day:
        errors.append(f"date: {day} 필요")
    if not permutation(data.get("order")):
        errors.append(f"order: {IDS}를 각각 한 번씩 포함해야 합니다")
    depts = array(data, "departments", "$")
    if not permutation([d.get("id") if isinstance(d, dict) else None for d in depts]):
        errors.append(f"departments: {IDS}를 각각 한 번씩 포함해야 합니다")

    for i, dept in enumerate(depts):
        path = f"departments[{i}]"
        if not fields(dept, path, ("id", "core")):
            continue
        dept_id = dept.get("id")
        no_news = dept.get("core") == NO_NEWS
        if dept_id in empty and not no_news:
            errors.append(f"{path}.core: {dept_id}의 issues가 0건이므로 '{NO_NEWS}' 필요")
        allowed = all_urls if no_news else today_urls
        for name in ("why", "change"):
            citation(dept.get(name), f"{path}.{name}", allowed)
        if dept.get("stat") is not None:
            citation(dept["stat"], f"{path}.stat", allowed, ("name", "value", "basis", "meaning"))
        for name in ("facts", "views"):
            for j, item in enumerate(array(dept, name, path)):
                citation(item, f"{path}.{name}[{j}]", allowed,
                         ("by", "text") if name == "views" else ("text",))

        old = {check_key(c) for c in previous_checks(prev, dept_id)} - {""}
        for j, check in enumerate(array(dept, "checks", path, required=True)):
            loc = f"{path}.checks[{j}]"
            if not fields(check, loc, ("text", "where")):
                continue
            key = check_key(check)
            if (no_news and key in old) or check.get("carried") is True:
                if (check.get("carried") is not True or not prev
                        or check.get("carriedFrom") != prev["date"]):
                    errors.append(f"{loc}: carried=true 및 carriedFrom=이전 핵심 날짜 필요")
            if re.fullmatch(r"(?:지속(?:적)?|상시|계속)?모니터링(?:하기|할것|요망)?", key):
                warnings.append(f"{loc}.text: 확인할 대상을 구체적으로 적어 주세요")

    for i, item in enumerate(array(data, "schedule", "$")):
        path = f"schedule[{i}]"
        if not isinstance(item, dict):
            errors.append(f"{path}: 객체 필요")
            continue
        when = item.get("date")
        if when != "" and not is_date(when):
            errors.append(f'{path}.date: YYYY-MM-DD 또는 "" 필요')
        elif when and when < day:
            errors.append(f"{path}.date: 지난 일정 {when}")
        if any(x not in IDS for x in array(item, "dept", path, required=True)):
            errors.append(f"{path}.dept: 유효하지 않은 id")
        citation(item, path, schedule_urls)

    for path, value in strings(data):
        for word in FORBIDDEN:
            if word in value:
                errors.append(f"{path}: 금지 표현 '{word}'")
    return errors, warnings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", required=True)
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--prev", type=Path)
    parser.add_argument("--json-errors", action="store_true")
    parser.add_argument("--errors-out", type=Path)
    args = parser.parse_args()
    try:
        errors, warnings = validate(read_object(args.input), args.date,
                                    load_report(args.date, args.report),
                                    load_previous(args.date, args.prev))
    except (ValueError, OSError) as exc:
        errors, warnings = [str(exc)], []
    for warning in warnings:
        print(f"경고: {warning}", file=sys.stderr)
    encoded = json.dumps(errors, ensure_ascii=False) if args.json_errors else "\n".join(errors)
    if args.errors_out:
        try:
            args.errors_out.write_text(encoded + "\n", encoding="utf-8")
        except OSError as exc:
            print(exc, file=sys.stderr)
            return 1
    if errors:
        print(encoded, file=sys.stderr)
        return 1
    print(f"검증 통과: {args.date}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
