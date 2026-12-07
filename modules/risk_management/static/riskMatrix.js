// -------------------------------------------------
// ---- Interactive 5x5 Risk Matrix Controller -----
// -------------------------------------------------

(function() {
	let riskConfig = window.APP_CONFIG?.riskConfig || {};
	let riskCards = window.APP_CONFIG?.riskCards || [];
	const boardDir = window.APP_CONFIG?.boardDir || '';
	let draggedCardId = null;
	let activeDetailCardId = null;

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

	function createChipElement(card) {
		const chip = document.createElement('div');
		chip.className = 'rm-chip';
		chip.draggable = true;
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
		chip.innerHTML = `
			<div class="rm-chip-title">${escHtml(card.title)}${prepBadge}${mitBadge}</div>
			<div class="rm-chip-meta">
				<span>${escHtml(card.category)} · #${escHtml(card.id)}</span>
				${m.classified ? `<span class="rm-score-pill">${m.score}</span>` : ''}
			</div>
		`;
		chip.addEventListener('dragstart', (e) => {
			draggedCardId = card.id;
			e.dataTransfer.effectAllowed = 'move';
			e.dataTransfer.setData('text/plain', card.id);
		});
		chip.addEventListener('click', () => openRiskDetailModal(card.id));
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

				const cellCards = getFilteredCards().filter(c => Number(c.risk?.likelihood) === lk && Number(c.risk?.impact) === imp);
				const hdr = document.createElement('div');
				hdr.className = 'rm-cell-tier';
				hdr.innerHTML = `<span>${tier}</span><span>${cellCards.length > 0 ? cellCards.length : ''}</span>`;
				cell.appendChild(hdr);

				cellCards.forEach(c => cell.appendChild(createChipElement(c)));

				cell.addEventListener('dragover', (e) => {
					e.preventDefault();
					cell.classList.add('drag-over');
				});
				cell.addEventListener('dragleave', () => cell.classList.remove('drag-over'));
				cell.addEventListener('drop', async (e) => {
					e.preventDefault();
					cell.classList.remove('drag-over');
					const cid = e.dataTransfer.getData('text/plain') || draggedCardId;
					if (cid) await classifyCard(cid, lk, imp);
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
		if (stratSel) stratSel.value = getCardStrategy(card);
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

		document.getElementById('riskCardDetailDlg').showModal();
	}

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
	}

	document.addEventListener('DOMContentLoaded', () => {
		populateCategoryFilter();
		renderAll();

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
