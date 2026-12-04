// -------------------------------------------------
// ---- Retrospectives Settings Modal Controller ---
// -------------------------------------------------

(function() {
	function getRetroBoardKey() {
		const raw = window.APP_CONFIG?.boardDir || '';
		if (!raw) return '';
		return raw.split('/')[0];
	}

	window.toggleRetroUnlimited = function(kind) {
		if (kind === 'max') {
			const unlim = Boolean(document.getElementById('rs-max-votes-unlim')?.checked);
			const sel = document.getElementById('rs-max-votes');
			if (sel) sel.disabled = unlim;
		} else {
			const unlim = Boolean(document.getElementById('rs-topic-votes-unlim')?.checked);
			const sel = document.getElementById('rs-topic-votes');
			if (sel) sel.disabled = unlim;
		}
	};

	function populateRetroSettingsForm(cfg) {
		document.getElementById('rs-type').value = cfg.type || 'liked_learned_lacked_longed';
		document.getElementById('rs-prefix').value = cfg.prefix || 'Sprint';
		document.getElementById('rs-suffix-format').value = cfg.suffix_format || '##';

		const maxV = Number(cfg.max_votes_per_user ?? 5);
		const maxUnlim = maxV <= 0;
		document.getElementById('rs-max-votes-unlim').checked = maxUnlim;
		document.getElementById('rs-max-votes').value = String(maxUnlim ? 5 : Math.min(10, Math.max(1, maxV)));
		window.toggleRetroUnlimited('max');

		const topV = Number(cfg.votes_per_topic ?? 3);
		const topUnlim = topV <= 0;
		document.getElementById('rs-topic-votes-unlim').checked = topUnlim;
		document.getElementById('rs-topic-votes').value = String(topUnlim ? 3 : Math.min(10, Math.max(1, topV)));
		window.toggleRetroUnlimited('topic');
	}

	window.openRetroSettingsModal = async function() {
		const boardDir = getRetroBoardKey();
		const dlg = document.getElementById('retroSettingsDlg');
		if (!boardDir || !dlg) return;

		try {
			const res = await fetch(`/modules/retrospectives/api/config/${encodeURIComponent(boardDir)}`);
			const data = await res.json();
			if (res.ok && data.status === 'ok') {
				populateRetroSettingsForm(data.config || {});
			}
		} catch (e) {
			console.error('Failed to load retrospective settings:', e);
		}
		dlg.showModal();
	};

	window.saveRetroSettings = async function() {
		const boardDir = getRetroBoardKey();
		if (!boardDir) return;

		const maxUnlim = Boolean(document.getElementById('rs-max-votes-unlim')?.checked);
		const topUnlim = Boolean(document.getElementById('rs-topic-votes-unlim')?.checked);

		const payload = {
			type: document.getElementById('rs-type')?.value || 'liked_learned_lacked_longed',
			prefix: (document.getElementById('rs-prefix')?.value || 'Sprint').trim() || 'Sprint',
			suffix_format: document.getElementById('rs-suffix-format')?.value || '##',
			max_votes_per_user: maxUnlim ? 0 : parseInt(document.getElementById('rs-max-votes')?.value || '5', 10),
			votes_per_topic: topUnlim ? 0 : parseInt(document.getElementById('rs-topic-votes')?.value || '3', 10)
		};

		const res = await fetch(`/modules/retrospectives/api/config/${encodeURIComponent(boardDir)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ config: payload })
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			document.getElementById('retroSettingsDlg')?.close();
			if (typeof showInlineToast === 'function') {
				showInlineToast('Retrospective settings saved', 'success');
			}
		} else if (typeof showInlineToast === 'function') {
			showInlineToast(data.message || 'Failed to save settings', 'error');
		}
	};
})();
