// 设置页上的控件直接读写已有偏好。浮球的显示状态由 Float 统一管理。
(() => {
    const root = document.documentElement;
    const page = document.querySelector('.settings-page');
    const user = document.querySelector('meta[name="user-name"]')?.content || '';
    const choices = page.querySelectorAll('[data-setting]');
    const switches = page.querySelectorAll('input[data-switch]');
    const visibility = document.getElementById('assistant-visibility');
    const status = visibility?.querySelector('.visibility-state');
    const visibilityButton = visibility?.querySelector('button');
    const timerSwitch = page.querySelector('[data-switch="float-timer"]');
    const strength = document.getElementById('bgStrength');
    const strengthValue = document.getElementById('bgStrengthVal');
    const defaults = { theme: 'light', bg: 'aurora', 'read-size': 'md' };
    const storageKey = key => key === 'pomodoro' ? 'pomodoro:' + user : key;
    const read = key => {
        try { return localStorage.getItem(key); } catch { return null; }
    };
    const write = (key, value) => {
        try { localStorage.setItem(key, value); } catch {}
    };

    const markChoice = (group, value) => {
        for (const button of group.querySelectorAll('button')) {
            const active = button.dataset.value === value;
            button.classList.toggle('on', active);
            button.setAttribute('aria-pressed', String(active));
        }
    };
    const applyChoice = (group, value) => {
        const key = group.dataset.setting;
        if (key === 'theme' && value === 'system') root.removeAttribute('data-theme');
        else if (root.getAttribute('data-' + key) !== value) root.setAttribute('data-' + key, value);
        markChoice(group, value);
    };
    for (const group of choices) {
        group.addEventListener('click', event => {
            const button = event.target.closest('button[data-value]');
            if (!button) return;
            if (group === themeGroup && button.dataset.value === 'dark' && root.dataset.theme && root.dataset.theme !== 'dark') {
                write('last-light-theme', root.dataset.theme);
            }
            write(group.dataset.setting, button.dataset.value);
            applyChoice(group, button.dataset.value);
        });
    }
    const themeGroup = page.querySelector('[data-setting="theme"]');
    new MutationObserver(() => markChoice(themeGroup, root.dataset.theme || 'system'))
        .observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    const applyReadingSwitch = (key, enabled) => {
        const attribute = 'data-' + key;
        if (enabled) root.removeAttribute(attribute);
        else root.setAttribute(attribute, 'off');
    };
    for (const input of switches) {
        input.addEventListener('change', () => {
            const key = input.dataset.switch;
            if (key === 'float-timer') {
                window.Float.setHidden('timer', !input.checked);
                return;
            }
            write(storageKey(key), input.checked ? 'on' : 'off');
            if (key === 'pomodoro') timerSwitch.disabled = !input.checked;
            else applyReadingSwitch(key, input.checked);
        });
    }

    const displayVisibility = (id, hidden) => {
        if (id === 'timer' && timerSwitch) {
            timerSwitch.checked = !hidden;
        } else if (id === 'assistant' && visibility && visibility.dataset.hidden !== String(hidden)) {
            visibility.dataset.hidden = String(hidden);
            status.textContent = hidden ? '已隐藏' : '已显示';
            visibilityButton.textContent = hidden ? '显示助手' : '隐藏助手';
        }
    };
    visibilityButton?.addEventListener('click', () => {
        window.Float.setHidden('assistant', visibility.dataset.hidden !== 'true');
    });
    document.addEventListener('float-change', e => displayVisibility(e.detail.id, e.detail.hidden));

    const displayStrength = () => {
        strengthValue.value = strength.value + '%';
        root.style.setProperty('--tex', strength.value);
    };
    strength.addEventListener('input', () => {
        displayStrength();
        write('bg-strength', strength.value);
    });

    const refresh = () => {
        for (const group of choices) {
            const key = group.dataset.setting;
            const saved = read(key);
            const valid = Array.from(group.querySelectorAll('button')).some(b => b.dataset.value === saved);
            applyChoice(group, valid ? saved : defaults[key]);
        }
        for (const input of switches) {
            const key = input.dataset.switch;
            if (key === 'float-timer') continue;
            const saved = read(storageKey(key));
            input.checked = key === 'pomodoro' ? saved === 'on' : saved !== 'off';
            if (key === 'pomodoro') timerSwitch.disabled = !input.checked;
            else applyReadingSwitch(key, input.checked);
        }
        if (visibility && window.Float) {
            displayVisibility('assistant', window.Float.isHidden('assistant'));
            displayVisibility('timer', window.Float.isHidden('timer'));
        }
        strength.value = read('bg-strength') ?? strength.defaultValue;
        displayStrength();
    };
    refresh();
    window.addEventListener('pageshow', e => { if (e.persisted) refresh(); });
    const watched = new Set(['bg-strength', 'float:assistant', 'float:timer',
        ...Array.from(choices, group => group.dataset.setting),
        ...Array.from(switches, input => storageKey(input.dataset.switch))]);
    window.addEventListener('storage', e => {
        if (e.key === null || watched.has(e.key)) refresh();
    });

    for (const form of page.querySelectorAll('form.cat-del')) {
        form.addEventListener('submit', async e => {
            if (e.defaultPrevented) return;
            if (form.dataset.ok === '1') {
                delete form.dataset.ok;
                return;
            }
            e.preventDefault();
            const ask = '删除「' + form.dataset.name + '」？里面的 ' + (form.dataset.count || '0')
                + ' 篇会移到「未分类」。';
            const ok = window.uiConfirm ? await window.uiConfirm(ask) : window.confirm(ask);
            if (ok) {
                form.dataset.ok = '1';
                if (form.requestSubmit) form.requestSubmit();
                else form.submit();
            }
        });
    }
})();
