// -----------------------------------------
// ---- START Card Edition functions ----
// -----------------------------------------

// Code embeded into HTML file uses "{{ board_dir }}"
// Code in external library uses window.APP_CONFIG.boardDir
// `/api/upload-file/{{ board_dir }}`  ==>> `/api/upload-file/${window.APP_CONFIG.boardDir}`

// --- Centralized Close Function ---
let _riskHintsCache = null;

async function getRiskHintsByTitle() {
	if (_riskHintsCache) return _riskHintsCache;
	try {
		const res = await fetch('/modules/risk_management/api/hints');
		const data = await res.json();
		if (data && data.status === 'ok' && data.hints_by_title) {
			_riskHintsCache = data.hints_by_title;
			return _riskHintsCache;
		}
	} catch (e) {
		console.warn('Could not load risk classification hints:', e);
	}
	return {};
}

const SWOT_QUADRANT_HINTS = {
	strengths: {
		label: '💪 Strengths (Internal · Helpful): ',
		text: 'What do we do better than alternatives? What unique skills, technology, assets, or relationships do we already have? (e.g., domain expertise, fast release cycle, loyal early adopters, low cost)'
	},
	weaknesses: {
		label: '⚠️ Weaknesses (Internal · Harmful): ',
		text: 'Where do we lose time, quality, or momentum? What skills, tools, or processes are missing or fragile? (e.g., technical debt, manual QA bottlenecks, complex onboarding, key-person dependency)'
	},
	opportunities: {
		label: '🚀 Opportunities (External · Helpful): ',
		text: 'What market trends, unmet user needs, new technologies, or partnerships can we leverage? (e.g., underserved niche, new AI/API capabilities, competitor gaps, integration partners)'
	},
	threats: {
		label: '🛡️ Threats (External · Harmful): ',
		text: 'What outside forces could block adoption, increase costs, or disrupt delivery? (e.g., strong competitors, third-party API/pricing changes, regulatory/privacy mandates, budget cuts)'
	}
};

const LEAN_CANVAS_HINTS = {
	'problem': { label: '🧩 Problem: ', text: 'List the top 1–3 acute customer problems and the existing alternatives they currently use (workarounds, spreadsheets, competitors).' },
	'solution': { label: '🧩 Solution: ', text: 'Define the smallest set of capabilities that directly address each identified problem—avoid over-specifying before validating.' },
	'key metrics': { label: '🧩 Key Metrics: ', text: 'Pick 2–4 actionable numbers measuring acquisition, activation, retention, or revenue (avoid vanity metrics).' },
	'unique value proposition': { label: '🧩 Unique Value Proposition: ', text: 'Write one clear, compelling sentence explaining why you are different and worth adopting—lead with the end benefit.' },
	'unfair advantage': { label: '🧩 Unfair Advantage: ', text: 'Identify what cannot be easily copied or bought by competitors (proprietary data, network effects, community, domain access, IP).' },
	'channels': { label: '🧩 Channels: ', text: 'List inbound and outbound pathways to reach, acquire, and deliver value to early customers.' },
	'customer segments': { label: '🧩 Customer Segments: ', text: 'Name your target users/buyers and your early adopters who feel the problem most acutely right now.' },
	'cost structure': { label: '🧩 Cost Structure: ', text: 'Capture major fixed and variable costs—engineering, hosting/APIs, support, and customer acquisition cost.' },
	'revenue streams': { label: '🧩 Revenue Streams: ', text: 'Describe your pricing model, price anchors, revenue sources, and expected lifetime value / gross margins.' },
	'brainstorming space': { label: '💡 Brainstorming Space: ', text: 'Capture raw ideas, hypotheses, and experiments here before placing them into a specific canvas block.' }
};

const BMC_HINTS = {
	'key partners': { label: '🏛️ Key Partners: ', text: 'Identify critical suppliers, technology/distribution alliances, and the key resources or activities you rely on them for.' },
	'key activities': { label: '🏛️ Key Activities: ', text: 'Focus on the core actions required to build and deliver your value proposition (engineering, compliance, onboarding, support).' },
	'key resources': { label: '🏛️ Key Resources: ', text: 'List essential physical, intellectual, human, and financial assets required to operate (IP/codebase, data, talent, brand).' },
	'value propositions': { label: '🏛️ Value Propositions: ', text: 'Define the bundle of products/services that solve customer problems or create measurable gains for each segment.' },
	'customer relationships': { label: '🏛️ Customer Relationships: ', text: 'Specify how you acquire, retain, and support each segment (self-service, dedicated assistance, community, automation).' },
	'channels': { label: '🏛️ Channels: ', text: 'Map how customers discover, evaluate, purchase, and receive your offering—plus post-delivery follow-up.' },
	'customer segments': { label: '🏛️ Customer Segments: ', text: 'Define the distinct customer groups or organizations you serve (enterprise vs. SMB, internal vs. external, multi-sided).' },
	'cost structure': { label: '🏛️ Cost Structure: ', text: 'List the largest cost drivers (fixed vs. variable, economies of scale) and whether the model is cost-driven or value-driven.' },
	'revenue streams': { label: '🏛️ Revenue Streams: ', text: 'Detail how each segment pays (subscriptions, licensing, transaction/usage fees) and their willingness to pay.' },
	'brainstorming space': { label: '💡 Brainstorming Space: ', text: 'Scratchpad for hypotheses, alternative business models, and open strategic questions before placing them into canvas blocks.' }
};

function resolveBoardListHint(listDir, hintMap) {
	const listEl = listDir ? document.querySelector(`.list[data-list-dir="${CSS.escape(listDir)}"], .list[data-dir="${CSS.escape(listDir)}"]`) : null;
	const raw = (listEl?.querySelector('.list-title, .expanded-header-content strong, h2, h3')?.textContent || listDir || '');
	const titleTxt = raw.toLowerCase().replace(/[-_]+/g, ' ');
	for (const key of Object.keys(hintMap)) {
		if (titleTxt.includes(key)) return hintMap[key];
	}
	return null;
}

async function updateRiskHintBanner(boardDir, cardTitle, cardHint, listDir = '') {
	const bar = document.getElementById('riskClassificationHintBar');
	const textEl = document.getElementById('riskClassificationHintText');
	const evBtn = document.getElementById('insertRiskEvidenceBtn');
	if (!bar || !textEl) return;

	const bStr = String(boardDir || '');
	let staticHint = null;
	if (bStr.endsWith('.swot_analysis')) staticHint = resolveBoardListHint(listDir, SWOT_QUADRANT_HINTS);
	else if (bStr.endsWith('.lean_canvas')) staticHint = resolveBoardListHint(listDir, LEAN_CANVAS_HINTS);
	else if (bStr.endsWith('.business_model_canvas')) staticHint = resolveBoardListHint(listDir, BMC_HINTS);

	if (bStr.endsWith('.swot_analysis') || bStr.endsWith('.lean_canvas') || bStr.endsWith('.business_model_canvas')) {
		if (!staticHint) {
			bar.style.display = 'none';
			return;
		}
		bar.style.display = 'flex';
		if (evBtn) evBtn.style.display = 'none';
		textEl.textContent = '';
		const strong = document.createElement('strong');
		strong.textContent = staticHint.label;
		textEl.appendChild(strong);
		textEl.appendChild(document.createTextNode(staticHint.text));
		return;
	}

	if (!bStr.endsWith('.risk_management')) {
		bar.style.display = 'none';
		return;
	}

	bar.style.display = 'flex';
	if (evBtn) evBtn.style.display = '';
	let hint = cardHint || '';
	if (!hint && cardTitle) {
		const map = await getRiskHintsByTitle();
		hint = map[String(cardTitle).trim().toLowerCase()] || '';
	}

	textEl.textContent = '';
	const strong = document.createElement('strong');
	strong.textContent = hint ? '💡 Signals to check: ' : '💡 Classification guide: ';
	textEl.appendChild(strong);
	textEl.appendChild(document.createTextNode(
		hint || 'Record objective facts, early signals, and past experience before scoring.'
	));
}

window.insertRiskEvidenceTemplate = function () {
	if (typeof quill === 'undefined' || !quill) return;
	const existing = (quill.getText() || '').toLowerCase();
	if (existing.includes('facts we know:') && existing.includes('signals we see:')) {
		quill.focus();
		return;
	}
	const tplHtml =
		'<p><br></p>' +
		'<p><strong>Facts we know:</strong></p><ul><li></li></ul>' +
		'<p><strong>Signals we see:</strong></p><ul><li></li></ul>' +
		'<p><strong>What we know by experience:</strong></p><ul><li></li></ul>';
	const endIdx = Math.max(0, quill.getLength() - 1);
	quill.clipboard.dangerouslyPasteHTML(endIdx, tplHtml, 'user');
	quill.focus();
};

function closeModal(updateHistory = true) {
	const dialog = document.getElementById('formDlg');
	if (dialog && dialog.open) {
		dialog.close();
	}

	if (dialog) {
		// Reset styles for the "ghosting" fix
		dialog.style.top = "";
		dialog.style.left = "";
		dialog.style.width = "";
		dialog.style.height = "";
		dialog.style.transform = "";
		// 2. Clear the "maximized" class and flag so it's not huge next time it opens
		dialog.classList.remove('is-maximized');
		isMaximized = false;
	}

	// Reset header badge and copy link button
	const badge = document.getElementById('cardIdBadge');
	if (badge) badge.style.display = 'none';

	// Revert URL to clean board URL if on a card deeplink (never overwrite /modules/... URLs)
	if (updateHistory && window.APP_CONFIG && window.APP_CONFIG.boardDir && !window.location.pathname.startsWith('/modules/')) {
		const boardUrl = `/board/${encodeURIComponent(window.APP_CONFIG.boardDir)}`;
		if (window.location.pathname !== boardUrl) {
			history.pushState(null, '', boardUrl);
		}
	}

	// Remove any open dependency context menu
	const existingDepMenu = document.querySelector('.dep-context-menu');
	if (existingDepMenu) existingDepMenu.remove();

	// Reset the form ONLY when explicitly closing/cancelling, 
	// or wrap it in a timeout if you must have it here.
	setTimeout(() => {
		const cardForm = document.getElementById('cardForm');
		if (cardForm) cardForm.reset();
		if (typeof quill !== 'undefined') quill.setContents([]);
		const depList = document.getElementById('dep-list');
		if (depList) depList.innerHTML = '<span style="color: var(--muted)">None</span>';
		const warning = document.getElementById('date-validation-warning');
		if (warning) warning.style.display = 'none';
		const saveBtn = document.querySelector('button[type="submit"]');
		if (saveBtn) {
			saveBtn.disabled = false;
			saveBtn.style.opacity = '1';
		}
	}, 100); 
}

