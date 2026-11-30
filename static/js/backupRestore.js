/**
 * OpenBoard Backup & Restore Client Controller
 */

let backupConfigData = null;
let allBoardsList = [];
let pendingRestoreSelection = null;

// ---- Open & Close Modals ----

async function openBackupModal() {
	const dlg = document.getElementById('backupDlg');
	if (!dlg) return;
	dlg.showModal();
	await loadBackupConfig();
}

function closeBackupModal() {
	const dlg = document.getElementById('backupDlg');
	if (dlg) dlg.close();
}

async function openRestoreModal() {
	const dlg = document.getElementById('restoreDlg');
	if (!dlg) return;
	dlg.showModal();
	await loadRestoreList();
}

function closeRestoreModal() {
	const dlg = document.getElementById('restoreDlg');
	if (dlg) dlg.close();
}

function closeRestoreConfirmModal() {
	const dlg = document.getElementById('restoreConfirmDlg');
	if (dlg) dlg.close();
}

// ---- Backup Management ----

async function loadBackupConfig() {
	const container = document.getElementById('backupBoardsContainer');
	if (container) {
		container.innerHTML = '<div style="text-align:center; padding: 20px; color: var(--muted, #6c757d);">Loading backup configuration...</div>';
	}

	try {
		const res = await fetch('/api/backup/config', {
			headers: { 'Cache-Control': 'no-cache' }
		});
		const data = await res.json();
		if (!res.ok) {
			throw new Error(data.message || 'Failed to load config');
		}

		backupConfigData = data.config || {};
		allBoardsList = data.boards || [];

		renderBackupSettings();
		renderBackupBoards();
	} catch (err) {
		console.error("Backup config error:", err);
		if (container) {
			container.innerHTML = `<div style="color: #dc3545; padding: 15px;">Failed to load backup settings: ${err.message}</div>`;
		}
	}
}

function renderBackupSettings() {
	const g = (backupConfigData && backupConfigData.global) || {};
	const r = g.retention || { daily: 28, monthly: 6, yearly: 1 };

	const enabledEl = document.getElementById('backupScheduleEnabled');
	if (enabledEl) enabledEl.checked = g.enabled !== false;

	const intervalValEl = document.getElementById('backupGlobalIntervalVal');
	if (intervalValEl) intervalValEl.value = g.interval_value || 1;

	const intervalUnitEl = document.getElementById('backupGlobalIntervalUnit');
	if (intervalUnitEl) intervalUnitEl.value = g.interval_unit || 'days';

	const retDailyEl = document.getElementById('retentionDaily');
	if (retDailyEl) retDailyEl.value = r.daily || 28;

	const retMonthlyEl = document.getElementById('retentionMonthly');
	if (retMonthlyEl) retMonthlyEl.value = r.monthly || 6;

	const retYearlyEl = document.getElementById('retentionYearly');
	if (retYearlyEl) retYearlyEl.value = r.yearly || 1;
}

