/* =============================================================================
 * mock-api.js — 로컬 시연용 가짜 API (과제 04 · in_dim_dmmvm04_001 ~ 013)
 *   흐름: 원천 데이터관리카드 → 파이썬 전처리 → 결과 테이블(T1~T5) → API → 화면
 *   운영에서는 서버 API가 결과 테이블(T1~T5)을 조회해 같은 VO를 돌려준다.
 *   로컬에서는 data/output 의 결과 CSV(T1~T5)를 읽어 calc.js 함수로 같은 VO를 만든다.
 *   출결(013 출결 상세 · 008 출결 값 · 009 indicator=attend)은 T5(재적및출결현황 실데이터) 기준
 *   VO 필드·의미는 운영 API와 같다. 비율·표시 형식은 화면이 계산한다.
 *
 *   ※ 출결(T5) 운영 API 구현 시 필수 (013 · 008 · 009 공통): 학교코드 복호화 (이 파일에는 없는 처리)
 *     - T5 T_SABAM16350V01 은 평문 학교코드(SCHL_CD) 없이 학교코드암호화(SCHL_CD_ENCPT)로만 저장된다.
 *       (원천 IN4 [나이스]재적및출결현황의 암호화 값 그대로 · 파이프라인 module_06 encrypt_t5)
 *     - 운영 API는 REF1 학교코드 암호화 매핑 테이블(T_MNAAA00162D)로 복호화한 뒤 T1과 연결해야 한다.
 *         T5.SCHL_CD_ENCPT = REF1.SCHL_CD_ENCPT → REF1.SCHL_CD
 *         (T5.GRDR_YR, REF1.SCHL_CD) = (T1.GRDR_YR, T1.SCHL_CD)
 *       → 그 다음은 다른 API와 같은 규칙: T1 값으로 대상 학교 선정(교육지원청·시군·학교유형·학교 조건),
 *         학생 수 > 0 인 학교만, 학년별 학생 수는 T2(같은 학년도·학교·학년)
 *     - 적용 대상: 013 출결 상세 · 008 atndDcnt·atndStdntCnt · 009 indicator=attend
 *     - REF1 매핑은 읽기만 한다 (평문 학교코드를 결과 테이블이나 응답 외부에 저장하지 않음)
 *     - 매핑이 안 되는 암호화 코드의 행은 대상에서 제외 (파이프라인도 매핑 실패 행은 제외 · WARN)
 *     - 로컬 화면(python run.py)은 로컬 서버(server.py)가 T5를 보낼 때 data/input 의 REF1 매핑 CSV로
 *       SCHL_CD 컬럼을 메모리에서 붙여 보낸다 (로컬 확인용 · 파일 저장 없음 · 매핑 CSV가 없으면 출결 '자료 없음')
 *       (calc.js applyReal 은 T5 행을 SCHL_CD 로 학교에 붙임)
 * ========================================================================== */
