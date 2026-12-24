(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const node = (tag, text) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    return el;
  };
  const icon = name => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '#i-' + name);
    svg.setAttribute('class', 'icon ' + name);
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
  };
  const read = key => {
    try { return localStorage.getItem('ink.' + key); } catch { return null; }
  };
  function write(key, value) {
    try {
      if (value == null) localStorage.removeItem('ink.' + key);
      else localStorage.setItem('ink.' + key, value);
      return true;
    }
    catch { return false; }
  }
  const system = matchMedia('(prefers-color-scheme: dark)');
  function paint() {
    const palette = read('palette') || (system.matches ? 'dark' : 'light');
    applyPalette(palette);
  }
  function applyPalette(palette) {
    document.documentElement.dataset.palette = palette;
    const label = palette === 'dark' ? '切換為日間模式' : '切換為夜間模式';
    $('#palette').setAttribute('aria-label', label);
    $('#palette').title = label;
    const frame = $('.giscus-frame');
    if (frame) frame.contentWindow.postMessage({ giscus: { setConfig: { theme: palette } } }, 'https://giscus.app');
  }
  paint();
  system.addEventListener('change', paint);
  $('#palette').onclick = () => {
    const next = document.documentElement.dataset.palette === 'dark' ? 'light' : 'dark';
    write('palette', next);
    applyPalette(next);
  };
  window.addEventListener('storage', e => { if (e.key === 'ink.palette') paint(); });
  if (document.body.classList.contains('chat')) return;

  function saved() {
    try {
      const ids = JSON.parse(read('shelf'));
      return new Set(Array.isArray(ids) ? ids : []);
    } catch { return new Set(); }
  }
  function place(slug) {
    try {
      const p = JSON.parse(read('place.' + slug));
      return /^line-[1-9]\d*$/.test(p?.id) && typeof p.label === 'string' ? p : null;
    } catch { return null; }
  }
  function change(slug) {
    const ids = saved();
    if (ids.has(slug)) ids.delete(slug);
    else ids.add(slug);
    if (!write('shelf', JSON.stringify([...ids]))) {
      show('無法儲存書籤', node('p', '請允許瀏覽器儲存本站資料。'));
      return false;
    }
    if (!ids.has(slug)) write('place.' + slug, null);
    return true;
  }
  const dialog = $('dialog');
  function show(title, ...children) {
    const heading = node('h2', title);
    heading.id = 'dialog-title';
    const content = $('#dialog-content');
    content.replaceChildren(heading, ...children);
    if (!dialog.open) dialog.showModal();
    content.scrollTop = 0;
  }
  $('.close').onclick = () => dialog.close();
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) dialog.close();
  };
  const plainClick = e => !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && e.button === 0;
  const setPressed = (button, value) => button.setAttribute('aria-pressed', String(value));
  if ($('#collection')) library();
  if ($('.reading')) reader();

  function library() {
    const {posts, size, chars} = JSON.parse($('#collection').textContent);
    const input = $('#query');
    const list = $('#entries');
    const pages = $('#pages');
    const status = $('#status');
    const hero = $('#river');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    function ripple(x, y) {
      if (reduce.matches || hero.hidden) return;
      for (const delay of [0, .38, .85]) {
        const ring = node('i');
        ring.style.cssText = 'left:' + x + 'px;top:' + y + 'px;animation-delay:' + delay + 's';
        $('.water').append(ring);
        ring.onanimationend = () => ring.remove();
      }
    }
    let last = -Infinity;
    function water(e) {
      const rect = hero.getBoundingClientRect();
      const y = e.clientY - rect.top;
      if (y < rect.height * .69 || e.target.closest('.inscription')) return;
      if (performance.now() - last < (e.type === 'click' ? 240 : 1100)) return;
      last = performance.now();
      ripple(e.clientX - rect.left, y);
    }
    hero.addEventListener('pointermove', water);
    hero.addEventListener('click', water);
    function clean(text) {
      let lastSpeaker;
      return (text || '').replace(/\s*\[([^\]]{1,8})\]\s*/g, (_, name) => {
        const label = name === lastSpeaker ? '' : ' ' + name + '：';
        lastSpeaker = name;
        return label;
      }).replace(/\s+/g, ' ').trim();
    }
    const url = post => 'posts/' + encodeURIComponent(post.slug) + '.html';
    const libraryBox = $('#library');
    const passages = libraryBox.dataset.passages;
    let scope = 'summary';
    let loading = false;
    let unavailable = false;
    let lines;
    // Use the same simplified form for matching, but display the original text.
    const norm = str => Array.from(str.toLowerCase().normalize('NFKC'), c => chars[c] || c)
      .join('').replace(/[\s，。！？「」『』《》、：；,.!?:;“”"]/gu, '');
    let index;
    let filtered = posts;
    let previous;
    const hits = new Map();
    function loadPassages() {
      if (!passages || lines || loading) return;
      loading = true;
      unavailable = false;
      const script = node('script');
      const finish = () => {
        loading = false;
        const book = window.inkPassages;
        delete window.inkPassages;
        script.remove();
        if (book?.articles) {
          Object.assign(chars, book.chars);
          index = null;
          lines = posts.map(p => Object.entries(book.articles[p.slug] || {})
            .map(([id, text]) => ({id, text, key: norm(text)})));
        } else {
          unavailable = true;
          scope = 'summary';
          history.replaceState(null, '', path(1, input.value.trim()));
        }
        render();
      };
      script.onload = script.onerror = finish;
      script.src = passages;
      document.head.append(script);
    }
    function context(el, text, word, shorten=false) {
      const offset = norm(text).indexOf(word);
      if (!word || offset < 0) { el.textContent = text; return; }
      let start = 0, end = 0, pos = 0;
      for (const c of text) {
        const len = norm(c).length;
        if (pos <= offset && len) start = end;
        pos += len;
        end += c.length;
        if (pos >= offset + word.length) break;
      }
      const before = [...text.slice(0, start)];
      const lead = shorten && before.length > 24 ? '…' + before.slice(-14).join('') : text.slice(0,start);
      el.append(lead, node('mark', text.slice(start,end)), text.slice(end));
    }
    function draw() {
      const pool = filtered.length > 1 ? filtered.filter(p => p !== previous) : filtered;
      if (!pool.length) return;
      const post = pool[Math.floor(Math.random() * pool.length)];
      previous = post;
      const go = node('a', '展卷閱讀');
      const hit = hits.get(post);
      go.href = url(post) + (hit ? '#' + hit.id : '');
      const again = node('button', '換一篇');
      again.prepend(icon('refresh'));
      again.onclick = () => { draw(); $('#dialog-content button')?.focus(); };
      const pair = node('div');
      pair.className = 'pair';
      if (filtered.length > 1) pair.append(again);
      pair.append(go);
      show(post.title, node('p', clean(hit?.text || post.excerpt)), pair);
    }
    $('#draw').onclick = draw;
    $('#draw').hidden = false;
    $('.find').hidden = false;
    function entry(post, marked, words) {
      const box = node('div');
      box.className = 'entry';
      const date = node('time');
      date.dateTime = post.date;
      const [year, month, day] = post.date.split('-');
      date.append(node('b', month + '.' + day), node('small', year));
      const content = node('div');
      const link = node('a');
      const hit = hits.get(post);
      const resume = isShelf() && !words.length && place(post.slug);
      link.href = url(post) + (hit ? '#' + hit.id : '');
      context(link, post.title, words[0]);
      content.append(link);
      const result = (line, label) => {
        const excerpt = node(line ? 'a' : 'p');
        if (line) {
          excerpt.href = url(post) + '#' + line.id;
          excerpt.className = 'match';
          excerpt.append(node('small',label));
        }
        // Keep a source's name and its actual quotation distinct when showing a match.
        const preview = line ? line.text.split('\t').find(cell => words.every(w => norm(cell).includes(w)))
          || line.text : clean(post.excerpt);
        context(excerpt, preview, words.find(w => norm(preview).includes(w)), true);
        content.append(excerpt);
      };
      if (hit) {
        if (hit.source) result(hit, '引文');
        else {
          result(hit, '內文');
          if (hit.citation) result(hit.citation, '引文');
        }
      } else result(null);
      if (resume) {
        const next = node('a', '續讀 · ' + resume.label);
        next.className = 'resume';
        next.href = url(post) + '#resume';
        next.append(icon('right'));
        content.append(next);
      }
      const mark = node('button');
      mark.append(icon('mark'));
      function label() {
        setPressed(mark, marked);
        mark.title = marked ? '移除書籤' : '加入書籤';
        mark.setAttribute('aria-label', mark.title + '「' + post.title + '」');
      }
      label();
      mark.onclick = () => {
        if (!change(post.slug)) return;
        marked = saved().has(post.slug);
        if (isShelf()) render();
        else label();
      };
      box.append(date, content, mark);
      return box;
    }
    const params = () => new URLSearchParams(location.search);
    const isShelf = () => params().get('saved') === '1';
    function path(pg, query) {
      const next = new URL(location.href);
      if (pg > 1) next.searchParams.set('page', pg);
      else next.searchParams.delete('page');
      if (query) next.searchParams.set('q', query);
      else next.searchParams.delete('q');
      if (query && scope === 'full') next.searchParams.set('in', 'text');
      else next.searchParams.delete('in');
      next.hash = pg > 1 || isShelf() ? 'library' : '';
      return next.href;
    }
    function pageLink(n, current, total, direction) {
      const link = node('a');
      if (direction) link.append(icon('right'));
      else link.textContent = n;
      link.setAttribute('aria-label', direction || '第 ' + n + ' 頁');
      if (n < 1 || n > total) link.setAttribute('aria-disabled','true');
      else {
        link.href = path(n, input.value.trim());
        if (n === current) link.setAttribute('aria-current', 'page');
        link.onclick = event => {
          if (!plainClick(event)) return;
          event.preventDefault();
          history.pushState(null, '', link.href);
          render();
          $('#library').scrollIntoView();
        };
      }
      pages.append(link);
    }
    function render() {
      const shelf = isShelf();
      const ids = saved();
      const q = input.value.trim();
      const words = q.split(/\s+/).map(norm).filter(Boolean);
      if (q && !index) index = posts.map(p => norm(p.title) + ' ' + norm(p.excerpt || ''));
      hits.clear();
      const full = scope === 'full' && !!lines;
      filtered = posts.filter((p,i) => {
        if (shelf && !ids.has(p.slug)) return false;
        if (!q) return true;
        if (!words.length) return false;
        const matches = words.every(w => index[i].includes(w));
        if (!full) return matches;
        const accepts = line => words.every(w => line.key.includes(w));
        const passage = lines[i].find(accepts);
        if (!passage) return matches;
        // A phrase may appear in the conversation and in a cited source.
        const source = /^(ref|source)-/.test(passage.id);
        const citation = !source && lines[i].find(line => /^(ref|source)-/.test(line.id) && accepts(line));
        hits.set(p, {...passage, source, citation});
        return true;
      });
      const total = Math.max(1, Math.ceil(filtered.length / size));
      const pg = Math.min(total, Math.max(1, parseInt(params().get('page'),10) || 1));
      hero.hidden = shelf || (pg > 1 && !q);
      $('#draw').disabled = !filtered.length;
      $('#heading').textContent = shelf ? '我的書籤' : q ? '搜尋結果' : pg === 1 ? '最新文章' : '所有文章';
      $('#shelf').classList.toggle('selected',shelf);
      const articles = $('.mast a[href="index.html"]:not(.brand)');
      if (shelf) articles.removeAttribute('aria-current');
      else articles.setAttribute('aria-current','page');
      status.replaceChildren();
      if (shelf || q) {
        status.textContent = filtered.length ? '共 ' + filtered.length + ' 篇' :
          q ? (full ? '查無相符文章' : '標題與摘要無相符結果') : '還沒有書籤。點選文章旁的書籤，即可留在這裡。';
        if (q && passages) {
          const toggle = node('button', full ? '只搜標題與摘要' : '搜尋全文與引文');
          if (loading && scope === 'full') {
            toggle.textContent = '正在載入全文…';
            toggle.disabled = true;
          }
          toggle.onclick = () => {
            scope = full ? 'summary' : 'full';
            if (scope === 'full') loadPassages();
            search();
          };
          status.append(toggle);
          if (unavailable) status.append(node('span','全文暫時無法載入，請重試。'));
        }
        if (q) {
          const clear = node('button', '清除搜尋');
          clear.onclick = () => { input.value = ''; search(); input.focus(); };
          status.append(clear);
        }
        if (shelf) {
          const back = node('a','回到全部文章');
          back.href = 'index.html';
          status.append(back);
        }
      }
      list.replaceChildren(...filtered.slice((pg-1)*size, pg*size).map(p => entry(p,ids.has(p.slug),words)));
      pages.replaceChildren();
      if (total <= 1) return;
      pageLink(pg-1,pg,total,'上一頁');
      const first = Math.max(1,Math.min(pg-2,total-4));
      for (let n = first; n <= Math.min(total,first+4); n++) pageLink(n,pg,total);
      pageLink(pg+1,pg,total,'下一頁');
    }
    function search() {
      const top = libraryBox.getBoundingClientRect().top;
      if (!input.value.trim()) scope = 'summary';
      history.replaceState(null,'',path(1,input.value.trim()));
      render();
      // Starting a search on a later page can reveal the painting above the input.
      const delta = libraryBox.getBoundingClientRect().top - top;
      if (delta > 0) window.scrollBy(0, delta);
    }
    function restore() {
      input.value = params().get('q') || '';
      scope = input.value && passages && params().get('in') === 'text' ? 'full' : 'summary';
      if (scope === 'full') loadPassages();
      render();
    }
    input.addEventListener('input', e => { if (!e.isComposing) search(); });
    input.addEventListener('compositionend',search);
    window.addEventListener('keydown',e => {
      if (dialog.open || e.ctrlKey || e.altKey || e.metaKey || e.target === input) return;
      if (e.key === '/') { e.preventDefault(); input.focus(); }
    });
    window.addEventListener('popstate',restore);
    window.addEventListener('pageshow',e => { if (e.persisted) restore(); });
    window.addEventListener('storage',e => {
      if (e.key === 'ink.shelf' || (isShelf() && e.key?.startsWith('ink.place.'))) render();
    });
    restore();
    if (!hero.hidden && !scrollY) {
      const rect = hero.getBoundingClientRect();
      ripple(rect.width * (innerWidth <= 680 ? .9 : .716), rect.height * .821);
    }
  }

  function reader() {
    const body = document.body;
    const article = $('article');
    const slug = body.dataset.id;
    const save = $('#save');
    const focus = $('#focus');
    const size = $('#type');
    const toc = $('#chapters');
    const chapters = [...article.querySelectorAll('.article-body h2')];
    const paragraphs = [...article.querySelectorAll('.article-body p')];
    chapters.forEach((h,i) => { if (!h.id) h.id = 'chapter-' + (i+1); });
    paragraphs.forEach((p,i) => { if (!p.id) p.id = 'line-' + (i+1); });
    article.querySelectorAll('.refs tbody tr').forEach((tr,i) => { if (!tr.id) tr.id = 'source-' + (i+1); });
    toc.hidden = !chapters.length;
    toc.onclick = () => {
      const links = node('nav');
      const current = chapters.filter(h => h.getBoundingClientRect().top < innerHeight*.4).pop() || chapters[0];
      chapters.forEach(h => {
        const link = node('a',h.textContent);
        link.href = '#' + h.id;
        if (h === current) link.setAttribute('aria-current','location');
        link.onclick = () => dialog.close();
        links.append(link);
      });
      show('本篇目錄',links);
    };
    function savedLabel() {
      const marked = saved().has(slug);
      setPressed(save, marked);
      save.querySelector('span').textContent = marked ? '已收藏' : '收藏';
    }
    savedLabel();
    save.onclick = () => {
      if (change(slug)) { savedLabel(); remember(); }
    };
    window.addEventListener('storage', e => { if (e.key === 'ink.shelf') savedLabel(); });
    window.addEventListener('pageshow', savedLabel);

    // Only opted-in articles have a reading position. Ignore visits to the references.
    const lineText = p => p.textContent.trim().slice(0,64);
    function remember() {
      if (save.getAttribute('aria-pressed') !== 'true' || !paragraphs.length || !saved().has(slug)) return;
      // Moving up to the masthead to open the shelf is not a new reading position.
      if (scrollY < 100 || paragraphs[0].getBoundingClientRect().top > 130) return;
      const current = paragraphs.find(p => p.getBoundingClientRect().bottom > 86);
      if (!current || current.getBoundingClientRect().top >= innerHeight) return;
      const section = chapters.filter(h => h.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
      const label = section?.textContent || '第 ' + (paragraphs.indexOf(current) + 1) + ' 段';
      write('place.' + slug, JSON.stringify({id:current.id, label, text:lineText(current)}));
    }
    let timer;
    window.addEventListener('scroll', () => {
      if (save.getAttribute('aria-pressed') !== 'true') return;
      clearTimeout(timer);
      timer = setTimeout(remember, 450);
    }, {passive:true});
    window.addEventListener('pagehide', remember);
    document.addEventListener('visibilitychange', () => { if (document.hidden) remember(); });
    function enlarge(on) {
      body.classList.toggle('large',on);
      setPressed(size,on);
      size.textContent = on ? '標準字' : '大字';
    }
    enlarge(read('large') === '1');
    function keepPlace(change) {
      const target = [...article.querySelectorAll('p,h2,tr')].find(p => p.getBoundingClientRect().bottom > 85);
      const top = target?.getBoundingClientRect().top;
      change();
      if (target && top < innerHeight && scrollY > 80) window.scrollBy(0,target.getBoundingClientRect().top - top);
      progress();
    }
    size.onclick = () => keepPlace(() => {
      const on = !body.classList.contains('large');
      enlarge(on);
      write('large', on ? '1' : '0');
    });
    setPressed(focus, false);
    focus.onclick = () => keepPlace(() => {
      const on = body.classList.toggle('quiet');
      setPressed(focus,on);
      focus.querySelector('span').textContent = on ? '退出靜讀' : '靜讀';
    });
    window.addEventListener('keydown',e => {
      if (e.key === 'Escape' && !dialog.open && body.classList.contains('quiet')) focus.click();
    });
    article.addEventListener('click',e => {
      const link = e.target.closest('.ref a[href^="#ref-"]');
      if (!link || !plainClick(e) || !dialog.showModal) return;
      const row = document.getElementById(link.hash.slice(1));
      if (!row?.cells || row.cells.length < 3) return;
      e.preventDefault();
      const jump = node('a','查看文末引用表');
      jump.href = link.hash;
      jump.onclick = () => {
        dialog.close();
        $('.back-to-line')?.remove();
        const line = link.closest('p');
        if (!line?.id) return;
        const back = node('a','返回原句');
        back.className = 'back-to-line';
        back.href = '#' + line.id;
        back.onclick = () => requestAnimationFrame(() => {
          back.remove();
          link.focus({preventScroll:true});
        });
        row.cells[row.cells.length-1].append(back);
      };
      const lines = Array.from(row.cells).slice(2).map(c => {
        const copy = c.cloneNode(true);
        copy.querySelector('.back-to-line')?.remove();
        return node('p', copy.textContent);
      });
      const source = node('div', '引文　' + row.cells[0].textContent);
      source.className = 'source-label';
      show(row.cells[1].textContent, ...lines, jump);
      $('#dialog-content').prepend(source);
    });
    function progress() {
      const {top,height} = article.getBoundingClientRect();
      const ratio = Math.max(0,Math.min(1,(68-top)/Math.max(1,height-innerHeight+68)));
      $('#progress').style.transform = 'scaleX(' + ratio + ')';
    }
    $('.reading').hidden = false;
    // Re-locate by text when an edited article has moved the saved paragraph.
    if (location.hash === '#resume') {
      const point = place(slug);
      if (point) {
        const line = paragraphs.find(p => p.id === point.id && lineText(p) === point.text)
          || paragraphs.find(p => lineText(p) === point.text);
        history.replaceState(null,'',line ? '#' + line.id : location.pathname + location.search);
      }
    }
    const destination = document.getElementById(location.hash.slice(1));
    if (destination && article.contains(destination)) {
      // A late video embed or cover can change the height above the target.
      const align = () => destination.scrollIntoView({block:'start'});
      const observer = new ResizeObserver(align);
      const stop = () => {
        observer.disconnect();
        for (const action of ['wheel','touchstart','pointerdown','keydown','hashchange']) window.removeEventListener(action,stop);
      };
      observer.observe(article);
      for (const action of ['wheel','touchstart','pointerdown','keydown','hashchange']) window.addEventListener(action,stop,{passive:true});
      setTimeout(stop, 8000);
      align();
    }
    window.addEventListener('scroll', progress, {passive:true});
    new ResizeObserver(progress).observe(article);
    progress();
  }
})();

