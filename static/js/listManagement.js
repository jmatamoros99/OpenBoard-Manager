// -----------------------------------------
// ---- START List management functions ----
// -----------------------------------------

// Code embeded into HTML file uses "{{ board_dir }}"
// Code in external library uses window.APP_CONFIG.boardDir
// `/api/upload-file/{{ board_dir }}`  ==>> `/api/upload-file/${window.APP_CONFIG.boardDir}`

// Toggle list collapse
function toggleCollapse(listDir) {
	const listEl = document.getElementById(`list-${listDir}`);
	const isNowCollapsed = listEl.classList.toggle('collapsed');
	
	// 1. Instantly update UI attributes
	if (isNowCollapsed) {
		listEl.setAttribute('data-collapsed', 'true');
	} else {
		listEl.removeAttribute('data-collapsed');
	}

	// Toggle visibility of inner containers immediately
	const expanded = listEl.querySelector('.expanded-header-content');
	const collapsed = listEl.querySelector('.collapsed-header-content');
	const content = listEl.querySelector('.list-content-wrapper');

	if (isNowCollapsed) {
		if (expanded) expanded.style.display = 'none';
		if (collapsed) collapsed.style.display = 'flex';
		if (content) content.style.display = 'none';
	} else {
		if (expanded) expanded.style.display = 'flex';
		if (collapsed) collapsed.style.display = 'none';
		if (content) content.style.display = 'flex';
	}

	// 2. Continuous board-level gradient span update
	if (typeof window.updateBoardGradientSpan === "function") {
		window.updateBoardGradientSpan();
	}

	// 3. DEPENDENCY LINES LOGIC
	if (typeof drawDependencies === "function") {
		// A. Add the hiding class to body
		document.body.classList.add('lines-hidden');

		// B. Backup: Manually hide all SVGs with class .leader-line
		document.querySelectorAll('.leader-line').forEach(line => {
			line.style.display = 'none';
		});

		// C. Wait for the CSS transition (300ms) to finish
		setTimeout(() => {
			// D. Refresh positions now that the list is in its final place
			drawDependencies();
			if (typeof window.updateBoardGradientSpan === "function") {
				window.updateBoardGradientSpan();
			}
			
			// E. Show lines again
			document.body.classList.remove('lines-hidden');
			
			// F. Backup: Manually restore visibility
			document.querySelectorAll('.leader-line').forEach(line => {
				line.style.display = 'block';
			});
		}, 350); 
	} else {
		setTimeout(() => {
			if (typeof window.updateBoardGradientSpan === "function") {
				window.updateBoardGradientSpan();
			}
		}, 350);
	}
	
	// 4. Update the server silently
	fetch('/api/list/update-meta', {
		method: 'POST',
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify({
			board_dir: window.APP_CONFIG.boardDir,
			list_dir: listDir,
			updates: { collapsed: isNowCollapsed }
		})
	});
}

// Submit new name to backend
async function promptRename(listDir, oldName) {
	const newName = await showInlinePrompt("Rename list:", oldName);
	if (newName && newName !== oldName) {
		fetch('/api/list/rename', {
			method: 'POST',
			headers: {'Content-Type': 'application/json'},
			body: JSON.stringify({ board_dir: window.APP_CONFIG.boardDir, old_dir: listDir, new_name: newName })
		}).then(res => res.ok && location.reload());
	}
}

// Toggle menu on collapse
function toggleMenu(event, listDir) {
	event.stopPropagation();
	const menu = document.getElementById(`menu-${listDir}`);
	const isVisible = menu.style.display === 'block';
	document.querySelectorAll('.list-menu').forEach(m => m.style.display = 'none');
	if (isVisible) return;

	menu.style.position = 'fixed';
	menu.style.display = 'block';
	const trigger = event.currentTarget || event.target;
	const btnRect = trigger.getBoundingClientRect();
	const menuRect = menu.getBoundingClientRect();

	let top = btnRect.bottom + 4;
	if (top + menuRect.height > window.innerHeight - 10) {
		top = Math.max(10, btnRect.top - menuRect.height - 4);
	}
	let left = btnRect.right - menuRect.width;
	if (left < 10) left = 10;
	if (left + menuRect.width > window.innerWidth - 10) {
		left = window.innerWidth - menuRect.width - 10;
	}

	menu.style.top = `${top}px`;
	menu.style.left = `${left}px`;
	menu.style.right = 'auto';
	menu.style.maxHeight = `${window.innerHeight - 20}px`;
	menu.style.overflowY = 'auto';
}

// Update list color
function setListColor(listDir, color) {
	fetch('/api/list/update-meta', {
		method: 'POST',
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify({
			board_dir: window.APP_CONFIG.boardDir,
			list_dir: listDir,
			updates: { color: color }
		})
	}).then(res => res.ok && location.reload());
}

// Close menus when clicking elsewhere
document.addEventListener('click', () => document.querySelectorAll('.list-menu').forEach(m => m.style.display = 'none'));

// Create a new list
async function createNewList() {
	const listName = await showInlinePrompt("New list name:");
	
	// Si el usuario cancela o deja el nombre vacío, no hacemos nada
	if (!listName || listName.trim() === "") return;

	fetch('/api/list/create', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			board_dir: window.APP_CONFIG.boardDir, // Usamos la variable de Jinja que ya tienes
			name: listName.trim()
		})
	})
	.then(res => res.json())
	.then(data => {
		if (data.status === 'ok') {
			// Recargamos la página para que Flask detecte la nueva carpeta y la dibuje
			window.location.reload();
		} else {
			showInlineToast("Error creating list: " + data.error, "error");
		}
	})
	.catch(err => console.error("Error:", err));
}

