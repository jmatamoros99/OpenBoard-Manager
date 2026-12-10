// -------------------------------------------------------------------------
// ---- OpenBoard Roadmap Export Engine (PDF & DOCX Client-Side Generator) ----
// -------------------------------------------------------------------------

/**
 * Open the Roadmap Export Options Modal
 */
function openRoadmapExportModal() {
	let modalEl = document.getElementById('roadmap-export-modal');
	if (!modalEl) {
		createRoadmapExportModalDOM();
		modalEl = document.getElementById('roadmap-export-modal');
	}
	if (modalEl) {
		modalEl.style.display = 'flex';
		const statusEl = document.getElementById('roadmap-export-status');
		if (statusEl) {
			statusEl.style.display = 'none';
			statusEl.innerText = '';
		}
		const btn = document.getElementById('btn-confirm-roadmap-export');
		if (btn) {
			btn.disabled = false;
			btn.innerText = '📥 Download Report';
		}
	}
}

/**
 * Close the Roadmap Export Options Modal
 */
function closeRoadmapExportModal() {
	const modalEl = document.getElementById('roadmap-export-modal');
	if (modalEl) {
		modalEl.style.display = 'none';
	}
}

/**
 * Dynamically construct the Export Modal DOM
 */
function createRoadmapExportModalDOM() {
	const modalContainer = document.createElement('div');
	modalContainer.id = 'roadmap-export-modal';
	modalContainer.style = "display: none; position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.55); z-index: 10020; align-items: center; justify-content: center; backdrop-filter: blur(2px);";

	modalContainer.innerHTML = `
		<div style="background: #ffffff; border-radius: 8px; width: 460px; max-width: 95vw; box-shadow: 0 10px 30px rgba(0,0,0,0.3); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; overflow: hidden; border: 1px solid #ced4da;">
			<!-- Modal Header -->
			<div style="padding: 14px 18px; background: #FAF6ED; border-bottom: 1px solid #D8CEBA; display: flex; justify-content: space-between; align-items: center;">
				<div style="display: flex; align-items: center; gap: 8px;">
					<span style="font-size: 18px;">📥</span>
					<h4 style="margin: 0; font-size: 15px; font-weight: 700; color: #343A40;">Export Roadmap Report</h4>
				</div>
				<button onclick="closeRoadmapExportModal()" style="border: none; background: transparent; font-size: 16px; cursor: pointer; color: #6c757d; padding: 2px 6px;">✕</button>
			</div>

			<!-- Modal Body -->
			<div style="padding: 18px; display: flex; flex-direction: column; gap: 16px;">
				<!-- Scope Option -->
				<div>
					<label style="display: block; font-size: 12px; font-weight: 700; color: #495057; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;">1. Export Scope</label>
					<div style="display: flex; flex-direction: column; gap: 8px;">
						<label style="display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border: 1px solid #dee2e6; border-radius: 6px; cursor: pointer; background: #fdfdfd;" id="scope-visual-label">
							<input type="radio" name="export-scope" value="visual" style="margin-top: 3px;" onchange="updateExportScopeUI()">
							<div>
								<div style="font-size: 13px; font-weight: 600; color: #212529;">🖼️ Dashboard Visuals Only</div>
								<div style="font-size: 11px; color: #6c757d; margin-top: 2px;">One single horizontal page covering all workstreams and milestones across the active timeframe.</div>
							</div>
						</label>
						<label style="display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border: 2px solid #007bff; border-radius: 6px; cursor: pointer; background: #f0f7ff;" id="scope-full-label">
							<input type="radio" name="export-scope" value="full" checked style="margin-top: 3px;" onchange="updateExportScopeUI()">
							<div>
								<div style="font-size: 13px; font-weight: 600; color: #0056b3;">📄 Full Report (Visual + Clickable Index + Cards)</div>
								<div style="font-size: 11px; color: #495057; margin-top: 2px;">Page 1: Horizontal dashboard visual. Subsequent pages: Clickable index and detailed workstream cards breakdown.</div>
							</div>
						</label>
					</div>
				</div>

				<!-- Format Option -->
				<div>
					<label style="display: block; font-size: 12px; font-weight: 700; color: #495057; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;">2. Output Format</label>
					<div id="export-format-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
						<label style="display: none; align-items: center; gap: 8px; padding: 10px 14px; border: 1px solid #dee2e6; border-radius: 6px; cursor: pointer; background: #fdfdfd;" id="format-png-label">
							<input type="radio" name="export-format" value="png" onchange="updateExportFormatUI()">
							<div>
								<div style="font-size: 13px; font-weight: 700; color: #0f766e;">PNG Image</div>
								<div style="font-size: 10px; color: #6c757d;">.png (High-res visual)</div>
							</div>
						</label>
						<label style="display: flex; align-items: center; gap: 8px; padding: 10px 14px; border: 2px solid #dc3545; border-radius: 6px; cursor: pointer; background: #fff8f8;" id="format-pdf-label">
							<input type="radio" name="export-format" value="pdf" checked onchange="updateExportFormatUI()">
							<div>
								<div style="font-size: 13px; font-weight: 700; color: #c82333;">PDF Document</div>
								<div style="font-size: 10px; color: #6c757d;">.pdf (Print-ready)</div>
							</div>
						</label>
						<label style="display: flex; align-items: center; gap: 8px; padding: 10px 14px; border: 1px solid #dee2e6; border-radius: 6px; cursor: pointer; background: #fdfdfd;" id="format-docx-label">
							<input type="radio" name="export-format" value="docx" onchange="updateExportFormatUI()">
							<div>
								<div style="font-size: 13px; font-weight: 700; color: #2b579a;">Word Document</div>
								<div style="font-size: 10px; color: #6c757d;">.docx (Editable)</div>
							</div>
						</label>
					</div>
				</div>

				<!-- PNG PPI Option (Visible when PNG format is selected) -->
				<div id="export-ppi-section" style="display: none;">
					<label for="export-png-ppi" style="display: block; font-size: 12px; font-weight: 700; color: #495057; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">3. Resolution (PPI)</label>
					<select id="export-png-ppi" style="width: 100%; padding: 7px 10px; border: 1px solid #ced4da; border-radius: 6px; font-size: 13px; background: #ffffff; color: #212529;">
						<option value="96">96 ppi (Screen / Compact)</option>
						<option value="150">150 ppi (Medium)</option>
						<option value="300" selected>300 ppi (Print / High-Res Default)</option>
						<option value="600">600 ppi (Ultra High-Res)</option>
					</select>
				</div>

				<!-- Paper Size Option -->
				<div id="export-paper-section">
					<label style="display: block; font-size: 12px; font-weight: 700; color: #495057; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">3. Paper Size</label>
					<div style="display: flex; gap: 16px;">
						<label style="display: flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer;">
							<input type="radio" name="export-paper" value="a4" checked> A4 (Standard)
						</label>
						<label style="display: flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer;">
							<input type="radio" name="export-paper" value="letter"> US Letter
						</label>
					</div>
				</div>

				<!-- Status progress banner -->
				<div id="roadmap-export-status" style="display: none; padding: 8px 12px; border-radius: 4px; font-size: 12px; font-weight: 500; background: #e8f4fd; color: #0056b3; border: 1px solid #b8daff; text-align: center;"></div>
			</div>

			<!-- Modal Footer -->
			<div style="padding: 12px 18px; background: #f8f9fa; border-top: 1px solid #dee2e6; display: flex; justify-content: flex-end; gap: 10px;">
				<button onclick="closeRoadmapExportModal()" style="padding: 7px 14px; border: 1px solid #ced4da; background: #ffffff; border-radius: 4px; font-size: 13px; font-weight: 600; cursor: pointer; color: #495057;">Cancel</button>
				<button id="btn-confirm-roadmap-export" onclick="executeRoadmapExport()" style="padding: 7px 18px; border: none; background: #007bff; color: #ffffff; border-radius: 4px; font-size: 13px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 6px;">📥 Download Report</button>
			</div>
		</div>
	`;

	document.body.appendChild(modalContainer);
}

/**
 * Update UI highlighting when selecting export scope
 */
function updateExportScopeUI() {
	const scope = document.querySelector('input[name="export-scope"]:checked')?.value || 'full';
	const visualLabel = document.getElementById('scope-visual-label');
	const fullLabel = document.getElementById('scope-full-label');
	const pngLabel = document.getElementById('format-png-label');
	const formatGrid = document.getElementById('export-format-grid');
	if (visualLabel && fullLabel) {
		if (scope === 'visual') {
			visualLabel.style.border = '2px solid #007bff';
			visualLabel.style.background = '#f0f7ff';
			fullLabel.style.border = '1px solid #dee2e6';
			fullLabel.style.background = '#fdfdfd';
			if (pngLabel) pngLabel.style.display = 'flex';
			if (formatGrid) formatGrid.style.gridTemplateColumns = '1fr 1fr 1fr';
			const pngRadio = document.querySelector('input[name="export-format"][value="png"]');
			if (pngRadio) pngRadio.checked = true;
		} else {
			fullLabel.style.border = '2px solid #007bff';
			fullLabel.style.background = '#f0f7ff';
			visualLabel.style.border = '1px solid #dee2e6';
			visualLabel.style.background = '#fdfdfd';
			if (pngLabel) pngLabel.style.display = 'none';
			if (formatGrid) formatGrid.style.gridTemplateColumns = '1fr 1fr';
			const checkedFmt = document.querySelector('input[name="export-format"]:checked')?.value;
			if (checkedFmt === 'png') {
				const pdfRadio = document.querySelector('input[name="export-format"][value="pdf"]');
				if (pdfRadio) pdfRadio.checked = true;
			}
		}
		updateExportFormatUI();
	}
}

/**
 * Update UI highlighting when selecting export format
 */