// ----------------------------
// ---- START Quill editor ----
// ----------------------------

// 1. Standard Quill Init
const quill = new Quill('#editor-container', {
	theme: 'snow',
	modules: {
		toolbar: '#toolbar-container'
	}
});

// Listen for clicks inside the editor container. Used for image view in a LightBox
document.getElementById('editor-container').addEventListener('click', function(e) {
	// Check if the clicked element is an image
	if (e.target.tagName === 'IMG') {
		openLightbox(e.target.src);
	}
});

// Add this helper function to calculate the byte size of a Base64 string
function getBase64SizeInMB(base64String) {
	// Strip metadata prefix if present (e.g., "data:image/png;base64,")
	const base64Content = base64String.split(',')[1] || base64String;
	const stringLength = base64Content.length;
	const sizeInBytes = (stringLength * 3) / 4 - (base64Content.endsWith('==') ? 2 : base64Content.endsWith('=') ? 1 : 0);
	return sizeInBytes / (1024 * 1024);
}

// Configure Quill to filter out pasted images larger than 16MB
// If this function is not used, the backend returns 413 error 
if (typeof quill !== 'undefined') {
	quill.clipboard.addMatcher('IMG', function(node, delta) {
		const src = node.getAttribute('src') || '';
		
		// Check if the image source is a base64 inline string (clipboard paste)
		if (src.startsWith('data:image/')) {
			const sizeInMB = getBase64SizeInMB(src);
			if (sizeInMB > 128.0) {
				showInlineToast(`This screenshot is too large (${sizeInMB.toFixed(2)} MB). Please crop it or compress it below 3 MB before pasting.`, 'error');
				return new Delta(); // Returns an empty delta, cancelling the insert action
			}
		}
		return delta;
	});
}

const lines = [];

//Manage image attachment
async function imageHandler() {
	const input = document.createElement('input');
	input.setAttribute('type', 'file');
	input.setAttribute('accept', 'image/*');
	input.click();

	input.onchange = async () => {
		const file = input.files[0];
		const formData = new FormData();
		formData.append('image', file);

		const boardDir = window.APP_CONFIG.boardDir;
		const res = await fetch(`/api/upload/${boardDir}`, {
			method: 'POST',
			body: formData
		});
		
		if (res.ok) {
			const data = await res.json();
			const range = quill.getSelection();
			quill.insertEmbed(range.index, 'image', data.url);
		} else {
			showInlineToast("Upload failed", "error");
		}
	};
}

// Interprets the built-in ql-image button
quill.getModule('toolbar').addHandler('image', async () => {
	const input = document.createElement('input');
	input.setAttribute('type', 'file');
	input.setAttribute('accept', 'image/*');
	input.click();
	input.onchange = async () => {
		const file = input.files[0];
		const formData = new FormData();
		formData.append('image', file);
		const res = await fetch(`/api/upload/${window.APP_CONFIG.boardDir}`, { method: 'POST', body: formData });
		if (res.ok) {
			const data = await res.json();
			const range = quill.getSelection();
			quill.insertEmbed(range.index, 'image', data.url);
		}
	};
});

// Generic File Handler (For the paperclip button)
document.getElementById('file-upload-btn').onclick = () => {
	const input = document.createElement('input');
	input.setAttribute('type', 'file');
	input.setAttribute('accept', '.pdf,.docx,.txt,.xlsx,.pptx');
	input.click();

	input.onchange = async () => {
		if (!input.files.length) return;
		const file = input.files[0];
		const formData = new FormData();
		formData.append('file', file);

		const res = await fetch(`/api/upload-file/${window.APP_CONFIG.boardDir}`, { method: 'POST', body: formData });
		
		if (res.ok) {
			const data = await res.json();
			const range = quill.getSelection(true);
			// This inserts the clickable link into the editor
			quill.insertText(range.index, `📄 Attachment: ${data.name}`, 'link', data.url);
			// Move cursor past the link
			quill.setSelection(range.index + data.name.length + 15);
		}
	};
};		

// --------------------------
// ---- END Quill editor ----
// --------------------------

// --------------------------------
// ---- START Modal Components ----
// --------------------------------

// Update colors in the card progress bar
function updateProgressUI(val) {
	const display = document.getElementById('progress-val');
	const slider = document.getElementById('card-progress');
	const hiddenInput = document.getElementById('hidden_progress');
	
	val = parseInt(val) || 0;
	if (display) display.innerText = val;
	if (hiddenInput) hiddenInput.value = val;
	if (slider) slider.value = val;

	if (display) {
		display.classList.remove('p-low', 'p-med', 'p-high', 'p-done');
		let color;
		
		if (val <= 25) { color = '#dc3545'; display.classList.add('p-low'); }
		else if (val <= 50) { color = '#fd7e14'; display.classList.add('p-med'); }
		else if (val <= 75) { color = '#ffc107'; display.classList.add('p-high'); }
		else { color = '#28a745'; display.classList.add('p-done'); }
		
		if (slider) {
			// 1. Update the track gradient
			slider.style.background = `linear-gradient(to right, ${color} ${val}%, #DEE2E6 ${val}%)`;
			
			// 2. Update the thumb color via CSS Variable
			slider.style.setProperty('--thumb-color', color);
		}
	}
}

// Helper to parse duration string (7d, 2w, etc) to milliseconds
function parseDurationToMs(str) {
	if (!str) return 0;
	const match = str.match(/^(\d+)([hdwmy])$/);
	if (!match) return 0;
	const val = parseInt(match[1]);
	const unit = match[2];
	const hour = 3600000;
	const day = hour * 24;
	if (unit === 'h') return val * hour;
	if (unit === 'd') return val * day;
	if (unit === 'w') return val * day * 7;
	if (unit === 'm') return val * day * 30;
	if (unit === 'y') return val * day * 365;
	return 0;
}	

// Calculate delays and Validate dates: Start vs Deadline vs Duration
function validateDates() {
	const startInput = document.getElementById('start_date');
	const durationInput = document.getElementById('duration');
	const deadlineInput = document.getElementById('deadline');
	const delayInput = document.getElementById('delay');
	const prevDeadlineInput = document.getElementById('prev_deadline');
	
	const warning = document.getElementById('date-validation-warning');
	const saveBtn = document.querySelector('button[type="submit"]');
	const archiveBtn = document.getElementById('archiveBtn');

	// --- 1. AUTO-LOCK START DATE (MOVED UP) ---
	// This must be above the 'return' so it works when others are empty
	// if (startInput.value && !startInput.readOnly) {
	// 	startInput.readOnly = true;
	// 	startInput.style.backgroundColor = "#e9ecef";
	// }

	// --- 2. GUARD CLAUSE ---
	// Now we stop only if we can't perform the timeline calculation
	if (!durationInput.value || !deadlineInput.value) return;

	// --- 3. DETERMINE ANCHOR DATE ---
	let anchorDate;
	if (startInput.value) {
		anchorDate = new Date(startInput.value);
	} else {
		anchorDate = new Date();
		anchorDate.setHours(0, 0, 0, 0); // Normalize to midnight
	}

	const durationMs = parseDurationToMs(durationInput.value);
	const deadlineMs = new Date(deadlineInput.value).getTime();
	const anchorMs = anchorDate.getTime();

	// --- 2. CHECK FOR CONFLICT ---
	if ((anchorMs + durationMs) > deadlineMs) {
		// LOCK UI
		durationInput.readOnly = true;
		durationInput.style.backgroundColor = "#e9ecef";
		saveBtn.disabled = true;
		if(archiveBtn) archiveBtn.disabled = true;
		saveBtn.style.opacity = "0.5";
		
		if(warning) {
			warning.style.display = "block";
			warning.innerText = "Conflict: " + (startInput.value ? "Start Date" : "Today") + 
								" + Duration exceeds Deadline. Please extend Deadline.";
		}
	} else {
		// UNLOCK UI
		durationInput.readOnly = false;
		durationInput.style.backgroundColor = "";
		saveBtn.disabled = false;
		if(archiveBtn) archiveBtn.disabled = false;
		saveBtn.style.opacity = "1";
		if(warning) warning.style.display = "none";

		// --- 3. CALCULATE DELAY ---
		// If the current deadline is further out than the one we started with
		if (prevDeadlineInput.value && deadlineInput.value !== prevDeadlineInput.value) {
			const oldDeadlineMs = new Date(prevDeadlineInput.value).getTime();
			
			if (deadlineMs > oldDeadlineMs) {
				const diffMs = deadlineMs - oldDeadlineMs;
				const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
				
				// Get existing delay (if any) and add the new extension
				const existingDelayDays = parseInt(delayInput.value) || 0;
				const totalDelay = existingDelayDays + diffDays;
				
				// Enable this to show delays
				// delayInput.value = totalDelay + "d";
				// document.getElementById('delay-container').style.display = "block";
				
				// Update prev_deadline so we don't keep adding if they change it again in the same session
				prevDeadlineInput.value = deadlineInput.value;
			}
		}
	}
}

// Lightbox Image viewer
function openLightbox(src) {
	const lightbox = document.getElementById('imageLightbox');
	const img = document.getElementById('lightboxImg');
	img.src = src;
	lightbox.style.display = 'flex';
}

// Close with Esc key - I don't use it. Only required if the HTML Lighbox code is outside of the modal Dialog
// window.addEventListener('keydown', function(e) {
// 	if (e.key === "Escape") {
// 		document.getElementById('imageLightbox').style.display = 'none';
// 	}
// });

// ------------------------------
// ---- END Modal Components ----
// ------------------------------

// --------------------------------
// ---- START Card Edit modals ----
// --------------------------------