// Show inline Add List fields
function showInlineAddList() {
	document.getElementById('add-list-btn').style.display = 'none';
	const container = document.getElementById('add-list-input-container');
	container.style.display = 'block';
	
	const input = document.getElementById('new-list-name-input');
	input.focus();

	// Submit on Enter key
	input.onkeydown = function(e) {
		if (e.key === 'Enter') submitInlineList();
		if (e.key === 'Escape') hideInlineAddList();
	};
}

// Hide inline Add List fields
function hideInlineAddList() {
	document.getElementById('add-list-btn').style.display = 'block';
	document.getElementById('add-list-input-container').style.display = 'none';
	document.getElementById('new-list-name-input').value = '';
}

// Send list name to backend
function submitInlineList() {
	const input = document.getElementById('new-list-name-input');
	const name = input.value.trim();
	
	if (!name) {
		hideInlineAddList();
		return;
	}

	fetch('/api/list/create', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			board_dir: window.APP_CONFIG.boardDir,
			name: name
		})
	})
	.then(res => res.json())
	.then(data => {
		if (data.status === 'ok') {
			window.location.reload();
		} else {
			showInlineToast("Error: " + data.message, "error");
		}
	})
	.catch(err => console.error("Error:", err));
}

// Reusable function to initialize or re-initialize all board drag-and-drop and event listeners
window.initBoardInteractivity = function() {
	// Initialize List Reordering (Horizontal Sortable in Kanban, 2D Drag/Swap & Resize in Grid)
	const canvasEl = document.getElementById('canvas');
	if (canvasEl) {
		// Destroy existing Sortable if it already exists to avoid leaks/multi-binding
		if (typeof Sortable !== 'undefined' && Sortable.get(canvasEl)) {
			Sortable.get(canvasEl).destroy();
		}

		if (canvasEl.classList.contains('layout-grid')) {
			if (typeof window.init2DGridDragAndResize === 'function') {
				window.init2DGridDragAndResize(canvasEl);
			}
		} else {
			new Sortable(canvasEl, {
				group: 'board-lists',
				animation: 150,
				handle: '.list-drag-handle', // Drag from the handle only
				draggable: '.list',         // Work only on class = "list"
				filter: 'svg, .add-list-container', // Ignore the SVG and the + Add List button
				direction: 'horizontal',
				ghostClass: 'list-ghost',    // Visual style class while dragging the list
				onSort: function (evt) {
					if (typeof window.updateBoardGradientSpan === "function") {
						window.updateBoardGradientSpan();
					}
				},
				onEnd: function (evt) {
					if (typeof window.updateBoardGradientSpan === "function") {
						window.updateBoardGradientSpan();
					}
					setTimeout(() => {
						if (typeof drawDependencies === "function") {
							drawDependencies();
						}
						if (typeof window.updateBoardGradientSpan === "function") {
							window.updateBoardGradientSpan();
						}
					}, 160);
					saveListsOrder();
				}
			});
		}
	}

	// Initialize Sortable for card slots in the lists
	document.querySelectorAll('.card-slot').forEach(el => {
		if (typeof Sortable !== 'undefined' && Sortable.get(el)) {
			Sortable.get(el).destroy();
		}
		
		new Sortable(el, { 
			group: 'cards', 
			animation: 150, 
			handle: '.drag-handle', // Restricts dragging to the handle
			forceFallback: false,   // Set to true only if cursors behave inconsistently
			onEnd: (evt) => {
				const fromListEl = evt.from;
				const toListEl = evt.to;
				const movedCard = evt.item;

				// Requirement C: The stack moves as a single atomic unit when dragging the parent.
				// Find all intra-list dependent children that reside in the source list.
				const depIds = (movedCard.getAttribute('data-deps') || '').split(',').map(s => s.trim()).filter(Boolean);
				const childrenToMove = [];
				const visited = new Set([movedCard.getAttribute('data-id')]);
				const queue = [...depIds];

				while (queue.length > 0) {
					const depId = queue.shift();
					if (!depId || visited.has(depId)) continue;
					visited.add(depId);

					const child = document.getElementById(`card-${depId}`);
					if (child && (child.closest('.card-slot') === fromListEl || child.closest('.card-slot') === toListEl)) {
						childrenToMove.push(child);
						const subDeps = (child.getAttribute('data-deps') || '').split(',').map(s => s.trim()).filter(Boolean);
						subDeps.forEach(id => {
							if (!visited.has(id)) queue.push(id);
						});
					}
				}

				// Move child cards in the DOM right below the parent in the target list
				let insertPoint = movedCard;
				childrenToMove.forEach(child => {
					if (child !== insertPoint.nextElementSibling) {
						insertPoint.after(child);
					}
					insertPoint = child;
					if (fromListEl !== toListEl) {
						child.dataset.listDir = toListEl.dataset.list;
					}
				});

				const fromCards = Array.from(fromListEl.querySelectorAll('.card')).map(card => card.dataset.file);
				const toCards = Array.from(toListEl.querySelectorAll('.card')).map(card => card.dataset.file);

				fetch('/api/move', {
					method: 'POST', 
					headers: {'Content-Type': 'application/json'},
					body: JSON.stringify({ 
						board_dir: window.APP_CONFIG.boardDir, 
						file: movedCard.dataset.file,
						additional_files: childrenToMove.map(c => c.dataset.file),
						old_list: fromListEl.dataset.list, 
						new_list: toListEl.dataset.list,
						old_list_sequence: fromCards,
						new_list_sequence: toCards
					})
				})
				.then(res => res.json())
				.then(data => {
					if (data.status !== 'ok') {
						console.error("Move failed on server:", data.message);
					}
				})
				.catch(err => console.error("Network error during card move:", err));

				colorizeCardPills();
				if (typeof initCardStacking === 'function') initCardStacking();
				setTimeout(drawDependencies, 160);
				updateListCardCounters();
			}
		});
	});

	// Setup card edit click listeners (avoid double listeners using data-has-listener)
	document.querySelectorAll('.card').forEach(card => {
		if (!card.dataset.hasListener) {
			card.dataset.hasListener = 'true';
			card.addEventListener('click', (e) => {
				if (!e.target.classList.contains('link-anchor') && !e.target.closest('.card-stack-btn')) {
					const listDir = card.closest('.card-slot').dataset.list;
					editCard(window.APP_CONFIG.boardDir, listDir, card.dataset.file);
				}
			});
		}
	});

	// Re-run colorizer and dependencies drawing
	if (typeof colorizeCardPills === 'function') colorizeCardPills();
	if (typeof identifyAndColorEpicCards === 'function') identifyAndColorEpicCards();
	if (typeof initCardStacking === 'function') initCardStacking();
	if (typeof drawDependencies === 'function') drawDependencies();
	if (typeof window.updateBoardGradientSpan === 'function') window.updateBoardGradientSpan();
};