function renderBackupBoards() {
	const container = document.getElementById('backupBoardsContainer');
	if (!container) return;

	if (!allBoardsList || allBoardsList.length === 0) {
		container.innerHTML = '<div style="padding: 15px; color: #6c757d;">No boards found.</div>';
		return;
	}

	const boardConfigs = (backupConfigData && backupConfigData.boards) || {};

	let html = `
		<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 8px; font-size: 0.88em;">
			<label style="display:flex; align-items:center; gap: 6px; cursor:pointer; font-weight:600;">
				<input type="checkbox" id="selectAllBackupBoards" onchange="toggleSelectAllBackupBoards(this.checked)">
				Select All
			</label>
			<span style="color: #6c757d;" id="backupSelectedCount">0 boards selected</span>
		</div>
		<div style="display:flex; flex-direction:column; gap:6px; max-height: 220px; overflow-y: auto; border: 1px solid #dee2e6; border-radius: 6px; padding: 6px; background: #fafbfc;">
	`;

	allBoardsList.forEach(b => {
		const bDir = b.dir_name;
		const bName = b.display_name || bDir;
		const bCfg = boardConfigs[bDir] || {};
		const lastBackupStr = bCfg.last_backup ? new Date(bCfg.last_backup).toLocaleString() : 'Never';
		const useCustom = !!bCfg.use_custom;
		const customVal = bCfg.interval_value || 1;
		const customUnit = bCfg.interval_unit || 'days';

		html += `
			<div class="backup-board-row" style="display: flex; flex-direction: column; padding: 6px 10px; background: white; border: 1px solid #e9ecef; border-radius: 4px; font-size: 0.88em;">
				<div style="display: flex; align-items: center; justify-content: space-between;">
					<label style="display: flex; align-items: center; gap: 8px; cursor: pointer; flex: 1; overflow: hidden;">
						<input type="checkbox" class="backup-board-cb" value="${bDir}" onchange="updateBackupSelectedCount()">
						<span style="font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${bDir}">${bName}</span>
					</label>
					<span style="color: #6c757d; font-size: 0.82em; margin-left: 10px; white-space: nowrap;">
						Last: ${lastBackupStr}
					</span>
				</div>
				<div style="display: flex; align-items: center; gap: 12px; margin-top: 4px; padding-left: 24px; font-size: 0.82em; color: #495057;">
					<label style="display:flex; align-items:center; gap: 4px; cursor:pointer;">
						<input type="checkbox" id="customToggle_${bDir}" onchange="toggleCustomScheduleRow('${bDir}', this.checked)" ${useCustom ? 'checked' : ''}>
						Custom schedule
					</label>
					<div id="customInputs_${bDir}" style="display: ${useCustom ? 'inline-flex' : 'none'}; align-items: center; gap: 4px;">
						<span>Every</span>
						<input type="number" id="customVal_${bDir}" min="1" max="365" value="${customVal}" style="width: 48px; padding: 2px 4px; font-size: 0.9em;">
						<select id="customUnit_${bDir}" style="padding: 2px 4px; font-size: 0.9em;">
							<option value="hours" ${customUnit === 'hours' ? 'selected' : ''}>Hours</option>
							<option value="days" ${customUnit === 'days' ? 'selected' : ''}>Days</option>
						</select>
					</div>
				</div>
			</div>
		`;
	});

	html += `</div>`;
	container.innerHTML = html;
	updateBackupSelectedCount();
}

function toggleSelectAllBackupBoards(selectAll) {
	document.querySelectorAll('.backup-board-cb').forEach(cb => {
		cb.checked = selectAll;
	});
	updateBackupSelectedCount();
}

function updateBackupSelectedCount() {
	const cbs = document.querySelectorAll('.backup-board-cb');
	const selected = Array.from(cbs).filter(cb => cb.checked);
	const countEl = document.getElementById('backupSelectedCount');
	if (countEl) {
		countEl.textContent = `${selected.length} of ${cbs.length} selected`;
	}
	const masterCb = document.getElementById('selectAllBackupBoards');
	if (masterCb && cbs.length > 0) {
		masterCb.checked = selected.length === cbs.length;
	}
}

function toggleCustomScheduleRow(bDir, isCustom) {
	const inputRow = document.getElementById(`customInputs_${bDir}`);
	if (inputRow) {
		inputRow.style.display = isCustom ? 'inline-flex' : 'none';
	}
}

async function saveBackupConfig() {
	const statusEl = document.getElementById('backupActionStatus');
	if (statusEl) {
		statusEl.innerHTML = '<span style="color:#0079bf;">Saving settings...</span>';
	}

	const enabled = document.getElementById('backupScheduleEnabled').checked;
	const globalVal = parseInt(document.getElementById('backupGlobalIntervalVal').value) || 1;
	const globalUnit = document.getElementById('backupGlobalIntervalUnit').value;

	const retDaily = parseInt(document.getElementById('retentionDaily').value) || 28;
	const retMonthly = parseInt(document.getElementById('retentionMonthly').value) || 6;
	const retYearly = parseInt(document.getElementById('retentionYearly').value) || 1;

	const boardsCfg = {};
	allBoardsList.forEach(b => {
		const bDir = b.dir_name;
		const customToggle = document.getElementById(`customToggle_${bDir}`);
		const useCustom = customToggle ? customToggle.checked : false;
		const customVal = parseInt(document.getElementById(`customVal_${bDir}`)?.value) || 1;
		const customUnit = document.getElementById(`customUnit_${bDir}`)?.value || 'days';

		boardsCfg[bDir] = {
			enabled: true,
			use_custom: useCustom,
			interval_value: customVal,
			interval_unit: customUnit
		};
	});

	const payload = {
		global: {
			enabled: enabled,
			interval_value: globalVal,
			interval_unit: globalUnit,
			retention: {
				daily: retDaily,
				monthly: retMonthly,
				yearly: retYearly
			}
		},
		boards: boardsCfg
	};

	try {
		const res = await fetch('/api/backup/config', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload)
		});
		const data = await res.json();
		if (!res.ok) throw new Error(data.message || 'Failed to save');

		backupConfigData = data.config;
		if (statusEl) {
			statusEl.innerHTML = '<span style="color:#28a745; font-weight:bold;">✓ Settings saved successfully</span>';
			setTimeout(() => { statusEl.innerHTML = ''; }, 3000);
		}
	} catch (err) {
		console.error("Save config error:", err);
		if (statusEl) {
			statusEl.innerHTML = `<span style="color:#dc3545;">Error: ${err.message}</span>`;
		}
	}
}

