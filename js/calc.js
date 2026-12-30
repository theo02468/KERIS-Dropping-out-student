/* =============================================================================
 * calc.js — 학업중단 대시보드 데이터·계산 (화면 그리기 없음)
 *   · 기준 정보 : 학년도·학년·시군·교육지원청·학교유형·지표·사유 목록
 *   · 데이터    : applyReal(T1, T2, T3, T4, -, T5) → SCHOOLS (학교별 · 학년연도별 값)
 *   · 집계      : agg(학교목록, 학년도, 학년) → 학업중단·학생수·비율·지표(학교폭력·상담·출결)
 *   · 통계      : spearmanInfo / pearsonInfo (상관계수·추세선)
 *   · 표시 형식 : f1 · f2 · fi · fmtN · signed (결측은 '—' / '자료 미확보')
 * 결측 원칙: 자료가 없거나 숫자가 결측이면 0으로 보지 않고 계산에서 분자·분모 함께 제외
 * 출결: T5 결과 CSV(T_SABAM16350V01)를 읽는다 · 파이썬 module_06이 [나이스]재적및출결현황(IN4)을 합산한 실데이터
 *         T5는 학교코드암호화(SCHL_CD_ENCPT)로 저장 → 운영은 모비젠에서 복호화해 제공
 *         로컬은 server.py 가 REF1 매핑 CSV로 SCHL_CD 를 메모리에서 붙여 보냄 (매핑 CSV 없으면 출결 '자료 없음')
 *   ※ 화면 그리기 도우미(togStyle·band·arcPath)는 charts.js 로 옮김
 * ========================================================================== */
const YEARS = [2020, 2021, 2022, 2023, 2024, 2025];
const YF = { 2020: 0.86, 2021: 0.90, 2022: 0.95, 2023: 0.99, 2024: 1.03, 2025: 1.07 };
const GRADES = ["전체", "1학년", "2학년", "3학년"];
const GF = { "전체": 1, "1학년": 0.72, "2학년": 1.00, "3학년": 1.28 };
const GI = { "전체": 1, "1학년": 0.92, "2학년": 1.0, "3학년": 1.08 };

const R = (n, c, r, base) => ({ name: n, col: c, row: r, base: base });
const REGIONS = [
  R("연천군", 3, 1, 1.86), R("포천시", 4, 1, 1.72), R("가평군", 5, 1, 1.69),
  R("파주시", 2, 2, 1.29), R("양주시", 3, 2, 1.42), R("동두천시", 4, 2, 1.81), R("남양주시", 5, 2, 1.18),
  R("김포시", 1, 3, 1.15), R("고양시", 2, 3, 0.98), R("의정부시", 3, 3, 1.46), R("구리시", 4, 3, 0.99), R("하남시", 5, 3, 0.94), R("양평군", 6, 3, 1.48),
  R("부천시", 1, 4, 1.34), R("광명시", 2, 4, 1.02), R("과천시", 3, 4, 0.62), R("성남시", 4, 4, 1.05), R("광주시", 5, 4, 1.21), R("여주시", 6, 4, 1.52),
  R("시흥시", 1, 5, 1.55), R("안산시", 2, 5, 1.62), R("안양시", 3, 5, 0.92), R("의왕시", 4, 5, 0.86), R("용인시", 5, 5, 0.88), R("이천시", 6, 5, 1.33),
  R("화성시", 2, 6, 1.24), R("군포시", 3, 6, 0.95), R("수원시", 4, 6, 1.12), R("오산시", 5, 6, 1.37), R("안성시", 6, 6, 1.66),
  R("평택시", 3, 7, 1.58)
];
const OFFICE = {
  "수원시": "수원교육지원청", "고양시": "고양교육지원청", "용인시": "용인교육지원청", "성남시": "성남교육지원청",
  "부천시": "부천교육지원청", "안산시": "안산교육지원청", "남양주시": "구리남양주교육지원청", "구리시": "구리남양주교육지원청",
  "안양시": "안양과천교육지원청", "과천시": "안양과천교육지원청", "화성시": "화성오산교육지원청", "오산시": "화성오산교육지원청",
  "평택시": "평택교육지원청", "의정부시": "의정부교육지원청", "시흥시": "시흥교육지원청", "파주시": "파주교육지원청",
  "광명시": "광명교육지원청", "김포시": "김포교육지원청", "군포시": "군포의왕교육지원청", "의왕시": "군포의왕교육지원청",
  "광주시": "광주하남교육지원청", "하남시": "광주하남교육지원청", "이천시": "이천교육지원청", "양주시": "동두천양주교육지원청",
  "동두천시": "동두천양주교육지원청", "안성시": "안성교육지원청", "포천시": "포천교육지원청", "여주시": "여주교육지원청",
  "양평군": "양평교육지원청", "가평군": "가평교육지원청", "연천군": "연천교육지원청"
};
const OFFICES = (function () {
  var seen = {}, out = [];
  REGIONS.forEach(function (r) { var o = OFFICE[r.name]; if (!seen[o]) { seen[o] = 1; out.push(o); } });
  return out.sort();
})();

