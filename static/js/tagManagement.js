// -------------------------------
// ---- START Tag Management  ----
// -------------------------------

// Code embeded into HTML file uses "{{ board_dir }}"
// Code in external library uses window.APP_CONFIG.boardDir
// `/api/upload-file/{{ board_dir }}`  ==>> `/api/upload-file/${window.APP_CONFIG.boardDir}`

// -------------------------------------------
// ---- START Tag Manager Modal functions ----
// -------------------------------------------

let globalTags = { categories: [] };
let currentCardLabels = []; // Array of Tag IDs

function getTagBoardDir() {
	return (window.APP_CONFIG && window.APP_CONFIG.boardDir) ? String(window.APP_CONFIG.boardDir) : '';
}

function isBoardTagMode() {
	return Boolean(getTagBoardDir());
}

async function loadGlobalTags() {
	try {
		const bDir = getTagBoardDir();
		const url = bDir ? `/api/tags/get?board_dir=${encodeURIComponent(bDir)}` : '/api/tags/get';
		const res = await fetch(url);
		const data = await res.json();
		if (data && data.categories) {
			globalTags = data;
		} else {
			globalTags = { categories: [] };
		}
	} catch (e) {
		console.warn("Failed to load global tags:", e);
		globalTags = globalTags || { categories: [] };
	}
}

// Opens the modal and triggers the render
async function openTagManager() {
	await loadGlobalTags(); // Ensure tags are fresh from the server
	renderTagManager();
	document.getElementById('tagMgmtDlg').showModal();
}

// Updated: Logic to add a new category from the inline text box
function addCategory() {
	const input = document.getElementById('new-category-name');
	const name = input.value.trim();
	
	if (!name) {
		showInlineToast("Please enter a category name.", "warning");
		return;
	}

	globalTags.categories.push({
		id: 'cat-' + Date.now(),
		name: name,
		custom: true,
		tags: []
	});

	input.value = ''; // Clear the input field
	saveGlobalTags();
	renderTagManager(); // Refresh the manager UI
}

function duplicateCategory(catIdx) {
	const src = globalTags.categories[catIdx];
	if (!src) return;
	const now = Date.now();
	const clonedTags = (src.tags || []).map((t, i) => ({
		id: `tag-${now}-${i}`,
		name: t.name,
		color: t.color,
		custom: true
	}));
	globalTags.categories.splice(catIdx + 1, 0, {
		id: `cat-${now}`,
		name: `${src.name} (Copy)`,
		custom: true,
		tags: clonedTags
	});
	saveGlobalTags();
}

function toggleHideCategory(catIdx) {
	if (!isBoardTagMode()) return;
	const cat = globalTags.categories[catIdx];
	if (!cat) return;
	cat.hidden = !cat.hidden;
	saveGlobalTags();
}

function toggleHideTag(catIdx, tagIdx) {
	if (!isBoardTagMode()) return;
	const tag = globalTags.categories[catIdx]?.tags?.[tagIdx];
	if (!tag) return;
	tag.hidden = !tag.hidden;
	saveGlobalTags();
}

// Function to delete a tag
function removeTag(catId, tagId) {
	const cat = globalTags.categories.find(c => c.id === catId);
	if (cat) {
		cat.tags = cat.tags.filter(t => t.id !== tagId);
		saveGlobalTags();
	}
}

// Saves the current globalTags state to the server
async function saveGlobalTags() {
	const bDir = getTagBoardDir();
	const payload = bDir ? { ...globalTags, board_dir: bDir } : globalTags;
	await fetch('/api/tags/save', {
		method: 'POST',
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify(payload)
	});
	renderTagManager();
	if (bDir) colorizeCardPills();
}

// Add this to your state variables at the top of your script
let deletePendingIdx = null;

// This function just sets the state to show the confirmation buttons
function confirmDeleteCategory(catIdx) {
	deletePendingIdx = catIdx;
	renderTagManager();
}

// This function cancels the deletion state
function cancelDelete() {
	deletePendingIdx = null;
	renderTagManager();
}

