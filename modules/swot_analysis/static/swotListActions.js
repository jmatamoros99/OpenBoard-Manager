(function () {
	function isSwotBoard() {
		const boardDir = String((window.APP_CONFIG && window.APP_CONFIG.boardDir) || '');
		return boardDir.endsWith('.swot_analysis');
	}

	function pruneListActionMenus(root) {
		if (!isSwotBoard()) return;
		(root || document).querySelectorAll('.list-menu').forEach(menu => {
			if (menu.dataset.swotPruned === '1') return;
			menu.dataset.swotPruned = '1';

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

	function initSwotListMenus() {
		if (!isSwotBoard()) return;
		pruneListActionMenus(document);
		const boardEl = document.querySelector('.board-container') || document.body;
		if (boardEl && typeof MutationObserver === 'function') {
			new MutationObserver(() => pruneListActionMenus(document)).observe(boardEl, { childList: true, subtree: true });
		}
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', initSwotListMenus);
	} else {
		initSwotListMenus();
	}
})();
