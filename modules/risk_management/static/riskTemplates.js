// -------------------------------------------------
// ---- Sample Risk Register Import Wizard ---------
// -------------------------------------------------

(function() {
	let tplCategories = [];
	let selectedKeys = new Set();
	let activePreviewKey = null;

	function sanitizePreviewHtml(html) {
		const raw = String(html || '');
		const tmp = document.createElement('div');
		tmp.innerHTML = raw;
		tmp.querySelectorAll('script, iframe, object, embed').forEach(el => el.remove());
		tmp.querySelectorAll('*').forEach(el => {
			[...el.attributes].forEach(attr => {
				if (attr.name.toLowerCase().startsWith('on')) el.removeAttribute(attr.name);
			});
		});
		return tmp.innerHTML || '—';
	}

	function esc(s) {
		return String(s ?? '')
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;');
	}

	function getRiskBoardDir() {
		return (window.APP_CONFIG && window.APP_CONFIG.boardDir) ? window.APP_CONFIG.boardDir : '';
	}

	function isRiskRegisterBoard() {
		return getRiskBoardDir().endsWith('/.risk_management');
	}

	function keyOf(cat, title) {
		return `${cat}::${title}`;
	}

	function findCardByKey(k) {
		for (const cat of tplCategories) {
			for (const c of (cat.cards || [])) {
				if (keyOf(cat.title, c.title) === k) return c;
			}
		}
		return null;
	}

	function getFilteredCategories() {
		const catFilter = document.getElementById('rtpl-cat-filter')?.value || 'ALL';
		const q = (document.getElementById('rtpl-search')?.value || '').trim().toLowerCase();
		const out = [];
		for (const cat of tplCategories) {
			if (catFilter !== 'ALL' && cat.title !== catFilter) continue;
			const matchingCards = (cat.cards || []).filter(c => {
				if (!q) return true;
				const hay = `${c.title} ${c.content} ${c.hint} ${cat.title}`.toLowerCase();
				return hay.includes(q);
			});
			if (matchingCards.length > 0) {
				out.push({ ...cat, cards: matchingCards });
			}
		}
		return out;
	}

	function updateFooterCount() {
		const countEl = document.getElementById('rtpl-selected-count');
		const btnEl = document.getElementById('rtpl-import-btn');
		const n = selectedKeys.size;
		if (countEl) countEl.textContent = `Selected: ${n} risk(s)`;
		if (btnEl) {
			btnEl.textContent = `📥 Import Selected (${n})`;
			btnEl.disabled = n === 0;
			btnEl.style.opacity = n === 0 ? '0.5' : '1';
			btnEl.style.cursor = n === 0 ? 'not-allowed' : 'pointer';
		}
	}

	function renderPreview(card) {
		const prevEl = document.getElementById('rtpl-preview');
		if (!prevEl) return;
		if (!card) {
			prevEl.innerHTML = '<div style="color:#64748b; font-size:0.88em;">Click any sample risk on the left to preview its description and guidance hint before importing.</div>';
			return;
		}
		const k = keyOf(card.category, card.title);
		const isChecked = selectedKeys.has(k);
		const toggleBtn = card.already_imported
			? '<span style="background:#dcfce7; color:#166534; padding:4px 10px; border-radius:999px; font-size:0.8em; font-weight:700;">✓ Already on Board</span>'
			: `<button type="button" onclick="toggleRiskTemplateCard('${esc(k)}')" style="padding:5px 12px; border:1px solid ${isChecked ? '#0284c7' : '#cbd5e1'}; background:${isChecked ? '#e0f2fe' : '#fff'}; color:${isChecked ? '#0369a1' : '#0f172a'}; border-radius:6px; cursor:pointer; font-size:0.82em; font-weight:700;">${isChecked ? '✓ Marked for Import' : '+ Mark for Import'}</button>`;

		prevEl.innerHTML = `
			<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
				<div>
					<div style="font-size:0.76em; font-weight:700; color:#0284c7; text-transform:uppercase; letter-spacing:0.03em;">${esc(card.category)}</div>
					<h3 style="margin:3px 0 0; font-size:1.05em; color:#0f172a;">${esc(card.title)}</h3>
				</div>
				${toggleBtn}
			</div>
			<div style="background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
				<div style="font-size:0.76em; font-weight:700; color:#64748b; margin-bottom:4px;">DESCRIPTION / CONTENT</div>
				<div style="font-size:0.88em; color:#1e293b; line-height:1.5;">${sanitizePreviewHtml(card.content)}</div>
			</div>
			<div style="background:#fefce8; border:1px solid #fde047; border-radius:8px; padding:12px;">
				<div style="font-size:0.76em; font-weight:700; color:#854d0e; margin-bottom:4px;">💡 SIGNALS / HINT</div>
				<div style="font-size:0.86em; color:#713f12; line-height:1.5;">${esc(card.hint || 'No hint provided.')}</div>
			</div>
		`;
	}

	window.renderRiskTemplateList = function() {
		const listEl = document.getElementById('rtpl-list');
		if (!listEl) return;
		const filtered = getFilteredCategories();
		if (filtered.length === 0) {
			listEl.innerHTML = '<div style="color:#64748b; font-size:0.86em; padding:16px; text-align:center;">No sample risks match your filter.</div>';
			updateFooterCount();
			return;
		}

		listEl.innerHTML = filtered.map(cat => {
			const avail = cat.cards.filter(c => !c.already_imported);
			const allChecked = avail.length > 0 && avail.every(c => selectedKeys.has(keyOf(cat.title, c.title)));
			const someChecked = avail.some(c => selectedKeys.has(keyOf(cat.title, c.title)));
			const rows = cat.cards.map(c => {
				const k = keyOf(cat.title, c.title);
				const isSel = selectedKeys.has(k);
				const isActive = activePreviewKey === k;
				const badge = c.already_imported
					? '<span style="background:#dcfce7; color:#166534; padding:1px 6px; border-radius:4px; font-size:0.72em; font-weight:700; flex-shrink:0;">Imported</span>'
					: '';
				return `<div onclick="previewRiskTemplateCard('${esc(k)}')" style="display:flex; align-items:center; gap:8px; padding:6px 8px; border-radius:6px; cursor:pointer; background:${isActive ? '#eff6ff' : 'transparent'}; border:1px solid ${isActive ? '#93c5fd' : 'transparent'};">
					<input type="checkbox" ${c.already_imported ? 'disabled checked' : (isSel ? 'checked' : '')} onclick="event.stopPropagation(); toggleRiskTemplateCard('${esc(k)}')" style="cursor:${c.already_imported ? 'default' : 'pointer'};">
					<span style="flex:1; font-size:0.84em; color:${c.already_imported ? '#64748b' : '#0f172a'}; font-weight:${isActive ? '700' : '500'};">${esc(c.title)}</span>
					${badge}
				</div>`;
			}).join('');

			return `<div style="border:1px solid #e2e8f0; border-radius:8px; overflow:hidden; flex-shrink:0;">
				<div style="background:#f8fafc; padding:7px 10px; border-bottom:1px solid #e2e8f0; display:flex; align-items:center; justify-content:space-between; gap:8px;">
					<label style="display:flex; align-items:center; gap:7px; font-size:0.84em; font-weight:700; color:#0f172a; cursor:pointer;">
						<input type="checkbox" ${avail.length === 0 ? 'disabled checked' : (allChecked ? 'checked' : '')} data-cat="${esc(cat.title)}" class="rtpl-cat-cb" onchange="toggleRiskTemplateCategory('${esc(cat.title)}', this.checked)">
						<span>${esc(cat.title)}</span>
					</label>
					<span style="font-size:0.75em; color:#64748b;">${cat.cards.length} risk(s)</span>
				</div>
				<div style="padding:4px 6px; display:flex; flex-direction:column; gap:2px;">${rows}</div>
			</div>`;
		}).join('');

		// Set indeterminate state on partial category checkboxes
		listEl.querySelectorAll('.rtpl-cat-cb').forEach(cb => {
			const cTitle = cb.getAttribute('data-cat');
			const cat = filtered.find(x => x.title === cTitle);
			if (!cat) return;
			const avail = cat.cards.filter(c => !c.already_imported);
			const checkedCnt = avail.filter(c => selectedKeys.has(keyOf(cat.title, c.title))).length;
			cb.indeterminate = checkedCnt > 0 && checkedCnt < avail.length;
		});

		updateFooterCount();
	};

	window.previewRiskTemplateCard = function(k) {
		activePreviewKey = k;
		window.renderRiskTemplateList();
		renderPreview(findCardByKey(k));
	};

	window.toggleRiskTemplateCard = function(k) {
		const card = findCardByKey(k);
		if (!card || card.already_imported) return;
		if (selectedKeys.has(k)) selectedKeys.delete(k);
		else selectedKeys.add(k);
		activePreviewKey = k;
		window.renderRiskTemplateList();
		renderPreview(card);
	};

	window.toggleRiskTemplateCategory = function(catTitle, checked) {
		const filtered = getFilteredCategories().find(c => c.title === catTitle);
		if (!filtered) return;
		filtered.cards.forEach(c => {
			if (c.already_imported) return;
			const k = keyOf(catTitle, c.title);
			if (checked) selectedKeys.add(k);
			else selectedKeys.delete(k);
		});
		window.renderRiskTemplateList();
		if (activePreviewKey) renderPreview(findCardByKey(activePreviewKey));
	};

	window.selectVisibleRiskTemplates = function(checked) {
		getFilteredCategories().forEach(cat => {
			cat.cards.forEach(c => {
				if (c.already_imported) return;
				const k = keyOf(cat.title, c.title);
				if (checked) selectedKeys.add(k);
				else selectedKeys.delete(k);
			});
		});
		window.renderRiskTemplateList();
		if (activePreviewKey) renderPreview(findCardByKey(activePreviewKey));
	};

	async function loadTemplateCatalog() {
		const boardDir = getRiskBoardDir();
		if (!boardDir) return null;
		const res = await fetch(`/modules/risk_management/api/templates/${encodeURIComponent(boardDir)}`);
		if (!res.ok) return null;
		return res.json();
	}

	window.openRiskTemplatesWizard = async function() {
		const dlg = document.getElementById('riskTemplatesDlg');
		if (!dlg) return;
		const data = await loadTemplateCatalog();
		if (!data || data.status !== 'ok') return;

		tplCategories = data.categories || [];
		selectedKeys = new Set();
		activePreviewKey = null;

		const catSel = document.getElementById('rtpl-cat-filter');
		if (catSel) {
			catSel.innerHTML = '<option value="ALL">All Categories</option>' +
				tplCategories.map(c => `<option value="${esc(c.title)}">${esc(c.title)}</option>`).join('');
		}
		const searchEl = document.getElementById('rtpl-search');
		if (searchEl) searchEl.value = '';

		const totalAvail = tplCategories.reduce((acc, c) => acc + c.cards.filter(x => !x.already_imported).length, 0);
		const loadAllBtn = document.getElementById('rtpl-load-all-btn');
		if (loadAllBtn) {
			loadAllBtn.textContent = `⚡ Load All (${totalAvail})`;
			loadAllBtn.disabled = totalAvail === 0;
			loadAllBtn.style.opacity = totalAvail === 0 ? '0.5' : '1';
		}

		// Auto-select first card for preview
		const firstCard = tplCategories[0]?.cards?.[0];
		if (firstCard) {
			activePreviewKey = keyOf(tplCategories[0].title, firstCard.title);
		}
		window.renderRiskTemplateList();
		renderPreview(firstCard || null);
		dlg.showModal();
	};

	window.dismissRiskTemplatesWizard = async function() {
		const boardDir = getRiskBoardDir();
		document.getElementById('riskTemplatesDlg')?.close();
		if (boardDir) {
			await fetch(`/modules/risk_management/api/templates/import/${encodeURIComponent(boardDir)}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ mode: 'dismiss' })
			}).catch(() => {});
		}
	};

	async function executeImport(payload) {
		const boardDir = getRiskBoardDir();
		if (!boardDir) return;
		const res = await fetch(`/modules/risk_management/api/templates/import/${encodeURIComponent(boardDir)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload)
		});
		const data = await res.json().catch(() => ({}));
		if (res.ok && data.status === 'ok') {
			document.getElementById('riskTemplatesDlg')?.close();
			if (typeof showInlineToast === 'function') {
				showInlineToast(`Imported ${data.imported_count} sample risk(s)`, 'success');
			}
			window.location.reload();
		} else if (typeof showInlineToast === 'function') {
			showInlineToast(data.message || 'Import failed', 'error');
		}
	}

	window.importAllRiskTemplates = function() {
		executeImport({ mode: 'all' });
	};

	window.importSelectedRiskTemplates = function() {
		if (selectedKeys.size === 0) return;
		const items = [...selectedKeys].map(k => {
			const idx = k.indexOf('::');
			return { category: k.slice(0, idx), title: k.slice(idx + 2) };
		});
		executeImport({ mode: 'selected', items });
	};

	function injectSampleRisksButton() {
		if (!isRiskRegisterBoard()) return;
		const actions = document.querySelector('.header-actions, .board-header-actions');
		if (!actions || document.getElementById('btn-risk-sample-wizard')) return;
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.id = 'btn-risk-sample-wizard';
		btn.className = 'header-btn';
		btn.innerHTML = '📥 Sample Risks';
		btn.title = 'Import sample risks from template library';
		btn.onclick = () => window.openRiskTemplatesWizard();
		actions.insertBefore(btn, actions.firstChild);
	}

	document.addEventListener('DOMContentLoaded', async () => {
		if (!isRiskRegisterBoard()) return;
		injectSampleRisksButton();
		const data = await loadTemplateCatalog().catch(() => null);
		if (data && data.status === 'ok' && data.should_auto_open) {
			window.openRiskTemplatesWizard();
		}
	});
})();
