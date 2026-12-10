// ------------------------------------------------------
// ---- START Roadmap View UI Layout & Render Engine ----
// ------------------------------------------------------

// Code embeded into HTML file uses "{{ board_dir }}"
// Code in external library uses window.APP_CONFIG.boardDir

let roadmapActive = false;
let scaleMultiplier = 90;
let scaleUnit = 'days';
let timelineStart = null;
let timelineEnd = null;
let cachedStreams = [];
let cachedMilestones = [];
let cachedCards = [];
let activeTargetCard = null;
let originalCardBackup = null;
let roadmapZoomMultiplier = 1; // Tracks custom manual slider width multipliers
let isRoadmapAutoFitActive = true; // Tracks whether auto-fit scaling is handling the layout calculations

const ROADMAP_ZOOM_MULTIPLIERS = { 1: 1, 2: 1.5, 3: 2, 4: 2.5, 5: 3, 6: 4, 7: 5, 8: 7, 9: 8, 10: 10 };

const baseUnitWidths = {
	'days': 50,
	'weeks': 120,
	'months': 160,
	'quarters': 200,
	'semesters': 260,
	'years': 320
};

// Robust Plugin Loader: Safeguards against race conditions on load
function initializeDayjsPlugins() {
	if (window.dayjs_plugin_quarterOfYear && typeof dayjs.extend === 'function') {
		dayjs.extend(window.dayjs_plugin_quarterOfYear);
		dayjs.extend(window.dayjs_plugin_weekOfYear);
		dayjs.extend(window.dayjs_plugin_isBetween);
	} else {
		console.warn("Day.js plugin load delayed. Retrying core attachment...");
	}
}

// Calculate timeline bounds upon time scale or zoom change
function calculateTimelineBounds() {
	// 1. Target references for your UI components
	const customStartInput = document.getElementById('roadmap-start-date');
	const scaleUnitInput = document.getElementById('roadmap-scale-unit');
	const scaleMultiplierInput = document.getElementById('roadmap-scale-multiplier');

	// 2. Determine Scale Unit (Check DOM first, then localStorage, then default)
	if (scaleUnitInput) {
		scaleUnit = scaleUnitInput.value;
	} else {
		scaleUnit = localStorage.getItem('roadmap_custom_scale') || 'days';
	}

	// Determine Scale Multiplier (Check DOM first, then localStorage fallback, then default to 4)
	if (scaleMultiplierInput) {
		scaleMultiplier = parseInt(scaleMultiplierInput.value) || 4;
	} else {
		scaleMultiplier = parseInt(localStorage.getItem('roadmap_custom_scale_multiplier')) || 4;
	}

	// 3. Determine Base Timeline Start Anchor Date
	let baseStartDate = dayjs(); // Default fallback anchor is Today
	let chosenDateStr = null;

	if (customStartInput && customStartInput.value) {
		chosenDateStr = customStartInput.value;
	} else {
		chosenDateStr = localStorage.getItem('roadmap_custom_start_date');
	}

	if (chosenDateStr) {
		baseStartDate = dayjs(chosenDateStr);
	}

	// 4. Calculate Timeline Bounds dynamically based on the chosen From date anchor
	switch(scaleUnit) {
		case 'days':
			timelineStart = baseStartDate.startOf('day');
			timelineEnd = timelineStart.add(scaleMultiplier - 1, 'day').endOf('day');
			break;
		case 'weeks':
			timelineStart = baseStartDate.startOf('week');
			timelineEnd = timelineStart.add(scaleMultiplier - 1, 'week').endOf('week');
			break;
		case 'months':
			timelineStart = baseStartDate.startOf('month');
			timelineEnd = timelineStart.add(scaleMultiplier - 1, 'month').endOf('month');
			break;
		case 'quarters':
			timelineStart = baseStartDate.startOf('quarter');
			timelineEnd = timelineStart.add(scaleMultiplier - 1, 'quarter').endOf('quarter');
			break;
		case 'semesters':
			timelineStart = baseStartDate.month() < 6 ? baseStartDate.month(0).startOf('month') : baseStartDate.month(6).startOf('month');
			timelineEnd = timelineStart.add((scaleMultiplier * 6) - 1, 'month').endOf('month');
			break;
		case 'years':
			timelineStart = baseStartDate.startOf('year');
			timelineEnd = timelineStart.add(scaleMultiplier - 1, 'year').endOf('year');
			break;
	}
}

// Clean Scraper: Sanitizes data structures against literal string values like "None"
// and aligns perfectly with camelCase DOM elements on the board view.
function scrapeCardsFromDOM() {
	cachedCards = [];
	document.querySelectorAll('.card').forEach(el => {
		const cId = el.getAttribute('data-id');
		if (!cId) return;
		
		// Helper to normalize string values from raw data fields
		const cleanAttr = (attr) => {
			const val = el.getAttribute(attr);
			return (val === null || val === undefined || val === 'None' || val === 'none' || val === '') ? '' : val;
		};

		const listEl = el.closest('.list');
		const listTitleInput = listEl ? listEl.querySelector('.list-title') : null;
		const listDir = el.getAttribute('data-list-dir') || '';
		const listTitle = (listTitleInput ? listTitleInput.value.trim() : '') || (listDir ? listDir.rsplit ? listDir : listDir.split('-')[0] : '');
		const rawLabels = el.getAttribute('data-labels') || '';
		const rawDeps = el.getAttribute('data-deps') || '';
		const effPts = cleanAttr('data-effort-points');
		const prioScore = cleanAttr('data-priority-score');
		const rawRow = cleanAttr('data-roadmap-row');

		cachedCards.push({
			id: cId,
			filename: el.getAttribute('data-file') || '',
			title: el.getAttribute('data-title') || 'Untitled Card',
			
			// ADJUSTED HERE: Mapping directly to your exact layout attributes
			start_date: cleanAttr('data-start-date') || cleanAttr('data-startDate'), 
			deadline: cleanAttr('data-deadline'),
			duration: el.getAttribute('data-duration') || '0d',
			progress: el.getAttribute('data-progress') || '0',
			workstream_id: cleanAttr('data-workstream-id') || cleanAttr('data-workstream') || '0',
			roadmap_row: rawRow !== '' && !isNaN(Number(rawRow)) ? Number(rawRow) : null,
			labels: rawLabels ? rawLabels.split(',').map(s => s.trim()).filter(Boolean) : [],
			depends_on: rawDeps ? rawDeps.split(',').map(s => s.trim()).filter(Boolean) : [],
			planning: {
				effort_points: effPts !== '' ? Number(effPts) : '',
				effort_tshirt: cleanAttr('data-effort-tshirt'),
				priority_score: prioScore !== '' ? Number(prioScore) : '',
				priority_label: cleanAttr('data-priority-label')
			},
			list_title: listTitle,
			listDir: listDir
		});
	});
}

