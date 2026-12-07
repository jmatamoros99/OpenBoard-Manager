// -------------------------------------------------
// ---- Risk Model Weights (Figure 3) Manager ------
// -------------------------------------------------

(function() {
	let currentRiskConfig = null;

	function getRiskBoardKey() {
		const bDir = (window.APP_CONFIG && window.APP_CONFIG.boardDir) ? window.APP_CONFIG.boardDir : '';
		return bDir.split('/')[0];
	}

	window.updateRiskObjectiveDisplay = function(costVal) {
		const cw = Math.max(0, Math.min(100, parseInt(costVal, 10) || 0));
		const tw = 100 - cw;
		const tEl = document.getElementById('rw-time-weight-val');
		const cEl = document.getElementById('rw-cost-weight-val');
		if (tEl) tEl.textContent = tw;
		if (cEl) cEl.textContent = cw;
	};

	window.updateRiskCurrencyLabels = function(cur) {
		document.querySelectorAll('.rw-currency-symbol').forEach(el => {
			el.textContent = cur || '€';
		});
	};

	function renderRiskWeightsForm(cfg) {
		currentRiskConfig = cfg;
		const cw = cfg.objective_weights?.cost_weight ?? 50;
		const slider = document.getElementById('rw-objective-slider');
		if (slider) slider.value = cw;
		window.updateRiskObjectiveDisplay(cw);

		const cur = cfg.cost_currency || '€';
		const curSel = document.getElementById('rw-cost-currency');
		if (curSel) curSel.value = cur;
		const budgetInput = document.getElementById('rw-project-budget');
		const budget = cfg.project_budget !== undefined ? Number(cfg.project_budget) : 100000;
		if (budgetInput) budgetInput.value = budget;
		const modeSel = document.getElementById('rw-cost-mode');
		if (modeSel) modeSel.value = cfg.cost_mode || 'pct';
		window.updateRiskCurrencyLabels(cur);

		const lContainer = document.getElementById('rw-likelihood-rows');
		if (lContainer) {
			lContainer.innerHTML = (cfg.likelihood_levels || []).map((lvl, idx) => `
				<div style="display:grid; grid-template-columns: 1fr 110px; align-items:center; gap:10px; padding:6px 10px; border:1px solid #e2e8f0; border-radius:6px;">
					<span style="font-size:0.86em; font-weight:600;">${lvl.level}. ${lvl.label}</span>
					<div style="display:flex; align-items:center; gap:4px;">
						<input type="number" class="rw-prob-input" data-idx="${idx}" min="1" max="100" value="${lvl.probability_pct}"
							   style="width:70px; padding:4px 6px; border:1px solid #cbd5e1; border-radius:4px; text-align:right;">
						<span style="font-size:0.82em; color:var(--muted);">%</span>
					</div>
				</div>
			`).join('');
		}

		const iContainer = document.getElementById('rw-impact-rows');
		if (iContainer) {
			iContainer.innerHTML = (cfg.impact_levels || []).map((lvl, idx) => {
				const amtVal = lvl.cost_amount !== undefined ? lvl.cost_amount : Math.round((budget * (lvl.cost_pct || 0) / 100) * 100) / 100;
				return `
				<div style="display:grid; grid-template-columns: 1fr 95px 95px 120px; align-items:center; gap:8px; padding:6px 10px; border:1px solid #e2e8f0; border-radius:6px;">
					<span style="font-size:0.86em; font-weight:600;">${lvl.level}. ${lvl.label}</span>
					<div style="display:flex; align-items:center; gap:4px;">
						<input type="number" class="rw-time-input" data-idx="${idx}" min="0" value="${lvl.time_days}"
							   style="width:58px; padding:4px 6px; border:1px solid #cbd5e1; border-radius:4px; text-align:right;">
						<span style="font-size:0.8em; color:var(--muted);">d</span>
					</div>
					<div style="display:flex; align-items:center; gap:4px;">
						<input type="number" class="rw-cost-input" data-idx="${idx}" min="0" step="any" value="${lvl.cost_pct}"
							   onchange="onImpactPctChange(${idx})"
							   style="width:58px; padding:4px 6px; border:1px solid #cbd5e1; border-radius:4px; text-align:right;">
						<span style="font-size:0.8em; color:var(--muted);">%</span>
					</div>
					<div style="display:flex; align-items:center; gap:4px;">
						<span class="rw-currency-symbol" style="font-size:0.8em; color:var(--muted);">${cur}</span>
						<input type="number" class="rw-cost-amt-input" data-idx="${idx}" min="0" step="any" value="${amtVal}"
							   onchange="onImpactAmtChange(${idx})"
							   style="width:82px; padding:4px 6px; border:1px solid #cbd5e1; border-radius:4px; text-align:right;">
					</div>
				</div>
			`;
			}).join('');
		}
	}

	window.onProjectBudgetChange = async function() {
		const budget = parseFloat(document.getElementById('rw-project-budget')?.value) || 0;
		if (budget <= 0) return;
		const confirmed = typeof showInlineConfirm === 'function'
			? await showInlineConfirm('Recalculate all impact cost amounts based on the new Project Budget?', { confirmText: 'Recalculate', cancelText: 'No' })
			: false;
		if (!confirmed) return;

		document.querySelectorAll('.rw-cost-input').forEach(el => {
			const idx = el.dataset.idx;
			const pct = parseFloat(el.value) || 0;
			const amtEl = document.querySelector(`.rw-cost-amt-input[data-idx="${idx}"]`);
			if (amtEl) amtEl.value = Math.round((budget * pct / 100) * 100) / 100;
		});
	};

	window.onImpactPctChange = async function(idx) {
		const budget = parseFloat(document.getElementById('rw-project-budget')?.value) || 0;
		if (budget <= 0) return;
		const pctEl = document.querySelector(`.rw-cost-input[data-idx="${idx}"]`);
		const amtEl = document.querySelector(`.rw-cost-amt-input[data-idx="${idx}"]`);
		if (!pctEl || !amtEl) return;

		const confirmed = typeof showInlineConfirm === 'function'
			? await showInlineConfirm('Update the related Cost Amount for this impact level?', { confirmText: 'Update Amount', cancelText: 'No' })
			: false;
		if (confirmed) {
			const pct = parseFloat(pctEl.value) || 0;
			amtEl.value = Math.round((budget * pct / 100) * 100) / 100;
		}
	};

	window.onImpactAmtChange = async function(idx) {
		const budget = parseFloat(document.getElementById('rw-project-budget')?.value) || 0;
		if (budget <= 0) return;
		const pctEl = document.querySelector(`.rw-cost-input[data-idx="${idx}"]`);
		const amtEl = document.querySelector(`.rw-cost-amt-input[data-idx="${idx}"]`);
		if (!pctEl || !amtEl) return;

		const confirmed = typeof showInlineConfirm === 'function'
			? await showInlineConfirm('Update the related Cost % for this impact level?', { confirmText: 'Update %', cancelText: 'No' })
			: false;
		if (confirmed) {
			const amt = parseFloat(amtEl.value) || 0;
			pctEl.value = Math.round(((amt / budget) * 100) * 100) / 100;
		}
	};

	window.openRiskWeightsModal = async function() {
		const boardDir = getRiskBoardKey();
		const dlg = document.getElementById('riskWeightsDlg');
		if (!boardDir || !dlg) return;

		try {
			const res = await fetch(`/modules/risk_management/api/config/${encodeURIComponent(boardDir)}`);
			const data = await res.json();
			if (data.status === 'ok' && data.config) {
				renderRiskWeightsForm(data.config);
				dlg.showModal();
			}
		} catch (err) {
			console.error("Failed to load risk weights:", err);
			if (typeof showInlineToast === 'function') showInlineToast("Failed to load risk weights", "error");
		}
	};

	window.saveRiskWeights = async function() {
		const boardDir = getRiskBoardKey();
		if (!boardDir || !currentRiskConfig) return;

		const rawCw = parseInt(document.getElementById('rw-objective-slider')?.value, 10);
		const cw = Math.max(0, Math.min(100, Number.isFinite(rawCw) ? rawCw : 50));
		const tw = 100 - cw;
		currentRiskConfig.objective_weights = { time_weight: tw, cost_weight: cw };
		currentRiskConfig.cost_currency = document.getElementById('rw-cost-currency')?.value || '€';
		currentRiskConfig.project_budget = Math.max(0, parseFloat(document.getElementById('rw-project-budget')?.value) || 0);
		currentRiskConfig.cost_mode = document.getElementById('rw-cost-mode')?.value || 'pct';

		document.querySelectorAll('.rw-prob-input').forEach(el => {
			const idx = parseInt(el.dataset.idx, 10);
			if (currentRiskConfig.likelihood_levels[idx]) {
				currentRiskConfig.likelihood_levels[idx].probability_pct = Math.max(1, Math.min(100, parseInt(el.value, 10) || 10));
			}
		});
		document.querySelectorAll('.rw-time-input').forEach(el => {
			const idx = parseInt(el.dataset.idx, 10);
			if (currentRiskConfig.impact_levels[idx]) {
				currentRiskConfig.impact_levels[idx].time_days = Math.max(0, parseInt(el.value, 10) || 0);
			}
		});
		document.querySelectorAll('.rw-cost-input').forEach(el => {
			const idx = parseInt(el.dataset.idx, 10);
			if (currentRiskConfig.impact_levels[idx]) {
				currentRiskConfig.impact_levels[idx].cost_pct = Math.round(Math.max(0, parseFloat(el.value) || 0) * 100) / 100;
			}
		});
		document.querySelectorAll('.rw-cost-amt-input').forEach(el => {
			const idx = parseInt(el.dataset.idx, 10);
			if (currentRiskConfig.impact_levels[idx]) {
				currentRiskConfig.impact_levels[idx].cost_amount = Math.max(0, parseFloat(el.value) || 0);
			}
		});

		const res = await fetch(`/modules/risk_management/api/config/${encodeURIComponent(boardDir)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ config: currentRiskConfig })
		});
		if (res.ok) {
			document.getElementById('riskWeightsDlg').close();
			if (typeof showInlineToast === 'function') showInlineToast("Risk model weights saved", "success");
		} else if (typeof showInlineToast === 'function') {
			showInlineToast("Failed to save risk model weights", "error");
		}
	};

	window.resetRiskWeights = async function() {
		const boardDir = getRiskBoardKey();
		if (!boardDir) return;
		const res = await fetch(`/modules/risk_management/api/config/${encodeURIComponent(boardDir)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ reset: true })
		});
		const data = await res.json();
		if (res.ok && data.config) {
			renderRiskWeightsForm(data.config);
			if (typeof showInlineToast === 'function') showInlineToast("Reset to default Figure 3 weights", "info");
		}
	};
})();
