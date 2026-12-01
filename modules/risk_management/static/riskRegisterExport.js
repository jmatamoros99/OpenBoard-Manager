(function() {
	const boardDir = window.APP_CONFIG?.boardDir || '';

	function escHtml(s) {
		return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function getSelectedSections() {
		return [...document.querySelectorAll('.rre-sec:checked')].map(el => el.value);
	}

	window.syncRegisterPngState = function() {
		const secs = getSelectedSections();
		const canPng = secs.includes('summary') || secs.includes('matrix');
		const btn = document.getElementById('rre-png-btn');
		if (btn) {
			btn.disabled = !canPng;
			btn.style.opacity = canPng ? '1' : '0.45';
		}
	};

	window.openRiskRegisterExportModal = function() {
		window.syncRegisterPngState();
		document.getElementById('riskRegisterExportDlg')?.showModal();
	};

	function renderCanvasPng(data, sections) {
		const hasSum = sections.includes('summary');
		const hasMat = sections.includes('matrix');
		const s = data.summary;
		const cfg = data.config;
		const cur = cfg.cost_currency || '€';

		const W = 1400;
		const sumH = hasSum ? 70 : 0;
		const matH = hasMat ? 760 : 0;
		const H = 30 + sumH + matH + 20;

		const canvas = document.createElement('canvas');
		canvas.width = W;
		canvas.height = H;
		const ctx = canvas.getContext('2d');
		ctx.fillStyle = '#f8fafc';
		ctx.fillRect(0, 0, W, H);

		let y = 20;
		if (hasSum) {
			const pills = [
				`Total: ${s.total}`,
				`Classified: ${s.classified}`,
				`Unassigned: ${s.unassigned}`,
				`High: ${s.high}`,
				`Med Hi: ${s.med_hi}`,
				`Expected delay: ${s.exp_days}d`,
				`Expected extra cost: ${s.exp_cost_display}`,
				`Mitigated: ${s.mitigated_done}/${s.mitigated_total}`
			];
			ctx.font = 'bold 13px system-ui, sans-serif';
			let x = 20;
			pills.forEach(txt => {
				const w = ctx.measureText(txt).width + 24;
				ctx.fillStyle = '#ffffff';
				ctx.strokeStyle = '#cbd5e1';
				ctx.lineWidth = 1.5;
				ctx.beginPath();
				ctx.roundRect(x, y, w, 34, 8);
				ctx.fill();
				ctx.stroke();
				ctx.fillStyle = '#0f172a';
				ctx.fillText(txt, x + 12, y + 22);
				x += w + 10;
			});
			y += 56;
		}

		if (hasMat) {
			const axisW = 115;
			const colW = (W - 40 - axisW) / 5;
			const hdrH = 50;
			const rowH = (matH - hdrH - 10) / 5;
			const tierColors = { 'Low': '#00a651', 'Low Med': '#8dc63f', 'Medium': '#fff200', 'Med Hi': '#f7941d', 'High': '#ed1c24' };

			// Corner
			ctx.fillStyle = '#e2e8f0';
			ctx.fillRect(20, y, axisW - 4, hdrH - 4);
			ctx.fillStyle = '#334155';
			ctx.font = 'bold 11px system-ui, sans-serif';
			ctx.fillText('Likelihood / Impact', 26, y + 28);

			// Impact headers
			(cfg.impact_levels || []).forEach((imp, idx) => {
				const cx = 20 + axisW + idx * colW;
				ctx.fillStyle = '#ffffff';
				ctx.strokeStyle = '#cbd5e1';
				ctx.fillRect(cx, y, colW - 4, hdrH - 4);
				ctx.strokeRect(cx, y, colW - 4, hdrH - 4);
				ctx.fillStyle = '#0f172a';
				ctx.font = 'bold 13px system-ui, sans-serif';
				ctx.fillText(imp.label, cx + 10, y + 20);
				ctx.fillStyle = '#64748b';
				ctx.font = '11px system-ui, sans-serif';
				const amt = imp.cost_amount ?? 0;
				ctx.fillText(`${imp.time_days}d · ${imp.cost_pct}% · ${cur}${amt.toLocaleString()}`, cx + 10, y + 37);
			});

			// Rows
			const lks = [...(cfg.likelihood_levels || [])].reverse();
			lks.forEach((lk, rIdx) => {
				const ry = y + hdrH + rIdx * rowH;
				ctx.fillStyle = '#ffffff';
				ctx.strokeStyle = '#cbd5e1';
				ctx.fillRect(20, ry, axisW - 4, rowH - 4);
				ctx.strokeRect(20, ry, axisW - 4, rowH - 4);
				ctx.fillStyle = '#0f172a';
				ctx.font = 'bold 12px system-ui, sans-serif';
				ctx.fillText(lk.label, 28, ry + rowH / 2 - 4);
				ctx.fillStyle = '#64748b';
				ctx.font = '11px system-ui, sans-serif';
				ctx.fillText(`${lk.probability_pct}%`, 28, ry + rowH / 2 + 12);

				(cfg.impact_levels || []).forEach((imp, cIdx) => {
					const cx = 20 + axisW + cIdx * colW;
					const tier = (cfg.matrix_tiers[String(lk.level)] || [])[imp.level - 1] || 'Low';
					const dark = tier === 'High' || tier === 'Low';
					ctx.fillStyle = tierColors[tier] || '#fff';
					ctx.fillRect(cx, ry, colW - 4, rowH - 4);

					ctx.fillStyle = dark ? '#ffffff' : '#0f172a';
					ctx.font = 'bold 10px system-ui, sans-serif';
					ctx.fillText(tier.toUpperCase(), cx + 8, ry + 15);

					const cellCards = (data.cards || []).filter(c => c.metrics?.classified && Number(c.risk?.likelihood) === lk.level && Number(c.risk?.impact) === imp.level);
					if (cellCards.length) {
						ctx.fillText(String(cellCards.length), cx + colW - 22, ry + 15);
					}
					let chipY = ry + 22;
					cellCards.slice(0, 3).forEach(cc => {
						if (chipY + 26 > ry + rowH - 6) return;
						ctx.fillStyle = 'rgba(255,255,255,0.94)';
						ctx.fillRect(cx + 6, chipY, colW - 16, 26);
						ctx.fillStyle = '#0f172a';
						ctx.font = 'bold 10px system-ui, sans-serif';
						const t = cc.title.length > 26 ? cc.title.slice(0, 25) + '…' : cc.title;
						ctx.fillText(t, cx + 10, chipY + 12);
						ctx.fillStyle = '#64748b';
						ctx.font = '9px system-ui, sans-serif';
						ctx.fillText(`#${cc.id} · ${cc.metrics.score}`, cx + 10, chipY + 22);
						chipY += 30;
					});
				});
			});
		}

		canvas.toBlob(blob => {
			if (!blob) return;
			const a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = `risk-register-${boardDir}.png`;
			a.click();
			URL.revokeObjectURL(a.href);
		}, 'image/png');
	}

	function renderRegisterPdf(data, sections) {
		const s = data.summary;
		const cfg = data.config;
		const cur = cfg.cost_currency || '€';
		const tierColors = { 'Low': '#00a651', 'Low Med': '#8dc63f', 'Medium': '#fff200', 'Med Hi': '#f7941d', 'High': '#ed1c24' };

		let body = `<h1>Risk Register Export — ${escHtml(data.board_name)}</h1>`;
		if (sections.includes('summary')) {
			body += `<div class="kpis">
				<span><b>Total:</b> ${s.total}</span><span><b>Classified:</b> ${s.classified}</span><span><b>Unassigned:</b> ${s.unassigned}</span>
				<span><b>High:</b> ${s.high}</span><span><b>Med Hi:</b> ${s.med_hi}</span>
				<span><b>Expected delay:</b> ${s.exp_days}d</span><span><b>Expected extra cost:</b> ${escHtml(s.exp_cost_display)}</span>
				<span><b>Mitigated:</b> ${s.mitigated_done}/${s.mitigated_total}</span>
			</div>`;
		}
		if (sections.includes('matrix')) {
			const hdrs = (cfg.impact_levels || []).map(i => `<th>${escHtml(i.label)}<br><small>${i.time_days}d · ${i.cost_pct}% · ${cur}${(i.cost_amount ?? 0).toLocaleString()}</small></th>`).join('');
			const rows = [...(cfg.likelihood_levels || [])].reverse().map(lk => {
				const tds = (cfg.impact_levels || []).map(imp => {
					const tier = (cfg.matrix_tiers[String(lk.level)] || [])[imp.level - 1] || 'Low';
					const dark = tier === 'High' || tier === 'Low';
					const chips = (data.cards || []).filter(c => c.metrics?.classified && Number(c.risk?.likelihood) === lk.level && Number(c.risk?.impact) === imp.level)
						.map(cc => `<div class="chip">${escHtml(cc.title)} <span>#${escHtml(cc.id)} · ${cc.metrics.score}</span></div>`).join('');
					return `<td style="background:${tierColors[tier]};color:${dark ? '#fff' : '#0f172a'};vertical-align:top;"><div class="tier">${tier}</div>${chips}</td>`;
				}).join('');
				return `<tr><th>${escHtml(lk.label)}<br><small>${lk.probability_pct}%</small></th>${tds}</tr>`;
			}).join('');
			body += `<h2>Risk Matrix</h2><table class="mat"><thead><tr><th>Likelihood / Impact</th>${hdrs}</tr></thead><tbody>${rows}</tbody></table>`;
		}

		const renderGroups = (h1, groups, isMit = false) => {
			let out = `<h1>${h1}</h1>`;
			if (!groups.length) return out + '<p><em>No cards in this section.</em></p>';
			groups.forEach(g => {
				out += `<h2>${escHtml(g.title)}</h2>` + (g.description ? `<p>${escHtml(g.description)}</p>` : '');
				g.cards.forEach(c => {
					out += `<h3>${escHtml(c.title)}</h3><table class="card-tbl"><thead><tr><th>${isMit ? 'Working Board Card' : 'Risk Card'}</th><th>Response Type</th><th>${isMit ? 'Linked Risk Card' : 'Mitigation Card'}</th><th>Completion</th></tr></thead><tbody><tr>`;
					if (isMit) {
						out += `<td><a href="${c.url}" target="_blank">#${escHtml(c.id)} ${escHtml(c.title)}</a></td><td>${escHtml(c.strategy)}</td><td><a href="${c.linked_risk_url}" target="_blank">${escHtml(c.linked_risk_name)}</a></td><td>${escHtml(c.completion)}</td>`;
					} else {
						const mitCol = c.mitigation_url ? `<a href="${c.mitigation_url}" target="_blank">${escHtml(c.mitigation_name)}</a>` : escHtml(c.mitigation_name);
						out += `<td><a href="${c.url}" target="_blank">#${escHtml(c.id)} ${escHtml(c.title)}</a></td><td>${escHtml(c.strategy)}</td><td>${mitCol}</td><td>${escHtml(c.completion)}</td>`;
					}
					out += `</tr></tbody></table><div class="card-body">${c.html || escHtml(c.content_text) || '<em>No description</em>'}</div>`;
				});
			});
			return out;
		};

		if (sections.includes('assigned')) body += renderGroups('Assigned Risks', data.assigned_groups);
		if (sections.includes('mitigation')) body += renderGroups('Mitigation Cards', data.mitigation_groups, true);
		if (sections.includes('unassigned')) body += renderGroups('Unassigned Risks', data.unassigned_groups);

		const win = window.open('', '_blank', 'width=1020,height=800');
		if (!win) {
			if (typeof showInlineToast === 'function') showInlineToast('Please allow pop-ups to export PDF', 'error');
			return;
		}
		win.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Risk Register Export — ${escHtml(boardDir)}</title>
		<style>
			@page { size: A4 landscape; margin: 12mm; }
			* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
			body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; margin: 0; padding: 18px; font-size: 11px; }
			h1 { font-size: 17px; border-bottom: 2px solid #cbd5e1; padding-bottom: 4px; margin-top: 18px; }
			h2 { font-size: 14px; color: #0369a1; margin-top: 14px; }
			h3 { font-size: 12px; margin: 10px 0 4px 0; }
			.kpis { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
			.kpis span { border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px 8px; background: #f8fafc; }
			table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
			.mat th, .mat td { border: 1px solid #cbd5e1; padding: 4px; font-size: 9.5px; }
			.tier { font-weight: 800; text-transform: uppercase; margin-bottom: 3px; }
			.chip { background: rgba(255,255,255,0.92); color: #0f172a; border-radius: 3px; padding: 2px 4px; margin-bottom: 2px; font-weight: 600; }
			.card-tbl th, .card-tbl td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
			.card-tbl th { background: #f1f5f9; }
			.card-body { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; margin-bottom: 10px; }
			a { color: #0284c7; text-decoration: none; font-weight: 600; }
		</style></head><body>${body}
		<script>window.onload = () => { setTimeout(() => { window.print(); }, 250); };<\/script>
		</body></html>`);
		win.document.close();
	}

	window.exportRiskRegister = async function(format) {
		const sections = getSelectedSections();
		if (!sections.length) {
			if (typeof showInlineToast === 'function') showInlineToast('Select at least one section to export', 'error');
			return;
		}
		if (format === 'png' && !sections.includes('summary') && !sections.includes('matrix')) {
			if (typeof showInlineToast === 'function') showInlineToast('PNG export requires Summary and/or Risk Matrix', 'error');
			return;
		}

		if (format === 'png' || format === 'pdf') {
			const res = await fetch(`/modules/risk_management/api/register/export_data/${encodeURIComponent(boardDir)}?origin=${encodeURIComponent(window.location.origin)}`);
			const json = await res.json();
			if (!res.ok || json.status !== 'ok') {
				if (typeof showInlineToast === 'function') showInlineToast('Failed to load register data', 'error');
				return;
			}
			document.getElementById('riskRegisterExportDlg')?.close();
			if (format === 'png') renderCanvasPng(json.data, sections);
			else renderRegisterPdf(json.data, sections);
			return;
		}

		const res = await fetch(`/modules/risk_management/api/register/export/${encodeURIComponent(boardDir)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ format, sections, origin: window.location.origin })
		});
		if (!res.ok) {
			if (typeof showInlineToast === 'function') showInlineToast(`Failed to export ${format.toUpperCase()}`, 'error');
			return;
		}
		const blob = await res.blob();
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = `risk-register-${boardDir}.${format}`;
		a.click();
		URL.revokeObjectURL(a.href);
		document.getElementById('riskRegisterExportDlg')?.close();
	};
})();