// This is the actual execution function
async function executeDeleteCategory(catIdx) {
	globalTags.categories.splice(catIdx, 1);
	deletePendingIdx = null;
	await saveGlobalTags(); // Saves and re-renders
}

// Render the tag manager modal
function renderTagManager() {
	const list = document.getElementById('tag-categories-list');
	if (!list) return;
	
	// Clear existing content
	list.innerHTML = '';

	// --- 1. Initialize Sortable on the Category List ---
	if (typeof Sortable !== 'undefined') {
		new Sortable(list, {
			animation: 150,
			handle: '.category-drag-handle', 
			ghostClass: 'sortable-ghost',
			onEnd: function() {
				console.log("Reordered!");
			}
		});
	}

	globalTags.categories.forEach((cat, catIdx) => {
		const catDiv = document.createElement('div');
		catDiv.className = 'tag-category-card'; 
		
		// CRITICAL FIX: Use cat.id for the dataset, NOT the name.
		// This ensures reordering works even if you rename the category.
		catDiv.dataset.categoryId = cat.id; 
		
		catDiv.style.cssText = "border: 1px solid var(--border); padding: 10px; margin-bottom: 15px; border-radius: 4px; background: #fff;";

		// State Check: Is this category being edited or pending deletion?
		const isEditingCat = (editingTarget.type === 'category' && editingTarget.catIdx === catIdx);
		const isDeletingCat = (deletePendingIdx === catIdx);
		
		const boardMode = isBoardTagMode();
		const isCustomCat = cat.custom === true;
		const isHiddenCat = Boolean(cat.hidden);
		if (boardMode && isHiddenCat) {
			catDiv.style.opacity = '0.6';
		}

		let catHeaderHtml = '';

		if (isDeletingCat && isCustomCat) {
			// --- DELETE CONFIRMATION STATE ---
			catHeaderHtml = `
				<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; background:#fff1f1; padding:8px; border-radius:4px; border:1px solid #ffc1c1;">
					<span style="color:#d93025; font-size:0.9em; font-weight:bold;">Delete "${cat.name}"?</span>
					<div style="display:flex; gap:5px;">
						<button onclick="executeDeleteCategory(${catIdx})" style="background:#d93025; color:white; border:none; border-radius:3px; padding:4px 10px; cursor:pointer; font-size:0.8em;">Confirm</button>
						<button onclick="cancelDelete()" style="background:#ccc; border:none; border-radius:3px; padding:4px 10px; cursor:pointer; font-size:0.8em;">Cancel</button>
					</div>
				</div>`;
		} else if (isEditingCat && isCustomCat) {
			// --- EDITING STATE ---
			catHeaderHtml = `
				<div style="display:flex; gap:5px; margin-bottom:10px; align-items:center;">
					<span class="category-drag-handle" style="cursor: grab; color: #ccc; font-size: 1.2em; padding: 0 5px;">⠿</span>
					<input type="text" id="edit-cat-input-${catIdx}" value="${cat.name}" style="flex-grow:1; padding:6px; border:1px solid #007bff; border-radius:3px;">
					<button onclick="saveInlineEdit(${catIdx})" style="background:#28a745; color:white; border:none; border-radius:3px; padding:4px 10px; cursor:pointer;">Save</button>
					<button onclick="cancelEdit()" style="background:#ccc; border:none; border-radius:3px; padding:4px 10px; cursor:pointer;">&times;</button>
				</div>`;
		} else {
			// --- NORMAL STATE (INCLUDING DRAG HANDLE) ---
			const editIconHtml = isCustomCat
				? `<span onclick="toggleEditCategory(${catIdx})" style="cursor:pointer; font-size:12px; opacity:0.5;" title="Edit category name">✏️</span>`
				: '';
			const deleteBtnHtml = isCustomCat
				? `<button onclick="confirmDeleteCategory(${catIdx})" style="background:none; border:none; color:#dc3545; cursor:pointer; font-size: 0.8em;">&times; Delete</button>`
				: '';
			const hideBtnHtml = boardMode
				? `<button onclick="toggleHideCategory(${catIdx})" style="background:${isHiddenCat ? '#fef3c7' : '#f1f5f9'}; border:1px solid #cbd5e1; color:${isHiddenCat ? '#92400e' : '#334155'}; border-radius:4px; padding:2px 7px; cursor:pointer; font-size: 0.75em; font-weight:600;" title="${isHiddenCat ? 'Show category on this board' : 'Hide category on this board'}">${isHiddenCat ? '🚫 Hidden' : '👁️ Hide'}</button>`
				: '';
			catHeaderHtml = `
				<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom: 1px solid #eee; padding-bottom: 5px; gap:8px;">
					<div style="display:flex; align-items:center; gap:8px; min-width:0;">
						<span class="category-drag-handle" style="cursor: grab; color: #ccc; font-size: 1.2em; padding: 0 5px;">⠿</span>
						<strong style="color: var(--text); ${isCustomCat ? 'cursor:pointer;' : ''} font-size: 0.9em; ${isHiddenCat ? 'text-decoration:line-through;' : ''}" ${isCustomCat ? `onclick="toggleEditCategory(${catIdx})"` : ''}>${cat.name}</strong>
						${editIconHtml}
					</div>
					<div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
						<button onclick="duplicateCategory(${catIdx})" style="background:#f8fafc; border:1px solid #cbd5e1; color:#334155; border-radius:4px; padding:2px 7px; cursor:pointer; font-size:0.75em; font-weight:600;" title="Duplicate category as custom">📋 Duplicate</button>
						${hideBtnHtml}
						${deleteBtnHtml}
					</div>
				</div>`;
		}

		// Combine header with the container for tags
		catDiv.innerHTML = catHeaderHtml + `<div id="cat-tags-${catIdx}" style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:12px; min-height:5px;"></div>`;

		// --- TAG PILLS ---
		const tagsDiv = catDiv.querySelector(`#cat-tags-${catIdx}`);
		cat.tags.forEach((tag, tagIdx) => {
			const isCustomTag = tag.custom === true;
			const isHiddenTag = Boolean(tag.hidden);
			const isEditingTag = isCustomTag && (editingTarget.type === 'tag' && editingTarget.catIdx === catIdx && editingTarget.tagIdx === tagIdx);
			const tagPill = document.createElement('div');
			
			if (isEditingTag) {
				tagPill.style.cssText = "display:flex; align-items:center; gap:4px; background:#f8f9fa; padding:4px; border-radius:18px; border:1px solid #007bff;";
				tagPill.innerHTML = `
					<input type="text" id="edit-tag-name-${catIdx}-${tagIdx}" value="${tag.name}" style="width:70px; font-size:0.8em; padding:2px; border:1px solid #ddd; border-radius:3px;">
					<input type="color" id="edit-tag-color-${catIdx}-${tagIdx}" value="${tag.color}" style="width:20px; height:20px; border:none; padding:0; background:none; cursor:pointer;">
					<button onclick="saveInlineEdit(${catIdx}, ${tagIdx})" style="background:#28a745; color:white; border:none; border-radius:3px; font-size:0.7em; padding:2px 6px; cursor:pointer;">OK</button>
					<button onclick="cancelEdit()" style="background:none; border:none; cursor:pointer; font-size:0.8em; color:#999;">&times;</button>
				`;
			} else {
				tagPill.style.cssText = `background:${tag.color}; color:white; padding:3px 10px; border-radius:12px; font-size:0.8em; display:flex; align-items:center; gap:6px; text-shadow: 0 1px 1px rgba(0,0,0,0.2); ${isHiddenTag ? 'opacity:0.45;' : ''}`;
				const labelHtml = isCustomTag
					? `<span onclick="toggleEditTag(${catIdx}, ${tagIdx})" style="cursor:pointer; ${isHiddenTag ? 'text-decoration:line-through;' : ''}" title="Click to edit name/color">${tag.name}</span>`
					: `<span style="${isHiddenTag ? 'text-decoration:line-through;' : ''}">${tag.name}</span>`;
				const hideTagHtml = boardMode
					? `<span onclick="toggleHideTag(${catIdx}, ${tagIdx})" style="cursor:pointer; font-size:0.85em; opacity:0.9; padding-left:4px; border-left:1px solid rgba(255,255,255,0.3);" title="${isHiddenTag ? 'Show tag' : 'Hide tag on this board'}">${isHiddenTag ? '🚫' : '👁️'}</span>`
					: '';
				const delTagHtml = isCustomTag
					? `<span onclick="deleteTag(${catIdx}, ${tagIdx})" style="cursor:pointer; font-weight:bold; opacity:0.8; padding-left:4px; border-left:1px solid rgba(255,255,255,0.3);" title="Remove tag">&times;</span>`
					: '';
				tagPill.innerHTML = `${labelHtml}${hideTagHtml}${delTagHtml}`;
			}
			tagsDiv.appendChild(tagPill);
		});

		// --- ADD NEW TAG SECTION ---
		const addTagHtml = `
			<div style="display:flex; gap:5px; align-items:center; border-top: 1px solid #eee; padding-top:10px;">
				<input type="text" id="new-tag-name-${catIdx}" placeholder="Tag name..." style="padding:4px; border:1px solid var(--border); border-radius:3px; flex-grow:1; font-size:0.9em;">
				<input type="color" id="new-tag-color-${catIdx}" value="#007bff" style="width:30px; height:26px; border:none; padding:0; background:none; cursor:pointer;">
				<button onclick="addTag('${cat.id}')" style="padding:4px 8px; font-size:0.85em; cursor:pointer; background:var(--list); border:1px solid var(--border); border-radius:3px;">+ Tag</button>
			</div>`;
		
		catDiv.insertAdjacentHTML('beforeend', addTagHtml);
		list.appendChild(catDiv);
	});
}

