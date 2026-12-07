(function () {
	const init = window.RISK_RESPONSE_INIT || {};
	const boardDir = init.boardDir || '';
	let cards = Array.isArray(init.cards) ? init.cards : [];
	let session = init.session || { status: 'locked', coordinator: '', active_card_id: '', votes: {}, version: 1 };

	const USER_STORAGE_KEY = 'ob_risk_user';
	if (!localStorage.getItem(USER_STORAGE_KEY) && localStorage.getItem('ob_risk_response_user')) {
		localStorage.setItem(USER_STORAGE_KEY, localStorage.getItem('ob_risk_response_user'));
	}
	const STRATEGIES = ['avoid', 'mitigate', 'transfer', 'accept'];
	const STRATEGY_LABELS = {
		avoid: '🚫 Avoid',
		mitigate: '🛡️ Mitigate',
		transfer: '🤝 Transfer',
		accept: '✅ Accept',
		undefined: '❓ Undefined'
	};
	const AVATAR_COLORS = ['#0284c7', '#7c3aed', '#db2777', '#059669', '#d97706', '#dc2626', '#0d9488'];

	let currentUser = localStorage.getItem(USER_STORAGE_KEY) || '';
	let draggedCardId = '';
	let pendingVote = null; // { cardId, strategy }
	let activeDetailCardId = '';
	let cachedParentBoardData = null;
	let pollTimer = null;
	let lastScrolledActiveId = '';

	function escHtml(s) {
		return String(s || '')
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#39;');
	}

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
		return session.status === 'launched';
	}

	function isCoordinator() {
		return Boolean(isLaunched() && currentUser && session.coordinator && currentUser === session.coordinator);
	}

	function getCardStrategy(card) {
		const s = String(card?.risk?.response_strategy || '').toLowerCase();
		return STRATEGIES.includes(s) ? s : 'undefined';
	}

	function updateHeaderUI() {
		const statusPill = document.getElementById('rr-status-pill');
		const coordPill = document.getElementById('rr-coord-pill');
		const launchBtn = document.getElementById('rr-launch-btn');
		const lockBtn = document.getElementById('rr-lock-btn');
		const userLabel = document.getElementById('rr-user-name-label');

		if (userLabel) userLabel.textContent = currentUser || 'Guest';

		if (isLaunched()) {
			statusPill.textContent = '🚀 Launched';
			statusPill.className = 'rr-pill rr-pill-launched';
			coordPill.style.display = 'inline-flex';
			coordPill.textContent = `👑 Coordinator: ${session.coordinator || '—'}`;
			launchBtn.style.display = 'none';
			lockBtn.style.display = isCoordinator() ? 'inline-flex' : 'none';
		} else {
			statusPill.textContent = '🔒 Locked';
			statusPill.className = 'rr-pill rr-pill-locked';
			coordPill.style.display = session.coordinator ? 'inline-flex' : 'none';
			coordPill.textContent = `👑 Last Coordinator: ${session.coordinator || '—'}`;
			launchBtn.style.display = currentUser ? 'inline-flex' : 'none';
			launchBtn.textContent = session.coordinator ? '🔄 Re-launch Session' : '🚀 Launch Session';
			lockBtn.style.display = 'none';
		}
	}

	window.openNameGate = function () {
		const gate = document.getElementById('rr-name-gate');
		const inp = document.getElementById('rr-name-input');
		if (!gate || !inp) return;
		inp.value = currentUser;
		gate.style.display = 'flex';
		inp.focus();
	};

	window.confirmUserName = function () {
		const inp = document.getElementById('rr-name-input');
		const gate = document.getElementById('rr-name-gate');
		const name = (inp?.value || '').trim();
		if (!name) {
			alert('Please enter your name.');
			return;
		}
		currentUser = name;
		localStorage.setItem(USER_STORAGE_KEY, name);
		if (gate) gate.style.display = 'none';
		updateHeaderUI();
		renderRiskResponseBoard();
	};

	function populateCategoryFilter() {
		const sel = document.getElementById('rr-cat-filter');
		if (!sel) return;
		const prev = sel.value;
		const cats = Array.from(new Set(cards.map(c => c.category))).filter(Boolean);
		sel.innerHTML = '<option value="">All Categories</option>' +
			cats.map(cat => `<option value="${escHtml(cat)}">${escHtml(cat)}</option>`).join('');
		if (prev && cats.includes(prev)) sel.value = prev;
	}

	function showHoverPopover(chipEl, card, strat) {
		const pop = document.getElementById('rr-hover-popover');
		if (!pop) return;
		const cardVotes = (session.votes && session.votes[card.id]) || {};
		const isFinalHere = getCardStrategy(card) === strat;
		const entries = isFinalHere
			? Object.entries(cardVotes).filter(([, v]) => Boolean(v))
			: Object.entries(cardVotes).filter(([, v]) => v && v.strategy === strat);

		let html = `<div style="font-weight:700; margin-bottom:6px; color:#0f172a;">${escHtml(card.title)}</div>`;
		if (isFinalHere && card.risk?.response_reason) {
			html += `<div style="padding:6px 8px; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; margin-bottom:6px;">
				<div style="font-weight:700; color:#166534; font-size:0.9em;">✅ Final Reason</div>
				<div style="color:#1e293b; margin-top:2px;">${escHtml(card.risk.response_reason)}</div>
			</div>`;
		}

		const myVote = currentUser ? cardVotes[currentUser] : null;
		if (myVote && (isFinalHere || myVote.strategy === strat)) {
			const myStratTag = isFinalHere ? ` (${STRATEGY_LABELS[myVote.strategy] || myVote.strategy})` : '';
			html += `<div style="padding:6px 8px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; margin-bottom:6px;">
				<div style="font-weight:700; color:#1d4ed8; font-size:0.9em;">Your Reason${escHtml(myStratTag)} (click card to edit)</div>
				<div style="color:#1e293b; margin-top:2px;">${escHtml(myVote.reason)}</div>
			</div>`;
		}

		const others = entries.filter(([u]) => u !== currentUser);
		if (others.length > 0) {
			html += `<div style="display:flex; flex-direction:column; gap:6px;">`;
			others.forEach(([user, v]) => {
				const otherStratTag = isFinalHere ? ` · ${STRATEGY_LABELS[v.strategy] || v.strategy}` : '';
				html += `<div style="display:flex; align-items:flex-start; gap:7px;">
					<span class="rr-avatar-circle" style="background:${avatarColor(user)};" title="${escHtml(user)}">${escHtml(initials(user))}</span>
					<div style="min-width:0; flex:1;">
						<div style="font-weight:700; font-size:0.92em;">${escHtml(user)}<span style="font-weight:400; color:#64748b;">${escHtml(otherStratTag)}</span></div>
						<div style="color:#334155; word-break:break-word;">${escHtml(v.reason)}</div>
					</div>
				</div>`;
			});
			html += `</div>`;
		} else if (!myVote && !(isFinalHere && card.risk?.response_reason)) {
			html += `<div style="color:#64748b;">No reasons recorded yet.</div>`;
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
		const pop = document.getElementById('rr-hover-popover');
		if (pop) pop.style.display = 'none';
	}

	function buildChip(card, modeStrat) {
		const chip = document.createElement('div');
		chip.className = 'rr-chip';
		if (session.active_card_id && session.active_card_id === card.id) {
			chip.classList.add('is-highlighted');
		}
		chip.dataset.cardId = card.id;
		chip.draggable = isLaunched() && Boolean(currentUser);

		const finalizedStrat = getCardStrategy(card);
		const isFinalizedHere = modeStrat !== 'undefined' && finalizedStrat === modeStrat;
		const cardVotes = (session.votes && session.votes[card.id]) || {};
		const stratVotes = modeStrat !== 'undefined'
			? (isFinalizedHere
				? Object.entries(cardVotes).filter(([, v]) => Boolean(v))
				: Object.entries(cardVotes).filter(([, v]) => v && v.strategy === modeStrat))
			: [];

		const prepBadge = card.is_prepared ? ` <span title="Evidence / notes prepared">📝</span>` : '';
		const highlightBtn = (isCoordinator() && isLaunched())
			? `<button type="button" class="rr-highlight-btn" title="Highlight for team">🎯</button>`
			: '';

		let rightBadge = '';
		if (modeStrat !== 'undefined') {
			if (isFinalizedHere) {
				rightBadge = `<span class="rr-badge-final">✅ Final</span>`;
			}
			if (stratVotes.length > 0) {
				rightBadge = `<span class="rr-vote-count" title="${stratVotes.length} vote(s)">${stratVotes.length}</span>` + (rightBadge ? ` ${rightBadge}` : '');
			}
		}

		let mitProgressRow = '';
		if (isFinalizedHere && ['avoid', 'mitigate', 'transfer'].includes(finalizedStrat)) {
			const mit = card.mitigation || {};
			const icon = finalizedStrat === 'avoid' ? '🚫' : (finalizedStrat === 'transfer' ? '🤝' : '🛡️');
			if (mit.linked && !mit.missing) {
				const pct = Math.max(0, Math.min(100, parseInt(mit.progress || 0, 10) || 0));
				const bg = pct >= 100 ? '#dcfce7' : (pct > 0 ? '#fef9c3' : '#e2e8f0');
				const fg = pct >= 100 ? '#166534' : (pct > 0 ? '#854d0e' : '#334155');
				const barColor = pct >= 100 ? '#16a34a' : (pct > 0 ? '#d97706' : '#64748b');
				mitProgressRow = `
					<div style="display:flex; align-items:center; gap:6px; margin-top:3px;" title="${escHtml(mit.title || 'Linked card')} (${pct}%)">
						<span style="background:${bg}; color:${fg}; padding:1px 6px; border-radius:4px; font-size:0.72em; font-weight:700; white-space:nowrap;">${icon} ${pct}%</span>
						<div style="flex:1; height:5px; background:#e2e8f0; border-radius:999px; overflow:hidden;">
							<div style="width:${pct}%; height:100%; background:${barColor};"></div>
						</div>
					</div>`;
			} else {
				mitProgressRow = `
					<div style="margin-top:3px;">
						<span style="background:#fee2e2; color:#991b1b; padding:1px 6px; border-radius:4px; font-size:0.72em; font-weight:700;">${icon} Unlinked</span>
					</div>`;
			}
		}

		chip.innerHTML = `
			<div class="rr-chip-top">
				<div class="rr-chip-title">${escHtml(card.title)}${prepBadge}</div>
				<div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">${rightBadge}</div>
			</div>
			<div class="rr-chip-meta">
				<span>${escHtml(card.category)} · #${escHtml(card.id)}</span>
				${highlightBtn}
			</div>
			${mitProgressRow}
		`;

		const hlBtn = chip.querySelector('.rr-highlight-btn');
		if (hlBtn) {
			hlBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				highlightCard(card.id);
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
			if (isCoordinator() && isLaunched() && session.active_card_id !== card.id) {
				highlightCard(card.id);
			}
			openDetailModal(card.id);
		});

		if (modeStrat !== 'undefined') {
			chip.addEventListener('mouseenter', () => showHoverPopover(chip, card, modeStrat));
			chip.addEventListener('mouseleave', hideHoverPopover);
		}

		return chip;
	}

	window.renderRiskResponseBoard = function () {
		const q = (document.getElementById('rr-search')?.value || '').toLowerCase().trim();
		const cat = document.getElementById('rr-cat-filter')?.value || '';

		// 1. Render Undefined right panel
		const undefEl = document.getElementById('rr-list-undefined');
		const undefCards = cards.filter(c => getCardStrategy(c) === 'undefined');
		const filteredUndef = undefCards.filter(c => {
			if (cat && c.category !== cat) return false;
			if (!q) return true;
			return `${c.title} ${c.category} ${c.id} ${c.content || ''}`.toLowerCase().includes(q);
		});
		document.getElementById('rr-count-undefined').textContent = filteredUndef.length;
		undefEl.innerHTML = '';
		filteredUndef.forEach(c => undefEl.appendChild(buildChip(c, 'undefined')));

		// 2. Render 4 strategy columns (finalized cards + voted cards)
		STRATEGIES.forEach(strat => {
			const colEl = document.getElementById(`rr-list-${strat}`);
			const cntEl = document.getElementById(`rr-count-${strat}`);
			if (!colEl) return;
			colEl.innerHTML = '';

			const shownCards = cards.filter(c => {
				const finalStrat = getCardStrategy(c);
				if (finalStrat !== 'undefined') {
					return finalStrat === strat;
				}
				const v = (session.votes && session.votes[c.id]) || {};
				return Object.values(v).some(entry => entry && entry.strategy === strat);
			});

			if (cntEl) cntEl.textContent = shownCards.length;
			shownCards.forEach(c => colEl.appendChild(buildChip(c, strat)));
		});

		// Auto-scroll highlighted card into view when coordinator changes it
		if (session.active_card_id && session.active_card_id !== lastScrolledActiveId) {
			lastScrolledActiveId = session.active_card_id;
			const targetChip = document.querySelector(`.rr-chip[data-card-id="${CSS.escape(session.active_card_id)}"]`);
			if (targetChip) {
				targetChip.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
			}
		}
	};

	function bindDropzones() {
		document.querySelectorAll('.rr-col').forEach(col => {
			const strat = col.dataset.strategy;
			col.addEventListener('dragover', (e) => {
				if (!isLaunched() || !currentUser) return;
				e.preventDefault();
				col.classList.add('drag-over');
			});
			col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
			col.addEventListener('drop', (e) => {
				e.preventDefault();
				col.classList.remove('drag-over');
				if (!isLaunched() || !currentUser) return;
				const cardId = draggedCardId || e.dataTransfer.getData('text/plain');
				draggedCardId = '';
				if (!cardId) return;
				openReasonPrompt(cardId, strat);
			});
		});
	}

	function openReasonPrompt(cardId, strat) {
		const card = cards.find(c => c.id === cardId);
		if (!card) return;
		pendingVote = { cardId, strategy: strat };
		document.getElementById('rr-reason-dlg-title').textContent = `Assign ${STRATEGY_LABELS[strat]}`;
		document.getElementById('rr-reason-dlg-sub').textContent = `${card.title} (#${card.id})`;
		const existing = session.votes?.[cardId]?.[currentUser]?.reason || '';
		const inp = document.getElementById('rr-reason-input');
		inp.value = existing;
		document.getElementById('rrReasonDlg').showModal();
		inp.focus();
	}

	window.submitVoteFromDialog = async function () {
		if (!pendingVote) return;
		const reason = (document.getElementById('rr-reason-input')?.value || '').trim();
		if (!reason) {
			alert('Please write a reason before saving.');
			return;
		}
		await submitVote(pendingVote.cardId, pendingVote.strategy, reason);
		document.getElementById('rrReasonDlg').close();
		pendingVote = null;
	};

	async function submitVote(cardId, strategy, reason) {
		const res = await fetch(`/modules/risk_management/api/response-session/${encodeURIComponent(boardDir)}/vote`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, card_id: cardId, strategy, reason })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Could not save vote.');
			return false;
		}
		session = data.session;
		renderRiskResponseBoard();
		return true;
	}

	window.launchOrRelaunchSession = async function () {
		if (!currentUser) {
			openNameGate();
			return;
		}
		const res = await fetch(`/modules/risk_management/api/response-session/${encodeURIComponent(boardDir)}/launch`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Could not launch session.');
			return;
		}
		session = data.session;
		updateHeaderUI();
		renderRiskResponseBoard();
	};

	window.lockSession = async function () {
		const res = await fetch(`/modules/risk_management/api/response-session/${encodeURIComponent(boardDir)}/lock`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Could not lock session.');
			return;
		}
		session = data.session;
		updateHeaderUI();
		renderRiskResponseBoard();
	};

	async function highlightCard(cardId) {
		const res = await fetch(`/modules/risk_management/api/response-session/${encodeURIComponent(boardDir)}/highlight`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, card_id: cardId })
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			session = data.session;
			renderRiskResponseBoard();
		}
	}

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
		const box = document.getElementById('rrd-mitigation-box');
		const linkedEl = document.getElementById('rrd-mit-linked');
		const createEl = document.getElementById('rrd-mit-create');
		const strat = getCardStrategy(card);
		const needsMit = ['avoid', 'mitigate', 'transfer'].includes(strat);
		const mit = card.mitigation || {};

		if (!needsMit && !mit.linked) {
			box.style.display = 'none';
			return;
		}
		box.style.display = 'flex';

		if (mit.linked) {
			linkedEl.style.display = 'flex';
			createEl.style.display = 'none';
			const pct = Math.max(0, Math.min(100, parseInt(mit.progress || 0, 10) || 0));
			document.getElementById('rrd-mit-title').textContent = `${mit.title} (#${mit.card_id})`;
			document.getElementById('rrd-mit-status').textContent = `${mit.status} · ${pct}%`;
			document.getElementById('rrd-mit-bar').style.width = `${pct}%`;
			document.getElementById('rrd-mit-list').textContent = `List: ${mit.list_title || '—'}`;
			document.getElementById('rrd-mit-open').href = `/board/${encodeURIComponent(boardDir)}/card/${encodeURIComponent(mit.card_id)}`;
			const unlinkBtn = document.getElementById('rrd-mit-unlink-btn');
			if (unlinkBtn) unlinkBtn.style.display = isCoordinator() ? 'inline-block' : 'none';
		} else {
			linkedEl.style.display = 'none';
			createEl.style.display = 'flex';
			const prefix = strat === 'avoid' ? 'Risk Avoid' : (strat === 'transfer' ? 'Risk Transfer' : 'Risk Mitigation');
			document.getElementById('rrd-mit-heading').textContent = `Create / Link ${prefix} Card on Project Board`;
			document.getElementById('rrd-mit-new-title').value = `${prefix}: ${card.title}`;
			const pdata = await ensureParentBoardLists();
			document.getElementById('rrd-mit-target-list').innerHTML =
				(pdata.lists || []).map(l => `<option value="${escHtml(l.dir)}">${escHtml(l.title)}</option>`).join('');
			document.getElementById('rrd-mit-existing').innerHTML =
				'<option value="">Or link existing board card...</option>' +
				(pdata.cards || []).map(c => `<option value="${escHtml(c.id)}">[${escHtml(c.list_title)}] ${escHtml(c.title)} (#${escHtml(c.id)})</option>`).join('');
		}
	}

	function openDetailModal(cardId) {
		const card = cards.find(c => c.id === cardId);
		if (!card) return;
		activeDetailCardId = cardId;

		document.getElementById('rrd-card-id').textContent = `#${card.id}`;
		document.getElementById('rrd-title').textContent = card.title;
		document.getElementById('rrd-category').textContent = card.category;
		document.getElementById('rrd-open-register').href = `/modules/risk_management/board/${encodeURIComponent(boardDir)}/card/${encodeURIComponent(card.id)}`;
		document.getElementById('rrd-desc').innerHTML = card.html || card.content || '<em>No description</em>';

		const hintBox = document.getElementById('rrd-hint-box');
		if (card.hint) {
			hintBox.innerHTML = `<strong>💡 Signals to check:</strong> ${escHtml(card.hint)}`;
			hintBox.style.display = 'block';
		} else {
			hintBox.style.display = 'none';
		}

		const strat = getCardStrategy(card);
		const statusEl = document.getElementById('rrd-final-status');
		statusEl.textContent = STRATEGY_LABELS[strat] || 'Undefined';
		statusEl.className = strat === 'undefined' ? 'rr-pill' : 'rr-pill rr-pill-launched';

		// Render team votes
		const votesEl = document.getElementById('rrd-votes-list');
		const cardVotes = (session.votes && session.votes[card.id]) || {};
		const entries = Object.entries(cardVotes);
		const coordMode = isCoordinator();
		document.getElementById('rrd-coord-click-tip').style.display = coordMode ? 'inline' : 'none';

		if (entries.length === 0) {
			votesEl.innerHTML = '<div style="font-size:0.84em; color:var(--muted);">No team votes yet. Drag this card into a strategy column to vote.</div>';
		} else {
			votesEl.innerHTML = '';
			entries.forEach(([user, v]) => {
				const row = document.createElement('div');
				row.style.cssText = 'display:flex; align-items:flex-start; gap:8px; padding:7px 9px; border:1px solid #e2e8f0; border-radius:6px; background:#fff;' + (coordMode ? 'cursor:pointer;' : '');
				row.innerHTML = `
					<span class="rr-avatar-circle" style="background:${avatarColor(user)};">${escHtml(initials(user))}</span>
					<div style="flex:1; min-width:0; font-size:0.84em;">
						<div style="display:flex; justify-content:space-between; gap:8px;">
							<strong>${escHtml(user)}</strong>
							<span class="rr-pill" style="padding:1px 7px; font-size:0.85em;">${escHtml(STRATEGY_LABELS[v.strategy] || v.strategy)}</span>
						</div>
						<div style="color:#334155; margin-top:2px; word-break:break-word;">${escHtml(v.reason)}</div>
					</div>
				`;
				if (coordMode) {
					row.title = 'Click to copy this strategy and reason into Final Decision';
					row.addEventListener('click', () => {
						document.getElementById('rrd-final-strategy').value = v.strategy;
						document.getElementById('rrd-final-reason').value = v.reason;
					});
				}
				votesEl.appendChild(row);
			});
		}

		// Participant vote box
		const myVoteBox = document.getElementById('rrd-my-vote-box');
		if (isLaunched() && currentUser) {
			myVoteBox.style.display = 'flex';
			const myVote = cardVotes[currentUser];
			document.getElementById('rrd-my-strategy').value = myVote?.strategy || (strat !== 'undefined' ? strat : 'mitigate');
			document.getElementById('rrd-my-reason').value = myVote?.reason || '';
		} else {
			myVoteBox.style.display = 'none';
		}

		// Coordinator finalize box
		const coordBox = document.getElementById('rrd-coord-box');
		const reopenBtn = document.getElementById('rrd-reopen-btn');
		if (coordMode) {
			coordBox.style.display = 'flex';
			document.getElementById('rrd-final-strategy').value = strat !== 'undefined' ? strat : (entries[0]?.[1]?.strategy || 'mitigate');
			document.getElementById('rrd-final-reason').value = card.risk?.response_reason || entries[0]?.[1]?.reason || '';
			reopenBtn.style.display = strat !== 'undefined' ? 'inline-flex' : 'none';
		} else {
			coordBox.style.display = 'none';
		}

		renderMitigationBox(card);
		document.getElementById('riskResponseDetailDlg').showModal();
	}

	window.saveMyVoteFromDetail = async function () {
		const strat = document.getElementById('rrd-my-strategy').value;
		const reason = (document.getElementById('rrd-my-reason').value || '').trim();
		if (!reason) {
			alert('Please write a reason.');
			return;
		}
		if (await submitVote(activeDetailCardId, strat, reason)) {
			openDetailModal(activeDetailCardId);
		}
	};

	window.finalizeCurrentCard = async function () {
		const strat = document.getElementById('rrd-final-strategy').value;
		const reason = (document.getElementById('rrd-final-reason').value || '').trim();
		if (!reason) {
			alert('Please provide or select a final reason before closing.');
			return;
		}
		const res = await fetch(`/modules/risk_management/api/response-session/${encodeURIComponent(boardDir)}/finalize`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, card_id: activeDetailCardId, strategy: strat, reason })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Could not finalize card.');
			return;
		}
		session = data.session;
		if (data.card) {
			const idx = cards.findIndex(c => c.id === activeDetailCardId);
			if (idx >= 0) cards[idx] = data.card;
		}
		renderRiskResponseBoard();
		openDetailModal(activeDetailCardId);
	};

	window.reopenCurrentCard = async function () {
		const res = await fetch(`/modules/risk_management/api/response-session/${encodeURIComponent(boardDir)}/reopen`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUser, card_id: activeDetailCardId })
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Could not re-open card.');
			return;
		}
		session = data.session;
		const card = cards.find(c => c.id === activeDetailCardId);
		if (card) {
			card.risk.response_strategy = 'undefined';
			card.risk.response_reason = '';
		}
		renderRiskResponseBoard();
		openDetailModal(activeDetailCardId);
	};

	window.createOrLinkMitigationFromResponse = async function () {
		const card = cards.find(c => c.id === activeDetailCardId);
		if (!card) return;
		const existingId = document.getElementById('rrd-mit-existing')?.value || '';
		const targetList = document.getElementById('rrd-mit-target-list')?.value || '';
		const strat = getCardStrategy(card);
		const prefix = strat === 'avoid' ? 'Risk Avoid' : (strat === 'transfer' ? 'Risk Transfer' : 'Risk Mitigation');
		const title = document.getElementById('rrd-mit-new-title')?.value?.trim() || `${prefix}: ${card.title}`;

		const res = await fetch('/modules/risk_management/api/mitigation/create', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				board_dir: boardDir,
				risk_list_dir: card.list_dir,
				risk_filename: card.filename,
				target_list_dir: targetList,
				mitigation_title: title,
				existing_card_id: existingId
			})
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Failed to create/link mitigation card.');
			return;
		}
		card.mitigation = data.mitigation;
		cachedParentBoardData = null;
		renderRiskResponseBoard();
		renderMitigationBox(card);
	};

	window.unlinkMitigationFromResponse = async function () {
		const card = cards.find(c => c.id === activeDetailCardId);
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
		if (!res.ok || data.status !== 'ok') {
			alert(data.message || 'Failed to unlink mitigation card.');
			return;
		}
		card.mitigation = data.mitigation || { linked: false };
		renderRiskResponseBoard();
		renderMitigationBox(card);
	};

	async function pollState() {
		if (document.hidden) return;
		try {
			const res = await fetch(`/modules/risk_management/api/response-session/${encodeURIComponent(boardDir)}/state?version=${encodeURIComponent(session.version || 0)}`);
			if (!res.ok) return;
			const data = await res.json();
			if (data.status === 'ok' && !data.unchanged) {
				session = data.session;
				if (Array.isArray(data.cards)) {
					cards = data.cards;
				}
				updateHeaderUI();
				populateCategoryFilter();
				renderRiskResponseBoard();
			}
		} catch (_) {
			// Ignore transient poll errors
		}
	}

	document.addEventListener('DOMContentLoaded', () => {
		if (!currentUser) {
			openNameGate();
		}
		updateHeaderUI();
		populateCategoryFilter();
		bindDropzones();
		renderRiskResponseBoard();
		pollTimer = setInterval(pollState, 1800);
	});
})();