// Show New Card modal
async function showForm(dir, updateHistory = true) {
	const duplicateBtn = document.getElementById('duplicateBtn');
	if (duplicateBtn) duplicateBtn.style.display = "none";
	const archiveBtn = document.getElementById('archiveBtn');
	if (archiveBtn) archiveBtn.style.display = "none";
	const deleteBtn = document.getElementById('deleteBtn');
	if (deleteBtn) deleteBtn.style.display = "none";
	document.getElementById('cardForm').action = "/api/card/create";
	const cardModalSpan = document.getElementById('cardModal');
	if (cardModalSpan) cardModalSpan.innerText = "New Card";

	const badge = document.getElementById('cardIdBadge');
	if (badge) badge.style.display = 'none';

	const copyBtn = document.getElementById('copyCardLinkBtn');
	if (copyBtn) copyBtn.style.display = 'none';

	updateRiskHintBanner((window.APP_CONFIG && window.APP_CONFIG.boardDir) || '', '', '', dir);

	document.getElementById('list_dir').value = dir;
	document.getElementById('card_filename').value = "";
	document.getElementById('card_title').value = "";
	document.getElementById('card_title').disabled = false;
	document.getElementById('deadline').value = "";
	document.getElementById('start_date').value = "";
	document.getElementById('start_date').readOnly = false;
	document.getElementById('start_date').style.backgroundColor = "";
	
	document.getElementById('duration').value = "";
	document.getElementById('duration').readOnly = false;
	document.getElementById('duration').style.backgroundColor = "";
	document.getElementById('delay').value = "0d";
	document.getElementById('prev_deadline').value = '';

	const warning = document.getElementById('date-validation-warning');
	if (warning) warning.style.display = 'none';
	const saveBtn = document.querySelector('button[type="submit"]');
	if (saveBtn) {
		saveBtn.disabled = false;
		saveBtn.style.opacity = '1';
	}
	
	// --- TAG RESET LOGIC ---
	currentCardLabels = []; 
	document.getElementById('card_labels_input').value = JSON.stringify([]);
	updateActiveLabelsDisplay(); 

	// --- DEPENDENCY RESET LOGIC ---
	const depList = document.getElementById('dep-list');
	if (depList) depList.innerHTML = '<span style="color: var(--muted)">None</span>';

	const existingDepMenu = document.querySelector('.dep-context-menu');
	if (existingDepMenu) existingDepMenu.remove();

	// Reset progress for new cards
	updateProgressUI(0);
	document.getElementById('progress-val').innerText = "0";
	quill.setContents([]);

	// Dynamically load the workstreams list array into the selector (if module active)
	try {
		if (typeof populateCardWorkstreamPicker === 'function') {
			await populateCardWorkstreamPicker('card-workstream-picker');
		}
		const newWsPicker = document.getElementById('card-workstream-picker');
		if (newWsPicker) {
			newWsPicker.value = "0";
		}
	} catch (wsErr) {
		console.warn("Could not populate workstream picker:", wsErr);
	}

	// Reset any generic [data-card-meta] fields inside injected properties
	document.querySelectorAll('#cardPropertiesArea [data-card-meta]').forEach(el => {
		if (el.tagName === 'SELECT' || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
			el.value = el.getAttribute('data-default-value') || '';
		}
	});

	// Dispatch lifecycle event for modules
	window.dispatchEvent(new CustomEvent('openboard:card-modal-opened', {
		detail: { cardId: null, isNew: true, meta: {} }
	}));

	// Restore properties collapse state preference
	const isCollapsedPref = localStorage.getItem('card_properties_collapsed') === 'true';
	toggleCardPropertiesArea(isCollapsedPref);

	// Update browser URL to deeplink (preserve /modules/... URLs)
	if (updateHistory && window.APP_CONFIG && window.APP_CONFIG.boardDir && !window.location.pathname.startsWith('/modules/')) {
		const targetUrl = `/board/${encodeURIComponent(window.APP_CONFIG.boardDir)}/card/new` + (dir ? `?list=${encodeURIComponent(dir)}` : '');
		if (window.location.pathname + window.location.search !== targetUrl) {
			history.pushState({ action: 'new', list: dir }, '', targetUrl);
		}
	}
	
	document.getElementById('formDlg').showModal();
	document.getElementById('card_title').focus();
}

// Show Edit Card modal
async function editCard(boardDir, listDir, filename, cardId = null, updateHistory = true) {
	// UI resets for Edit mode
	const duplicateBtn = document.getElementById('duplicateBtn');
	if (duplicateBtn) duplicateBtn.style.display = "inline-flex";
	const archiveBtn = document.getElementById('archiveBtn');
	if (archiveBtn) archiveBtn.style.display = "inline-flex"; 
	const deleteBtn = document.getElementById('deleteBtn');
	if (deleteBtn) deleteBtn.style.display = "inline-flex"; 
	document.getElementById('cardForm').action = "/api/card/update";
	const cardModalSpan = document.getElementById('cardModal');
	if (cardModalSpan) cardModalSpan.innerText = "Edit Card";
	
	try {
		const res = await fetch(`/api/card/get/${boardDir}/${listDir}/${filename}`);
		const data = await res.json();

		// Determine card ID
		const resolvedId = cardId || data.id || (filename.includes('-') ? filename.split('-').pop().replace('.md', '') : '');

		const badge = document.getElementById('cardIdBadge');
		if (badge) badge.style.display = 'none';

		const copyBtn = document.getElementById('copyCardLinkBtn');
		if (copyBtn) copyBtn.style.display = 'inline-flex';

		// Restore properties collapse state preference
		const isCollapsedPref = localStorage.getItem('card_properties_collapsed') === 'true';
		toggleCardPropertiesArea(isCollapsedPref);

		// Update browser history/URL (preserve /modules/... URLs)
		if (updateHistory && resolvedId && !window.location.pathname.startsWith('/modules/')) {
			const targetUrl = `/board/${encodeURIComponent(boardDir)}/card/${encodeURIComponent(resolvedId)}`;
			if (window.location.pathname !== targetUrl) {
				history.pushState({ cardId: resolvedId, listDir, filename }, '', targetUrl);
			}
		}

		// 1. Populate hidden fields for the backend
		document.getElementById('list_dir').value = listDir;
		document.getElementById('card_filename').value = filename;
		
		// 2. Handle Title
		const titleInput = document.getElementById('card_title');
		if (titleInput) {
			titleInput.value = data.title || '';
			titleInput.disabled = false;
		}
		updateRiskHintBanner(boardDir, data.title || '', data.hint || '', listDir);

		// --- Handle Progress Slider ---
		const progressValue = data.progress || 0;
		updateProgressUI(progressValue);

		// --- Handle Deadline ---
		const deadlineInput = document.getElementById('deadline');
		if (deadlineInput) {
			deadlineInput.value = data.deadline || ''; 
		}

		// 3. Handle Labels / Tags
		currentCardLabels = data.labels || []; 
		document.getElementById('card_labels_input').value = JSON.stringify(currentCardLabels);
		updateActiveLabelsDisplay();

		// 4. Handle dependency display
		const depList = document.getElementById('dep-list');
		depList.innerHTML = '';
		if (data.depends_on && data.depends_on.length > 0) {
			data.depends_on.forEach(dep => {
				const depIdentifier = dep.id; 
				const span = document.createElement('span');
				span.className = 'dependency-wrapper';
				span.style.cssText = 'display: inline-block; margin-right: 12px; white-space: nowrap;';
				
				span.innerHTML = `
					<span class="remove-dep-trigger" 
						  style="cursor:pointer; opacity: 0.6; padding-right: 4px;" 
						  onclick="showDepMenu(event, '${depIdentifier}', '${listDir}', '${filename}')">
						📎
					</span>
					<span class="dep-item">${dep.name}</span>
				`;
				depList.appendChild(span);
			});             
		} else {
			depList.innerHTML = '<span style="color: var(--muted)">None</span>';
		}

		// 5. Handle Dates and Durations
		const startInput = document.getElementById('start_date');
		startInput.value = data.start_date || '';

		document.getElementById('duration').value = data.duration || '';
		document.getElementById('deadline').value = data.deadline || '';
		document.getElementById('prev_deadline').value = data.deadline || '';

		const delayValue = data.delay || '0d';
		document.getElementById('delay').value = delayValue;

		validateDates(); // Run initial check 
		
		// 6. Handle Quill Editor Content
		if (typeof quill !== 'undefined' && quill.clipboard) {
			quill.clipboard.dangerouslyPasteHTML(data.content || '');
		}

		// 7. Dynamically load the workstreams list array into the selector
		try {
			if (typeof populateCardWorkstreamPicker === 'function') {
				await populateCardWorkstreamPicker('card-workstream-picker');
			}
			const wsPicker = document.getElementById('card-workstream-picker');
			if (wsPicker) {
				wsPicker.value = data.workstream_id || "0";
			}
		} catch (wsErr) {
			console.warn("Could not populate workstream picker:", wsErr);
		}

		// 8. Hydrate generic [data-card-meta] fields inside injected properties
		document.querySelectorAll('#cardPropertiesArea [data-card-meta]').forEach(el => {
			const metaKey = el.getAttribute('data-card-meta');
			if (metaKey && data[metaKey] !== undefined) {
				el.value = data[metaKey];
			}
		});

		// 9. Dispatch lifecycle event for modules
		window.dispatchEvent(new CustomEvent('openboard:card-modal-opened', {
			detail: { cardId: (data && data.id) || cardId, isNew: false, meta: data }
		}));

		// 10. Show Modal
		const formDlg = document.getElementById('formDlg');
		if (formDlg && !formDlg.open) {
			formDlg.showModal();
		}
		const titleEl = document.getElementById('card_title');
		if (titleEl) {
			titleEl.focus();
		}
	} catch (err) {
		console.error("Error loading card:", err);
	}
}

