// -------------------------------------------------
// ---- Full-Screen Board Color Palette Studio -----
// -------------------------------------------------

(function() {
	let currentBoardDir = null;
	let currentTemplate = '';
	let stops = [
		{ color: '#fe5d26ff', pos: 0 },
		{ color: '#f2c078ff', pos: 25 },
		{ color: '#faedcaff', pos: 50 },
		{ color: '#c1dbb3ff', pos: 75 },
		{ color: '#7ebc89ff', pos: 100 }
	];
	let selectedIdx = 0;
	let mode = 'linear'; // 'solid' | 'linear' | 'radial' | 'mesh'
	let angle = 90;
	let meshBlur = 60;
	let showMeshNodes = true;
	let hsv = { h: 15, s: 0.85, v: 1, a: 1 };

	const DEFAULT_MESH_POINTS = [
		[16, 22], [84, 20], [50, 52], [18, 82], [82, 80], [50, 18], [32, 48], [68, 52]
	];

	function ensureMeshCoords() {
		stops.forEach((s, i) => {
			if (s.x === undefined || s.y === undefined) {
				const pt = DEFAULT_MESH_POINTS[i % DEFAULT_MESH_POINTS.length];
				s.x = pt[0];
				s.y = pt[1];
			}
		});
	}

	// ---- Color Conversion Helpers ----
	function clamp(val, min, max) {
		return Math.max(min, Math.min(max, val));
	}

	function hexToRgba(hex) {
		if (!hex) return { r: 255, g: 255, b: 255, a: 1 };
		let c = hex.trim().replace(/^#/, '');
		if (c.length === 3 || c.length === 4) {
			c = c.split('').map(ch => ch + ch).join('');
		}
		if (c.length === 6) c += 'ff';
		if (c.length !== 8 || !/^[0-9a-fA-F]{8}$/.test(c)) {
			return { r: 255, g: 255, b: 255, a: 1 };
		}
		return {
			r: parseInt(c.slice(0, 2), 16),
			g: parseInt(c.slice(2, 4), 16),
			b: parseInt(c.slice(4, 6), 16),
			a: Math.round((parseInt(c.slice(6, 8), 16) / 255) * 100) / 100
		};
	}

	function rgbaToHex8(r, g, b, a = 1) {
		const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
		const alphaByte = clamp(Math.round(clamp(a, 0, 1) * 255), 0, 255);
		return `#${toHex(r)}${toHex(g)}${toHex(b)}${toHex(alphaByte)}`;
	}

	function rgbaToHex6(r, g, b) {
		const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
		return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
	}

	function rgbaToHsv(r, g, b, a = 1) {
		const rn = r / 255, gn = g / 255, bn = b / 255;
		const max = Math.max(rn, gn, bn);
		const min = Math.min(rn, gn, bn);
		const d = max - min;
		let h = 0;
		if (d !== 0) {
			if (max === rn) h = ((gn - bn) / d) % 6;
			else if (max === gn) h = (bn - rn) / d + 2;
			else h = (rn - gn) / d + 4;
			h = Math.round(h * 60);
			if (h < 0) h += 360;
		}
		const s = max === 0 ? 0 : d / max;
		return { h, s, v: max, a };
	}

	function hsvToRgba(h, s, v, a = 1) {
		const c = v * s;
		const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
		const m = v - c;
		let r = 0, g = 0, b = 0;
		if (h < 60) { r = c; g = x; b = 0; }
		else if (h < 120) { r = x; g = c; b = 0; }
		else if (h < 180) { r = 0; g = c; b = x; }
		else if (h < 240) { r = 0; g = x; b = c; }
		else if (h < 300) { r = x; g = 0; b = c; }
		else { r = c; g = 0; b = x; }
		return {
			r: Math.round((r + m) * 255),
			g: Math.round((g + m) * 255),
			b: Math.round((b + m) * 255),
			a
		};
	}

	function syncHsvFromSelected() {
		const stop = stops[selectedIdx] || stops[0];
		if (!stop) return;
		const rgba = hexToRgba(stop.color);
		hsv = rgbaToHsv(rgba.r, rgba.g, rgba.b, rgba.a);
	}

	function buildGradientCss() {
		if (mode === 'solid') return '';
		if (mode === 'mesh') {
			ensureMeshCoords();
			const baseColor = stops[0]?.color || '#ffffff';
			const layers = stops.map(s => `radial-gradient(at ${s.x}% ${s.y}%, ${s.color} 0%, transparent ${meshBlur}%)`);
			layers.push(`linear-gradient(0deg, ${baseColor}, ${baseColor})`);
			return layers.join(', ');
		}
		const sorted = [...stops].sort((a, b) => a.pos - b.pos);
		const stopsStr = sorted.map(s => `${s.color} ${s.pos}%`).join(', ');
		if (mode === 'radial') return `radial-gradient(circle, ${stopsStr})`;
		return `linear-gradient(${angle}deg, ${stopsStr})`;
	}

	// ---- Render Studio UI ----
	function renderAll() {
		renderBanner();
		renderStopBar();
		renderStyleAndAngle();
		renderPicker();
		renderStopsList();
		renderCssOutput();
		renderTemplateButtons();
	}

	function renderBanner() {
		const banner = document.getElementById('ps-live-banner');
		if (!banner) return;
		banner.classList.toggle('mesh-active', mode === 'mesh');
		if (mode === 'solid') {
			banner.style.background = 'none';
			banner.innerHTML = stops.map(s => `<div style="flex:1; height:100%; background:${s.color};"></div>`).join('');
			return;
		}
		banner.innerHTML = '';
		banner.style.background = buildGradientCss();

		if (mode === 'mesh' && showMeshNodes) {
			ensureMeshCoords();
			stops.forEach((s, idx) => {
				const node = document.createElement('div');
				node.className = `ps-mesh-node ${idx === selectedIdx ? 'active' : ''}`;
				node.style.left = `${s.x}%`;
				node.style.top = `${s.y}%`;
				node.style.backgroundColor = s.color;
				node.title = `${s.color} (${s.x}%, ${s.y}%)`;

				node.addEventListener('pointerdown', (e) => {
					e.stopPropagation();
					e.preventDefault();
					selectedIdx = idx;
					syncHsvFromSelected();
					renderAll();

					const rect = banner.getBoundingClientRect();
					function onMove(ev) {
						stops[idx].x = clamp(Math.round(((ev.clientX - rect.left) / rect.width) * 100), 0, 100);
						stops[idx].y = clamp(Math.round(((ev.clientY - rect.top) / rect.height) * 100), 0, 100);
						node.style.left = `${stops[idx].x}%`;
						node.style.top = `${stops[idx].y}%`;
						banner.style.background = buildGradientCss();
						renderStopsList();
						renderCssOutput();
					}
					function onUp() {
						window.removeEventListener('pointermove', onMove);
						window.removeEventListener('pointerup', onUp);
					}
					window.addEventListener('pointermove', onMove);
					window.addEventListener('pointerup', onUp);
				});

				banner.appendChild(node);
			});
		}
	}

	function renderStopBar() {
		const track = document.getElementById('ps-stop-track');
		const thumbsLayer = document.getElementById('ps-stop-thumbs');
		if (!track || !thumbsLayer) return;

		const sorted = [...stops].sort((a, b) => a.pos - b.pos);
		const linearStr = sorted.map(s => `${s.color} ${s.pos}%`).join(', ');
		track.style.background = stops.length > 1
			? `linear-gradient(90deg, ${linearStr})`
			: (stops[0]?.color || '#ffffff');

		thumbsLayer.innerHTML = '';
		stops.forEach((s, idx) => {
			const thumb = document.createElement('div');
			thumb.className = `ps-stop-thumb ${idx === selectedIdx ? 'active' : ''}`;
			thumb.style.left = `${s.pos}%`;
			thumb.style.backgroundColor = s.color;
			thumb.title = `${s.color} (${s.pos}%)`;
			thumb.dataset.idx = idx;

			const label = document.createElement('span');
			label.className = 'ps-stop-thumb-pct';
			label.textContent = `${s.pos}%`;
			thumb.appendChild(label);

			thumb.addEventListener('pointerdown', (e) => {
				e.stopPropagation();
				selectedIdx = idx;
				syncHsvFromSelected();
				renderAll();

				const rect = track.getBoundingClientRect();
				function onMove(ev) {
					const pct = clamp(Math.round(((ev.clientX - rect.left) / rect.width) * 100), 0, 100);
					stops[idx].pos = pct;
					renderAll();
				}
				function onUp() {
					window.removeEventListener('pointermove', onMove);
					window.removeEventListener('pointerup', onUp);
				}
				window.addEventListener('pointermove', onMove);
				window.addEventListener('pointerup', onUp);
			});

			thumbsLayer.appendChild(thumb);
		});
	}

	function renderStyleAndAngle() {
		document.querySelectorAll('.ps-mode-btn').forEach(btn => {
			btn.classList.toggle('active', btn.dataset.mode === mode);
		});
		const angleGroup = document.getElementById('ps-angle-controls');
		const angleInput = document.getElementById('ps-angle-input');
		const dialIndicator = document.getElementById('ps-angle-dial-dot');
		const meshControls = document.getElementById('ps-mesh-controls');
		const stopTrackWrap = document.querySelector('.ps-stop-track-wrap');
		const meshBlurInput = document.getElementById('ps-mesh-blur');
		const meshBlurVal = document.getElementById('ps-mesh-blur-val');

		if (angleGroup) {
			angleGroup.style.display = mode === 'mesh' ? 'none' : 'inline-flex';
			angleGroup.classList.toggle('disabled', mode !== 'linear');
		}
		if (meshControls) {
			meshControls.style.display = mode === 'mesh' ? 'flex' : 'none';
		}
		if (stopTrackWrap) {
			stopTrackWrap.style.display = mode === 'mesh' ? 'none' : 'block';
		}
		if (meshBlurInput) meshBlurInput.value = meshBlur;
		if (meshBlurVal) meshBlurVal.textContent = `${meshBlur}%`;
		if (angleInput) {
			angleInput.value = angle;
			angleInput.disabled = mode !== 'linear';
		}
		if (dialIndicator) {
			dialIndicator.style.transform = `rotate(${angle}deg)`;
		}
	}

	function renderPicker() {
		const svBox = document.getElementById('ps-sv-box');
		const svCursor = document.getElementById('ps-sv-cursor');
		const hueRange = document.getElementById('ps-hue-slider');
		const alphaRange = document.getElementById('ps-alpha-slider');
		const hexInput = document.getElementById('ps-hex-input');
		const rInput = document.getElementById('ps-r-input');
		const gInput = document.getElementById('ps-g-input');
		const bInput = document.getElementById('ps-b-input');
		const aInput = document.getElementById('ps-a-input');

		const pureHue = hsvToRgba(hsv.h, 1, 1, 1);
		if (svBox) {
			svBox.style.backgroundColor = `rgb(${pureHue.r}, ${pureHue.g}, ${pureHue.b})`;
		}
		if (svCursor) {
			svCursor.style.left = `${hsv.s * 100}%`;
			svCursor.style.top = `${(1 - hsv.v) * 100}%`;
		}
		if (hueRange) hueRange.value = hsv.h;
		if (alphaRange) {
			alphaRange.value = Math.round(hsv.a * 100);
			const rgb = hsvToRgba(hsv.h, hsv.s, hsv.v, 1);
			alphaRange.style.background = `linear-gradient(90deg, rgba(${rgb.r},${rgb.g},${rgb.b},0), rgba(${rgb.r},${rgb.g},${rgb.b},1))`;
		}

		const rgba = hsvToRgba(hsv.h, hsv.s, hsv.v, hsv.a);
		if (hexInput && document.activeElement !== hexInput) {
			hexInput.value = (hsv.a < 1 ? rgbaToHex8(rgba.r, rgba.g, rgba.b, hsv.a) : rgbaToHex6(rgba.r, rgba.g, rgba.b)).toUpperCase();
		}
		if (rInput && document.activeElement !== rInput) rInput.value = rgba.r;
		if (gInput && document.activeElement !== gInput) gInput.value = rgba.g;
		if (bInput && document.activeElement !== bInput) bInput.value = rgba.b;
		if (aInput && document.activeElement !== aInput) aInput.value = Math.round(hsv.a * 100);
	}

	function renderStopsList() {
		const container = document.getElementById('ps-stops-list');
		if (!container) return;
		container.innerHTML = '';

		stops.forEach((s, idx) => {
			const row = document.createElement('div');
			row.className = `ps-stop-row ${idx === selectedIdx ? 'active' : ''}`;
			row.onclick = () => {
				selectedIdx = idx;
				syncHsvFromSelected();
				renderAll();
			};

			const swatch = document.createElement('span');
			swatch.className = 'ps-stop-swatch';
			swatch.style.backgroundColor = s.color;

			const hexIn = document.createElement('input');
			hexIn.type = 'text';
			hexIn.className = 'ps-stop-hex';
			hexIn.value = s.color.toUpperCase();
			hexIn.onclick = (e) => e.stopPropagation();
			hexIn.onchange = () => {
				const rgba = hexToRgba(hexIn.value);
				stops[idx].color = rgbaToHex8(rgba.r, rgba.g, rgba.b, rgba.a);
				if (idx === selectedIdx) syncHsvFromSelected();
				renderAll();
			};

			const posIn = document.createElement('input');
			posIn.type = 'number';
			posIn.min = '0';
			posIn.max = '100';
			posIn.className = 'ps-stop-pos';
			posIn.value = s.pos;
			posIn.onclick = (e) => e.stopPropagation();
			posIn.oninput = () => {
				stops[idx].pos = clamp(parseInt(posIn.value, 10) || 0, 0, 100);
				renderBanner();
				renderStopBar();
				renderCssOutput();
			};

			const delBtn = document.createElement('button');
			delBtn.type = 'button';
			delBtn.className = 'ps-stop-del';
			delBtn.innerHTML = '&times;';
			delBtn.title = 'Remove color stop';
			delBtn.disabled = stops.length <= 1;
			delBtn.onclick = (e) => {
				e.stopPropagation();
				const minStops = mode === 'solid' ? 1 : 2;
				if (stops.length <= minStops) {
					showInlineToast(`At least ${minStops} color(s) required in ${mode} mode.`, 'warning');
					return;
				}
				stops.splice(idx, 1);
				selectedIdx = clamp(selectedIdx, 0, stops.length - 1);
				syncHsvFromSelected();
				renderAll();
			};

			row.appendChild(swatch);
			row.appendChild(hexIn);
			row.appendChild(posIn);
			row.appendChild(delBtn);
			container.appendChild(row);
		});
	}

	function renderCssOutput() {
		const codeEl = document.getElementById('ps-css-code');
		if (!codeEl) return;
		const colors = stops.map(s => s.color);
		if (mode === 'solid') {
			codeEl.textContent = `/* Solid List Colors */\ncolors: ${colors.join(', ')};`;
		} else {
			const grad = buildGradientCss();
			codeEl.textContent = `background: ${colors[0] || '#ffffff'};\nbackground: ${grad};`;
		}
	}

	function renderTemplateButtons() {
		const saveBtn = document.getElementById('ps-save-tpl-btn');
		const delBtn = document.getElementById('ps-del-tpl-btn');
		if (saveBtn) saveBtn.disabled = !currentTemplate;
		if (delBtn) delBtn.disabled = !currentTemplate;
	}

	function updateSelectedColorFromHsv() {
		const rgba = hsvToRgba(hsv.h, hsv.s, hsv.v, hsv.a);
		stops[selectedIdx].color = rgbaToHex8(rgba.r, rgba.g, rgba.b, rgba.a);
		renderAll();
	}

	// ---- Parse Existing Board Gradient ----
	function loadFromBoardMeta(boardPalette) {
		if (!boardPalette || !Array.isArray(boardPalette.colors) || boardPalette.colors.length === 0) return false;
		const grad = String(boardPalette.gradient || '').trim();
		if (!grad) {
			mode = 'solid';
			stops = boardPalette.colors.map((c, i) => ({
				color: c,
				pos: boardPalette.colors.length > 1 ? Math.round((i * 100) / (boardPalette.colors.length - 1)) : 0
			}));
		} else if (grad.includes('radial-gradient(at ')) {
			mode = 'mesh';
			const meshMatches = [...grad.matchAll(/radial-gradient\(\s*at\s+(\d+)%\s+(\d+)%\s*,\s*(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\))\s+0%\s*,\s*transparent\s+(\d+)%/gi)];
			if (meshMatches.length >= 2) {
				meshBlur = clamp(Number(meshMatches[0][4]) || 60, 25, 95);
				stops = meshMatches.map((m, i) => ({
					color: m[3],
					pos: Math.round((i * 100) / (meshMatches.length - 1)),
					x: clamp(Number(m[1]), 0, 100),
					y: clamp(Number(m[2]), 0, 100)
				}));
			} else {
				stops = parseGradientStops(grad, boardPalette.colors);
				ensureMeshCoords();
			}
		} else if (grad.startsWith('radial-gradient')) {
			mode = 'radial';
			stops = parseGradientStops(grad, boardPalette.colors);
		} else {
			mode = 'linear';
			const degMatch = grad.match(/linear-gradient\(\s*(-?\d+(?:\.\d+)?)deg/i);
			angle = degMatch ? ((Math.round(parseFloat(degMatch[1])) % 360) + 360) % 360 : 90;
			stops = parseGradientStops(grad, boardPalette.colors);
		}
		selectedIdx = 0;
		syncHsvFromSelected();
		return true;
	}

	function parseGradientStops(gradStr, fallbackColors) {
		const colorMatches = [...gradStr.matchAll(/(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\))(?:\s+(\d+)%)?/g)];
		if (colorMatches.length >= 2) {
			return colorMatches.map((m, i) => {
				let col = m[1];
				if (col.startsWith('rgb')) {
					const nums = col.match(/[\d.]+/g) || [255, 255, 255, 1];
					col = rgbaToHex8(Number(nums[0]), Number(nums[1]), Number(nums[2]), nums[3] !== undefined ? Number(nums[3]) : 1);
				}
				const pos = m[2] !== undefined ? Number(m[2]) : Math.round((i * 100) / (colorMatches.length - 1));
				return { color: col, pos: clamp(pos, 0, 100) };
			});
		}
		return (fallbackColors || ['#fe5d26ff', '#7ebc89ff']).map((c, i, arr) => ({
			color: c,
			pos: arr.length > 1 ? Math.round((i * 100) / (arr.length - 1)) : 0
		}));
	}

	// ---- Public API & Event Binding ----
	function bindStudioControls() {
		if (document.body.dataset.psBound === 'true') return;
		document.body.dataset.psBound = 'true';

		const svBox = document.getElementById('ps-sv-box');
		if (svBox) {
			svBox.addEventListener('pointerdown', (e) => {
				e.preventDefault();
				const rect = svBox.getBoundingClientRect();
				function updateSV(ev) {
					hsv.s = clamp((ev.clientX - rect.left) / rect.width, 0, 1);
					hsv.v = clamp(1 - (ev.clientY - rect.top) / rect.height, 0, 1);
					updateSelectedColorFromHsv();
				}
				updateSV(e);
				function onUp() {
					window.removeEventListener('pointermove', updateSV);
					window.removeEventListener('pointerup', onUp);
				}
				window.addEventListener('pointermove', updateSV);
				window.addEventListener('pointerup', onUp);
			});
		}

		const hueSlider = document.getElementById('ps-hue-slider');
		if (hueSlider) {
			hueSlider.addEventListener('input', () => {
				hsv.h = Number(hueSlider.value) || 0;
				updateSelectedColorFromHsv();
			});
		}

		const alphaSlider = document.getElementById('ps-alpha-slider');
		if (alphaSlider) {
			alphaSlider.addEventListener('input', () => {
				hsv.a = clamp((Number(alphaSlider.value) || 0) / 100, 0, 1);
				updateSelectedColorFromHsv();
			});
		}

		const hexInput = document.getElementById('ps-hex-input');
		if (hexInput) {
			hexInput.addEventListener('change', () => {
				const rgba = hexToRgba(hexInput.value);
				hsv = rgbaToHsv(rgba.r, rgba.g, rgba.b, rgba.a);
				updateSelectedColorFromHsv();
			});
		}

		['ps-r-input', 'ps-g-input', 'ps-b-input', 'ps-a-input'].forEach(id => {
			const el = document.getElementById(id);
			if (!el) return;
			el.addEventListener('input', () => {
				const r = clamp(Number(document.getElementById('ps-r-input').value) || 0, 0, 255);
				const g = clamp(Number(document.getElementById('ps-g-input').value) || 0, 0, 255);
				const b = clamp(Number(document.getElementById('ps-b-input').value) || 0, 0, 255);
				const a = clamp((Number(document.getElementById('ps-a-input').value) || 100) / 100, 0, 1);
				hsv = rgbaToHsv(r, g, b, a);
				updateSelectedColorFromHsv();
			});
		});

		const stopTrack = document.getElementById('ps-stop-track');
		if (stopTrack) {
			stopTrack.addEventListener('pointerdown', (e) => {
				if (e.target !== stopTrack) return;
				const rect = stopTrack.getBoundingClientRect();
				const pct = clamp(Math.round(((e.clientX - rect.left) / rect.width) * 100), 0, 100);
				const baseColor = stops[selectedIdx]?.color || '#ffffff';
				stops.push({ color: baseColor, pos: pct });
				selectedIdx = stops.length - 1;
				syncHsvFromSelected();
				renderAll();
			});
		}

		document.querySelectorAll('.ps-mode-btn').forEach(btn => {
			btn.addEventListener('click', () => {
				mode = btn.dataset.mode;
				if (mode !== 'solid' && stops.length < 2) {
					stops.push({ color: '#ffffff', pos: 100 });
				}
				if (mode === 'mesh') ensureMeshCoords();
				renderAll();
			});
		});

		const meshBlurInput = document.getElementById('ps-mesh-blur');
		if (meshBlurInput) {
			meshBlurInput.addEventListener('input', () => {
				meshBlur = clamp(Number(meshBlurInput.value) || 60, 25, 95);
				const valEl = document.getElementById('ps-mesh-blur-val');
				if (valEl) valEl.textContent = `${meshBlur}%`;
				renderBanner();
				renderCssOutput();
			});
		}

		const meshNodesCheck = document.getElementById('ps-mesh-show-nodes');
		if (meshNodesCheck) {
			meshNodesCheck.addEventListener('change', () => {
				showMeshNodes = meshNodesCheck.checked;
				renderBanner();
			});
		}

		const angleInput = document.getElementById('ps-angle-input');
		if (angleInput) {
			angleInput.addEventListener('input', () => {
				angle = ((parseInt(angleInput.value, 10) || 0) % 360 + 360) % 360;
				renderStyleAndAngle();
				renderBanner();
				renderCssOutput();
			});
		}

		const dial = document.getElementById('ps-angle-dial');
		if (dial) {
			dial.addEventListener('pointerdown', (e) => {
				if (mode !== 'linear') return;
				e.preventDefault();
				const rect = dial.getBoundingClientRect();
				const cx = rect.left + rect.width / 2;
				const cy = rect.top + rect.height / 2;
				function updateAngle(ev) {
					const rad = Math.atan2(ev.clientY - cy, ev.clientX - cx);
					angle = Math.round(((rad * 180) / Math.PI + 90 + 360) % 360);
					renderStyleAndAngle();
					renderBanner();
					renderCssOutput();
				}
				updateAngle(e);
				function onUp() {
					window.removeEventListener('pointermove', updateAngle);
					window.removeEventListener('pointerup', onUp);
				}
				window.addEventListener('pointermove', updateAngle);
				window.addEventListener('pointerup', onUp);
			});
		}
	}

	async function refreshTemplateSelect(selectFilename) {
		const pSelect = document.getElementById('paletteSelect');
		if (!pSelect) return;
		const res = await fetch('/api/palettes/list');
		const files = await res.json();
		pSelect.innerHTML = '<option value="">-- Custom / Select Template --</option>' +
			files.map(f => `<option value="${f}">${f}</option>`).join('');
		if (selectFilename && files.includes(selectFilename)) {
			pSelect.value = selectFilename;
			currentTemplate = selectFilename;
		} else {
			pSelect.value = '';
			currentTemplate = '';
		}
		renderTemplateButtons();
	}

	window.openPaletteModal = async function(boardDir) {
		currentBoardDir = boardDir;
		const dlg = document.getElementById('paletteDlg');
		if (!dlg) return;

		bindStudioControls();
		dlg.showModal();

		try {
			const [_, boardPaletteRes] = await Promise.all([
				refreshTemplateSelect(),
				fetch(`/api/board/palette/${encodeURIComponent(boardDir)}`).catch(() => null)
			]);

			let boardPalette = (typeof BOARD_METADATA_PALETTES !== 'undefined' && BOARD_METADATA_PALETTES[boardDir]) || {};
			if (boardPaletteRes && boardPaletteRes.ok) {
				const data = await boardPaletteRes.json();
				if (data && data.palette) {
					boardPalette = data.palette;
					if (typeof BOARD_METADATA_PALETTES !== 'undefined') {
						BOARD_METADATA_PALETTES[boardDir] = boardPalette;
					}
				}
			}

			const pSelect = document.getElementById('paletteSelect');
			if (boardPalette && boardPalette.palette_name && pSelect) {
				const optExists = Array.from(pSelect.options).some(o => o.value === boardPalette.palette_name);
				if (optExists) {
					pSelect.value = boardPalette.palette_name;
					currentTemplate = boardPalette.palette_name;
				}
			}

			if (!loadFromBoardMeta(boardPalette) && currentTemplate) {
				await window.loadPaletteDetails();
			} else {
				renderAll();
			}
		} catch (err) {
			console.error("Error opening palette studio:", err);
			renderAll();
		}
	};

	window.loadPaletteDetails = async function() {
		const pSelect = document.getElementById('paletteSelect');
		const filename = pSelect ? pSelect.value : '';
		currentTemplate = filename;
		renderTemplateButtons();
		if (!filename) return;

		try {
			const res = await fetch(`/api/palettes/parse/${encodeURIComponent(filename)}`);
			if (!res.ok) return;
			const data = await res.json();

			if (data.studio_meta && Array.isArray(data.studio_meta.stops) && data.studio_meta.stops.length > 0) {
				mode = data.studio_meta.mode || 'linear';
				angle = data.studio_meta.angle ?? 90;
				meshBlur = data.studio_meta.mesh_blur ?? 60;
				stops = data.studio_meta.stops.map(s => ({ ...s }));
				if (mode === 'mesh') ensureMeshCoords();
			} else if (Array.isArray(data.colors) && data.colors.length > 0) {
				stops = data.colors.map((c, i) => ({
					color: c,
					pos: data.colors.length > 1 ? Math.round((i * 100) / (data.colors.length - 1)) : 0
				}));
				if (mode === 'solid') mode = 'linear';
			}
			selectedIdx = 0;
			syncHsvFromSelected();
			renderAll();
		} catch (err) {
			console.error("Failed to load palette template:", err);
			showInlineToast("Failed to load palette template", "error");
		}
	};

	window.psRandomizeMesh = function() {
		stops.forEach(s => {
			s.x = Math.floor(Math.random() * 86) + 7;
			s.y = Math.floor(Math.random() * 84) + 8;
		});
		renderAll();
	};

	window.psAddStop = function() {
		const last = stops[stops.length - 1];
		const newPos = last ? clamp(Math.min(100, last.pos + 15), 0, 100) : 50;
		const pt = DEFAULT_MESH_POINTS[stops.length % DEFAULT_MESH_POINTS.length];
		stops.push({ color: stops[selectedIdx]?.color || '#3b82f6ff', pos: newPos, x: pt[0], y: pt[1] });
		selectedIdx = stops.length - 1;
		syncHsvFromSelected();
		renderAll();
	};

	window.psNewPalette = function() {
		currentTemplate = '';
		const pSelect = document.getElementById('paletteSelect');
		if (pSelect) pSelect.value = '';
		mode = 'linear';
		angle = 90;
		stops = [
			{ color: '#6366f1ff', pos: 0 },
			{ color: '#ec4899ff', pos: 100 }
		];
		selectedIdx = 0;
		syncHsvFromSelected();
		renderAll();
	};

	window.psSaveTemplate = async function(saveAsNew = false) {
		let targetName = currentTemplate;
		if (saveAsNew || !targetName) {
			const suggested = currentTemplate ? currentTemplate.replace(/\.scss$/i, '') + ' copy' : 'custom-palette';
			const entered = await showInlinePrompt("Save palette template as:", suggested);
			if (!entered || !entered.trim()) return;
			targetName = entered.trim();
		}

		const res = await fetch('/api/palettes/save', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				filename: targetName,
				colors: stops.map(s => s.color),
				stops: stops,
				mode: mode,
				angle: angle,
				mesh_blur: meshBlur
			})
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			await refreshTemplateSelect(data.filename);
			showInlineToast(`Saved template "${data.filename}"`, 'success');
		} else {
			showInlineToast(data.message || 'Failed to save template', 'error');
		}
	};

	window.psDeleteTemplate = async function() {
		if (!currentTemplate) return;
		const confirmed = await showInlineConfirm(`Delete palette template "${currentTemplate}"?`, { danger: true, confirmText: 'Delete' });
		if (!confirmed) return;

		const res = await fetch('/api/palettes/delete', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ filename: currentTemplate })
		});
		const data = await res.json();
		if (res.ok && data.status === 'ok') {
			showInlineToast(`Deleted "${currentTemplate}"`, 'info');
			await refreshTemplateSelect('');
		} else {
			showInlineToast(data.message || 'Failed to delete template', 'error');
		}
	};

	window.applyPalette = async function() {
		if (!currentBoardDir) return;
		const colors = stops.map(s => s.color);
		const gradient = buildGradientCss();

		const response = await fetch('/api/board/save_palette', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				board_dir: currentBoardDir,
				palette_name: currentTemplate || 'custom',
				colors: colors,
				gradient: gradient
			})
		});

		if (response.ok) {
			if (typeof BOARD_METADATA_PALETTES !== 'undefined') {
				BOARD_METADATA_PALETTES[currentBoardDir] = {
					palette_name: currentTemplate || 'custom',
					colors: colors,
					gradient: gradient
				};
			}
			document.getElementById('paletteDlg').close();
			location.reload();
		} else {
			showInlineToast("Failed to apply palette to board", "error");
		}
	};
})();