function updateExportFormatUI() {
	const format = document.querySelector('input[name="export-format"]:checked')?.value || 'pdf';
	const pngLabel = document.getElementById('format-png-label');
	const pdfLabel = document.getElementById('format-pdf-label');
	const docxLabel = document.getElementById('format-docx-label');
	const ppiSection = document.getElementById('export-ppi-section');
	const paperSection = document.getElementById('export-paper-section');

	if (pngLabel) {
		pngLabel.style.border = format === 'png' ? '2px solid #0f766e' : '1px solid #dee2e6';
		pngLabel.style.background = format === 'png' ? '#f0fdfa' : '#fdfdfd';
	}
	if (pdfLabel) {
		pdfLabel.style.border = format === 'pdf' ? '2px solid #dc3545' : '1px solid #dee2e6';
		pdfLabel.style.background = format === 'pdf' ? '#fff8f8' : '#fdfdfd';
	}
	if (docxLabel) {
		docxLabel.style.border = format === 'docx' ? '2px solid #2b579a' : '1px solid #dee2e6';
		docxLabel.style.background = format === 'docx' ? '#f4f7fb' : '#fdfdfd';
	}
	if (ppiSection) ppiSection.style.display = format === 'png' ? 'block' : 'none';
	if (paperSection) paperSection.style.display = format === 'png' ? 'none' : 'block';
}

/**
 * Master Export Execution Controller
 */
async function executeRoadmapExport() {
	const format = document.querySelector('input[name="export-format"]:checked')?.value || 'pdf';
	const scope = document.querySelector('input[name="export-scope"]:checked')?.value || 'full';
	const paperSize = document.querySelector('input[name="export-paper"]:checked')?.value || 'a4';
	const ppi = parseInt(document.getElementById('export-png-ppi')?.value || '300', 10) || 300;

	const statusEl = document.getElementById('roadmap-export-status');
	const btn = document.getElementById('btn-confirm-roadmap-export');
	
	if (statusEl) {
		statusEl.style.display = 'block';
		statusEl.style.background = '#e8f4fd';
		statusEl.style.color = '#0056b3';
		statusEl.style.borderColor = '#b8daff';
		statusEl.innerText = '⏳ Capturing high-resolution dashboard visuals...';
	}
	if (btn) btn.disabled = true;

	try {
		// 1. Capture Dashboard Visual Image in Auto-Fit mode
		const snapshotScale = format === 'png' ? (ppi / 96) : 2;
		const snapshotBaseW = format === 'png' ? 1800 : 2400;
		const visualData = await captureRoadmapVisualSnapshot(snapshotBaseW, snapshotScale);

		// 2. Collect full scheduled card data if full report requested
		let reportData = null;
		if (scope === 'full' && format !== 'png') {
			if (statusEl) statusEl.innerText = '⏳ Compiling workstream card details & tags...';
			reportData = await fetchRoadmapReportData();
		}

		// 3. Delegate to format-specific export generator
		if (format === 'png') {
			if (statusEl) statusEl.innerText = `⏳ Exporting ${ppi} ppi PNG image...`;
			const boardTitle = (window.APP_CONFIG && window.APP_CONFIG.boardName) ? window.APP_CONFIG.boardName : 'OpenBoard';
			const safeName = boardTitle.replace(/[^a-zA-Z0-9_\-]/g, '_');
			const bytes = stampPngDpi(dataUrlToUint8Array(visualData.dataUrl), ppi);
			downloadBlobFile(new Blob([bytes], { type: 'image/png' }), `${safeName}_Roadmap_Visual_${ppi}ppi.png`);
		} else if (format === 'pdf') {
			if (statusEl) statusEl.innerText = '⏳ Building PDF document...';
			await generateRoadmapPdf({ scope, paperSize }, visualData, reportData);
		} else if (format === 'docx') {
			if (statusEl) statusEl.innerText = '⏳ Building Word document (.docx)...';
			await generateRoadmapDocx({ scope, paperSize }, visualData, reportData);
		}

		if (statusEl) {
			statusEl.style.background = '#d4edda';
			statusEl.style.color = '#155724';
			statusEl.style.borderColor = '#c3e6cb';
			statusEl.innerText = '✅ Report downloaded successfully!';
		}

		setTimeout(() => {
			closeRoadmapExportModal();
		}, 1200);

	} catch (err) {
		console.error("Roadmap export error:", err);
		if (statusEl) {
			statusEl.style.background = '#f8d7da';
			statusEl.style.color = '#721c24';
			statusEl.style.borderColor = '#f5c6cb';
			statusEl.innerText = '❌ Error generating export: ' + (err.message || err);
		}
		if (btn) btn.disabled = false;
	}
}

/**
 * Capture the full Roadmap Visual in Auto-Fit mode
 * Fixed: Locks workstream channels column to the absolute LEFT side
 * Fixed: Removes opacity: 0 to ensure crisp non-transparent rendering in html2canvas
 */
async function captureRoadmapVisualSnapshot(exportWidth = 2400, scaleFactor = 2) {
	if (typeof html2canvas === 'undefined') {
		throw new Error("html2canvas library is not loaded.");
	}

	// 1. Ensure timeline bounds are up to date
	calculateTimelineBounds();
	const columnsArray = generateTimelineColumns();
	const totalColsCount = columnsArray.length;
	const streamColWidth = calculateWorkstreamColumnWidth();

	// Calculate Auto-Fit cell width for the export resolution
	const usableWidth = Math.max(200, exportWidth - streamColWidth);
	const cellWidth = Math.floor(usableWidth / totalColsCount);
	const actualTotalWidth = (totalColsCount * cellWidth) + streamColWidth;

	// 2. Create offscreen container anchored at (0, 0)
	// Note: Do NOT use opacity: 0 as html2canvas respects opacity and renders transparent pixels!
	const offscreenContainer = document.createElement('div');
	offscreenContainer.style = `position: absolute; left: 0px; top: 0px; width: ${actualTotalWidth}px; background: #ffffff; z-index: -9999; pointer-events: none; box-sizing: border-box; overflow: visible; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;`;
	document.body.appendChild(offscreenContainer);

	const prevScrollX = window.scrollX;
	const prevScrollY = window.scrollY;

	try {
		window.scrollTo(0, 0);

		// Render Calendar Header (sticky dark cream with global milestones)
		renderCalendarHeader(columnsArray, cellWidth, offscreenContainer, streamColWidth);

		// Render each workstream lane
		cachedStreams.forEach(stream => {
			renderWorkstreamCardLane(stream, columnsArray, cellWidth, offscreenContainer, streamColWidth);
		});

		// CRITICAL FIX: Convert sticky positioning to absolute left: 0 in rows
		// 1. Calendar Header Row: Keep in flow as relative, lock corner block to left: 0
		const headerRow = offscreenContainer.querySelector('.roadmap-calendar-header');
		if (headerRow) {
			headerRow.style.position = 'relative';
			headerRow.style.top = '0px';
			headerRow.style.left = '0px';
			const cornerBlock = headerRow.firstElementChild;
			if (cornerBlock) {
				cornerBlock.style.position = 'absolute';
				cornerBlock.style.left = '0px';
				cornerBlock.style.top = '0px';
			}
		}

		// 2. Workstream Card Lanes: Keep rows relative, lock label block to left: 0
		const laneRows = offscreenContainer.querySelectorAll('.roadmap-calendar-header ~ div');
		laneRows.forEach(row => {
			row.style.position = 'relative';
			const labelBlock = row.firstElementChild;
			if (labelBlock) {
				labelBlock.style.position = 'absolute';
				labelBlock.style.left = '0px';
				labelBlock.style.top = '0px';
			}
		});

		// Small layout settling tick for font metrics and measurements
		await new Promise(r => setTimeout(r, 60));

		// Snapshot via html2canvas with requested DPI/scale (clamped to safe canvas width)
		const safeScale = Math.max(1, Math.min(Number(scaleFactor) || 2, 12000 / Math.max(1, actualTotalWidth)));
		const canvas = await html2canvas(offscreenContainer, {
			scale: safeScale,
			useCORS: true,
			backgroundColor: '#ffffff',
			logging: false,
			width: actualTotalWidth,
			height: offscreenContainer.scrollHeight,
			x: 0,
			y: 0,
			scrollX: 0,
			scrollY: 0
		});

		const dataUrl = canvas.toDataURL('image/png');
		return {
			dataUrl: dataUrl,
			width: canvas.width,
			height: canvas.height,
			aspectRatio: canvas.width / canvas.height
		};
	} finally {
		window.scrollTo(prevScrollX, prevScrollY);
		// Always remove offscreen container
		if (offscreenContainer.parentNode) {
			offscreenContainer.parentNode.removeChild(offscreenContainer);
		}
	}
}

/**
 * Fetch and organize complete board and card data for the report
 * Includes only scheduled cards assigned to workstreams, and resolves tag IDs to names and colors.
 */