// Continuous board gradient recalculation on window resize
window.addEventListener('resize', () => {
	if (typeof window.updateBoardGradientSpan === 'function') {
		window.updateBoardGradientSpan();
	}
});

// Fallback definition for window.updateBoardGradientSpan if not already defined in board.html
if (typeof window.updateBoardGradientSpan !== 'function') {
	window.updateBoardGradientSpan = function() {
		const canvas = document.getElementById('canvas');
		if (!canvas) return;

		let grad = canvas.style.getPropertyValue('--board-gradient');
		if (!grad || !grad.trim()) {
			grad = getComputedStyle(canvas).getPropertyValue('--board-gradient');
		}
		if ((!grad || !grad.trim()) && window.APP_CONFIG && window.APP_CONFIG.boardGradient) {
			grad = window.APP_CONFIG.boardGradient;
			canvas.style.setProperty('--board-gradient', grad);
		}

		if (!grad || !grad.trim() || grad.trim() === 'none') {
			canvas.classList.remove('has-board-gradient');
			return;
		}

		canvas.classList.add('has-board-gradient');

		const lists = Array.from(canvas.querySelectorAll('.list:not(.list-ghost)'));
		if (lists.length === 0) return;

		let startX = Infinity;
		let startY = Infinity;
		let endX = 0;
		let endY = 0;

		lists.forEach(l => {
			startX = Math.min(startX, l.offsetLeft);
			startY = Math.min(startY, l.offsetTop);
			endX = Math.max(endX, l.offsetLeft + l.offsetWidth);
			endY = Math.max(endY, l.offsetTop + l.offsetHeight);
		});

		const totalWidth = Math.max(endX - startX, 1);
		const totalHeight = Math.max(endY - startY, canvas.clientHeight || 500);

		lists.forEach(list => {
			const offsetX = Math.max(0, list.offsetLeft - startX);
			const offsetY = Math.max(0, list.offsetTop - startY);

			list.style.setProperty('--board-grad-w', `${totalWidth}px`);
			list.style.setProperty('--board-grad-h', `${totalHeight}px`);
			list.style.setProperty('--board-grad-x', `-${offsetX}px`);
			list.style.setProperty('--board-grad-y', `-${offsetY}px`);
		});
	};
}

// Initial invocation on page load
document.addEventListener('DOMContentLoaded', () => {
	window.initBoardInteractivity();
});

// Save list order
function saveListsOrder() {
	const lists = document.querySelectorAll('.list');
	const orderData = [];

	lists.forEach((listEl, index) => {
		const listDir = listEl.id.replace('list-', '');
		orderData.push({
			dir: listDir,
			order: index
		});
	});

	fetch('/api/lists/reorder', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			board_dir: window.APP_CONFIG.boardDir,
			new_order: orderData
		})
	})
	.then(res => res.json())
	.then(data => {
		if (data.status !== 'ok') {
			console.error("Failed to save lists order");
		}
	})
	.catch(err => console.error("Error saving list order:", err));
}

// Rename List
function saveInlineRename(el, oldDir, oldName) {
	const newName = el.innerText.trim();

	if (newName === "" || newName === oldName) {
		el.innerText = oldName;
		return;
	}

	const payload = {
		board_dir: window.APP_CONFIG.boardDir,
		old_dir: oldDir,
		new_name: newName
	};

	fetch('/api/list/rename', {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json'
		},
		body: JSON.stringify(payload)
	})
	.then(response => {
		if (response.ok) {
			window.location.reload();
		} else {
			showInlineToast("Error renaming list", "error");
			el.innerText = oldName;
		}
	})
	.catch(err => {
		console.error("Error:", err);
		el.innerText = oldName;
	});
}

