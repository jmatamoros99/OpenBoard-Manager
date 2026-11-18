// ----------------------------------------
// ---- START Settings modal functions ----
// ----------------------------------------

// Code embeded into HTML file uses "{{ board_dir }}"
// Code in external library uses window.APP_CONFIG.boardDir

// Save board settings
function saveBoardSettings() {
	const pixels = document.getElementById('line-limit-input').value;
	const epicColor = document.getElementById('epic-color-input').value;
	const epicAutoEnabled = document.getElementById('epic-auto-check').checked;
	const epicThreshold = document.getElementById('epic-threshold-input').value;
	const autoStackCheck = document.getElementById('auto-stack-check');
	const autoStack = autoCheckVal(autoStackCheck);
	
	applyBoardSettings(pixels, epicColor, epicAutoEnabled, epicThreshold, autoStack);
	document.getElementById('boardSettingsDlg').close();
}

function autoCheckVal(el) {
	return el ? el.checked : false;
}

// Save settings to local storage
function applyBoardSettings(pixels, epicColor, autoEnabled, threshold, autoStack) {
	let styleTag = document.getElementById('dynamic-board-settings-style');
	if (!styleTag) {
		styleTag = document.createElement('style');
		styleTag.id = 'dynamic-board-settings-style';
		document.head.appendChild(styleTag);
	}
	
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

		/* Epic Card Color Logic */
		.card.is-epic {
			background-color: ${epicColor} !important;
		}
	`;

	// Save all to localStorage
	localStorage.setItem('board_card_height_limit', pixels);
	localStorage.setItem('board_epic_color', epicColor);
	localStorage.setItem('board_epic_auto_enabled', autoEnabled);
	localStorage.setItem('board_epic_threshold', threshold);
	if (autoStack !== undefined) {
		localStorage.setItem('board_auto_stack_dependencies', autoStack);
		if (typeof applyAutoStackSetting === 'function') {
			applyAutoStackSetting(autoStack);
		}
	}
	// CRITICAL: Redraw lines immediately because card heights changed!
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
