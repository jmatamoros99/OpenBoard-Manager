// Re-draw whenever the window is resized or a card is moved
window.addEventListener('resize', drawDependencies);
// If you have a 'drop' or 'save' function, call drawDependencies() at the end of it.

// Enable horizontal mouse-wheel scrolling on .header when it overflows
function setupHeaderWheelScroll() {
	const headerEl = document.querySelector('.header');
	if (headerEl) {
		headerEl.addEventListener('wheel', (e) => {
			if (e.deltaY !== 0 && headerEl.scrollWidth > headerEl.clientWidth) {
				e.preventDefault();
				headerEl.scrollLeft += e.deltaY;
			}
		}, { passive: false });
	}
}
if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', setupHeaderWheelScroll);
} else {
	setupHeaderWheelScroll();
}

window.onload = async () => {
	// 1. These are now safe because the DOM is fully loaded
	const canvasEl = document.getElementById('canvas');
	if (canvasEl) {
		canvasEl.addEventListener('scroll', drawDependencies);
	}

	// 2. If you want lines to redraw when individual lists scroll:
	document.querySelectorAll('.card-slot').forEach(slot => {
		slot.addEventListener('scroll', drawDependencies);
	});

	// 3. Load global tags when the page loads
	await loadGlobalTags();
	// 4. Color tag pills
	colorizeCardPills();
	// 5. Wrap drawDependencies in a small timeout
	// This ensures the cards are fully positioned in the DOM before we measure them
	setTimeout(() => {
		console.log("Drawing dependencies on load...");
		drawDependencies();
	}, 200); 
};