// Submit Delete / Archive actions to the backend
async function bulkListAction(action, listDir) {
	const messages = {
		'archive_cards': 'Archive all cards in this list?',
		'archive_list': 'Archive this list and all its cards?',
		'delete_cards': 'Permanently DELETE all cards in this list? This cannot be undone.',
		'delete_list': 'Permanently DELETE this entire list and its cards? This cannot be undone.'
	};

	const isDanger = action.startsWith('delete');
	const confirmed = await showInlineConfirm(messages[action], {
		danger: isDanger,
		confirmText: isDanger ? 'Delete' : 'Archive'
	});
	if (!confirmed) return;

	fetch('/api/list/bulk_action', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			board: window.APP_CONFIG.boardDir,
			list: listDir,
			action: action
		})
	})
	.then(res => res.json())
	.then(data => {
		if (data.status === 'ok') {
			location.reload();
		} else {
			showInlineToast('Error: ' + data.message, 'error');
		}
	});
}

// Used to update card counter when a card is moved across lists or filtered
function updateListCardCounters(targetListEl) {
    const listsToUpdate = targetListEl ? [targetListEl] : Array.from(document.querySelectorAll('.list'));
    listsToUpdate.forEach(listEl => {
        const totalCards = listEl.querySelectorAll('.card-slot .card');
        const listDir = listEl.dataset.listDir || (listEl.querySelector('.card-slot') && listEl.querySelector('.card-slot').dataset.list) || '';
        const deferredCount = (typeof window.getDeferredCardCount === 'function' && listDir) ? window.getDeferredCardCount(listDir) : 0;
        const searchEl = document.getElementById('cardSearch');
        const isFiltering = !!(searchEl && searchEl.value && searchEl.value.trim());
        const visibleCount = Array.from(totalCards).filter(c => {
            if (isFiltering) return c.style.display !== 'none';
            return c.style.display !== 'none' || c.classList.contains('is-stacked-child');
        }).length + (isFiltering ? 0 : deferredCount);
        
        const expandedCounter = listEl.querySelector('.expanded-header-content .card-count');
        if (expandedCounter) {
            expandedCounter.innerText = visibleCount;
        }

        const emptyDesc = listEl.querySelector('.list-empty-description');
        if (emptyDesc) {
            emptyDesc.style.display = (totalCards.length + deferredCount) === 0 ? 'block' : 'none';
        }
        
        const collapsedTitle = listEl.querySelector('.collapsed-header-content .vertical-list-title');
        if (collapsedTitle) {
            if (!collapsedTitle.dataset.baseTitle) {
                collapsedTitle.dataset.baseTitle = collapsedTitle.innerText.replace(/\s*\(\d+\)\s*$/, '').trim();
            }
            collapsedTitle.innerText = `${collapsedTitle.dataset.baseTitle} (${visibleCount})`;
        }
    });

    if (window.mobileLaneNav && typeof window.mobileLaneNav.updateIndicator === 'function') {
        window.mobileLaneNav.updateIndicator();
    }
}

// Calculate percentage for showing completion in the card slot
function getPercentageClass(val) {
	if (val <= 25) return 'p-low';
	if (val <= 50) return 'p-med';
	if (val <= 75) return 'p-high';
	return 'p-done';
}

// ---- Filter cards in the Lists ----
function filterCards() {
	const searchEl = document.getElementById('cardSearch');
	const query = searchEl ? searchEl.value.toLowerCase().trim() : '';
	if (query && typeof window.materializeAllCards === 'function') {
		window.materializeAllCards();
	}
	const cards = document.querySelectorAll('.card');

	cards.forEach(card => {
		if (!query) {
			card.style.display = card.classList.contains('is-stacked-child') ? "none" : "";
			return;
		}
		const title = card.querySelector('strong') ? card.querySelector('strong').innerText.toLowerCase() : "";
		const content = card.innerText.toLowerCase();

		if (title.includes(query) || content.includes(query)) {
			card.style.display = ""; 
		} else {
			card.style.display = "none"; 
		}
	});

	updateListCardCounters();

	if (typeof drawDependencies === "function") {
		drawDependencies();
	}
}

// -----------------------------------------
// ---- START 2D Grid Drag, Swap & Resize --
// -----------------------------------------

function getGridConfig(canvasEl) {
	const el = canvasEl || document.getElementById('canvas');
	const cols = el ? (parseInt(el.style.getPropertyValue('--grid-cols')) || 10) : 10;
	const rows = el ? (parseInt(el.style.getPropertyValue('--grid-rows')) || 3) : 3;
	return { cols, rows };
}

function getListGrid(listEl) {
	return {
		col: parseInt(listEl.dataset.gridCol) || 1,
		row: parseInt(listEl.dataset.gridRow) || 1,
		col_span: parseInt(listEl.dataset.gridColSpan) || 2,
		row_span: parseInt(listEl.dataset.gridRowSpan) || 1
	};
}

function updateAddListGridRow(canvasEl) {
	const canvas = canvasEl || document.getElementById('canvas');
	if (!canvas) return;
	const lists = Array.from(canvas.querySelectorAll('.list'));
	let maxRowEnd = 1;
	lists.forEach(el => {
		const g = getListGrid(el);
		maxRowEnd = Math.max(maxRowEnd, g.row + g.row_span);
	});
	canvas.style.setProperty('--add-list-row', maxRowEnd);
}

function applyListGrid(listEl, grid) {
	listEl.dataset.gridCol = grid.col;
	listEl.dataset.gridRow = grid.row;
	listEl.dataset.gridColSpan = grid.col_span;
	listEl.dataset.gridRowSpan = grid.row_span;
	listEl.style.setProperty('--grid-col', grid.col);
	listEl.style.setProperty('--grid-row', grid.row);
	listEl.style.setProperty('--grid-col-span', grid.col_span);
	listEl.style.setProperty('--grid-row-span', grid.row_span);
	updateAddListGridRow(listEl.closest('#canvas'));
}