// Submit changes in the Card New/Edit modal
function escapeHtmlAttr(val) {
	return String(val ?? '')
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

function escapeHtmlText(val) {
	return String(val ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

function buildCardElement(c, boardDir, listDir) {
	const p = parseInt(c.progress, 10) || 0;
	const pClass = p <= 25 ? 'p-low' : (p <= 50 ? 'p-med' : (p <= 75 ? 'p-high' : 'p-done'));
	const labels = Array.isArray(c.labels) ? c.labels : [];
	const deps = Array.isArray(c.depends_on) ? c.depends_on : [];

	const cardEl = document.createElement('div');
	cardEl.className = 'card';
	cardEl.id = `card-${c.id}`;
	cardEl.dataset.file = c.filename;
	cardEl.dataset.id = c.id;
	cardEl.dataset.title = c.title;
	cardEl.dataset.labels = labels.join(',');
	cardEl.dataset.deps = deps.join(',');
	cardEl.dataset.startDate = c.start_date || '';
	cardEl.dataset.deadline = c.deadline || '';
	cardEl.dataset.duration = c.duration || '0d';
	cardEl.dataset.progress = String(p);
	cardEl.dataset.workstreamId = c.workstream_id || '0';
	cardEl.dataset.listDir = listDir;
	cardEl.setAttribute('ondragover', 'allowDrop(event)');
	cardEl.setAttribute('ondrop', 'dropLink(event)');
	cardEl.onclick = () => editCard(boardDir, listDir, c.filename, c.id);

	const labelsHtml = labels.map(tagId => `
		<div class="tag-pill js-tag-pill"
			 data-tag-id="${escapeHtmlAttr(tagId)}"
			 style="height: 16px; min-width: 30px; padding: 2px 8px; border-radius: 4px; background: #eee; font-size: 10px; font-weight: bold; color: white; text-shadow: 0px 1px 1px rgba(0,0,0,0.3); white-space: nowrap;">
		</div>
	`).join('');

	const deadlineHtml = c.deadline ? `
		<div class="badge" style="height: 16px; min-width: 30px; padding: 2px 8px; border-radius: 4px; background: #ababab; font-size: 10px; font-weight: bold; color: white; text-shadow: 0px 1px 1px rgba(0,0,0,0.3); white-space: nowrap;">📅 ${escapeHtmlText(c.deadline)}</div>
	` : '';

	cardEl.innerHTML = `
		<div class="card-header-top" style="display: flex; align-items: center; gap: 6px; margin-bottom: 4px; min-height: 20px;">
			<span class="drag-handle" style="cursor: grab; color: var(--muted); font-weight: bold; user-select: none; font-size: 1.1em; line-height: 1; padding: 0 2px; flex-shrink: 0;">⠿</span>
			<strong class="card-title-text" style="font-size: 0.95em; line-height: 1.25; word-break: break-word; color: var(--text); flex: 1; min-width: 0;">${escapeHtmlText(c.title)}</strong>
			<span class="card-id" style="margin-left: auto; flex-shrink: 0;">#${escapeHtmlText(c.id)}</span>
		</div>
		<div class="ql-snow-view card-content-snippet" style="font-size: 0.85em; color: var(--muted); pointer-events: none; margin-top: 2px;">
			${c.html || ''}
		</div>
		<div class="card-labels-footer" style="display:flex; gap:5px; flex-wrap:wrap; margin-top:auto; position: absolute; bottom: 5px; align-items: center;">
			<span class="percentage-badge ${pClass}"
				  style="font-size: 0.7rem; font-weight: bold; padding: 1px 4px; border-radius: 3px; border: 1px solid var(--border); background: #f8f9fa; flex-shrink: 0; height: 16px; line-height: 14px; box-sizing: border-box; display: inline-flex; align-items: center;">
				${p}%
			</span>
			${deadlineHtml}
			${labelsHtml}
		</div>
		<div class="link-anchor" draggable="true" ondragstart="startLinkDrag(event, '${escapeHtmlAttr(c.id)}')">⚓</div>
	`;

	return cardEl;
}

function upsertCardInDOM(cardData) {
	if (!cardData || !cardData.id) return false;
	const boardDir = window.APP_CONFIG?.boardDir || '';
	const listDir = cardData.list_dir;
	const existing = document.getElementById(`card-${cardData.id}`);
	const newEl = buildCardElement(cardData, boardDir, listDir);

	let targetListEl = null;
	if (existing) {
		targetListEl = existing.closest('.list');
		existing.replaceWith(newEl);
	} else if (listDir) {
		const slot = document.querySelector(`.card-slot[data-list="${CSS.escape(listDir)}"]`);
		if (!slot) return false;
		targetListEl = slot.closest('.list');
		slot.appendChild(newEl);
	} else {
		return false;
	}

	if (typeof colorizeCardPills === 'function') colorizeCardPills(newEl);
	if (typeof identifyAndColorEpicCards === 'function') identifyAndColorEpicCards(newEl);
	if (typeof updateDependencyBorderIndicators === 'function') updateDependencyBorderIndicators();
	if (typeof updateListCardCounters === 'function') updateListCardCounters(targetListEl);

	const hasDeps = (cardData.depends_on && cardData.depends_on.length > 0) || document.querySelector('.leader-line');
	if (hasDeps) {
		if (typeof initCardStacking === 'function') initCardStacking();
		if (typeof drawDependencies === 'function') setTimeout(drawDependencies, 60);
	}
	return true;
}

function removeCardFromDOM(cardId, filename) {
	let cardEl = cardId ? document.getElementById(`card-${cardId}`) : null;
	if (!cardEl && filename) {
		cardEl = Array.from(document.querySelectorAll('.card')).find(el => el.dataset.file === filename);
	}
	if (!cardEl) return false;

	const targetListEl = cardEl.closest('.list');
	const hadStackOrDeps = Boolean(cardEl.dataset.deps) || cardEl.classList.contains('is-stacked') || cardEl.classList.contains('is-stacked-child') || Boolean(document.querySelector('.leader-line'));
	cardEl.remove();

	if (typeof updateDependencyBorderIndicators === 'function') updateDependencyBorderIndicators();
	if (typeof updateListCardCounters === 'function') updateListCardCounters(targetListEl);
	if (hadStackOrDeps) {
		if (typeof initCardStacking === 'function') initCardStacking();
		if (typeof drawDependencies === 'function') setTimeout(drawDependencies, 60);
	}
	return true;
}

window.upsertCardInDOM = upsertCardInDOM;
window.removeCardFromDOM = removeCardFromDOM;

document.getElementById('cardForm').onsubmit = async function(e) {
	e.preventDefault();

	// 1. Sync Quill content
	if (typeof quill !== 'undefined') {
		document.getElementById('hidden_content').value = quill.root.innerHTML;
	}
	
	// 2. Sync Progress
	const progressVal = document.getElementById('card-progress').value;
	document.getElementById('hidden_progress').value = progressVal;

	// 3. Sync Workstream Field Selector Metadata (if element exists)
	const wsPicker = document.getElementById('card-workstream-picker');
	if (wsPicker) {
		let wsHiddenInput = document.getElementById('hidden_workstream_id');
		if (!wsHiddenInput) {
			wsHiddenInput = document.createElement('input');
			wsHiddenInput.type = 'hidden';
			wsHiddenInput.id = 'hidden_workstream_id';
			wsHiddenInput.name = 'workstream_id';
			this.appendChild(wsHiddenInput);
		}
		wsHiddenInput.value = wsPicker.value;
	}

	// Sync any generic [data-card-meta] fields
	document.querySelectorAll('#cardPropertiesArea [data-card-meta]').forEach(el => {
		const metaKey = el.getAttribute('data-card-meta');
		if (metaKey && el.id !== 'card-workstream-picker') {
			let hiddenEl = document.getElementById('hidden_' + metaKey);
			if (!hiddenEl) {
				hiddenEl = document.createElement('input');
				hiddenEl.type = 'hidden';
				hiddenEl.id = 'hidden_' + metaKey;
				hiddenEl.name = metaKey;
				this.appendChild(hiddenEl);
			}
			hiddenEl.value = el.value;
		}
	});

	// Dispatch pre-save lifecycle event for modules (cancelable for module-level validation)
	const savingEvent = new CustomEvent('openboard:card-modal-saving', {
		cancelable: true,
		detail: { form: this }
	});
	if (!window.dispatchEvent(savingEvent)) return;

	// 4. Gather Payload
	const formData = new FormData(this);
	const payload = {};
	formData.forEach((value, key) => {
		payload[key] = value;
	});

	const action = this.getAttribute('action') || '/api/card/update';

	try {
		const res = await fetch(action, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Accept': 'application/json'
			},
			body: JSON.stringify(payload)
		});

		if (res.ok) {
			const data = await res.json().catch(() => ({}));
			if (window.APP_CONFIG && window.APP_CONFIG.boardDir && !window.location.pathname.startsWith('/modules/')) {
				history.replaceState(null, '', `/board/${encodeURIComponent(window.APP_CONFIG.boardDir)}`);
			}
			closeModal(false);
			// Only patch/reload if online. When offline, the fetch interceptor handles optimistic DOM render.
			if (navigator.onLine) {
				if (!data.card || !upsertCardInDOM(data.card)) {
					window.location.reload();
				}
			}
		} else {
			showInlineToast("Error saving card details.", "error");
		}
	} catch (err) {
		console.error("Card form submit error:", err);
	}
};

// ------------------------------
// ---- END Card Edit modals ----
// ------------------------------

// --------------------------------------
// ---- START Edit Modal move/resize ----
// --------------------------------------

const formDlg = document.getElementById('formDlg');
const modalHandle = document.getElementById('modalHandle');
let isMaximized = false;
let savedRect = null;

// Reset position and initialize size when showing modal if it's the first time
const observer = new MutationObserver((mutations) => {
	mutations.forEach((mutation) => {
		if (mutation.attributeName === 'open' && formDlg.open) {
			if (!formDlg.style.top) {
				// Initial centering if no position saved
				const isMobile = window.innerWidth <= 600;
				formDlg.style.top = isMobile ? '8px' : '50px';
				formDlg.style.left = Math.max(4, Math.round(window.innerWidth / 2 - formDlg.offsetWidth / 2)) + 'px';
				formDlg.style.margin = "0";
			}
			// Initialize explicit height to current rendered height so subsequent toggles preserve size
			if (!formDlg.classList.contains('is-maximized') && (!formDlg.style.height || formDlg.style.height === 'auto')) {
				const renderedHeight = formDlg.offsetHeight;
				if (renderedHeight > 0) {
					formDlg.style.height = renderedHeight + 'px';
				}
			}
		}
	});
});
observer.observe(formDlg, { attributes: true });

// 1. DRAGGING LOGIC ---
modalHandle.onmousedown = function(e) {
	if (isMaximized || formDlg.classList.contains('is-maximized')) return;
	
	// Prevent dragging if clicking buttons, inputs, selects, or editable fields
	if (e.target.closest('button, input, select, textarea, [contenteditable="true"]')) return;

	let shiftX = e.clientX - formDlg.getBoundingClientRect().left;
	let shiftY = e.clientY - formDlg.getBoundingClientRect().top;

	function moveAt(pageX, pageY) {
		let left = pageX - shiftX;
		let top = pageY - shiftY;

		// Keep within browser bounds
		const maxX = window.innerWidth - formDlg.offsetWidth;
		const maxY = window.innerHeight - formDlg.offsetHeight;
		
		formDlg.style.margin = "0"; // Disable auto-centering
		formDlg.style.left = Math.max(0, Math.min(left, maxX)) + 'px';
		formDlg.style.top = Math.max(0, Math.min(top, maxY)) + 'px';
	}

	function onMouseMove(e) { moveAt(e.clientX, e.clientY); }

	document.addEventListener('mousemove', onMouseMove);
	document.onmouseup = function() {
		document.removeEventListener('mousemove', onMouseMove);
		document.onmouseup = null;
	};
};

// 2. MAXIMIZE LOGIC ---
function toggleMaximize() {
	const dlg = document.getElementById('formDlg');
	if (!dlg) return;
	const willBeMaximized = !dlg.classList.contains('is-maximized');
	dlg.classList.toggle('is-maximized', willBeMaximized);
	isMaximized = willBeMaximized;
	
	// Force Quill to recalculate its bounds if necessary
	if (typeof quill !== 'undefined' && quill.update) {
		setTimeout(() => quill.update(), 50);
	}
}

// 3. TOGGLE PROPERTIES (BLUE) AREA TO MAXIMIZE TEXT EDITOR ---
function toggleCardPropertiesArea(forceState = null) {
	const area = document.getElementById('cardPropertiesArea');
	const toggleBtn = document.getElementById('togglePropertiesBtn');
	const indicator = document.getElementById('collapsedPropertiesIndicator');
	const formDlg = document.getElementById('formDlg');
	if (!area || !formDlg) return;

	const isCurrentlyCollapsed = area.style.display === 'none';
	const shouldCollapse = forceState !== null ? forceState : !isCurrentlyCollapsed;

	// PRESERVE MODAL HEIGHT:
	// If the modal is currently open and not maximized, lock its outer height
	// so that collapsing or expanding the properties panel NEVER shrinks the modal window!
	if (!formDlg.classList.contains('is-maximized')) {
		const currentHeight = formDlg.offsetHeight;
		if (currentHeight > 0) {
			formDlg.style.height = `${currentHeight}px`;
		} else if (!formDlg.style.height) {
			formDlg.style.height = window.innerWidth <= 600 ? 'min(580px, 94dvh)' : '620px';
		}
	}

	if (shouldCollapse) {
		area.style.display = 'none';
		if (indicator) indicator.style.display = 'block';
		if (toggleBtn) {
			toggleBtn.innerHTML = '⤡';
			toggleBtn.title = 'Restore details panel';
			toggleBtn.style.color = '#007bff';
			toggleBtn.style.borderColor = '#007bff';
			toggleBtn.style.background = '#e7f1ff';
		}
		localStorage.setItem('card_properties_collapsed', 'true');
	} else {
		// When restoring, ensure dialog has adequate height for both editor and properties panel
		const minRestoreHeight = window.innerWidth <= 600 ? 380 : 480;
		if (!formDlg.classList.contains('is-maximized') && formDlg.offsetHeight > 0 && formDlg.offsetHeight < minRestoreHeight) {
			formDlg.style.height = window.innerWidth <= 600 ? 'min(580px, 94dvh)' : '620px';
		}
		area.style.display = 'block';
		if (indicator) indicator.style.display = 'none';
		if (toggleBtn) {
			toggleBtn.innerHTML = '⤢';
			toggleBtn.title = 'Expand editor (hide details panel)';
			toggleBtn.style.color = 'var(--muted)';
			toggleBtn.style.borderColor = 'var(--border)';
			toggleBtn.style.background = 'white';
		}
		localStorage.setItem('card_properties_collapsed', 'false');
	}

	if (typeof quill !== 'undefined' && quill.update) {
		setTimeout(() => quill.update(), 50);
	}
}

// ------------------------------------
// ---- END Edit Modal move/resize ----
// ------------------------------------

// --------------------------------------
// ---- START Delete/Archive buttons ----
// --------------------------------------

// Archive card function
async function archiveCurrentCard() {
	const confirmed = await showInlineConfirm("Are you sure you want to archive this card?", { confirmText: "Archive" });
	if (!confirmed) return;

	const boardDir = window.APP_CONFIG.boardDir;
	const listDir = document.getElementById('list_dir').value;
	const filename = document.getElementById('card_filename').value;

	fetch('/api/card/archive', {
		method: 'POST',
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify({ board_dir: boardDir, list_dir: listDir, filename: filename })
	}).then(res => {
		if (res.ok) {
			if (window.APP_CONFIG && window.APP_CONFIG.boardDir && !window.location.pathname.startsWith('/modules/')) {
				history.replaceState(null, '', `/board/${encodeURIComponent(window.APP_CONFIG.boardDir)}`);
			}
			closeModal(false);
			if (navigator.onLine && !removeCardFromDOM(null, filename)) {
				location.reload();
			}
		}
	});
}

// Delete card function
async function deleteCurrentCard() {
	const filename = document.getElementById('card_filename').value;
	const listDir = document.getElementById('list_dir').value;

	const confirmed = await showInlineConfirm("Are you sure you want to PERMANENTLY delete this card?", { danger: true, confirmText: "Delete" });
	if (!confirmed) return;

	fetch('/api/delete_card', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			board: window.APP_CONFIG.boardDir,
			list: listDir,
			filename: filename
		})
	})
	.then(res => res.json())
	.then(data => {
		if (data.status === 'ok') {
			if (window.APP_CONFIG && window.APP_CONFIG.boardDir && !window.location.pathname.startsWith('/modules/')) {
				history.replaceState(null, '', `/board/${encodeURIComponent(window.APP_CONFIG.boardDir)}`);
			}
			closeModal(false);
			if (navigator.onLine && !removeCardFromDOM(null, filename)) {
				location.reload();
			}
		} else {
			showInlineToast("Error deleting card: " + data.message, "error");
		}
	})
	.catch(err => console.error("Delete failed:", err));
}

