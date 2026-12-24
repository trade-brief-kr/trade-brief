"""직전 보관본과 조사 신규분으로 보고일 기준 인사 변동 목록을 만든다."""
import json
import unicodedata
from datetime import date, timedelta


def change_key(item):
    """표시 문자열은 유지하고 중복 판정에서만 공백·대소문자·전각 차이를 무시한다."""
    def normalized(field):
        value = item.get(field)
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f'personnelChanges: {field}에 비어 있지 않은 문자열이 필요합니다.')
        return ''.join(unicodedata.normalize('NFKC', value).casefold().split())

    return tuple(normalized(k) for k in ('date', 'country', 'position', 'person', 'change'))


def merge_personnel_changes(report_date, new_items, archive_dir):
    """같은 날 재실행 시 당일 보관본을 입력으로 사용하지 않는다."""
    if not isinstance(new_items, list):
        raise ValueError('personnelChanges: 배열이어야 합니다.')
    previous = max((p for p in archive_dir.glob('????-??-??.json') if p.stem < report_date),
                   default=None)
    # 보고일별 이월 기간(30일 → 7일 → 3일)의 시작일과 보고일을 모두 포함한다.
    if report_date >= '2026-12-24':
        retention_days = 3
    elif report_date >= '2026-12-16':
        retention_days = 7
    else:
        retention_days = 30
    cutoff = (date.fromisoformat(report_date) - timedelta(days=retention_days)).isoformat()
    unique = {}
    if previous:
        archived = json.loads(previous.read_text(encoding='utf-8'))
        # 이미 검증된 보관본에는 날짜 범위만 적용한다.
        for item in archived.get('personnelChanges', []):
            if cutoff <= item['date'] <= report_date:
                unique[change_key(item)] = item

    for item in new_items:
        if not isinstance(item, dict):
            raise ValueError('personnelChanges: 항목은 객체여야 합니다.')
        try:
            day = date.fromisoformat(item.get('date'))
        except (TypeError, ValueError):
            continue
        if day.isoformat() != item['date'] or not cutoff <= item['date'] <= report_date:
            continue
        if any(not isinstance(item.get(k), str) or not item[k].strip() for k in ('source', 'url')):
            continue
        unique[change_key(item)] = item  # 동일한 변동이면 신규 조사 내용 우선
    by_country = sorted(unique.values(), key=lambda item: item['country'])
    return sorted(by_country, key=lambda item: item['date'], reverse=True)