// Extra controls for the installed reader. Keep normal browser navigation intact.
(() => {
  if (window.top !== window || document.body.classList.contains('chat')) return;
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const root = document.documentElement;
  const find = selector => document.querySelector(selector);
  const chatLink = find('.mast a[href$="chat.html"]');
  if (installed) root.dataset.homeApp = '';

  function mount() {
    // Only the top document gets the actual keyboard rectangle on iOS.
    const panel = find('#reader-chat');
    const vv = window.visualViewport;
    if (vv && panel) {
      const fitPanel = () => {
        const active = panel.open && vv.scale === 1 && innerHeight - vv.height > 90;
        if (active) {
          panel.style.setProperty('--keyboard-y', vv.offsetTop + 'px');
          panel.style.setProperty('--keyboard-height', vv.height + 'px');
        } else {
          panel.style.removeProperty('--keyboard-y');
          panel.style.removeProperty('--keyboard-height');
        }
      };
      vv.addEventListener('resize', fitPanel);
      vv.addEventListener('scroll', fitPanel);
      panel.addEventListener('close', fitPanel);
    }
    if (!installed || !chatLink || !find('.mast')) return;
    const dock = document.createElement('nav');
    dock.className = 'app-dock';
    dock.setAttribute('aria-label', '常用功能');
    const isPost = document.body.classList.contains('post');
    const query = find('#query');
    const shelf = find('#shelf');
    const home = find('.mast .brand').href;
    const icons = {
      ask: 'M20 15a4 4 0 0 1-4 4H9l-5 3v-7a10 10 0 0 1-1-5 8 8 0 0 1 8-7h2a8 8 0 0 1 8 8q0 2-1 4ZM8 11h.1m3.8 0h.1m3.8 0h.1',
      back: 'm15 4-8 8 8 8',
      share: 'M12 15V2m-4 4 4-4 4 4M7 9H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1h-2'
    };
    const icon = key => '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">' +
      (icons[key] ? '<path d="' + icons[key] + '"/>' : '<use href="#i-' + key + '"/>') + '</svg>';
    function item(label, key, action) {
      const link = typeof action === 'string';
      const el = document.createElement(link ? 'a' : 'button');
      if (link) el.href = action;
      else { el.type = 'button'; el.onclick = action; }
      el.innerHTML = icon(key);
      el.append(label);
      dock.append(el);
      return el;
    }
    const setCurrent = (button, current) => {
      if (current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    };
    if (isPost) {
      // Return to the preceding list when possible. A bookmark may have no history.
      item('返回', 'back', () => {
        if (history.length > 1 && document.referrer.startsWith(location.origin + '/') &&
            new URL(document.referrer).pathname !== location.pathname) history.back();
        else location.assign(home);
      });
      const save = find('#save');
      if (save) dock.append(save);
      const feedback = document.createElement('div');
      feedback.className = 'app-toast';
      feedback.setAttribute('role','status');
      document.body.append(feedback);
      let timer;
      item('分享', 'share', async () => {
        const url = location.origin + location.pathname;
        const title = find('article h1')?.textContent || document.title;
        if (navigator.share) {
          try { await navigator.share({ title, url }); return; }
          catch (error) { if (error.name === 'AbortError') return; }
        }
        try {
          await navigator.clipboard.writeText(url);
          feedback.textContent = '已複製文章連結';
          clearTimeout(timer);
          timer = setTimeout(() => { feedback.textContent = ''; }, 1800);
        } catch {
          window.prompt('複製文章連結', url);
        }
      });
      // Move the real selection-aware control so pointerdown still captures the quote.
      const ask = find('#ask-passage');
      if (ask) {
        const slot = document.createElement('div');
        slot.className = 'app-ask';
        slot.innerHTML = icon('ask');
        slot.append(ask);
        dock.append(slot);
      } else item('問答','ask', () => chatLink.click());
      const slug = document.body.dataset.id;
      const remember = () => {
        try {
          // Existing bookmark state is the only opt-in to saving reading progress.
          if (save?.getAttribute('aria-pressed') === 'true' && localStorage.getItem('ink.place.' + slug))
            localStorage.setItem('ink.lastSaved',slug);
        } catch {}
      };
      window.addEventListener('pagehide', remember);
      document.addEventListener('visibilitychange', () => { if (document.hidden) remember(); });
    } else {
      const articles = item('文章','book',home);
      const search = item('搜尋','search',query ? () => {
        query.focus({preventScroll:true});
        query.scrollIntoView({block:'center'});
      } : home + '#library');
      const bookmarks = item('書籤','mark',shelf.href);
      item('問答','ask',() => chatLink.click());
      const resume = document.createElement('a');
      resume.className = 'app-resume';
      resume.hidden = true;
      if (query) find('#library').prepend(resume);
      function update() {
        const saved = new URLSearchParams(location.search).get('saved') === '1';
        setCurrent(articles, !!query && !query.value && !saved);
        setCurrent(search, !!query && !!query.value && !saved);
        setCurrent(bookmarks, saved);
        resume.hidden = true;
        if (!query || saved || query.value || new URLSearchParams(location.search).has('page')) return;
        try {
          const slug = localStorage.getItem('ink.lastSaved');
          if (!slug || !JSON.parse(localStorage.getItem('ink.shelf') || '[]').includes(slug)) return;
          const pos = JSON.parse(localStorage.getItem('ink.place.' + slug));
          if (!pos || !/^line-[1-9]\d*$/.test(pos.id)) return;
          const post = JSON.parse(find('#collection').textContent).posts.find(p => p.slug === slug);
          if (!post) return;
          const title = document.createElement('span');
          title.textContent = post.title;
          resume.replaceChildren('接著讀', title, '›');
          resume.href = 'posts/' + encodeURIComponent(slug) + '.html#resume';
          resume.hidden = false;
        } catch {}
      }
      if (query) {
        query.enterKeyHint = 'search';
        query.addEventListener('keydown', e => {
          if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) query.blur();
        });
        new MutationObserver(update).observe(find('#entries'), {childList:true});
      }
      window.addEventListener('pageshow', update);
      update();
    }
    document.body.append(dock);
  }
  // The reading tools and the optional chat bridge install their handlers first.
  if (document.readyState === 'complete') mount();
  else document.addEventListener('DOMContentLoaded', mount, {once:true});
})();

