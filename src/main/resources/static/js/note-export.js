(() => {
    const dialog = document.querySelector('#note-export');
    const trigger = document.querySelector('[data-export-note]');
    if (!trigger || !dialog) return;
    const form = dialog.querySelector('form'), status = form.querySelector('[role=status]');
    const submit = form.querySelector('[type=submit]');
    let pending;
    const describe = () => {
        status.classList.remove('error');
        status.textContent = form.elements.hidden.checked || form.elements.annotations.checked
            ? '文件将包含私人内容，分享前请仔细检查。'
            : form.elements.format.value === 'pdf' ? '按 A4 纸张排版，保留标题和日期。'
            : form.elements.pictures.checked ? '含图片时下载 ZIP 压缩包，解压后请保留 images 文件夹。' : '下载可编辑的 Markdown 文件（.md）。';
    };
    trigger.onclick = () => {
        form.reset();
        describe();
        dialog.showModal();
    };
    form.onchange = describe;
    form.querySelector('[type=button]').onclick = () => dialog.close();
    dialog.onclose = () => pending?.abort();
    form.onsubmit = async event => {
        event.preventDefault();
        if (pending) return;
        const options = {format:form.elements.format.value};
        for (const input of form.querySelectorAll('[type=checkbox]')) options[input.name] = input.checked;
        const request = new AbortController();
        pending = request;
        submit.disabled = true;
        for (const group of form.querySelectorAll('fieldset')) group.disabled = true;
        status.classList.remove('error');
        try {
            if (!document.dispatchEvent(new Event('before-note-export',{cancelable:true})) ||
                document.querySelector('#body-editor:not([hidden])')) {
                throw new Error('请先确认正文已保存，再重新导出。');
            }
            status.textContent = '正在生成文件…';
            const res = await App.post(form.dataset.url, options, {signal:request.signal});
            if (!res.ok) {
                const detail = await res.json().catch(() => ({}));
                throw new Error(detail.message || '暂时无法导出，请刷新后重试。');
            }
            const type = res.headers.get('Content-Type')?.split(';')[0];
            const ext = {'application/pdf':'pdf','application/zip':'zip','text/markdown':'md'}[type];
            if (!ext) throw new Error('请重新登录后再试。');
            const blob = await res.blob();
            if (request.signal.aborted) return;
            const name = res.headers.get('Content-Disposition')?.match(/filename\*=UTF-8''([^;]+)/i);
            const link = document.createElement('a');
            link.download = name ? decodeURIComponent(name[1]) : '笔记.'+ext;
            link.href = URL.createObjectURL(blob);
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(link.href), 60000);
            dialog.close();
        } catch (err) {
            if (!request.signal.aborted) {
                status.classList.add('error');
                status.textContent = err instanceof TypeError ? '网络连接中断，请重试。' : err.message;
            }
        } finally {
            pending = null;
            submit.disabled = false;
            for (const group of form.querySelectorAll('fieldset')) group.disabled = false;
        }
    };
})();
