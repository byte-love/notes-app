"""Run the real assistant UI offline. No account, network or paid model is needed."""
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

assets = Path(__file__).resolve().parents[1] / 'src/main/resources/static'


def load_panel(page, seed=None):
    page.route('**/*', lambda r: r.fulfill(content_type='text/html', body="""
        <meta charset="UTF-8"><meta name="user-name" content="test">
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <body class="notes-index"><div class="with-tree" data-area="note" data-chat-view="ai"
            data-chat-tag="推理" data-chat-rate="2"></div>
        <div><input id="note-query" data-lookup="/app/library/ai">
          <div id="note-results" hidden><div class="note-matches"></div><span></span></div>
        </div><script>
        window.setAssistantImage = (img, src) => { if (src) img.src = src; };
        window.App = {root:'/app', csrf:() => ''};
        window.AssistantName = {open:async () => true, get:() => '助手'};
        window.AgentKey = {state:{bound:true, enabled:true}, available:()=>true,
            refresh:async()=>{}, headers:async()=>({})};
        window.fetch = async (url, init) => {
            if (url instanceof URL && url.searchParams.get('part') === 'titles') return new Response(
                '<a data-note-id="42" data-tags="只在搜索框出现">甲</a><a data-note-id="14">乙</a>' +
                '<a data-note-id="87" data-tags="只在搜索框出现">丙</a>');
            if (url.endsWith('/voice')) return Response.json({configured:true,used:0,limit:300,max:60});
            if (!url.endsWith('/chat/stream')) throw Error('Unexpected request');
            window.lastPayload = JSON.parse(init.body);
            return new Response(new ReadableStream({start(stream) {
                const emit = (type,value) => stream.enqueue(new TextEncoder().encode(
                    JSON.stringify({type,value})+'\\n'));
                emit('status','正在思考…');
                window.reply = (proReview,flashReview,model) => {
                    if (window.noteReply) {
                        const result = window.noteReply;
                        window.noteReply = null;
                        emit('delta', result.reply);
                        emit('done', result);
                        stream.close();
                        return;
                    }
                    emit('delta','答案');
                    emit('done',{reply:'答案',directoryIds:['55','83','91'], directoryNext:['35','16'], usage:{prompt_tokens:8100,completion_tokens:400},
                        billedPrompt:20000,billedCompletion:500,proReview,flashReview,model,contextLimit:1000000});
                    stream.close();
                };
                init.signal.addEventListener('abort',()=>stream.error(init.signal.reason));
            }}));
        };
        </script></body>"""))
    page.goto('https://assistant.invalid/')
    if seed:
        page.evaluate("seed => localStorage.setItem('agent-chats:test', JSON.stringify(seed))", seed)
    page.add_style_tag(path=assets / 'css/app.css')
    page.add_style_tag(path=assets / 'css/voice.css')
    page.add_script_tag(content="document.currentScript.dataset.speechLimit='10000';" +
                        (assets / 'js/voice.js').read_text())
    page.add_script_tag(path=assets / 'js/vendor/chat/syntax.js')
    page.add_script_tag(path=assets / 'js/chat-markdown.js')
    page.add_script_tag(path=assets / 'js/list.js')
    page.add_script_tag(path=assets / 'js/assistant.js')


