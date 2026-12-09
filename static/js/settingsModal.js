// ----------------------------------------
// ---- START Settings modal functions ----
// ----------------------------------------

// Code embeded into HTML file uses "{{ board_dir }}"
// Code in external library uses window.APP_CONFIG.boardDir

function colorToRgba(colorStr, alpha) {
	if (!colorStr) return `rgba(255,255,255,${alpha})`;
	let c = colorStr.trim();
	if (c.startsWith('#')) {
		c = c.slice(1);
		if (c.length === 3) c = c.split('').map(x => x + x).join('');
		if (c.length === 6) {
			const num = parseInt(c, 16);
			const r = (num >> 16) & 255;
			const g = (num >> 8) & 255;
			const b = num & 255;
			return `rgba(${r}, ${g}, ${b}, ${alpha})`;
		}
	} else if (c.startsWith('rgb')) {
		const match = c.match(/\d+/g);
		if (match && match.length >= 3) {
			return `rgba(${match[0]}, ${match[1]}, ${match[2]}, ${alpha})`;
		}
	}
	return c;
}

// Save board settings
function saveBoardSettings() {
	const pixels = document.getElementById('line-limit-input').value;
	const epicColor = document.getElementById('epic-color-input').value;
	const epicAutoEnabled = document.getElementById('epic-auto-check').checked;
	const epicThreshold = document.getElementById('epic-threshold-input').value;
	const autoStackCheck = document.getElementById('auto-stack-check');
	const autoStack = autoCheckVal(autoStackCheck);
	const hideCardIdsCheck = document.getElementById('hide-card-ids-check');
	const hideCardIds = autoCheckVal(hideCardIdsCheck);
	const canvasGap = document.getElementById('canvas-gap-input')?.value ?? 8;
	const canvasPaddingY = document.getElementById('canvas-padding-input')?.value ?? 2;
	const canvas2dEnabled = autoCheckVal(document.getElementById('canvas-2d-enabled-check'));
	const canvasGridCols = Math.max(2, Math.min(24, Number(document.getElementById('canvas-grid-cols-input')?.value ?? 10) || 10));
	const canvasGridRows = Math.max(1, Math.min(12, Number(document.getElementById('canvas-grid-rows-input')?.value ?? 3) || 3));
	const hideDepLines = autoCheckVal(document.getElementById('hide-dep-lines-check'));
	const depAssignedColor = document.getElementById('dep-assigned-color-input')?.value || '#0079bf';
	const depTargetColor = document.getElementById('dep-target-color-input')?.value || '#f59e0b';
	
	applyBoardSettings(pixels, epicColor, epicAutoEnabled, epicThreshold, autoStack, hideCardIds, canvasGap, canvasPaddingY, canvas2dEnabled, canvasGridCols, canvasGridRows, hideDepLines, depAssignedColor, depTargetColor);
	
	const boardDir = window.APP_CONFIG?.boardDir;
	if (boardDir) {
		fetch('/api/board/settings', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				board_dir: boardDir,
				settings: {
					card_height_limit: Number(pixels),
					epic_color: epicColor,
					epic_auto_enabled: Boolean(epicAutoEnabled),
					epic_threshold: Number(epicThreshold),
					auto_stack_dependencies: Boolean(autoStack),
					hide_card_ids: Boolean(hideCardIds),
					canvas_gap: Number(canvasGap),
					canvas_padding_y: Number(canvasPaddingY),
					canvas_2d_enabled: Boolean(canvas2dEnabled),
					canvas_grid_cols: canvasGridCols,
					canvas_grid_rows: canvasGridRows,
					hide_dependency_lines: Boolean(hideDepLines),
					dep_assigned_color: depAssignedColor,
					dep_target_color: depTargetColor
				}
			})
		}).catch(err => console.error("Failed to save board settings to metadata:", err));
	}

	document.getElementById('boardSettingsDlg').close();
}

function autoCheckVal(el) {
	return el ? el.checked : false;
}

