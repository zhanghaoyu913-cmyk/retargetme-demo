// Interactive Before vs. After Force-Domain Visualization
(function () {
  "use strict";

  const REGION_COLORS = ["#059669", "#0284c7", "#d97706", "#7c3aed", "#db2777"];

  function niceMax(v) {
    if (!v || v <= 10) return 10;
    const mag = Math.pow(10, Math.floor(Math.log10(v)));
    const norm = v / mag;
    if (norm <= 1.5) return 1.5 * mag;
    if (norm <= 2) return 2 * mag;
    if (norm <= 3) return 3 * mag;
    if (norm <= 5) return 5 * mag;
    if (norm <= 8) return 8 * mag;
    return 10 * mag;
  }

  function renderRatioBadge(ratio) {
    if (ratio == null || !isFinite(ratio)) return `<span class="pill pill-fail">N/A</span>`;
    const ok = ratio >= 0.5 && ratio <= 2.0;
    return `<span class="pill ${ok ? "pill-ok" : "pill-fail"}">${ratio.toFixed(2)}×</span>`;
  }

  function buildMetricBars(data) {
    const hand = data.hand;
    const items = [
      { key: "contacts", label: "有效接触区数量", unit: "个", handVal: hand.contacts },
      { key: "largest_contact_n", label: "最大单点接触力（中位数）", unit: "N", handVal: hand.largest_contact_n },
      { key: "total_n", label: "物体总法向载荷（中位数）", unit: "N", handVal: hand.total_n },
    ];

    let html = `<div class="fd-bars-grid">`;
    items.forEach(item => {
      const vals = [item.handVal];
      data.series.forEach(s => {
        const m = (s.pooled || {}).measured;
        if (m && m[item.key] != null) vals.push(m[item.key]);
      });
      const vmax = niceMax(Math.max(...vals) * 1.15);
      const lowPct = Math.min(100, (item.handVal * 0.5 / vmax) * 100);
      const highPct = Math.min(100, (item.handVal * 2.0 / vmax) * 100);
      const handPct = Math.min(100, (item.handVal / vmax) * 100);

      html += `
        <div class="fd-bar-card">
          <div class="fd-bar-title">
            <span>${item.label}</span>
            <span class="fd-hand-tag">人手基准: ${item.handVal} ${item.unit}</span>
          </div>
          <div class="fd-bar-rows">
            <div class="fd-target-zone" style="left:${lowPct.toFixed(1)}%;width:${Math.max(0, highPct - lowPct).toFixed(1)}%;" title="接近人手区间 (0.5× ~ 2.0×)"></div>
            <div class="fd-hand-line" style="left:${handPct.toFixed(1)}%;" title="人手基准 ${item.handVal} ${item.unit}"></div>
      `;
      data.series.forEach(s => {
        const m = (s.pooled || {}).measured;
        const val = m ? m[item.key] : null;
        const pct = val != null ? Math.min(100, (val / vmax) * 100) : 0;
        const ratio = val != null ? val / item.handVal : null;
        html += `
          <div class="fd-bar-row">
            <div class="fd-bar-label">
              <span class="fd-dot" style="background:${s.color}"></span>
              <span>${s.label}</span>
            </div>
            <div class="fd-bar-track">
              <div class="fd-bar-fill" style="width:${pct.toFixed(1)}%;background:${s.color};"></div>
            </div>
            <div class="fd-bar-val">${val != null ? val.toFixed(item.key === "contacts" ? 1 : 1) + " " + item.unit : "—"} ${renderRatioBadge(ratio)}</div>
          </div>
        `;
      });
      html += `
          </div>
          <div class="fd-bar-foot">浅绿底色 = 接近人手目标区（0.5×–2.0× 人手基准），蓝虚线 = 1.0× 人手值</div>
        </div>
      `;
    });
    html += `</div>`;
    return html;
  }

  function buildScanHeatmap(data) {
    const forces = [20, 30, 45, 70, 105, 155, 235];
    let html = `
      <div class="fd-scan-wrap">
        <div class="fd-subhead">
          <span>夹爪力域宽容窗口扫描（20 N → 235 N 固定夹持力全量测试）</span>
          <span class="fd-subhint">绿色=该夹爪力下全部通过 · 红色=失败（工具应将窄/空窗口拓宽为全力域可解）</span>
        </div>
        <table class="fd-scan-table">
          <thead>
            <tr>
              <th>方案</th>
              ${forces.map(f => `<th>${f} N</th>`).join("")}
              <th>综合评价</th>
            </tr>
          </thead>
          <tbody>
    `;
    data.series.forEach(s => {
      const scan = (s.pooled || {}).scan || [];
      const byF = {};
      scan.forEach(x => { byF[Math.round(x.grip_force_n)] = x; });
      const passCount = forces.filter(f => byF[f] && byF[f].passed === byF[f].episodes && byF[f].episodes > 0).length;
      const ah = (s.pooled || {}).against_hand;
      const closeTag = ah && ah.close
        ? `<span class="pill pill-ok">接近人手 (Δ=${ah.doublings})</span>`
        : `<span class="pill pill-fail">${s.passed ? "通过但偏离人手" : "任务未通过"}</span>`;
      html += `<tr><td class="fd-scan-name"><span class="fd-dot" style="background:${s.color}"></span>${s.label}</td>`;
      forces.forEach(f => {
        const cell = byF[f];
        if (!cell) {
          html += `<td class="fd-cell-na">—</td>`;
        } else {
          const frac = cell.episodes ? cell.passed / cell.episodes : 0;
          const cls = frac === 1 ? "fd-cell-ok" : frac > 0 ? "fd-cell-mid" : "fd-cell-fail";
          html += `<td class="${cls}">${cell.passed}/${cell.episodes}</td>`;
        }
      });
      html += `<td class="fd-scan-eval">${passCount}/7 力档 · ${closeTag}</td></tr>`;
    });
    html += `</tbody></table></div>`;
    return html;
  }

  function createTracePlot(container, data, taskKey) {
    const wrap = document.createElement("div");
    wrap.className = "fd-trace-wrap";

    const head = document.createElement("div");
    head.className = "fd-subhead";
    head.innerHTML = `
      <span>实时接触力时域曲线对比（改造前 vs. 改造后，与上方视频时间轴联动）</span>
      <div class="fd-trace-controls">
        <button type="button" class="ctrl-btn active" data-mode="max_single">最大单点力 F_max(t)</button>
        <button type="button" class="ctrl-btn" data-mode="total">物体总载荷 F_total(t)</button>
        <button type="button" class="ctrl-btn" data-mode="regions">分接触区明细（改造后）</button>
      </div>
    `;
    wrap.appendChild(head);

    const canvas = document.createElement("canvas");
    canvas.className = "fd-trace-canvas";
    wrap.appendChild(canvas);

    const legend = document.createElement("div");
    legend.className = "fd-legend";
    wrap.appendChild(legend);

    container.appendChild(wrap);

    let mode = "max_single";
    let hoverT = null;
    let videoT = null;

    // Bind videos in same panel to drive live playhead
    const panel = document.getElementById("panel-" + taskKey);
    const videos = panel ? Array.from(panel.querySelectorAll("video")) : [];
    videos.forEach(v => {
      v.addEventListener("timeupdate", () => {
        if (!v.paused || videoT === null) {
          videoT = v.currentTime;
          draw();
        }
      });
    });

    head.querySelectorAll("[data-mode]").forEach(btn => {
      btn.addEventListener("click", () => {
        head.querySelectorAll("[data-mode]").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        mode = btn.dataset.mode;
        draw();
      });
    });

    function getPlotBounds() {
      let maxT = 1.0;
      let maxF = 10.0;
      data.series.forEach(s => {
        const tr = s.trace;
        if (!tr || !tr.t || !tr.t.length) return;
        maxT = Math.max(maxT, tr.t[tr.t.length - 1]);
        const arr = mode === "total" ? tr.total : tr.max_single;
        arr.forEach(v => { if (v > maxF) maxF = v; });
      });
      (data.threshold_lines || []).forEach(th => {
        if (th.value <= maxF * 2.2) maxF = Math.max(maxF, th.value * 1.08);
      });
      return { maxT, maxF: niceMax(maxF * 1.12) };
    }

    function draw() {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 20) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.round(rect.width * dpr);
      const H = Math.round(250 * dpr);
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      const ctx = canvas.getContext("2d");
      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = 250;
      const pad = { l: 54, r: 18, t: 18, b: 34 };
      const pw = w - pad.l - pad.r;
      const ph = h - pad.t - pad.b;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);

      const { maxT, maxF } = getPlotBounds();
      const xOf = t => pad.l + (t / maxT) * pw;
      const yOf = f => pad.t + ph - (f / maxF) * ph;

      // Grid
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#64748b";
      for (let i = 0; i <= 4; i++) {
        const f = (maxF / 4) * i;
        const y = yOf(f);
        ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke();
        ctx.textAlign = "right"; ctx.textBaseline = "middle";
        ctx.fillText(f.toFixed(0) + " N", pad.l - 7, y);
      }
      const tSteps = 6;
      for (let i = 0; i <= tSteps; i++) {
        const t = (maxT / tSteps) * i;
        const x = xOf(t);
        ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + ph); ctx.stroke();
        ctx.textAlign = "center"; ctx.textBaseline = "top";
        ctx.fillText(t.toFixed(1) + "s", x, pad.t + ph + 7);
      }

      // Threshold lines
      (data.threshold_lines || []).forEach(th => {
        if (th.value > maxF) return;
        const y = yOf(th.value);
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = th.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke();
        ctx.fillStyle = th.color;
        ctx.textAlign = "right"; ctx.textBaseline = "bottom";
        ctx.font = "600 11px -apple-system, sans-serif";
        ctx.fillText(th.label, pad.l + pw - 4, y - 3);
        ctx.restore();
      });

      // Curves
      const legendItems = [];
      if (mode === "regions") {
        // Show per-region breakdown for the first passing tool series
        const toolSeries = data.series.find(s => s.id !== "bare") || data.series[0];
        const tr = toolSeries.trace;
        if (tr && tr.regions) {
          const names = Object.keys(tr.regions);
          names.forEach((rn, idx) => {
            const col = REGION_COLORS[idx % REGION_COLORS.length];
            const ys = tr.regions[rn];
            ctx.strokeStyle = col;
            ctx.lineWidth = 2.1;
            ctx.beginPath();
            tr.t.forEach((t, i) => {
              const x = xOf(t), y = yOf(ys[i]);
              if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            });
            ctx.stroke();
            legendItems.push({ color: col, text: `${toolSeries.label} · ${rn}` });
          });
        }
      } else {
        data.series.forEach(s => {
          const tr = s.trace;
          if (!tr || !tr.t || !tr.t.length) return;
          const ys = mode === "total" ? tr.total : tr.max_single;
          // Fill subtle area
          ctx.fillStyle = s.color + "14";
          ctx.beginPath();
          tr.t.forEach((t, i) => {
            const x = xOf(t), y = yOf(ys[i]);
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          });
          ctx.lineTo(xOf(tr.t[tr.t.length - 1]), yOf(0));
          ctx.lineTo(xOf(tr.t[0]), yOf(0));
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = s.color;
          ctx.lineWidth = s.id === "bare" ? 2.0 : 2.4;
          if (s.id === "bare") ctx.setLineDash([6, 3]); else ctx.setLineDash([]);
          ctx.beginPath();
          tr.t.forEach((t, i) => {
            const x = xOf(t), y = yOf(ys[i]);
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          });
          ctx.stroke();
          ctx.setLineDash([]);
          legendItems.push({ color: s.color, dashed: s.id === "bare", text: s.label });
        });
      }

      // Live playhead from video or hover
      const cursorT = hoverT !== null ? hoverT : videoT;
      if (cursorT !== null && cursorT >= 0 && cursorT <= maxT) {
        const cx = xOf(cursorT);
        ctx.save();
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(cx, pad.t); ctx.lineTo(cx, pad.t + ph); ctx.stroke();
        ctx.restore();

        // Tooltip tag at top
        ctx.fillStyle = "#0f172a";
        ctx.font = "600 11px ui-monospace, monospace";
        ctx.textAlign = cx > pad.l + pw - 70 ? "right" : "left";
        ctx.textBaseline = "top";
        ctx.fillText(`t = ${cursorT.toFixed(2)} s`, cx + (cx > pad.l + pw - 70 ? -6 : 6), pad.t + 3);
      }

      // Axis border
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.l, pad.t);
      ctx.lineTo(pad.l, pad.t + ph);
      ctx.lineTo(pad.l + pw, pad.t + ph);
      ctx.stroke();
      ctx.restore();

      legend.innerHTML = legendItems.map(it =>
        `<span class="fd-leg-item"><i style="background:${it.color};${it.dashed ? "opacity:0.75;" : ""}"></i>${it.text}</span>`
      ).join("") + `<span class="fd-leg-hint">点击曲线任意时间点可同步跳转上方仿真视频</span>`;
    }

    canvas.addEventListener("mousemove", e => {
      const rect = canvas.getBoundingClientRect();
      const padL = 54, padR = 18;
      const pw = rect.width - padL - padR;
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left - padL) / pw));
      hoverT = frac * getPlotBounds().maxT;
      draw();
    });
    canvas.addEventListener("mouseleave", () => { hoverT = null; draw(); });
    canvas.addEventListener("click", e => {
      const rect = canvas.getBoundingClientRect();
      const padL = 54, padR = 18;
      const pw = rect.width - padL - padR;
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left - padL) / pw));
      const t = frac * getPlotBounds().maxT;
      videos.forEach(v => {
        if (v.duration && isFinite(v.duration)) {
          v.currentTime = Math.min(v.duration - 0.05, Math.max(0, t));
        }
      });
      videoT = t;
      draw();
    });

    window.addEventListener("resize", draw);
    setTimeout(draw, 50);
    return { redraw: draw };
  }

  window.renderForceDomain = function (containerId, taskKey) {
    const el = document.getElementById(containerId);
    const data = (window.FORCE_DATA || {})[taskKey];
    if (!el || !data) return null;
    el.innerHTML = `
      <div class="fd-conv-banner">
        <strong>力域转换机制：</strong>${data.conversion}
        <div class="fd-conv-sub">人手力域参考：${data.hand.note}</div>
      </div>
      ${buildMetricBars(data)}
      ${buildScanHeatmap(data)}
    `;
    const plot = createTracePlot(el, data, taskKey);
    return plot;
  };
})();