function saveTagOrderAndClose() {
	const list = document.getElementById('tag-categories-list');
	const items = list.querySelectorAll('.tag-category-card');
	
	const newOrder = Array.from(items).map(item => {
		const catId = item.dataset.categoryId;
		return globalTags.categories.find(t => t.id === catId);
	}).filter(Boolean);

	globalTags.categories = newOrder;

	const bDir = getTagBoardDir();
	const payload = bDir ? { ...globalTags, board_dir: bDir } : globalTags;
	fetch('/api/tags/save_order', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(payload)
	})
	.then(res => res.json())
	.then(data => {
		if (data.status === 'ok') {
			document.getElementById('tagMgmtDlg').close();
			if (bDir) location.reload();
		}
	});
}

// Function to delete a specific tag
function deleteTag(catIdx, tagIdx) {
	globalTags.categories[catIdx].tags.splice(tagIdx, 1);
	saveGlobalTags();
}

// Logic to add a tag using the inline name and color picker
function addTag(catId) {
	// 1. Find the category object by ID
	const category = globalTags.categories.find(c => c.id === catId);
	if (!category) {
		console.error("Category not found:", catId);
		return;
	}

	// 2. Find the index so we can locate the specific HTML inputs
	const catIdx = globalTags.categories.indexOf(category);

	// 3. Select the inputs using the index-based IDs
	const nameInput = document.getElementById(`new-tag-name-${catIdx}`);
	const colorInput = document.getElementById(`new-tag-color-${catIdx}`);
	
	// 4. Error check: ensure the elements were actually found
	if (!nameInput || !colorInput) {
		console.error(`Could not find inputs for index ${catIdx}. Check renderTagManager IDs.`);
		return;
	}

	const name = nameInput.value.trim();
	const color = colorInput.value;

	if (!name) {
		showInlineToast("Please enter a tag name.", "warning");
		return;
	}

	// 5. Add the tag
	category.tags.push({
		id: 'tag-' + Date.now(),
		name: name,
		color: color,
		custom: true
	});

	// 6. Reset and Save
	nameInput.value = '';
	saveGlobalTags();
}