async function fetchRoadmapReportData() {
	const bDir = window.APP_CONFIG.boardDir;
	const res = await fetch(`/api/board/data/${encodeURIComponent(bDir)}`).then(r => r.json());
	if (res.status === 'error') {
		throw new Error(res.message || "Failed to load board data");
	}

	// 1. Build Tag Dictionary: tag-id -> { name, color }
	const tagMap = new Map();
	if (res.global_tags) {
		if (Array.isArray(res.global_tags.categories)) {
			res.global_tags.categories.forEach(cat => {
				if (Array.isArray(cat.tags)) {
					cat.tags.forEach(t => {
						if (t && t.id) {
							tagMap.set(t.id, { name: t.name || t.id, color: t.color || '#6c757d' });
							tagMap.set(t.name, { name: t.name, color: t.color || '#6c757d' });
						}
					});
				}
			});
		} else if (typeof res.global_tags === 'object') {
			Object.keys(res.global_tags).forEach(k => {
				const val = res.global_tags[k];
				if (typeof val === 'string') {
					tagMap.set(k, { name: k, color: val });
				} else if (val && typeof val === 'object') {
					tagMap.set(k, { name: val.name || k, color: val.color || '#6c757d' });
				}
			});
		}
	}

	const allCards = [];
	const cardMap = new Map(); // id -> card

	(res.lists || []).forEach(list => {
		(list.cards || []).forEach(card => {
			const meta = card.meta || {};
			const clean = (v) => (!v || v === 'None' || v === 'none') ? '' : String(v).trim();
			
			const rawLabels = Array.isArray(meta.labels) ? meta.labels : (Array.isArray(card.labels) ? card.labels : []);
			// Resolve tag IDs to real names and colors
			const resolvedTags = rawLabels.map(labelVal => {
				if (tagMap.has(labelVal)) {
					return tagMap.get(labelVal);
				}
				return { name: String(labelVal).replace(/^tag-\d+$/i, 'Tag'), color: '#6c757d' };
			});

			const pMeta = (meta.planning && typeof meta.planning === 'object') ? meta.planning : {};
			const cardObj = {
				id: card.id,
				title: card.title || 'Untitled Card',
				html: sanitizeColorFunctions(card.html || (card.content ? `<p>${card.content}</p>` : '')),
				content: card.content || '',
				start_date: clean(card.start_date || meta.start_date || meta.startDate),
				deadline: clean(card.deadline || meta.deadline),
				duration: clean(card.duration || meta.duration || '0d'),
				progress: parseInt(card.progress || meta.progress || 0) || 0,
				workstream_id: clean(card.workstream_id || meta.workstream_id || '0'),
				labels: rawLabels,
				resolvedTags: resolvedTags,
				depends_on: Array.isArray(meta.depends_on) ? meta.depends_on : [],
				attachments: Array.isArray(meta.attachments) ? meta.attachments : [],
				listName: list.name || '',
				planning: {
					effort_points: pMeta.effort_points !== undefined && pMeta.effort_points !== null ? pMeta.effort_points : '',
					effort_tshirt: pMeta.effort_tshirt || '',
					priority_score: pMeta.priority_score !== undefined && pMeta.priority_score !== null ? pMeta.priority_score : '',
					priority_label: pMeta.priority_label || ''
				}
			};

			allCards.push(cardObj);
			cardMap.set(cardObj.id, cardObj);
		});
	});

	// Filter to ONLY scheduled cards in active workstreams
	const scheduledCards = allCards.filter(c => {
		const hasStream = c.workstream_id && c.workstream_id !== '0' && c.workstream_id.toLowerCase() !== 'none';
		const hasDates = c.start_date && c.deadline;
		return hasStream && hasDates;
	});

	const scheduledCardIds = new Set(scheduledCards.map(c => String(c.id)));

	// Compute Dependents / Blocks (Cards that depend on this one)
	allCards.forEach(c => {
		c.dependents = [];
	});
	allCards.forEach(source => {
		(source.depends_on || []).forEach(targetId => {
			const target = cardMap.get(targetId);
			if (target) {
				target.dependents.push({ id: source.id, title: source.title });
			}
		});
	});

	// Group scheduled cards by workstream, ordered chronologically
	const streamsWithCards = (cachedStreams || []).map(stream => {
		const cards = scheduledCards.filter(c => String(c.workstream_id) === String(stream.id));
		cards.sort((a, b) => dayjs(a.start_date).unix() - dayjs(b.start_date).unix());

		return {
			stream: stream,
			cards: cards
		};
	});

	return {
		boardName: res.board_name || window.APP_CONFIG.boardName || 'Project Board',
		boardDir: bDir,
		streamsWithCards: streamsWithCards,
		cardMap: cardMap,
		tagMap: tagMap,
		scheduledCardIds: scheduledCardIds,
		timelineStart: timelineStart ? timelineStart.format('YYYY-MM-DD') : '',
		timelineEnd: timelineEnd ? timelineEnd.format('YYYY-MM-DD') : ''
	};
}

/**
 * Sanitize modern CSS color functions from HTML to prevent parser crashes
 */
function sanitizeColorFunctions(html) {
	if (!html) return '';
	return html
		.replace(/color\([^)]+\)/gi, '#495057')
		.replace(/oklch\([^)]+\)/gi, '#495057')
		.replace(/lab\([^)]+\)/gi, '#495057');
}

/**
 * Extract clean attachment filenames or link labels from card HTML
 */
function extractCardAttachments(card) {
	const attachments = [];
	
	// Add explicit attachments if present in metadata
	if (Array.isArray(card.attachments)) {
		card.attachments.forEach(att => {
			const name = typeof att === 'string' ? att : (att.name || att.url || 'Attachment');
			if (name) attachments.push(name);
		});
	}

	// Parse links from HTML
	if (card.html) {
		const tempDiv = document.createElement('div');
		tempDiv.innerHTML = card.html;
		tempDiv.querySelectorAll('a').forEach(a => {
			const href = a.getAttribute('href') || '';
			const text = a.innerText.trim();
			if (href.includes('/api/assets/') || text.toLowerCase().includes('attachment:') || href.match(/\.(pdf|docx|xlsx|pptx|png|jpg|jpeg|zip)$/i)) {
				const label = text.replace(/^📄\s*Attachment:\s*/i, '').trim() || href.split('/').pop();
				if (label && !attachments.includes(label)) {
					attachments.push(label);
				}
			}
		});
	}

	return attachments;
}

/**
 * Determine progress bar color based on card percentage
 */
function getProgressColor(progress) {
	if (progress <= 25) return '#dc3545';
	if (progress <= 50) return '#fd7e14';
	if (progress <= 75) return '#ffc107';
	return '#28a745';
}

/**
 * PDF Generator:
 * Page 1: Landscape (Full Dashboard Visual)
 * Pages 2+: Portrait (Table of Contents & Workstream Cards Breakdown)
 * Architecture: Renders page-by-page into calibrated A4/Letter DOM containers.
 * Prevents browser canvas height limits, guarantees 100% visible pages, avoids splitting cards in half,
 * and attaches native clickable PDF jump links.
 */
