/* Dashboard views use the cockpit's shared API client, formatters and router. */
const LINES = {
  AUTO:'Auto', PROPERTY:'Property', MEDICAL:'Medical',
  COMMERCIAL_GENERAL:'Commercial', WORKERS_COMP:'Workers’ comp'
};
const TIERS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
const PILLARS = Object.keys(PILLAR_TINT);
const totalOf = counts => Object.values(counts).reduce((sum, n) => sum + n, 0);
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const folderIcon = icon('M3 7V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 10h18');
const refreshIcon = icon('M20 11a8 8 0 1 0-2 6M20 4v7h-7');
const arrowIcon = icon('M6 18 18 6M6 6h12v12');
const amountIcon = icon('M16.5 7.5C15 4 8 4 8 8s8 3 8 7-7 5-9 1M12 3v18');
const chevronIcon = icon('m9 6 6 6-6 6');

function reviewClaims({tier='ALL', pillar='', line='', status='ALL', search=''} = {}) {
  Object.assign(State.claims, {tier, pillar, line, status, search, scenario:'', page:0, sortKey:null});
  if(location.hash === '#/claims') route();
  else nav('/claims');
}

function overviewTotals({total_claims, entities, indicators, financials, investigation_statuses, claim_statuses}) {
  const active = Object.entries(investigation_statuses)
    .reduce((n, [status, count]) => n + (status.startsWith('CLOSED_') ? 0 : count), 0);
  const money = n => n >= 1e6 ? `$${(n/1e6).toFixed(2)}M` : fmtCompact(n);
  const metrics = [
    [I.layers, 'Total claims', fmtNum(total_claims), `${fmtNum(entities.claimants)} claimants`, 'var(--plum)'],
    [amountIcon, 'Claimed amount', money(financials.total_claimed_dollars), `${money(financials.total_approved_dollars)} approved`, 'var(--sage)'],
    [I.nodesI, 'Fraud indicators', fmtNum(indicators.total_persisted), `${fmtNum(entities.relationship_edges)} relationships`, 'var(--gold)'],
    [folderIcon, 'SIU cases', fmtNum(entities.investigations), `${fmtNum(active)} active · ${fmtNum(claim_statuses.SIU_HOLD||0)} claims on hold`, '#b69ffc']
  ];
  return `<dl class="totals">${metrics.map(([svg, label, value, note, color]) => `
    <div class="card metric" style="--accent:${color}">
      <dt><span>${svg}</span>${label}</dt>
      <dd>${value}</dd><dd class="metric-note">${note}</dd>
    </div>`).join('')}</dl>`;
}

function riskDistribution({risk_tiers: counts, total_claims: total}) {
  const percent = key => (counts[key] || 0) / (total || 1) * 100;
  let offset = 0;
  const arcs = TIERS.map(key => {
    const share = percent(key);
    const arc = `<circle cx="100" cy="100" r="79" pathLength="100" stroke="${riskColor(key)}"
      stroke-dasharray="${share} ${100-share}" stroke-dashoffset="${-offset}" data-arc="${key}"/>`;
    offset += share;
    return share ? arc : '';
  }).join('');
  return `<section class="card risk-card">
    <div class="card-h"><h2>Risk distribution</h2><span class="hint">By claim</span></div>
    <div class="risk-content">
      <div class="ring" aria-hidden="true">
        <svg viewBox="0 0 200 200" fill="none">
          <circle cx="100" cy="100" r="96" stroke="var(--line-strong)" pathLength="100" stroke-dasharray=".19 .81" stroke-width="4"/>
          <g transform="rotate(-90 100 100)" stroke-width="21">${arcs}</g>
          <circle cx="100" cy="100" r="64" stroke="var(--line)"/>
        </svg>
        <div><strong>${fmtNum(total)}</strong><span>Claims</span></div>
      </div>
      <div class="risk-list">${TIERS.map(key => `
        <button data-tier="${key}" style="--accent:${riskColor(key)}" onclick="reviewClaims({tier:'${key}'})">
          <i></i>${titleCase(key)}<b>${fmtNum(counts[key] || 0)}</b><span>${+percent(key).toFixed(2)}%</span>${chevronIcon}
        </button>`).join('')}
      </div>
    </div>
    <div class="panel-caption">${I.warning} ${fmtNum((counts.CRITICAL||0)+(counts.HIGH||0))} claims rated high or critical</div>
  </section>`;
}