const STYPES = [
  { k: "일반고", m: 1.00, c: "#1c589c" },
  { k: "자율고", m: 0.74, c: "oklch(0.55 0.14 305)" },
  { k: "특성화고", m: 1.42, c: "oklch(0.64 0.15 48)" },
  { k: "특목고", m: 0.56, c: "oklch(0.6 0.1 165)" }
];
const IND = [
  { key: "violence", label: "학교폭력 조치 학생", metric: "학교폭력 조치 학생 비율", josa: "과", short: "학교폭력 조치", unit: "%", grade: false, b0: 0.3, b1: 1.6, k: 0.32, cntName: "가해+피해 학생", cntUnit: "명" },
  { key: "attend", label: "학생 1명당 무단결석일수", metric: "학생 1명당 평균 무단결석일수", josa: "와", short: "학생 1명당 무단결석일수", unit: "일", grade: false, b0: 0.3, b1: 1.6, k: 0.4, cntName: "무단결석일수", cntUnit: "일" },
  { key: "emotion", label: "학생 1명당 교내상담 건수", metric: "학생 1명당 평균 상담건수", josa: "와", short: "학생 1명당 교내상담 건수", unit: "건", grade: false, b0: 8, b1: 28, k: 0.45, cntName: "전문상담 건수", cntUnit: "건" }
];
const IND_BY = {};
IND.forEach(function (a) { IND_BY[a.key] = a; });
const DROP_KINDS = [
  { k: "자퇴_질병", s: "질병", g: "자퇴", base: 0.08, c: "#063a74" },
  { k: "자퇴_가사", s: "가사", g: "자퇴", base: 0.02, c: "#063a74" },
  { k: "자퇴_부적응", s: "부적응", g: "자퇴", base: 0.30, c: "#063a74" },
  { k: "자퇴_해외출국", s: "해외출국", g: "자퇴", base: 0.10, c: "#063a74" },
  { k: "자퇴_기타", s: "기타", g: "자퇴", base: 0.42, c: "#063a74" },
  { k: "퇴학_학교폭력", s: "학교폭력", g: "퇴학", base: 0.02, c: "#063a74" },
  { k: "퇴학_학칙위반", s: "학칙위반", g: "퇴학", base: 0.055, c: "#063a74" },
  { k: "제적·유예·면제", s: "제적·유예·면제", g: "제적·유예·면제", base: 0.004, c: "#063a74" }
];
const DROP_GROUPS = ["자퇴", "퇴학", "제적·유예·면제"];
function reasonIdxs(k) { if (!k) return []; var out = []; DROP_KINDS.forEach(function (d, i) { if (d.k === k || (d.g === k && d.g !== d.k)) out.push(i); }); return out; }
function hasBasic(s) { return prand(s.id, "kice") < 0.13; }
const BANDS = [
  { max: 0.8, label: "평균의 80% 미만", bg: "oklch(0.88 0.05 250)", fg: "oklch(0.3 0.07 250)", solid: "oklch(0.5 0.11 252)" },
  { max: 1.0, label: "평균 이하", bg: "oklch(0.95 0.02 250)", fg: "oklch(0.34 0.05 250)", solid: "oklch(0.78 0.06 245)" },
  { max: 1.2, label: "평균 초과", bg: "#f3b7a8", fg: "oklch(0.36 0.09 40)", solid: "oklch(0.8 0.12 70)" },
  { max: 99, label: "평균의 1.2배 이상", bg: "oklch(0.85 0.11 25)", fg: "oklch(0.42 0.15 25)", solid: "oklch(0.58 0.19 30)" }
];

