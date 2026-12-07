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

		const slug = (str) => String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
		const exportDate = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

		// 1. Cover Page
		let body = `<div class="cover-page">
			<div class="cover-kicker">OpenBoard · Risk Management</div>
			<div class="cover-title">Risk Register Report</div>
			<div class="cover-board">${escHtml(data.board_name)}</div>
			<div class="cover-meta">Generated on ${escHtml(exportDate)}</div>
			<div class="cover-kpis">
				<div class="cover-kpi"><span>Total Risks</span><strong>${s.total}</strong></div>
				<div class="cover-kpi"><span>Classified</span><strong>${s.classified}</strong></div>
				<div class="cover-kpi"><span>High / Med Hi</span><strong>${s.high} / ${s.med_hi}</strong></div>
				<div class="cover-kpi"><span>Expected Delay</span><strong>${s.exp_days}d</strong></div>
				<div class="cover-kpi"><span>Expected Cost</span><strong>${escHtml(s.exp_cost_display)}</strong></div>
				<div class="cover-kpi"><span>Mitigated</span><strong>${s.mitigated_done}/${s.mitigated_total}</strong></div>
			</div>
		</div>`;

		// 2. Table of Contents / Index
		const tocItems = [];
		let secNum = 1;
		if (sections.includes('summary')) {
			tocItems.push(`<li class="toc-item"><div class="toc-row"><a href="#sec-summary">${secNum++}. Executive Summary</a><span class="toc-pg" data-target="sec-summary"></span></div></li>`);
		}
		if (sections.includes('matrix')) {
			tocItems.push(`<li class="toc-item"><div class="toc-row"><a href="#sec-matrix">${secNum++}. Risk Matrix (5×5)</a><span class="toc-pg" data-target="sec-matrix"></span></div></li>`);
		}
		const addGroupToc = (secId, title, groups) => {
			const n = secNum++;
			let sub = '';
			if (groups && groups.length) {
				sub = '<ul class="toc-sub">' + groups.map(g => {
					const tid = `${secId}-${slug(g.title)}`;
					return `<li><a href="#${tid}">${escHtml(g.title)} (${(g.cards || []).length})</a><span class="toc-pg" data-target="${tid}"></span></li>`;
				}).join('') + '</ul>';
			}
			tocItems.push(`<li class="toc-item"><div class="toc-row"><a href="#${secId}">${n}. ${escHtml(title)}</a><span class="toc-pg" data-target="${secId}"></span></div>${sub}</li>`);
		};
		if (sections.includes('assigned')) addGroupToc('sec-assigned', 'Assigned Risks', data.assigned_groups);
		if (sections.includes('mitigation')) addGroupToc('sec-mitigation', 'Mitigation Cards', data.mitigation_groups);
		if (sections.includes('unassigned')) addGroupToc('sec-unassigned', 'Unassigned Risks', data.unassigned_groups);

		body += `<div class="toc-page">
			<h1 class="toc-heading">Table of Contents</h1>
			<ul class="toc-list">${tocItems.join('')}</ul>
		</div><div id="report-body-start"></div>`;

		if (sections.includes('summary')) {
			body += `<h1 id="sec-summary">Executive Summary</h1><div class="kpis">
				<span><b>Total:</b> ${s.total}</span><span><b>Classified:</b> ${s.classified}</span><span><b>Unassigned:</b> ${s.unassigned}</span>
				<span><b>High:</b> ${s.high}</span><span><b>Med Hi:</b> ${s.med_hi}</span>
				<span><b>Expected delay:</b> ${s.exp_days}d</span><span><b>Expected extra cost:</b> ${escHtml(s.exp_cost_display)}</span>
				<span><b>Mitigated:</b> ${s.mitigated_done}/${s.mitigated_total}</span>
			</div>`;
		}
		if (sections.includes('matrix')) {
			const hdrs = (cfg.impact_levels || []).map(i => `<th class="mat-col">${escHtml(i.label)}<br><small>${i.time_days}d · ${i.cost_pct}% · ${cur}${(i.cost_amount ?? 0).toLocaleString()}</small></th>`).join('');
			const rows = [...(cfg.likelihood_levels || [])].reverse().map(lk => {
				const tds = (cfg.impact_levels || []).map(imp => {
					const tier = (cfg.matrix_tiers[String(lk.level)] || [])[imp.level - 1] || 'Low';
					const dark = tier === 'High' || tier === 'Low';
					const cellCards = (data.cards || []).filter(c => c.metrics?.classified && Number(c.risk?.likelihood) === lk.level && Number(c.risk?.impact) === imp.level);
					const chips = cellCards.map(cc => {
						const strat = String(cc.risk?.response_strategy || '').toLowerCase();
						const mit = cc.mitigation || {};
						let mitBadge = '';
						if (cc.risk?.requires_mitigation) {
							const icon = strat === 'avoid' ? '🚫' : (strat === 'transfer' ? '🤝' : '🛡️');
							if (mit.linked && !mit.missing) {
								if (strat === 'avoid' && mit.progress >= 100) {
									mitBadge = ` <span class="mit-badge mit-done">🚫 Avoided 100%</span>`;
								} else {
									const cls = mit.progress >= 100 ? 'mit-done' : (mit.progress > 0 ? 'mit-prog' : 'mit-zero');
									mitBadge = ` <span class="mit-badge ${cls}">${icon} ${mit.progress}%</span>`;
								}
							} else {
								mitBadge = ` <span class="mit-badge mit-unlinked">${icon} Unlinked</span>`;
							}
						}
						const prepBadge = cc.is_prepared ? ' <span>📝</span>' : '';
						return `<div class="chip">
							<div class="chip-title">${escHtml(cc.title)}${prepBadge}${mitBadge}</div>
							<div class="chip-meta">
								<span>${escHtml(cc.category || '')} · #${escHtml(cc.id)}</span>
								<span class="score-pill">${cc.metrics.score}</span>
							</div>
						</div>`;
					}).join('');
					const cntHtml = cellCards.length > 0 ? `<span>${cellCards.length}</span>` : '';
					return `<td style="background:${tierColors[tier]};color:${dark ? '#fff' : '#0f172a'};vertical-align:top;"><div class="tier-row"><span class="tier">${tier}</span>${cntHtml}</div>${chips}</td>`;
				}).join('');
				return `<tr><th class="mat-row-hdr">${escHtml(lk.label)}<br><small>${lk.probability_pct}%</small></th>${tds}</tr>`;
			}).join('');
			body += `<h2 id="sec-matrix">Risk Matrix</h2><table class="mat"><thead><tr><th class="mat-row-hdr">Likelihood ↑ /<br>Impact →</th>${hdrs}</tr></thead><tbody>${rows}</tbody></table>`;
		}

		const renderGroups = (secId, h1, groups, isMit = false) => {
			let out = `<h1 id="${secId}">${h1}</h1>`;
			if (!groups.length) return out + '<p><em>No cards in this section.</em></p>';
			groups.forEach(g => {
				out += `<h2 id="${secId}-${slug(g.title)}">${escHtml(g.title)}</h2>` + (g.description ? `<p>${escHtml(g.description)}</p>` : '');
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

		if (sections.includes('assigned')) body += renderGroups('sec-assigned', 'Assigned Risks', data.assigned_groups);
		if (sections.includes('mitigation')) body += renderGroups('sec-mitigation', 'Mitigation Cards', data.mitigation_groups, true);
		if (sections.includes('unassigned')) body += renderGroups('sec-unassigned', 'Unassigned Risks', data.unassigned_groups);

		const win = window.open('', '_blank', 'width=1020,height=800');
		if (!win) {
			if (typeof showInlineToast === 'function') showInlineToast('Please allow pop-ups to export PDF', 'error');
			return;
		}
		win.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Risk Register Export — ${escHtml(boardDir)}</title>
		<style>
			@page {
				size: A4 landscape;
				margin: 12mm 12mm 16mm 12mm;
				@bottom-left {
					content: "Risk Register Report";
					font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
					font-size: 9px;
					color: #64748b;
				}
				@bottom-right {
					content: "Page " counter(page) " of " counter(pages);
					font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
					font-size: 9px;
					color: #64748b;
				}
			}
			@page :first {
				@bottom-left { content: none; }
				@bottom-right { content: none; }
			}
			* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
			body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; margin: 0; padding: 18px; font-size: 11px; }
			.cover-page { min-height: 85vh; display: flex; flex-direction: column; justify-content: center; padding: 36px 40px; border: 2px solid #e2e8f0; border-radius: 12px; background: linear-gradient(135deg, #f8fafc 0%, #eff6ff 100%); page-break-after: always; break-after: page; }
			.cover-kicker { font-size: 11px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #0284c7; margin-bottom: 10px; }
			.cover-title { font-size: 32px; font-weight: 800; color: #0f172a; line-height: 1.15; margin-bottom: 8px; }
			.cover-board { font-size: 20px; font-weight: 600; color: #334155; margin-bottom: 14px; }
			.cover-meta { font-size: 12px; color: #64748b; margin-bottom: 28px; }
			.cover-kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; max-width: 680px; }
			.cover-kpi { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 3px; }
			.cover-kpi span { font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 700; }
			.cover-kpi strong { font-size: 15px; color: #0f172a; }
			.toc-page { page-break-after: always; break-after: page; padding: 12px 6px; }
			.toc-heading { font-size: 20px; margin-top: 0; border-bottom: 2px solid #0284c7; padding-bottom: 6px; }
			.toc-list { list-style: none; padding: 0; margin: 12px 0; }
			.toc-item { padding: 6px 0; border-bottom: 1px dashed #e2e8f0; font-size: 12.5px; font-weight: 700; display: flex; flex-direction: column; }
			.toc-item > a, .toc-row { display: flex; justify-content: space-between; align-items: baseline; width: 100%; }
			.toc-sub { list-style: none; padding-left: 18px; margin: 4px 0 2px 0; font-weight: 500; font-size: 11px; }
			.toc-sub li { padding: 2px 0; display: flex; justify-content: space-between; align-items: baseline; }
			.toc-pg { color: #64748b; font-size: 10.5px; font-weight: 600; flex-shrink: 0; margin-left: 12px; }
			h1 { font-size: 17px; border-bottom: 2px solid #cbd5e1; padding-bottom: 4px; margin-top: 18px; }
			h2 { font-size: 14px; color: #0369a1; margin-top: 14px; }
			h3 { font-size: 12px; margin: 10px 0 4px 0; }
			.kpis { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
			.kpis span { border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px 8px; background: #f8fafc; }
			table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
			table.mat { width: 100%; table-layout: fixed; border-collapse: collapse; margin-bottom: 8px; }
			.mat th, .mat td { border: 1px solid #cbd5e1; padding: 5px; font-size: 9px; word-wrap: break-word; overflow-wrap: break-word; }
			.mat-row-hdr { width: 12%; background: #f8fafc; text-align: center; }
			.mat-col { width: 17.6%; background: #f8fafc; text-align: center; }
			.tier-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
			.tier { font-weight: 800; text-transform: uppercase; font-size: 8.5px; }
			.chip { background: rgba(255,255,255,0.95); color: #0f172a; border-radius: 4px; padding: 4px 5px; margin-bottom: 3px; border: 1px solid rgba(15,23,42,0.12); }
			.chip-title { font-weight: 700; font-size: 8.8px; line-height: 1.25; margin-bottom: 2px; word-break: break-word; }
			.chip-meta { display: flex; justify-content: space-between; align-items: center; gap: 4px; font-size: 7.8px; color: #475569; }
			.score-pill { background: #0f172a; color: #fff; border-radius: 999px; padding: 0 5px; font-weight: 800; font-size: 7.8px; flex-shrink: 0; }
			.mit-badge { padding: 0 3px; border-radius: 3px; font-size: 8px; font-weight: 700; }
			.mit-done { background: #dcfce7; color: #166534; }
			.mit-prog { background: #fef9c3; color: #854d0e; }
			.mit-zero { background: #e2e8f0; color: #334155; }
			.mit-unlinked { background: #fee2e2; color: #991b1b; }
			.card-tbl th, .card-tbl td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
			.card-tbl th { background: #f1f5f9; }
			.card-body { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; margin-bottom: 10px; }
			a { color: #0284c7; text-decoration: none; font-weight: 600; }
		</style></head><body>${body}
		<script>window.onload = () => {
			try {
				// A4 landscape printable body height at 96dpi: (210mm - 28mm margins) * 96 / 25.4 ≈ 688px
				const PAGE_H = 688;
				const tocEl = document.querySelector('.toc-page');
				const tocPages = tocEl ? Math.max(1, Math.ceil(tocEl.offsetHeight / PAGE_H)) : 1;
				const bodyStartPage = 2 + tocPages;
				const startEl = document.getElementById('report-body-start');
				const baseTop = startEl ? startEl.getBoundingClientRect().top + window.scrollY : 0;
				document.querySelectorAll('.toc-pg[data-target]').forEach(span => {
					const target = document.getElementById(span.getAttribute('data-target'));
					if (target) {
						const top = target.getBoundingClientRect().top + window.scrollY;
						const rel = Math.max(0, top - baseTop);
						const pg = bodyStartPage + Math.floor(rel / PAGE_H);
						span.textContent = 'Page ' + pg;
					}
				});
			} catch (e) {}
			setTimeout(() => { window.print(); }, 250);
		};<\/script>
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
