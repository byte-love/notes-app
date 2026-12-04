// 访客在当前标签页取名，登录后沿用到当前浏览器中的账号。
(() => {
    const user = document.querySelector('meta[name="user-name"]')?.content;
    const guestKey = 'notes.assistant.guest-name';
    const accountKey = 'notes.assistant.name.' + user;
    const loginEntry = new URLSearchParams(location.search).get('assistant') === 'open';
    let name = '';
    try {
        const guestName = sessionStorage.getItem(guestKey) || '';
        if (user) {
            name = localStorage.getItem(accountKey) || '';
            if (guestName && (loginEntry || !name)) {
                name = guestName;
                localStorage.setItem(accountKey, name);
            }
            sessionStorage.removeItem(guestKey);
        } else {
            name = guestName;
        }
    } catch { /* 仍可在当前页面使用所选名字。 */ }

    let pending;
    function ask() {
        if (pending) return pending;
        const dialog = document.querySelector('#assistant-name-template').content.firstElementChild.cloneNode(true);
        document.body.append(dialog);
        const input = dialog.querySelector('input');
        if (name) dialog.querySelector('h2').textContent = '修改助手名字';
        input.value = name;
        let choice = '';
        dialog.querySelector('form').addEventListener('submit', event => {
            event.preventDefault();
            choice = input.value.trim();
            if (!choice) {
                input.setCustomValidity('请输入名字，或选用「笔记助手」。');
                input.reportValidity();
                return;
            }
            dialog.close();
        });
        input.addEventListener('input', () => input.setCustomValidity(''));
        dialog.querySelector('[data-default]').onclick = () => {
            choice = '笔记助手';
            dialog.close();
        };
        dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
        pending = new Promise(resolve => dialog.addEventListener('close', () => {
            if (choice) {
                name = choice;
                try {
                    if (user) localStorage.setItem(accountKey, name);
                    else sessionStorage.setItem(guestKey, name);
                } catch { /* 当前页面继续使用内存中的名字。 */ }
            }
            dialog.remove();
            pending = null;
            resolve(choice);
        }, {once:true}));
        dialog.showModal();
        input.select();
        return pending;
    }
    window.AssistantName = {get: () => name, ask};

    const guest = document.querySelector('.guest-assistant');
    if (!guest) return;
    const fab = guest.querySelector('.ai-fab');
    const login = guest.querySelector('#guest-assistant-login');
    function render() {
        if (name) fab.setAttribute('aria-label', '和' + name + '聊聊');
        login.querySelector('h2').textContent = '和' + name + '聊聊';
    }
    window.Float.attach(fab, 'guest-assistant');
    if (name) render();
    fab.onclick = async () => {
        if (!name && !await ask()) return;
        render();
        login.showModal();
    };
    login.querySelector('[data-rename]').onclick = async () => {
        login.close();
        await ask();
        render();
        login.showModal();
    };
})();
