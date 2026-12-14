(() => {
    const isSelected = (item) => item.matches('[aria-current="page"], [aria-pressed="true"]');

    function arrangeDomains(picker) {
        const bar = picker.querySelector(".domains");
        const strip = picker.querySelector(".domain-strip");
        const overflow = picker.querySelector(".domain-overflow");
        const menu = picker.querySelector(".domain-menu");
        const more = overflow.querySelector("summary");
        const buttons = [...strip.children];
        const markSelection = () => { overflow.dataset.selected = [...menu.children].some(isSelected); };

        function layOutDomains() {
            const focused = document.activeElement;
            const restoreFocus = picker.contains(focused);
            strip.append(...buttons);
            overflow.hidden = false;

            const style = getComputedStyle(bar);
            const inset = ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"]
                .reduce((sum, property) => sum + parseFloat(style[property]), 0);
            const gap = parseFloat(getComputedStyle(strip).columnGap);
            const available = picker.getBoundingClientRect().width - inset;
            const widths = buttons.map((button) => button.getBoundingClientRect().width);
            const fullWidth = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);
            if (fullWidth > available) {
                let remaining = available - overflow.getBoundingClientRect().width - parseFloat(style.columnGap);
                let displayed = 0;
                while (displayed < widths.length && remaining >= widths[displayed]) {
                    remaining -= widths[displayed] + gap;
                    displayed += 1;
                }
                menu.replaceChildren(...buttons.slice(displayed));
            } else {
                overflow.open = false;
                overflow.hidden = true;
            }
            markSelection();
            if (!restoreFocus) return;
            if (focused === more && overflow.hidden) {
                (buttons.find(isSelected) || buttons[0])?.focus();
            } else if (menu.contains(focused) && !overflow.open) {
                more.focus();
            } else {
                focused.focus();
            }
        }

        document.addEventListener("click", (event) => {
            if (!overflow.contains(event.target)) overflow.open = false;
        });
        overflow.addEventListener("keydown", (event) => {
            if (event.key !== "Escape" || !overflow.open) return;
            event.preventDefault();
            overflow.open = false;
            more.focus();
        });
        layOutDomains();
        new ResizeObserver(layOutDomains).observe(picker);
        return markSelection;
    }

    window.arrangePlazaDomains = arrangeDomains;
    document.querySelectorAll(".domain-picker[data-auto-layout]").forEach(arrangeDomains);
})();
