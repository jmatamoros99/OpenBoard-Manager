// mobileNavigation.js - Smooth lane swipe & mobile lane navigator
(function() {
    let currentLaneIndex = 0;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;
    let isSwiping = false;

    function isMobile() {
        return window.innerWidth <= 768;
    }

    function getLanes() {
        const canvas = document.getElementById('canvas');
        if (!canvas) return [];
        return Array.from(canvas.querySelectorAll('.list:not([style*="display: none"]), #add-list-wrapper'));
    }

    function getCurrentLaneIndex() {
        const canvas = document.getElementById('canvas');
        const lanes = getLanes();
        if (!canvas || lanes.length === 0) return 0;

        const canvasCenter = canvas.scrollLeft + canvas.clientWidth / 2;
        let closestIdx = 0;
        let closestDist = Infinity;

        lanes.forEach((lane, idx) => {
            const laneCenter = lane.offsetLeft + lane.offsetWidth / 2;
            const dist = Math.abs(canvasCenter - laneCenter);
            if (dist < closestDist) {
                closestDist = dist;
                closestIdx = idx;
            }
        });
        return closestIdx;
    }

    function scrollToLane(index) {
        const canvas = document.getElementById('canvas');
        const lanes = getLanes();
        if (!canvas || lanes.length === 0) return;

        const clampedIndex = Math.max(0, Math.min(index, lanes.length - 1));
        currentLaneIndex = clampedIndex;
        const targetLane = lanes[clampedIndex];
        
        const targetScroll = targetLane.offsetLeft - (canvas.clientWidth - targetLane.offsetWidth) / 2;
        canvas.scrollTo({
            left: Math.max(0, targetScroll),
            behavior: 'smooth'
        });
        updateIndicator(clampedIndex);
    }

    function updateIndicator(index) {
        const label = document.getElementById('mobile-lane-label');
        const prevBtn = document.getElementById('mobile-lane-prev');
        const nextBtn = document.getElementById('mobile-lane-next');
        const lanes = getLanes();
        if (!label || lanes.length === 0) return;

        const curIdx = index !== undefined ? index : getCurrentLaneIndex();
        currentLaneIndex = curIdx;
        const lane = lanes[curIdx];
        
        let title = 'Add List';
        if (lane && lane.classList.contains('list')) {
            const titleEl = lane.querySelector('.list-title-editable') || lane.querySelector('.vertical-list-title');
            title = titleEl ? titleEl.innerText.trim() : `Lane ${curIdx + 1}`;
            const countEl = lane.querySelector('.card-count');
            if (countEl) title += ` (${countEl.innerText.trim()})`;
        }

        label.innerText = `${title} [${curIdx + 1}/${lanes.length}]`;
        if (prevBtn) prevBtn.style.opacity = curIdx === 0 ? '0.35' : '1';
        if (nextBtn) nextBtn.style.opacity = curIdx >= lanes.length - 1 ? '0.35' : '1';
    }

    function initMobileSwipe() {
        const canvas = document.getElementById('canvas');
        if (!canvas) return;

        // Touch event listeners for horizontal swipe
        canvas.addEventListener('touchstart', (e) => {
            if (!isMobile()) return;
            // Ignore touches with multiple fingers or touches starting on interactive elements
            if (e.touches.length !== 1) return;
            if (e.target.closest('button, input, select, textarea, .list-drag-handle, .drag-handle, .link-anchor')) return;

            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
            touchStartTime = Date.now();
            isSwiping = true;
        }, { passive: true });

        canvas.addEventListener('touchmove', (e) => {
            if (!isSwiping || !isMobile() || e.touches.length !== 1) return;
            const diffX = e.touches[0].clientX - touchStartX;
            const diffY = e.touches[0].clientY - touchStartY;

            // If vertical movement is dominant, cancel swipe to let card scrolling happen
            if (Math.abs(diffY) > Math.abs(diffX) && Math.abs(diffY) > 15) {
                isSwiping = false;
            }
        }, { passive: true });

        canvas.addEventListener('touchend', (e) => {
            if (!isSwiping || !isMobile()) return;
            isSwiping = false;

            const touchEndX = e.changedTouches[0].clientX;
            const touchEndY = e.changedTouches[0].clientY;
            const diffX = touchEndX - touchStartX;
            const diffY = touchEndY - touchStartY;

            // Must be horizontal gesture: minimum distance 40px, diffX > 1.2 * diffY
            if (Math.abs(diffX) > 40 && Math.abs(diffX) > Math.abs(diffY) * 1.2) {
                const curIdx = getCurrentLaneIndex();
                if (diffX < 0) {
                    // Swipe Left -> Next lane
                    scrollToLane(curIdx + 1);
                } else {
                    // Swipe Right -> Prev lane
                    scrollToLane(curIdx - 1);
                }
            }
        }, { passive: true });

        // Update indicator on scroll (debounced)
        let scrollTimeout = null;
        canvas.addEventListener('scroll', () => {
            if (!isMobile()) return;
            if (scrollTimeout) clearTimeout(scrollTimeout);
            scrollTimeout = setTimeout(() => {
                updateIndicator();
            }, 80);
        }, { passive: true });

        // Expose globally
        window.mobileLaneNav = {
            next: () => scrollToLane(getCurrentLaneIndex() + 1),
            prev: () => scrollToLane(getCurrentLaneIndex() - 1),
            to: (idx) => scrollToLane(idx),
            update: () => updateIndicator()
        };

        // Initial indicator update
        setTimeout(updateIndicator, 200);
    }

    // Initialize when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMobileSwipe);
    } else {
        initMobileSwipe();
    }

    window.addEventListener('resize', () => {
        if (isMobile()) updateIndicator();
    });
})();
