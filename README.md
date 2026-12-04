# AI 추격전 랭킹 서버

게임(`ai-chasing.html`)은 fearplay 저장소의 GitHub Pages에서, 이 저장소는 Vercel에서 랭킹 서버로 실행됩니다.

```
api/run.js           POST /api/run      게임 시작 시 플레이 세션 생성
api/scores.js        GET  /api/scores   전체 랭킹
                     POST /api/scores   기록 등록 (서버 검증)
api/_lib.js          검증 · Supabase 호출 (비밀키는 서버에서만 사용)
supabase/schema.sql  Supabase SQL Editor에서 한 번 실행
```

## Vercel 환경변수
| 이름 | 값 |
|---|---|
| SUPABASE_URL | Supabase Project URL |
| SUPABASE_SECRET_KEY | Supabase Secret key (sb_secret_...) — 예전 프로젝트는 SUPABASE_SERVICE_ROLE_KEY 에 service_role 키 |
| ALLOWED_ORIGINS | https://nowednes.github.io |

## 게임 쪽 설정
fearplay 저장소의 `ai-chasing.html` 에서
`API_BASE: '/api',` → `API_BASE: 'https://(이 서버의 vercel 주소)/api',`

## 보안
- 비밀키는 Vercel 환경변수에만 있고 게임 파일에는 없습니다.
- Supabase 표는 RLS로 막혀 있어 서버(이 저장소)만 읽고 쓸 수 있습니다.
- 게임 시작 시각을 서버가 기록해, 실제 경과 시간보다 긴 생존 기록은 거부합니다. 한 판에 등록은 1회.
