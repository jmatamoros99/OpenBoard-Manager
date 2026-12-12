(function () {
	function isLeanCanvasBoard() {
		const boardDir = String((window.APP_CONFIG && window.APP_CONFIG.boardDir) || '');
		return boardDir.endsWith('.lean_canvas');
	}

	function pruneListActionMenus(root) {
		(root || document).querySelectorAll('.list-menu').forEach(menu => {
			if (menu.dataset.lcPruned === '1') return;
			menu.dataset.lcPruned = '1';

			menu.querySelectorAll('.color-grid, button[onclick*="setListColor"], button[onclick*="archive_list"], button[onclick*="delete_list"]').forEach(el => {
				el.style.display = 'none';
			});
			menu.querySelectorAll('input[id^="custom-color-"]').forEach(inp => {
				if (inp.parentElement) inp.parentElement.style.display = 'none';
			});
			menu.querySelectorAll('button[onclick*="adjustListSpan"]').forEach(btn => {
				const gridBlock = btn.closest('div[style*="border-bottom"], div');
				if (gridBlock && gridBlock !== menu) {
					const outer = gridBlock.parentElement;
					if (outer && outer !== menu && (outer.textContent || '').includes('2D Grid Size')) {
						outer.style.display = 'none';
						if (outer.nextElementSibling && outer.nextElementSibling.tagName === 'HR') {
							outer.nextElementSibling.style.display = 'none';
						}
					} else {
						gridBlock.style.display = 'none';
					}
				}
			});

			const removeColorBtn = menu.querySelector('button[onclick*="setListColor"][onclick*="null"]');
			if (removeColorBtn && removeColorBtn.nextElementSibling && removeColorBtn.nextElementSibling.tagName === 'HR') {
				removeColorBtn.nextElementSibling.style.display = 'none';
			}

			menu.querySelectorAll('div').forEach(d => {
				const txt = (d.textContent || '').trim();
				if (txt === 'Theme Colors:' || txt === 'Standard Colors:' || txt.startsWith('2D Grid Size:')) {
					d.style.display = 'none';
				}
			});
		});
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
		pruneListActionMenus(document);

		const observer = new MutationObserver(mutations => {
			for (const m of mutations) {
				if (m.addedNodes && m.addedNodes.length > 0) {
					m.addedNodes.forEach(node => {
						if (node.nodeType === 1) {
							if (node.classList && node.classList.contains('card')) {
								applyCardLayout(node.parentElement || document);
							} else if (node.querySelectorAll) {
								applyCardLayout(node);
								pruneListActionMenus(node);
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
