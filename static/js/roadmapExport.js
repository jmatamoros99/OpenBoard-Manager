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
					<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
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

				<!-- Paper Size Option -->
				<div>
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
	if (visualLabel && fullLabel) {
		if (scope === 'visual') {
			visualLabel.style.border = '2px solid #007bff';
			visualLabel.style.background = '#f0f7ff';
			fullLabel.style.border = '1px solid #dee2e6';
			fullLabel.style.background = '#fdfdfd';
		} else {
			fullLabel.style.border = '2px solid #007bff';
			fullLabel.style.background = '#f0f7ff';
			visualLabel.style.border = '1px solid #dee2e6';
			visualLabel.style.background = '#fdfdfd';
		}
	}
}

/**
 * Update UI highlighting when selecting export format
 */
function updateExportFormatUI() {
	const format = document.querySelector('input[name="export-format"]:checked')?.value || 'pdf';
	const pdfLabel = document.getElementById('format-pdf-label');
	const docxLabel = document.getElementById('format-docx-label');
	if (pdfLabel && docxLabel) {
		if (format === 'pdf') {
			pdfLabel.style.border = '2px solid #dc3545';
			pdfLabel.style.background = '#fff8f8';
			docxLabel.style.border = '1px solid #dee2e6';
			docxLabel.style.background = '#fdfdfd';
		} else {
			docxLabel.style.border = '2px solid #2b579a';
			docxLabel.style.background = '#f4f7fb';
			pdfLabel.style.border = '1px solid #dee2e6';
			pdfLabel.style.background = '#fdfdfd';
		}
	}
}

/**
 * Master Export Execution Controller
 */
