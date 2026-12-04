// dashboard/app.js — Lina Al-Sharif (Lead Data Visualization & UI/UX Engineer)
// Offline static dashboard controller: sorting, filtering, detail math verification, and live Model Sandbox.

(function () {
  const DATA = window.RADAR_DATA;
  if (!DATA) {
    document.body.innerHTML = '<p style="padding:24px">Missing data.js payload. Run main.ts first.</p>';
    return;
  }

  const state = {
    scope: 'all',
    search: '',
    category: '',
    chain: '',
    quality: '',
    sortKey: 'implied_value_usd',
    sortDir: 'desc',
  };

  function fmtUsd(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return '—';
    const abs = Math.abs(n);
    if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
    return `$${n.toFixed(2)}`;
  }

  function fmtPct(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return '<span class="muted">N/A</span>';
    const cls = n >= 0 ? 'pos' : 'neg';
    const sign = n >= 0 ? '+' : '';
    return `<span class="${cls}">${sign}${n.toFixed(1)}%</span>`;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Header & KPIs
  document.getElementById('model-badge').textContent = DATA.model_id;
  document.getElementById('snapshot-pill').textContent = `Snapshot: ${DATA.snapshot_date}`;
  document.getElementById('backtest-pill').textContent =
    `LOO Within-2x: ${DATA.backtest.within_2x_pct}% (MdAPE ${DATA.backtest.median_abs_pct_error}%)`;

  const s = DATA.summary;
  const kpis = [
    { label: 'Pre-Token Ranked', value: s.total_ranked, sub: `${s.watchlist_count} Watchlist · ${s.early_find_count} Early Finds` },
    { label: 'Total Pre-Token TVL', value: fmtUsd(s.total_pretoken_tvl_usd), sub: `${s.excluded_derivatives_count} wrapped/tiny excluded` },
    { label: 'Aggregate Implied Value', value: fmtUsd(s.total_implied_value_usd), sub: `Model: ${DATA.model_id}` },
    { label: 'Global MCap/TVL Median', value: `${s.global_median_multiple.toFixed(3)}x`, sub: `Calibrated on ${s.live_comps_count} live tokens` },
    { label: 'LOO Backtest Within 2x', value: `${DATA.backtest.within_2x_pct}%`, sub: `Median Abs % Error: ${DATA.backtest.median_abs_pct_error}%` },
  ];
  document.getElementById('kpi-grid').innerHTML = kpis
    .map(
      (k) => `<div class="kpi-card">
        <div class="kpi-label">${esc(k.label)}</div>
        <div class="kpi-value">${esc(k.value)}</div>
        <div class="kpi-sub">${esc(k.sub)}</div>
      </div>`
    )
    .join('');

  // Populate filter dropdowns
  const catSet = [...new Set(DATA.rows.map((r) => r.category))].sort();
  const chainSet = [...new Set(DATA.rows.flatMap((r) => r.chains))].sort();
  const catSel = document.getElementById('category-filter');
  catSet.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    catSel.appendChild(opt);
  });
  const chainSel = document.getElementById('chain-filter');
  chainSet.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    chainSel.appendChild(opt);
  });

  function getSortVal(row, key) {
    if (key === 'category_multiple') return row.factors.category_multiple;
    if (key === 'growth_7d_pct') return row.factors.growth_7d_pct ?? -9999;
    return row[key];
  }

  function renderRadar() {
    const q = state.search.trim().toLowerCase();
    const filtered = DATA.rows.filter((r) => {
      if (state.scope !== 'all' && r.scope !== state.scope) return false;
      if (state.category && r.category !== state.category) return false;
      if (state.chain && !r.chains.includes(state.chain)) return false;
      if (state.quality && r.factors.share_quality !== state.quality) return false;
      if (q) {
        const hay = `${r.name} ${r.slug} ${r.category} ${r.chains.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const va = getSortVal(a, state.sortKey);
      const vb = getSortVal(b, state.sortKey);
      let cmp = 0;
      if (typeof va === 'string' && typeof vb === 'string') cmp = va.localeCompare(vb);
      else cmp = (va ?? 0) - (vb ?? 0);
      return state.sortDir === 'asc' ? cmp : -cmp;
    });

    document.getElementById('result-count').textContent = `${filtered.length} / ${DATA.rows.length} protocols`;

    const tbody = document.getElementById('radar-tbody');
    tbody.innerHTML = filtered
      .map((r) => {
        const scopeTag =
          r.scope === 'watchlist'
            ? '<span class="tag tag-watch">Watchlist</span>'
            : '<span class="tag tag-early">Early Find</span>';
        const qCls =
          r.factors.share_quality === 'High'
            ? 'tag-high'
            : r.factors.share_quality === 'Medium'
              ? 'tag-med'
              : 'tag-low';
        return `<tr class="clickable" data-slug="${esc(r.slug)}">
          <td class="num">${r.rank}</td>
          <td>
            <div class="proto-cell">
              <span class="proto-name">${esc(r.name)}</span>
              <span class="proto-meta">${scopeTag}<span>${esc(r.chains.slice(0, 3).join(', '))}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}</span></span>
            </div>
          </td>
          <td>${esc(r.category)} <span class="tag ${qCls}">${esc(r.factors.share_quality)}</span></td>
          <td class="num">${fmtUsd(r.tvl_usd)}</td>
          <td class="num">${r.factors.category_multiple.toFixed(3)}x</td>
          <td class="num">${fmtPct(r.factors.growth_7d_pct)}</td>
          <td class="num implied-cell">${fmtUsd(r.implied_value_usd)}</td>
          <td class="num">${r.confidence_score}/100</td>
          <td>${esc(r.farm_plan.recommended_chain)}</td>
          <td class="num">$${r.farm_plan.total_gas_usd.toFixed(2)}</td>
        </tr>`;
      })
      .join('');

    tbody.querySelectorAll('tr.clickable').forEach((tr) => {
      tr.addEventListener('click', () => openDrawer(tr.getAttribute('data-slug')));
    });
  }

  // Detail Drawer with live recomputation check
  const drawer = document.getElementById('detail-drawer');
  const backdrop = document.getElementById('drawer-backdrop');

  function openDrawer(slug) {
    const row = DATA.rows.find((r) => r.slug === slug);
    if (!row) return;
    const f = row.factors;
    const recomputed = Math.round(
      f.tvl_usd * f.category_multiple * f.size_weight * f.growth_factor * f.maturity_factor * f.breadth_factor
    );
    const match = recomputed === row.implied_value_usd;

    document.getElementById('drawer-badges').innerHTML = `
      <span class="tag ${row.scope === 'watchlist' ? 'tag-watch' : 'tag-early'}">${row.scope === 'watchlist' ? 'Watchlist' : 'Early Find'}</span>
      <span class="tag tag-low">Rank #${row.rank}</span>
      <span class="tag tag-low">${esc(row.category)}</span>
      <span class="tag tag-low">Risk: ${esc(row.farm_plan.risk_tier)}</span>
    `;
    document.getElementById('drawer-title').textContent = row.name;

    const compsHtml =
      row.comparables.length > 0
        ? `<table class="data-table">
            <thead><tr><th>Peer</th><th>Symbol</th><th class="num">TVL</th><th class="num">MCap</th><th class="num">MCap/TVL</th></tr></thead>
            <tbody>
              ${row.comparables
                .map(
                  (c) => `<tr>
                    <td>${esc(c.name)}</td>
                    <td><code>${esc(c.symbol)}</code></td>
                    <td class="num">${fmtUsd(c.tvl_usd)}</td>
                    <td class="num">${fmtUsd(c.mcap_usd)}</td>
                    <td class="num">${c.mcap_to_tvl.toFixed(3)}x</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>`
        : '<p class="muted">No direct peers in this category; global median multiple applied.</p>';

    const stepsHtml = row.farm_plan.steps
      .map(
        (st) => `<div class="farm-step">
          <div class="farm-step-head">
            <span>Step ${st.step}: ${esc(st.title)}</span>
            <span class="farm-step-meta">${esc(st.chain)} · Gas $${st.gas_usd.toFixed(2)} · ${st.hold_days}d</span>
          </div>
          <div>${esc(st.action)}</div>
          <div class="farm-risk">Risk note: ${esc(st.risk_note)}</div>
        </div>`
      )
      .join('');

    document.getElementById('drawer-body').innerHTML = `
      <div>
        <p class="muted" style="margin:0 0 10px">${esc(row.description || 'Pre-token DeFi protocol tracked in snapshot.')}</p>
        <div class="factor-grid">
          <div class="factor-box"><div class="fl">TVL</div><div class="fv">${fmtUsd(f.tvl_usd)}</div></div>
          <div class="factor-box"><div class="fl">Category Multiple</div><div class="fv">${f.category_multiple.toFixed(4)}x (${f.category_peer_count} peers)</div></div>
          <div class="factor-box"><div class="fl">Size Weight</div><div class="fv">${f.size_weight.toFixed(4)}</div></div>
          <div class="factor-box"><div class="fl">Growth Factor</div><div class="fv">${f.growth_factor.toFixed(4)} (${f.growth_7d_pct === null ? 'N/A' : f.growth_7d_pct + '%'})</div></div>
          <div class="factor-box"><div class="fl">Maturity Factor</div><div class="fv">${f.maturity_factor.toFixed(4)} (${f.maturity_days}d)</div></div>
          <div class="factor-box"><div class="fl">Breadth Factor</div><div class="fv">${f.breadth_factor.toFixed(4)} (${f.chain_count} chains)</div></div>
        </div>
        <div class="verify-bar" style="margin-top:10px">
          Client Recomputation Check: ${fmtUsd(recomputed)} vs board.json ${fmtUsd(row.implied_value_usd)} — ${match ? 'EXACT MATCH' : 'MISMATCH'}
        </div>
      </div>

      <div>
        <h3 style="margin:0 0 8px">Closest Live-Token Comparables</h3>
        ${compsHtml}
      </div>

      <div>
        <h3 style="margin:0 0 8px">Costed 6-Step Farm Plan (${esc(row.farm_plan.recommended_chain)} · Capital $${row.farm_plan.total_capital_usd} · Total Gas $${row.farm_plan.total_gas_usd.toFixed(2)} · ${row.farm_plan.total_hold_days}d)</h3>
        ${stepsHtml}
      </div>
    `;

    drawer.classList.add('open');
    backdrop.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
  }

  function closeDrawer() {
    drawer.classList.remove('open');
    backdrop.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
  }

  document.getElementById('drawer-close').addEventListener('click', closeDrawer);
  backdrop.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
  });

  // Live Comps Table
  document.getElementById('live-tbody').innerHTML = DATA.live_tokens
    .map(
      (t) => `<tr>
        <td><strong>${esc(t.name)}</strong></td>
        <td><code>${esc(t.symbol)}</code></td>
        <td>${esc(t.category)}</td>
        <td class="num">${fmtUsd(t.tvl_usd)}</td>
        <td class="num">${fmtUsd(t.mcap_usd)}</td>
        <td class="num">${t.mcap_to_tvl.toFixed(3)}x</td>
        <td class="num">${fmtPct(t.change_7d_pct)}</td>
        <td>${esc(t.chains.slice(0, 4).join(', '))}</td>
      </tr>`
    )
    .join('');

  // Model & Backtest Tab
  document.getElementById('formula-box').textContent = DATA.methodology.formula;
  document.getElementById('methodology-notes').innerHTML = DATA.methodology.notes
    .map((n) => `<li>${esc(n)}</li>`)
    .join('');
  document.getElementById('backtest-kpis').innerHTML = `
    <div class="mini-kpi"><div class="v">${DATA.backtest.sample_size}</div><div class="l">Live Peers Tested</div></div>
    <div class="mini-kpi"><div class="v">${DATA.backtest.median_abs_pct_error}%</div><div class="l">Median Abs % Error</div></div>
    <div class="mini-kpi"><div class="v">${DATA.backtest.within_2x_pct}%</div><div class="l">Within 0.5x–2.0x</div></div>
  `;
  document.getElementById('category-tbody').innerHTML = DATA.categories
    .map(
      (c) => `<tr>
        <td><strong>${esc(c.category)}</strong></td>
        <td class="num">${c.peer_count}</td>
        <td class="num">${c.raw_median_multiple.toFixed(4)}x</td>
        <td class="num"><strong>${c.shrunk_multiple.toFixed(4)}x</strong></td>
        <td><span class="tag ${c.quality === 'High' ? 'tag-high' : c.quality === 'Medium' ? 'tag-med' : 'tag-low'}">${esc(c.quality)}</span></td>
      </tr>`
    )
    .join('');

  // Interactive Model Sandbox
  const slGrowth = document.getElementById('sl-growth');
  const slBreadth = document.getElementById('sl-breadth');
  const slMaturity = document.getElementById('sl-maturity');
  const slSize = document.getElementById('sl-size');

  function renderSandbox() {
    const gw = parseFloat(slGrowth.value);
    const bw = parseFloat(slBreadth.value);
    const mw = parseFloat(slMaturity.value);
    const sw = parseFloat(slSize.value);

    document.getElementById('val-growth').textContent = gw.toFixed(2);
    document.getElementById('val-breadth').textContent = `${(bw * 100).toFixed(1)}%`;
    document.getElementById('val-maturity').textContent = mw.toFixed(2);
    document.getElementById('val-size').textContent = sw.toFixed(2);

    const rescored = DATA.rows
      .map((r) => {
        const f = r.factors;
        const g = f.growth_7d_pct === null ? 0.97 : Math.max(0.7, Math.min(1.5, 1 + (Math.max(-50, Math.min(100, f.growth_7d_pct)) / 100) * gw));
        const b = 1 + Math.max(0, Math.min(8, f.chain_count - 1)) * bw;
        const m = 1 + (f.maturity_factor - 1) * mw;
        const sz = 1 + (f.size_weight - 1) * sw;
        const sim = Math.round(f.tvl_usd * f.category_multiple * sz * g * m * b);
        return { row: r, sim };
      })
      .sort((a, b) => b.sim - a.sim || a.row.slug.localeCompare(b.row.slug));

    document.getElementById('sandbox-tbody').innerHTML = rescored
      .slice(0, 30)
      .map((item, idx) => {
        const newRank = idx + 1;
        const delta = item.row.rank - newRank;
        const deltaHtml =
          delta > 0
            ? `<span class="pos">+${delta}</span>`
            : delta < 0
              ? `<span class="neg">${delta}</span>`
              : '<span class="muted">0</span>';
        return `<tr>
          <td class="num"><strong>${newRank}</strong></td>
          <td class="num">${item.row.rank}</td>
          <td class="num">${deltaHtml}</td>
          <td><strong>${esc(item.row.name)}</strong></td>
          <td>${esc(item.row.category)}</td>
          <td class="num">${fmtUsd(item.row.tvl_usd)}</td>
          <td class="num">${fmtUsd(item.row.implied_value_usd)}</td>
          <td class="num implied-cell">${fmtUsd(item.sim)}</td>
        </tr>`;
      })
      .join('');
  }

  [slGrowth, slBreadth, slMaturity, slSize].forEach((el) => el.addEventListener('input', renderSandbox));
  document.getElementById('reset-sandbox').addEventListener('click', () => {
    slGrowth.value = '0.45';
    slBreadth.value = '0.025';
    slMaturity.value = '1.0';
    slSize.value = '1.0';
    renderSandbox();
  });

  // Tab & Filter Listeners
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  document.querySelectorAll('.scope-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.scope-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.scope = btn.dataset.scope;
      renderRadar();
    });
  });

  document.getElementById('search-input').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderRadar();
  });
  catSel.addEventListener('change', (e) => {
    state.category = e.target.value;
    renderRadar();
  });
  chainSel.addEventListener('change', (e) => {
    state.chain = e.target.value;
    renderRadar();
  });
  document.getElementById('quality-filter').addEventListener('change', (e) => {
    state.quality = e.target.value;
    renderRadar();
  });

  document.querySelectorAll('#radar-table th.sortable').forEach((th) => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      if (state.sortKey === key) {
        state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.sortKey = key;
        state.sortDir = key === 'name' || key === 'category' || key === 'rank' ? 'asc' : 'desc';
      }
      document.querySelectorAll('#radar-table th.sortable').forEach((h) => {
        h.classList.remove('active-asc', 'active-desc');
      });
      th.classList.add(state.sortDir === 'asc' ? 'active-asc' : 'active-desc');
      renderRadar();
    });
  });

  // Expose helper for screenshot automation (tools/shoot.mjs)
  window.__RADAR_UI__ = { openDrawer, closeDrawer, setCategory: (c) => { state.category = c; catSel.value = c; renderRadar(); } };

  renderRadar();
  renderSandbox();
})();
