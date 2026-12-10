// -----------------------------------------------
// ---- START Workstream Management Functions ----
// -----------------------------------------------

// Code embeded into HTML file uses "{{ board_dir }}"
// Code in external library uses window.APP_CONFIG.boardDir

// State tracking variable for the local workstreams
let localWorkstreams = { streams: [] };
let editingStreamIdx = null; // Track if a workstream is currently being edited inline

// Open and Initialize the Workstream Modal
async function openWorkstreamManager() {
	const boardDir = window.APP_CONFIG.boardDir;
	try {
		const response = await fetch(`/api/workstreams/load/${boardDir}`);
		localWorkstreams = await response.json();
		
		// Safety initialization fallback if empty file structure returned
		if (!localWorkstreams.streams) {
			localWorkstreams.streams = [];
		}
		
		// Render the UI elements and bind Sortable drag/drop actions
		renderWorkstreamManager();
		document.getElementById('workstreamMgmtDlg').showModal();
	} catch (err) {
		console.error("Failed to load workstreams:", err);
	}
}

// Render the List elements inside the container dynamically
function renderWorkstreamManager() {
	const container = document.getElementById('workstreams-list-container');
	container.innerHTML = '';

	if (localWorkstreams.streams.length === 0) {
		container.innerHTML = '<div style="color: var(--muted); text-align: center; padding: 20px;">No workstreams configured for this board yet.</div>';
		return;
	}

	localWorkstreams.streams.forEach((stream, idx) => {
		const streamCard = document.createElement('div');
		streamCard.className = 'workstream-item-card';
		streamCard.dataset.streamId = stream.id || `stream-${idx}`;
		
		// Fetch assigned color property or apply a default fallback hue
		const streamColor = stream.color || '#007bff';
		
		// Render card structure with an inline left border color band
		streamCard.style.cssText = `background: white; border: 1px solid var(--border); border-left: 6px solid ${streamColor}; border-radius: 4px; padding: 10px; margin-bottom: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);`;

		const isEditing = editingStreamIdx === idx;

		if (isEditing) {
			// Inline Editing Panel markup containing integrated Color Picker element to manage color after creation
			streamCard.innerHTML = `
				<div style="display: flex; flex-direction: column; gap: 8px;">
					<div style="display: flex; gap: 10px; align-items: center;">
						<input type="text" id="edit-stream-title-${idx}" value="${stream.title}" style="flex-grow: 1; padding: 6px; border: 1px solid #007bff; border-radius: 3px; font-weight: bold;">
						<div style="display: flex; align-items: center; gap: 5px;">
							<label style="font-size: 11px; color: var(--muted); font-weight: bold;">Color:</label>
							<input type="color" id="edit-stream-color-${idx}" value="${streamColor}" style="width: 30px; height: 30px; padding: 0; border: 1px solid var(--border); border-radius: 3px; cursor: pointer;">
						</div>
					</div>
					<textarea id="edit-stream-desc-${idx}" rows="2" style="padding: 6px; border: 1px solid #007bff; border-radius: 3px; font-family: inherit;">${stream.description || ''}</textarea>
					<div style="display: flex; justify-content: flex-end; gap: 5px;">
						<button onclick="saveInlineStreamEdit(${idx})" style="background: #28a745; color: white; border: none; border-radius: 3px; padding: 4px 10px; cursor: pointer; font-size: 0.85em;">Save</button>
						<button onclick="cancelInlineStreamEdit()" style="background: #ccc; border: none; border-radius: 3px; padding: 4px 10px; cursor: pointer; font-size: 0.85em;">Cancel</button>
					</div>
				</div>
			`;
		} else {
			// Normal display panel markup with Drag handles
			streamCard.innerHTML = `
				<div style="display: flex; justify-content: space-between; align-items: flex-start;">
					<div style="display: flex; align-items: flex-start; gap: 8px; flex-grow: 1;">
						<span class="stream-drag-handle" style="cursor: grab; color: #ccc; font-size: 1.2em; padding-right: 5px; user-select: none;">⠿</span>
						<div style="flex-grow: 1;">
							<strong style="display: block; font-size: 1em; color: var(--text);">${stream.title}</strong>
							<small style="display: block; color: var(--muted); margin-top: 3px; white-space: pre-wrap;">${stream.description || 'No description provided.'}</small>
						</div>
					</div>
					<div style="display: flex; gap: 5px; flex-shrink: 0;">
						<button onclick="setInlineStreamEdit(${idx})" style="background: none; border: 1px solid var(--border); border-radius: 3px; padding: 2px 6px; cursor: pointer; font-size: 0.85em;" title="Edit">✏️</button>
						<button onclick="deleteWorkstream(${idx})" style="background: none; border: 1px solid #dc3545; color: #dc3545; border-radius: 3px; padding: 2px 6px; cursor: pointer; font-size: 0.85em;" title="Delete">✕</button>
					</div>
				</div>
			`;
		}

		container.appendChild(streamCard);
	});

	// Initialize Sortable layout mapping across items via handles
	new Sortable(container, {
		animation: 150,
		handle: '.stream-drag-handle',
		ghostClass: 'sortable-ghost'
	});
}

