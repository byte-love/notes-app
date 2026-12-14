(() => {
    const question = document.getElementById('practice-question');
    if (!question) return;
    const reference = question.querySelector('#self-reference');
    const show = question.querySelector('[data-self-show]');
    const recall = question.querySelector('[data-self-recall]');
    const parts = Array.from(question.querySelectorAll('.self-answer-part'));
    let mode = 'closed';

    function reveal(part, masked) {
        const button = part.querySelector('button');
        const answer = part.querySelector('.markdown');
        part.classList.toggle('is-masked', masked);
        answer.inert = masked;
        button.setAttribute('aria-expanded', String(!masked));
        button.textContent = masked ? '揭开这段' : '遮住这段';
    }

    function setMode(next) {
        mode = mode === next ? 'closed' : next;
        reference.hidden = mode === 'closed';
        show.setAttribute('aria-expanded', String(mode === 'full'));
        show.textContent = mode === 'full' ? '收起参考答案' : '查看参考答案';
        if (recall) {
            recall.setAttribute('aria-pressed', String(mode === 'recall'));
            recall.textContent = mode === 'recall' ? '结束背诵' : '遮住答案背诵';
        }
        for (const part of parts) {
            part.querySelector('button').hidden = mode !== 'recall';
            reveal(part, mode === 'recall');
        }
    }

    show?.addEventListener('click', () => setMode('full'));
    recall?.addEventListener('click', () => setMode('recall'));
    for (const part of parts) {
        part.querySelector('button').addEventListener('click', () => reveal(part, !part.classList.contains('is-masked')));
    }
    window.QuestionFields?.typesetPreview(question);
})();
