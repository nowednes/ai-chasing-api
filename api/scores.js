// GET  /api/scores  — 전체 랭킹 목록 (생존 시간 내림차순, 같으면 먼저 등록한 기록이 위)
// POST /api/scores  — { runId, name, seconds } 기록 등록 (서버에서 검증 후 저장)
import { sb, send, fail, cors, cleanName, cleanSeconds, cleanRunId, HttpError } from './_lib.js';

const PAGE = 1000;        // Supabase 한 번 응답 최대 행 수
const MAX_ROWS = 20000;   // 안전 상한 (이 이상은 페이지 단위로 늘려 조회)

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    if (req.method === 'GET') {
      // 모든 기록을 페이지 단위로 끝까지 읽음 (기록마다 별도 행, 덮어쓰기 없음)
      const rows = [];
      for (let from = 0; from < MAX_ROWS; from += PAGE) {
        const page = await sb(`scores?select=id,name,survival_seconds,created_at&order=survival_seconds.desc,created_at.asc,id.asc&limit=${PAGE}&offset=${from}`);
        rows.push(...page);
        if (page.length < PAGE) break;
      }
      return send(res, 200, {
        scores: rows.map(r => ({ id: r.id, name: r.name, seconds: r.survival_seconds, createdAt: Date.parse(r.created_at) }))
      });
    }
    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch (_) { body = null; } }
      if (!body || typeof body !== 'object') throw new HttpError(400, '잘못된 요청입니다.');
      const runId = cleanRunId(body.runId);
      const name = cleanName(body.name);
      const seconds = cleanSeconds(body.seconds);
      const out = await sb('rpc/submit_score', {
        method: 'POST',
        body: JSON.stringify({ p_run: runId, p_name: name, p_seconds: seconds })
      });
      const row = Array.isArray(out) ? out[0] : out;
      if (!row || !row.id) throw new HttpError(502, '기록 저장 결과를 확인할 수 없습니다.');
      return send(res, 200, { id: row.id, rank: Number(row.rank) });
    }
    res.setHeader('Allow', 'GET, POST');
    send(res, 405, { error: '허용되지 않은 메서드입니다.' });
  } catch (e) { fail(res, e); }
}