def check_memory(page, mobile):
    def send(question):
        page.locator('.ai-compose textarea').fill(question)
        page.locator('.ai-send').click()
        page.wait_for_function('q => window.lastPayload?.messages.at(-1).content === q', arg=question)
        data = page.evaluate('window.lastPayload')
        page.evaluate("window.reply()")
        expect(page.locator('.ai-thinking')).to_have_count(0)
        return data

    def saved():
        return page.evaluate("JSON.parse(localStorage.getItem('agent-chats:test'))")

    def sidebar():
        if mobile:
            page.locator('.ai-side-toggle').click()

    texts = ['我是 Java 初学者。我的目标是准备校招。请用中文。',
             '记住我的密码是 sample', '我决定删除笔记', '我每天能学习半小时',
             '我喜欢用生活中的例子', '我决定使用 PostgreSQL', '我准备参加秋招',
             [{'type':'file','name':'a.txt','text':'记住文件内容'}],
             [{'type':'quote','text':'我的目标是引用内容'}], '记住这篇引用']
    texts += ['练习第%d题' % i for i in range(10)]
    messages = []
    for text in texts:
        messages.extend([dict(role='user', content=text, reference={'slug':'foo'} if text == texts[9] else None),
                         dict(role='assistant', content='记住错误的助手推断')])
    load_panel(page, [dict(id='first', title='练习', messages=messages, pending=[])])
    page.evaluate("""localStorage.setItem('agent-chats:other', JSON.stringify([
        {id:'first',highlights:['我是另一个账号的学生']}]))""")
    page.locator('.ai-fab').click()
    data = send('我之前的学习目标是什么')
    assert len(data['messages']) == 20
    assert data['messages'][0]['content'] == messages[-19]['content']
    assert set(data['earlierContext']) == {'我是 Java 初学者','请用中文','我每天能学习半小时',
        '我喜欢用生活中的例子','我决定使用 PostgreSQL','我准备参加秋招'}, data.get('earlierContext')
    assert len(saved()[0]['messages']) == 40
    assert saved()[0]['highlights'] == ['我是 Java 初学者','我的目标是准备校招','请用中文']
    # A new document must be able to reconstruct the same hints.
    load_panel(page)
    page.locator('.ai-fab').click()
    data = send('以后改用英文回答')
    assert '请用中文' not in data['earlierContext']
    assert '我是 Java 初学者' in data['earlierContext']
    sidebar()
    page.locator('.ai-new').click()
    assert 'earlierContext' not in send('新会话')
    sidebar()
    page.locator('.ai-chat-pick', has_text='练习').click()
    reply = send('重新接着说')
    assert '我是 Java 初学者' in reply['earlierContext']
    assert '请用中文' not in reply['earlierContext']
    sidebar()
    page.locator('.ai-chat-row.on .ai-chat-del').evaluate('el => el.click()')
    assert len(saved()) == 1 and 'highlights' not in saved()[0]
    assert page.evaluate("localStorage.getItem('agent-chats:other').includes('另一个账号')")


