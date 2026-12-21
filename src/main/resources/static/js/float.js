// 浮动按钮可以拖动，触屏长按打开操作菜单。带设置的浮球也可以右键或用键盘打开菜单。
(() => {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const hiddenKey = (id) => 'float:' + id;
    const tipKey = (id) => 'float-tip:' + id;
    const posKey = (id) => 'float-pos:' + id;

    const read = (key) => {
        try {
            return localStorage.getItem(key);
        } catch (e) {
            return null;
        }
    };
    const write = (key, value) => {
        try {
            localStorage.setItem(key, value);
        } catch (e) {}
    };

    const isHidden = (id) => read(hiddenKey(id)) === 'off';
    const notifyVisibility = (id, hidden) =>
        document.dispatchEvent(new CustomEvent('float-change', { detail: { id, hidden } }));
    const setHidden = (id, hide) => {
        if (hide) {
            write(hiddenKey(id), 'off');
        } else {
            try {
                localStorage.removeItem(hiddenKey(id));
            } catch (e) {}
        }
        notifyVisibility(id, hide);
    };

    const clamp = (el) => {
        if (!el.style.left) return;
        const r = el.getBoundingClientRect();
        const x = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - r.width - 8));
        const y = Math.min(Math.max(8, r.top), Math.max(8, window.innerHeight - r.height - 8));
        el.style.left = x + 'px';
        el.style.top = y + 'px';
    };

    const restorePos = (el, id) => {
        let p = null;
        try {
            p = JSON.parse(read(posKey(id)) || 'null');
        } catch (e) {}
        if (!p) return clamp(el);
        el.style.left = p.x + 'px';
        el.style.top = p.y + 'px';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        clamp(el);
    };

    let menu = null;
    let anchor = null;

    const closeMenu = () => {
        if (menu) {
            menu.remove();
            menu = null;
            anchor = null;
        }
    };

    const placeMenu = () => {
        if (!menu) return;
        const r = anchor.getBoundingClientRect();
        const { width, height } = menu.getBoundingClientRect();
        const edge = 8;
        const above = r.top - edge - height;
        const left = Math.min(r.right - width, window.innerWidth - edge - width);
        const top = above >= edge ? above : Math.min(r.bottom + edge, window.innerHeight - edge - height);
        menu.style.left = Math.max(edge, left) + 'px';
        menu.style.top = Math.max(edge, top) + 'px';
    };

    document.addEventListener('pointerdown', e => {
        if (menu && !menu.contains(e.target)) closeMenu();
    }, true);
    document.addEventListener('focusin', e => {
        if (menu && e.target !== anchor && !menu.contains(e.target)) closeMenu();
    });
    document.addEventListener('keydown', e => {
        if (!menu || e.key !== 'Escape') return;
        const opener = anchor;
        e.preventDefault();
        closeMenu();
        opener.focus({ preventScroll: true });
    });
    const showMenu = (el, id, onOpen, addSettings) => {
        closeMenu();
        anchor = el;
        menu = document.createElement('div');
        menu.className = 'float-menu';
        const actions = document.createElement('div');
        actions.className = 'float-menu-actions';
        const hide = document.createElement('button');
        hide.type = 'button';
        hide.textContent = addSettings ? '隐藏助手' : '隐藏';
        hide.title = '可在「设置 → 浮动按钮」重新显示';
        if (addSettings) addSettings(menu);
        actions.append(hide);
        menu.append(actions);
        let skipTip;
        if (!addSettings) {
            // 计时器保留触屏首次打开提示，助手的轻点直接进入对话。
            const open = document.createElement('button');
            open.type = 'button';
            open.textContent = '打开';
            actions.prepend(open);
            const tip = document.createElement('label');
            tip.className = 'float-menu-tip';
            skipTip = document.createElement('input');
            skipTip.type = 'checkbox';
            tip.append(skipTip, document.createTextNode('不再显示此提示'));
            menu.append(tip);
            open.addEventListener('click', () => {
                if (skipTip.checked) write(tipKey(id), '1');
                closeMenu();
                onOpen();
            });
        }
        document.body.appendChild(menu);
        placeMenu();
        menu.querySelector('input[type="radio"]:checked, button').focus({ preventScroll: true });
        hide.addEventListener('click', () => {
            if (skipTip?.checked) write(tipKey(id), '1');
            closeMenu();
            setHidden(id, true);
        });
    };

    const attach = (el, id, onOpen, addSettings) => {
        const dragOnly = !onOpen;
        if (isHidden(id)) el.hidden = true;
        const phone = id === 'assistant' && matchMedia('(max-width: 560px)');
        const edgeKey = posKey(id) + ':mobile';
        let edge, scheduled = false, drag = null;
        // 拖动保存靠边位置。滚动时只临时避让，不把自动偏移写回用户偏好。
        function placeEdge() {
            scheduled = false;
            if (!phone?.matches || drag || el.hidden || anchor === el) return;
            const {width, height} = el.getBoundingClientRect();
            const x = edge?.left ? 14 : innerWidth - width - 14;
            const limit = Math.max(8, innerHeight - height - 8);
            const preferred = Math.max(8, Math.min(limit, edge?.y ?? limit - 6));
            const obstacles = [...document.querySelectorAll('.lib-meta button, .study-fab')]
                .map(btn => btn.getBoundingClientRect())
                .filter(r => r.width && r.right > x && r.left < x + width && r.bottom > 0 && r.top < innerHeight);
            const choices = [preferred, ...obstacles.flatMap(r => [r.top - height - 6, r.bottom + 6])];
            const y = choices.filter(top => top >= 8 && top <= limit &&
                obstacles.every(r => top + height <= r.top || top >= r.bottom))
                .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred))[0] ?? preferred;
            Object.assign(el.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });
        }
        function schedule() {
            if (!scheduled && phone.matches) {
                scheduled = true;
                requestAnimationFrame(placeEdge);
            }
        }
        function restore() {
            if (!phone?.matches) return restorePos(el, id);
            try {
                edge = JSON.parse(read(edgeKey));
                const old = JSON.parse(read(posKey(id)));
                if (!edge && old) edge = {left: old.x + el.offsetWidth / 2 < innerWidth / 2, y: old.y};
            } catch (e) {}
            schedule();
        }
        if (phone) {
            phone.addEventListener('change', () => {
                Object.assign(el.style, { left: '', top: '', right: '', bottom: '' });
                restore();
            });
            window.addEventListener('scroll', schedule, { passive: true });
            window.addEventListener('pageshow', schedule);
            if (window.ResizeObserver) new ResizeObserver(schedule).observe(document.body);
        }
        restore();
        window.addEventListener('resize', () => {
            // 窄屏临时把助手挤到边缘，恢复宽屏时以用户保存的位置为准。
            if (id === 'assistant' && !drag && !el.hidden) restore();
            else clamp(el);
            if (anchor === el) placeMenu();
        });

        document.addEventListener('float-change', (e) => {
            if (e.detail.id === id) {
                el.hidden = e.detail.hidden;
                if (el.hidden && anchor === el) closeMenu();
                if (!e.detail.hidden) restore();
            }
        });
        window.addEventListener('storage', e => {
            if (e.key === hiddenKey(id) || e.key === null) notifyVisibility(id, isHidden(id));
        });
        window.addEventListener('pageshow', e => {
            if (e.persisted) notifyVisibility(id, isHidden(id));
        });

        let press = 0;
        let longFired = false;
        let suppress = false;
        const showActions = () => {
            if (anchor !== el) showMenu(el, id, onOpen, addSettings);
        };
        const held = () => {
            clearTimeout(press);
            longFired = true;
            showActions();
        };
        el.addEventListener('contextmenu', e => {
            e.preventDefault();
            if (dragOnly || drag?.moved) return;
            if (drag?.touch || e.pointerType === 'touch') held();
            else if (addSettings) showActions();
            else setHidden(id, true);
        });
        if (addSettings) {
            el.addEventListener('keydown', e => {
                if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
                e.preventDefault();
                showActions();
            });
        }

        el.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || !e.isPrimary) return;
            suppress = false;
            longFired = false;
            const r = el.getBoundingClientRect();
            const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
            drag = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false, touch };
            try {
                el.setPointerCapture(e.pointerId);
            } catch (err) {}
            if (touch && !dragOnly) press = setTimeout(held, 600);
        });

        el.addEventListener('pointermove', (e) => {
            if (!drag || longFired) return;
            if (!drag.moved && Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 6) {
                drag.moved = true;
                clearTimeout(press);
            }
            if (!drag.moved) return;
            el.style.left = drag.left + (e.clientX - drag.x) + 'px';
            el.style.top = drag.top + (e.clientY - drag.y) + 'px';
            el.style.right = 'auto';
            el.style.bottom = 'auto';
        });

        const endDrag = (save) => {
            if (!drag) return;
            const moved = drag.moved;
            drag = null;
            clearTimeout(press);
            if (!moved) return;
            suppress = true;
            clamp(el);
            if (phone?.matches) {
                if (save) {
                    const r = el.getBoundingClientRect();
                    edge = { left: r.left + r.width / 2 < innerWidth / 2, y: r.top };
                    write(edgeKey, JSON.stringify(edge));
                }
                placeEdge();
                return;
            }
            if (save) {
                write(posKey(id), JSON.stringify({
                    x: parseFloat(el.style.left),
                    y: parseFloat(el.style.top),
                }));
            }
        };

        el.addEventListener('pointerup', () => endDrag(true));
        el.addEventListener('pointercancel', () => endDrag(false));

        // 捕获阶段先拦：拖动过、长按过、或者还没勾过提示时，这次 click 不该继续往下走
        el.addEventListener('click', (e) => {
            if (suppress) {
                suppress = false;
                e.preventDefault();
                e.stopImmediatePropagation();
                return;
            }
            if (longFired) {
                longFired = false;
                e.preventDefault();
                e.stopImmediatePropagation();
                return;
            }
            if (dragOnly || addSettings || !coarse || read(tipKey(id))) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            showActions();
        }, true);
    };

    window.Float = { attach, isHidden, setHidden, closeMenu };
})();