document.addEventListener('DOMContentLoaded', () => {
	/// 1. Retrieve all values (prioritize .board_metadata.md settings, then localStorage, then defaults)
	const serverSettings = (window.APP_CONFIG && window.APP_CONFIG.boardSettings) ? window.APP_CONFIG.boardSettings : {};
	const boardKeyPrefix = (window.APP_CONFIG && window.APP_CONFIG.boardDir) ? `${window.APP_CONFIG.boardDir}_` : '';

	const savedHeight = serverSettings.card_height_limit ?? localStorage.getItem(`${boardKeyPrefix}board_card_height_limit`) ?? localStorage.getItem('board_card_height_limit') ?? 120;
	const savedColor = serverSettings.epic_color ?? localStorage.getItem(`${boardKeyPrefix}board_epic_color`) ?? localStorage.getItem('board_epic_color') ?? '#FFF9C4';
	const savedAuto = serverSettings.epic_auto_enabled ?? (localStorage.getItem(`${boardKeyPrefix}board_epic_auto_enabled`) !== null ? localStorage.getItem(`${boardKeyPrefix}board_epic_auto_enabled`) !== 'false' : localStorage.getItem('board_epic_auto_enabled') !== 'false');
	const savedThreshold = serverSettings.epic_threshold ?? localStorage.getItem(`${boardKeyPrefix}board_epic_threshold`) ?? localStorage.getItem('board_epic_threshold') ?? 2;
	const savedAutoStack = serverSettings.auto_stack_dependencies ?? (localStorage.getItem(`${boardKeyPrefix}board_auto_stack_dependencies`) === 'true' || localStorage.getItem('board_auto_stack_dependencies') === 'true');
	const savedHideCardIds = serverSettings.hide_card_ids ?? (localStorage.getItem(`${boardKeyPrefix}board_hide_card_ids`) === 'true' || localStorage.getItem('board_hide_card_ids') === 'true');
	
	let rawGap = serverSettings.canvas_gap ?? localStorage.getItem(`${boardKeyPrefix}board_canvas_gap`) ?? localStorage.getItem('board_canvas_gap');
	if (rawGap === null || rawGap === '24') rawGap = 8;
	const savedCanvasGap = Number(rawGap);

	let rawPadY = serverSettings.canvas_padding_y ?? localStorage.getItem(`${boardKeyPrefix}board_canvas_padding_y`) ?? localStorage.getItem('board_canvas_padding_y');
	if (rawPadY === null || rawPadY === '16') rawPadY = 2;
	const savedCanvasPaddingY = Number(rawPadY);

	const saved2dEnabled = Boolean(serverSettings.canvas_2d_enabled);
	const savedGridCols = Number(serverSettings.canvas_grid_cols) || 10;
	const savedGridRows = Number(serverSettings.canvas_grid_rows) || 3;
	const savedHideDepLines = Boolean(serverSettings.hide_dependency_lines);
	const savedDepAssignedColor = serverSettings.dep_assigned_color || '#0079bf';
	const savedDepTargetColor = serverSettings.dep_target_color || '#f59e0b';

	// 2. Sync Settings UI Inputs
	const heightInput = document.getElementById('line-limit-input');
	const colorInput = document.getElementById('epic-color-input');
	const autoCheck = document.getElementById('epic-auto-check');
	const thresholdInput = document.getElementById('epic-threshold-input');
	const autoStackCheck = document.getElementById('auto-stack-check');
	const hideCardIdsCheck = document.getElementById('hide-card-ids-check');
	const canvasGapInput = document.getElementById('canvas-gap-input');
	const canvasPaddingInput = document.getElementById('canvas-padding-input');
	const canvas2dCheck = document.getElementById('canvas-2d-enabled-check');
	const canvas2dGridOpts = document.getElementById('canvas-2d-grid-options');
	const gridColsInput = document.getElementById('canvas-grid-cols-input');
	const gridRowsInput = document.getElementById('canvas-grid-rows-input');
	const hideDepLinesCheck = document.getElementById('hide-dep-lines-check');
	const depAssignedColorInput = document.getElementById('dep-assigned-color-input');
	const depTargetColorInput = document.getElementById('dep-target-color-input');
	
	// 3. Pass arguments to the apply function
	if(heightInput) heightInput.value = savedHeight;
	if(colorInput) colorInput.value = savedColor;
	if(autoCheck) autoCheck.checked = savedAuto;
	if(thresholdInput) thresholdInput.value = savedThreshold;
	if(autoStackCheck) autoStackCheck.checked = savedAutoStack;
	if(hideCardIdsCheck) hideCardIdsCheck.checked = savedHideCardIds;
	if(canvasGapInput) canvasGapInput.value = savedCanvasGap;
	if(canvasPaddingInput) canvasPaddingInput.value = savedCanvasPaddingY;
	if(canvas2dCheck) canvas2dCheck.checked = saved2dEnabled;
	if(canvas2dGridOpts) canvas2dGridOpts.style.display = saved2dEnabled ? 'flex' : 'none';
	if(gridColsInput) gridColsInput.value = savedGridCols;
	if(gridRowsInput) gridRowsInput.value = savedGridRows;
	if(hideDepLinesCheck) hideDepLinesCheck.checked = savedHideDepLines;
	if(depAssignedColorInput) depAssignedColorInput.value = savedDepAssignedColor;
	if(depTargetColorInput) depTargetColorInput.value = savedDepTargetColor;
	
	// 4. Resolve IDs to find Epic cards and color them, and initialize card stacking
	applyBoardSettings(savedHeight, savedColor, savedAuto, savedThreshold, savedAutoStack, savedHideCardIds, savedCanvasGap, savedCanvasPaddingY, saved2dEnabled, savedGridCols, savedGridRows, savedHideDepLines, savedDepAssignedColor, savedDepTargetColor);
	identifyAndColorEpicCards();
	if (typeof initCardStacking === 'function') {
		initCardStacking();
	}
	
	// ========================================================
	// ADDED: ROADMAP TOOLBAR PERSISTENCE LISTENERS (Safeguarded)
	// ========================================================
	
	// A. "From" Date Picker Listener
	const startDatePicker = document.getElementById('roadmap-start-date');
	if (startDatePicker) {
		startDatePicker.addEventListener('change', function(e) {
			if (e.target.value) {
				localStorage.setItem('roadmap_custom_start_date', e.target.value);
				if (typeof renderRoadmapView === 'function') renderRoadmapView();
			}
		});
	}

	// B. "Scale View" Select Dropdown Listener
	const scaleSelectInput = document.getElementById('roadmap-scale-unit'); 
	if (scaleSelectInput) {
		scaleSelectInput.addEventListener('change', function(e) {
			if (e.target.value) {
				localStorage.setItem('roadmap_custom_scale', e.target.value);
				if (typeof scaleUnit !== 'undefined') scaleUnit = e.target.value; 
				if (typeof renderRoadmapView === 'function') renderRoadmapView();
			}
		});
	}

	// B2. NEW: "Scale Multiplier" Number Input Listener
	const scaleMultiplierInput = document.getElementById('roadmap-scale-multiplier');
	if (scaleMultiplierInput) {
		scaleMultiplierInput.addEventListener('change', function(e) {
			if (e.target.value) {
				localStorage.setItem('roadmap_custom_scale_multiplier', e.target.value);
				if (typeof scaleMultiplier !== 'undefined') scaleMultiplier = parseInt(e.target.value) || 4;
				if (typeof renderRoadmapView === 'function') renderRoadmapView();
			}
		});
	}

	// C. "Zoom" Slider Input Listener
	const zoomSliderInput = document.getElementById('roadmap-zoom-slider');
	if (zoomSliderInput) {
		zoomSliderInput.addEventListener('input', function(e) {
			if (typeof handleRoadmapZoomChange === 'function') {
				handleRoadmapZoomChange(e.target.value);
			}
		});
	}
	// ========================================================

});

