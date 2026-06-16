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
		if (content) content.style.display = 'block';
	}

	// 2. DEPENDENCY LINES LOGIC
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
			
			// E. Show lines again
			document.body.classList.remove('lines-hidden');
			
			// F. Backup: Manually restore visibility
			document.querySelectorAll('.leader-line').forEach(line => {
				line.style.display = 'block';
			});
		}, 350); 
	}
	
	// 3. Update the server silently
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

// Initialize Sortable for Lists (Horizontal reordering)
const canvasEl = document.getElementById('canvas');
new Sortable(canvasEl, {
	group: 'board-lists',
	animation: 150,
	handle: '.list-drag-handle', // Drag from the handle only
	draggable: '.list',         // Work only on class = "list"
	filter: 'svg, .add-list-container', // Ignore the SVG and the + Add List button
	direction: 'horizontal',
	ghostClass: 'list-ghost',    // Visual style class while dragging the list
	onEnd: function (evt) {
		setTimeout(() => {
			if (typeof drawDependencies === "function") {
				drawDependencies();
			}
		}, 160);
		// 2. Ejecute this when dropping the list
		saveListsOrder();
	}
});

// Save list order
function saveListsOrder() {
	// 1. Get all list elements in their current visual order
	const lists = document.querySelectorAll('.list');
	const orderData = [];

	lists.forEach((listEl, index) => {
		// We use the 'id' we have (e.g., "list-folder_name") 
		// to extract the directory name
		const listDir = listEl.id.replace('list-', '');
		orderData.push({
			dir: listDir,
			order: index
		});
	});

	// 2. Send the new order to the backend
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

	// Si el nombre no ha cambiado o está vacío, restauramos el original y salimos
	if (newName === "" || newName === oldName) {
		el.innerText = oldName;
		return;
	}

	// Preparamos el objeto con los datos
	const payload = {
		board_dir: window.APP_CONFIG.boardDir,
		old_dir: oldDir,
		new_name: newName
	};

	// Hacemos la petición enviando JSON real
	fetch('/api/list/rename', {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json' // Esto evita el error 415
		},
		body: JSON.stringify(payload)
	})
	.then(response => {
		if (response.ok) {
			// Como el nombre de la carpeta cambia (y con ello su ID en la URL/DOM),
			// es necesario recargar la página para que todo siga funcionando.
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

// ---------------------------------------
// ---- END List management functions ----
// -----------------------------------------

// -------------------------------------------
// ---- START In-List Card Slot functions ----
// -------------------------------------------

// ---- Filter cards in the Lists ----
function filterCards() {
	const query = document.getElementById('cardSearch').value.toLowerCase();
	const cards = document.querySelectorAll('.card');

	cards.forEach(card => {
		// 1. Get the title (inside the strong tag)
		const title = card.querySelector('strong') ? card.querySelector('strong').innerText.toLowerCase() : "";
		
		// 2. Get the card body/content (descriptions and tags)
		// innerText retrieves all visible text inside the card
		const content = card.innerText.toLowerCase();

		// Check if the query exists in either the title or the overall content
		if (title.includes(query) || content.includes(query)) {
			card.style.display = ""; // Show the card
		} else {
			card.style.display = "none"; // Hide the card
		}
	});

	// 3. Re-draw dependency lines
	// We wrap this in a check to prevent errors if LeaderLine isn't active
	if (typeof drawDependencies === "function") {
		drawDependencies();
	}
}

// Monitor Click event for editing cards from lists
document.querySelectorAll('.card').forEach(card => {
	card.addEventListener('click', (e) => {
		if (!e.target.classList.contains('link-anchor')) {
			const listDir = card.closest('.card-slot').dataset.list;
			editCard(window.APP_CONFIG.boardDir, listDir, card.dataset.file);
		}
	});
});

// Initialize Sortable for card slots in the lists
document.querySelectorAll('.card-slot').forEach(el => {
	new Sortable(el, { 
		group: 'cards', 
		animation: 150, 
		handle: '.drag-handle', // Restricts dragging to the handle
		forceFallback: false,   // Set to true only if cursors behave inconsistently
		onEnd: (evt) => {
			// 1. Get the precise sequence of files in the list the card left
			const fromListEl = evt.from;
			const fromCards = Array.from(fromListEl.querySelectorAll('.card')).map(card => card.dataset.file);

			// 2. Get the precise sequence of files in the list the card entered
			const toListEl = evt.to;
			const toCards = Array.from(toListEl.querySelectorAll('.card')).map(card => card.dataset.file);

			// 3. Send the full state to the server
			fetch('/api/move', {
				method: 'POST', 
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify({ 
					board_dir: window.APP_CONFIG.boardDir, 
					file: evt.item.dataset.file, 
					old_list: fromListEl.dataset.list, 
					new_list: toListEl.dataset.list,
					old_list_sequence: fromCards, // Sequential array of filenames
					new_list_sequence: toCards    // Sequential array of filenames
				})
			})
			.then(res => res.json())
			.then(data => {
				if (data.status !== 'ok') {
					console.error("Move failed on server:", data.message);
				}
			})
			.catch(err => console.error("Network error during card move:", err));

			// Re-colorize pills immediately
			colorizeCardPills();

			// Re-draw lines after animation
			setTimeout(drawDependencies, 160);
			updateListCardCounters()
		}
	});
});

// Used to update card counter when a card is moved across lists
function updateListCardCounters() {
    document.querySelectorAll('.list').forEach(listEl => {
        // Count how many cards exist inside this specific list's slot container
        const cardCount = listEl.querySelectorAll('.card-slot .card').length;
        
        // Update the expanded view counter
        const expandedCounter = listEl.querySelector('.expanded-header-content .card-count');
        if (expandedCounter) {
            expandedCounter.innerText = cardCount;
        }
        
        // Update the collapsed view text indicator
        const collapsedTitle = listEl.querySelector('.collapsed-header-content .vertical-list-title');
        if (collapsedTitle) {
            // Extracts the original title name text and strips previous counter numbers
            const baseTitle = collapsedTitle.innerText.replace(/\s\(\d+\)$/, '');
            collapsedTitle.innerText = `${baseTitle} (${cardCount})`;
        }
    });
}

// Calculate percentage for showing completion in the card slot
function getPercentageClass(val) {
	if (val <= 25) return 'p-low';
	if (val <= 50) return 'p-med';
	if (val <= 75) return 'p-high';
	return 'p-done';
}

// -----------------------------------------
// ---- END In-List Card Slot functions ----
// -----------------------------------------