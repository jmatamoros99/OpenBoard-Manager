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
function promptRename(listDir, oldName) {
	const newName = prompt("Rename list:", oldName);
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
	menu.style.display = isVisible ? 'none' : 'block';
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
function createNewList() {
	const listName = prompt("Nombre de la nueva lista:");
	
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
			alert("Error al crear la lista: " + data.error);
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
			alert("Error: " + data.message);
		}
	})
	.catch(err => console.error("Error:", err));
}

// Reusable function to initialize or re-initialize all board drag-and-drop and event listeners
window.initBoardInteractivity = function() {
	// Initialize Sortable for Lists (Horizontal reordering)
	const canvasEl = document.getElementById('canvas');
	if (canvasEl) {
		// Destroy existing Sortable if it already exists to avoid leaks/multi-binding
		if (typeof Sortable !== 'undefined' && Sortable.get(canvasEl)) {
			Sortable.get(canvasEl).destroy();
		}
		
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

		const firstList = lists[0];
		const lastList = lists[lists.length - 1];

		const startX = firstList.offsetLeft;
		const endX = lastList.offsetLeft + lastList.offsetWidth;
		const totalWidth = Math.max(endX - startX, 1);

		let maxHeight = 0;
		lists.forEach(l => {
			const h = l.offsetHeight;
			if (h > maxHeight) maxHeight = h;
		});
		const totalHeight = Math.max(maxHeight, canvas.clientHeight || 500);
		const startY = firstList.offsetTop;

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
			alert("Error al renombrar la lista");
			el.innerText = oldName;
		}
	})
	.catch(err => {
		console.error("Error:", err);
		el.innerText = oldName;
	});
}

// Submit Delete / Archive actions to the backend
function bulkListAction(action, listDir) {
	const messages = {
		'archive_cards': 'Archive all cards in this list?',
		'archive_list': 'Archive this list and all its cards?',
		'delete_cards': 'Permanently DELETE all cards in this list? This cannot be undone.',
		'delete_list': 'Permanently DELETE this entire list and its cards? This cannot be undone.'
	};

	if (!confirm(messages[action])) return;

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
			alert('Error: ' + data.message);
		}
	});
}

// Used to update card counter when a card is moved across lists or filtered
function updateListCardCounters() {
    document.querySelectorAll('.list').forEach(listEl => {
        const totalCards = listEl.querySelectorAll('.card-slot .card');
        const visibleCount = Array.from(totalCards).filter(c => c.style.display !== 'none' || c.classList.contains('is-stacked-child')).length;
        
        const expandedCounter = listEl.querySelector('.expanded-header-content .card-count');
        if (expandedCounter) {
            expandedCounter.innerText = visibleCount;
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
	const cards = document.querySelectorAll('.card');

	cards.forEach(card => {
		const title = card.querySelector('strong') ? card.querySelector('strong').innerText.toLowerCase() : "";
		const content = card.innerText.toLowerCase();

		if (!query || title.includes(query) || content.includes(query)) {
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
// ---- END In-List Card Slot functions ----
// -----------------------------------------