// Logic to control canvas and scroll bar position during a screen Refresh

const canvas = document.getElementById('canvas');

// --- 1. Restore scroll positions when the page/content loads ---
window.addEventListener('load', () => {
	// Restore Canvas Horizontal Scroll
	const savedCanvasScroll = localStorage.getItem('boardScrollPos');
	if (savedCanvasScroll && canvas) {
		canvas.scrollLeft = savedCanvasScroll;
	}

	// Restore Individual Lists Vertical Scroll
	const savedListScrolls = localStorage.getItem('listsScrollPos');
	if (savedListScrolls) {
		try {
			const scrollPositions = JSON.parse(savedListScrolls);
			
			// Loop through all visible lists on the board
			document.querySelectorAll('.list').forEach(listElement => {
				const listId = listElement.id;
				// CRITICAL: .card-slot is the element that actually contains the scroll bar
				const cardSlot = listElement.querySelector('.card-slot');
				
				if (listId && cardSlot && scrollPositions[listId] !== undefined) {
					cardSlot.scrollTop = scrollPositions[listId];
				}
			});
		} catch (e) {
			console.error("Error parsing saved list scroll positions:", e);
		}
	}
});

// --- 2. Save canvas scroll position ---
if (canvas) {
	canvas.addEventListener('scroll', () => {
		localStorage.setItem('boardScrollPos', canvas.scrollLeft);
	});
}

// --- 3. Save individual list scroll positions using Event Delegation ---
if (canvas) {
	// Using 'true' captures events on their way down to the child container
	canvas.addEventListener('scroll', (event) => {
		const target = event.target;
		
		// CRITICAL: We check if the element being scrolled is a '.card-slot'
		if (target && target.classList && target.classList.contains('card-slot')) {
			const listElement = target.closest('.list');
			
			if (listElement && listElement.id) {
				const listId = listElement.id;
				let scrollPositions = {};
				
				try {
					const savedListScrolls = localStorage.getItem('listsScrollPos');
					if (savedListScrolls) {
						scrollPositions = JSON.parse(savedListScrolls) || {};
					}
				} catch (jsonErr) {
					scrollPositions = {};
				}
				
				// Track this list's vertical position
				scrollPositions[listId] = target.scrollTop;
				
				// Save back to localStorage
				localStorage.setItem('listsScrollPos', JSON.stringify(scrollPositions));
			}
		}
	}, true); 
}

