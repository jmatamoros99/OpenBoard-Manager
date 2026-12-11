// -------------------------------------------------
// ---- Interactive 5x5 Risk Matrix Controller -----
// -------------------------------------------------

(function() {
	let riskConfig = window.APP_CONFIG?.riskConfig || {};
	let riskCards = window.APP_CONFIG?.riskCards || [];
	const boardDir = window.APP_CONFIG?.boardDir || '';
	let matrixSession = window.APP_CONFIG?.matrixSession || { status: 'locked', coordinator: '', active_card_id: '', votes: {}, version: 1 };
	let draggedCardId = null;
	let activeDetailCardId = null;
	let pendingMatrixVote = null;
	let lastScrolledActiveId = '';
	let pollTimer = null;

	const USER_STORAGE_KEY = 'ob_risk_user';
	if (!localStorage.getItem(USER_STORAGE_KEY) && localStorage.getItem('ob_risk_response_user')) {
		localStorage.setItem(USER_STORAGE_KEY, localStorage.getItem('ob_risk_response_user'));
	}
	let currentUser = localStorage.getItem(USER_STORAGE_KEY) || '';
	const AVATAR_COLORS = ['#0284c7', '#7c3aed', '#db2777', '#059669', '#d97706', '#dc2626', '#0d9488'];

	function avatarColor(name) {
		let h = 0;
		for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
		return AVATAR_COLORS[h % AVATAR_COLORS.length];
	}

	function initials(name) {
		const parts = String(name || '?').trim().split(/\s+/);
		if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
		return String(name || '?').slice(0, 2).toUpperCase();
	}

	function isLaunched() {
		return matrixSession.status === 'launched';
	}

	function isCoordinator() {
		return Boolean(isLaunched() && currentUser && matrixSession.coordinator && currentUser === matrixSession.coordinator);
	}

	function lkLabel(lvl) {
		const obj = (riskConfig.likelihood_levels || []).find(l => Number(l.level) === Number(lvl));
		return obj ? `${lvl} · ${obj.label}` : `L${lvl}`;
	}

	function impLabel(lvl) {
		const obj = (riskConfig.impact_levels || []).find(i => Number(i.level) === Number(lvl));
		return obj ? `${lvl} · ${obj.label}` : `I${lvl}`;
	}

	function updateHeaderUI() {
		const statusPill = document.getElementById('rm-status-pill');
		const coordPill = document.getElementById('rm-coord-pill');
		const launchBtn = document.getElementById('rm-launch-btn');
		const lockBtn = document.getElementById('rm-lock-btn');
		const userLabel = document.getElementById('rm-user-name-label');

		if (userLabel) userLabel.textContent = currentUser || 'Guest';
		if (!statusPill) return;

		if (isLaunched()) {
			statusPill.textContent = '🚀 Launched';
			statusPill.className = 'rr-pill rr-pill-launched';
			coordPill.style.display = 'inline-flex';
			coordPill.textContent = `👑 Coordinator: ${matrixSession.coordinator || '—'}`;
			launchBtn.style.display = 'none';
			lockBtn.style.display = isCoordinator() ? 'inline-flex' : 'none';
		} else {
			statusPill.textContent = '🔒 Locked';
			statusPill.className = 'rr-pill rr-pill-locked';
			coordPill.style.display = matrixSession.coordinator ? 'inline-flex' : 'none';
			coordPill.textContent = `👑 Last Coordinator: ${matrixSession.coordinator || '—'}`;
			launchBtn.style.display = currentUser ? 'inline-flex' : 'none';
			launchBtn.textContent = matrixSession.coordinator ? '🔄 Re-launch Session' : '🚀 Launch Session';
			lockBtn.style.display = 'none';
		}
	}

	window.openMatrixNameGate = function() {
		const gate = document.getElementById('rm-name-gate');
		const inp = document.getElementById('rm-name-input');
		if (!gate || !inp) return;
		inp.value = currentUser;
		gate.style.display = 'flex';
		inp.focus();
	};

	window.confirmMatrixUserName = function() {
		const inp = document.getElementById('rm-name-input');
		const gate = document.getElementById('rm-name-gate');
		const name = (inp?.value || '').trim();
		if (!name) {
			alert('Please enter your name.');
			return;
		}
		currentUser = name;
		localStorage.setItem(USER_STORAGE_KEY, name);
		if (gate) gate.style.display = 'none';
		updateHeaderUI();
		renderAll();
	};

	window.launchOrRelaunchMatrixSession = async function() {
		if (!currentUser) {
			window.openMatrixNameGate();
			return;
		}
		const res = await fetch(`/modules/risk_management/api/matrix-session/${encodeURIComponent(boardDir)}/launch`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Could not launch session.');
			return;
		}
		matrixSession = data.session;
		updateHeaderUI();
		renderAll();
	};

	window.lockMatrixSession = async function() {
		const res = await fetch(`/modules/risk_management/api/matrix-session/${encodeURIComponent(boardDir)}/lock`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Could not lock session.');
			return;
		}
		matrixSession = data.session;
		updateHeaderUI();
		renderAll();
	};

	async function highlightMatrixCard(cardId) {
		const res = await fetch(`/modules/risk_management/api/matrix-session/${encodeURIComponent(boardDir)}/highlight`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, card_id: cardId })
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			matrixSession = data.session;
			renderAll();
		}
	}

	function isDarkColor(hex) {
		const c = String(hex || '').replace('#', '');
		if (c.length < 6) return false;
		const r = parseInt(c.slice(0, 2), 16);
		const g = parseInt(c.slice(2, 4), 16);
		const b = parseInt(c.slice(4, 6), 16);
		return (r * 0.299 + g * 0.587 + b * 0.114) < 145;
	}

	const STRATEGY_INFO = {
		undefined: '<strong>Undefined:</strong> Response strategy has not been finalized yet (counts 100% exposure in calculations until Avoid, Mitigate, Transfer, or Accept is chosen).',
		avoid: '<strong>Avoid:</strong> Eliminate the risk by cancelling or changing the requirement causing it (requires a <em>Risk Avoid</em> card; continues counting until 100% completed). <em>Example: Dropping a risky product feature or skipping a high-hazard task.</em>',
		mitigate: '<strong>Mitigate:</strong> Lower the chance of the risk happening or shrink its damage if it does (requires a <em>Risk Mitigation</em> card). <em>Example: Adding security patches, backups, or safety guards.</em>',
		transfer: '<strong>Transfer:</strong> Shift financial liability or operational responsibility to a third party (requires a <em>Risk Transfer</em> card). <em>Example: Buying insurance or outsourcing payment processing.</em>',
		accept: '<strong>Accept:</strong> Acknowledge the risk and take no extra action—either because the risk is minor or fixing it costs more than the potential loss (counts 100%). <em>Example: Budgeting a small reserve for minor delays or routine wear-and-tear.</em>'
	};

	function getCardStrategy(card) {
		const s = String(card?.risk?.response_strategy || '').toLowerCase();
		if (STRATEGY_INFO[s]) return s;
		return card?.risk?.requires_mitigation ? 'mitigate' : 'undefined';
	}

	function computeCardMetricsLocal(card) {
		const r = card.risk || {};
		const lk = parseInt(r.likelihood, 10) || 0;
		const imp = parseInt(r.impact, 10) || 0;
		if (lk < 1 || lk > 5 || imp < 1 || imp > 5) {
			return { classified: false, tier: 'Unassigned', score: 0, exp_days: 0, exp_cost_pct: 0 };
		}
		const tImp = Math.max(1, Math.min(5, parseInt(r.time_impact, 10) || imp));
		const cImp = Math.max(1, Math.min(5, parseInt(r.cost_impact, 10) || imp));
		const tier = (riskConfig.matrix_tiers[String(lk)] || [])[imp - 1] || 'Low';
		const mit = card.mitigation || {};
		const avoidedDone = getCardStrategy(card) === 'avoid' && mit.linked && !mit.missing && (mit.progress || 0) >= 100;
		if (avoidedDone) {
			return { classified: true, avoided: true, tier, score: 0, prob_pct: 0, exp_days: 0, exp_cost_pct: 0, exp_cost_amount: 0, time_impact: tImp, cost_impact: cImp };
		}
		const probPct = riskConfig.likelihood_levels[lk - 1].probability_pct;
		const prob = probPct / 100;
		const days = riskConfig.impact_levels[tImp - 1].time_days;
		const costPct = riskConfig.impact_levels[cImp - 1].cost_pct;
		const costAmt = riskConfig.impact_levels[cImp - 1].cost_amount ?? 0;
		const costMode = riskConfig.cost_mode || 'pct';
		const tw = (riskConfig.objective_weights?.time_weight ?? 50) / 100;
		const cw = (riskConfig.objective_weights?.cost_weight ?? 50) / 100;
		const maxDays = Math.max(1, riskConfig.impact_levels[4].time_days);
		const maxCost = Math.max(1, riskConfig.impact_levels[4].cost_pct);
		const maxCostAmt = Math.max(1, riskConfig.impact_levels[4].cost_amount ?? 1);
		const normCost = costMode === 'amount' ? (costAmt / maxCostAmt) : (costPct / maxCost);
		const score = Math.round(prob * (tw * (days / maxDays) + cw * normCost) * 1000) / 10;
		return {
			classified: true,
			tier,
			score,
			prob_pct: probPct,
			exp_days: Math.round(prob * days * 100) / 100,
			exp_cost_pct: Math.round(prob * costPct * 100) / 100,
			exp_cost_amount: Math.round(prob * costAmt * 100) / 100,
			time_impact: tImp,
			cost_impact: cImp
		};
	}

	function populateCategoryFilter() {
		const sel = document.getElementById('rm-cat-filter');
		if (!sel) return;
		const cats = [...new Set(riskCards.map(c => c.category))];
		sel.innerHTML = '<option value="">All Categories</option>' +
			cats.map(c => `<option value="${c}">${c}</option>`).join('');
	}

	function getFilteredCards() {
		const q = (document.getElementById('rm-search-input')?.value || '').toLowerCase().trim();
		const cat = document.getElementById('rm-cat-filter')?.value || '';
		return riskCards.filter(c => {
			if (cat && c.category !== cat) return false;
			if (q) {
				const hay = `${c.title} ${c.category} ${c.id} ${c.content || ''}`.toLowerCase();
				if (!hay.includes(q)) return false;
			}
			return true;
		});
	}

	window.applyRiskFilters = function() {
		renderAll();
	};

	function escHtml(s) {
		return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function showHoverPopover(chipEl, card, cellLk, cellImp) {
		const pop = document.getElementById('rm-hover-popover');
		if (!pop) return;
		const cardVotes = (matrixSession.votes && matrixSession.votes[card.id]) || {};
		const isFinalHere = Boolean(card.metrics?.classified && Number(card.risk?.likelihood) === cellLk && Number(card.risk?.impact) === cellImp);
		const entries = isFinalHere
			? Object.entries(cardVotes).filter(([, v]) => Boolean(v))
			: Object.entries(cardVotes).filter(([, v]) => v && Number(v.likelihood) === cellLk && Number(v.impact) === cellImp);

		let html = `<div style="font-weight:700; margin-bottom:6px; color:#0f172a;">${escHtml(card.title)}</div>`;
		if (isFinalHere && card.risk?.matrix_reason) {
			html += `<div style="padding:6px 8px; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; margin-bottom:6px;">
				<div style="font-weight:700; color:#166534; font-size:0.9em;">✅ Final Rationale</div>
				<div style="color:#1e293b; margin-top:2px;">${escHtml(card.risk.matrix_reason)}</div>
			</div>`;
		}

		const myVote = currentUser ? cardVotes[currentUser] : null;
		if (myVote && (isFinalHere || (Number(myVote.likelihood) === cellLk && Number(myVote.impact) === cellImp))) {
			const cellTag = isFinalHere ? ` (${lkLabel(myVote.likelihood)} × ${impLabel(myVote.impact)})` : '';
			html += `<div style="padding:6px 8px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; margin-bottom:6px;">
				<div style="font-weight:700; color:#1d4ed8; font-size:0.9em;">Your Rationale${escHtml(cellTag)}</div>
				<div style="color:#1e293b; margin-top:2px;">${escHtml(myVote.reason)}</div>
			</div>`;
		}

		const others = entries.filter(([u]) => u !== currentUser);
		if (others.length > 0) {
			html += `<div style="display:flex; flex-direction:column; gap:6px;">`;
			others.forEach(([user, v]) => {
				const cellTag = isFinalHere ? ` · ${lkLabel(v.likelihood)} × ${impLabel(v.impact)}` : '';
				html += `<div style="display:flex; align-items:flex-start; gap:7px;">
					<span class="rm-avatar-circle" style="background:${avatarColor(user)};" title="${escHtml(user)}">${escHtml(initials(user))}</span>
					<div style="min-width:0; flex:1;">
						<div style="font-weight:700; font-size:0.92em;">${escHtml(user)}<span style="font-weight:400; color:#64748b;">${escHtml(cellTag)}</span></div>
						<div style="color:#334155; word-break:break-word;">${escHtml(v.reason)}</div>
					</div>
				</div>`;
			});
			html += `</div>`;
		} else if (!myVote && !(isFinalHere && card.risk?.matrix_reason)) {
			html += `<div style="color:#64748b;">No rationales recorded yet.</div>`;
		}

		pop.innerHTML = html;
		pop.style.display = 'block';
		const rect = chipEl.getBoundingClientRect();
		const left = Math.min(window.innerWidth - 325, Math.max(10, rect.right + 8));
		const top = Math.min(window.innerHeight - pop.offsetHeight - 10, Math.max(10, rect.top));
		pop.style.left = `${left}px`;
		pop.style.top = `${top}px`;
	}

	function hideHoverPopover() {
		const pop = document.getElementById('rm-hover-popover');
		if (pop) pop.style.display = 'none';
	}

	function createChipElement(card, cellLk = null, cellImp = null) {
		const chip = document.createElement('div');
		chip.className = 'rm-chip';
		if (matrixSession.active_card_id && matrixSession.active_card_id === card.id) {
			chip.classList.add('is-highlighted');
		}
		chip.draggable = isLaunched() && Boolean(currentUser);
		chip.dataset.cardId = card.id;
		const m = card.metrics || {};
		const mit = card.mitigation || {};
		const strat = getCardStrategy(card);
		let mitBadge = '';
		if (strat === 'avoid' || strat === 'mitigate' || strat === 'transfer') {
			const icon = strat === 'avoid' ? '🚫' : (strat === 'transfer' ? '🤝' : '🛡️');
			if (mit.linked && !mit.missing) {
				if (strat === 'avoid' && mit.progress >= 100) {
					chip.style.opacity = '0.68';
					mitBadge = ` <span style="background:#dcfce7;color:#166534;padding:0 4px;border-radius:3px;font-size:0.85em;font-weight:700;">🚫 Avoided 100%</span>`;
				} else {
					const bg = mit.progress >= 100 ? '#dcfce7' : (mit.progress > 0 ? '#fef9c3' : '#e2e8f0');
					const fg = mit.progress >= 100 ? '#166534' : (mit.progress > 0 ? '#854d0e' : '#334155');
					mitBadge = ` <span style="background:${bg};color:${fg};padding:0 4px;border-radius:3px;font-size:0.85em;font-weight:700;">${icon} ${mit.progress}%</span>`;
				}
			} else {
				mitBadge = ` <span style="background:#fee2e2;color:#991b1b;padding:0 4px;border-radius:3px;font-size:0.85em;font-weight:700;">${icon} Unlinked</span>`;
			}
		}
		const prepBadge = card.is_prepared
			? ` <span title="Evidence / notes prepared" style="font-size:0.9em;">📝</span>`
			: '';

		const inCell = cellLk !== null && cellImp !== null;
		const isFinalHere = inCell && Boolean(m.classified && Number(card.risk?.likelihood) === cellLk && Number(card.risk?.impact) === cellImp);
		const cardVotes = (matrixSession.votes && matrixSession.votes[card.id]) || {};
		const cellVotes = inCell
			? (isFinalHere
				? Object.entries(cardVotes).filter(([, v]) => Boolean(v))
				: Object.entries(cardVotes).filter(([, v]) => v && Number(v.likelihood) === cellLk && Number(v.impact) === cellImp))
			: [];

		let rightBadges = '';
		if (inCell) {
			if (cellVotes.length > 0) {
				rightBadges += `<span class="rm-vote-count" title="${cellVotes.length} vote(s)">${cellVotes.length}</span>`;
			}
			if (isFinalHere) {
				rightBadges += ` <span class="rm-badge-final">✅ Final</span>`;
			}
		}
		const hlBtnHtml = (isCoordinator() && isLaunched())
			? `<button type="button" class="rm-highlight-btn" title="Highlight for team">🎯</button>`
			: '';
		const pct = Number.isFinite(Number(card.progress)) ? Math.max(0, Math.min(100, Math.round(Number(card.progress)))) : 0;
		const pctStyle = pct >= 100 ? 'background:#dcfce7;color:#166534;border-color:#86efac;' : '';
		const pctPillHtml = `<span class="rm-progress-pill" style="${pctStyle}" title="Card completion">${pct}%</span>`;

		chip.innerHTML = `
			<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
				<div class="rm-chip-title" style="flex:1; min-width:0;">${escHtml(card.title)}${prepBadge}${mitBadge}</div>
				<div style="display:flex; align-items:center; gap:3px; flex-shrink:0;">${rightBadges}</div>
			</div>
			<div class="rm-chip-meta">
				<span>${escHtml(card.category)} · #${escHtml(card.id)}</span>
				<span style="display:inline-flex; align-items:center; gap:4px;">
					${hlBtnHtml}
					${pctPillHtml}
					${isFinalHere ? `<span class="rm-score-pill">${m.score}</span>` : ''}
				</span>
			</div>
		`;

		const hlBtn = chip.querySelector('.rm-highlight-btn');
		if (hlBtn) {
			hlBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				highlightMatrixCard(card.id);
			});
		}

		chip.addEventListener('dragstart', (e) => {
			if (!isLaunched() || !currentUser) {
				e.preventDefault();
				return;
			}
			draggedCardId = card.id;
			e.dataTransfer.effectAllowed = 'move';
			e.dataTransfer.setData('text/plain', card.id);
			hideHoverPopover();
		});
		chip.addEventListener('click', () => {
			if (isCoordinator() && isLaunched() && matrixSession.active_card_id !== card.id) {
				highlightMatrixCard(card.id);
			}
			openRiskDetailModal(card.id);
		});
		if (inCell) {
			chip.addEventListener('mouseenter', () => showHoverPopover(chip, card, cellLk, cellImp));
			chip.addEventListener('mouseleave', hideHoverPopover);
		}
		return chip;
	}

	function renderKPIs() {
		const bar = document.getElementById('rm-kpi-bar');
		if (!bar) return;
		const classified = riskCards.filter(c => c.metrics?.classified);
		const unassigned = riskCards.length - classified.length;
		const highCnt = classified.filter(c => c.metrics.tier === 'High').length;
		const medHiCnt = classified.filter(c => c.metrics.tier === 'Med Hi').length;
		const totalExpDays = classified.reduce((acc, c) => acc + (c.metrics.exp_days || 0), 0);
		const totalExpCost = classified.reduce((acc, c) => acc + (c.metrics.exp_cost_pct || 0), 0);
		const totalExpCostAmt = classified.reduce((acc, c) => acc + (c.metrics.exp_cost_amount || 0), 0);
		const cur = riskConfig.cost_currency || '€';
		const costDisplay = (riskConfig.cost_mode === 'amount')
			? `${cur}${Math.round(totalExpCostAmt).toLocaleString()} (${totalExpCost.toFixed(1)}%)`
			: `${totalExpCost.toFixed(1)}% (${cur}${Math.round(totalExpCostAmt).toLocaleString()})`;

		const mitReq = riskCards.filter(c => c.risk?.requires_mitigation);
		const mitDone = mitReq.filter(c => c.mitigation?.linked && !c.mitigation?.missing && c.mitigation?.progress >= 100).length;

		bar.innerHTML = `
			<div class="rm-kpi"><span>Total:</span><strong>${riskCards.length}</strong></div>
			<div class="rm-kpi"><span>Classified:</span><strong>${classified.length}</strong></div>
			<div class="rm-kpi"><span>Unassigned:</span><strong>${unassigned}</strong></div>
			<div class="rm-kpi" style="border-left:4px solid #ed1c24;"><span>High:</span><strong>${highCnt}</strong></div>
			<div class="rm-kpi" style="border-left:4px solid #f7941d;"><span>Med Hi:</span><strong>${medHiCnt}</strong></div>
			<div class="rm-kpi"><span>⏱️ Expected delay:</span><strong>${totalExpDays.toFixed(1)}d</strong></div>
			<div class="rm-kpi"><span>💰 Expected extra cost:</span><strong>${costDisplay}</strong></div>
			<div class="rm-kpi"><span>🛡️ Mitigated:</span><strong>${mitDone}/${mitReq.length}</strong></div>
		`;
	}

	function renderMatrix() {
		const grid = document.getElementById('rm-matrix-grid');
		if (!grid) return;
		grid.innerHTML = '';

		// Corner
		const corner = document.createElement('div');
		corner.className = 'rm-axis-corner';
		corner.textContent = 'Likelihood ↑ / Impact →';
		grid.appendChild(corner);

		// Column Headers (Impact 1..5)
		const cur = riskConfig.cost_currency || '€';
		(riskConfig.impact_levels || []).forEach(imp => {
			const hdr = document.createElement('div');
			hdr.className = 'rm-col-header';
			const amt = imp.cost_amount ?? 0;
			const amtStr = amt >= 1000 ? `${cur}${(amt / 1000).toFixed(amt % 1000 === 0 ? 0 : 1)}k` : `${cur}${amt}`;
			hdr.innerHTML = `<span>${imp.label}</span><small>${imp.time_days}d · ${imp.cost_pct}% · ${amtStr}</small>`;
			grid.appendChild(hdr);
		});

		// Rows (Likelihood 5 down to 1)
		for (let lk = 5; lk >= 1; lk--) {
			const lkObj = (riskConfig.likelihood_levels || []).find(l => l.level === lk) || { label: `L${lk}`, probability_pct: lk * 20 };
			const rowHdr = document.createElement('div');
			rowHdr.className = 'rm-row-header';
			rowHdr.innerHTML = `<span>${lkObj.label}</span><small>${lkObj.probability_pct}%</small>`;
			grid.appendChild(rowHdr);

			for (let imp = 1; imp <= 5; imp++) {
				const tier = (riskConfig.matrix_tiers?.[String(lk)] || [])[imp - 1] || 'Low';
				const bg = riskConfig.tier_colors?.[tier] || '#eee';
				const cell = document.createElement('div');
				cell.className = 'rm-cell';
				cell.style.backgroundColor = bg;
				cell.style.color = isDarkColor(bg) ? '#ffffff' : '#0f172a';
				cell.dataset.likelihood = lk;
				cell.dataset.impact = imp;

				const cellCards = getFilteredCards().filter(c => {
					if (c.metrics?.classified) {
						return Number(c.risk?.likelihood) === lk && Number(c.risk?.impact) === imp;
					}
					const v = (matrixSession.votes && matrixSession.votes[c.id]) || {};
					return Object.values(v).some(entry => entry && Number(entry.likelihood) === lk && Number(entry.impact) === imp);
				});
				const hdr = document.createElement('div');
				hdr.className = 'rm-cell-tier';
				hdr.innerHTML = `<span>${tier}</span><span>${cellCards.length > 0 ? cellCards.length : ''}</span>`;
				cell.appendChild(hdr);

				cellCards.forEach(c => cell.appendChild(createChipElement(c, lk, imp)));

				cell.addEventListener('dragover', (e) => {
					if (!isLaunched() || !currentUser) return;
					e.preventDefault();
					cell.classList.add('drag-over');
				});
				cell.addEventListener('dragleave', () => cell.classList.remove('drag-over'));
				cell.addEventListener('drop', async (e) => {
					e.preventDefault();
					cell.classList.remove('drag-over');
					if (!isLaunched() || !currentUser) return;
					const cid = e.dataTransfer.getData('text/plain') || draggedCardId;
					draggedCardId = '';
					if (cid) openMatrixVotePrompt(cid, lk, imp);
				});

				grid.appendChild(cell);
			}
		}
	}

	window.renderUnassignedPanel = function() {
		const listEl = document.getElementById('rm-unassigned-list');
		const countEl = document.getElementById('rm-unassigned-count');
		if (!listEl) return;

		const filtered = getFilteredCards().filter(c => !c.metrics?.classified);
		if (countEl) countEl.textContent = filtered.length;

		listEl.innerHTML = '';
		filtered.forEach(c => listEl.appendChild(createChipElement(c)));
	};

	async function classifyCard(cardId, lk, imp, extra = {}) {
		const card = riskCards.find(c => c.id === cardId);
		if (!card) return;

		const payload = {
			board_dir: boardDir,
			list_dir: card.list_dir,
			filename: card.filename,
			likelihood: lk,
			impact: imp,
			...extra
		};

		const res = await fetch('/modules/risk_management/api/card/classify', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload)
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			card.risk = data.risk;
			card.metrics = data.metrics;
			if (data.mitigation) card.mitigation = data.mitigation;
			renderAll();
		} else if (typeof showInlineToast === 'function') {
			showInlineToast(data.message || 'Failed to classify risk', 'error');
		}
	}

	function openMatrixVotePrompt(cardId, lk, imp) {
		const card = riskCards.find(c => c.id === cardId);
		if (!card) return;
		pendingMatrixVote = { cardId, likelihood: lk, impact: imp };
		const tier = (riskConfig.matrix_tiers?.[String(lk)] || [])[imp - 1] || 'Low';
		document.getElementById('rm-vote-dlg-title').textContent = `Classify Risk — ${tier}`;
		document.getElementById('rm-vote-dlg-sub').textContent = `${card.title} (#${card.id}) → ${lkLabel(lk)} × ${impLabel(imp)}`;
		const existing = matrixSession.votes?.[cardId]?.[currentUser]?.reason || '';
		const inp = document.getElementById('rm-vote-reason-input');
		inp.value = existing;
		document.getElementById('rmVoteDlg').showModal();
		inp.focus();
	}

	window.submitMatrixVoteFromDialog = async function() {
		if (!pendingMatrixVote) return;
		const reason = (document.getElementById('rm-vote-reason-input')?.value || '').trim();
		if (!reason) {
			alert('Please write a rationale before saving.');
			return;
		}
		const ok = await submitMatrixVote(pendingMatrixVote.cardId, pendingMatrixVote.likelihood, pendingMatrixVote.impact, reason);
		if (ok) {
			document.getElementById('rmVoteDlg').close();
			pendingMatrixVote = null;
		}
	};

	async function submitMatrixVote(cardId, lk, imp, reason) {
		const res = await fetch(`/modules/risk_management/api/matrix-session/${encodeURIComponent(boardDir)}/vote`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, card_id: cardId, likelihood: lk, impact: imp, reason })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Could not save vote.');
			return false;
		}
		matrixSession = data.session;
		renderAll();
		return true;
	}

	function populateAxisSelects() {
		const lkOpts = (riskConfig.likelihood_levels || []).map(l => `<option value="${l.level}">${escHtml(l.level + ' · ' + l.label)} (${l.probability_pct}%)</option>`).join('');
		const impOpts = (riskConfig.impact_levels || []).map(i => `<option value="${i.level}">${escHtml(i.level + ' · ' + i.label)} (${i.time_days}d · ${i.cost_pct}%)</option>`).join('');
		['rcd-my-lk', 'rcd-final-lk'].forEach(id => {
			const el = document.getElementById(id);
			if (el) el.innerHTML = lkOpts;
		});
		['rcd-my-imp', 'rcd-final-imp'].forEach(id => {
			const el = document.getElementById(id);
			if (el) el.innerHTML = impOpts;
		});
	}

	function openRiskDetailModal(cardId) {
		const card = riskCards.find(c => c.id === cardId);
		if (!card) return;
		activeDetailCardId = cardId;

		document.getElementById('rcd-card-id').textContent = `#${card.id}`;
		document.getElementById('rcd-title').textContent = card.title;
		document.getElementById('rcd-category').textContent = card.category;
		document.getElementById('rcd-desc').innerHTML = card.html || card.content || '<em>No description</em>';
		const hintBox = document.getElementById('rcd-hint-box');
		if (hintBox) {
			if (card.hint) {
				hintBox.innerHTML = `<strong>💡 Signals to check:</strong> ${escHtml(card.hint)}`;
				hintBox.style.display = 'block';
			} else {
				hintBox.style.display = 'none';
			}
		}
		const regLink = document.getElementById('rcd-open-register');
		if (regLink) {
			regLink.href = `/modules/risk_management/board/${encodeURIComponent(boardDir)}/card/${encodeURIComponent(card.id)}`;
		}

		const hintEl = document.getElementById('rcd-deploy-hint');
		if (hintEl) hintEl.style.display = card.metrics?.classified ? 'none' : 'block';
		const unassignBtn = document.getElementById('rcd-unassign-btn');
		if (unassignBtn) unassignBtn.style.visibility = card.metrics?.classified ? 'visible' : 'hidden';

		const stratSel = document.getElementById('rcd-response-strategy');
		if (stratSel) {
			stratSel.value = getCardStrategy(card);
			const canEditResp = isCoordinator();
			stratSel.disabled = !canEditResp;
			stratSel.style.opacity = !isLaunched() ? '0.5' : (canEditResp ? '1' : '0.75');
			stratSel.style.cursor = canEditResp ? '' : 'not-allowed';
			stratSel.title = !isLaunched()
				? 'Locked — launch a session to edit'
				: (canEditResp ? '' : 'Read-only — only the coordinator can edit');
		}
		updateStrategyDesc();
		const reasonEl = document.getElementById('rcd-response-reason');
		if (reasonEl) {
			if (card.risk?.response_reason) {
				reasonEl.innerHTML = `<strong>Finalized Reason:</strong> ${escHtml(card.risk.response_reason)}`;
				reasonEl.style.display = 'block';
			} else {
				reasonEl.style.display = 'none';
			}
		}
		renderMitigationBox(card);

		// Render collaborative Team Votes, My Vote, and Coordinator Finalize
		populateAxisSelects();
		const votesEl = document.getElementById('rcd-votes-list');
		const cardVotes = (matrixSession.votes && matrixSession.votes[card.id]) || {};
		const entries = Object.entries(cardVotes);
		const coordMode = isCoordinator();
		const clickTip = document.getElementById('rcd-coord-click-tip');
		if (clickTip) clickTip.style.display = coordMode ? 'inline' : 'none';

		if (votesEl) {
			if (entries.length === 0) {
				votesEl.innerHTML = '<div style="font-size:0.84em; color:var(--muted);">No team votes yet. Drag this risk onto a cell to vote.</div>';
			} else {
				votesEl.innerHTML = '';
				entries.forEach(([user, v]) => {
					const tier = (riskConfig.matrix_tiers?.[String(v.likelihood)] || [])[Number(v.impact) - 1] || 'Low';
					const row = document.createElement('div');
					row.style.cssText = 'display:flex; align-items:flex-start; gap:8px; padding:7px 9px; border:1px solid #e2e8f0; border-radius:6px; background:#fff;' + (coordMode ? 'cursor:pointer;' : '');
					row.innerHTML = `
						<span class="rm-avatar-circle" style="background:${avatarColor(user)};">${escHtml(initials(user))}</span>
						<div style="flex:1; min-width:0; font-size:0.84em;">
							<div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
								<strong>${escHtml(user)}</strong>
								<span class="rr-pill" style="padding:1px 7px; font-size:0.82em;">${escHtml(lkLabel(v.likelihood))} × ${escHtml(impLabel(v.impact))} · ${escHtml(tier)}</span>
							</div>
							<div style="color:#334155; margin-top:2px; word-break:break-word;">${escHtml(v.reason)}</div>
						</div>
					`;
					if (coordMode) {
						row.title = 'Click to copy this classification and rationale into Final Decision';
						row.addEventListener('click', () => {
							document.getElementById('rcd-final-lk').value = String(v.likelihood);
							document.getElementById('rcd-final-imp').value = String(v.impact);
							document.getElementById('rcd-final-reason').value = v.reason || '';
						});
					}
					votesEl.appendChild(row);
				});
			}
		}

		const myVoteBox = document.getElementById('rcd-my-vote-box');
		if (myVoteBox) {
			if (isLaunched() && currentUser) {
				myVoteBox.style.display = 'flex';
				const myVote = cardVotes[currentUser];
				document.getElementById('rcd-my-lk').value = String(myVote?.likelihood || card.risk?.likelihood || 3);
				document.getElementById('rcd-my-imp').value = String(myVote?.impact || card.risk?.impact || 3);
				document.getElementById('rcd-my-reason').value = myVote?.reason || '';
			} else {
				myVoteBox.style.display = 'none';
			}
		}

		const coordBox = document.getElementById('rcd-coord-box');
		const reopenBtn = document.getElementById('rcd-reopen-btn');
		const medianBtn = document.getElementById('rcd-median-btn');
		if (coordBox) {
			if (coordMode) {
				coordBox.style.display = 'flex';
				document.getElementById('rcd-final-lk').value = String(card.risk?.likelihood || entries[0]?.[1]?.likelihood || 3);
				document.getElementById('rcd-final-imp').value = String(card.risk?.impact || entries[0]?.[1]?.impact || 3);
				document.getElementById('rcd-final-reason').value = card.risk?.matrix_reason || entries[0]?.[1]?.reason || '';
				if (reopenBtn) reopenBtn.style.display = card.metrics?.classified ? 'inline-flex' : 'none';
				if (medianBtn) medianBtn.style.display = entries.length > 0 ? 'inline-flex' : 'none';
			} else {
				coordBox.style.display = 'none';
			}
		}

		document.getElementById('riskCardDetailDlg').showModal();
	}

	window.saveMyMatrixVoteFromDetail = async function() {
		const lk = parseInt(document.getElementById('rcd-my-lk').value, 10);
		const imp = parseInt(document.getElementById('rcd-my-imp').value, 10);
		const reason = (document.getElementById('rcd-my-reason').value || '').trim();
		if (!reason) {
			alert('Please write a rationale.');
			return;
		}
		if (await submitMatrixVote(activeDetailCardId, lk, imp, reason)) {
			openRiskDetailModal(activeDetailCardId);
		}
	};

	window.useTeamMedianMatrix = function() {
		const cardVotes = (matrixSession.votes && matrixSession.votes[activeDetailCardId]) || {};
		const vals = Object.values(cardVotes).filter(v => v && v.likelihood && v.impact);
		if (vals.length === 0) return;

		const medianInt = (arr) => {
			const sorted = [...arr].sort((a, b) => a - b);
			const mid = Math.floor(sorted.length / 2);
			const raw = sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
			return Math.max(1, Math.min(5, raw));
		};

		const medLk = medianInt(vals.map(v => Number(v.likelihood)));
		const medImp = medianInt(vals.map(v => Number(v.impact)));
		document.getElementById('rcd-final-lk').value = String(medLk);
		document.getElementById('rcd-final-imp').value = String(medImp);

		const reasonEl = document.getElementById('rcd-final-reason');
		if (reasonEl && !reasonEl.value.trim()) {
			let best = vals[0];
			let bestDist = Infinity;
			vals.forEach(v => {
				const d = Math.abs(Number(v.likelihood) - medLk) + Math.abs(Number(v.impact) - medImp);
				if (d < bestDist) {
					bestDist = d;
					best = v;
				}
			});
			reasonEl.value = best?.reason || '';
		}
	};

	window.finalizeCurrentMatrixCard = async function() {
		const lk = parseInt(document.getElementById('rcd-final-lk').value, 10);
		const imp = parseInt(document.getElementById('rcd-final-imp').value, 10);
		const reason = (document.getElementById('rcd-final-reason').value || '').trim();
		if (!reason) {
			alert('Please provide or select a final rationale before finalizing.');
			return;
		}
		const res = await fetch(`/modules/risk_management/api/matrix-session/${encodeURIComponent(boardDir)}/finalize`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, card_id: activeDetailCardId, likelihood: lk, impact: imp, reason })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Could not finalize classification.');
			return;
		}
		matrixSession = data.session;
		if (data.card) {
			const idx = riskCards.findIndex(c => c.id === activeDetailCardId);
			if (idx >= 0) riskCards[idx] = data.card;
		}
		renderAll();
		openRiskDetailModal(activeDetailCardId);
	};

	window.reopenCurrentMatrixCard = async function() {
		const res = await fetch(`/modules/risk_management/api/matrix-session/${encodeURIComponent(boardDir)}/reopen`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, card_id: activeDetailCardId })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Could not re-open risk.');
			return;
		}
		matrixSession = data.session;
		const card = riskCards.find(c => c.id === activeDetailCardId);
		if (card) {
			card.risk.likelihood = '';
			card.risk.impact = '';
			card.risk.time_impact = '';
			card.risk.cost_impact = '';
			card.risk.matrix_reason = '';
			card.metrics = computeCardMetricsLocal(card);
		}
		renderAll();
		openRiskDetailModal(activeDetailCardId);
	};

	function updateStrategyDesc() {
		const strat = document.getElementById('rcd-response-strategy')?.value || 'accept';
		const descEl = document.getElementById('rcd-strategy-desc');
		if (descEl) descEl.innerHTML = STRATEGY_INFO[strat] || STRATEGY_INFO.accept;
	}

	window.onResponseStrategyChange = function() {
		updateStrategyDesc();
		const card = riskCards.find(c => c.id === activeDetailCardId);
		if (card) renderMitigationBox(card);
	};

	let cachedParentBoardData = null;
	async function ensureParentBoardLists() {
		if (cachedParentBoardData) return cachedParentBoardData;
		const res = await fetch(`/modules/risk_management/api/parent_lists/${encodeURIComponent(boardDir)}`);
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			cachedParentBoardData = data;
			return data;
		}
		return { lists: [], cards: [] };
	}

	async function renderMitigationBox(card) {
		const box = document.getElementById('rcd-mitigation-box');
		const linkedEl = document.getElementById('rcd-mit-linked');
		const createEl = document.getElementById('rcd-mit-create');
		const strat = document.getElementById('rcd-response-strategy')?.value || getCardStrategy(card);
		const reqRemediation = strat === 'avoid' || strat === 'mitigate' || strat === 'transfer';
		const mit = card.mitigation || {};

		if (!reqRemediation && !mit.linked) {
			box.style.display = 'none';
			return;
		}
		box.style.display = 'flex';

		if (mit.linked) {
			linkedEl.style.display = 'flex';
			createEl.style.display = 'none';
			document.getElementById('rcd-mit-title').textContent = `${mit.title} (#${mit.card_id})`;
			document.getElementById('rcd-mit-status').textContent = `${mit.status} · ${mit.progress}%`;
			document.getElementById('rcd-mit-bar').style.width = `${mit.progress}%`;
			document.getElementById('rcd-mit-list').textContent = `List: ${mit.list_title || '—'}`;
			document.getElementById('rcd-mit-open').href = `/board/${encodeURIComponent(boardDir)}/card/${encodeURIComponent(mit.card_id)}`;
		} else {
			linkedEl.style.display = 'none';
			createEl.style.display = 'flex';
			const prefix = strat === 'avoid' ? 'Risk Avoid' : (strat === 'transfer' ? 'Risk Transfer' : 'Risk Mitigation');
			const headEl = document.getElementById('rcd-mit-create-heading');
			if (headEl) headEl.textContent = `Create Linked ${prefix} Card on Project Board`;
			document.getElementById('rcd-mit-new-title').value = `${prefix}: ${card.title}`;
			const pdata = await ensureParentBoardLists();
			const listSel = document.getElementById('rcd-mit-target-list');
			listSel.innerHTML = (pdata.lists || []).map(l => `<option value="${escHtml(l.dir)}">${escHtml(l.title)}</option>`).join('') || '<option value="">No lists found</option>';
			const searchEl = document.getElementById('rcd-mit-existing-search');
			if (searchEl) searchEl.value = '';
			window.filterExistingMitigationCards();
		}
	}

	window.filterExistingMitigationCards = function() {
		const existSel = document.getElementById('rcd-mit-existing');
		if (!existSel) return;
		const q = (document.getElementById('rcd-mit-existing-search')?.value || '').toLowerCase().trim();
		const prevVal = existSel.value;
		const allCards = cachedParentBoardData?.cards || [];
		const matches = q
			? allCards.filter(c => `${c.list_title} ${c.title} #${c.id}`.toLowerCase().includes(q))
			: allCards;
		const placeholder = q
			? `Or link existing board card (${matches.length} match${matches.length === 1 ? '' : 'es'})...`
			: 'Or link existing board card...';
		existSel.innerHTML = `<option value="">${placeholder}</option>` +
			matches.map(c => `<option value="${escHtml(c.id)}">[${escHtml(c.list_title)}] ${escHtml(c.title)} (#${escHtml(c.id)} · ${c.progress}%)</option>`).join('');
		if (prevVal && matches.some(c => c.id === prevVal)) {
			existSel.value = prevVal;
		}
	};

	window.toggleMitigationBox = function() {
		const card = riskCards.find(c => c.id === activeDetailCardId);
		if (card) renderMitigationBox(card);
	};

	window.createOrLinkMitigation = async function() {
		const card = riskCards.find(c => c.id === activeDetailCardId);
		if (!card) return;
		const existingId = document.getElementById('rcd-mit-existing')?.value || '';
		const targetList = document.getElementById('rcd-mit-target-list')?.value || '';
		const strat = document.getElementById('rcd-response-strategy')?.value || getCardStrategy(card);
		const prefix = strat === 'avoid' ? 'Risk Avoid' : (strat === 'transfer' ? 'Risk Transfer' : 'Risk Mitigation');
		const title = document.getElementById('rcd-mit-new-title')?.value?.trim() || `${prefix}: ${card.title}`;

		const res = await fetch('/modules/risk_management/api/mitigation/create', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				board_dir: boardDir,
				risk_list_dir: card.list_dir,
				risk_filename: card.filename,
				target_list_dir: targetList,
				title,
				response_strategy: strat,
				existing_card_id: existingId
			})
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			card.risk = data.risk;
			card.mitigation = data.mitigation;
			cachedParentBoardData = null;
			const stratSel = document.getElementById('rcd-response-strategy');
			if (stratSel && stratSel.value !== 'avoid' && stratSel.value !== 'mitigate' && stratSel.value !== 'transfer') {
				stratSel.value = 'mitigate';
				updateStrategyDesc();
			}
			renderMitigationBox(card);
			renderAll();
			if (typeof showInlineToast === 'function') showInlineToast('Mitigation card linked', 'success');
		} else if (typeof showInlineToast === 'function') {
			showInlineToast(data.message || 'Failed to link mitigation', 'error');
		}
	};

	window.unlinkMitigationCard = async function() {
		const card = riskCards.find(c => c.id === activeDetailCardId);
		if (!card) return;
		const res = await fetch('/modules/risk_management/api/mitigation/unlink', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				board_dir: boardDir,
				risk_list_dir: card.list_dir,
				risk_filename: card.filename
			})
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			card.risk = data.risk;
			card.mitigation = data.mitigation;
			renderMitigationBox(card);
			renderAll();
		}
	};

	window.saveRiskCardDetail = async function() {
		if (!activeDetailCardId) return;
		const card = riskCards.find(c => c.id === activeDetailCardId);
		if (!card) return;
		const strategy = document.getElementById('rcd-response-strategy')?.value || 'accept';

		await classifyCard(activeDetailCardId, card.risk?.likelihood || '', card.risk?.impact || '', {
			time_impact: card.risk?.time_impact || card.risk?.impact || '',
			cost_impact: card.risk?.cost_impact || card.risk?.impact || '',
			response_strategy: strategy
		});
		document.getElementById('riskCardDetailDlg').close();
	};

	window.clearRiskClassification = async function() {
		if (!activeDetailCardId) return;
		await classifyCard(activeDetailCardId, '', '');
		document.getElementById('riskCardDetailDlg').close();
	};

	function renderAll() {
		renderKPIs();
		renderMatrix();
		window.renderUnassignedPanel();
		if (matrixSession.active_card_id && matrixSession.active_card_id !== lastScrolledActiveId) {
			lastScrolledActiveId = matrixSession.active_card_id;
			const targetChip = document.querySelector(`.rm-chip[data-card-id="${CSS.escape(matrixSession.active_card_id)}"]`);
			if (targetChip) {
				targetChip.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
			}
		}
	}

	async function pollMatrixState() {
		if (document.hidden) return;
		try {
			const res = await fetch(`/modules/risk_management/api/matrix-session/${encodeURIComponent(boardDir)}/state?version=${encodeURIComponent(matrixSession.version || 0)}`);
			if (!res.ok) return;
			const data = await res.json();
			if (data.status === 'ok' && !data.unchanged) {
				matrixSession = data.session;
				if (Array.isArray(data.cards)) {
					riskCards = data.cards;
				}
				updateHeaderUI();
				populateCategoryFilter();
				renderAll();
				const dlg = document.getElementById('riskCardDetailDlg');
				if (dlg && dlg.open && activeDetailCardId) {
					const updated = riskCards.find(c => c.id === activeDetailCardId);
					if (updated) {
						const stratSel = document.getElementById('rcd-response-strategy');
						if (stratSel && !isCoordinator()) {
							stratSel.value = getCardStrategy(updated);
							updateStrategyDesc();
						}
						renderMitigationBox(updated);
					}
				}
			}
		} catch (_) {
			// Ignore transient poll errors
		}
	}

	document.addEventListener('DOMContentLoaded', () => {
		if (!currentUser) {
			window.openMatrixNameGate();
		}
		updateHeaderUI();
		populateCategoryFilter();
		renderAll();
		pollTimer = setInterval(pollMatrixState, 1800);

		const unassignedEl = document.getElementById('rm-unassigned-list');
		if (unassignedEl) {
			unassignedEl.addEventListener('dragover', (e) => {
				e.preventDefault();
				unassignedEl.classList.add('drag-over');
			});
			unassignedEl.addEventListener('dragleave', () => unassignedEl.classList.remove('drag-over'));
			unassignedEl.addEventListener('drop', async (e) => {
				e.preventDefault();
				unassignedEl.classList.remove('drag-over');
				const cid = e.dataTransfer.getData('text/plain') || draggedCardId;
				if (cid) await classifyCard(cid, '', '');
			});
		}

		// Recalculate matrix live if weights are saved in this view
		const origSaveWeights = window.saveRiskWeights;
		if (typeof origSaveWeights === 'function') {
			window.saveRiskWeights = async function() {
				await origSaveWeights();
				const res = await fetch(`/modules/risk_management/api/config/${encodeURIComponent(boardDir)}`);
				const data = await res.json();
				if (data.status === 'ok' && data.config) {
					riskConfig = data.config;
					riskCards.forEach(c => { c.metrics = computeCardMetricsLocal(c); });
					renderAll();
				}
			};
		}
	});
})();