// A common scale on both sides keeps ribbon thickness proportional to the
// finding count. Extra space goes between groups, never into a small flow.
function indicatorFlow({by_pillar_and_line: matrix, total_persisted: total}) {
  if(!total) return renderEmptyRaw('No indicators recorded','There are no findings to compare.');
  const values = (pillar, line) => matrix[pillar]?.[line] || 0;
  const lines = Object.keys(LINES);
  const positions = (keys, amount) => {
    let y = 0;
    return Object.fromEntries(keys.map(key => {
      const count = amount(key);
      const height = 164 * count / total;
      const item = {y, height, count, next:y};
      y += height + 56 / (keys.length - 1);
      return [key, item];
    }));
  };
  const left = positions(PILLARS, key => totalOf(matrix[key] || {}));
  const right = positions(lines, line => PILLARS.reduce((sum,p) => sum+values(p,line),0));
  const label = ([key,{y, height, count}], source) => `
    <button class="endpoint" data-${source?'pillar':'line'}="${key}"
      style="top:${100*(y+height/2)/220}%;--accent:${PILLAR_TINT[key] || 'var(--ink-2)'}">
      ${source?titleCase(key):LINES[key]}<b>${fmtNum(count)}</b>
    </button>`;
  const ribbons = [];
  for(const p of PILLARS) for(const l of lines) {
    const n = values(p,l);
    if(!n) continue;
    const width = 164*n/total;
    const a = left[p].next + width/2, b = right[l].next + width/2;
    left[p].next += width;
    right[l].next += width;
    const path = `M0 ${a} C185 ${a} 215 ${b} 400 ${b}`;
    ribbons.push(`<g data-pillar="${p}" data-line="${l}" data-count="${n}" class="ribbon" stroke="${PILLAR_TINT[p]}">
      <path d="${path}" stroke-width="${width}" opacity=".49"/>
      <path d="${path}" stroke-width=".8" opacity=".9"/>
      <path class="thread" d="${path}" pathLength="100" stroke-width="1.25"/>
    </g>`);
  }
  const caps = (items,x) => Object.entries(items).map(([key,r])=>
    `<rect x="${x}" y="${r.y}" width="5" height="${r.height}" rx="1.8" fill="${PILLAR_TINT[key]||'#becbdc'}"/>`).join('');
  return `<section class="card flow-card">
    <div class="card-h"><h2>Indicator flow</h2><div class="switch" role="group" aria-label="Indicator view">
      <button aria-pressed="true" data-mode="flow">Flow</button>
      <button aria-pressed="false" data-mode="table">Table</button>
    </div></div>
    <div class="flow-body">
      <div class="axis"><span>Indicator pillar</span><span>Business line</span></div>
      <div class="flow-grid">
        <div>${Object.entries(left).map(row=>label(row,true)).join('')}</div>
        <svg viewBox="-4 -1 408 222" preserveAspectRatio="none" fill="none" aria-hidden="true">
          ${ribbons.join('')}${caps(left,-3)}${caps(right,398)}
        </svg>
        <div>${Object.entries(right).map(row=>label(row,false)).join('')}</div>
      </div>
    </div>
    <div class="tbl-wrap flow-table" hidden>
      <table class="tbl"><thead><tr><th>Line</th>${PILLARS.map(p=>`<th>${titleCase(p)}</th>`).join('')}</tr></thead>
        <tbody>${lines.map(l=>`<tr><th scope="row">${LINES[l]}</th>
          ${PILLARS.map(p=>`<td><button data-pillar="${p}" data-line="${l}" data-count="${values(p,l)}" style="color:${PILLAR_TINT[p]}">${fmtNum(values(p,l))}</button></td>`).join('')}
        </tr>`).join('')}</tbody>
      </table>
    </div>
    <div class="panel-caption" id="flow-caption"></div>
  </section>`;
}

function connectCharts(root) {
  const flow = $('.flow-card',root);
  if(flow) {
    const caption = $('#flow-caption',flow);
    const highlight = el => {
      const {pillar, line, count} = el?.dataset || {};
      for(const link of $$('.ribbon', flow)) {
        const match = (!pillar || link.dataset.pillar===pillar) && (!line || link.dataset.line===line);
        link.classList.toggle('muted-flow', !match);
        link.classList.toggle('lit-flow', !!el && match);
      }
      caption.textContent = !el ? 'Select a flow or table value to review matching claims.' :
        [titleCase(pillar), LINES[line], count && fmtNum(count)+' indicators', 'View claims →'].filter(Boolean).join('  ·  ');
    };
    highlight(null);
    for(const el of $$('[data-pillar], [data-line]',flow)) {
      el.addEventListener('pointerenter',()=>highlight(el));
      el.addEventListener('pointerleave',()=>highlight(null));
      el.addEventListener('focus',()=>highlight(el));
      el.addEventListener('blur',()=>highlight(null));
      el.addEventListener('click',()=>reviewClaims(el.dataset));
    }
    for(const button of $$('[data-mode]', flow)) button.onclick = () => {
      const table = button.dataset.mode==='table';
      for(const b of $$('[data-mode]', flow)) b.setAttribute('aria-pressed',String(b===button));
      $('.flow-body',flow).hidden = table;
      $('.flow-table',flow).hidden = !table;
      highlight(null);
    };
  }
  for(const button of $$('[data-tier]', root)) {
    const show = active => {
      for(const arc of $$('[data-arc]',root)) arc.classList.toggle('muted-flow',active && arc.dataset.arc!==button.dataset.tier);
    };
    for(const event of ['pointerenter','focus']) button.addEventListener(event,()=>show(true));
    for(const event of ['pointerleave','blur']) button.addEventListener(event,()=>show(false));
  }
}