function persistListsGrid(listEls) {
	const boardDir = window.APP_CONFIG?.boardDir;
	if (!boardDir || !listEls || listEls.length === 0) return;

	const payload = listEls.map(el => ({
		dir: el.id.replace('list-', ''),
		grid: getListGrid(el)
	}));

	if (typeof window.updateBoardGradientSpan === 'function') {
		window.updateBoardGradientSpan();
	}
	if (typeof drawDependencies === 'function') {
		setTimeout(drawDependencies, 60);
	}

	fetch('/api/lists/update-grid', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ board_dir: boardDir, lists: payload })
	}).catch(err => console.error("Error saving 2D grid layout:", err));
}

window.ensure2DGridPositions = function() {
	const canvasEl = document.getElementById('canvas');
	if (!canvasEl) return;
	const { cols } = getGridConfig(canvasEl);
	const lists = Array.from(canvasEl.querySelectorAll('.list'));
	const updated = [];
	const occupied = [];

	// 1. Record all lists that already have valid grid coordinates
	const unplaced = [];
	lists.forEach(listEl => {
		const hasCol = Boolean(listEl.dataset.gridCol);
		const hasRow = Boolean(listEl.dataset.gridRow);
		if (hasCol && hasRow) {
			const g = getListGrid(listEl);
			applyListGrid(listEl, g);
			occupied.push(g);
		} else {
			unplaced.push(listEl);
		}
	});

	// 2. Place any new/unplaced lists into the first non-overlapping slot
	const defaultSpan = Math.min(2, cols);
	unplaced.forEach(listEl => {
		const colSpan = Math.min(parseInt(listEl.dataset.gridColSpan) || defaultSpan, cols);
		const rowSpan = parseInt(listEl.dataset.gridRowSpan) || 1;
		let placedGrid = null;

		for (let r = 1; r <= 50 && !placedGrid; r++) {
			for (let c = 1; c <= cols - colSpan + 1; c++) {
				const candidate = { col: c, row: r, col_span: colSpan, row_span: rowSpan };
				if (!occupied.some(o => gridsOverlap(candidate, o))) {
					placedGrid = candidate;
					break;
				}
			}
		}

		if (!placedGrid) {
			placedGrid = { col: 1, row: 1, col_span: colSpan, row_span: rowSpan };
		}

		applyListGrid(listEl, placedGrid);
		occupied.push(placedGrid);
		updated.push(listEl);
	});

	if (updated.length > 0) {
		persistListsGrid(updated);
	}
	updateAddListGridRow(canvasEl);
};

function gridsOverlap(a, b) {
	return (
		a.col < b.col + b.col_span &&
		a.col + a.col_span > b.col &&
		a.row < b.row + b.row_span &&
		a.row + a.row_span > b.row
	);
}

/**
 * Resolves any 2D grid overlaps after a move, swap, or resize.
 * Anchored lists stay at their new coordinates; colliding lists are pushed down cleanly.
 * Returns all list elements whose grid coordinates changed.
 */
function resolveGridCollisions(canvasEl, anchorEls) {
	const allLists = Array.from(canvasEl.querySelectorAll('.list'));
	const anchorSet = new Set(anchorEls);
	const beforeMap = new Map();
	const gridMap = new Map();

	allLists.forEach(el => {
		const g = getListGrid(el);
		beforeMap.set(el, { ...g });
		gridMap.set(el, { ...g });
	});

	const placed = [];
	// Place anchors first (if multiple anchors overlap each other, push subsequent anchors down)
	anchorEls.forEach(el => {
		const g = gridMap.get(el);
		if (!g) return;
		while (placed.some(p => gridsOverlap(g, p))) {
			const blocker = placed.find(p => gridsOverlap(g, p));
			g.row = blocker.row + blocker.row_span;
		}
		placed.push(g);
	});

	// Sort remaining lists top-to-bottom, left-to-right so pushing cascades naturally
	const others = allLists
		.filter(el => !anchorSet.has(el))
		.sort((a, b) => {
			const ga = gridMap.get(a);
			const gb = gridMap.get(b);
			return (ga.row - gb.row) || (ga.col - gb.col);
		});

	others.forEach(el => {
		const g = gridMap.get(el);
		while (placed.some(p => gridsOverlap(g, p))) {
			const blocker = placed.find(p => gridsOverlap(g, p));
			g.row = blocker.row + blocker.row_span;
		}
		placed.push(g);
	});

	const changed = [];
	allLists.forEach(el => {
		const prev = beforeMap.get(el);
		const next = gridMap.get(el);
		if (
			anchorSet.has(el) ||
			prev.col !== next.col ||
			prev.row !== next.row ||
			prev.col_span !== next.col_span ||
			prev.row_span !== next.row_span
		) {
			applyListGrid(el, next);
			changed.push(el);
		}
	});
	return changed;
}

window.adjustListSpan = function(listDir, dCol, dRow) {
	const listEl = document.getElementById(`list-${listDir}`);
	const canvasEl = document.getElementById('canvas');
	if (!listEl || !canvasEl) return;
	const { cols } = getGridConfig(canvasEl);
	const grid = getListGrid(listEl);
	grid.col_span = Math.max(1, Math.min(cols - grid.col + 1, grid.col_span + dCol));
	grid.row_span = Math.max(1, Math.min(12, grid.row_span + dRow));
	applyListGrid(listEl, grid);
	const changed = resolveGridCollisions(canvasEl, [listEl]);
	persistListsGrid(changed);
};