function prand(s, salt) {
  var t = salt + "#" + s, x = 2166136261;
  for (var i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = (x * 16777619) >>> 0; }
  x ^= x >>> 15; x = (x * 2246822507) >>> 0; x ^= x >>> 13;
  return ((x >>> 8) % 100000) / 100000;
}
function f1(v) { return (Math.round(v * 10) / 10).toFixed(1); }
function f2(v) { return v == null || isNaN(v) ? "—" : v.toFixed(2); }
// 결측값은 fmtN에서 '자료 미확보', fi와 f2에서 '—'로 표시한다
function fmtN(v, u) { return v == null || isNaN(v) ? "자료 미확보" : Math.round(v).toLocaleString("ko-KR") + u; }
function fi(v) { return v == null || isNaN(v) ? "—" : Math.round(v).toLocaleString("ko-KR"); }
function signed(v, d) { return (v > 0 ? "+" : v < 0 ? "−" : "") + (d === 1 ? f1(Math.abs(v)) : d === 0 ? fi(Math.abs(v)) : f2(Math.abs(v))); }
function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }

// 학교 목록은 CSV(T_SABAE16301V01)를 읽은 뒤 applyReal 에서 채움 (가상 데이터 없음)
const SCHOOLS = [];

const KOC = new Intl.Collator("ko");
const REAL = { on: false, years: [], c1: [], label: "" };
// 계산 결과 재사용: 같은 학년도·학년·학교 목록이면 지난 집계를 그대로 씀 (마우스 올림 등 숫자가 안 바뀌는 동작은 재계산 없음)
var AGG_CACHE = new Map(), STAT_CACHE = new Map();
function clearCalcCache() { AGG_CACHE.clear(); STAT_CACHE.clear(); }
function listKey(list) { return list === SCHOOLS ? "ALL" : list.map(function (s) { return s.id; }).join(","); }
function ptsKey(pts) { var h = pts.length; for (var i = 0; i < pts.length; i++) h = (h * 31 + Math.round(pts[i].x * 1e6) * 7 + Math.round(pts[i].y * 1e6) * 3 + i) % 2147483647; return pts.length + ":" + h; }
function memoStat(tag, pts, fn) { var k = tag + "|" + ptsKey(pts), h = STAT_CACHE.get(k); if (h) return h; var r = fn(pts); if (STAT_CACHE.size > 5000) STAT_CACHE.clear(); STAT_CACHE.set(k, r); return r; }
function rGr(grade) { return grade === "전체" ? ["1", "2", "3"] : [String(grade).charAt(0)]; }
function rYr(s, year) { return s.rd ? s.rd[year] || null : null; }
function dropOf(s, year, grade) { if (!s.rd) return rateOf(s, year, grade) / 100 * enrollOf(s, year, grade); var d = rYr(s, year); if (!d) return 0; return sum(rGr(grade).map(function (g) { return d.g[g] ? d.g[g][1] : 0; })); }
// 학기별 학교폭력 값 (없는 학기 = [0, 0] 이 아니라 합산에서 빠짐) · 결측(NaN)이 있으면 NaN
function violSem(d, m) { var v = d && d.viol ? d.viol[m] : null; return v ? v : null; }
function violTotal(d) { if (!d || !d.viol) return null; var t = 0, any = false; [1, 2].forEach(function (m) { var v = violSem(d, m); if (v) { any = true; t += v[0] + v[1]; } }); return any ? t : null; }
function kindsOf(s, year, grade) { var d = rYr(s, year), out = [0, 0, 0, 0, 0, 0, 0, 0]; if (!d) return out; rGr(grade).forEach(function (g) { var r = d.g[g]; if (r) for (var i = 0; i < 8; i++) out[i] += r[2 + i]; }); return out; }
// 결측(NaN)이 섞인 학교는 사유 합산에서 제외 (파이썬과 동일 · 0으로 보지 않음)
function kindsOk(k) { for (var i = 0; i < k.length; i++) if (isNaN(k[i])) return false; return true; }
// 학생 수 0·결측 학교는 제외 (학업중단율·주요 요인 등 다른 지표와 같은 기준)
// 사유 집계 상세: kc = 사유별 인원(사유 값이 모두 있는 학교만 · 실제 0명은 포함) · okSch = 사유 집계 학교 수
//   naSch·naDrop·naDropSch = 사유 값이 결측이라 제외된 학교 수·그중 총인원이 확인되는 학교의 학업중단 총인원·학교 수
//   gapSch·gapKc·gapDrop·gapRs = 총인원과 사유가 모두 확인되는 같은 학교·학년 범위의 학교 수·사유별 인원·총인원·사유 합 (사유 누락 = gapDrop − gapRs · 사유 비율 = gapKc ÷ gapDrop)
//   선택 학년 범위에 실제 T2 행이 없는 학교는 0명으로 보지 않고 집계에서 제외
function kindStats(list, year, grade) {
  var o = { kc: [0, 0, 0, 0, 0, 0, 0, 0], okSch: 0, naSch: 0, naDrop: 0, naDropSch: 0, gapSch: 0, gapKc: [0, 0, 0, 0, 0, 0, 0, 0], gapDrop: 0, gapRs: 0 };
  list.forEach(function (s) {
    var d = rYr(s, year); if (s.rd && !(d && d.stdnt > 0)) return;
    var rows = d ? rGr(grade).map(function (g) { return d.g[g]; }).filter(function (r) { return !!r; }) : [];
    if (s.rd && !rows.length) return;
    var k = kindsOf(s, year, grade), dr = 0, drOk = true;
    rows.forEach(function (r) { if (isNaN(r[1])) drOk = false; else dr += r[1]; });
    if (!kindsOk(k)) { o.naSch++; if (drOk) { o.naDrop += dr; o.naDropSch++; } return; }
    o.okSch++; for (var i = 0; i < 8; i++) o.kc[i] += k[i];
    if (drOk) { o.gapSch++; o.gapDrop += dr; o.gapRs += sum(k); for (var j = 0; j < 8; j++) o.gapKc[j] += k[j]; }
  });
  return o;
}
// 사유 결측 제외 안내 · 인원은 확인되는 경우에만 붙임
function naNote(o) {
  if (!o || !o.naSch) return "";
  var ppl = o.naDropSch ? "(" + (o.naDropSch < o.naSch ? "인원 확인 " + fi(o.naDropSch) + "개교 · " : "") + "학업중단 " + fi(o.naDrop) + "명)" : "";
  return " · 사유 결측 " + fi(o.naSch) + "개교" + ppl + " 제외";
}
function indNum(s, key, year) { var d = rYr(s, year); if (!d) return null; if (key === "attend") { if (!d.att) return null; var ta = 0; Object.keys(d.att).forEach(function (g) { d.att[g].forEach(function (r) { if (r) ta += r[0]; }); }); return ta; } if (key === "violence") { var vt = violTotal(d); return vt == null || isNaN(vt) ? null : vt; } if (key === "emotion") { if (!d.cnsl || (d.cnslNA && Object.keys(d.cnslNA).length)) return null; return sum(Object.keys(d.cnsl).map(function (k) { return d.cnsl[k]; })); } return null; }
// 전년 대비 (단위 없이 표시) · 전년 자료가 없으면 "—"
function sdl(v) { return v == null || isNaN(v) ? "—" : signed(v, 2); }
function spp(v) { return v == null || isNaN(v) ? "—" : signed(v, 2) + "%p"; }
function spn(v) { return v == null || isNaN(v) ? "—" : signed(v, 0) + "명"; }
const CM_ORDER = ["78", "96", "61"];
function mOfSc(sc) { return (REAL.mOf && REAL.mOf[sc]) || String(sc).slice(0, 2); }
// 상담 항목 키 = 중분류 + 소분류 · 옛 2자리 소분류(2011~2021학년도)는 중분류마다 번호가 겹침 (78-01 학업 ≠ 61-01 학생관련상담)
//   → 중분류를 앞에 붙여 4자리로 (78-01 → 7801 · NEIS 통합코드표에서 현행 4자리 = 중분류 + 옛 2자리, 이름 같음)
//   · 4자리는 그대로 (앞 2자리 = 중분류) · '~'(분류 없음)는 중분류마다 따로 "78~"
function cnslCode(m, s) { m = String(m == null ? "" : m).trim(); s = String(s == null ? "" : s).trim(); return s === "~" ? m + "~" : (s.length === 2 && m ? m + s : s); }
function cnslKey(r) { return cnslCode(r.TELGM_DSCSN_MCLSF_CD, r.TELGM_DSCSN_SCLSF_CD); }
function applyYearMeta(year) {
  SCHOOLS.forEach(function (s) { if (!s.meta) return; var mt = s.meta[year]; if (!mt) { var ys = Object.keys(s.meta).map(Number).sort(); mt = s.meta[ys.filter(function (y) { return y <= year; }).pop() || ys[0]]; } s.name = mt.name; s.region = mt.region; s.office = mt.office; s.ti = mt.ti; s.type = mt.type; });
}
// 학교 1곳의 선택 상담 항목 건수 · 행 없음 → null(제외) · 결측 포함 → NaN(불완전, 제외) · 실제 0은 0
function cnslSum(s, year, m, sc) {
  var d = rYr(s, year); if (!d || !d.cnsl) return null;
  var na = d.cnslNA || {}, keys = Object.keys(d.cnsl).concat(Object.keys(na)), t = 0, hit = false;
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i]; if (sc ? k !== sc : (m && mOfSc(k) !== m)) continue;
    if (na[k]) return NaN; if (k in d.cnsl) { t += d.cnsl[k]; hit = true; }
  }
  return hit ? t : null;
}
// 학년 중 하나라도 학업중단 인원이 결측이면 NaN (사용처에서 분석 제외 · 0으로 보지 않음)
function schoolDrop(s, year) { var d = rYr(s, year); if (!d || !(d.stdnt > 0)) return null; var g = Object.keys(d.g); if (!g.length) return null; var t = 0; for (var i = 0; i < g.length; i++) { var v = d.g[g[i]][1]; if (v == null || isNaN(v)) return NaN; t += v; } return t; }
function pearsonInfo(pts) { return memoStat("p", pts, pearsonInfo0); }
function pearsonInfo0(pts) {
  var n = pts.length; if (n < 3) return { r: null, n: n, why: "분석 학교수 부족" };
  var mx = 0, my = 0; pts.forEach(function (p) { mx += p.x; my += p.y; }); mx /= n; my /= n;
  var sxy = 0, sxx = 0, syy = 0; pts.forEach(function (p) { sxy += (p.x - mx) * (p.y - my); sxx += (p.x - mx) * (p.x - mx); syy += (p.y - my) * (p.y - my); });
  if (sxx === 0 || syy === 0) return { r: null, n: n, why: "값의 차이가 없어 계산 불가" };
  return { r: sxy / Math.sqrt(sxx * syy), n: n, why: "", slope: sxy / sxx, mx: mx, my: my };
}
// 스피어만 순위상관: X·Y를 각각 순위로 바꾼 뒤(같은 값은 평균 순위) 순위끼리 피어슨 계산
function rankAvg(v) {
  var idx = v.map(function (x, i) { return i; }).sort(function (a, b) { return v[a] - v[b]; }), r = new Array(v.length);
  for (var i = 0; i < idx.length;) { var j = i; while (j + 1 < idx.length && v[idx[j + 1]] === v[idx[i]]) j++; var avg = (i + j) / 2 + 1; for (var k = i; k <= j; k++) r[idx[k]] = avg; i = j + 1; }
  return r;
}
function spearmanInfo(pts) { return memoStat("s", pts, spearmanInfo0); }
function spearmanInfo0(pts) {
  var n = pts.length; if (n < 3) return { r: null, n: n, why: "분석 학교수 부족" };
  var rx = rankAvg(pts.map(function (p) { return p.x; })), ry = rankAvg(pts.map(function (p) { return p.y; }));
  var R = pearsonInfo(rx.map(function (x, i) { return { x: x, y: ry[i] }; }));
  return { r: R.r, n: n, why: R.why };
}
function applyReal(sch, stat, viol, cnsl, realC, att) {
  clearCalcCache();
  // 빈 숫자는 0이 아니라 결측(NaN)으로 읽음 · 실제 0과 구분 (파이썬 결과의 결측 보존과 같은 기준)
  var n = function (v) { var x = parseFloat(v); return isNaN(x) ? NaN : x; }, M = {}, out = [], yrs = {};
  sch.slice().sort(function (a, b) { return String(a.GRDR_YR).localeCompare(String(b.GRDR_YR)); }).forEach(function (r) {
    if (!r.SCHL_CD) return;
    var s = M[r.SCHL_CD]; if (!s) { s = M[r.SCHL_CD] = { id: r.SCHL_CD, rd: {} }; out.push(s); }
    var tf = STYPES.findIndex(function (t) { return t.k === r.SCHL_TYPE_NM; }), ti = Math.max(0, tf);
    var y = parseInt(r.GRDR_YR, 10);
    // 학년도별 학교정보 (학교명·유형·지역은 그 학년도 T1 값 · 화면은 선택 학년도 기준으로 applyYearMeta)
    // 시군명 컬럼 = SIGUN_NM (표준용어) · null 이거나 키가 없으면 빈 문자열로 처리 (화면 오류 방지)
    var sg = r.SIGUN_NM == null ? "" : String(r.SIGUN_NM).trim();
    var mt = { name: r.SCHL_NM, region: sg, office: r.EDOF_NM || OFFICE[sg] || "", ti: ti, type: tf >= 0 ? STYPES[tf].k : (r.SCHL_TYPE_NM || "미확정") };
    s.meta = s.meta || {}; s.meta[y] = mt;
    s.name = mt.name; s.region = mt.region; s.office = mt.office; s.ti = mt.ti; s.type = mt.type;
    yrs[y] = 1; s.rd[y] = { stdnt: n(r.STDNT_CNT), g: {}, viol: null, cnsl: null };
  });
  var K = ["DSS_RSN_DRPO_NOPE", "HMEC_ASMN_RSN_DRPO_NOPE", "MALA_RSN_DRPO_NOPE", "OVRS_DPTCNY_RSN_DRPO_NOPE", "ETC_RSN_DRPO_NOPE", "SCVL_RSN_LVSC_NOPE", "SHRGL_VLTN_RSN_LVSC_NOPE", "RMRG_PSTP_EXMPTN_NOPE"];
  var at = function (r) { var s = M[r.SCHL_CD]; return s ? s.rd[parseInt(r.GRDR_YR, 10)] : null; };
  // T2 학생수 컬럼 = STDNT_CNT (표준용어)
  stat.forEach(function (r) { var d = at(r); if (d) d.g[String(r.GRDR_CD).charAt(0)] = [n(r.STDNT_CNT), n(r.STUD_ITRP_STDNT_NOPE)].concat(K.map(function (k) { return n(r[k]); })); });
  // 학기 행이 없는 학기는 0명으로 채우지 않고 null(자료 미확보) · 연간 = 있는 학기만 합산 (파이썬과 동일)
  viol.forEach(function (r) { var d = at(r); if (!d) return; d.viol = d.viol || { 1: null, 2: null }; var m = String(r.SMST_SE_CD) === "2" ? 2 : 1; d.viol[m] = d.viol[m] || [0, 0]; d.viol[m][0] += n(r.WDST_NOPE); d.viol[m][1] += n(r.VCTM_STDNT_NOPE); });
  // T4 키 = 중분류 + 소분류 · 소분류 '~'(분류 없음)는 중분류마다 따로 → 화면 내부 키 "78~" 처럼 중분류를 붙여 구분
  //   REAL.cnslRaw["학년도|키"] = 원천 소분류코드 (가짜 API 011이 운영 API처럼 원천 코드로 응답 · 2021 '01' / 2022~ '7801')
  REAL.cnslRaw = {};
  cnsl.forEach(function (r) {
    var d = at(r); if (!d) return; d.cnsl = d.cnsl || {}; d.cnslNA = d.cnslNA || {};
    var k = cnslKey(r), v = String(r.TELGM_DSCSN_NOCS == null ? "" : r.TELGM_DSCSN_NOCS).trim();
    REAL.cnslRaw[parseInt(r.GRDR_YR, 10) + "|" + k] = String(r.TELGM_DSCSN_SCLSF_CD == null ? "" : r.TELGM_DSCSN_SCLSF_CD).trim();
    if (v === "") d.cnslNA[k] = true; else d.cnsl[k] = (d.cnsl[k] || 0) + parseFloat(v);
  });
  // T5 출결 (학년연도 × 학교 × 학년 × 기준연월 · 실데이터) → d.att[학년] = 3월~2월 12칸 × [무단 결석, 지각, 조퇴, 결과] 일수
  //   월별 갱신이라 자료가 들어온 달만 있음 → 행이 없는 달은 0이 아니라 null(자료 없음)
  (att || []).forEach(function (r) {
    var d = at(r), mm = parseInt(String(r.CRTR_YM).slice(4), 10); if (!d || !(mm >= 1 && mm <= 12)) return;
    var g = String(r.GRDR_CD).charAt(0);
    d.att = d.att || {}; d.att[g] = d.att[g] || [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function () { return null; });
    d.att[g][(mm + 9) % 12] = [n(r.ABWLV_DCNT), n(r.WOPM_LTNS_DCNT), n(r.WOPM_LRLY_DCNT), n(r.RSLT_WOPM_DCNT)];
  });
  REAL.cnslTemp = null;
  out.sort(function (a, b) { return KOC.compare(a.name, b.name); }); out.forEach(function (s, i) { s.idx = i; });
  SCHOOLS.splice.apply(SCHOOLS, [0, SCHOOLS.length].concat(out));
  // 화면에는 최근 SHOW_YEARS개 학년도만 (학년도 필터·연도별 추이) · 그 이전 자료는 전년 대비 계산에만 사용
  var SHOW_YEARS = 5;
  // 최근 SHOW_YEARS개 학년도를 연속으로 표시 (자료가 없는 학년도도 '자료 미확보'로 표시)
  var dataYears = Object.keys(yrs).map(Number).sort(), lastY = dataYears[dataYears.length - 1], showY = [];
  for (var yy0 = lastY - SHOW_YEARS + 1; yy0 <= lastY; yy0++) showY.push(yy0);
  REAL.dataYears = dataYears;
  YEARS.splice.apply(YEARS, [0, YEARS.length].concat(showY));
  for (var i = IND.length - 1; i >= 0; i--) if (IND[i].key === "basic") IND.splice(i, 1);
  var cmap = {};
  // 중분류코드는 T4 TELGM_DSCSN_MCLSF_CD 컬럼 사용 (없는 옛 CSV만 소분류코드 앞 2자리로 대체)
  //   이름은 '미분류'가 아닌 값을 우선 (같은 키에 옛 코드·현행 코드가 함께 있을 때)
  cnsl.forEach(function (r) { var c = cnslKey(r); if (c && cmap[c] && cmap[c].snm === "미분류" && r.TELGM_DSCSN_SCLSF_NM && r.TELGM_DSCSN_SCLSF_NM !== "미분류") cmap[c].snm = r.TELGM_DSCSN_SCLSF_NM; if (c && !cmap[c]) cmap[c] = { scd: c, snm: r.TELGM_DSCSN_SCLSF_NM, mcd: String(r.TELGM_DSCSN_MCLSF_CD || "").trim() || c.slice(0, 2), mnm: r.TELGM_DSCSN_MCLSF_NM, nos: String(r.TELGM_DSCSN_SCLSF_CD).trim() === "~" }; });
  REAL.c1 = Object.keys(cmap).sort().map(function (k) { return cmap[k]; });
  REAL.mOf = {}; REAL.c1.forEach(function (c) { REAL.mOf[c.scd] = c.mcd; });
  REAL.years = REAL.dataYears.slice(); REAL.on = true;
  var ly = YEARS[YEARS.length - 1], okN = out.filter(function (s) { return s.rd[ly] && s.rd[ly].stdnt > 0; }).length;
  REAL.label = "CSV 연동 · " + YEARS[0] + "~" + ly + "학년도 · " + out.length + "개교 (" + ly + " 분석 대상 " + okN + "개교)";
}
function enrollOf(s, year, grade) {
  if (s.rd) { var d = rYr(s, year); return d ? sum(rGr(grade).map(function (g) { return d.g[g] ? d.g[g][0] : 0; })) : 0; }
  var decay = 1 - (2025 - year) * 0.012;
  return Math.round(s.enroll * decay * (grade === "전체" ? 1 : 1 / 3));
}
function rateOf(s, year, grade) { if (s.rd) { var e = enrollOf(s, year, grade); return e ? dropOf(s, year, grade) / e * 100 : 0; } return s.dbase * YF[year] * GF[grade]; }
// 지표 배율: 비율 지표(%)는 ×100, 교내상담은 학생 1명당 평균 상담건수(건)라 ×1
function iScale(k) { return k === "emotion" || k === "attend" ? 1 : 100; }
function indOf(s, key, year, grade) { var v = indOf0(s, key, year, grade); return v != null && !s.rd && key === "emotion" ? v / 100 : v; }
function indOf0(s, key, year, grade) { if (s.rd) { var nn = indNum(s, key, year), dd = rYr(s, year); return nn == null || !dd || !dd.stdnt ? null : nn / dd.stdnt * iScale(key); } var a = IND_BY[key]; return s.ind[key] * (0.92 + (year - 2020) * 0.016) * (a && a.grade === false ? 1 : GI[grade]); }