// ------------------------------------
// ---- END Delete/Archive buttons ----
// ------------------------------------

// ---------------------------------
// ---- START Card dependencies ----
// ---------------------------------

// Dependencies menu
function showDepMenu(event, depPath, listDir, cardFile) {
	event.preventDefault();
	event.stopPropagation();

	const existing = document.querySelector('.dep-context-menu');
	if (existing) existing.remove();

	const menu = document.createElement('div');
	menu.className = 'dep-context-menu';

	// IMPORTANT: Get the dialog element
	const dialog = document.getElementById('formDlg');
	const rect = dialog.getBoundingClientRect();

	// Adjust coordinates relative to the DIALOG, not the whole page
	menu.style.top = `${event.clientY - rect.top}px`; 
	menu.style.left = `${event.clientX - rect.left}px`;

	const deleteBtn = document.createElement('button');
	deleteBtn.innerHTML = "🗑️ Remove Dependency";
	deleteBtn.onclick = async () => {
		const confirmed = await showInlineConfirm("Remove this dependency?", { danger: true, confirmText: "Remove" });
		if (confirmed) {
			fetch('/api/card/remove-dependency', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					board_dir: window.APP_CONFIG.boardDir,
					list_dir: listDir,
					card_file: cardFile,
					dependency: depPath
				})
			}).then(res => res.json()).then(data => {
				if (data.status === 'ok') {
					location.reload(); 
				}
			});
		}
	};

	menu.appendChild(deleteBtn);
	
	// Append to the dialog instead of the body
	dialog.appendChild(menu);

	setTimeout(() => {
		const closeMenu = () => {
			menu.remove();
			document.removeEventListener('click', closeMenu);
		};
		document.addEventListener('click', closeMenu);
	}, 10);
}

// Drag-to-Link (Dependencies)
function startLinkDrag(ev, sourceId) {
	ev.stopPropagation();
	// Use a unique key so SortableJS doesn't pick this up as a card move
	ev.dataTransfer.setData("dependency-id", sourceId); 
	ev.dataTransfer.effectAllowed = "link";
}

// Enable dependency link drop event into cards 
function allowDrop(ev) {
	ev.preventDefault();
	ev.currentTarget.classList.add('drop-target');
}

// Drop dependency link into card
function dropLink(event) {
	event.preventDefault();
	event.stopPropagation(); // Stop the event from bubbling up
	event.currentTarget.classList.remove('drop-target');

	// ONLY proceed if the data is specifically a dependency link
	const sourceId = event.dataTransfer.getData("dependency-id"); // Use a specific key
	if (!sourceId) return; 

	const targetCard = event.currentTarget;
	const targetId = targetCard.getAttribute('data-id');
	const boardDir = window.APP_CONFIG.boardDir;

	if (sourceId === targetId) return;

	fetch('/api/card/add-dependency', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ 
			card_id: targetId,
			depends_on: sourceId,
			board_dir: boardDir,
			// auto_epic: autoEnabled,
			// epic_threshold: threshold
			auto_epic: localStorage.getItem('board_epic_auto_enabled') !== 'false',
			epic_threshold: parseInt(localStorage.getItem('board_epic_threshold') || 2)
		})
	}).then(res => {
		if (res.ok) location.reload(); // Force a clean reload to show the new line
	});
}

// Monitor event listener for dependency drop
document.addEventListener('dragleave', (ev) => {
	if (ev.target.classList) ev.target.classList.remove('drop-target');
});

// Draw dependency line
function drawDependencies() {
	const svg = document.getElementById('dependency-lines');
	const canvas = document.getElementById('canvas');
	if (!svg || !canvas) return;

	if (window.APP_CONFIG && window.APP_CONFIG.boardSettings && window.APP_CONFIG.boardSettings.hide_dependency_lines) {
		svg.innerHTML = '';
		return;
	}

	// Expand SVG to match the total scrollable width/height
	svg.setAttribute('width', canvas.scrollWidth);
	svg.setAttribute('height', canvas.scrollHeight);

	// Clear and add arrowhead definition
	svg.innerHTML = `
		<defs>
			<marker id="arrowhead" markerWidth="6" markerHeight="4" 
					refX="5" refY="2" orient="auto">
				<polygon points="0 0, 6 2, 0 4" fill="rgba(66, 133, 244, 1)" />
			</marker>
		</defs>`;

	document.querySelectorAll('.card').forEach(card => {
		const deps = card.getAttribute('data-deps');
		if (!deps) return;

		deps.split(',').forEach(depId => {
			const trimmedId = depId.trim();
			const parentCard = document.getElementById(`card-${trimmedId}`);
			if (parentCard) {
				lineBetweenElements(svg, parentCard, card);
			}
		});
	});
}

