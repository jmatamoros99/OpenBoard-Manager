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
	
	applyBoardSettings(pixels, epicColor, epicAutoEnabled, epicThreshold, autoStack, hideCardIds, canvasGap, canvasPaddingY);
	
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
					canvas_padding_y: Number(canvasPaddingY)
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
function applyBoardSettings(pixels, epicColor, autoEnabled, threshold, autoStack, hideCardIds, canvasGap, canvasPaddingY) {
	let styleTag = document.getElementById('dynamic-board-settings-style');
	if (!styleTag) {
		styleTag = document.createElement('style');
		styleTag.id = 'dynamic-board-settings-style';
		document.head.appendChild(styleTag);
	}
	
	const gapVal = (canvasGap !== undefined && canvasGap !== null && canvasGap !== '') ? Number(canvasGap) : 8;
	const padYVal = (canvasPaddingY !== undefined && canvasPaddingY !== null && canvasPaddingY !== '') ? Number(canvasPaddingY) : 2;
	const shouldHideIds = hideCardIds === true || hideCardIds === 'true';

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
		canvas_padding_y: padYVal
	};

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

// Identify and re-color cards when the color setting is modified
async function identifyAndColorEpicCards() {
	try {
		const response = await fetch('/api/tags/get');
		const data = await response.json();
		let epicId = null;

		// Find the ID where name is "Epic"
		data.categories.forEach(cat => {
			cat.tags.forEach(tag => {
				if (tag.name === 'Epic') epicId = tag.id;
			});
		});

		if (!epicId) return;

		// Scan all cards and add class if they contain the Epic ID
		document.querySelectorAll('.card').forEach(card => {
			const labels = card.getAttribute('data-labels') || '';
			if (labels.split(',').includes(epicId)) {
				card.classList.add('is-epic');
			}
		});
	} catch (e) {
		console.error("Failed to fetch tags for Epic coloring", e);
	}
}

// --------------------------------------
// ---- END Settings modal functions ----
// --------------------------------------