let editingTarget = { type: null, catIdx: null, tagIdx: null };

function toggleEditCategory(catIdx) {
	editingTarget = { type: 'category', catIdx: catIdx, tagIdx: null };
	renderTagManager();
}

function toggleEditTag(catIdx, tagIdx) {
	editingTarget = { type: 'tag', catIdx: catIdx, tagIdx: tagIdx };
	renderTagManager();
}

function cancelEdit() {
	editingTarget = { type: null, catIdx: null, tagIdx: null };
	renderTagManager();
}

async function saveInlineEdit(catIdx, tagIdx = null) {
	if (tagIdx === null) {
		// Save Category Name
		const input = document.getElementById(`edit-cat-input-${catIdx}`);
		if (input && input.value.trim()) {
			globalTags.categories[catIdx].name = input.value.trim();
		}
	} else {
		// Save Tag Name and Color
		const nameInput = document.getElementById(`edit-tag-name-${catIdx}-${tagIdx}`);
		const colorInput = document.getElementById(`edit-tag-color-${catIdx}-${tagIdx}`);
		if (nameInput && nameInput.value.trim()) {
			globalTags.categories[catIdx].tags[tagIdx].name = nameInput.value.trim();
			globalTags.categories[catIdx].tags[tagIdx].color = colorInput.value;
		}
	}
	
	editingTarget = { type: null, catIdx: null, tagIdx: null };
	await saveGlobalTags();
	colorizeCardPills(); // Refresh board colors
}

