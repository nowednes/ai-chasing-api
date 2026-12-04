// POST /api/run — 게임 시작 시 호출. 서버 시각으로 플레이 세션을 만들고 ID를 돌려줍니다.
import { sb, send, fail, cors } from './_lib.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(res, 405, { error: 'POST만 허용됩니다.' }); }
  try {
    const runId = await sb('rpc/start_run', { method: 'POST', body: '{}' });
    send(res, 200, { runId });
  } catch (e) { fail(res, e); }
}
