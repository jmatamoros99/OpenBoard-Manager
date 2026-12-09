(function () {
	const init = window.PLANNING_INIT || {};
	const boardDir = init.boardDir || '';
	let cards = Array.isArray(init.cards) ? init.cards : [];
	let sessions = Array.isArray(init.sessions) ? init.sessions : [];
	let activeSession = init.activeSession || null;
	const frameworks = Array.isArray(init.frameworks) ? init.frameworks : [];
	const tshirtMap = init.tshirtMap || {};
	const tshirtOrder = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
	const fibonacciDeck = init.fibonacciDeck || ['1', '2', '3', '5', '8', '13', '21', '40', '100', '?', '☕'];
	let latestWeights = init.latestWeights || { strategic_fit: 35, user_value: 35, revenue_cost: 30 };
	const epicColor = init.epicColor || '';
	const depAssignedColor = init.depAssignedColor || '#3498db';
	const depTargetColor = init.depTargetColor || '#e74c3c';
	const epicTagId = init.epicTagId || '';
	const tagsMap = init.tagsMap || {};
	const unstackedParentIds = new Set();

	const cardById = new Map();
	const allDepTargetIds = new Set();
	function rebuildCardIndex() {
		cardById.clear();
		allDepTargetIds.clear();
		cards.forEach(c => {
			cardById.set(c.id, c);
		});
		cards.forEach(c => {
			if (Array.isArray(c.depends_on)) {
				c.depends_on.forEach(depId => {
					if (depId) allDepTargetIds.add(depId);
				});
			}
		});
	}
	rebuildCardIndex();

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

	const CARD_META = {
		'0':    { color: '#94a3b8', effort: 'Trivial / No effort', desc: 'Already done, or a tiny configuration change taking minutes. Often bundled with another story.' },
		'½':    { color: '#10b981', effort: 'Minimal / Baseline', desc: "The simplest well-understood task (e.g., changing UI text or a minor bug fix). Serves as the team's 1-point benchmark." },
		'1':    { color: '#10b981', effort: 'Minimal / Baseline', desc: "The simplest well-understood task (e.g., changing UI text or a minor bug fix). Serves as the team's 1-point benchmark." },
		'XXS':  { color: '#10b981', effort: 'Minimal / Baseline (1 pt)', desc: 'Smallest well-understood task or tiny tweak.' },
		'2':    { color: '#22c55e', effort: 'Small', desc: 'Straightforward task with roughly twice the work of a 1, minimal unknowns, and clear steps.' },
		'XS':   { color: '#22c55e', effort: 'Small (2 pts)', desc: 'Straightforward task with minimal unknowns and clear steps.' },
		'3':    { color: '#84cc16', effort: 'Moderate', desc: 'Standard unit of sprint work; requires some logic, testing, or minor integration, but the path is clear.' },
		'S':    { color: '#84cc16', effort: 'Moderate (3 pts)', desc: 'Standard unit of work requiring some logic, testing, or minor integration.' },
		'5':    { color: '#eab308', effort: 'Medium-Large', desc: "Noticeable complexity or multiple moving parts; usually takes a significant chunk of a developer's sprint." },
		'M':    { color: '#eab308', effort: 'Medium-Large (5 pts)', desc: 'Noticeable complexity or multiple moving parts.' },
		'8':    { color: '#f97316', effort: 'Large', desc: 'High complexity, multiple dependencies, or technical unknowns. Often the largest story allowed into a sprint without splitting.' },
		'L':    { color: '#f97316', effort: 'Large (8 pts)', desc: 'High complexity, multiple dependencies, or technical unknowns.' },
		'13':   { color: '#ef4444', effort: 'Very Large', desc: 'Borderline too big for a single sprint. High risk; teams typically split this into smaller stories (e.g., an 8 and a 5).' },
		'XL':   { color: '#ef4444', effort: 'Very Large (13 pts)', desc: 'Borderline too big for a single sprint; consider splitting.' },
		'21':   { color: '#a855f7', effort: 'Epic / Unrefined', desc: 'Too large and uncertain to commit to in a sprint. Must be broken down during backlog refinement.' },
		'40':   { color: '#a855f7', effort: 'Epic / Unrefined', desc: 'Too large and uncertain to commit to in a sprint. Must be broken down during backlog refinement.' },
		'XXL':  { color: '#a855f7', effort: 'Epic / Unrefined (40 pts)', desc: 'Too large to commit to in a sprint; break down during refinement.' },
		'100':  { color: '#dc2626', effort: 'Epic / Unrefined', desc: 'Too large and uncertain to commit to in a sprint. Must be broken down during backlog refinement.' },
		'XXXL': { color: '#dc2626', effort: 'Epic / Unrefined (100 pts)', desc: 'Massive initiative; must be decomposed into smaller deliverables.' },
		'?':    { color: '#0284c7', effort: 'Unknown', desc: 'Insufficient information to estimate; requires Product Owner clarification or a research spike.' },
		'☕':   { color: '#92400e', effort: 'Break needed', desc: 'Signals the team is fatigued and needs a short pause before continuing estimation.' }
	};

	const USER_KEY = 'ob_planning_user';
	let currentUser = localStorage.getItem(USER_KEY) || '';
	let currentMode = 'poker'; // 'poker' | 'priority'
	let participants = [];
	let pollTimer = null;
	let pollInFlight = false;
	let isMutatingSession = false;
	let lastSidebarSig = '';
	const cardHtmlCache = new Map();
	const cardHtmlInFlight = new Set();
	if (init.activeCardId && init.activeCardHtml !== undefined) {
		cardHtmlCache.set(init.activeCardId, init.activeCardHtml || '');
	}

	async function ensureCardHtmlLoaded(cardId) {
		if (!cardId || cardHtmlCache.has(cardId) || cardHtmlInFlight.has(cardId)) return;
		cardHtmlInFlight.add(cardId);
		try {
			const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/card-body/${encodeURIComponent(cardId)}`);
			if (!res.ok) return;
			const data = await res.json();
			if (data.status === 'ok') {
				cardHtmlCache.set(cardId, data.html || '');
				const activeCard = getActiveCard();
				if (activeCard && activeCard.id === cardId && currentMode === 'poker') {
					const bodyEl = document.querySelector('#poker-active-card .ql-snow-view');
					if (bodyEl) {
						const renderedBody = sanitizeReadOnlyHtml(data.html || '');
						bodyEl.innerHTML = renderedBody || '<em style="color:var(--muted);">No description</em>';
					}
				}
			}
		} catch (_) {
		} finally {
			cardHtmlInFlight.delete(cardId);
		}
	}

	function esc(s) {
		return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function isEpicCard(c) {
		return Boolean(epicTagId && c && Array.isArray(c.labels) && c.labels.includes(epicTagId));
	}

	function renderCardPillsHtml(c) {
		if (!c) return '';
		const pills = [];
		if (c.start_date) {
			pills.push(`<span class="ep-date-pill" title="Start date">🗓️ ${esc(c.start_date)}</span>`);
		}
		if (c.deadline) {
			pills.push(`<span class="ep-date-pill" title="Deadline">📅 ${esc(c.deadline)}</span>`);
		}
		if (Array.isArray(c.labels)) {
			c.labels.forEach(tid => {
				const tag = tagsMap[tid];
				if (tag && !tag.hidden) {
					pills.push(`<span class="ep-tag-pill" style="background:${esc(tag.color)};">${esc(tag.name)}</span>`);
				}
			});
		}
		return pills.join('');
	}

	function sanitizeReadOnlyHtml(rawHtml) {
		const html = String(rawHtml || '').trim();
		if (!html) return '';
		try {
			const doc = new DOMParser().parseFromString(html, 'text/html');
			doc.querySelectorAll('script, style, iframe, object, embed, form, input, button, textarea, select').forEach(el => el.remove());
			doc.querySelectorAll('*').forEach(el => {
				Array.from(el.attributes).forEach(attr => {
					const name = attr.name.toLowerCase();
					const val = String(attr.value || '').trim().toLowerCase();
					if (name.startsWith('on')) {
						el.removeAttribute(attr.name);
					} else if ((name === 'href' || name === 'src') && (val.startsWith('javascript:') || val.startsWith('vbscript:') || val.startsWith('data:text/html'))) {
						el.removeAttribute(attr.name);
					}
				});
				if (el.tagName === 'A') {
					el.setAttribute('target', '_blank');
					el.setAttribute('rel', 'noopener noreferrer');
				}
			});
			return doc.body.innerHTML;
		} catch (_) {
			return esc(html.replace(/<[^>]+>/g, ' ').trim());
		}
	}

	function isLaunched() {
		return activeSession && activeSession.status === 'launched';
	}

	function isOwner() {
		return Boolean(activeSession && currentUser && activeSession.owner === currentUser);
	}

	function isOwnerLaunched() {
		return isLaunched() && isOwner();
	}

	function getActiveCard() {
		if (!activeSession || !activeSession.active_card_id) return null;
		return cards.find(c => c.id === activeSession.active_card_id) || null;
	}

	function toNumericEffort(val) {
		const raw = String(val || '').trim();
		if (raw === '½') return 0.5;
		if (raw === '?' || raw === '☕' || !raw) return null;
		const up = raw.toUpperCase();
		if (tshirtMap[up] !== undefined) return Number(tshirtMap[up]);
		const n = Number(raw);
		return Number.isFinite(n) ? n : null;
	}

	window.openIdentityGate = function () {
		const gate = document.getElementById('ep-name-gate');
		const inp = document.getElementById('ep-name-input');
		if (!gate || !inp) return;
		inp.value = currentUser;
		gate.style.display = 'flex';
		inp.focus();
	};

	window.confirmIdentity = function () {
		const inp = document.getElementById('ep-name-input');
		const name = (inp?.value || '').trim();
		if (!name) return alert('Please enter your name.');
		currentUser = name;
		localStorage.setItem(USER_KEY, name);
		document.getElementById('ep-name-gate').style.display = 'none';
		renderAll();
	};

	window.setMode = async function (mode) {
		currentMode = mode;
		document.getElementById('tab-poker').classList.toggle('active', mode === 'poker');
		document.getElementById('tab-priority').classList.toggle('active', mode === 'priority');
		renderStage();
		if (isOwnerLaunched() && activeSession && activeSession.active_mode !== mode) {
			try {
				const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession.slug)}/mode`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ user_name: currentUser, mode })
				});
				const data = await res.json();
				if (res.ok && data.status === 'ok') activeSession = data.session;
			} catch (_) {}
		}
	};

	function populateSessionSelect() {
		const sel = document.getElementById('ep-session-select');
		if (!sel) return;
		if (sessions.length === 0) {
			sel.innerHTML = '<option value="">No sessions</option>';
			return;
		}
		sel.innerHTML = sessions.map(s => `<option value="${esc(s.slug)}">${esc(s.name)} (${s.poker_deck === 'tshirt' ? 'T-Shirt' : 'Points'})</option>`).join('');
		if (activeSession) sel.value = activeSession.slug;
	}

	function populateListFilter() {
		const sel = document.getElementById('ep-list-filter');
		if (!sel) return;
		const prev = sel.value;
		const lists = Array.from(new Set(cards.map(c => c.list_title))).filter(Boolean);
		sel.innerHTML = '<option value="">All Lists</option>' + lists.map(l => `<option value="${esc(l)}">${esc(l)}</option>`).join('');
		if (prev && lists.includes(prev)) sel.value = prev;
	}

	window.switchSession = async function (slug) {
		if (!slug) return;
		const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/${encodeURIComponent(slug)}/state`);
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			activeSession = data.session;
			if (Array.isArray(data.sessions)) sessions = data.sessions;
			if (Array.isArray(data.cards)) cards = data.cards;
			renderAll();
		}
	};

	window.stepSession = function (delta) {
		if (!sessions.length || !activeSession) return;
		const idx = sessions.findIndex(s => s.slug === activeSession.slug);
		const next = idx + delta;
		if (next >= 0 && next < sessions.length) {
			window.switchSession(sessions[next].slug);
		}
	};

	window.openNewSessionDlg = function () {
		if (!currentUser) {
			window.openIdentityGate();
			return;
		}
		const n = sessions.length + 1;
		document.getElementById('ns-name').value = `Sprint ${String(n).padStart(2, '0')} Planning`;
		const w = activeSession?.weighted_scoring_weights || latestWeights || { strategic_fit: 35, user_value: 35, revenue_cost: 30 };
		document.getElementById('ns-w1').value = w.strategic_fit ?? 35;
		document.getElementById('ns-w2').value = w.user_value ?? 35;
		document.getElementById('ns-w3').value = w.revenue_cost ?? 30;
		window.onNewSessionFrameworkChange();
		window.updateNewSessionWeightsTotal();
		document.getElementById('epNewSessionDlg').showModal();
	};

	window.onNewSessionFrameworkChange = function () {
		const fw = document.getElementById('ns-framework')?.value;
		const box = document.getElementById('ns-ws-weights-box');
		if (box) box.style.display = fw === 'weighted_scoring' ? 'flex' : 'none';
	};

	window.updateNewSessionWeightsTotal = function () {
		const a = parseInt(document.getElementById('ns-w1')?.value || 0, 10) || 0;
		const b = parseInt(document.getElementById('ns-w2')?.value || 0, 10) || 0;
		const c = parseInt(document.getElementById('ns-w3')?.value || 0, 10) || 0;
		const tot = a + b + c;
		const el = document.getElementById('ns-ws-total');
		if (el) {
			el.textContent = `Total: ${tot}%`;
			el.style.background = tot === 100 ? '#dcfce7' : '#fee2e2';
			el.style.borderColor = tot === 100 ? '#86efac' : '#fca5a5';
			el.style.color = tot === 100 ? '#166534' : '#991b1b';
		}
		return tot;
	};

	window.onNewSessionTypeChange = function () {
		const t = document.getElementById('ns-type').value;
		document.getElementById('ns-deck').value = t === 'roadmap_planning' ? 'tshirt' : 'fibonacci';
	};

	window.createPlanningSession = async function () {
		const name = (document.getElementById('ns-name').value || '').trim();
		const session_type = document.getElementById('ns-type').value;
		const poker_deck = document.getElementById('ns-deck').value;
		const framework = document.getElementById('ns-framework').value;
		if (!name) return alert('Enter a session name.');

		const payload = { name, session_type, poker_deck, framework, owner: currentUser };
		if (framework === 'weighted_scoring') {
			const a = parseInt(document.getElementById('ns-w1').value || 0, 10) || 0;
			const b = parseInt(document.getElementById('ns-w2').value || 0, 10) || 0;
			const c = parseInt(document.getElementById('ns-w3').value || 0, 10) || 0;
			if (a < 0 || b < 0 || c < 0 || (a + b + c) !== 100) {
				return alert('Weighted Scoring percentages must be non-negative and sum to 100%.');
			}
			payload.weighted_scoring_weights = { strategic_fit: a, user_value: b, revenue_cost: c };
			latestWeights = payload.weighted_scoring_weights;
		}

		const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/create`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload)
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') return alert(data.message || 'Could not create session.');
		activeSession = data.session;
		sessions = data.sessions || sessions;
		document.getElementById('epNewSessionDlg').close();
		renderAll();
	};

	window.launchOrLockSession = async function (action) {
		if (!activeSession) return;
		if (!currentUser) {
			if (typeof window.openIdentityGate === 'function') window.openIdentityGate();
			return;
		}
		isMutatingSession = true;
		try {
			const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession.slug)}/${action}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ user_name: currentUser })
			});
			const data = await res.json();
			if (!res.ok || data.status !== 'ok') return alert(data.message || 'Action failed.');
			activeSession = data.session;
			lastSidebarSig = '';
			renderAll();
		} finally {
			isMutatingSession = false;
		}
	};

	async function highlightCard(cardId) {
		if (!isOwnerLaunched()) return;
		isMutatingSession = true;
		try {
			const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession.slug)}/highlight`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ user_name: currentUser, card_id: cardId })
			});
			const data = await res.json();
			if (res.ok && data.status === 'ok') {
				activeSession = data.session;
				renderAll();
			}
		} finally {
			isMutatingSession = false;
		}
	}

	function updateHeaderUI() {
		document.getElementById('ep-user-label').textContent = currentUser || 'Guest';
		const statusPill = document.getElementById('ep-status-pill');
		const ownerPill = document.getElementById('ep-owner-pill');
		const launchBtn = document.getElementById('ep-launch-btn');
		const lockBtn = document.getElementById('ep-lock-btn');

		if (!activeSession) {
			statusPill.style.display = 'none';
			ownerPill.style.display = 'none';
			launchBtn.style.display = 'none';
			lockBtn.style.display = 'none';
			return;
		}
		statusPill.style.display = 'inline-flex';
		ownerPill.style.display = 'inline-flex';
		ownerPill.textContent = `👑 Owner: ${activeSession.owner || '—'}`;

		if (isLaunched()) {
			statusPill.textContent = '🚀 Launched';
			statusPill.className = 'ep-pill ep-pill-launched';
			launchBtn.style.display = 'none';
			lockBtn.style.display = isOwner() ? 'inline-flex' : 'none';
		} else {
			statusPill.textContent = '🔒 Locked';
			statusPill.className = 'ep-pill ep-pill-locked';
			launchBtn.style.display = isOwner() ? 'inline-flex' : 'none';
			lockBtn.style.display = 'none';
		}
	}

	window.renderSidebarCards = function (opts) {
		const options = opts && typeof opts === 'object' ? opts : {};
		const anchorCardId = options.anchorCardId || null;
		const force = Boolean(options.force || anchorCardId);
		const listEl = document.getElementById('ep-card-list');
		const q = (document.getElementById('ep-search')?.value || '').toLowerCase().trim();
		const lf = document.getElementById('ep-list-filter')?.value || '';
		const sortBy = document.getElementById('ep-sort')?.value || 'order';

		const sig = `${q}|${lf}|${sortBy}|${activeSession?.active_card_id || ''}|${cards.length}|${cards.map(c => `${c.id}:${c.planning?.effort_points ?? ''}:${c.planning?.priority_score ?? ''}`).join(',')}`;
		if (!force && sig === lastSidebarSig && listEl.children.length > 0) {
			return;
		}
		lastSidebarSig = sig;

		let filtered = cards.filter(c => {
			if (lf && c.list_title !== lf) return false;
			if (q && !`${c.title} ${c.id} ${c.list_title}`.toLowerCase().includes(q)) return false;
			return true;
		});

		if (sortBy === 'priority') {
			filtered = [...filtered].sort((a, b) => (Number(b.planning?.priority_score || -1) - Number(a.planning?.priority_score || -1)));
		} else if (sortBy === 'effort') {
			filtered = [...filtered].sort((a, b) => (Number(a.planning?.effort_points || 9999) - Number(b.planning?.effort_points || 9999)));
		}

		document.getElementById('ep-card-count').textContent = filtered.length;
		const collapsedCountEl = document.getElementById('ep-card-count-collapsed');
		if (collapsedCountEl) collapsedCountEl.textContent = filtered.length;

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

		function appendSidebarCardItem(c, depChildren, isStackedParent) {
			const el = document.createElement('div');
			const epic = isEpicCard(c);
			el.dataset.cardId = c.id;
			el.className = 'ep-card-item'
				+ (epic ? ' is-epic' : '')
				+ (isStackedParent ? ' is-stacked' : '')
				+ (activeSession?.active_card_id === c.id ? ' is-active' : '');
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
				? `<span class="ep-pill" style="padding:1px 6px;background:#f0fdf4;border-color:#86efac;color:#166534;">⏱️ ${ts ? `${esc(ts)} (${eff})` : `${eff} pts`}</span>`
				: '';
			const prio = c.planning?.priority_score;
			const prioLbl = c.planning?.priority_label;
			const prioBadge = prio !== '' && prio !== undefined
				? `<span class="ep-pill" style="padding:1px 6px;background:#eff6ff;border-color:#93c5fd;color:#1e40af;">🎯 ${prio}${prioLbl ? ` · ${esc(prioLbl)}` : ''}</span>`
				: '';
			const metaPills = renderCardPillsHtml(c);
			const stackBtnHtml = depChildren.length > 0
				? `<button type="button" class="ep-card-stack-btn ${isStackedParent ? '' : 'is-unstacked'}" title="${isStackedParent ? `Unstack ${depChildren.length} dependencies` : `Stack ${depChildren.length} dependencies`}">${isStackedParent ? '📂' : '🗂️'} ${depChildren.length}</button>`
				: '';

			el.innerHTML = `
				<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
					<div style="font-weight:700; font-size:0.86em; flex:1; min-width:0;">${esc(c.title)}</div>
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
						window.renderSidebarCards({ anchorCardId: c.id, force: true });
					});
				}
			}

			el.addEventListener('click', () => highlightCard(c.id));
			frag.appendChild(el);
		}

		filtered.forEach(c => {
			if (!q && allChildIdsInFiltered.has(c.id)) return;
			const depChildren = getCardDependenciesInScope(c, filteredById);
			const isStackedParent = !q && depChildren.length > 0 && !unstackedParentIds.has(c.id);

			appendSidebarCardItem(c, depChildren, isStackedParent);

			if (!q && depChildren.length > 0 && !isStackedParent) {
				depChildren.forEach(child => {
					if (!renderedChildIds.has(child.id)) {
						renderedChildIds.add(child.id);
						appendSidebarCardItem(child, [], false);
					}
				});
			}
		});

		listEl.replaceChildren(frag);

		if (anchorCardId && prevAnchorOffset !== null) {
			const newAnchorEl = listEl.querySelector(`.ep-card-item[data-card-id="${CSS.escape(anchorCardId)}"]`);
			if (newAnchorEl) {
				listEl.scrollTop = Math.max(0, newAnchorEl.offsetTop - prevAnchorOffset);
				return;
			}
		}
		listEl.scrollTop = prevScrollTop;
	};

	function renderStage() {
		const emptyEl = document.getElementById('ep-empty-state');
		const pokerEl = document.getElementById('ep-poker-stage');
		const prioEl = document.getElementById('ep-priority-stage');

		if (!activeSession) {
			emptyEl.style.display = 'block';
			pokerEl.style.display = 'none';
			prioEl.style.display = 'none';
			return;
		}
		emptyEl.style.display = 'none';
		pokerEl.style.display = currentMode === 'poker' ? 'flex' : 'none';
		prioEl.style.display = currentMode === 'priority' ? 'flex' : 'none';

		if (currentMode === 'poker') renderPokerStage();
		else renderPriorityStage();
	}

	function renderPokerStage() {
		const deckType = activeSession.poker_deck || 'fibonacci';
		const deck = deckType === 'tshirt' ? [...tshirtOrder, '?', '☕'] : fibonacciDeck;
		document.getElementById('poker-session-badge').textContent = `🃏 ${activeSession.name}`;
		document.getElementById('poker-deck-badge').textContent = deckType === 'tshirt' ? 'T-Shirt Deck (XXS=1..XXXL=100)' : 'Fibonacci Story Points';
		document.getElementById('poker-owner-controls').style.display = isOwnerLaunched() ? 'flex' : 'none';

		const card = getActiveCard();
		const centerEl = document.getElementById('poker-active-card');
		if (!card) {
			centerEl.style.backgroundColor = '';
			centerEl.innerHTML = '<em style="color:var(--muted);">Waiting for the session owner to select a card from the Backlog...</em>';
		} else {
			centerEl.style.backgroundColor = (isEpicCard(card) && epicColor) ? epicColor : '';
			const eff = card.planning?.effort_points;
			const ts = card.planning?.effort_tshirt;
			const hasCachedHtml = cardHtmlCache.has(card.id);
			const renderedBody = hasCachedHtml ? sanitizeReadOnlyHtml(cardHtmlCache.get(card.id)) : '';
			if (!hasCachedHtml) {
				ensureCardHtmlLoaded(card.id);
			}
			const metaPills = renderCardPillsHtml(card);
			const depsCount = getCardDependenciesInScope(card, null).length || (Array.isArray(card.depends_on) ? card.depends_on.length : 0);
			centerEl.innerHTML = `
				<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:6px;">
					<div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; flex:1; min-width:0;">
						<span class="ep-pill">${esc(card.list_title)} · #${esc(card.id)}</span>
						${metaPills}
					</div>
					<div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
						${eff !== '' && eff !== undefined ? `<span class="ep-pill ep-pill-launched">Saved: ${ts ? `${esc(ts)} (${eff} pts)` : `${eff} pts`}</span>` : ''}
						${depsCount > 0 ? `<span class="ep-dep-badge" title="${depsCount} dependencies">📂 ${depsCount}</span>` : ''}
					</div>
				</div>
				<div style="font-weight:800; font-size:1.12em;">${esc(card.title)}</div>
				<div class="ql-snow-view" style="font-size:0.88em; color:#334155; margin-top:8px; flex:1; min-height:0; overflow-y:auto; padding-right:4px;">${hasCachedHtml ? (renderedBody || '<em style="color:var(--muted);">No description</em>') : '<em style="color:var(--muted);">Loading card content...</em>'}</div>
			`;
		}

		// Seats (all connected participants + voters, showing placeholders for pending bets)
		const seatsEl = document.getElementById('poker-seats');
		const votes = (card && activeSession.poker_votes?.[card.id]) || {};
		const entries = Object.entries(votes);
		const revealed = Boolean(activeSession.revealed);

		const seatNamesSet = new Set(participants);
		if (currentUser) seatNamesSet.add(currentUser);
		if (activeSession.owner) seatNamesSet.add(activeSession.owner);
		entries.forEach(([u]) => seatNamesSet.add(u));
		const seatNames = Array.from(seatNamesSet).sort();

		const numericVals = entries.map(([, v]) => toNumericEffort(v.value)).filter(n => n !== null).sort((a, b) => a - b);
		const minV = numericVals.length ? numericVals[0] : null;
		const maxV = numericVals.length ? numericVals[numericVals.length - 1] : null;
		const hasSpread = minV !== null && maxV !== null && minV !== maxV;

		seatsEl.innerHTML = '';
		if (seatNames.length === 0) {
			seatsEl.innerHTML = '<div style="color:rgba(255,255,255,0.78); font-size:0.86em;">Waiting for participants to join...</div>';
		} else {
			seatNames.forEach((user) => {
				const v = votes[user];
				const seat = document.createElement('div');
				seat.className = 'poker-seat';
				if (!v) {
					seat.innerHTML = `
						<div class="seat-placeholder" title="Pending bet">
							<span style="font-size:1.3em;">⏳</span>
							<span>Pending</span>
						</div>
						<span style="font-size:0.78em; font-weight:700; color:#fff; background:rgba(0,0,0,0.35); padding:2px 7px; border-radius:999px;">${esc(user)}</span>
					`;
				} else {
					const num = toNumericEffort(v.value);
					const isOutlier = revealed && hasSpread && num !== null && (num === minV || num === maxV);
					seat.innerHTML = `
						<div class="flip-card ${revealed ? 'revealed' : ''}">
							<div class="flip-card-inner">
								<div class="flip-face flip-back">✓</div>
								<div class="flip-face flip-front ${isOutlier ? 'is-outlier' : ''}">${esc(v.value)}</div>
							</div>
						</div>
						<span style="font-size:0.78em; font-weight:700; color:#fff; background:#166534; padding:2px 7px; border-radius:999px;">${esc(user)}</span>
					`;
				}
				seatsEl.appendChild(seat);
			});
		}

		// Summary & Accept bar
		const sumBar = document.getElementById('poker-summary-bar');
		const acceptWrap = document.getElementById('poker-accept-wrap');
		if (card && revealed && numericVals.length > 0) {
			sumBar.style.display = 'flex';
			const mid = Math.floor(numericVals.length / 2);
			const med = numericVals.length % 2 === 1 ? numericVals[mid] : Math.round((numericVals[mid - 1] + numericVals[mid]) / 2);
			const avg = (numericVals.reduce((a, b) => a + b, 0) / numericVals.length).toFixed(1);
			const consensus = minV === maxV ? '🎉 Consensus!' : `Spread: ${minV}–${maxV}`;
			document.getElementById('poker-stats-text').textContent = `Median: ${med} pts · Avg: ${avg} · ${consensus}`;

			if (isOwnerLaunched()) {
				acceptWrap.style.display = 'flex';
				const finalInp = document.getElementById('poker-final-val');
				if (!finalInp.dataset.touched) {
					if (deckType === 'tshirt') {
						const match = tshirtOrder.map(k => [k, tshirtMap[k]]).find(([, pts]) => pts >= med) || ['M', 5];
						finalInp.value = match[0];
					} else {
						finalInp.value = String(med);
					}
				}
			} else {
				acceptWrap.style.display = 'none';
			}
		} else {
			sumBar.style.display = 'none';
		}

		// Hand of cards
		const handEl = document.getElementById('poker-hand');
		const myPick = card && currentUser ? votes[currentUser]?.value : '';
		const canPlay = Boolean(card && isLaunched() && currentUser);
		handEl.innerHTML = '';
		deck.forEach(val => {
			const meta = CARD_META[val] || { color: '#cbd5e1', effort: '', desc: '' };
			const btn = document.createElement('button');
			btn.type = 'button';
			btn.className = 'play-card' + (myPick === val ? ' selected' : '');
			btn.disabled = !canPlay;
			btn.style.borderColor = meta.color;
			if (meta.effort) btn.title = `${val} — ${meta.effort}: ${meta.desc}`;
			const centerSize = val.length >= 4 ? 'font-size:2.35em;' : (val.length >= 3 ? 'font-size:2.9em;' : '');
			btn.innerHTML = `
				<div class="play-card-top">
					<span class="play-card-effort">${esc(meta.effort)}</span>
					<span class="play-card-help" title="Card meaning">?</span>
				</div>
				<div class="play-card-center" style="${centerSize}">${esc(val)}</div>
			`;
			const helpBtn = btn.querySelector('.play-card-help');
			if (helpBtn) {
				helpBtn.addEventListener('click', (e) => {
					e.stopPropagation();
					document.getElementById('ep-card-info-title').textContent = `Card "${val}"`;
					document.getElementById('ep-card-info-effort').textContent = meta.effort || '—';
					document.getElementById('ep-card-info-desc').textContent = meta.desc || '';
					document.getElementById('epCardInfoDlg').showModal();
				});
			}
			btn.addEventListener('click', () => submitPokerVote(card.id, val));
			handEl.appendChild(btn);
		});
	}

	async function submitPokerVote(cardId, val) {
		const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession.slug)}/poker/vote`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, card_id: cardId, value: val })
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			activeSession = data.session;
			renderPokerStage();
		}
	}

	window.revealPokerCards = async function (redeal) {
		const card = getActiveCard();
		const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession.slug)}/poker/reveal`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, redeal, card_id: card?.id || '' })
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			delete document.getElementById('poker-final-val').dataset.touched;
			activeSession = data.session;
			renderPokerStage();
		}
	};

	window.acceptPokerEstimate = async function () {
		const card = getActiveCard();
		if (!card) return;
		const val = (document.getElementById('poker-final-val').value || '').trim();
		if (!val) return alert('Enter an effort value.');
		const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession.slug)}/poker/accept`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, card_id: card.id, effort_value: val })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') return alert(data.message || 'Could not save estimate.');
		activeSession = data.session;
		if (data.card) {
			const idx = cards.findIndex(c => c.id === card.id);
			if (idx >= 0) cards[idx] = data.card;
		}
		renderAll();
	};

	const FRAMEWORK_HELP = {
		rice: {
			title: '🎯 RICE Scoring',
			intention: 'Objectively compare and stack-rank features by estimating expected value per unit of effort.',
			fields: [
				['Reach', 'How many users/customers this impacts in a fixed period (e.g., per quarter).'],
				['Impact', 'Per-user lift: 0.25 (Minimal), 0.5 (Low), 1 (Medium), 2 (High), 3 (Massive).'],
				['Confidence %', 'How certain you are of Reach & Impact: 100% (data-backed), 80% (strong hunch), 50% (low).'],
				['Effort (pts)', 'Total effort in Story Points (inherited automatically if estimated in Planning Poker).']
			],
			guide: 'Use real analytics or a consistent cohort size (e.g., 100 = core users, 1000 = all users) so Reach stays comparable across cards. Reserve Impact = 3 for game-changers.'
		},
		moscow: {
			title: '🎯 MoSCoW Method',
			intention: 'Quickly align stakeholders on release/MVP scope without getting bogged down in math.',
			fields: [
				['Must-Have (100)', 'Non-negotiable for this release—the product fails or cannot launch without it.'],
				['Should-Have (70)', 'Important and high-value, but workarounds exist if needed.'],
				['Could-Have (40)', 'Desirable nice-to-have if sprint capacity allows.'],
				["Won't-Have (0)", 'Explicitly out of scope for this cycle to protect focus.']
			],
			guide: 'Aim to keep Must-Haves under ~60% of capacity. If everything is a Must-Have, challenge what would truly block launch.'
		},
		kano: {
			title: '🎯 Kano Model',
			intention: 'Classify features by how they affect customer satisfaction—balancing table stakes against delighters.',
			fields: [
				['Attractive / Delighter (100)', 'Unexpected capability that creates strong excitement when present.'],
				['Must-be / Basic (85)', 'Expected baseline; missing it causes frustration, having it is table stakes.'],
				['One-dimensional (75)', 'More/faster/better directly increases user satisfaction.'],
				['Indifferent (25)', 'Users barely notice or care either way.'],
				['Reverse (0)', 'May annoy or overcomplicate workflows for users.']
			],
			guide: 'Ensure Must-be basics are covered first, then invest in One-dimensional improvements and 1–2 Delighters that differentiate your product.'
		},
		impact_effort: {
			title: '🎯 Impact–Effort Matrix (2×2)',
			intention: 'Spot high-ROI Quick Wins and avoid low-value complexity traps.',
			fields: [
				['Quick Win (100)', 'High Impact + Low Effort — build immediately.'],
				['Major Project (75)', 'High Impact + High Effort — plan carefully or break into phases.'],
				['Fill-in (45)', 'Low Impact + Low Effort — pick up when spare capacity exists.'],
				['Thankless (15)', 'Low Impact + High Effort — deprioritize or drop.']
			],
			guide: 'Check the card’s Planning Poker Effort badge if already estimated to decide whether it sits on the Low or High Effort side.'
		},
		dvf: {
			title: '🎯 Desirability, Viability, Feasibility (DVF)',
			intention: 'Evaluate ideas across three lenses: user demand, business sense, and technical buildability.',
			fields: [
				['Desirability (1–10)', 'Do users genuinely want this and does it solve a real pain point?'],
				['Viability (1–10)', 'Does it support sustainable business goals, revenue, or cost savings?'],
				['Feasibility (1–10)', 'Can the team realistically build and maintain it with current tech/skills?']
			],
			guide: 'Use 1–3 (Weak), 4–6 (Moderate), 7–8 (Strong), 9–10 (Exceptional). A great idea needs balance across all three.'
		},
		weighted_scoring: {
			title: '🎯 Weighted Scoring Model',
			intention: 'Score items against strategic company criteria with explicit importance weights.',
			fields: [
				['Strategic Fit — 35% (1–10)', 'Alignment with current quarterly OKRs and product direction.'],
				['User Value — 35% (1–10)', 'Magnitude of problem solved or time/friction saved for users.'],
				['Revenue / Cost — 30% (1–10)', 'Expected revenue lift, retention gain, or operational savings.']
			],
			guide: 'Anchor the scale before voting: pick one familiar card as a "5" benchmark so 1–10 scores stay calibrated across the team.'
		},
		cost_of_delay: {
			title: '🎯 Cost of Delay (CoD / WSJF)',
			intention: 'Prioritize work where waiting costs the most value per unit of effort.',
			fields: [
				['Business Value (1–10)', 'Direct commercial or user value delivered once shipped.'],
				['Time Criticality (1–10)', 'How fast value decays if delayed (e.g., fixed deadline, seasonal window).'],
				['Risk Reduction (1–10)', 'How much technical/business risk this eliminates or opportunity it unlocks.'],
				['Effort (pts)', 'Story Points (inherited automatically if estimated in Planning Poker).']
			],
			guide: 'Use Time Criticality = 8–10 only when a real external deadline or churn risk exists; otherwise keep it 1–5.'
		},
		product_tree: {
			title: '🎯 Product Tree',
			intention: 'Balance short-term polish with core stability and long-term growth using a tree metaphor.',
			fields: [
				['Trunk / Core (100)', 'Essential core workflows that keep the product coherent and valuable.'],
				['Roots / Infrastructure (80)', 'Architecture, performance, security, and platform foundations.'],
				['Branches / Growth (65)', 'New capabilities, integrations, or segments expanding the product.'],
				['Leaves / Delighters (45)', 'UI polish and nice-to-have enhancements.']
			],
			guide: 'Ensure Roots and Trunk stay healthy before adding too many Branches or Leaves.'
		},
		buy_a_feature: {
			title: '🎯 Buy a Feature',
			intention: 'Force realistic trade-offs by giving each participant a fixed 100-token budget to invest.',
			fields: [
				['Allocate Tokens (0–100)', 'Spend tokens on the cards you want most; remaining budget is shown at the top right.']
			],
			guide: 'Do not spread tokens thinly everywhere—invest heavily (e.g., 30–50 tokens) in your top 2–3 must-have items to signal conviction.'
		}
	};

	window.openPriorityFrameworkHelp = function () {
		const fwId = activeSession?.framework || 'rice';
		const info = FRAMEWORK_HELP[fwId] || FRAMEWORK_HELP.rice;
		document.getElementById('ep-prio-help-title').textContent = info.title;
		const fieldsHtml = info.fields.map(([k, v]) => `<li><strong>${esc(k)}:</strong> ${esc(v)}</li>`).join('');
		document.getElementById('ep-prio-help-body').innerHTML = `
			<div style="background:#f0f9ff; border:1px solid #bae6fd; border-radius:8px; padding:10px 13px;">
				<strong style="color:#0369a1;">Intention</strong>
				<p style="margin:4px 0 0 0;">${esc(info.intention)}</p>
			</div>
			<div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:10px 13px;">
				<strong>Fields &amp; Options</strong>
				<ul style="margin:6px 0 0 18px; padding:0; display:flex; flex-direction:column; gap:4px;">${fieldsHtml}</ul>
			</div>
			<div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px 13px; color:#78350f;">
				<strong>💡 How to Choose Reasonable Values</strong>
				<p style="margin:4px 0 0 0;">${esc(info.guide)}</p>
			</div>
		`;
		document.getElementById('epPrioHelpDlg').showModal();
	};

	window.openAllFrameworksHelp = function () {
		document.getElementById('ep-prio-help-title').textContent = '🎯 All 9 Prioritization Frameworks — Quick Guide';
		const cardsHtml = frameworks.map(fw => {
			const info = FRAMEWORK_HELP[fw.id] || {};
			return `
				<div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:10px 13px;">
					<strong style="color:#0f172a;">${esc(info.title || fw.name)}</strong>
					<div style="color:#334155; margin-top:3px;"><strong>Intention:</strong> ${esc(info.intention || fw.desc)}</div>
					${info.guide ? `<div style="color:#78350f; margin-top:3px; font-size:0.92em;"><strong>💡 Tip:</strong> ${esc(info.guide)}</div>` : ''}
				</div>
			`;
		}).join('');
		document.getElementById('ep-prio-help-body').innerHTML = cardsHtml;
		document.getElementById('epPrioHelpDlg').showModal();
	};

	// --- Phase 3: 9 Prioritization Frameworks ---
	let draftPrio = { score: 0, label: '', data: {} };

	function renderPriorityStage() {
		const fwId = activeSession.framework || 'rice';
		const fw = frameworks.find(f => f.id === fwId) || { id: fwId, name: fwId, desc: '' };
		document.getElementById('prio-fw-title').textContent = `🎯 ${fw.name}`;
		document.getElementById('prio-fw-desc').textContent = fw.desc;

		const card = getActiveCard();
		const cardBox = document.getElementById('prio-active-card');
		const inputArea = document.getElementById('prio-input-area');
		const budgetPill = document.getElementById('prio-budget-pill');

		if (!card) {
			cardBox.style.backgroundColor = '';
			cardBox.innerHTML = '<em style="color:var(--muted);">Waiting for the session owner to select a card from the Backlog...</em>';
			inputArea.style.display = 'none';
			budgetPill.style.display = 'none';
			document.getElementById('prio-votes-list').innerHTML = '';
			document.getElementById('prio-owner-box').style.display = 'none';
			return;
		}

		cardBox.style.backgroundColor = (isEpicCard(card) && epicColor) ? epicColor : '';
		const p = card.planning || {};
		const prioMetaPills = renderCardPillsHtml(card);
		cardBox.innerHTML = `
			<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
				<strong>${esc(card.title)} (#${esc(card.id)})</strong>
				<span style="display:flex; gap:6px;">
					${p.effort_points !== '' && p.effort_points !== undefined ? `<span class="ep-pill">⏱️ Effort: ${p.effort_tshirt ? `${esc(p.effort_tshirt)} (${p.effort_points})` : `${p.effort_points} pts`}</span>` : ''}
					${p.priority_score !== '' && p.priority_score !== undefined ? `<span class="ep-pill ep-pill-launched">Final: ${p.priority_score}/100${p.priority_label ? ` (${esc(p.priority_label)})` : ''}</span>` : ''}
				</span>
			</div>
			${prioMetaPills ? `<div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:6px;">${prioMetaPills}</div>` : ''}
		`;

		let spentOther = 0;
		if (fwId === 'buy_a_feature' && currentUser) {
			Object.entries(activeSession.priority_votes || {}).forEach(([cid, voters]) => {
				if (cid !== card.id && voters[currentUser]?.data?.tokens !== undefined) {
					spentOther += Number(voters[currentUser].data.tokens || 0);
				}
			});
			const myCurTok = Number(activeSession.priority_votes?.[card.id]?.[currentUser]?.data?.tokens || 0);
			budgetPill.style.display = 'inline-flex';
			budgetPill.textContent = `🪙 Remaining Budget: ${Math.max(0, 100 - spentOther - myCurTok)} / 100`;
		} else {
			budgetPill.style.display = 'none';
		}

		if (isLaunched() && currentUser) {
			inputArea.style.display = 'flex';
			renderFrameworkControls(fwId, card, spentOther);
		} else {
			inputArea.style.display = 'none';
		}

		// Render Team Votes
		const votesEl = document.getElementById('prio-votes-list');
		const cardVotes = activeSession.priority_votes?.[card.id] || {};
		const entries = Object.entries(cardVotes);
		const ownerMode = isOwnerLaunched();

		if (entries.length === 0) {
			votesEl.innerHTML = '<div style="font-size:0.84em; color:var(--muted);">No priority votes yet for this card.</div>';
		} else {
			votesEl.innerHTML = '';
			entries.forEach(([user, v]) => {
				const row = document.createElement('div');
				row.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:8px; padding:7px 10px; border:1px solid #e2e8f0; border-radius:6px; background:#fff; font-size:0.84em;' + (ownerMode ? 'cursor:pointer;' : '');
				row.innerHTML = `
					<div><strong>${esc(user)}</strong>${v.reason ? ` — <span style="color:#475569;">${esc(v.reason)}</span>` : ''}</div>
					<span class="ep-pill">${v.score}/100${v.label ? ` · ${esc(v.label)}` : ''}</span>
				`;
				if (ownerMode) {
					row.title = 'Click to copy into Final Priority';
					row.addEventListener('click', () => {
						document.getElementById('prio-final-score').value = v.score;
						document.getElementById('prio-final-label').value = v.label || '';
						document.getElementById('prio-final-reason').value = v.reason || '';
					});
				}
				votesEl.appendChild(row);
			});
		}

		const ownerBox = document.getElementById('prio-owner-box');
		const medianBtn = ownerBox?.querySelector('button[onclick="useTeamMedianPriority()"]');
		if (ownerMode) {
			ownerBox.style.display = 'flex';
			if (fwId === 'buy_a_feature') {
				if (medianBtn) medianBtn.textContent = '∑ Use Team Total';
				const totalTokens = entries.reduce((acc, [, v]) => acc + Number(v.data?.tokens ?? v.score ?? 0), 0);
				const teamCap = Math.max(100, entries.length * 100);
				const normSum = Math.min(100, Math.round((totalTokens / teamCap) * 1000) / 10);
				document.getElementById('prio-final-score').value = p.priority_score !== '' && p.priority_score !== undefined ? p.priority_score : normSum;
				document.getElementById('prio-final-label').value = p.priority_label || `${totalTokens} tokens`;
				document.getElementById('prio-final-reason').value = p.priority_reason || '';
			} else {
				if (medianBtn) medianBtn.textContent = '📊 Use Team Median';
				document.getElementById('prio-final-score').value = p.priority_score !== '' && p.priority_score !== undefined ? p.priority_score : (entries[0]?.[1]?.score ?? 50);
				document.getElementById('prio-final-label').value = p.priority_label || entries[0]?.[1]?.label || '';
				document.getElementById('prio-final-reason').value = p.priority_reason || entries[0]?.[1]?.reason || '';
			}
		} else {
			ownerBox.style.display = 'none';
		}
	}

	function setDraftPreview(score, label, data) {
		draftPrio = { score: Math.max(0, Math.min(100, Math.round(score * 10) / 10)), label, data };
		document.getElementById('prio-my-preview').textContent = `Score: ${draftPrio.score}/100${label ? ` · ${label}` : ''}`;
	}

	function renderFrameworkControls(fwId, card, spentOther = 0) {
		const container = document.getElementById('prio-dynamic-controls');
		const existing = activeSession.priority_votes?.[card.id]?.[currentUser] || {};
		document.getElementById('prio-my-reason').value = existing.reason || '';
		const defaultEffort = Number(card.planning?.effort_points || 5);
		const hasAssignedEffort = card.planning?.effort_points !== '' && card.planning?.effort_points !== undefined && card.planning?.effort_points !== null;
		const effortAttr = hasAssignedEffort
			? 'disabled title="Inherited from Planning Poker estimate" style="width:100%;padding:5px;border:1px solid var(--border);border-radius:5px;background:#f1f5f9;color:#64748b;opacity:0.8;cursor:not-allowed;"'
			: 'style="width:100%;padding:5px;border:1px solid var(--border);border-radius:5px;"';

		if (fwId === 'moscow' || fwId === 'kano' || fwId === 'product_tree' || fwId === 'impact_effort') {
			const optsMap = {
				moscow: [
					{ key: 'Must-Have', score: 100, desc: 'Non-negotiable for this release' },
					{ key: 'Should-Have', score: 70, desc: 'Important, high-value, not vital day 1' },
					{ key: 'Could-Have', score: 40, desc: 'Desirable nice-to-have if time permits' },
					{ key: "Won't-Have", score: 0, desc: 'Explicitly out of scope for now' }
				],
				kano: [
					{ key: 'Attractive (Delighter)', score: 100, desc: 'Unexpected feature creating high delight' },
					{ key: 'Must-be (Basic)', score: 85, desc: 'Expected baseline; missing causes dissatisfaction' },
					{ key: 'One-dimensional', score: 75, desc: 'More performance = more satisfaction' },
					{ key: 'Indifferent', score: 25, desc: 'Users do not care either way' },
					{ key: 'Reverse', score: 0, desc: 'Can cause user frustration' }
				],
				product_tree: [
					{ key: 'Trunk (Core)', score: 100, desc: 'Core product value & main user flow' },
					{ key: 'Roots (Infrastructure)', score: 80, desc: 'Platform stability, security, architecture' },
					{ key: 'Branches (Growth)', score: 65, desc: 'New segments or capability expansion' },
					{ key: 'Leaves (Delighters)', score: 45, desc: 'Polish, nice-to-have enhancements' }
				],
				impact_effort: [
					{ key: 'Quick Win (High Impact · Low Effort)', score: 100, desc: 'Do first — highest ROI' },
					{ key: 'Major Project (High Impact · High Effort)', score: 75, desc: 'Plan carefully into roadmap' },
					{ key: 'Fill-in (Low Impact · Low Effort)', score: 45, desc: 'Do when capacity allows' },
					{ key: 'Thankless (Low Impact · High Effort)', score: 15, desc: 'Deprioritize or drop' }
				]
			};
			const opts = optsMap[fwId];
			const curKey = existing.label || opts[0].key;
			container.innerHTML = `<div class="${fwId === 'impact_effort' ? 'prio-grid-2x2' : 'prio-buckets'}">` +
				opts.map(o => `<button type="button" class="prio-bucket-btn ${curKey === o.key ? 'selected' : ''}" data-key="${esc(o.key)}" data-score="${o.score}"><strong>${esc(o.key)}</strong><small style="color:var(--muted);">${esc(o.desc)}</small></button>`).join('') +
				`</div>`;
			const picked = opts.find(o => o.key === curKey) || opts[0];
			setDraftPreview(picked.score, picked.key, { bucket: picked.key });
			container.querySelectorAll('.prio-bucket-btn').forEach(btn => {
				btn.addEventListener('click', () => {
					container.querySelectorAll('.prio-bucket-btn').forEach(b => b.classList.remove('selected'));
					btn.classList.add('selected');
					setDraftPreview(Number(btn.dataset.score), btn.dataset.key, { bucket: btn.dataset.key });
				});
			});
			return;
		}

		if (fwId === 'buy_a_feature') {
			const maxAvail = Math.max(0, 100 - spentOther);
			const curTok = Math.min(maxAvail, Number(existing.data?.tokens ?? Math.min(20, maxAvail)));
			container.innerHTML = `
				<div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
					<label style="font-weight:700; font-size:0.86em;">Allocate Tokens (0–${maxAvail} available):</label>
					<input type="range" id="baf-range" min="0" max="${maxAvail}" value="${curTok}" style="flex:1;">
					<strong id="baf-val">${curTok}</strong>
				</div>`;
			const updateBaf = (t) => {
				const bp = document.getElementById('prio-budget-pill');
				if (bp) bp.textContent = `🪙 Remaining Budget: ${Math.max(0, maxAvail - t)} / 100`;
				setDraftPreview(t, `${t} tokens`, { tokens: t });
			};
			updateBaf(curTok);
			document.getElementById('baf-range').addEventListener('input', (e) => {
				const t = Number(e.target.value);
				document.getElementById('baf-val').textContent = t;
				updateBaf(t);
			});
			return;
		}

		if (fwId === 'rice') {
			const d = existing.data || {};
			const r = d.reach ?? 100, i = d.impact ?? 2, c = d.confidence ?? 80, e = hasAssignedEffort ? defaultEffort : (d.effort ?? defaultEffort);
			container.innerHTML = `<div style="display:grid; grid-template-columns:repeat(4,1fr); gap:8px; font-size:0.82em;">
				<label>Reach<input id="mf-r" type="number" min="1" value="${r}" style="width:100%;padding:5px;border:1px solid var(--border);border-radius:5px;"></label>
				<label>Impact<select id="mf-i" style="width:100%;padding:5px;border:1px solid var(--border);border-radius:5px;">
					<option value="0.25" ${i==0.25?'selected':''}>0.25 (Minimal)</option><option value="0.5" ${i==0.5?'selected':''}>0.5 (Low)</option>
					<option value="1" ${i==1?'selected':''}>1 (Medium)</option><option value="2" ${i==2?'selected':''}>2 (High)</option><option value="3" ${i==3?'selected':''}>3 (Massive)</option>
				</select></label>
				<label>Confidence %<input id="mf-c" type="number" min="10" max="100" value="${c}" style="width:100%;padding:5px;border:1px solid var(--border);border-radius:5px;"></label>
				<label>Effort (pts)<input id="mf-e" type="number" min="1" value="${e}" ${effortAttr}></label>
			</div>`;
			const recalc = () => {
				const rv = Math.max(1, Number(document.getElementById('mf-r').value || 1));
				const iv = Number(document.getElementById('mf-i').value || 1);
				const cv = Math.max(10, Math.min(100, Number(document.getElementById('mf-c').value || 80))) / 100;
				const ev = Math.max(1, Number(document.getElementById('mf-e').value || 1));
				const raw = (rv * iv * cv) / ev;
				const norm = Math.min(100, Math.round((raw / (raw + 25)) * 1000) / 10);
				setDraftPreview(norm, `RICE: ${raw.toFixed(1)}`, { reach: rv, impact: iv, confidence: cv * 100, effort: ev, raw });
			};
			recalc();
			container.querySelectorAll('input,select').forEach(el => el.addEventListener('input', recalc));
			return;
		}

		// dvf, weighted_scoring, cost_of_delay
		const d = existing.data || {};
		const a = d.a ?? 6, b = d.b ?? 6, c = d.c ?? 6, e = hasAssignedEffort ? defaultEffort : (d.e ?? defaultEffort);
		const wsW = activeSession.weighted_scoring_weights || latestWeights || { strategic_fit: 35, user_value: 35, revenue_cost: 30 };
		const w1 = Number(wsW.strategic_fit ?? 35);
		const w2 = Number(wsW.user_value ?? 35);
		const w3 = Number(wsW.revenue_cost ?? 30);

		if (fwId === 'weighted_scoring') {
			document.getElementById('prio-fw-desc').textContent = `Weighted criteria: Strategic Fit (${w1}%), User Value (${w2}%), Revenue/Cost Impact (${w3}%)`;
		}

		const labels = fwId === 'dvf'
			? ['Desirability (1-10)', 'Viability (1-10)', 'Feasibility (1-10)']
			: (fwId === 'cost_of_delay'
				? ['Business Value (1-10)', 'Time Criticality (1-10)', 'Risk Reduction (1-10)']
				: [`Strategic Fit ${w1}% (1-10)`, `User Value ${w2}% (1-10)`, `Revenue/Cost ${w3}% (1-10)`]);

		const ownerWeightsBar = (fwId === 'weighted_scoring' && isOwnerLaunched())
			? `<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:8px 10px; background:#f0f9ff; border:1px solid #bae6fd; border-radius:6px; margin-bottom:8px; font-size:0.8em;">
				<strong style="color:#0369a1;">⚖️ Session Weights:</strong>
				<label>Fit % <input id="ws-edit-1" type="number" min="0" max="100" value="${w1}" style="width:52px;padding:3px;border:1px solid var(--border);border-radius:4px;"></label>
				<label>Value % <input id="ws-edit-2" type="number" min="0" max="100" value="${w2}" style="width:52px;padding:3px;border:1px solid var(--border);border-radius:4px;"></label>
				<label>Rev/Cost % <input id="ws-edit-3" type="number" min="0" max="100" value="${w3}" style="width:52px;padding:3px;border:1px solid var(--border);border-radius:4px;"></label>
				<span id="ws-edit-total" class="ep-pill">Total: ${w1 + w2 + w3}%</span>
				<button type="button" class="ep-btn ep-btn-primary" style="padding:3px 9px; font-size:0.95em;" onclick="saveSessionWeightedScoring()">Save Weights</button>
			</div>`
			: '';

		container.innerHTML = ownerWeightsBar + `<div style="display:grid; grid-template-columns:repeat(${fwId==='cost_of_delay'?4:3},1fr); gap:8px; font-size:0.82em;">
			<label>${labels[0]}<input id="mf-a" type="number" min="1" max="10" value="${a}" style="width:100%;padding:5px;border:1px solid var(--border);border-radius:5px;"></label>
			<label>${labels[1]}<input id="mf-b" type="number" min="1" max="10" value="${b}" style="width:100%;padding:5px;border:1px solid var(--border);border-radius:5px;"></label>
			<label>${labels[2]}<input id="mf-c" type="number" min="1" max="10" value="${c}" style="width:100%;padding:5px;border:1px solid var(--border);border-radius:5px;"></label>
			${fwId === 'cost_of_delay' ? `<label>Effort (pts)<input id="mf-e" type="number" min="1" value="${e}" ${effortAttr}></label>` : ''}
		</div>`;
		if (ownerWeightsBar) {
			['ws-edit-1', 'ws-edit-2', 'ws-edit-3'].forEach(id => {
				document.getElementById(id)?.addEventListener('input', () => {
					const t = (parseInt(document.getElementById('ws-edit-1')?.value || 0, 10) || 0)
						+ (parseInt(document.getElementById('ws-edit-2')?.value || 0, 10) || 0)
						+ (parseInt(document.getElementById('ws-edit-3')?.value || 0, 10) || 0);
					const totEl = document.getElementById('ws-edit-total');
					if (totEl) {
						totEl.textContent = `Total: ${t}%`;
						totEl.style.background = t === 100 ? '#dcfce7' : '#fee2e2';
						totEl.style.color = t === 100 ? '#166534' : '#991b1b';
					}
				});
			});
		}
		const recalc = () => {
			const av = Math.max(1, Math.min(10, Number(document.getElementById('mf-a').value || 5)));
			const bv = Math.max(1, Math.min(10, Number(document.getElementById('mf-b').value || 5)));
			const cv = Math.max(1, Math.min(10, Number(document.getElementById('mf-c').value || 5)));
			if (fwId === 'cost_of_delay') {
				const ev = Math.max(1, Number(document.getElementById('mf-e').value || 1));
				const cod = (av + bv + cv) / ev;
				const norm = Math.min(100, Math.round((cod / (cod + 3)) * 1000) / 10);
				setDraftPreview(norm, `CoD: ${cod.toFixed(2)}`, { a: av, b: bv, c: cv, e: ev, cod });
			} else if (fwId === 'weighted_scoring') {
				const norm = Math.round(((av * (w1 / 100) + bv * (w2 / 100) + cv * (w3 / 100)) * 10) * 10) / 10;
				setDraftPreview(norm, `WS: ${norm}%`, { a: av, b: bv, c: cv, weights: { strategic_fit: w1, user_value: w2, revenue_cost: w3 } });
			} else {
				const norm = Math.round(((av + bv + cv) / 30) * 1000) / 10;
				setDraftPreview(norm, `DVF: ${av}/${bv}/${cv}`, { a: av, b: bv, c: cv });
			}
		};
		recalc();
		container.querySelectorAll('#mf-a,#mf-b,#mf-c,#mf-e').forEach(el => el.addEventListener('input', recalc));
	}

	window.saveSessionWeightedScoring = async function () {
		const a = parseInt(document.getElementById('ws-edit-1')?.value || 0, 10) || 0;
		const b = parseInt(document.getElementById('ws-edit-2')?.value || 0, 10) || 0;
		const c = parseInt(document.getElementById('ws-edit-3')?.value || 0, 10) || 0;
		if (a < 0 || b < 0 || c < 0 || (a + b + c) !== 100) {
			return alert('Weights must be non-negative and sum to 100%.');
		}
		const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession.slug)}/weights`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, strategic_fit: a, user_value: b, revenue_cost: c })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') return alert(data.message || 'Could not save weights.');
		activeSession = data.session;
		latestWeights = activeSession.weighted_scoring_weights;
		renderPriorityStage();
	};

	window.submitPriorityVote = async function () {
		const card = getActiveCard();
		if (!card) return;
		const reason = (document.getElementById('prio-my-reason').value || '').trim();
		const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession.slug)}/priority/vote`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				user_name: currentUser, card_id: card.id,
				normalized_score: draftPrio.score, label: draftPrio.label, reason, vote_data: draftPrio.data
			})
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') return alert(data.message || 'Could not save vote.');
		activeSession = data.session;
		renderPriorityStage();
	};

	window.useTeamMedianPriority = function () {
		const card = getActiveCard();
		if (!card) return;
		const vals = Object.values(activeSession.priority_votes?.[card.id] || {});
		if (!vals.length) return;
		if (activeSession.framework === 'buy_a_feature') {
			const totalTokens = vals.reduce((acc, v) => acc + Number(v.data?.tokens ?? v.score ?? 0), 0);
			const teamCap = Math.max(100, vals.length * 100);
			const normSum = Math.min(100, Math.round((totalTokens / teamCap) * 1000) / 10);
			document.getElementById('prio-final-score').value = normSum;
			document.getElementById('prio-final-label').value = `${totalTokens} tokens`;
			return;
		}
		const sorted = vals.map(v => Number(v.score || 0)).sort((a, b) => a - b);
		const mid = Math.floor(sorted.length / 2);
		const med = sorted.length % 2 === 1 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
		document.getElementById('prio-final-score').value = med;
		let closest = vals[0], bestD = Infinity;
		vals.forEach(v => { const d = Math.abs(Number(v.score) - med); if (d < bestD) { bestD = d; closest = v; } });
		if (!document.getElementById('prio-final-label').value) document.getElementById('prio-final-label').value = closest.label || '';
		if (!document.getElementById('prio-final-reason').value) document.getElementById('prio-final-reason').value = closest.reason || '';
	};

	window.finalizePriorityScore = async function () {
		const card = getActiveCard();
		if (!card) return;
		const priority_score = Number(document.getElementById('prio-final-score').value || 0);
		const label = (document.getElementById('prio-final-label').value || '').trim();
		const reason = (document.getElementById('prio-final-reason').value || '').trim();
		const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession.slug)}/priority/finalize`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				user_name: currentUser, card_id: card.id,
				priority_score, framework: activeSession.framework, label, reason
			})
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') return alert(data.message || 'Could not finalize.');
		activeSession = data.session;
		if (data.card) {
			const idx = cards.findIndex(c => c.id === card.id);
			if (idx >= 0) cards[idx] = data.card;
		}
		renderAll();
	};

	function renderAll() {
		if (activeSession && isLaunched() && activeSession.active_mode && activeSession.active_mode !== currentMode) {
			currentMode = activeSession.active_mode;
		}
		document.getElementById('tab-poker').classList.toggle('active', currentMode === 'poker');
		document.getElementById('tab-priority').classList.toggle('active', currentMode === 'priority');
		populateSessionSelect();
		populateListFilter();
		updateHeaderUI();
		renderSidebarCards();
		renderStage();
	}

	async function pollState() {
		if (document.hidden || pollInFlight || isMutatingSession) return;
		pollInFlight = true;
		try {
			if (!activeSession) {
				const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/list`);
				const d = await res.json();
				if (d.status === 'ok' && d.sessions?.length > 0) {
					sessions = d.sessions;
					await window.switchSession(sessions[sessions.length - 1].slug);
				}
				return;
			}
			const reqSlug = activeSession.slug;
			const reqVersion = activeSession.version || 0;
			const reqCardsVer = activeSession.cards_version || 0;
			const res = await fetch(`/modules/roadmap/api/planning-sessions/${encodeURIComponent(boardDir)}/${encodeURIComponent(reqSlug)}/state?version=${encodeURIComponent(reqVersion)}&cards_version=${encodeURIComponent(reqCardsVer)}&session_count=${sessions.length}&user_name=${encodeURIComponent(currentUser || '')}`);
			if (!res.ok || isMutatingSession) return;
			const data = await res.json();
			if (isMutatingSession) return;
			if (activeSession && activeSession.slug !== reqSlug) return;
			if (data.status === 'ok') {
				if (Array.isArray(data.participants)) {
					const changedP = JSON.stringify(participants) !== JSON.stringify(data.participants);
					participants = data.participants;
					if (data.unchanged && changedP && currentMode === 'poker') {
						renderPokerStage();
					}
				}
				if (!data.unchanged) {
					if (data.session && activeSession && (data.session.version || 0) < (activeSession.version || 0)) {
						return;
					}
					activeSession = data.session;
					if (Array.isArray(data.sessions)) sessions = data.sessions;
					if (Array.isArray(data.cards)) {
						cards = data.cards;
						rebuildCardIndex();
					}
					renderAll();
				}
			}
		} catch (_) {
		} finally {
			pollInFlight = false;
		}
	}

	window.toggleSidebarCollapse = function (forceState) {
		const ws = document.getElementById('ep-workspace');
		if (!ws) return;
		const nextCollapsed = typeof forceState === 'boolean' ? forceState : !ws.classList.contains('sidebar-collapsed');
		ws.classList.toggle('sidebar-collapsed', nextCollapsed);
		try {
			localStorage.setItem('ep_sidebar_collapsed', nextCollapsed ? '1' : '0');
		} catch (_) {}
	};

	document.addEventListener('DOMContentLoaded', () => {
		try {
			if (localStorage.getItem('ep_sidebar_collapsed') === '1') {
				window.toggleSidebarCollapse(true);
			}
		} catch (_) {}
		const finalInp = document.getElementById('poker-final-val');
		if (finalInp) finalInp.addEventListener('input', () => { finalInp.dataset.touched = '1'; });
		if (!currentUser) window.openIdentityGate();
		renderAll();
		pollTimer = setInterval(pollState, 1200);
	});
})();
