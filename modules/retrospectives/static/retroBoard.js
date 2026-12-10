// -------------------------------------------------
// ---- Retrospectives Session View Controller -----
// -------------------------------------------------

(function() {
	const STORAGE_KEY = 'ob_retro_user_name';
	const cfg = window.APP_CONFIG || {};
	const boardDir = cfg.boardDir || '';
	let sessions = cfg.sessions || [];
	let activeSession = cfg.activeSession || '';
	let sessionState = cfg.initialState || null;
	let currentUserName = '';
	let existingSessionNames = new Set(sessions.map(s => s.name));
	let pollTimer = null;
	let linkTargetCardId = '';
	let cachedParentLists = null;
	const sessionCache = {};
	const sessionStatusMap = {};
	sessions.forEach(s => { sessionStatusMap[s.name] = s.status; });
	if (activeSession && sessionState) sessionCache[activeSession] = sessionState;

	const CIRCLE_COLORS = ['#0284c7', '#16a34a', '#9333ea', '#ea580c', '#dc2626', '#0d9488', '#4f46e5', '#be185d'];

	function escHtml(s) {
		return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function colorForName(name) {
		let h = 0;
		for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
		return CIRCLE_COLORS[h % CIRCLE_COLORS.length];
	}

	window.showIdentityPrompt = function() {
		const bar = document.getElementById('rb-identity-bar');
		const inp = document.getElementById('rb-identity-input');
		if (!bar || !inp) return;
		inp.value = localStorage.getItem(STORAGE_KEY) || currentUserName || '';
		bar.style.display = 'flex';
		inp.focus();
		inp.select();
	};

	window.confirmRetroIdentity = function() {
		const inp = document.getElementById('rb-identity-input');
		const name = (inp?.value || '').trim();
		if (!name) {
			if (typeof showInlineToast === 'function') showInlineToast('Please enter your name', 'error');
			return;
		}
		if (sessionState?.session?.name) sessionCache[sessionState.session.name] = sessionState;
		currentUserName = name;
		localStorage.setItem(STORAGE_KEY, name);
		document.getElementById('rb-identity-bar').style.display = 'none';
		document.getElementById('rb-user-pill').textContent = `👤 ${name}`;
		renderSessionHeaderAndCanvas();
		startPolling();
	};

	function renderSessionSelector() {
		const sel = document.getElementById('rb-session-select');
		const prevBtn = document.getElementById('rb-prev-btn');
		const nextBtn = document.getElementById('rb-next-btn');
		if (!sel) return;

		if (!sessions.length) {
			sel.innerHTML = '<option value="">No retrospectives yet</option>';
			sel.disabled = true;
			if (prevBtn) prevBtn.disabled = true;
			if (nextBtn) nextBtn.disabled = true;
			return;
		}
		if (sessionState?.session?.name) sessionCache[sessionState.session.name] = sessionState;
		sel.disabled = false;
		sel.innerHTML = sessions.map(s => `<option value="${escHtml(s.name)}">${escHtml(s.name)}</option>`).join('');
		sel.value = activeSession || sessions[sessions.length - 1].name;

		const idx = sessions.findIndex(s => s.name === sel.value);
		if (prevBtn) prevBtn.disabled = idx <= 0;
		if (nextBtn) nextBtn.disabled = idx < 0 || idx >= sessions.length - 1;
	}

	window.stepRetroSession = function(delta) {
		const idx = sessions.findIndex(s => s.name === activeSession);
		const nextIdx = idx + delta;
		if (nextIdx >= 0 && nextIdx < sessions.length) {
			window.switchRetroSession(sessions[nextIdx].name);
		}
	};

	window.switchRetroSession = async function(name) {
		if (!name) return;
		activeSession = name;
		renderSessionSelector();
		if (sessionCache[name]) {
			sessionState = sessionCache[name];
			renderSessionHeaderAndCanvas();
		}
		const res = await fetch(`/modules/retrospectives/api/session/${encodeURIComponent(boardDir)}/${encodeURIComponent(name)}/state`);
		const data = await res.json();
		if (res.ok && data.status === 'ok' && activeSession === name) {
			sessionState = data.state;
			sessionCache[name] = data.state;
			renderSessionHeaderAndCanvas();
		}
	};

	window.openNewRetroPanel = async function() {
		if (!currentUserName) {
			if (typeof showInlineToast === 'function') showInlineToast('Confirm your name first', 'error');
			window.showIdentityPrompt();
			return;
		}
		if (sessionState?.session?.name) sessionCache[sessionState.session.name] = sessionState;
		const bar = document.getElementById('rb-new-session-bar');
		const inp = document.getElementById('rb-new-session-name');
		const res = await fetch(`/modules/retrospectives/api/sessions/${encodeURIComponent(boardDir)}/suggest`);
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			existingSessionNames = new Set(data.existing_names || []);
			inp.value = data.suggested_name || '';
		}
		bar.style.display = 'flex';
		window.validateNewSessionName();
		inp.focus();
	};

	window.validateNewSessionName = function() {
		const val = (document.getElementById('rb-new-session-name')?.value || '').trim();
		const warn = document.getElementById('rb-new-session-warn');
		const btn = document.getElementById('rb-create-session-btn');
		if (!val) {
			warn.textContent = 'Enter a retrospective name.';
			warn.style.display = 'inline';
			btn.disabled = true;
			return;
		}
		if (sessionState?.session?.name) sessionCache[sessionState.session.name] = sessionState;
		if (existingSessionNames.has(val)) {
			warn.textContent = `Folder "${val}" already exists — please choose a new name.`;
			warn.style.display = 'inline';
			btn.disabled = true;
			return;
		}
		if (sessionState?.session?.name) sessionCache[sessionState.session.name] = sessionState;
		warn.style.display = 'none';
		btn.disabled = false;
	};

	window.createNewRetroSession = async function() {
		const name = (document.getElementById('rb-new-session-name')?.value || '').trim();
		if (!name || !currentUserName) return;

		const res = await fetch(`/modules/retrospectives/api/sessions/${encodeURIComponent(boardDir)}/create`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ name, owner: currentUserName })
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			document.getElementById('rb-new-session-bar').style.display = 'none';
			sessions.push({
				name: data.session_name,
				owner: data.state.session.owner,
				status: data.state.session.status,
				type: data.state.session.type,
				created_at: data.state.session.created_at
			});
			existingSessionNames.add(data.session_name);
			activeSession = data.session_name;
			sessionState = data.state;
			renderSessionHeaderAndCanvas();
		} else if (typeof showInlineToast === 'function') {
			showInlineToast(data.message || 'Failed to create retrospective', 'error');
		}
	};

	window.toggleRetroStatus = async function() {
		if (!activeSession || !sessionState || !currentUserName) return;
		const nextStatus = sessionState.session.status === 'launched' ? 'locked' : 'launched';
		const res = await fetch(`/modules/retrospectives/api/session/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession)}/status`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ user_name: currentUserName, status: nextStatus })
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			sessionState = data.state;
			renderSessionHeaderAndCanvas();
		} else if (typeof showInlineToast === 'function') {
			showInlineToast(data.message || 'Failed to update status', 'error');
		}
	};

	window.addRetroCard = async function(listDir) {
		if (!activeSession || !currentUserName) return;
		const titleEl = document.querySelector(`.rb-add-title[data-list="${CSS.escape(listDir)}"]`);
		const bodyEl = document.querySelector(`.rb-add-body[data-list="${CSS.escape(listDir)}"]`);
		const title = (titleEl?.value || '').trim();
		const content = (bodyEl?.value || '').trim();
		if (!title) {
			if (typeof showInlineToast === 'function') showInlineToast('Enter a card title', 'error');
			return;
		}
		if (sessionState?.session?.name) sessionCache[sessionState.session.name] = sessionState;
		const res = await fetch(`/modules/retrospectives/api/session/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession)}/card/create`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ list_dir: listDir, title, content, author: currentUserName })
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			if (titleEl) titleEl.value = '';
			if (bodyEl) bodyEl.value = '';
			sessionState = data.state;
			renderSessionHeaderAndCanvas();
		} else if (typeof showInlineToast === 'function') {
			showInlineToast(data.message || 'Failed to add card', 'error');
		}
	};

	window.deleteRetroCard = async function(cardId) {
		if (!activeSession || !currentUserName) return;
		const res = await fetch(`/modules/retrospectives/api/session/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession)}/card/delete`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ card_id: cardId, user_name: currentUserName })
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			sessionState = data.state;
			renderSessionHeaderAndCanvas();
		} else if (typeof showInlineToast === 'function') {
			showInlineToast(data.message || 'Failed to delete card', 'error');
		}
	};

	window.voteRetroCard = async function(cardId, delta) {
		if (!activeSession || !currentUserName) return;
		const res = await fetch(`/modules/retrospectives/api/session/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession)}/vote`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ card_id: cardId, user_name: currentUserName, delta })
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			sessionState = data.state;
			renderSessionHeaderAndCanvas();
		} else if (typeof showInlineToast === 'function') {
			showInlineToast(data.message || 'Vote rejected', 'error');
		}
	};

	window.openRetroVotersModal = function(cardId) {
		const allCards = (sessionState?.areas || []).flatMap(a => a.cards || []);
		const card = allCards.find(c => c.id === cardId);
		if (!card) return;
		document.getElementById('rv-title').textContent = `🗳️ Voters — ${card.title} (${card.total_votes})`;
		const box = document.getElementById('rv-circles');
		const voters = card.voters || [];
		if (!voters.length) {
			box.innerHTML = '<div style="color:var(--muted); font-size:0.9em;">No votes yet.</div>';
		} else {
			box.innerHTML = voters.map(v => {
				const bg = colorForName(v.user);
				const badge = v.count > 1 ? `<span style="font-size:0.85em; opacity:0.9;">×${v.count}</span>` : '';
				return `<div class="rb-voter-circle" style="background:${bg};" title="${escHtml(v.user)} (${v.count} vote${v.count > 1 ? 's' : ''})"><span>${escHtml(v.user)}</span>${badge}</div>`;
			}).join('');
		}
		document.getElementById('retroVotersDlg').showModal();
	};

	window.openRetroLinkParentModal = async function(cardId) {
		const allCards = (sessionState?.areas || []).flatMap(a => a.cards || []);
		const card = allCards.find(c => c.id === cardId);
		if (!card) return;
		linkTargetCardId = cardId;

		if (!cachedParentLists) {
			const res = await fetch(`/modules/retrospectives/api/parent_lists/${encodeURIComponent(boardDir)}`);
			const data = await res.json();
			cachedParentLists = (res.ok && data.status === 'ok') ? (data.lists || []) : [];
		}
		const sel = document.getElementById('rlp-target-list');
		sel.innerHTML = cachedParentLists.map(l => `<option value="${escHtml(l.dir)}">${escHtml(l.title)}</option>`).join('') || '<option value="">No lists found</option>';
		const sprintName = (sessionState?.session?.name || activeSession || '').trim();
		document.getElementById('rlp-title').value = sprintName
			? `[RETRO ${sprintName}] ${card.title}`
			: `[RETRO] ${card.title}`;
		document.getElementById('retroLinkParentDlg').showModal();
	};

	window.submitRetroParentLink = async function() {
		if (!activeSession || !linkTargetCardId || !currentUserName) return;
		const targetListDir = document.getElementById('rlp-target-list')?.value || '';
		const title = (document.getElementById('rlp-title')?.value || '').trim();
		const res = await fetch(`/modules/retrospectives/api/session/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession)}/card/link_parent`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				card_id: linkTargetCardId,
				user_name: currentUserName,
				target_list_dir: targetListDir,
				title
			})
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			document.getElementById('retroLinkParentDlg').close();
			sessionState = data.state;
			renderSessionHeaderAndCanvas();
			if (typeof showInlineToast === 'function') showInlineToast('Linked card created on project board', 'success');
		} else if (typeof showInlineToast === 'function') {
			showInlineToast(data.message || 'Failed to link card', 'error');
		}
	};

	function getUserVotesUsed(areas) {
		const me = currentUserName.trim().toLowerCase();
		let total = 0;
		(areas || []).forEach(a => {
			(a.cards || []).forEach(c => {
				(c.voters || []).forEach(v => {
					if (String(v.user || '').trim().toLowerCase() === me) total += Number(v.count || 0);
				});
			});
		});
		return total;
	}

	function getUserCardVotes(card) {
		const me = currentUserName.trim().toLowerCase();
		const found = (card.voters || []).find(v => String(v.user || '').trim().toLowerCase() === me);
		return found ? Number(found.count || 0) : 0;
	}

	function renderSessionHeaderAndCanvas() {
		renderSessionSelector();
		const canvas = document.getElementById('rb-canvas');
		const ownerPill = document.getElementById('rb-owner-pill');
		const statusPill = document.getElementById('rb-status-pill');
		const toggleBtn = document.getElementById('rb-toggle-status-btn');
		const votesPill = document.getElementById('rb-votes-left-pill');
		const newBtn = document.getElementById('rb-new-btn');
		const settingsBtn = document.getElementById('rb-settings-btn');

		if (!currentUserName) {
			canvas.innerHTML = '<div class="rb-blank">Confirm your name above to enter the retrospective workspace.</div>';
			return;
		}
		if (sessionState?.session?.name) sessionCache[sessionState.session.name] = sessionState;

		if (!sessionState || !activeSession) {
			ownerPill.style.display = 'none';
			statusPill.style.display = 'none';
			toggleBtn.style.display = 'none';
			votesPill.style.display = 'none';
			if (newBtn) newBtn.style.display = 'inline-flex';
			if (settingsBtn) settingsBtn.style.display = 'inline-flex';
			canvas.innerHTML = `
				<div class="rb-blank">
					<div style="font-size:2em;">🔄</div>
					<strong style="font-size:1.05em; color:#0f172a;">No Retrospectives Yet</strong>
					<div>Click <strong>＋ New</strong> above to start your first retrospective session.</div>
				</div>`;
			return;
		}
		if (sessionState?.session?.name) sessionCache[sessionState.session.name] = sessionState;

		// Preserve any in-progress add-card drafts across 2s polls
		const drafts = {};
		document.querySelectorAll('.rb-add-title').forEach(el => {
			const ld = el.dataset.list;
			const bodyEl = document.querySelector(`.rb-add-body[data-list="${CSS.escape(ld)}"]`);
			if (el.value || bodyEl?.value) {
				drafts[ld] = { title: el.value, body: bodyEl?.value || '', focus: document.activeElement === el ? 'title' : (document.activeElement === bodyEl ? 'body' : '') };
			}
		});

		const sess = sessionState.session;
		const isLaunched = sess.status === 'launched';
		const isOwner = currentUserName.trim().toLowerCase() === String(sess.owner || '').trim().toLowerCase();
		const areas = sessionState.areas || [];
		const usedVotes = getUserVotesUsed(areas);
		const maxV = Number(sess.max_votes_per_user || 0);
		const topV = Number(sess.votes_per_topic || 0);

		ownerPill.style.display = 'inline-block';
		ownerPill.textContent = `👑 Owner: ${sess.owner}`;

		statusPill.style.display = 'inline-block';
		statusPill.textContent = isLaunched ? '🚀 Launched' : '🔒 Locked';
		statusPill.style.background = isLaunched ? '#dcfce7' : '#f1f5f9';
		statusPill.style.color = isLaunched ? '#166534' : '#475569';
		statusPill.style.borderColor = isLaunched ? '#86efac' : '#cbd5e1';

		if (isOwner) {
			toggleBtn.style.display = 'inline-flex';
			toggleBtn.textContent = isLaunched ? '🔒 Lock' : '🚀 Launch';
			toggleBtn.style.background = isLaunched ? '#fef2f2' : '#16a34a';
			toggleBtn.style.color = isLaunched ? '#dc2626' : '#fff';
			toggleBtn.style.borderColor = isLaunched ? '#fecaca' : '#16a34a';
		} else {
			toggleBtn.style.display = 'none';
		}

		const hideCreatorControls = !isOwner && isLaunched;
		if (newBtn) newBtn.style.display = hideCreatorControls ? 'none' : 'inline-flex';
		if (settingsBtn) settingsBtn.style.display = hideCreatorControls ? 'none' : 'inline-flex';

		votesPill.style.display = 'inline-block';
		votesPill.textContent = maxV > 0 ? `🗳️ Votes left: ${Math.max(0, maxV - usedVotes)}/${maxV}` : `🗳️ Votes cast: ${usedVotes} (Unlimited)`;

		const cols = areas.length || 4;
		canvas.innerHTML = `
			<div class="rb-areas-grid" style="grid-template-columns: repeat(${cols}, minmax(240px, 1fr));">
				${areas.map(a => {
					const cardsHtml = (a.cards || []).map(c => {
						const myV = getUserCardVotes(c);
						const canDelete = isLaunched && (isOwner || String(c.author || '').trim().toLowerCase() === currentUserName.trim().toLowerCase());
						const canPlus = isLaunched && (maxV === 0 || usedVotes < maxV) && (topV === 0 || myV < topV);
						const canMinus = isLaunched && myV > 0;
						const pl = c.parent_link;
						let linkHtml = '';
						if (pl && pl.card_id) {
							const href = `/board/${encodeURIComponent(boardDir)}/card/${encodeURIComponent(pl.card_id)}`;
							linkHtml = `<a href="${href}" target="_blank" class="rb-pill" style="text-decoration:none; color:#0284c7; background:#f0f9ff; border-color:#bae6fd;" title="${escHtml(pl.title)}">🔗 #${escHtml(pl.card_id)} · ${pl.progress}%</a>`;
						} else if (isOwner && c.total_votes > 0) {
							linkHtml = `<button type="button" onclick="openRetroLinkParentModal('${escHtml(c.id)}')" class="rb-btn" style="padding:2px 7px; font-size:0.74em;">🔗 Create Board Card</button>`;
						}
						return `
							<div class="rb-card">
								<div class="rb-card-top">
									<div class="rb-card-title">${escHtml(c.title)}</div>
									${canDelete ? `<button type="button" onclick="deleteRetroCard('${escHtml(c.id)}')" title="Delete card" style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:0.9em;">✕</button>` : ''}
								</div>
								${c.content ? `<div class="rb-card-body">${escHtml(c.content)}</div>` : ''}
								<div class="rb-card-foot">
									<span style="font-size:0.74em; color:var(--muted);">by ${escHtml(c.author || 'Unknown')}</span>
									<div class="rb-vote-bar">
										${isLaunched ? `<button type="button" class="rb-vote-btn" onclick="voteRetroCard('${escHtml(c.id)}', -1)" ${canMinus ? '' : 'disabled'} title="Remove vote">−</button>` : ''}
										<button type="button" class="rb-vote-count" onclick="openRetroVotersModal('${escHtml(c.id)}')" title="Click to see who voted">🗳️ ${c.total_votes}</button>
										${isLaunched ? `<button type="button" class="rb-vote-btn" onclick="voteRetroCard('${escHtml(c.id)}', 1)" ${canPlus ? '' : 'disabled'} title="Add vote">+</button>` : ''}
									</div>
								</div>
								${linkHtml ? `<div style="display:flex; justify-content:flex-end;">${linkHtml}</div>` : ''}
							</div>
						`;
					}).join('');

					const addHtml = isLaunched ? `
						<div class="rb-add-box">
							<input type="text" class="rb-add-title" data-list="${escHtml(a.dir)}" placeholder="Add item to ${escHtml(a.title)}..."
								   onkeydown="if(event.key==='Enter'){event.preventDefault();addRetroCard('${escHtml(a.dir)}');}"
								   style="width:100%; padding:6px 8px; border:1px solid var(--border); border-radius:5px; font-size:0.84em;">
							<div style="display:flex; gap:6px;">
								<input type="text" class="rb-add-body" data-list="${escHtml(a.dir)}" placeholder="Optional details..."
									   onkeydown="if(event.key==='Enter'){event.preventDefault();addRetroCard('${escHtml(a.dir)}');}"
									   style="flex:1; padding:5px 8px; border:1px solid var(--border); border-radius:5px; font-size:0.8em;">
								<button type="button" onclick="addRetroCard('${escHtml(a.dir)}')" style="padding:5px 12px; border:none; background:${a.color}; color:#fff; font-weight:700; border-radius:5px; cursor:pointer; font-size:0.82em;">Add</button>
							</div>
						</div>
					` : '';

					return `
						<div class="rb-area" style="background:${a.bg}; border-color:${a.border};">
							<div class="rb-area-hdr" style="background:rgba(255,255,255,0.65);">
								<div>
									<strong style="color:${a.color}; font-size:1em;">${escHtml(a.title)}</strong>
									<div style="font-size:0.76em; color:var(--muted); margin-top:2px;">${escHtml(a.description)}</div>
								</div>
								<span class="rb-pill">${(a.cards || []).length}</span>
							</div>
							<div class="rb-area-body">
								${cardsHtml || `<div style="font-size:0.8em; color:var(--muted); text-align:center; padding:18px 8px;">${isLaunched ? 'No cards yet — add one below!' : 'Locked — waiting for owner to Launch'}</div>`}
							</div>
							${addHtml}
						</div>
					`;
				}).join('')}
			</div>
		`;

		// Restore drafts
		Object.entries(drafts).forEach(([ld, d]) => {
			const tEl = document.querySelector(`.rb-add-title[data-list="${CSS.escape(ld)}"]`);
			const bEl = document.querySelector(`.rb-add-body[data-list="${CSS.escape(ld)}"]`);
			if (tEl) tEl.value = d.title;
			if (bEl) bEl.value = d.body;
			if (d.focus === 'title' && tEl) tEl.focus();
			if (d.focus === 'body' && bEl) bEl.focus();
		});
	}

	function syncIncomingSessions(incomingSessions) {
		if (!Array.isArray(incomingSessions)) return;
		const newlyAdded = incomingSessions.filter(s => !existingSessionNames.has(s.name));
		const newlyLaunched = incomingSessions.filter(s =>
			existingSessionNames.has(s.name) &&
			sessionStatusMap[s.name] !== 'launched' &&
			s.status === 'launched' &&
			s.name !== activeSession
		);

		sessions = incomingSessions;
		existingSessionNames = new Set(sessions.map(s => s.name));
		sessions.forEach(s => { sessionStatusMap[s.name] = s.status; });
		renderSessionSelector();

		const target = newlyLaunched.length > 0
			? { item: newlyLaunched[newlyLaunched.length - 1], launched: true }
			: (newlyAdded.length > 0 ? { item: newlyAdded[newlyAdded.length - 1], launched: newlyAdded[newlyAdded.length - 1].status === 'launched' } : null);

		if (target) {
			const sObj = target.item;
			if (!activeSession) {
				window.switchRetroSession(sObj.name);
				return;
			}
			const bar = document.getElementById('rb-new-notify-bar');
			const msg = document.getElementById('rb-new-notify-msg');
			const btn = document.getElementById('rb-new-notify-open');
			if (bar && msg && btn) {
				msg.innerHTML = target.launched
					? `🚀 Retrospective <strong>${escHtml(sObj.name)}</strong> was launched by <strong>${escHtml(sObj.owner || 'someone')}</strong>.`
					: `🆕 New retrospective <strong>${escHtml(sObj.name)}</strong> created by <strong>${escHtml(sObj.owner || 'someone')}</strong>.`;
				btn.textContent = `Open ${sObj.name}`;
				btn.onclick = () => {
					bar.style.display = 'none';
					window.switchRetroSession(sObj.name);
				};
				bar.style.display = 'flex';
			}
		}
	}

	function startPolling() {
		if (pollTimer) clearInterval(pollTimer);
		pollTimer = setInterval(async () => {
			if (!currentUserName) return;
			try {
				if (!activeSession) {
					const res = await fetch(`/modules/retrospectives/api/sessions/${encodeURIComponent(boardDir)}`);
					const data = await res.json();
					if (res.ok && data.status === 'ok' && Array.isArray(data.sessions) && data.sessions.length) {
						syncIncomingSessions(data.sessions);
					}
					return;
				}
				const hash = sessionState?.state_hash || '';
				const res = await fetch(`/modules/retrospectives/api/session/${encodeURIComponent(boardDir)}/${encodeURIComponent(activeSession)}/state?hash=${encodeURIComponent(hash)}`);
				const data = await res.json();
				if (res.ok && data.status === 'ok' && data.changed && data.state) {
					sessionState = data.state;
					if (data.sessions) syncIncomingSessions(data.sessions);
					renderSessionHeaderAndCanvas();
				}
			} catch (_) {}
		}, 2000);
	}

	document.addEventListener('DOMContentLoaded', () => {
		renderSessionSelector();
		window.showIdentityPrompt();
	});
})();
