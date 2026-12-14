(function() {
	const cfg = window.APP_CONFIG || {};
	const boardDir = cfg.boardDir || '';

	let allSnapshots = [];
	let roadmapMilestones = [];
	let selectedSnapshotIds = new Set();
	let selectedPercentiles = new Set(['p50']);
	window.isRiskCompareMode = false;

	function esc(s) {
		return window.escRiskHtml ? window.escRiskHtml(s) : String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function cardUrl(id) {
		return window.riskCardUrl ? window.riskCardUrl(id, false) : `/modules/risk_management/board/${encodeURIComponent(boardDir)}/card/${encodeURIComponent(id)}`;
	}

	function fmtResp(r) {
		return window.formatRiskResponseCol ? window.formatRiskResponseCol(r) : (r?.mitigation_label || 'Undefined');
	}

	function nowDatetimeLocal() {
		const d = new Date();
		const pad2 = n => String(n).padStart(2, '0');
		return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
	}

	function formatEffectiveDate(dtLocal) {
		return String(dtLocal || '').trim().replace('T', ' ');
	}

	function sortSnapshotsChrono(list) {
		return [...list].sort((a, b) => {
			const da = String(a.effective_date || '');
			const db = String(b.effective_date || '');
			if (da !== db) return da.localeCompare(db);
			return String(a.created_at || '').localeCompare(String(b.created_at || ''));
		});
	}

	function updateCompareButton() {
		const cmpBtn = document.getElementById('rsim-compare-snapshots-btn');
		const saveBtn = document.getElementById('rsim-save-snapshot-btn');
		const loadBtn = document.getElementById('rsim-load-snapshot-btn');
		const runBtn = document.getElementById('rsim-run-btn');
		const count = allSnapshots.length;
		const viewingSnap = Boolean(window.isViewingLoadedSnapshot);

		if (loadBtn) {
			loadBtn.style.display = (!window.isRiskCompareMode && count >= 1) ? 'inline-flex' : 'none';
		}
		if (saveBtn) {
			saveBtn.style.display = window.isRiskCompareMode ? 'none' : '';
			saveBtn.disabled = viewingSnap;
			saveBtn.style.opacity = viewingSnap ? '0.5' : '';
			saveBtn.style.cursor = viewingSnap ? 'not-allowed' : '';
			saveBtn.title = viewingSnap ? 'Disabled while viewing a saved snapshot' : 'Save current simulation snapshot';
		}
		if (runBtn) {
			runBtn.style.display = window.isRiskCompareMode ? 'none' : '';
			runBtn.disabled = viewingSnap;
			runBtn.style.opacity = viewingSnap ? '0.5' : '';
			runBtn.style.cursor = viewingSnap ? 'not-allowed' : '';
			runBtn.title = viewingSnap ? 'Disabled while viewing a saved snapshot' : 'Run Monte Carlo simulation';
		}
		if (!cmpBtn) return;
		if (window.isRiskCompareMode) {
			cmpBtn.disabled = false;
			cmpBtn.style.opacity = '';
			cmpBtn.style.cursor = '';
			cmpBtn.textContent = '← Back to Live Report';
			cmpBtn.style.background = '#0f172a';
			cmpBtn.style.color = '#fff';
			cmpBtn.style.borderColor = '#0f172a';
			cmpBtn.title = 'Return to live Monte Carlo simulation';
		} else {
			const disabled = viewingSnap || count < 2;
			cmpBtn.disabled = disabled;
			cmpBtn.style.opacity = disabled ? '0.5' : '';
			cmpBtn.style.cursor = disabled ? 'not-allowed' : '';
			cmpBtn.textContent = `📊 Compare Snapshots (${count})`;
			cmpBtn.style.background = '#fff';
			cmpBtn.style.color = 'var(--text)';
			cmpBtn.style.borderColor = 'var(--border)';
			cmpBtn.title = viewingSnap
				? 'Disabled while viewing a saved snapshot'
				: (count < 2 ? 'Save at least 2 snapshots to compare' : 'Compare saved risk snapshots over time');
		}
	}

	window.refreshRiskSnapshotToolbar = updateCompareButton;

	window.openLoadSnapshotModal = function() {
		const dlg = document.getElementById('riskLoadSnapshotDlg');
		const listEl = document.getElementById('rload-list');
		if (!dlg || !listEl) return;
		const ordered = [...sortSnapshotsChrono(allSnapshots)].reverse();
		if (ordered.length === 0) {
			listEl.innerHTML = '<div style="color:var(--muted); font-size:0.88em;">No saved snapshots found.</div>';
		} else {
			listEl.innerHTML = ordered.map(s => {
				const adj = s.date_overridden
					? '<span style="background:#fef3c7; color:#92400e; padding:1px 6px; border-radius:4px; font-size:0.78em; font-weight:700;">Adjusted Date</span>'
					: '';
				return `<div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:10px 12px; border:1px solid var(--border); border-radius:8px; background:#fff;">
					<div style="min-width:0; flex:1;">
						<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; font-size:0.85em; font-weight:700; color:#0f172a;">
							<span>${esc(s.effective_date)}</span>${adj}
							<span style="color:var(--muted); font-weight:500; font-size:0.9em;">· ${s.classified_count ?? 0} risks</span>
						</div>
						<div style="font-size:0.83em; color:#334155; margin-top:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${esc(s.description)}">${esc(s.description)}</div>
					</div>
					<button type="button" onclick="loadSnapshotById('${esc(s.id)}')" style="padding:6px 12px; border:none; background:#0284c7; color:#fff; font-weight:700; border-radius:6px; cursor:pointer; font-size:0.82em; flex-shrink:0;">Load</button>
				</div>`;
			}).join('');
		}
		dlg.showModal();
	};

	window.loadSnapshotById = function(snapId) {
		const snap = allSnapshots.find(s => s.id === snapId);
		if (!snap) return;
		document.getElementById('riskLoadSnapshotDlg')?.close();
		if (typeof window.applyLoadedRiskSnapshot === 'function') {
			window.applyLoadedRiskSnapshot(snap);
		}
	};

	function ensureDefaultSelectedSnapshots() {
		if (selectedSnapshotIds.size >= 2) return;
		selectedSnapshotIds = new Set();
		const sorted = sortSnapshotsChrono(allSnapshots);
		sorted.slice(-2).forEach(s => selectedSnapshotIds.add(s.id));
	}

	function syncCategoryOptionsFromSnapshots() {
		const sel = document.getElementById('rsim-category-filter');
		if (!sel) return;
		const prev = sel.value || 'ALL';
		const cats = new Set();
		const live = window.getLastRiskSimData ? window.getLastRiskSimData() : null;
		Object.keys(live?.by_category || {}).forEach(c => cats.add(c));
		allSnapshots.forEach(s => {
			Object.keys(s.by_category || {}).forEach(c => cats.add(c));
		});
		const sorted = [...cats].sort((a, b) => a.localeCompare(b));
		sel.innerHTML = '<option value="ALL">All Categories</option>' +
			sorted.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
		sel.value = sorted.includes(prev) ? prev : 'ALL';
	}

	async function loadSnapshots() {
		try {
			const res = await fetch(`/modules/risk_management/api/report/snapshots/${encodeURIComponent(boardDir)}`);
			if (!res.ok) return;
			const data = await res.json();
			if (data.status === 'ok') {
				allSnapshots = sortSnapshotsChrono(data.snapshots || []);
				roadmapMilestones = data.milestones || [];
				ensureDefaultSelectedSnapshots();
				syncCategoryOptionsFromSnapshots();
				updateCompareButton();
			}
		} catch (e) {
			console.warn('Failed to load risk snapshots:', e);
		}
	}

	let modalDefaultDatetime = '';

	window.openSaveSnapshotModal = function() {
		const sim = window.getLastRiskSimData ? window.getLastRiskSimData() : null;
		if (!sim || !sim.classified_count) {
			alert('Run a Monte Carlo simulation with at least 1 classified risk before saving a snapshot.');
			return;
		}
		const dlg = document.getElementById('riskSaveSnapshotDlg');
		const descEl = document.getElementById('rsnap-desc');
		const dateEl = document.getElementById('rsnap-date');
		const hintEl = document.getElementById('rsnap-date-hint');
		if (!dlg || !descEl || !dateEl) return;

		modalDefaultDatetime = nowDatetimeLocal();
		descEl.value = '';
		descEl.style.borderColor = 'var(--border)';
		dateEl.value = modalDefaultDatetime;
		if (hintEl) {
			hintEl.textContent = 'Defaults to current execution timestamp. Overriding flags the snapshot as Adjusted Date.';
			hintEl.style.color = 'var(--muted)';
		}

		dateEl.oninput = () => {
			if (!hintEl) return;
			if (dateEl.value && dateEl.value !== modalDefaultDatetime) {
				hintEl.textContent = '⚠️ Date differs from current execution time — snapshot will be flagged as Adjusted Date.';
				hintEl.style.color = '#b45309';
			} else {
				hintEl.textContent = 'Defaults to current execution timestamp. Overriding flags the snapshot as Adjusted Date.';
				hintEl.style.color = 'var(--muted)';
			}
		};

		dlg.showModal();
		setTimeout(() => descEl.focus(), 50);
	};

	window.submitSaveRiskSnapshot = async function() {
		const sim = window.getLastRiskSimData ? window.getLastRiskSimData() : null;
		const descEl = document.getElementById('rsnap-desc');
		const dateEl = document.getElementById('rsnap-date');
		const hintEl = document.getElementById('rsnap-date-hint');
		const confirmBtn = document.getElementById('rsnap-confirm-btn');
		const dlg = document.getElementById('riskSaveSnapshotDlg');

		const description = (descEl?.value || '').trim();
		if (!description) {
			if (descEl) {
				descEl.style.borderColor = '#dc2626';
				descEl.focus();
			}
			alert('Please enter a snapshot description.');
			return;
		}
		if (descEl) descEl.style.borderColor = 'var(--border)';

		const rawDt = (dateEl?.value || modalDefaultDatetime || nowDatetimeLocal()).trim();
		const effective_date = formatEffectiveDate(rawDt);
		const date_overridden = Boolean(modalDefaultDatetime && rawDt !== modalDefaultDatetime);

		if (confirmBtn) confirmBtn.disabled = true;
		try {
			const res = await fetch(`/modules/risk_management/api/report/snapshots/${encodeURIComponent(boardDir)}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					description,
					effective_date,
					date_overridden,
					sim_data: sim
				})
			});
			const data = await res.json();
			if (!res.ok || data.status !== 'ok') {
				alert(data.message || 'Failed to save snapshot.');
				return;
			}
			allSnapshots = sortSnapshotsChrono([...allSnapshots, data.snapshot]);
			selectedSnapshotIds = new Set(sortSnapshotsChrono(allSnapshots).slice(-2).map(s => s.id));
			syncCategoryOptionsFromSnapshots();
			updateCompareButton();
			dlg?.close();
			if (window.isRiskCompareMode) {
				window.renderRiskComparison();
			}
		} catch (e) {
			alert(e.message || 'Network error while saving snapshot.');
		} finally {
			if (confirmBtn) confirmBtn.disabled = false;
			if (hintEl) hintEl.style.color = 'var(--muted)';
		}
	};

	window.toggleCompareSnapshotsMode = function() {
		if (!window.isRiskCompareMode && allSnapshots.length < 2) return;
		window.isRiskCompareMode = !window.isRiskCompareMode;
		const liveEl = document.getElementById('rsim-results');
		const cmpEl = document.getElementById('rsim-compare-view');
		const saveBtn = document.getElementById('rsim-save-snapshot-btn');
		const runBtn = document.getElementById('rsim-run-btn');
		if (liveEl) liveEl.style.display = window.isRiskCompareMode ? 'none' : 'flex';
		if (cmpEl) cmpEl.style.display = window.isRiskCompareMode ? 'flex' : 'none';
		if (saveBtn) saveBtn.style.display = window.isRiskCompareMode ? 'none' : '';
		if (runBtn) runBtn.style.display = window.isRiskCompareMode ? 'none' : '';
		updateCompareButton();
		if (window.isRiskCompareMode) {
			ensureDefaultSelectedSnapshots();
			syncCategoryOptionsFromSnapshots();
			window.renderRiskComparison();
		}
	};

	window.toggleCompareSnapshotSelection = function(snapId) {
		if (selectedSnapshotIds.has(snapId)) {
			selectedSnapshotIds.delete(snapId);
		} else {
			selectedSnapshotIds.add(snapId);
		}
		window.renderRiskComparison();
	};

	window.toggleComparePercentile = function(pctKey, checkboxEl) {
		if (selectedPercentiles.has(pctKey)) {
			if (selectedPercentiles.size <= 1) {
				if (checkboxEl) checkboxEl.checked = true;
				return;
			}
			selectedPercentiles.delete(pctKey);
		} else {
			selectedPercentiles.add(pctKey);
		}
		window.renderRiskComparison();
	};

	function getSnapStats(snap, cat) {
		const isAmt = snap.cost_mode === 'amount';
		if (cat && cat !== 'ALL') {
			const bc = snap.by_category?.[cat];
			if (!bc) {
				return {
					classified_count: 0,
					time_stats: { p50: 0, p80: 0, p90: 0, p95: 0, mean: 0 },
					cost_stats: { p50: 0, p80: 0, p90: 0, p95: 0, mean: 0 }
				};
			}
			return {
				classified_count: bc.classified_count ?? 0,
				time_stats: bc.time_stats || { p50: 0, p80: 0, p90: 0, p95: 0, mean: 0 },
				cost_stats: (isAmt ? bc.cost_amt_stats : bc.cost_pct_stats) || { p50: 0, p80: 0, p90: 0, p95: 0, mean: 0 }
			};
		}
		return {
			classified_count: snap.classified_count ?? 0,
			time_stats: snap.time_stats || { p50: 0, p80: 0, p90: 0, p95: 0, mean: 0 },
			cost_stats: (isAmt ? snap.cost_amt_stats : snap.cost_pct_stats) || { p50: 0, p80: 0, p90: 0, p95: 0, mean: 0 }
		};
	}

	function parseDateMs(isoStr) {
		const raw = String(isoStr || '').trim();
		if (!raw) return 0;
		const normalized = raw.includes(' ') ? raw.replace(' ', 'T') + ':00Z' : (raw.length === 10 ? raw + 'T00:00:00Z' : raw);
		const t = Date.parse(normalized);
		if (Number.isFinite(t)) return t;
		const fallback = Date.parse(raw.slice(0, 10) + 'T00:00:00Z');
		return Number.isFinite(fallback) ? fallback : 0;
	}

	const MILESTONE_COLORS = [
		'#9333ea', // Purple
		'#0d9488', // Teal
		'#db2777', // Pink
		'#4f46e5', // Indigo
		'#16a34a', // Emerald
		'#ca8a04', // Amber
		'#0891b2', // Cyan
		'#be123c'  // Rose
	];

	function renderFanRibbonSvg(title, snaps, metricKey, unit, color, cat) {
		const pctOrder = ['p50', 'p80', 'p95'].filter(p => selectedPercentiles.has(p));
		if (pctOrder.length === 0) pctOrder.push('p50');

		const pts = snaps.map((s, idx) => {
			const st = getSnapStats(s, cat)[metricKey] || {};
			return {
				snap: s,
				idx,
				ms: parseDateMs(s.effective_date),
				p50: Number(st.p50 || 0),
				p80: Number(st.p80 || 0),
				p95: Number(st.p95 ?? st.p90 ?? 0)
			};
		});

		const msList = pts.map(p => p.ms).filter(Boolean);
		let minMs = Math.min(...msList);
		let maxMs = Math.max(...msList);
		if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) {
			minMs = 0;
			maxMs = Math.max(1, pts.length - 1);
		}
		const sameDay = minMs === maxMs;

		const W = 560;
		const padL = 60;
		const padR = 54;
		const padB = 34;
		const plotW = W - padL - padR;

		const xForMs = (ms, idx) => {
			if (sameDay) {
				if (pts.length <= 1) return padL + plotW / 2;
				return padL + (idx / (pts.length - 1)) * plotW;
			}
			return padL + ((ms - minMs) / (maxMs - minMs)) * plotW;
		};

		// Visible milestones within date range, numbered 1..M with distinct colors
		const visibleMilestones = (!sameDay ? roadmapMilestones : [])
			.map(m => ({ m, mMs: parseDateMs(m.target_date) }))
			.filter(({ mMs }) => mMs >= minMs && mMs <= maxMs)
			.sort((a, b) => a.mMs - b.mMs)
			.map(({ m, mMs }, idx) => ({
				num: idx + 1,
				color: MILESTONE_COLORS[idx % MILESTONE_COLORS.length],
				m,
				mx: xForMs(mMs, 0)
			}));

		// Group milestones that share the same X (within 4px) so diamonds stack vertically
		const mGroups = [];
		visibleMilestones.forEach(item => {
			const last = mGroups[mGroups.length - 1];
			if (last && Math.abs(last.mx - item.mx) <= 4) {
				last.items.push(item);
			} else {
				mGroups.push({ mx: item.mx, items: [item] });
			}
		});

		const maxStack = mGroups.length ? Math.max(...mGroups.map(g => g.items.length)) : 0;
		const bandH = maxStack > 0 ? (8 + maxStack * 14) : 0;
		const pad = { top: 18 + bandH, right: padR, bottom: padB, left: padL };
		const plotH = 162;
		const H = pad.top + plotH + pad.bottom;

		let maxVal = 0;
		pts.forEach(p => {
			pctOrder.forEach(k => {
				if (p[k] > maxVal) maxVal = p[k];
			});
		});
		maxVal = maxVal > 0 ? maxVal * 1.15 : 10;
		const yForVal = (v) => pad.top + plotH - (Math.max(0, v) / maxVal) * plotH;

		// Gridlines
		const yTicks = [0, 0.25, 0.5, 0.75, 1].map(f => {
			const val = maxVal * f;
			const y = yForVal(val);
			const lbl = unit === 'd' ? `${Math.round(val)}d` : (unit === '%' ? `${Math.round(val)}%` : `${unit}${Math.round(val).toLocaleString()}`);
			return `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>
				<text x="${pad.left - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748b">${esc(lbl)}</text>`;
		}).join('');

		// Dedicated Milestone Band above pad.top + vertical dashed lines
		const milestoneSvg = mGroups.map(grp => {
			const mx = grp.mx;
			const lineCol = grp.items.length === 1 ? grp.items[0].color : '#64748b';
			const placeLeft = mx > (W - pad.right - 16);
			const badges = grp.items.map((item, sIdx) => {
				const cy = pad.top - 8 - sIdx * 14;
				const tx = placeLeft ? (mx - 7) : (mx + 7);
				const anchor = placeLeft ? 'end' : 'start';
				return `<g>
					<polygon points="${mx.toFixed(1)},${(cy - 4.5).toFixed(1)} ${(mx + 4.5).toFixed(1)},${cy.toFixed(1)} ${mx.toFixed(1)},${(cy + 4.5).toFixed(1)} ${(mx - 4.5).toFixed(1)},${cy.toFixed(1)}" fill="${item.color}" stroke="#fff" stroke-width="1"/>
					<text x="${tx.toFixed(1)}" y="${(cy + 3.2).toFixed(1)}" text-anchor="${anchor}" font-size="9" font-weight="800" fill="${item.color}">${item.num}</text>
					<title>◆${item.num} ${esc(item.m.name)} (${esc(item.m.target_date)})</title>
				</g>`;
			}).join('');
			const groupTip = grp.items.map(it => `◆${it.num} ${it.m.name} (${it.m.target_date})`).join('\n');
			return `<g>
				<line x1="${mx.toFixed(1)}" y1="${pad.top}" x2="${mx.toFixed(1)}" y2="${H - pad.bottom}" stroke="${lineCol}" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.75"><title>${esc(groupTip)}</title></line>
				${badges}
			</g>`;
		}).join('');

		// Ribbons between adjacent selected percentiles
		let ribbonsSvg = '';
		const opacities = [0.24, 0.12];
		for (let i = 0; i < pctOrder.length - 1; i++) {
			const lowK = pctOrder[i];
			const highK = pctOrder[i + 1];
			const upperCoords = pts.map((p, idx) => `${xForMs(p.ms, idx).toFixed(1)},${yForVal(p[highK]).toFixed(1)}`);
			const lowerCoords = [...pts].reverse().map((p, rIdx) => {
				const idx = pts.length - 1 - rIdx;
				return `${xForMs(p.ms, idx).toFixed(1)},${yForVal(p[lowK]).toFixed(1)}`;
			});
			const poly = [...upperCoords, ...lowerCoords].join(' ');
			ribbonsSvg += `<polygon points="${poly}" fill="${color}" opacity="${opacities[i] || 0.12}"/>`;
			const upperPath = upperCoords.map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c}`).join(' ');
			ribbonsSvg += `<path d="${upperPath}" fill="none" stroke="${color}" stroke-width="1.5" stroke-dasharray="${i === 0 ? '5 3' : '2 3'}" opacity="0.85"/>`;
		}

		// Solid line for lowest selected percentile
		const baseK = pctOrder[0];
		const basePath = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xForMs(p.ms, idx).toFixed(1)},${yForVal(p[baseK]).toFixed(1)}`).join(' ');
		const baseLineSvg = `<path d="${basePath}" fill="none" stroke="${color}" stroke-width="2.5"/>`;

		// Snapshot vertical markers, dots, and X labels
		const pointsSvg = pts.map((p, idx) => {
			const x = xForMs(p.ms, idx);
			const y = yForVal(p[baseK]);
			const fmtVal = v => unit === 'd' ? `${v}d` : (unit === '%' ? `${v}%` : `${unit}${Math.round(v).toLocaleString()}`);
			const tip = `${p.snap.effective_date}${p.snap.date_overridden ? ' (Adjusted Date)' : ''}\n${p.snap.description}\nP50: ${fmtVal(p.p50)} | P80: ${fmtVal(p.p80)} | P95: ${fmtVal(p.p95)}`;
			const adjMark = p.snap.date_overridden ? '*' : '';
			return `<g>
				<line x1="${x.toFixed(1)}" y1="${pad.top}" x2="${x.toFixed(1)}" y2="${H - pad.bottom}" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="2 2"/>
				<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="${p.snap.date_overridden ? '#f59e0b' : color}" stroke="#fff" stroke-width="1.5"/>
				<text x="${x.toFixed(1)}" y="${H - pad.bottom + 14}" text-anchor="middle" font-size="9.5" fill="#475569">${esc(p.snap.effective_date)}${adjMark}</text>
				<title>${esc(tip)}</title>
			</g>`;
		}).join('');

		const legendItems = [`<span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:14px; height:2.5px; background:${color}; display:inline-block;"></span>${baseK.toUpperCase()}</span>`];
		for (let i = 1; i < pctOrder.length; i++) {
			legendItems.push(`<span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:12px; height:10px; background:${color}; opacity:${opacities[i - 1] || 0.14}; border-top:1.5px dashed ${color}; display:inline-block;"></span>${pctOrder[i].toUpperCase()}</span>`);
		}

		const milestoneLegendHtml = visibleMilestones.length > 0 ? `
			<div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; padding-top:8px; border-top:1px solid #f1f5f9;">
				${visibleMilestones.map(it => `
					<span class="rsim-ms-pill" data-num="${it.num}" data-color="${it.color}" data-label="${esc(it.m.name)} (${esc(it.m.target_date)})" style="display:inline-flex; align-items:center; gap:4px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:999px; padding:2px 8px; font-size:0.74em; color:#334155;">
						<span style="color:${it.color}; font-weight:800;">◆${it.num}</span>
						<strong>${esc(it.m.name)}</strong>
						<span style="color:#64748b;">(${esc(it.m.target_date)})</span>
					</span>
				`).join('')}
			</div>
		` : '';

		return `
			<div class="rsim-chart-card" style="background:#fff; border:1px solid var(--border); border-radius:10px; padding:14px;">
				<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; gap:8px; flex-wrap:wrap;">
					<strong style="font-size:0.88em;">${title}</strong>
					<div style="display:flex; gap:10px; font-size:0.75em; color:#475569;">${legendItems.join('')}</div>
				</div>
				<svg viewBox="0 0 ${W} ${H}" style="width:100%; height:auto; display:block;">
					${yTicks}
					<line x1="${pad.left}" y1="${H - pad.bottom}" x2="${W - pad.right}" y2="${H - pad.bottom}" stroke="#94a3b8" stroke-width="1"/>
					${milestoneSvg}
					${ribbonsSvg}
					${baseLineSvg}
					${pointsSvg}
				</svg>
				${milestoneLegendHtml}
			</div>
		`;
	}

	function mitigationRank(r) {
		const prog = Number(r.mitigation_progress || 0);
		if (r.mitigation_status === 'Completed' || prog >= 100) return 1000 + prog;
		if (r.mitigation_status === 'In Progress' || prog > 0) return 500 + prog;
		if (r.mitigation_status === 'Planned') return 200;
		if (r.mitigation_status === 'Unlinked') return 100;
		return 0;
	}

	function deltaState(prevVal, curVal, lowerIsBetter = true) {
		if (prevVal === null || prevVal === undefined || curVal === null || curVal === undefined) return 'none';
		if (curVal === prevVal) return 'none';
		const improved = lowerIsBetter ? (curVal < prevVal) : (curVal > prevVal);
		return improved ? 'improved' : 'worsened';
	}

	function deltaCellStyle(state) {
		if (state === 'improved') return 'background:#dcfce7; color:#166534; font-weight:600;';
		if (state === 'worsened') return 'background:#fee2e2; color:#991b1b; font-weight:600;';
		return '';
	}

	function buildComparisonModel() {
		const cat = document.getElementById('rsim-category-filter')?.value || 'ALL';
		const snaps = sortSnapshotsChrono(allSnapshots.filter(s => selectedSnapshotIds.has(s.id)));
		const latestSnap = snaps[snaps.length - 1] || {};
		const cur = latestSnap.currency || '€';
		const cost_mode = latestSnap.cost_mode || 'pct';
		const isAmt = cost_mode === 'amount';

		// Union of all risks across selected snapshots (filtered by category if active)
		const riskMap = new Map();
		snaps.forEach(s => {
			(s.ranking || []).forEach(r => {
				if (cat !== 'ALL' && r.category !== cat) return;
				if (!riskMap.has(r.id)) {
					riskMap.set(r.id, { id: r.id, title: r.title, latestScore: -1 });
				}
				const meta = riskMap.get(r.id);
				meta.title = r.title || meta.title;
			});
		});

		// Sort risks by newest snapshot score desc, then fallback
		riskMap.forEach((meta, id) => {
			for (let i = snaps.length - 1; i >= 0; i--) {
				const found = (snaps[i].ranking || []).find(r => r.id === id && (cat === 'ALL' || r.category === cat));
				if (found) {
					meta.latestScore = Number(found.score || 0);
					break;
				}
			}
		});
		const orderedRisks = [...riskMap.values()].sort((a, b) => b.latestScore - a.latestScore || a.title.localeCompare(b.title));

		const rows = orderedRisks.map(meta => {
			let prevRisk = null;
			const entries = snaps.map(s => {
				const r = (s.ranking || []).find(item => item.id === meta.id && (cat === 'ALL' || item.category === cat));
				const dateLabel = s.effective_date;
				if (!r) {
					return {
						snap_id: s.id,
						date_label: dateLabel,
						date_overridden: Boolean(s.date_overridden),
						description: s.description || '',
						missing: true,
						deltas: {}
					};
				}
				const expCostVal = isAmt ? Number(r.exp_cost_amount || 0) : Number(r.exp_cost_pct || 0);
				const prevExpCostVal = prevRisk ? (isAmt ? Number(prevRisk.exp_cost_amount || 0) : Number(prevRisk.exp_cost_pct || 0)) : null;

				const deltas = prevRisk ? {
					score: deltaState(Number(prevRisk.score || 0), Number(r.score || 0), true),
					eff_prob: deltaState(Number(prevRisk.eff_prob_pct || 0), Number(r.eff_prob_pct || 0), true),
					exp_time: deltaState(Number(prevRisk.exp_time || 0), Number(r.exp_time || 0), true),
					exp_cost: deltaState(prevExpCostVal, expCostVal, true),
					mitigation: deltaState(mitigationRank(prevRisk), mitigationRank(r), false)
				} : { score: 'none', eff_prob: 'none', exp_time: 'none', exp_cost: 'none', mitigation: 'none' };

				const expCostLabel = isAmt
					? `${cur}${Math.round(r.exp_cost_amount || 0).toLocaleString()} (${r.exp_cost_pct}%)`
					: `${r.exp_cost_pct}% (${cur}${Math.round(r.exp_cost_amount || 0).toLocaleString()})`;

				prevRisk = r;
				return {
					snap_id: s.id,
					date_label: dateLabel,
					date_overridden: Boolean(s.date_overridden),
					description: s.description || '',
					missing: false,
					category: r.category,
					tier: r.tier,
					score: r.score,
					eff_prob_pct: r.eff_prob_pct,
					exp_time: r.exp_time,
					exp_cost_label: expCostLabel,
					mitigation_label: fmtResp(r),
					deltas
				};
			});
			return { id: meta.id, title: meta.title, entries };
		});

		const snapSummaries = snaps.map(s => {
			const st = getSnapStats(s, cat);
			return {
				id: s.id,
				effective_date: s.effective_date,
				date_overridden: Boolean(s.date_overridden),
				description: s.description || '',
				classified_count: st.classified_count,
				time_stats: st.time_stats,
				cost_stats: st.cost_stats
			};
		});

		return { category: cat, currency: cur, cost_mode, snaps, snapSummaries, rows };
	}

	function buildComparisonInsights(model) {
		const snaps = model.snapSummaries || [];
		if (snaps.length < 2) return [];
		const first = snaps[0];
		const last = snaps[snaps.length - 1];
		const cur = model.currency || '€';
		const isAmt = model.cost_mode === 'amount';
		const fmtC = (v) => isAmt ? `${cur}${Math.round(Math.abs(v)).toLocaleString()}` : `${Math.round(Math.abs(v) * 100) / 100}%`;
		const fmtSigned = (v, suffix = '') => `${v > 0 ? '+' : (v < 0 ? '−' : '')}${Math.round(Math.abs(v) * 100) / 100}${suffix}`;
		const fmtSignedC = (v) => `${v > 0 ? '+' : (v < 0 ? '−' : '')}${fmtC(v)}`;
		const pctStr = (diff, base) => (base > 0 ? ` (${diff > 0 ? '+' : ''}${Math.round((diff / base) * 100)}%)` : '');

		const insights = [];
		const dt50 = Number(last.time_stats?.p50 || 0) - Number(first.time_stats?.p50 || 0);
		const dc50 = Number(last.cost_stats?.p50 || 0) - Number(first.cost_stats?.p50 || 0);
		const dt80 = Number(last.time_stats?.p80 || 0) - Number(first.time_stats?.p80 || 0);
		const dc80 = Number(last.cost_stats?.p80 || 0) - Number(first.cost_stats?.p80 || 0);
		insights.push({
			title: 'Net Exposure Trajectory',
			text: `From ${first.effective_date} to ${last.effective_date}, P50 exposure shifted by ${fmtSigned(dt50, 'd')}${pctStr(dt50, first.time_stats?.p50 || 0)} and ${fmtSignedC(dc50)}${pctStr(dc50, first.cost_stats?.p50 || 0)} (P80: ${fmtSigned(dt80, 'd')}, ${fmtSignedC(dc80)}).`
		});

		let bestMover = null;
		let worstMover = null;
		let improvedCount = 0;
		let worsenedCount = 0;
		let newCount = 0;
		let mitAdvanced = 0;

		(model.rows || []).forEach(r => {
			const present = (r.entries || []).filter(e => !e.missing);
			if (r.entries?.[0]?.missing && present.length > 0) newCount++;
			if (present.length >= 2) {
				const eFirst = present[0];
				const eLast = present[present.length - 1];
				const dTime = Number(eLast.exp_time || 0) - Number(eFirst.exp_time || 0);
				const dScore = Number(eLast.score || 0) - Number(eFirst.score || 0);
				if (dTime < 0 || dScore < 0) improvedCount++;
				else if (dTime > 0 || dScore > 0) worsenedCount++;
				if (!bestMover || dTime < bestMover.dTime) bestMover = { title: r.title, id: r.id, dTime, dScore };
				if (!worstMover || dTime > worstMover.dTime) worstMover = { title: r.title, id: r.id, dTime, dScore };
			}
			if ((r.entries || []).some(e => !e.missing && e.deltas?.mitigation === 'improved')) {
				mitAdvanced++;
			}
		});

		const moverParts = [];
		if (bestMover && bestMover.dTime < 0) {
			moverParts.push(`Largest reduction: "${bestMover.title}" (#${bestMover.id}, ${fmtSigned(bestMover.dTime, 'd')})`);
		}
		if (worstMover && worstMover.dTime > 0) {
			moverParts.push(`Largest increase: "${worstMover.title}" (#${worstMover.id}, ${fmtSigned(worstMover.dTime, 'd')})`);
		}
		if (moverParts.length) {
			insights.push({ title: 'Top Movers', text: moverParts.join('; ') + '.' });
		}

		insights.push({
			title: 'Portfolio & Mitigation Progress',
			text: `${improvedCount} risk(s) reduced exposure, ${worsenedCount} increased, and ${newCount} newly appeared across the selected window. ${mitAdvanced} risk(s) advanced in mitigation completion.`
		});

		const spreadT1 = Number(first.time_stats?.p95 ?? first.time_stats?.p90 ?? 0) - Number(first.time_stats?.p50 || 0);
		const spreadT2 = Number(last.time_stats?.p95 ?? last.time_stats?.p90 ?? 0) - Number(last.time_stats?.p50 || 0);
		const dSpread = spreadT2 - spreadT1;
		const spreadDir = dSpread < -0.5 ? 'narrowed' : (dSpread > 0.5 ? 'widened' : 'remained stable');
		insights.push({
			title: 'Uncertainty Band (P50 → P95 Spread)',
			text: `Schedule tail uncertainty ${spreadDir} from ${Math.round(spreadT1 * 10) / 10}d to ${Math.round(spreadT2 * 10) / 10}d (${fmtSigned(dSpread, 'd')}).`
		});

		const adjCount = snaps.filter(s => s.date_overridden).length;
		if (adjCount > 0) {
			insights.push({
				title: 'Adjusted Date Notice',
				text: `${adjCount} of ${snaps.length} compared snapshot(s) use a manually overridden effective date (marked Adjusted / *).`
			});
		}
		return insights;
	}

	function buildComparisonGuideItems() {
		return [
			{ title: 'Percentile Fan / Ribbon Chart', text: 'The lowest selected percentile (P50 by default) is drawn as a solid line; enabling P80 and/or P95 adds shaded uncertainty bands. Narrowing bands indicate reduced schedule/cost uncertainty.' },
			{ title: 'Roadmap Milestones (◆1, ◆2, …)', text: 'Numbered colored diamonds mark active Roadmap milestone target dates falling within the snapshot timeline, with full names and dates in the legend strip below each chart.' },
			{ title: 'Evolution Grid Ordering (Oldest → Latest)', text: 'Each risk stacks its snapshots chronologically with the newest snapshot at the bottom. A dash (—) indicates the risk was not yet documented in that earlier snapshot.' },
			{ title: 'Green / Red Delta Highlighting', text: 'Cells compare each snapshot against the previous logged snapshot for that risk: Green marks improvements (lower score, probability, delay, cost, or higher mitigation progress) and Red marks regressions.' },
			{ title: 'Adjusted Date Badges', text: 'Adjusted badges (and * on chart X-axis timestamps) indicate a manually overridden snapshot date rather than the original execution timestamp.' }
		];
	}

	window.renderRiskComparison = function() {
		const container = document.getElementById('rsim-compare-view');
		if (!container) return;

		const cat = document.getElementById('rsim-category-filter')?.value || 'ALL';
		const model = buildComparisonModel();
		const snaps = model.snaps;

		const snapPillsHtml = sortSnapshotsChrono(allSnapshots).map(s => {
			const active = selectedSnapshotIds.has(s.id);
			const bg = active ? '#0284c7' : '#f8fafc';
			const fg = active ? '#fff' : '#334155';
			const bd = active ? '#0284c7' : '#cbd5e1';
			const adj = s.date_overridden ? `<span style="background:${active ? 'rgba(255,255,255,0.22)' : '#fef3c7'}; color:${active ? '#fff' : '#92400e'}; padding:1px 5px; border-radius:4px; font-size:0.78em; font-weight:700;">Adjusted Date</span>` : '';
			return `<button type="button" onclick="toggleCompareSnapshotSelection('${esc(s.id)}')" title="${esc(s.description)}" style="display:inline-flex; align-items:center; gap:6px; padding:5px 10px; border-radius:999px; border:1px solid ${bd}; background:${bg}; color:${fg}; font-size:0.8em; font-weight:600; cursor:pointer;">
				<span>${active ? '✓' : '+'} ${esc(s.effective_date)}</span>
				${adj}
				<span style="opacity:0.85; max-width:140px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(s.description)}</span>
			</button>`;
		}).join('');

		const pctControls = ['p50', 'p80', 'p95'].map(p => {
			const checked = selectedPercentiles.has(p) ? 'checked' : '';
			return `<label style="display:inline-flex; align-items:center; gap:4px; font-size:0.82em; font-weight:600; cursor:pointer;">
				<input type="checkbox" ${checked} onchange="toggleComparePercentile('${p}', this)"> ${p.toUpperCase()}
			</label>`;
		}).join('');

		if (snaps.length < 2) {
			container.innerHTML = `
				<div style="background:#fff; border:1px solid var(--border); border-radius:10px; padding:12px 16px; display:flex; flex-direction:column; gap:10px;">
					<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
						<strong style="font-size:0.9em;">Snapshots (${allSnapshots.length})</strong>
						<div style="display:flex; align-items:center; gap:12px;">Percentile Fan: ${pctControls}</div>
					</div>
					<div style="display:flex; flex-wrap:wrap; gap:8px;">${snapPillsHtml}</div>
				</div>
				<div style="background:#fff; border:1px solid var(--border); border-radius:10px; padding:28px; text-align:center; color:var(--muted);">
					Select at least 2 snapshots above to compare exposure curves and risk evolution.
				</div>
			`;
			return;
		}

		const isAmt = model.cost_mode === 'amount';
		const cUnit = isAmt ? model.currency : '%';
		const catSuffix = cat !== 'ALL' ? ` · ${esc(cat)}` : '';

		const tableRowsHtml = model.rows.map((row, rIdx) => {
			const k = row.entries.length;
			return row.entries.map((e, eIdx) => {
				const rowBg = eIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
				const riskCell = eIdx === 0
					? `<td rowspan="${k}" style="padding:8px 10px; vertical-align:top; border-right:1px solid #e2e8f0; background:#fff;">
						<div style="font-size:0.78em; color:var(--muted); margin-bottom:2px;">#${rIdx + 1}</div>
						<a href="${cardUrl(row.id)}" target="_blank" rel="noopener noreferrer" style="color:#0284c7; text-decoration:none; font-weight:700;" onmouseover="this.style.textDecoration='underline'" onmouseout="this.style.textDecoration='none'">${esc(row.title)}</a>
						<div style="color:var(--muted); font-size:0.8em;">#${esc(row.id)}</div>
					</td>`
					: '';
				const snapBadge = e.date_overridden
					? `<span style="background:#fef3c7; color:#92400e; padding:1px 5px; border-radius:4px; font-size:0.75em; font-weight:700; margin-left:4px; white-space:nowrap;">Adjusted</span>`
					: '';
				const rowBorder = eIdx === k - 1 ? 'border-bottom:2px solid #cbd5e1;' : 'border-bottom:1px solid #e2e8f0;';

				if (e.missing) {
					return `<tr style="${rowBorder} background:${rowBg};">
						${riskCell}
						<td style="padding:6px 10px; color:#94a3b8; white-space:nowrap;">—</td>
						<td style="padding:6px 10px; color:#94a3b8; white-space:nowrap;">—</td>
						<td style="padding:6px 10px; color:#94a3b8; white-space:nowrap;">—</td>
						<td style="padding:6px 10px; color:#94a3b8; white-space:nowrap;">—</td>
						<td style="padding:6px 10px; color:#94a3b8; white-space:nowrap;">—</td>
						<td style="padding:6px 10px; color:#94a3b8; white-space:nowrap;">—</td>
						<td style="padding:6px 10px; font-size:0.82em; color:#64748b; white-space:nowrap;" title="${esc(e.description)}">${esc(e.date_label)}${snapBadge}</td>
					</tr>`;
				}

				return `<tr style="${rowBorder} background:${rowBg};">
					${riskCell}
					<td style="padding:6px 10px; white-space:nowrap;">${esc(e.category)}</td>
					<td style="padding:6px 10px; white-space:nowrap; ${deltaCellStyle(e.deltas.score)}">${esc(e.tier)} (${e.score})</td>
					<td style="padding:6px 10px; white-space:nowrap; ${deltaCellStyle(e.deltas.eff_prob)}">${e.eff_prob_pct}%</td>
					<td style="padding:6px 10px; white-space:nowrap; ${deltaCellStyle(e.deltas.exp_time)}">${e.exp_time}d</td>
					<td style="padding:6px 10px; white-space:nowrap; ${deltaCellStyle(e.deltas.exp_cost)}">${esc(e.exp_cost_label)}</td>
					<td style="padding:6px 10px; white-space:nowrap; ${deltaCellStyle(e.deltas.mitigation)}">${esc(e.mitigation_label)}</td>
					<td style="padding:6px 10px; font-size:0.82em; color:#334155; white-space:nowrap;" title="${esc(e.description)}"><strong>${esc(e.date_label)}</strong>${snapBadge}<div style="color:var(--muted); font-size:0.9em; max-width:190px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(e.description)}</div></td>
				</tr>`;
			}).join('');
		}).join('');

		const insightsList = buildComparisonInsights(model);
		const guideList = buildComparisonGuideItems();
		const insightsHtml = insightsList.map(it => `<li><strong>${esc(it.title)}:</strong> ${esc(it.text)}</li>`).join('');
		const guideHtml = guideList.map(it => `<li><strong>${esc(it.title)}:</strong> ${esc(it.text)}</li>`).join('');

		container.innerHTML = `
			<div style="background:#fff; border:1px solid var(--border); border-radius:10px; padding:12px 16px; display:flex; flex-direction:column; gap:10px;">
				<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
					<strong style="font-size:0.9em;">📊 Snapshot Timeline Comparison (${snaps.length} of ${allSnapshots.length} selected)</strong>
					<div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
						<span style="font-size:0.8em; color:var(--muted);">Percentile Fan:</span>
						${pctControls}
						${roadmapMilestones.length > 0 ? `<span style="font-size:0.78em; color:#7e22ce; background:#f3e8ff; padding:2px 8px; border-radius:999px; font-weight:600;">◆ ${roadmapMilestones.length} Roadmap Milestone(s)</span>` : ''}
					</div>
				</div>
				<div style="display:flex; flex-wrap:wrap; gap:8px;">${snapPillsHtml}</div>
			</div>
			<div id="rsim-compare-charts" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap:14px;">
				${renderFanRibbonSvg(`⏱️ Schedule Delay Evolution (Days)${catSuffix}`, snaps, 'time_stats', 'd', '#0284c7', cat)}
				${renderFanRibbonSvg(`💰 Cost Exposure Evolution (${isAmt ? model.currency : '% Budget'})${catSuffix}`, snaps, 'cost_stats', cUnit, '#ea580c', cat)}
			</div>
			<div style="background:#fff; border:1px solid var(--border); border-radius:10px; padding:14px 16px;">
				<strong style="font-size:0.9em; display:block; margin-bottom:8px;">💡 Key Insights</strong>
				<ul style="margin:0; padding-left:18px; font-size:0.84em; line-height:1.5; color:#1e293b;">${insightsHtml}</ul>
			</div>
			<div style="background:#fff; border:1px solid var(--border); border-radius:10px; overflow:hidden;">
				<div style="padding:12px 16px; background:#f8fafc; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
					<strong style="font-size:0.9em;">🎯 Snapshot Evolution Grid (${model.rows.length} Risks${catSuffix})</strong>
					<span style="font-size:0.78em; color:var(--muted);">Oldest snapshot at top → Latest snapshot at bottom · <span style="background:#dcfce7; color:#166534; padding:1px 6px; border-radius:4px; font-weight:600;">Improved</span> <span style="background:#fee2e2; color:#991b1b; padding:1px 6px; border-radius:4px; font-weight:600;">Worsened</span></span>
				</div>
				<div style="overflow-x:auto;">
					<table style="width:100%; border-collapse:collapse; font-size:0.83em; text-align:left;">
						<thead style="background:#f1f5f9;">
							<tr>
								<th style="padding:8px 10px;">Risk</th>
								<th style="padding:8px 10px;">Category</th>
								<th style="padding:8px 10px;">Tier (Score)</th>
								<th style="padding:8px 10px;">Eff. Prob</th>
								<th style="padding:8px 10px;">Expected delay</th>
								<th style="padding:8px 10px;">Expected extra cost</th>
								<th style="padding:8px 10px;">Mitigation</th>
								<th style="padding:8px 10px;">Snapshot</th>
							</tr>
						</thead>
						<tbody>${tableRowsHtml || '<tr><td colspan="8" style="padding:20px; text-align:center; color:var(--muted);">No risks match the selected category across these snapshots.</td></tr>'}</tbody>
					</table>
				</div>
			</div>
			<div style="background:#fff; border:1px solid var(--border); border-radius:10px; padding:14px 16px;">
				<strong style="font-size:0.9em; display:block; margin-bottom:8px;">📖 How to Read This Report</strong>
				<ul style="margin:0; padding-left:18px; font-size:0.83em; line-height:1.5; color:#334155;">${guideHtml}</ul>
			</div>
		`;
	};

	function svgToPngDataUrl(cardEl, outW = 1120) {
		return new Promise((resolve) => {
			const svgEl = cardEl?.querySelector('svg');
			if (!svgEl) return resolve(null);
			try {
				const vb = (svgEl.getAttribute('viewBox') || '0 0 560 220').split(/\s+/).map(Number);
				const vbW = vb[2] || 560;
				const vbH = vb[3] || 220;
				const svgH = Math.round(outW * (vbH / vbW));
				const msPills = [...(cardEl.querySelectorAll('.rsim-ms-pill') || [])].map(el => ({
					num: el.getAttribute('data-num') || '',
					color: el.getAttribute('data-color') || '#9333ea',
					label: el.getAttribute('data-label') || ''
				}));
				const legendRows = msPills.length ? Math.ceil(msPills.length / 2) : 0;
				const footerH = legendRows ? (18 + legendRows * 28) : 0;

				const clone = svgEl.cloneNode(true);
				clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
				clone.setAttribute('width', String(outW));
				clone.setAttribute('height', String(svgH));
				const xml = new XMLSerializer().serializeToString(clone);
				const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
				const url = URL.createObjectURL(blob);
				const img = new Image();
				img.onload = () => {
					const canvas = document.createElement('canvas');
					canvas.width = outW;
					canvas.height = svgH + footerH;
					const ctx = canvas.getContext('2d');
					ctx.fillStyle = '#ffffff';
					ctx.fillRect(0, 0, canvas.width, canvas.height);
					ctx.drawImage(img, 0, 0, outW, svgH);
					if (msPills.length) {
						ctx.strokeStyle = '#e2e8f0';
						ctx.lineWidth = 1.5;
						ctx.beginPath();
						ctx.moveTo(24, svgH + 6);
						ctx.lineTo(outW - 24, svgH + 6);
						ctx.stroke();
						ctx.font = 'bold 18px system-ui, -apple-system, Segoe UI, sans-serif';
						msPills.forEach((p, idx) => {
							const col = idx % 2;
							const row = Math.floor(idx / 2);
							const x = 24 + col * ((outW - 48) / 2);
							const y = svgH + 30 + row * 28;
							ctx.fillStyle = p.color;
							ctx.fillText(`◆${p.num}`, x, y);
							ctx.fillStyle = '#334155';
							ctx.fillText(p.label, x + 36, y);
						});
					}
					URL.revokeObjectURL(url);
					resolve(canvas.toDataURL('image/png'));
				};
				img.onerror = () => {
					URL.revokeObjectURL(url);
					resolve(null);
				};
				img.src = url;
			} catch (_) {
				resolve(null);
			}
		});
	}

	async function captureCompareChartPngs() {
		const cards = document.querySelectorAll('#rsim-compare-charts .rsim-chart-card');
		const time_png = cards[0] ? await svgToPngDataUrl(cards[0]) : null;
		const cost_png = cards[1] ? await svgToPngDataUrl(cards[1]) : null;
		return { time_png, cost_png };
	}

	window.exportRiskComparison = async function(format = 'md') {
		const model = buildComparisonModel();
		if (model.snaps.length < 2) {
			alert('Select at least 2 snapshots to export comparison.');
			return;
		}
		const isAmt = model.cost_mode === 'amount';
		const cur = model.currency;

		const insightsList = buildComparisonInsights(model);
		const guideList = buildComparisonGuideItems();

		if (format === 'docx' || format === 'pptx') {
			try {
				const chart_images = await captureCompareChartPngs();
				const res = await fetch(`/modules/risk_management/api/report/export/${encodeURIComponent(boardDir)}`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						format,
						origin: window.location.origin,
						comparison_data: {
							category: model.category,
							currency: cur,
							cost_mode: model.cost_mode,
							chart_images,
							snapshots: model.snapSummaries,
							rows: model.rows,
							insights: insightsList,
							guide: guideList
						}
					})
				});
				if (!res.ok) {
					const err = await res.json().catch(() => ({}));
					alert(err.message || `Failed to export ${format.toUpperCase()}`);
					return;
				}
				const blob = await res.blob();
				const disp = res.headers.get('Content-Disposition') || '';
				const m = disp.match(/filename="?([^"]+)"?/);
				const filename = m ? m[1] : `${boardDir}_Risk_Comparison.${format}`;
				const url = URL.createObjectURL(blob);
				const a = document.createElement('a');
				a.href = url;
				a.download = filename;
				a.click();
				URL.revokeObjectURL(url);
			} catch (e) {
				alert('Export failed: ' + e.message);
			}
			return;
		}

		if (format === 'md') {
			const safeBoard = boardDir.replace(/[^a-zA-Z0-9_-]/g, '_');
			const pngName = `${safeBoard}_Risk_Comparison_charts.png`;
			const chart_images = await captureCompareChartPngs();
			const combinedPng = typeof window.combineRiskPngsSideBySide === 'function'
				? await window.combineRiskPngsSideBySide(chart_images.time_png, chart_images.cost_png)
				: null;
			if (combinedPng) {
				const aImg = document.createElement('a');
				aImg.href = combinedPng;
				aImg.download = pngName;
				aImg.click();
			}

			const mdDelta = (txt, state) => {
				if (state === 'improved') return `<span style="background-color:#dcfce7;color:#166534;padding:1px 4px;border-radius:3px;font-weight:600;">${txt}</span>`;
				if (state === 'worsened') return `<span style="background-color:#fee2e2;color:#991b1b;padding:1px 4px;border-radius:3px;font-weight:600;">${txt}</span>`;
				return txt;
			};

			const lines = [
				`# ${boardDir} — Risk Snapshot Comparison`,
				`**Category:** ${model.category === 'ALL' ? 'All Categories' : model.category} · **Snapshots:** ${model.snaps.length}`,
				...(combinedPng ? ['', `![Evolution Charts](${pngName})`] : []),
				'',
				'## Key Insights',
				...insightsList.map(i => `- **${i.title}:** ${i.text}`),
				'',
				`## Snapshot Evolution Grid (Oldest → Latest)`,
				`| Risk | Category | Tier (Score) | Eff. Prob | Delay | Cost | Mitigation | Snapshot |`,
				`|---|---|---|---|---|---|---|---|`
			];
			model.rows.forEach(r => {
				const absUrl = window.riskCardUrl ? window.riskCardUrl(r.id, true) : `${window.location.origin}${cardUrl(r.id)}`;
				const riskLink = `[${r.title}](${absUrl}) (#${r.id})`;
				r.entries.forEach((e, idx) => {
					const rCol = idx === 0 ? riskLink : '';
					const snapLabel = `${e.date_label}${e.date_overridden ? ' [Adjusted]' : ''}`;
					if (e.missing) {
						lines.push(`| ${rCol} | — | — | — | — | — | — | ${snapLabel} |`);
					} else {
						const d = e.deltas || {};
						lines.push(`| ${rCol} | ${e.category} | ${mdDelta(`${e.tier} (${e.score})`, d.score)} | ${mdDelta(`${e.eff_prob_pct}%`, d.eff_prob)} | ${mdDelta(`${e.exp_time}d`, d.exp_time)} | ${mdDelta(e.exp_cost_label, d.exp_cost)} | ${mdDelta(e.mitigation_label, d.mitigation)} | ${snapLabel} |`);
					}
				});
			});
			lines.push('', '## How to Read This Report', ...guideList.map(i => `- **${i.title}:** ${i.text}`));
			const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = `${safeBoard}_Risk_Comparison.md`;
			a.click();
			URL.revokeObjectURL(url);
			return;
		}

		if (format === 'pdf') {
			const chartsHtml = document.getElementById('rsim-compare-charts')?.innerHTML || '';
			const win = window.open('', '_blank');
			if (!win) { alert('Allow popups to export PDF'); return; }
			const tableRows = model.rows.map(r => {
				const k = r.entries.length;
				const absUrl = window.riskCardUrl ? window.riskCardUrl(r.id, true) : `${window.location.origin}${cardUrl(r.id)}`;
				return r.entries.map((e, i) => {
					const rowBg = i % 2 === 1 ? '#f8fafc' : '#ffffff';
					const rowBorder = i === k - 1 ? 'border-bottom:2px solid #94a3b8;' : '';
					const rCell = i === 0 ? `<td rowspan="${k}" style="font-weight:700; vertical-align:top; background:#fff;"><a href="${esc(absUrl)}" target="_blank" rel="noopener noreferrer" style="color:#0284c7; text-decoration:none;">${esc(r.title)}</a> <span style="color:#64748b; font-weight:400;">#${esc(r.id)}</span></td>` : '';
					const adjTag = e.date_overridden ? ' <span style="background:#fef3c7;color:#92400e;padding:1px 4px;border-radius:3px;font-size:9px;font-weight:700;">Adjusted</span>' : '';
					if (e.missing) {
						return `<tr style="background:${rowBg}; ${rowBorder}">${rCell}<td class="nw">—</td><td class="nw">—</td><td class="nw">—</td><td class="nw">—</td><td class="nw">—</td><td class="nw">—</td><td class="nw">${esc(e.date_label)}${adjTag}</td></tr>`;
					}
					return `<tr style="background:${rowBg}; ${rowBorder}">${rCell}<td class="nw">${esc(e.category)}</td><td class="nw" style="${deltaCellStyle(e.deltas.score)}">${esc(e.tier)} (${e.score})</td><td class="nw" style="${deltaCellStyle(e.deltas.eff_prob)}">${e.eff_prob_pct}%</td><td class="nw" style="${deltaCellStyle(e.deltas.exp_time)}">${e.exp_time}d</td><td class="nw" style="${deltaCellStyle(e.deltas.exp_cost)}">${esc(e.exp_cost_label)}</td><td class="nw" style="${deltaCellStyle(e.deltas.mitigation)}">${esc(e.mitigation_label)}</td><td class="nw">${esc(e.date_label)}${adjTag}</td></tr>`;
				}).join('');
			}).join('');

			const insPdfHtml = insightsList.map(i => `<li><strong>${esc(i.title)}:</strong> ${esc(i.text)}</li>`).join('');
			const guidePdfHtml = guideList.map(i => `<li><strong>${esc(i.title)}:</strong> ${esc(i.text)}</li>`).join('');
			win.document.write(`<!DOCTYPE html><html><head><title>${esc(boardDir)} Risk Comparison</title>
				<style>
					@page { size: landscape; margin: 10mm; }
					* { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; box-sizing: border-box; }
					body { font-family: system-ui, sans-serif; padding: 14px; color: #0f172a; }
					table { width: 100%; border-collapse: collapse; font-size: 10px; margin-top: 10px; table-layout: auto; }
					thead { display: table-header-group; }
					tr { break-inside: avoid; page-break-inside: avoid; }
					th, td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; }
					th { background: #f1f5f9; white-space: nowrap; }
					td.nw { white-space: nowrap; }
					.charts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 10px 0; }
					.box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; margin-top: 10px; background: #fff; font-size: 10.5px; break-inside: avoid; }
					.box ul { margin: 4px 0 0; padding-left: 16px; line-height: 1.45; }
				</style>
				</head><body>
				<h2 style="margin:0 0 4px;">${esc(boardDir)} — Risk Snapshot Comparison</h2>
				<div style="color:#64748b;font-size:11px;">Category: ${esc(model.category === 'ALL' ? 'All Categories' : model.category)} · ${model.snaps.length} Snapshots</div>
				<div class="charts">${chartsHtml}</div>
				<div class="box"><strong>💡 Key Insights</strong><ul>${insPdfHtml}</ul></div>
				<table><thead><tr><th>Risk</th><th>Category</th><th>Tier (Score)</th><th>Eff. Prob</th><th>Delay</th><th>Cost</th><th>Mitigation</th><th>Snapshot</th></tr></thead><tbody>${tableRows}</tbody></table>
				<div class="box"><strong>📖 How to Read This Report</strong><ul>${guidePdfHtml}</ul></div>
				</body></html>`);
			win.document.close();
			setTimeout(() => win.print(), 350);
		}
	};

	document.addEventListener('DOMContentLoaded', loadSnapshots);
})();