async function generateRoadmapPdf(options, visualData, reportData) {
	if (!window.jspdf || !window.jspdf.jsPDF) {
		throw new Error("jsPDF library is not loaded.");
	}

	const { jsPDF } = window.jspdf;
	const paperSize = options.paperSize || 'a4';

	// Page 1: Landscape orientation
	const doc = new jsPDF({
		orientation: 'landscape',
		unit: 'mm',
		format: paperSize
	});

	const pageW = doc.internal.pageSize.getWidth();
	const pageH = doc.internal.pageSize.getHeight();

	const boardTitle = (reportData ? reportData.boardName : window.APP_CONFIG.boardName) || 'Strategic Roadmap';
	const exportDate = dayjs().format('YYYY-MM-DD HH:mm');
	const dateRange = (timelineStart && timelineEnd) ? `${timelineStart.format('DD MMM YYYY')} – ${timelineEnd.format('DD MMM YYYY')}` : '';

	// ---- PAGE 1: TITLE & LANDSCAPE DASHBOARD VISUAL ----
	doc.setFont('helvetica', 'bold');
	doc.setFontSize(15);
	doc.setTextColor(40, 45, 50);
	doc.text(`${boardTitle} — Strategic Roadmap`, 12, 12);

	doc.setFont('helvetica', 'normal');
	doc.setFontSize(9);
	doc.setTextColor(108, 117, 125);
	doc.text(`Exported: ${exportDate}   |   Timeframe: ${dateRange}`, 12, 17);

	// Scale and position the visual image within margins
	const marginX = 12;
	const marginTop = 22;
	const marginB = 10;
	const availW = pageW - (marginX * 2);
	const availH = pageH - marginTop - marginB;

	let imgW = availW;
	let imgH = imgW / visualData.aspectRatio;

	if (imgH > availH) {
		imgH = availH;
		imgW = imgH * visualData.aspectRatio;
	}

	const imgX = marginX + (availW - imgW) / 2;
	const imgY = marginTop + (availH - imgH) / 2;

	doc.addImage(visualData.dataUrl, 'PNG', imgX, imgY, imgW, imgH, undefined, 'FAST');

	// ---- IF FULL REPORT: APPEND PORTRAIT CARDS INFORMATION PAGES (NATIVE SELECTABLE TEXT & LINKS) ----
	if (options.scope === 'full' && reportData) {
		const statusEl = document.getElementById('roadmap-export-status');
		const portW = paperSize === 'letter' ? 215.9 : 210;
		const portH = paperSize === 'letter' ? 279.4 : 297;
		const portMargin = 12;
		const portUsableW = portW - (portMargin * 2);
		const headerY = portMargin + 4;
		const contentTopY = portMargin + 11;
		const contentBottomY = portH - portMargin - 4;

		function pdfSafeText(s) {
			return String(s ?? '')
				.replace(/[\u2018\u2019]/g, "'")
				.replace(/[\u201C\u201D]/g, '"')
				.replace(/\u2014/g, ' - ')
				.replace(/\u2013/g, '-')
				.replace(/\u2022/g, '*')
				.replace(/\u2610/g, '[ ]')
				.replace(/\u2611|\u2705/g, '[x]')
				.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')
				.replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '');
		}

		function hexToRgb(hex) {
			const h = cssColorToHex6(hex) || '343A40';
			return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
		}

		if (statusEl) statusEl.innerText = '⏳ Preparing images for PDF...';
		const pdfImgCache = new Map();
		const uniqueImgSrcs = new Set();
		for (const group of reportData.streamsWithCards) {
			for (const card of (group.cards || [])) {
				const rawHtml = card.html || card.content || '';
				if (rawHtml.includes('<img')) {
					const tmp = document.createElement('div');
					tmp.innerHTML = rawHtml;
					tmp.querySelectorAll('img').forEach(img => {
						const src = img.getAttribute('src');
						if (src) uniqueImgSrcs.add(src);
					});
				}
			}
		}
		for (const src of uniqueImgSrcs) {
			try {
				let loadSrc = src;
				let revoke = false;
				if (!src.startsWith('data:image/')) {
					const resp = await fetch(src);
					if (!resp.ok) continue;
					const blob = await resp.blob();
					loadSrc = URL.createObjectURL(blob);
					revoke = true;
				}
				const loaded = await new Promise((resolve) => {
					const im = new Image();
					im.crossOrigin = 'anonymous';
					im.onload = () => {
						try {
							const nw = im.naturalWidth || 400;
							const nh = im.naturalHeight || 220;
							const c = document.createElement('canvas');
							c.width = nw;
							c.height = nh;
							c.getContext('2d').drawImage(im, 0, 0);
							const pngUrl = c.toDataURL('image/png');
							const maxImgW = portUsableW - 6;
							const maxImgH = 125;
							let wMm = nw * 0.264583;
							let hMm = nh * 0.264583;
							if (wMm > maxImgW) {
								hMm = hMm * (maxImgW / wMm);
								wMm = maxImgW;
							}
							if (hMm > maxImgH) {
								wMm = wMm * (maxImgH / hMm);
								hMm = maxImgH;
							}
							resolve({ dataUrl: pngUrl, wMm: Math.max(8, wMm), hMm: Math.max(8, hMm) });
						} catch (_) {
							resolve(null);
						}
					};
					im.onerror = () => resolve(null);
					im.src = loadSrc;
				});
				if (revoke) URL.revokeObjectURL(loadSrc);
				if (loaded) pdfImgCache.set(src, loaded);
			} catch (_) {}
		}

		function extractPdfInlineSpans(rootEl) {
			const spans = [];
			function walk(node, st, href) {
				if (node.nodeType === Node.TEXT_NODE) {
					const txt = pdfSafeText(node.textContent);
					if (txt) spans.push({ text: txt, ...st, href });
				} else if (node.nodeType === Node.ELEMENT_NODE) {
					const tag = node.tagName.toLowerCase();
					if (tag === 'img') return;
					if (tag === 'br') {
						spans.push({ br: true });
						return;
					}
					const next = { ...st };
					if (tag === 'b' || tag === 'strong') next.bold = true;
					if (tag === 'i' || tag === 'em') next.italic = true;
					if (tag === 'u') next.underline = true;
					if (tag === 'code') next.code = true;
					if (tag === 'mark' && !next.bgColor) next.bgColor = 'FFFF00';
					if (node.style) {
						const fg = cssColorToHex6(node.style.color);
						if (fg) next.color = fg;
						const bg = cssColorToHex6(node.style.backgroundColor);
						if (bg) next.bgColor = bg;
					}
					let nextHref = href;
					if (tag === 'a') {
						let h = (node.getAttribute('href') || '').trim();
						if (h && !h.startsWith('#')) {
							if (h.startsWith('/') && window.location) h = window.location.origin + h;
							nextHref = h;
						}
					}
					node.childNodes.forEach(ch => walk(ch, next, nextHref));
				}
			}
			walk(rootEl, { bold: false, italic: false, underline: false, code: false, color: '', bgColor: '' }, '');
			return spans;
		}

		function parseHtmlToPdfBlocks(htmlStr) {
			const blocks = [];
			if (!htmlStr || !htmlStr.trim()) {
				blocks.push({ type: 'p', spans: [{ text: 'No description provided.', italic: true, color: 'ADB5BD' }] });
				return blocks;
			}
			const tmp = document.createElement('div');
			tmp.innerHTML = htmlStr;
			function emitImages(el) {
				el.querySelectorAll('img').forEach(img => {
					const src = img.getAttribute('src');
					if (src && pdfImgCache.has(src)) blocks.push({ type: 'img', img: pdfImgCache.get(src) });
				});
			}
			Array.from(tmp.childNodes).forEach(node => {
				if (node.nodeType === Node.TEXT_NODE) {
					const t = pdfSafeText(node.textContent).trim();
					if (t) blocks.push({ type: 'p', spans: [{ text: t }] });
				} else if (node.nodeType === Node.ELEMENT_NODE) {
					const tag = node.tagName.toLowerCase();
					if (tag === 'img') {
						const src = node.getAttribute('src');
						if (src && pdfImgCache.has(src)) blocks.push({ type: 'img', img: pdfImgCache.get(src) });
					} else if (tag === 'p' || tag === 'div' || tag === 'blockquote') {
						if (node.classList && node.classList.contains('ql-code-block-container')) {
							const lines = Array.from(node.querySelectorAll('.ql-code-block')).map(b => pdfSafeText(b.textContent));
							blocks.push({ type: 'pre', text: lines.join('\n') || pdfSafeText(node.textContent) });
						} else {
							const spans = extractPdfInlineSpans(node);
							if (spans.length > 0) blocks.push({ type: 'p', spans });
							emitImages(node);
						}
					} else if (tag === 'ul' || tag === 'ol') {
						let ord = 1;
						Array.from(node.querySelectorAll('li')).forEach(li => {
							const dl = li.getAttribute('data-list');
							let prefix = '* ';
							if (dl === 'checked') prefix = '[x] ';
							else if (dl === 'unchecked') prefix = '[ ] ';
							else if (dl === 'ordered' || (tag === 'ol' && !dl)) prefix = `${ord++}. `;
							const spans = extractPdfInlineSpans(li);
							blocks.push({ type: 'li', prefix, spans });
							emitImages(li);
						});
					} else if (/^h[1-6]$/.test(tag)) {
						const lvl = parseInt(tag[1], 10) || 3;
						const spans = extractPdfInlineSpans(node);
						if (spans.length > 0) blocks.push({ type: 'h', level: lvl, spans });
					} else if (tag === 'pre' || tag === 'code') {
						blocks.push({ type: 'pre', text: pdfSafeText(node.textContent) });
					} else {
						const spans = extractPdfInlineSpans(node);
						if (spans.length > 0) blocks.push({ type: 'p', spans });
						emitImages(node);
					}
				}
			});
			if (blocks.length === 0) {
				blocks.push({ type: 'p', spans: [{ text: pdfSafeText(tmp.textContent).trim() || 'No description provided.' }] });
			}
			return blocks;
		}

		function setDocFont(style, fontSizePt) {
			const family = style.code ? 'courier' : 'helvetica';
			const weight = style.bold && style.italic ? 'bolditalic' : (style.bold ? 'bold' : (style.italic ? 'italic' : 'normal'));
			doc.setFont(family, weight);
			doc.setFontSize(fontSizePt);
		}

		function layoutAndDrawSpans(spans, startX, startY, maxW, fontSizePt, lineH, defaultColorHex, dryRun) {
			const spaceWCache = {};
			function getSpaceW(st) {
				const k = `${st.code ? 'c' : 'h'}_${st.bold ? 1 : 0}_${st.italic ? 1 : 0}_${fontSizePt}`;
				if (spaceWCache[k] === undefined) {
					setDocFont(st, fontSizePt);
					spaceWCache[k] = doc.getTextWidth(' ');
				}
				return spaceWCache[k];
			}

			const lines = [[]];
			let lineWidth = 0;

			spans.forEach(sp => {
				if (sp.br) {
					lines.push([]);
					lineWidth = 0;
					return;
				}
				setDocFont(sp, fontSizePt);
				const tokens = String(sp.text || '').match(/\S+|\s+/g) || [];
				tokens.forEach(tok => {
					const isWs = /^\s+$/.test(tok);
					const tokW = isWs ? getSpaceW(sp) : doc.getTextWidth(tok);
					if (!isWs && lineWidth > 0 && lineWidth + tokW > maxW) {
						lines.push([]);
						lineWidth = 0;
					}
					if (isWs && lineWidth === 0) return;
					const curLine = lines[lines.length - 1];
					const prevSeg = curLine[curLine.length - 1];
					if (prevSeg && prevSeg.bold === sp.bold && prevSeg.italic === sp.italic && prevSeg.underline === sp.underline
						&& prevSeg.code === sp.code && prevSeg.color === sp.color && prevSeg.bgColor === sp.bgColor
						&& prevSeg.href === sp.href && prevSeg.targetPage === sp.targetPage) {
						prevSeg.text += isWs ? ' ' : tok;
						prevSeg.w += tokW;
					} else {
						curLine.push({ ...sp, text: isWs ? ' ' : tok, w: tokW });
					}
					lineWidth += tokW;
				});
			});

			if (!dryRun) {
				const fontMm = fontSizePt * 0.352778;
				lines.forEach((lineSegs, li) => {
					let curX = startX;
					const y = startY + li * lineH;
					lineSegs.forEach(seg => {
						setDocFont(seg, fontSizePt);
						if (seg.bgColor) {
							const [br, bg, bb] = hexToRgb(seg.bgColor);
							doc.setFillColor(br, bg, bb);
							doc.rect(curX, y - fontMm * 0.85, seg.w, lineH * 0.88, 'F');
						}
						const fgHex = seg.color || (seg.href || seg.targetPage ? '0563C1' : (defaultColorHex || '343A40'));
						const [fr, fg, fb] = hexToRgb(fgHex);
						doc.setTextColor(fr, fg, fb);
						doc.text(seg.text, curX, y);
						if (seg.underline || seg.href) {
							doc.setDrawColor(fr, fg, fb);
							doc.setLineWidth(0.2);
							doc.line(curX, y + 0.65, curX + seg.w, y + 0.65);
						}
						if (seg.href) {
							doc.link(curX, y - fontMm * 0.85, seg.w, lineH, { url: seg.href });
						}
						if (seg.targetPage) {
							doc.link(curX, y - fontMm * 0.85, seg.w, lineH, { pageNumber: seg.targetPage });
						}
						curX += seg.w;
					});
				});
			}

			return lines.length * lineH;
		}

		function runPortraitPass(dryRun, targetPageMap) {
			let curY = contentTopY;
			let relPageCount = 0;
			const relStreamPages = new Map();
			const relCardPages = new Map();

			function beginPortraitPage(sectionLabel, absPageNum) {
				relPageCount++;
				if (!dryRun) {
					doc.addPage(paperSize, 'portrait');
					doc.setFont('helvetica', 'normal');
					doc.setFontSize(8.5);
					doc.setTextColor(134, 142, 150);
					doc.text(pdfSafeText(`${boardTitle} - ${sectionLabel}`), portMargin, headerY);
					const pTxt = `Page ${absPageNum}`;
					doc.text(pTxt, portW - portMargin - doc.getTextWidth(pTxt), headerY);
					doc.setDrawColor(222, 226, 230);
					doc.setLineWidth(0.25);
					doc.line(portMargin, headerY + 2, portW - portMargin, headerY + 2);
				}
				curY = contentTopY;
			}

			// --- A. TABLE OF CONTENTS ---
			beginPortraitPage('Table of Contents', 2);
			if (!dryRun) {
				doc.setFont('helvetica', 'bold');
				doc.setFontSize(16);
				doc.setTextColor(33, 37, 41);
				doc.text(pdfSafeText(boardTitle), portMargin, curY + 2);
				curY += 7;
				doc.setFont('helvetica', 'normal');
				doc.setFontSize(9.5);
				doc.setTextColor(108, 117, 125);
				doc.text(pdfSafeText(`Detailed Scheduled Cards Report  |  Generated: ${exportDate}`), portMargin, curY);
				curY += 6;
				doc.setFont('helvetica', 'bold');
				doc.setFontSize(12);
				doc.setTextColor(52, 58, 64);
				doc.text('Table of Contents', portMargin, curY + 2);
				curY += 7;
			} else {
				curY += 20;
			}

			for (const group of reportData.streamsWithCards) {
				if (!group.cards || group.cards.length === 0) continue;
				const stream = group.stream;
				if (curY + 12 > contentBottomY) {
					beginPortraitPage('Table of Contents (Cont.)', 1 + relPageCount + 1);
				}
				const wsTarget = targetPageMap ? targetPageMap.get(`ws-${stream.id}`) : null;
				const wsTitle = pdfSafeText(`Workstream: ${stream.title} (${group.cards.length} cards)`);
				if (!dryRun) {
					const [sr, sg, sb] = hexToRgb(stream.color || '#007bff');
					doc.setFillColor(248, 249, 250);
					doc.setDrawColor(222, 226, 230);
					doc.rect(portMargin, curY - 3.5, portUsableW, 6.5, 'FD');
					doc.setFillColor(sr, sg, sb);
					doc.rect(portMargin, curY - 3.5, 1.5, 6.5, 'F');
				}
				layoutAndDrawSpans(
					[{ text: wsTitle, bold: true, color: '212529', targetPage: wsTarget }],
					portMargin + 3.5,
					curY + 1,
					portUsableW - 6,
					10,
					4.5,
					'212529',
					dryRun
				);
				curY += 7;

				for (const card of group.cards) {
					if (curY + 5 > contentBottomY) {
						beginPortraitPage('Table of Contents (Cont.)', 1 + relPageCount + 1);
					}
					const cTarget = targetPageMap ? targetPageMap.get(`card-${card.id}`) : null;
					const cLabel = pdfSafeText(`${card.title} (#${card.id}) - ${card.start_date} to ${card.deadline} (${card.progress}%)`);
					const h = layoutAndDrawSpans(
						[{ text: cLabel, color: '0563C1', underline: true, targetPage: cTarget }],
						portMargin + 6,
						curY,
						portUsableW - 8,
						8.5,
						4.2,
						'0563C1',
						dryRun
					);
					curY += h + 0.8;
				}
				curY += 2;
			}
			const tocPagesCount = relPageCount;

			// --- B. DETAILED CARDS ---
			const cardSectionStartPage = relPageCount;
			beginPortraitPage('Scheduled Cards Report', 1 + relPageCount + 1);

			function ensureSpace(neededMm, sectionTitle) {
				if (curY + neededMm > contentBottomY) {
					beginPortraitPage(sectionTitle || 'Scheduled Cards Report', 1 + relPageCount + 1);
					return true;
				}
				return false;
			}

			for (const group of reportData.streamsWithCards) {
				if (!group.cards || group.cards.length === 0) continue;
				const stream = group.stream;
				ensureSpace(18, 'Scheduled Cards Report');
				relStreamPages.set(String(stream.id), relPageCount - cardSectionStartPage - 1);

				if (!dryRun) {
					const [sr, sg, sb] = hexToRgb(stream.color || '#007bff');
					doc.setFillColor(250, 246, 237);
					doc.setDrawColor(216, 206, 186);
					doc.roundedRect(portMargin, curY - 3.5, portUsableW, 9, 1.2, 1.2, 'FD');
					doc.setFillColor(sr, sg, sb);
					doc.rect(portMargin, curY - 3.5, 1.8, 9, 'F');
					doc.setFont('helvetica', 'bold');
					doc.setFontSize(11.5);
					doc.setTextColor(52, 58, 64);
					doc.text(pdfSafeText(`${stream.title} (${group.cards.length} card${group.cards.length === 1 ? '' : 's'})`), portMargin + 4, curY + 2.5);
				}
				curY += 10;

				for (const card of group.cards) {
					ensureSpace(42, 'Scheduled Cards Report');
					relCardPages.set(String(card.id), relPageCount - cardSectionStartPage - 1);

					const titleH = layoutAndDrawSpans(
						[{ text: pdfSafeText(card.title), bold: true }],
						portMargin + 2,
						curY + 1,
						portUsableW - 24,
						11,
						5,
						'212529',
						dryRun
					);
					if (!dryRun) {
						doc.setDrawColor(222, 226, 230);
						doc.setLineWidth(0.3);
						doc.line(portMargin, curY - 3, portW - portMargin, curY - 3);
						doc.setFont('courier', 'bold');
						doc.setFontSize(8.5);
						doc.setTextColor(73, 80, 87);
						const idTxt = `#${card.id}`;
						doc.text(idTxt, portW - portMargin - doc.getTextWidth(idTxt) - 2, curY + 1);
					}
					curY += Math.max(5.5, titleH) + 1;

					const p = card.planning || {};
					const hasEff = p.effort_points !== '' && p.effort_points !== undefined && p.effort_points !== null;
					const effBadgeTxt = hasEff ? pdfSafeText(`Effort: ${p.effort_tshirt ? `${p.effort_tshirt} (${p.effort_points})` : `${p.effort_points} pts`}`) : '';
					const hasPrio = p.priority_score !== '' && p.priority_score !== undefined && p.priority_score !== null;
					const prioBadgeTxt = hasPrio ? pdfSafeText(`Priority: ${p.priority_score}${p.priority_label ? ` - ${p.priority_label}` : ''}`) : '';

					if ((card.resolvedTags && card.resolvedTags.length > 0) || hasEff || hasPrio) {
						let tx = portMargin + 2;
						if (card.resolvedTags && card.resolvedTags.length > 0) {
							card.resolvedTags.forEach(tag => {
								const tName = pdfSafeText(tag.name);
								doc.setFont('helvetica', 'bold');
								doc.setFontSize(7.5);
								const tw = doc.getTextWidth(tName) + 4;
								if (tx + tw > portW - portMargin) {
									tx = portMargin + 2;
									curY += 5;
								}
								if (!dryRun) {
									const [tr, tg, tb] = hexToRgb(tag.color);
									doc.setFillColor(tr, tg, tb);
									doc.roundedRect(tx, curY - 3, tw, 4.2, 1, 1, 'F');
									doc.setTextColor(255, 255, 255);
									doc.text(tName, tx + 2, curY);
								}
								tx += tw + 1.5;
							});
						}
						// Right-aligned Effort & Priority pills
						if (hasEff || hasPrio) {
							doc.setFont('helvetica', 'bold');
							doc.setFontSize(7.5);
							const rightBadges = [];
							if (hasEff) rightBadges.push({ text: effBadgeTxt, bg: [240, 253, 244], border: [134, 239, 172], fg: [22, 101, 52] });
							if (hasPrio) rightBadges.push({ text: prioBadgeTxt, bg: [239, 246, 255], border: [147, 197, 253], fg: [30, 64, 175] });
							const totalRightW = rightBadges.reduce((acc, b) => acc + doc.getTextWidth(b.text) + 5, 0) + Math.max(0, rightBadges.length - 1) * 1.5;
							if (tx > portMargin + 2 && tx + totalRightW > portW - portMargin) {
								curY += 5;
							}
							let rx = portW - portMargin - totalRightW;
							rightBadges.forEach(b => {
								const bw = doc.getTextWidth(b.text) + 5;
								if (!dryRun) {
									doc.setFillColor(b.bg[0], b.bg[1], b.bg[2]);
									doc.setDrawColor(b.border[0], b.border[1], b.border[2]);
									doc.setLineWidth(0.25);
									doc.roundedRect(rx, curY - 3, bw, 4.2, 1, 1, 'FD');
									doc.setTextColor(b.fg[0], b.fg[1], b.fg[2]);
									doc.text(b.text, rx + 2.5, curY);
								}
								rx += bw + 1.5;
							});
						}
						curY += 5.5;
					}

					const dependsSpans = [];
					(card.depends_on || []).forEach((id, idx) => {
						if (idx > 0) dependsSpans.push({ text: ', ' });
						const t = reportData.cardMap.get(id);
						const lbl = pdfSafeText(t ? `${t.title} (#${id})` : `#${id}`);
						const tPage = targetPageMap ? targetPageMap.get(`card-${id}`) : null;
						dependsSpans.push(tPage ? { text: lbl, color: '0563C1', underline: true, targetPage: tPage } : { text: lbl });
					});
					const depOnSpans = dependsSpans.length > 0 ? dependsSpans : [{ text: 'None', color: 'ADB5BD' }];

					const blocksSpans = [];
					(card.dependents || []).forEach((dep, idx) => {
						if (idx > 0) blocksSpans.push({ text: ', ' });
						const lbl = pdfSafeText(`${dep.title} (#${dep.id})`);
						const tPage = targetPageMap ? targetPageMap.get(`card-${dep.id}`) : null;
						blocksSpans.push(tPage ? { text: lbl, color: '0563C1', underline: true, targetPage: tPage } : { text: lbl });
					});
					const depBySpans = blocksSpans.length > 0 ? blocksSpans : [{ text: 'None', color: 'ADB5BD' }];

					const atts = extractCardAttachments(card);
					const attText = atts.length > 0 ? pdfSafeText(atts.join(', ')) : 'None';

					const metaBoxStartY = curY;
					const progColor = getProgressColor(card.progress);
					if (!dryRun) {
						doc.setFont('helvetica', 'bold');
						doc.setFontSize(8);
						doc.setTextColor(73, 80, 87);
						doc.text(`Progress: ${card.progress}%`, portMargin + 3, curY + 2.5);
						const barX = portMargin + 30;
						const barW = portUsableW - 34;
						doc.setFillColor(222, 226, 230);
						doc.roundedRect(barX, curY, barW, 2.8, 1, 1, 'F');
						const [pr, pg, pb] = hexToRgb(progColor);
						doc.setFillColor(pr, pg, pb);
						const fillW = Math.max(0, Math.min(barW, barW * (Number(card.progress || 0) / 100)));
						if (fillW > 0) doc.roundedRect(barX, curY, fillW, 2.8, 1, 1, 'F');
					}
					curY += 5.5;

					const metaInfo = `Start: ${card.start_date}   |   Deadline: ${card.deadline}   |   Duration: ${card.duration || '0d'}   |   List: ${card.listName || 'Backlog'}`;
					curY += layoutAndDrawSpans([{ text: pdfSafeText(metaInfo), color: '495057' }], portMargin + 3, curY, portUsableW - 6, 8, 3.8, '495057', dryRun);
					curY += layoutAndDrawSpans([{ text: 'Prerequisites: ', bold: true }, ...depOnSpans], portMargin + 3, curY, portUsableW - 6, 8, 3.8, '495057', dryRun);
					curY += layoutAndDrawSpans([{ text: 'Dependents: ', bold: true }, ...depBySpans], portMargin + 3, curY, portUsableW - 6, 8, 3.8, '495057', dryRun);
					curY += layoutAndDrawSpans([{ text: 'Attachments: ', bold: true }, { text: attText, color: atts.length > 0 ? '0563C1' : 'ADB5BD' }], portMargin + 3, curY, portUsableW - 6, 8, 3.8, '495057', dryRun);
					if (!dryRun) {
						doc.setDrawColor(222, 226, 230);
						doc.setLineWidth(0.25);
						doc.rect(portMargin, metaBoxStartY - 1.5, portUsableW, curY - metaBoxStartY + 0.5, 'S');
					}
					curY += 4;

					ensureSpace(10, 'Scheduled Cards Report');
					if (!dryRun) {
						doc.setFont('helvetica', 'bold');
						doc.setFontSize(8);
						doc.setTextColor(108, 117, 125);
						doc.text('DESCRIPTION:', portMargin + 1, curY);
					}
					curY += 4.5;

					const descBlocks = parseHtmlToPdfBlocks(card.html || card.content || '');
					for (const blk of descBlocks) {
						if (blk.type === 'img') {
							ensureSpace(blk.img.hMm + 4, 'Scheduled Cards Report');
							if (!dryRun) {
								doc.addImage(blk.img.dataUrl, 'PNG', portMargin + 2, curY, blk.img.wMm, blk.img.hMm, undefined, 'FAST');
							}
							curY += blk.img.hMm + 3;
						} else if (blk.type === 'h') {
							const fSize = blk.level === 1 ? 11.5 : (blk.level === 2 ? 10.5 : 9.5);
							const lh = blk.level === 1 ? 5.2 : 4.5;
							const hNeed = layoutAndDrawSpans(blk.spans, portMargin + 1, curY, portUsableW - 2, fSize, lh, '212529', true);
							ensureSpace(hNeed + 2, 'Scheduled Cards Report');
							curY += layoutAndDrawSpans(blk.spans.map(s => ({ ...s, bold: true })), portMargin + 1, curY, portUsableW - 2, fSize, lh, '212529', dryRun) + 1.2;
						} else if (blk.type === 'li') {
							const liSpans = [{ text: blk.prefix, bold: true }, ...blk.spans];
							const hNeed = layoutAndDrawSpans(liSpans, portMargin + 4, curY, portUsableW - 6, 9, 4.2, '343A40', true);
							ensureSpace(hNeed + 1, 'Scheduled Cards Report');
							curY += layoutAndDrawSpans(liSpans, portMargin + 4, curY, portUsableW - 6, 9, 4.2, '343A40', dryRun) + 0.8;
						} else if (blk.type === 'pre') {
							const codeSpans = [{ text: blk.text || '', code: true, color: '212529' }];
							const hNeed = layoutAndDrawSpans(codeSpans, portMargin + 4, curY, portUsableW - 8, 8, 3.8, '212529', true);
							ensureSpace(Math.min(hNeed + 3, 40), 'Scheduled Cards Report');
							if (!dryRun) {
								doc.setFillColor(241, 243, 245);
								doc.rect(portMargin + 2, curY - 3, portUsableW - 4, Math.min(hNeed + 2, contentBottomY - curY), 'F');
							}
							curY += layoutAndDrawSpans(codeSpans, portMargin + 4, curY, portUsableW - 8, 8, 3.8, '212529', dryRun) + 2;
						} else {
							const hNeed = layoutAndDrawSpans(blk.spans, portMargin + 1, curY, portUsableW - 2, 9, 4.2, '343A40', true);
							ensureSpace(Math.min(hNeed + 1, 30), 'Scheduled Cards Report');
							curY += layoutAndDrawSpans(blk.spans, portMargin + 1, curY, portUsableW - 2, 9, 4.2, '343A40', dryRun) + 1.2;
						}
					}
					curY += 5;
				}
			}

			return { tocPagesCount, relStreamPages, relCardPages };
		}

		if (statusEl) statusEl.innerText = '⏳ Paginating PDF report...';
		const pass1 = runPortraitPass(true, null);
		const targetPageMap = new Map();
		pass1.relStreamPages.forEach((rel, sid) => {
			targetPageMap.set(`ws-${sid}`, 1 + pass1.tocPagesCount + rel + 1);
		});
		pass1.relCardPages.forEach((rel, cid) => {
			targetPageMap.set(`card-${cid}`, 1 + pass1.tocPagesCount + rel + 1);
		});

		if (statusEl) statusEl.innerText = '⏳ Rendering selectable PDF pages...';
		runPortraitPass(false, targetPageMap);
	}

	// Trigger PDF download
	const safeName = boardTitle.replace(/[^a-zA-Z0-9_\-]/g, '_');
	const suffix = options.scope === 'full' ? 'Full_Report' : 'Visual';
	doc.save(`${safeName}_Roadmap_${suffix}.pdf`);
}