// Calculate dependency line
function lineBetweenElements(svg, startEl, endEl) {
	if (!startEl || !endEl) return;

	// If either element is a hidden stacked child, suppress the line
	if (startEl.classList.contains('is-stacked-child') || endEl.classList.contains('is-stacked-child')) {
		return;
	}
	// If both cards are in the same list and either is in a stacked state, suppress intra-list line
	if (startEl.closest('.list') === endEl.closest('.list') && (startEl.classList.contains('is-stacked') || endEl.classList.contains('is-stacked'))) {
		return;
	}

	const canvas = document.getElementById('canvas');
	const canvasRect = canvas.getBoundingClientRect();

	// 1. Identify parent lists
	const sourceList = startEl.closest('.list');
	const targetList = endEl.closest('.list');

	// 2. Determine if we are connecting to a collapsed list
	const sourceCollapsed = sourceList.classList.contains('collapsed') || sourceList.hasAttribute('data-collapsed');
	const targetCollapsed = targetList.classList.contains('collapsed') || targetList.hasAttribute('data-collapsed');

	// 3. Get rectangles. 
	// If a list is collapsed, we use the LIST's rect instead of the CARD's rect.
	const startRect = sourceCollapsed ? sourceList.getBoundingClientRect() : startEl.getBoundingClientRect();
	const endRect = targetCollapsed ? targetList.getBoundingClientRect() : endEl.getBoundingClientRect();

	const sourceOrder = parseInt(sourceList.getAttribute('data-order')) || 0;
	const targetOrder = parseInt(targetList.getAttribute('data-order')) || 0;

	let startX, endX, cp1x, cp2x, cp1y, cp2y;

	// Calculate Y: If collapsed, we point to the middle of the collapsed header area (top of list)
	// so lines don't all cluster at the very top edge.
	const startY = sourceCollapsed 
		? (startRect.top - canvasRect.top) + 60 + canvas.scrollTop 
		: (startRect.top - canvasRect.top) + (startRect.height / 2) + canvas.scrollTop;

	const endY = targetCollapsed 
		? (endRect.top - canvasRect.top) + 60 + canvas.scrollTop 
		: (endRect.top - canvasRect.top) + (endRect.height / 2) + canvas.scrollTop;

	const verticalDistance = Math.abs(startY - endY);

	// 4. Calculate X and Control Points
	if (sourceOrder === targetOrder) {
		// Same list (usually only happens if expanded, but handled for safety)
		startX = (startRect.left - canvasRect.left) + canvas.scrollLeft;
		endX = (endRect.left - canvasRect.left) + canvas.scrollLeft;
		const offset = Math.max(60, verticalDistance * 0.3);
		cp1x = startX - offset; cp2x = endX - offset;
		cp1y = startY; cp2y = endY;
	} 
	else if (sourceOrder < targetOrder) {
		// LEFT TO RIGHT
		startX = (startRect.right - canvasRect.left) + canvas.scrollLeft;
		endX = (endRect.left - canvasRect.left) + canvas.scrollLeft;
		const offset = 50;
		cp1x = startX + offset; cp2x = endX - offset;
		cp1y = startY; cp2y = endY;
	} 
	else {
		// RIGHT TO LEFT
		startX = (startRect.left - canvasRect.left) + canvas.scrollLeft;
		endX = (endRect.right - canvasRect.left) + canvas.scrollLeft;
		const offset = 50;
		cp1x = startX - offset; cp2x = endX + offset;
		cp1y = startY; cp2y = endY;
	}

	// 5. Create the path
	const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
	const d = `M ${startX} ${startY} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${endX} ${endY}`;

	path.setAttribute('d', d);
	path.setAttribute('stroke', 'rgba(66, 133, 244, 0.8)');
	path.setAttribute('stroke-width', '2');
	path.setAttribute('stroke-dasharray', '0.1, 8');
	path.setAttribute('stroke-linecap', 'round');
	path.setAttribute('fill', 'none');
	path.setAttribute('marker-end', 'url(#arrowhead)');
	
	svg.appendChild(path);
}

// -------------------------------
// END ---- Card dependencies ----
// -------------------------------

// ----------------------------------------------
// ---- START Card Deeplinks & URL Routing Engine ----
// ----------------------------------------------

// Copy current card deeplink to clipboard
function copyCardLink() {
	const url = window.location.href;
	navigator.clipboard.writeText(url).then(() => {
		const btn = document.getElementById('copyCardLinkBtn');
		if (btn) {
			const originalText = btn.innerText;
			btn.innerText = '✓';
			btn.title = 'Link copied to clipboard!';
			setTimeout(() => {
				btn.innerText = originalText;
				btn.title = 'Copy Card Link';
			}, 2000);
		}
	}).catch(() => {
		showInlinePrompt("Copy card link:", window.location.href);
	});
}

// Open card by ID, expanding collapsed column if necessary
function openCardById(cardId, updateHistory = true, retryCount = 0) {
	if (!cardId) return false;
	const cleanId = String(cardId).trim().replace(/^#/, '');
	
	// Resilient selector chain: direct ID, data-id exact/lowercase, element ID partial, or filename match
	const cardEl = document.getElementById(`card-${cleanId}`)
		|| document.querySelector(`.card[data-id="${cleanId}"]`)
		|| document.querySelector(`.card[data-id="${cleanId.toLowerCase()}"]`)
		|| document.querySelector(`.card[id*="${cleanId}"]`)
		|| document.querySelector(`.card[data-file*="${cleanId}"]`);
	
	if (cardEl) {
		// Expand column if currently collapsed
		const listContainer = cardEl.closest('.list');
		if (listContainer && listContainer.classList.contains('collapsed')) {
			const listDir = listContainer.getAttribute('id')?.replace('list-', '') || cardEl.getAttribute('data-list-dir');
			if (typeof toggleCollapse === 'function' && listDir) {
				toggleCollapse(listDir);
			} else {
				listContainer.classList.remove('collapsed');
				const ch = listContainer.querySelector('.collapsed-header-content');
				const eh = listContainer.querySelector('.expanded-header-content');
				const cw = listContainer.querySelector('.list-content-wrapper');
				if (ch) ch.style.display = 'none';
				if (eh) eh.style.display = 'flex';
				if (cw) cw.style.display = 'block';
			}
		}

		cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

		const boardDir = (window.APP_CONFIG && window.APP_CONFIG.boardDir) || '';
		const listDir = cardEl.getAttribute('data-list-dir') 
			|| cardEl.closest('.card-slot')?.getAttribute('data-list')
			|| cardEl.closest('.list')?.getAttribute('id')?.replace('list-', '');
		const filename = cardEl.getAttribute('data-file');
		if (listDir && filename) {
			editCard(boardDir, listDir, filename, cleanId, updateHistory);
			return true;
		}
	} else if (retryCount < 20) {
		// DOM might still be loading or rendered by offlineSync; retry
		setTimeout(() => openCardById(cardId, updateHistory, retryCount + 1), 100);
		return false;
	} else {
		console.warn(`Card #${cleanId} not found on this board after retries.`);
	}
	return false;
}

// Listen for browser Back / Forward history navigation
window.addEventListener('popstate', () => {
	const path = window.location.pathname;
	const cardMatch = path.match(/\/board\/[^\/]+\/card\/([^\/]+)/);
	if (cardMatch) {
		const cardIdentifier = decodeURIComponent(cardMatch[1]);
		if (cardIdentifier === 'new') {
			const params = new URLSearchParams(window.location.search);
			const listDir = params.get('list') || (document.querySelector('.card-slot')?.getAttribute('data-list') || '');
			showForm(listDir, false);
		} else {
			openCardById(cardIdentifier, false);
		}
	} else {
		const dialog = document.getElementById('formDlg');
		if (dialog && dialog.open) {
			closeModal(false);
		}
	}
});

// Auto-launch card modal if loaded via direct deeplink or initialCardId
function initCardDeeplinks() {
	const appConfig = window.APP_CONFIG || {};
	let targetCardId = appConfig.initialCardId;
	let isNewAction = appConfig.initialAction === 'new';
	let targetList = appConfig.initialList;

	// Fallback to URL path inspection
	const path = window.location.pathname;
	const cardMatch = path.match(/\/board\/[^\/]+\/card\/([^\/]+)/);
	if (cardMatch) {
		const cardIdentifier = decodeURIComponent(cardMatch[1]);
		if (cardIdentifier === 'new') {
			isNewAction = true;
			const params = new URLSearchParams(window.location.search);
			if (!targetList) targetList = params.get('list');
		} else if (!targetCardId) {
			targetCardId = cardIdentifier;
		}
	}

	if (targetCardId) {
		openCardById(targetCardId, false);
	} else if (isNewAction) {
		const listDir = targetList || (document.querySelector('.card-slot')?.getAttribute('data-list') || '');
		if (listDir) {
			setTimeout(() => showForm(listDir, false), 100);
		}
	}
}

function setupFormDialogListeners() {
	const formDlgEl = document.getElementById('formDlg');
	if (formDlgEl && !formDlgEl.dataset.cancelBound) {
		formDlgEl.dataset.cancelBound = 'true';
		formDlgEl.addEventListener('cancel', (e) => {
			e.preventDefault();
			closeModal(true);
		});
	}
}

// Support both DOMContentLoaded and already interactive/complete readyState
if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', () => {
		setupFormDialogListeners();
		initCardDeeplinks();
	});
} else {
	setupFormDialogListeners();
	initCardDeeplinks();
}

// Additional safety net on window load
window.addEventListener('load', () => {
	setupFormDialogListeners();
	const formDlg = document.getElementById('formDlg');
	if ((!formDlg || !formDlg.open) && window.location.pathname.includes('/card/')) {
		initCardDeeplinks();
	}
});

// ========================================================
// ---- CARD DEPENDENCY STACKING LOGIC (3D Card Decks) ----
// ========================================================

