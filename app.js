/* Boring Finance demo. All figures come from data.js and stay in memory. */
(function () {
  "use strict";

  const DATA = window.BF_DATA;
  const TABS = ["dash", "activity", "snapshots", "reports"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const TREND_DEGREE = 2;

  const state = {
    tab: "dash",
    activity: DATA.activity.map((row) => ({ ...row })),
    filters: { month: "all", category: "all", type: "all" },
    actPage: 0,
    snapPage: 0,
    localSeq: 1,
    dashFocus: null,
    dashHover: null,
    reportMonth: null,
    burnHover: null,
    actKey: "",
    snapKey: "",
  };

  const $ = (id) => document.getElementById(id);

  function h(tag, attrs, ...kids) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === "class") node.className = v;
        else node.setAttribute(k, v === true ? "" : String(v));
      }
    }
    for (const kid of kids) {
      if (kid == null || kid === false) continue;
      node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return node;
  }

  const SVGNS = "http://www.w3.org/2000/svg";
  function s(tag, attrs) {
    const node = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, String(v));
    return node;
  }
  function stext(attrs, text) {
    const node = s("text", attrs);
    node.textContent = text;
    return node;
  }

  function money(n) {
    const v = Math.round(Number(n) || 0);
    const body = Math.abs(v).toLocaleString("en-CA");
    return v < 0 ? `\u2212$${body}` : `$${body}`;
  }

  function moneyK(n) {
    const v = Math.round(n);
    const sign = v < 0 ? "\u2212" : "";
    const abs = Math.abs(v);
    if (abs === 0) return "$0";
    if (abs % 1000 === 0) return `${sign}$${abs / 1000}k`;
    return money(v);
  }

  function signedDelta(n) {
    const v = Math.round(n);
    if (v > 0) return `+${money(v)}`;
    return money(v);
  }

  function monthName(ym) {
    const [y, m] = ym.split("-");
    return `${MONTHS[Number(m) - 1]} ${y}`;
  }

  function shortMonth(ym) {
    const [y, m] = ym.split("-");
    return `${MON[Number(m) - 1]} '${y.slice(2)}`;
  }

  function axisTick(ym, index, list) {
    const [y, m] = ym.split("-");
    const label = MON[Number(m) - 1];
    const prev = list[index - 1];
    if (index === 0 || (prev && prev.slice(0, 4) !== y)) return `${label} '${y.slice(2)}`;
    return label;
  }

  function lastDay(ym) {
    const [y, m] = ym.split("-").map(Number);
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }

  function snapshots() {
    return DATA.snapshots.slice().sort((a, b) => a.date.localeCompare(b.date));
  }

  function netOf(snap) {
    return DATA.accounts.reduce((sum, account) => sum + snap[account.id], 0);
  }

  function latestSnap() {
    return snapshots()[snapshots().length - 1];
  }

  function sortedActivity() {
    return state.activity.slice().sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      if (a.amount !== b.amount) return b.amount - a.amount;
      return a.id < b.id ? 1 : -1;
    });
  }

  function filteredActivity() {
    return sortedActivity().filter((row) => {
      if (state.filters.month !== "all" && row.date.slice(0, 7) !== state.filters.month) return false;
      if (state.filters.category !== "all" && row.category !== state.filters.category) return false;
      if (state.filters.type === "income" && row.amount < 0) return false;
      if (state.filters.type === "expense" && row.amount >= 0) return false;
      return true;
    });
  }

  function allMonths() {
    return [...new Set(state.activity.map((row) => row.date.slice(0, 7)))].sort();
  }

  function isPartial(ym) {
    return ym === DATA.asOf.slice(0, 7) && Number(DATA.asOf.slice(8)) < lastDay(ym);
  }

  function reportMonths() {
    const full = allMonths().filter((ym) => !isPartial(ym));
    return full.slice(-12);
  }

  function monthStats(ym) {
    const byCat = {};
    let income = 0;
    let spending = 0;
    for (const row of state.activity) {
      if (row.date.slice(0, 7) !== ym) continue;
      byCat[row.category] = (byCat[row.category] || 0) + row.amount;
      if (row.amount >= 0) income += row.amount;
      else spending += -row.amount;
    }
    return { income, spending, net: income - spending, byCat };
  }

  function solveLinear(matrix, vector) {
    const n = vector.length;
    const m = matrix.map((row, i) => [...row, vector[i]]);
    for (let col = 0; col < n; col++) {
      let pivot = col;
      for (let row = col + 1; row < n; row++) {
        if (Math.abs(m[row][col]) > Math.abs(m[pivot][col])) pivot = row;
      }
      [m[col], m[pivot]] = [m[pivot], m[col]];
      const piv = m[col][col];
      if (Math.abs(piv) < 1e-12) return vector.map(() => 0);
      for (let row = col + 1; row < n; row++) {
        const factor = m[row][col] / piv;
        for (let k = col; k <= n; k++) m[row][k] -= factor * m[col][k];
      }
    }
    const x = Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let sum = m[i][n];
      for (let k = i + 1; k < n; k++) sum -= m[i][k] * x[k];
      x[i] = sum / m[i][i];
    }
    return x;
  }

  function fitPolynomial(values, degree) {
    const n = values.length;
    const mid = (n - 1) / 2;
    const xs = values.map((_, i) => i - mid);
    const width = degree + 1;
    const a = Array.from({ length: width }, () => Array(width).fill(0));
    const b = Array(width).fill(0);
    for (let i = 0; i < n; i++) {
      const powers = [1];
      for (let p = 1; p <= degree * 2; p++) powers.push(powers[p - 1] * xs[i]);
      for (let row = 0; row < width; row++) {
        b[row] += values[i] * powers[row];
        for (let col = 0; col < width; col++) a[row][col] += powers[row + col];
      }
    }
    const coef = solveLinear(a, b);
    return (index) => {
      const x = index - mid;
      let y = 0;
      let xp = 1;
      for (const c of coef) {
        y += c * xp;
        xp *= x;
      }
      return y;
    };
  }

  function niceStep(span) {
    const raw = Math.max(span / 4, 1);
    const pow = 10 ** Math.floor(Math.log10(raw));
    const n = raw / pow;
    const f = n <= 1.5 ? 1 : n <= 3.5 ? 2 : n <= 7.5 ? 5 : 10;
    return f * pow;
  }

  function show(tab) {
    if (!TABS.includes(tab)) tab = "dash";
    state.tab = tab;
    for (const id of TABS) {
      const on = id === tab;
      $("panel-" + id).hidden = !on;
      const btn = $("tab-" + id);
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
    }
    if (location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab);
    requestAnimationFrame(refresh);
  }

  function refresh() {
    if (state.tab === "dash") {
      renderDash();
      drawNet();
    } else if (state.tab === "activity") {
      renderActivity();
    } else if (state.tab === "snapshots") {
      renderSnapshots();
    } else if (state.tab === "reports") {
      renderReports();
      drawBurn();
    }
  }

  function renderDash() {
    const series = snapshots();
    const last = series[series.length - 1];
    const first = series[0];
    const nw = netOf(last);
    $("metric-nw").textContent = money(nw);
    $("metric-asof").textContent = `CAD · ${last.date}`;
    const since = signedDelta(nw - netOf(first));
    $("metric-delta").textContent = `${since} since ${shortMonth(first.date.slice(0, 7))}`;

    const ym = DATA.asOf.slice(0, 7);
    const stats = monthStats(ym);
    const day = Number(DATA.asOf.slice(8));
    const partial = isPartial(ym) ? ` · through the ${day}${day === 1 ? "st" : day === 2 ? "nd" : day === 3 ? "rd" : "th"}` : "";
    $("metric-month").textContent = `${monthName(ym)}${partial}`;
    $("metric-in").textContent = money(stats.income);
    $("metric-out").textContent = money(stats.spending);
    $("metric-net").textContent = money(stats.net);
    const scale = Math.max(stats.income, stats.spending, 1);
    $("bar-in").style.width = `${(stats.income / scale) * 100}%`;
    $("bar-out").style.width = `${(stats.spending / scale) * 100}%`;
    updateDashStrip(state.dashHover || state.dashFocus || last.date.slice(0, 7));
  }

  function updateDashStrip(ym) {
    const series = snapshots();
    const index = series.findIndex((snap) => snap.date.slice(0, 7) === ym);
    const snap = index >= 0 ? series[index] : series[series.length - 1];
    const values = series.map(netOf);
    const trend = Math.round(fitPolynomial(values, TREND_DEGREE)(Math.max(index, 0)));
    let text = `${snap.date} · Net worth ${money(netOf(snap))} · Trend ${money(trend)}`;
    if (index > 0) {
      text += ` · ${signedDelta(netOf(snap) - netOf(series[index - 1]))} vs prior`;
    }
    $("nw-strip").textContent = text;
  }

  function drawNet() {
    const svg = $("nw-chart");
    const width = svg.clientWidth;
    const height = svg.clientHeight;
    if (width < 40 || height < 40) return;
    const series = snapshots();
    const values = series.map(netOf);
    const predict = fitPolynomial(values, TREND_DEGREE);
    const trendAt = series.map((_, i) => predict(i));
    const domainVals = values.concat(trendAt);
    const span = Math.max(...domainVals) - Math.min(...domainVals);
    const step = niceStep(span);
    const yMin = Math.floor((Math.min(...domainVals) - span * 0.08) / step) * step;
    const yMax = Math.ceil((Math.max(...domainVals) + span * 0.08) / step) * step;
    const padL = 52;
    const padR = 12;
    const padT = 12;
    const padB = 22;
    const plotX = padL;
    const plotY = padT;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const xAt = (i) => plotX + (plotW * i) / (series.length - 1);
    const yAt = (v) => plotY + plotH * (1 - (v - yMin) / (yMax - yMin));

    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.replaceChildren();
    const font = "JetBrains Mono, Cascadia Mono, ui-monospace, monospace";

    for (let v = yMin; v <= yMax + step * 0.01; v += step / 2) {
      const major = Math.round(v) % step === 0;
      const y = yAt(v);
      svg.append(s("line", {
        x1: plotX, x2: plotX + plotW, y1: y, y2: y,
        stroke: major ? "#3a4034" : "#2a2f26",
        "stroke-width": 1,
        "pointer-events": "none",
      }));
      if (major) {
        svg.append(stext({
          x: plotX - 8, y, fill: "#8f9484", "font-size": 11, "font-family": font,
          "text-anchor": "end", "dominant-baseline": "middle",
        }, moneyK(v)));
      }
    }

    const clipId = "nw-clip";
    const defs = s("defs");
    const clip = s("clipPath", { id: clipId });
    clip.append(s("rect", { x: plotX, y: plotY, width: plotW, height: plotH }));
    defs.append(clip);
    svg.append(defs);

    const samples = (series.length - 1) * 8;
    const curve = [];
    for (let i = 0; i <= samples; i++) {
      const t = (i / samples) * (series.length - 1);
      curve.push(`${xAt(t)},${yAt(predict(t))}`);
    }
    svg.append(s("polyline", {
      points: curve.join(" "),
      fill: "none",
      stroke: "#e0c48a",
      "stroke-width": 1.5,
      "stroke-dasharray": "5 4",
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
      "clip-path": `url(#${clipId})`,
      "pointer-events": "none",
    }));

    const actual = series.map((snap, i) => `${xAt(i)},${yAt(values[i])}`).join(" ");
    svg.append(s("polyline", {
      points: actual,
      fill: "none",
      stroke: "#d5decc",
      "stroke-width": 1.75,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
      "pointer-events": "none",
    }));

    const hair = s("line", {
      id: "nw-hair",
      x1: 0, x2: 0, y1: plotY, y2: plotY + plotH,
      stroke: "rgba(224,196,138,0.45)",
      "stroke-width": 1,
      "pointer-events": "none",
      visibility: "hidden",
    });
    svg.append(hair);

    series.forEach((snap, i) => {
      const active = snap.date.slice(0, 7) === (state.dashHover || state.dashFocus);
      svg.append(s("circle", {
        class: "nw-dot",
        "data-ym": snap.date.slice(0, 7),
        cx: xAt(i),
        cy: yAt(values[i]),
        r: active ? 4 : 2.6,
        fill: active ? "#e0c48a" : "#f2efe4",
        "pointer-events": "none",
      }));
      svg.append(stext({
        x: xAt(i),
        y: height - 6,
        fill: "#8f9484",
        "font-size": 10,
        "font-family": font,
        "text-anchor": "middle",
        "pointer-events": "none",
      }, axisTick(snap.date.slice(0, 7), i, series.map((item) => item.date.slice(0, 7)))));
    });

    const slot = plotW / series.length;
    series.forEach((snap, i) => {
      const x1 = Math.max(0, xAt(i) - slot / 2);
      const x2 = Math.min(width, xAt(i) + slot / 2);
      svg.append(s("rect", {
        "data-ym": snap.date.slice(0, 7),
        "data-x": xAt(i),
        x: x1,
        y: plotY,
        width: Math.max(1, x2 - x1),
        height: plotH,
        fill: "transparent",
      }));
    });
    paintDashHover();
  }

  function paintDashHover() {
    const svg = $("nw-chart");
    const hair = svg.querySelector("#nw-hair");
    const ym = state.dashHover;
    if (hair) {
      const hit = ym && svg.querySelector(`rect[data-ym="${ym}"]`);
      if (hit) {
        hair.setAttribute("x1", hit.getAttribute("data-x"));
        hair.setAttribute("x2", hit.getAttribute("data-x"));
        hair.setAttribute("visibility", "visible");
      } else {
        hair.setAttribute("visibility", "hidden");
      }
    }
    const focus = state.dashHover || state.dashFocus;
    svg.querySelectorAll(".nw-dot").forEach((dot) => {
      const on = dot.getAttribute("data-ym") === focus;
      dot.setAttribute("r", on ? 4 : 2.6);
      dot.setAttribute("fill", on ? "#e0c48a" : "#f2efe4");
    });
  }

  function fillFilters() {
    const month = $("f-month");
    const prevMonth = state.filters.month;
    month.replaceChildren(h("option", { value: "all" }, "All"));
    for (const ym of allMonths().slice().reverse()) {
      month.append(h("option", { value: ym }, monthName(ym)));
    }
    month.value = [...month.options].some((opt) => opt.value === prevMonth) ? prevMonth : "all";

    const cat = $("f-cat");
    const prevCat = state.filters.category;
    cat.replaceChildren(h("option", { value: "all" }, "All"));
    const expense = h("optgroup", { label: "Expenses" });
    for (const name of DATA.expenseCategories) expense.append(h("option", { value: name }, name));
    const income = h("optgroup", { label: "Income" });
    for (const name of DATA.incomeCategories) income.append(h("option", { value: name }, name));
    cat.append(expense, income);
    cat.value = [...cat.options].some((opt) => opt.value === prevCat) ? prevCat : "all";
    $("f-type").value = state.filters.type;
  }

  function fillLogCategories() {
    const type = $("log-type").value;
    const list = type === "income" ? DATA.incomeCategories : DATA.expenseCategories;
    const sel = $("log-cat");
    const prev = sel.value;
    sel.replaceChildren();
    for (const name of list) sel.append(h("option", { value: name }, name));
    const fallback = list.includes("Groceries") ? "Groceries" : list[0];
    sel.value = list.includes(prev) ? prev : fallback;
  }

  function rowsThatFit(wrap, rowH) {
    const headH = wrap.querySelector("thead").offsetHeight || rowH;
    return Math.max(1, Math.floor((wrap.clientHeight - headH) / rowH));
  }

  function paintActivity(rows, size) {
    const pages = Math.max(1, Math.ceil(rows.length / size) || 1);
    if (state.actPage > pages - 1) state.actPage = pages - 1;
    if (state.actPage < 0) state.actPage = 0;
    const slice = rows.slice(state.actPage * size, state.actPage * size + size);
    const body = $("act-body");
    body.replaceChildren();
    if (!slice.length) {
      body.append(h("tr", null, h("td", { colspan: "5" }, "Nothing in this filter")));
    } else {
      for (const row of slice) {
        body.append(h("tr", null,
          h("td", null, row.date),
          h("td", null, row.description),
          h("td", null, row.category),
          h("td", { class: row.amount >= 0 ? "num pos" : "num neg" }, money(row.amount)),
          h("td", null, row.notes),
        ));
      }
    }
    $("act-page").textContent = `${state.actPage + 1} / ${pages}`;
    $("act-prev").disabled = state.actPage <= 0;
    $("act-next").disabled = state.actPage >= pages - 1;
    $("f-count").textContent = `${rows.length} shown`;
    return pages;
  }

  function renderActivity() {
    const wrap = $("act-wrap");
    if (wrap.clientHeight < 40) return;
    const rows = filteredActivity();
    let size = rowsThatFit(wrap, 24);
    const key = [size, state.actPage, state.filters.month, state.filters.category, state.filters.type, rows.length, rows[0] ? rows[0].id : ""].join("|");
    if (key === state.actKey && wrap.scrollHeight <= wrap.clientHeight + 1) return;
    paintActivity(rows, size);
    let guard = 0;
    while (wrap.scrollHeight > wrap.clientHeight + 1 && size > 1 && guard < 4) {
      size -= 1;
      guard += 1;
      paintActivity(rows, size);
    }
    state.actKey = [size, state.actPage, state.filters.month, state.filters.category, state.filters.type, rows.length, rows[0] ? rows[0].id : ""].join("|");
  }

  function renderSnapshots() {
    const wrap = $("snap-wrap");
    const series = snapshots().slice().reverse();
    const latest = series[0];
    $("snap-date").textContent = latest.date;
    $("snap-nw").textContent = money(netOf(latest));
    const balances = $("balances");
    balances.replaceChildren();
    for (const account of DATA.accounts) {
      balances.append(h("div", { class: account.debt ? "debt" : "" },
        h("div", { class: "name" }, account.name),
        h("div", { class: "amt" }, money(latest[account.id])),
      ));
    }
    const head = $("snap-head");
    head.replaceChildren(
      h("th", null, "Date"),
      ...DATA.accounts.map((account) => h("th", { class: "num" }, account.name)),
      h("th", { class: "num" }, "Net"),
    );
    if (wrap.clientHeight < 40) return;
    const headH = wrap.querySelector("thead").offsetHeight || 26;
    let size = Math.max(1, Math.floor((wrap.clientHeight - headH) / 24));
    const pages = Math.max(1, Math.ceil(series.length / size));
    if (state.snapPage > pages - 1) state.snapPage = pages - 1;
    if (state.snapPage < 0) state.snapPage = 0;
    const paint = (pageSize) => {
      const pageCount = Math.max(1, Math.ceil(series.length / pageSize));
      if (state.snapPage > pageCount - 1) state.snapPage = pageCount - 1;
      if (state.snapPage < 0) state.snapPage = 0;
      const slice = series.slice(state.snapPage * pageSize, state.snapPage * pageSize + pageSize);
      const body = $("snap-body");
      body.replaceChildren();
      for (const snap of slice) {
        body.append(h("tr", null,
          h("td", null, snap.date),
          ...DATA.accounts.map((account) => h("td", {
            class: account.debt ? "num neg" : "num",
          }, money(snap[account.id]))),
          h("td", { class: "num" }, money(netOf(snap))),
        ));
      }
      $("snap-page").textContent = `${state.snapPage + 1} / ${pageCount}`;
      $("snap-prev").disabled = state.snapPage <= 0;
      $("snap-next").disabled = state.snapPage >= pageCount - 1;
    };
    const key = [size, state.snapPage, series.length].join("|");
    if (key !== state.snapKey || wrap.scrollHeight > wrap.clientHeight + 1) {
      paint(size);
      let guard = 0;
      while (wrap.scrollHeight > wrap.clientHeight + 1 && size > 1 && guard < 4) {
        size -= 1;
        guard += 1;
        paint(size);
      }
      state.snapKey = [size, state.snapPage, series.length].join("|");
    }
  }

  function renderReports() {
    const months = reportMonths();
    if (!state.reportMonth || !months.includes(state.reportMonth)) {
      state.reportMonth = months[months.length - 1];
    }
    $("report-range").textContent = `${monthName(months[0])} – ${monthName(months[months.length - 1])}`;
    const table = $("report-table");
    const head = table.querySelector("thead");
    const body = table.querySelector("tbody");
    const headRow = h("tr", null, h("th", null, ""));
    months.forEach((ym) => {
      const hot = ym === state.reportMonth ? "num hot" : "num";
      headRow.append(h("th", { class: hot, "data-month": ym }, axisTick(ym, months.indexOf(ym), months)));
    });
    head.replaceChildren(headRow);

    const cats = [
      ...DATA.expenseCategories.map((name) => ({ name, income: false })),
      ...DATA.incomeCategories.map((name, i) => ({ name, income: true, first: i === 0 })),
    ];
    const stats = Object.fromEntries(months.map((ym) => [ym, monthStats(ym)]));
    body.replaceChildren();
    for (const cat of cats) {
      const tr = h("tr", { class: cat.first ? "income-start" : "" });
      tr.append(h("td", null, cat.name));
      for (const ym of months) {
        const amount = stats[ym].byCat[cat.name] || 0;
        const hot = ym === state.reportMonth ? " hot" : "";
        if (!amount) tr.append(h("td", { class: "nil" + hot }, "—"));
        else tr.append(h("td", { class: (amount > 0 ? "num pos" : "num neg") + hot }, money(amount)));
      }
      body.append(tr);
    }
    const total = h("tr", { class: "total" });
    total.append(h("td", null, "Total"));
    for (const ym of months) {
      const hot = ym === state.reportMonth ? "num hot" : "num";
      total.append(h("td", { class: hot }, money(stats[ym].net)));
    }
    body.append(total);
    updateReportStrip(state.burnHover || state.reportMonth);
  }

  function updateReportStrip(ym) {
    const stats = monthStats(ym);
    $("burn-strip").textContent = `In vs Burn · ${monthName(ym)} · Income ${money(stats.income)} · Spending ${money(stats.spending)} · Net ${money(stats.net)}`;
    const parts = [];
    for (const name of [...DATA.expenseCategories, ...DATA.incomeCategories]) {
      const amount = stats.byCat[name] || 0;
      if (!amount) continue;
      parts.push(`${name} ${money(amount)}`);
    }
    $("burn-break").textContent = parts.join(" · ") || "No activity";
  }

  function drawBurn() {
    const svg = $("burn-chart");
    const width = svg.clientWidth;
    const height = svg.clientHeight;
    if (width < 40 || height < 40) return;
    const months = reportMonths();
    const stats = months.map((ym) => monthStats(ym));
    const peak = Math.max(0, ...stats.map((row) => Math.max(row.income, row.spending)));
    const floor = Math.min(0, ...stats.map((row) => row.net));
    const yMax = Math.max(1000, Math.ceil(peak / 1000) * 1000);
    const yMin = Math.min(0, Math.floor(floor / 1000) * 1000);
    const padL = 46;
    const padR = 8;
    const padT = 10;
    const padB = 20;
    const plotX = padL;
    const plotY = padT;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const yAt = (v) => plotY + plotH * (1 - (v - yMin) / (yMax - yMin));
    const slot = plotW / months.length;
    const barW = Math.min(16, slot * 0.22);
    const font = "JetBrains Mono, Cascadia Mono, ui-monospace, monospace";

    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.replaceChildren();

    for (let v = yMin; v <= yMax + 0.01; v += 500) {
      const major = v % 1000 === 0;
      const y = yAt(v);
      svg.append(s("line", {
        x1: plotX, x2: plotX + plotW, y1: y, y2: y,
        stroke: v === 0 ? "#c5cbb8" : major ? "#8f987f" : "#5c6652",
        "stroke-width": v === 0 ? 1.25 : 1,
        "pointer-events": "none",
      }));
      if (major) {
        svg.append(stext({
          x: plotX - 6, y, fill: "#8f9484", "font-size": 11, "font-family": font,
          "text-anchor": "end", "dominant-baseline": "middle",
        }, moneyK(v)));
      }
    }

    const zero = yAt(0);
    months.forEach((ym, i) => {
      const cx = plotX + slot * i + slot / 2;
      const hot = ym === state.reportMonth;
      const hover = ym === state.burnHover && ym !== state.reportMonth;
      svg.append(s("rect", {
        class: "burn-back",
        "data-ym": ym,
        x: plotX + slot * i,
        y: plotY,
        width: slot,
        height: plotH,
        fill: hot ? "rgba(224,196,138,0.16)" : hover ? "rgba(224,196,138,0.08)" : "transparent",
        "pointer-events": "none",
      }));
      const row = stats[i];
      const inH = Math.max(0, zero - yAt(row.income));
      const outH = Math.max(0, zero - yAt(row.spending));
      svg.append(s("rect", {
        x: cx - barW - 1.5,
        y: yAt(row.income),
        width: barW,
        height: inH,
        fill: "#7d9a6e",
        "pointer-events": "none",
      }));
      svg.append(s("rect", {
        x: cx + 1.5,
        y: yAt(row.spending),
        width: barW,
        height: outH,
        fill: "#b07d72",
        "pointer-events": "none",
      }));
      svg.append(stext({
        x: cx,
        y: height - 5,
        fill: hot ? "#e0c48a" : "#8f9484",
        "font-size": 10,
        "font-family": font,
        "text-anchor": "middle",
        "pointer-events": "none",
      }, axisTick(ym, i, months)));
    });

    const netPts = stats.map((row, i) => {
      const cx = plotX + slot * i + slot / 2;
      return [cx, yAt(row.net)];
    });
    const line = netPts.map((p) => p.join(",")).join(" ");
    svg.append(s("polyline", {
      points: line,
      fill: "none",
      stroke: "#1b1f18",
      "stroke-width": 5,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
      "pointer-events": "none",
    }));
    svg.append(s("polyline", {
      points: line,
      fill: "none",
      stroke: "#f0d7a2",
      "stroke-width": 2.5,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
      "pointer-events": "none",
    }));
    for (const [cx, cy] of netPts) {
      svg.append(s("circle", {
        cx, cy, r: 2.4, fill: "#f0d7a2", "pointer-events": "none",
      }));
    }

    months.forEach((ym, i) => {
      svg.append(s("rect", {
        "data-ym": ym,
        x: plotX + slot * i,
        y: plotY,
        width: slot,
        height: plotH,
        fill: "transparent",
      }));
    });
  }

  function paintBurnHover() {
    const svg = $("burn-chart");
    svg.querySelectorAll(".burn-back").forEach((rect) => {
      const ym = rect.getAttribute("data-ym");
      if (ym === state.reportMonth) rect.setAttribute("fill", "rgba(224,196,138,0.16)");
      else if (ym === state.burnHover) rect.setAttribute("fill", "rgba(224,196,138,0.08)");
      else rect.setAttribute("fill", "transparent");
    });
  }

  function logActivity(event) {
    event.preventDefault();
    const date = $("log-date").value;
    const description = $("log-desc").value.trim();
    const category = $("log-cat").value;
    const type = $("log-type").value;
    const notes = $("log-notes").value.trim();
    const raw = Number($("log-amt").value);
    let bad = false;
    for (const id of ["log-date", "log-desc", "log-amt"]) $(id).classList.remove("bad");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { $("log-date").classList.add("bad"); bad = true; }
    if (!description) { $("log-desc").classList.add("bad"); bad = true; }
    if (!Number.isFinite(raw) || raw <= 0) { $("log-amt").classList.add("bad"); bad = true; }
    if (bad) return;
    const amount = Math.round(raw);
    const signed = type === "income" ? amount : -amount;
    const row = {
      id: `u${String(state.localSeq++).padStart(3, "0")}`,
      date,
      description,
      category,
      amount: signed,
      notes,
    };
    state.activity.push(row);
    $("log-desc").value = "";
    $("log-amt").value = "";
    $("log-notes").value = "";
    state.filters = { month: "all", category: "all", type: "all" };
    fillFilters();
    const rows = filteredActivity();
    const index = rows.findIndex((item) => item.id === row.id);
    const wrap = $("act-wrap");
    const size = Math.max(1, Math.floor(((wrap.clientHeight || 400) - 26) / 24));
    state.actPage = index >= 0 ? Math.floor(index / size) : 0;
    state.actKey = "";
    state.reportMonth = reportMonths().includes(date.slice(0, 7)) ? date.slice(0, 7) : state.reportMonth;
    renderDash();
    renderActivity();
    renderReports();
    $("log-desc").focus();
  }

  function bindCharts() {
    const nw = $("nw-chart");
    nw.addEventListener("mousemove", (event) => {
      const hit = event.target.closest ? event.target.closest("[data-ym]") : null;
      const ym = hit ? hit.getAttribute("data-ym") : null;
      if (ym === state.dashHover) return;
      state.dashHover = ym;
      updateDashStrip(ym || state.dashFocus || latestSnap().date.slice(0, 7));
      paintDashHover();
    });
    nw.addEventListener("mouseleave", () => {
      state.dashHover = null;
      updateDashStrip(state.dashFocus || latestSnap().date.slice(0, 7));
      paintDashHover();
    });
    nw.addEventListener("click", (event) => {
      const hit = event.target.closest ? event.target.closest("[data-ym]") : null;
      if (!hit) return;
      state.dashFocus = hit.getAttribute("data-ym");
      updateDashStrip(state.dashFocus);
      paintDashHover();
    });

    const burn = $("burn-chart");
    burn.addEventListener("mousemove", (event) => {
      const hit = event.target.closest ? event.target.closest("[data-ym]") : null;
      const ym = hit ? hit.getAttribute("data-ym") : null;
      if (ym === state.burnHover) return;
      state.burnHover = ym;
      updateReportStrip(ym || state.reportMonth);
      paintBurnHover();
    });
    burn.addEventListener("mouseleave", () => {
      state.burnHover = null;
      updateReportStrip(state.reportMonth);
      paintBurnHover();
    });
    burn.addEventListener("click", (event) => {
      const hit = event.target.closest ? event.target.closest("[data-ym]") : null;
      if (!hit) return;
      state.reportMonth = hit.getAttribute("data-ym");
      state.burnHover = null;
      renderReports();
      drawBurn();
    });
  }

  function init() {
    fillFilters();
    fillLogCategories();
    $("log-date").value = DATA.asOf;
    $("log-type").addEventListener("change", fillLogCategories);
    $("log-form").addEventListener("submit", logActivity);
    for (const id of ["log-date", "log-desc", "log-amt"]) {
      $(id).addEventListener("input", () => $(id).classList.remove("bad"));
    }
    for (const key of ["month", "category", "type"]) {
      const el = key === "month" ? $("f-month") : key === "category" ? $("f-cat") : $("f-type");
      el.addEventListener("change", () => {
        state.filters[key] = el.value;
        state.actPage = 0;
        state.actKey = "";
        renderActivity();
      });
    }
    $("act-prev").addEventListener("click", () => {
      state.actPage -= 1;
      state.actKey = "";
      renderActivity();
    });
    $("act-next").addEventListener("click", () => {
      state.actPage += 1;
      state.actKey = "";
      renderActivity();
    });
    $("snap-prev").addEventListener("click", () => {
      state.snapPage -= 1;
      state.snapKey = "";
      renderSnapshots();
    });
    $("snap-next").addEventListener("click", () => {
      state.snapPage += 1;
      state.snapKey = "";
      renderSnapshots();
    });
    document.querySelector(".tabs").addEventListener("keydown", (event) => {
      const index = TABS.indexOf(state.tab);
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const next = event.key === "ArrowRight" ? (index + 1) % TABS.length : (index - 1 + TABS.length) % TABS.length;
        show(TABS[next]);
        $("tab-" + TABS[next]).focus();
      }
    });
    for (const id of TABS) $("tab-" + id).addEventListener("click", () => show(id));
    bindCharts();
    const initial = location.hash.replace("#", "");
    show(TABS.includes(initial) ? initial : "dash");
    new ResizeObserver(() => refresh()).observe($("main"));
  }

  init();
})();
