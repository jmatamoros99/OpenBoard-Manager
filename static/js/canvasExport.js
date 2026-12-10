// -------------------------------------------------------------------------
// ---- OpenBoard Universal Board & 2D Canvas Export Engine ----------------
// -------------------------------------------------------------------------
(function () {
	const LIB_URLS = {
		html2canvas: 'https://cdn.jsdelivr.net/npm/html2canvas-pro@1.5.8/dist/html2canvas-pro.min.js',
		jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
		docx: 'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js'
	};

	const loadedScripts = {};
	function loadExternalScript(url) {
		if (loadedScripts[url]) return loadedScripts[url];
		loadedScripts[url] = new Promise((resolve, reject) => {
			if (document.querySelector(`script[src="${url}"]`)) {
				resolve();
				return;
			}
			const s = document.createElement('script');
			s.src = url;
			s.async = true;
			s.onload = () => resolve();
			s.onerror = () => reject(new Error(`Failed to load ${url}`));
			document.head.appendChild(s);
		});
		return loadedScripts[url];
	}

	function getCanvasContext() {
		const boardDir = String((window.APP_CONFIG && window.APP_CONFIG.boardDir) || '');
		if (boardDir.endsWith('.business_model_canvas')) return { type: 'Business Model Canvas', slug: 'Business_Model_Canvas' };
		if (boardDir.endsWith('.lean_canvas')) return { type: 'Lean Canvas', slug: 'Lean_Canvas' };
		if (boardDir.endsWith('.swot_analysis')) return { type: 'SWOT Analysis', slug: 'SWOT_Analysis' };
		if (boardDir.endsWith('.retrospectives')) return { type: 'Retrospectives', slug: 'Retrospectives' };
		if (boardDir.endsWith('.decision_log')) return { type: 'Decision Log', slug: 'Decision_Log' };
		if (boardDir.endsWith('.risk_management')) return { type: 'Risk Register', slug: 'Risk_Register' };
		return { type: 'Board', slug: 'Board' };
	}

	function getCanvasHeaderTitle(ctx) {
		const raw = String((window.APP_CONFIG && window.APP_CONFIG.boardName) || ctx.type).trim();
		if (ctx.type === 'Board' || raw.toLowerCase().includes(ctx.type.toLowerCase())) {
			return raw;
		}
		return `${raw} — ${ctx.type}`;
	}

	function getExportFilenameBase(ctx) {
		return getCanvasHeaderTitle(ctx).replace(/[^a-z0-9_-]+/gi, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'OpenBoard_Export';
	}

	const _emojiPngCache = {};
	function splitLeadingEmoji(str) {
		const s = String(str || '').trim();
		const m = s.match(/^((?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*)+)\s*(.*)$/u);
		if (m) {
			return { emoji: m[1], text: m[2] || s };
		}
		return { emoji: '', text: s };
	}

	function stripNonWinAnsi(str) {
		return String(str || '')
			.replace(/\u2014|\u2013/g, '-')
			.replace(/\u2022/g, '*')
			.replace(/\u00a0/g, ' ')
			.replace(/\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}]|\u200D|\uFE0F/gu, '')
			.replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '')
			.replace(/[ \t]{2,}/g, ' ');
	}

	function renderEmojiToPngDataUrl(emoji) {
		if (!emoji) return null;
		if (_emojiPngCache[emoji]) return _emojiPngCache[emoji];
		const size = 64;
		const c = document.createElement('canvas');
		c.width = size;
		c.height = size;
		const g = c.getContext('2d');
		g.clearRect(0, 0, size, size);
		g.font = '48px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
		g.textAlign = 'center';
		g.textBaseline = 'middle';
		g.fillText(emoji, size / 2, size / 2 + 2);
		const url = c.toDataURL('image/png');
		_emojiPngCache[emoji] = url;
		return url;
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
		const rgb = raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\)/);
		if (rgb) {
			const alpha = rgb[4] !== undefined ? parseFloat(rgb[4]) : 1;
			if (alpha < 0.2) return '';
			return [rgb[1], rgb[2], rgb[3]].map(n => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0')).join('').toUpperCase();
		}
		const named = { yellow: 'FFFF00', red: 'FF0000', blue: '0000FF', green: '008000', orange: 'FFA500', purple: '800080', black: '000000', white: 'FFFFFF', gray: '808080', grey: '808080', cyan: '00FFFF', magenta: 'FF00FF', lime: '00FF00' };
		return named[raw] || '';
	}

	function hexToRgb(hex6) {
		const h = (hex6 || '343A40').replace('#', '');
		return [
			parseInt(h.slice(0, 2), 16) || 0,
			parseInt(h.slice(2, 4), 16) || 0,
			parseInt(h.slice(4, 6), 16) || 0
		];
	}

	function contrastTextHex(bgHex6) {
		const [r, g, b] = hexToRgb(bgHex6);
		const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
		return lum > 0.62 ? '212529' : 'FFFFFF';
	}

	function buildGlobalTagLookup() {
		const map = {};
		const sources = [
			window.globalTagsData,
			window.APP_CONFIG && window.APP_CONFIG.tagsData,
			window.APP_CONFIG && window.APP_CONFIG.globalTags
		];
		sources.forEach(src => {
			if (!src || !Array.isArray(src.categories)) return;
			src.categories.forEach(cat => {
				(cat.tags || []).forEach(t => {
					if (t && t.id) {
						map[String(t.id)] = {
							id: String(t.id),
							name: t.name || String(t.id),
							color: t.color || '#6c757d'
						};
					}
				});
			});
		});
		if (window.APP_CONFIG && window.APP_CONFIG.tagsMap && typeof window.APP_CONFIG.tagsMap === 'object') {
			Object.entries(window.APP_CONFIG.tagsMap).forEach(([tid, info]) => {
				if (info && !map[tid]) {
					map[tid] = { id: tid, name: info.name || tid, color: info.color || '#6c757d' };
				}
			});
		}
		return map;
	}

	function isBoard2dGrid() {
		const boardEl = document.getElementById('canvas') || document.querySelector('.canvas, .board');
		return Boolean(boardEl && boardEl.classList.contains('layout-grid'));
	}

	function hasBrainstormingList() {
		return Array.from(document.querySelectorAll('.list')).some(el => {
			const t = (el.querySelector('.list-title-editable, .vertical-list-title')?.textContent || '').toLowerCase();
			return t.includes('brainstorming');
		});
	}

	function createCanvasExportModalDOM() {
		if (document.getElementById('canvas-export-modal')) return;
		const ctx = getCanvasContext();
		const modal = document.createElement('div');
		modal.id = 'canvas-export-modal';
		modal.style = 'display:none; position:fixed; inset:0; background:rgba(0,0,0,0.55); z-index:10020; align-items:center; justify-content:center; backdrop-filter:blur(2px);';

		modal.innerHTML = `
			<div style="background:#ffffff; border-radius:8px; width:470px; max-width:95vw; box-shadow:0 10px 30px rgba(0,0,0,0.3); font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; overflow:hidden; border:1px solid #ced4da; color:#212529;">
				<div style="padding:14px 18px; background:#FAF6ED; border-bottom:1px solid #D8CEBA; display:flex; justify-content:space-between; align-items:center;">
					<div style="display:flex; align-items:center; gap:8px;">
						<span style="font-size:18px;">📥</span>
						<h4 id="canvas-export-modal-title" style="margin:0; font-size:15px; font-weight:700; color:#343A40;">Export ${ctx.type}</h4>
					</div>
					<button type="button" id="btn-close-canvas-export-x" style="border:none; background:transparent; font-size:16px; cursor:pointer; color:#6c757d; padding:2px 6px;">✕</button>
				</div>

				<div style="padding:18px; display:flex; flex-direction:column; gap:15px;">
					<div>
						<label style="display:block; font-size:12px; font-weight:700; color:#495057; margin-bottom:8px; text-transform:uppercase; letter-spacing:0.5px;">1. Export Content</label>
						<div style="display:flex; flex-direction:column; gap:7px;">
							<label style="display:flex; align-items:center; gap:10px; padding:9px 12px; border:1px solid #dee2e6; border-radius:6px; cursor:pointer; background:#f8f9fa;">
								<input type="radio" name="canvas-export-scope" value="visuals" checked style="margin:0; cursor:pointer;">
								<div>
									<div style="font-size:13px; font-weight:600; color:#212529;">Visuals Only</div>
									<div style="font-size:11px; color:#6c757d;">Board/canvas layout fitted to card content without vertical gaps.</div>
								</div>
							</label>
							<label style="display:flex; align-items:center; gap:10px; padding:9px 12px; border:1px solid #dee2e6; border-radius:6px; cursor:pointer; background:#f8f9fa;">
								<input type="radio" name="canvas-export-scope" value="content" style="margin:0; cursor:pointer;">
								<div>
									<div style="font-size:13px; font-weight:600; color:#212529;">Content Only</div>
									<div style="font-size:11px; color:#6c757d;">Structured report with linked list index and full rich-text cards.</div>
								</div>
							</label>
							<label style="display:flex; align-items:center; gap:10px; padding:9px 12px; border:1px solid #dee2e6; border-radius:6px; cursor:pointer; background:#f8f9fa;">
								<input type="radio" name="canvas-export-scope" value="all" style="margin:0; cursor:pointer;">
								<div>
									<div style="font-size:13px; font-weight:600; color:#212529;">All (Visuals + Content)</div>
									<div style="font-size:11px; color:#6c757d;">Visual overview followed by the linked index and complete card report.</div>
								</div>
							</label>
						</div>
					</div>

					<div>
						<label style="display:block; font-size:12px; font-weight:700; color:#495057; margin-bottom:8px; text-transform:uppercase; letter-spacing:0.5px;">2. Output Format</label>
						<div style="display:flex; gap:10px;">
							<label id="canvas-format-png-label" style="flex:1; display:flex; align-items:center; justify-content:center; gap:6px; padding:9px; border:1px solid #ced4da; border-radius:6px; cursor:pointer; background:#ffffff; font-size:13px; font-weight:600;">
								<input type="radio" name="canvas-export-format" value="png" checked style="margin:0; cursor:pointer;">
								<span>🖼️ PNG</span>
							</label>
							<label style="flex:1; display:flex; align-items:center; justify-content:center; gap:6px; padding:9px; border:1px solid #ced4da; border-radius:6px; cursor:pointer; background:#ffffff; font-size:13px; font-weight:600;">
								<input type="radio" name="canvas-export-format" value="pdf" style="margin:0; cursor:pointer;">
								<span>📕 PDF</span>
							</label>
							<label style="flex:1; display:flex; align-items:center; justify-content:center; gap:6px; padding:9px; border:1px solid #ced4da; border-radius:6px; cursor:pointer; background:#ffffff; font-size:13px; font-weight:600;">
								<input type="radio" name="canvas-export-format" value="docx" style="margin:0; cursor:pointer;">
								<span>📘 DOCX</span>
							</label>
						</div>
					</div>

					<div id="canvas-export-ppi-row">
						<label style="display:block; font-size:12px; font-weight:700; color:#495057; margin-bottom:6px; text-transform:uppercase; letter-spacing:0.5px;">PNG Resolution (PPI)</label>
						<select id="canvas-export-ppi" style="width:100%; padding:8px 10px; border:1px solid #ced4da; border-radius:6px; font-size:13px; background:#ffffff; color:#212529;">
							<option value="150">150 PPI (Standard)</option>
							<option value="300" selected>300 PPI (Print Quality)</option>
							<option value="600">600 PPI (Ultra High-Res)</option>
						</select>
					</div>

					<div id="canvas-export-paper-row" style="display:none;">
						<label style="display:block; font-size:12px; font-weight:700; color:#495057; margin-bottom:6px; text-transform:uppercase; letter-spacing:0.5px;">Paper Size</label>
						<div style="display:flex; gap:10px;">
							<label style="flex:1; display:flex; align-items:center; justify-content:center; gap:6px; padding:8px; border:1px solid #ced4da; border-radius:6px; cursor:pointer; background:#ffffff; font-size:13px; font-weight:600;">
								<input type="radio" name="canvas-export-paper" value="a4" checked style="margin:0; cursor:pointer;">
								<span>A4</span>
							</label>
							<label style="flex:1; display:flex; align-items:center; justify-content:center; gap:6px; padding:8px; border:1px solid #ced4da; border-radius:6px; cursor:pointer; background:#ffffff; font-size:13px; font-weight:600;">
								<input type="radio" name="canvas-export-paper" value="letter" style="margin:0; cursor:pointer;">
								<span>Letter</span>
							</label>
						</div>
					</div>

					<label id="canvas-export-brainstorming-row" style="display:none; align-items:center; gap:8px; font-size:13px; font-weight:500; color:#343A40; cursor:pointer; user-select:none;">
						<input type="checkbox" id="canvas-export-include-brainstorming" style="margin:0; cursor:pointer;">
						<span>Include Brainstorming Space</span>
					</label>

					<label id="canvas-export-keep-2d-row" style="display:none; align-items:center; gap:8px; font-size:13px; font-weight:500; color:#343A40; cursor:pointer; user-select:none;">
						<input type="checkbox" id="canvas-export-keep-2d" checked style="margin:0; cursor:pointer;">
						<span>Keep original 2D canvas arrangement (uncheck for 1×N vertical lists)</span>
					</label>

					<div id="canvas-export-status" style="display:none; padding:9px 12px; border-radius:6px; font-size:12px; background:#e7f3ff; color:#0c5460; border:1px solid #b8daff;"></div>
				</div>

				<div style="padding:12px 18px; background:#f8f9fa; border-top:1px solid #dee2e6; display:flex; justify-content:flex-end; gap:10px;">
					<button type="button" id="btn-cancel-canvas-export" style="padding:8px 14px; border:1px solid #ced4da; background:#ffffff; color:#495057; border-radius:6px; font-size:13px; font-weight:600; cursor:pointer;">Cancel</button>
					<button type="button" id="btn-confirm-canvas-export" style="padding:8px 16px; border:none; background:#007bff; color:#ffffff; border-radius:6px; font-size:13px; font-weight:600; cursor:pointer;">📥 Export</button>
				</div>
			</div>
		`;

		document.body.appendChild(modal);

		document.getElementById('btn-close-canvas-export-x').addEventListener('click', closeCanvasExportModal);
		document.getElementById('btn-cancel-canvas-export').addEventListener('click', closeCanvasExportModal);
		modal.addEventListener('click', e => {
			if (e.target === modal) closeCanvasExportModal();
		});

		modal.querySelectorAll('input[name="canvas-export-scope"]').forEach(el => {
			el.addEventListener('change', syncExportModalControls);
		});
		modal.querySelectorAll('input[name="canvas-export-format"]').forEach(el => {
			el.addEventListener('change', syncExportModalControls);
		});
		document.getElementById('btn-confirm-canvas-export').addEventListener('click', runCanvasExport);
	}

	function syncExportModalControls() {
		const scope = document.querySelector('input[name="canvas-export-scope"]:checked')?.value || 'visuals';
		const pngLabel = document.getElementById('canvas-format-png-label');
		const pngInput = pngLabel ? pngLabel.querySelector('input') : null;
		const pdfInput = document.querySelector('input[name="canvas-export-format"][value="pdf"]');

		if (scope === 'visuals') {
			if (pngLabel) pngLabel.style.display = 'flex';
		} else {
			if (pngLabel) pngLabel.style.display = 'none';
			if (pngInput && pngInput.checked && pdfInput) {
				pdfInput.checked = true;
			}
		}

		const fmt = document.querySelector('input[name="canvas-export-format"]:checked')?.value || 'pdf';
		const ppiRow = document.getElementById('canvas-export-ppi-row');
		const paperRow = document.getElementById('canvas-export-paper-row');
		const keep2dRow = document.getElementById('canvas-export-keep-2d-row');
		if (ppiRow) ppiRow.style.display = fmt === 'png' ? 'block' : 'none';
		if (paperRow) paperRow.style.display = (fmt === 'pdf' || fmt === 'docx') ? 'block' : 'none';
		if (keep2dRow) {
			const includesVisuals = scope === 'visuals' || scope === 'all';
			keep2dRow.style.display = (includesVisuals && isBoard2dGrid()) ? 'flex' : 'none';
		}
	}

	function openCanvasExportModal() {
		createCanvasExportModalDOM();
		const modal = document.getElementById('canvas-export-modal');
		if (!modal) return;
		modal.style.display = 'flex';

		const bsRow = document.getElementById('canvas-export-brainstorming-row');
		const bsCheck = document.getElementById('canvas-export-include-brainstorming');
		if (bsRow) bsRow.style.display = hasBrainstormingList() ? 'flex' : 'none';
		if (bsCheck) bsCheck.checked = false;

		const keep2dCheck = document.getElementById('canvas-export-keep-2d');
		if (keep2dCheck) keep2dCheck.checked = true;

		const statusEl = document.getElementById('canvas-export-status');
		if (statusEl) {
			statusEl.style.display = 'none';
			statusEl.textContent = '';
		}
		const btn = document.getElementById('btn-confirm-canvas-export');
		if (btn) {
			btn.disabled = false;
			btn.textContent = '📥 Export';
		}
		syncExportModalControls();
	}
	window.openCanvasExportModal = openCanvasExportModal;

	function closeCanvasExportModal() {
		const modal = document.getElementById('canvas-export-modal');
		if (modal) modal.style.display = 'none';
	}

	function setExportStatus(msg, isError = false) {
		const statusEl = document.getElementById('canvas-export-status');
		if (!statusEl) return;
		statusEl.style.display = 'block';
		statusEl.style.background = isError ? '#f8d7da' : '#e7f3ff';
		statusEl.style.color = isError ? '#721c24' : '#0c5460';
		statusEl.style.borderColor = isError ? '#f5c6cb' : '#b8daff';
		statusEl.textContent = msg;
	}

	async function collectCanvasBlocks(includeBrainstorming, hydrateBase64Images = true) {
		if (typeof window.materializeAllCards === 'function') {
			window.materializeAllCards();
		}

		const boardDir = String((window.APP_CONFIG && window.APP_CONFIG.boardDir) || '');
		const tagLookup = buildGlobalTagLookup();
		const listEls = Array.from(document.querySelectorAll('.list'));
		const blocks = [];
		const cardById = new Map();
		const cardsNeedingFullHtml = [];

		listEls.forEach((listEl, idx) => {
			const listDir = listEl.getAttribute('data-dir') || listEl.getAttribute('data-list-dir') || '';
			const titleEl = listEl.querySelector('.list-title-editable, .vertical-list-title');
			const title = (titleEl ? (titleEl.getAttribute('data-base-title') || titleEl.textContent) : `List ${idx + 1}`).trim();
			const isBrainstorming = title.toLowerCase().includes('brainstorming');
			if (isBrainstorming && !includeBrainstorming) return;

			const descEl = listEl.querySelector('.list-description');
			const description = descEl ? descEl.textContent.trim() : '';
			const cs = window.getComputedStyle(listEl);
			const computedBg = cs.backgroundColor || '#ffffff';
			const inlineBg = listEl.style.backgroundColor || computedBg;
			const canvasEl = document.getElementById('canvas');
			const boardGrad = (canvasEl && canvasEl.classList.contains('has-board-gradient'))
				? (canvasEl.style.getPropertyValue('--board-gradient') || window.getComputedStyle(canvasEl).getPropertyValue('--board-gradient') || '').trim()
				: '';
			const bgImage = (cs.backgroundImage && cs.backgroundImage !== 'none') ? cs.backgroundImage : boardGrad;

			const gridCol = parseInt(listEl.style.getPropertyValue('--grid-col'), 10) || null;
			const gridColSpan = parseInt(listEl.style.getPropertyValue('--grid-col-span'), 10) || null;
			const gridRow = parseInt(listEl.style.getPropertyValue('--grid-row'), 10) || null;
			const gridRowSpan = parseInt(listEl.style.getPropertyValue('--grid-row-span'), 10) || null;

			const cards = [];
			listEl.querySelectorAll('.card').forEach(cardEl => {
				const cId = cardEl.getAttribute('data-id') || '';
				const cTitle = (cardEl.querySelector('.card-title-text')?.textContent || cardEl.getAttribute('data-title') || 'Untitled').trim();
				const progress = cardEl.getAttribute('data-progress') || '0';
				const startDate = cardEl.getAttribute('data-start-date') || cardEl.getAttribute('data-startDate') || '';
				const deadline = cardEl.getAttribute('data-deadline') || '';
				const filename = cardEl.getAttribute('data-file') || '';
				const cListDir = cardEl.getAttribute('data-list-dir') || listDir;
				const rawDeps = cardEl.getAttribute('data-deps') || '';
				const dependsOn = rawDeps ? rawDeps.split(',').map(s => s.trim()).filter(Boolean) : [];
				const rawLabels = cardEl.getAttribute('data-labels') || '';
				const labelIds = rawLabels ? rawLabels.split(',').map(s => s.trim()).filter(Boolean) : [];

				// Resolve tag pills from global lookup or rendered DOM pills
				const tags = [];
				const domPills = new Map();
				cardEl.querySelectorAll('.tag-pill.js-tag-pill').forEach(p => {
					const tid = p.getAttribute('data-tag-id');
					if (tid) {
						domPills.set(tid, {
							id: tid,
							name: (p.textContent || '').trim() || tid,
							color: p.style.backgroundColor || p.style.background || '#6c757d'
						});
					}
				});
				labelIds.forEach(tid => {
					const resolved = tagLookup[tid] || domPills.get(tid);
					if (resolved) tags.push(resolved);
				});

				// Detect Epic background color
				const isEpic = cardEl.classList.contains('is-epic');
				const inlineCardBg = cardEl.style.backgroundColor || '';
				const computedCardBg = window.getComputedStyle(cardEl).backgroundColor || '';
				let cardBg = '#ffffff';
				if (isEpic) {
					cardBg = inlineCardBg || (window.APP_CONFIG && window.APP_CONFIG.epicColor) || computedCardBg || '#fff9c4';
				} else if (inlineCardBg && inlineCardBg !== 'transparent') {
					cardBg = inlineCardBg;
				}

				const html = cardEl.querySelector('.card-content-snippet')?.innerHTML || '';
				const cardObj = {
					id: cId,
					title: cTitle,
					progress,
					startDate,
					deadline,
					tags,
					dependsOn,
					cardBg,
					isEpic,
					html,
					filename,
					listDir: cListDir,
					domEl: cardEl
				};
				if (cId) cardById.set(cId, cardObj);
				if (hydrateBase64Images && html.includes('card-preview-img-badge') && boardDir && cListDir && filename) {
					cardsNeedingFullHtml.push(cardObj);
				}
				cards.push(cardObj);
			});

			blocks.push({
				index: idx,
				title,
				description,
				isBrainstorming,
				bg: inlineBg,
				bgImage,
				gridCol,
				gridColSpan,
				gridRow,
				gridRowSpan,
				listEl,
				cards
			});
		});

		// Hydrate full HTML (real data:image/... base64) using /api/card/get/<board>/<list>/<filename>
		if (cardsNeedingFullHtml.length > 0) {
			await Promise.all(cardsNeedingFullHtml.map(async cardObj => {
				try {
					const resp = await fetch(`/api/card/get/${encodeURIComponent(boardDir)}/${encodeURIComponent(cardObj.listDir)}/${encodeURIComponent(cardObj.filename)}`);
					if (!resp.ok) return;
					const data = await resp.json();
					const fullHtml = data && (data.content || data.html);
					if (typeof fullHtml === 'string' && fullHtml.trim()) {
						cardObj.html = fullHtml;
					}
				} catch (_) {}
			}));
		}

		return { blocks, cardById };
	}

	function crc32Bytes(bytes) {
		let crc = 0xFFFFFFFF;
		for (let i = 0; i < bytes.length; i++) {
			crc ^= bytes[i];
			for (let j = 0; j < 8; j++) {
				crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
			}
		}
		return (crc ^ 0xFFFFFFFF) >>> 0;
	}

	async function setPngDpi(blob, ppi) {
		if (!blob || !ppi) return blob;
		const buf = new Uint8Array(await blob.arrayBuffer());
		// PNG signature is 8 bytes; IHDR chunk is 25 bytes (4 len + 4 'IHDR' + 13 data + 4 crc) -> insert pHYs at offset 33
		if (buf.length < 33 || buf[0] !== 0x89 || buf[1] !== 0x50) return blob;
		const ppm = Math.round(Number(ppi) / 0.0254);
		const phys = new Uint8Array(21);
		const dv = new DataView(phys.buffer);
		dv.setUint32(0, 9); // data length
		phys[4] = 0x70; phys[5] = 0x48; phys[6] = 0x59; phys[7] = 0x73; // 'pHYs'
		dv.setUint32(8, ppm);  // X pixels per meter
		dv.setUint32(12, ppm); // Y pixels per meter
		phys[16] = 1;          // unit = meter
		dv.setUint32(17, crc32Bytes(phys.subarray(4, 17)));

		const out = new Uint8Array(buf.length + phys.length);
		out.set(buf.subarray(0, 33), 0);
		out.set(phys, 33);
		out.set(buf.subarray(33), 33 + phys.length);
		return new Blob([out], { type: 'image/png' });
	}

	function cloneListForVisualExport(block, opts = {}) {
		const box = document.createElement('div');
		box.className = 'export-list-box';
		const perListGrad = (!opts.useContinuousBoardGrad && block.bgImage && block.bgImage !== 'none')
			? `background-image: ${block.bgImage}; background-size: 100% 100%; background-repeat: no-repeat;`
			: '';
		box.style = `
			background-color: ${block.bg};
			${perListGrad}
			border: 1px solid rgba(0,0,0,0.12);
			border-radius: 8px;
			padding: 10px;
			display: flex;
			flex-direction: column;
			gap: 8px;
			box-sizing: border-box;
			height: auto;
			min-height: 0;
			overflow: visible;
		`;

		const header = document.createElement('div');
		header.style = 'display:flex; align-items:center; justify-content:space-between; gap:6px; padding-bottom:4px; border-bottom:1px solid rgba(0,0,0,0.08);';
		const titleSpan = document.createElement('span');
		titleSpan.style = 'font-weight:700; font-size:14px; color:#212529;';
		titleSpan.textContent = block.title;
		const countSpan = document.createElement('span');
		countSpan.style = 'font-size:11px; font-weight:700; color:#495057; background:rgba(0,0,0,0.07); padding:2px 7px; border-radius:10px;';
		countSpan.textContent = String(block.cards.length);
		header.appendChild(titleSpan);
		header.appendChild(countSpan);
		box.appendChild(header);

		if (block.description) {
			const desc = document.createElement('div');
			desc.style = 'font-size:11px; color:#6c757d; line-height:1.3;';
			desc.textContent = block.description;
			box.appendChild(desc);
		}

		const cardsWrap = document.createElement('div');
		const subCols = opts.subCols || (!block.gridCol && block.cards.length > 120 ? 6 : (!block.gridCol && block.cards.length > 24 ? 3 : 1));
		if (subCols > 1) {
			cardsWrap.style = `display:grid; grid-template-columns:repeat(${subCols}, minmax(0, 1fr)); gap:6px; align-items:start; overflow:visible;`;
		} else {
			cardsWrap.style = 'display:flex; flex-direction:column; gap:6px; overflow:visible;';
		}

		const snippetMaxH = opts.compactPreview ? '100px' : 'none';
		const snippetOverflow = opts.compactPreview ? 'hidden' : 'visible';

		block.cards.forEach(c => {
			const cardBox = document.createElement('div');
			cardBox.style = `background:${c.cardBg || '#ffffff'}; border:1px solid #dee2e6; border-radius:6px; padding:8px 10px; box-shadow:0 1px 2px rgba(0,0,0,0.05); box-sizing:border-box; overflow:visible;`;

			const topRow = document.createElement('div');
			topRow.style = 'display:flex; align-items:flex-start; justify-content:space-between; gap:8px; margin-bottom:4px;';

			const cTitle = document.createElement('div');
			cTitle.style = 'font-weight:700; font-size:12.5px; color:#212529; line-height:1.25; flex:1;';
			cTitle.textContent = c.title;

			const pNum = parseInt(c.progress || '0', 10) || 0;
			const pct = document.createElement('span');
			pct.style = `font-size:10px; font-weight:700; padding:1px 5px; border-radius:4px; border:1px solid #ced4da; background:${pNum >= 100 ? '#d4edda' : '#f8f9fa'}; color:${pNum >= 100 ? '#155724' : '#495057'}; flex-shrink:0;`;
			pct.textContent = `${pNum}%`;

			topRow.appendChild(cTitle);
			topRow.appendChild(pct);
			cardBox.appendChild(topRow);

			if (c.html) {
				const bodyDiv = document.createElement('div');
				bodyDiv.className = 'ql-snow-view';
				bodyDiv.style = `font-size:11.5px; color:#495057; line-height:1.35; overflow:${snippetOverflow}; max-height:${snippetMaxH}; word-break:break-word;`;
				bodyDiv.innerHTML = c.html;
				bodyDiv.querySelectorAll('p, ul, ol').forEach(el => {
					el.style.margin = '2px 0';
				});
				cardBox.appendChild(bodyDiv);
			}

			// Render date pills and tag pills in PNG/Visuals Only
			if (c.startDate || c.deadline || (c.tags && c.tags.length > 0)) {
				const pillsRow = document.createElement('div');
				pillsRow.style = 'display:flex; flex-wrap:wrap; gap:4px; margin-top:6px; align-items:center;';

				if (c.startDate) {
					const sp = document.createElement('span');
					sp.style = 'font-size:9.5px; font-weight:700; padding:1px 6px; border-radius:4px; background:#e9ecef; color:#495057;';
					sp.textContent = `▶ ${c.startDate}`;
					pillsRow.appendChild(sp);
				}
				if (c.deadline) {
					const dp = document.createElement('span');
					dp.style = 'font-size:9.5px; font-weight:700; padding:1px 6px; border-radius:4px; background:#9e9e9e; color:#ffffff;';
					dp.textContent = `📅 ${c.deadline}`;
					pillsRow.appendChild(dp);
				}
				(c.tags || []).forEach(t => {
					const tp = document.createElement('span');
					const hex = cssColorToHex6(t.color) || '6C757D';
					const fg = contrastTextHex(hex);
					tp.style = `font-size:9.5px; font-weight:700; padding:1px 6px; border-radius:4px; background:#${hex}; color:#${fg};`;
					tp.textContent = t.name;
					pillsRow.appendChild(tp);
				});
				cardBox.appendChild(pillsRow);
			}

			cardsWrap.appendChild(cardBox);
		});

		box.appendChild(cardsWrap);
		return box;
	}

	async function captureCanvasVisual(includeBrainstorming, ppi, keep2dArrangement = true) {
		await loadExternalScript(LIB_URLS.html2canvas);
		// Skip hydrating large base64 images for Visuals Only PNG to avoid memory/texture bloat on 300+ card boards
		const { blocks } = await collectCanvasBlocks(includeBrainstorming, false);
		const ctx = getCanvasContext();
		const boardEl = document.getElementById('canvas') || document.querySelector('.canvas, .board');
		const boardIs2d = Boolean(boardEl && boardEl.classList.contains('layout-grid'));
		const use2dLayout = boardIs2d && keep2dArrangement;
		const totalCardsCount = blocks.reduce((acc, b) => acc + b.cards.length, 0);
		const isCrowdedBoard = !use2dLayout && totalCardsCount > 80;
		const force1xN = boardIs2d && !keep2dArrangement;
		const gridCols = use2dLayout
			? (parseInt(boardEl.style.getPropertyValue('--grid-cols'), 10) || 5)
			: (force1xN ? Math.max(1, blocks.length) : Math.min(Math.max(1, blocks.length), 5));

		const offscreen = document.createElement('div');
		const boardBg = window.getComputedStyle(document.body).backgroundImage;
		const boardBgColor = window.getComputedStyle(document.body).backgroundColor || '#f8f9fa';
		const exportWidth = isCrowdedBoard ? 2400 : Math.max(1200, gridCols * 300);

		offscreen.style = `
			position: fixed;
			left: -12000px;
			top: 0;
			width: ${exportWidth}px;
			padding: 18px;
			background-color: ${boardBgColor};
			${boardBg && boardBg !== 'none' ? `background-image: ${boardBg};` : ''}
			font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
			box-sizing: border-box;
		`;

		const titleBar = document.createElement('div');
		titleBar.style = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; padding-bottom:8px; border-bottom:1px solid rgba(0,0,0,0.12);';
		const headerTitle = getCanvasHeaderTitle(ctx);
		titleBar.innerHTML = `
			<div style="font-size:18px; font-weight:700; color:#212529;">${headerTitle}</div>
			<div style="font-size:12px; color:#6c757d;">Generated ${new Date().toISOString().slice(0, 10)}</div>
		`;
		offscreen.appendChild(titleBar);

		const gridContainer = document.createElement('div');
		const canvasEl = document.getElementById('canvas');
		const hasBoardGrad = Boolean(canvasEl && canvasEl.classList.contains('has-board-gradient'));
		const boardGrad = hasBoardGrad
			? (canvasEl.style.getPropertyValue('--board-gradient') || window.getComputedStyle(canvasEl).getPropertyValue('--board-gradient') || '').trim()
			: '';

		if (use2dLayout) {
			gridContainer.style = `
				position: relative;
				display: grid;
				grid-template-columns: repeat(${gridCols}, minmax(0, 1fr));
				grid-auto-rows: auto;
				gap: 6px;
				align-items: stretch;
			`;
			blocks.forEach(blk => {
				const el = cloneListForVisualExport(blk, { useContinuousBoardGrad: hasBoardGrad });
				if (blk.gridCol && blk.gridColSpan) {
					el.style.gridColumn = `${blk.gridCol} / span ${blk.gridColSpan}`;
				}
				if (blk.gridRow && blk.gridRowSpan) {
					el.style.gridRow = `${blk.gridRow} / span ${blk.gridRowSpan}`;
				}
				gridContainer.appendChild(el);
			});
		} else if (isCrowdedBoard) {
			// Crowded non-2D board: compact lists in a top row, large (>24 card) lists full-width below in multi-column grids
			gridContainer.style = 'position:relative; display:flex; flex-direction:column; gap:10px;';
			const smallBlocks = blocks.filter(b => b.cards.length <= 24);
			const largeBlocks = blocks.filter(b => b.cards.length > 24);
			if (smallBlocks.length > 0) {
				const topRow = document.createElement('div');
				topRow.style = `display:grid; grid-template-columns:repeat(${smallBlocks.length}, minmax(0, 1fr)); gap:8px; align-items:start;`;
				smallBlocks.forEach(blk => topRow.appendChild(cloneListForVisualExport(blk, { subCols: 1, compactPreview: true, useContinuousBoardGrad: hasBoardGrad })));
				gridContainer.appendChild(topRow);
			}
			largeBlocks.forEach(blk => {
				const subCols = blk.cards.length > 120 ? 7 : 4;
				gridContainer.appendChild(cloneListForVisualExport(blk, { subCols, compactPreview: true, useContinuousBoardGrad: hasBoardGrad }));
			});
		} else {
			gridContainer.style = `
				position: relative;
				display: grid;
				grid-template-columns: repeat(${gridCols}, minmax(0, 1fr));
				grid-auto-rows: auto;
				gap: 8px;
				align-items: start;
			`;
			blocks.forEach(blk => {
				gridContainer.appendChild(cloneListForVisualExport(blk, { useContinuousBoardGrad: hasBoardGrad }));
			});
		}
		offscreen.appendChild(gridContainer);

		document.body.appendChild(offscreen);
		if (hasBoardGrad && boardGrad && boardGrad !== 'none') {
			const gw = gridContainer.scrollWidth || offscreen.scrollWidth;
			const gh = gridContainer.scrollHeight || offscreen.scrollHeight;
			gridContainer.querySelectorAll('.export-list-box').forEach(el => {
				el.style.backgroundImage = boardGrad;
				el.style.backgroundSize = `${gw}px ${gh}px`;
				el.style.backgroundPosition = `-${el.offsetLeft}px -${el.offsetTop}px`;
				el.style.backgroundRepeat = 'no-repeat';
			});
		}
		try {
			const rawScale = (Number(ppi) || 300) / 96;
			const maxDim = Math.max(offscreen.scrollWidth, offscreen.scrollHeight, 1);
			// Cap longest side at 14,500px (safely under Chrome's 16,384px limit) so 150/300/600 PPI stay sharp
			const safeScale = Math.min(rawScale, 14500 / maxDim);
			let canvas = await window.html2canvas(offscreen, {
				scale: safeScale,
				useCORS: true,
				backgroundColor: boardBgColor
			});
			if (canvas.width > 14500 || canvas.height > 14500) {
				const downRatio = Math.min(14500 / canvas.width, 14500 / canvas.height);
				const scaled = document.createElement('canvas');
				scaled.width = Math.max(1, Math.round(canvas.width * downRatio));
				scaled.height = Math.max(1, Math.round(canvas.height * downRatio));
				scaled.getContext('2d').drawImage(canvas, 0, 0, scaled.width, scaled.height);
				canvas = scaled;
			}
			const rawBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
			const blob = await setPngDpi(rawBlob, ppi);
			return {
				blob,
				dataUrl: canvas.toDataURL('image/png'),
				width: canvas.width,
				height: canvas.height
			};
		} finally {
			offscreen.remove();
		}
	}

	async function preloadImagesForBlocks(blocks, maxWidthPt, maxHeightPt) {
		const imgCache = new Map();
		const srcs = new Set();
		blocks.forEach(blk => {
			blk.cards.forEach(c => {
				if (!c.html) return;
				const tmp = document.createElement('div');
				tmp.innerHTML = c.html;
				tmp.querySelectorAll('img').forEach(im => {
					const s = im.getAttribute('src');
					if (s) srcs.add(s);
				});
			});
		});

		for (const src of srcs) {
			try {
				let loadSrc = src;
				let revoke = false;
				if (!src.startsWith('data:')) {
					const resp = await fetch(src);
					if (!resp.ok) continue;
					const blob = await resp.blob();
					loadSrc = URL.createObjectURL(blob);
					revoke = true;
				}
				const loaded = await new Promise(resolve => {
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
							let wPt = nw * 0.75;
							let hPt = nh * 0.75;
							if (wPt > maxWidthPt) {
								hPt = hPt * (maxWidthPt / wPt);
								wPt = maxWidthPt;
							}
							if (hPt > maxHeightPt) {
								wPt = wPt * (maxHeightPt / hPt);
								hPt = maxHeightPt;
							}
							resolve({
								dataUrl: pngUrl,
								wPt: Math.max(24, wPt),
								hPt: Math.max(24, hPt),
								wPx: Math.round(wPt * (96 / 72)),
								hPx: Math.round(hPt * (96 / 72))
							});
						} catch (_) {
							resolve(null);
						}
					};
					im.onerror = () => resolve(null);
					im.src = loadSrc;
				});
				if (revoke) URL.revokeObjectURL(loadSrc);
				if (loaded) imgCache.set(src, loaded);
			} catch (_) {}
		}
		return imgCache;
	}

	function extractPdfInlineSpans(rootEl) {
		const spans = [];
		function walk(node, st, href) {
			if (node.nodeType === Node.TEXT_NODE) {
				const txt = stripNonWinAnsi(node.textContent);
				if (txt) spans.push({ text: txt, ...st, href });
			} else if (node.nodeType === Node.ELEMENT_NODE) {
				const tag = node.tagName.toLowerCase();
				if (tag === 'img' || (node.classList && node.classList.contains('ql-ui'))) return;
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

	function parseHtmlToPdfBlocks(htmlStr, imgCache) {
		const blocks = [];
		if (!htmlStr || !htmlStr.trim()) {
			blocks.push({ type: 'p', spans: [{ text: 'No description provided.', italic: true, color: '6C757D' }] });
			return blocks;
		}
		const tmp = document.createElement('div');
		tmp.innerHTML = htmlStr;
		function emitImages(el) {
			el.querySelectorAll('img').forEach(img => {
				const src = img.getAttribute('src');
				if (src && imgCache.has(src)) blocks.push({ type: 'img', img: imgCache.get(src) });
			});
		}
		Array.from(tmp.childNodes).forEach(node => {
			if (node.nodeType === Node.TEXT_NODE) {
				const t = stripNonWinAnsi(node.textContent).trim();
				if (t) blocks.push({ type: 'p', spans: [{ text: t }] });
			} else if (node.nodeType === Node.ELEMENT_NODE) {
				const tag = node.tagName.toLowerCase();
				if (tag === 'img') {
					const src = node.getAttribute('src');
					if (src && imgCache.has(src)) blocks.push({ type: 'img', img: imgCache.get(src) });
				} else if (tag === 'p' || tag === 'div' || tag === 'blockquote') {
					if (node.classList && node.classList.contains('ql-code-block-container')) {
						const lines = Array.from(node.querySelectorAll('.ql-code-block')).map(b => stripNonWinAnsi(b.textContent));
						blocks.push({ type: 'pre', text: lines.join('\n') || stripNonWinAnsi(node.textContent) });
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
					blocks.push({ type: 'pre', text: stripNonWinAnsi(node.textContent) });
				} else {
					const spans = extractPdfInlineSpans(node);
					if (spans.length > 0) blocks.push({ type: 'p', spans });
					emitImages(node);
				}
			}
		});
		if (blocks.length === 0) {
			blocks.push({ type: 'p', spans: [{ text: stripNonWinAnsi(tmp.textContent).trim() || 'No description provided.' }] });
		}
		return blocks;
	}

	function extractTextRunsFromNode(element, docx) {
		const runs = [];
		function buildTextRun(text, style, isLink) {
			const opts = {
				text: text,
				bold: style.bold,
				italics: style.italic,
				underline: (style.underline || isLink) ? {} : undefined,
				font: style.code ? 'Courier New' : undefined,
				color: style.color || (isLink ? '0563C1' : undefined),
				size: 20
			};
			if (style.bgColor) {
				opts.shading = {
					type: docx.ShadingType ? docx.ShadingType.CLEAR : 'clear',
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
						runs.push(new docx.ExternalHyperlink({ children: [tr], link: linkHref }));
					} else {
						runs.push(tr);
					}
				}
			} else if (node.nodeType === Node.ELEMENT_NODE) {
				const tag = node.tagName.toLowerCase();
				if (tag === 'img' || (node.classList && node.classList.contains('ql-ui'))) return;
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
						if (href.startsWith('/') && window.location) href = window.location.origin + href;
						nextHref = href;
					}
				}
				node.childNodes.forEach(ch => traverse(ch, newStyle, nextHref));
			}
		}
		traverse(element, { bold: false, italic: false, underline: false, code: false, color: '', bgColor: '' }, '');
		return runs;
	}

	async function buildDocxParagraphsFromHtml(html, docx, imgCache) {
		const tmp = document.createElement('div');
		tmp.innerHTML = html || '';
		const paragraphs = [];

		async function appendImagesFromEl(el) {
			const imgs = el.querySelectorAll('img');
			for (const img of imgs) {
				const src = img.getAttribute('src');
				const meta = src ? imgCache.get(src) : null;
				if (!meta) continue;
				try {
					const resp = await fetch(meta.dataUrl);
					const buf = await resp.arrayBuffer();
					paragraphs.push(new docx.Paragraph({
						children: [
							new docx.ImageRun({
								data: buf,
								transformation: { width: meta.wPx, height: meta.hPx }
							})
						],
						spacing: { before: 80, after: 100 }
					}));
				} catch (_) {}
			}
		}

		for (const node of Array.from(tmp.childNodes)) {
			if (node.nodeType === Node.TEXT_NODE) {
				const t = node.textContent.replace(/\u00a0/g, ' ').trim();
				if (t) paragraphs.push(new docx.Paragraph({ children: [new docx.TextRun({ text: t, size: 20 })], spacing: { after: 80 } }));
				continue;
			}
			if (node.nodeType !== Node.ELEMENT_NODE) continue;
			const tag = node.tagName.toLowerCase();
			if (tag === 'img') {
				const src = node.getAttribute('src');
				const meta = src ? imgCache.get(src) : null;
				if (meta) {
					try {
						const resp = await fetch(meta.dataUrl);
						const buf = await resp.arrayBuffer();
						paragraphs.push(new docx.Paragraph({
							children: [new docx.ImageRun({ data: buf, transformation: { width: meta.wPx, height: meta.hPx } })],
							spacing: { before: 80, after: 100 }
						}));
					} catch (_) {}
				}
			} else if (node.classList && node.classList.contains('ql-code-block-container')) {
				const lines = Array.from(node.querySelectorAll('.ql-code-block')).map(b => b.textContent);
				const codeRuns = [];
				lines.forEach((ln, idx) => {
					if (idx > 0) codeRuns.push(new docx.TextRun({ break: 1 }));
					codeRuns.push(new docx.TextRun({ text: ln, font: 'Courier New', size: 18, color: '1F2937' }));
				});
				if (codeRuns.length > 0) {
					paragraphs.push(new docx.Paragraph({
						children: codeRuns,
						shading: { type: docx.ShadingType ? docx.ShadingType.CLEAR : 'clear', fill: 'F1F3F5' },
						spacing: { before: 60, after: 100 }
					}));
				}
			} else if (/^h[1-6]$/.test(tag)) {
				const lvl = parseInt(tag[1], 10) || 3;
				const runs = extractTextRunsFromNode(node, docx);
				if (runs.length > 0) {
					paragraphs.push(new docx.Paragraph({
						children: runs,
						heading: lvl === 1 ? docx.HeadingLevel.HEADING_2 : (lvl === 2 ? docx.HeadingLevel.HEADING_3 : docx.HeadingLevel.HEADING_4),
						spacing: { before: 120, after: 60 }
					}));
				}
			} else if (tag === 'ul' || tag === 'ol') {
				let ord = 1;
				for (const li of Array.from(node.querySelectorAll('li'))) {
					const dl = li.getAttribute('data-list');
					const runs = extractTextRunsFromNode(li, docx);
					if (dl === 'checked' || dl === 'unchecked') {
						runs.unshift(new docx.TextRun({ text: dl === 'checked' ? '☑ ' : '☐ ', bold: true, size: 20 }));
						paragraphs.push(new docx.Paragraph({ children: runs, indent: { left: 360 }, spacing: { after: 60 } }));
					} else if (dl === 'ordered' || (tag === 'ol' && !dl)) {
						runs.unshift(new docx.TextRun({ text: `${ord++}. `, bold: true, size: 20 }));
						paragraphs.push(new docx.Paragraph({ children: runs, indent: { left: 360 }, spacing: { after: 60 } }));
					} else if (runs.length > 0) {
						paragraphs.push(new docx.Paragraph({ children: runs, bullet: { level: 0 }, spacing: { after: 60 } }));
					}
					await appendImagesFromEl(li);
				}
			} else if (tag === 'pre' || tag === 'code') {
				paragraphs.push(new docx.Paragraph({
					children: [new docx.TextRun({ text: node.textContent, font: 'Courier New', size: 18, color: '1F2937' })],
					shading: { type: docx.ShadingType ? docx.ShadingType.CLEAR : 'clear', fill: 'F1F3F5' },
					spacing: { before: 60, after: 100 }
				}));
			} else {
				const runs = extractTextRunsFromNode(node, docx);
				if (runs.length > 0) {
					paragraphs.push(new docx.Paragraph({ children: runs, spacing: { after: 80 } }));
				}
				await appendImagesFromEl(node);
			}
		}

		if (paragraphs.length === 0) {
			const fallback = tmp.textContent.trim();
			if (fallback) paragraphs.push(new docx.Paragraph({ children: [new docx.TextRun({ text: fallback, size: 20 })] }));
		}
		return paragraphs;
	}

	async function exportToPdf(scope, paperSize, includeBrainstorming, keep2dArrangement = true) {
		await loadExternalScript(LIB_URLS.jspdf);
		const { jsPDF } = window.jspdf;
		const ctx = getCanvasContext();
		const headerTitle = getCanvasHeaderTitle(ctx);
		const exportDate = new Date().toISOString().slice(0, 10);

		let doc = null;
		let startPageNum = 1;
		if (scope === 'visuals' || scope === 'all') {
			const snap = await captureCanvasVisual(includeBrainstorming, 180, keep2dArrangement);
			doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: paperSize });
			const pageW = doc.internal.pageSize.getWidth();
			const pageH = doc.internal.pageSize.getHeight();
			const margin = 24;
			const availW = pageW - margin * 2;
			const availH = pageH - margin * 2;
			const ratio = Math.min(availW / snap.width, availH / snap.height);
			const drawW = snap.width * ratio;
			const drawH = snap.height * ratio;
			doc.addImage(snap.dataUrl, 'PNG', (pageW - drawW) / 2, (pageH - drawH) / 2, drawW, drawH);
			startPageNum = 2;
		}

		if (scope === 'content' || scope === 'all') {
			if (!doc) {
				doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: paperSize });
			} else {
				doc.addPage(paperSize, 'portrait');
			}
			const pageW = doc.internal.pageSize.getWidth();
			const pageH = doc.internal.pageSize.getHeight();
			const margin = 38;
			const maxW = pageW - margin * 2;
			const contentTopY = 56;

			const { blocks, cardById } = await collectCanvasBlocks(includeBrainstorming, true);
			const imgCache = await preloadImagesForBlocks(blocks, maxW - 16, 280);

			function setDocFont(style, fontSizePt) {
				const family = style.code ? 'courier' : 'helvetica';
				const weight = style.bold && style.italic ? 'bolditalic' : (style.bold ? 'bold' : (style.italic ? 'italic' : 'normal'));
				doc.setFont(family, weight);
				doc.setFontSize(fontSizePt);
			}

			function layoutAndDrawSpans(spans, startX, startY, boxW, fontSizePt, lineH, defaultColorHex, dryRun) {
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
						if (!isWs && lineWidth > 0 && lineWidth + tokW > boxW) {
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
					lines.forEach((lineSegs, li) => {
						let curX = startX;
						const y = startY + li * lineH;
						lineSegs.forEach(seg => {
							setDocFont(seg, fontSizePt);
							if (seg.bgColor) {
								const [br, bg, bb] = hexToRgb(seg.bgColor);
								doc.setFillColor(br, bg, bb);
								doc.rect(curX, y - fontSizePt * 0.85, seg.w, lineH * 0.9, 'F');
							}
							const fgHex = seg.color || (seg.href || seg.targetPage ? '0563C1' : (defaultColorHex || '343A40'));
							const [fr, fg, fb] = hexToRgb(fgHex);
							doc.setTextColor(fr, fg, fb);
							doc.text(seg.text, curX, y);
							if (seg.underline || seg.href || seg.targetPage) {
								doc.setDrawColor(fr, fg, fb);
								doc.setLineWidth(0.5);
								doc.line(curX, y + 1.8, curX + seg.w, y + 1.8);
							}
							if (seg.href) {
								doc.link(curX, y - fontSizePt * 0.85, seg.w, lineH, { url: seg.href });
							}
							if (seg.targetPage) {
								doc.link(curX, y - fontSizePt * 0.85, seg.w, lineH, { pageNumber: seg.targetPage });
							}
							curX += seg.w;
						});
					});
				}
				return lines.length * lineH;
			}

			function drawCardMetaPillsPdf(card, dryRun, cardPageMap) {
				let pillsH = 0;
				const hasMeta = card.startDate || card.deadline || (card.tags && card.tags.length > 0);
				if (hasMeta) {
					if (!dryRun) {
						let px = margin + 8;
						const pillH = 13;
						const drawPill = (label, bgHex, fgHex) => {
							doc.setFont('helvetica', 'bold');
							doc.setFontSize(8);
							const tw = doc.getTextWidth(label) + 10;
							if (px + tw > pageW - margin) {
								px = margin + 8;
								curY += 16;
							}
							const [br, bg, bb] = hexToRgb(bgHex);
							const [fr, fg, fb] = hexToRgb(fgHex);
							doc.setFillColor(br, bg, bb);
							doc.roundedRect(px, curY - 9.5, tw, pillH, 2.5, 2.5, 'F');
							doc.setTextColor(fr, fg, fb);
							doc.text(label, px + 5, curY);
							px += tw + 4;
						};
						if (card.startDate) drawPill(`Start: ${card.startDate}`, 'E9ECEF', '495057');
						if (card.deadline) drawPill(`Deadline: ${card.deadline}`, '6C757D', 'FFFFFF');
						(card.tags || []).forEach(t => {
							const hex = cssColorToHex6(t.color) || '6C757D';
							drawPill(stripNonWinAnsi(t.name), hex, contrastTextHex(hex));
						});
					}
					pillsH = 16;
				}
				curY += pillsH;

				if (card.dependsOn && card.dependsOn.length > 0) {
					const depSpans = [{ text: 'Dependencies: ', bold: true, color: '495057' }];
					card.dependsOn.forEach((depId, di) => {
						if (di > 0) depSpans.push({ text: ', ', color: '6C757D' });
						const target = cardById.get(depId);
						const label = target ? `#${depId} (${stripNonWinAnsi(target.title)})` : `#${depId}`;
						const tPage = cardPageMap ? cardPageMap.get(depId) : null;
						depSpans.push({ text: label, bold: true, color: '0563C1', targetPage: tPage || undefined });
					});
					const depH = layoutAndDrawSpans(depSpans, margin + 8, curY, maxW - 10, 9, 12.5, '495057', dryRun);
					curY += depH + 2;
				}
			}

			function runPortraitPass(dryRun, listPageMap, cardPageMap) {
				let curY = contentTopY;
				let pageNum = startPageNum;
				let isFirstPortraitPage = true;
				const recordedListPages = new Map();
				const recordedCardPages = new Map();

				function beginPage(sectionLabel) {
					if (!dryRun) {
						if (!isFirstPortraitPage) {
							doc.addPage(paperSize, 'portrait');
						}
						doc.setFont('helvetica', 'normal');
						doc.setFontSize(8.5);
						doc.setTextColor(134, 142, 150);
						doc.text(stripNonWinAnsi(`${headerTitle} - ${sectionLabel}`), margin, 28);
						const pTxt = `Page ${pageNum}`;
						doc.text(pTxt, pageW - margin - doc.getTextWidth(pTxt), 28);
						doc.setDrawColor(222, 226, 230);
						doc.setLineWidth(0.6);
						doc.line(margin, 34, pageW - margin, 34);
					}
					isFirstPortraitPage = false;
					curY = contentTopY;
				}

				function nextPage(sectionLabel) {
					pageNum++;
					beginPage(sectionLabel);
				}

				function ensureSpace(needed, sectionLabel) {
					if (curY + needed > pageH - margin) {
						nextPage(sectionLabel);
					}
				}

				// 1. Index / Table of Contents
				beginPage('Index');
				if (!dryRun) {
					doc.setFont('helvetica', 'bold');
					doc.setFontSize(17);
					doc.setTextColor(33, 37, 41);
					doc.text(stripNonWinAnsi(headerTitle), margin, curY);
					curY += 18;
					doc.setFont('helvetica', 'normal');
					doc.setFontSize(9.5);
					doc.setTextColor(108, 117, 125);
					doc.text(`Generated: ${exportDate}`, margin, curY);
					curY += 18;
					doc.setFont('helvetica', 'bold');
					doc.setFontSize(12);
					doc.setTextColor(33, 37, 41);
					doc.text('Index', margin, curY);
					curY += 16;
				} else {
					curY += 52;
				}

				blocks.forEach(blk => {
					ensureSpace(18, 'Index');
					const parsed = splitLeadingEmoji(blk.title);
					const targetPage = listPageMap ? listPageMap.get(blk.index) : null;
					const label = `${stripNonWinAnsi(parsed.text)} (${blk.cards.length} cards)`;
					if (!dryRun) {
						let tx = margin + 4;
						if (parsed.emoji) {
							const ep = renderEmojiToPngDataUrl(parsed.emoji);
							if (ep) {
								doc.addImage(ep, 'PNG', tx, curY - 9, 11, 11);
								tx += 15;
							}
						}
						doc.setFont('helvetica', 'bold');
						doc.setFontSize(10.5);
						doc.setTextColor(5, 99, 193);
						doc.text(label, tx, curY);
						if (targetPage) {
							const pStr = `p. ${targetPage}`;
							doc.setFont('helvetica', 'normal');
							doc.setFontSize(9.5);
							doc.setTextColor(108, 117, 125);
							const pw = doc.getTextWidth(pStr);
							doc.text(pStr, pageW - margin - pw, curY);
							doc.link(margin, curY - 10, maxW, 14, { pageNumber: targetPage });
						}
					}
					curY += 16;
				});

				// 2. Lists & Cards Breakdown
				nextPage('Content');
				blocks.forEach(blk => {
					ensureSpace(46, blk.title);
					recordedListPages.set(blk.index, pageNum);

					const parsedTitle = splitLeadingEmoji(blk.title);
					if (!dryRun) {
						doc.setFillColor(241, 243, 245);
						doc.rect(margin, curY - 13, maxW, 22, 'F');
						let titleX = margin + 6;
						if (parsedTitle.emoji) {
							const emojiPng = renderEmojiToPngDataUrl(parsedTitle.emoji);
							if (emojiPng) {
								doc.addImage(emojiPng, 'PNG', titleX, curY - 10, 13, 13);
								titleX += 17;
							}
						}
						doc.setFont('helvetica', 'bold');
						doc.setFontSize(12);
						doc.setTextColor(33, 37, 41);
						doc.text(`${stripNonWinAnsi(parsedTitle.text)} (${blk.cards.length})`, titleX, curY + 2);
					}
					curY += 20;

					blk.cards.forEach(card => {
						ensureSpace(34, blk.title);
						if (card.id) recordedCardPages.set(card.id, pageNum);

						const cardHeaderH = layoutAndDrawSpans(
							[
								{ text: `${stripNonWinAnsi(card.title)}  `, bold: true, color: '0D6EFD' },
								{ text: `[${card.progress || 0}%]`, bold: true, color: '6C757D' }
							],
							margin,
							curY,
							maxW,
							11,
							14,
							'0D6EFD',
							dryRun
						);
						curY += cardHeaderH + 2;

						// Pills (dates, tags) & Dependencies (with page hyperlinks)
						const hasMeta = card.startDate || card.deadline || (card.tags && card.tags.length > 0);
						if (hasMeta) {
							if (!dryRun) {
								let px = margin + 8;
								const pillH = 13;
								const drawPill = (label, bgHex, fgHex) => {
									doc.setFont('helvetica', 'bold');
									doc.setFontSize(8);
									const tw = doc.getTextWidth(label) + 10;
									if (px + tw > pageW - margin) {
										px = margin + 8;
										curY += 16;
									}
									const [br, bg, bb] = hexToRgb(bgHex);
									const [fr, fg, fb] = hexToRgb(fgHex);
									doc.setFillColor(br, bg, bb);
									doc.roundedRect(px, curY - 9.5, tw, pillH, 2.5, 2.5, 'F');
									doc.setTextColor(fr, fg, fb);
									doc.text(label, px + 5, curY);
									px += tw + 4;
								};
								if (card.startDate) drawPill(`Start: ${card.startDate}`, 'E9ECEF', '495057');
								if (card.deadline) drawPill(`Deadline: ${card.deadline}`, '6C757D', 'FFFFFF');
								(card.tags || []).forEach(t => {
									const hex = cssColorToHex6(t.color) || '6C757D';
									drawPill(stripNonWinAnsi(t.name), hex, contrastTextHex(hex));
								});
							}
							curY += 16;
						}

						if (card.dependsOn && card.dependsOn.length > 0) {
							const depSpans = [{ text: 'Dependencies: ', bold: true, color: '495057' }];
							card.dependsOn.forEach((depId, di) => {
								if (di > 0) depSpans.push({ text: ', ', color: '6C757D' });
								const target = cardById.get(depId);
								const label = target ? `#${depId} (${stripNonWinAnsi(target.title)})` : `#${depId}`;
								const tPage = cardPageMap ? cardPageMap.get(depId) : null;
								depSpans.push({ text: label, bold: true, color: '0563C1', targetPage: tPage || undefined });
							});
							const depH = layoutAndDrawSpans(depSpans, margin + 8, curY, maxW - 10, 9, 12.5, '495057', true);
							ensureSpace(depH + 2, blk.title);
							layoutAndDrawSpans(depSpans, margin + 8, curY, maxW - 10, 9, 12.5, '495057', dryRun);
							curY += depH + 2;
						}

						const richBlocks = parseHtmlToPdfBlocks(card.html, imgCache);
						richBlocks.forEach(rb => {
							if (rb.type === 'img') {
								ensureSpace(rb.img.hPt + 8, blk.title);
								if (!dryRun) {
									doc.addImage(rb.img.dataUrl, 'PNG', margin + 8, curY - 6, rb.img.wPt, rb.img.hPt);
								}
								curY += rb.img.hPt + 6;
							} else if (rb.type === 'pre') {
								const codeLines = String(rb.text || '').split('\n');
								doc.setFont('courier', 'normal');
								doc.setFontSize(8.5);
								const wrappedCode = [];
								codeLines.forEach(cl => {
									const parts = doc.splitTextToSize(cl || ' ', maxW - 24);
									parts.forEach(p => wrappedCode.push(p));
								});
								const boxH = Math.max(18, wrappedCode.length * 11 + 10);
								ensureSpace(boxH + 6, blk.title);
								if (!dryRun) {
									doc.setFillColor(241, 243, 245);
									doc.setDrawColor(206, 212, 218);
									doc.roundedRect(margin + 8, curY - 9, maxW - 12, boxH, 3, 3, 'FD');
									doc.setFont('courier', 'normal');
									doc.setFontSize(8.5);
									doc.setTextColor(33, 37, 41);
									wrappedCode.forEach((wl, wi) => {
										doc.text(wl, margin + 14, curY + 2 + wi * 11);
									});
								}
								curY += boxH + 4;
							} else if (rb.type === 'h') {
								const fs = rb.level === 1 ? 12 : (rb.level === 2 ? 11 : 10.5);
								const lh = fs + 3.5;
								const hSpans = rb.spans.map(s => ({ ...s, bold: true }));
								const hNeeded = layoutAndDrawSpans(hSpans, margin + 8, curY, maxW - 10, fs, lh, '212529', true);
								ensureSpace(hNeeded + 4, blk.title);
								layoutAndDrawSpans(hSpans, margin + 8, curY, maxW - 10, fs, lh, '212529', dryRun);
								curY += hNeeded + 3;
							} else if (rb.type === 'li') {
								const liSpans = [{ text: rb.prefix, bold: true }, ...rb.spans];
								const liH = layoutAndDrawSpans(liSpans, margin + 14, curY, maxW - 16, 9.5, 13, '343A40', true);
								ensureSpace(liH + 2, blk.title);
								layoutAndDrawSpans(liSpans, margin + 14, curY, maxW - 16, 9.5, 13, '343A40', dryRun);
								curY += liH + 2;
							} else {
								const pH = layoutAndDrawSpans(rb.spans, margin + 8, curY, maxW - 10, 9.5, 13, '343A40', true);
								ensureSpace(pH + 2, blk.title);
								layoutAndDrawSpans(rb.spans, margin + 8, curY, maxW - 10, 9.5, 13, '343A40', dryRun);
								curY += pH + 3;
							}
						});
						curY += 8;
					});
					curY += 10;
				});
				return { recordedListPages, recordedCardPages };
			}

			const pass1 = runPortraitPass(true, null, null);
			runPortraitPass(false, pass1.recordedListPages, pass1.recordedCardPages);
		}

		const fileName = `${getExportFilenameBase(ctx)}_${exportDate}.pdf`;
		doc.save(fileName);
	}

	async function exportToDocx(scope, paperSize, includeBrainstorming, keep2dArrangement = true) {
		await loadExternalScript(LIB_URLS.docx);
		const docx = window.docx;
		const ctx = getCanvasContext();
		const headerTitle = getCanvasHeaderTitle(ctx);
		const exportDate = new Date().toISOString().slice(0, 10);

		const isLetter = paperSize === 'letter';
		const portraitW = isLetter ? 12240 : 11906;
		const portraitH = isLetter ? 15840 : 16838;

		const sections = [];

		if (scope === 'visuals' || scope === 'all') {
			const snap = await captureCanvasVisual(includeBrainstorming, 180, keep2dArrangement);
			const buf = await snap.blob.arrayBuffer();

			const availWpx = isLetter ? 960 : 940;
			const availHpx = isLetter ? 680 : 650;
			const ratio = Math.min(availWpx / snap.width, availHpx / snap.height);

			sections.push({
				properties: {
					page: {
						size: {
							width: portraitH,
							height: portraitW,
							orientation: docx.PageOrientation.LANDSCAPE
						},
						margin: { top: 480, right: 480, bottom: 480, left: 480 }
					}
				},
				children: [
					new docx.Paragraph({
						children: [
							new docx.ImageRun({
								data: buf,
								transformation: {
									width: Math.round(snap.width * ratio),
									height: Math.round(snap.height * ratio)
								}
							})
						],
						alignment: docx.AlignmentType.CENTER
					})
				]
			});
		}

		if (scope === 'content' || scope === 'all') {
			const { blocks, cardById } = await collectCanvasBlocks(includeBrainstorming, true);
			const imgCache = await preloadImagesForBlocks(blocks, 460, 320);

			const children = [
				new docx.Paragraph({
					children: [new docx.TextRun({ text: headerTitle, bold: true, size: 34, color: '1F2937' })],
					spacing: { after: 60 }
				}),
				new docx.Paragraph({
					children: [new docx.TextRun({ text: `Generated: ${exportDate}`, size: 18, color: '6C757D' })],
					spacing: { after: 180 }
				}),
				new docx.Paragraph({
					children: [new docx.TextRun({ text: 'Index', bold: true, size: 26, color: '111827' })],
					spacing: { after: 100 }
				})
			];

			blocks.forEach(blk => {
				const linkRun = new docx.TextRun({
					text: `▸ ${blk.title} (${blk.cards.length} cards)`,
					bold: true,
					color: '0563C1',
					size: 21,
					underline: {}
				});
				children.push(new docx.Paragraph({
					children: [
						docx.InternalHyperlink
							? new docx.InternalHyperlink({ anchor: `list_${blk.index}`, children: [linkRun] })
							: linkRun
					],
					spacing: { after: 60 }
				}));
			});

			children.push(new docx.Paragraph({ pageBreakBefore: true }));

			for (const blk of blocks) {
				const headingRun = new docx.TextRun({ text: `${blk.title} (${blk.cards.length})`, bold: true, size: 26, color: '111827' });
				children.push(new docx.Paragraph({
					children: [
						docx.Bookmark
							? new docx.Bookmark({ id: `list_${blk.index}`, children: [headingRun] })
							: headingRun
					],
					shading: { type: docx.ShadingType ? docx.ShadingType.CLEAR : 'clear', fill: 'F1F3F5' },
					spacing: { before: 200, after: 120 }
				}));

				for (const card of blk.cards) {
					const titleRun = new docx.TextRun({ text: card.title, bold: true, size: 24, color: '0D6EFD' });
					const pctRun = new docx.TextRun({ text: `  [${card.progress || 0}%]`, bold: true, size: 20, color: '6C757D' });
					children.push(new docx.Paragraph({
						children: [
							(card.id && docx.Bookmark)
								? new docx.Bookmark({ id: `card_${card.id}`, children: [titleRun] })
								: titleRun,
							pctRun
						],
						spacing: { before: 120, after: 40 }
					}));

					// Pills row (dates & tags)
					if (card.startDate || card.deadline || (card.tags && card.tags.length > 0)) {
						const pillRuns = [];
						if (card.startDate) {
							pillRuns.push(new docx.TextRun({
								text: ` Start: ${card.startDate} `,
								bold: true,
								size: 17,
								color: '495057',
								shading: { type: docx.ShadingType ? docx.ShadingType.CLEAR : 'clear', fill: 'E9ECEF' }
							}));
							pillRuns.push(new docx.TextRun({ text: '  ' }));
						}
						if (card.deadline) {
							pillRuns.push(new docx.TextRun({
								text: ` Deadline: ${card.deadline} `,
								bold: true,
								size: 17,
								color: 'FFFFFF',
								shading: { type: docx.ShadingType ? docx.ShadingType.CLEAR : 'clear', fill: '6C757D' }
							}));
							pillRuns.push(new docx.TextRun({ text: '  ' }));
						}
						(card.tags || []).forEach(t => {
							const hex = cssColorToHex6(t.color) || '6C757D';
							pillRuns.push(new docx.TextRun({
								text: ` ${t.name} `,
								bold: true,
								size: 17,
								color: contrastTextHex(hex),
								shading: { type: docx.ShadingType ? docx.ShadingType.CLEAR : 'clear', fill: hex }
							}));
							pillRuns.push(new docx.TextRun({ text: '  ' }));
						});
						children.push(new docx.Paragraph({ children: pillRuns, spacing: { after: 50 } }));
					}

					// Dependencies with internal hyperlinks
					if (card.dependsOn && card.dependsOn.length > 0) {
						const depRuns = [new docx.TextRun({ text: 'Dependencies: ', bold: true, size: 19, color: '495057' })];
						card.dependsOn.forEach((depId, di) => {
							if (di > 0) depRuns.push(new docx.TextRun({ text: ', ', size: 19, color: '6C757D' }));
							const target = cardById.get(depId);
							const label = target ? `#${depId} (${target.title})` : `#${depId}`;
							const linkRun = new docx.TextRun({ text: label, bold: true, color: '0563C1', underline: {}, size: 19 });
							if (target && docx.InternalHyperlink) {
								depRuns.push(new docx.InternalHyperlink({ anchor: `card_${depId}`, children: [linkRun] }));
							} else {
								depRuns.push(linkRun);
							}
						});
						children.push(new docx.Paragraph({ children: depRuns, spacing: { after: 60 } }));
					}

					const bodyParas = await buildDocxParagraphsFromHtml(card.html, docx, imgCache);
					children.push(...bodyParas);
				}
			}

			sections.push({
				properties: {
					page: {
						size: {
							width: portraitW,
							height: portraitH,
							orientation: docx.PageOrientation.PORTRAIT
						},
						margin: { top: 900, right: 900, bottom: 900, left: 900 }
					}
				},
				children
			});
		}

		const doc = new docx.Document({ sections });
		const blob = await docx.Packer.toBlob(doc);
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `${getExportFilenameBase(ctx)}_${exportDate}.docx`;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 2000);
	}

	async function runCanvasExport() {
		const scope = document.querySelector('input[name="canvas-export-scope"]:checked')?.value || 'visuals';
		const fmt = document.querySelector('input[name="canvas-export-format"]:checked')?.value || 'png';
		const ppi = parseInt(document.getElementById('canvas-export-ppi')?.value || '300', 10);
		const paper = document.querySelector('input[name="canvas-export-paper"]:checked')?.value || 'a4';
		const includeBrainstorming = Boolean(document.getElementById('canvas-export-include-brainstorming')?.checked);
		const keep2dEl = document.getElementById('canvas-export-keep-2d');
		const keep2dArrangement = keep2dEl ? Boolean(keep2dEl.checked) : true;

		const btn = document.getElementById('btn-confirm-canvas-export');
		if (btn) {
			btn.disabled = true;
			btn.textContent = '⏳ Exporting...';
		}
		setExportStatus('Generating export, please wait...');

		try {
			const ctx = getCanvasContext();

			if (fmt === 'png') {
				const snap = await captureCanvasVisual(includeBrainstorming, ppi, keep2dArrangement);
				if (!snap.blob) {
					throw new Error('Generated PNG image was empty (canvas size limit exceeded).');
				}
				const url = URL.createObjectURL(snap.blob);
				const a = document.createElement('a');
				a.href = url;
				a.download = `${getExportFilenameBase(ctx)}_${ppi}ppi_${new Date().toISOString().slice(0, 10)}.png`;
				document.body.appendChild(a);
				a.click();
				a.remove();
				setTimeout(() => URL.revokeObjectURL(url), 2000);
			} else if (fmt === 'pdf') {
				await exportToPdf(scope, paper, includeBrainstorming, keep2dArrangement);
			} else if (fmt === 'docx') {
				await exportToDocx(scope, paper, includeBrainstorming, keep2dArrangement);
			}

			setExportStatus('Export complete!');
			setTimeout(closeCanvasExportModal, 600);
		} catch (err) {
			console.error(err);
			setExportStatus(`Export failed: ${err && err.message ? err.message : err}`, true);
		} finally {
			if (btn) {
				btn.disabled = false;
				btn.textContent = '📥 Export';
			}
		}
	}
})();