// -----------------------------------------
// ---- END Tag Manager Modal functions ----
// -----------------------------------------

// ---------------------------------------------------
// ---- START Manage Tags in Card Modal functions ----
// ---------------------------------------------------

// Tags Logic for the Edit Card Window
function toggleLabelPicker(e) {
	if (e) e.stopPropagation();
	const menu = document.getElementById('label-picker-menu');
	if (!menu) return;

	const isCurrentlyOpen = menu.style.display === 'block';
	if (isCurrentlyOpen) {
		menu.style.display = 'none';
		return;
	}

	menu.style.display = 'block';
	renderLabelPicker();
	adjustLabelPickerPosition();
}

function adjustLabelPickerPosition() {
	const menu = document.getElementById('label-picker-menu');
	const section = document.getElementById('labels-section');
	const tree = document.getElementById('label-selection-tree');
	if (!menu || !section) return;

	// Reset default styling
	menu.style.top = 'auto';
	menu.style.bottom = 'calc(100% + 8px)';
	menu.style.left = 'auto';
	menu.style.right = '0px';
	if (tree) tree.style.maxHeight = '220px';

	requestAnimationFrame(() => {
		const menuRect = menu.getBoundingClientRect();
		const sectionRect = section.getBoundingClientRect();
		const viewportWidth = window.innerWidth;
		const viewportHeight = window.innerHeight;

		const formDlg = document.getElementById('formDlg');
		const dlgRect = formDlg ? formDlg.getBoundingClientRect() : { top: 0, bottom: viewportHeight, left: 0, right: viewportWidth };

		// 1. Horizontal bounds check (protect against overflowing mobile screens or dialog edge)
		if (menuRect.right > viewportWidth - 8) {
			const diff = menuRect.right - (viewportWidth - 8);
			menu.style.right = `${diff}px`;
		}
		
		const currentRect = menu.getBoundingClientRect();
		const minLeft = Math.max(8, dlgRect.left + 8);
		if (currentRect.left < minLeft) {
			const shift = minLeft - sectionRect.left;
			menu.style.left = `${shift}px`;
			menu.style.right = 'auto';
		}

		// 2. Vertical bounds check
		// Space available above section inside formDlg (keeping below the drag handle)
		const spaceAbove = sectionRect.top - Math.max(dlgRect.top + 45, 8);
		const spaceBelow = Math.min(dlgRect.bottom, viewportHeight) - sectionRect.bottom - 8;

		if (spaceAbove < 160 && spaceBelow > spaceAbove) {
			// Flip downward if space above is too cramped
			menu.style.bottom = 'auto';
			menu.style.top = 'calc(100% + 8px)';
			if (tree) {
				const availableTreeHeight = Math.max(90, spaceBelow - 60);
				tree.style.maxHeight = `${availableTreeHeight}px`;
			}
		} else {
			// Keep upward opening
			menu.style.top = 'auto';
			menu.style.bottom = 'calc(100% + 8px)';
			if (tree && spaceAbove < 280) {
				const availableTreeHeight = Math.max(90, spaceAbove - 60);
				tree.style.maxHeight = `${availableTreeHeight}px`;
			}
		}
	});
}

