/* =============================================================================
 * charts.js — 화면 그리기 도우미 (계산 없음 · calc.js 값을 받아 SVG·스타일 문자열만 만듦)
 *   togStyle · band · arcPath : 그리기 도우미
 *   Charts.trend              : 연도별 학업중단 추이 (막대 = 학생 수 · 선 = 비율) SVG
 * ========================================================================== */
function togStyle(on) { return "appearance:none; border:0; border-radius:2px; padding:5px 13px; font-size:12.5px; font-weight:700; white-space:nowrap; cursor:pointer; font-family:inherit; transition:background .15s, color .15s; background:" + (on ? "#063a74" : "transparent") + "; color:" + (on ? "#fff" : "oklch(0.42 0.04 255)") + "; box-shadow:" + (on ? "0 1px 2px oklch(0.3 0.04 255 / 0.25)" : "none"); }
function band(v, avg) { var r = avg > 0 ? v / avg : 1; for (var i = 0; i < BANDS.length; i++) if (r <= BANDS[i].max && (i !== 1 || r <= 1) && (i === 1 || r < BANDS[i].max)) return BANDS[i]; return BANDS[3]; }
function arcPath(cx, cy, r0, r1, a0, a1) {
  var p = function (r, a) { return (cx + r * Math.cos(a)).toFixed(2) + "," + (cy + r * Math.sin(a)).toFixed(2); };
  var large = a1 - a0 > Math.PI ? 1 : 0;
  return "M" + p(r1, a0) + "A" + r1 + "," + r1 + " 0 " + large + " 1 " + p(r1, a1) + "L" + p(r0, a1) + "A" + r0 + "," + r0 + " 0 " + large + " 0 " + p(r0, a0) + "Z";
}