// Open roadmap modal and load data
async function openRoadmapModal() {
	// 1. Safe invoke plugin registration
	initializeDayjsPlugins();

	const modalEl = document.getElementById('roadmap-modal');
	if (modalEl) {
		modalEl.style.display = (window.APP_CONFIG && window.APP_CONFIG.isStandalone) ? 'flex' : 'block';
	}
	// FIX: Kill the main browser scrollbar while the modal is open 100% screen!
	document.body.style.overflow = 'hidden';
	
	roadmapActive = true;
	
	// 2. Read context attributes safely
	scrapeCardsFromDOM();

	// ========================================================
	// HYDRATE TOOLBAR FIELDS FROM LOCALSTORAGE (PERSISTENCE)
	// ========================================================
	const startDateInput = document.getElementById('roadmap-start-date');
	const scaleSelectInput = document.getElementById('roadmap-scale-unit');
	const scaleMultiplierInput = document.getElementById('roadmap-scale-multiplier');
	const zoomSliderInput = document.getElementById('roadmap-zoom-slider');

	// A. Sync Start Date Picker
	if (startDateInput) {
		const savedDate = localStorage.getItem('roadmap_custom_start_date');
		startDateInput.value = savedDate ? savedDate : dayjs().format('YYYY-MM-DD');
	}

	// B. Sync Scale View Dropdown Selection (FIXED)
	if (scaleSelectInput) {
		const savedScale = localStorage.getItem('roadmap_custom_scale');
		if (savedScale) {
			scaleSelectInput.value = savedScale;
			scaleUnit = savedScale; 
		}
	}

	// B2. Sync Scale Multiplier Number Input (NEW)
	if (scaleMultiplierInput) {
		const savedMultiplier = localStorage.getItem('roadmap_custom_scale_multiplier');
		if (savedMultiplier) {
			scaleMultiplierInput.value = savedMultiplier;
			scaleMultiplier = parseInt(savedMultiplier) || 4;
		}
	}

	// C. Sync Zoom Slider & Auto-Fit State
	const savedAutoFit = localStorage.getItem('roadmap_autofit_active');
	if (savedAutoFit !== null) {
		isRoadmapAutoFitActive = (savedAutoFit === 'true');
	} else {
		isRoadmapAutoFitActive = true;
	}
	const autofitIndicator = document.getElementById('autofit-indicator');
	if (autofitIndicator) {
		autofitIndicator.style.background = isRoadmapAutoFitActive ? '#28a745' : '#dc3545';
	}

	if (zoomSliderInput) {
		const savedSlider = localStorage.getItem('roadmap_custom_zoom_slider');
		if (savedSlider && !isRoadmapAutoFitActive) {
			zoomSliderInput.value = savedSlider;
			roadmapZoomMultiplier = ROADMAP_ZOOM_MULTIPLIERS[savedSlider] || 1;
			const zoomLabel = document.getElementById('roadmap-zoom-label');
			if (zoomLabel) zoomLabel.innerText = `${roadmapZoomMultiplier}x`;
		} else {
			zoomSliderInput.value = 1;
			roadmapZoomMultiplier = 1;
			const zoomLabel = document.getElementById('roadmap-zoom-label');
			if (zoomLabel) zoomLabel.innerText = '1x';
		}
	}
	// D. Sync Sidebar Collapse State (Requirement 1)
	const savedCollapsed = localStorage.getItem('roadmap_sidebar_collapsed') === 'true';
	const sidebarEl = document.getElementById('roadmap-sidebar');
	const expandBtnEl = document.getElementById('btn-expand-sidebar');
	if (sidebarEl && expandBtnEl) {
		if (savedCollapsed) {
			sidebarEl.style.display = 'none';
			expandBtnEl.style.display = 'flex';
		} else {
			sidebarEl.style.display = 'flex';
			expandBtnEl.style.display = 'none';
		}
	}
	// ========================================================
	
	const bDir = window.APP_CONFIG.boardDir;
	
	try {
		const fetchPromises = [
			fetch(`/api/workstreams/load/${bDir}`).then(r => r.json()),
			fetch(`/api/milestones/load/${bDir}`).then(r => r.json())
		];

		if (cachedCards.length === 0) {
			fetchPromises.push(fetch(`/api/board/data/${bDir}`).then(r => r.json()));
		}

		const results = await Promise.all(fetchPromises);
		const resStreams = results[0];
		const resMilestones = results[1];
		const resBoardData = results[2];

		if (resBoardData && resBoardData.lists && cachedCards.length === 0) {
			resBoardData.lists.forEach(l => {
				(l.cards || []).forEach(c => {
					const meta = c.meta || {};
					const pMeta = meta.planning || {};
					const cleanVal = (val) => (!val || val === 'None' || val === 'none') ? '' : val;
					cachedCards.push({
						id: c.id,
						filename: c.filename || '',
						title: c.title || 'Untitled Card',
						start_date: cleanVal(c.start_date || meta.start_date || meta.startDate),
						deadline: cleanVal(c.deadline || meta.deadline),
						duration: c.duration || meta.duration || '0d',
						progress: c.progress || meta.progress || '0',
						workstream_id: cleanVal(c.workstream_id || meta.workstream_id || meta.workstream || '0'),
						labels: Array.isArray(meta.labels) ? meta.labels.map(String) : [],
						depends_on: Array.isArray(meta.depends_on) ? meta.depends_on.map(s => String(s).trim()).filter(Boolean) : [],
						planning: {
							effort_points: pMeta.effort_points !== undefined ? pMeta.effort_points : '',
							effort_tshirt: pMeta.effort_tshirt || '',
							priority_score: pMeta.priority_score !== undefined ? pMeta.priority_score : '',
							priority_label: pMeta.priority_label || ''
						},
						list_title: l.name || (l.dir ? l.dir.split('-')[0] : ''),
						listDir: l.dir
					});
				});
			});
		}
		
		cachedStreams = resStreams.streams || [];
		cachedStreams.sort((a,b) => a.index - b.index);
		cachedMilestones = resMilestones.milestones || [];
		
		// This will now parse the newly initialized states securely!
		renderRoadmapView();
	} catch(err) {
		console.error("Failed loading configuration attributes:", err);
	}
}

// Close roadmap modal
function closeRoadmapModal() {
	if (window.APP_CONFIG && window.APP_CONFIG.isStandalone) {
		window.location.href = `/board/${window.APP_CONFIG.boardDir}`;
		return;
	}
	const modalEl = document.getElementById('roadmap-modal');
	if (modalEl) modalEl.style.display = 'none';
	// FIX: Restore the standard Kanban board scrollbar when exiting!
	document.body.style.overflow = '';
	
	roadmapActive = false;
	if (activeTargetCard) resetActiveCardState();
}

// Refresh modal upon time scale change
function changeRoadmapScale() {
	if (roadmapActive) renderRoadmapView();
}

// Calculate dynamic workstream column width (Option 2: Adaptive width with word-wrap)
function calculateWorkstreamColumnWidth() {
	const MIN_WIDTH = 175;
	const MAX_WIDTH = 250;
	let maxNeededWidth = MIN_WIDTH;

	const allTitles = ["Workstream Channels", ...(cachedStreams || []).map(s => s.title || '')];
	
	let ctx = null;
	try {
		const canvas = document.createElement('canvas');
		ctx = canvas.getContext('2d');
		if (ctx) {
			ctx.font = "600 14px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
		}
	} catch (e) {
		ctx = null;
	}

	allTitles.forEach(title => {
		if (!title) return;
		let textWidth = 0;
		if (ctx) {
			textWidth = ctx.measureText(title).width;
		} else {
			textWidth = title.length * 8.5;
		}
		// 24px padding (12px left + 12px right) + 5px color border stripe + 5px buffer = 34px
		const needed = Math.ceil(textWidth + 34);
		if (needed > maxNeededWidth) {
			maxNeededWidth = needed;
		}
	});

	return Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, maxNeededWidth));
}

// Render roadmap view
function renderRoadmapView() {
	calculateTimelineBounds();
	
	const gridCanvas = document.getElementById('roadmap-timeline-grid');
	if (!gridCanvas) return;
	gridCanvas.innerHTML = '';
	
	const columnsArray = generateTimelineColumns();
	const totalColsCount = columnsArray.length;

	// Calculate dynamic workstream channels column width (Option 2: Adaptive)
	const streamColWidth = calculateWorkstreamColumnWidth();

	// --- NEW MULTIPLIER AND AUTO-FIT MATHEMATICAL SIZING ENGINE ---
	let cellWidth = baseUnitWidths[scaleUnit] || 100;

	if (isRoadmapAutoFitActive) {
		// Find out exactly how many horizontal pixels are left on the screen workspace surface area container bounds
		const scrollCanvasEl = document.getElementById('roadmap-scroll-canvas');
		if (scrollCanvasEl) {
			const viewportAvailableWidth = scrollCanvasEl.clientWidth;
			// Subtract the dynamic sticky left column title strip channel size
			const usableTimelineWidth = Math.max(100, viewportAvailableWidth - streamColWidth);
			
			// Generate equal pixel chunks across total generated column lists counts elements
			cellWidth = Math.floor(usableTimelineWidth / totalColsCount);
			
			// Enforce safe structural fallback width boundaries so cells never clip or distort text tracking layouts
			const minAllowedWidths = { days: 60, weeks: 80, months: 100, quarters: 120, semesters: 140, years: 160 };
			const minimumLimit = minAllowedWidths[scaleUnit] || 80;
			if (cellWidth < minimumLimit) {
				cellWidth = minimumLimit;
			}
		}
	} else {
		// Apply slider step width multiplier transformations directly to standard baseline sizes variables definitions
		cellWidth = cellWidth * roadmapZoomMultiplier;
	}
	// --- END DYNAMIC LAYOUT CALCULATION ENGINE ---

	// Lock canvas explicit pixel lengths footprint calculations safely
	const totalWidth = (totalColsCount * cellWidth) + streamColWidth;
	gridCanvas.style.width = `${totalWidth}px`;
	lastRoadmapLayout = { columnsArray, cellWidth, streamColWidth };
	
	// Render calendar header with sticky dark cream styling and global milestones on bottom line
	renderCalendarHeader(columnsArray, cellWidth, gridCanvas, streamColWidth);
	
	// Render workstream lanes with integrated upper-line milestones (Requirement 6)
	cachedStreams.forEach(stream => {
		renderWorkstreamCardLane(stream, columnsArray, cellWidth, gridCanvas, streamColWidth);
	});
	
	renderUnassignedSidebar();
}