async function runBackupNow() {
	const cbs = document.querySelectorAll('.backup-board-cb:checked');
	const selected = Array.from(cbs).map(cb => cb.value);

	if (selected.length === 0) {
		showInlineToast("Please select at least one board to back up.", "warning");
		return;
	}

	const statusEl = document.getElementById('backupActionStatus');
	const runBtn = document.getElementById('runBackupNowBtn');
	if (runBtn) runBtn.disabled = true;
	if (statusEl) {
		statusEl.innerHTML = '<span style="color:#0079bf;">⏳ Creating backup archive(s)...</span>';
	}

	try {
		const res = await fetch('/api/backup/run', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ boards: selected })
		});
		const data = await res.json();
		if (!res.ok) throw new Error(data.message || 'Backup failed');

		if (statusEl) {
			const count = (data.results && data.results.length) || 0;
			statusEl.innerHTML = `<span style="color:#28a745; font-weight:bold;">✓ Successfully backed up ${count} board(s)!</span>`;
			setTimeout(() => { statusEl.innerHTML = ''; }, 4000);
		}
		// Refresh board config list to update "Last: ..." timestamps
		await loadBackupConfig();
	} catch (err) {
		console.error("Backup now error:", err);
		if (statusEl) {
			statusEl.innerHTML = `<span style="color:#dc3545;">Backup failed: ${err.message}</span>`;
		}
	} finally {
		if (runBtn) runBtn.disabled = false;
	}
}

// ---- Restore Management ----

async function loadRestoreList() {
	const container = document.getElementById('restoreBoardsContainer');
	if (!container) return;
	container.innerHTML = '<div style="text-align:center; padding: 25px; color: var(--muted, #6c757d);">Searching for board backups...</div>';

	try {
		const res = await fetch('/api/backup/list', {
			headers: { 'Cache-Control': 'no-cache' }
		});
		const data = await res.json();
		if (!res.ok) throw new Error(data.message || 'Failed to list backups');

		const backups = data.backups || [];
		if (backups.length === 0) {
			container.innerHTML = `
				<div style="text-align: center; padding: 30px; color: #6c757d;">
					<div style="font-size: 2em; margin-bottom: 8px;">📭</div>
					<strong>No backups found.</strong>
					<div style="font-size: 0.9em; margin-top: 4px;">Run a backup from the Backup dialog first.</div>
				</div>
			`;
			return;
		}

		let html = '<div style="display:flex; flex-direction:column; gap:10px;">';
		backups.forEach(item => {
			const bDir = item.board_dir;
			const count = item.backup_count;
			const latest = item.latest_date;

			html += `
				<div class="restore-board-card" style="border: 1px solid #dee2e6; border-radius: 6px; padding: 12px; background: white;">
					<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
						<div>
							<strong style="font-size: 1.05em; color: #212529;">${bDir}</strong>
							<div style="font-size: 0.82em; color: #6c757d; margin-top: 2px;">
								${count} backup archive(s) available • Latest: ${latest}
							</div>
						</div>
						<button class="btn-primary" onclick="toggleRestoreBoardArchiveList('${bDir}')" style="padding: 5px 10px; font-size: 0.82em; background: #6c757d;">
							View Backups ▾
						</button>
					</div>
					<div id="restoreArchiveList_${bDir}" style="display: none; border-top: 1px solid #e9ecef; margin-top: 8px; padding-top: 8px;">
						<div style="display:flex; flex-direction:column; gap:6px; max-height: 180px; overflow-y:auto; padding-right: 4px;">
			`;

			item.backups.forEach(b => {
				const isSafety = b.is_safety;
				const badge = isSafety ? '<span style="background:#ffc107; color:#212529; font-size:10px; padding:2px 6px; border-radius:4px; font-weight:bold; margin-left:6px;">Safety Snapshot</span>' : '';
				html += `
					<div style="display:flex; justify-content:space-between; align-items:center; padding: 6px 8px; background: #f8f9fa; border-radius: 4px; font-size: 0.86em;">
						<div>
							<strong>📅 ${b.date}</strong> ${badge}
							<span style="color:#6c757d; font-size:0.85em; margin-left:8px;">(${b.size_kb} KB)</span>
						</div>
						<button class="btn-primary" onclick="promptRestoreConfirm('${bDir}', '${b.filename}', '${b.date}')" style="padding: 3px 8px; font-size: 0.82em; background: #0079bf;">
							Restore ↺
						</button>
					</div>
				`;
			});

			html += `
						</div>
					</div>
				</div>
			`;
		});
		html += '</div>';
		container.innerHTML = html;
	} catch (err) {
		console.error("List backups error:", err);
		container.innerHTML = `<div style="color: #dc3545; padding: 15px;">Failed to load backups: ${err.message}</div>`;
	}
}

