// ----------------------------------------------------
// ---- START Project Milestones JavaScript Engine ----
// ----------------------------------------------------

// Code embeded into HTML file uses "{{ board_dir }}"
// Code in external library uses window.APP_CONFIG.boardDir

let localMilestonesArray = [];

/**
 * Triggered by header control interaction: preps inputs, pulls backend states, and opens modal view
 */
async function openMilestoneManager(milestoneIdToLoad = null) {
	// Clear any leftover inline validation warning traces from prior modal sessions
	const warningBanner = document.getElementById('milestone-warning-banner');
	if (warningBanner) warningBanner.style.display = 'none';

	// 1. Reuses your modular picker logic explicitly targeting our modal picker ID element
	await populateCardWorkstreamPicker('milestone-workstream');
	
	// 2. Enforce explicit choice index setup to ID=0 ("None") matching your requirement
	const picker = document.getElementById('milestone-workstream');
	if (picker) {
		picker.value = "0";
	}
	
	// 3. Request saved data profiles from backend storage endpoints
	await fetchBoardMilestones();
	
	// 4. Wipe operational input forms cleanly and present view
	clearMilestoneForm();
	if (milestoneIdToLoad) {
		loadMilestoneIntoForm(milestoneIdToLoad);
	}
	document.getElementById('milestoneMgmtDlg').showModal();
}

/**
 * Asserts validations and processes creation or updating transactions
 */
function saveMilestoneItem() {
	const nameInput = document.getElementById('milestone-name').value.trim();
	const dateInput = document.getElementById('milestone-date').value;
	const workstreamSelect = document.getElementById('milestone-workstream').value;
	const descInput = document.getElementById('milestone-desc').value.trim();
	const editId = document.getElementById('milestone-edit-id').value;
	const warningBanner = document.getElementById('milestone-warning-banner');

	// --- INLINE WARNING VALIDATION CHECK ---
	if (!nameInput || !dateInput || !descInput) {
		let missingFields = [];
		if (!nameInput) missingFields.push("Milestone Name");
		if (!dateInput) missingFields.push("Target Date");
		if (!descInput) missingFields.push("Description");

		if (warningBanner) {
			warningBanner.innerHTML = `⚠️ <strong>Validation Error:</strong> Missing mandatory inputs: ${missingFields.join(', ')}. Please fill them out to complete saving.`;
			warningBanner.style.display = 'block';
		}
		return;
	}

	// Success path block: Dismiss active inline notification displays
	if (warningBanner) warningBanner.style.display = 'none';

	if (editId) {
		// Mode: Update Existing data profile element
		const matchIndex = localMilestonesArray.findIndex(item => item.unique_ID === editId);
		if (matchIndex !== -1) {
			localMilestonesArray[matchIndex].milestone_name = nameInput;
			localMilestonesArray[matchIndex].target_date = dateInput;
			localMilestonesArray[matchIndex].workstream_ID = workstreamSelect;
			localMilestonesArray[matchIndex].description = descInput;
		}
	} else {
		// Mode: Append New runtime entry item
		const randomId = 'ms-' + Math.random().toString(36).substr(2, 9);
		const newRecordObject = {
			unique_ID: randomId,
			milestone_name: nameInput,
			target_date: dateInput,
			workstream_ID: workstreamSelect,
			description: descInput
		};
		localMilestonesArray.push(newRecordObject);
	}

	commitMilestonesToBackend();
	clearMilestoneForm();
}

/**
 * Wipes form configurations back to baseline values
 */
function clearMilestoneForm() {
	document.getElementById('milestone-name').value = '';
	document.getElementById('milestone-date').value = '';
	document.getElementById('milestone-desc').value = '';
	document.getElementById('milestone-edit-id').value = '';
	
	const picker = document.getElementById('milestone-workstream');
	if (picker) {
		picker.value = "0";
	}

	document.getElementById('milestone-form-title').textContent = "Create New Milestone";
	document.getElementById('milestone-save-btn').textContent = "Save Milestone";

	const warningBanner = document.getElementById('milestone-warning-banner');
	if (warningBanner) {
		warningBanner.style.display = 'none';
	}
}

/**
 * Loads board configuration dataset arrays from active backend endpoints
 */
async function fetchBoardMilestones() {
	const boardDir = window.APP_CONFIG.boardDir;
	try {
		const response = await fetch(`/api/milestones/load/${boardDir}`);
		if (response.ok) {
			const data = await response.json();
			localMilestonesArray = data.milestones || [];
		} else {
			localMilestonesArray = [];
		}
		renderMilestonesListView();
	} catch (err) {
		console.error("Error communicating with milestones configuration loading endpoints:", err);
	}
}

/**
 * Commits current milestones changes back down to the board's JSON file path on disk
 */