// Save settings to local storage and apply dynamically
function applyBoardSettings(pixels, epicColor, autoEnabled, threshold, autoStack, hideCardIds, canvasGap, canvasPaddingY, canvas2dEnabled, canvasGridCols, canvasGridRows, hideDepLines, depAssignedColor, depTargetColor) {
	let styleTag = document.getElementById('dynamic-board-settings-style');
	if (!styleTag) {
		styleTag = document.createElement('style');
		styleTag.id = 'dynamic-board-settings-style';
		document.head.appendChild(styleTag);
	}
	
	const gapVal = (canvasGap !== undefined && canvasGap !== null && canvasGap !== '') ? Number(canvasGap) : 8;
	const padYVal = (canvasPaddingY !== undefined && canvasPaddingY !== null && canvasPaddingY !== '') ? Number(canvasPaddingY) : 2;
	const shouldHideIds = hideCardIds === true || hideCardIds === 'true';
	const is2dEnabled = canvas2dEnabled === true || canvas2dEnabled === 'true';
	const gridColsVal = Math.max(2, Math.min(24, Number(canvasGridCols) || 10));
	const gridRowsVal = Math.max(1, Math.min(12, Number(canvasGridRows) || 3));
	const shouldHideDepLines = hideDepLines === true || hideDepLines === 'true';
	const assignedCol = depAssignedColor || '#0079bf';
	const targetCol = depTargetColor || '#f59e0b';

	styleTag.innerHTML = `
		/* Card Height Logic */
		.card-content-snippet { 
			max-height: ${pixels}px !important; 
			overflow: hidden !important;
			display: block !important;
			position: relative;
			padding-bottom: 10px; 
		}
		.card-content-snippet::after {
			content: "";
			position: absolute;
			bottom: 0; left: 0; width: 100%; height: 15px; 
			background: linear-gradient(to bottom, rgba(255,255,255,0), rgba(255,255,255,0.9));
			pointer-events: none;
		}

		/* Epic Card Color & Dimming Fade Logic */
		.card.is-epic {
			background-color: ${epicColor} !important;
		}
		.card.is-epic .card-content-snippet::after {
			background: linear-gradient(to bottom, ${colorToRgba(epicColor, 0)}, ${colorToRgba(epicColor, 0.95)}) !important;
		}

		/* Canvas Spacing & Margins */
		.canvas {
			gap: ${gapVal}px !important;
			padding-top: ${padYVal}px !important;
			padding-bottom: ${padYVal}px !important;
		}

		/* Hide Card IDs */
		${shouldHideIds ? '.card-id { display: none !important; }' : ''}

		/* Hide Dependency Lines */
		${shouldHideDepLines ? '#dependency-lines { display: none !important; }' : ''}

		/* Dependency Border Indicators */
		.card.has-dependencies {
			border-left: 8px solid ${assignedCol} !important;
		}
		.card.is-dependency-target {
			border-right: 8px solid ${targetCol} !important;
		}
	`;

	const boardKeyPrefix = (window.APP_CONFIG && window.APP_CONFIG.boardDir) ? `${window.APP_CONFIG.boardDir}_` : '';
	if (!window.APP_CONFIG) window.APP_CONFIG = {};
	window.APP_CONFIG.boardSettings = {
		card_height_limit: Number(pixels),
		epic_color: epicColor,
		epic_auto_enabled: Boolean(autoEnabled),
		epic_threshold: Number(threshold),
		auto_stack_dependencies: Boolean(autoStack),
		hide_card_ids: shouldHideIds,
		canvas_gap: gapVal,
		canvas_padding_y: padYVal,
		canvas_2d_enabled: is2dEnabled,
		canvas_grid_cols: gridColsVal,
		canvas_grid_rows: gridRowsVal,
		hide_dependency_lines: shouldHideDepLines,
		dep_assigned_color: assignedCol,
		dep_target_color: targetCol
	};

	if (typeof window.updateDependencyBorderIndicators === 'function') {
		window.updateDependencyBorderIndicators();
	}

	const canvasEl = document.getElementById('canvas');
	if (canvasEl) {
		const was2d = canvasEl.classList.contains('layout-grid');
		canvasEl.style.setProperty('--grid-cols', gridColsVal);
		canvasEl.style.setProperty('--grid-rows', gridRowsVal);
		if (is2dEnabled) {
			canvasEl.classList.add('layout-grid');
			if (typeof window.ensure2DGridPositions === 'function') {
				window.ensure2DGridPositions();
			}
		} else {
			canvasEl.classList.remove('layout-grid');
		}
		if (was2d !== is2dEnabled && typeof window.initBoardInteractivity === 'function') {
			window.initBoardInteractivity();
		}
	}

	// Save to localStorage (board-specific and legacy fallback)
	localStorage.setItem(`${boardKeyPrefix}board_card_height_limit`, pixels);
	localStorage.setItem('board_card_height_limit', pixels);
	localStorage.setItem(`${boardKeyPrefix}board_epic_color`, epicColor);
	localStorage.setItem('board_epic_color', epicColor);
	localStorage.setItem(`${boardKeyPrefix}board_epic_auto_enabled`, autoEnabled);
	localStorage.setItem('board_epic_auto_enabled', autoEnabled);
	localStorage.setItem(`${boardKeyPrefix}board_epic_threshold`, threshold);
	localStorage.setItem('board_epic_threshold', threshold);
	if (autoStack !== undefined) {
		localStorage.setItem(`${boardKeyPrefix}board_auto_stack_dependencies`, autoStack);
		localStorage.setItem('board_auto_stack_dependencies', autoStack);
		if (typeof applyAutoStackSetting === 'function') {
			applyAutoStackSetting(autoStack);
		}
	}
	if (hideCardIds !== undefined) {
		localStorage.setItem(`${boardKeyPrefix}board_hide_card_ids`, shouldHideIds);
		localStorage.setItem('board_hide_card_ids', shouldHideIds);
	}
	if (canvasGap !== undefined) {
		localStorage.setItem(`${boardKeyPrefix}board_canvas_gap`, gapVal);
		localStorage.setItem('board_canvas_gap', gapVal);
	}
	if (canvasPaddingY !== undefined) {
		localStorage.setItem(`${boardKeyPrefix}board_canvas_padding_y`, padYVal);
		localStorage.setItem('board_canvas_padding_y', padYVal);
	}

	// Update continuous board gradient span if active
	if (typeof window.updateBoardGradientSpan === 'function') {
		window.updateBoardGradientSpan();
	}

	// CRITICAL: Redraw lines immediately because card heights or list positions changed!
	if (typeof drawDependencies === 'function') {
		// Use a tiny timeout to let the browser finish the CSS reflow
		setTimeout(drawDependencies, 50);
	}
}

