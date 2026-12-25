# 베타 오늘의 핵심 일일 실행

저장소 루트에서 실행한다. 날짜 기본값은 한국 시간 오늘이다. 과거 날짜는 각 명령에 `--date YYYY-MM-DD`를 붙인다.

```bash
# 모델을 호출하지 않고 프롬프트만 확인
bash tools/run_insight.sh --prompt-only

# 보고서가 게시된 뒤 생성
bash tools/run_insight.sh

# 생성 결과와 beta/ 변경 전체를 검토한 뒤 게시
bash tools/publish_insight.sh
```

생성기는 당일 보관본을 먼저 찾고, 없으면 날짜가 일치하는 최신 보고서를 사용한다. 검증을 통과한 날짜별 파일이 이미 있으면 인덱스만 확인한다. 다시 만들려면 `--force`를 쓴다. Claude와 Codex 순서로 각각 최대 두 번 시도한다. `--no-claude`, `--no-codex`로 엔진을 제외하고 `--timeout SEC`로 시도별 제한 시간(기본 2400초)을 정한다.

결과는 `beta/data/insight/YYYY-MM-DD.json`과 같은 폴더의 `index.json`에 저장된다. 기존 예시 파일은 그대로 둔다. 수동으로 후처리와 검증만 실행할 수도 있다.

```bash
day=$(TZ=Asia/Seoul date +%F)
python3 tools/insight_finalize.py --date "$day" --input raw.json --output /tmp/insight.json
python3 tools/insight_validate.py --date "$day" --input /tmp/insight.json \
  --json-errors --errors-out /tmp/insight-errors.json
```

게시기는 검증 후 원격 main 변경을 반영하고 베타와 지정된 생성 도구만 커밋해 푸시한다. **`--no-push`도 커밋은 생성한다.** 검토만 할 때는 검증기를 쓴다.

| 코드 | 의미 |
| --- | --- |
| 0 | 성공, 이미 생성됨, 프롬프트만 생성 또는 게시할 변경 없음 |
| 1 | 단독 후처리 또는 검증 실패 |
| 2 | 사용법 또는 실행 환경 오류 |
| 3 | 잠금 충돌 |
| 4 | 당일 보고서 미게시 |
| 5 | 게시할 파일 없음 또는 검증 실패 |
| 6 | 게시 범위 위반, 원격 변경 반영 또는 푸시 실패 |
| 10 | 생성 시도 소진 또는 검증 실패 |

실행별 프롬프트와 시도별 원본, 후처리본, 오류, 사용량은 `/tmp/trade-brief-insight-runs/DATE-YYYYmmdd-HHMMSS/`에 남는다. 시도별 누적 사용량은 `/workspace/trade-brief-insight-usage.log`에 추가한다. 실행 계정에 이 로그의 쓰기 권한이 필요하다. `rc`는 명령 종료 코드이고 `valid=1`은 결과 검증 통과를 뜻한다.