async function commitMilestonesToBackend() {
	const boardDir = window.APP_CONFIG.boardDir;
	try {
		// FIXED: Capitalized to built-in window JSON utility block object
		const response = await fetch(`/api/milestones/save/${boardDir}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ milestones: localMilestonesArray })
		});
		if (!response.ok) throw new Error("File write rejected by backend endpoints.");
		renderMilestonesListView();
		if (typeof cachedMilestones !== 'undefined') {
			cachedMilestones = [...localMilestonesArray];
			if (typeof roadmapActive !== 'undefined' && roadmapActive && typeof renderRoadmapView === 'function') {
				renderRoadmapView();
			}
		}
	} catch (err) {
		console.error("Error committing milestones records array update state:", err);
	}
}

/**
 * Binds item variables back into editing form view elements
 */
function loadMilestoneIntoForm(id) {
	const match = localMilestonesArray.find(item => item.unique_ID === id);
	if (!match) return;

	document.getElementById('milestone-name').value = match.milestone_name || '';
	document.getElementById('milestone-date').value = match.target_date || '';
	document.getElementById('milestone-desc').value = match.description || '';
	document.getElementById('milestone-edit-id').value = match.unique_ID;
	
	const picker = document.getElementById('milestone-workstream');
	if (picker) {
		picker.value = match.workstream_ID || "0";
	}

	document.getElementById('milestone-form-title').textContent = "Modify Milestone Details";
	document.getElementById('milestone-save-btn').textContent = "Update Changes";

	// Clean warning fields if loading valid completed parameters
	const warningBanner = document.getElementById('milestone-warning-banner');
	if (warningBanner) warningBanner.style.display = 'none';
}

/**
 * Destroys data object elements within tracking arrays
 */
async function deleteMilestoneRecord(id) {
	const confirmed = await showInlineConfirm("Are you sure you want to remove this milestone permanently?", { danger: true, confirmText: "Remove" });
	if (!confirmed) return;

	localMilestonesArray = localMilestonesArray.filter(item => item.unique_ID !== id);
	commitMilestonesToBackend();
	
	const activeEditId = document.getElementById('milestone-edit-id').value;
	if (activeEditId === id) {
		clearMilestoneForm();
	}
}

/**
 * Performs chronological and alphabetical parsing, then draws list components
 */
function renderMilestonesListView() {
	const container = document.getElementById('milestones-list-container');
	container.innerHTML = '';

	if (localMilestonesArray.length === 0) {
		container.innerHTML = '<div style="color: var(--muted); text-align: center; padding: 20px; font-style: italic;">No milestones configured for this board yet.</div>';
		return;
	}

	const workstreamSelector = document.getElementById('milestone-workstream');
	const nameMap = {};
	if (workstreamSelector) {
		Array.from(workstreamSelector.options).forEach(opt => {
			// Remove emojis to evaluate purely on alphabetical stream.title texts
			nameMap[opt.value] = opt.textContent.replace(/[\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDC00-\uDFFF]/g, '').trim();
		});
	}

	// --- SORT RULE AUTOMATION ENGINE ---
	// Rule a: Alphabetically by Project Workstream Name (Unassigned "0" items route up to top position)
	// Rule b: Chronologically by standard Target Date strings sequentially
	localMilestonesArray.sort((a, b) => {
		const streamA = (a.workstream_ID === "0" || !a.workstream_ID) ? "" : (nameMap[a.workstream_ID] || "");
		const streamB = (b.workstream_ID === "0" || !b.workstream_ID) ? "" : (nameMap[b.workstream_ID] || "");

		if (streamA !== streamB) {
			return streamA.localeCompare(streamB);
		}

		const dateA = a.target_date || "9999-12-31";
		const dateB = b.target_date || "9999-12-31";
		return dateA.localeCompare(dateB);
	});

	localMilestonesArray.forEach(m => {
		let visualLabel = '⚪ None';
		if (workstreamSelector && m.workstream_ID && m.workstream_ID !== "0") {
			const matchedOpt = Array.from(workstreamSelector.options).find(o => o.value === m.workstream_ID);
			if (matchedOpt) visualLabel = matchedOpt.textContent;
		}

		const itemHtml = document.createElement('div');
		itemHtml.style.cssText = "display: flex; justify-content: space-between; align-items: center; padding: 10px; border-bottom: 1px solid var(--border); background: white; margin-bottom: 5px; border-radius: 4px; box-shadow: 0 1px 2px rgba(0,0,0,0.02);";
		
		itemHtml.innerHTML = `
			<div style="flex-grow: 1; padding-right: 15px; overflow: hidden;">
				<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
					<strong style="color: var(--text); font-size: 0.95rem;">${escapeHtml(m.milestone_name)}</strong>
					<span style="font-size: 0.75rem; background: #e9ecef; color: #495057; padding: 2px 6px; border-radius: 3px; font-weight: 500;">📅 ${m.target_date || 'No Date'}</span>
					<span style="font-size: 0.75rem; background: #e3f2fd; color: #0d47a1; padding: 2px 6px; border-radius: 3px; font-weight: 500;">💼 Workstream: ${escapeHtml(visualLabel)}</span>
				</div>
				${m.description ? `<p style="margin: 4px 0 0 0; font-size: 0.85rem; color: var(--muted); text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${escapeHtml(m.description)}</p>` : ''}
			</div>
			<div style="display: flex; gap: 5px; flex-shrink: 0;">
				<button onclick="loadMilestoneIntoForm('${m.unique_ID}')" style="padding: 4px 8px; background: transparent; border: 1px solid #007bff; color: #007bff; border-radius: 4px; cursor: pointer; font-size: 0.8rem;">Edit</button>
				<button onclick="deleteMilestoneRecord('${m.unique_ID}')" style="padding: 4px 8px; background: transparent; border: 1px solid #dc3545; color: #dc3545; border-radius: 4px; cursor: pointer; font-size: 0.8rem;">Delete</button>
			</div>
		`;
		container.appendChild(itemHtml);
	});
}

/**
 * XSS injection defense tool
 */
function escapeHtml(str) {
	if (str === null || str === undefined) return '';
	return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

// --------------------------------------------------
// ---- END Project Milestones JavaScript Engine ----
// --------------------------------------------------