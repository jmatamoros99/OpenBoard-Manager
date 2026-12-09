(function () {
	function esc(s) {
		return String(s ?? '')
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;');
	}

	function isEpicCard(c, epicTagId) {
		return Boolean(epicTagId && c && Array.isArray(c.labels) && c.labels.includes(epicTagId));
	}

	function renderCardPillsHtml(c, tagsMap) {
		if (!c) return '';
		const pills = [];
		if (c.start_date) {
			pills.push(`<span class="ep-date-pill" title="Start date">🗓️ ${esc(c.start_date)}</span>`);
		}
		if (c.deadline) {
			pills.push(`<span class="ep-date-pill" title="Deadline">📅 ${esc(c.deadline)}</span>`);
		}
		if (Array.isArray(c.labels) && tagsMap) {
			c.labels.forEach(tid => {
				const tag = tagsMap[tid];
				if (tag && !tag.hidden) {
					pills.push(`<span class="ep-tag-pill" style="background:${esc(tag.color)};">${esc(tag.name)}</span>`);
				}
			});
		}
		return pills.join('');
	}

	window.BacklogCardPanelUtils = {
		esc,
		isEpicCard,
		renderCardPillsHtml
	};

	/**
	 * Creates a reusable Backlog Card Panel with search, list filter, sort,
	 * transitive dependency stacking, Epic colors, dependency borders, pills,
	 * and optional drag-to-swimlane support.
	 */
	window.createBacklogCardPanel = function (config) {
		const cfg = config || {};
		let cards = Array.isArray(cfg.cards) ? cfg.cards : [];
		let lastSig = '';
		const unstackedParentIds = new Set();
		const cardById = new Map();
		const allDepTargetIds = new Set();

		function rebuildIndex() {
			cardById.clear();
			allDepTargetIds.clear();
			cards.forEach(c => {
				if (c && c.id) cardById.set(c.id, c);
			});
			cards.forEach(c => {
				if (c && Array.isArray(c.depends_on)) {
					c.depends_on.forEach(depId => {
						if (depId) allDepTargetIds.add(depId);
					});
				}
			});
		}

		function getCardDependenciesInScope(card, allowedIdsSet) {
			if (!card || !Array.isArray(card.depends_on) || card.depends_on.length === 0) return [];
			const result = [];
			const visited = new Set([card.id]);
			const queue = [...card.depends_on];
			while (queue.length > 0) {
				const depId = queue.shift();
				if (!depId || visited.has(depId)) continue;
				visited.add(depId);
				const child = cardById.get(depId);
				if (child && (!allowedIdsSet || allowedIdsSet.has(depId))) {
					result.push(child);
					if (Array.isArray(child.depends_on)) {
						child.depends_on.forEach(subId => {
							if (!visited.has(subId)) queue.push(subId);
						});
					}
				}
			}
			return result;
		}

		function populateListFilter() {
			const sel = cfg.listFilterEl;
			if (!sel) return;
			const cur = sel.value;
			const lists = [];
			const seen = new Set();
			cards.forEach(c => {
				const lt = c.list_title || '';
				if (lt && !seen.has(lt)) {
					seen.add(lt);
					lists.push(lt);
				}
			});
			sel.innerHTML = '<option value="">All Lists</option>' + lists.map(l => `<option value="${esc(l)}">${esc(l)}</option>`).join('');
			if ([...sel.options].some(o => o.value === cur)) sel.value = cur;
		}

		function render(opts) {
			const options = opts && typeof opts === 'object' ? opts : {};
			const anchorCardId = options.anchorCardId || null;
			const force = Boolean(options.force || anchorCardId);
			const listEl = cfg.containerEl;
			if (!listEl) return;

			const q = (cfg.searchInputEl?.value || '').toLowerCase().trim();
			const lf = cfg.listFilterEl?.value || '';
			const sortBy = cfg.sortSelectEl?.value || 'order';
			const activeId = typeof cfg.getActiveCardId === 'function' ? (cfg.getActiveCardId() || '') : '';

			const sig = `${q}|${lf}|${sortBy}|${activeId}|${cards.length}|${cards.map(c => `${c.id}:${c.planning?.effort_points ?? ''}:${c.planning?.priority_score ?? ''}`).join(',')}`;
			if (!force && sig === lastSig && listEl.children.length > 0) {
				return;
			}
			lastSig = sig;

			let filtered = cards.filter(c => {
				if (lf && c.list_title !== lf) return false;
				if (q && !`${c.title} ${c.id} ${c.list_title || ''}`.toLowerCase().includes(q)) return false;
				return true;
			});

			if (sortBy === 'priority') {
				filtered = [...filtered].sort((a, b) => (Number(b.planning?.priority_score || -1) - Number(a.planning?.priority_score || -1)));
			} else if (sortBy === 'effort') {
				filtered = [...filtered].sort((a, b) => (Number(a.planning?.effort_points || 9999) - Number(b.planning?.effort_points || 9999)));
			}

			if (Array.isArray(cfg.countEls)) {
				cfg.countEls.forEach(el => {
					if (el) el.textContent = filtered.length;
				});
			}

			const prevScrollTop = listEl.scrollTop;
			let prevAnchorOffset = null;
			if (anchorCardId) {
				const prevAnchorEl = listEl.querySelector(`.ep-card-item[data-card-id="${CSS.escape(anchorCardId)}"]`);
				if (prevAnchorEl) {
					prevAnchorOffset = prevAnchorEl.getBoundingClientRect().top - listEl.getBoundingClientRect().top;
				}
			}

			const frag = document.createDocumentFragment();
			const filteredById = new Set(filtered.map(c => c.id));
			const allChildIdsInFiltered = new Set();
			if (!q) {
				filtered.forEach(c => {
					getCardDependenciesInScope(c, filteredById).forEach(ch => allChildIdsInFiltered.add(ch.id));
				});
			}
			const renderedChildIds = new Set();
			const epicColor = cfg.epicColor || '';
			const epicTagId = cfg.epicTagId || '';
			const tagsMap = cfg.tagsMap || {};
			const depAssignedColor = cfg.depAssignedColor || '#3498db';
			const depTargetColor = cfg.depTargetColor || '#e74c3c';

			function appendCardItem(c, depChildren, isStackedParent) {
				const el = document.createElement('div');
				const epic = isEpicCard(c, epicTagId);
				el.dataset.cardId = c.id;
				el.className = 'ep-card-item'
					+ (cfg.draggable ? ' is-draggable' : '')
					+ (epic ? ' is-epic' : '')
					+ (isStackedParent ? ' is-stacked' : '')
					+ (activeId && activeId === c.id ? ' is-active' : '');
				if (epic && epicColor) {
					el.style.backgroundColor = epicColor;
				}
				if (Array.isArray(c.depends_on) && c.depends_on.length > 0) {
					el.style.borderLeft = `5px solid ${depAssignedColor}`;
				}
				if (allDepTargetIds.has(c.id)) {
					el.style.borderRight = `5px solid ${depTargetColor}`;
				}

				const eff = c.planning?.effort_points;
				const ts = c.planning?.effort_tshirt;
				const effBadge = eff !== '' && eff !== undefined
					? `<span class="ep-pill" style="display:inline-flex;align-items:center;border-radius:999px;border:1px solid #86efac;background:#f0fdf4;color:#166534;font-size:10px;font-weight:700;padding:1px 6px;">⏱️ ${ts ? `${esc(ts)} (${eff})` : `${eff} pts`}</span>`
					: '';
				const prio = c.planning?.priority_score;
				const prioLbl = c.planning?.priority_label;
				const prioBadge = prio !== '' && prio !== undefined
					? `<span class="ep-pill" style="display:inline-flex;align-items:center;border-radius:999px;border:1px solid #93c5fd;background:#eff6ff;color:#1e40af;font-size:10px;font-weight:700;padding:1px 6px;">🎯 ${prio}${prioLbl ? ` · ${esc(prioLbl)}` : ''}</span>`
					: '';
				const metaPills = renderCardPillsHtml(c, tagsMap);
				const stackBtnHtml = depChildren.length > 0
					? `<button type="button" class="ep-card-stack-btn ${isStackedParent ? '' : 'is-unstacked'}" title="${isStackedParent ? `Unstack ${depChildren.length} dependencies` : `Stack ${depChildren.length} dependencies`}">${isStackedParent ? '📂' : '🗂️'} ${depChildren.length}</button>`
					: '';

				el.innerHTML = `
					<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
						<div style="font-weight:700; font-size:0.86em; flex:1; min-width:0; color:#0f172a;">${esc(c.title)}</div>
						${stackBtnHtml}
					</div>
					${(metaPills || effBadge || prioBadge) ? `<div style="display:flex; gap:4px; flex-wrap:wrap; align-items:center; margin-top:2px;">${metaPills}${effBadge}${prioBadge}</div>` : ''}
				`;

				if (depChildren.length > 0) {
					const btn = el.querySelector('.ep-card-stack-btn');
					if (btn) {
						btn.addEventListener('click', (e) => {
							e.stopPropagation();
							e.preventDefault();
							if (unstackedParentIds.has(c.id)) unstackedParentIds.delete(c.id);
							else unstackedParentIds.add(c.id);
							render({ anchorCardId: c.id, force: true });
						});
					}
				}

				if (cfg.draggable) {
					el.draggable = true;
					el.addEventListener('dragstart', (e) => {
						e.dataTransfer.setData('text/plain', c.id);
						e.dataTransfer.effectAllowed = 'move';
						el.style.opacity = '0.4';
					});
					el.addEventListener('dragend', () => {
						el.style.opacity = '1';
					});
				}

				if (typeof cfg.onCardClick === 'function') {
					el.addEventListener('click', () => cfg.onCardClick(c));
				}
				frag.appendChild(el);
			}

			filtered.forEach(c => {
				if (!q && allChildIdsInFiltered.has(c.id)) return;
				const depChildren = getCardDependenciesInScope(c, filteredById);
				const isStackedParent = !q && depChildren.length > 0 && !unstackedParentIds.has(c.id);

				appendCardItem(c, depChildren, isStackedParent);

				if (!q && depChildren.length > 0 && !isStackedParent) {
					depChildren.forEach(child => {
						if (!renderedChildIds.has(child.id)) {
							renderedChildIds.add(child.id);
							appendCardItem(child, [], false);
						}
					});
				}
			});

			listEl.replaceChildren(frag);

			if (anchorCardId && prevAnchorOffset !== null) {
				const newAnchorEl = listEl.querySelector(`.ep-card-item[data-card-id="${CSS.escape(anchorCardId)}"]`);
				if (newAnchorEl) {
					listEl.scrollTop = Math.max(0, newAnchorEl.offsetTop - prevAnchorOffset);
					if (typeof cfg.onAfterRender === 'function') cfg.onAfterRender();
					return;
				}
			}
			listEl.scrollTop = prevScrollTop;
			if (typeof cfg.onAfterRender === 'function') cfg.onAfterRender();
		}

		if (cfg.searchInputEl) {
			cfg.searchInputEl.addEventListener('input', () => render({ force: true }));
		}
		if (cfg.listFilterEl) {
			cfg.listFilterEl.addEventListener('change', () => render({ force: true }));
		}
		if (cfg.sortSelectEl) {
			cfg.sortSelectEl.addEventListener('change', () => render({ force: true }));
		}

		rebuildIndex();

		return {
			setCards(nextCards) {
				cards = Array.isArray(nextCards) ? nextCards : [];
				rebuildIndex();
				lastSig = '';
			},
			populateListFilter,
			render,
			getCardDependenciesInScope,
			invalidate() { lastSig = ''; }
		};
	};
})();
