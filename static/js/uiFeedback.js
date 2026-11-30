// ---------------------------------------------
// ---- Inline Toast, Confirm & Prompt UI ------
// ---------------------------------------------

(function() {
	function ensureStyles() {
		if (document.getElementById('ob-ui-feedback-styles')) return;
		const style = document.createElement('style');
		style.id = 'ob-ui-feedback-styles';
		style.textContent = `
			.ob-toast-container {
				position: fixed;
				top: 16px;
				right: 16px;
				z-index: 2147483647;
				display: flex;
				flex-direction: column;
				gap: 8px;
				pointer-events: none;
				max-width: 380px;
			}
			.ob-toast {
				pointer-events: auto;
				display: flex;
				align-items: center;
				gap: 10px;
				padding: 10px 14px;
				border-radius: 8px;
				font-size: 0.88em;
				font-weight: 500;
				color: #1e293b;
				background: #ffffff;
				border: 1px solid #cbd5e1;
				box-shadow: 0 10px 25px rgba(0, 0, 0, 0.16);
				animation: obToastIn 0.18s ease-out;
			}
			.ob-toast.ob-toast-error { border-left: 4px solid #dc2626; background: #fef2f2; color: #991b1b; }
			.ob-toast.ob-toast-warning { border-left: 4px solid #d97706; background: #fffbeb; color: #92400e; }
			.ob-toast.ob-toast-success { border-left: 4px solid #16a34a; background: #f0fdf4; color: #166534; }
			.ob-toast.ob-toast-info { border-left: 4px solid #0284c7; background: #f0f9ff; color: #075985; }
			.ob-toast-close {
				margin-left: auto;
				background: none;
				border: none;
				cursor: pointer;
				font-size: 1.1em;
				line-height: 1;
				color: inherit;
				opacity: 0.6;
				padding: 0 2px;
			}
			.ob-toast-close:hover { opacity: 1; }
			@keyframes obToastIn {
				from { opacity: 0; transform: translateY(-8px); }
				to { opacity: 1; transform: translateY(0); }
			}
			dialog.ob-confirm-dlg {
				border: 1px solid #cbd5e1;
				border-radius: 10px;
				padding: 18px 20px;
				width: min(380px, 90vw);
				box-shadow: 0 16px 40px rgba(0, 0, 0, 0.25);
				font-family: inherit;
				color: #1e293b;
				background: #ffffff;
			}
			dialog.ob-confirm-dlg::backdrop {
				background: rgba(15, 23, 42, 0.45);
			}
			.ob-confirm-msg {
				font-size: 0.95em;
				line-height: 1.45;
				margin: 0 0 14px 0;
				white-space: pre-wrap;
			}
			.ob-prompt-input {
				width: 100%;
				box-sizing: border-box;
				padding: 8px 10px;
				border: 1px solid #cbd5e1;
				border-radius: 6px;
				font-size: 0.92em;
				margin-bottom: 14px;
			}
			.ob-confirm-actions {
				display: flex;
				justify-content: flex-end;
				gap: 8px;
			}
			.ob-btn {
				padding: 7px 14px;
				border-radius: 6px;
				border: 1px solid #cbd5e1;
				background: #f8fafc;
				color: #334155;
				font-size: 0.88em;
				font-weight: 600;
				cursor: pointer;
			}
			.ob-btn:hover { background: #e2e8f0; }
			.ob-btn-primary { background: #0079bf; border-color: #0079bf; color: #ffffff; }
			.ob-btn-primary:hover { background: #026aa7; }
			.ob-btn-danger { background: #dc2626; border-color: #dc2626; color: #ffffff; }
			.ob-btn-danger:hover { background: #b91c1c; }
		`;
		document.head.appendChild(style);
	}

	window.showInlineToast = function(message, type = 'info', duration = 3500) {
		ensureStyles();
		const host = document.querySelector('dialog[open]') || document.body;
		let container = host.querySelector(':scope > .ob-toast-container');
		if (!container) {
			container = document.createElement('div');
			container.className = 'ob-toast-container';
			host.appendChild(container);
		}

		const toast = document.createElement('div');
		toast.className = `ob-toast ob-toast-${type}`;

		const textSpan = document.createElement('span');
		textSpan.textContent = String(message || '');
		toast.appendChild(textSpan);

		const closeBtn = document.createElement('button');
		closeBtn.type = 'button';
		closeBtn.className = 'ob-toast-close';
		closeBtn.innerHTML = '&times;';
		closeBtn.onclick = () => toast.remove();
		toast.appendChild(closeBtn);

		container.appendChild(toast);
		if (duration > 0) {
			setTimeout(() => {
				if (toast.parentNode) toast.remove();
			}, duration);
		}
	};

	window.showInlineConfirm = function(message, options = {}) {
		ensureStyles();
		return new Promise((resolve) => {
			const dlg = document.createElement('dialog');
			dlg.className = 'ob-confirm-dlg';

			const msg = document.createElement('p');
			msg.className = 'ob-confirm-msg';
			msg.textContent = String(message || '');
			dlg.appendChild(msg);

			const actions = document.createElement('div');
			actions.className = 'ob-confirm-actions';

			const cancelBtn = document.createElement('button');
			cancelBtn.type = 'button';
			cancelBtn.className = 'ob-btn';
			cancelBtn.textContent = options.cancelText || 'Cancel';

			const okBtn = document.createElement('button');
			okBtn.type = 'button';
			okBtn.className = `ob-btn ${options.danger ? 'ob-btn-danger' : 'ob-btn-primary'}`;
			okBtn.textContent = options.confirmText || 'Confirm';

			actions.appendChild(cancelBtn);
			actions.appendChild(okBtn);
			dlg.appendChild(actions);
			document.body.appendChild(dlg);

			let settled = false;
			function finish(result) {
				if (settled) return;
				settled = true;
				if (dlg.open) dlg.close();
				dlg.remove();
				resolve(result);
			}

			cancelBtn.onclick = () => finish(false);
			okBtn.onclick = () => finish(true);
			dlg.addEventListener('cancel', (e) => {
				e.preventDefault();
				finish(false);
			});

			dlg.showModal();
			okBtn.focus();
		});
	};

	window.showInlinePrompt = function(message, defaultValue = '', options = {}) {
		ensureStyles();
		return new Promise((resolve) => {
			const dlg = document.createElement('dialog');
			dlg.className = 'ob-confirm-dlg';

			const msg = document.createElement('p');
			msg.className = 'ob-confirm-msg';
			msg.textContent = String(message || '');
			dlg.appendChild(msg);

			const input = document.createElement('input');
			input.type = 'text';
			input.className = 'ob-prompt-input';
			input.value = defaultValue || '';
			dlg.appendChild(input);

			const actions = document.createElement('div');
			actions.className = 'ob-confirm-actions';

			const cancelBtn = document.createElement('button');
			cancelBtn.type = 'button';
			cancelBtn.className = 'ob-btn';
			cancelBtn.textContent = options.cancelText || 'Cancel';

			const okBtn = document.createElement('button');
			okBtn.type = 'button';
			okBtn.className = 'ob-btn ob-btn-primary';
			okBtn.textContent = options.confirmText || 'OK';

			actions.appendChild(cancelBtn);
			actions.appendChild(okBtn);
			dlg.appendChild(actions);
			document.body.appendChild(dlg);

			let settled = false;
			function finish(val) {
				if (settled) return;
				settled = true;
				if (dlg.open) dlg.close();
				dlg.remove();
				resolve(val);
			}

			cancelBtn.onclick = () => finish(null);
			okBtn.onclick = () => finish(input.value);
			input.addEventListener('keydown', (e) => {
				if (e.key === 'Enter') {
					e.preventDefault();
					finish(input.value);
				}
			});
			dlg.addEventListener('cancel', (e) => {
				e.preventDefault();
				finish(null);
			});

			dlg.showModal();
			input.focus();
			input.select();
		});
	};
})();