/**
 * Returns all child card DOM elements that are intra-list dependencies
 * of cardEl, including flat chained dependencies in the same list.
 */
function getIntraListDependencies(cardEl) {
	if (!cardEl) return [];
	const listEl = cardEl.closest('.list');
	if (!listEl) return [];

	const depsAttr = cardEl.getAttribute('data-deps');
	if (!depsAttr) return [];

	const result = [];
	const visited = new Set([cardEl.getAttribute('data-id')]);
	const queue = depsAttr.split(',').map(s => s.trim()).filter(Boolean);

	while (queue.length > 0) {
		const depId = queue.shift();
		if (!depId || visited.has(depId)) continue;
		visited.add(depId);

		const childCard = document.getElementById(`card-${depId}`);
		if (childCard && childCard.closest('.list') === listEl) {
			result.push(childCard);
			// Chain intra-list dependencies flatly
			const subDeps = childCard.getAttribute('data-deps');
			if (subDeps) {
				subDeps.split(',').map(s => s.trim()).filter(Boolean).forEach(id => {
					if (!visited.has(id)) queue.push(id);
				});
			}
		}
	}

	return result;
}

/**
 * Stacks a parent card's intra-list dependencies.
 */
function stackCard(cardEl, skipDraw = false) {
	if (!cardEl) return;
	const children = getIntraListDependencies(cardEl);
	if (!children.length) return;

	cardEl.classList.add('is-stacked');

	// Position children immediately after parent in the DOM and hide them
	let insertAfter = cardEl;
	children.forEach(child => {
		if (child !== insertAfter.nextElementSibling) {
			insertAfter.after(child);
		}
		insertAfter = child;
		child.classList.add('is-stacked-child');
		child.style.display = 'none';
	});

	updateStackButton(cardEl, true, children.length);

	if (!skipDraw && typeof drawDependencies === 'function') {
		drawDependencies();
	}
}

/**
 * Unstacks a parent card's intra-list dependencies and deploys them below the parent.
 */
function unstackCard(cardEl, skipDraw = false) {
	if (!cardEl) return;
	const children = getIntraListDependencies(cardEl);

	cardEl.classList.remove('is-stacked');

	// Deploy children in the DOM immediately after parent and make visible
	let insertAfter = cardEl;
	children.forEach(child => {
		insertAfter.after(child);
		insertAfter = child;
		child.classList.remove('is-stacked-child');
		child.style.display = '';
	});

	updateStackButton(cardEl, false, children.length);

	if (!skipDraw && typeof drawDependencies === 'function') {
		drawDependencies();
	}
}

/**
 * Toggle stack / unstack on click of the stack button.
 */
function toggleCardStack(event, cardId) {
	if (event) {
		event.stopPropagation();
		event.preventDefault();
	}
	const cardEl = document.getElementById(`card-${cardId}`);
	if (!cardEl) return;

	if (cardEl.classList.contains('is-stacked')) {
		cardEl.dataset.userUnstacked = 'true';
		delete cardEl.dataset.userStacked;
		unstackCard(cardEl);
	} else {
		cardEl.dataset.userStacked = 'true';
		delete cardEl.dataset.userUnstacked;
		stackCard(cardEl);
	}
}

/**
 * Updates or creates the stack button in the card header,
 * positioned between the drag handle and the card title.
 */
function updateStackButton(cardEl, isStacked, count) {
	if (!cardEl) return;
	let btn = cardEl.querySelector('.card-stack-btn');
	const headerTop = cardEl.querySelector('.card-header-top');
	const titleEl = headerTop ? headerTop.querySelector('.card-title-text') : cardEl.querySelector('.card-title-text');

	if (!btn) {
		btn = document.createElement('div');
		btn.className = 'card-stack-btn';
		if (headerTop && titleEl) {
			headerTop.insertBefore(btn, titleEl);
		} else if (headerTop) {
			headerTop.appendChild(btn);
		} else {
			cardEl.insertBefore(btn, cardEl.firstChild);
		}
	} else if (headerTop && titleEl && btn.nextElementSibling !== titleEl) {
		headerTop.insertBefore(btn, titleEl);
	}
	const cardId = cardEl.getAttribute('data-id');
	btn.onclick = (e) => toggleCardStack(e, cardId);

	if (isStacked) {
		btn.className = 'card-stack-btn is-stacked';
		btn.title = `Unstack ${count} dependencies`;
		btn.innerHTML = `<span class="stack-btn-icon">📂</span> <span class="stack-btn-count">${count}</span>`;
	} else {
		btn.className = 'card-stack-btn is-unstacked';
		btn.title = `Stack ${count} dependencies`;
		btn.innerHTML = `<span class="stack-btn-icon">🗂️</span>`;
	}
}

/**
 * Scans all cards on the board (or within a specific container) and initializes stack buttons and auto-stack state.
 */
function initCardStacking(scopeEl = document) {
	const root = scopeEl && typeof scopeEl.querySelectorAll === 'function' ? scopeEl : document;
	const autoStack = localStorage.getItem('board_auto_stack_dependencies') === 'true';

	root.querySelectorAll('.card').forEach(cardEl => {
		// If card is currently a hidden stacked child, skip initiating as parent
		if (cardEl.classList.contains('is-stacked-child')) return;

		const children = getIntraListDependencies(cardEl);
		if (children.length > 0) {
			if (autoStack && cardEl.dataset.userUnstacked !== 'true') {
				stackCard(cardEl, true);
			} else if (cardEl.classList.contains('is-stacked')) {
				if (!autoStack && cardEl.dataset.userStacked !== 'true') {
					unstackCard(cardEl, true);
				} else {
					stackCard(cardEl, true);
				}
			} else {
				updateStackButton(cardEl, false, children.length);
			}
		} else {
			const btn = cardEl.querySelector('.card-stack-btn');
			if (btn) btn.remove();
		}
	});

	if (typeof drawDependencies === 'function') {
		drawDependencies();
	}
}

/**
 * Applied when Board Settings checkbox "Auto-stack dependencies" is toggled and applied.
 */
function applyAutoStackSetting(enabled) {
	document.querySelectorAll('.card').forEach(cardEl => {
		delete cardEl.dataset.userUnstacked;
		delete cardEl.dataset.userStacked;
		if (cardEl.classList.contains('is-stacked-child')) return;
		const children = getIntraListDependencies(cardEl);
		if (children.length > 0) {
			if (enabled) {
				stackCard(cardEl, true);
			} else {
				unstackCard(cardEl, true);
			}
		}
	});
	if (typeof drawDependencies === 'function') {
		drawDependencies();
	}
}

// Explicitly expose on window for cross-script access
window.getIntraListDependencies = getIntraListDependencies;
window.stackCard = stackCard;
window.unstackCard = unstackCard;
window.toggleCardStack = toggleCardStack;
window.updateStackButton = updateStackButton;
window.initCardStacking = initCardStacking;
window.applyAutoStackSetting = applyAutoStackSetting;

// Auto-run when ready
if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', () => {
		setTimeout(initCardStacking, 100);
		initCardHoverQuickMenu();
	});
} else {
	setTimeout(initCardStacking, 100);
	initCardHoverQuickMenu();
}

// ------------------------------------------------------------
// ---- Card Duplication (Editor Button + List Hover Menu) ----
// ------------------------------------------------------------
function askKeepDependenciesOnDuplicate() {
	return new Promise((resolve) => {
		let dlg = document.getElementById('duplicateDepsConfirmDlg');
		if (!dlg) {
			dlg = document.createElement('dialog');
			dlg.id = 'duplicateDepsConfirmDlg';
			dlg.style.cssText = 'padding:0; border:1px solid var(--border); border-radius:8px; width:400px; max-width:92vw; box-shadow:0 10px 28px rgba(0,0,0,0.28); font-family:inherit; background:var(--card, #fff); color:var(--text, #212529);';
			dlg.innerHTML = `
				<div style="padding:14px 18px; border-bottom:1px solid var(--border); font-weight:700; font-size:0.98em;">
					📋 Duplicate Card — Dependencies
				</div>
				<div style="padding:16px 18px; font-size:0.9em; line-height:1.45;">
					This card has dependencies. Would you like to keep them on the duplicated card?
				</div>
				<div style="padding:12px 18px; border-top:1px solid var(--border); display:flex; justify-content:flex-end; gap:8px; background:#f8f9fa;">
					<button type="button" id="dup-deps-cancel" style="padding:6px 12px; border:1px solid var(--border); background:#fff; border-radius:5px; cursor:pointer; font-size:0.85em;">Cancel</button>
					<button type="button" id="dup-deps-clear" style="padding:6px 12px; border:1px solid var(--border); background:#fff; border-radius:5px; cursor:pointer; font-size:0.85em; font-weight:600;">No, Clear</button>
					<button type="button" id="dup-deps-keep" style="padding:6px 12px; border:none; background:#007bff; color:#fff; border-radius:5px; cursor:pointer; font-size:0.85em; font-weight:600;">Yes, Keep</button>
				</div>
			`;
			document.body.appendChild(dlg);
		}

		const cleanup = (val) => {
			dlg.close();
			resolve(val);
		};
		dlg.querySelector('#dup-deps-cancel').onclick = () => cleanup('cancel');
		dlg.querySelector('#dup-deps-clear').onclick = () => cleanup('clear');
		dlg.querySelector('#dup-deps-keep').onclick = () => cleanup('keep');
		dlg.oncancel = (e) => { e.preventDefault(); cleanup('cancel'); };
		dlg.showModal();
	});
}

