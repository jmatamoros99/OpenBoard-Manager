(function() {
	const cfg = window.APP_CONFIG || {};
	const boardDir = cfg.boardDir || '';
	let lastSimData = null;
	let liveSimBackup = null;
	let loadedSnapshotMeta = null;

	function escHtml(s) {
		return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function riskCardUrl(cardId, absolute = false) {
		const path = `/modules/risk_management/board/${encodeURIComponent(boardDir)}/card/${encodeURIComponent(cardId)}`;
		return absolute ? `${window.location.origin}${path}` : path;
	}

	function renderSimHistogram(title, stats, unit, color) {
		const bins = stats?.bins || [];
		const maxCnt = Math.max(1, ...bins.map(b => b.count || 0));
		const bars = bins.map(b => {
			const h = Math.max(4, Math.round(((b.count || 0) / maxCnt) * 76));
			const lbl = b.label !== undefined ? b.label : `${b.start}–${b.end}`;
			return `<div title="${lbl}${unit}: ${b.count} runs" style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:flex-end; height:86px;">
				<div style="width:100%; height:${h}px; background:${color}; border-radius:3px 3px 0 0; opacity:0.85;"></div>
			</div>`;
		}).join('');
		return `
			<div style="background:#fff; border:1px solid var(--border); border-radius:10px; padding:14px;">
				<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; gap:8px; flex-wrap:wrap;">
					<strong style="font-size:0.88em;">${title}</strong>
					<span style="font-size:0.78em; color:var(--muted);">Mean: <b>${stats.mean}${unit}</b> · P50: <b>${stats.p50}${unit}</b> · P80: <b>${stats.p80}${unit}</b> · P95: <b>${stats.p95}${unit}</b></span>
				</div>
				<div style="display:flex; gap:3px; align-items:flex-end; border-bottom:1px solid #cbd5e1; padding-bottom:2px;">${bars}</div>
			</div>
		`;
	}

	function buildSimInsights(d) {
		const cur = d.currency || '€';
		const isAmt = d.cost_mode === 'amount';
		const ranking = d.ranking || [];
		const insights = [];

		if (ranking.length > 0) {
			const totalExpT = ranking.reduce((s, r) => s + (r.exp_time || 0), 0);
			const totalExpC = ranking.reduce((s, r) => s + (isAmt ? (r.exp_cost_amount || 0) : (r.exp_cost_pct || 0)), 0);
			const top = ranking[0];
			const topN = ranking.slice(0, Math.min(3, ranking.length));
			const topNT = topN.reduce((s, r) => s + (r.exp_time || 0), 0);
			const topNC = topN.reduce((s, r) => s + (isAmt ? (r.exp_cost_amount || 0) : (r.exp_cost_pct || 0)), 0);
			const shareT = totalExpT > 0 ? Math.round((topNT / totalExpT) * 100) : 0;
			const shareC = totalExpC > 0 ? Math.round((topNC / totalExpC) * 100) : 0;
			const topCostStr = isAmt ? `${cur}${Math.round(top.exp_cost_amount).toLocaleString()} (${top.exp_cost_pct}%)` : `${top.exp_cost_pct}%`;
			insights.push({
				title: 'Top Exposure Drivers',
				text: `#1 "${top.title}" (#${top.id}, ${top.tier}, ${top.eff_prob_pct}% prob) contributes ${top.exp_time}d and ${topCostStr}. Top ${topN.length} risks account for ${shareT}% of expected delay and ${shareC}% of expected cost.`
			});
		}

		const highRisks = ranking.filter(r => r.tier === 'High' || r.tier === 'Med Hi');
		const reqMit = ranking.filter(r => r.mitigation_status !== 'Not Required');
		const activeMit = reqMit.filter(r => r.mitigation_progress > 0);
		if (highRisks.length > 0 && reqMit.length === 0) {
			insights.push({
				title: 'Mitigation Action Needed',
				text: `${highRisks.length} High / Med Hi risk(s) currently have no mitigation required or linked. Marking top drivers as "Requires Mitigation" and linking parent-board cards will reduce effective probability as progress advances.`
			});
		} else if (reqMit.length > 0) {
			insights.push({
				title: 'Mitigation Coverage',
				text: `${reqMit.length} of ${ranking.length} classified risks require mitigation; ${activeMit.length} have active remediation progress > 0% (${d.apply_mitigation ? 'factored into this simulation' : 'currently excluded from simulation'}).`
			});
		}

		const unlinkedMit = reqMit.filter(r => r.mitigation_status === 'Unlinked' || r.mitigation_status === 'Missing');
		if (unlinkedMit.length > 0) {
			const ids = unlinkedMit.map(r => `#${r.id}`).join(', ');
			insights.push({
				title: '⚠️ Unlinked Mitigation Warning',
				text: `${unlinkedMit.length} risk(s) set to Avoid, Mitigate, or Transfer have no active action card linked (${ids}) and are simulated at 100% of their inherent probability.`
			});
		}

		if (d.avoided_count > 0) {
			insights.push({
				title: 'Avoided Risks Excluded',
				text: `${d.avoided_count} classified risk(s) have completed their Risk Avoid card (100%) and are excluded from exposure calculations.`
			});
		}

		const cStats = isAmt ? d.cost_amt_stats : d.cost_pct_stats;
		const gapT = Math.max(0, Math.round((d.time_stats.p80 - d.time_stats.p50) * 10) / 10);
		const gapC = Math.max(0, Math.round((cStats.p80 - cStats.p50) * 10) / 10);
		const gapCStr = isAmt ? `${cur}${Math.round(gapC).toLocaleString()}` : `${gapC}%`;
		insights.push({
			title: 'Contingency Buffer (P50 → P80)',
			text: `Moving from a 50% baseline (P50) to an 80% confidence reserve (P80) requires an additional +${gapT}d schedule buffer and +${gapCStr} cost reserve.`
		});

		if (d.project_budget > 0) {
			insights.push({
				title: 'Budget Anchor',
				text: `Cost % and currency figures are anchored to a configured Project Budget of ${cur}${Math.round(d.project_budget).toLocaleString()}.`
			});
		}
		return insights;
	}

	function buildReadingGuideItems() {
		return [
			{ title: 'P50 (Median Exposure)', text: '50% of simulated outcomes fall at or below this level. Represents the expected baseline impact without extra contingency.' },
			{ title: 'P80 Contingency', text: '80% of simulated outcomes fall at or below this level. Recommended benchmark for setting schedule and budget contingency reserves.' },
			{ title: 'P95 Worst-Case', text: '95% of simulated outcomes fall at or below this level (1-in-20 tail scenario). Useful for executive stress-testing.' },
			{ title: 'Distribution Histograms', text: 'Tallest bars show the most likely outcome cluster near the Mean/P50; bars to the right show compounding multi-risk scenarios.' },
			{ title: 'Criticality Ranking', text: 'Ranks risks by Weighted Score and Expected Impact (Eff. Prob × Time/Cost). Focus mitigation on the top rows first.' },
			{ title: 'Mitigation & Residual Risk', text: 'When "Factor in Mitigation Progress" is enabled, linked parent-board mitigation cards reduce each risk\'s effective probability as completion % rises (eff_prob = base_prob × (1 − 0.8 × progress), retaining a 20% residual floor at 100% completion). Impact magnitudes and main-matrix KPIs remain inherent; toggle the checkbox to compare Inherent vs. Residual exposure.' },
			{ title: 'Risk Response Strategies', text: 'Avoid requires a Risk Avoid card (cancelling the requirement) and still counts 100% until that card reaches 100% completion. Accept (default) counts 100% with no action card. Mitigate (Risk Mitigation card) and Transfer (Risk Transfer card) reduce effective probability as card progress advances.' }
		];
	}

	function formatResponseCol(r) {
		const strat = String(r.response_strategy || 'accept');
		const label = strat.charAt(0).toUpperCase() + strat.slice(1);
		if (strat === 'avoid' || strat === 'mitigate' || strat === 'transfer') {
			return `${label} · ${r.mitigation_status}${r.mitigation_progress ? ` (${r.mitigation_progress}%)` : ''}`;
		}
		if (r.mitigation_progress > 0) {
			return `${label} · ${r.mitigation_status || 'In Progress'} (${r.mitigation_progress}%)`;
		}
		return label;
	}

	function populateCategoryFilter(data) {
		const sel = document.getElementById('rsim-category-filter');
		if (!sel) return;
		const prev = sel.value || 'ALL';
		const cats = Object.keys(data?.by_category || {}).sort((a, b) => a.localeCompare(b));
		sel.innerHTML = '<option value="ALL">All Categories</option>' +
			cats.map(c => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
		if (cats.includes(prev)) sel.value = prev;
		else sel.value = 'ALL';
	}

	function getActiveSimViewData() {
		if (!lastSimData) return null;
		const selCat = document.getElementById('rsim-category-filter')?.value || 'ALL';
		if (selCat === 'ALL' || !lastSimData.by_category || !lastSimData.by_category[selCat]) {
			return lastSimData;
		}
		const catData = lastSimData.by_category[selCat];
		return {
			...lastSimData,
			selected_category: selCat,
			classified_count: catData.classified_count ?? 0,
			time_stats: catData.time_stats || lastSimData.time_stats,
			cost_pct_stats: catData.cost_pct_stats || lastSimData.cost_pct_stats,
			cost_amt_stats: catData.cost_amt_stats || lastSimData.cost_amt_stats,
			ranking: (lastSimData.ranking || []).filter(r => r.category === selCat)
		};
	}

	function renderLiveRiskReport() {
		const out = document.getElementById('rsim-results');
		if (!out || !lastSimData) return;

		if (lastSimData.classified_count === 0) {
			out.innerHTML = '<div style="background:#fff; border:1px solid var(--border); border-radius:10px; padding:28px; text-align:center; color:var(--muted);">Classify at least one risk on the <a href="/modules/risk_management/matrix/' + encodeURIComponent(boardDir) + '">5x5 Risk Matrix</a> to run Monte Carlo simulations.</div>';
			return;
		}

		const data = getActiveSimViewData();
		const cur = data.currency || '€';
		const isAmt = data.cost_mode === 'amount';
		const cStats = isAmt ? data.cost_amt_stats : data.cost_pct_stats;
		const cUnit = isAmt ? ` ${cur}` : '%';

		const rows = (data.ranking || []).map((r, i) => `
			<tr style="border-bottom:1px solid #e2e8f0;">
				<td style="padding:8px 10px;">${i + 1}</td>
				<td style="padding:8px 10px;"><a href="${riskCardUrl(r.id)}" target="_blank" rel="noopener noreferrer" style="color:#0284c7; text-decoration:none; font-weight:700;" onmouseover="this.style.textDecoration='underline'" onmouseout="this.style.textDecoration='none'">${escHtml(r.title)}</a> <span style="color:var(--muted); font-size:0.85em;">#${escHtml(r.id)}</span></td>
				<td style="padding:8px 10px;">${escHtml(r.category)}</td>
				<td style="padding:8px 10px; font-weight:700;">${escHtml(r.tier)} (${r.score})</td>
				<td style="padding:8px 10px;">${r.eff_prob_pct}%</td>
				<td style="padding:8px 10px;">${r.exp_time}d</td>
				<td style="padding:8px 10px;">${isAmt ? `${cur}${Math.round(r.exp_cost_amount).toLocaleString()} (${r.exp_cost_pct}%)` : `${r.exp_cost_pct}% (${cur}${Math.round(r.exp_cost_amount).toLocaleString()})`}</td>
				<td style="padding:8px 10px;">${escHtml(formatResponseCol(r))}</td>
			</tr>
		`).join('');

		const insightsHtml = buildSimInsights(data).map(item =>
			`<li><strong>${escHtml(item.title)}:</strong> ${escHtml(item.text)}</li>`
		).join('');
		const guideHtml = buildReadingGuideItems().map(item =>
			`<li><strong>${escHtml(item.title)}:</strong> ${escHtml(item.text)}</li>`
		).join('');

		const catBadge = data.selected_category ? ` · ${escHtml(data.selected_category)}` : '';
		const snapBanner = loadedSnapshotMeta ? `
			<div style="background:#eff6ff; border:1px solid #93c5fd; border-radius:10px; padding:10px 14px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
				<div style="font-size:0.86em; color:#1e3a8a;">
					<strong>📂 Viewing Snapshot:</strong> ${escHtml(loadedSnapshotMeta.effective_date)}
					${loadedSnapshotMeta.date_overridden ? '<span style="background:#fef3c7; color:#92400e; padding:1px 6px; border-radius:4px; font-size:0.85em; font-weight:700; margin-left:4px;">Adjusted Date</span>' : ''}
					— <span>${escHtml(loadedSnapshotMeta.description)}</span>
				</div>
				<button type="button" onclick="exitRiskSnapshotView()" class="rr-btn" style="background:#0f172a; color:#fff; border-color:#0f172a;">← Back to Live Report</button>
			</div>
		` : '';

		out.innerHTML = `
			${snapBanner}
			<div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:12px;">
				<div style="background:#f0f9ff; border:1px solid #bae6fd; border-radius:10px; padding:12px 14px;">
					<div style="font-size:0.76em; color:#0369a1; font-weight:700;">P50 (MEDIAN) EXPOSURE</div>
					<div style="font-size:1.25em; font-weight:800; color:#0f172a; margin-top:2px;">⏱️ ${data.time_stats.p50}d &nbsp;|&nbsp; 💰 ${isAmt ? `${cur}${Math.round(cStats.p50).toLocaleString()}` : `${cStats.p50}%`}</div>
				</div>
				<div style="background:#fefce8; border:1px solid #fde047; border-radius:10px; padding:12px 14px;">
					<div style="font-size:0.76em; color:#854d0e; font-weight:700;">P80 CONTINGENCY</div>
					<div style="font-size:1.25em; font-weight:800; color:#0f172a; margin-top:2px;">⏱️ ${data.time_stats.p80}d &nbsp;|&nbsp; 💰 ${isAmt ? `${cur}${Math.round(cStats.p80).toLocaleString()}` : `${cStats.p80}%`}</div>
				</div>
				<div style="background:#fef2f2; border:1px solid #fecaca; border-radius:10px; padding:12px 14px;">
					<div style="font-size:0.76em; color:#991b1b; font-weight:700;">P95 WORST-CASE</div>
					<div style="font-size:1.25em; font-weight:800; color:#0f172a; margin-top:2px;">⏱️ ${data.time_stats.p95}d &nbsp;|&nbsp; 💰 ${isAmt ? `${cur}${Math.round(cStats.p95).toLocaleString()}` : `${cStats.p95}%`}</div>
				</div>
			</div>
			<div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap:14px;">
				${renderSimHistogram(`⏱️ Schedule Delay Distribution (Days)${catBadge}`, data.time_stats, 'd', '#0284c7')}
				${renderSimHistogram(`💰 Cost Exposure Distribution (${isAmt ? cur : '% Budget'})${catBadge}`, cStats, cUnit, '#ea580c')}
			</div>
			<div style="background:#fff; border:1px solid var(--border); border-radius:10px; padding:14px 16px;">
				<strong style="font-size:0.9em; display:block; margin-bottom:8px;">💡 Key Insights</strong>
				<ul style="margin:0; padding-left:18px; font-size:0.84em; line-height:1.5; color:#1e293b;">${insightsHtml}</ul>
			</div>
			<div style="background:#fff; border:1px solid var(--border); border-radius:10px; overflow:hidden;">
				<div style="padding:12px 16px; background:#f8fafc; border-bottom:1px solid var(--border); font-weight:700; font-size:0.9em;">🎯 Time vs. Cost Criticality Ranking (${data.classified_count} Classified Risks${catBadge})</div>
				<div style="overflow-x:auto;">
					<table style="width:100%; border-collapse:collapse; font-size:0.84em; text-align:left;">
						<thead style="background:#f1f5f9;">
							<tr>
								<th style="padding:8px 10px;">#</th>
								<th style="padding:8px 10px;">Risk</th>
								<th style="padding:8px 10px;">Category</th>
								<th style="padding:8px 10px;">Tier (Score)</th>
								<th style="padding:8px 10px;">Eff. Prob</th>
								<th style="padding:8px 10px;">Expected delay</th>
								<th style="padding:8px 10px;">Expected extra cost</th>
								<th style="padding:8px 10px;">Mitigation</th>
							</tr>
						</thead>
						<tbody>${rows}</tbody>
					</table>
				</div>
			</div>
			<div style="background:#fff; border:1px solid var(--border); border-radius:10px; padding:14px 16px;">
				<strong style="font-size:0.9em; display:block; margin-bottom:8px;">📖 How to Read This Report</strong>
				<ul style="margin:0; padding-left:18px; font-size:0.83em; line-height:1.5; color:#334155;">${guideHtml}</ul>
			</div>
		`;
	}

	window.onRiskCategoryFilterChange = function() {
		if (window.isRiskCompareMode && typeof window.renderRiskComparison === 'function') {
			window.renderRiskComparison();
		} else {
			renderLiveRiskReport();
		}
	};

	window.getLastRiskSimData = () => lastSimData;
	window.formatRiskResponseCol = formatResponseCol;
	window.riskCardUrl = riskCardUrl;
	window.escRiskHtml = escHtml;

	window.applyLoadedRiskSnapshot = function(snap) {
		if (!snap) return;
		if (!loadedSnapshotMeta && lastSimData) {
			liveSimBackup = lastSimData;
		}
		loadedSnapshotMeta = snap;
		lastSimData = snap;
		window.isViewingLoadedSnapshot = true;
		populateCategoryFilter(snap);
		renderLiveRiskReport();
		if (typeof window.refreshRiskSnapshotToolbar === 'function') {
			window.refreshRiskSnapshotToolbar();
		}
	};

	window.exitRiskSnapshotView = function() {
		loadedSnapshotMeta = null;
		window.isViewingLoadedSnapshot = false;
		if (typeof window.refreshRiskSnapshotToolbar === 'function') {
			window.refreshRiskSnapshotToolbar();
		}
		if (liveSimBackup) {
			lastSimData = liveSimBackup;
			liveSimBackup = null;
			populateCategoryFilter(lastSimData);
			renderLiveRiskReport();
		} else {
			window.runRiskSimulation();
		}
	};

	window.runRiskSimulation = async function() {
		const out = document.getElementById('rsim-results');
		if (!out) return;
		const iterations = parseInt(document.getElementById('rsim-iterations')?.value || '3000', 10);
		const applyMit = Boolean(document.getElementById('rsim-apply-mitigation')?.checked);
		out.innerHTML = '<div style="color:var(--muted); font-size:0.9em;">Running Monte Carlo simulation...</div>';

		const res = await fetch(`/modules/risk_management/api/simulate/${encodeURIComponent(boardDir)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ iterations, apply_mitigation: applyMit })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			out.innerHTML = `<div style="color:#dc2626;">${escHtml(data.message || 'Simulation failed')}</div>`;
			return;
		}
		lastSimData = data;
		populateCategoryFilter(data);
		renderLiveRiskReport();
	};

	window.toggleRiskExportMenu = function(e) {
		if (e) e.stopPropagation();
		const menu = document.getElementById('rsim-export-menu');
		if (!menu) return;
		menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
	};

	document.addEventListener('click', (e) => {
		const menu = document.getElementById('rsim-export-menu');
		const btn = document.getElementById('rsim-export-btn');
		if (menu && menu.style.display === 'block' && !menu.contains(e.target) && (!btn || !btn.contains(e.target))) {
			menu.style.display = 'none';
		}
	});

	function renderHistogramToPngDataUrl(title, stats, unit, color) {
		try {
			const W = 1120;
			const H = 340;
			const canvas = document.createElement('canvas');
			canvas.width = W;
			canvas.height = H;
			const ctx = canvas.getContext('2d');
			ctx.fillStyle = '#ffffff';
			ctx.fillRect(0, 0, W, H);

			ctx.fillStyle = '#0f172a';
			ctx.font = 'bold 26px system-ui, -apple-system, Segoe UI, sans-serif';
			ctx.fillText(title, 24, 40);

			ctx.fillStyle = '#475569';
			ctx.font = '20px system-ui, -apple-system, Segoe UI, sans-serif';
			const sub = `Mean: ${stats?.mean ?? 0}${unit}  ·  P50: ${stats?.p50 ?? 0}${unit}  ·  P80: ${stats?.p80 ?? 0}${unit}  ·  P95: ${stats?.p95 ?? 0}${unit}`;
			ctx.fillText(sub, 24, 74);

			const bins = stats?.bins || [];
			const maxCnt = Math.max(1, ...bins.map(b => b.count || 0));
			const padL = 24, padR = 24, topY = 98, botY = H - 24;
			const plotW = W - padL - padR;
			const plotH = botY - topY;
			const gap = 8;
			const n = Math.max(1, bins.length);
			const barW = Math.max(6, (plotW - gap * (n - 1)) / n);

			ctx.fillStyle = color;
			ctx.globalAlpha = 0.88;
			bins.forEach((b, i) => {
				const h = Math.max(8, Math.round(((b.count || 0) / maxCnt) * (plotH - 6)));
				const x = padL + i * (barW + gap);
				const y = botY - h;
				const r = Math.min(6, barW / 3, h / 2);
				ctx.beginPath();
				ctx.moveTo(x + r, y);
				ctx.lineTo(x + barW - r, y);
				ctx.quadraticCurveTo(x + barW, y, x + barW, y + r);
				ctx.lineTo(x + barW, botY);
				ctx.lineTo(x, botY);
				ctx.lineTo(x, y + r);
				ctx.quadraticCurveTo(x, y, x + r, y);
				ctx.closePath();
				ctx.fill();
			});
			ctx.globalAlpha = 1.0;

			ctx.strokeStyle = '#cbd5e1';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.moveTo(padL, botY);
			ctx.lineTo(W - padR, botY);
			ctx.stroke();

			return canvas.toDataURL('image/png');
		} catch (_) {
			return null;
		}
	}

	function combinePngDataUrlsSideBySide(url1, url2) {
		return new Promise((resolve) => {
			if (!url1 && !url2) return resolve(null);
			const loadImg = (u) => new Promise((res) => {
				if (!u) return res(null);
				const im = new Image();
				im.onload = () => res(im);
				im.onerror = () => res(null);
				im.src = u;
			});
			Promise.all([loadImg(url1), loadImg(url2)]).then(([im1, im2]) => {
				if (!im1 && !im2) return resolve(null);
				const gap = 36;
				const pad = 16;
				const w1 = im1 ? im1.width : 0;
				const h1 = im1 ? im1.height : 0;
				const w2 = im2 ? im2.width : 0;
				const h2 = im2 ? im2.height : 0;
				const totalW = pad * 2 + w1 + (im1 && im2 ? gap : 0) + w2;
				const totalH = pad * 2 + Math.max(h1, h2);
				const canvas = document.createElement('canvas');
				canvas.width = totalW;
				canvas.height = totalH;
				const ctx = canvas.getContext('2d');
				ctx.fillStyle = '#ffffff';
				ctx.fillRect(0, 0, totalW, totalH);
				if (im1) ctx.drawImage(im1, pad, pad);
				if (im2) ctx.drawImage(im2, pad + (im1 ? w1 + gap : 0), pad);
				resolve(canvas.toDataURL('image/png'));
			});
		});
	}

	window.combineRiskPngsSideBySide = combinePngDataUrlsSideBySide;

	window.exportRiskReport = async function(format = 'md') {
		const menu = document.getElementById('rsim-export-menu');
		if (menu) menu.style.display = 'none';
		if (window.isRiskCompareMode && typeof window.exportRiskComparison === 'function') {
			return window.exportRiskComparison(format);
		}
		if (!lastSimData) return;
		const d = getActiveSimViewData();
		const cur = d.currency || '€';

		if (format === 'docx' || format === 'pptx') {
			const isAmt = d.cost_mode === 'amount';
			const cStats = isAmt ? d.cost_amt_stats : d.cost_pct_stats;
			const cUnit = isAmt ? ` ${cur}` : '%';
			const catSuffix = d.selected_category ? ` · ${d.selected_category}` : '';
			const chart_images = {
				time_png: renderHistogramToPngDataUrl(`Schedule Delay Distribution (Days)${catSuffix}`, d.time_stats, 'd', '#0284c7'),
				cost_png: renderHistogramToPngDataUrl(`Cost Exposure Distribution (${isAmt ? cur : '% Budget'})${catSuffix}`, cStats, cUnit, '#ea580c')
			};
			const res = await fetch(`/modules/risk_management/api/report/export/${encodeURIComponent(boardDir)}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					format,
					origin: window.location.origin,
					sim_data: { ...d, chart_images },
					insights: buildSimInsights(d),
					guide: buildReadingGuideItems()
				})
			});
			if (!res.ok) {
				if (typeof showInlineToast === 'function') showInlineToast(`Failed to export ${format.toUpperCase()}`, 'error');
				return;
			}
			const blob = await res.blob();
			const a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = `risk-report-${boardDir}.${format}`;
			a.click();
			URL.revokeObjectURL(a.href);
			return;
		}

		if (format === 'pdf') {
			const isAmt = d.cost_mode === 'amount';
			const cStats = isAmt ? d.cost_amt_stats : d.cost_pct_stats;
			const cUnit = isAmt ? ` ${cur}` : '%';
			const rowsHtml = (d.ranking || []).map((r, i) => `
				<tr>
					<td>${i + 1}</td>
					<td><a href="${riskCardUrl(r.id, true)}" target="_blank" rel="noopener noreferrer" style="color:#0284c7; text-decoration:none; font-weight:700;">${escHtml(r.title)}</a> <span style="color:#64748b;">#${escHtml(r.id)}</span></td>
					<td>${escHtml(r.category)}</td>
					<td><strong>${escHtml(r.tier)}</strong> (${r.score})</td>
					<td>${r.eff_prob_pct}%</td>
					<td>${r.exp_time}d</td>
					<td>${isAmt ? `${cur}${Math.round(r.exp_cost_amount).toLocaleString()} (${r.exp_cost_pct}%)` : `${r.exp_cost_pct}% (${cur}${Math.round(r.exp_cost_amount).toLocaleString()})`}</td>
					<td>${escHtml(formatResponseCol(r))}</td>
				</tr>`).join('');

			const win = window.open('', '_blank', 'width=960,height=780');
			if (!win) {
				if (typeof showInlineToast === 'function') showInlineToast('Please allow pop-ups to export PDF', 'error');
				return;
			}
			win.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Risk Report — ${escHtml(boardDir)}</title>
			<style>
				@page { size: A4; margin: 14mm; }
				* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
				body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; margin: 0; padding: 20px; font-size: 12px; }
				h1 { margin: 0 0 4px 0; font-size: 18px; }
				.sub { color: #64748b; margin-bottom: 14px; font-size: 11px; }
				.cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 14px; }
				.card { border-radius: 8px; padding: 10px; border: 1px solid #cbd5e1; }
				.hists { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
				table { width: 100%; border-collapse: collapse; font-size: 11px; }
				th, td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; }
				th { background: #f1f5f9; font-weight: 700; }
			</style></head><body>
			<h1>Risk Management Simulation &amp; Criticality Report — ${escHtml(boardDir)}</h1>
			<div class="sub">Iterations: ${d.iterations} · Mitigation Reduction: ${d.apply_mitigation ? 'Enabled' : 'Disabled'} · Classified Risks: ${d.classified_count} · Generated: ${new Date().toLocaleString()}</div>
			<div class="cards">
				<div class="card" style="background:#f0f9ff; border-color:#bae6fd;"><div style="font-size:10px;color:#0369a1;font-weight:700;">P50 (MEDIAN) EXPOSURE</div><div style="font-size:14px;font-weight:800;">⏱️ ${d.time_stats.p50}d | 💰 ${isAmt ? `${cur}${Math.round(cStats.p50).toLocaleString()}` : `${cStats.p50}%`}</div></div>
				<div class="card" style="background:#fefce8; border-color:#fde047;"><div style="font-size:10px;color:#854d0e;font-weight:700;">P80 CONTINGENCY</div><div style="font-size:14px;font-weight:800;">⏱️ ${d.time_stats.p80}d | 💰 ${isAmt ? `${cur}${Math.round(cStats.p80).toLocaleString()}` : `${cStats.p80}%`}</div></div>
				<div class="card" style="background:#fef2f2; border-color:#fecaca;"><div style="font-size:10px;color:#991b1b;font-weight:700;">P95 WORST-CASE</div><div style="font-size:14px;font-weight:800;">⏱️ ${d.time_stats.p95}d | 💰 ${isAmt ? `${cur}${Math.round(cStats.p95).toLocaleString()}` : `${cStats.p95}%`}</div></div>
			</div>
			<div class="hists">
				${renderSimHistogram('⏱️ Schedule Delay Distribution (Days)', d.time_stats, 'd', '#0284c7')}
				${renderSimHistogram(`💰 Cost Exposure Distribution (${isAmt ? cur : '% Budget'})`, cStats, cUnit, '#ea580c')}
			</div>
			<div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:10px 12px; margin-bottom:14px;">
				<h2 style="font-size:13px;margin:0 0 6px 0;">💡 Key Insights</h2>
				<ul style="margin:0;padding-left:18px;font-size:11px;line-height:1.45;">${buildSimInsights(d).map(i => `<li><strong>${escHtml(i.title)}:</strong> ${escHtml(i.text)}</li>`).join('')}</ul>
			</div>
			<h2 style="font-size:14px;margin:0 0 8px 0;">🎯 Time vs. Cost Criticality Ranking</h2>
			<table><thead><tr><th>#</th><th>Risk</th><th>Category</th><th>Tier (Score)</th><th>Eff. Prob</th><th>Expected delay</th><th>Expected extra cost</th><th>Mitigation</th></tr></thead><tbody>${rowsHtml}</tbody></table>
			<div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:10px 12px; margin-top:14px;">
				<h2 style="font-size:13px;margin:0 0 6px 0;">📖 How to Read This Report</h2>
				<ul style="margin:0;padding-left:18px;font-size:11px;line-height:1.45;">${buildReadingGuideItems().map(i => `<li><strong>${escHtml(i.title)}:</strong> ${escHtml(i.text)}</li>`).join('')}</ul>
			</div>
			<script>window.onload = () => { setTimeout(() => { window.print(); }, 250); };<\/script>
			</body></html>`);
			win.document.close();
			return;
		}

		const isAmt = d.cost_mode === 'amount';
		const cStats = isAmt ? d.cost_amt_stats : d.cost_pct_stats;
		const cUnit = isAmt ? ` ${cur}` : '%';
		const catSuffix = d.selected_category ? ` · ${d.selected_category}` : '';
		const safeBoard = boardDir.replace(/[^a-zA-Z0-9_-]/g, '_');
		const pngName = `risk-report-${safeBoard}-charts.png`;
		const tPng = renderHistogramToPngDataUrl(`Schedule Delay Distribution (Days)${catSuffix}`, d.time_stats, 'd', '#0284c7');
		const cPng = renderHistogramToPngDataUrl(`Cost Exposure Distribution (${isAmt ? cur : '% Budget'})${catSuffix}`, cStats, cUnit, '#ea580c');
		const combinedPng = await combinePngDataUrlsSideBySide(tPng, cPng);
		if (combinedPng) {
			const aImg = document.createElement('a');
			aImg.href = combinedPng;
			aImg.download = pngName;
			aImg.click();
		}

		const lines = [
			`# Risk Management Report — ${boardDir}`,
			`- Iterations: ${d.iterations} (Mitigation reduction: ${d.apply_mitigation ? 'Enabled' : 'Disabled'})`,
			`- Classified Risks: ${d.classified_count}${catSuffix}`,
			`- Schedule Delay (Days): Mean=${d.time_stats.mean}d, P50=${d.time_stats.p50}d, P80=${d.time_stats.p80}d, P95=${d.time_stats.p95}d`,
			`- Cost Exposure (% Budget): Mean=${d.cost_pct_stats.mean}%, P50=${d.cost_pct_stats.p50}%, P80=${d.cost_pct_stats.p80}%, P95=${d.cost_pct_stats.p95}%`,
			`- Cost Exposure (${cur}): Mean=${cur}${d.cost_amt_stats.mean}, P50=${cur}${d.cost_amt_stats.p50}, P80=${cur}${d.cost_amt_stats.p80}, P95=${cur}${d.cost_amt_stats.p95}`,
			...(combinedPng ? ['', `![Distribution Charts](${pngName})`] : []),
			'',
			'## Key Insights',
			...buildSimInsights(d).map(i => `- **${i.title}:** ${i.text}`),
			'',
			'## Criticality Ranking',
			'| # | ID | Risk | Category | Tier | Score | Eff. Prob | Expected delay | Expected extra cost % | Expected extra cost Amt | Mitigation |',
			'|---|---|---|---|---|---|---|---|---|---|---|',
			...(d.ranking || []).map((r, i) => `| ${i + 1} | [#${r.id}](${riskCardUrl(r.id, true)}) | [${r.title}](${riskCardUrl(r.id, true)}) | ${r.category} | ${r.tier} | ${r.score} | ${r.eff_prob_pct}% | ${r.exp_time}d | ${r.exp_cost_pct}% | ${cur}${r.exp_cost_amount} | ${formatResponseCol(r)} |`),
			'',
			'## How to Read This Report',
			...buildReadingGuideItems().map(i => `- **${i.title}:** ${i.text}`)
		];
		const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = `risk-report-${boardDir}.md`;
		a.click();
		URL.revokeObjectURL(a.href);
	};

	document.addEventListener('DOMContentLoaded', () => {
		window.runRiskSimulation();

		const origSaveWeights = window.saveRiskWeights;
		if (typeof origSaveWeights === 'function') {
			window.saveRiskWeights = async function() {
				await origSaveWeights();
				await window.runRiskSimulation();
			};
		}
	});
})();