window.init2DGridDragAndResize = function(canvasEl) {
	if (!canvasEl || canvasEl.dataset.gridBound === 'true') return;
	canvasEl.dataset.gridBound = 'true';

	let dragState = null;
	let resizeState = null;

	function getGridMetrics() {
		const { cols, rows } = getGridConfig(canvasEl);
		const style = getComputedStyle(canvasEl);
		const padLeft = parseFloat(style.paddingLeft) || 0;
		const padRight = parseFloat(style.paddingRight) || 0;
		const padTop = parseFloat(style.paddingTop) || 0;
		const gap = parseFloat(style.columnGap || style.gap) || 8;
		const innerW = Math.max(canvasEl.clientWidth - padLeft - padRight, 200);
		const colW = (innerW - gap * (cols - 1)) / cols;
		const rowGap = parseFloat(style.rowGap || style.gap) || 8;
		const innerH = Math.max(canvasEl.clientHeight - padTop * 2, 140 * rows);
		const rowH = Math.max(140, (innerH - rowGap * (rows - 1)) / rows);
		return { cols, rows, padLeft, padTop, gap, rowGap, colW, rowH };
	}

	function createFloatingGhost(listEl) {
		const rect = listEl.getBoundingClientRect();
		const ghost = listEl.cloneNode(true);
		ghost.id = '';
		ghost.classList.remove('grid-drag-source', 'grid-drop-target');
		ghost.classList.add('list-drag-floating');
		ghost.style.position = 'fixed';
		ghost.style.pointerEvents = 'none';
		ghost.style.zIndex = '99999';
		ghost.style.width = `${rect.width}px`;
		ghost.style.minWidth = `${rect.width}px`;
		ghost.style.maxWidth = `${rect.width}px`;
		ghost.style.height = `${rect.height}px`;
		ghost.style.left = `${rect.left}px`;
		ghost.style.top = `${rect.top}px`;
		ghost.style.margin = '0';
		document.body.appendChild(ghost);
		return ghost;
	}

	canvasEl.addEventListener('pointerdown', (e) => {
		if (!canvasEl.classList.contains('layout-grid')) return;

		const resizeHandle = e.target.closest('.list-resize-handle');
		if (resizeHandle) {
			const listEl = resizeHandle.closest('.list');
			if (!listEl) return;
			e.preventDefault();
			e.stopPropagation();
			const metrics = getGridMetrics();
			const startGrid = getListGrid(listEl);
			listEl.classList.add('is-resizing');
			resizeState = {
				listEl,
				startX: e.clientX,
				startY: e.clientY,
				startGrid,
				currentGrid: { ...startGrid },
				metrics
			};
			return;
		}

		const dragHandle = e.target.closest('.list-drag-handle');
		if (dragHandle) {
			const listEl = dragHandle.closest('.list');
			if (!listEl) return;
			e.preventDefault();
			const rect = listEl.getBoundingClientRect();
			const metrics = getGridMetrics();
			const grid = getListGrid(listEl);
			const preview = document.createElement('div');
			preview.className = 'grid-drop-preview';
			preview.style.gridColumn = `${grid.col} / span ${grid.col_span}`;
			preview.style.gridRow = `${grid.row} / span ${grid.row_span}`;
			canvasEl.appendChild(preview);

			const floatingEl = createFloatingGhost(listEl);
			listEl.classList.add('grid-drag-source');
			dragState = {
				listEl,
				floatingEl,
				offsetX: e.clientX - rect.left,
				offsetY: e.clientY - rect.top,
				preview,
				startGrid: grid,
				targetList: null,
				targetCol: grid.col,
				targetRow: grid.row,
				metrics
			};
		}
	});

	window.addEventListener('pointermove', (e) => {
		if (resizeState) {
			const { listEl, startX, startY, startGrid, metrics } = resizeState;
			const dx = e.clientX - startX;
			const dy = e.clientY - startY;
			const dCols = Math.round(dx / (metrics.colW + metrics.gap));
			const dRows = Math.round(dy / (metrics.rowH + metrics.rowGap));
			const newColSpan = Math.max(1, Math.min(metrics.cols - startGrid.col + 1, startGrid.col_span + dCols));
			const newRowSpan = Math.max(1, Math.min(12, startGrid.row_span + dRows));
			if (newColSpan !== resizeState.currentGrid.col_span || newRowSpan !== resizeState.currentGrid.row_span) {
				resizeState.currentGrid.col_span = newColSpan;
				resizeState.currentGrid.row_span = newRowSpan;
				applyListGrid(listEl, resizeState.currentGrid);
			}
			return;
		}

		if (dragState) {
			const { listEl, floatingEl, offsetX, offsetY, preview, startGrid, metrics } = dragState;
			if (floatingEl) {
				floatingEl.style.left = `${e.clientX - offsetX}px`;
				floatingEl.style.top = `${e.clientY - offsetY}px`;
			}

			canvasEl.querySelectorAll('.list.grid-drop-target').forEach(el => el.classList.remove('grid-drop-target'));
			dragState.targetList = null;

			const els = document.elementsFromPoint(e.clientX, e.clientY);
			const overList = els.find(el => el.classList && el.classList.contains('list') && el !== listEl);
			if (overList) {
				overList.classList.add('grid-drop-target');
				dragState.targetList = overList;
				const tGrid = getListGrid(overList);
				const previewCol = Math.max(1, Math.min(metrics.cols - startGrid.col_span + 1, tGrid.col));
				preview.style.display = 'block';
				preview.style.gridColumn = `${previewCol} / span ${startGrid.col_span}`;
				preview.style.gridRow = `${tGrid.row} / span ${startGrid.row_span}`;
			} else {
				preview.style.display = 'block';
				const rect = canvasEl.getBoundingClientRect();
				const relX = e.clientX - rect.left + canvasEl.scrollLeft - metrics.padLeft;
				const relY = e.clientY - rect.top + canvasEl.scrollTop - metrics.padTop;
				const rawCol = Math.floor(relX / (metrics.colW + metrics.gap)) + 1;
				const rawRow = Math.floor(relY / (metrics.rowH + metrics.rowGap)) + 1;
				const targetCol = Math.max(1, Math.min(metrics.cols - startGrid.col_span + 1, rawCol));
				const targetRow = Math.max(1, Math.min(12, rawRow));
				dragState.targetCol = targetCol;
				dragState.targetRow = targetRow;
				preview.style.gridColumn = `${targetCol} / span ${startGrid.col_span}`;
				preview.style.gridRow = `${targetRow} / span ${startGrid.row_span}`;
			}
		}
	});

	window.addEventListener('pointerup', () => {
		if (resizeState) {
			const { listEl, startGrid, currentGrid } = resizeState;
			listEl.classList.remove('is-resizing');
			resizeState = null;
			if (currentGrid.col_span !== startGrid.col_span || currentGrid.row_span !== startGrid.row_span) {
				const changed = resolveGridCollisions(canvasEl, [listEl]);
				persistListsGrid(changed);
			}
			return;
		}

		if (dragState) {
			const { listEl, floatingEl, preview, startGrid, targetList, targetCol, targetRow, metrics } = dragState;
			listEl.classList.remove('grid-drag-source');
			canvasEl.querySelectorAll('.list.grid-drop-target').forEach(el => el.classList.remove('grid-drop-target'));
			if (preview && preview.parentNode) preview.parentNode.removeChild(preview);
			if (floatingEl && floatingEl.parentNode) floatingEl.parentNode.removeChild(floatingEl);
			dragState = null;

			if (targetList) {
				const targetGrid = getListGrid(targetList);
				const newDraggedGrid = {
					...startGrid,
					col: Math.max(1, Math.min(metrics.cols - startGrid.col_span + 1, targetGrid.col)),
					row: targetGrid.row
				};
				const newTargetGrid = {
					...targetGrid,
					col: Math.max(1, Math.min(metrics.cols - targetGrid.col_span + 1, startGrid.col)),
					row: startGrid.row
				};
				applyListGrid(listEl, newDraggedGrid);
				applyListGrid(targetList, newTargetGrid);
				const changed = resolveGridCollisions(canvasEl, [listEl, targetList]);
				persistListsGrid(changed);
			} else if (targetCol !== startGrid.col || targetRow !== startGrid.row) {
				const movedGrid = { ...startGrid, col: targetCol, row: targetRow };
				applyListGrid(listEl, movedGrid);
				const changed = resolveGridCollisions(canvasEl, [listEl]);
				persistListsGrid(changed);
			}
		}
	});
};

