// offlineSync.js - Core PWA Offline and Sync Library for Openboard

const DB_NAME = 'OpenBoardPWA';
const DB_VERSION = 1;

class OfflineSyncManager {
    constructor() {
        this.db = null;
        this.isOnline = navigator.onLine;
        this.boardDir = window.APP_CONFIG ? window.APP_CONFIG.boardDir : null;
        this.isSyncing = false;
        
        // Define dbOpened promise so database operations can wait for the connection
        this.dbOpened = this.openDatabase().then(db => {
            this.db = db;
            return db;
        });

        // Set up the fetch interceptor immediately/synchronously to catch early page-load fetches
        this.setupFetchInterceptor();
        
        this.init();
    }

    async init() {
        try {
            this.db = await this.dbOpened;
            this.setupNetworkListeners();
            this.setupUI();
            
            // Check network status with a lightweight API fetch ping only if navigator.onLine is true
            if (navigator.onLine) {
                try {
                    const controller = new AbortController();
                    const timeoutId = setTimeout(() => controller.abort(), 1500);
                    const ping = await originalFetch('/api/tags/get', {
                        method: 'GET',
                        cache: 'no-store',
                        signal: controller.signal
                    });
                    clearTimeout(timeoutId);
                    this.isOnline = ping.ok;
                } catch (e) {
                    this.isOnline = false;
                }
            } else {
                this.isOnline = false;
            }
            
            // If online, perform initial sync and fetch
            if (this.isOnline) {
                const syncSuccess = await this.syncQueue();
                if (syncSuccess) {
                    if (this.boardDir) {
                        await this.syncBoardFromServer(this.boardDir);
                    }
                } else {
                    // Sync aborted/failed. Load from cache so the user's offline changes are visible.
                    this.updateUIStatus("Sync Error");
                    if (this.boardDir) {
                        await this.loadBoardFromCache(this.boardDir);
                    }
                }
            } else {
                this.updateUIStatus();
                if (this.boardDir) {
                    await this.loadBoardFromCache(this.boardDir);
                }
            }
        } catch (e) {
            console.error("OfflineSyncManager initialization failed", e);
        }
    }