function priorityClaims(rows) {
  return `<section class="card priorities">
    <div class="card-h"><h2>Highest-risk claims</h2>
      <button class="jump" onclick="reviewClaims()">All claims ${I.arrowR}</button></div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>Claim ID</th><th>Claimant</th><th class="numcell">Claimed</th><th class="numcell">IEF score</th><th>Risk</th><th aria-label="Network"></th></tr></thead>
      <tbody>${rows.map(c=>`<tr>
        <td><a class="mono" href="#/claims/${esc(c.claim_id)}">${esc(c.claim_id)}</a></td>
        <td>${esc(c.claimant_name)}</td><td class="numcell">${fmtMoney(c.claimed_amount_dollars)}</td>
        <td class="numcell">${Number(c.latest_ief_score).toFixed(2)}</td><td>${riskBadge(c.latest_risk_tier)}</td>
        <td><a class="jump" href="#/network/${esc(c.claim_id)}" title="Explore network for ${esc(c.claim_id)}" aria-label="Network for ${esc(c.claim_id)}">${I.nodesI}</a></td>
      </tr>`).join('')}</tbody>
    </table></div>
  </section>`;
}

function caseQueue(rows) {
  return `<section class="card">
    <div class="card-h"><h2>Open cases</h2><a class="jump" href="#/cases">All cases ${I.arrowR}</a></div>
    ${rows.length ? rows.map(i=>`<a class="case-link" href="#/cases/${esc(i.investigation_id)}">
      <span class="folder">${folderIcon}</span>
      <span class="file-name">${esc(i.investigation_id)}<small>${esc(i.primary_claim_id)} · ${fmtCompact(i.estimated_exposure_dollars)}</small></span>
      ${statusBadge(i.priority)}${chevronIcon}
    </a>`).join('') : renderEmptyRaw('No open cases','Open a case from a claim dossier.')}
  </section>`;
}

function ledger({financials: fin, entities, tip_event_hash: tip, dataset_baseline: baseline},health) {
  const totals = [['claimed','Claimed'],['payout_cap','Payout cap'],['approved','Approved'],
    ['disbursed','Disbursed'],['clawed_back','Clawed back'],['net_paid','Net paid']];
  const digest = (label,value) => value ? `<dd class="hash">${esc(value)}
    <button class="copy-btn" data-copy="${esc(value)}" aria-label="Copy ${label}"
     onclick="copyText(this.dataset.copy,'${label}')">${I.copy}Copy</button></dd>` : '<dd>Unavailable</dd>';
  return `<section class="card ledger-panel">
    <div class="card-h"><h2>Financial ledger</h2><span class="hint">USD</span></div>
    <div class="ledger">${totals.map(([key,name])=>`<div>
      <div class="l-label">${name}</div><div class="l-val">${fmtMoney(fin['total_'+key+'_dollars'])}</div></div>`).join('')}</div>
    </section>
    <details class="card integrity" id="integrity"><summary>System integrity <span class="hint">${fmtNum(entities.immutable_events)} events</span></summary>
      <dl class="card-b">
        <div class="fld"><dt>Baseline</dt><dd>${esc(baseline)}</dd></div>
        <div class="fld"><dt>Schema</dt><dd>${health ? esc(health.details) : 'Health check unavailable'}</dd></div>
        <div class="fld"><dt>Schema digest</dt>${digest('schema digest',health?.schema_digest)}</div>
        <div class="fld"><dt>Chain tip</dt>${digest('chain tip',tip)}</div>
      </dl>
    </details>`;
}

let overviewRequest = 0;
async function renderOverview() {
  const T = sesToken, request = ++overviewRequest;
  const root = $('#view-overview');
  root.innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Special Investigation Unit</div><h1 id="ov-h">Investigation overview</h1></div>
      <div class="head-meta">
        <span class="dataset-label">${I.layers}Synthetic data</span>
        <button class="btn btn-ghost refresh" aria-label="Refresh overview" title="Refresh overview" onclick="renderOverview()">${refreshIcon}</button>
        <button class="btn btn-primary" onclick="reviewClaims()">Review claims ${I.arrowR}</button>
      </div>
    </div><div id="ov-body">${renderLoading('Reading the portfolio.')}</div>`;
  const [dash, claims, cases] = await Promise.all([
    loadGlobal(), api('/claims?limit=5').catch(e=>e), api('/investigations?status=OPEN&limit=4').catch(e=>e)
  ]);
  if(T!==sesToken || request!==overviewRequest) return;
  const body = $('#ov-body');
  if(!dash) {
    body.innerHTML = renderError('Could not load the portfolio. Check the local API connection.', 'renderOverview');
    return;
  }
  body.innerHTML = overviewTotals(dash) + `<div class="overview-grid">
    ${indicatorFlow(dash.indicators)}
    ${riskDistribution(dash)}
    ${claims instanceof Error ? renderError(claims,'renderOverview') : priorityClaims(claims.items)}
    ${cases instanceof Error ? renderError(cases,'renderOverview') : caseQueue(cases.items)}
    ${ledger(dash, State.health)}
  </div>`;
  connectCharts(root);
}