// ------------------------------------------------
// ---- START List Maximize / Restore & Nav -------
// ------------------------------------------------

let maximizedListEl = null;
let maximizePlaceholder = null;
let maximizeBackdrop = null;

function getOrderedListsForNav() {
	const canvas = document.getElementById('canvas');
	if (!canvas) return [];
	const lists = Array.from(canvas.querySelectorAll('.list'));
	if (canvas.classList.contains('layout-grid')) {
		return lists.sort((a, b) => {
			const ga = getListGrid(a);
			const gb = getListGrid(b);
			return (ga.row - gb.row) || (ga.col - gb.col);
		});
	}
	return lists;
}

function setMaximizeButtonState(listEl, isMax) {
	const btn = listEl ? listEl.querySelector('.toggle-maximize-btn') : null;
	if (!btn) return;
	btn.textContent = isMax ? '⤡' : '⛶';
	btn.title = isMax ? 'Restore List (Esc)' : 'Maximize / Restore List (←/→ to switch, Esc to exit)';
}

function runFlipTransition(el, fromRect, toRect, duration = 240, onDone = null) {
	const dx = fromRect.left - toRect.left;
	const dy = fromRect.top - toRect.top;
	const sx = toRect.width > 0 ? fromRect.width / toRect.width : 1;
	const sy = toRect.height > 0 ? fromRect.height / toRect.height : 1;

	el.style.transition = 'none';
	el.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
	el.offsetWidth; // Force reflow

	el.style.transition = `transform ${duration}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
	el.style.transform = 'translate(0px, 0px) scale(1, 1)';

	setTimeout(() => {
		el.style.transition = '';
		el.style.transform = '';
		if (onDone) onDone();
	}, duration + 20);
}

function createMaximizePlaceholder(listEl, rect) {
	const ph = document.createElement('div');
	ph.className = 'list-maximize-placeholder';
	ph.style.visibility = 'hidden';
	ph.style.pointerEvents = 'none';
	ph.style.width = `${rect.width}px`;
	ph.style.minWidth = `${rect.width}px`;
	ph.style.height = `${rect.height}px`;
	ph.style.flex = '0 0 auto';
	if (listEl.closest('.canvas.layout-grid')) {
		const g = getListGrid(listEl);
		ph.style.width = '100%';
		ph.style.minWidth = '0';
		ph.style.height = '100%';
		ph.style.gridColumn = `${g.col} / span ${g.col_span}`;
		ph.style.gridRow = `${g.row} / span ${g.row_span}`;
	}
	return ph;
}

window.toggleMaximizeList = function(listDir) {
	const listEl = document.getElementById(`list-${listDir}`);
	if (!listEl) return;

	// Restore if clicking the currently maximized list
	if (maximizedListEl === listEl) {
		const fromRect = listEl.getBoundingClientRect();
		listEl.classList.remove('is-maximized');
		setMaximizeButtonState(listEl, false);
		if (maximizePlaceholder && maximizePlaceholder.parentNode) {
			maximizePlaceholder.parentNode.removeChild(maximizePlaceholder);
		}
		maximizePlaceholder = null;
		if (maximizeBackdrop) {
			maximizeBackdrop.classList.remove('visible');
			const bd = maximizeBackdrop;
			maximizeBackdrop = null;
			setTimeout(() => bd.remove(), 220);
		}
		maximizedListEl = null;

		const toRect = listEl.getBoundingClientRect();
		runFlipTransition(listEl, fromRect, toRect, 220, () => {
			if (typeof drawDependencies === 'function') {
				drawDependencies();
			}
			document.body.classList.remove('lines-hidden');
			document.querySelectorAll('.leader-line').forEach(line => {
				line.style.display = 'block';
			});
		});
		return;
	}

	// If another list was maximized, restore it immediately first
	if (maximizedListEl) {
		const prev = maximizedListEl;
		prev.classList.remove('is-maximized');
		setMaximizeButtonState(prev, false);
		if (maximizePlaceholder && maximizePlaceholder.parentNode) {
			maximizePlaceholder.parentNode.removeChild(maximizePlaceholder);
		}
		maximizePlaceholder = null;
		maximizedListEl = null;
	}

	// Hide dependency lines while maximized
	document.body.classList.add('lines-hidden');
	document.querySelectorAll('.leader-line').forEach(line => {
		line.style.display = 'none';
	});

	if (!maximizeBackdrop) {
		maximizeBackdrop = document.createElement('div');
		maximizeBackdrop.className = 'list-maximize-backdrop';
		maximizeBackdrop.onclick = () => {
			if (maximizedListEl) {
				window.toggleMaximizeList(maximizedListEl.id.replace('list-', ''));
			}
		};
		document.body.appendChild(maximizeBackdrop);
		requestAnimationFrame(() => {
			if (maximizeBackdrop) maximizeBackdrop.classList.add('visible');
		});
	}

	const firstRect = listEl.getBoundingClientRect();
	const headerEl = document.querySelector('.header');
	const topOffset = headerEl ? Math.round(headerEl.getBoundingClientRect().bottom + 8) : 60;
	listEl.style.setProperty('--max-top', `${topOffset}px`);

	maximizePlaceholder = createMaximizePlaceholder(listEl, firstRect);
	listEl.parentNode.insertBefore(maximizePlaceholder, listEl);

	listEl.classList.add('is-maximized');
	setMaximizeButtonState(listEl, true);
	maximizedListEl = listEl;

	const lastRect = listEl.getBoundingClientRect();
	runFlipTransition(listEl, firstRect, lastRect, 240);
};

function switchMaximizedList(delta) {
	if (!maximizedListEl) return;
	const lists = getOrderedListsForNav();
	if (lists.length <= 1) return;
	const curIdx = lists.indexOf(maximizedListEl);
	if (curIdx === -1) return;

	const nextIdx = (curIdx + delta + lists.length) % lists.length;
	const nextList = lists[nextIdx];
	if (!nextList || nextList === maximizedListEl) return;

	// Restore previous silently
	const prev = maximizedListEl;
	prev.classList.remove('is-maximized');
	setMaximizeButtonState(prev, false);
	if (maximizePlaceholder && maximizePlaceholder.parentNode) {
		maximizePlaceholder.parentNode.removeChild(maximizePlaceholder);
	}

	const nextRect = nextList.getBoundingClientRect();
	const headerEl = document.querySelector('.header');
	const topOffset = headerEl ? Math.round(headerEl.getBoundingClientRect().bottom + 8) : 60;
	nextList.style.setProperty('--max-top', `${topOffset}px`);

	maximizePlaceholder = createMaximizePlaceholder(nextList, nextRect);
	nextList.parentNode.insertBefore(maximizePlaceholder, nextList);

	nextList.classList.add('is-maximized');
	setMaximizeButtonState(nextList, true);
	maximizedListEl = nextList;

	// Smooth directional slide-in animation
	const slideX = delta > 0 ? 56 : -56;
	nextList.style.transition = 'none';
	nextList.style.opacity = '0.4';
	nextList.style.transform = `translateX(${slideX}px)`;
	nextList.offsetWidth;

	nextList.style.transition = 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 220ms ease';
	nextList.style.opacity = '1';
	nextList.style.transform = 'translateX(0px)';

	setTimeout(() => {
		nextList.style.transition = '';
		nextList.style.transform = '';
		nextList.style.opacity = '';
	}, 240);
}

document.addEventListener('keydown', (e) => {
	if (!maximizedListEl) return;
	if (document.querySelector('dialog[open]')) return;
	if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;

	if (e.key === 'Escape') {
		e.preventDefault();
		window.toggleMaximizeList(maximizedListEl.id.replace('list-', ''));
	} else if (e.key === 'ArrowRight') {
		e.preventDefault();
		switchMaximizedList(1);
	} else if (e.key === 'ArrowLeft') {
		e.preventDefault();
		switchMaximizedList(-1);
	}
});

// -----------------------------------------
// ---- END In-List Card Slot functions ----
// -----------------------------------------