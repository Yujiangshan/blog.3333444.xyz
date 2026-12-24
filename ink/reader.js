// Article reading controls. Keep the published paragraphs and their IDs intact.
(() => {
  const $ = sel => document.querySelector(sel);
  const make = (tag, name, text) => {
    const el = document.createElement(tag);
    if (name) el.className = name;
    if (text) el.textContent = text;
    return el;
  };
  const article = $('.article-body');
  const bar = $('.reading');
  if (!article || !bar) return;

  const paragraphs = [...article.querySelectorAll('p')];
  const chapters = [...article.querySelectorAll('h2')];
  const body = document.body;
  body.classList.add('book');
  // Some older posts use their title as the cover alt text. Avoid a second
  // heading when the image is unavailable, e.g. in an offline preview.
  for (const cover of document.querySelectorAll('article > img')) {
    const hideMissing = () => { if (!cover.naturalWidth) cover.hidden = true; };
    if (cover.complete) hideMissing();
    else cover.addEventListener('error', hideMissing, {once:true});
  }

  // Support the bracketed text format used in the early posts as well as newer spans.
  let previous;
  for (const p of paragraphs) {
    let who = p.querySelector(':scope > .who');
    const first = p.firstChild;
    if (!who && first?.nodeType === Node.TEXT_NODE) {
      const match = first.data.match(/^\[([\u3400-\u9fff]{1,8})\]/);
      if (match) {
        who = make('span','who',match[0]);
        first.deleteData(0,match[0].length);
        p.prepend(who);
      }
    }
    if (!who) { previous = null; continue; }
    const name = who.textContent.replace(/^\[|\]$/g,'');
    who.dataset.name = name;
    p.classList.add('speech');
    if (name.length > 2) who.classList.add('long-name');
    if (name === '不二') who.classList.add('who-buer');
    if (name === '一念') who.classList.add('who-yinian');
    if (previous === name && p.previousElementSibling?.classList.contains('speech')) {
      p.classList.add('continued');
    }
    previous = name;
  }

  // A changed Studio schedule cannot be inferred from the old date in the HTML.
  // Keep the article opening steady even when oEmbed responds late.
  const video = $('#yt-box');
  if (video) {
    const date = $('article .article-date');
    const channel = video.querySelector('.yt-wait a')?.cloneNode(true);
    const link = make('span','film');
    if (date) date.replaceChildren(make('span','published',date.textContent),link);
    else video.before(link);
    if (channel) {
      channel.textContent = '前往 YouTube 頻道 ↗';
      link.append(channel);
    }
    video.hidden = true;
    const film = make('button','watch','觀看動畫');
    film.setAttribute('aria-controls',video.id);
    function toggleFilm(open) {
      video.hidden = !open;
      film.setAttribute('aria-expanded', String(open));
      film.textContent = open ? '收起動畫' : '觀看動畫';
      // Unload a playing iframe when closing it so sound cannot continue in the background.
      const player = video.querySelector('iframe');
      if (!player) return;
      if (!open && player.hasAttribute('src')) {
        player.dataset.video = player.getAttribute('src');
        player.removeAttribute('src');
      } else if (open && player.dataset.video) player.src = player.dataset.video;
    }
    const available = () => {
      if (!video.querySelector('iframe')) return;
      observer.disconnect();
      toggleFilm(false);
      link.replaceChildren(film);
    };
    const observer = new MutationObserver(available);
    observer.observe(video,{childList:true});
    available();
    film.onclick = () => toggleFilm(video.hidden);
  }

  // Combine a sentence's sources under one in-context note, preserving the original table.
  let openNote;
  function closeNote(returnFocus=false) {
    if (!openNote) return;
    const {panel, trigger} = openNote;
    trigger.setAttribute('aria-expanded','false');
    trigger.removeAttribute('aria-controls');
    panel.remove();
    openNote = null;
    if (returnFocus) trigger.focus({preventScroll:true});
  }
  for (const p of paragraphs) {
    const refs = [...p.querySelectorAll('sup.ref a[href^="#ref-"]')];
    if (!refs.length) continue;
    const rows = refs.map(a => document.getElementById(a.hash.slice(1)));
    if (rows.some(row => !row?.cells || row.cells.length < 3)) continue;
    const trigger = make('button','gloss');
    trigger.setAttribute('aria-label','查看出處 ' + refs.map(a=>a.textContent).join('、'));
    trigger.setAttribute('aria-expanded','false');
    trigger.type = 'button';
    p.append(trigger);
    p.classList.add('annotated');
    trigger.onclick = () => {
      const wasOpen = openNote?.trigger === trigger;
      const y = trigger.getBoundingClientRect().top;
      closeNote();
      if (wasOpen) return;
      const panel = make('aside','annotation');
      panel.id = 'note-' + p.id;
      panel.setAttribute('aria-label','本句出處');
      for (const row of rows) {
        const cells = [...row.cells];
        const source = make('div','attribution');
        source.append(make('span','code',cells[0].textContent),document.createTextNode(cells[1].textContent));
        panel.append(source);
        for (const cell of cells.slice(2)) {
          const copy = cell.cloneNode(true);
          copy.querySelector('.back-to-line')?.remove();
          panel.append(make('blockquote','',copy.textContent));
        }
      }
      const hide = make('button','fold','收起註文');
      hide.onclick = () => {
        closeNote(true);
        if (trigger.getBoundingClientRect().top < 54) p.scrollIntoView({block:'start'});
      };
      panel.append(hide);
      trigger.setAttribute('aria-controls',panel.id);
      trigger.setAttribute('aria-expanded','true');
      p.after(panel);
      openNote = {trigger,panel};
      const shift = trigger.getBoundingClientRect().top - y;
      if (Math.abs(shift)>1) window.scrollBy(0,shift);
      const overflow = panel.getBoundingClientRect().bottom - innerHeight + 18;
      if (overflow > 0) window.scrollBy(0, Math.max(0, Math.min(overflow, p.getBoundingClientRect().top - 76)));
    };
  }

  // Preview changes live, keeping the first visible paragraph on the same line.
  const type = $('#type');
  const tools = make('section','typeset');
  tools.id = 'typeset';
  tools.hidden = true;
  tools.setAttribute('aria-label','閱讀排版');
  bar.append(tools);
  type.textContent = '排版';
  type.removeAttribute('aria-pressed');
  type.setAttribute('aria-expanded','false');
  type.setAttribute('aria-controls',tools.id);
  const prefs = {};
  try { Object.assign(prefs,JSON.parse(localStorage.getItem('ink.typeset'))); } catch {}
  const rows = [
    ['face','字體',['宋體','黑體','霞鶩文楷'],2],
    ['size','字號',['小','標準','大','特大'],body.classList.contains('large') ? 2 : 1],
    ['space','行距',['緊湊','適中','寬鬆'],1]
  ];
  const blocks = [...article.querySelectorAll('h2,p,tbody tr')];
  function preserve(change) {
    const anchor = blocks.find(el => el.getBoundingClientRect().bottom > 86);
    const top = anchor?.getBoundingClientRect().top;
    change();
    if (anchor && top < innerHeight && scrollY > 80) window.scrollBy(0,anchor.getBoundingClientRect().top - top);
  }
  body.classList.remove('large');
  const controls = {};
  const sample = make('div','type-sample','一念問道，不二解惑');
  const caption = make('div','type-caption');
  caption.setAttribute('role','status');
  const reset = make('button','type-reset','恢復預設');
  reset.type = 'button';
  const foot = make('div','type-foot');
  foot.append(caption,reset);
  let previewId = 0;
  async function preview() {
    const current = ++previewId;
    const size = Math.round(parseFloat(getComputedStyle(article).fontSize)) + ' px';
    const show = label => {
      if (current === previewId) caption.textContent = label + ' · ' + size;
    };
    if (prefs.face === 1) return show('黑體');
    const family = prefs.face === 2 ? 'Ink Wen Kai' : 'Ink Song';
    const label = prefs.face === 2 ? '霞鶩文楷' : '宋體';
    show('載入字體中');
    try {
      const loaded = await document.fonts.load('20px "' + family + '"', sample.textContent);
      if (loaded.length) return show(label);
    } catch { /* Offline readers may still have a system font. */ }
    show('裝置字體');
  }
  function saveLayout() {
    try { localStorage.setItem('ink.typeset', JSON.stringify(prefs)); } catch {}
    preview();
  }
  for (const [key,label,choices,initial] of rows) {
    const group = make('div','setting');
    group.setAttribute('role','group');
    group.setAttribute('aria-label',label);
    group.append(make('span','',label));
    const buttons = choices.map((text,i) => {
      const button = make('button','',text);
      button.type = 'button';
      button.onclick = () => {
        preserve(() => apply(i));
        saveLayout();
      };
      group.append(button);
      return button;
    });
    function apply(next) {
      prefs[key] = next;
      body.dataset[key] = String(next);
      buttons.forEach((el,i) => el.setAttribute('aria-pressed', String(i===next)));
    }
    controls[key] = apply;
    apply(Number.isInteger(prefs[key]) && buttons[prefs[key]] ? prefs[key] : initial);
    tools.append(group);
  }
  reset.onclick = () => {
    preserve(() => { controls.face(2); controls.size(1); controls.space(1); });
    saveLayout();
  };
  tools.append(sample,foot);
  function menu(open) {
    tools.hidden = !open;
    type.setAttribute('aria-expanded',String(open));
    if (open) preview();
  }
  type.onclick = () => menu(tools.hidden);
  document.addEventListener('pointerdown',e => {
    if (!tools.contains(e.target) && e.target !== type) menu(false);
  });
  document.addEventListener('focusin',e => {
    if (!tools.contains(e.target) && e.target !== type) menu(false);
  });
  document.addEventListener('keydown',e => {
    if (e.key !== 'Escape' || $('dialog[open]')) return;
    if (!tools.hidden) { menu(false); type.focus(); }
    else if (openNote) closeNote(true);
  });
  $('#focus').addEventListener('click',() => {
    menu(false);
    if (openNote) preserve(() => closeNote());
    if (video && !video.hidden) preserve(() => $('.watch')?.click());
  },true);

  // Don't let a later sentence appear without a speaker after scrolling into a long turn.
  const tally = make('span','tally');
  if (chapters.length > 1) $('#chapters').append(tally);
  let prior, pending;
  function locate() {
    pending = false;
    const reached = chapters.filter(c=>c.getBoundingClientRect().top < innerHeight*.4).length;
    if (chapters.length>1) tally.textContent = Math.max(1,reached) + ' / ' + chapters.length;
    const first = paragraphs.find(el => el.getBoundingClientRect().bottom > 70);
    if (prior !== first) {
      prior?.classList.remove('leading');
      first?.classList.add('leading');
      prior = first;
    }
  }
  function update() {
    if (!pending) { pending = true; requestAnimationFrame(locate); }
  }
  window.addEventListener('scroll',update,{passive:true});
  new ResizeObserver(update).observe(article);
  locate();
})();