function agg(list, year, grade) {
  if (REAL.on) {
    var ck = year + "|" + grade + "|" + listKey(list), hit = AGG_CACHE.get(ck);
    if (hit) return hit;
    var en0 = 0, dr0 = 0, ind0 = {}, cnt0 = {}, den0 = {}, has = REAL.years.indexOf(year) >= 0;
    // 학생수·학업중단에 결측이 섞인 학교는 분자·분모 모두 제외 (0으로 보지 않음)
    var nOk = 0;
    list.forEach(function (s) { var d = rYr(s, year); if (!d || !(d.stdnt > 0)) return; var e0 = enrollOf(s, year, grade), r0 = dropOf(s, year, grade); if (isNaN(e0) || isNaN(r0)) return; en0 += e0; dr0 += r0; nOk++; });
    // 계산 가능한 학교가 하나도 없으면 0명·0%가 아니라 자료 미확보(NaN)
    var okY = has && nOk > 0 && en0 > 0;
    IND.forEach(function (a) { var nn = 0, dd = 0; list.forEach(function (s) { var x = indNum(s, a.key, year), d = rYr(s, year); if (x != null && !isNaN(x) && d && d.stdnt > 0) { nn += x; dd += d.stdnt; } }); cnt0[a.key] = nn; den0[a.key] = dd; ind0[a.key] = dd ? nn / dd * iScale(a.key) : null; });
    var res0 = { enroll: en0, drop: okY ? dr0 : NaN, rate: okY ? dr0 / en0 * 100 : NaN, ind: ind0, cnt: cnt0, den: den0, n: list.length, has: has, nOk: nOk };
    if (AGG_CACHE.size > 20000) AGG_CACHE.clear();
    AGG_CACHE.set(ck, res0);
    return res0;
  }
  var en = 0, dr = 0, ind = {}, cnt = {};
  var enB = 0;
  IND.forEach(function (a) { cnt[a.key] = 0; });
  list.forEach(function (s) {
    var e = enrollOf(s, year, grade);
    en += e; dr += rateOf(s, year, grade) / 100 * e;
    if (hasBasic(s)) enB += e;
    IND.forEach(function (a) { if (a.key === "basic" && !hasBasic(s)) return; cnt[a.key] += indOf(s, a.key, year, grade) / iScale(a.key) * e; });
  });
  IND.forEach(function (a) { var d = a.key === "basic" ? enB : en; ind[a.key] = d ? cnt[a.key] / d * iScale(a.key) : null; });
  ind.basicN = list.filter(hasBasic).length;
  return { enroll: en, drop: dr, rate: en ? dr / en * 100 : 0, ind: ind, cnt: cnt, n: list.length };
}
