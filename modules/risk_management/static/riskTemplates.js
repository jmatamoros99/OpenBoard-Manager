// -------------------------------------------------
// ---- Sample Risk Register Import & Convert ------
// -------------------------------------------------

(function() {
	let tplCategories = [];
	let selectedKeys = new Set();
	let activePreviewKey = null;
	let rcvtQuill = null;

	function esc(s) {
		return String(s ?? '')
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;');
	}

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

	function getRiskBoardDir() {
		return (window.APP_CONFIG && window.APP_CONFIG.boardDir) ? window.APP_CONFIG.boardDir : '';
	}

	function isRiskRegisterBoard() {
		return getRiskBoardDir().endsWith('/.risk_management');
	}

	function keyOf(source, cat, title) {
		return `${source || 'sample'}::${cat}::${title}`;
	}

	function findCardByKey(k) {
		for (const cat of tplCategories) {
			for (const c of (cat.cards || [])) {
				if (keyOf(c.source, cat.title, c.title) === k) return c;
			}
		}
		return null;
	}

	function sourceBadgeHtml(src) {
		if (src === 'global') {
			return '<span style="background:#e0f2fe; color:#0369a1; padding:1px 6px; border-radius:4px; font-size:0.71em; font-weight:700; flex-shrink:0;">🌐 Global</span>';
		}
		if (src === 'project') {
			return '<span style="background:#f3e8ff; color:#7e22ce; padding:1px 6px; border-radius:4px; font-size:0.71em; font-weight:700; flex-shrink:0;">📁 Project</span>';
		}
		return '<span style="background:#f1f5f9; color:#475569; padding:1px 6px; border-radius:4px; font-size:0.71em; font-weight:700; flex-shrink:0;">Sample</span>';
	}

	function getFilteredCategories() {
		const srcFilter = document.getElementById('rtpl-source-filter')?.value || 'ALL';
		const catFilter = document.getElementById('rtpl-cat-filter')?.value || 'ALL';
		const q = (document.getElementById('rtpl-search')?.value || '').trim().toLowerCase();
		const out = [];
		for (const cat of tplCategories) {
			if (catFilter !== 'ALL' && cat.title !== catFilter) continue;
			const matchingCards = (cat.cards || []).filter(c => {
				if (srcFilter !== 'ALL' && (c.source || 'sample') !== srcFilter) return false;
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
		const k = keyOf(card.source, card.category, card.title);
		const isChecked = selectedKeys.has(k);
		const onBoardBadge = card.already_imported
			? '<span style="background:#dcfce7; color:#166534; padding:3px 8px; border-radius:999px; font-size:0.76em; font-weight:700;">✓ On Board</span>'
			: '';
		const toggleBtn = `<button type="button" onclick="toggleRiskTemplateCard('${esc(k)}')" style="padding:5px 12px; border:1px solid ${isChecked ? '#0284c7' : '#cbd5e1'}; background:${isChecked ? '#e0f2fe' : '#fff'}; color:${isChecked ? '#0369a1' : '#0f172a'}; border-radius:6px; cursor:pointer; font-size:0.82em; font-weight:700;">${isChecked ? '✓ Marked for Import' : '+ Mark for Import'}</button>`;

		const delBtn = card.deletable
			? `<button type="button" onclick="deleteProjectRiskTemplate('${esc(card.category)}', '${esc(card.title)}')" style="padding:5px 10px; border:1px solid #fecaca; background:#fef2f2; color:#dc2626; border-radius:6px; cursor:pointer; font-size:0.8em; font-weight:700;" title="Delete this project template">🗑️ Delete</button>`
			: '';

		prevEl.innerHTML = `
			<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
				<div>
					<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
						<span style="font-size:0.76em; font-weight:700; color:#0284c7; text-transform:uppercase; letter-spacing:0.03em;">${esc(card.category)}</span>
						${sourceBadgeHtml(card.source)}
						${onBoardBadge}
					</div>
					<h3 style="margin:3px 0 0; font-size:1.05em; color:#0f172a;">${esc(card.title)}</h3>
				</div>
				<div style="display:flex; gap:6px; align-items:center; flex-shrink:0;">
					${delBtn}
					${toggleBtn}
				</div>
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
		const visibleKeys = [];
		let firstVisibleCard = null;
		filtered.forEach(cat => {
			cat.cards.forEach(c => {
				if (!firstVisibleCard) firstVisibleCard = c;
				visibleKeys.push(keyOf(c.source, cat.title, c.title));
			});
		});

		if (!activePreviewKey || !visibleKeys.includes(activePreviewKey)) {
			if (firstVisibleCard) {
				activePreviewKey = keyOf(firstVisibleCard.source, firstVisibleCard.category, firstVisibleCard.title);
				renderPreview(firstVisibleCard);
			} else {
				activePreviewKey = null;
				renderPreview(null);
			}
		}

		if (filtered.length === 0) {
			listEl.innerHTML = '<div style="color:#64748b; font-size:0.86em; padding:16px; text-align:center;">No templates match your filter.</div>';
			updateFooterCount();
			return;
		}

		listEl.innerHTML = filtered.map(cat => {
			const allChecked = cat.cards.length > 0 && cat.cards.every(c => selectedKeys.has(keyOf(c.source, cat.title, c.title)));
			const rows = cat.cards.map(c => {
				const k = keyOf(c.source, cat.title, c.title);
				const isSel = selectedKeys.has(k);
				const isActive = activePreviewKey === k;
				const badge = c.already_imported
					? '<span style="background:#dcfce7; color:#166534; padding:1px 6px; border-radius:4px; font-size:0.72em; font-weight:700; flex-shrink:0;">On Board</span>'
					: '';
				return `<div onclick="previewRiskTemplateCard('${esc(k)}')" style="display:flex; align-items:center; gap:7px; padding:6px 8px; border-radius:6px; cursor:pointer; background:${isActive ? '#eff6ff' : 'transparent'}; border:1px solid ${isActive ? '#93c5fd' : 'transparent'};">
					<input type="checkbox" ${isSel ? 'checked' : ''} onclick="event.stopPropagation(); toggleRiskTemplateCard('${esc(k)}')" style="cursor:pointer;">
					<span style="flex:1; font-size:0.84em; color:#0f172a; font-weight:${isActive ? '700' : '500'};">${esc(c.title)}</span>
					${sourceBadgeHtml(c.source)}
					${badge}
				</div>`;
			}).join('');

			return `<div style="border:1px solid #e2e8f0; border-radius:8px; overflow:hidden; flex-shrink:0;">
				<div style="background:#f8fafc; padding:7px 10px; border-bottom:1px solid #e2e8f0; display:flex; align-items:center; justify-content:space-between; gap:8px;">
					<label style="display:flex; align-items:center; gap:7px; font-size:0.84em; font-weight:700; color:#0f172a; cursor:pointer;">
						<input type="checkbox" ${allChecked ? 'checked' : ''} data-cat="${esc(cat.title)}" class="rtpl-cat-cb" onchange="toggleRiskTemplateCategory('${esc(cat.title)}', this.checked)">
						<span>${esc(cat.title)}</span>
					</label>
					<span style="font-size:0.75em; color:#64748b;">${cat.cards.length} risk(s)</span>
				</div>
				<div style="padding:4px 6px; display:flex; flex-direction:column; gap:2px;">${rows}</div>
			</div>`;
		}).join('');

		listEl.querySelectorAll('.rtpl-cat-cb').forEach(cb => {
			const cTitle = cb.getAttribute('data-cat');
			const cat = filtered.find(x => x.title === cTitle);
			if (!cat) return;
			const checkedCnt = cat.cards.filter(c => selectedKeys.has(keyOf(c.source, cat.title, c.title))).length;
			cb.indeterminate = checkedCnt > 0 && checkedCnt < cat.cards.length;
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
		if (!card) return;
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
			const k = keyOf(c.source, catTitle, c.title);
			if (checked) selectedKeys.add(k);
			else selectedKeys.delete(k);
		});
		window.renderRiskTemplateList();
		if (activePreviewKey) renderPreview(findCardByKey(activePreviewKey));
	};

	window.selectVisibleRiskTemplates = function(checked) {
		getFilteredCategories().forEach(cat => {
			cat.cards.forEach(c => {
				const k = keyOf(c.source, cat.title, c.title);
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

		const srcSel = document.getElementById('rtpl-source-filter');
		if (srcSel) srcSel.value = 'ALL';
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

		const firstCat = tplCategories.find(c => (c.cards || []).length > 0);
		const firstCard = firstCat?.cards?.[0] || null;
		if (firstCard) {
			activePreviewKey = keyOf(firstCard.source, firstCat.title, firstCard.title);
		}
		window.renderRiskTemplateList();
		renderPreview(firstCard);
		if (!dlg.open) dlg.showModal();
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

	window.deleteProjectRiskTemplate = async function(category, title) {
		const boardDir = getRiskBoardDir();
		if (!boardDir) return;
		const ok = typeof showInlineConfirm === 'function'
			? await showInlineConfirm(`Delete project template "${title}"?`, { confirmText: 'Delete' })
			: window.confirm(`Delete project template "${title}"?`);
		if (!ok) return;

		const res = await fetch(`/modules/risk_management/api/templates/delete/${encodeURIComponent(boardDir)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ category, title })
		});
		if (res.ok) {
			if (typeof showInlineToast === 'function') showInlineToast(`Deleted project template "${title}"`, 'success');
			await window.openRiskTemplatesWizard();
		} else {
			const d = await res.json().catch(() => ({}));
			if (typeof showInlineToast === 'function') showInlineToast(d.message || 'Failed to delete template', 'error');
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
				showInlineToast(`Imported ${data.imported_count} template(s)`, 'success');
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
			const [source, category, ...rest] = k.split('::');
			return { source, category, title: rest.join('::') };
		});
		executeImport({ mode: 'selected', items });
	};

	// ---- Convert Card into Risk Template Wizard ----
	function ensureConvertQuill() {
		if (rcvtQuill || typeof window.Quill !== 'function') return rcvtQuill;
		const el = document.getElementById('rcvt-editor');
		if (!el) return null;
		rcvtQuill = new window.Quill(el, {
			theme: 'snow',
			modules: {
				toolbar: [
					['bold', 'italic', 'underline'],
					[{ list: 'ordered' }, { list: 'bullet' }],
					['link', 'clean']
				]
			}
		});
		return rcvtQuill;
	}

	window.openConvertRiskTemplateModal = async function(ctx) {
		const dlg = document.getElementById('riskConvertTemplateDlg');
		if (!dlg || !ctx) return;

		const errEl = document.getElementById('rcvt-error');
		if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }

		// Load card content & metadata
		const encodedBoard = ctx.boardDir.split('/').map(encodeURIComponent).join('/');
		const cardRes = await fetch(`/api/card/get/${encodedBoard}/${encodeURIComponent(ctx.listDir)}/${encodeURIComponent(ctx.filename)}`);
		if (!cardRes.ok) {
			if (typeof showInlineToast === 'function') showInlineToast('Failed to load card details', 'error');
			return;
		}
		const cardData = await cardRes.json();

		// Determine categories from DOM lists (clean title from .list-header-title / .list-title-text / h2 / h3)
		const listTitles = [];
		document.querySelectorAll('.list').forEach(l => {
			const t = l.querySelector('.list-title-text, .list-title, .list-header h3, .list-header h2, .list-header-title')?.textContent?.trim();
			if (t && !listTitles.includes(t)) listTitles.push(t);
		});
		const curListTitle = ctx.cardEl?.closest('.list')?.querySelector('.list-title-text, .list-title, .list-header h3, .list-header h2, .list-header-title')?.textContent?.trim()
			|| ctx.listDir.replace(/-[a-f0-9]+$/i, '').replace(/-_-/g, ' & ').replace(/-/g, ' ');

		const catSel = document.getElementById('rcvt-category');
		if (catSel) {
			const opts = listTitles.length ? listTitles : [curListTitle];
			catSel.innerHTML = opts.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
			if (opts.includes(curListTitle)) catSel.value = curListTitle;
		}

		const titleEl = document.getElementById('rcvt-title');
		if (titleEl) titleEl.value = cardData.title || '';
		const hintEl = document.getElementById('rcvt-hint');
		if (hintEl) hintEl.value = cardData.hint || '';

		const projRadio = document.querySelector('input[name="rcvt-scope"][value="project"]');
		if (projRadio) projRadio.checked = true;

		const q = ensureConvertQuill();
		if (q) {
			q.setContents([]);
			q.clipboard.dangerouslyPasteHTML(cardData.content || '');
		}

		dlg.showModal();
	};

	window.submitConvertRiskTemplate = async function() {
		const boardDir = getRiskBoardDir();
		const errEl = document.getElementById('rcvt-error');
		const saveBtn = document.getElementById('rcvt-save-btn');
		const scope = document.querySelector('input[name="rcvt-scope"]:checked')?.value || 'project';
		const category = (document.getElementById('rcvt-category')?.value || '').trim();
		const title = (document.getElementById('rcvt-title')?.value || '').trim();
		const hint = (document.getElementById('rcvt-hint')?.value || '').trim();
		const content = rcvtQuill ? rcvtQuill.root.innerHTML : '';

		const showErr = (msg) => {
			if (errEl) {
				errEl.textContent = msg;
				errEl.style.display = 'block';
			}
		};
		if (!category) return showErr('Please select a category.');
		if (!title) return showErr('Template title is required.');
		if (!hint) return showErr('Signals / Hint is required so future users know what to look for.');
		if (errEl) errEl.style.display = 'none';

		if (saveBtn) saveBtn.disabled = true;
		try {
			const res = await fetch(`/modules/risk_management/api/templates/convert/${encodeURIComponent(boardDir)}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ scope, category, title, content, hint })
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok || data.status !== 'ok') {
				return showErr(data.message || 'Failed to save template.');
			}
			document.getElementById('riskConvertTemplateDlg')?.close();
			if (typeof showInlineToast === 'function') {
				showInlineToast(`Saved "${title}" as ${scope === 'global' ? 'Global' : 'Project'} template`, 'success');
			}
		} catch (e) {
			showErr(e.message || 'Network error while saving template.');
		} finally {
			if (saveBtn) saveBtn.disabled = false;
		}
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
		btn.title = 'Import sample, global, or project risk templates';
		btn.onclick = () => window.openRiskTemplatesWizard();
		actions.insertBefore(btn, actions.firstChild);
	}

	function pruneRiskListActionMenus() {
		if (!isRiskRegisterBoard()) return;
		document.querySelectorAll('.list-menu').forEach(menu => {
			if (menu.dataset.riskPruned === '1') return;
			menu.dataset.riskPruned = '1';

			menu.querySelectorAll('.color-grid, button[onclick*="setListColor"], button[onclick*="archive_list"], button[onclick*="delete_list"]').forEach(el => {
				el.style.display = 'none';
			});
			menu.querySelectorAll('input[id^="custom-color-"]').forEach(inp => {
				if (inp.parentElement) inp.parentElement.style.display = 'none';
			});

			let removeColorBtn = menu.querySelector('button[onclick*="setListColor"][onclick*="null"]');
			if (removeColorBtn && removeColorBtn.nextElementSibling && removeColorBtn.nextElementSibling.tagName === 'HR') {
				removeColorBtn.nextElementSibling.style.display = 'none';
			}

			menu.querySelectorAll('div').forEach(d => {
				const txt = (d.textContent || '').trim();
				if (txt === 'Theme Colors:' || txt === 'Standard Colors:') {
					d.style.display = 'none';
				}
			});
		});
	}

	document.addEventListener('DOMContentLoaded', async () => {
		if (!isRiskRegisterBoard()) return;
		injectSampleRisksButton();
		pruneRiskListActionMenus();

		const canvas = document.querySelector('.canvas');
		if (canvas && typeof MutationObserver === 'function') {
			new MutationObserver(() => pruneRiskListActionMenus()).observe(canvas, { childList: true, subtree: true });
		}

		const data = await loadTemplateCatalog().catch(() => null);
		if (data && data.status === 'ok' && data.should_auto_open) {
			window.openRiskTemplatesWizard();
		}
	});
})();