let lastRoadmapLayout = null;

function refreshWorkstreamLanes(streamIds) {
	if (!lastRoadmapLayout || typeof renderWorkstreamCardLane !== 'function') {
		renderRoadmapView();
		return;
	}
	const uniqueIds = [...new Set((streamIds || []).map(id => String(id || '')).filter(id => id && id !== '0'))];
	if (uniqueIds.length === 0) return;

	const { columnsArray, cellWidth, streamColWidth } = lastRoadmapLayout;
	uniqueIds.forEach(streamId => {
		const stream = (cachedStreams || []).find(s => String(s.id) === streamId);
		const existingRow = document.querySelector(`.roadmap-workstream-row[data-stream-id="${CSS.escape(streamId)}"]`);
		if (!stream || !existingRow) return;

		const tempContainer = document.createElement('div');
		renderWorkstreamCardLane(stream, columnsArray, cellWidth, tempContainer, streamColWidth);
		if (tempContainer.firstElementChild) {
			existingRow.replaceWith(tempContainer.firstElementChild);
		}
	});
	attachTimelineDragOverTargets();
}

// Generate roadmap columns
function generateTimelineColumns() {
	let cols = [];
	let current = dayjs(timelineStart);
	
	while(current.isBefore(timelineEnd) || current.isSame(timelineEnd, 'day')) {
		if (scaleUnit === 'days') {
			cols.push({ label: current.format('DD'), subtitle: current.format('MMM'), start: current.startOf('day'), end: current.endOf('day') });
			current = current.add(1, 'day');
		} else if (scaleUnit === 'weeks') {
			// NATIVE WEEK CALCULATION: Bypasses dayjs plugin dependencies entirely
			const tempDate = new Date(current.valueOf());
			tempDate.setHours(0, 0, 0, 0);
			// Thursday in current week decides the year.
			tempDate.setDate(tempDate.getDate() + 3 - (tempDate.getDay() + 6) % 7);
			// January 4 is always in week 1.
			const week1 = new Date(tempDate.getFullYear(), 0, 4);
			// Adjust to Thursday in week 1 and calculate number of weeks from ceils
			const weekNum = 1 + Math.round(((tempDate.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
			
			cols.push({ 
				label: `W${weekNum}`, 
				subtitle: current.format('MMM YY'), 
				start: current.startOf('week'), 
				end: current.endOf('week') 
			});
			current = current.add(1, 'week');
		} else if (scaleUnit === 'months') {
			cols.push({ label: current.format('MMMM'), subtitle: current.format('YYYY'), start: current.startOf('month'), end: current.endOf('month') });
			current = current.add(1, 'month');
		} else if (scaleUnit === 'quarters') {
			cols.push({ label: `Q${current.quarter()}`, subtitle: current.format('YYYY'), start: current.startOf('quarter'), end: current.endOf('quarter') });
			current = current.add(1, 'quarter');
		} else if (scaleUnit === 'semesters') {
			const sem = current.month() < 6 ? 'S1' : 'S2';
			cols.push({ label: sem, subtitle: current.format('YYYY'), start: current.month() < 6 ? current.month(0).startOf('month') : current.month(6).startOf('month'), end: current.month() < 6 ? current.month(5).endOf('month') : current.month(11).endOf('month') });
			current = current.add(6, 'month');
		} else if (scaleUnit === 'years') {
			cols.push({ label: current.format('YYYY'), subtitle: 'Year', start: current.startOf('year'), end: current.endOf('year') });
			current = current.add(1, 'year');
		}
	}
	return cols;
}

// Render calendar header (Requirement 2 & 6: Sticky, Dark Cream #EFE7D8, Global Milestones along bottom line)
function renderCalendarHeader(cols, cellWidth, canvas, streamColWidth = 250) {
	// Filter and sort global milestones
	const globalMilestones = cachedMilestones.filter(m => !m.workstream_ID || m.workstream_ID === "0" || m.workstream_ID.toLowerCase() === 'none');
	globalMilestones.sort((a, b) => dayjs(a.target_date).unix() - dayjs(b.target_date).unix());

	const globalSlots = [];
	let maxGlobalSlot = -1;
	const globalRenderData = [];

	globalMilestones.forEach(milestone => {
		const mDate = dayjs(milestone.target_date);
		if (mDate.isBefore(timelineStart) || mDate.isAfter(timelineEnd)) return;

		const midDayTime = mDate.hour(12).minute(0).second(0);
		const milesX = calculateHorizontalOffset(midDayTime, cols, cellWidth);

		const estimatedWidth = 120;
		const leftEdge = milesX - 10;
		const rightEdge = milesX + estimatedWidth;

		let assignedSlot = 0;
		while (true) {
			if (globalSlots[assignedSlot] === undefined || globalSlots[assignedSlot] < leftEdge) {
				globalSlots[assignedSlot] = rightEdge;
				break;
			}
			assignedSlot++;
		}
		if (assignedSlot > maxGlobalSlot) maxGlobalSlot = assignedSlot;
		globalRenderData.push({ milestone, mDate, x: milesX, slot: assignedSlot });
	});

	const headerHeight = maxGlobalSlot >= 0 ? (58 + (maxGlobalSlot * 20)) : 58;

	const headerRow = document.createElement('div');
	headerRow.className = "roadmap-calendar-header";
	headerRow.style = `position: sticky; top: 0; width: 100%; height: ${headerHeight}px; border-bottom: 2px solid #D8CEBA; background: #EFE7D8; z-index: 50; box-sizing: border-box;`;

	const cornerBlock = document.createElement('div');
	cornerBlock.style = `position: sticky; left: 0; width: ${streamColWidth}px; min-width: ${streamColWidth}px; max-width: ${streamColWidth}px; height: 100%; padding: 0 12px; background: #EFE7D8; border-right: 1px solid #D8CEBA; font-weight: bold; font-size: 14px; color: #495057; box-sizing: border-box; z-index: 60; display: flex; align-items: center; word-break: break-word; overflow-wrap: break-word; line-height: 1.25;`;
	cornerBlock.innerHTML = `<div style="width: 100%; word-break: break-word; overflow-wrap: break-word; line-height: 1.25;">Workstream Channels</div>`;
	headerRow.appendChild(cornerBlock);

	const datesContainer = document.createElement('div');
	datesContainer.style = `position: absolute; left: ${streamColWidth}px; top: 0; right: 0; height: 100%; z-index: 51;`;

	cols.forEach((c, idx) => {
		const colHeader = document.createElement('div');
		colHeader.style = `position: absolute; left: ${idx * cellWidth}px; width: ${cellWidth}px; padding: 4px 0; text-align: center; font-size: 11px; border-right: 1px solid #D8CEBA; box-sizing: border-box; height: 100%;`;
		colHeader.innerHTML = `
			<div style="font-weight:bold; color:#343a40; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${c.label}</div>
			<div style="font-size:9px; color:#6c757d; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${c.subtitle || ''}</div>
		`;
		datesContainer.appendChild(colHeader);
	});

	// Render Global Milestones along the bottom line of the Workstream Channels row (Requirement 6)
	globalRenderData.forEach(({ milestone, mDate, x, slot }) => {
		const milestoneEl = document.createElement('div');
		const topY = 38 + (slot * 20);

		milestoneEl.style = `position: absolute; left: ${x}px; top: ${topY}px; transform: translateY(-50%); display: flex; align-items: center; gap: 6px; z-index: 55; cursor: pointer; white-space: nowrap;`;
		milestoneEl.title = `${milestone.milestone_name || 'Global Milestone'}\nDate: ${mDate.format('YYYY-MM-DD')}${milestone.description ? '\n' + milestone.description : ''}`;

		const diamond = document.createElement('div');
		// Global milestones keep distinct yellow/gold color
		diamond.style = "width: 12px; height: 12px; background: #ffc107; border: 1px solid #d39e00; transform: translateX(-6px) rotate(45deg); flex-shrink: 0; box-shadow: 0 1px 3px rgba(0,0,0,0.15);";

		const textLabel = document.createElement('span');
		textLabel.style = "font-size: 11px; font-weight: 600; color: #495057; background: rgba(255,255,255,0.92); padding: 1px 5px; border-radius: 3px; border: 1px solid #ced4da; box-shadow: 0 1px 2px rgba(0,0,0,0.05); margin-left: -3px;";
		textLabel.innerText = milestone.milestone_name || 'Untitled';

		milestoneEl.appendChild(diamond);
		milestoneEl.appendChild(textLabel);

		milestoneEl.addEventListener('click', (e) => {
			e.stopPropagation();
			if (typeof openMilestoneManager === 'function') {
				openMilestoneManager(milestone.unique_ID);
			}
		});

		datesContainer.appendChild(milestoneEl);
	});

	headerRow.appendChild(datesContainer);
	canvas.appendChild(headerRow);
}

// Milestones Sub-Engine: Displays name directly right of the icon pin
function renderMilestoneLane(title, streamId, color, cols, cellWidth, canvas, isSubMilestone) {
	// 1. Filter lane milestones cleanly
	const laneMilestones = cachedMilestones.filter(m => {
		if (String(streamId) === "0") {
			return !m.workstream_ID || m.workstream_ID === "0" || m.workstream_ID.toLowerCase() === 'none';
		} else {
			return String(m.workstream_ID) === String(streamId);
		}
	});

	// Sort left to right chronologically
	laneMilestones.sort((a, b) => dayjs(a.target_date).unix() - dayjs(b.target_date).unix());

	// 2. Base track row wrapper element (ADDED display: flex to prevent collapse)
	const rowWrapper = document.createElement('div');
	rowWrapper.style = `display: flex; position: relative; width: 100%; border-bottom: 1px solid #dee2e6; background: #fafafa; box-sizing: border-box;`;

	// --- FIX APPLIED HERE ---
	// Removed absolute positioning, left position: sticky active, and enforced strict z-index clipping bounds
	const labelBlock = document.createElement('div');
	labelBlock.style = `position: sticky; left: 0; width: 250px; min-width: 250px; padding: 0 12px; background: #fafafa; border-right: 1px solid #dee2e6; font-size: 14px; font-style: italic; color: #6c757d; display: flex; align-items: center; border-left: 5px solid ${color || '#dee2e6'}; box-sizing: border-box; z-index: 20; height: 100%;`;
	labelBlock.innerText = isSubMilestone ? `  ↳ Milestones` : title;
	rowWrapper.appendChild(labelBlock);

	// Right track canvas element (CHANGED position from absolute to relative + flex layout compatibility)
	const track = document.createElement('div');
	track.style = `position: relative; flex-grow: 1; height: 100%; box-sizing: border-box; overflow: visible;`;

	// Render background column grids guides
	cols.forEach((c, idx) => {
		const bgGuide = document.createElement('div');
		bgGuide.style = `position: absolute; left: ${idx * cellWidth}px; width: ${cellWidth}px; top: 0; bottom: 0; border-right: 1px solid #e9ecef; box-sizing: border-box; pointer-events: none; z-index: 1;`;
		track.appendChild(bgGuide);
	});

	// 3. TRACK AND STACK COLLIDING ELEMENTS PLACEMENTS
	const milestoneSlots = []; 
	let maxSlotUsed = 0;

	laneMilestones.forEach(milestone => {
		// Enforce parsing standard time formats directly
		const mDate = dayjs(milestone.target_date);
		if (mDate.isBefore(timelineStart) || mDate.isAfter(timelineEnd)) return;

		// HARMONIZED POSITIONING CORRECTION:
		const midDayTime = mDate.hour(12).minute(0).second(0);
		const milesX = calculateHorizontalOffset(midDayTime, cols, cellWidth);

		// Anti-overlap dimensional spacing footprint checking rules
		const estimatedWidth = 120; 
		const leftEdgePixel = milesX - 10;
		const rightEdgePixel = milesX + estimatedWidth;

		let assignedSlot = 0;
		while (true) {
			if (milestoneSlots[assignedSlot] === undefined || milestoneSlots[assignedSlot] < leftEdgePixel) {
				milestoneSlots[assignedSlot] = rightEdgePixel;
				break;
			}
			assignedSlot++;
		}
		if (assignedSlot > maxSlotUsed) maxSlotUsed = assignedSlot;

		// Create milestone anchor nodes
		const milestoneEl = document.createElement('div');
		const topYPosition = 18 + (assignedSlot * 24);
		
		milestoneEl.style = `position: absolute; left: ${milesX}px; top: ${topYPosition}px; transform: translateY(-50%); display: flex; align-items: center; gap: 6px; z-index: 15; cursor: pointer; white-space: nowrap;`;
		milestoneEl.title = `${milestone.milestone_name || 'Milestone'}\nDate: ${mDate.format('YYYY-MM-DD')}`;

		const diamond = document.createElement('div');
		diamond.style = "width: 12px; height: 12px; background: #ffc107; border: 1px solid #d39e00; transform: translateX(-6px) rotate(45deg); flex-shrink: 0; box-shadow: 0 1px 3px rgba(0,0,0,0.1);";

		const textLabel = document.createElement('span');
		textLabel.style = "font-size: 11px; font-weight: 600; color: #495057; background: rgba(255,255,255,0.9); padding: 1px 4px; border-radius: 3px; border: 1px solid #ced4da; box-shadow: 0 1px 2px rgba(0,0,0,0.05); margin-left: -3px;";
		textLabel.innerText = milestone.milestone_name || 'Untitled';

		milestoneEl.appendChild(diamond);
		milestoneEl.appendChild(textLabel);
		
		if (typeof attachMilestoneInteractionListeners === 'function') {
			attachMilestoneInteractionListeners(milestoneEl, milestone);
		}

		track.appendChild(milestoneEl);
	});

	// Expand lane vertically depending on how many stacked collision lanes are active
	const totalLaneHeightNeeded = 36 + (maxSlotUsed * 24);
	rowWrapper.style.height = `${totalLaneHeightNeeded}px`;

	rowWrapper.appendChild(track);
	canvas.appendChild(rowWrapper);
}

// Calculate card horizontal offset when time scale is not Days
function calculateHorizontalOffset(targetDate, cols, cellWidth) {
	const totalCols = cols.length;
	if (targetDate.isBefore(cols[0].start)) return 0;
	if (targetDate.isAfter(cols[totalCols - 1].end)) return totalCols * cellWidth;
	
	for (let i = 0; i < totalCols; i++) {
		const col = cols[i];
		if ((targetDate.isAfter(col.start) || targetDate.isSame(col.start, 'day')) && 
			(targetDate.isBefore(col.end) || targetDate.isSame(col.end, 'day'))) {
			
			const totalDays = col.end.diff(col.start, 'day') + 1;
			const currentOffsetDays = targetDate.diff(col.start, 'day');
			const ratio = totalDays > 1 ? (currentOffsetDays / totalDays) : 0;
			
			return (i * cellWidth) + (ratio * cellWidth);
		}
	}
	return 0;
}

// Calculate date from horizontal offset in a lane
function calculateDateFromOffset(offsetPx, cols, cellWidth) {
	const totalCols = cols.length;
	let colIndex = Math.floor(offsetPx / cellWidth);
	
	if (colIndex < 0) colIndex = 0;
	if (colIndex >= totalCols) colIndex = totalCols - 1;
	
	const col = cols[colIndex];
	const remainderPx = offsetPx % cellWidth;
	const ratio = Math.max(0, Math.min(1, remainderPx / cellWidth));
	const totalDays = col.end.diff(col.start, 'day') + 1;
	const addedDays = Math.floor(ratio * totalDays);
	
	return col.start.add(addedDays, 'day').format('YYYY-MM-DD');
}

// Sidebar Accordion Engine: Looks at your actual .list column nodes and extracts titles from input values
function renderUnassignedSidebar() {
	const accordion = document.getElementById('roadmap-unassigned-accordion');
	accordion.innerHTML = '';
	
	const backlogCards = cachedCards.filter(c => {
		const hasValidWorkstream = c.workstream_id && c.workstream_id !== "0" && c.workstream_id.toLowerCase() !== 'none';
		const hasDates = c.start_date && c.start_date !== 'None' && c.deadline && c.deadline !== 'None';
		return !(hasValidWorkstream && hasDates);
	});
	
	document.getElementById('unassigned-counter').innerText = backlogCards.length;
	
	const listElements = document.querySelectorAll('.list');
	const listsMap = {};
	
	listElements.forEach(container => {
		const dir = container.getAttribute('data-dir');
		if (!dir) return;
		const titleInput = container.querySelector('.list-title');
		const titleText = titleInput ? titleInput.value : 'Board List';
		listsMap[dir] = { name: titleText, cards: [] };
	});
	
	backlogCards.forEach(card => {
		if (listsMap[card.listDir]) {
			listsMap[card.listDir].cards.push(card);
		}
	});
	
	Object.keys(listsMap).forEach(key => {
		const group = listsMap[key];
		if (group.cards.length === 0) return;
		
		const details = document.createElement('details');
		details.style = "margin-bottom: 6px; background: #f8f9fa; border: 1px solid #dee2e6; border-radius: 4px; overflow: hidden;";
		details.open = true;
		
		const summary = document.createElement('summary');
		summary.style = "padding: 8px 12px; font-size: 12px; font-weight: bold; color: #495057; cursor: pointer; background: #e9ecef; user-select: none;";
		summary.innerText = `${group.name} (${group.cards.length})`;
		details.appendChild(summary);
		
		const cardBox = document.createElement('div');
		cardBox.style = "padding: 8px; display: flex; flex-direction: column; gap: 6px; background: #ffffff;";
		
		group.cards.forEach(card => {
			const el = document.createElement('div');
			el.className = "roadmap-sidebar-draggable-item";
			el.setAttribute('data-card-id', card.id);
			el.style = "padding: 8px; background: #ffffff; border: 1px solid #ced4da; border-radius: 4px; font-size: 11px; cursor: grab; box-shadow: 0 1px 3px rgba(0,0,0,0.05); font-weight: 500; color: #212529;";
			el.innerText = card.title;
			
			el.draggable = true;
			el.addEventListener('dragstart', (e) => {
				e.dataTransfer.setData('text/plain', card.id);
				e.dataTransfer.effectAllowed = "move";
				el.style.opacity = '0.4';
			});
			
			el.addEventListener('dragend', () => { el.style.opacity = '1'; });
			cardBox.appendChild(el);
		});
		
		details.appendChild(cardBox);
		accordion.appendChild(details);
	});
	
	attachTimelineDragOverTargets();
}

// Attach timeline drag over targets
function attachTimelineDragOverTargets() {
	document.querySelectorAll('.roadmap-drop-lane').forEach(lane => {
		if (lane.dataset.dropBound === '1') return;
		lane.dataset.dropBound = '1';
		lane.addEventListener('dragover', (e) => {
			e.preventDefault();
			lane.style.background = "rgba(40, 167, 69, 0.05)";
		});
		lane.addEventListener('dragleave', () => { lane.style.background = "transparent"; });
		lane.addEventListener('drop', (e) => {
			e.preventDefault();
			lane.style.background = "transparent";
			const cardId = e.dataTransfer.getData('text/plain');
			const streamId = lane.getAttribute('data-stream-id');
			if (cardId && streamId) openScheduleModal(cardId, streamId);
		});
	});
}

// Open the dates modal when a card is dropped into the timeline
function openScheduleModal(cardId, streamId) {
	document.getElementById('schedule-card-id').value = cardId;
	document.getElementById('schedule-stream-id').value = streamId;
	document.getElementById('schedule-start-date').value = dayjs().format('YYYY-MM-DD');
	document.getElementById('schedule-end-date').value = dayjs().add(7, 'day').format('YYYY-MM-DD');
	document.getElementById('roadmap-schedule-modal').style.display = 'flex';
}

// Close the dates modal
function closeScheduleModal() { document.getElementById('roadmap-schedule-modal').style.display = 'none'; }

// Save the dates modal values
async function saveScheduleModalValues() {
	const cardId = document.getElementById('schedule-card-id').value;
	const streamId = document.getElementById('schedule-stream-id').value;
	const startDate = document.getElementById('schedule-start-date').value;
	const endDate = document.getElementById('schedule-end-date').value;
	
	if (!startDate || !endDate) { showInlineToast("Start and end dates are required.", "warning"); return; }
	
	const cardObj = cachedCards.find(c => c.id === cardId);
	const boardDir = window.APP_CONFIG.boardDir;
	const prevStreamId = cardObj ? cardObj.workstream_id : null;
	
	try {
		const res = await fetch(`/api/card/update_roadmap/${encodeURIComponent(boardDir)}/${encodeURIComponent(cardObj.listDir)}/${encodeURIComponent(cardId)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ workstream_id: streamId, start_date: startDate, deadline: endDate })
		}).then(r => r.json());
		
		if (res.status === "success") {
			cardObj.workstream_id = streamId;
			cardObj.start_date = startDate;
			cardObj.deadline = endDate;
			
			const rootNode = document.getElementById(`card-${cardId}`);
			if (rootNode) {
				rootNode.setAttribute('data-workstream-id', streamId);
				rootNode.setAttribute('data-start-date', startDate);
				rootNode.setAttribute('data-deadline', endDate);
			}
			closeScheduleModal();
			refreshWorkstreamLanes([prevStreamId, streamId]);
			renderUnassignedSidebar();
		} else { showInlineToast("Error saving properties: " + res.message, "error"); }
	} catch(err) { console.error(err); }
}

// ----------------------------------------------------
// ---- END Roadmap View UI Layout & Render Engine ----
// ----------------------------------------------------

// ----------------------------------------------
// ---- START Roadmap View Interaction Layer ----
// ----------------------------------------------

/**
 * Scroll-Safe Sidebar Engine:
 * Forces lists to boot collapsed, prevents layout compression clipping,
 * and enables native independent scrolling tracking.
 */
let roadmapBacklogPanel = null;

function renderUnassignedSidebar() {
	const accordion = document.getElementById('roadmap-unassigned-accordion');
	if (!accordion) return;

	// 1. Filter out unassigned cards accurately
	const backlogCards = cachedCards.filter(c => {
		const hasValidWorkstream = c.workstream_id && c.workstream_id !== "0" && c.workstream_id.toLowerCase() !== 'none';
		const hasDates = c.start_date && c.deadline;
		return !(hasValidWorkstream && hasDates);
	});

	if (typeof window.createBacklogCardPanel === 'function') {
		if (!roadmapBacklogPanel) {
			const cfg = window.APP_CONFIG || {};
			roadmapBacklogPanel = window.createBacklogCardPanel({
				containerEl: accordion,
				searchInputEl: document.getElementById('rm-search'),
				listFilterEl: document.getElementById('rm-list-filter'),
				sortSelectEl: document.getElementById('rm-sort'),
				countEls: [document.getElementById('unassigned-counter'), document.getElementById('unassigned-counter-badge')],
				cards: backlogCards,
				epicColor: cfg.epicColor || '',
				depAssignedColor: cfg.depAssignedColor || '#3498db',
				depTargetColor: cfg.depTargetColor || '#e74c3c',
				epicTagId: cfg.epicTagId || '',
				tagsMap: cfg.tagsMap || {},
				draggable: true,
				onAfterRender: attachTimelineDragOverTargets
			});
		} else {
			roadmapBacklogPanel.setCards(backlogCards);
		}
		roadmapBacklogPanel.populateListFilter();
		roadmapBacklogPanel.render({ force: true });
		return;
	}

	attachTimelineDragOverTargets();
}

function attachTimelineDragOverTargets() {
	document.querySelectorAll('.roadmap-drop-lane').forEach(lane => {
		if (lane.dataset.dropBound === '1') return;
		lane.dataset.dropBound = '1';
		lane.addEventListener('dragover', (e) => {
			e.preventDefault();
			lane.style.background = "rgba(40, 167, 69, 0.05)";
		});
		lane.addEventListener('dragleave', () => { lane.style.background = "transparent"; });
		lane.addEventListener('drop', (e) => {
			e.preventDefault();
			lane.style.background = "transparent";
			const cardId = e.dataTransfer.getData('text/plain');
			const streamId = lane.getAttribute('data-stream-id');
			if (cardId && streamId) openScheduleModal(cardId, streamId);
		});
	});
}

// Collapsible Sidebar Controller (Requirement 1)
function toggleRoadmapSidebar() {
	const sidebar = document.getElementById('roadmap-sidebar');
	const expandBtn = document.getElementById('btn-expand-sidebar');
	if (!sidebar || !expandBtn) return;

	const isCurrentlyHidden = sidebar.style.display === 'none';

	if (isCurrentlyHidden) {
		sidebar.style.display = 'flex';
		expandBtn.style.display = 'none';
		localStorage.setItem('roadmap_sidebar_collapsed', 'false');
	} else {
		sidebar.style.display = 'none';
		expandBtn.style.display = 'flex';
		localStorage.setItem('roadmap_sidebar_collapsed', 'true');
	}

	const counter = document.getElementById('unassigned-counter');
	const badge = document.getElementById('unassigned-counter-badge');
	if (counter && badge) {
		badge.innerText = counter.innerText;
	}

	// Trigger auto-fit recalculation so columns smoothly expand across available space
	if (roadmapActive) {
		renderRoadmapView();
	}
}

// Window resize listener with debounce for auto-fit responsiveness
let roadmapResizeDebounceTimer = null;
window.addEventListener('resize', () => {
	if (roadmapActive && isRoadmapAutoFitActive) {
		clearTimeout(roadmapResizeDebounceTimer);
		roadmapResizeDebounceTimer = setTimeout(() => {
			renderRoadmapView();
		}, 120);
	}
});

// Add a global tracker at your script level if not already present
let selectedRoadmapCardElement = null;
let keyboardSaveTimer = null;

function selectRoadmapCard(cardEl, card) {
	if (selectedRoadmapCardElement && selectedRoadmapCardElement !== cardEl) {
		resetRoadmapSelectionState();
	}
	selectedRoadmapCardElement = cardEl;
	activeTargetCard = card;
	originalCardBackup = { ...card };

	cardEl.style.boxShadow = "0 0 0 3px #007bff";
	cardEl.style.zIndex = "1000";

	const banner = document.getElementById('gantt-instruction-banner');
	const text = document.getElementById('gantt-instruction-text');
	if (banner && text) {
		banner.style.background = "#fff3cd";
		banner.style.borderColor = "#ffeba2";
		text.innerHTML = "💡 <strong>Drag cards to move or click a card and use the arrow keys</strong>";
		text.style.color = "#856404";
	}
	window.addEventListener('keydown', handleRoadmapKeyboardEvents);
}

function attachCardInteractionListeners(cardEl, card) {
	cardEl.addEventListener('click', function(e) {
		e.stopPropagation();
	});

	cardEl.addEventListener('mousedown', function(e) {
		if (e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();

		if (selectedRoadmapCardElement !== cardEl) {
			selectRoadmapCard(cardEl, card);
		}

		const startMouseX = e.clientX;
		const startMouseY = e.clientY;
		const initialLeft = parseInt(cardEl.style.left) || 0;
		const currentWidth = parseInt(cardEl.style.width) || 0;
		let targetLaneEl = cardEl.parentElement;
		let pendingStreamId = String(card.workstream_id || '');
		let pendingRowIndex = (card.roadmap_row !== undefined && card.roadmap_row !== null) ? Number(card.roadmap_row) : null;
		let hasDragged = false;
		let floatingHUD = null;
		let rowDropIndicator = null;

		function clearLaneHighlights() {
			document.querySelectorAll('.roadmap-drop-lane').forEach(lane => {
				lane.style.background = "transparent";
				lane.style.outline = "";
			});
			if (rowDropIndicator && rowDropIndicator.parentNode) {
				rowDropIndicator.parentNode.removeChild(rowDropIndicator);
			}
			rowDropIndicator = null;
		}

		function ensureDragVisuals() {
			cardEl.style.zIndex = "1005";
			cardEl.style.boxShadow = "0 0 0 3px #007bff, 0 6px 15px rgba(0,0,0,0.15)";

			floatingHUD = document.createElement('div');
			floatingHUD.className = "gantt-floating-date-hud";
			floatingHUD.style = `
				position: absolute;
				left: ${initialLeft}px;
				top: -26px;
				min-width: ${Math.max(180, currentWidth)}px;
				background: #212529;
				color: #ffffff;
				font-size: 13px;
				font-weight: bold;
				font-family: monospace;
				padding: 4px 8px;
				border-radius: 4px;
				box-shadow: 0 4px 10px rgba(0,0,0,0.15);
				text-align: center;
				z-index: 10000;
				pointer-events: none;
				white-space: nowrap;
			`;
			floatingHUD.innerText = `${dayjs(card.start_date).format('YYYY-MM-DD')} ➔ ${dayjs(card.deadline).format('YYYY-MM-DD')}`;
			cardEl.parentElement.appendChild(floatingHUD);
		}

		function onMouseMove(moveEvent) {
			const deltaX = moveEvent.clientX - startMouseX;
			const deltaY = moveEvent.clientY - startMouseY;
			if (!hasDragged) {
				if (Math.abs(deltaX) <= 3 && Math.abs(deltaY) <= 3) return;
				hasDragged = true;
				ensureDragVisuals();
			}

			let newLeft = initialLeft + deltaX;
			if (newLeft < 0) newLeft = 0;

			cardEl.style.left = `${newLeft}px`;
			cardEl.style.transform = Math.abs(deltaY) > 6 ? `translateY(${deltaY}px)` : '';
			floatingHUD.style.left = `${newLeft}px`;

			// Calculate new timeline positions while preserving exact card duration in days
			const cellWidth = parseInt(document.getElementById('roadmap-scale-multiplier')?.getAttribute('data-cell-width')) || 160;
			const totalDays = timelineEnd.diff(timelineStart, 'day') + 1;
			const totalPixels = cardEl.parentElement.clientWidth || (totalDays * (cellWidth / 30));
			const durDays = (originalCardBackup && originalCardBackup.start_date && originalCardBackup.deadline)
				? Math.max(0, dayjs(originalCardBackup.deadline).diff(dayjs(originalCardBackup.start_date), 'day'))
				: Math.max(0, dayjs(card.deadline).diff(dayjs(card.start_date), 'day'));

			const startRatio = newLeft / totalPixels;
			const liveStart = timelineStart.add(Math.round(startRatio * totalDays), 'day');
			const liveEnd = liveStart.add(durDays, 'day');

			card.start_date = liveStart.format('YYYY-MM-DD');
			card.deadline = liveEnd.format('YYYY-MM-DD');

			// Detect vertical swimlane & specific row hover
			clearLaneHighlights();
			let hoveredLane = null;
			document.querySelectorAll('.roadmap-drop-lane').forEach(lane => {
				const rect = lane.getBoundingClientRect();
				if (moveEvent.clientY >= rect.top && moveEvent.clientY <= rect.bottom) {
					hoveredLane = lane;
				}
			});
			let streamHint = '';
			if (hoveredLane) {
				targetLaneEl = hoveredLane;
				pendingStreamId = hoveredLane.getAttribute('data-stream-id') || pendingStreamId;

				const laneRect = hoveredLane.getBoundingClientRect();
				const topPad = parseFloat(hoveredLane.getAttribute('data-top-padding')) || 28;
				const rowCount = parseInt(hoveredLane.getAttribute('data-row-count')) || 1;
				const relY = moveEvent.clientY - laneRect.top - topPad;
				const hoveredRow = Math.max(0, Math.min(rowCount, Math.floor(relY / 46)));
				pendingRowIndex = hoveredRow;

				hoveredLane.style.background = "rgba(0, 123, 255, 0.04)";
				rowDropIndicator = document.createElement('div');
				rowDropIndicator.className = 'gantt-row-drop-indicator';
				rowDropIndicator.style = `
					position: absolute;
					left: ${newLeft}px;
					width: ${Math.max(40, currentWidth)}px;
					top: ${topPad + (hoveredRow * 46)}px;
					height: 40px;
					border: 2px dashed #007bff;
					background: rgba(0, 123, 255, 0.12);
					border-radius: 4px;
					pointer-events: none;
					z-index: 5;
					box-sizing: border-box;
				`;
				hoveredLane.appendChild(rowDropIndicator);

				if (String(pendingStreamId) !== String(originalCardBackup.workstream_id)) {
					hoveredLane.style.outline = "2px dashed #007bff";
					const targetStream = (cachedStreams || []).find(s => String(s.id) === String(pendingStreamId));
					if (targetStream) streamHint = `  |  📂 ${targetStream.title} (Row ${hoveredRow + 1})`;
				} else {
					streamHint = `  |  Row ${hoveredRow + 1}`;
				}
			}

			floatingHUD.innerText = `${liveStart.format('YYYY-MM-DD')} ➔ ${liveEnd.format('YYYY-MM-DD')}${streamHint}`;
		}

		async function onMouseUp() {
			document.removeEventListener('mousemove', onMouseMove);
			document.removeEventListener('mouseup', onMouseUp);
			clearLaneHighlights();
			cardEl.style.transform = '';

			if (floatingHUD && floatingHUD.parentNode) {
				floatingHUD.parentNode.removeChild(floatingHUD);
			}

			if (!hasDragged) {
				return;
			}

			const previousStreamId = originalCardBackup ? originalCardBackup.workstream_id : card.workstream_id;
			if (targetLaneEl && pendingStreamId) {
				card.workstream_id = pendingStreamId;
			}
			if (pendingRowIndex !== null && !isNaN(pendingRowIndex)) {
				card.roadmap_row = pendingRowIndex;
			}

			// Optimistic micro-refresh: update ONLY the affected 1-2 swimlanes immediately
			resetRoadmapSelectionState();
			refreshWorkstreamLanes([previousStreamId, card.workstream_id]);

			await saveRoadmapCardModifications(card, {
				keepSelected: false,
				skipRender: true,
				previousStreamId,
				revertBackup: originalCardBackup ? { ...originalCardBackup } : null
			});
		}

		document.addEventListener('mousemove', onMouseMove);
		document.addEventListener('mouseup', onMouseUp);
	});
}

// Global cancellation and cleanup state helper function
function OLD_resetRoadmapSelectionState() {
	if (selectedRoadmapCardElement) {
		selectedRoadmapCardElement.style.boxShadow = "";
		selectedRoadmapCardElement.style.zIndex = "10";
	}
	selectedRoadmapCardElement = null;
	activeTargetCard = null;
}

function resetRoadmapSelectionState() {
	if (selectedRoadmapCardElement) {
		selectedRoadmapCardElement.style.boxShadow = "";
		selectedRoadmapCardElement.style.zIndex = "10";
	}
	selectedRoadmapCardElement = null;
	activeTargetCard = null;
	window.removeEventListener('keydown', handleRoadmapKeyboardEvents);

	// RESET BANNER: Bring look back to original guidance text format
	const banner = document.getElementById('gantt-instruction-banner');
	const text = document.getElementById('gantt-instruction-text');
	if (banner && text) {
		banner.style.background = "#f8f9fa"; 
		banner.style.borderColor = "#dee2e6";
		text.innerHTML = "💡 Drag cards horizontally for dates or vertically across workstreams";
		text.style.color = "#495057";
	}
}

function handleRoadmapKeyboardEvents(e) {
	if (!selectedRoadmapCardElement || !activeTargetCard) return;
	const currentLeft = parseInt(selectedRoadmapCardElement.style.left) || 0;
	const cardObj = activeTargetCard;
	const parentEl = selectedRoadmapCardElement.parentElement;
	const totalDays = Math.max(1, timelineEnd.diff(timelineStart, 'day') + 1);
	const totalPixels = (parentEl && parentEl.clientWidth) || 800;
	const offsetShift = Math.max(4, Math.round(totalPixels / totalDays));

	if (e.key === "ArrowLeft") {
		e.preventDefault();
		selectedRoadmapCardElement.style.left = `${Math.max(0, currentLeft - offsetShift)}px`;
		syncCardKeyboardDates(cardObj);
	} else if (e.key === "ArrowRight") {
		e.preventDefault();
		selectedRoadmapCardElement.style.left = `${currentLeft + offsetShift}px`;
		syncCardKeyboardDates(cardObj);
	} else if (e.key === "ArrowUp") {
		e.preventDefault();
		moveSelectedCardVertically(cardObj, -1);
	} else if (e.key === "ArrowDown") {
		e.preventDefault();
		moveSelectedCardVertically(cardObj, 1);
	} else if (e.key === "Escape") {
		e.preventDefault();
		cancelRoadmapCardModifications(cardObj);
	} else if (e.key === "Enter") {
		e.preventDefault();
		saveRoadmapCardModifications(cardObj);
	}
}

function hasRowOverlapInStream(streamId, targetRow, cardObj) {
	const laneEl = document.querySelector(`.roadmap-drop-lane[data-stream-id="${CSS.escape(String(streamId))}"]`);
	const start = dayjs(cardObj.start_date);
	const end = dayjs(cardObj.deadline);
	if (!laneEl) return false;

	const rowCards = laneEl.querySelectorAll(`.roadmap-card-segment[data-slot-index="${targetRow}"]`);
	for (const el of rowCards) {
		const otherId = el.getAttribute('data-card-id');
		if (String(otherId) === String(cardObj.id)) continue;
		const otherCard = (cachedCards || []).find(c => String(c.id) === String(otherId));
		if (!otherCard || !otherCard.start_date || !otherCard.deadline) continue;
		const oStart = dayjs(otherCard.start_date);
		const oEnd = dayjs(otherCard.deadline);
		if (!(end.isBefore(oStart, 'day') || start.isAfter(oEnd, 'day'))) {
			return true;
		}
	}
	return false;
}

function moveSelectedCardVertically(cardObj, direction) {
	if (!selectedRoadmapCardElement || !cardObj) return;
	const prevStreamId = String(cardObj.workstream_id || '');
	const prevRow = cardObj.roadmap_row;
	const currentLaneEl = selectedRoadmapCardElement.parentElement;
	const currentRowCount = currentLaneEl ? (parseInt(currentLaneEl.getAttribute('data-row-count')) || 1) : 1;
	const currentRow = parseInt(selectedRoadmapCardElement.getAttribute('data-slot-index')) || 0;

	let targetStreamId = prevStreamId;
	let targetRow = null;

	if (direction < 0) {
		for (let r = currentRow - 1; r >= 0; r--) {
			if (!hasRowOverlapInStream(prevStreamId, r, cardObj)) {
				targetRow = r;
				break;
			}
		}
		if (targetRow === null) {
			const streamIdx = (cachedStreams || []).findIndex(s => String(s.id) === prevStreamId);
			if (streamIdx > 0) {
				targetStreamId = String(cachedStreams[streamIdx - 1].id);
				const nextLaneEl = document.querySelector(`.roadmap-drop-lane[data-stream-id="${CSS.escape(targetStreamId)}"]`);
				const nextRowCount = nextLaneEl ? (parseInt(nextLaneEl.getAttribute('data-row-count')) || 1) : 1;
				for (let r = nextRowCount - 1; r >= 0; r--) {
					if (!hasRowOverlapInStream(targetStreamId, r, cardObj)) {
						targetRow = r;
						break;
					}
				}
				if (targetRow === null) targetRow = nextRowCount;
			}
		}
	} else {
		for (let r = currentRow + 1; r < currentRowCount; r++) {
			if (!hasRowOverlapInStream(prevStreamId, r, cardObj)) {
				targetRow = r;
				break;
			}
		}
		if (targetRow === null) {
			const streamIdx = (cachedStreams || []).findIndex(s => String(s.id) === prevStreamId);
			if (streamIdx >= 0 && streamIdx < cachedStreams.length - 1) {
				targetStreamId = String(cachedStreams[streamIdx + 1].id);
				const nextLaneEl = document.querySelector(`.roadmap-drop-lane[data-stream-id="${CSS.escape(targetStreamId)}"]`);
				const nextRowCount = nextLaneEl ? (parseInt(nextLaneEl.getAttribute('data-row-count')) || 1) : 1;
				for (let r = 0; r <= nextRowCount; r++) {
					if (!hasRowOverlapInStream(targetStreamId, r, cardObj)) {
						targetRow = r;
						break;
					}
				}
			}
		}
	}

	if (targetRow === null || (targetStreamId === prevStreamId && targetRow === prevRow && targetRow === currentRow)) {
		return;
	}

	cardObj.workstream_id = targetStreamId;
	cardObj.roadmap_row = targetRow;

	refreshWorkstreamLanes([prevStreamId, targetStreamId]);
	const reRenderedEl = document.querySelector(`.roadmap-card-segment[data-card-id="${CSS.escape(String(cardObj.id))}"]`);
	if (reRenderedEl) {
		selectedRoadmapCardElement = reRenderedEl;
		activeTargetCard = cardObj;
		reRenderedEl.style.zIndex = "1000";
		reRenderedEl.style.boxShadow = "0 0 0 3px #007bff";
		ensureCardVisibleInViewport(reRenderedEl);
	}

	if (keyboardSaveTimer) clearTimeout(keyboardSaveTimer);
	keyboardSaveTimer = setTimeout(() => {
		saveRoadmapCardModifications(cardObj, { keepSelected: true, skipRender: true, previousStreamId: prevStreamId });
	}, 350);
}

function ensureCardVisibleInViewport(cardEl) {
	const scrollContainer = document.getElementById('roadmap-scroll-canvas');
	if (!scrollContainer || !cardEl) return;

	const headerEl = document.querySelector('.roadmap-calendar-header');
	const containerRect = scrollContainer.getBoundingClientRect();
	const topSafeEdge = headerEl ? headerEl.getBoundingClientRect().bottom : containerRect.top;
	const cardRect = cardEl.getBoundingClientRect();

	if (cardRect.top < topSafeEdge + 8) {
		scrollContainer.scrollTop -= (topSafeEdge + 8 - cardRect.top);
	} else if (cardRect.bottom > containerRect.bottom - 8) {
		scrollContainer.scrollTop += (cardRect.bottom - (containerRect.bottom - 8));
	}
}

function syncCardKeyboardDates(cardObj) {
	if (!selectedRoadmapCardElement) return;
	const parentEl = selectedRoadmapCardElement.parentElement;
	const cellWidth = parseInt(document.getElementById('roadmap-scale-multiplier')?.getAttribute('data-cell-width')) || 160;
	const totalDays = Math.max(1, timelineEnd.diff(timelineStart, 'day') + 1);
	const totalPixels = (parentEl && parentEl.clientWidth) || (totalDays * (cellWidth / 30));
	const currentLeft = Math.max(0, parseInt(selectedRoadmapCardElement.style.left) || 0);
	const durDays = (originalCardBackup && originalCardBackup.start_date && originalCardBackup.deadline)
		? Math.max(0, dayjs(originalCardBackup.deadline).diff(dayjs(originalCardBackup.start_date), 'day'))
		: Math.max(0, dayjs(cardObj.deadline).diff(dayjs(cardObj.start_date), 'day'));

	const liveStart = timelineStart.add(Math.round((currentLeft / totalPixels) * totalDays), 'day');
	const liveEnd = liveStart.add(durDays, 'day');

	cardObj.start_date = liveStart.format('YYYY-MM-DD');
	cardObj.deadline = liveEnd.format('YYYY-MM-DD');

	const bannerText = document.getElementById('gantt-instruction-text');
	if (bannerText) {
		bannerText.innerHTML = `💡 <strong>${cardObj.start_date} ➔ ${cardObj.deadline}</strong> — Auto-saving... (Escape to revert)`;
	}
	if (keyboardSaveTimer) clearTimeout(keyboardSaveTimer);
	keyboardSaveTimer = setTimeout(() => {
		saveRoadmapCardModifications(cardObj, { keepSelected: true });
	}, 350);
}

function resetActiveCardState() {
	resetRoadmapSelectionState();
}

async function cancelRoadmapCardModifications(cardObj) {
	if (!activeTargetCard || !originalCardBackup) return;
	if (keyboardSaveTimer) clearTimeout(keyboardSaveTimer);
	const wasModified = cardObj.start_date !== originalCardBackup.start_date ||
		cardObj.deadline !== originalCardBackup.deadline ||
		String(cardObj.workstream_id || '') !== String(originalCardBackup.workstream_id || '') ||
		cardObj.roadmap_row !== originalCardBackup.roadmap_row;

	cardObj.start_date = originalCardBackup.start_date;
	cardObj.deadline = originalCardBackup.deadline;
	cardObj.workstream_id = originalCardBackup.workstream_id;
	cardObj.roadmap_row = originalCardBackup.roadmap_row;

	if (wasModified) {
		await saveRoadmapCardModifications(cardObj, { keepSelected: false });
	} else {
		resetRoadmapSelectionState();
		renderRoadmapView();
	}
}

async function saveRoadmapCardModifications(cardObj, options = {}) {
	if (!cardObj) return;
	const boardDir = window.APP_CONFIG.boardDir;
	const affectedStreams = [options.previousStreamId, cardObj.workstream_id];
	
	// Call the backend endpoint to persist updates
	try {
		const res = await fetch(`/api/card/update_roadmap/${encodeURIComponent(boardDir)}/${encodeURIComponent(cardObj.listDir)}/${encodeURIComponent(cardObj.id)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				start_date: cardObj.start_date,
				deadline: cardObj.deadline,
				workstream_id: cardObj.workstream_id,
				roadmap_row: cardObj.roadmap_row
			})
		}).then(r => r.json());
		
		if (res.status === "success") {
			const mainDomNode = document.getElementById(`card-${cardObj.id}`);
			if (mainDomNode) {
				mainDomNode.setAttribute('data-start-date', cardObj.start_date);
				mainDomNode.setAttribute('data-deadline', cardObj.deadline);
				mainDomNode.setAttribute('data-workstream-id', cardObj.workstream_id);
				mainDomNode.setAttribute('data-roadmap-row', (cardObj.roadmap_row !== null && cardObj.roadmap_row !== undefined) ? String(cardObj.roadmap_row) : '');
			}
			if (options.skipRender) return;

			if (options.keepSelected) {
				refreshWorkstreamLanes(affectedStreams);
				const reRenderedEl = document.querySelector(`.roadmap-card-segment[data-card-id="${CSS.escape(String(cardObj.id))}"]`);
				if (reRenderedEl) {
					selectedRoadmapCardElement = reRenderedEl;
					activeTargetCard = cardObj;
					reRenderedEl.style.zIndex = "1000";
					reRenderedEl.style.boxShadow = "0 0 0 3px #007bff";
				}
			} else {
				resetRoadmapSelectionState();
				refreshWorkstreamLanes(affectedStreams);
			}
		} else {
			if (options.revertBackup) {
				Object.assign(cardObj, options.revertBackup);
				refreshWorkstreamLanes(affectedStreams);
			}
			showInlineToast("Error syncing data attributes: " + res.message, "error");
		}
	} catch(err) {
		console.error(err);
		if (options.revertBackup) {
			Object.assign(cardObj, options.revertBackup);
			refreshWorkstreamLanes(affectedStreams);
		}
	}
}

function openScheduleModal(cardId, streamId) {
	document.getElementById('schedule-card-id').value = cardId;
	document.getElementById('schedule-stream-id').value = streamId;
	document.getElementById('schedule-start-date').value = dayjs().format('YYYY-MM-DD');
	document.getElementById('schedule-end-date').value = dayjs().add(7, 'day').format('YYYY-MM-DD');
	document.getElementById('roadmap-schedule-modal').style.display = 'flex';
}

function closeScheduleModal() { document.getElementById('roadmap-schedule-modal').style.display = 'none'; }

async function saveScheduleModalValues() {
	const cardId = document.getElementById('schedule-card-id').value;
	const streamId = document.getElementById('schedule-stream-id').value;
	const startDate = document.getElementById('schedule-start-date').value;
	const endDate = document.getElementById('schedule-end-date').value;
	
	if (!startDate || !endDate) { showInlineToast("Start and end dates are required.", "warning"); return; }
	
	const cardObj = cachedCards.find(c => c.id === cardId);
	const boardDir = window.APP_CONFIG.boardDir;
	const prevStreamId = cardObj ? cardObj.workstream_id : null;
	
	try {
		const res = await fetch(`/api/card/update_roadmap/${encodeURIComponent(boardDir)}/${encodeURIComponent(cardObj.listDir)}/${encodeURIComponent(cardId)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ workstream_id: streamId, start_date: startDate, deadline: endDate })
		}).then(r => r.json());
		
		if (res.status === "success") {
			cardObj.workstream_id = streamId;
			cardObj.start_date = startDate;
			cardObj.deadline = endDate;
			
			const rootNode = document.getElementById(`card-${cardId}`);
			if (rootNode) {
				rootNode.setAttribute('data-workstream-id', streamId);
				rootNode.setAttribute('data-start-date', startDate);
				rootNode.setAttribute('data-deadline', endDate);
			}
			closeScheduleModal();
			refreshWorkstreamLanes([prevStreamId, streamId]);
			renderUnassignedSidebar();
		} else { showInlineToast("Error saving properties: " + res.message, "error"); }
	} catch(err) { console.error(err); }
}

// Zoom functions
function handleRoadmapZoomChange(val) {
	// If the user manually touches the zoom slider, deactivate Auto-Fit sizing
	isRoadmapAutoFitActive = false;
	const indicator = document.getElementById('autofit-indicator');
	if (indicator) indicator.style.background = '#dc3545'; // Set indicator to red (Off)
	
	roadmapZoomMultiplier = ROADMAP_ZOOM_MULTIPLIERS[val] || 1;
	const label = document.getElementById('roadmap-zoom-label');
	if (label) label.innerText = `${roadmapZoomMultiplier}x`;
	
	localStorage.setItem('roadmap_custom_zoom_slider', val);
	localStorage.setItem('roadmap_custom_zoom', roadmapZoomMultiplier);
	localStorage.setItem('roadmap_autofit_active', 'false');

	// Rerender the active roadmap surface view with new geometric dimensions
	renderRoadmapView();
}

function toggleRoadmapAutoFit() {
	isRoadmapAutoFitActive = !isRoadmapAutoFitActive;
	const indicator = document.getElementById('autofit-indicator');
	
	if (isRoadmapAutoFitActive) {
		if (indicator) indicator.style.background = '#28a745'; // Green (On)
		// Reset slider tracking values back to initial baseline defaults
		const slider = document.getElementById('roadmap-zoom-slider');
		if (slider) slider.value = 1;
		const label = document.getElementById('roadmap-zoom-label');
		if (label) label.innerText = '1x';
		roadmapZoomMultiplier = 1;
		localStorage.setItem('roadmap_custom_zoom_slider', '1');
		localStorage.setItem('roadmap_custom_zoom', 1);
		localStorage.setItem('roadmap_autofit_active', 'true');
	} else {
		if (indicator) indicator.style.background = '#dc3545'; // Red (Off)
		localStorage.setItem('roadmap_autofit_active', 'false');
	}
	
	renderRoadmapView();
}

// --------------------------------------------
// ---- END Roadmap View Interaction Layer ----
// --------------------------------------------