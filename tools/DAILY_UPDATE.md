# 일일 업데이트 절차 (매일 08:00 KST 예약 실행용)

작업 디렉터리: `/workspace/trade-brief` (원격 `main`, GitHub Pages가 `main /`에서 배포). `gh`는 `trade-brief-kr`로 로그인되어 있음.

## 원칙 (반드시 지킬 것)
- 회사 계정 Claude(`claude-work`)가 먼저 조사하고, 실행 실패나 사용량 한도 도달 시 자동으로 Codex가 대신한다.(2단계) 아래 원칙은 러너가 프롬프트와 후처리로 적용한다.
- **절대 지어내지 않는다.** 웹 검색으로 실제 기사 페이지를 열어 날짜와 매체를 확인한 내용만 쓴다.
- 출처(매체)나 게시 날짜를 확인할 수 없는 항목은 **삭제**한다. 기억이나 추측으로 채우지 않는다.
- 기간: 일반 기사는 **최근 24시간**, 러시아 Kommersant·RBC의 한국 통상 관련 기사는 **48시간**, 경제단체·연구기관 보고서는 **최근 3~4일 내 발간된 PDF**만 쓴다.
- 인사 변동(`personnelChanges`)은 최근 24~48시간에 새로 확인한 항목만 작성한다. 2026-12-24 보고서부터는 코드가 보고일 기준 최근 3일의 이전 항목을 자동 병합한다(2026-12-16~2026-12-23 보고서는 7일, 2026-12-15 보고서까지는 30일). 양 끝 날짜를 포함하므로 2026-12-24 보고서에는 2026-12-21~2026-12-24 변동이 남는다.
  - 차관·차관보 등 고위급 인사와 주한 대사도 조사한다.
  - 주재국 한국 대사(재외공관장)는 국내 언론 보도와 외교부 발표로 한국에서의 최초 발령·임명 발표일을 확인해 그 날짜를 항목의 date로 쓴다. 현지 신임장 제정 보도를 기다리지 않으며, 같은 대사의 같은 부임에 대한 신임장 제정 항목이 이미 이월된 경우 중복 등록하지 않는다.
- 검증된 Global Top Issues가 **5개 미만**이거나 게시 명령이 실패하면 **게시하지 않는다.** 커밋·푸시도 하지 않고 문제를 보고한다.
- `tools/research_prompt.md`(사용자 원문 프롬프트)는 수정하지 않는다. 과거 날짜의 `data/archive/*.json`도 수정하지 않는다.

## 단계
1. 준비
   ```sh
   cd /workspace/trade-brief && git checkout main && git pull --ff-only
   TZ=Asia/Seoul date +%F   # 오늘 날짜(KST) = 보고 날짜
   ```
2. 조사·`data/report.json` 작성 = **회사 계정 Claude 우선, 실패 시 Codex 자동 대체** 로 수행한다. 에이전트는 직접 웹 조사·기사 작성·report.json 편집을 하지 않는다 (사용자 지시).
   ```sh
   bash tools/run_research.sh; echo "rc=$?"
   ```
   - `run_research.sh`는 `run_claude_research.sh`(회사 계정 `claude-work`, 모델 opus, 로그 `/tmp/trade-brief-runs/claude-run-*/`)를 먼저 실행하고, 종료 코드가 0이 아니면 같은 인자로 `run_codex_research.sh`를 실행한다. 성공 시 마지막 줄은 `RESEARCH_ENGINE=claude` 또는 `RESEARCH_ENGINE=codex`다. 토큰은 절대 출력·기록하지 않는다.
   - 러너가 `tools/research_prompt.md` 원문 + README 스키마 + 위 원칙을 조사 엔진에 넘기고, 결과를 `tools/verify_report.py`로 후처리(게시일·스키마 검증; URL curl 재확인은 기본 OFF·조사 엔진의 검증 신뢰, 검증된 Top Issues 5개 미만이면 중단)한 뒤 통과본만 `data/report.json`에 쓴다. 러너별 최대 약 40분.
   - 종료 코드: `0` 성공 · `2` 환경 오류 · `10` Codex 실패 · `11` 타임아웃 · `12` 결과 없음/JSON 오류 · `13` 검증 실패(날짜, 스키마, Top Issues 5개 미만) · `14` 사전검증 실패.
   - **0이 아니면 여기서 멈춘다.** `data/report.json`은 변경되지 않은 상태다. 대신 조사해서 채우지 말고, 커밋·푸시 없이 실패 단계·종료 코드·사유(로그 `/tmp/trade-brief-runs/codex-run-*/`의 `codex.log`, `verify-log.json`)를 보고한다. `10`·`11`이면 1회까지 재실행 가능. (종료 코드는 마지막으로 실행된 러너, 즉 Codex 기준. Claude 단독 실행은 `run_claude_research.sh`)
3. (참고) 드라이런: `bash tools/run_research.sh --out /workspace/trade-brief-dryrun/report.json` (data/ 변경 없음)
4. 보고 시 (선택) `--check-links`를 켠 경우에만 `verify-log.json`의 `unverifiable`을 함께 적는다. 기본 경로는 curl 재확인 없음.
5. 검증·게시 (한 번에 처리, 같은 날 재실행 시 그 날짜를 덮어씀)
   ```sh
   python3 tools/publish_daily.py
   ```
   종료 코드가 0이 아니면 여기서 멈춘다. 이 경우 게시 파일은 변경되지 않는다. `git checkout -- data/report.json`으로 되돌리고 오류 메시지를 보고한다.
6. 커밋·푸시
   ```sh
   git add -A && git commit -m "Daily report $(TZ=Asia/Seoul date +%F)" && git push origin main
   ```
7. 라이브 확인 (Pages 반영까지 1~2분 대기, 최대 5분 재시도)
   ```sh
   curl -fsS "https://trade-brief-kr.github.io/trade-brief/data/report.json?v=$(date +%s)" | python3 -c "import json,sys;print(json.load(sys.stdin)['date'])"
   curl -fsS "https://trade-brief-kr.github.io/trade-brief/data/archive/index.json?v=$(date +%s)" | python3 -c "import json,sys;print(json.load(sys.stdin)[0]['date'])"
   ```
   두 값이 모두 오늘 날짜면 완료. 아니면 `gh run list -R trade-brief-kr/trade-brief -L 3`으로 Pages 배포 상태를 확인하고 보고한다.

## 보고 형식
성공: 날짜, Top Issues 5개 제목 요약, 소관과별 이슈 수, 링크 https://trade-brief-kr.github.io/trade-brief/
실패: 실패 단계, 오류 메시지, 게시하지 않았다는 사실.
