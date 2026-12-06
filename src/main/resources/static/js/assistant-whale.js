// 浏览器先显示由同一模型导出的预览，只在用户接近助手时加载绘制库。
function loadScript(src, integrity) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        if (integrity) {
            script.integrity = integrity;
            script.crossOrigin = 'anonymous';
            script.referrerPolicy = 'no-referrer';
        }
        script.onload = resolve;
        script.onerror = () => { script.remove(); reject(new Error('笔记助手绘制库加载失败')); };
        document.head.append(script);
    });
}

export async function mountWhale(button, art, reducedMotion) {
    if (!window.WebGLRenderingContext) return;
    const vendor = App.root + '/js/vendor/whale/';
    await Promise.all([
        window.PIXI || loadScript(vendor + 'pixi-6.5.10.min.js'),
        window.Live2DCubismCore || loadScript(
            'https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js',
            'sha384-MeKqhuhBpq1ZqqshjOzqDOQJ/00BuDVdnNeYgPKul9hmgROzmT17WkmUeFJ9Jlrb'
        ),
    ]);
    if (!PIXI.utils.isWebGLSupported()) return;
    if (!PIXI.live2d) await loadScript(vendor + 'pixi-live2d-display-0.4.0.min.js');
    const app = new PIXI.Application({
        width: 1, height: 1, autoStart: false, backgroundAlpha: 0, antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2), powerPreference: 'low-power',
    });
    try {
        const model = await PIXI.live2d.Live2DModel.from(art + 'whale.model3.json', {
            autoInteract: false, autoUpdate: false,
        });
        app.stage.addChild(model);
        const body = model.internalModel;
        // 原模型坐在桌前。网页浮钮只保留人物、鲸尾和手里的记事板。
        for (const id of ['Part109', 'Part37', 'Part35', 'Part133', 'Part10', 'Part15', 'Part112']) {
            body.coreModel.setPartOpacityById(id, 0);
        }
        // 取景与透明预览相同，按原模型的 650 × 650 参考画布标定。
        const resize = () => {
            const w = button.clientWidth;
            const h = button.clientHeight;
            if (!w || !h) return;
            app.renderer.resize(w, h);
            const scale = Math.min(w / 552, h / 506);
            model.scale.set(650 * scale / body.width);
            model.position.set((w - 552 * scale) / 2 - 110 * scale, (h - 506 * scale) / 2 - 30 * scale);
        };
        app.view.setAttribute('aria-hidden', 'true');
        button.append(app.view);
        app.renderer.plugins.interaction.useSystemTicker = false;
        app.ticker.maxFPS = 24;
        app.ticker.add(() => model.update(app.ticker.deltaMS));
        let lost = false;
        const sync = () => {
            const active = !lost && !document.hidden && !button.hidden && !reducedMotion.matches && !navigator.connection?.saveData;
            if (active) {
                resize();
                // Pixi 在经过的时间为零时跳过模型更新。先算出一帧再揭开画布，避免桌面道具闪现。
                model.update(1000 / app.ticker.maxFPS);
                app.render();
                app.start();
            } else {
                app.stop();
            }
            button.classList.toggle('ai-whale-live', active);
        };
        button.addEventListener('pointermove', e => {
            if (!app.ticker.started || e.pointerType !== 'mouse') return;
            const box = button.getBoundingClientRect();
            model.focus(e.clientX - box.left, e.clientY - box.top);
        });
        button.addEventListener('pointerleave', () => body.focusController.focus(0, 0));
        new ResizeObserver(resize).observe(button);
        document.addEventListener('visibilitychange', sync);
        document.addEventListener('float-change', e => { if (e.detail.id === 'assistant') sync(); });
        reducedMotion.addEventListener('change', sync);
        navigator.connection?.addEventListener('change', sync);
        app.view.addEventListener('webglcontextlost', () => { lost = true; sync(); });
        app.view.addEventListener('webglcontextrestored', () => { lost = false; sync(); });
        sync();
    } catch (error) {
        app.destroy(true, { children: true, texture: true, baseTexture: true });
        throw error;
    }
}