async function performCardDuplication(boardDir, listDir, filename, hasDeps, origCardEl) {
	let keepDependencies = false;
	if (hasDeps) {
		const choice = await askKeepDependenciesOnDuplicate();
		if (choice === 'cancel') return;
		keepDependencies = (choice === 'keep');
	}

	try {
		const res = await fetch('/api/card/duplicate', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				board_dir: boardDir,
				list_dir: listDir,
				filename: filename,
				keep_dependencies: keepDependencies
			})
		});
		const data = await res.json();
		if (!res.ok || data.status !== 'ok') {
			if (typeof showInlineToast === 'function') {
				showInlineToast(data.message || 'Failed to duplicate card', 'error');
			}
			return;
		}

		// Insert duplicated card directly below the original card in the DOM
		if (origCardEl && typeof window.buildCardElement === 'function') {
			const newCardEl = window.buildCardElement(data.card, boardDir, data.list_dir);
			origCardEl.insertAdjacentElement('afterend', newCardEl);
			if (typeof populateTagPills === 'function') populateTagPills();
			const listEl = origCardEl.closest('.list');
			if (listEl && typeof updateListCardCounters === 'function') {
				updateListCardCounters(listEl);
			}
		}

		if (typeof showInlineToast === 'function') {
			showInlineToast('Card duplicated', 'success');
		}

		// Open the Card Editor on the new duplicate so the user can rename it immediately
		const formDlg = document.getElementById('formDlg');
		if (formDlg && formDlg.open && typeof closeModal === 'function') {
			closeModal(false);
		}
		if (typeof editCard === 'function') {
			await editCard(boardDir, data.list_dir, data.filename, data.id);
			const titleInput = document.getElementById('card_title');
			if (titleInput) {
				titleInput.focus();
				titleInput.select();
			}
		}
	} catch (err) {
		console.error('Error duplicating card:', err);
		if (typeof showInlineToast === 'function') {
			showInlineToast('Network error duplicating card', 'error');
		}
	}
}

window.duplicateCurrentCard = async function () {
	const boardDir = (window.APP_CONFIG && window.APP_CONFIG.boardDir) || '';
	const listDir = document.getElementById('list_dir')?.value || '';
	const filename = document.getElementById('card_filename')?.value || '';
	if (!boardDir || !listDir || !filename) return;

	const hasDeps = document.querySelectorAll('#dep-list .dep-item').length > 0;
	const origCardEl = Array.from(document.querySelectorAll('.card')).find(
		el => el.getAttribute('data-file') === filename && (el.getAttribute('data-list-dir') || el.closest('.list')?.getAttribute('data-dir')) === listDir
	) || null;

	await performCardDuplication(boardDir, listDir, filename, hasDeps, origCardEl);
};

function initCardHoverQuickMenu() {
	if (document.getElementById('cardHoverQuickTrigger')) return;

	const trigger = document.createElement('button');
	trigger.type = 'button';
	trigger.id = 'cardHoverQuickTrigger';
	trigger.title = 'Card Actions';
	trigger.textContent = '•••';
	trigger.style.cssText = 'display:none; position:fixed; z-index:950; padding:1px 6px; font-size:12px; font-weight:700; line-height:1.2; background:rgba(255,255,255,0.95); color:#495057; border:1px solid var(--border, #ced4da); border-radius:4px; box-shadow:0 2px 6px rgba(0,0,0,0.12); cursor:pointer;';

	const menu = document.createElement('div');
	menu.id = 'cardHoverQuickMenu';
	menu.style.cssText = 'display:none; position:fixed; z-index:951; min-width:155px; background:var(--card, #fff); border:1px solid var(--border, #ced4da); border-radius:6px; box-shadow:0 6px 18px rgba(0,0,0,0.16); padding:4px;';

	const makeMenuItem = (label, color = 'var(--text, #212529)') => {
		const b = document.createElement('button');
		b.type = 'button';
		b.textContent = label;
		b.style.cssText = `display:flex; align-items:center; gap:6px; width:100%; text-align:left; padding:6px 10px; border:none; background:transparent; color:${color}; font-size:12.5px; font-weight:600; border-radius:4px; cursor:pointer;`;
		b.addEventListener('mouseenter', () => { b.style.background = '#f1f3f5'; });
		b.addEventListener('mouseleave', () => { b.style.background = 'transparent'; });
		return b;
	};

	const dupBtn = makeMenuItem('📋 Duplicate');
	const isRiskBoard = Boolean((window.APP_CONFIG && window.APP_CONFIG.boardDir || '').endsWith('/.risk_management'));
	const convertTplBtn = isRiskBoard ? makeMenuItem('🧩 Convert into risk template') : null;
	const copyLinkBtn = makeMenuItem('🔗 Copy card link');
	const archiveBtn = makeMenuItem('📦 Archive');
	const deleteBtn = makeMenuItem('❌ Delete', '#dc3545');

	menu.appendChild(dupBtn);
	if (convertTplBtn) menu.appendChild(convertTplBtn);
	menu.appendChild(copyLinkBtn);
	menu.appendChild(archiveBtn);
	menu.appendChild(deleteBtn);
	document.body.appendChild(trigger);
	document.body.appendChild(menu);

	let activeHoverCard = null;
	let hideTimer = null;

	const scheduleHide = () => {
		if (hideTimer) clearTimeout(hideTimer);
		hideTimer = setTimeout(() => {
			trigger.style.display = 'none';
			menu.style.display = 'none';
			activeHoverCard = null;
		}, 110);
	};

	const cancelHide = () => {
		if (hideTimer) {
			clearTimeout(hideTimer);
			hideTimer = null;
		}
	};

	const showTriggerForCard = (cardEl) => {
		cancelHide();
		activeHoverCard = cardEl;
		const rect = cardEl.getBoundingClientRect();
		trigger.style.top = `${Math.max(4, rect.top + 4)}px`;
		trigger.style.left = `${Math.max(4, rect.right - 30)}px`;
		trigger.style.display = 'block';
	};

	document.addEventListener('mouseover', (e) => {
		if (e.target.closest('#cardHoverQuickTrigger') || e.target.closest('#cardHoverQuickMenu')) {
			cancelHide();
			return;
		}
		const cardEl = e.target.closest('.card');
		if (cardEl && document.querySelector('.canvas')?.contains(cardEl)) {
			if (activeHoverCard !== cardEl) {
				menu.style.display = 'none';
			}
			showTriggerForCard(cardEl);
		} else if (activeHoverCard) {
			scheduleHide();
		}
	});

	trigger.addEventListener('mouseenter', () => {
		cancelHide();
		const r = trigger.getBoundingClientRect();
		menu.style.top = `${r.bottom + 2}px`;
		menu.style.left = `${Math.max(4, r.right - 155)}px`;
		menu.style.display = 'block';
	});
	trigger.addEventListener('click', (e) => {
		e.stopPropagation();
		const r = trigger.getBoundingClientRect();
		menu.style.top = `${r.bottom + 2}px`;
		menu.style.left = `${Math.max(4, r.right - 155)}px`;
		menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
	});

	menu.addEventListener('mouseenter', cancelHide);
	menu.addEventListener('mouseleave', scheduleHide);
	trigger.addEventListener('mouseleave', scheduleHide);

	const getHoveredCardContext = () => {
		const cardEl = activeHoverCard;
		trigger.style.display = 'none';
		menu.style.display = 'none';
		if (!cardEl) return null;
		const boardDir = (window.APP_CONFIG && window.APP_CONFIG.boardDir) || '';
		const listDir = cardEl.getAttribute('data-list-dir') || cardEl.closest('.list')?.getAttribute('data-dir') || '';
		const filename = cardEl.getAttribute('data-file') || '';
		const cardId = cardEl.getAttribute('data-id') || '';
		const hasDeps = ((cardEl.getAttribute('data-deps') || '').trim().length > 0);
		return { cardEl, boardDir, listDir, filename, cardId, hasDeps };
	};

	dupBtn.addEventListener('click', async (e) => {
		e.stopPropagation();
		const ctx = getHoveredCardContext();
		if (!ctx || !ctx.boardDir || !ctx.listDir || !ctx.filename) return;
		await performCardDuplication(ctx.boardDir, ctx.listDir, ctx.filename, ctx.hasDeps, ctx.cardEl);
	});

	if (convertTplBtn) {
		convertTplBtn.addEventListener('click', async (e) => {
			e.stopPropagation();
			const ctx = getHoveredCardContext();
			if (!ctx || !ctx.boardDir || !ctx.listDir || !ctx.filename) return;
			if (typeof window.openConvertRiskTemplateModal === 'function') {
				await window.openConvertRiskTemplateModal(ctx);
			}
		});
	}

	copyLinkBtn.addEventListener('click', async (e) => {
		e.stopPropagation();
		const ctx = getHoveredCardContext();
		if (!ctx || !ctx.boardDir || !ctx.cardId) return;
		const url = `${window.location.origin}/board/${encodeURIComponent(ctx.boardDir)}/card/${encodeURIComponent(ctx.cardId)}`;
		try {
			await navigator.clipboard.writeText(url);
			if (typeof showInlineToast === 'function') showInlineToast('Card link copied to clipboard!', 'success');
		} catch (_) {
			if (typeof showInlinePrompt === 'function') showInlinePrompt('Copy card link:', url);
		}
	});

	archiveBtn.addEventListener('click', async (e) => {
		e.stopPropagation();
		const ctx = getHoveredCardContext();
		if (!ctx || !ctx.boardDir || !ctx.listDir || !ctx.filename) return;
		const confirmed = await showInlineConfirm('Are you sure you want to archive this card?', { confirmText: 'Archive' });
		if (!confirmed) return;
		try {
			const res = await fetch('/api/card/archive', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ board_dir: ctx.boardDir, list_dir: ctx.listDir, filename: ctx.filename })
			});
			if (res.ok) {
				if (typeof removeCardFromDOM === 'function' && !removeCardFromDOM(null, ctx.filename)) {
					location.reload();
				}
				if (typeof showInlineToast === 'function') showInlineToast('Card archived', 'success');
			}
		} catch (err) {
			console.error('Archive failed:', err);
		}
	});

	deleteBtn.addEventListener('click', async (e) => {
		e.stopPropagation();
		const ctx = getHoveredCardContext();
		if (!ctx || !ctx.boardDir || !ctx.listDir || !ctx.filename) return;
		const confirmed = await showInlineConfirm('Are you sure you want to PERMANENTLY delete this card?', { danger: true, confirmText: 'Delete' });
		if (!confirmed) return;
		try {
			const res = await fetch('/api/delete_card', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ board: ctx.boardDir, list: ctx.listDir, filename: ctx.filename })
			});
			const data = await res.json();
			if (data.status === 'ok') {
				if (typeof removeCardFromDOM === 'function' && !removeCardFromDOM(null, ctx.filename)) {
					location.reload();
				}
				if (typeof showInlineToast === 'function') showInlineToast('Card deleted', 'success');
			} else if (typeof showInlineToast === 'function') {
				showInlineToast('Error deleting card: ' + (data.message || 'Unknown error'), 'error');
			}
		} catch (err) {
			console.error('Delete failed:', err);
		}
	});
}
