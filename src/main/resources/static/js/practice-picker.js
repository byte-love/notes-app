(() => {
    const picker = document.querySelector('.practice-picker');
    if (!picker) return;
    const trigger = picker.querySelector('#review-note');
    const dialog = picker.querySelector('#review-picker');
    const search = picker.querySelector('input[type=search]');
    const empty = picker.querySelector('.picker-empty');
    const options = Array.from(picker.querySelectorAll('.picker-option'));

    function filterNotes() {
        const term = search.value.trim().toLocaleLowerCase();
        for (const option of options) {
            const title = option.querySelector('.picker-title').textContent;
            option.hidden = !title.toLocaleLowerCase().includes(term);
        }
        empty.hidden = options.some(option => !option.hidden);
    }

    trigger.addEventListener('click', () => {
        search.value = '';
        filterNotes();
        dialog.showModal();
        trigger.setAttribute('aria-expanded', 'true');
        options.find(option => option.value === trigger.value)?.scrollIntoView({block: 'nearest'});
        search.focus();
    });
    picker.querySelector('.picker-close').addEventListener('click', () => dialog.close());
    search.addEventListener('input', filterNotes);
    dialog.addEventListener('click', event => {
        if (event.target === dialog) {
            const bounds = dialog.getBoundingClientRect();
            if (event.clientX < bounds.left || event.clientX > bounds.right ||
                    event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
            return;
        }
        const option = event.target.closest('.picker-option');
        if (!option) return;
        if (option.dataset.openUrl) {
            window.location.assign(option.dataset.openUrl);
        } else {
            trigger.dispatchEvent(new CustomEvent('practice-note-selected', {detail: option}));
            dialog.close();
        }
    });
    dialog.addEventListener('keydown', event => {
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        const visible = options.filter(option => !option.hidden);
        if (!visible.length) return;
        const index = visible.indexOf(document.activeElement);
        const next = event.key === 'ArrowDown' ? Math.min(index + 1, visible.length - 1) : index - 1;
        event.preventDefault();
        if (next < 0) search.focus();
        else visible[next].focus();
    });
    dialog.addEventListener('close', () => {
        trigger.setAttribute('aria-expanded', 'false');
        trigger.focus();
    });
})();
