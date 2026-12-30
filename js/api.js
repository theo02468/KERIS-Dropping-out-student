/* =============================================================================
 * api.js — 과제 04 API 호출(API.call) · 로컬 결과 CSV 조회 및 파싱
 *   로컬 : python run.py --serve-only → /data/<테이블ID>.csv (data/output 의 결과 CSV)
 *   운영 : 같은 컬럼을 돌려주는 API로 교체 (JSON 배열이면 parseCsv 대신 그대로 사용)
 * 결과 테이블 (ERD)
 *   T1 T_SABAE16301V01          학업중단학교정보   (학년연도 × 학교)
 *   T2 T_SABAE16307V01          학업중단현황       (학년연도 × 학교 × 학년)
 *   T3 T_SABAM16300V01          학교폭력현황       (학년연도 × 학교 × 학기)
 *   T4 T_SABAM16308V01          전문상담현황       (학년연도 × 학교 × 중분류 × 소분류)
 *   T5 T_SABAM16350V01          출결현황          (학년연도 × 학교암호화 × 학년 × 기준연월) · 재적및출결현황 실데이터 · 학교코드암호화 저장
 * ========================================================================== */
var API = {
  base: "data/",
  tables: ["T_SABAE16301V01", "T_SABAE16307V01", "T_SABAM16300V01", "T_SABAM16308V01", "T_SABAM16350V01"],

  // CSV 텍스트 → [{컬럼: 값}] (따옴표·줄바꿈 처리 · 값은 모두 문자열)
  parseCsv: function (t) {
    t = t.replace(/^\uFEFF/, ""); var rows = [], row = [], f = "", q = false;
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === ",") { row.push(f); f = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; row.push(f); f = ""; if (row.length > 1 || row[0] !== "") rows.push(row); row = []; }
      else f += ch;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    var hd = (rows.shift() || []).map(function (k) { return k.trim(); });
    return rows.map(function (r) { var o = {}; hd.forEach(function (k, j) { o[k] = (r[j] || "").trim(); }); return o; });
  },

  // 과제 04 API 호출 · mode "local" = mock-api.js(결과 CSV로 같은 VO 생성) · "server" = 운영 API
  mode: "local",
  path: "/in/dim/dmm/vm/in_dim_dmmvm04_",   // 과제번호 04는 임시 · 확정되면 이 값만 변경
  call: function (no, params) {
    if (API.mode === "local") return MockApi.call(no, params);
    var q = Object.keys(params || {}).filter(function (k) { return params[k] != null && params[k] !== ""; }).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]); }).join("&");
    return fetch(API.path + no + (q ? "?" + q : ""), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("API " + no); return r.json(); });
  },

  // 결과 CSV 1개 받기 (mock-api.js 가 로컬 시연·검산용으로 사용)
  fetchCsv: function (id) {
    return fetch(API.base + id + ".csv", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error(id + ".csv"); return r.text(); })
      .then(API.parseCsv);
  }
};