// Loaded after the blog reader. Do not load a third-party frame while reading.
(() => {
  const link = document.querySelector('.mast a[href$="chat.html"]');
  if (window !== window.top || !link || document.body.classList.contains('chat') || !window.HTMLDialogElement) return;
  const chat = 'https://chat.3333444.xyz';
  const article = document.querySelector('.article-body');
  const bar = document.querySelector('.reading');
  const wide = matchMedia('(min-width: 1060px)');
  const panel = document.createElement('dialog');
  panel.id = 'reader-chat';
  panel.setAttribute('aria-label','隨文問答');
  panel.innerHTML = `
    <div class="ask-nav">
      <button class="ask-close" type="button" autofocus>‹　${bar ? '返回原文' : '返回博客'}</button>
      <span>隨文問答</span>
      <a href="${chat}/" rel="noopener noreferrer" target="_blank">獨立開啟 ↗</a>
    </div>
    <div class="ask-note" hidden>
      <div role="status"></div>
      <button type="button">複製提問</button>
    </div>
    <div class="ask-host"><div class="ask-loading" role="status">正在開啟問答…</div></div>`;
  document.body.append(panel);
  const note = panel.querySelector('.ask-note');
  const copy = note.querySelector('button');
  const status = note.querySelector('[role=status]');
  const close = panel.querySelector('.ask-close');
  const loading = panel.querySelector('.ask-loading');
  const button = document.createElement('button');
  button.id = 'ask-passage';
  button.type = 'button';
  button.setAttribute('aria-controls',panel.id);
  button.textContent = '問答';
  button.title = '選取正文中的一句話，就可以問這句';
  if (bar && article) bar.querySelector('#focus').before(button);
  let frame, ready = false, pending = '', serial = 0, highlighted, timer, originator;
  let pressed = null;
  function selection() {
    const sel = getSelection();
    if (!article || !sel || !sel.rangeCount || sel.isCollapsed ||
        !article.contains(sel.anchorNode) || !article.contains(sel.focusNode)) return null;
    const range = sel.getRangeAt(0);
    const part = range.cloneContents();
    part.querySelectorAll('.who,.gloss,.annotation,sup,button,.refs').forEach(el => el.remove());
    const text = part.textContent.replace(/\s+/g,' ').trim();
    const line = range.startContainer.parentElement?.closest('p');
    return text ? {text, line} : null;
  }
  function showChoice() {
    const value = selection() ? '問這句' : '問答';
    if (button.textContent !== value) button.textContent = value;
    button.classList.toggle('has-selection',value !== '問答');
  }
  if (bar) document.addEventListener('selectionchange',showChoice);
  function notify(text, allowCopy = false) {
    note.hidden = !text;
    status.textContent = text;
    copy.hidden = !allowCopy;
  }
  copy.onclick = async () => {
    if (!pending) return;
    try {
      await navigator.clipboard.writeText(pending);
      notify('已複製，請貼到下方輸入框。');
    } catch {
      notify(pending);
      const range = document.createRange();
      range.selectNodeContents(status);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
  };
  function sendDraft() {
    if (!panel.open || !pending || pending.length > 2048 || !ready) return;
    frame.contentWindow.postMessage({type:'reader.draft', id:serial, draft:pending},chat);
  }
  function sendPalette() {
    frame?.contentWindow?.postMessage({type:'reader.connect', dark:document.documentElement.dataset.palette === 'dark' ||
      (!document.documentElement.dataset.palette && matchMedia('(prefers-color-scheme: dark)').matches)},chat);
  }
  let legacyTimer;
  function reveal() {
    clearTimeout(legacyTimer);
    if (ready) return;
    ready = true;
    frame.style.visibility = 'visible';
    loading.hidden = true;
    sendDraft();
  }
  window.addEventListener('message', e => {
    if (!frame || e.origin !== chat || e.source !== frame.contentWindow) return;
    if (e.data?.type === 'buddha.ready') {
      sendPalette();
      // A previous deployment understands reader.connect but has no render acknowledgement.
      clearTimeout(legacyTimer);
      if (!ready && !e.data.waitsForLayout) legacyTimer = setTimeout(reveal, 2400);
    } else if (e.data?.type === 'buddha.rendered') {
      reveal();
    } else if (e.data?.type === 'buddha.draft' && e.data.id === serial && panel.open) {
      clearTimeout(timer);
      if (e.data.accepted) {
        pending = '';
        notify('');
      } else notify('已保留原草稿。想加入選文，可複製後貼上。',true);
    }
  });
  function load() {
    if (frame) return;
    frame = document.createElement('iframe');
    frame.referrerPolicy = 'no-referrer';
    frame.allow = 'web-share ' + chat;
    frame.title = '法語禪心 · 佛法問答';
    frame.style.visibility = 'hidden';
    frame.src = chat + '/';
    setTimeout(() => {
      if (!ready) loading.textContent = '載入較久，您可以先返回原文，或點右上方獨立開啟。';
    },9000);
    frame.addEventListener('load', sendPalette);
    panel.querySelector('.ask-host').append(frame);
    new MutationObserver(sendPalette).observe(document.documentElement,{attributes:true,attributeFilter:['data-palette']});
  }
  function split(enable, line) {
    if (document.body.classList.contains('reading-with-chat') === enable) return;
    const anchor = line || [...document.querySelectorAll('.article-body p[id]')].find(p=>p.getBoundingClientRect().bottom>92);
    const top = anchor?.getBoundingClientRect().top;
    document.body.classList.toggle('reading-with-chat',enable);
    if (anchor && top < innerHeight && scrollY > 1)
      window.scrollBy(0,anchor.getBoundingClientRect().top-top);
  }
  function open(trigger, chosen) {
    originator = trigger;
    highlighted?.classList.remove('asked-line');
    highlighted = chosen?.line;
    highlighted?.classList.add('asked-line');
    if (chosen) getSelection().removeAllRanges();
    const long = chosen?.text?.length > 240;
    serial++;
    clearTimeout(timer);
    pending = chosen?.draft || (chosen && !long ? '「' + chosen.text + '」這句話該怎麼理解？' : '');
    notify(long ? '選文較長，請選取 240 字以內的一段再試。' : '');
    if (!panel.open) {
      if (bar && wide.matches) {
        split(true,highlighted);
        panel.show();
      } else panel.showModal();
    }
    button.setAttribute('aria-expanded','true');
    close.focus({preventScroll:true});
    load();
    sendDraft();
    if (pending.length > 2048) {
      notify('這段引文較長，可完整複製後貼上編輯。',true);
      return;
    }
    if (pending) timer = setTimeout(() => {
      if (pending && panel.open) notify('可複製選句，再貼到下方輸入框。',true);
    },9000);
  }
  if (bar && article) {
    article.dataset.askSource = 'true';
    article.addEventListener('ink:ask-source',e => {
      const {trigger, line, draft} = e.detail;
      open(trigger,{line, draft});
    });
  }
  button.addEventListener('pointerdown',() => { pressed = selection(); });
  button.addEventListener('pointercancel',() => { pressed = null; });
  button.onclick = e => {
    const choice = (e.detail && pressed) || selection();
    pressed = null;
    if (panel.open && !choice) panel.close();
    else open(button,choice);
  };
  link.href = chat + '/';
  link.rel = 'noreferrer';
  link.onclick = e => {
    if (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    open(link,null);
  };
  close.onclick = () => panel.close();
  document.addEventListener('keydown', e => {
    if (panel.open && e.key === 'Escape' && !document.querySelector('dialog:modal')) panel.close();
  });
  wide.addEventListener('change',()=>{if (bar && panel.open) panel.close()});
  panel.onclose = () => {
    clearTimeout(timer);
    serial++;
    pending = '';
    notify('');
    const pos = highlighted?.getBoundingClientRect();
    split(false,pos && pos.bottom > 56 && pos.top < innerHeight ? highlighted : null);
    highlighted?.classList.remove('asked-line');
    highlighted = null;
    button.setAttribute('aria-expanded','false');
    originator?.focus({preventScroll:true});
    showChoice();
  };
})();
