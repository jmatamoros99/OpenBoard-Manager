(function () {
	function isLeanCanvasBoard() {
		const boardDir = String((window.APP_CONFIG && window.APP_CONFIG.boardDir) || '');
		return boardDir.endsWith('.lean_canvas');
	}

	function applyCardLayout(root) {
		(root || document).querySelectorAll('.card').forEach(card => {
			const headerTop = card.querySelector('.card-header-top');
			const footer = card.querySelector('.card-labels-footer');
			if (!headerTop || !footer) return;

			const pctBadge = footer.querySelector('.percentage-badge');
			if (pctBadge && pctBadge.parentElement !== headerTop) {
				pctBadge.style.marginLeft = 'auto';
				headerTop.appendChild(pctBadge);
			}

			// Collapse empty footer space if no other badges/pills remain
			if (footer.children.length === 0) {
				footer.style.display = 'none';
				card.style.paddingBottom = '8px';
			}
		});
	}

	function initLeanCanvasCardLayout() {
		if (!isLeanCanvasBoard()) return;

		if (!document.getElementById('lean-canvas-card-layout-style')) {
			const st = document.createElement('style');
			st.id = 'lean-canvas-card-layout-style';
			st.textContent = `
				body.module-lean-canvas .card .link-anchor {
					display: none !important;
				}
			`;
			document.head.appendChild(st);
		}
		document.body.classList.add('module-lean-canvas');

		applyCardLayout(document);

		const observer = new MutationObserver(mutations => {
			for (const m of mutations) {
				if (m.addedNodes && m.addedNodes.length > 0) {
					m.addedNodes.forEach(node => {
						if (node.nodeType === 1) {
							if (node.classList && node.classList.contains('card')) {
								applyCardLayout(node.parentElement || document);
							} else if (node.querySelectorAll) {
								applyCardLayout(node);
							}
						}
					});
				}
			}
		});
		const boardEl = document.querySelector('.board-container') || document.body;
		observer.observe(boardEl, { childList: true, subtree: true });
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', initLeanCanvasCardLayout);
	} else {
		initLeanCanvasCardLayout();
	}
})();