var MockApi = (function () {
  var ready = null;
  var RSN = ["dssRsnCnt", "hmecRsnCnt", "malaRsnCnt", "ovrsRsnCnt", "etcRsnCnt", "scvlRsnCnt", "shrglRsnCnt", "rmrgCnt"];
  var nz = function (v) { return v == null || isNaN(v) ? null : v; };
  // 집계 자료 없음(유효 학교 0) = null · 실제 0명·0건 = 0 · 학교 수는 0
  var nn = function (ok, v) { return ok ? v : null; };
  var gr = function (p) { return p.grade ? String(p.grade).charAt(0) + "학년" : "전체"; };
  var yr = function (v) { return parseInt(v, 10); };
  var mt = function (s, y) { return (s.meta && s.meta[y]) || null; };
  // 그 학년도 학교정보(T1 값)로 대상 학교 선정 · schlCd가 있으면 학교코드 우선 (지역·학교유형 조건 무시 · 명세와 같음)
  function pool(y, p) {
    return SCHOOLS.filter(function (s) {
      var m = mt(s, y); if (!m || !(s.rd && s.rd[y])) return false;
      if (p.schlCd) return s.id === p.schlCd;
      return (!p.office || m.office === p.office) && (!p.sigun || m.region === p.sigun) && (!p.stype || m.type === p.stype);
    });
  }
  function rsnFields(kc, ok) { var o = {}; RSN.forEach(function (k, i) { o[k] = ok ? kc[i] : null; }); return o; }
  function kpi(list, y, g) { var a = agg(list, y, g); return { schlCnt: list.length, calcSchlCnt: a.nOk, stdntCnt: isNaN(a.drop) ? null : a.enroll, itrpCnt: nz(a.drop) }; }

  var H = {
    // 001 학년도 목록
    "001": function () { return REAL.years.slice().sort().map(function (y) { return { grdrYr: String(y), schlCnt: pool(y, {}).length }; }); },
    // 002 학교 목록 (그 학년도 T1)
    "002": function (p) { var y = yr(p.year); return pool(y, {}).map(function (s) { var m = mt(s, y); return { schlCd: s.id, schlNm: m.name, sigunNm: m.region || null, edofNm: m.office || null, schlTypeNm: m.type, stdntCnt: nz(s.rd[y].stdnt) }; }); },
    // 003 학업중단 요약 (KPI)
    "003": function (p) { var y = yr(p.year); return kpi(pool(y, p), y, gr(p)); },
    // 004 시·군별 (학업중단 + 사유 인원)
    "004": function (p) { var y = yr(p.year), g = gr(p); return REGIONS.map(function (r) { var L = pool(y, { sigun: r.name, stype: p.stype }); return Object.assign({ sigunNm: r.name }, kpi(L, y, g), (function (k) { return rsnFields(k.kc, k.okSch > 0); })(kindStats(L, y, g))); }); },
    // 005 학교별
    "005": function (p) { var y = yr(p.year), g = gr(p); return pool(y, p).map(function (s) { var m = mt(s, y); return Object.assign({ schlCd: s.id, schlNm: m.name, schlTypeNm: m.type }, kpi([s], y, g)); }); },
    // 006 사유 구성
    "006": function (p) { var y = yr(p.year), k = kindStats(pool(y, p), y, gr(p));
      return Object.assign(rsnFields(k.kc, k.okSch > 0), { rsnSchlCnt: k.okSch, naSchlCnt: k.naSch, naItrpSchlCnt: k.naDropSch, naItrpCnt: nn(k.naDropSch > 0, k.naDrop), gapSchlCnt: k.gapSch, gapItrpCnt: nn(k.gapSch > 0, k.gapDrop), gapRsnCnt: nn(k.gapSch > 0, k.gapRs) }); },
    // 007 연도별 추이 (reason = 사유·묶음 이름, 없으면 전체 학업중단)
    "007": function (p) {
      var g = gr(p), ri = reasonIdxs(p.reason || "");
      return REAL.years.filter(function (y) { return y >= yr(p.fromYear) && y <= yr(p.toYear); }).sort().map(function (y) {
        var L = pool(y, p), o = Object.assign({ grdrYr: String(y) }, kpi(L, y, g));
        if (ri.length) { var k = kindStats(L, y, g); o.rsnSchlCnt = k.okSch; o.rsnCnt = nn(k.okSch > 0, sum(ri.map(function (j) { return k.kc[j]; }))); o.gapSchlCnt = k.gapSch; o.gapRsnCnt = nn(k.gapSch > 0, sum(ri.map(function (j) { return k.gapKc[j]; }))); o.gapItrpCnt = nn(k.gapSch > 0, k.gapDrop); }
        return o;
      });
    },
    // 008 주요 요인 (분자 · 분모 학생 수) · 출결은 T5 (운영: REF1 복호화 후 T1 연결 · 파일 머리말 ※ 참고)
    "008": function (p) { var y = yr(p.year), a = agg(pool(y, p), y, "전체");
      var v = function (k) { return a.den[k] > 0; };
      return { vltnCnt: nn(v("violence"), a.cnt.violence), vltnStdntCnt: nn(v("violence"), a.den.violence), dscsnCnt: nn(v("emotion"), a.cnt.emotion), dscsnStdntCnt: nn(v("emotion"), a.den.emotion), atndDcnt: nn(v("attend"), a.cnt.attend), atndStdntCnt: nn(v("attend"), a.den.attend) }; },
    // 009 산점도 점 (학교별 X 분자 · Y 분자 · 학생 수)
    "009": function (p) {
      var y = yr(p.year), ind = p.indicator || "violence";
      return pool(y, p).map(function (s) {
        var m = mt(s, y), d = s.rd[y], x;
        // sclsfCd = 원천 소분류코드 (2021 '01' / 2022~ '7801') → 내부 키(중분류 + 소분류)로 바꿔 계산
        if (ind === "emotion") x = cnslSum(s, y, p.mclsfCd || null, p.sclsfCd ? cnslCode(p.mclsfCd, p.sclsfCd) : null); else x = indNum(s, ind, y);
        return { schlCd: s.id, schlNm: m.name, schlTypeNm: m.type, edofNm: m.office || null, stdntCnt: nz(d.stdnt), itrpCnt: nz(schoolDrop(s, y)), xCnt: nz(x) };
      });
    },
    // 010 학교폭력 상세 (학기별 + 연간 '0')
    "010": function (p) {
      var y = yr(p.year), o = { 1: [0, 0, 0, 0], 2: [0, 0, 0, 0], 0: [0, 0, 0, 0] };
      pool(y, p).forEach(function (s) {
        var d = s.rd[y]; if (!(d.stdnt > 0)) return; var any = false, bad = false;
        [1, 2].forEach(function (mm) { var v = violSem(d, mm); if (!v) return; if (isNaN(v[0]) || isNaN(v[1])) { bad = true; return; } any = true; o[mm][0]++; o[mm][1] += d.stdnt; o[mm][2] += v[0]; o[mm][3] += v[1]; });
        if (any && !bad) { o[0][0]++; o[0][1] += d.stdnt; [1, 2].forEach(function (mm) { var v = violSem(d, mm); if (v) { o[0][2] += v[0]; o[0][3] += v[1]; } }); }
      });
      return ["0", "1", "2"].map(function (k) { var r = o[k]; return { smstSeCd: k, schlCnt: r[0], stdntCnt: r[0] ? r[1] : null, wdstCnt: r[0] ? r[2] : null, vctmCnt: r[0] ? r[3] : null }; });
    },
    // 011 상담 상세 (중분류 × 소분류 건수) · mclsfCd 지정 시 그 중분류만 · 유효 학교 = 012와 같은 기준 (학생 수 > 0 · 선택 중분류 자료 있음 · 결측 없음)
    "011": function (p) {
      var y = yr(p.year), m0 = p.mclsfCd || null, acc = {};
      pool(y, p).forEach(function (s) {
        var d = s.rd[y]; if (!(d.stdnt > 0)) return; var v = cnslSum(s, y, m0, null); if (v == null || isNaN(v)) return;
        Object.keys(d.cnsl).forEach(function (k) { if (!m0 || mOfSc(k) === m0) acc[k] = (acc[k] || 0) + d.cnsl[k]; });
      });
      var nm = {}; REAL.c1.forEach(function (c) { nm[c.scd] = c; });
      return Object.keys(acc).map(function (k) { var c = nm[k] || {}, m = mOfSc(k), nos = /~$/.test(k);
        // 소분류코드는 운영 API처럼 원천 코드 그대로 (2021학년도 이전 '01' 2자리 · 2022~ '7801' 4자리)
        return { mclsfCd: m, mclsfNm: c.mnm || null, sclsfCd: nos ? "~" : ((REAL.cnslRaw || {})[y + "|" + k] || k), sclsfNm: nos ? "분류 없음" : (c.snm || null), dscsnCnt: acc[k] }; });
    },
    // 012 상담 분모 (탭별 유효 학교 수 · 학생 수 · 건수) · 전체("")·개인·집단·학부모 4행 · 기타(60)는 전체에 포함
    "012": function (p) {
      var y = yr(p.year), L = pool(y, p);
      return [""].concat(CM_ORDER).map(function (m) {
        var n = 0, st = 0, c = 0;
        L.forEach(function (s) { var d = s.rd[y]; if (!(d.stdnt > 0)) return; var v = cnslSum(s, y, m || null, null); if (v == null || isNaN(v)) return; n++; st += d.stdnt; c += v; });
        return { mclsfCd: m, schlCnt: n, stdntCnt: n ? st : null, dscsnCnt: n ? c : null };
      });
    },
    // 013 출결 상세 (T5 · 한 행 = 학년 × 기준연월) · 조건 = 008과 같음 (year · office · sigun · stype · schlCd · grade 없음)
    //   stdntCnt = 그 학년 학생 수 (T2 · 출결 자료가 있는 학교만 합산 · 같은 학년이면 월마다 같은 값)
    //   schlCnt  = 그 학년·월에 출결 자료가 있는 학교 수
    //   자료가 없는 학년·월은 행을 만들지 않음 (0으로 채우지 않음) · 결측 = null · 실제 0 = 0
    //   운영: T5 학교코드암호화 → 매핑표 T_MNAAA00162D 로 학교코드 연결 → T1과 연결 후 집계 (파일 머리말 ※ 참고)
    "013": function (p) {
      var y = yr(p.year), st = { 1: 0, 2: 0, 3: 0 }, acc = {}, F = ["abwlvDcnt", "wopmLtnsDcnt", "wopmLrlyDcnt", "rsltWopmDcnt"];
      pool(y, p).forEach(function (s) {
        var d = s.rd[y]; if (!(d.stdnt > 0) || !d.att) return;
        ["1", "2", "3"].forEach(function (g) {
          st[g] += d.g[g] ? d.g[g][0] || 0 : 0;
          (d.att[g] || []).forEach(function (r, mm) {
            if (!r) return;
            var a = acc[g + "|" + mm] = acc[g + "|" + mm] || { g: g, mm: mm, n: 0, v: [null, null, null, null] }; a.n++;
            r.forEach(function (x, j) { if (!isNaN(x)) a.v[j] = (a.v[j] || 0) + x; });
          });
        });
      });
      return Object.keys(acc).map(function (k) { return acc[k]; }).sort(function (a, b) { return a.g - b.g || a.mm - b.mm; }).map(function (a) {
        var o = { grdrCd: a.g, crtrYm: String(y + (a.mm >= 10 ? 1 : 0)) + ("0" + ((a.mm + 2) % 12 + 1)).slice(-2), schlCnt: a.n, stdntCnt: st[a.g] };
        F.forEach(function (f, j) { o[f] = a.v[j]; });
        return o;
      });
    }
  };

  return {
    call: function (no, p) {
      // T5(출결)는 없어도 화면이 뜨도록 빈 목록으로 대체 (출결만 '자료 없음')
      if (!ready) ready = Promise.all(API.tables.map(function (t, i) { var q = API.fetchCsv(t); return i < 4 ? q : q.catch(function () { return []; }); })).then(function (T) { applyReal(T[0], T[1], T[2], T[3], null, T[4]); });
      return ready.then(function () { var h = H[no]; if (!h) throw new Error("API " + no + " 없음"); return h(p || {}); });
    }
  };
})();
