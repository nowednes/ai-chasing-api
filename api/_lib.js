// 서버 전용 공통 코드 (파일명이 _ 로 시작하므로 Vercel이 API 경로로 노출하지 않음)
// 비밀키는 환경변수에서만 읽고, 브라우저로 절대 보내지 않습니다.

// 'https://xxx.supabase.co' 만 필요. 뒤에 /rest/v1 등 어떤 경로가 붙어 있어도 주소의 앞부분(origin)만 사용
function cleanUrl(v) {
  v = (v || '').trim().replace(/^['"]|['"]$/g, '');
  if (!v) return '';
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  try { return new URL(v).origin; } catch (_) { return ''; }
}
const SUPABASE_URL = cleanUrl(process.env.SUPABASE_URL);
// 새 secret 키(sb_secret_...)와 예전 service_role 키 둘 다 지원
const SERVICE_KEY = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim().replace(/^['"]|['"]$/g, '');
const IS_JWT = SERVICE_KEY.startsWith('eyJ'); // 예전 service_role 키만 JWT 형식

export const NAME_MAX = 12;
const NAME_RE = /^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 _.\-]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BAD = ['시발', '씨발', 'ㅅㅂ', '병신', 'ㅂㅅ', '좆', '개새', '니애미', '느금', 'fuck', 'shit', 'bitch', 'admin', '운영자'];

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function cleanName(raw) {
  if (typeof raw !== 'string') throw new HttpError(400, '이름을 입력해 주세요.');
  const name = raw.replace(/\s+/g, ' ').trim();
  if (!name) throw new HttpError(400, '이름을 입력해 주세요.');
  if ([...name].length > NAME_MAX) throw new HttpError(400, `이름은 ${NAME_MAX}자 이내로 입력해 주세요.`);
  if (!NAME_RE.test(name)) throw new HttpError(400, '한글, 영문, 숫자, 공백, _ . - 만 사용할 수 있어요.');
  const low = name.toLowerCase().replace(/[\s_.\-]/g, '');
  if (BAD.some(b => low.includes(b))) throw new HttpError(400, '사용할 수 없는 이름이에요.');
  return name;
}

export function cleanSeconds(v) {
  if (!Number.isInteger(v) || v < 0 || v > 7200) throw new HttpError(400, '생존 시간이 올바르지 않습니다.');
  return v;
}

export function cleanRunId(v) {
  if (typeof v !== 'string' || !UUID_RE.test(v)) throw new HttpError(400, '유효하지 않은 플레이 기록입니다.');
  return v;
}

// Supabase REST(PostgREST) 호출 — 의존성 없이 fetch 사용
export async function sb(path, init = {}) {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new HttpError(500, '서버에 데이터베이스 환경변수가 설정되지 않았습니다.');
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: SERVICE_KEY,
        ...(IS_JWT ? { Authorization: `Bearer ${SERVICE_KEY}` } : {}), // 새 키는 apikey 헤더로만 전달
        'Content-Type': 'application/json',
        ...(init.headers || {})
      }
    });
  } catch (e) {
    throw new HttpError(502, '데이터베이스에 연결할 수 없습니다.');
  }
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (_) { body = text; }
  if (!res.ok) {
    const msg = (body && body.message) || '';
    if (msg.includes('RUN_INVALID')) throw new HttpError(400, '이미 등록했거나 만료된 플레이 기록입니다.');
    if (msg.includes('TIME_INVALID')) throw new HttpError(400, '생존 시간이 서버 기록과 맞지 않습니다.');
    if (msg.includes('NAME_INVALID')) throw new HttpError(400, '이름 형식이 올바르지 않습니다.');
    console.error('Supabase error', res.status, body);
    // 원인 파악용 코드만 덧붙임 (비밀 정보는 포함하지 않음)
    const code = (body && body.code) || res.status;
    let hint = '';
    if (code === '42501') hint = ' — 표 권한이 없습니다. schema.sql 의 grant 문을 실행하세요.';
    else if (code === 'PGRST205' || code === '42P01') hint = ' — 랭킹 표가 없습니다. schema.sql 을 실행하세요.';
    else if (res.status === 401 || res.status === 403) hint = ' — Supabase 키가 올바르지 않습니다.';
    else if (code === 'PGRST125') hint = ' — SUPABASE_URL 값을 확인하세요.';
    throw new HttpError(502, `데이터베이스 처리 중 오류가 발생했습니다. (코드: ${code})${hint} [서버 버전 2]`);
  }
  return body;
}

// CORS: 게임 페이지(GitHub Pages 등)가 다른 주소에서 이 API를 부를 수 있게 허용
// ALLOWED_ORIGINS 환경변수에 허용할 주소를 쉼표로 적습니다. 예) https://아이디.github.io
// 비워 두면 모든 주소에서 호출을 허용합니다. (키·쿠키를 쓰지 않으므로 기록 검증은 서버가 그대로 수행)
const ALLOWED = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
export function cors(req, res) {
  const origin = req.headers && req.headers.origin;
  if (!ALLOWED.length) res.setHeader('Access-Control-Allow-Origin', '*');
  else if (origin && ALLOWED.includes(origin)) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') { res.status(204).end(); return true; }
  return false;
}

export function send(res, status, obj) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(obj);
}

export function fail(res, e) {
  const status = e instanceof HttpError ? e.status : 500;
  if (!(e instanceof HttpError)) console.error(e);
  send(res, status, { error: e instanceof HttpError ? e.message : '서버 오류가 발생했습니다.' });
}