/**
 * Word (.docx) Generator:
 * Section 1: Landscape (Full Dashboard Visual)
 * Section 2: Portrait (Clickable Table of Contents & Workstream Cards Breakdown)
 */
async function generateRoadmapDocx(options, visualData, reportData) {
	if (!window.docx) {
		throw new Error("docx library is not loaded.");
	}

	const docx = window.docx;
	const paperSize = options.paperSize || 'a4';

	const boardTitle = (reportData ? reportData.boardName : window.APP_CONFIG.boardName) || 'Strategic Roadmap';
	const exportDate = dayjs().format('YYYY-MM-DD HH:mm');
	const dateRange = (timelineStart && timelineEnd) ? `${timelineStart.format('DD MMM YYYY')} – ${timelineEnd.format('DD MMM YYYY')}` : '';

	// Convert visual PNG dataUrl to Uint8Array
	const visualUint8 = dataUrlToUint8Array(visualData.dataUrl);

	// Paper dimensions in dxa (1 inch = 1440 dxa)
	// A4 portrait is 11906 x 16838. When orientation is LANDSCAPE, docx swaps them to 16838 x 11906.
	const isLetter = paperSize === 'letter';
	const portWidthDxa = isLetter ? 12240 : 11906;
	const portHeightDxa = isLetter ? 15840 : 16838;

	const orientationLandscape = (docx.PageOrientation && docx.PageOrientation.LANDSCAPE) ? docx.PageOrientation.LANDSCAPE : 'landscape';
	const orientationPortrait = (docx.PageOrientation && docx.PageOrientation.PORTRAIT) ? docx.PageOrientation.PORTRAIT : 'portrait';

	// Calculate image dimensions in pixels for Word landscape
	// A4 Landscape usable width with 0.5in (720 dxa) margins is approx 1026px, height approx 640px
	const maxWordImgW = 1020;
	const maxWordImgH = 620;
	let wordImgW = maxWordImgW;
	let wordImgH = wordImgW / visualData.aspectRatio;
	if (wordImgH > maxWordImgH) {
		wordImgH = maxWordImgH;
		wordImgW = wordImgH * visualData.aspectRatio;
	}

	const sections = [];

	// ---- SECTION 1: LANDSCAPE (DASHBOARD VISUAL) ----
	sections.push({
		properties: {
			page: {
				size: {
					orientation: orientationLandscape,
					width: portWidthDxa,
					height: portHeightDxa
				},
				margin: { top: 720, bottom: 720, left: 720, right: 720 }
			}
		},
		children: [
			new docx.Paragraph({
				text: `${boardTitle} — Strategic Roadmap`,
				heading: docx.HeadingLevel.HEADING_1,
				spacing: { after: 100 }
			}),
			new docx.Paragraph({
				children: [
					new docx.TextRun({
						text: `Exported: ${exportDate}   |   Timeframe: ${dateRange}`,
						color: "6C757D",
						size: 18 // 9pt
					})
				],
				spacing: { after: 200 }
			}),
			new docx.Paragraph({
				children: [
					new docx.ImageRun({
						data: visualUint8,
						transformation: {
							width: Math.round(wordImgW),
							height: Math.round(wordImgH)
						}
					})
				]
			})
		]
	});

	// ---- SECTION 2: PORTRAIT (CLICKABLE TOC & CARDS INFORMATION) ----
	if (options.scope === 'full' && reportData) {
		const portraitChildren = [];

		// Report Title
		portraitChildren.push(
			new docx.Paragraph({
				text: `${boardTitle} — Cards Report`,
				heading: docx.HeadingLevel.TITLE,
				spacing: { after: 100 }
			}),
			new docx.Paragraph({
				children: [
					new docx.TextRun({
						text: `Generated: ${exportDate}   |   Timeframe: ${dateRange}`,
						color: "6C757D",
						size: 18
					})
				],
				spacing: { after: 250 }
			})
		);

		// 1. Clickable Table of Contents
		portraitChildren.push(
			new docx.Paragraph({
				text: "Table of Contents",
				heading: docx.HeadingLevel.HEADING_1,
				spacing: { before: 100, after: 150 }
			})
		);

		reportData.streamsWithCards.forEach(group => {
			if (!group.cards || group.cards.length === 0) return;
			const stream = group.stream;

			// Workstream link in TOC
			portraitChildren.push(
				new docx.Paragraph({
					children: [
						new docx.InternalHyperlink({
							anchor: `ws_${stream.id}`,
							children: [
								new docx.TextRun({
									text: `▸ Workstream: ${stream.title} (${group.cards.length} cards)`,
									bold: true,
									color: "0056B3",
									size: 22
								})
							]
						})
					],
					spacing: { before: 120, after: 40 }
				})
			);

			// Indented card links in TOC
			group.cards.forEach(card => {
				portraitChildren.push(
					new docx.Paragraph({
						children: [
							new docx.TextRun({ text: "      • " }),
							new docx.InternalHyperlink({
								anchor: `card_${card.id}`,
								children: [
									new docx.TextRun({
										text: `${card.title}`,
										color: "007BFF",
										size: 20
									}),
									new docx.TextRun({
										text: ` (#${card.id})`,
										color: "6C757D",
										size: 18
									})
								]
							}),
							new docx.TextRun({
								text: card.start_date ? `   [${card.start_date} – ${card.deadline}]` : "",
								color: "868E96",
								size: 18
							})
						],
						spacing: { after: 30 }
					})
				);
			});
		});

		// Page break after Table of Contents
		portraitChildren.push(
			new docx.Paragraph({
				pageBreakBefore: true
			})
		);

		// 2. Scheduled Cards Breakdown Sections
		for (const group of reportData.streamsWithCards) {
			if (!group.cards || group.cards.length === 0) continue;
			const stream = group.stream;
			const cleanStreamColor = (stream.color || "007BFF").replace('#', '').toUpperCase();

			// Heading 1: Workstream Title with Bookmark target
			portraitChildren.push(
				new docx.Paragraph({
					children: [
						new docx.Bookmark({
							id: `ws_${stream.id}`,
							children: [
								new docx.TextRun({
									text: `Workstream: ${stream.title}`,
									bold: true,
									size: 28,
									color: cleanStreamColor
								})
							]
						})
					],
					heading: docx.HeadingLevel.HEADING_1,
					spacing: { before: 300, after: 150 }
				})
			);

			// Each Card in Workstream
			for (const card of group.cards) {
				// Heading 2: Card Title + ID with Bookmark target
				portraitChildren.push(
					new docx.Paragraph({
						children: [
							new docx.Bookmark({
								id: `card_${card.id}`,
								children: [
									new docx.TextRun({ text: card.title, bold: true, size: 24 }),
									new docx.TextRun({ text: `  (#${card.id})`, color: "6C757D", size: 20 })
								]
							})
						],
						heading: docx.HeadingLevel.HEADING_2,
						spacing: { before: 200, after: 100 }
					})
				);

				// Tags pills in Word (shaded badge runs)
				const tagRuns = [];
				if (card.resolvedTags && card.resolvedTags.length > 0) {
					card.resolvedTags.forEach(tag => {
						const cleanTagColor = (tag.color || '#6c757d').replace('#', '').toUpperCase();
						tagRuns.push(
							new docx.TextRun({
								text: `  ${tag.name}  `,
								shading: { fill: cleanTagColor },
								color: "FFFFFF",
								bold: true,
								size: 17
							}),
							new docx.TextRun({ text: "  " })
						);
					});
				} else {
					tagRuns.push(new docx.TextRun({ text: "None", color: "ADB5BD", size: 18 }));
				}

				// Prerequisites with clickable links to target cards in DOCX
				const prereqRuns = [];
				const validDepends = (card.depends_on || []).filter(id => id);
				if (validDepends.length > 0) {
					validDepends.forEach((id, idx) => {
						const t = reportData.cardMap.get(id);
						const cardLabel = t ? `${t.title} (#${id})` : `#${id}`;
						const isScheduled = reportData.scheduledCardIds.has(String(id));
						if (isScheduled) {
							prereqRuns.push(
								new docx.InternalHyperlink({
									anchor: `card_${id}`,
									children: [
										new docx.TextRun({
											text: cardLabel,
											color: "0056B3",
											underline: {},
											size: 18
										})
									]
								})
							);
						} else {
							prereqRuns.push(new docx.TextRun({ text: cardLabel, size: 18 }));
						}
						if (idx < validDepends.length - 1) {
							prereqRuns.push(new docx.TextRun({ text: ", ", size: 18 }));
						}
					});
				} else {
					prereqRuns.push(new docx.TextRun({ text: "None", color: "ADB5BD", size: 18 }));
				}

				// Dependents with clickable links to target cards in DOCX
				const depRuns = [];
				const validDeps = (card.dependents || []).filter(dep => dep && dep.id);
				if (validDeps.length > 0) {
					validDeps.forEach((dep, idx) => {
						const depLabel = `${dep.title} (#${dep.id})`;
						const isScheduled = reportData.scheduledCardIds.has(String(dep.id));
						if (isScheduled) {
							depRuns.push(
								new docx.InternalHyperlink({
									anchor: `card_${dep.id}`,
									children: [
										new docx.TextRun({
											text: depLabel,
											color: "0056B3",
											underline: {},
											size: 18
										})
									]
								})
							);
						} else {
							depRuns.push(new docx.TextRun({ text: depLabel, size: 18 }));
						}
						if (idx < validDeps.length - 1) {
							depRuns.push(new docx.TextRun({ text: ", ", size: 18 }));
						}
					});
				} else {
					depRuns.push(new docx.TextRun({ text: "None", color: "ADB5BD", size: 18 }));
				}

				const attachments = extractCardAttachments(card);
				const attachmentsText = attachments.length > 0 ? attachments.join(', ') : 'None';

				// Progress bar indicator text e.g. [██████░░░░] 60%
				const filledBars = Math.round(card.progress / 10);
				const emptyBars = 10 - filledBars;
				const progBarAscii = '█'.repeat(filledBars) + '░'.repeat(emptyBars);

				const metaTable = new docx.Table({
					width: { size: 100, type: docx.WidthType.PERCENTAGE },
					rows: [
						new docx.TableRow({
							children: [
								new docx.TableCell({
									width: { size: 22, type: docx.WidthType.PERCENTAGE },
									children: [new docx.Paragraph({ children: [new docx.TextRun({ text: "Progress:", bold: true, size: 18 })] })]
								}),
								new docx.TableCell({
									width: { size: 78, type: docx.WidthType.PERCENTAGE },
									children: [new docx.Paragraph({ children: [new docx.TextRun({ text: `${progBarAscii}  ${card.progress}%`, bold: true, color: card.progress > 75 ? "28A745" : (card.progress <= 25 ? "DC3545" : "D97706"), size: 18 })] })]
								})
							]
						}),
						new docx.TableRow({
							children: [
								new docx.TableCell({
									children: [new docx.Paragraph({ children: [new docx.TextRun({ text: "Tags:", bold: true, size: 18 })] })]
								}),
								new docx.TableCell({
									children: [new docx.Paragraph({ children: tagRuns })]
								})
							]
						}),
						...(() => {
							const p = card.planning || {};
							const hasEff = p.effort_points !== '' && p.effort_points !== undefined && p.effort_points !== null;
							const hasPrio = p.priority_score !== '' && p.priority_score !== undefined && p.priority_score !== null;
							if (!hasEff && !hasPrio) return [];
							const pRuns = [];
							if (hasEff) {
								const effStr = p.effort_tshirt ? `${p.effort_tshirt} (${p.effort_points})` : `${p.effort_points} pts`;
								pRuns.push(new docx.TextRun({ text: ` Effort: ${effStr} `, bold: true, size: 18, color: "166534", shading: { type: docx.ShadingType ? docx.ShadingType.CLEAR : "clear", fill: "F0FDF4" } }));
							}
							if (hasEff && hasPrio) pRuns.push(new docx.TextRun({ text: "   ", size: 18 }));
							if (hasPrio) {
								const prioStr = `${p.priority_score}${p.priority_label ? ` · ${p.priority_label}` : ''}`;
								pRuns.push(new docx.TextRun({ text: ` Priority: ${prioStr} `, bold: true, size: 18, color: "1E40AF", shading: { type: docx.ShadingType ? docx.ShadingType.CLEAR : "clear", fill: "EFF6FF" } }));
							}
							return [new docx.TableRow({
								children: [
									new docx.TableCell({
										children: [new docx.Paragraph({ children: [new docx.TextRun({ text: "Planning:", bold: true, size: 18 })] })]
									}),
									new docx.TableCell({
										children: [new docx.Paragraph({ children: pRuns })]
									})
								]
							})];
						})(),
						new docx.TableRow({
							children: [
								new docx.TableCell({
									children: [new docx.Paragraph({ children: [new docx.TextRun({ text: "Schedule:", bold: true, size: 18 })] })]
								}),
								new docx.TableCell({
									children: [new docx.Paragraph({ children: [new docx.TextRun({ text: `Start: ${card.start_date || 'N/A'}  |  Deadline: ${card.deadline || 'N/A'}  |  Duration: ${card.duration || '0d'}`, size: 18 })] })]
								})
							]
						}),
						new docx.TableRow({
							children: [
								new docx.TableCell({
									children: [new docx.Paragraph({ children: [new docx.TextRun({ text: "Prerequisites:", bold: true, size: 18 })] })]
								}),
								new docx.TableCell({
									children: [new docx.Paragraph({ children: prereqRuns })]
								})
							]
						}),
						new docx.TableRow({
							children: [
								new docx.TableCell({
									children: [new docx.Paragraph({ children: [new docx.TextRun({ text: "Dependents:", bold: true, size: 18 })] })]
								}),
								new docx.TableCell({
									children: [new docx.Paragraph({ children: depRuns })]
								})
							]
						}),
						new docx.TableRow({
							children: [
								new docx.TableCell({
									children: [new docx.Paragraph({ children: [new docx.TextRun({ text: "Attachments:", bold: true, size: 18 })] })]
								}),
								new docx.TableCell({
									children: [new docx.Paragraph({ children: [new docx.TextRun({ text: attachmentsText, size: 18 })] })]
								})
							]
						})
					]
				});

				portraitChildren.push(metaTable);

				// Description Content parsed into docx paragraphs
				portraitChildren.push(
					new docx.Paragraph({
						children: [new docx.TextRun({ text: "Description:", bold: true, size: 18, color: "495057" })],
						spacing: { before: 100, after: 60 }
					})
				);

				const contentParagraphs = await parseHtmlToDocxParagraphs(card.html || card.content, docx);
				contentParagraphs.forEach(p => portraitChildren.push(p));

				// Subtle divider between cards
				portraitChildren.push(
					new docx.Paragraph({
						text: "──────────────────────────────────────────────────────",
						color: "E9ECEF",
						spacing: { before: 120, after: 120 }
					})
				);
			}
		}

		sections.push({
			properties: {
				page: {
					size: {
						orientation: orientationPortrait,
						width: portWidthDxa,
						height: portHeightDxa
					},
					margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 }
				}
			},
			children: portraitChildren
		});
	}

	// Create Document
	const doc = new docx.Document({
		sections: sections
	});

	// Pack to Blob and trigger download
	const blob = await docx.Packer.toBlob(doc);
	const safeName = boardTitle.replace(/[^a-zA-Z0-9_\-]/g, '_');
	const suffix = options.scope === 'full' ? 'Full_Report' : 'Visual';
	downloadBlobFile(blob, `${safeName}_Roadmap_${suffix}.docx`);
}