// --- 4. Functions to move cards in the roadmap view with keyboard and mouse (Safeguarded)
window.addEventListener('keydown', function(e) {
	if (typeof selectedRoadmapCardElement === 'undefined' || !selectedRoadmapCardElement) return;
	if (typeof activeTargetCard === 'undefined' || !activeTargetCard) return;
	if (typeof dayjs === 'undefined') return;
	
	// Day calculation parameters
	const currentStart = dayjs(activeTargetCard.start_date);
	const currentEnd = dayjs(activeTargetCard.deadline);
	let dayShiftAmount = 0;

	// Trap Arrow Actions and Prevent Window/Scroll Bar translation overrides
	if (e.key === 'ArrowLeft') {
		e.preventDefault();
		dayShiftAmount = -1; // shift back 1 day
	} else if (e.key === 'ArrowRight') {
		e.preventDefault();
		dayShiftAmount = 1; // shift forward 1 day
	} else if (e.key === 'Enter') {
		e.preventDefault();
		if (typeof saveRoadmapCardModifications === 'function') {
			saveRoadmapCardModifications(activeTargetCard);
		}
		if (typeof resetRoadmapSelectionState === 'function') {
			resetRoadmapSelectionState();
		}
		return;
	} else if (e.key === 'Escape') {
		e.preventDefault();
		if (typeof originalCardBackup !== 'undefined' && originalCardBackup) {
			activeTargetCard.start_date = originalCardBackup.start_date;
			activeTargetCard.deadline = originalCardBackup.deadline;
		}
		if (typeof renderRoadmapView === 'function') renderRoadmapView();
		if (typeof resetRoadmapSelectionState === 'function') resetRoadmapSelectionState();
		return;
	}

	// Apply translation adjustments if arrows were pressed
	if (dayShiftAmount !== 0) {
		const updatedStart = currentStart.add(dayShiftAmount, 'day');
		const updatedEnd = currentEnd.add(dayShiftAmount, 'day');
		
		activeTargetCard.start_date = updatedStart.format('YYYY-MM-DD');
		activeTargetCard.deadline = updatedEnd.format('YYYY-MM-DD');
		
		// Instantly recalculate visual positioning styles based on new days array parameters
		const cellWidth = parseInt(document.getElementById('roadmap-scale-multiplier')?.getAttribute('data-cell-width')) || 160;
		if (typeof timelineStart !== 'undefined' && typeof timelineEnd !== 'undefined' && timelineStart && timelineEnd) {
			const totalDays = timelineEnd.diff(timelineStart, 'day') + 1;
			const totalPixels = selectedRoadmapCardElement.parentElement?.clientWidth || (totalDays * (cellWidth / 30));
			
			const startDiffDays = updatedStart.diff(timelineStart, 'day');
			const newLeftX = (startDiffDays / totalDays) * totalPixels;
			
			// Re-adjust style offsets live on the DOM tree without forcing complete workspace redraws
			selectedRoadmapCardElement.style.left = `${newLeftX}px`;
		}
		
		// Optional: Update the floating notification layout text inside banner if available
		const text = document.getElementById('gantt-instruction-text');
		if (text) {
			text.innerHTML = `⚠️ <strong>Moving:</strong> Current values: ${updatedStart.format('YYYY-MM-DD')} ➔ ${updatedEnd.format('YYYY-MM-DD')} — [Press Enter to Commit Changes]`;
		}
	}
});

// Also clear focus if the user clicks anywhere else blank on the canvas
document.addEventListener('click', function() {
	if (typeof selectedRoadmapCardElement !== 'undefined' && selectedRoadmapCardElement) {
		// Redraw to cancel unsaved state coordinates
		if (typeof renderRoadmapView === 'function') renderRoadmapView();
		if (typeof resetRoadmapSelectionState === 'function') resetRoadmapSelectionState();
	}
});