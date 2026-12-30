/* =============================================================================
 * dashboard.js — 화면 동작 (필터·클릭·카드 그리기)
 *   상태(S) → load() 로 과제 04 API 호출(VO · 캐시) → compute(R) 로 화면 값 계산(VO만 사용) → draw() 로 각 카드 그리기
 *   SCHOOLS·agg 등 calc.js 집계 함수는 쓰지 않음 (mock-api.js 전용) · calc.js 는 표시 형식·기준 목록·상관계수만 사용
 *   클릭·선택 동작은 그릴 때 act(함수) 로 등록 → data-a / data-c 로 찾아 실행
 *   ① 전체 현황 · ② 지역·학교 상세(상세 창: 출결·학교폭력·상담) · 엑셀 다운로드 · ⓘ 안내 상자
 * ========================================================================== */
(function () {
  "use strict";
  var DEF_YEAR = 2025; // 001 학년도 목록을 받은 뒤 최신 확보 학년도로 바뀜
  var S = { tab: "overview", year: DEF_YEAR, office: "전체", sigun: "전체", school: "전체", stype: "전체", grade: "전체", selReason: null, schoolQ: "", schoolPage: null, preSel: null, scPick: false,
    // ② 지역·학교 상세
    indicator: "violence", scType: "전체", cM: null, cS: null, cMUser: false, uView: "lin", zr: null, zrKey: null, activeQ: null,
    modal: null, pmin: false, px: null, py: null, pw: null, ph: null, attKind: "absent", attGrade: "전체" };
  var SZ = { cartoW: 0, trendW: 0, trendH: 0, attW: 0 };
  var ACT = {}, actN = 0, scrollSel = false, M = null;
  var esc = Charts.esc, $ = function (id) { return document.getElementById(id); };
  var ORANGE = "#de3412", BLUE = "#063a74", GRAY = "oklch(0.58 0.015 255)", INK = "#1e2124";
  var C_OVER = "oklch(0.64 0.16 40)", C_UNDER = "oklch(0.74 0.06 250)";

  var ICON_INFO = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="11" x2="12" y2="17"></line><circle cx="12" cy="7.5" r="0.6" fill="currentColor"></circle></svg>';
  var ICON_DL = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>';
  var CHEV = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="oklch(0.45 0.02 255)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';

  // 동작 번호는 render() 때만 비움 (검색·그래프 크기 변경처럼 일부만 다시 그릴 때는 이어서 매김)
  function act(fn) { var k = "a" + (++actN); ACT[k] = fn; return k; }
  function set(p) { Object.assign(S, p); render(); }
  // ⓘ 안내 · 엑셀 다운로드 버튼 : 내용은 M.infos / M.dl 에서 찾아 씀 (tipShow · downloadXls)
  function info(key) { return '<button type="button" class="info" data-info="' + key + '" aria-label="설명 보기">' + ICON_INFO + "</button>"; }
  function dlBtn(key) { return '<button type="button" class="btn-dl" data-dl="' + key + '" title="엑셀 다운로드" aria-label="엑셀 다운로드">' + ICON_DL + "</button>"; }
  var tone = function (v, tol) { tol = tol == null ? 0.0049 : tol; return v > tol ? ORANGE : v < -tol ? BLUE : GRAY; };

  // ---- 학교 선택 / 해제 (선택 전 필터를 preSel 에 기억했다가 해제 시 되돌림)
  function selectP(s) {
    var pre = S.school !== "전체" && S.preSel ? S.preSel : { office: S.office, stype: S.stype, sigun: S.sigun };
    return Object.assign({ school: s.id, stype: s.type, preSel: pre, schoolPage: null, scPick: false }, S.sigun === "전체" ? { office: s.office } : {});
  }
  function unselectP() {
    var p = S.preSel;
    return Object.assign({ school: "전체", preSel: null, scPick: false }, p ? { office: p.office, stype: p.stype, sigun: p.sigun } : {});
  }

  /* ===========================================================================
   * 데이터 받기 — 과제 04 API(API.call) 응답(VO)만 사용
   *   render() → load(S) (필요한 API 병렬 호출) → compute(R) (VO만으로 화면 값 계산) → 그리기
   *   응답 캐시: 키 = API 번호 + 조건(JSON) · 필터를 바꾸면 캐시에 없는 것만 호출
   *   출결은 013 출결 상세 · 008 출결 값 · 009 indicator=attend (T5 [나이스]재적및출결현황 실데이터)
   * ======================================================================== */
  var SHOW_YEARS = 5, DATA_YEARS = [], YRS = [], CACHE = {}, renderSeq = 0, LR = null;
  var RSN = ["dssRsnCnt", "hmecRsnCnt", "malaRsnCnt", "ovrsRsnCnt", "etcRsnCnt", "scvlRsnCnt", "shrglRsnCnt", "rmrgCnt"];
  function call(no, p) {
    var q = {}; Object.keys(p || {}).sort().forEach(function (k) { var v = p[k]; if (v != null && v !== "" && v !== "전체") q[k] = String(v); });
    var key = no + JSON.stringify(q);
    if (!CACHE[key]) CACHE[key] = Promise.resolve(API.call(no, q)).catch(function (e) { delete CACHE[key]; throw e; });
    return CACHE[key];
  }
  var byKey = function (rows, k) { var o = {}; (rows || []).forEach(function (r) { o[r[k]] = r; }); return o; };
  var toSch = function (r) { return { id: r.schlCd, name: r.schlNm, region: r.sigunNm || "", office: r.edofNm || "", type: r.schlTypeNm || "미확정", stdnt: r.stdntCnt }; };
  // 학업중단 VO(schlCnt·calcSchlCnt·stdntCnt·itrpCnt) → 화면 집계값 · 자료가 없으면 NaN(자료 미확보)
  function kAgg(v, i8) {
    var drop = v && v.itrpCnt != null ? +v.itrpCnt : NaN, en = v && v.stdntCnt != null ? +v.stdntCnt : 0;
    return { n: v ? v.schlCnt || 0 : 0, nOk: v ? v.calcSchlCnt || 0 : 0, enroll: en, drop: drop, rate: !isNaN(drop) && en > 0 ? drop / en * 100 : NaN, ind: indOf8(i8) };
  }
  // 008 주요 요인 VO → 지표값 (학교폭력 % · 상담 건 · 출결 일)
  function indOf8(v) {
    var r = function (n, d, k) { return v && d > 0 && n != null ? n / d * k : null; };
    return v ? { violence: r(v.vltnCnt, v.vltnStdntCnt, 100), emotion: r(v.dscsnCnt, v.dscsnStdntCnt, 1), attend: r(v.atndDcnt, v.atndStdntCnt, 1) } : {};
  }
  var rsnArr = function (v) { return RSN.map(function (k) { return v && v[k] != null ? +v[k] : 0; }); };
  // 006 사유 구성 VO → 사유 집계 (kc 사유별 인원 · okSch 사유 집계 학교 수 · 결측·누락 정보)
  function ks6(v) {
    return { kc: rsnArr(v), okSch: v ? v.rsnSchlCnt || 0 : 0, naSch: v ? v.naSchlCnt || 0 : 0, naDrop: v ? v.naItrpCnt || 0 : 0, naDropSch: v ? v.naItrpSchlCnt || 0 : 0,
      gapSch: v ? v.gapSchlCnt || 0 : 0, gapDrop: v ? v.gapItrpCnt || 0 : 0, gapRs: v ? v.gapRsnCnt || 0 : 0 };
  }
  // 011 상담 항목 목록 → 상담유형(중분류)·세부항목(소분류) · '분류 없음'(소분류 '~')은 세부항목에서 제외
  function cnslMeta(rows) {
    var seen = {}, list = [];
    // 키 = 중분류 + 소분류 (cnslCode · 옛 2자리 소분류는 중분류마다 번호가 겹침)
    //   raw = 응답의 원천 소분류코드 (그 학년도 011) → API(009) 호출 때는 원천 코드를 보냄 (rawOf)
    (rows || []).forEach(function (r) { var nos = r.sclsfCd === "~", k = cnslCode(r.mclsfCd, r.sclsfCd); if (seen[k]) return; seen[k] = 1; list.push({ scd: k, raw: r.sclsfCd, snm: r.sclsfNm, mcd: r.mclsfCd, mnm: r.mclsfNm, nos: nos }); });
    list.sort(function (a, b) { return a.scd < b.scd ? -1 : a.scd > b.scd ? 1 : 0; });
    var MOF = {}, RAW = {}, g = {}; list.forEach(function (c) { MOF[c.scd] = c.mcd; RAW[c.scd] = c.raw; if (!c.nos) (g[c.mcd] = g[c.mcd] || { mcd: c.mcd, mnm: c.mnm, subs: [] }).subs.push({ scd: c.scd, snm: c.snm }); });
    return { list: list, CG: CM_ORDER.filter(function (m) { return g[m]; }).map(function (m) { return g[m]; }), mOf: function (sc) { return MOF[sc] || String(sc).slice(0, 2); }, rawOf: function (sc) { return sc && RAW[sc] ? RAW[sc] : sc; } };
  }

  // 화면에 쓰는 주요 요인 (학교폭력 · 상담 · 출결 · 로컬·운영 모드 공통)
  // 상담 상세 탭 → 중분류 코드 (전체 = 코드 없음 · 기타 60은 전체에만 포함)
  var EMO_CODE = { "개인상담": "78", "집단상담": "96", "학부모상담": "61" };
  function indList() { return IND; }
  function axisOf(k) { var L = indList(), a = IND_BY[k]; return a && L.indexOf(a) >= 0 ? a : L[0]; }

  // 지금 상태의 선택 범위 · API 조건 (load 와 compute 가 같이 씀)
  function scopeOf(st, R) {
    var isOv = st.tab === "overview", year = st.year, grade = isOv ? st.grade : "전체", gCd = grade === "전체" ? null : grade.charAt(0);
    var SCH = R.sch, sel = st.school !== "전체" ? R.schBy[st.school] || null : null;
    var at = function (y, wg) { return Object.assign({ year: y }, sel ? { schlCd: sel.id } : { office: st.office, sigun: st.sigun, stype: st.stype }, wg ? { grade: gCd } : {}); };
    var X = { isOv: isOv, year: year, grade: grade, gCd: gCd, sel: sel, at: at, axis: axisOf(st.indicator) };
    if (isOv) return X;
    // ② 분석 학교군 (사용자 필터 · 학교를 골라도 선택 전 필터 유지)
    var userTypeSc = sel ? (st.preSel ? st.preSel.stype : "전체") : st.stype;
    var scOffice = sel && st.preSel ? st.preSel.office : st.office, scSigun = sel && st.preSel ? st.preSel.sigun : st.sigun;
    if (sel && scOffice !== "전체" && sel.office !== scOffice) scOffice = sel.office;
    var basePool = SCH.filter(function (s) { return (userTypeSc === "전체" || s.type === userTypeSc) && (scOffice === "전체" || s.office === scOffice) && (scSigun === "전체" || s.region === scSigun); });
    var presentTypes = STYPES.filter(function (t) { return basePool.some(function (s) { return s.type === t.k; }); }).map(function (t) { return t.k; });
    var scType = st.scType && presentTypes.indexOf(st.scType) >= 0 ? st.scType : "전체";
    var CM = cnslMeta(R.c11all), cMid = st.cM && CM.CG.some(function (g) { return g.mcd === st.cM; }) ? st.cM : null;
    var cSub = cMid && st.cS && CM.mOf(st.cS) === cMid ? st.cS : null, ak = X.axis.key;
    // 상담 상세 탭 (개인·집단·학부모상담 = 중분류 코드 · 전체 = 없음)
    var emoC = EMO_CODE[st.emoMid] || null;
    return Object.assign(X, { presentTypes: presentTypes, scType: scType, pool: scType === "전체" ? basePool : basePool.filter(function (s) { return s.type === scType; }),
      CM: CM, CG: CM.CG, mOf: CM.mOf, cMid: cMid, cSub: cSub, emoC: emoC,
      ptsP: Object.assign({ year: year, office: scOffice, sigun: scSigun, stype: scType !== "전체" ? scType : userTypeSc, indicator: ak }, ak === "emotion" ? { mclsfCd: cMid, sclsfCd: CM.rawOf(cSub) } : {}),
      modal: (st.modal === "att" && ak === "attend") || (st.modal === "vio" && ak === "violence") || (st.modal === "emo" && ak === "emotion") ? st.modal : null });
  }

  // 화면 → API 호출 (001 학년도는 시작 시 1번) · 002 학교 목록(+상세는 011 상담 항목) 다음 나머지를 병렬로
  function load(st) {
    var year = st.year, isOv = st.tab === "overview";
    return Promise.all([call("002", { year: year }), isOv ? null : call("011", { year: year })]).then(function (B) {
      var sch = B[0].map(toSch).sort(function (a, b) { return KOC.compare(a.name, b.name); });
      var R = { sch: sch, schBy: byKey(sch, "id"), c11all: B[1] };
      var X = scopeOf(st, R), g = X.gCd, py = year - 1, hasPrev = DATA_YEARS.indexOf(py) >= 0;
      var trP = Object.assign(X.at(null, true), { year: null, fromYear: YRS[0], toYear: YRS[YRS.length - 1], reason: st.selReason });
      var J = {
        cur: ["003", X.at(year, true)], prev: ["003", X.at(py, true)], prov: ["003", { year: year, grade: g }],
        reg: ["004", { year: year, stype: st.stype, grade: g }], regP: ["004", { year: py, stype: st.stype, grade: g }],
        s5: ["005", { year: year, grade: g }], s5p: ["005", { year: py, grade: g }],
        k6: ["006", X.at(year, true)], k6p: hasPrev ? ["006", X.at(py, true)] : null, k6v: ["006", { year: year, stype: st.stype, grade: g }],
        tr: ["007", trP], trv: st.selReason ? null : ["007", { fromYear: YRS[0], toYear: YRS[YRS.length - 1], grade: g }],
        i8: ["008", X.at(year, false)], i8v: ["008", { year: year }]
      };
      if (!isOv) {
        J.pts = ["009", X.ptsP];
        if (X.modal === "vio") { J.v10 = ["010", X.at(year, false)]; J.v10p = ["010", X.at(py, false)]; }
        // 011 = 선택 탭(중분류)의 유효 학교 기준 항목별 건수 · 012 = 탭별 분모 (전체·개인·집단·학부모 4행)
        if (X.modal === "emo") { J.e11 = ["011", Object.assign(X.at(year, false), { mclsfCd: X.emoC })]; J.e12 = ["012", X.at(year, false)]; }
        // 013 출결 상세 = 선택 범위(출결 상세 창) · 경기도 전체(자료가 있는 월 · 기간 표기 · 주요 요인 카드 제목에도 씀)
        if (X.modal === "att") J.att = ["013", X.at(year, false)];
        J.attv = ["013", { year: year }];
      }
      var ks = Object.keys(J);
      return Promise.all(ks.map(function (k) { return J[k] ? call(J[k][0], J[k][1]) : null; })).then(function (V) { ks.forEach(function (k, i) { R[k] = V[i]; }); return R; });
    });
  }

  /* ===========================================================================
   * compute — 지금 상태로 화면에 쓸 값 계산 (API 응답 R 만 사용 · 동기)
   * ======================================================================== */
  function compute(R) {
    var st = S, isOverview = st.tab === "overview", X = scopeOf(st, R);
    var regionSel = st.sigun !== "전체" || st.office !== "전체";
    var year = st.year, grade = X.grade, prevYear = year - 1;
    var nameOf = function (s) { return s.name; };

    // ---- 대상 학교 (002 학교 목록 · 학교유형·지역은 선택 학년도 학교정보 기준)
    var typeMatch = function (s) { return st.stype === "전체" || s.type === st.stype; };
    var SCH = R.sch;
    var poolFilter = function (s) { return (st.office === "전체" || s.office === st.office) && (st.sigun === "전체" || s.region === st.sigun) && typeMatch(s); };
    var schoolPool = SCH.filter(poolFilter);
    var selSchool = X.sel;
    var noSch = !selSchool && !schoolPool.length;
    var noYear = DATA_YEARS.indexOf(year) < 0, NOTXT = noYear ? "자료 미확보" : "해당 학교 없음";
    var scope = selSchool ? [selSchool] : schoolPool;
    var cur = kAgg(R.cur, R.i8), prev = kAgg(R.prev), prov = kAgg(R.prov, R.i8v);
    prev.has = DATA_YEARS.indexOf(prevYear) >= 0;
    var noSchCard = noSch; // 주요 요인 카드는 학업중단 자료와 관계없이 지표별 자료 유무로 표시
    if (!noSch && isNaN(cur.drop)) { noSch = true; noYear = true; NOTXT = "자료 미확보"; }
    var scopeName = selSchool ? nameOf(selSchool) : st.sigun !== "전체" ? st.sigun : st.office !== "전체" ? st.office : "경기도 전체";

    // ---- 선택 조건 칩
    var cl = function (o) { return Object.assign(S.school !== "전체" ? unselectP() : {}, { schoolPage: null }, o); };
    var chips = [{ label: year + "학년도", clear: year !== DEF_YEAR ? function () { set({ year: DEF_YEAR }); } : null }];
    if (st.sigun !== "전체") chips.push({ label: "시·군 · " + st.sigun, clear: function () { set(cl({ sigun: "전체", school: "전체", preSel: null })); } });
    if (st.office !== "전체") chips.push({ label: st.office, clear: function () { set(cl({ office: "전체", school: "전체", preSel: null })); } });
    if (!regionSel) chips.push({ label: "경기도 전체", clear: null });
    if (selSchool) chips.push({ label: nameOf(selSchool), clear: function () { set(unselectP()); } });
    if (st.stype !== "전체") chips.push({ label: st.stype, clear: function () { set(cl({ stype: "전체", school: "전체", preSel: null })); } });
    if (grade !== "전체") chips.push({ label: grade, clear: function () { set({ grade: "전체" }); } });

    // ---- 필터
    var opt = function (arr) { return arr.map(function (v) { return { value: String(v), label: String(v) }; }); };
    var optPool = selSchool && st.preSel ? SCH.filter(function (s) { var p = st.preSel; return (p.office === "전체" || s.office === p.office) && (p.sigun === "전체" || s.region === p.sigun) && (p.stype === "전체" || s.type === p.stype); }) : schoolPool;
    if (selSchool && optPool.indexOf(selSchool) < 0) optPool = [selSchool].concat(optPool);
    var schoolOpts = optPool.map(function (s) { return { value: s.id, label: nameOf(s) + (s.region ? " (" + s.region.replace(/(시|군)$/, "") + ")" : "") }; });
    var filters = [
      { label: "학년도", value: String(year), options: opt(YRS.slice().sort(function (x, y) { return y - x; })), on: function (v) {
        // 학교 선택 중 학년도 변경: 그 학년도(002)에 학교가 없으면 선택 해제, 있으면 학교유형·교육지원청을 그 학년도 값으로
        var ny = parseInt(v, 10);
        if (S.school === "전체") { set({ year: ny }); return; }
        call("002", { year: ny }).then(function (rows) {
          var o = { year: ny }, r = rows.filter(function (x) { return x.schlCd === S.school; })[0];
          if (!r) Object.assign(o, unselectP());
          else { var s = toSch(r); o.stype = s.type; if (S.sigun === "전체") o.office = s.office; }
          set(o);
        });
      } },
      { label: "교육지원청", value: st.office, options: opt(["전체"].concat(OFFICES)), on: function (v) { set(cl({ office: v, sigun: "전체", school: "전체", preSel: null })); } },
      { label: "학교유형", value: st.stype, options: opt(["전체"].concat(STYPES.map(function (t) { return t.k; }))), on: function (v) { set(cl({ stype: v, school: "전체", preSel: null })); } },
      { label: "학교", value: st.school, options: [{ value: "전체", label: "전체" }].concat(schoolOpts), on: function (v) {
        if (v === "전체") { set(unselectP()); return; }
        var s = R.schBy[v];
        // 목록은 그대로, 그 학교 강조 + 목록 가운데로 자동 스크롤
        if (s) { scrollSel = true; set(Object.assign(selectP(s), { scPick: false, schoolQ: "", schoolPage: null })); }
      } },
      { label: "학년", value: grade, options: opt(GRADES), on: function (v) { set({ grade: v }); } }
    ];
    if (!isOverview) filters = filters.slice(0, 4);

    // ---- 시·군 집계 (004 · 올해 / 전년)
    var regBy = byKey(R.reg, "sigunNm"), regPBy = byKey(R.regP, "sigunNm");
    var regionAgg = REGIONS.map(function (r) {
      var v = regBy[r.name], a = kAgg(v), p = kAgg(regPBy[r.name]);
      return { r: r, a: a, delta: a.rate - p.rate, kc: rsnArr(v) };
    });
    var overCount = regionAgg.filter(function (x) { return x.a.rate > prov.rate; }).length;
    // 경기도 사유 비중 = 전체 학교 기준 (006 · 학교유형·학년만 적용)
    var provKc = rsnArr(R.k6v), provKTot = sum(provKc);

    // ---- KPI
    var dRate = cur.rate - prev.rate, vsR = Math.round((cur.rate - prov.rate) * 100) / 100, dDrop = cur.drop - prev.drop;
    var vsTone = vsR > 0 ? ORANGE : vsR < 0 ? BLUE : "oklch(0.5 0.015 255)";
    var KINFO = [
      { title: "학업중단 학생 수", formula: "학업중단 학생 수 = 데이터관리카드의 학업중단 총인원 기준", calc: ["사유가 적히지 않은 학생도 포함합니다(사유 구성 카드의 '사유 누락')."], how: ["아래 숫자는 전년 대비 증감입니다."] },
      { title: "학업중단율", formula: "학업중단율 = 학업중단 학생 수 ÷ 학생 수 × 100", calc: ["여러 학교는 학생 수를 모두 더해 계산합니다.", "학생 수가 0인 학교는 계산에서 뺍니다."], how: ["아래 숫자는 경기도 평균과의 차이, 전년 대비 증감입니다."] }
    ];
    var kpis = [
      { label: "학업중단 학생 수", value: fi(cur.drop), unit: "명", badge: year + "학년도", subPre: scopeName + " · 재적 " + fi(cur.enroll) + "명 · " + cur.n + "개교", subHi: "", subPost: "",
        yoy: isNaN(dDrop) ? "—" : (dDrop > 0 ? "+" : dDrop < 0 ? "−" : "") + fi(Math.abs(Math.round(dDrop))) + "명", yoyColor: isNaN(dDrop) ? GRAY : tone(dDrop), showYoy: true },
      { label: "학업중단율", value: f2(cur.rate), unit: "%", badge: null, subPre: "경기도 평균(" + f2(prov.rate) + "%) 대비", subHi: (vsR > 0 ? "+" : vsR < 0 ? "−" : "") + f2(Math.abs(vsR)) + "%p", subHiColor: vsTone, subPost: vsR > 0 ? "높음" : vsR < 0 ? "낮음" : "동일",
        yoy: isNaN(dDrop) ? "—" : spp(dRate), yoyColor: isNaN(dDrop) ? GRAY : tone(dRate), showYoy: true }
    ];
    if (noSch) kpis = kpis.map(function (k) { return Object.assign({}, k, { value: NOTXT, unit: "", subPre: scopeName + (st.stype !== "전체" ? " · " + st.stype : "") + " · " + (selSchool ? 1 : schoolPool.length) + "개교", subHi: "", subPost: "", showYoy: false }); });

    // ---- 시·군별 막대 (지역 미선택) / 학교별 표 (지역 선택) · 학교별 값 = 005 (올해 / 전년)
    var schoolLevel = isOverview ? regionSel : true;
    var bars = null, sch = null, cartoTitle;
    var s5 = byKey(R.s5, "schlCd"), s5p = byKey(R.s5p, "schlCd");
    var mkSchoolRow = function (s) {
      var a = kAgg(s5[s.id]), p = kAgg(s5p[s.id]), dl = a.rate - p.rate, on = !!selSchool && selSchool.id === s.id;
      return { on: on, name: nameOf(s), type: s.type, count: isNaN(a.drop) ? "자료 미확보" : fmtN(a.drop, "명"), rate: isNaN(a.rate) ? "자료 미확보" : f2(a.rate) + "%", rateHi: a.rate > prov.rate, delta: sdl(dl), dColor: tone(dl, 0.005),
        on_click: function () { set(Object.assign(on ? unselectP() : selectP(s), { scPick: false })); } };
    };
    if (!schoolLevel) {
      var cw = SZ.cartoW || 1100, bSlot = Math.max(8, (cw - 40) / 31);
      var rs = regionAgg.slice().sort(function (a, b) { return KOC.compare(a.r.name, b.r.name); });
      var bAvgV = prov.rate;
      // 축 범위는 유효한 값(자료 있는 시·군)과 경기도 평균으로만 계산 · 자료 미확보 시·군은 막대 없이 '—' 표시
      var bOk = function (v) { return typeof v === "number" && isFinite(v); };
      var bRaw = Math.max.apply(null, rs.map(function (x) { return x.a.rate; }).concat([bAvgV]).filter(bOk).concat([0])) * 1.15 || 1;
      var bU = Math.pow(10, Math.floor(Math.log10(bRaw))) * 0.5, bMax = Math.ceil(bRaw / bU) * bU, bTs = bU; while (bMax / bTs > 6) bTs *= 2;
      var bDec = bTs >= 1 ? 0 : bTs >= 0.1 ? 1 : 2; if (Math.abs(Math.round(bTs * Math.pow(10, bDec)) - bTs * Math.pow(10, bDec)) > 1e-6) bDec++;
      var avgPP = bAvgV / bMax * 100, ticks = [];
      for (var bt = 0, btN = 0; bt <= bMax + 1e-9 && btN < 40; bt += bTs, btN++) { var pp = bt / bMax * 100; ticks.push({ label: bt.toFixed(bDec), pp: pp, grid: bt > 0, hide: Math.abs(parseFloat(bt.toFixed(bDec)) / bMax * 100 - avgPP) < 7 }); }
      bars = { ticks: ticks, avgPP: avgPP, avgLabel: f2(bAvgV), showVal: bSlot >= 25, rot: bSlot < 36,
        rows: rs.map(function (x) {
          var bv = x.a.rate, na = !bOk(bv), hp = na ? 0 : bv / bMax * 100;
          return { name: x.r.name, short: x.r.name.replace(/(시|군)$/, ""), rateNum: na ? "—" : f2(bv), hp: hp, color: na ? GRAY : bv > bAvgV ? C_OVER : C_UNDER, on: st.sigun === x.r.name,
            delta: spp(x.delta), count: fmtN(x.a.drop, "명"),
            title: na ? x.r.name + " · " + year + "학년도 자료 미확보" : x.r.name + " · " + year + "학년도 학업중단율 " + f2(x.a.rate) + "% · 전년 대비 " + signed(x.delta, 2) + "%p · " + fmtN(x.a.drop, "명"),
            on_click: function () { set({ sigun: x.r.name, school: "전체" }); } };
        }) };
      cartoTitle = "시·군별 학업중단 현황";
    } else {
      var areaName = st.sigun !== "전체" ? st.sigun : "";
      var userType = selSchool ? (st.preSel ? st.preSel.stype : "전체") : st.stype;
      var listPool = (selSchool && st.scPick) ? [selSchool] : selSchool ? SCH.filter(function (s) {
        var uo = st.preSel ? st.preSel.office : st.office, us = st.preSel ? st.preSel.sigun : st.sigun;
        return (uo === "전체" || s.office === uo) && (us === "전체" || s.region === us) && (userType === "전체" || s.type === userType);
      }) : schoolPool;
      cartoTitle = (areaName ? areaName + " " : "") + "학교별 학업중단 현황";
      var rows = listPool.slice().sort(function (a, b) { return KOC.compare(a.name, b.name); }).map(mkSchoolRow);
      var sq = (st.schoolQ || "").trim(), allRows = sq ? rows.filter(function (r) { return r.name.indexOf(sq) >= 0; }) : rows;
      var PS = isOverview ? 12 : 100000, pages = Math.max(1, Math.ceil(allRows.length / PS)), selIdx = allRows.findIndex(function (r) { return r.on; });
      var pg = st.schoolPage == null ? (selIdx >= 0 ? Math.floor(selIdx / PS) : 0) : Math.min(st.schoolPage, pages - 1);
      sch = { all: allRows, rows: allRows.slice(pg * PS, pg * PS + PS), count: allRows.length + "개교", show: pages > 1, label: (pg + 1) + " / " + pages, noPrev: pg <= 0, noNext: pg >= pages - 1,
        prev: function () { if (pg > 0) set({ schoolPage: pg - 1 }); }, next: function () { if (pg < pages - 1) set({ schoolPage: pg + 1 }); } };
    }

    // ---- 연도별 추이 (007 · 학년도마다 그 해 학교정보로 대상 학교 선정 · 경기도 선 = 007 필터 없음)
    var rIdxs = reasonIdxs(st.selReason), rIdx = rIdxs.length ? rIdxs[0] : -1;
    var trBy = byKey(R.tr, "grdrYr"), trvBy = byKey(R.trv, "grdrYr");
    var cntS = [], rateS = [], tMiss = YRS.map(function (y) { return DATA_YEARS.indexOf(y) < 0 || !trBy[String(y)]; });
    YRS.forEach(function (y, yi) {
      if (tMiss[yi]) { cntS.push(null); rateS.push(null); return; }
      var o = trBy[String(y)], a = kAgg(o), tot = Math.round(a.drop);
      // 전체 학업중단 추이만 학업중단 값으로 판단 (사유 선택 시에는 아래에서 인원·비율을 따로 판단)
      if (rIdx < 0 && (isNaN(a.drop) || isNaN(a.rate))) { tMiss[yi] = true; cntS.push(null); rateS.push(null); return; }
      // 사유 선택: 유효한 사유 자료가 없으면 그 해 전체 '자료 미확보' · 비율 = 사유 인원·총인원이 모두 확인되는 같은 범위의 분자 ÷ 분모
      if (rIdx >= 0) { if (!o.rsnSchlCnt) { tMiss[yi] = true; cntS.push(null); rateS.push(null); return; }
        cntS.push(o.rsnCnt); rateS.push(o.gapSchlCnt && o.gapItrpCnt > 0 ? o.gapRsnCnt / o.gapItrpCnt * 100 : null); }
      else { cntS.push(tot); rateS.push(a.rate); }
    });
    var provS = rIdx >= 0 ? [] : YRS.map(function (y, yi) { return tMiss[yi] ? null : kAgg(trvBy[String(y)]).rate; });
    var trend = { cnt: cntS, rate: rateS, prov: provS, miss: tMiss, showProv: rIdx < 0 && scope.length !== SCH.length, rIdx: rIdx, reason: st.selReason || "",
      rUnit: rIdx >= 0 ? "비율(%)" : "학업중단율(%)", lineName: rIdx >= 0 ? "비율(%) · 전체 학업중단 대비" : "학업중단율(%)" };
    var reasonOpts = [{ value: "", label: "전체 학업중단" }].concat([].concat.apply([], DROP_GROUPS.map(function (g) { var ks = DROP_KINDS.filter(function (d) { return d.g === g; }); var grp = ks.length > 1 || ks[0].k !== g; return (grp ? [{ value: g, label: g + " (전체)" }] : []).concat(ks.map(function (d) { return { value: d.k, label: grp ? "　" + d.s : d.k }; })); })));

    // ---- 사유 구성 비율 (자퇴·퇴학·제적 묶음 + 세부 사유)
    var total = Math.round(cur.drop);
    var kS = ks6(R.k6), counts = kS.kc, rNA = !kS.okSch;
    // 전년 유효 사유 자료가 없으면 증감 "—" · 최대 증가 사유 제외 (006 전년)
    var pS = prev.has && R.k6p ? ks6(R.k6p) : null;
    var prevCounts = pS && pS.okSch ? pS.kc : DROP_KINDS.map(function () { return NaN; });
    // 사유 누락 = 총인원·사유가 모두 확인되는 같은 학교·학년 범위에서만 계산
    var rSum = sum(counts), rGap = kS.gapDrop - kS.gapRs;
    var dOrder = DROP_KINDS.map(function (d, i) { return i; }).sort(function (a, b) { return counts[b] - counts[a]; });
    var gSum = function (arr, g) { return sum(DROP_KINDS.map(function (d, i) { return d.g === g ? arr[i] : 0; })); };
    var gOrder = DROP_GROUPS.slice().sort(function (a, b) { return gSum(counts, b) - gSum(counts, a); });
    var maxCnt = Math.max.apply(null, DROP_GROUPS.map(function (g) { return gSum(counts, g); }).concat([0]));
    var dRows = [];
    var mkRow = function (o) {
      var share = rSum ? o.c / rSum : 0, delta = o.c - o.p, sel = st.selReason === o.key;
      if (rNA) { dRows.push({ label: o.label, count: "—", pct: "—", delta: "—", dColor: GRAY, w: 0, top: o.top, first: o.first, last: o.lastInGroup, sel: false, title: o.name + " · 사유 자료 미확보", on_click: function () {} }); return; }
      dRows.push({ label: o.label, count: fmtN(o.c, "명"), pct: f1(share * 100) + "%", delta: spn(delta), dColor: delta > 0 ? ORANGE : delta < 0 ? BLUE : GRAY,
        w: maxCnt ? o.c / maxCnt * 100 : 0, top: o.top, first: o.first, last: o.lastInGroup, sel: sel,
        title: o.name + " · " + fi(o.c) + "명 · " + f1(share * 100) + "% · 전년 대비 " + spn(delta),
        on_click: function () { set({ selReason: sel ? null : o.key }); } });
    };
    gOrder.forEach(function (g, gi) {
      var kids = DROP_KINDS.map(function (d, i) { return i; }).filter(function (i) { return DROP_KINDS[i].g === g; }).sort(function (a, b) { return counts[b] - counts[a]; });
      var isGroup = kids.length > 1 || DROP_KINDS[kids[0]].k !== g;
      mkRow({ key: isGroup ? g : DROP_KINDS[kids[0]].k, name: g, label: g, c: gSum(counts, g), p: gSum(prevCounts, g), top: true, first: gi === 0, lastInGroup: !isGroup });
      if (isGroup) kids.forEach(function (i, ki) { var d = DROP_KINDS[i]; mkRow({ key: d.k, name: d.k, label: d.s, c: counts[i], p: prevCounts[i], top: false, lastInGroup: ki === kids.length - 1 }); });
    });
    var donut = { rows: dRows,
      sumNote: noSch ? (noYear ? year + "학년도 자료 미확보" : "선택한 조건에 해당하는 학교가 없습니다") : (rNA ? "사유 자료 미확보" : "사유 합 " + fmtN(rSum, "명") + (rGap > 0 ? " · 사유 누락 " + fmtN(rGap, "명") : rGap < 0 ? " · 학업중단 학생 수보다 " + fi(-rGap) + "명 많음" : "")) + naNote(kS) + (rNA ? "" : " · 구성비는 사유 합 기준") };

    // ---- 핵심 요약
    var topR = dOrder[0], incR = dOrder.slice().sort(function (a, b) { return (counts[b] - prevCounts[b]) - (counts[a] - prevCounts[a]); })[0];
    var isProv = scope.length === SCH.length, lines = [];
    if (isProv) lines.push({ pre: scopeName + " " + year + "학년도 학업중단율은 " + f2(cur.rate) + "%로 전년 대비 ", hi: isNaN(dRate) ? "비교 불가(전년 자료 없음)" : Math.abs(dRate) < 0.005 ? "변화 없음" : signed(dRate, 2) + "%p " + (dRate > 0 ? "증가" : "감소"), post: "", c: tone(dRate) });
    else lines.push({ pre: scopeName + " 학업중단율 " + f2(cur.rate) + "%로 경기도 평균보다 ", hi: isNaN(vsR) ? "비교 불가(경기도 자료 미확보)" : Math.abs(vsR) < 0.005 ? "같은 수준" : f2(Math.abs(vsR)) + "%p " + (vsR > 0 ? "높음" : "낮음"), post: isNaN(dRate) ? "" : " (전년 대비 " + signed(dRate, 2) + "%p)", c: tone(vsR) });
    if (total && !rNA) lines.push({ pre: "가장 많은 유형은 ", hi: DROP_KINDS[topR].k, post: " " + fi(counts[topR]) + "명(" + f1(counts[topR] / (rSum || 1) * 100) + "%)" + (counts[incR] - prevCounts[incR] > 0 ? " · 전년 대비 가장 많이 늘어난 유형은 " + DROP_KINDS[incR].k + "(+" + fi(counts[incR] - prevCounts[incR]) + "명)" : ""), c: BLUE });
    if (total && !rNA) {
      var provSh = provKc.map(function (c) { return provKTot ? c / provKTot * 100 : 0; });
      if (isProv) {
        // 시·군·경기도 모두 같은 기준: 해당 사유 인원 ÷ 사유 인원 합계 × 100
        var kSh = function (x) { var t = sum(x.kc); return t ? x.kc[topR] / t * 100 : NaN; };
        var hiR = regionAgg.filter(function (x) { return x.a.drop >= 20 && kSh(x) - provSh[topR] >= 5; }).sort(function (a, b) { return kSh(b) - kSh(a); });
        if (hiR.length) lines.push({ pre: DROP_KINDS[topR].k + " 비중이 경기도보다 5%p 이상 높은 시·군은 ", hi: hiR.length + "곳", post: " (가장 높은 곳: " + hiR[0].r.name + " " + f1(kSh(hiR[0])) + "%, 경기도 " + f1(provSh[topR]) + "%)", c: ORANGE });
      } else if (total >= 20) {
        var gp = counts.map(function (c, i) { return { i: i, d: c / (rSum || 1) * 100 - provSh[i] }; }).sort(function (a, b) { return b.d - a.d; })[0];
        if (gp && gp.d >= 5) lines.push({ pre: DROP_KINDS[gp.i].k + " 비중이 ", hi: f1(counts[gp.i] / (rSum || 1) * 100) + "%", post: "로 경기도(" + f1(provSh[gp.i]) + "%)보다 " + f1(gp.d) + "%p 높습니다", c: ORANGE });
      }
    }
    if (!schoolLevel) lines.push({ pre: "경기도 평균을 넘는 시·군은 ", hi: overCount + "개", post: " / 전체 31개", c: ORANGE });
    else if (!isProv) {
      // 상담(건수)·출결(일수)은 단위가 달라(%p와 비교 불가) 요약 후보에서 제외
      var topI = IND.filter(function (a) { return cur.ind[a.key] != null && !isNaN(cur.ind[a.key]) && a.key !== "emotion" && a.key !== "attend"; }).map(function (a) { return { a: a, d: cur.ind[a.key] - prov.ind[a.key] }; }).sort(function (x, y) { return y.d - x.d; })[0];
      if (topI && topI.d > 0.005) lines.push({ pre: "주요 요인 중 경기도 평균보다 가장 높은 지표는 ", hi: topI.a.short, post: " (+" + (topI.a.unit === "건" ? f2(topI.d) + "건" : topI.a.unit === "일" ? f2(topI.d) + "일" : f2(topI.d) + "%p") + ")", c: ORANGE });
    }
    if (noSch) lines = noYear ? [{ pre: year + "학년도 ", hi: "자료 미확보", post: "", c: BLUE }] : [{ pre: "선택한 조건에 ", hi: "해당하는 학교가 없습니다", post: " · 필터를 바꿔 주세요.", c: "#7a5200" }];

    // ---- 엑셀 다운로드 내용
    var tag = year + "학년도_" + scopeName.replace(/\s+/g, "");
    var dl = {
      carto: !schoolLevel ? { name: "시군별_학업중단현황_" + tag, header: ["시·군", "학업중단율(%)", "전년 대비(%p)", "학업중단 학생 수(명)"], rows: bars.rows.map(function (r) { return [r.name, r.rateNum, r.delta.replace("%p", ""), r.count.replace("명", "")]; }) }
        : { name: "학교별_학업중단현황_" + tag, header: ["학교명", "학교유형", "학업중단 학생 수(명)", "학업중단율(%)", "전년 대비(%p)"], rows: sch.all.map(function (r) { return [r.name, r.type, r.count.replace("명", ""), r.rate.replace("%", ""), r.delta]; }) },
      trend: { name: "연도별_학업중단추이_" + scopeName.replace(/\s+/g, "") + (rIdx >= 0 ? "_" + trend.reason : ""), header: ["학년도", (rIdx >= 0 ? trend.reason + " 학생 수(명)" : "학업중단 학생 수(명)"), (rIdx >= 0 ? "비율(%)" : "학업중단율(%)")].concat(provS.length ? ["경기도 평균(%)"] : []),
        rows: YRS.map(function (y, i) { if (tMiss[i]) return [y, "자료 미확보", "자료 미확보"].concat(provS.length ? ["자료 미확보"] : []); return [y, cntS[i], rateS[i] == null ? "자료 미확보" : f2(rateS[i])].concat(provS.length ? [f2(provS[i])] : []); }) },
      donut: { name: "학업중단_사유구성_" + tag, header: ["유형", "학생 수(명)", "구성비(%)", "전년 대비(명)"], rows: dRows.map(function (r) { return [r.label, r.count.replace("명", ""), r.pct.replace("%", ""), r.delta.replace("명", "")]; }) }
    };
    // ---- ⓘ 안내 내용
    var infos = {
      scope: { title: "필터 적용 범위", desc: isOverview ? "학년도는 KPI와 현황 카드에 적용하고, 연도별 추이는 최근 5개 학년도를 유지하며 선택 학년도를 강조합니다. 교육지원청·학교유형·학교·학년은 모든 카드에 적용됩니다. 시·군은 막대를 눌러 선택합니다." : "학년도·교육지원청·학교유형·학교가 적용되며, 모든 값은 전 학년 기준입니다(학교폭력·상담 자료에 학년 구분이 없음). '주요 요인과 학업중단율의 관계'는 학교를 골라도 분석 학교 집단을 유지하고 선택 학교만 강조합니다." },
      kpi0: KINFO[0], kpi1: KINFO[1],
      summary: { title: "핵심 요약", how: ["지금 고른 조건의 학업중단율·증감, 주요 사유, 경기도보다 높은 사유, 평균을 넘는 시·군 수를 문장으로 정리합니다."], note: ["현황 요약이며 원인 판단이 아닙니다."] },
      carto: schoolLevel
        ? { title: "학교별 학업중단 현황", formula: "학업중단율 = 학업중단 학생 수 ÷ 학생 수 × 100", calc: ["학생 수가 0인 학교는 계산에서 뺍니다."], how: ["학교를 누르면 그 학교 기준으로 화면이 바뀌고, 다시 누르면 해제됩니다."] }
        : { title: "시·군별 학업중단 현황", formula: "학업중단율 = 시·군 학업중단 학생 수 ÷ 시·군 학생 수 × 100", calc: ["시·군 안 학교들의 학생 수를 모두 더해 계산합니다.", "학생 수가 0인 학교는 계산에서 뺍니다."], how: ["색과 점선은 경기도 평균과 비교한 값입니다.", "시·군을 누르면 그 시·군의 학교 목록으로 바뀝니다."] },
      trend: { title: "연도별 학업중단 추이", formula: "막대 = 학업중단 학생 수(명) · 선 = 학업중단율(%)", calc: ["사유를 고르면 막대는 그 사유 학생 수, 선은 학업중단 학생 중 그 사유 비율로 바뀝니다."], how: ["최근 5개 학년도를 표시하며 선택 학년도를 강조합니다.", "연도를 누르면 그 학년도로 바뀝니다."], note: ["자료가 없는 학년도의 값은 '자료 미확보'로 표시합니다."] },
      donut: { title: "학업중단 사유 구성 비율", formula: "구성비 = 사유별 학생 수 ÷ 사유 합계 × 100", calc: ["사유는 자퇴(질병·가사·부적응·해외출국·기타), 퇴학(학교폭력·학칙 위반), 제적·유예·면제입니다.", "학업중단 학생 수와 사유 합계가 다르면 그 차이를 '사유 누락'으로 따로 보여줍니다."], how: ["행을 누르면 연도별 추이가 그 사유로 바뀝니다."] }
    };

    var m = { isOverview: isOverview, year: year, schoolLevel: schoolLevel, selSchool: selSchool, nameOf: nameOf, noSch: noSch,
      noSchText: noYear ? year + "학년도 자료가 아직 없습니다 (자료 미확보). 다른 학년도를 선택해 주세요." : "선택한 조건(" + scopeName + (st.stype !== "전체" ? " · " + st.stype : "") + ")에 해당하는 학교가 없습니다. 필터를 바꿔 주세요.",
      chips: chips, filters: filters, kpis: kpis, lines: lines, bars: bars, sch: sch, cartoTitle: cartoTitle, trend: trend, reasonOpts: reasonOpts, donut: donut, dl: dl, infos: infos };
    if (!isOverview) Detail.compute(m, { R: R, X: X, year: year, grade: grade, SCH: SCH, scope: scope, selSchool: selSchool, cur: cur, prov: prov, prev: prev, prevYear: prevYear, nameOf: nameOf, noSch: noSch, noSchCard: noSchCard, NOTXT: NOTXT, scopeName: scopeName, mkSchoolRow: mkSchoolRow });
    return m;
  }

  /* ===========================================================================
   * 그리기 (카드별 HTML)
   * ======================================================================== */
  function selHtml(cls, value, options, onChange) {
    return '<select class="' + cls + '" data-c="' + act(onChange) + '">' + options.map(function (o) { return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(value) ? " selected" : "") + ">" + esc(o.label) + "</option>"; }).join("") + "</select>";
  }

  function vTabs(m) {
    return [["overview", "① 전체 현황"], ["detail", "② 지역·학교 상세"]].map(function (t) {
      var on = S.tab === t[0];
      var go = function () {
        var ex = {};
        if (t[0] === "detail" && S.sigun !== "전체") { var of = OFFICE[S.sigun] || S.office; ex = { sigun: "전체", office: of }; if (S.preSel) ex.preSel = Object.assign({}, S.preSel, { sigun: "전체", office: of }); }
        set(Object.assign({ tab: t[0] }, ex)); window.scrollTo(0, 0);
      };
      return '<button type="button" class="tab' + (on ? " on" : "") + '" data-a="' + act(go) + '">' + t[1] + "</button>";
    }).join("");
  }

  function vFilters(m) {
    return m.filters.map(function (f) {
      return '<label class="flt"><span class="flt-l">' + f.label + '</span><span class="sel-w">' + selHtml("sel" + (f.value !== "전체" ? " on" : ""), f.value, f.options, f.on) + CHEV + "</span></label>";
    }).join("");
  }

  function vChips(m) {
    return '<span class="chips-h">선택 조건</span>' + m.chips.map(function (c) {
      return '<span class="chip">' + esc(c.label) + (c.clear ? '<button type="button" title="이 조건만 해제" aria-label="이 조건만 해제" data-a="' + act(c.clear) + '">✕</button>' : "") + "</span>";
    }).join("");
  }

  function vKpis(m) {
    var b0 = BANDS[0];
    var h = m.kpis.map(function (k, i) {
      return '<div class="kpi"><div class="kpi-h"><span class="kpi-l">' + k.label + "</span>" + info("kpi" + i) + "</div>" +
        '<div class="kpi-v"><span class="kpi-num">' + esc(k.value) + '</span><span class="kpi-u">' + k.unit + "</span></div>" +
        '<div class="kpi-sub">' + (k.badge ? '<span class="kpi-badge" style="background:' + b0.bg + "; color:" + b0.fg + '">' + k.badge + "</span>" : "") +
        '<span class="kpi-subt"><span>' + esc(k.subPre) + "</span>" + (k.subHi ? '<span class="kpi-hi" style="color:' + (k.subHiColor || GRAY) + '">' + k.subHi + "</span>" : "") + (k.subPost ? '<span style="white-space:nowrap">' + k.subPost + "</span>" : "") + "</span></div>" +
        (k.showYoy ? '<div class="kpi-yoy"><span style="white-space:nowrap">전년 대비</span><b style="color:' + k.yoyColor + '">' + k.yoy + "</b></div>" : "") + "</div>";
    }).join("");
    h += '<div class="sum"><div class="kpi-h"><span class="kpi-l">핵심 요약</span>' + info("summary") + "</div>" +
      m.lines.map(function (s) { return '<div class="sum-line"><i></i><span style="min-width:0">' + esc(s.pre) + '<b style="color:' + s.c + '">' + esc(s.hi) + "</b>" + esc(s.post) + "</span></div>"; }).join("") + "</div>";
    return h;
  }

  function vDonut(m) {
    var d = m.donut;
    return '<div class="card-head"><span class="card-title" title="학업중단 사유 구성 비율">학업중단 사유 구성 비율</span>' + info("donut") + '<span style="margin-left:auto"></span>' + dlBtn("donut") + "</div>" +
      '<div class="dn"><div class="dn-head"><span>사유</span><span></span><span>학생 수</span><span>구성비</span><span>전년 대비</span></div><div class="dn-list">' +
      d.rows.map(function (r) {
        return '<div class="dn-row' + (r.top ? " grp" : "") + (r.first ? " first" : "") + (r.last ? " last" : "") + (r.sel ? " sel" : "") + '" title="' + esc(r.title) + '" data-a="' + act(r.on_click) + '">' +
          '<span class="dn-lbl">' + esc(r.label) + '</span><span class="dn-trk"><span class="dn-bar" style="width:' + r.w + '%"></span></span>' +
          '<span class="dn-cnt">' + r.count + '</span><span class="dn-pct">' + r.pct + '</span><span class="dn-dl" style="color:' + r.dColor + '">' + r.delta + "</span></div>";
      }).join("") + '</div><div class="dn-note">' + esc(d.sumNote) + "</div></div>";
  }

  function vTrendHead(m) {
    var t = m.trend;
    return '<div class="card-head wrap-h"><span class="grow">' + (t.rIdx >= 0 ? '<span class="rsn-badge">' + esc(t.reason) + "</span>" : "") + '<span class="card-title">연도별 학업중단 추이</span>' + info("trend") + "</span>" +
      '<label class="rsn"><span class="rsn-l">학업중단 사유</span><span class="sel-w">' + selHtml("sel-sm", t.reason, m.reasonOpts, function (v) { set({ selReason: v || null }); }) + '<span class="caret">▾</span></span></label>' + dlBtn("trend") + "</div>" +
      '<div class="unit-row"><span>학업중단 학생 수(명)</span><span>' + t.rUnit + "</span></div>";
  }
  function vTrendChart(m) {
    var t = m.trend;
    return Charts.trend({ years: YRS, year: m.year, cnt: t.cnt, rate: t.rate, prov: t.prov, miss: t.miss, showProv: t.showProv, W: SZ.trendW, H: SZ.trendH,
      act: function (y) { return act(function () { set({ year: y }); }); } });
  }
  function vTrendLeg(m) {
    var t = m.trend;
    return '<span><span class="sw-bar"></span>학생 수</span><span><span class="sw-line"></span>' + t.lineName + "</span>" + (t.showProv ? '<span><span class="sw-dash"></span>경기도 평균</span>' : "");
  }

  function vBars(b) {
    // 경기도 학업중단율이 없으면(자료 미확보 학년도) 평균선·라벨·범례 숨김
    var hasAvg = typeof b.avgPP === "number" && isFinite(b.avgPP);
    var y = b.ticks.map(function (t) { return '<span style="bottom:calc(' + t.pp + "% - 7px)" + (t.hide && hasAvg ? "; visibility:hidden" : "") + '">' + t.label + "</span>"; }).join("") +
      (hasAvg ? '<span class="avg" style="bottom:calc(' + b.avgPP + '% - 8px)">' + b.avgLabel + "</span>" : "");
    var grid = b.ticks.filter(function (t) { return t.grid; }).map(function (t) { return '<span class="bars-grid" style="bottom:' + t.pp + '%"></span>'; }).join("");
    var cols = b.rows.map(function (r) {
      return '<button type="button" class="bars-col" title="' + esc(r.title) + '" data-a="' + act(r.on_click) + '"><span class="bars-bar" style="height:' + r.hp + "%; background:" + r.color + (r.on ? "; outline:2px solid #1e2124" : "") + '"></span>' +
        (b.showVal ? '<span class="bars-val" style="bottom:calc(' + r.hp + '% + 2px)">' + r.rateNum + "</span>" : "") + "</button>";
    }).join("");
    var names = b.rows.map(function (r) { return "<span><i>" + esc(r.short) + "</i></span>"; }).join("");
    return '<div class="bars"><div class="bars-axis">학업중단율(%)</div><div class="bars-in"><div class="bars-y">' + y + '</div><div class="bars-main"><div class="bars-plot">' + grid +
      '<div class="bars-cols">' + cols + '</div>' + (hasAvg ? '<div class="bars-avg" style="bottom:' + b.avgPP + '%"></div>' : "") + '</div><div class="bars-names' + (b.rot ? " rot" : "") + '" style="height:' + (b.rot ? 40 : 18) + 'px">' + names + "</div></div></div>" +
      '<div class="bars-leg">' + (hasAvg ? '<span><span class="dash"></span>경기도 평균</span>' : "") + '<span><span class="box" style="background:' + C_OVER + '"></span>평균 초과</span><span><span class="box" style="background:' + C_UNDER + '"></span>평균 이하</span></div></div>';
  }

  function vSchRows(s) {
    return s.rows.map(function (r) {
      return '<button type="button" class="sch-row' + (r.on ? " on" : "") + '" data-sel="' + (r.on ? "1" : "0") + '" data-a="' + act(r.on_click) + '">' +
        '<span class="sch-nm"><b>' + esc(r.name) + '</b><span class="sch-type">' + esc(r.type) + "</span></span>" +
        '<span class="r">' + r.count + '</span><span class="r"><span class="sch-rate" style="color:' + (r.rateHi ? ORANGE : INK) + '">' + r.rate + "</span></span>" +
        '<span class="r sch-dl" style="color:' + r.dColor + '">' + r.delta + "</span></button>";
    }).join("");
  }
  function vPager(s) {
    if (!s.show) return "";
    return '<div class="pager"><button type="button" data-a="' + act(s.prev) + '"' + (s.noPrev ? " disabled" : "") + '>‹ 이전</button><span style="white-space:nowrap">' + s.label + '</span><button type="button" data-a="' + act(s.next) + '"' + (s.noNext ? " disabled" : "") + ">다음 ›</button></div>";
  }

  function vCarto(m) {
    var clearRegion = function () { set({ office: "전체", sigun: "전체", school: "전체", scPick: false, schoolQ: "", schoolPage: null, preSel: null, stype: S.preSel ? S.preSel.stype : S.stype }); };
    var h = '<div class="card-head wrap-h"><span class="grow"><span class="card-title">' + esc(m.cartoTitle) + "</span>" + info("carto") + "</span>" +
      '<button type="button" class="btn-line" title="시·군·교육지원청·학교 선택만 해제합니다 (학년도·학교유형·학년 유지)" data-a="' + act(clearRegion) + '">' + (m.isOverview ? "지역 선택 해제" : "전체 학교 보기") + "</button>" + dlBtn("carto") + "</div>";
    if (m.bars) h += vBars(m.bars);
    if (m.isOverview && m.selSchool) {
      var sel = m.selSchool;
      var goDetail = function () { set(Object.assign({ tab: "detail" }, { sigun: "전체", office: sel.office, preSel: { office: sel.office, stype: S.preSel ? S.preSel.stype : "전체", sigun: "전체" } })); window.scrollTo(0, 0); };
      h += '<div class="selbar"><span class="selbar-l">선택 학교</span><span class="selbar-n">' + esc(m.nameOf(sel)) + '</span><button type="button" data-a="' + act(goDetail) + '">학교 상세 보기 →</button></div>';
    }
    if (m.sch) {
      h += '<div class="sch"><div class="sch-q"><input id="schoolQ" type="text" placeholder="학교명 검색" value="' + esc(S.schoolQ) + '"><span id="sch-count">' + m.sch.count + "</span></div>" +
        '<div class="sch-head"><span>학교명</span><span>학업중단 학생 수</span><span>학업중단율</span><span>전년 대비(%p)</span></div>' +
        '<div id="sch-body"><div id="sch-list" class="sch-list">' + vSchRows(m.sch) + "</div>" + vPager(m.sch) + "</div></div>";
    }
    return h;
  }

  /* ===========================================================================
   * ② 지역·학교 상세 — 주요 요인 카드 · 주요 요인과 학업중단율의 관계(산점도) · 출결 상세 창
   * ======================================================================== */
  var MONTHS = ["3월", "4월", "5월", "6월", "7월", "8월", "9월", "10월", "11월", "12월", "1월", "2월"];
  // 013 출결 목록(학년 × 기준연월) → { any, g: {학년: { stdnt 학생 수, m: 3월~2월 12칸 [결석, 지각, 조퇴, 결과] } } }
  //   행이 없는 학년·월 = null (자료 없음) · 값 결측 = null · 실제 0 = 0
  function attOf13(rows) {
    var o = { any: false, g: {} };
    ["1", "2", "3"].forEach(function (g) { o.g[g] = { stdnt: 0, m: MONTHS.map(function () { return null; }) }; });
    (rows || []).forEach(function (r) {
      var x = o.g[String(r.grdrCd).charAt(0)], mm = parseInt(String(r.crtrYm).slice(4), 10); if (!x || !(mm >= 1 && mm <= 12)) return;
      o.any = true; x.stdnt = +r.stdntCnt || 0;
      x.m[(mm + 9) % 12] = [r.abwlvDcnt, r.wopmLtnsDcnt, r.wopmLrlyDcnt, r.rsltWopmDcnt].map(function (v) { return v == null || v === "" ? null : +v; });
    });
    return o;
  }
  // 출결 기간 = 자료가 있는 월 (경기도 전체 출결 응답 AV에서 T5 행이 하나라도 있는 기준연월)
  //   월별 갱신이라 12개월 미만일 수 있음 · 예: "2026학년도 3~8월 누계", "2025학년도 3월~2026년 2월 누계"
  function attPeriod(AV, year) {
    var idx = [];
    if (AV && AV.g) MONTHS.forEach(function (l, i) { if (Object.keys(AV.g).some(function (g) { return AV.g[g].m[i] != null; })) idx.push(i); });
    if (!idx.length) return { idx: idx, n: 0, short: "", full: "" };
    // 12개월이 모두 있으면 1년치라 기간 표시 안 함 (제목에 "(3월~2026년 2월 누계)"를 붙이지 않음)
    if (idx.length === MONTHS.length) return { idx: idx, n: idx.length, short: "", full: "" };
    var a = idx[0], b = idx[idx.length - 1];
    var span = a === b ? MONTHS[a] : (a >= 10) === (b >= 10) ? MONTHS[a].replace("월", "") + "~" + MONTHS[b] : MONTHS[a] + "~" + (year + 1) + "년 " + MONTHS[b];
    return { idx: idx, n: idx.length, short: span + " 누계", full: year + "학년도 " + span + " 누계" };
  }
  var QC = { ur: "oklch(0.6 0.2 27)", ul: "oklch(0.72 0.15 52)", lr: "oklch(0.83 0.14 88)", ll: "oklch(0.8 0.07 160)" };
  var QBG = { ur: "#fdeeea", ul: "oklch(0.97 0.03 55)", lr: "oklch(0.975 0.04 92)", ll: "oklch(0.97 0.025 160)" };
  var QFG = { ur: "#b52a0e", ul: "oklch(0.48 0.13 50)", lr: "oklch(0.45 0.1 80)", ll: "oklch(0.42 0.07 160)" };
  var U = null;   // 산점도 마우스 동작용 (마지막으로 그린 점·좌표)

  var Detail = {
    compute: function (m, c) {
      var st = S, year = c.year, SCH = c.SCH, selSchool = c.selSchool, cur = c.cur, prov = c.prov, nameOf = c.nameOf, X = c.X, R = c.R;
      var axis = X.axis;
      var isAllProv = c.scope.length === SCH.length;
      var fmtV = function (a, v) { if (v == null || isNaN(v)) return "자료 미확보"; return a.unit === "건" || a.unit === "일" ? (+v).toFixed(2) + a.unit : f2(v) + "%"; };
      var MF = { attend: "att", violence: "vio", emotion: "emo" };
      var pickInd = function (k) { var same = k === axis.key; set({ indicator: k, cM: same ? S.cM : null, cS: same ? S.cS : null, zr: same ? S.zr : null, activeQ: null, modal: S.modal === MF[k] ? S.modal : ((S.modal === "att" || S.modal === "vio" || S.modal === "emo") ? null : S.modal) }); };
      var openDetail = function (k) { set({ indicator: k, activeQ: null, modal: MF[k], pmin: false, ph: null }); };
      var goUni = function () { setTimeout(function () { var el = $("uni"); if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 8, behavior: "smooth" }); }, 60); };

      // ---- 주요 요인 카드 (선택 대상 vs 경기도) · 무단결석은 자료가 있는 월 누계라 기간을 제목에 표시
      var AP0 = attPeriod(attOf13(R.attv), year);
      var CARD_DEF = {
        violence: { title: "학교폭력 조치 비율", dUnit: "%p" },
        emotion: { title: "1인당 평균 상담건수", dUnit: "건" },
        attend: { title: "1인당 평균 무단결석일수" + (AP0.short ? " (" + AP0.short + ")" : ""), dUnit: "일" }
      };
      var tgtName = c.noSchCard ? c.NOTXT : selSchool ? nameOf(selSchool) : (c.scopeName === "경기도 전체" ? "경기도" : c.scopeName) + (st.stype !== "전체" ? " · " + st.stype : "");
      var cards = [], profRows = [];
      indList().forEach(function (a) {
        var D0 = CARD_DEF[a.key]; if (!D0) return;
        var v = c.noSchCard ? null : cur.ind[a.key], p = prov.ind[a.key], on = a.key === axis.key;
        var r2 = function (x) { return Math.round(x * 100) / 100; };
        // 경기도 대비 = 화면에 보이는 값(소수 둘째 자리 반올림)끼리의 차이
        var ok = v != null && !isNaN(v), pok = p != null && !isNaN(p), d = ok && pok ? Math.round((r2(v) - r2(p)) * 100) / 100 : null;
        var mx = Math.max(ok ? v : 0, pok ? p : 0) * 1.15 || 1;
        var bw = function (x) { return x == null || isNaN(x) ? 0 : Math.min(100, x / mx * 100); };
        cards.push({ key: a.key, title: D0.title, on: on,
          value: ok ? v.toFixed(2) : "자료 없음", unit: ok ? a.unit : "", ok: ok,
          showDiff: !isAllProv, diff: d == null ? "—" : (Math.abs(d) < 0.005 ? "±0.00" : (d > 0 ? "+" : "−") + Math.abs(d).toFixed(2)) + D0.dUnit,
          diffColor: d == null || Math.abs(d) < 0.005 ? GRAY : d > 0 ? ORANGE : BLUE,
          tName: tgtName, tVal: ok ? v.toFixed(2) + a.unit : "자료 없음", pVal: pok ? p.toFixed(2) + a.unit : "자료 없음", tW: bw(ok ? v : null), pW: bw(pok ? p : null),
          detailTitle: a.label + " 상세 분석 열기", foot: on ? "상관분석에 반영 중" : "상관분석 보기",
          on_click: function () { pickInd(a.key); }, on_detail: function () { openDetail(a.key); }, on_foot: function () { if (!on) pickInd(a.key); goUni(); } });
        // 엑셀 '평균 대비' = 화면 카드와 같은 차이·단위 (학교폭력 %p · 무단결석 일 · 상담 건)
        var cd = cards[cards.length - 1];
        profRows.push([a.label + (a.key === "attend" && AP0.full ? " (" + AP0.full + ")" : ""), fmtV(a, ok ? v : null), fmtV(a, p) + (a.partial ? "*" : ""), cd.diff]);
      });
      m.cards = cards; m.isAllProv = isAllProv;
      m.dl.profile = { name: "학업중단_주요요인_" + year + "학년도_" + c.scopeName.replace(/\s+/g, ""), header: ["지표", "선택 대상", "경기도 평균", "평균 대비"], rows: profRows };

      // ---- 분석 학교군 (scopeOf · 사용자 필터 · 학교를 골라도 선택 전 필터 유지)
      var presentTypes = X.presentTypes, scType = X.scType, pool = X.pool;

      // ---- 상담 3단계 (교내상담 전체 → 유형 → 세부항목 · 011 항목 목록)
      var CG = X.CG, cMid = X.cMid, cSub = X.cSub, mOf = X.mOf;
      var gOf = function (mm) { return CG.filter(function (g) { return g.mcd === mm; })[0]; };
      var snmOf = function (sc) { var g = gOf(mOf(sc)); var x = g ? g.subs.filter(function (u) { return u.scd === sc; })[0] : null; return x ? x.snm : sc; };
      var cPath = function (mm, sc) { return "교내상담 전체" + (mm ? " → " + (gOf(mm) ? gOf(mm).mnm : mm) : "") + (sc ? " → " + snmOf(sc) : ""); };

      // ---- 산점도 점 (009 · 학교 1개 = 점 1개 · 학생 수 0·자료 없음·학업중단 결측 학교 제외)
      var isC = axis.key === "emotion", isA = axis.key === "attend", isP = isC || isA, unitX = isC ? "건" : isA ? "일" : "%";
      var pathTxt = isC ? cPath(cMid, cSub) : axis.label;
      var fx = function (v) { return v == null || isNaN(v) ? "—" : isC ? v.toFixed(3) + "건" : isA ? v.toFixed(2) + "일" : f2(v) + "%"; };
      var pts = [];
      (R.pts || []).forEach(function (r) {
        var sn = r.stdntCnt, v = r.xCnt, dr = r.itrpCnt;
        if (!(sn > 0) || v == null || isNaN(v) || dr == null || isNaN(dr)) return;
        var px = v / sn * (isP ? 1 : 100), py = dr / sn * 100;
        if (!isFinite(px) || !isFinite(py)) return;
        var s = R.schBy[r.schlCd] || { id: r.schlCd, name: r.schlNm, type: r.schlTypeNm, office: r.edofNm || "", region: "" };
        pts.push({ s: s, v: v, st: sn, dr: dr, x: px, y: py });
      });
      var RS = spearmanInfo(pts), RP = pearsonInfo(pts);
      var sV = 0, sS = 0, sD = 0; pts.forEach(function (p) { sV += p.v; sS += p.st; sD += p.dr; });
      var xAvg = sS ? sV / sS * (isP ? 1 : 100) : null, yAvg = sS ? sD / sS * 100 : null;
      var qc = { hh: 0, hl: 0, lh: 0, ll: 0 };
      if (xAvg != null) pts.forEach(function (p) { qc[(p.x >= xAvg ? "h" : "l") + (p.y >= yAvg ? "h" : "l")]++; });

      // ---- 보기 (전체 분포 / 드래그 확대) · ρ·분석 학교 수는 그대로
      var view = st.uView === "zoom" ? "zoom" : "lin";
      var xsS = pts.map(function (p) { return p.x; }).sort(function (a, b) { return a - b; });
      var xMaxAll = xsS.length ? xsS[xsS.length - 1] : 1, yMaxAll = Math.max.apply(null, pts.map(function (p) { return p.y; }).concat([yAvg || 0, 0.5]));
      var quant = function (q) { if (!xsS.length) return 1; var i = (xsS.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return xsS[lo] + (xsS[hi] - xsS[lo]) * (i - lo); };
      var zKey = axis.key + "|" + (cMid || "") + "|" + (cSub || "") + "|" + year + "|" + pool.length;
      var autoZ = [0, Math.max(quant(0.9) * 1.1, xsS.length ? xsS[0] * 1.1 : 0) || xMaxAll || 1];
      var zr = st.zr && st.zrKey === zKey ? st.zr : autoZ;
      var nice = function (mx) { if (!(mx > 0)) return 1; var p = Math.pow(10, Math.floor(Math.log10(mx / 5))); return [1, 2, 2.5, 5, 10].map(function (k) { return k * p; }).filter(function (k) { return mx / k <= 6; })[0] || p * 10; };
      var xLo = view === "zoom" ? zr[0] : 0, xHi = view === "zoom" ? zr[1] : xMaxAll * 1.05 || 1;
      if (!(xHi > xLo)) xHi = xLo + 1;
      var ys = nice(yMaxAll * 1.06), yHi = Math.ceil(yMaxAll * 1.06 / ys) * ys;
      var W0 = 640, H0 = 360, L0 = 58, R0 = 16, T0 = 12, B0 = 44, PW = W0 - L0 - R0, PH = H0 - T0 - B0;
      var sx = function (x) { return L0 + (x - xLo) / (xHi - xLo) * PW; }, sy = function (y) { return T0 + PH - y / yHi * PH; };
      var inX = function (x) { return view !== "zoom" || (x >= xLo - 1e-12 && x <= xHi + 1e-12); };
      var lab = function (v) { return isP ? +v.toFixed(4) + "" : +v.toFixed(3) + ""; };
      var uQ = xAvg != null ? st.activeQ || null : null, qOf = function (p) { return (p.y >= yAvg ? "u" : "l") + (p.x >= xAvg ? "r" : "l"); };
      var qN = { ul: qc.lh, ur: qc.hh, ll: qc.ll, lr: qc.hl };
      var QNAME = { ul: "학업중단 주의군", ur: "위험관심군", ll: "양호군", lr: axis.short + " 주의군" };
      var selId = selSchool ? selSchool.id : null;
      var BC = "oklch(0.5 0.03 255)", out = [];
      // 사분면 배경
      if (xAvg != null) {
        var axp = Math.max(L0, Math.min(L0 + PW, sx(xAvg))), ayp = sy(yAvg);
        ["lr", "ll", "ur", "ul"].forEach(function (q) {
          var r = q[1] === "r", tp = q[0] === "u", x0 = r ? axp : L0, x1 = r ? L0 + PW : axp, y0 = tp ? T0 : ayp, y1 = tp ? ayp : T0 + PH;
          out.push('<rect x="' + x0 + '" y="' + y0 + '" width="' + Math.max(0, x1 - x0) + '" height="' + Math.max(0, y1 - y0) + '" fill="' + QC[q] + '" fill-opacity="' + (uQ ? (uQ === q ? 0.32 : 0.06) : 0.16) + '" pointer-events="none"></rect>');
        });
      }
      // 눈금
      var xs0 = nice(xHi - xLo), v0 = Math.ceil(xLo / xs0) * xs0, xt = [];
      for (var gx = v0; gx <= xHi + 1e-12 && xt.length < 30; gx += xs0) xt.push(+gx.toFixed(10));
      xt.forEach(function (v) { out.push('<line x1="' + sx(v) + '" x2="' + sx(v) + '" y1="' + T0 + '" y2="' + (T0 + PH) + '" stroke="oklch(0.94 0.005 250)"></line>' + Charts.text(sx(v), T0 + PH + 15, lab(v), { size: 10.5, fill: "oklch(0.45 0.015 255)" })); });
      for (var gy = 0; gy <= yHi + 1e-9; gy += ys) out.push('<line x1="' + L0 + '" x2="' + (L0 + PW) + '" y1="' + sy(gy) + '" y2="' + sy(gy) + '" stroke="oklch(0.94 0.005 250)"></line>' + Charts.text(L0 - 6, sy(gy) + 3.5, +gy.toFixed(2) + "", { anchor: "end", size: 10.5, fill: "oklch(0.45 0.015 255)" }));
      out.push('<rect x="' + L0 + '" y="' + T0 + '" width="' + PW + '" height="' + PH + '" fill="none" stroke="#cdd1d5"></rect>');
      // 기준선 (분석 학교 집계값 · 확대해도 같은 값) · 마우스를 올리면 값 표시
      var chipT = function (id, cx, cy, txt, anchor) { return '<text id="' + id + '" x="' + (anchor === "end" ? cx - 6 : anchor === "start" ? cx + 6 : cx) + '" y="' + (cy + 5) + '" text-anchor="' + anchor + '" font-size="11.5" font-weight="700" fill="#063a74" stroke="#fff" stroke-width="3" stroke-linejoin="round" paint-order="stroke" pointer-events="none" display="none">' + esc(txt) + "</text>"; };
      var chips2 = [];
      if (xAvg != null && inX(xAvg)) {
        out.push('<line id="uni-xa" x1="' + sx(xAvg) + '" x2="' + sx(xAvg) + '" y1="' + T0 + '" y2="' + (T0 + PH) + '" stroke="' + BC + '" stroke-width="1" stroke-dasharray="4 3" pointer-events="none"></line>');
        out.push('<line data-base="x" x1="' + sx(xAvg) + '" x2="' + sx(xAvg) + '" y1="' + T0 + '" y2="' + (T0 + PH) + '" stroke="transparent" stroke-width="10" style="pointer-events:stroke"></line>');
        chips2.push(chipT("uni-xchip", sx(xAvg), T0 + PH / 2, (isC ? "학생 1명당 상담건수" : axis.short) + " 평균 " + fx(xAvg), sx(xAvg) > L0 + PW * 0.6 ? "end" : "start"));
      }
      if (yAvg != null) {
        out.push('<line id="uni-ya" x1="' + L0 + '" x2="' + (L0 + PW) + '" y1="' + sy(yAvg) + '" y2="' + sy(yAvg) + '" stroke="' + BC + '" stroke-width="1" stroke-dasharray="4 3" pointer-events="none"></line>');
        out.push('<line data-base="y" x1="' + L0 + '" x2="' + (L0 + PW) + '" y1="' + sy(yAvg) + '" y2="' + sy(yAvg) + '" stroke="transparent" stroke-width="10" style="pointer-events:stroke"></line>');
        chips2.push(chipT("uni-ychip", L0 + PW - 4, sy(yAvg) - 14 < T0 + 12 ? sy(yAvg) + 14 : sy(yAvg) - 14, "학업중단율 평균 " + f2(yAvg) + "%", "end"));
      }
      // 선형 추세선 (참고)
      var hasTrend = RP.r != null;
      if (hasTrend) {
        var tp = []; for (var i = 0; i <= 80; i++) { var xv = xLo + (xHi - xLo) * i / 80, yv = RP.my + RP.slope * (xv - RP.mx); if (yv >= 0 && yv <= yHi) tp.push(sx(xv).toFixed(1) + "," + sy(yv).toFixed(1)); }
        if (tp.length > 1) {
          out.push('<polyline id="uni-tr" points="' + tp.join(" ") + '" fill="none" stroke="#de3412" stroke-width="1.5" stroke-dasharray="6 4" opacity="0.75" pointer-events="none"></polyline>');
          out.push('<polyline class="uni-trhit" points="' + tp.join(" ") + '" fill="none" stroke="transparent" stroke-width="12" style="pointer-events:stroke"></polyline>');
        } else hasTrend = false;
      }
      // 점 (선택 학교는 맨 위)
      var shown = [], selPt = null;
      var baseDot = function (p) {
        if (p.s.id === selId) return { r: 5, fo: 0.95, stroke: "#1e2124", sw: 1.8 };
        var inQ = !uQ || qOf(p) === uQ, dim = !!selId || !inQ;
        return { r: uQ && inQ ? 3.2 : 2.7, fo: dim ? 0.14 : uQ ? 0.8 : 0.5, stroke: "transparent", sw: 5 };
      };
      var dotEl = function (p, i) { var t = STYPES.filter(function (q) { return q.k === p.s.type; })[0], b = baseDot(p); return '<circle data-pi="' + i + '" cx="' + sx(p.x) + '" cy="' + sy(p.y) + '" r="' + b.r + '" fill="' + (t ? t.c : "#777") + '" fill-opacity="' + b.fo + '" stroke="' + b.stroke + '" stroke-width="' + b.sw + '" style="cursor:pointer"></circle>'; };
      out.push('<g id="uni-dots">');
      pts.forEach(function (p, i) { if (!inX(p.x)) return; shown.push(p); if (p.s.id === selId) { selPt = i; return; } out.push(dotEl(p, i)); });
      if (selPt != null) out.push(dotEl(pts[selPt], selPt));
      out.push("</g>");
      out.push(chips2.join(""));
      out.push(Charts.text(L0 + PW / 2, H0 - 10, (isC ? "학생 1명당 평균 상담건수(건)" : isA ? axis.metric + "(일)" : axis.metric + "(%)") + (view === "zoom" ? " · 밀집구간 확대" : ""), { size: 10, fill: "oklch(0.4 0.015 255)", weight: 600 }));
      out.push('<text x="14" y="' + (T0 + PH / 2) + '" text-anchor="middle" font-size="10" fill="oklch(0.4 0.015 255)" font-weight="600" transform="rotate(-90 14 ' + (T0 + PH / 2) + ')">학업중단율(%)</text>');
      out.push('<rect id="uni-drag" x="' + L0 + '" y="' + T0 + '" width="0" height="' + PH + '" fill="#1c589c" fill-opacity="0.12" stroke="#1c589c" stroke-width="1" stroke-dasharray="3 2" opacity="0" pointer-events="none"></rect>');
      var svg = '<svg id="uni-svg" viewBox="0 0 ' + W0 + " " + H0 + '">' + out.join("") + "</svg>";

      // 사분면 칩 (누르면 왼쪽 학교 목록이 그 사분면 학교로)
      var qChips = xAvg == null ? [] : ["ul", "ur", "ll", "lr"].map(function (q) {
        var on = uQ === q, right = q[1] === "r", top = q[0] === "u", n = pts.length || 1;
        return { name: QNAME[q], count: qN[q] + "개교", pct: Math.round(qN[q] / n * 100) + "%", right: right, q: q,
          pos: (right ? "right:" + ((R0 / W0 * 100) + 0.8).toFixed(2) + "%" : "left:" + ((L0 / W0 * 100) + 0.8).toFixed(2) + "%") + "; " + (top ? "top:" + ((T0 / H0 * 100) + 1.2).toFixed(2) + "%" : "bottom:" + ((B0 / H0 * 100) + 1.2).toFixed(2) + "%"),
          style: "align-items:" + (right ? "flex-end" : "flex-start") + "; background:color-mix(in oklch, " + QBG[q] + " 35%, transparent); border:" + (on ? "1.5px solid " + QFG[q] : "1px solid " + QC[q]) + "; opacity:" + (uQ && !on ? 0.5 : 1), color: QFG[q], bold: q === "ur",
          on_click: function () { var base = S.school !== "전체" ? unselectP() : {}; set(Object.assign(base, { activeQ: on ? null : q, scPick: false })); } };
      });
      if (uQ) {
        var sq2 = (st.schoolQ || "").trim();
        var qRows = pts.filter(function (p) { return qOf(p) === uQ; }).map(function (p) { return p.s; }).sort(function (a, b) { return KOC.compare(a.name, b.name); }).map(c.mkSchoolRow).filter(function (r) { return !sq2 || r.name.indexOf(sq2) >= 0; });
        m.sch = { all: qRows, rows: qRows, count: qRows.length + "개교", show: false };
        m.cartoTitle = QNAME[uQ] + " 현황";
        m.dl.carto = { name: "학교별_학업중단현황_" + QNAME[uQ] + "_" + year, header: ["학교명", "학교유형", "학업중단 학생 수(명)", "학업중단율(%)", "전년 대비(%p)"], rows: qRows.map(function (r) { return [r.name, r.type, String(r.count).replace("명", ""), String(r.rate).replace("%", ""), r.delta]; }) };
      }

      // 마우스 정보 상자에 쓸 값
      var tipOf = function (p) {
        var tx0 = sx(p.x), ty0 = sy(p.y), flip = tx0 > W0 * 0.62;
        return { name: nameOf(p.s), left: tx0 / W0 * 100, top: ty0 / H0 * 100, flip: flip, rows: [
          ["학교유형", p.s.type], ["교육지원청", String(p.s.office || "").replace("교육지원청", "")], ["재적 학생 수", fmtN(p.st, "명")],
          [isC ? (cSub || cMid ? pathTxt.replace("교내상담 전체 → ", "") : "교내상담") : axis.short, isC ? fi(p.v) + "건 · 1명당 " + p.x.toFixed(2) + "건" : isA ? fi(p.v) + "일 · 1인당 " + p.x.toFixed(2) + "일" : fmtN(p.v, "명") + " · " + f2(p.x) + "%"],
          ["학업중단", fmtN(p.dr, "명") + " · " + f2(p.y) + "%"]] };
      };
      U = { pts: pts, selPt: selPt, baseDot: baseDot, tipOf: tipOf, W0: W0, H0: H0, L0: L0, PW: PW, xLo: xLo, xHi: xHi, zKey: zKey,
        rText: RS.r == null ? "산출 불가" : (RS.r >= 0 ? "+" : "") + RS.r.toFixed(3), nText: RS.r == null ? RS.why : "현재 분석 대상 " + RS.n + "개교" };

      m.uni = { axis: axis, isC: isC, path: pathTxt, svg: svg, chips: qChips, isZoom: view === "zoom", hasTrend: hasTrend,
        hasNote: false, note: "",
        scType: scType, typeOpts: ["전체"].concat(presentTypes).map(function (k) { return { value: k, label: k }; }),
        onType: function (v) { set(Object.assign(S.school !== "전체" ? unselectP() : {}, { scType: v, activeQ: null })); },
        axisOpts: indList().map(function (a) { return { value: a.key, label: a.short }; }),
        onAxis: function (v) { set({ indicator: v, cM: null, cS: null, cMUser: false, zr: null, activeQ: null }); },
        cTypeValue: cMid || "", cTypeOpts: [{ value: "", label: "전체" }].concat(CG.map(function (g) { return { value: g.mcd, label: g.mnm }; })),
        onCType: function (v) { v = v || null; set({ cM: v, cMUser: !!v, cS: null, zr: null, activeQ: null }); },
        // 세부항목: 상담유형 선택 시 그 유형 항목만, 전체일 때는 모든 항목 · 고르면 상담유형도 맞춰짐
        cSubValue: cSub || "", cSubOpts: [{ value: "", label: "전체" }].concat(cMid ? gOf(cMid).subs.map(function (u) { return { value: u.scd, label: u.snm }; }) : [].concat.apply([], CG.map(function (g) { return g.subs.map(function (u) { return { value: u.scd, label: u.snm }; }); }))),
        onCSub: function (v) { v = v || null; set(v ? { cS: v, cM: mOf(v), cMUser: !!S.cMUser && S.cM === mOf(v), zr: null, activeQ: null } : { cS: null, cM: S.cMUser ? S.cM : null, zr: null, activeQ: null }); },
        onZoomReset: function () { set({ uView: "lin", zr: null, activeQ: null }); } };
      m.dl.uni = { name: "주요요인_학업중단율_관계_" + pathTxt.replace(/[\s→]+/g, "_") + "_" + year, header: ["학교명", "학교유형", "교육지원청", "학생수(명)", isC ? "상담건수(건)" : isA ? "무단결석일수(일)" : "가해·피해 학생수(명)", isC ? "학생 1명당 평균 상담건수(건)" : isA ? axis.metric + "(일)" : axis.metric + "(%)", "학업중단학생수(명)", "학업중단율(%)"],
        rows: pts.map(function (p) { return [nameOf(p.s), p.s.type, p.s.office, p.st, p.v, isC ? +p.x.toFixed(6) : +p.x.toFixed(4), p.dr, +p.y.toFixed(4)]; }) };
      m.infos.profile = { title: "학업중단 주요 요인 현황", formula: ["학교폭력 조치 비율 = 가해·피해 학생 수 ÷ 학생 수 × 100", "1인당 평균 상담건수 = 교내상담 건수 ÷ 학생 수", "1인당 평균 무단결석일수 = 무단결석일수 ÷ 학생 수"], calc: ["학교폭력은 1·2학기를 합한 값입니다.", "상담은 건수 기준이라 한 학생이 여러 번 상담하면 모두 셉니다.", AP0.n ? "무단결석일수는 " + AP0.full + "([나이스]재적및출결현황 월별 자료 · 자료가 들어온 달만)입니다." : "무단결석일수는 [나이스]재적및출결현황 월별 자료이며, " + year + "학년도 자료는 아직 없습니다.", "자료가 없는 학교와 학생 수가 0인 학교는 계산에서 뺍니다."], how: ["경기도 대비는 같은 방식으로 계산한 경기도 값과의 차이입니다.", "카드를 누르면 아래 '주요 요인과 학업중단율의 관계' 지표가 바뀝니다."], note: ["학업중단의 원인을 판정하는 지표가 아닙니다."] };
      m.infos.uni = { title: "주요 요인과 학업중단율의 관계", formula: "가로 = " + (isC ? "1인당 평균 상담건수 (교내상담 건수 ÷ 학생 수)" : isA ? "1인당 평균 무단결석일수 (무단결석일수 ÷ 학생 수)" : "학교폭력 조치 비율 (가해·피해 학생 수 ÷ 학생 수 × 100)"), formula2: "세로 = 학업중단율 (학업중단 학생 수 ÷ 학생 수 × 100)", calc: ["점 1개가 학교 1개입니다.", "상관계수(스피어만 ρ)는 학교들을 가로·세로 값 순서대로 줄 세웠을 때 두 순서가 얼마나 비슷한지를 −1~+1로 나타냅니다.", "학생 수 0, 자료 없음 학교는 분석에서 뺍니다. 3개교 미만이면 계산하지 않습니다."], how: ["점선은 분석 대상 학교 평균(현재 필터에 포함된 학교의 합산 기준)이고, 네 칸(사분면)을 나누는 기준입니다.", "빨간 선(선형 추세선)에 마우스를 올리면 상관계수가 보입니다.", "그래프를 가로로 드래그하면 그 구간이 확대되고, '확대 초기화' 또는 더블클릭으로 돌아갑니다.", "학교를 누르면 정보 상자가 고정되고 왼쪽 학교 목록에서 강조됩니다. 상관계수는 그대로입니다."], note: ["함께 움직이는 정도일 뿐 원인이나 위험을 뜻하지 않습니다."] };

      // ---- 출결 상세 창 (월별 · T5 실데이터)
      m.modalOpen = !!X.modal;
      m.modalKind = X.modal;
      m.modalTitle = st.modal === "vio" ? "학교폭력 조치 학생 상세 분석" : st.modal === "emo" ? "학생 1명당 교내상담 건수 상세 분석" : "1인당 평균 무단결석일수 상세 분석";
      m.modalSub = c.scopeName + " · " + year + "학년도" + "";
      if (m.modalKind === "att") m.att = Detail.attend(R, year);
      var tag = year + "학년도_" + c.scopeName.replace(/\s+/g, "");
      if (m.modalKind === "vio") { m.vio = Detail.vio(c); m.dl.vio = m.vio.dl; m.dl.vio.name += "_" + tag; m.infos.vio = m.vio.info; }
      if (m.modalKind === "emo") { m.emo = Detail.emo(c); m.dl.emo = m.emo.dl; m.dl.emo.name += "_" + tag; m.infos.emo = m.emo.info; }
      if (m.att) {
        m.dl.attend = { name: "출결상세_" + m.att.AK.label + "_" + year + "학년도_" + c.scopeName.replace(/\s+/g, ""), header: ["월", m.att.cTitle, m.att.rTitle], rows: MONTHS.map(function (l, i) { var c0 = m.att.aCnt[i]; return [(year + (i >= 10 ? 1 : 0)) + "년 " + l, c0 == null ? "" : c0, c0 == null ? "" : +m.att.aRate[i].toFixed(2)]; }) };   // 자료 없는 달 = 빈칸
        m.infos.attend = { title: "월별 " + m.att.AK.label + " 현황", formula: "막대 = 월별 " + m.att.cName + " · 선 = " + m.att.rName, calc: ["학생 1인당 일수 = 일수 ÷ 학생 수 (다른 지표와 같은 학생 수)", "학년을 고르면 그 학년 학생 수로 나눕니다.", "출결 자료가 있는 학교만 계산합니다.", "월별 자료라 아직 들어오지 않은 달은 그리지 않습니다(0일과 구분). 누계·월평균은 자료가 있는 달 기준입니다."], how: ["구분에서 결석·지각·조퇴·결과를 고릅니다.", "월에 마우스를 올리면 그 달 값이 보입니다.", "점선 설명의 경기도 값은 월평균입니다."], note: ["[나이스]재적및출결현황 월별 자료(그 달 발생분)입니다."] };
      }
      m.fewSch = (m.sch ? m.sch.all.length : 0) <= 10;
    },

    // 월별 출결 (분모 = 그 학년도 학생 수 · 학년 선택 시 그 학년 학생 수 · 출결 자료가 있는 학교만)
    //   월 수 = 자료가 있는 월(attPeriod · 경기도 전체 기준) · 자료 없는 달은 null (0일과 구분)
    attend: function (R, year) {
      var attG = S.attGrade || "전체";
      var ATT_KINDS = [{ k: "absent", label: "무단결석" }, { k: "late", label: "무단지각" }, { k: "early", label: "무단조퇴" }, { k: "result", label: "무단결과" }];
      var attKind = ATT_KINDS.some(function (x) { return x.k === S.attKind; }) ? S.attKind : "absent";
      var AK = ATT_KINDS.filter(function (x) { return x.k === attKind; })[0];
      var gKeys = attG === "전체" ? ["1", "2", "3"] : [attG.charAt(0)], kIdx = { absent: 0, late: 1, early: 2, result: 3 }[attKind];
      // 013 출결 목록 → attOf13: g[학년] = { stdnt 학생 수, m: 3월~2월 × [결석, 지각, 조퇴, 결과] }
      var sumAtt = function (A) { var cc = MONTHS.map(function () { return null; }), den = 0; if (!A) return { c: cc, den: 0, any: false }; gKeys.forEach(function (g) { var x = A.g[g]; if (!x) return; x.m.forEach(function (r, mm) { if (r && r[kIdx] != null) cc[mm] = (cc[mm] || 0) + r[kIdx]; }); den += x.stdnt; }); return { c: cc, den: den, any: !!A.any }; };
      var tot = function (a) { return sum(a.filter(function (v) { return v != null; })); };
      var AV = attOf13(R.attv), P = attPeriod(AV, year), nM = P.n;
      var AC = sumAtt(attOf13(R.att)), AP = sumAtt(AV);
      var aCnt = AC.c, aRate = aCnt.map(function (v) { return v == null ? null : AC.den ? v / AC.den : 0; });
      var provAbs = AP.den && nM ? tot(AP.c) / nM / AP.den : 0, noData = !AC.any || !nM;
      var cName = AK.label + "일수", rName = "학생 1인당 " + cName, pName = P.full ? P.full + " " + cName : cName;
      var fmtC = function (v) { return fi(v) + "일"; };
      return { AK: AK, attG: attG, attKind: attKind, ATT_KINDS: ATT_KINDS, aCnt: aCnt, aRate: aRate, provAbs: provAbs, cName: cName, rName: rName, cTitle: cName + "(일)", rTitle: rName + "(일)",
        fmtC: fmtC, fmtR: function (v) { return v.toFixed(2) + "일"; },
        kpis: [{ label: pName, value: noData ? "자료 없음" : fmtC(tot(aCnt)) }, { label: "학생 1인당 " + pName, value: noData ? "자료 없음" : tot(aRate).toFixed(2) + "일" }, { label: "월평균 " + cName, value: noData ? "자료 없음" : fmtC(Math.round(tot(aCnt) / nM)) }],
        title: "월별 " + AK.label + " 현황" };
    },

    // 학교폭력 상세 (010 · 학기마다 그 학기 자료가 있는 학교만 · 연간 '0'은 있는 학기만 합산 · 자료 없으면 '자료 미확보')
    vio: function (c) {
      var per = S.vioPer === "1" || S.vioPer === "2" ? S.vioPer : "all";
      var conv = function (rows) { var by = byKey(rows, "smstSeCd"), g = function (k, f) { var r = by[k]; return r && r[f] != null ? +r[f] : NaN; }, dn = function (k) { return by[k] ? +by[k].stdntCnt || 0 : 0; };
        return { offender: [g("1", "wdstCnt"), g("2", "wdstCnt")], victim: [g("1", "vctmCnt"), g("2", "vctmCnt")], offAll: g("0", "wdstCnt"), vicAll: g("0", "vctmCnt"), den: [dn("1"), dn("2")], denAll: dn("0") }; };
      var C = conv(c.R.v10), PC = conv(c.R.v10p);
      var denOf = function (V) { return per === "1" ? V.den[0] : per === "2" ? V.den[1] : V.denAll; };
      var enr = Math.max(1, denOf(C));
      var pk = function (V, k) { if (per === "all") return V[k === "o" ? "offAll" : "vicAll"]; var arr = k === "o" ? V.offender : V.victim; return per === "1" ? arr[0] : arr[1]; };
      var items = [{ lab: "가해학생", c: pk(C, "o"), pr: pk(PC, "o"), top: false }, { lab: "피해학생", c: pk(C, "v"), pr: pk(PC, "v"), top: false }];
      items.push({ lab: "가해+피해", c: items[0].c + items[1].c, pr: items[0].pr + items[1].pr, top: true });
      return { per: per, title: "학교폭력 관련 학생 현황",
        tabs: [["all", "연간 합계"], ["1", "1학기"], ["2", "2학기"]],
        rows: items.map(function (r) { var na = isNaN(r.c), rc = na ? 0 : r.c / enr * 100, dl = na || isNaN(r.pr) ? NaN : r.c - r.pr;
          return { label: r.lab === "가해+피해" ? "가해·피해 합산" : r.lab, top: r.top, num: na ? "자료 미확보" : fi(r.c), unit: na ? "" : "명", rate: na ? "자료 미확보" : f2(rc) + "%", delta: na ? "—" : spn(dl), dColor: dl > 0 ? ORANGE : dl < 0 ? BLUE : INK }; }),
        info: { title: "학교폭력 조치 학생 상세", formula: "학생 대비 비율 = 가해·피해 학생 수 ÷ 학생 수 × 100", calc: ["학교폭력 자료가 있는 학교만 계산합니다. 자료가 없으면 '자료 미확보'로 표시합니다."], how: ["연간 합계(1·2학기 합) 또는 학기별로 볼 수 있습니다."], note: ["같은 학생이 두 학기 또는 가해·피해 양쪽에 함께 들어갈 수 있습니다."] },
        dl: { name: "학교폭력조치학생_" + (per === "all" ? "연간" : per + "학기"), header: ["구분", "학생 수(명)", "재적 대비(%)", "전년 대비(명)"], rows: items.map(function (r) { return isNaN(r.c) ? [r.lab, "자료 미확보", "", ""] : [r.lab, r.c, f2(r.c / enr * 100), isNaN(r.pr) ? "" : r.c - r.pr]; }) } };
    },

    // 교내상담 상세 (011 항목별 건수 · 012 탭별 분모 · 분자·분모 같은 학교: 학생수 > 0 이고 상담 자료가 있는 학교만)
    emo: function (c) {
      var ORD = ["개인상담", "집단상담", "학부모상담"];
      // 탭 = 중분류 코드로 직접 연결 · 표·그래프 = 그 탭의 011 응답 · 자료 유무·분모 = 같은 탭의 012 응답
      //   행이 없는 항목은 0건으로 채우지 않음 (자료 없음) · 유효 학교가 없으면 '자료 미확보' (전체로 대신 계산하지 않음)
      var sel = EMO_CODE[S.emoMid] ? S.emoMid : "전체", mTab = EMO_CODE[sel] || null;
      var gm = {}, MID = [], cc = {};
      var keyOf = function (r) { return cnslCode(r.mclsfCd, r.sclsfCd); };
      (c.R.e11 || []).filter(function (r) { return !mTab || r.mclsfCd === mTab; }).sort(function (x, y) { var p = keyOf(x), q = keyOf(y); return p < q ? -1 : p > q ? 1 : 0; }).forEach(function (r) {
        var k = keyOf(r), g = gm[r.mclsfCd];
        if (!g) { g = gm[r.mclsfCd] = { k: r.mclsfNm || r.mclsfCd, mcd: r.mclsfCd, subs: [], codes: [] }; MID.push(g); }
        if (g.codes.indexOf(k) < 0) { g.subs.push(r.sclsfNm || k); g.codes.push(k); }
        cc[k] = (cc[k] || 0) + (+r.dscsnCnt || 0);
      });
      var oi = function (k) { var i = ORD.indexOf(k); return i < 0 ? 99 : i; };
      MID.sort(function (x, y) { return oi(x.k) - oi(y.k); });
      var mi = mTab ? MID.map(function (mm) { return mm.mcd; }).indexOf(mTab) : -1;
      var d12 = byKey(c.R.e12, "mclsfCd")[mTab || ""] || {}, den = +d12.stdntCnt || 0, nS = +d12.schlCnt || 0;
      var subC = MID.map(function (mm) { return mm.codes.map(function (k) { return cc[k] || 0; }); }), midC = subC.map(sum);
      var na = !nS; if (na) den = 0;
      var items = na ? [] : !mTab ? MID.map(function (mm, i) { return { label: mm.k, c: midC[i] }; }) : mi < 0 ? [] : MID[mi].subs.map(function (s, k) { return { label: s, c: subC[mi][k] }; }).sort(function (x, y) { return (x.label === "기타") - (y.label === "기타") || y.c - x.c; });
      var selTot = sum(items.map(function (x) { return x.c; }));
      var PAL = ["#063a74", "#1c589c", "#3d73ad", "#6492c2", "#8fb1d6", "#b9cfe6", "#2f6f69", "#5d8f86", "#86b0a8", "#b0d0c9", "#3f4f6b", "#6a7a96", "#97a5bd", "#c4cedd"];
      items.forEach(function (x, i) { x.col = x.label === "기타" ? "oklch(0.82 0.005 255)" : PAL[i % PAL.length]; });
      // 엑셀: 화면과 같은 탭 응답 · 자료 미확보면 행 없음 (머리글만)
      var dlRows = []; if (!na) MID.forEach(function (mm, i) { if (mTab && mi !== i) return; mm.subs.forEach(function (s, k) { dlRows.push([mm.k, s, subC[i][k], midC[i] ? f1(subC[i][k] / midC[i] * 100) : "0.0"]); }); });
      var lab = sel === "전체" ? "교내상담" : sel;
      return { sel: sel, items: items, selTot: selTot, na: na, title: sel === "전체" ? "상담 구분별 전문상담 건수" : sel + " 세부 유형별 상담 건수", head: sel === "전체" ? "상담 구분(중분류)" : "세부 유형(소분류)",
        center: sel === "전체" ? "전문상담 전체" : sel, totLabel: sel === "전체" ? "합계" : sel + " 합계",
        kpis: [{ label: lab + " 건수", value: na ? "자료 미확보" : fi(selTot) + "건" }, { label: "재적 학생 수" + (!na ? " (자료 " + nS + "개교)" : ""), value: na ? "자료 미확보" : fmtN(den, "명") }, { label: "학생 1명당 " + lab + " 건수", value: !den ? "자료 미확보" : (selTot / den).toFixed(2) + "건" }],
        info: { title: "1인당 평균 상담건수 상세", formula: "1인당 평균 상담건수 = 교내상담 건수 ÷ 학생 수 (단위: 건)", calc: ["탭(전체·개인·집단·학부모상담)을 고르면 그 상담 건수로 계산합니다.", "상담 자료가 있는 학교만 계산합니다.", "세부항목이 적히지 않은 상담은 '분류 없음'으로 보여줍니다."], how: ["원형차트와 표는 고른 상담의 세부항목별 건수입니다.", "주요 요인 현황의 1인당 평균 상담건수와 같은 값입니다."], note: ["한 학생이 여러 번 상담하면 모두 세므로 학생 수가 아니라 건수입니다."] },
        dl: { name: "전문상담건수_" + sel, header: ["중분류", "소분류", "상담 건수(건)", "중분류 내 구성비(%)"], rows: dlRows } };
    },
    // 상담 원형 + 표 (hov = 마우스를 올린 항목 번호)
    emoView: function (E, hov) {
      var CX = 110, CY = 110, RO = 100, RI = 60, acc = 0, o = [];
      var pt = function (r, a) { return (CX + r * Math.sin(a)).toFixed(2) + " " + (CY - r * Math.cos(a)).toFixed(2); };
      var arc = function (a0, a1, ro, ri) { if (a1 - a0 >= Math.PI * 2 - 1e-4) a1 = a0 + Math.PI * 2 - 1e-4; var lg = a1 - a0 > Math.PI ? 1 : 0; return "M" + pt(ro, a0) + " A" + ro + " " + ro + " 0 " + lg + " 1 " + pt(ro, a1) + " L" + pt(ri, a1) + " A" + ri + " " + ri + " 0 " + lg + " 0 " + pt(ri, a0) + " Z"; };
      if (E.selTot) E.items.forEach(function (x, i) { var f = x.c / E.selTot, a0 = acc * Math.PI * 2; acc += f; var a1 = acc * Math.PI * 2; if (f <= 0) return;
        o.push('<path data-ei="' + i + '" d="' + arc(a0, a1, hov === i ? RO + 5 : RO, RI) + '" fill="' + x.col + '" stroke="#fff" stroke-width="1.5" opacity="' + (hov != null && hov !== i ? 0.45 : 1) + '" style="cursor:pointer"></path>'); });
      else o.push('<circle cx="' + CX + '" cy="' + CY + '" r="' + (RO + RI) / 2 + '" fill="none" stroke="oklch(0.94 0.005 250)" stroke-width="' + (RO - RI) + '"></circle>');
      var cl = hov != null ? E.items[hov].label : E.center, cv = hov != null ? E.items[hov].c : E.selTot;
      o.push(Charts.text(CX, CY - 8, cl, { size: 12, weight: 600, fill: "oklch(0.45 0.015 255)" }), Charts.text(CX, CY + 14, E.na ? "자료 미확보" : fi(cv) + "건", { size: 18, weight: 800, fill: "#1e2124" }));
      if (hov != null && E.selTot) o.push(Charts.text(CX, CY + 32, f1(E.items[hov].c / E.selTot * 100) + "%", { size: 12, weight: 700, fill: "#063a74" }));
      var pie = '<svg width="100%" viewBox="0 0 220 220" style="display:block; max-width:250px; overflow:visible">' + o.join("") + "</svg>";
      var rows = E.items.map(function (x, i) { return '<div class="emo-r' + (hov === i ? " on" : "") + '" data-ei="' + i + '"><span class="emo-l"><span class="emo-sw" style="background:' + x.col + '"></span><span>' + esc(x.label) + '</span></span><b>' + fi(x.c) + '건</b><span class="emo-p">' + (E.selTot ? f1(x.c / E.selTot * 100) + "%" : "—") + "</span></div>"; }).join("");
      return '<div class="emo-pie">' + pie + '</div><div class="emo-tbl"><div class="emo-hd"><span>' + E.head + '</span><span>상담 건수</span><span>구성비</span></div>' + rows +
        '<div class="emo-tot"><b>' + E.totLabel + '</b><b class="n">' + (E.na ? "자료 미확보" : fi(E.selTot) + "건") + '</b><span class="emo-p">' + (E.selTot ? "100.0%" : "—") + "</span></div></div>";
    },
    // 자료 없는 달(null)은 막대·점·선·최고/최저 표시·툴팁 모두 제외 (실제 0일은 그대로 그림)
    attSvg: function (A, hov) {
      var aCnt = A.aCnt, aRate = A.aRate;
      var has = function (i) { return aRate[i] != null; }, vals = function (a) { return a.filter(function (v) { return v != null; }); };
      if (hov != null && !has(hov)) hov = null;
      var niceUp = function (raw) { var p = Math.pow(10, Math.floor(Math.log10(raw || 1))); return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(function (k) { return k * p; }).filter(function (v) { return v >= raw - 1e-9; })[0]; };
      var acStep = niceUp(Math.max.apply(null, vals(aCnt).concat([1])) * 1.15 / 4), acHi = acStep * 4;
      var arStep = niceUp(Math.max.apply(null, vals(aRate).concat([A.provAbs, 0.01])) * 1.25 / 4), arHi = arStep * 4;
      var arDec = 0; while (arDec < 3 && Math.abs(Math.round(arStep * Math.pow(10, arDec)) - arStep * Math.pow(10, arDec)) > 1e-6) arDec++;
      var AW = Math.max(320, Math.round(SZ.attW || 640)), AH = 250, X0 = 44, X1 = AW - 40, Y0 = 18, Y1 = AH - 36;
      var slot = (X1 - X0) / 12, bw = Math.min(30, slot * 0.56);
      var ax = function (i) { return X0 + slot * (i + 0.5); }, yc = function (v) { return Y1 - v / acHi * (Y1 - Y0); }, yr = function (v) { return Y1 - v / arHi * (Y1 - Y0); };
      var okI = MONTHS.map(function (l, i) { return i; }).filter(has);
      var peak = okI.length ? okI.reduce(function (p, i) { return aRate[i] > aRate[p] ? i : p; }) : -1, low = okI.length ? okI.reduce(function (p, i) { return aRate[i] < aRate[p] ? i : p; }) : -1;
      var T = Charts.text, o = [];
      [0, 1, 2, 3, 4].forEach(function (k) { var y = Y1 - k / 4 * (Y1 - Y0); o.push('<line x1="' + X0 + '" x2="' + X1 + '" y1="' + y + '" y2="' + y + '" stroke="' + (k ? "oklch(0.95 0.005 250)" : "#cdd1d5") + '" stroke-width="1"></line>'); });
      [0, 1, 2, 3, 4].forEach(function (k) { o.push(T(X0 - 6, Y1 - k / 4 * (Y1 - Y0) + 4, fi(k * acStep), { anchor: "end", fill: "oklch(0.55 0.015 255)" })); });
      [0, 1, 2, 3, 4].forEach(function (k) { o.push(T(X1 + 6, Y1 - k / 4 * (Y1 - Y0) + 4, (k * arStep).toFixed(arDec), { anchor: "start", fill: "oklch(0.5 0.05 250)" })); });
      if (hov != null) o.push('<rect x="' + (ax(hov) - slot / 2) + '" y="' + (Y0 - 6) + '" width="' + slot + '" height="' + (Y1 - Y0 + 6) + '" fill="oklch(0.96 0.015 250)"></rect>');
      aCnt.forEach(function (v, i) { if (v == null) return; var y = yc(v); o.push('<rect x="' + (ax(i) - bw / 2) + '" y="' + y + '" width="' + bw + '" height="' + Math.max(0, Y1 - y) + '" rx="1" fill="' + (i === hov ? "oklch(0.78 0.06 250)" : "oklch(0.86 0.045 250)") + '"></rect>'); });
      // 선은 자료가 이어지는 달끼리만 (빈 달에서 끊음)
      var segs = [[]]; aRate.forEach(function (v, i) { if (v == null) { if (segs[segs.length - 1].length) segs.push([]); return; } segs[segs.length - 1].push(ax(i).toFixed(1) + "," + yr(v).toFixed(1)); });
      segs.forEach(function (sg) { if (sg.length > 1) o.push('<polyline points="' + sg.join(" ") + '" fill="none" stroke="#063a74" stroke-width="2.2" stroke-linejoin="round"></polyline>'); });
      aRate.forEach(function (v, i) { if (v == null) return; o.push('<circle cx="' + ax(i) + '" cy="' + yr(v) + '" r="' + (i === hov ? 4.5 : 3.2) + '" fill="#063a74" stroke="#fff" stroke-width="1.5"></circle>'); });
      aRate.forEach(function (v, i) { if (i !== peak && i !== low && i !== hov) return; var y = yr(v) - 9; if (y < 10) y = yr(v) + 16; o.push(T(ax(i), y, A.fmtR(v), { size: 11, weight: 700, fill: "#063a74", halo: true })); });
      MONTHS.forEach(function (mm, i) { o.push(T(ax(i), AH - 20, mm, { size: 11, weight: i === hov ? 700 : 400, fill: i === hov ? "#063a74" : "oklch(0.55 0.015 255)" })); });
      // 월 아래 학년도 표시 (3월 = 학년도, 1·2월 = 다음 해) + 12월|1월 사이 구분선
      var ysx = (ax(9) + ax(10)) / 2; o.push('<line x1="' + ysx + '" x2="' + ysx + '" y1="' + (Y1 + 4) + '" y2="' + (AH - 2) + '" stroke="oklch(0.8 0.01 255)" stroke-width="1" stroke-dasharray="3 3"></line>');
      [0, 10].forEach(function (i) { o.push(T(ax(i), AH - 4, (S.year + (i >= 10 ? 1 : 0)) + "년", { size: 10, weight: 700, fill: "oklch(0.45 0.04 255)" })); });
      MONTHS.forEach(function (mm, i) { o.push('<rect data-m="' + i + '" x="' + (ax(i) - slot / 2) + '" y="0" width="' + slot + '" height="' + AH + '" fill="transparent" style="cursor:pointer"></rect>'); });
      var tip = "";
      if (hov != null) tip = '<div class="att-tip" style="left:' + (ax(hov) / AW * 100) + "%; transform:" + (ax(hov) > AW * 0.6 ? "translateX(calc(-100% - 14px))" : "translateX(14px)") + '"><span class="att-tip-m">' + (S.year + (hov >= 10 ? 1 : 0)) + "년 " + MONTHS[hov] + "</span><span>" + A.cName + " <b>" + A.fmtC(aCnt[hov]) + "</b></span><span>" + A.rName + ' <b style="color:#063a74">' + A.fmtR(aRate[hov]) + "</b></span></div>";
      return '<svg width="100%" height="' + AH + '" viewBox="0 0 ' + AW + " " + AH + '" style="display:block; overflow:visible">' + o.join("") + "</svg>" + tip;
    }
  };

  // ---- 상세 탭 그리기
  function vProfile(m) {
    return '<div class="card-head"><span class="card-title" title="학업중단 주요 요인 현황">학업중단 주요 요인 현황</span>' + info("profile") + '<span style="margin-left:auto"></span>' + dlBtn("profile") + "</div>" +
      '<div class="fc-grid">' + m.cards.map(function (c) {
        return '<div class="fc' + (c.on ? " on" : "") + '" data-a="' + act(c.on_click) + '">' +
          '<div class="fc-top"><span class="fc-title">' + c.title + '</span><button type="button" class="fc-open" title="' + c.detailTitle + '" aria-label="' + c.detailTitle + '" data-a="' + act(c.on_detail) + '"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5H5v14h14v-6"></path><path d="M14 4h6v6"></path><path d="M20 4 11 13"></path></svg></button></div>' +
          '<div class="fc-val"><span class="fc-v"><span class="fc-num' + (c.ok ? "" : " na") + '">' + c.value + '</span><span class="fc-u">' + c.unit + "</span></span>" +
          (c.showDiff ? '<span class="fc-diff">경기도 대비 <b style="color:' + c.diffColor + '">' + c.diff + "</b></span>" : "") + "</div>" +
          '<div class="fc-bars"><div class="fc-b"><div class="fc-bl"><span class="t">' + esc(c.tName) + '</span><span class="v">' + c.tVal + '</span></div><span class="fc-trk"><span style="width:' + c.tW + '%; background:#1c589c"></span></span></div>' +
          (c.showDiff ? '<div class="fc-b"><div class="fc-bl"><span class="p">경기도</span><span class="pv">' + c.pVal + '</span></div><span class="fc-trk"><span style="width:' + c.pW + '%; background:oklch(0.74 0.02 255)"></span></span></div>' : "") + "</div>" +
          '<button type="button" class="fc-foot' + (c.on ? " on" : "") + '" data-a="' + act(c.on_foot) + '"><span class="fc-fl"><span>' + c.foot + '</span></span><span aria-hidden="true">↗</span></button></div>';
      }).join("") + "</div>";
  }

  function vUni(m) {
    var u = m.uni, sel = function (label, value, opts, fn, cls) { return '<label class="u-flt"><span class="u-flt-l">' + label + '</span><span class="sel-w">' + selHtml(cls || "sel-u", value, opts, fn) + '<span class="caret">▾</span></span></label>'; };
    var h = '<div class="card-head"><span class="card-title">주요 요인과 학업중단율의 관계</span>' + info("uni") + '<span style="margin-left:auto"></span>' + dlBtn("uni") + "</div>" +
      '<div class="u-flts">' + sel("학교유형", u.scType, u.typeOpts, u.onType, "sel-u" + (u.scType !== "전체" ? " on" : " off")) + sel("분석지표", u.axis.key, u.axisOpts, u.onAxis) +
      (u.isC ? sel("상담유형", u.cTypeValue, u.cTypeOpts, u.onCType) + sel("세부항목", u.cSubValue, u.cSubOpts, u.onCSub) : "") + "</div>" +
      (u.hasNote ? '<div class="u-note">' + esc(u.note) + "</div>" : "") +
      '<div class="u-path">' + esc(u.path) + "</div>" +
      '<div class="u-zoom">' + (u.isZoom ? '<button type="button" class="btn-zoom" data-a="' + act(u.onZoomReset) + '">확대 초기화</button>' : "") + "</div>" +
      '<div class="u-leg">' + STYPES.map(function (t) { return '<span><span class="dot" style="background:' + t.c + '"></span>' + t.k + "</span>"; }).join("") +
      '<span><span class="dash"></span>분석 대상 학교 평균</span>' + (u.hasTrend ? '<span><span class="dash red"></span>선형 추세선</span>' : "") + "</div>" +
      '<div id="uni-chart" class="u-chart">' + u.svg +
      u.chips.map(function (q) { return '<div class="u-q" style="' + q.pos + '"><button type="button" class="u-qb" style="' + q.style + '" data-a="' + act(q.on_click) + '"><span style="font-weight:' + (q.bold ? 700 : 600) + "; color:" + q.color + '">' + q.name + '</span><span class="u-qv" style="color:' + q.color + '">' + q.count + " · " + q.pct + "</span></button></div>"; }).join("") +
      '<div id="uni-tip" class="u-tip" hidden></div><div id="uni-ttip" class="u-ttip" hidden></div></div>';
    return h;
  }

  // 산점도 정보 상자 · 점 강조 (마우스 동작은 화면 전체를 다시 그리지 않고 이 부분만 바꿈)
  var uHov = null;
  function uniTip(pi) {
    var box = $("uni-tip"); if (!box || !U) return;
    if (pi == null) { box.hidden = true; return; }
    var t = U.tipOf(U.pts[pi]);
    box.style.left = t.left + "%"; box.style.top = t.top + "%"; box.style.transform = "translate(" + (t.flip ? "calc(-100% - 12px)" : "12px") + ", -50%)";
    box.innerHTML = '<div class="u-tip-n">' + esc(t.name) + "</div>" + t.rows.map(function (r) { return '<div class="u-tip-r"><span>' + esc(r[0]) + "</span><b>" + esc(r[1]) + "</b></div>"; }).join("");
    box.hidden = false;
  }
  function dotStyle(el, b) { el.setAttribute("r", b.r); el.setAttribute("fill-opacity", b.fo); el.setAttribute("stroke", b.stroke); el.setAttribute("stroke-width", b.sw); }
  function uniHover(pi) {
    if (!U || pi === uHov) return;
    var g = $("uni-dots"); if (!g) return;
    if (uHov != null) { var old = g.querySelector('[data-pi="' + uHov + '"]'); if (old) dotStyle(old, U.baseDot(U.pts[uHov])); }
    uHov = pi;
    if (pi != null) {
      var el = g.querySelector('[data-pi="' + pi + '"]');
      if (el && pi !== U.selPt) { dotStyle(el, { r: 5, fo: 0.95, stroke: "#1e2124", sw: 1.6 }); var se = U.selPt != null ? g.querySelector('[data-pi="' + U.selPt + '"]') : null; g.insertBefore(el, se || null); }
      $("uni-ttip").hidden = true;
    }
    // 선택한 학교는 마우스를 떼도 정보 상자 유지
    uniTip(pi != null ? pi : U.selPt);
  }
  function uniPos(ev, svg) { var b = svg.getBoundingClientRect(); return { x: (ev.clientX - b.left) / b.width * U.W0, y: (ev.clientY - b.top) / b.height * U.H0 }; }
  var uDrag = null;
  function uniEvents() {
    var root = $("uni");
    root.addEventListener("mouseover", function (e) {
      var t = e.target;
      if (t.matches && t.matches("circle[data-pi]")) { uniHover(+t.getAttribute("data-pi")); return; }
      if (t.matches && t.matches("[data-base]")) { var k = t.getAttribute("data-base"), ln = $("uni-" + k + "a"), ch = $("uni-" + k + "chip"); if (ln) ln.setAttribute("stroke-width", 1.6); if (ch) ch.removeAttribute("display"); return; }
      if (t.matches && t.matches(".uni-trhit") && uHov == null && (U.selPt == null)) {
        var p = uniPos(e, $("uni-svg")), box = $("uni-ttip"), tr = $("uni-tr"), fl = p.x > U.W0 * 0.6;
        if (tr) { tr.setAttribute("stroke-width", 2.2); tr.setAttribute("opacity", 0.95); }
        box.style.left = (p.x / U.W0 * 100) + "%"; box.style.top = (p.y / U.H0 * 100) + "%"; box.style.transform = "translate(" + (fl ? "calc(-100% - 14px)" : "14px") + ", -50%)";
        box.innerHTML = '<div class="u-tt-h"><span class="dash red"></span><b>선형 추세선</b></div><div class="u-tt-s">학교별 실제 비율로 그린 참고선</div><div class="u-tt-box"><div><span class="u-tt-k">스피어만 상관계수</span><span class="u-tt-n">' + esc(U.nText) + '</span></div><span class="u-tt-r">' + esc(U.rText) + "</span></div>";
        box.hidden = false;
      }
    });
    root.addEventListener("mouseout", function (e) {
      var t = e.target;
      if (t.matches && t.matches("circle[data-pi]")) { uniHover(null); return; }
      if (t.matches && t.matches("[data-base]")) { var k = t.getAttribute("data-base"), ln = $("uni-" + k + "a"), ch = $("uni-" + k + "chip"); if (ln) ln.setAttribute("stroke-width", 1); if (ch) ch.setAttribute("display", "none"); return; }
      if (t.matches && t.matches(".uni-trhit")) { var tr = $("uni-tr"); if (tr) { tr.setAttribute("stroke-width", 1.5); tr.setAttribute("opacity", 0.75); } $("uni-ttip").hidden = true; }
    });
    // 점 클릭: 학교 선택(목록 강조 + 자동 스크롤) · 다시 누르면 해제
    root.addEventListener("click", function (e) {
      var t = e.target; if (!(t.matches && t.matches("circle[data-pi]"))) return;
      var p = U.pts[+t.getAttribute("data-pi")], on = S.school === p.s.id;
      if (!on) scrollSel = true;
      uHov = null;
      set(Object.assign(on ? unselectP() : selectP(p.s), { scPick: false, schoolQ: "", schoolPage: null }));
    });
    // 가로 드래그 → 그 구간 확대 · 더블클릭 → 전체 분포
    var pxOf = function (ev) { var b = $("uni-svg").getBoundingClientRect(); return Math.max(U.L0, Math.min(U.L0 + U.PW, (ev.clientX - b.left) / b.width * U.W0)); };
    root.addEventListener("mousedown", function (e) {
      if (e.button !== 0 || !e.target.closest || !e.target.closest("#uni-svg") || e.target.tagName === "circle") return;
      e.preventDefault(); uDrag = { a: pxOf(e), b: null };
    });
    document.addEventListener("mousemove", function (e) {
      if (!uDrag) return; uDrag.b = pxOf(e); var el = $("uni-drag");
      if (el) { el.setAttribute("x", Math.min(uDrag.a, uDrag.b)); el.setAttribute("width", Math.abs(uDrag.b - uDrag.a)); el.setAttribute("opacity", "1"); }
    });
    document.addEventListener("mouseup", function () {
      var dg = uDrag; uDrag = null; var el = $("uni-drag"); if (el) el.setAttribute("opacity", "0");
      if (!dg || dg.b == null || Math.abs(dg.b - dg.a) < 8) return;
      var dOf = function (px) { return U.xLo + (px - U.L0) / U.PW * (U.xHi - U.xLo); };
      set({ uView: "zoom", zr: [Math.max(0, dOf(Math.min(dg.a, dg.b))), dOf(Math.max(dg.a, dg.b))], zrKey: U.zKey, activeQ: null });
    });
    root.addEventListener("dblclick", function (e) { if (e.target.closest && e.target.closest("#uni-svg")) set({ uView: "lin", zr: null, activeQ: null }); });
  }

  // ---- 상세 창 (끌어서 이동 · 크기 조절 · 최소화 · Esc 닫기)
  var attHov = null;
  function pGeom() {
    var vw = window.innerWidth, vh = window.innerHeight, pw = S.pw || Math.min(820, vw - 32), ph = S.ph || null;
    var px = S.px != null ? S.px : vw - pw - 16, py = S.py != null ? S.py : Math.max(16, vh - Math.min(560, vh - 32) - 16);
    return { pw: pw, ph: ph, px: px, py: py, vw: vw, vh: vh };
  }
  function placePanel() {
    var el = $("panel").firstElementChild; if (!el) return;
    var g = pGeom();
    el.style.left = g.px + "px"; el.style.top = g.py + "px"; el.style.width = g.pw + "px";
    el.style.height = S.pmin || !g.ph ? "" : g.ph + "px"; el.style.maxHeight = "calc(100vh - " + Math.max(8, g.py + 8) + "px)";
  }
  function vAttBody(m) {
    var A = m.att;
    var tabs = function (list, cur, fn, title) { return '<div role="group" class="seg">' + list.map(function (x) { var on = x.v === cur; return '<button type="button" aria-pressed="' + on + '"' + (title ? ' title="' + title + '"' : "") + ' style="' + togStyle(on) + '" data-a="' + act(function () { attHov = null; fn(x.v); }) + '">' + x.l + "</button>"; }).join("") + "</div>"; };
    return '<div class="att"><div class="att-h"><div class="att-ht"><span class="att-title">' + A.title + "</span>" + info("attend") + "</div>" + dlBtn("attend") + "</div>" +
      '<div class="att-tabs"><div class="att-tg"><span class="att-tl">구분</span>' + tabs(A.ATT_KINDS.map(function (x) { return { v: x.k, l: x.label }; }), A.attKind, function (v) { set({ attKind: v }); }) + "</div>" +
      '<div class="att-tg"><span class="att-tl">학년</span>' + tabs(["전체", "1학년", "2학년", "3학년"].map(function (g) { return { v: g, l: g }; }), A.attG, function (v) { set({ attGrade: v }); }, "학년 선택은 이 창에만 적용됩니다") + "</div></div>" +
      '<div class="att-kpis">' + A.kpis.map(function (k) { return '<span class="att-k"><span class="att-kl">' + k.label + '</span><span class="att-kv">' + k.value + "</span></span>"; }).join("") + "</div>" +
      '<div class="att-unit"><span>' + A.cTitle + "</span><span>" + A.rTitle + "</span></div>" +
      '<div id="att-chart" class="att-chart">' + Detail.attSvg(A, attHov) + "</div>" +
      '<div class="att-leg"><span><span class="sw-bar" style="background:oklch(0.86 0.045 250)"></span>' + A.cTitle + '</span><span><span class="sw-line"></span>' + A.rTitle + "</span></div></div>";
  }
  var segBtns = function (list, cur, fn) { return '<div role="group" class="seg">' + list.map(function (x) { var on = x[0] === cur; return '<button type="button" aria-pressed="' + on + '" style="' + togStyle(on) + '" data-a="' + act(function () { fn(x[0]); }) + '">' + x[1] + "</button>"; }).join("") + "</div>"; };
  function vVioBody(m) {
    var V = m.vio;
    return '<div class="mb"><div class="att-h"><div class="att-ht"><span class="att-title">' + V.title + "</span>" + info("vio") + "</div>" + dlBtn("vio") + "</div>" +
      '<div class="mb-tabs">' + segBtns(V.tabs, V.per, function (v) { set({ vioPer: v }); }) + "</div>" +
      '<div class="vio-grid">' + V.rows.map(function (r) {
        return '<div class="vio-c' + (r.top ? " sum" : "") + '"><span class="vio-l">' + r.label + '</span><span class="vio-v"><span class="vio-n">' + r.num + '</span><span class="vio-u">' + r.unit + "</span></span>" +
          '<span class="vio-k">재적 대비<b>' + r.rate + '</b></span><span class="vio-k">전년 대비<b style="color:' + r.dColor + '">' + r.delta + "</b></span></div>";
      }).join("") + "</div></div>";
  }
  var emoHov = null;
  function vEmoBody(m) {
    var E = m.emo;
    return '<div class="mb"><div class="att-h"><div class="att-ht"><span class="att-title">' + E.title + "</span>" + info("emo") + "</div>" + dlBtn("emo") + "</div>" +
      '<div class="mb-tabs"><span class="att-tl">상담 구분</span>' + segBtns(["전체", "개인상담", "집단상담", "학부모상담"].map(function (k) { return [k, k]; }), E.sel, function (v) { emoHov = null; set({ emoMid: v }); }) + "</div>" +
      '<div class="att-kpis" style="margin-top:0">' + E.kpis.map(function (k) { return '<span class="att-k"><span class="att-kl">' + k.label + '</span><span class="att-kv" style="font-size:17px">' + k.value + "</span></span>"; }).join("") + "</div>" +
      '<div id="emo-body" class="emo">' + Detail.emoView(E, emoHov) + "</div></div>";
  }
  function vPanel(m) {
    if (!m.modalOpen) return "";
    var g = pGeom(), mn = !!S.pmin;
    var body = m.modalKind === "att" ? vAttBody(m) : m.modalKind === "vio" ? vVioBody(m) : vEmoBody(m);
    return '<div role="dialog" aria-label="' + esc(m.modalTitle) + '" class="panel" style="left:' + g.px + "px; top:" + g.py + "px; width:" + g.pw + "px; " + (mn || !g.ph ? "" : "height:" + g.ph + "px; ") + "max-height:calc(100vh - " + Math.max(8, g.py + 8) + 'px)">' +
      '<div class="panel-h" data-drag="1"><span class="panel-t">' + esc(m.modalTitle) + '</span><span class="panel-s">' + esc(m.modalSub) + "</span>" +
      '<button type="button" class="panel-btn" title="' + (mn ? "복원" : "최소화") + '" aria-label="' + (mn ? "복원" : "최소화") + '" data-a="' + act(function () { set(mn ? { pmin: false, ph: null } : { pmin: true }); }) + '">' + (mn ? "▢" : "–") + "</button>" +
      '<button type="button" class="panel-btn" title="닫기" aria-label="닫기" data-a="' + act(function () { set({ modal: null, pmin: false }); }) + '">✕</button></div>' +
      (mn ? "" : '<div class="panel-b">' + body + '</div><div class="panel-rs" data-resize="1" title="크기 조절"></div>') + "</div>";
  }
  function renderAtt() {
    var el = $("att-chart"); if (!el || !M || !M.att) return;
    var w = el.clientWidth; if (w > 0 && Math.abs(w - SZ.attW) > 2) SZ.attW = w;
    el.innerHTML = Detail.attSvg(M.att, attHov);
  }
  function panelEvents() {
    var root = $("panel");
    var emoSet = function (i) { if (i === emoHov || !M || !M.emo) return; emoHov = i; var b = $("emo-body"); if (b) b.innerHTML = Detail.emoView(M.emo, emoHov); };
    root.addEventListener("mouseover", function (e) { var ei = e.target.closest && e.target.closest("[data-ei]"); if (ei) emoSet(+ei.getAttribute("data-ei")); });
    root.addEventListener("mouseout", function (e) { var b = $("emo-body"); if (emoHov != null && b && e.target.closest && e.target.closest("[data-ei]") && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest("[data-ei]"))) emoSet(null); });
    root.addEventListener("mouseover", function (e) { var t = e.target; if (t.matches && t.matches("rect[data-m]")) { var i = +t.getAttribute("data-m"); if (i !== attHov) { attHov = i; renderAtt(); } } });
    root.addEventListener("click", function (e) { var t = e.target; if (t.matches && t.matches("rect[data-m]")) { attHov = +t.getAttribute("data-m"); renderAtt(); } });
    root.addEventListener("mouseout", function (e) { var ch = $("att-chart"); if (attHov != null && ch && ch.contains(e.target) && !(e.relatedTarget && ch.contains(e.relatedTarget))) { attHov = null; renderAtt(); } });
    root.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      var dr = e.target.closest("[data-drag]"), rs = e.target.closest("[data-resize]");
      if (!(dr || rs) || e.target.closest("button")) return;
      e.preventDefault();
      var pe = root.firstElementChild, rc = pe.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, vw = window.innerWidth, vh = window.innerHeight;
      var mv = function (ev) {
        if (dr) { S.px = Math.max(120 - rc.width, Math.min(vw - 120, rc.left + ev.clientX - sx)); S.py = Math.max(0, Math.min(vh - 40, rc.top + ev.clientY - sy)); S.pw = S.pw || rc.width; }
        else { S.px = rc.left; S.py = rc.top; S.pw = Math.max(420, Math.min(vw - rc.left - 4, rc.width + ev.clientX - sx)); S.ph = Math.max(240, Math.min(vh - rc.top - 4, rc.height + ev.clientY - sy)); }
        placePanel(); if (rs) renderAtt();
      };
      var up = function () { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); };
      window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
    });
  }

  /* ===========================================================================
   * 엑셀 다운로드 (.xls · Excel 2003 XML 형식 · 외부 라이브러리 없음)
   * ======================================================================== */
  function downloadXls(name, header, rows) {
    var x = function (v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
    var all = [header].concat(rows), wd = header.map(function (_, c) { var mm = 4; all.forEach(function (r) { var t = String(r[c] == null ? "" : r[c]), w = 0; for (var i = 0; i < t.length; i++) w += t.charCodeAt(i) > 255 ? 2 : 1; if (w > mm) mm = w; }); return Math.min(60, mm + 2) * 6.2; });
    var bd = '<Borders><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#9AA4AE"/><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#9AA4AE"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#9AA4AE"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#9AA4AE"/></Borders>';
    var xml = '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles>' +
      '<Style ss:ID="h"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/>' + bd + '<Font ss:FontName="맑은 고딕" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#063A74" ss:Pattern="Solid"/></Style>' +
      '<Style ss:ID="t"><Alignment ss:Vertical="Center"/>' + bd + '<Font ss:FontName="맑은 고딕"/></Style>' +
      '<Style ss:ID="n"><Alignment ss:Horizontal="Right" ss:Vertical="Center"/>' + bd + '<Font ss:FontName="맑은 고딕"/></Style>' +
      '</Styles><Worksheet ss:Name="' + x(String(name).slice(0, 30).replace(/[\\/?*\[\]:]/g, " ")) + '"><Table>' +
      wd.map(function (w) { return '<Column ss:Width="' + w.toFixed(0) + '"/>'; }).join("") +
      '<Row ss:Height="22">' + header.map(function (v) { return '<Cell ss:StyleID="h"><Data ss:Type="String">' + x(v) + "</Data></Cell>"; }).join("") + "</Row>" +
      rows.map(function (r) { return "<Row>" + r.map(function (v) { var num = typeof v === "number" ? isFinite(v) : (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())); return num ? '<Cell ss:StyleID="n"><Data ss:Type="Number">' + Number(v) + "</Data></Cell>" : '<Cell ss:StyleID="t"><Data ss:Type="String">' + x(v) + "</Data></Cell>"; }).join("") + "</Row>"; }).join("") +
      '</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions></Worksheet></Workbook>';
    var blob = new Blob([xml], { type: "application/vnd.ms-excel" }), url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name + ".xls"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ===========================================================================
   * ⓘ 안내 상자 (마우스를 올리면 보이고, 누르면 고정 · 바깥을 누르면 닫힘)
   *   내용: 제목 / 계산식 / 계산 기준 / 보는 법 / 주의  ← M.infos[키]
   * ======================================================================== */
  var tipBtn = null, tipPinned = false, tipT = 0;
  function tipBox() { var el = $("infotip"); if (!el) { el = document.createElement("div"); el.id = "infotip"; el.className = "infotip"; el.hidden = true; document.body.appendChild(el); } return el; }
  function tipPlace() {
    var el = tipBox(); if (!tipBtn || el.hidden || !document.body.contains(tipBtn)) return;
    var r = tipBtn.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight, W = Math.min(320, vw - 16);
    var left = r.left + r.width / 2 - 24; if (left + W > vw - 8) left = vw - 8 - W; if (left < 8) left = 8;
    var H = el.offsetHeight || 120, top = r.bottom + 8; if (top + H > vh - 8 && r.top - 8 - H > 8) top = r.top - 8 - H;
    el.style.left = Math.round(left) + "px"; el.style.top = Math.round(top) + "px"; el.style.width = W + "px";
  }
  function tipShow(btn) {
    clearTimeout(tipT);
    var inf = M && M.infos ? M.infos[btn.getAttribute("data-info")] : null; if (!inf) return;
    var arr = function (v) { return v == null || v === "" ? [] : Array.isArray(v) ? v.filter(Boolean) : [v]; };
    var f = arr(inf.formula).concat(arr(inf.formula2));
    var secs = [["계산 기준", arr(inf.calc), ""], ["보는 법", arr(inf.how).concat(arr(inf.meaning), arr(inf.desc)), ""], ["주의", arr(inf.note), " warn"]].filter(function (s) { return s[1].length; });
    var el = tipBox();
    el.innerHTML = '<div class="it-t">' + esc(inf.title || "") + "</div>" + (f.length ? '<div class="it-f">' + f.map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</div>" : "") +
      '<div class="it-ss">' + secs.map(function (s) { return '<div class="it-s"><span class="it-h' + s[2] + '">' + s[0] + "</span>" + s[1].map(function (x) { return '<div class="it-i"><span>·</span><span>' + esc(x) + "</span></div>"; }).join("") + "</div>"; }).join("") + "</div>";
    tipBtn = btn; el.hidden = false; tipPlace(); requestAnimationFrame(tipPlace);
  }
  function tipHide() { tipPinned = false; tipBtn = null; tipBox().hidden = true; }
  function tipEvents() {
    document.addEventListener("mouseover", function (e) {
      var b = e.target.closest && e.target.closest("[data-info]"), inBox = e.target.closest && e.target.closest("#infotip");
      if (b) { if (b !== tipBtn) { tipPinned = false; tipShow(b); } else clearTimeout(tipT); return; }
      if (inBox) { clearTimeout(tipT); return; }
    });
    document.addEventListener("mouseout", function (e) {
      var b = e.target.closest && e.target.closest("[data-info], #infotip"); if (!b || tipPinned) return;
      var to = e.relatedTarget; if (to && to.closest && to.closest("[data-info], #infotip")) return;
      clearTimeout(tipT); tipT = setTimeout(function () { if (!tipPinned) tipHide(); }, 120);
    });
    document.addEventListener("mousedown", function (e) { if (!tipBtn) return; if (e.target.closest && e.target.closest("[data-info], #infotip")) return; tipHide(); }, true);
    window.addEventListener("scroll", tipPlace, true); window.addEventListener("resize", tipPlace);
  }

  function scrollToSel() {
    var box = $("sch-list"); if (!box) return;
    var row = box.querySelector('[data-sel="1"]'); if (!row) return;
    var top = row.offsetTop - box.offsetTop - (box.clientHeight - row.offsetHeight) / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  // 그리기 요청: API 응답을 받은 뒤 그림 · 늦게 도착한 이전 요청은 버림 · 0.15초 넘게 걸리면 흐리게(불러오는 중)
  function render() {
    var seq = ++renderSeq, t = setTimeout(function () { $("app").style.opacity = "0.55"; }, 150);
    load(S).then(function (R) { clearTimeout(t); if (seq !== renderSeq) return; $("app").style.opacity = ""; LR = R; draw(R); })
      .catch(function (e) { clearTimeout(t); $("app").style.opacity = ""; console.error(e); });
  }
  function draw(R) {
    ACT = {}; actN = 0;
    M = compute(R);
    $("tabs").innerHTML = vTabs(M);
    $("filters").innerHTML = vFilters(M);
    $("chips").innerHTML = vChips(M);
    $("scope-info").innerHTML = info("scope");
    $("nosch").hidden = !M.noSch; $("nosch").textContent = M.noSch ? M.noSchText : "";
    $("kpis").innerHTML = vKpis(M);
    $("ov").hidden = !M.isOverview; $("dt").hidden = M.isOverview;
    var carto = $("carto"), home = M.isOverview ? $("ov") : $("dt");
    if (carto.parentNode !== home) home.insertBefore(carto, home.firstChild);
    var narrow = window.innerWidth < 1000;
    carto.className = "card c-carto" + (M.isOverview ? "" : " dt-carto" + (M.fewSch || narrow ? " few" : "") + (narrow && !M.fewSch ? " tall" : ""));
    $("dt").className = "dt" + (narrow ? " narrow" : "");
    carto.innerHTML = '<div class="carto-in">' + vCarto(M) + "</div>";
    if (M.isOverview) {
      $("donut").innerHTML = vDonut(M);
      $("trend-head").innerHTML = vTrendHead(M);
      $("trend-chart").innerHTML = vTrendChart(M);
      $("trend-leg").innerHTML = vTrendLeg(M);
    } else {
      $("profile").innerHTML = vProfile(M);
      $("uni").innerHTML = vUni(M);
      uHov = null; if (U && U.selPt != null) uniTip(U.selPt);
    }
    $("panel").innerHTML = M.isOverview ? "" : vPanel(M);
    if (!M.isOverview && M.att) renderAtt();
    if (scrollSel) { scrollSel = false; requestAnimationFrame(scrollToSel); }
    if (tipBtn && !document.body.contains(tipBtn)) tipHide();
  }

  // 학교명 검색: 입력 칸은 그대로 두고 목록·개수·쪽만 다시 그림 (한글 입력 중 끊김 방지)
  function renderSchoolList() {
    if (!LR) return;
    M = compute(LR);
    if (!M.sch || !$("sch-body")) { render(); return; }
    $("sch-count").textContent = M.sch.count;
    $("sch-body").innerHTML = '<div id="sch-list" class="sch-list">' + vSchRows(M.sch) + "</div>" + vPager(M.sch);
  }

  // ---- 이벤트 (위임)
  document.addEventListener("click", function (e) {
    var ib = e.target.closest("[data-info]");
    if (ib) { e.stopPropagation(); if (tipPinned && tipBtn === ib) tipHide(); else { tipShow(ib); tipPinned = true; } return; }
    var db = e.target.closest("[data-dl]");
    if (db) { var d = M && M.dl ? M.dl[db.getAttribute("data-dl")] : null; if (d) downloadXls(d.name, d.header, d.rows); return; }
    var el = e.target.closest("[data-a]"); if (!el || el.disabled) return;
    var fn = ACT[el.getAttribute("data-a")]; if (fn) fn(e);
  });
  document.addEventListener("change", function (e) {
    var el = e.target.closest("[data-c]"); if (!el) return;
    var fn = ACT[el.getAttribute("data-c")]; if (fn) fn(el.value);
  });
  var composing = false;
  document.addEventListener("compositionstart", function (e) { if (e.target.id === "schoolQ") composing = true; });
  document.addEventListener("compositionend", function (e) { if (e.target.id === "schoolQ") { composing = false; S.schoolQ = e.target.value; S.schoolPage = 0; renderSchoolList(); } });
  document.addEventListener("input", function (e) {
    if (e.target.id !== "schoolQ" || composing) return;
    S.schoolQ = e.target.value; S.schoolPage = 0; renderSchoolList();
  });
  $("reset").addEventListener("click", function () {
    set({ preSel: null, scPick: false, year: DEF_YEAR, office: "전체", sigun: "전체", school: "전체", stype: "전체", grade: "전체", schoolQ: "", schoolPage: null, selReason: null });
  });

  // ---- 크기 변화 (시·군 막대 폭 · 추이 그래프 크기)
  function watchSize() {
    if (typeof ResizeObserver === "undefined") return;
    new ResizeObserver(function (ents) {
      var w = Math.round(ents[0].contentRect.width);
      if (w > 0 && Math.abs(w - SZ.cartoW) > 2) { SZ.cartoW = w; if (M && M.bars) render(); }
    }).observe($("carto"));
    new ResizeObserver(function (ents) {
      var w = Math.round(ents[0].contentRect.width), h = Math.round(ents[0].contentRect.height), ch = false;
      if (w > 0 && Math.abs(w - SZ.trendW) > 2) { SZ.trendW = w; ch = true; }
      if (h > 0 && Math.abs(h - SZ.trendH) > 2) { SZ.trendH = h; ch = true; }
      if (ch && M && M.isOverview) $("trend-chart").innerHTML = vTrendChart(M);
    }).observe($("trend-chart"));
  }

  // 시작: 001 학년도 목록 → 최근 5개 학년도 표시 · 기본 학년도 = 자료가 있는 최신 학년도 (첫 화면 · 학년도 칩 해제 · 필터 초기화 공통)
  call("001", {}).then(function (ys) {
    DATA_YEARS = ys.map(function (y) { return parseInt(y.grdrYr, 10); }).filter(function (y) { return !isNaN(y); }).sort(function (a, b) { return a - b; });
    var ly = DATA_YEARS[DATA_YEARS.length - 1];
    if (ly) { DEF_YEAR = ly; S.year = ly; YRS = []; for (var y = ly - SHOW_YEARS + 1; y <= ly; y++) YRS.push(y); }
    return load(S);
  }).then(function (R) {
    $("loading").hidden = true; $("app").hidden = false;
    LR = R; draw(R); watchSize(); uniEvents(); panelEvents(); tipEvents();
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && S.modal) set({ modal: null, pmin: false }); });
    // 상세 탭: 화면 폭이 1000px 기준을 넘나들 때만 배치(2단 ↔ 1단) 다시 그림
    var wasNarrow = window.innerWidth < 1000;
    window.addEventListener("resize", function () { var nw = window.innerWidth < 1000; if (nw === wasNarrow) return; wasNarrow = nw; if (S.tab === "detail") render(); });
    DATA_YEARS.forEach(function (y) { call("003", { year: y }).then(function (v) { var a = kAgg(v); console.log("[API " + API.mode + "] " + y + "학년도 · 학업중단 " + a.drop + "명 / " + a.enroll + "명 = " + f2(a.rate) + "%"); }); });
  }).catch(function (e) {
    $("loading").textContent = "데이터를 불러오지 못했습니다 · data 폴더의 CSV를 확인해 주세요 (" + e.message + ")";
    console.error(e);
  });
})();