async function loadImageForDocx(src, maxW = 580, maxH = 500) {
	if (!src) return null;
	try {
		let bytes;
		let imgSrc = src;
		if (src.startsWith('data:image/')) {
			bytes = dataUrlToUint8Array(src);
		} else {
			const resp = await fetch(src);
			if (!resp.ok) return null;
			const buf = await resp.arrayBuffer();
			bytes = new Uint8Array(buf);
			imgSrc = URL.createObjectURL(new Blob([bytes]));
		}
		const dims = await new Promise((resolve) => {
			const img = new Image();
			img.onload = () => resolve({ w: img.naturalWidth || 480, h: img.naturalHeight || 270 });
			img.onerror = () => resolve({ w: 480, h: 270 });
			img.src = imgSrc;
		});
		if (imgSrc !== src) URL.revokeObjectURL(imgSrc);
		let w = dims.w;
		let h = dims.h;
		if (w > maxW) {
			h = Math.round(h * (maxW / w));
			w = maxW;
		}
		if (h > maxH) {
			w = Math.round(w * (maxH / h));
			h = maxH;
		}
		return { bytes, width: Math.max(20, w), height: Math.max(20, h) };
	} catch (_) {
		return null;
	}
}

/**
 * Convert HTML or raw text into structured docx Paragraphs (including embedded images)
 */