function toggleRestoreBoardArchiveList(bDir) {
	const el = document.getElementById(`restoreArchiveList_${bDir}`);
	if (el) {
		el.style.display = el.style.display === 'none' ? 'block' : 'none';
	}
}

function promptRestoreConfirm(boardDir, filename, dateStr) {
	pendingRestoreSelection = { boardDir, filename, dateStr };

	const dateEl = document.getElementById('restoreConfirmDate');
	const boardEl = document.getElementById('restoreConfirmBoard');
	const newNameInput = document.getElementById('restoreNewBoardName');

	if (dateEl) dateEl.textContent = dateStr;
	if (boardEl) boardEl.textContent = boardDir;
	if (newNameInput) {
		const base = boardDir.includes('-') ? boardDir.split('-').slice(0, -1).join('-') : boardDir;
		newNameInput.value = `${base} (Restored)`;
	}

	// Reset mode to 'new' (safe default)
	const newRadio = document.querySelector('input[name="restoreModeOption"][value="new"]');
	if (newRadio) newRadio.checked = true;
	toggleRestoreModeUI('new');

	const dlg = document.getElementById('restoreConfirmDlg');
	if (dlg) dlg.showModal();
}

function toggleRestoreModeUI(mode) {
	const newBoardArea = document.getElementById('restoreNewBoardInputArea');
	const replaceWarning = document.getElementById('restoreReplaceWarningArea');

	if (newBoardArea) {
		newBoardArea.style.display = mode === 'new' ? 'block' : 'none';
	}
	if (replaceWarning) {
		replaceWarning.style.display = mode === 'replace' ? 'block' : 'none';
	}
}

async function executeRestore() {
	if (!pendingRestoreSelection) return;

	const modeRadio = document.querySelector('input[name="restoreModeOption"]:checked');
	const mode = modeRadio ? modeRadio.value : 'new';
	const targetName = document.getElementById('restoreNewBoardName')?.value || '';

	const btn = document.getElementById('executeRestoreBtn');
	const statusEl = document.getElementById('restoreStatusMessage');

	if (btn) btn.disabled = true;
	if (statusEl) {
		statusEl.innerHTML = '<span style="color:#0079bf;">⏳ Restoring board archive...</span>';
	}

	try {
		const payload = {
			board_dir: pendingRestoreSelection.boardDir,
			filename: pendingRestoreSelection.filename,
			mode: mode,
			target_board_name: targetName
		};

		const res = await fetch('/api/backup/restore', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload)
		});
		const data = await res.json();
		if (!res.ok) throw new Error(data.message || 'Restore failed');

		if (statusEl) {
			statusEl.innerHTML = '<span style="color:#28a745; font-weight:bold;">✓ Restore completed! Reloading...</span>';
		}

		setTimeout(() => {
			closeRestoreConfirmModal();
			closeRestoreModal();
			window.location.reload();
		}, 1200);
	} catch (err) {
		console.error("Execute restore error:", err);
		if (statusEl) {
			statusEl.innerHTML = `<span style="color:#dc3545;">Error: ${err.message}</span>`;
		}
		if (btn) btn.disabled = false;
	}
}