// Safe HTML escape helper
function escapeHtml(str) {
	if (!str) return '';
	return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

// Render the Workstream elements inside the container dynamically
function renderWorkstreamCardLane(stream, cols, cellWidth, canvas, streamColWidth = 250) {
	const CARD_HEIGHT = 40;
	const VERTICAL_GAP = 6;
	const BOTTOM_PADDING = 12;

	// 1. Process Workstream Milestones along the upper line (Requirement 6)
	const streamMilestones = cachedMilestones.filter(m => String(m.workstream_ID) === String(stream.id));
	streamMilestones.sort((a, b) => dayjs(a.target_date).unix() - dayjs(b.target_date).unix());

	const milestoneSlots = [];
	let maxMilestoneSlot = -1;
	const milestoneRenderData = [];

	streamMilestones.forEach(milestone => {
		const mDate = dayjs(milestone.target_date);
		if (mDate.isBefore(timelineStart) || mDate.isAfter(timelineEnd)) return;

		const midDayTime = mDate.hour(12).minute(0).second(0);
		const milesX = calculateHorizontalOffset(midDayTime, cols, cellWidth);

		const estimatedWidth = 130;
		const leftEdge = milesX - 10;
		const rightEdge = milesX + estimatedWidth;

		let slot = 0;
		while (true) {
			if (milestoneSlots[slot] === undefined || milestoneSlots[slot] < leftEdge) {
				milestoneSlots[slot] = rightEdge;
				break;
			}
			slot++;
		}
		if (slot > maxMilestoneSlot) maxMilestoneSlot = slot;
		milestoneRenderData.push({ milestone, mDate, x: milesX, slot });
	});

	// Reserve 20px top band for milestones, vertically staggering if needed
	const milestoneBandHeight = maxMilestoneSlot >= 0 ? ((maxMilestoneSlot + 1) * 22) : 20;
	const TOP_PADDING = 8 + milestoneBandHeight;
	
	// 2. Process Cards for this lane
	const laneCards = cachedCards.filter(c => {
		const matchesStream = String(c.workstream_id) === String(stream.id);
		const hasValidWorkstream = c.workstream_id && c.workstream_id !== "0" && c.workstream_id.toLowerCase() !== 'none';
		const hasDates = c.start_date && c.start_date !== 'None' && c.deadline && c.deadline !== 'None';
		return matchesStream && hasValidWorkstream && hasDates;
	});

	laneCards.sort((a, b) => dayjs(a.start_date).unix() - dayjs(b.start_date).unix());
	const slotIntervals = [];
	const cardSlots = new Map();

	const canPlaceInRow = (rowIdx, start, end) => {
		const intervals = slotIntervals[rowIdx];
		if (!intervals || intervals.length === 0) return true;
		return !intervals.some(iv => !(end.isBefore(iv.start, 'day') || start.isAfter(iv.end, 'day')));
	};

	const placeInRow = (cardId, rowIdx, start, end) => {
		while (slotIntervals.length <= rowIdx) {
			slotIntervals.push([]);
		}
		slotIntervals[rowIdx].push({ start, end });
		cardSlots.set(cardId, rowIdx);
	};

	const visibleCards = laneCards.filter(card => {
		const start = dayjs(card.start_date);
		const end = dayjs(card.deadline);
		return !(end.isBefore(timelineStart) || start.isAfter(timelineEnd));
	});

	// Pass 1: Place cards that have an explicit user-chosen row (if non-overlapping in that row)
	const unplacedCards = [];
	visibleCards.forEach(card => {
		const start = dayjs(card.start_date);
		const end = dayjs(card.deadline);
		const preferredRow = (card.roadmap_row !== undefined && card.roadmap_row !== null && card.roadmap_row !== '')
			? Number(card.roadmap_row)
			: null;

		if (preferredRow !== null && Number.isInteger(preferredRow) && preferredRow >= 0 && canPlaceInRow(preferredRow, start, end)) {
			placeInRow(card.id, preferredRow, start, end);
		} else {
			unplacedCards.push(card);
		}
	});

	// Pass 2: Auto-pack remaining cards into the first non-overlapping row
	unplacedCards.forEach(card => {
		const start = dayjs(card.start_date);
		const end = dayjs(card.deadline);
		let assignedSlot = 0;
		while (!canPlaceInRow(assignedSlot, start, end)) {
			assignedSlot++;
		}
		placeInRow(card.id, assignedSlot, start, end);
	});

	const totalSlotsNeeded = Math.max(1, slotIntervals.length);
	const dynamicLaneHeight = TOP_PADDING + (totalSlotsNeeded * CARD_HEIGHT) + ((totalSlotsNeeded - 1) * VERTICAL_GAP) + BOTTOM_PADDING;

	// ROW BASE CONTAINER
	const rowWrapper = document.createElement('div');
	rowWrapper.className = "roadmap-workstream-row";
	rowWrapper.setAttribute('data-stream-id', stream.id);
	rowWrapper.style = `position: relative; width: 100%; height: ${dynamicLaneHeight}px; border-bottom: 1px solid #D8CEBA; box-sizing: border-box;`;

	// STICKY LEFT HEADER (Light cream background #FAF6ED per Requirement 4, dynamic width with wrapping per Option 2)
	const labelBlock = document.createElement('div');
	labelBlock.style = `position: sticky; left: 0; width: ${streamColWidth}px; min-width: ${streamColWidth}px; max-width: ${streamColWidth}px; height: 100%; padding: 12px; background: #FAF6ED; border-right: 1px solid #D8CEBA; font-weight: 600; font-size: 14px; color: #343A40; display: flex; align-items: center; border-left: 5px solid ${stream.color || '#ced4da'}; box-sizing: border-box; overflow: hidden; word-break: break-word; overflow-wrap: break-word; line-height: 1.25; z-index: 20;`;
	labelBlock.innerHTML = `<div style="width: 100%; word-break: break-word; overflow-wrap: break-word; line-height: 1.25;">${escapeHtml(stream.title)}</div>`;
	rowWrapper.appendChild(labelBlock);
	
	// ABSOLUTE RIGHT TRACK AREA
	const track = document.createElement('div');
	track.className = "roadmap-drop-lane";
	track.setAttribute('data-stream-id', stream.id);
	track.setAttribute('data-top-padding', String(TOP_PADDING));
	track.setAttribute('data-row-count', String(totalSlotsNeeded));
	track.style = `position: absolute; left: ${streamColWidth}px; top: 0; right: 0; height: 100%; box-sizing: border-box;`;
	
	cols.forEach((c, idx) => {
		const bgGuide = document.createElement('div');
		bgGuide.style = `position: absolute; left: ${idx * cellWidth}px; width: ${cellWidth}px; height: 100%; border-right: 1px solid #e9ecef; box-sizing: border-box; pointer-events: none; z-index: 1;`;
		track.appendChild(bgGuide);
	});

	// Render Workstream Milestones along the upper line (Requirement 6)
	milestoneRenderData.forEach(({ milestone, mDate, x, slot }) => {
		const milestoneEl = document.createElement('div');
		const topY = 12 + (slot * 22);

		milestoneEl.style = `position: absolute; left: ${x}px; top: ${topY}px; transform: translateY(-50%); display: flex; align-items: center; gap: 6px; z-index: 15; cursor: pointer; white-space: nowrap;`;
		milestoneEl.title = `${milestone.milestone_name || 'Milestone'}\nDate: ${mDate.format('YYYY-MM-DD')}${milestone.description ? '\n' + milestone.description : ''}`;

		const diamond = document.createElement('div');
		// Icon takes the workstream color per Requirement 6
		diamond.style = `width: 12px; height: 12px; background: ${stream.color || '#007bff'}; border: 1px solid rgba(0,0,0,0.35); transform: translateX(-6px) rotate(45deg); flex-shrink: 0; box-shadow: 0 1px 3px rgba(0,0,0,0.15);`;

		const textLabel = document.createElement('span');
		textLabel.style = "font-size: 11px; font-weight: 600; color: #495057; background: rgba(255,255,255,0.92); padding: 1px 4px; border-radius: 3px; border: 1px solid #ced4da; box-shadow: 0 1px 2px rgba(0,0,0,0.05); margin-left: -3px;";
		textLabel.innerText = milestone.milestone_name || 'Untitled';

		milestoneEl.appendChild(diamond);
		milestoneEl.appendChild(textLabel);

		milestoneEl.addEventListener('click', (e) => {
			e.stopPropagation();
			if (typeof openMilestoneManager === 'function') {
				openMilestoneManager(milestone.unique_ID);
			}
		});

		track.appendChild(milestoneEl);
	});
	
	// Render Cards in the lane
	laneCards.forEach(card => {
		const start = dayjs(card.start_date);
		const end = dayjs(card.deadline);
		if (end.isBefore(timelineStart) || start.isAfter(timelineEnd)) return;
		
		const startX = calculateHorizontalOffset(start, cols, cellWidth);
		const endX = calculateHorizontalOffset(end, cols, cellWidth);
		const cardWidth = Math.max(40, endX - startX);
		
		const slotIndex = cardSlots.has(card.id) ? cardSlots.get(card.id) : 0;
		const cardTopY = TOP_PADDING + (slotIndex * (CARD_HEIGHT + VERTICAL_GAP));

		const cardEl = document.createElement('div');
		cardEl.className = "roadmap-card-segment";
		cardEl.setAttribute('data-card-id', card.id);
		cardEl.setAttribute('data-slot-index', String(slotIndex));
		cardEl.style = `position: absolute; left: ${startX}px; top: ${cardTopY}px; width: ${cardWidth}px; height: ${CARD_HEIGHT}px; background: #ffffff; border: 1px solid #ced4da; border-top: 4px solid ${stream.color || '#007bff'}; border-radius: 4px; box-shadow: 0 2px 4px rgba(0,0,0,0.05); cursor: pointer; padding: 4px 8px; box-sizing: border-box; overflow: hidden; z-index: 10; font-size: 11px; display: flex; flex-direction: column; justify-content: space-between;`;
		
		const p = card.planning || {};
		const hasEff = p.effort_points !== '' && p.effort_points !== undefined && p.effort_points !== null;
		const effText = hasEff ? (p.effort_tshirt ? `${escapeHtml(p.effort_tshirt)} (${p.effort_points})` : `${p.effort_points} pts`) : '';
		const hasPrio = p.priority_score !== '' && p.priority_score !== undefined && p.priority_score !== null;
		const prioText = hasPrio ? `${p.priority_score}${p.priority_label ? ` · ${escapeHtml(p.priority_label)}` : ''}` : '';

		// Standard native hover fallback tooltip
		const tipParts = [card.title];
		if (hasEff) tipParts.push(`Effort: ${effText}`);
		if (hasPrio) tipParts.push(`Priority: ${prioText}`);
		cardEl.title = tipParts.join(' | ');

		const effPillHtml = hasEff ? `<span style="background:#f0fdf4; border:1px solid #86efac; color:#166534; padding:0 4px; border-radius:8px; font-weight:700; white-space:nowrap;">⏱️ ${effText}</span>` : '';
		const prioPillHtml = hasPrio ? `<span style="background:#eff6ff; border:1px solid #93c5fd; color:#1e40af; padding:0 4px; border-radius:8px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">🎯 ${prioText}</span>` : '';

		cardEl.innerHTML = `
			<div class="card-title-text" style="font-weight:bold; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:#343a40; width:100%; transition: transform 0.1s ease;">${escapeHtml(card.title)}</div>
			<div style="display:flex; justify-content:space-between; align-items:center; gap:4px; font-size:9px; color:#6c757d; pointer-events:none; min-width:0;">
				<span style="flex-shrink:0;">${card.progress || 0}%</span>
				${(effPillHtml || prioPillHtml) ? `<span style="display:flex; align-items:center; gap:3px; overflow:hidden; min-width:0; justify-content:center;">${effPillHtml}${prioPillHtml}</span>` : ''}
				<span style="flex-shrink:0;">${card.duration || '0d'}</span>
			</div>
		`;

		// Upward-shifting hover behavior: flips anchor coordinates on mouseenter (Requirement 3: cream/light brown #F7F1E1)
		cardEl.addEventListener('mouseenter', () => {
			cardEl.style.overflow = "visible";
			cardEl.style.zIndex = "999";
			
			const titleText = cardEl.querySelector('.card-title-text');
			if (titleText) {
				titleText.style.position = "absolute";
				titleText.style.bottom = "100%"; // Anchors bottom edge of text to top edge of card
				titleText.style.top = "auto";
				titleText.style.left = "0";
				titleText.style.marginBottom = "6px"; // Offsets text above the hand pointer
				titleText.style.whiteSpace = "normal";
				titleText.style.background = "#F7F1E1"; // Cream/light brown background
				titleText.style.color = "#343A40";
				titleText.style.padding = "4px 8px";
				titleText.style.border = "1px solid #D5C7A5"; // Warm accent border
				titleText.style.borderRadius = "4px";
				titleText.style.boxShadow = "0 4px 10px rgba(0,0,0,0.15)";
				titleText.style.minWidth = "160px";
				titleText.style.pointerEvents = "none"; // Safe pass-through for the mouse tracker
			}
		});

		cardEl.addEventListener('mouseleave', () => {
			cardEl.style.overflow = "hidden";
			cardEl.style.zIndex = "10";
			
			const titleText = cardEl.querySelector('.card-title-text');
			if (titleText) {
				titleText.style.position = "static";
				titleText.style.whiteSpace = "nowrap";
				titleText.style.background = "none";
				titleText.style.color = "#343a40";
				titleText.style.padding = "0";
				titleText.style.border = "none";
				titleText.style.boxShadow = "none";
				titleText.style.minWidth = "auto";
				titleText.style.marginBottom = "0";
				titleText.style.pointerEvents = "auto";
			}
		});
		
		attachCardInteractionListeners(cardEl, card);
		track.appendChild(cardEl);
	});
	
	rowWrapper.appendChild(track);
	canvas.appendChild(rowWrapper);
}

// Action: Process creation logic for a new stream containing configured color hex
async function addWorkstream() {
	const titleInput = document.getElementById('new-stream-title');
	const descInput = document.getElementById('new-stream-desc');
	const colorInput = document.getElementById('new-stream-color');
	
	const title = titleInput.value.trim();
	const description = descInput.value.trim();
	const color = colorInput ? colorInput.value : '#007bff';

	if (!title) {
		showInlineToast("Please enter a workstream title.", "warning");
		return;
	}

	const newStream = {
		id: 'stream-' + Date.now(),
		title: title,
		description: description,
		color: color,
		index: localWorkstreams.streams.length
	};

	localWorkstreams.streams.push(newStream);
	
	// Clear inputs and reset color picker to baseline preference
	titleInput.value = '';
	descInput.value = '';
	if (colorInput) {
		colorInput.value = '#007bff';
	}

	// Direct persistence on addition
	await syncWorkstreamsToServer();
}

// Action: Configure Inline State Switching
function setInlineStreamEdit(idx) {
	editingStreamIdx = idx;
	renderWorkstreamManager();
}

// Cancel workstream edition
function cancelInlineStreamEdit() {
	editingStreamIdx = null;
	renderWorkstreamManager();
}

// Save inline modification changes containing the updated color field values
async function saveInlineStreamEdit(idx) {
	const updatedTitle = document.getElementById(`edit-stream-title-${idx}`).value.trim();
	const updatedDesc = document.getElementById(`edit-stream-desc-${idx}`).value.trim();
	const updatedColor = document.getElementById(`edit-stream-color-${idx}`).value;

	if (!updatedTitle) {
		showInlineToast("Please provide a valid stream title.", "warning");
		return;
	}

	localWorkstreams.streams[idx].title = updatedTitle;
	localWorkstreams.streams[idx].description = updatedDesc;
	localWorkstreams.streams[idx].color = updatedColor;
	
	editingStreamIdx = null;
	await syncWorkstreamsToServer();
}

// Action: Delete workstream from structural registry
async function deleteWorkstream(idx) {
	const confirmed = await showInlineConfirm("Are you sure you want to delete this workstream?", { danger: true, confirmText: "Delete" });
	if (confirmed) {
		localWorkstreams.streams.splice(idx, 1);
		// Reset indexes based on new length boundaries
		localWorkstreams.streams.forEach((stream, i) => stream.index = i);
		
		if (editingStreamIdx === idx) editingStreamIdx = null;
		await syncWorkstreamsToServer();
	}
}

// Silent utility to save changes directly on modifications
async function syncWorkstreamsToServer() {
	const boardDir = window.APP_CONFIG.boardDir;
	await fetch(`/api/workstreams/save/${boardDir}`, {
		method: 'POST',
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify(localWorkstreams)
	});
	renderWorkstreamManager();
}

// Action: Read updated DOM sorting order and synchronize layout parameters
function saveWorkstreamOrderAndClose() {
	const boardDir = window.APP_CONFIG.boardDir;
	const container = document.getElementById('workstreams-list-container');
	const items = container.querySelectorAll('.workstream-item-card');
	
	// Remap current local array index configurations matching DOM structural nodes
	const updatedOrder = Array.from(items).map((item, newIndex) => {
		const streamId = item.dataset.streamId;
		const exactStreamObj = localWorkstreams.streams.find(s => s.id === streamId);
		if (exactStreamObj) {
			exactStreamObj.index = newIndex; // Assign new numerical index field
			return exactStreamObj;
		}
	}).filter(Boolean);

	localWorkstreams.streams = updatedOrder;

	fetch(`/api/workstreams/save/${boardDir}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(localWorkstreams)
	})
	.then(res => res.json())
	.then(data => {
		if (data.status === 'ok') {
			document.getElementById('workstreamMgmtDlg').close();
			// Refresh to ensure structural synchronization updates safely matching standard lifecycle
			location.reload();
		}
	});
}

// Helper to match hex colors to a clean colored emoji circle
function getColorCircleEmoji(hexColor) {
	if (!hexColor) return "⚪";
	const hex = hexColor.toLowerCase().trim();
	
	// Exact or approximate matching for standard workstream colors
	if (hex.includes("blue") || hex === "#007bff" || hex === "#96c8fd") return "🔵";
	if (hex.includes("green") || hex === "#28a745" || hex === "#2bff00") return "🟢";
	if (hex.includes("red") || hex === "#dc3545") return "🔴";
	if (hex.includes("orange") || hex === "#fd7e14") return "🟠";
	if (hex.includes("yellow") || hex === "#ffc107" || hex === "#ffbb00") return "🟡";
	if (hex.includes("purple") || hex === "#6f42c1") return "🟣";
	if (hex.includes("black") || hex === "#343a40") return "⚫";
	
	// Fallback logic: convert hex to RGB to find the dominant color channel
	try {
		const r = parseInt(hex.slice(1, 3), 16);
		const g = parseInt(hex.slice(3, 5), 16);
		const b = parseInt(hex.slice(5, 7), 16);
		
		if (r > 200 && g > 180 && b < 50) return "🟡"; // Yellowish
		if (r > 200 && g < 100 && b < 100) return "🔴"; // Reddish
		if (g > 180 && r < 120 && b < 120) return "🟢"; // Greenish
		if (b > 200 && r < 150 && g < 150) return "🔵"; // Blueish
		if (r > 150 && g < 100 && b > 150) return "🟣"; // Purplish
		if (r > 200 && g > 100 && b < 50) return "🟠";  // Orangish
	} catch(e) {}

	return "⚫"; // Default fallback
}

// Variable to prevent concurrent/overlapping rendering calls
let isPopulatingWorkstreamPicker = false;

// Keep track of active loads per-element to prevent race conditions
let activeWorkstreamPickerLoads = {};

// Utility: Fetches workstreams for the active board and updates the selector dropdown options
async function populateCardWorkstreamPicker(targetElementId = 'card-workstream-picker') {
	if (activeWorkstreamPickerLoads[targetElementId]) return;
	activeWorkstreamPickerLoads[targetElementId] = true;

	const boardDir = window.APP_CONFIG.boardDir;
	const picker = document.getElementById(targetElementId);
	
	if (!picker) {
		activeWorkstreamPickerLoads[targetElementId] = false;
		return;
	}

	// Immediately wipe previous choices to prevent duplicate rendering
	picker.innerHTML = '<option value="0">⚪ None</option>';
	
	try {
		const response = await fetch(`/api/workstreams/load/${boardDir}`);
		const data = await response.json();
		
		if (data && data.streams && data.streams.length > 0) {
			// Sort streams sequentially by index field parameter
			const sortedStreams = [...data.streams].sort((a, b) => (a.index || 0) - (b.index || 0));
			
			sortedStreams.forEach(stream => {
				const opt = document.createElement('option');
				opt.value = stream.id;
				
				// Get the emoji circle corresponding to the workstream color hex using your native function
				const colorEmoji = getColorCircleEmoji(stream.color);
				opt.textContent = `${colorEmoji} ${stream.title}`;
				
				picker.appendChild(opt);
			});
		}
	} catch (err) {
		console.error(`Error loading workstreams for dropdown configuration picker (${targetElementId}):`, err);
	} finally {
		activeWorkstreamPickerLoads[targetElementId] = false;
	}
}

// ---------------------------------------------
// ---- END Workstream Management Functions ----
// ---------------------------------------------