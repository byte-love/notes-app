(() => {
    const creator = document.querySelector('.category-creator');
    if (!creator) return;

    const input = creator.querySelector('input');
    const trigger = creator.querySelector('summary');
    creator.addEventListener('toggle', () => {
        if (creator.open) input.focus();
    });
    creator.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !event.isComposing && creator.open) {
            creator.open = false;
            trigger.focus();
        }
    });
    document.addEventListener('click', event => {
        if (creator.open && !creator.contains(event.target)) creator.open = false;
    });
})();
