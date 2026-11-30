// ----------------------------------------------
// ---- START Recover cards from the archive ----
// ----------------------------------------------

// Code embeded into HTML file uses "{{ board_dir }}"
// Code in external library uses window.APP_CONFIG.boardDir

function recoverArchivedCards() {
	fetch('/api/list/get_archive', {
		method: 'POST',
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify({ board: window.APP_CONFIG.boardDir })
	})
	.then(res => res.json())
	.then(data => {
		const container = document.getElementById('archive-list-container');
		const confirmBtn = document.getElementById('confirm-recover-btn');
		container.innerHTML = '';

		if (!data.files || data.files.length === 0) {
			container.innerHTML = '<p style="color:var(--muted);">No archived items found.</p>';
			confirmBtn.style.display = 'none';
		} else {
			// "Select All" Option
			container.innerHTML = `
				<div style="margin-bottom:10px; padding-bottom:5px; border-bottom:1px solid #eee;">
					<input type="checkbox" id="select-all-archive" onclick="toggleAllArchive(this)">
					<label for="select-all-archive"><strong>Select All</strong></label>
				</div>
			`;
			
			data.files.forEach(path => {
				const item = document.createElement('div');
				item.style.margin = "5px 0";
				item.innerHTML = `
					<input type="checkbox" class="archive-check" value="${path}">
					<span style="font-size:0.9em;">${path}</span>
				`;
				container.appendChild(item);
			});
			confirmBtn.style.display = 'inline-block';
		}
		document.getElementById('recover-modal').style.display = 'block';
	});
}

function toggleAllArchive(source) {
	const checkboxes = document.querySelectorAll('.archive-check');
	checkboxes.forEach(cb => cb.checked = source.checked);
}

function closeRecoverModal() {
	document.getElementById('recover-modal').style.display = 'none';
}

function submitRecovery() {
	const selected = Array.from(document.querySelectorAll('.archive-check:checked')).map(cb => cb.value);
	
	if (selected.length === 0) { showInlineToast("Please select at least one item.", "warning"); return; }

	fetch('/api/list/bulk_action', {
		method: 'POST',
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify({
			board: window.APP_CONFIG.boardDir,
			action: "recover_archives",
			files: selected
		})
	})
	.then(res => res.json())
	.then(data => {
		if (data.status === "ok") {
			if (data.list_restored || !Array.isArray(data.recovered_cards)) {
				location.reload();
				return;
			}
			closeRecoverModal();
			let allInserted = true;
			data.recovered_cards.forEach(card => {
				if (typeof window.upsertCardInDOM !== 'function' || !window.upsertCardInDOM(card)) {
					allInserted = false;
				}
			});
			if (!allInserted) {
				location.reload();
			}
		}
	});
}

// --------------------------------------------
// ---- END Recover cards from the archive ----
// --------------------------------------------