async function parseHtmlToDocxParagraphs(htmlString, docx) {
	if (!htmlString || htmlString.trim() === '') {
		return [new docx.Paragraph({ text: "No description provided.", italics: true, color: "ADB5BD" })];
	}

	const paragraphs = [];
	const tempDiv = document.createElement('div');
	tempDiv.innerHTML = htmlString;

	async function appendImagesFromElement(el) {
		const imgs = Array.from(el.querySelectorAll('img'));
		for (const img of imgs) {
			const src = img.getAttribute('src');
			const loaded = await loadImageForDocx(src);
			if (loaded) {
				paragraphs.push(new docx.Paragraph({
					children: [
						new docx.ImageRun({
							data: loaded.bytes,
							transformation: { width: loaded.width, height: loaded.height }
						})
					],
					spacing: { before: 80, after: 80 }
				}));
			}
		}
	}

	for (const node of Array.from(tempDiv.childNodes)) {
		if (node.nodeType === Node.TEXT_NODE) {
			const txt = node.textContent.trim();
			if (txt) {
				paragraphs.push(new docx.Paragraph({ text: txt }));
			}
		} else if (node.nodeType === Node.ELEMENT_NODE) {
			const tag = node.tagName.toLowerCase();

			if (tag === 'img') {
				const loaded = await loadImageForDocx(node.getAttribute('src'));
				if (loaded) {
					paragraphs.push(new docx.Paragraph({
						children: [
							new docx.ImageRun({
								data: loaded.bytes,
								transformation: { width: loaded.width, height: loaded.height }
							})
						],
						spacing: { before: 80, after: 80 }
					}));
				}
			} else if (tag === 'p' || tag === 'div' || tag === 'blockquote') {
				const runs = extractTextRunsFromNode(node, docx);
				if (runs.length > 0) {
					paragraphs.push(new docx.Paragraph({
						children: runs,
						spacing: { after: 80 }
					}));
				}
				await appendImagesFromElement(node);
			} else if (tag === 'ul' || tag === 'ol') {
				for (const li of Array.from(node.querySelectorAll('li'))) {
					const runs = extractTextRunsFromNode(li, docx);
					if (runs.length > 0) {
						paragraphs.push(new docx.Paragraph({
							children: runs,
							bullet: { level: 0 },
							spacing: { after: 40 }
						}));
					}
					await appendImagesFromElement(li);
				}
			} else if (tag.startsWith('h')) {
				const lvl = parseInt(tag[1]) || 3;
				const runs = extractTextRunsFromNode(node, docx);
				if (runs.length > 0) {
					paragraphs.push(new docx.Paragraph({
						children: runs,
						heading: lvl === 1 ? docx.HeadingLevel.HEADING_2 : (lvl === 2 ? docx.HeadingLevel.HEADING_3 : docx.HeadingLevel.HEADING_4),
						spacing: { before: 120, after: 60 }
					}));
				}
			} else if (tag === 'pre' || tag === 'code') {
				paragraphs.push(new docx.Paragraph({
					children: [new docx.TextRun({ text: node.textContent, font: "Courier New", size: 18 })],
					spacing: { after: 80 }
				}));
			} else {
				const runs = extractTextRunsFromNode(node, docx);
				if (runs.length > 0) {
					paragraphs.push(new docx.Paragraph({ children: runs }));
				}
				await appendImagesFromElement(node);
			}
		}
	}

	if (paragraphs.length === 0) {
		paragraphs.push(new docx.Paragraph({ text: tempDiv.textContent.trim() || "No description provided." }));
	}

	return paragraphs;
}