    openDatabase() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('boards')) {
                    db.createObjectStore('boards', { keyPath: 'board_dir' });
                }
                if (!db.objectStoreNames.contains('cards')) {
                    db.createObjectStore('cards', { keyPath: 'id' });
                }
                if (!db.objectStoreNames.contains('sync_queue')) {
                    db.createObjectStore('sync_queue', { keyPath: 'id', autoIncrement: true });
                }
            };
            request.onsuccess = (e) => resolve(e.target.result);
            request.onerror = (e) => reject(e.target.error);
        });
    }

    setupNetworkListeners() {
        window.addEventListener('online', async () => {
            this.isOnline = true;
            this.updateUIStatus();
            const syncSuccess = await this.syncQueue();
            if (syncSuccess && this.boardDir) {
                await this.syncBoardFromServer(this.boardDir);
            }
        });

        window.addEventListener('offline', () => {
            this.isOnline = false;
            this.updateUIStatus();
        });
    }

    // Database helper methods
    async getFromStore(storeName, key) {
        if (!this.db) await this.dbOpened;
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(storeName, 'readonly');
            const store = tx.objectStore(storeName);
            const req = store.get(key);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async saveToStore(storeName, item) {
        if (!this.db) await this.dbOpened;
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(storeName, 'readwrite');
            const store = tx.objectStore(storeName);
            const req = store.put(item);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async deleteFromStore(storeName, key) {
        if (!this.db) await this.dbOpened;
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(storeName, 'readwrite');
            const store = tx.objectStore(storeName);
            const req = store.delete(key);
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
        });
    }

    async getAllFromStore(storeName) {
        if (!this.db) await this.dbOpened;
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(storeName, 'readonly');
            const store = tx.objectStore(storeName);
            const req = store.getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    // Complete Board Sync logic
    async syncBoardFromServer(boardDir) {
        if (!this.isOnline) return;
        try {
            const response = await originalFetch(`/api/board/data/${boardDir}`);
            if (response.ok) {
                const data = await response.json();
                
                // Save board configuration
                await this.saveToStore('boards', {
                    board_dir: boardDir,
                    board_name: data.board_name,
                    board_meta: data.board_meta,
                    lists: data.lists.map(l => ({
                        dir: l.dir,
                        name: l.name,
                        meta: l.meta,
                        card_filenames: l.cards.map(c => c.filename)
                    })),
                    workstreams: data.workstreams,
                    milestones: data.milestones,
                    global_tags: data.global_tags,
                    last_updated: Date.now()
                });

                // Cache individual cards
                for (const list of data.lists) {
                    for (const card of list.cards) {
                        let cardId = card.id ? String(card.id).trim() : '';
                        if (!cardId) {
                            if (card.filename && card.filename.includes('-')) {
                                cardId = card.filename.split('-').pop().replace('.md', '');
                            } else {
                                cardId = 'gen-' + Math.random().toString(36).substr(2, 9);
                            }
                        }
                        const meta = card.meta || {};
                        await this.saveToStore('cards', {
                            id: cardId,
                            board_dir: boardDir,
                            list_dir: list.dir,
                            filename: card.filename,
                            title: card.title,
                            content: card.content || '',
                            description: card.description || meta.description || '',
                            deadline: card.deadline || meta.deadline || '',
                            progress: parseInt(card.progress !== undefined ? card.progress : meta.progress) || 0,
                            labels: (function() {
                                let val = card.labels || meta.labels || [];
                                if (typeof val === 'string') {
                                    try { val = JSON.parse(val); } catch(e) { val = []; }
                                }
                                return Array.isArray(val) ? val : [];
                            })(),
                            start_date: card.start_date || meta.start_date || '',
                            duration: card.duration || meta.duration || '',
                            delay: card.delay || meta.delay || '0d',
                            workstream_id: card.workstream_id || meta.workstream_id || '0',
                            depends_on: meta.depends_on || [],
                            order: card.order !== undefined ? card.order : (meta.order !== undefined ? meta.order : 0)
                        });
                    }
                }
                
                console.log(`Board ${boardDir} synced from server.`);
            }
        } catch (e) {
            console.error("Failed to sync board from server", e);
            this.isOnline = false;
            this.updateUIStatus();
            this.loadBoardFromCache(boardDir);
        }
    }

    // Render Cache fallback to DOM
    async loadBoardFromCache(boardDir) {
        const board = await this.getFromStore('boards', boardDir);
        if (!board) {
            console.warn("No offline cache found for this board.");
            return;
        }
        
        console.log("Loading board from offline cache...", board);
        // Build rendering of lists and cards on page
        this.renderBoardDOM(board);
    }

    async renderBoardDOM(board) {
        const canvas = document.getElementById('canvas');
        if (!canvas) return;

        // Clear existing canvas cards/lists, keeping dependency lines svg and add list wrapper
        const svg = document.getElementById('dependency-lines');
        const addListWrapper = document.getElementById('add-list-wrapper');
        
        canvas.innerHTML = '';
        if (svg) canvas.appendChild(svg);

        // Fetch all cards for lists
        const allCards = await this.getAllFromStore('cards');
        const boardCards = allCards.filter(c => c.board_dir === board.board_dir);

        // Create lists
        board.lists.forEach(l => {
            const listCards = boardCards.filter(c => c.list_dir === l.dir);
            
            // Sort cards by their position in l.card_filenames
            const orderMap = {};
            if (l.card_filenames) {
                l.card_filenames.forEach((fname, idx) => {
                    orderMap[fname] = idx;
                });
            }
            listCards.sort((a, b) => {
                const idxA = orderMap[a.filename] !== undefined ? orderMap[a.filename] : 9999;
                const idxB = orderMap[b.filename] !== undefined ? orderMap[b.filename] : 9999;
                if (idxA !== idxB) return idxA - idxB;
                const orderA = a.order !== undefined ? a.order : 0;
                const orderB = b.order !== undefined ? b.order : 0;
                return orderA - orderB;
            });

            const listHtml = this.buildListHTML(l, listCards, board.board_dir);
            canvas.insertAdjacentHTML('beforeend', listHtml);
        });

        if (addListWrapper) canvas.appendChild(addListWrapper);

        // Reinitialize interactive components (SortableJS, Drag and drop, Event handlers)
        if (window.initBoardInteractivity) {
            window.initBoardInteractivity();
        }
    }

    buildListHTML(list, cards, boardDir) {
        const isCollapsed = list.meta.collapsed;
        const color = list.meta.color || '';
        
        let cardListHtml = '';
        cards.forEach(c => {
            const p = parseInt(c.progress) || 0;
            const percentageClass = p <= 25 ? 'p-low' : (p <= 50 ? 'p-med' : (p <= 75 ? 'p-high' : 'p-done'));
            
            const labelsHtml = (c.labels || []).map(labelId => `
                <div class="tag-pill js-tag-pill" data-tag-id="${labelId}"
                     style="height: 16px; min-width: 30px; padding: 2px 8px; border-radius: 4px; background: #eee; font-size: 10px; font-weight: bold; color: white; text-shadow: 0px 1px 1px rgba(0,0,0,0.3); white-space: nowrap;">
                </div>
            `).join('');

            const deadlineHtml = c.deadline ? `
                <div class="badge" style="height: 16px; min-width: 30px; padding: 2px 8px; border-radius: 4px; background: #ababab; font-size: 10px; font-weight: bold; color: white; text-shadow: 0px 1px 1px rgba(0,0,0,0.3); white-space: nowrap;">📅 ${c.deadline}</div>
            ` : '';

            cardListHtml += `
                <div class="card" 
                     id="card-${c.id}" 
                     data-file="${c.filename}" 
                     data-id="${c.id}" 
                     data-title="${c.title}"
                     data-labels="${c.labels.join(',')}"
                     data-deps="${(c.depends_on || []).join(',')}"
                     data-start-date="${c.start_date}"
                     data-deadline="${c.deadline}"
                     data-duration="${c.duration || '0d'}"
                     data-progress="${c.progress}"
                     data-workstream-id="${c.workstream_id}"
                     data-list-dir="${list.dir}"
                     ondragover="allowDrop(event)" 
                     ondrop="dropLink(event)"
                     onclick="editCard('${boardDir}', '${list.dir}', '${c.filename}', '${c.id}')">
                     
                    <div class="card-header-top" style="display: flex; align-items: center; gap: 6px; margin-bottom: 4px; min-height: 20px;">
                        <span class="drag-handle" style="cursor: grab; color: var(--muted); font-weight: bold; user-select: none; font-size: 1.1em; line-height: 1; padding: 0 2px; flex-shrink: 0;">⠿</span>
                        <strong class="card-title-text" style="font-size: 0.95em; line-height: 1.25; word-break: break-word; color: var(--text); flex: 1; min-width: 0;">${c.title}</strong>
                        <span class="card-id" style="margin-left: auto; flex-shrink: 0;">#${c.id}</span>
                    </div>
                    <div class="ql-snow-view card-content-snippet" style="font-size: 0.85em; color: var(--muted); pointer-events: none; margin-top: 2px;">
                        ${c.content}
                    </div>
                    <div class="card-labels-footer" style="display:flex; gap:5px; flex-wrap:wrap; margin-top:auto; position: absolute; bottom: 5px; align-items: center;">
                        <span class="percentage-badge ${percentageClass}" style="font-size: 0.7rem; font-weight: bold; padding: 1px 4px; border-radius: 3px; border: 1px solid var(--border); background: #f8f9fa; flex-shrink: 0; height: 16px; line-height: 14px; box-sizing: border-box; display: inline-flex; align-items: center;">
                            ${p}%
                        </span>
                        ${deadlineHtml}
                        ${labelsHtml}
                    </div>
                    <div class="link-anchor" draggable="true" ondragstart="startLinkDrag(event, '${c.id}')">⚓</div>
                </div>
            `;
        });

        const lGrid = list.meta && list.meta.grid ? list.meta.grid : null;
        const gridStyle = lGrid
            ? `--grid-col: ${lGrid.col || 'auto'}; --grid-row: ${lGrid.row || 'auto'}; --grid-col-span: ${lGrid.col_span || 2}; --grid-row-span: ${lGrid.row_span || 1};`
            : '';

        return `
            <div class="list ${isCollapsed ? 'collapsed' : ''} ${color ? 'has-color' : ''}" 
                 style="--list-color: ${color || 'transparent'}; background-color: ${color || 'var(--list-bg)'}; ${gridStyle}"
                 data-order="${list.meta.order || 0}" 
                 data-grid-col="${lGrid ? (lGrid.col || '') : ''}"
                 data-grid-row="${lGrid ? (lGrid.row || '') : ''}"
                 data-grid-col-span="${lGrid ? (lGrid.col_span || '') : ''}"
                 data-grid-row-span="${lGrid ? (lGrid.row_span || '') : ''}"
                 id="list-${list.dir}">
                <div class="list-h">
                    <div class="list-header-wrapper">
                        <div class="expanded-header-content" style="display: ${isCollapsed ? 'none' : 'flex'}; justify-content: space-between; align-items: center; width: 100%;">
                            <div class="header-main-info" style="display: flex; align-items: center; gap: 5px; overflow: hidden;">
                                <span class="list-drag-handle" style="cursor: grab; color: var(--muted); font-weight: bold; user-select: none; padding-right: 5px;">⠿</span>
                                <span contenteditable="true" 
                                      class="list-title-editable"
                                      onblur="saveInlineRename(this, '${list.dir}', '${list.name}')"
                                      onkeydown="if(event.key==='Enter'){event.preventDefault();this.blur();}"
                                      style="cursor: text; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: inline-block; min-width: 50px;">
                                    ${list.name}
                                </span>
                                <span class="card-count" style="font-size: 0.8em; color: var(--muted); font-weight: bold; margin-left: 5px; flex-shrink: 0; background: rgba(0,0,0,0.05); padding: 2px 6px; border-radius: 10px;">
                                    ${cards.length}
                                </span>
                            </div>
                            <div class="header-actions" style="display: flex; gap: 5px; flex-shrink: 0;">
                                <button class="list-btn toggle-maximize-btn" onclick="toggleMaximizeList('${list.dir}')" title="Maximize / Restore List (←/→ to switch, Esc to exit)">⛶</button>
                                <button class="list-btn toggle-collapse-btn" onclick="toggleCollapse('${list.dir}')" title="Toggle Collapse">⇲</button>
                                <button onclick="toggleMenu(event, '${list.dir}')" class="list-btn menu-trigger-btn">•••</button>
                            </div>
                        </div>

                        <div class="collapsed-header-content" style="display: ${isCollapsed ? 'flex' : 'none'}; flex-direction: column; align-items: center; width: 100%;">
                            <button class="list-btn toggle-collapse-btn" onclick="toggleCollapse('${list.dir}')" title="Expand list" style="margin-bottom: 10px;">⇲</button>
                            <span class="vertical-list-title" onclick="toggleCollapse('${list.dir}')" style="writing-mode: vertical-rl; text-orientation: mixed; transform: rotate(180deg); font-weight: bold; cursor: pointer; white-space: nowrap;">
                                ${list.name} (${cards.length})
                            </span>
                        </div>

                        <div class="list-menu" id="menu-${list.dir}">
                            <div style="font-size: 0.8em; font-weight: bold; margin-bottom: 8px; color: #5e6c84;">List Actions</div>
                            <button onclick="this.closest('.list').querySelector('.list-title-editable').focus()" style="width: 100%; text-align: left; background: none; border: none; padding: 5px 0; cursor: pointer; font-size: 0.9em;">Rename list...</button>
                            <hr style="margin: 10px 0;">
                            <div style="font-size: 0.75em; margin-bottom: 5px; color: var(--muted);">Theme Colors:</div>
                            <div class="color-grid">
                                ${['#ffffff', '#f4f5f7', '#b3d9ff', '#b3f2ff', '#ccffeb', '#b3ffb3', '#ffffb3', '#fbe7c6', '#ffd9b3', '#ffb3b3', '#e6ccff', '#d3d4d5'].map(c => `
                                    <div class="color-swatch" style="background: ${c};" onclick="setListColor('${list.dir}', '${c}')" title="${c}"></div>
                                `).join('')}
                            </div>
                            <div style="font-size: 0.75em; margin-bottom: 5px; color: var(--muted);">Standard Colors:</div>
                            <div class="color-grid">
                                ${['#0079bf', '#00c2e0', '#51e898', '#61bd4f', '#f2d600', '#ff9f1a', '#eb5a46', '#c377e0', '#ff78cb', '#344563'].map(c => `
                                    <div class="color-swatch" style="background: ${c};" onclick="setListColor('${list.dir}', '${c}')" title="${c}"></div>
                                `).join('')}
                            </div>
                            <div style="margin-top: 10px; display: flex; align-items: center; gap: 8px;">
                                <input type="color" id="custom-color-${list.dir}" value="#e9ecef" style="width: 28px; height: 28px; padding: 0; border: 1px solid var(--border); border-radius: 4px; cursor: pointer;">
                                <button onclick="setListColor('${list.dir}', document.getElementById('custom-color-${list.dir}').value)" style="flex-grow: 1; border: 1px solid var(--border); background: var(--bg); padding: 4px; border-radius: 4px; cursor: pointer; font-size: 0.8em; color: var(--text);">Apply Custom Color</button>
                            </div>
                            <button onclick="setListColor('${list.dir}', null)" style="width:100%; margin-top:15px; border:none; background:none; color:#eb5a46; cursor:pointer; text-align:left; font-size:0.85em;">✕ Remove color</button>
                            <hr style="margin: 10px 0;">
                            <button onclick="bulkListAction('archive_cards', '${list.dir}')" style="width:100%; text-align:left; background:none; border:none; padding:5px 0; cursor:pointer; font-size:0.9em;">📦 Archive all cards</button>
                            <button onclick="bulkListAction('archive_list', '${list.dir}')" style="width:100%; text-align:left; background:none; border:none; padding:5px 0; cursor:pointer; font-size:0.9em;">🗄️ Archive list & cards</button>
                            <button onclick="bulkListAction('delete_cards', '${list.dir}')" style="width:100%; text-align:left; background:none; border:none; padding:5px 0; cursor:pointer; font-size:0.9em; color:#eb5a46;">🗑️ Delete all cards</button>
                            <button onclick="bulkListAction('delete_list', '${list.dir}')" style="width:100%; text-align:left; background:none; border:none; padding:5px 0; cursor:pointer; font-size:0.9em; color:#eb5a46;">🔥 Delete list permanently</button>
                        </div>
                    </div>
                </div>
                <div class="list-content-wrapper" style="display: ${isCollapsed ? 'none' : 'flex'}; flex-direction: column; flex: 1; min-height: 0; position: relative;">
                    ${list.meta && list.meta.description ? `<div class="list-empty-description" style="display: ${cards.length === 0 ? 'block' : 'none'};">${String(list.meta.description).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>` : ''}
                    <div class="card-slot" data-list="${list.dir}">
                        ${cardListHtml}
                    </div>
                    <button class="add-card-btn" style="width:100%; padding:10px; border:none; cursor:pointer; background:transparent; color:var(--muted);" onclick="showForm('${list.dir}')">+ New Card</button>
                </div>
                <div class="list-resize-handle" data-list-dir="${list.dir}" title="Drag to resize width & height"></div>
            </div>
        `;
    }

    // Intercept outbound Fetch requests
    setupFetchInterceptor() {
        const self = this;
        window.originalFetch = window.fetch;

        window.fetch = async function(resource, init) {
            const urlString = typeof resource === 'string' ? resource : resource.url;
            const url = new URL(urlString, window.location.origin);
            const method = init && init.method ? init.method.toUpperCase() : 'GET';

            const hasPending = await self.hasPendingSyncItems();
            const shouldServeFromCache = !self.isOnline || hasPending;

            // Intercept Card Get API call
            if (shouldServeFromCache && method === 'GET' && url.pathname.startsWith('/api/card/get/')) {
                const parts = url.pathname.split('/');
                const filename = decodeURIComponent(parts.pop());
                
                try {
                    const allCards = await self.getAllFromStore('cards');
                    const cachedCard = allCards.find(c => c.filename === filename);
                    if (cachedCard) {
                        // Return mocked Response from Cache
                        // Format dependencies to display objects
                        const depsDisplay = (cachedCard.depends_on || []).map(depId => {
                            const depCard = allCards.find(c => String(c.id) === String(depId));
                            return { id: depId, name: depCard ? depCard.title : depId };
                        });

                        const payload = {
                            title: cachedCard.title,
                            content: cachedCard.content,
                            deadline: cachedCard.deadline,
                            depends_on: depsDisplay,
                            progress: cachedCard.progress,
                            labels: cachedCard.labels,
                            start_date: cachedCard.start_date,
                            duration: cachedCard.duration,
                            delay: cachedCard.delay,
                            workstream_id: cachedCard.workstream_id
                        };
                        
                        return new Response(JSON.stringify(payload), {
                            status: 200,
                            headers: { 'Content-Type': 'application/json' }
                        });
                    }
                } catch (e) {
                    console.error("Failed to serve card get from cache", e);
                }
            }

            // Intercept Milestones/Workstreams/Tags Load
            if (shouldServeFromCache && method === 'GET') {
                if (self.boardDir) {
                    if (url.pathname.startsWith(`/api/workstreams/load/${self.boardDir}`)) {
                        const cachedBoard = await self.getFromStore('boards', self.boardDir);
                        if (cachedBoard) {
                            return new Response(JSON.stringify({ streams: cachedBoard.workstreams || [] }), {
                                status: 200,
                                headers: { 'Content-Type': 'application/json' }
                            });
                        }
                    }
                    if (url.pathname.startsWith(`/api/milestones/load/${self.boardDir}`)) {
                        const cachedBoard = await self.getFromStore('boards', self.boardDir);
                        if (cachedBoard) {
                            return new Response(JSON.stringify({ milestones: cachedBoard.milestones || [] }), {
                                status: 200,
                                headers: { 'Content-Type': 'application/json' }
                            });
                        }
                    }
                }
                if (url.pathname.startsWith('/api/tags/get')) {
                    let cachedBoard = null;
                    if (self.boardDir) {
                        cachedBoard = await self.getFromStore('boards', self.boardDir);
                    }
                    if (cachedBoard && cachedBoard.global_tags) {
                        return new Response(JSON.stringify(cachedBoard.global_tags), {
                            status: 200,
                            headers: { 'Content-Type': 'application/json' }
                        });
                    }
                    // Fallback: If we don't have board-specific tags, try to find any cached board that has tags
                    const allBoards = await self.getAllFromStore('boards');
                    const boardWithTags = allBoards.find(b => b.global_tags && Object.keys(b.global_tags).length > 0);
                    if (boardWithTags) {
                        return new Response(JSON.stringify(boardWithTags.global_tags), {
                            status: 200,
                            headers: { 'Content-Type': 'application/json' }
                        });
                    }
                    // Offline fallback: return empty categories structure directly without network requests
                    return new Response(JSON.stringify({ categories: [] }), {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' }
                    });
                }
            }

            // Intercept Write Mutations
            const isMutation = method === 'POST' && (
                url.pathname.startsWith('/api/card/create') ||
                url.pathname.startsWith('/api/card/update') ||
                url.pathname.startsWith('/api/card/archive') ||
                url.pathname.startsWith('/api/delete_card') ||
                url.pathname.startsWith('/api/card/add-dependency') ||
                url.pathname.startsWith('/api/card/remove-dependency') ||
                url.pathname.startsWith('/api/list/create') ||
                url.pathname.startsWith('/api/list/rename') ||
                url.pathname.startsWith('/api/list/update-meta') ||
                url.pathname.startsWith('/api/lists/reorder') ||
                url.pathname.startsWith('/api/lists/update-grid') ||
                url.pathname.startsWith('/api/list/bulk_action') ||
                url.pathname.startsWith('/api/move') ||
                url.pathname.startsWith('/api/tags/save') ||
                url.pathname.startsWith('/api/tags/save_order') ||
                url.pathname.startsWith('/api/workstreams/save/') ||
                url.pathname.startsWith('/api/milestones/save/') ||
                url.pathname.startsWith('/api/card/update_roadmap/') ||
                url.pathname.startsWith('/api/board/settings')
            );

            if (isMutation) {
                let bodyData = null;
                if (init && init.body) {
                    if (init.body instanceof FormData) {
                        bodyData = {};
                        for (let [key, value] of init.body.entries()) {
                            bodyData[key] = value;
                        }
                    } else if (typeof init.body === 'string') {
                        try {
                            bodyData = JSON.parse(init.body);
                        } catch (e) {
                            bodyData = init.body;
                        }
                    }
                }

                // If online, perform the actual fetch and write to cache on success
                if (self.isOnline && !(await self.hasPendingSyncItems())) {
                    try {
                        const response = await originalFetch(resource, init);
                        if (response.ok) {
                            let mutationData = bodyData;
                            if (url.pathname.startsWith('/api/card/create')) {
                                const responseClone = response.clone();
                                try {
                                    const resData = await responseClone.json();
                                    if (resData && resData.id) {
                                        mutationData = { ...bodyData, id: String(resData.id).trim(), filename: resData.filename };
                                    }
                                } catch (e) {
                                    console.error("Failed to parse create response", e);
                                }
                            } else if (url.pathname.startsWith('/api/list/create')) {
                                const responseClone = response.clone();
                                try {
                                    const resData = await responseClone.json();
                                    if (resData && resData.id) {
                                        mutationData = { ...bodyData, id: String(resData.id).trim(), list_dir: resData.list_dir };
                                    }
                                } catch (e) {
                                    console.error("Failed to parse create response", e);
                                }
                            }
                            await self.applyMutationLocally(url.pathname, mutationData, false);
                            return response;
                        }
                    } catch (e) {
                        console.warn("API write failed online, queuing for offline retry.", e);
                    }
                }

                // Offline mode: Queue operation and update local IndexedDB optimistically
                console.log(`Queueing mutation offline: ${url.pathname}`, bodyData);
                
                // Assign a temporary client UUID if creating a card/list offline
                if (url.pathname.startsWith('/api/card/create') && (!bodyData.id || bodyData.id === '')) {
                    bodyData.id = 'client-' + Math.random().toString(36).substr(2, 9);
                } else if (url.pathname.startsWith('/api/list/create') && (!bodyData.id || bodyData.id === '')) {
                    bodyData.id = 'cli_' + Math.random().toString(36).substr(2, 9);
                }

                await self.saveToStore('sync_queue', {
                    url: url.pathname,
                    method: method,
                    body: bodyData,
                    timestamp: Date.now()
                });

                // Apply locally to IndexedDB so UI updates are persistent offline (force render)
                await self.applyMutationLocally(url.pathname, bodyData, true);
                
                self.updateUIStatus();

                // Return mock JSON response to satisfy frontend client call
                return new Response(JSON.stringify({ status: "ok", message: "Queued offline", id: bodyData.id }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' }
                });
            }

            try {
                return await originalFetch(resource, init);
            } catch (err) {
                // If a network fetch fails, transition to offline status dynamically
                if (self.isOnline) {
                    console.warn("Network request failed, transitioning to offline status.", err);
                    self.isOnline = false;
                    self.updateUIStatus();
                    
                    // If this was a GET request for a card, try to serve it from cache immediately
                    if (method === 'GET' && url.pathname.startsWith('/api/card/get/')) {
                        const parts = url.pathname.split('/');
                        const filename = decodeURIComponent(parts.pop());
                        const allCards = await self.getAllFromStore('cards');
                        const cachedCard = allCards.find(c => c.filename === filename);
                        if (cachedCard) {
                            const depsDisplay = (cachedCard.depends_on || []).map(depId => {
                                const depCard = allCards.find(c => String(c.id) === String(depId));
                                return { id: depId, name: depCard ? depCard.title : depId };
                            });
                            return new Response(JSON.stringify({
                                title: cachedCard.title,
                                content: cachedCard.content,
                                deadline: cachedCard.deadline,
                                depends_on: depsDisplay,
                                progress: cachedCard.progress,
                                labels: cachedCard.labels,
                                start_date: cachedCard.start_date,
                                duration: cachedCard.duration,
                                delay: cachedCard.delay,
                                workstream_id: cachedCard.workstream_id
                            }), {
                                status: 200,
                                headers: { 'Content-Type': 'application/json' }
                            });
                        }
                    }
                }
                throw err;
            }
        };
    }

    // Apply client mutations locally to IndexedDB store
    async applyMutationLocally(path, data, forceRender = false) {
        if (!this.boardDir) return;
        
        const board = await this.getFromStore('boards', this.boardDir);
        if (!board) return;

        if (path.startsWith('/api/card/create')) {
            const finalId = data.id || 'client-' + Math.random().toString(36).substr(2, 9);
            const safeTitle = (data.title || 'Untitled').replace(/ /g, '-').replace(/[^a-zA-Z0-9-]/g, '_');
            const filename = data.filename || `${safeTitle}-${finalId}.md`;

            const list = board.lists.find(l => l.dir === data.list_dir);
            const orderVal = data.order !== undefined ? data.order : (list && list.card_filenames ? list.card_filenames.length : 0);

            const card = {
                id: finalId,
                board_dir: this.boardDir,
                list_dir: data.list_dir,
                filename: filename,
                title: data.title,
                content: data.content || '',
                description: data.description || '',
                deadline: data.deadline || '',
                progress: data.progress || 0,
                labels: typeof data.labels === 'string' ? JSON.parse(data.labels || '[]') : (data.labels || []),
                start_date: data.start_date || '',
                duration: data.duration || '',
                delay: data.delay || '0d',
                workstream_id: data.workstream_id || '0',
                depends_on: [],
                order: orderVal
            };

            await this.saveToStore('cards', card);

            // Update board lists structure
            if (list) {
                if (!list.card_filenames) list.card_filenames = [];
                list.card_filenames.push(filename);
                await this.saveToStore('boards', board);
            }
        } 
        
        else if (path.startsWith('/api/card/update')) {
            const allCards = await this.getAllFromStore('cards');
            const card = allCards.find(c => c.filename === data.filename);

            if (card) {
                card.title = data.title;
                card.content = data.content || '';
                card.deadline = data.deadline || '';
                card.progress = data.progress || 0;
                card.start_date = data.start_date || '';
                card.duration = data.duration || '';
                card.delay = data.delay || '0d';
                card.workstream_id = data.workstream_id || '0';
                card.labels = typeof data.labels === 'string' ? JSON.parse(data.labels || '[]') : (data.labels || []);
                
                await this.saveToStore('cards', card);
            }
        }

        else if (path.startsWith('/api/move')) {
            // Re-order local card lists
            const { old_list, new_list, file, old_list_sequence, new_list_sequence } = data;
            
            // Move card to new list directory
            const allCards = await this.getAllFromStore('cards');
            const card = allCards.find(c => c.filename === file);
            if (card && old_list !== new_list) {
                card.list_dir = new_list;
                await this.saveToStore('cards', card);
            }

            // Save order of lists in board
            const oList = board.lists.find(l => l.dir === old_list);
            if (oList) oList.card_filenames = old_list_sequence;

            const nList = board.lists.find(l => l.dir === new_list);
            if (nList) nList.card_filenames = new_list_sequence;

            await this.saveToStore('boards', board);
        }

        else if (path.startsWith('/api/delete_card')) {
            const filename = data.filename;
            const allCards = await this.getAllFromStore('cards');
            const card = allCards.find(c => c.filename === filename);
            if (card) {
                await this.deleteFromStore('cards', card.id);
            }

            const list = board.lists.find(l => l.dir === data.list);
            if (list && list.card_filenames) {
                list.card_filenames = list.card_filenames.filter(f => f !== filename);
                await this.saveToStore('boards', board);
            }
        }

        else if (path.startsWith('/api/list/create')) {
            const listId = data.id || Math.random().toString(36).substr(2, 4);
            const safeName = data.name.replace(/ /g, '-').replace(/[^a-zA-Z0-9-]/g, '_');
            const listDir = data.list_dir || `${safeName}-${listId}`;

            board.lists.push({
                dir: listDir,
                name: data.name,
                meta: {
                    id: listId,
                    title: data.name,
                    order: board.lists.length,
                    color: '#ffffff',
                    collapsed: false
                },
                card_filenames: []
            });

            await this.saveToStore('boards', board);
        }

        else if (path.startsWith('/api/list/rename')) {
            const list = board.lists.find(l => l.dir === data.old_dir);
            if (list) {
                list.name = data.new_name;
                list.meta.title = data.new_name;
                await this.saveToStore('boards', board);
            }
        }

        else if (path.startsWith('/api/list/update-meta')) {
            const list = board.lists.find(l => l.dir === data.list_dir);
            if (list) {
                list.meta = { ...list.meta, ...data.updates };
                await this.saveToStore('boards', board);
            }
        }

        else if (path.startsWith('/api/lists/reorder')) {
            const newOrder = data.new_order;
            board.lists.forEach(l => {
                const orderItem = newOrder.find(o => o.dir === l.dir);
                if (orderItem) {
                    l.meta.order = orderItem.order;
                }
            });
            board.lists.sort((a, b) => (a.meta.order || 0) - (b.meta.order || 0));
            await this.saveToStore('boards', board);
        }

        else if (path.startsWith('/api/lists/update-grid')) {
            const updates = data.lists || [];
            board.lists.forEach(l => {
                const item = updates.find(u => u.dir === l.dir);
                if (item && item.grid) {
                    l.meta.grid = item.grid;
                }
            });
            await this.saveToStore('boards', board);
        }

        else if (path.startsWith('/api/tags/save')) {
            board.global_tags = data;
            await this.saveToStore('boards', board);
        }

        else if (path.startsWith('/api/workstreams/save/')) {
            board.workstreams = data.streams;
            await this.saveToStore('boards', board);
        }

        else if (path.startsWith('/api/milestones/save/')) {
            board.milestones = data.milestones;
            await this.saveToStore('boards', board);
        }

        else if (path.startsWith('/api/card/update_roadmap/')) {
            const parts = path.split('/');
            const cardId = parts.pop();
            const allCards = await this.getAllFromStore('cards');
            const card = allCards.find(c => String(c.id) === String(cardId));
            if (card) {
                if (data.start_date) card.start_date = data.start_date;
                if (data.deadline) card.deadline = data.deadline;
                if (data.workstream_id) card.workstream_id = data.workstream_id;
                await this.saveToStore('cards', card);
            }
        }

        else if (path.startsWith('/api/board/settings')) {
            if (!board.board_meta) board.board_meta = {};
            board.board_meta.settings = { ...(board.board_meta.settings || {}), ...(data.settings || {}) };
            await this.saveToStore('boards', board);
        }

        // Render optimistic update locally if we are offline or if forced
        if (!this.isOnline || forceRender) {
            this.renderBoardDOM(board);
        }
    }

    // Form interception has been removed to avoid duplicate form submission hooks

    // Replay Queue to Server when back online
    async hasPendingSyncItems() {
        const queue = await this.getAllFromStore('sync_queue');
        return queue.length > 0;
    }

    async syncQueue() {
        if (this.isSyncing) return false;
        
        const queue = await this.getAllFromStore('sync_queue');
        if (queue.length === 0) {
            this.isSyncing = false;
            this.updateUIStatus();
            return true;
        }

        this.isSyncing = true;
        console.log(`Replaying sync queue containing ${queue.length} items...`);
        this.showProgressIndicator(0, queue.length);

        for (let i = 0; i < queue.length; i++) {
            const item = queue[i];
            this.showProgressIndicator(i + 1, queue.length, `Syncing item ${i + 1} of ${queue.length}...`);
            
            try {
                const init = {
                    method: item.method,
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json'
                    },
                    body: JSON.stringify(item.body)
                };

                const response = await originalFetch(item.url, init);
                if (response.ok || response.status === 404) {
                    if (response.status === 404) {
                        console.warn(`Resource not found (404) for queued item ${item.url}. Skipping to avoid getting stuck.`);
                    }
                    // Success or missing! Remove from offline queue database store
                    await this.deleteFromStore('sync_queue', item.id);
                } else {
                    // Stop sync if the server rejects a request to avoid data loss
                    console.error(`Sync aborted: Server returned ${response.status} for ${item.url}`, response);
                    this.isSyncing = false;
                    this.hideProgressIndicator();
                    this.updateUIStatus("Sync Error");
                    return false;
                }
            } catch (err) {
                console.error(`Network error replaying queued item ${item.id}`, err);
                this.isOnline = false;
                this.isSyncing = false;
                this.hideProgressIndicator();
                this.updateUIStatus();
                if (this.boardDir) {
                    this.loadBoardFromCache(this.boardDir);
                }
                return false;
            }
        }

        console.log("Synchronization complete.");
        this.isSyncing = false;
        this.hideProgressIndicator();
        this.updateUIStatus();
        
        // Full page reload after sync is fully done to pull latest server-rendered layout
        window.location.reload();
        return true;
    }

    // Inline sync progress UI
    setupUI() {
        const header = document.querySelector('.header');
        if (!header) return;

        // Check if indicator container already exists
        let container = document.getElementById('pwa-sync-status-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'pwa-sync-status-container';
            container.style.cssText = 'display: flex; align-items: center; gap: 8px; font-size: 0.85em; font-weight: bold; flex-shrink: 0;';
            
            // Insert status container in the middle of header (before search box container)
            const searchBox = header.querySelector('div[style*="width: 460px"]')?.parentElement;
            if (searchBox) {
                header.insertBefore(container, searchBox);
            } else {
                header.appendChild(container);
            }
        }

        this.updateUIStatus();
    }

    async updateUIStatus(customMsg) {
        const container = document.getElementById('pwa-sync-status-container');
        if (!container) return;

        const queueLength = await this.hasPendingSyncItems() ? (await this.getAllFromStore('sync_queue')).length : 0;
        
        let color = '#28a745'; // Green
        let statusText = 'Online';
        let icon = '🟢';

        if (!this.isOnline) {
            color = '#fd7e14'; // Orange
            statusText = 'Offline Mode';
            icon = '📴';
        }

        if (queueLength > 0) {
            statusText = `${statusText} (${queueLength} pending updates)`;
            icon = '⏳';
        }

        if (customMsg) {
            statusText = customMsg;
        }

        container.innerHTML = `
            <span style="color: ${color}; display: flex; align-items: center; gap: 5px;">
                <span>${icon}</span>
                <span>${statusText}</span>
            </span>
        `;
    }

    showProgressIndicator(current, total, message = 'Syncing updates...') {
        const container = document.getElementById('pwa-sync-status-container');
        if (!container) return;

        const percentage = Math.round((current / total) * 100);
        
        container.innerHTML = `
            <div style="display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 150px;">
                <span style="color: #007bff; display: flex; align-items: center; gap: 5px; font-size: 0.9em;">
                    <span>⚡</span>
                    <span>${message} (${percentage}%)</span>
                </span>
                <div style="width: 100%; height: 4px; background: #DEE2E6; border-radius: 2px; overflow: hidden;">
                    <div style="width: ${percentage}%; height: 100%; background: #007bff; transition: width 0.1s ease;"></div>
                </div>
            </div>
        `;
    }

    hideProgressIndicator() {
        this.updateUIStatus();
    }
}

// Instantiate PWA offline manager on global namespace
window.addEventListener('DOMContentLoaded', () => {
    window.offlineSyncManager = new OfflineSyncManager();
});