async function executeRoadmapExport() {
	const format = document.querySelector('input[name="export-format"]:checked')?.value || 'pdf';
	const scope = document.querySelector('input[name="export-scope"]:checked')?.value || 'full';
	const paperSize = document.querySelector('input[name="export-paper"]:checked')?.value || 'a4';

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
		// 1. Capture Dashboard Visual Image in Auto-Fit mode (2400px ultra high-res)
		const visualData = await captureRoadmapVisualSnapshot(2400);

		// 2. Collect full scheduled card data if full report requested
		let reportData = null;
		if (scope === 'full') {
			if (statusEl) statusEl.innerText = '⏳ Compiling workstream card details & tags...';
			reportData = await fetchRoadmapReportData();
		}

		// 3. Delegate to format-specific export generator
		if (format === 'pdf') {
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
async function captureRoadmapVisualSnapshot(exportWidth = 2400) {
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

		// Snapshot via html2canvas with scale 2 for high-DPI crispness
		const canvas = await html2canvas(offscreenContainer, {
			scale: 2,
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
				listName: list.name || ''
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

	// ---- IF FULL REPORT: APPEND PORTRAIT CARDS INFORMATION PAGES ----
	if (options.scope === 'full' && reportData) {
		const statusEl = document.getElementById('roadmap-export-status');
		const prevScrollX = window.scrollX;
		const prevScrollY = window.scrollY;

		// Printable portrait page dimensions in mm
		const portW = paperSize === 'letter' ? 215.9 : 210;
		const portH = paperSize === 'letter' ? 279.4 : 297;
		const portMargin = 12;
		const portUsableW = portW - (portMargin * 2);
		const portUsableH = portH - (portMargin * 2);

		// Calibrated CSS page dimensions: Width 780px, Height matches exact aspect ratio of usable area
		const PAGE_W_PX = 780;
		const PAGE_H_PX = Math.round(PAGE_W_PX / (portUsableW / portUsableH)); // ~1145px for A4
		const MAX_CONTENT_H_PX = PAGE_H_PX - 85;

		// Staging container placed offscreen with background #ffffff
		const stagingContainer = document.createElement('div');
		stagingContainer.style = `position: absolute; left: 0px; top: 0px; width: ${PAGE_W_PX}px; z-index: -9998; pointer-events: none; background: #ffffff;`;
		document.body.appendChild(stagingContainer);

		try {
			window.scrollTo(0, 0);

			// Factory: Single portrait page DOM container
			function createPageBox(displayPageNum) {
				const box = document.createElement('div');
				box.style = `width: ${PAGE_W_PX}px; height: ${PAGE_H_PX}px; max-height: ${PAGE_H_PX}px; background: #ffffff; padding: 18px 24px; box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #212529; font-size: 13px; line-height: 1.45; overflow: hidden; display: flex; flex-direction: column;`;

				const runningHeader = document.createElement('div');
				runningHeader.style = "display: flex; justify-content: space-between; font-size: 10px; color: #868e96; border-bottom: 1px solid #dee2e6; padding-bottom: 4px; margin-bottom: 12px; font-weight: 500;";
				runningHeader.innerHTML = `<span>${escapeHtml(boardTitle)} &mdash; Scheduled Cards Report</span><span class="page-num-tag">Page ${displayPageNum}</span>`;
				box.appendChild(runningHeader);

				const content = document.createElement('div');
				content.style = "flex: 1; display: flex; flex-direction: column; overflow: hidden;";
				box.appendChild(content);

				return { box, content };
			}

			// --- PHASE 1: PAGINATE SCHEDULED CARDS INTO DISCRETE PAGES ---
			const cardPages = [];
			const cardRelativePageMap = new Map();
			const streamRelativePageMap = new Map();

			let currentCardPage = createPageBox(1);
			stagingContainer.appendChild(currentCardPage.box);
			cardPages.push(currentCardPage);

			reportData.streamsWithCards.forEach(group => {
				if (!group.cards || group.cards.length === 0) return;
				const stream = group.stream;

				// Workstream header element
				const wsEl = document.createElement('div');
				wsEl.id = `ws-${stream.id}`;
				wsEl.style = `display: flex; align-items: center; gap: 10px; padding: 7px 12px; background: #FAF6ED; border-left: 6px solid ${stream.color || '#007bff'}; border-radius: 4px; border-top: 1px solid #D8CEBA; border-right: 1px solid #D8CEBA; border-bottom: 1px solid #D8CEBA; margin-bottom: 10px; margin-top: 4px;`;
				wsEl.innerHTML = `
					<h2 style="margin: 0; font-size: 15px; font-weight: 700; color: #343a40;">${escapeHtml(stream.title)}</h2>
					<span style="font-size: 11px; background: rgba(0,0,0,0.06); padding: 2px 8px; border-radius: 10px; font-weight: 600; color: #495057;">${group.cards.length} card${group.cards.length === 1 ? '' : 's'}</span>
				`;

				currentCardPage.content.appendChild(wsEl);
				if (currentCardPage.content.scrollHeight > MAX_CONTENT_H_PX && currentCardPage.content.children.length > 1) {
					currentCardPage.content.removeChild(wsEl);
					currentCardPage = createPageBox(cardPages.length + 1);
					stagingContainer.appendChild(currentCardPage.box);
					cardPages.push(currentCardPage);
					currentCardPage.content.appendChild(wsEl);
				}

				streamRelativePageMap.set(String(stream.id), cardPages.length - 1);

				// Cards in this workstream
				group.cards.forEach(card => {
					// Tags pills
					let tagsHtml = '';
					if (card.resolvedTags && card.resolvedTags.length > 0) {
						tagsHtml = card.resolvedTags.map(tag => {
							return `<span style="display: inline-block; padding: 2px 10px; border-radius: 12px; background: ${tag.color}; color: #ffffff; font-size: 11px; font-weight: 700; margin-right: 5px; box-shadow: 0 1px 2px rgba(0,0,0,0.12); letter-spacing: 0.3px;">${escapeHtml(tag.name)}</span>`;
						}).join('');
					} else {
						tagsHtml = '<span style="color: #adb5bd; font-size: 11px;">None</span>';
					}

					// Progress bar
					const progColor = getProgressColor(card.progress);
					const progressHtml = `
						<div style="display: flex; align-items: center; gap: 10px; width: 100%;">
							<div style="flex: 1; height: 12px; background: #DEE2E6; border-radius: 6px; overflow: hidden; position: relative;">
								<div style="width: ${card.progress}%; height: 100%; background: ${progColor}; border-radius: 6px;"></div>
							</div>
							<span style="font-size: 11px; font-weight: 700; color: ${progColor}; min-width: 35px;">${card.progress}%</span>
						</div>
					`;

					// Prerequisites links
					const dependsOnList = (card.depends_on || []).map(id => {
						const t = reportData.cardMap.get(id);
						const isScheduled = reportData.scheduledCardIds.has(String(id));
						const label = t ? `${escapeHtml(t.title)} <span style="color:#868e96;">(#${id})</span>` : `#${id}`;
						return isScheduled
							? `<a href="#card-${id}" style="text-decoration: underline; color: #007bff; font-weight: 500;">${label}</a>`
							: label;
					});
					const dependsOnStr = dependsOnList.length > 0 ? dependsOnList.join(', ') : '<span style="color:#adb5bd;">None</span>';

					// Dependents links
					const dependentList = (card.dependents || []).map(dep => {
						const isScheduled = reportData.scheduledCardIds.has(String(dep.id));
						const label = `${escapeHtml(dep.title)} <span style="color:#868e96;">(#${dep.id})</span>`;
						return isScheduled
							? `<a href="#card-${dep.id}" style="text-decoration: underline; color: #007bff; font-weight: 500;">${label}</a>`
							: label;
					});
					const dependentStr = dependentList.length > 0 ? dependentList.join(', ') : '<span style="color:#adb5bd;">None</span>';

					// Attachments
					const attachments = extractCardAttachments(card);
					const attachmentsHtml = attachments.length > 0
						? attachments.map(att => `<div style="font-size: 11px; color: #007bff; display: flex; align-items: center; gap: 4px;">📎 ${escapeHtml(att)}</div>`).join('')
						: '<span style="color:#adb5bd; font-size: 11px;">None</span>';

					const cleanContentHtml = card.html ? card.html : '<p style="color: #adb5bd; font-style: italic; margin: 0;">No description provided.</p>';

					const cardEl = document.createElement('div');
					cardEl.id = `card-${card.id}`;
					cardEl.style = "background: #ffffff; border: 1px solid #dee2e6; border-radius: 6px; padding: 10px 14px; margin-bottom: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.03);";
					cardEl.innerHTML = `
						<div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px; border-bottom: 1px solid #f1f3f5; padding-bottom: 5px;">
							<div>
								<h3 style="margin: 0; font-size: 13px; font-weight: 700; color: #212529;">${escapeHtml(card.title)}</h3>
								<div style="margin-top: 4px;">${tagsHtml}</div>
							</div>
							<span style="font-size: 11px; font-family: monospace; background: #e9ecef; color: #495057; padding: 2px 6px; border-radius: 3px; font-weight: 600;">#${escapeHtml(card.id)}</span>
						</div>

						<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px 14px; background: #f8f9fa; border: 1px solid #e9ecef; border-radius: 4px; padding: 8px 10px; margin-bottom: 8px; font-size: 11px;">
							<div style="grid-column: 1 / -1;">
								<span style="font-weight: 700; color: #495057; margin-bottom: 2px; display: block;">Progress:</span>
								${progressHtml}
							</div>
							<div><span style="font-weight: 700; color: #495057;">Start Date:</span> ${card.start_date || 'N/A'}</div>
							<div><span style="font-weight: 700; color: #495057;">Deadline:</span> ${card.deadline || 'N/A'}</div>
							<div><span style="font-weight: 700; color: #495057;">Duration:</span> ${card.duration || '0d'}</div>
							<div><span style="font-weight: 700; color: #495057;">List:</span> ${escapeHtml(card.listName || 'Board')}</div>
							<div style="grid-column: 1 / -1;"><span style="font-weight: 700; color: #495057;">Prerequisites (Depends on):</span> ${dependsOnStr}</div>
							<div style="grid-column: 1 / -1;"><span style="font-weight: 700; color: #495057;">Dependents (Blocks):</span> ${dependentStr}</div>
							<div style="grid-column: 1 / -1;">
								<span style="font-weight: 700; color: #495057;">Attachments:</span>
								<div style="margin-top: 2px;">${attachmentsHtml}</div>
							</div>
						</div>

						<div style="font-size: 12px; color: #343a40; line-height: 1.45;">
							<div style="font-weight: 700; font-size: 11px; text-transform: uppercase; color: #6c757d; margin-bottom: 3px;">Description:</div>
							<div class="card-report-content">${cleanContentHtml}</div>
						</div>
					`;

					currentCardPage.content.appendChild(cardEl);
					if (currentCardPage.content.scrollHeight > MAX_CONTENT_H_PX && currentCardPage.content.children.length > 1) {
						currentCardPage.content.removeChild(cardEl);
						currentCardPage = createPageBox(cardPages.length + 1);
						stagingContainer.appendChild(currentCardPage.box);
						cardPages.push(currentCardPage);
						currentCardPage.content.appendChild(cardEl);
					}

					cardRelativePageMap.set(String(card.id), cardPages.length - 1);
				});
			});

			// --- PHASE 2: PAGINATE TABLE OF CONTENTS PAGES ---
			const tocPages = [];
			function createTocPageBox(isFirst) {
				const box = document.createElement('div');
				box.style = `width: ${PAGE_W_PX}px; height: ${PAGE_H_PX}px; max-height: ${PAGE_H_PX}px; background: #ffffff; padding: 22px 28px; box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #212529; font-size: 13px; line-height: 1.45; overflow: hidden; display: flex; flex-direction: column;`;

				if (isFirst) {
					const titleHeader = document.createElement('div');
					titleHeader.style = "border-bottom: 2px solid #343a40; padding-bottom: 10px; margin-bottom: 14px;";
					titleHeader.innerHTML = `
						<h1 style="margin: 0 0 6px 0; font-size: 21px; color: #212529;">${escapeHtml(boardTitle)}</h1>
						<div style="font-size: 11px; color: #6c757d;">Detailed Scheduled Cards Report &bull; Generated: ${escapeHtml(exportDate)} &bull; Timeframe: ${escapeHtml(dateRange)}</div>
					`;
					box.appendChild(titleHeader);

					const tocTitle = document.createElement('div');
					tocTitle.style = "font-size: 15px; font-weight: 700; color: #343A40; margin-bottom: 12px; display: flex; align-items: center; gap: 8px;";
					tocTitle.innerHTML = `<span>📑</span> Table of Contents`;
					box.appendChild(tocTitle);
				} else {
					const contHeader = document.createElement('div');
					contHeader.style = "display: flex; justify-content: space-between; font-size: 10px; color: #868e96; border-bottom: 1px solid #dee2e6; padding-bottom: 4px; margin-bottom: 12px; font-weight: 500;";
					contHeader.innerHTML = `<span>${escapeHtml(boardTitle)} &mdash; Table of Contents (Cont.)</span><span>Table of Contents</span>`;
					box.appendChild(contHeader);
				}

				const content = document.createElement('div');
				content.style = "flex: 1; display: flex; flex-direction: column; overflow: hidden; gap: 8px;";
				box.appendChild(content);

				return { box, content };
			}

			let currentTocPage = createTocPageBox(true);
			stagingContainer.appendChild(currentTocPage.box);
			tocPages.push(currentTocPage);

			reportData.streamsWithCards.forEach(group => {
				if (!group.cards || group.cards.length === 0) return;
				const stream = group.stream;

				const groupTocBox = document.createElement('div');
				groupTocBox.style = "margin-bottom: 6px; background: #FAF6ED; border: 1px solid #D8CEBA; border-radius: 6px; padding: 8px 12px;";

				let cardsLinksHtml = '';
				group.cards.forEach(card => {
					cardsLinksHtml += `
						<div style="margin-left: 18px; margin-top: 3px; display: flex; justify-content: space-between; align-items: center;">
							<a href="#card-${card.id}" style="text-decoration: underline; color: #007bff; font-size: 12px; font-weight: 500;">• ${escapeHtml(card.title)} <span style="color: #6c757d; font-family: monospace;">(#${card.id})</span></a>
							<span style="font-size: 11px; color: #868e96;" class="toc-page-label" data-card-id="${card.id}">${card.start_date || ''}</span>
						</div>
					`;
				});

				groupTocBox.innerHTML = `
					<div style="margin-bottom: 3px;">
						<a href="#ws-${stream.id}" style="text-decoration: underline; color: #212529; font-size: 13px; font-weight: 700; display: flex; align-items: center; gap: 6px;">
							<span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: ${stream.color || '#007bff'};"></span>
							Workstream: ${escapeHtml(stream.title)} (${group.cards.length} cards)
						</a>
					</div>
					<div>${cardsLinksHtml}</div>
				`;

				currentTocPage.content.appendChild(groupTocBox);
				if (currentTocPage.content.scrollHeight > MAX_CONTENT_H_PX && currentTocPage.content.children.length > 1) {
					currentTocPage.content.removeChild(groupTocBox);
					currentTocPage = createTocPageBox(false);
					stagingContainer.appendChild(currentTocPage.box);
					tocPages.push(currentTocPage);
					currentTocPage.content.appendChild(groupTocBox);
				}
			});

			const numTocPages = tocPages.length;

			// --- PHASE 3: COMPUTE FINAL ABSOLUTE PAGE NUMBERS & TARGET MAP ---
			const targetPageMap = new Map();

			reportData.streamsWithCards.forEach(group => {
				if (!group.cards || group.cards.length === 0) return;
				const stream = group.stream;
				const streamRelPage = streamRelativePageMap.get(String(stream.id)) || 0;
				const finalStreamPage = 1 + numTocPages + streamRelPage + 1;
				targetPageMap.set(`ws-${stream.id}`, finalStreamPage);

				group.cards.forEach(card => {
					const cardRelPage = cardRelativePageMap.get(String(card.id)) || 0;
					const finalCardPage = 1 + numTocPages + cardRelPage + 1;
					targetPageMap.set(`card-${card.id}`, finalCardPage);
				});
			});

			// Update running page numbers on card page headers
			cardPages.forEach((cp, idx) => {
				const finalPdfPageNum = 1 + numTocPages + idx + 1;
				const tag = cp.box.querySelector('.page-num-tag');
				if (tag) tag.innerText = `Page ${finalPdfPageNum}`;
			});

			// --- PHASE 4: RENDER & APPEND TO jsPDF DOCUMENT PAGE BY PAGE ---
			const totalPagesToRender = 1 + numTocPages + cardPages.length;

			// 1. Render TOC Pages
			for (let i = 0; i < tocPages.length; i++) {
				const pdfPageNum = 2 + i;
				if (statusEl) statusEl.innerText = `⏳ Building PDF page ${pdfPageNum} of ${totalPagesToRender} (Index)...`;

				const pageCanvas = await html2canvas(tocPages[i].box, {
					scale: 1.8,
					useCORS: true,
					backgroundColor: '#ffffff',
					logging: false
				});

				doc.addPage(paperSize, 'portrait');
				doc.addImage(pageCanvas.toDataURL('image/png'), 'PNG', portMargin, portMargin, portUsableW, portUsableH, undefined, 'FAST');

				// Register interactive jump links on this TOC page
				tocPages[i].box.querySelectorAll('a[href^="#"]').forEach(linkEl => {
					const targetId = linkEl.getAttribute('href').replace('#', '');
					const targetPage = targetPageMap.get(targetId);
					if (targetPage) {
						const linkRect = linkEl.getBoundingClientRect();
						const boxRect = tocPages[i].box.getBoundingClientRect();
						const xMm = portMargin + ((linkRect.left - boxRect.left) / boxRect.width) * portUsableW;
						const yMm = portMargin + ((linkRect.top - boxRect.top) / boxRect.height) * portUsableH;
						const wMm = (linkRect.width / boxRect.width) * portUsableW;
						const hMm = Math.max(3.5, (linkRect.height / boxRect.height) * portUsableH);

						doc.setPage(pdfPageNum);
						doc.link(xMm, yMm, wMm, hMm, { pageNumber: targetPage });
					}
				});
			}

			// 2. Render Card Pages
			for (let i = 0; i < cardPages.length; i++) {
				const pdfPageNum = 2 + numTocPages + i;
				if (statusEl) statusEl.innerText = `⏳ Building PDF page ${pdfPageNum} of ${totalPagesToRender} (Cards)...`;

				const pageCanvas = await html2canvas(cardPages[i].box, {
					scale: 1.8,
					useCORS: true,
					backgroundColor: '#ffffff',
					logging: false
				});

				doc.addPage(paperSize, 'portrait');
				doc.addImage(pageCanvas.toDataURL('image/png'), 'PNG', portMargin, portMargin, portUsableW, portUsableH, undefined, 'FAST');

				// Register interactive jump links on this card page
				cardPages[i].box.querySelectorAll('a[href^="#"]').forEach(linkEl => {
					const targetId = linkEl.getAttribute('href').replace('#', '');
					const targetPage = targetPageMap.get(targetId);
					if (targetPage) {
						const linkRect = linkEl.getBoundingClientRect();
						const boxRect = cardPages[i].box.getBoundingClientRect();
						const xMm = portMargin + ((linkRect.left - boxRect.left) / boxRect.width) * portUsableW;
						const yMm = portMargin + ((linkRect.top - boxRect.top) / boxRect.height) * portUsableH;
						const wMm = (linkRect.width / boxRect.width) * portUsableW;
						const hMm = Math.max(3.5, (linkRect.height / boxRect.height) * portUsableH);

						doc.setPage(pdfPageNum);
						doc.link(xMm, yMm, wMm, hMm, { pageNumber: targetPage });
					}
				});
			}

		} finally {
			window.scrollTo(prevScrollX, prevScrollY);
			if (stagingContainer.parentNode) {
				stagingContainer.parentNode.removeChild(stagingContainer);
			}
		}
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
		reportData.streamsWithCards.forEach(group => {
			if (!group.cards || group.cards.length === 0) return;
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
			group.cards.forEach(card => {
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

				const contentParagraphs = parseHtmlToDocxParagraphs(card.html || card.content, docx);
				contentParagraphs.forEach(p => portraitChildren.push(p));

				// Subtle divider between cards
				portraitChildren.push(
					new docx.Paragraph({
						text: "──────────────────────────────────────────────────────",
						color: "E9ECEF",
						spacing: { before: 120, after: 120 }
					})
				);
			});
		});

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

/**
 * Convert HTML or raw text into structured docx Paragraphs
 */
function parseHtmlToDocxParagraphs(htmlString, docx) {
	if (!htmlString || htmlString.trim() === '') {
		return [new docx.Paragraph({ text: "No description provided.", italics: true, color: "ADB5BD" })];
	}

	const paragraphs = [];
	const tempDiv = document.createElement('div');
	tempDiv.innerHTML = htmlString;

	// Traverse top-level elements
	tempDiv.childNodes.forEach(node => {
		if (node.nodeType === Node.TEXT_NODE) {
			const txt = node.textContent.trim();
			if (txt) {
				paragraphs.push(new docx.Paragraph({ text: txt }));
			}
		} else if (node.nodeType === Node.ELEMENT_NODE) {
			const tag = node.tagName.toLowerCase();
			
			if (tag === 'p' || tag === 'div' || tag === 'blockquote') {
				const runs = extractTextRunsFromNode(node, docx);
				if (runs.length > 0) {
					paragraphs.push(new docx.Paragraph({
						children: runs,
						spacing: { after: 80 }
					}));
				}
			} else if (tag === 'ul' || tag === 'ol') {
				node.querySelectorAll('li').forEach(li => {
					const runs = extractTextRunsFromNode(li, docx);
					paragraphs.push(new docx.Paragraph({
						children: runs,
						bullet: { level: 0 },
						spacing: { after: 40 }
					}));
				});
			} else if (tag.startsWith('h')) {
				const lvl = parseInt(tag[1]) || 3;
				const runs = extractTextRunsFromNode(node, docx);
				paragraphs.push(new docx.Paragraph({
					children: runs,
					heading: lvl === 1 ? docx.HeadingLevel.HEADING_2 : (lvl === 2 ? docx.HeadingLevel.HEADING_3 : docx.HeadingLevel.HEADING_4),
					spacing: { before: 120, after: 60 }
				}));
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
			}
		}
	});

	if (paragraphs.length === 0) {
		paragraphs.push(new docx.Paragraph({ text: tempDiv.textContent.trim() || "No description provided." }));
	}

	return paragraphs;
}

/**
 * Extract inline TextRuns with bold, italic, code formatting
 */
function extractTextRunsFromNode(element, docx) {
	const runs = [];

	function traverse(node, currentStyle) {
		if (node.nodeType === Node.TEXT_NODE) {
			const text = node.textContent;
			if (text) {
				runs.push(new docx.TextRun({
					text: text,
					bold: currentStyle.bold,
					italics: currentStyle.italic,
					underline: currentStyle.underline ? {} : undefined,
					font: currentStyle.code ? "Courier New" : undefined,
					size: 20 // 10pt
				}));
			}
		} else if (node.nodeType === Node.ELEMENT_NODE) {
			const tag = node.tagName.toLowerCase();
			const newStyle = { ...currentStyle };

			if (tag === 'b' || tag === 'strong') newStyle.bold = true;
			if (tag === 'i' || tag === 'em') newStyle.italic = true;
			if (tag === 'u') newStyle.underline = true;
			if (tag === 'code') newStyle.code = true;

			node.childNodes.forEach(child => traverse(child, newStyle));
		}
	}

	traverse(element, { bold: false, italic: false, underline: false, code: false });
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