function renderLabelPicker() {
	const tree = document.getElementById('label-selection-tree');
	tree.innerHTML = globalTags.categories
		.filter(cat => !cat.hidden)
		.map(cat => {
			const visibleTags = (cat.tags || []).filter(t => !t.hidden);
			if (visibleTags.length === 0) return '';
			return `<div style="margin-bottom: 10px;">
				<div style="font-size:0.75em; color:#666; margin-bottom:3px;">${cat.name}</div>
				<div style="display:flex; flex-direction:column; gap:2px;">
					${visibleTags.map(t => {
						const isSelected = currentCardLabels.includes(t.id);
						return `<div onclick="selectTag('${cat.id}', '${t.id}')" style="cursor:pointer; padding:4px; border-radius:3px; background:${isSelected ? '#e1f5fe' : 'transparent'}; font-size:0.85em;">
							<span style="display:inline-block; width:10px; height:10px; background:${t.color}; border-radius:50%; margin-right:5px;"></span>
							${t.name} ${isSelected ? '✓' : ''}
						</div>`;
					}).join('')}
					<div onclick="selectTag('${cat.id}', null)" style="cursor:pointer; padding:4px; color:#c00; font-size:0.75em;">Clear ${cat.name}</div>
				</div>
			</div>`;
		}).join('');
}

function selectTag(catId, tagId) {
	const cat = globalTags.categories.find(c => c.id === catId);
	const tagIdsInCat = cat.tags.map(t => t.id);
	
	// Remove any existing tags from this category
	currentCardLabels = currentCardLabels.filter(id => !tagIdsInCat.includes(id));
	
	// Add the new tag if one was selected
	if (tagId) currentCardLabels.push(tagId);
	
	document.getElementById('card_labels_input').value = JSON.stringify(currentCardLabels);
	updateActiveLabelsDisplay();
	renderLabelPicker();
}

function updateActiveLabelsDisplay() {
	const container = document.getElementById('active-labels-container');
	if (!globalTags || !globalTags.categories) {
		if (container) container.innerHTML = '<span style="color:#999; font-size:0.8em;">No labels</span>';
		return;
	}
	// Find tag objects from globalTags based on currentCardLabels IDs
	let html = '';
	currentCardLabels.forEach(id => {
		globalTags.categories.forEach(cat => {
			const tag = cat.tags.find(t => t.id === id);
			if (tag) {
				const isHidden = Boolean(cat.hidden || tag.hidden);
				if (isHidden) {
					html += `<span style="background:${tag.color}; opacity:0.65; color:white; padding:2px 8px; border-radius:4px; font-size:0.75em; display:inline-flex; align-items:center; gap:4px;" title="Hidden on this board — click × to remove">${tag.name} <span onclick="selectTag('${cat.id}', null)" style="cursor:pointer; font-weight:bold;">&times;</span></span>`;
				} else {
					html += `<span style="background:${tag.color}; color:white; padding:2px 8px; border-radius:4px; font-size:0.75em;">${tag.name}</span>`;
				}
			}
		});
	});
	container.innerHTML = html || '<span style="color:#999; font-size:0.8em;">No labels</span>';
}

function colorizeCardPills(scopeEl) {
	if (!globalTags || !globalTags.categories) return;
	const pills = (scopeEl || document).querySelectorAll('.js-tag-pill');
	pills.forEach(pill => {
		const tagId = pill.getAttribute('data-tag-id');
		
		// Loop through global tags to find the match
		let found = false;
		globalTags.categories.forEach(cat => {
			if (cat.hidden) return;
			const tag = cat.tags.find(t => t.id === tagId);
			if (tag && !tag.hidden) {
				pill.style.background = tag.color;
				pill.innerText = tag.name; // Injects the text (e.g., "High", "Bug")
				pill.title = tag.name;     // Hover tooltip
				pill.style.display = '';   // Restore visibility if hidden by a previous check
				found = true;
			}
		});

		// Fallback if tag was deleted or hidden on this board
		if (!found) {
			pill.style.display = 'none'; 
		}
	});
}

// -------------------------------------------------
// ---- END Manage Tags in Card Modal functions ----
// -------------------------------------------------
