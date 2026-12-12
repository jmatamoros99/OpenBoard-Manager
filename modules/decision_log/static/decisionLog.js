(function () {
	const DEFAULT_DECISION_PROPOSED_TAG_ID = 'tag-1796891801916';

	function isDecisionLogBoard() {
		const boardDir = String((window.APP_CONFIG && window.APP_CONFIG.boardDir) || '');
		return boardDir.endsWith('.decision_log');
	}

	function resolveProposedTagId() {
		const tagSources = [
			window.globalTagsData,
			window.APP_CONFIG && window.APP_CONFIG.tagsData,
			window.APP_CONFIG && window.APP_CONFIG.globalTags
		];
		for (const src of tagSources) {
			if (!src || !Array.isArray(src.categories)) continue;
			const decCat = src.categories.find(c =>
				c.id === 'cat-1796891785397' || String(c.name || '').trim().toLowerCase() === 'decision'
			);
			if (decCat && Array.isArray(decCat.tags)) {
				const proposed = decCat.tags.find(t =>
					t.id === DEFAULT_DECISION_PROPOSED_TAG_ID || String(t.name || '').trim().toLowerCase() === 'proposed'
				);
				if (proposed && proposed.id) return proposed.id;
			}
		}
		return DEFAULT_DECISION_PROPOSED_TAG_ID;
	}

	function getTodayLocalISO() {
		const now = new Date();
		const y = now.getFullYear();
		const m = String(now.getMonth() + 1).padStart(2, '0');
		const d = String(now.getDate()).padStart(2, '0');
		return `${y}-${m}-${d}`;
	}

	window.insertDecisionTemplate = function () {
		if (typeof quill === 'undefined' || !quill) return;
		const existing = (quill.getText() || '').toLowerCase();
		if (existing.includes('situation:') && existing.includes('rationale')) {
			quill.focus();
			return;
		}
		const tplHtml =
			'<h3>Situation:</h3>' +
			'<ul><li><b>Description of the situation:</b>&nbsp;</li></ul>' +
			'<h3>Decision</h3>' +
			'<ul><li><b>What you choose or propose:</b>&nbsp;</li></ul>' +
			'<h3>Owner &amp; Stakeholders</h3>' +
			'<ul>' +
			'<li><b>Who made the call:</b>&nbsp;</li>' +
			'<li><b>Who contributed:</b>&nbsp;</li>' +
			'<li><b>Who needs to know:</b>&nbsp;</li>' +
			'</ul>' +
			'<h3>Rationale and alternatives:</h3>' +
			'<ul>' +
			'<li><b>Rationale:</b>&nbsp;</li>' +
			'<li><b>Alternatives:</b>&nbsp;</li>' +
			'</ul>' +
			'<h3>Impact:</h3>' +
			'<ul><li><b>Impact analysis:</b>&nbsp;</li></ul>' +
			'<h3>Review date:</h3>' +
			'<ul><li>Refer to the card\'s <b>Deadline</b>&nbsp;</li></ul>';
		const endIdx = Math.max(0, quill.getLength() - 1);
		quill.clipboard.dangerouslyPasteHTML(endIdx, tplHtml, 'user');
		quill.focus();
	};

	window.addEventListener('openboard:card-modal-opened', function (e) {
		if (!isDecisionLogBoard()) return;

		// 1. Show general Decision Log hint + template button on both new and existing cards
		const bar = document.getElementById('riskClassificationHintBar');
		const textEl = document.getElementById('riskClassificationHintText');
		const evBtn = document.getElementById('insertRiskEvidenceBtn');
		if (bar && textEl) {
			bar.style.display = 'flex';
			textEl.textContent = '';
			const strong = document.createElement('strong');
			strong.textContent = '💡 Decision guide: ';
			textEl.appendChild(strong);
			textEl.appendChild(document.createTextNode(
				'Capture the situation, chosen option, owner & stakeholders, rationale & alternatives, expected impact, and set a review deadline.'
			));
		}
		if (evBtn) {
			evBtn.style.display = '';
			evBtn.textContent = '+ Decision Template';
			evBtn.onclick = window.insertDecisionTemplate;
		}

		// Clear any prior deadline validation highlight
		const deadlineEl = document.getElementById('deadline');
		if (deadlineEl) {
			deadlineEl.style.borderColor = '';
			if (!deadlineEl.dataset.dlClearBound) {
				deadlineEl.dataset.dlClearBound = '1';
				deadlineEl.addEventListener('input', () => { deadlineEl.style.borderColor = ''; });
				deadlineEl.addEventListener('change', () => { deadlineEl.style.borderColor = ''; });
			}
		}

		// 2. New card defaults: Start Date = today, auto-tag Decision -> Proposed
		const detail = (e && e.detail) || {};
		if (detail.isNew) {
			const startEl = document.getElementById('start_date');
			if (startEl && !startEl.value) {
				startEl.value = getTodayLocalISO();
			}

			const proposedId = resolveProposedTagId();
			if (typeof currentCardLabels !== 'undefined' && Array.isArray(currentCardLabels)) {
				if (!currentCardLabels.includes(proposedId)) {
					currentCardLabels.push(proposedId);
					const labelsInput = document.getElementById('card_labels_input');
					if (labelsInput) labelsInput.value = JSON.stringify(currentCardLabels);
					if (typeof updateActiveLabelsDisplay === 'function') {
						updateActiveLabelsDisplay();
					}
				}
			}
		}
	});

	window.addEventListener('openboard:card-modal-saving', function (e) {
		if (!isDecisionLogBoard()) return;

		const deadlineEl = document.getElementById('deadline');
		const val = deadlineEl ? String(deadlineEl.value || '').trim() : '';
		if (!val) {
			e.preventDefault();
			if (deadlineEl) {
				deadlineEl.style.borderColor = '#dc3545';
				deadlineEl.focus();
			}
			if (typeof showInlineToast === 'function') {
				showInlineToast('Please set a Deadline (review date) before saving this decision.', 'warning');
			} else {
				alert('Please set a Deadline (review date) before saving this decision.');
			}
		}
	});
	function lockDecisionLogLists() {
		if (!isDecisionLogBoard()) return;

		// Prevent inline editing of list names
		document.querySelectorAll('.list-title-editable').forEach(el => {
			el.removeAttribute('contenteditable');
			el.removeAttribute('onblur');
			el.removeAttribute('onkeydown');
			el.style.cursor = 'default';
		});

		// Remove Rename list..., color picker, and archive_list/delete_list from .list-menu
		// while preserving Archive all cards and Delete all cards
		document.querySelectorAll('.list-menu').forEach(menu => {
			if (menu.dataset.dlPruned === '1') return;
			menu.dataset.dlPruned = '1';

			menu.querySelectorAll('.color-grid, button[onclick*="setListColor"], button[onclick*="archive_list"], button[onclick*="delete_list"]').forEach(el => {
				el.style.display = 'none';
			});
			menu.querySelectorAll('input[id^="custom-color-"]').forEach(inp => {
				if (inp.parentElement) inp.parentElement.style.display = 'none';
			});
			menu.querySelectorAll('button').forEach(btn => {
				const txt = (btn.textContent || '').trim().toLowerCase();
				if (txt.startsWith('rename list')) {
					btn.style.display = 'none';
				}
			});
			const removeColorBtn = menu.querySelector('button[onclick*="setListColor"][onclick*="null"]');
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

	function initDecisionLogLists() {
		lockDecisionLogLists();
		const canvas = document.querySelector('.canvas');
		if (canvas && typeof MutationObserver === 'function') {
			new MutationObserver(() => lockDecisionLogLists()).observe(canvas, { childList: true, subtree: true });
		}
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', initDecisionLogLists);
	} else {
		initDecisionLogLists();
	}
})();