var Charts = (function () {
  var esc = function (s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  // SVG 글자
  var T = function (x, y, t, o) {
    o = o || {};
    return '<text x="' + x + '" y="' + y + '" text-anchor="' + (o.anchor || "middle") + '" font-size="' + (o.size || 11) + '" font-weight="' + (o.weight || 400) + '" fill="' + (o.fill || "oklch(0.62 0.015 255)") + '"' +
      (o.halo ? ' stroke="#fff" stroke-width="' + (o.sw || 3) + '" stroke-linejoin="round" paint-order="stroke fill"' : "") + ">" + esc(t) + "</text>";
  };
  var okV = function (v) { return v != null && !isNaN(v); };

  /* 연도별 추이
   *  o = { years, year, cnt[], rate[], prov[] (없으면 []), miss[], W, H, act(학년도) → data-a 값 } */
  function trend(o) {
    var YEARS = o.years, year = o.year, cntSeries = o.cnt, rateSeries = o.rate, provSeries = o.prov, tMiss = o.miss;
    var fv = rateSeries.filter(okV), rsL = rateSeries.map(function (v, i) { if (okV(v)) return v; for (var j = i + 1; j < rateSeries.length; j++) if (okV(rateSeries[j])) return rateSeries[j]; return fv.length ? fv[fv.length - 1] : 0; });
    var nice = function (raw) { var p = Math.pow(10, Math.floor(Math.log10(raw || 1))); return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(function (m) { return m * p; }).filter(function (v) { return v >= raw; })[0]; };
    var cMax = Math.max.apply(null, cntSeries.filter(okV).concat([1]));
    var cStep = (function () { var raw = cMax * 1.18 / 4, p = Math.pow(10, Math.floor(Math.log10(raw || 1))); return [1, 1.2, 1.5, 2, 2.5, 3, 4, 4.5, 5, 6, 8, 10].map(function (m) { return m * p; }).filter(function (v) { return v >= raw; })[0]; })(), cHi = cStep * 4;
    var rAll = rateSeries.concat(provSeries).filter(okV); if (!rAll.length) rAll = [0, 1]; var rMx = Math.max.apply(null, rAll), rMn = Math.min.apply(null, rAll);
    var rStep = nice(Math.max(rMx - rMn, rMx * 0.1, 0.04) / 2), rHi = Math.ceil((rMx + rStep * 0.35) / rStep) * rStep, rLo = rHi - rStep * 4; if (rLo < 0) { rStep = nice(rHi / 4); rHi = rStep * 4; rLo = 0; }
    var TH = Math.max(220, Math.min(560, Math.round(o.H || 266))), TPY0 = 30, TPY1 = TH - 24;
    var tyC = function (v) { return TPY1 - (v / cHi) * (TPY1 - TPY0); };
    var tyR = function (v) { return TPY1 - ((v - rLo) / (rHi - rLo)) * (TPY1 - TPY0); };
    var TW = Math.max(320, Math.round(o.W || 1200));
    var slotW = (TW - 44 - 38) / Math.max(1, YEARS.length), bandW = slotW * 0.8;
    var tx = function (i) { return 44 + slotW * (i + 0.5); };
    var lblW = Math.max.apply(null, cntSeries.filter(okV).map(function (v) { return (fmtN(v, "명")).length * 6.7 + 8; }).concat([0]));
    var barW = Math.min(slotW * 0.82, Math.max(Math.min(46, slotW * 0.42), lblW));
    var pathR = function (s) { return s.map(function (v, i) { return okV(v) ? tx(i) + "," + tyR(v).toFixed(1) : null; }).filter(Boolean).join(" "); };
    var cTicks = [0, 1, 2, 3, 4].map(function (k) { return k * cStep; });
    var rTicks = [0, 1, 2, 3, 4].map(function (k) { return rLo + k * rStep; });
    var rDec = 0; while (rDec < 3 && Math.abs(Math.round(rStep * Math.pow(10, rDec)) - rStep * Math.pow(10, rDec)) > 1e-6) rDec++;
    while (rDec < 3 && rTicks.map(function (v) { return v.toFixed(rDec); }).some(function (s, i, a) { return a.indexOf(s) !== i; })) rDec++;
    if (rStep % 1 && rDec === 0) rDec = 1;
    var lineY = function (x) {
      for (var k = 0; k < YEARS.length - 1; k++) { var x0 = tx(k), x1 = tx(k + 1); if (x >= x0 && x <= x1) { var y0 = tyR(rsL[k]), y1 = tyR(rsL[k + 1]); return y0 + (y1 - y0) * (x - x0) / (x1 - x0); } }
      return tyR(rsL[x < tx(0) ? 0 : YEARS.length - 1]);
    };
    var cntIn = function (v) { return TPY1 - tyC(v) >= 22 && barW >= (fmtN(v, "명")).length * 6.7 + 2; };
    var out = [];
    // 학년도 선택 띠 (누르면 그 학년도로)
    YEARS.forEach(function (y, i) {
      out.push('<rect x="' + (tx(i) - bandW / 2).toFixed(1) + '" y="14" width="' + bandW.toFixed(1) + '" height="' + (TH - 16) + '" fill="' + (y === year ? "oklch(0.955 0.02 250)" : "transparent") + '" data-a="' + o.act(y) + '" style="cursor:pointer"><title>' + y + '학년도 선택</title></rect>');
    });
    out.push('<line x1="44" x2="' + (TW - 38) + '" y1="' + TPY1 + '" y2="' + TPY1 + '" stroke="oklch(0.7 0.01 255)" stroke-width="1" pointer-events="none"></line>');
    out.push('<g pointer-events="none">');
    cntSeries.forEach(function (v, i) { if (tMiss[i]) return; var y0 = tyC(v); out.push('<rect x="' + (tx(i) - barW / 2).toFixed(1) + '" y="' + y0.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(0, TPY1 - y0).toFixed(1) + '" fill="' + (YEARS[i] === year ? "#063a74" : "oklch(0.6 0.09 250)") + '" rx="1"></rect>'); });
    out.push("</g>");
    if (provSeries.length && o.showProv) out.push('<polyline points="' + pathR(provSeries) + '" fill="none" stroke="oklch(0.66 0.02 255)" stroke-width="2" stroke-dasharray="6 4" pointer-events="none"></polyline>');
    out.push('<polyline points="' + pathR(rateSeries) + '" fill="none" stroke="#063a74" stroke-width="2.5" stroke-linejoin="round" pointer-events="none"></polyline>');
    rateSeries.forEach(function (v, i) {
      var ms = tMiss[i] || !okV(v), c = YEARS[i] === year;
      out.push('<circle cx="' + tx(i) + '" cy="' + (ms ? TPY1 : tyR(v)).toFixed(1) + '" r="' + (ms ? 0 : c ? 5 : 3.6) + '" fill="#063a74" stroke="' + (ms ? "none" : "#fff") + '" stroke-width="2" data-a="' + o.act(YEARS[i]) + '" style="cursor:pointer"></circle>');
    });
    out.push('<g pointer-events="none">');
    // 막대 값 (학생 수) · 자료 없는 학년도 = '자료 미확보'
    cntSeries.forEach(function (v, i) {
      if (tMiss[i]) { out.push(T(tx(i), (TPY1 - 12).toFixed(1), "자료 미확보", { size: 11.5, weight: 600, fill: "oklch(0.55 0.015 255)" })); return; }
      var bIn = cntIn(v);
      out.push(T(tx(i), (bIn ? TPY1 - 13 : tyC(v) - 6).toFixed(1), fmtN(v, "명"), { size: 11.5, weight: 700, fill: bIn ? "#fff" : "#1e2124" }));
    });
    cTicks.forEach(function (v) { out.push(T(39, (tyC(v) + 4).toFixed(1), fi(v), { anchor: "end", size: 11 })); });
    rTicks.forEach(function (v) { out.push(T(TW - 2, (tyR(v) + 4).toFixed(1), v.toFixed(rDec), { anchor: "end", size: 11, fill: "oklch(0.55 0.04 250)" })); });
    // 선 값 (비율) · 선·점·막대 윗변과 겹치지 않는 자리를 위→아래 순서로 찾음
    rateSeries.forEach(function (v, i) {
      if (tMiss[i]) return;
      if (!okV(v)) { out.push(T(tx(i), (TPY0 + 2).toFixed(1), "비율 자료 미확보", { size: 11, weight: 600, fill: "oklch(0.55 0.015 255)" })); return; }
      var x = tx(i), txt = f2(v) + "%", rw = txt.length * 6.8 + 8, py2 = tyR(v), hw = rw / 2 - 2, bTop = tyC(cntSeries[i]);
      var clear = function (base) {
        var bx = [base - 12, base + 3];
        var lys = [-hw, -hw / 2, 0, hw / 2, hw].map(function (d) { return d === 0 ? py2 : lineY(x + d); });
        var hitLine = lys.some(function (yv) { return yv >= bx[0] - 3 && yv <= bx[1] + 3; });
        var hitPt = py2 + 6 >= bx[0] && py2 - 6 <= bx[1];
        var hitEdge = bTop >= bx[0] - 2 && bTop <= bx[1] + 2;
        return !hitLine && !hitPt && !hitEdge && bx[0] >= 2 && bx[1] <= TPY1 - 2;
      };
      var cands = [py2 - 12, py2 - 18, py2 - 24, py2 + 21, py2 + 27, py2 - 30, py2 + 33], ryF = null;
      for (var ci = 0; ci < cands.length; ci++) { if (clear(cands[ci])) { ryF = cands[ci]; break; } }
      if (ryF === null) ryF = Math.max(13, py2 - 12);
      out.push(T(x, ryF.toFixed(1), txt, { size: 11.5, weight: 700, fill: "#1e2124", halo: true, sw: 2.5 }));
    });
    YEARS.forEach(function (y, i) { var c = y === year; out.push(T(tx(i), TH - 6, String(y), { size: 12, weight: c ? 700 : 400, fill: c ? "#063a74" : "oklch(0.55 0.015 255)" })); });
    out.push("</g>");
    return '<svg class="trend-svg" viewBox="0 0 ' + TW + " " + TH + '" preserveAspectRatio="none">' + out.join("") + "</svg>";
  }

  return { esc: esc, text: T, trend: trend };
})();