// Identify and apply left/right border indicators for dependency relationships
window.updateDependencyBorderIndicators = function() {
	const cards = Array.from(document.querySelectorAll('.card'));
	const targetIds = new Set();

	cards.forEach(card => {
		const deps = (card.getAttribute('data-deps') || '').trim();
		if (deps) {
			deps.split(',').forEach(id => {
				const clean = id.trim();
				if (clean) targetIds.add(clean);
			});
		}
	});

	cards.forEach(card => {
		const cardId = card.getAttribute('data-id');
		const hasDeps = Boolean((card.getAttribute('data-deps') || '').trim());
		const isTarget = Boolean(cardId && targetIds.has(cardId));
		card.classList.toggle('has-dependencies', hasDeps);
		card.classList.toggle('is-dependency-target', isTarget);
	});
};

// Identify and re-color cards when the color setting is modified (optionally scoped to one card or container)
async function identifyAndColorEpicCards(scopeEl) {
	try {
		let epicId = window._epicTagId || null;
		if (!epicId && typeof globalTags !== 'undefined' && globalTags && Array.isArray(globalTags.categories)) {
			globalTags.categories.forEach(cat => {
				(cat.tags || []).forEach(tag => {
					if (tag.name === 'Epic') epicId = tag.id;
				});
			});
		}
		if (!epicId) {
			const bDir = (window.APP_CONFIG && window.APP_CONFIG.boardDir) ? String(window.APP_CONFIG.boardDir) : '';
			const response = await fetch(bDir ? `/api/tags/get?board_dir=${encodeURIComponent(bDir)}` : '/api/tags/get');
			const data = await response.json();
			(data.categories || []).forEach(cat => {
				(cat.tags || []).forEach(tag => {
					if (tag.name === 'Epic') epicId = tag.id;
				});
			});
		}
		if (!epicId) return;
		window._epicTagId = epicId;

		const cards = (scopeEl && scopeEl.classList && scopeEl.classList.contains('card'))
			? [scopeEl]
			: (scopeEl || document).querySelectorAll('.card');
		cards.forEach(card => {
			const labels = card.getAttribute('data-labels') || '';
			if (labels.split(',').includes(epicId)) {
				card.classList.add('is-epic');
			} else {
				card.classList.remove('is-epic');
			}
		});
	} catch (e) {
		console.error("Failed to fetch tags for Epic coloring", e);
	}
}

// --------------------------------------
// ---- END Settings modal functions ----
// --------------------------------------