function cssColorToHex6(cssColor) {
	if (!cssColor) return '';
	const raw = String(cssColor).trim().toLowerCase();
	if (!raw || raw === 'transparent' || raw === 'inherit' || raw === 'initial') return '';
	if (/^[0-9a-f]{6}$/i.test(raw)) return raw.toUpperCase();
	if (/^[0-9a-f]{3}$/i.test(raw)) return raw.split('').map(c => c + c).join('').toUpperCase();
	if (raw.startsWith('#')) {
		let h = raw.slice(1);
		if (h.length === 3) h = h.split('').map(c => c + c).join('');
		return /^[0-9a-f]{6}$/i.test(h) ? h.toUpperCase() : '';
	}
	const rgb = raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
	if (rgb) {
		const hex = [rgb[1], rgb[2], rgb[3]].map(n => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0')).join('');
		return hex.toUpperCase();
	}
	const named = { yellow: 'FFFF00', red: 'FF0000', blue: '0000FF', green: '008000', orange: 'FFA500', purple: '800080', black: '000000', white: 'FFFFFF', gray: '808080', grey: '808080', cyan: '00FFFF', magenta: 'FF00FF', lime: '00FF00' };
	return named[raw] || '';
}

/**
 * Extract inline TextRuns & ExternalHyperlinks with bold, italic, underline, code, color, and highlight formatting
 */
function extractTextRunsFromNode(element, docx) {
	const runs = [];

	function buildTextRun(text, style, isLink) {
		const opts = {
			text: text,
			bold: style.bold,
			italics: style.italic,
			underline: (style.underline || isLink) ? {} : undefined,
			font: style.code ? "Courier New" : undefined,
			color: style.color || (isLink ? "0563C1" : undefined),
			size: 20 // 10pt
		};
		if (style.bgColor) {
			opts.shading = {
				type: docx.ShadingType ? docx.ShadingType.CLEAR : "clear",
				fill: style.bgColor
			};
		}
		return new docx.TextRun(opts);
	}

	function traverse(node, currentStyle, linkHref) {
		if (node.nodeType === Node.TEXT_NODE) {
			const text = node.textContent;
			if (text) {
				const tr = buildTextRun(text, currentStyle, Boolean(linkHref));
				if (linkHref && docx.ExternalHyperlink) {
					runs.push(new docx.ExternalHyperlink({
						children: [tr],
						link: linkHref
					}));
				} else {
					runs.push(tr);
				}
			}
		} else if (node.nodeType === Node.ELEMENT_NODE) {
			const tag = node.tagName.toLowerCase();
			if (tag === 'img') return;
			if (tag === 'br') {
				runs.push(new docx.TextRun({ break: 1 }));
				return;
			}
			const newStyle = { ...currentStyle };

			if (tag === 'b' || tag === 'strong') newStyle.bold = true;
			if (tag === 'i' || tag === 'em') newStyle.italic = true;
			if (tag === 'u') newStyle.underline = true;
			if (tag === 'code') newStyle.code = true;
			if (tag === 'mark' && !newStyle.bgColor) newStyle.bgColor = 'FFFF00';

			if (node.style) {
				const fg = cssColorToHex6(node.style.color);
				if (fg) newStyle.color = fg;
				const bg = cssColorToHex6(node.style.backgroundColor);
				if (bg) newStyle.bgColor = bg;
			}

			let nextHref = linkHref;
			if (tag === 'a') {
				let href = (node.getAttribute('href') || '').trim();
				if (href && !href.startsWith('#')) {
					if (href.startsWith('/') && typeof window !== 'undefined' && window.location) {
						href = window.location.origin + href;
					}
					nextHref = href;
				}
			}

			node.childNodes.forEach(child => traverse(child, newStyle, nextHref));
		}
	}

	traverse(element, { bold: false, italic: false, underline: false, code: false, color: '', bgColor: '' }, '');
	return runs;
}

/**
 * Utility: Convert base64 dataUrl to Uint8Array
 */
function dataUrlToUint8Array(dataUrl) {
	const base64 = dataUrl.split(',')[1];
	const binary = atob(base64);
	const len = binary.length;
	const bytes = new Uint8Array(len);
	for (let i = 0; i < len; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

function crc32PngBytes(bytes) {
	let crc = 0xFFFFFFFF;
	for (let i = 0; i < bytes.length; i++) {
		crc ^= bytes[i];
		for (let j = 0; j < 8; j++) {
			crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
		}
	}
	return (crc ^ 0xFFFFFFFF) >>> 0;
}

function stampPngDpi(bytes, ppi) {
	if (!bytes || bytes.length < 33 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || !ppi) return bytes;
	const ppm = Math.round(Number(ppi) / 0.0254);
	const phys = new Uint8Array(21);
	const dv = new DataView(phys.buffer);
	dv.setUint32(0, 9);
	phys[4] = 0x70; phys[5] = 0x48; phys[6] = 0x59; phys[7] = 0x73; // 'pHYs'
	dv.setUint32(8, ppm);
	dv.setUint32(12, ppm);
	phys[16] = 1; // meter
	dv.setUint32(17, crc32PngBytes(phys.subarray(4, 17)));

	const out = new Uint8Array(bytes.length + phys.length);
	out.set(bytes.subarray(0, 33), 0);
	out.set(phys, 33);
	out.set(bytes.subarray(33), 33 + phys.length);
	return out;
}

/**
 * Utility: Trigger browser file download from Blob
 */
function downloadBlobFile(blob, filename) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	setTimeout(() => {
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	}, 100);
}

// ----------------------------------------------------
// ---- END OpenBoard Roadmap Export Engine Layer ----
// ----------------------------------------------------