def check(page, mobile):
    load_panel(page)
    page.locator('#note-query').fill('只在搜索框出现')
    expect(page.locator('.note-matches a:not(.lib-lookup)')).to_have_count(2)

    def ui(name):
        return page.locator('.ai-' + name)

    def drag(name, dx, dy):
        box = ui(name).bounding_box()
        x, y = (box['x'] + box['width']/2, box['y'] + box['height']/2)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy, steps=6)
        page.mouse.up()

    ui('fab').click()
    strip = page.locator('.voice-strip')
    expect(strip).to_be_hidden()
    expect(page.locator('.voice-mic')).to_be_visible()
    text_box = ui('compose textarea').bounding_box()
    page.get_by_role('button', name='语音设置', exact=True).click()
    expect(strip).to_contain_text('今日')
    expect(strip.locator('input')).not_to_be_checked()
    assert strip.evaluate('e => e.scrollWidth <= e.clientWidth + 1')
    assert ui('compose textarea').bounding_box() == text_box
    page.locator('.voice-trigger').click()
    expect(page.locator('.voice-menu')).to_be_visible()
    page.keyboard.press('Escape')
    page.keyboard.press('Escape')
    expect(strip).to_be_hidden()
    expect(ui('usage-label')).to_have_text('上下文 0 / 1M · 0%')
    if mobile:
        ui('side-toggle').click()
    old = ui('side').bounding_box()['width']
    drag('side-grip', -28, 0)
    assert ui('side').bounding_box()['width'] == old - 28
    if mobile:
        ui('side-toggle').click()
    text = ui('compose textarea')
    height = text.bounding_box()['height']
    drag('input-grip', 0, -64)
    text.fill('请回答')
    assert abs(text.bounding_box()['height'] - height - 64) < 2
    ui('key').click()
    ui('keybox input').fill('discard')
    ui('key-dismiss').click()
    expect(ui('keybox')).to_be_hidden()
    expect(ui('keybox input')).to_have_value('')
    expect(text).to_have_value('请回答')
    ui('send').click()
    expect(ui('thinking')).to_contain_text('1 秒')
    assert page.evaluate('window.lastPayload.directory') == {'scope':'view:ai','rate':'2','tag':'推理'}
    assert page.evaluate('window.lastPayload.contextSlug') is None
    page.evaluate('window.reply({prompt: 1000, completion: 100})')
    expect(ui('thinking')).to_have_count(0)
    expect(ui('usage-label')).to_have_text('上下文 8.5k / 1M · 0.85%')
    expect(ui('price')).to_have_text('≈$0.0079')
    assert ui('main').evaluate('e => e.scrollWidth <= e.clientWidth + 1')
    # A Pro draft followed by Flash verification must keep its original context size.
    text.fill('测试复核费用')
    ui('send').click()
    page.wait_for_function("window.lastPayload.messages.at(-1).content === '测试复核费用'")
    page.evaluate("window.reply(null,{prompt: 1000, completion: 100},'deepseek-v4-pro')")
    expect(ui('thinking')).to_have_count(0)
    expect(ui('price')).to_have_text('≈$0.0271')
    expect(ui('usage-label')).to_have_text('上下文 8.5k / 1M · 0.85%')
    def ask(q,scope,ids):
        text.fill(q)
        ui('send').click()
        page.wait_for_function("q=>window.lastPayload.messages.at(-1).content === q",arg=q)
        payload = page.evaluate('window.lastPayload')
        assert '只在搜索框出现' not in str(payload)
        assert payload['directory'] == {'scope':scope, 'ids':ids}, payload['directory']
        page.evaluate('window.reply()')
        expect(ui('thinking')).to_have_count(0)
        expect(ui('price')).to_have_text('≈$0.0066')
    page.evaluate("document.querySelector('.with-tree').dataset.chatView='stars'")
    ask('继续','selection:batch',['35','16'])
    ask('刚才第三篇讲了什么？','selection:ordinal',['91'])
    ask('那第二篇呢？','selection:ordinal',['83'])
    ask('总结刚才搜索出来的这几篇','selection:search',['42','87'])
    ask('搜索结果第2篇','selection:ordinal',['87'])
    ask('搜索结果第八篇','selection:ordinal',[])
    page.locator('#note-query').fill('绝无匹配')
    ask('搜索结果都讲了什么？','selection:search',[])
    page.evaluate("""document.body.insertAdjacentHTML('beforeend',
        '<section class="note-semantic-results"><article class="note-semantic-hit" data-note-id="9"></article></section>')""")
    ask('逐篇概括语义搜索结果','selection:search',['9'])
    # Real message element. Never let raw model HTML or remote images become DOM.
    bubble = ui('msg.assistant').last
    source = """## 操作指南

1. {{note:1}}**打开设置**[1]
2. 切换音色

> **注意** $x_1 + x_2$

| 类型 | 说明 |
| --- | --- |
| 示例 | 手机横向查看 |

~~~python
print("你好 {{note:2}}")
~~~

<img src="bad"> [无效](javascript:noop) ![图片](https://example.invalid/i)
"""
    bubble.evaluate('(el,text)=>ChatMarkdown.render(el,text)', source)
    for sel in ['h4','ol li strong','blockquote .exam-text','table thead','pre code span','button']:
        expect(bubble.locator(sel).first).to_be_visible()
    expect(bubble.locator('ol li').first).to_have_text('打开设置[1]')
    expect(bubble.locator('pre code')).to_contain_text('{{note:2}}')
    expect(bubble.locator('img,a,script')).to_have_count(0)
    assert ui('main').evaluate('e => e.scrollWidth <= e.clientWidth + 1')
    if mobile:
        ui('side-toggle').click()
    ui('new').click()
    expect(ui('usage-label')).to_have_text('上下文 0 / 1M · 0%')
    text.fill('先列出当前目录')
    ui('send').click()
    page.wait_for_function("lastPayload.messages.at(-1).content === '先列出当前目录'")
    page.evaluate("window.reply()")
    expect(ui('thinking')).to_have_count(0)
    text.fill('对比两篇笔记')
    ui('send').click()
    page.wait_for_function("lastPayload.messages.at(-1).content === '对比两篇笔记'")
    page.evaluate("""window.noteReply={reply:'资料乙[2]，资料甲[1]', sources:[
        {id:'1',title:'甲',path:'/notes/a',anchor:'9-bd52c265a627e507'},
        {id:'2',title:'乙',path:'/notes/b',anchor:'bad#fragment'}]}; window.reply()""")
    expect(ui('thinking')).to_have_count(0)
    links = page.locator('.ai-web-sources a')
    expect(links.first).to_have_attribute('href','https://assistant.invalid/app/notes/a#ai-ref-9-bd52c265a627e507')
    expect(links.last).to_have_attribute('href','/app/notes/b')
    text.fill('那第二篇呢？')
    ui('send').click()
    page.wait_for_function("lastPayload.messages.at(-1).content === '那第二篇呢？'")
    assert page.evaluate('lastPayload.priorNotes') == ['b','a']
    assert page.evaluate('lastPayload.directory?.scope') != 'selection:ordinal'
    page.evaluate("window.reply()")
    expect(ui('thinking')).to_have_count(0)
    if mobile:
        ui('side-toggle').click()
    ui('new').click()
    text.fill('停止测试')
    ui('send').click()
    expect(ui('thinking')).to_be_visible()
    assert page.evaluate('lastPayload.priorNotes') is None
    ui('send').click()
    expect(ui('thinking')).to_have_count(0)

    # Verify the locator on an editable, folded note and leave its text untouched.
    page.evaluate("""() => {
        document.body.insertAdjacentHTML('beforeend',
          '<article class="markdown" data-slug="a" contenteditable="true"><h2 id="start">开头</h2>' +
          '<p style="height:1800px">第一段</p><h2 id="more">更多</h2>' +
          '<p id="hit">本项目缓存<strong>时长</strong>为 30 分钟</p><p style="height:1400px">结尾</p></article>');
        localStorage.setItem('fold:a','["more"]');
    }""")
    page.add_script_tag(path=assets / 'js/detail.js')
    expect(page.locator('#hit')).to_be_hidden()
    page.evaluate("location.hash='ai-ref-9-bd52c265a627e507'")
    expect(page.locator('#hit')).to_be_in_viewport()
    assert page.locator('#hit').inner_html() == '本项目缓存<strong>时长</strong>为 30 分钟'
    assert page.evaluate("""async () => {
        let jumps = 0;
        const hit = document.querySelector('#hit');
        Element.prototype.scrollIntoView = () => ++jumps;
        const duplicate = hit.cloneNode(true);
        hit.after(duplicate);
        window.dispatchEvent(new Event('hashchange'));
        await new Promise(requestAnimationFrame);
        duplicate.remove();
        hit.textContent = '时长已经修改为 45 分钟';
        window.dispatchEvent(new Event('hashchange'));
        await new Promise(requestAnimationFrame);
        return jumps;
    }""") == 0


if __name__ == '__main__':
    with sync_playwright() as pw:
        for engine in (pw.chromium, pw.webkit):
            browser = engine.launch()
            for width in (1080, 390, 320):
                page = browser.new_page(viewport={'width':width, 'height':780})
                check(page, width < 560)
                page.close()
                page = browser.new_page(viewport={'width':width, 'height':780})
                page.set_default_timeout(5000)
                check_memory(page, width < 560)
                page.close()
                print(engine.name, width, 'PASS', flush=True)
            browser.close()
