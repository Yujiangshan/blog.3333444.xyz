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
        // Optional reading tools belong to this source, not to the whole paragraph.
        article.dispatchEvent(new CustomEvent('ink:source', {detail:{line:p, row, panel, source}}));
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

// The catalogue is built from footnotes actually linked by the articles. No chat
// request, separate search download or account is required to follow a citation.
;((catalogue) => {
  const root = document.querySelector('.article-body');
  const slug = document.body.dataset.id;
  if (!root || !slug || !document.querySelector('.reading')) return;
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  const action = (name, label, icon) => {
    const el = make('button', name, label);
    el.type = 'button';
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const use = document.createElementNS(svg.namespaceURI,'use');
    svg.setAttribute('class','icon');
    svg.setAttribute('aria-hidden','true');
    use.setAttribute('href','#i-' + icon);
    svg.append(use);
    el.prepend(svg);
    return el;
  };
  function matching(keys) {
    const entries = [];
    for (const [other, post] of Object.entries(catalogue)) {
      if (other === slug) continue;
      const hit = Object.entries(post.notes).find(([, [, ids]]) => ids.some(id => keys.includes(id)));
      if (!hit) continue;
      const [ref,[line,ids]] = hit;
      const url = encodeURIComponent(other) + '.html?cite=' + encodeURIComponent(ref) + '#' + encodeURIComponent(line);
      entries.push({url, title:post.title, key:ids.find(id=>keys.includes(id))});
    }
    return entries;
  }
  function readingList(matches, keys, id) {
    const box = make('section','study-links');
    box.id = id;
    box.hidden = true;
    const heading = make('div','study-heading',
      '同一典籍的其他文章' + (keys.length === 1 ? '　·　' + keys[0] : ''));
    box.append(heading);
    const list = make('ul','study-list');
    box.append(list);
    for (const [i, entry] of matches.entries()) {
      const item = make('li','');
      item.hidden = i >= 3;
      const link = make('a','',entry.title);
      link.href = entry.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.title = '另開分頁，定位到引用這部典籍的段落';
      if (keys.length > 1) link.prepend(make('small','study-code',entry.key));
      link.append(make('span','study-arrow','↗'));
      item.append(link);
      list.append(item);
    }
    if (matches.length > 3) {
      const more = make('button','study-more','再看 ' + (matches.length - 3) + ' 篇');
      more.type = 'button';
      more.onclick = () => {
        const first = list.querySelector('li[hidden] a');
        for (const item of list.children) item.hidden = false;
        more.remove();
        first?.focus({preventScroll:true});
      };
      box.append(more);
    }
    return box;
  }
  root.addEventListener('ink:source', e => {
    const {line, row, panel, source} = e.detail;
    const [,keys=[], inherited] = catalogue[slug]?.notes[row.id] || [];
    const code = row.cells[0].textContent.trim();
    const printed = row.cells[1].textContent.trim();
    const copy = row.cells[2].cloneNode(true);
    copy.querySelectorAll('.back-to-line').forEach(el=>el.remove());
    const quote = copy.textContent.trim();
    const group = make('div','study-actions');
    group.setAttribute('role','group');
    group.setAttribute('aria-label',code + ' 引文選項');
    group.dataset.ref = row.id;
    if (inherited) {
      source.lastChild.textContent = inherited;
    }
    if (quote && root.dataset.askSource) {
      const ask = action('study-ask','請教此句','lotus');
      ask.setAttribute('aria-controls','reader-chat');
      ask.onclick = () => {
        const post = document.querySelector('article h1')?.textContent.trim() || slug;
        const where = inherited || printed;
        const title = !where || !keys.length ? '〈' + post + '〉引文 ' + code + (where ? '　' + where : '') : where;
        const draft = title + '\n' + quote + '\n\n這句話該怎麼理解？';
        root.dispatchEvent(new CustomEvent('ink:ask-source',{detail:{trigger:ask, line, draft}}));
      };
      group.append(ask);
    }
    let list;
    const matches = keys.length ? matching(keys) : [];
    if (matches.length) {
      const related = action('study-related','延伸閱讀','book');
      const id = 'reading-' + line.id + '-' + row.id;
      related.append(make('span','study-count',String(matches.length)));
      related.setAttribute('aria-expanded','false');
      related.setAttribute('aria-controls',id);
      list = readingList(matches,keys,id);
      related.onclick = () => {
        list.hidden = !list.hidden;
        related.setAttribute('aria-expanded',String(!list.hidden));
        if (!list.hidden && list.getBoundingClientRect().top > innerHeight - 180) {
          const top = Math.min(innerHeight * .34, 150);
          window.scrollBy(0, Math.max(0,group.getBoundingClientRect().top - top));
        }
      };
      group.append(related);
    }
    if (group.childElementCount) panel.append(group);
    if (list) panel.append(list);
  });
  // Only open a deep link whose source and line really belong together.
  const selected = new URLSearchParams(location.search).get('cite');
  const destination = catalogue[slug]?.notes[selected]?.[0];
  if (!selected || !destination || location.hash !== '#' + encodeURIComponent(destination)) return;
  const line = document.getElementById(destination);
  if (!line || ![...line.querySelectorAll('sup.ref a')].some(a => a.hash === '#' + selected)) return;
  line.querySelector('.gloss')?.click();
  const actions = line.nextElementSibling?.querySelectorAll('.study-actions') || [];
  for (const group of actions) {
    if (group.dataset.ref === selected && actions.length > 1) {
      let label = group.previousElementSibling;
      while (label && !label.classList.contains('attribution')) label = label.previousElementSibling;
      label?.classList.add('study-current');
    }
  }
})({"2026-12-26-ai-能成佛嗎":{"title":"AI 能成佛嗎？它比我還像菩薩","notes":{"ref-S19":["line-31",["T0223"]],"ref-S20":["line-139",["T0223"]],"ref-S21":["line-33",["T1509"]],"ref-S22":["line-40",["T1509"]],"ref-S23":["line-60",["T1911"]],"ref-S24":["line-71",["T1911"]],"ref-S25":["line-96",["T0374"]],"ref-S25a":["line-99",["T0374"]],"ref-S26":["line-103",["T1932"]],"ref-S27":["line-121",["T1932"]],"ref-S28":["line-23",["T1509"]],"ref-S29":["line-38",["T0099"]],"ref-S30":["line-88",["T0374"]],"ref-S31":["line-88",["T1509"]],"ref-S32":["line-40",["T0223"]],"ref-S33":["line-141",["T1509"]],"ref-S34":["line-143",["T1509"]]}},"2026-12-25-愛因斯坦說-過去和現在的分別只是錯覺-佛陀同意嗎":{"title":"愛因斯坦說，過去和現在的分別只是錯覺，佛陀同意嗎？","notes":{"ref-S6":["line-57",["T1509"]],"ref-S7":["line-69",["T1428"]],"ref-S8":["line-44",["T1558"]],"ref-S9":["line-44",["T1558"]],"ref-S10":["line-81",["T1858"]],"ref-S11":["line-54",["T1858"]],"ref-S12":["line-64",["T1564"]]}},"2026-12-23-世界的盡頭走不到-佛陀為什麼說非到不可":{"title":"世界的盡頭走不到，佛陀為什麼說非到不可？","notes":{"ref-S4":["line-66",["T0099"]],"ref-S5":["line-74",["T0099"]],"ref-S6":["line-12",["T0099"]],"ref-S7":["line-49",["T0099"]],"ref-S11":["line-84",["T0099"]],"ref-S20":["line-84",["T0099"]],"ref-S21":["line-61",["T0026"]],"ref-S22":["line-70",["T0099"]],"ref-S23":["line-77",["T0099"]]}},"2026-12-22-一句話早就說完了-業怎麼留到十年後":{"title":"一句話早就說完了，業怎麼留到十年後？","notes":{"ref-S1":["line-11",["T1558"]],"ref-S1a":["line-2",["T1558"]],"ref-S1b":["line-14",["T1558"]],"ref-S4":["line-19",["T1558"]],"ref-S5":["line-18",["T1558"]],"ref-S6":["line-28",["T1558"]],"ref-S7":["line-24",["T1558"]],"ref-S8":["line-40",["T1558"]],"ref-S9":["line-42",["T1558"]],"ref-S9a":["line-44",["T1558"]],"ref-S10":["line-46",["T1558"]],"ref-S11":["line-51",["T1558"]],"ref-S14":["line-45",["T1558"]],"ref-S16":["line-33",["T1564"]]}},"2026-12-21-殺人無數的他-能用哪一句真話救人":{"title":"殺人無數的他，能用哪一句真話救人？","notes":{"ref-S1":["line-5",["T0125"]],"ref-S1a":["line-8",["T0125"]],"ref-S2":["line-29",["T0125"]],"ref-S2a":["line-29",["T0125"]],"ref-S3":["line-30",["T0125"]],"ref-S3a":["line-31",["T0125"]],"ref-S4":["line-27",["T0125"]],"ref-S4a":["line-34",["T0125"]],"ref-S5":["line-36",["T0125"]],"ref-S5a":["line-36",["T0125"]],"ref-S6":["line-37",["T0125"]],"ref-S6a":["line-3",["T0125"]],"ref-S7":["line-1",["T0125"]],"ref-S7a":["line-10",["T0125"]],"ref-S7b":["line-10",["T0125"]],"ref-S8":["line-11",["T0125"]],"ref-S8a":["line-2",["T0125"]],"ref-S9":["line-3",["T0125"]],"ref-S10":["line-13",["T0125"]],"ref-S11":["line-16",["T0125"]],"ref-S11a":["line-20",["T0125"]],"ref-S11b":["line-21",["T0125"]],"ref-S11c":["line-23",["T0125"]],"ref-S12":["line-19",["T0125"]],"ref-S12a":["line-39",["T0125"]],"ref-S12b":["line-50",["T0125"]]}},"2026-12-19-西遊記-裡-白紙也叫真經-唐僧為什麼還得回去換":{"title":"《西遊記》裡，白紙也叫真經，唐僧為什麼還得回去換？","notes":{"ref-S6":["line-16",["T2008"]],"ref-S7":["line-25",["T2008"]],"ref-S8":["line-29",["T2008"]],"ref-S9":["line-38",["T2008"]],"ref-S10":["line-41",["T0262"]],"ref-S11":["line-43",["T2008"]],"ref-S12":["line-46",["T2008"]],"ref-S13":["line-51",["T0262"]],"ref-S14":["line-53",["T0262"]],"ref-Z3":["line-59",["X0611"]]}},"2026-12-19-天女散花-為什麼舍利弗用神通也撥不掉":{"title":"天女散花，為什麼舍利弗用神通也撥不掉？","notes":{"ref-S1":["line-4",["T0475"]],"ref-S2":["line-12",["T0475"]],"ref-S3":["line-27",["T0475"]],"ref-S4":["line-37",["T0475"]],"ref-S5":["line-22",["T0475"]],"ref-S6":["line-34",["T0475"]],"ref-N1":["line-25",["T1775"]],"ref-N2":["line-40",["T1775"]],"ref-N3":["line-49",["T1775"]],"ref-N4":["line-19",["T1775"]]}},"2026-12-19-莊周夢蝶和-金剛經-的-如夢-在問同一件事嗎":{"title":"莊周夢蝶和《金剛經》的「如夢」，在問同一件事嗎？","notes":{"ref-S1":["line-24",["T0235"]],"ref-S2":["line-21",["T0235"]],"ref-S3":["line-28",["T0235"]]}},"2026-12-14-太陽會燒乾大海嗎-佛經把海量到一個人身上":{"title":"太陽會燒乾大海嗎？佛經把海量到一個人身上","notes":{"ref-S1":["line-13",["T0026"]],"ref-S2":["line-5",["T0026"],"《中阿含》（T0026）"],"ref-S3":["line-7",["T0026"],"《中阿含》（T0026）"],"ref-S4":["line-54",["T0026"],"《中阿含》（T0026）"],"ref-S5":["line-53",["T0026"],"《中阿含》（T0026）"],"ref-S6":["line-56",["T0026"],"《中阿含》（T0026）"],"ref-S7":["line-26",["T0026"],"《中阿含》（T0026）"],"ref-S8":["line-59",["T0026"],"《中阿含》（T0026）"],"ref-S9":["line-62",["T0026"],"《中阿含》（T0026） （經末）"],"ref-C1":["line-32",["T1509"]]}},"2026-12-13-佛陀准吃肉-為什麼還要吃素-楞伽經一枚銅錢點破":{"title":"佛陀准吃肉，為什麼還要吃素？楞伽經一枚銅錢點破","notes":{"ref-V1":["line-2",["T1428"]],"ref-V2":["line-14",["T1428"],"《四分律》 （T1428 卷 42）"],"ref-V3":["line-26",["T0670"]],"ref-V4":["line-3",["T0670"],"《楞伽阿跋多羅寶經》 卷 4 偈（T670）"],"ref-V5":["line-41",["T0670"],"《楞伽阿跋多羅寶經》 卷 4（T670）"],"ref-V6":["line-25",["T0672"]],"ref-V7":["line-35",["T0672"],"《大乘入楞伽經》 卷 6（T672）"],"ref-V8":["line-32",["T0374"]],"ref-C1":["line-21",["X0326"]]}},"2026-12-10-宇宙才-138-億年-佛經的-一劫-有多長-一座鐵城的芥子點破":{"title":"宇宙才 138 億年，佛經的「一劫」有多長？一座鐵城的芥子點破","notes":{"ref-S1":["line-2",["T0099"]],"ref-S3":["line-13",["T0099"]],"ref-S4":["line-31",["T0099"]],"ref-S5":["line-35",["T0099"]],"ref-S6":["line-24",["T1564"]],"ref-S8":["line-3",["T2087"]],"ref-S9":["line-28",["T0001"]]}},"2026-12-09-受苦-就是在還前世的債-一縷絲點破-繭是自己吐的":{"title":"受苦，就是在還前世的債？一縷絲點破：繭是自己吐的","notes":{"ref-S1":["line-10",["T1558"]],"ref-S2":["line-11",["T1558"],"《阿毘達磨俱舍論》（T1558）"],"ref-S3":["line-39",["T1558"],"《阿毘達磨俱舍論》（T1558）"],"ref-S5":["line-15",["T0125"]],"ref-S6":["line-22",["T0125"],"《增壹阿含經》（T0125）"],"ref-S7":["line-2",["T0099"]],"ref-S9":["line-49",["T1564"]]}},"2026-12-08-只是嘴上說說-也會變成你的命-一面爬滿藤的牆-點破-習氣":{"title":"只是嘴上說說，也會變成你的命？一面爬滿藤的牆，點破「習氣」","notes":{"ref-S1":["line-4",["T1666"]],"ref-S2":["line-19",["T1509"]],"ref-S4":["line-39",["T0211"]],"ref-S5":["line-55",["T0945"]],"ref-C1":["line-5",["T2016"]],"ref-C2":["line-14",["T2016"]],"ref-C3":["line-46",["T2016"]]}},"2026-12-06-以為正念就是放鬆-佛陀用一缽滿油點破-正念-真相":{"title":"以為正念就是放鬆？佛陀用一缽滿油點破「正念」真相","notes":{"ref-S1":["line-1",["T0099"]],"ref-S2":["line-4",["T0099"],"《雜阿含經》（T0099）"],"ref-S3":["line-39",["T0099"],"《雜阿含經》（T0099）"],"ref-S5":["line-31",["T0374"]],"ref-S7":["line-15",["T0606"]],"ref-S8":["line-21",["T0606"],"《修行道地經》（T0606）"],"ref-S9":["line-25",["T0606"],"《修行道地經》（T0606）"]}},"2026-12-05-在家要顧柴米油鹽-修行註定輸給出家人-維摩詰經-一池淤泥點破-清淨-真相":{"title":"在家要顧柴米油鹽，修行註定輸給出家人？《維摩詰經》一池淤泥點破「清淨」真相","notes":{"ref-S1":["line-2",["T0475"]],"ref-S2":["line-27",["T0475"],"《維摩詰所說經》（T0475）"],"ref-S3":["line-19",["T0475"],"《維摩詰所說經》（T0475）"],"ref-S5":["line-50",["T0475"]],"ref-S6":["line-46",["T0279"]],"ref-S7":["line-17",["T1509"]],"ref-S8":["line-34",["T0475"]],"ref-S9":["line-37",["T0475"]],"ref-C1":["line-21",["T1775"]],"ref-C2":["line-29",["T1775"],"《注維摩詰經》（T1775） 羅什"],"ref-C5":["line-34",["T1775"]],"ref-C7":["line-39",["T1775"],"《注維摩詰經》（T1775） 羅什"],"ref-C8":["line-40",["T1775"]]}},"2026-12-04-一切唯心造-為何想發財也發不了-華嚴經-一個畫師點破-心想事成":{"title":"一切唯心造，為何想發財也發不了？《華嚴經》一個畫師點破「心想事成」","notes":{"ref-S1":["line-1",["T0279"]],"ref-S2":["line-33",["T2016"]],"ref-S3":["line-23",["T2016"]],"ref-S4":["line-6",["T2016"]],"ref-S6":["line-50",["T0842"]],"ref-Z1":["line-40",["X1452"]]}},"2026-12-02-老了病了才想修-還來得及嗎-一盞風中的燈點破-太晚了":{"title":"老了病了才想修，還來得及嗎？一盞風中的燈點破「太晚了」","notes":{"ref-S1":["line-37",["T0099"]],"ref-S1b":["line-37",["T0099"],"《雜阿含經》（T0099）"],"ref-S1c":["line-37",["T0099"],"《雜阿含經》（T0099）"],"ref-S2":["line-9",["T0099"],"《雜阿含經》（T0099）"],"ref-S2b":["line-9",["T0099"],"《雜阿含經》（T0099）"],"ref-S3":["line-3",["T0099"],"《雜阿含經》（T0099）"],"ref-S4":["line-20",["T2003"]],"ref-S5":["line-40",["T1972"]]}},"2026-12-02-好人短命-壞人長壽-因果還準嗎-天眼看見的-佛陀只認一半":{"title":"好人短命、壞人長壽，因果還準嗎？天眼看見的，佛陀只認一半","notes":{"ref-S1":["line-2",["T0026"]],"ref-S1b":["line-4",["T0026"],"《中阿含經》（T0026）"],"ref-S2a":["line-7",["T0026"],"《中阿含經》（T0026）"],"ref-S2c":["line-36",["T0026"],"《中阿含經》（T0026）"],"ref-S3a":["line-24",["T0026"],"《中阿含經》（T0026）"],"ref-S3b":["line-26",["T0026"],"《中阿含經》（T0026）"],"ref-S3c":["line-38",["T0026"],"《中阿含經》（T0026）"],"ref-S4":["line-30",["T0026"]],"ref-S5":["line-24",["T0210"]]}},"2026-11-28-醍醐灌頂-是聽一句就開竅嗎-佛經裡的醍醐-原來是一碗奶":{"title":"「醍醐灌頂」是聽一句就開竅嗎？佛經裡的醍醐，原來是一碗奶","notes":{"ref-S1":["line-2",["T0374"]],"ref-S2":["line-31",["T0374"]],"ref-S4":["line-17",["T0374"]],"ref-S5":["line-20",["T0374"]],"ref-S7":["line-33",["T0374"]],"ref-S10":["line-35",["T0374"]],"ref-S11":["line-48",["T0374"]],"ref-S13":["line-45",["T0279"]],"ref-S16":["line-40",["T2008"]],"ref-S17":["line-41",["T2008"]],"ref-S18":["line-43",["T2008"]]}},"2026-11-28-迴向給過世的家人-她到底收到沒有-迴向不是轉賬":{"title":"迴向給過世的家人，她到底收到沒有？迴向不是轉賬","notes":{"ref-S1":["line-2",["T0412"]],"ref-S2":["line-13",["T0412"],"《地藏菩薩本願經》（T0412）"],"ref-S3":["line-24",["T0475"]],"ref-S4":["line-12",["T0099"]],"ref-S5":["line-25",["T0279"]],"ref-S6":["line-21",["T0412"]],"ref-S7":["line-33",["T0235"]],"ref-S8":["line-32",["T0279"]],"ref-C3":["line-30",["T1703"]]}},"2026-11-27-拜佛求財-求平安-是把佛當許願池嗎-佛陀用一座著火的房子點破":{"title":"拜佛求財、求平安，是把佛當許願池嗎？佛陀用一座著火的房子點破","notes":{"ref-S1":["line-6",["T0262"]],"ref-S2":["line-7",["T0262"],"《妙法蓮華經》（T0262）"],"ref-S3":["line-8",["T0262"],"《妙法蓮華經》（T0262）"],"ref-S4":["line-2",["T0262"],"《妙法蓮華經》（T0262）"],"ref-S5":["line-18",["T0262"],"《妙法蓮華經》（T0262）"],"ref-S6":["line-44",["T0262"],"《妙法蓮華經》（T0262）"],"ref-S7":["line-44",["T0262"],"《妙法蓮華經》（T0262）"],"ref-S8":["line-40",["T0262"],"《妙法蓮華經》（T0262）"],"ref-S9":["line-48",["T0262"],"《妙法蓮華經》（T0262）"],"ref-S10":["line-15",["T0262"],"《妙法蓮華經》（T0262） 偈"],"ref-S12":["line-45",["T0262"]],"ref-S13":["line-39",["T0262"],"《妙法蓮華經》（T0262） （--juan 2 核）"],"ref-S14":["line-35",["T0262"]]}},"2026-11-26-書法人人臨的-集王聖教序-到底寫了什麼-一個-疑-字-點破玄奘為何出走":{"title":"書法人人臨的《集王聖教序》，到底寫了什麼？一個「疑」字，點破玄奘為何出走","notes":{"ref-S1":["line-2",["T2053"]],"ref-S2":["line-18",["T2053"],"《大慈恩寺三藏法師傳》（T2053）"],"ref-S3":["line-2",["T2053"],"《大慈恩寺三藏法師傳》（T2053）"],"ref-S8":["line-37",["T1509"]],"ref-S9":["line-43",["T0389"]],"ref-S11":["line-19",["T0235"]]}},"2026-11-25-抄-心經-一百遍-功德有多大-一杯打翻的茶-點破-心無罣礙":{"title":"抄《心經》一百遍，功德有多大？一杯打翻的茶，點破「心無罣礙」","notes":{"ref-S1":["line-7",["T0235"]],"ref-S2":["line-44",["T0235"],"《金剛般若波羅蜜經》（T0235）"],"ref-S3":["line-2",["T0235"],"《金剛般若波羅蜜經》（T0235） 第八品"],"ref-S4":["line-33",["T0251"]],"ref-S4b":["line-22",["T0251"],"《般若波羅蜜多心經》 T0251"],"ref-C1":["line-26",["T1509"]],"ref-C2":["line-28",["T1509"],"《大智度論》（T1509）"],"ref-C3":["line-40",["T1718"]],"ref-C4":["line-12",["T1718"],"《妙法蓮華經文句》（T1718）"],"ref-C6":["line-4",["T1710"]]}},"2026-11-25-色即是空-空即是色-色空不二-量子力學全說中了-其實兩頭都錯":{"title":"色即是空、空即是色、色空不二，量子力學全說中了？其實兩頭都錯","notes":{"ref-S1":["line-14",["T0251"]],"ref-S3":["line-25",["T1564"]],"ref-S4":["line-18",["T1564"]],"ref-S8":["line-35",["T0475"]],"ref-S9":["line-33",["T1558"]]}},"2026-11-24-太空裡找不到須彌山-佛經說錯了-佛陀只給一把樹葉":{"title":"太空裡找不到須彌山，佛經說錯了？佛陀只給一把樹葉","notes":{"ref-S1":["line-4",["T0001"]],"ref-S2":["line-8",["T0001"]],"ref-S3":["line-24",["T0099"]],"ref-S4":["line-35",["T0026"]],"ref-S5":["line-6",["T2087"]],"ref-S7":["line-1",["T0001"]],"ref-S8":["line-21",["T0026"]],"ref-C1":["line-21",["T1509"]],"ref-C2":["line-15",["Y0008"]]}},"2026-11-23-壞事做盡-臨終念十聲佛就能往生-一豆火燒千年柴-說破-憑什麼":{"title":"壞事做盡，臨終念十聲佛就能往生？一豆火燒千年柴，說破「憑什麼」","notes":{"ref-S0":["line-1",["T1961"]],"ref-S1":["line-43",["T1961"]],"ref-S2":["line-5",["T1961"],"T1961"],"ref-S3":["line-7",["T1961"],"T1961 （在心）"],"ref-S5":["line-19",["T1961"],"T1961 （在決定）"],"ref-S6":["line-3",["T1961"],"T1961"],"ref-S7":["line-30",["T1961"],"T1961"],"ref-C1":["line-38",["T1972"]],"ref-C4":["line-13",["X1149"]]}},"2026-11-21-佛說-無我-那是誰在輪迴-一盞燈點破-靈魂投胎-的誤會":{"title":"佛說「無我」，那是誰在輪迴？一盞燈點破「靈魂投胎」的誤會","notes":{"ref-S1":["line-8",["T1670B"]],"ref-S2":["line-4",["T1670B"],"《那先比丘經》（T1670B）"],"ref-S3":["line-11",["T1670B"],"《那先比丘經》（T1670B） （卷上）"],"ref-S4":["line-29",["T1670B"],"《那先比丘經》（T1670B）"],"ref-S5":["line-18",["T1670B"]],"ref-S6":["line-20",["T1670B"],"《那先比丘經》（T1670B）"],"ref-S7":["line-2",["T0099"]],"ref-S9":["line-37",["T1564"]]}},"2026-11-21-臨終昏迷念不出佛-一輩子白修了-佛陀用一棵樹說破真相":{"title":"臨終昏迷念不出佛，一輩子白修了？佛陀用一棵樹說破真相","notes":{"ref-S1a":["line-16",["T1579"]],"ref-S1b":["line-24",["T1579"]],"ref-S2":["line-31",["T1558"]],"ref-S3":["line-28",["T0412"]],"ref-S4":["line-4",["T0099"]]}},"2026-11-20-以前做錯事-報應逃不掉嗎-佛陀用一把鹽點破-消業-真相":{"title":"以前做錯事，報應逃不掉嗎？佛陀用一把鹽點破「消業」真相","notes":{"ref-S1":["line-2",["T0374"]],"ref-S2":["line-4",["T0026"]],"ref-S3":["line-12",["T0026"],"《中阿含經》 T0026"],"ref-S4":["line-6",["T0026"],"《中阿含經》 T0026"],"ref-S5":["line-22",["T0374"]],"ref-S6":["line-16",["T0374"],"《大般涅槃經》 卷 31，T0374"],"ref-S7":["line-26",["T0235"]]}},"2026-11-19-念佛老是散-印光大師只給一個字-死-祖師也卡過":{"title":"念佛老是散？印光大師只給一個字：死｜祖師也卡過","notes":{"ref-W1":["line-31",["T2072"]]}},"2026-11-19-能看萬物的真心-怎麼找不到":{"title":"能看萬物的真心，怎麼找不到？","notes":{"ref-C4":["line-16",["X0275"]],"ref-X1":["line-18",["T1586"]]}},"2026-11-18-蕅益大師只想學最上乘-基礎能跳過嗎-祖師也卡過":{"title":"蕅益大師只想學最上乘，基礎能跳過嗎？｜祖師也卡過","notes":{"ref-S2":["line-27",["T1939"]]}},"2026-11-17-大慧禪師靜得正快活-師父為何說他死了-祖師也卡過":{"title":"大慧禪師靜得正快活，師父為何說他死了？｜祖師也卡過","notes":{"ref-Z1":["line-5",["T1998A"]]}},"2026-11-13-佛法也會咬人":{"title":"佛法也會咬人？","notes":{"ref-S1":["line-13",["T0026"]],"ref-S2":["line-15",["T0026"],"《中阿含經》（T0026）"],"ref-S3a":["line-18",["T0026"],"《中阿含經》（T0026） （捉蛇喻，抓腰）"],"ref-S3b":["line-34",["T0026"],"《中阿含經》（T0026） （捉蛇喻，抓頭），cbeta 11-12 核"],"ref-S4":["line-28",["T0026"],"《中阿含經》（T0026） （抓腰對到法上）"],"ref-S4b":["line-39",["T0026"],"《中阿含經》（T0026） （抓頭對到法上），cbeta 11-12 核"],"ref-J1":["line-11",["T0235"]],"ref-D1":["line-54",["T1509"]]}},"2026-11-12-真心沒丟-為什麼還是迷-楞嚴經詳解-第9講":{"title":"真心沒丟，為什麼還是迷？｜楞嚴經詳解 第9講","notes":{"ref-X1":["line-55",["T0262"]]}},"2026-11-10-吊在井裡-為什麼還在舔蜜":{"title":"吊在井裡，為什麼還在舔蜜？","notes":{"ref-S1":["line-1",["T0217"]],"ref-S2":["line-13",["T0217"],"《佛說譬喻經》（T0217） 王問"],"ref-S3":["line-27",["T0217"],"《佛說譬喻經》（T0217） 佛釋"],"ref-S4":["line-55",["T0217"],"《佛說譬喻經》（T0217）"],"ref-S5":["line-76",["T0217"],"《佛說譬喻經》（T0217） 偈"],"ref-B1":["line-46",["T1690"]],"ref-A1":["line-16",["T0099"]],"ref-C1":["line-34",["T0212"]],"ref-K1":["line-7",["T1775"]],"ref-Z1":["line-68",["T1911"]]}},"2026-11-09-煩惱沒斷-也能往生嗎-淨土十疑論-第五疑":{"title":"煩惱沒斷，也能往生嗎？｜淨土十疑論 第五疑","notes":{"ref-S1":["line-3",["T1961"]],"ref-S2":["line-14",["T1961"],"《淨土十疑論》（T1961） 答"],"ref-S3":["line-16",["T1961"],"《淨土十疑論》（T1961） 引《瓔珞經》"],"ref-S4":["line-32",["T1961"],"《淨土十疑論》（T1961）"],"ref-S5":["line-5",["T1961"],"《淨土十疑論》（T1961） 標「十住婆沙論云」"],"ref-S6":["line-39",["T1961"],"《淨土十疑論》（T1961）"],"ref-S8":["line-51",["T1961"],"《淨土十疑論》（T1961）"],"ref-S9":["line-68",["T0278"]],"ref-Y1b":["line-18",["T1485"],"《菩薩瓔珞本業經》（T1485） 卷下"],"ref-P1":["line-29",["T1521"]],"ref-P2":["line-31",["T1521"],"《十住毘婆沙論》（T1521）"],"ref-N1":["line-9",["T1670A"]],"ref-T1":["line-24",["T1819"]],"ref-T2":["line-72",["T1819"],"《往生論註》（T1819） 卷下"],"ref-C1a":["line-53",["X1149"]],"ref-C1b":["line-65",["X1149"],"《注十疑論》（X1149）"],"ref-R1":["line-48",["T1972"]],"ref-R2":["line-34",["T1972"],"《淨土或問》（T1972）"]}},"2026-11-07-夢裡作不了主-怎麼辦":{"title":"夢裡作不了主，怎麼辦？","notes":{"ref-S1":["line-49",["T0223"]],"ref-S2":["line-54",["T0223"],"《摩訶般若波羅蜜經》（T0223）"],"ref-S6":["line-64",["T0099"]],"ref-S8":["line-74",["T0389"]],"ref-S9":["line-94",["T0418"]],"ref-S10":["line-91",["T0362"]],"ref-S11":["line-92",["T0366"]],"ref-C1":["line-19",["T1509"]],"ref-C2":["line-18",["T1509"],"《大智度論》（T1509）"],"ref-C5":["line-3",["X1456"]],"ref-C6":["line-4",["X1456"],"《憨山老人夢遊集》（X1456） （緊接 C5）"],"ref-C14":["line-6",["T1509"]],"ref-C15":["line-47",["T1545"]],"ref-C16":["line-32",["T1545"],"《阿毘達磨大毘婆沙論》（T1545）"],"ref-C17":["line-41",["T1545"],"《阿毘達磨大毘婆沙論》（T1545）"],"ref-C18":["line-11",["T1545"],"《阿毘達磨大毘婆沙論》（T1545） 世友五緣"],"ref-C19":["line-21",["T1590"]],"ref-C20":["line-23",["T1585"]],"ref-C21":["line-28",["T1462"]],"ref-C22":["line-67",["T1579"]],"ref-C24":["line-25",["T1998A"]]}},"2026-11-06-人死了-就什麼都沒了嗎-楞嚴經詳解-第8講":{"title":"人死了，就什麼都沒了嗎？｜楞嚴經詳解 第8講","notes":{"ref-S2":["line-8",["T0945"]],"ref-S2a":["line-8",["T0945"]],"ref-S3":["line-3",["T0945"]],"ref-S4":["line-11",["T0945"]],"ref-S5":["line-14",["T0945"]],"ref-S6":["line-7",["T0945"]],"ref-S7":["line-5",["T0945"]],"ref-S8":["line-27",["T0945"]],"ref-S9":["line-52",["T0945"]],"ref-N1":["line-16",["T0374","T0375"]]}},"2026-11-03-太吵靜不下來-要躲起來嗎-祖師也卡過-憨山大師":{"title":"太吵靜不下來，要躲起來嗎？｜祖師也卡過・憨山大師","notes":{"ref-S1":["line-34",["T0945"]],"ref-S2":["line-30",["T0945"]],"ref-S4":["line-10",["T2013"]],"ref-C1":["line-37",["X0279"]]}},"2026-11-02-念頭停不下-是心在動嗎-楞嚴經詳解-第7講":{"title":"念頭停不下，是心在動嗎？｜楞嚴經詳解 第7講","notes":{"ref-S1":["line-7",["T0945"]],"ref-S2":["line-3",["T0945"]],"ref-S3":["line-21",["T0945"]],"ref-S4":["line-43",["T0945"]],"ref-S5":["line-28",["T0945"]],"ref-S6":["line-33",["T0945"]],"ref-S7":["line-26",["T0945"]],"ref-S8":["line-54",["T0945"]],"ref-C1":["line-6",["T1799"]],"ref-Y1":["line-37",["T0842"]],"ref-N1":["line-70",["T0945"]]}},"2026-10-29-只碰一下-怎麼就脫不了身":{"title":"只碰一下，怎麼就脫不了身？","notes":{"ref-S1":["line-2",["T0099"]],"ref-S2":["line-9",["T0099"],"《雜阿含經》（T0099）"],"ref-S3":["line-26",["T0099"],"《雜阿含經》（T0099）"],"ref-S4":["line-62",["T0099"],"《雜阿含經》（T0099）"],"ref-S5":["line-47",["T0099"]],"ref-S6":["line-10",["T0099"],"《雜阿含經》（T0099） （偈和佛的解釋）"],"ref-S7":["line-82",["T0099"]],"ref-S8":["line-34",["T0099"]],"ref-S9":["line-79",["T0099"]],"ref-S10":["line-68",["T0026"]]}},"2026-10-28-為什麼偏偏是阿彌陀佛-淨土十疑論-第四疑":{"title":"為什麼偏偏是阿彌陀佛？｜淨土十疑論 第四疑","notes":{"ref-W1":["line-27",["T0360"]],"ref-W3":["line-31",["T0360"]],"ref-K1":["line-32",["T0365"]],"ref-Y1":["line-16",["T0450"]],"ref-C1":["line-42",["X1149"]],"ref-T1":["line-39",["T1716"]],"ref-D2":["line-45",["T1757"]]}},"2026-10-26-是眼睛在看-還是心在看-楞嚴經詳解-第6講":{"title":"是眼睛在看，還是心在看？｜楞嚴經詳解 第6講","notes":{"ref-S1":["line-10",["T0945"]],"ref-S2":["line-12",["T0945"]],"ref-S3":["line-14",["T0945"]],"ref-S4":["line-15",["T0945"]],"ref-S5":["line-4",["T0945"]],"ref-S6":["line-24",["T0945"]],"ref-S7":["line-28",["T0945"]],"ref-S8":["line-2",["T0945"]],"ref-S9":["line-7",["T0945"]],"ref-S10":["line-69",["T0945"]],"ref-S11":["line-73",["T0945"]],"ref-S12":["line-44",["T0945"]],"ref-R1":["line-8",["T0945"]]}},"2026-10-24-十方都有佛-為何只念一尊-淨土十疑論-第三疑":{"title":"十方都有佛，為何只念一尊？｜淨土十疑論 第三疑","notes":{"ref-G1":["line-17",["T1331"]],"ref-H1":["line-35",["T0278"]],"ref-W1":["line-28",["T0232"]],"ref-C2":["line-42",["X1149"]],"ref-K1":["line-32",["T0365"]]}},"2026-10-23-我先往生-家人怎麼辦-淨土十疑論-第一疑":{"title":"我先往生，家人怎麼辦？｜淨土十疑論 第一疑","notes":{"ref-D1":["line-47",["T1509"]],"ref-D3":["line-18",["T1509"]],"ref-J1":["line-55",["T1521"]],"ref-H1":["line-9",["T2060"]],"ref-Y1":["line-35",["T1969A"]]}},"2026-10-22-認賊為子-你認的是哪個心-楞嚴經詳解-第5講":{"title":"認賊為子，你認的是哪個心？｜楞嚴經詳解 第5講","notes":{"ref-S3":["line-6",["T0945"]],"ref-S4":["line-11",["T0945"]],"ref-S5":["line-2",["T0945"]],"ref-S6":["line-3",["T0945"]],"ref-S7":["line-4",["T0945"]],"ref-S8":["line-38",["T0945"]],"ref-S9":["line-49",["T0945"]],"ref-S10":["line-63",["T0945"]],"ref-S11":["line-81",["T0945"]],"ref-Q1":["line-56",["T0842"]],"ref-Q2":["line-33",["T0842"]],"ref-Q3":["line-44",["T1666"]],"ref-C1":["line-8",["T1799"]],"ref-Z1":["line-57",["T2016"]],"ref-D1":["line-85",["T2076"]],"ref-G1":["line-54",["T1795"]],"ref-G2":["line-33",["T1795"]]}},"2026-10-22-往生信願堅固-也是執著嗎":{"title":"往生信願堅固，也是執著嗎？","notes":{"ref-V1":["line-28",["T0475"]],"ref-V2":["line-50",["T0475"]],"ref-T1":["line-3",["T1961"]],"ref-T2":["line-13",["T1961"],"《淨土十疑論》（T1961） ・總答"],"ref-T3":["line-22",["T1961"],"《淨土十疑論》（T1961） ・別答"],"ref-T4":["line-28",["T1961"],"《淨土十疑論》（T1961） ・別答（引《維摩》）"],"ref-T5":["line-42",["T1961"],"《淨土十疑論》（T1961） ・別答"],"ref-W1":["line-31",["T1775"]],"ref-W3":["line-35",["T1775"],"《注維摩詰經》（T1775） 生曰"],"ref-R1":["line-9",["T1972"]],"ref-R2":["line-56",["T1972"],"《淨土或問》（T1972）"],"ref-R3":["line-46",["T1972"],"《淨土或問》（T1972） （引長蘆宗賾）"],"ref-R4":["line-68",["T1972"],"《淨土或問》（T1972） （引天衣義懷）"],"ref-O1":["line-58",["T1762"]],"ref-O2":["line-65",["T1762"],"《阿彌陀經要解》（T1762） （信自）"],"ref-O3":["line-63",["T1762"],"《阿彌陀經要解》（T1762） （信他）"]}},"2026-10-21-什麼都不執著-就是心嗎-楞嚴經詳解-第4講":{"title":"什麼都不執著，就是心嗎？｜楞嚴經詳解 第4講","notes":{"ref-S1":["line-4",["T0945"]],"ref-S2":["line-9",["T0945"]],"ref-S3":["line-20",["T0945"]],"ref-S4":["line-23",["T0945"]],"ref-S5":["line-2",["T0945"]],"ref-S6":["line-3",["T0945"]],"ref-S7":["line-73",["T0945"]],"ref-S8":["line-73",["T0945"]],"ref-Q1":["line-53",["T0475"]],"ref-C1":["line-9",["T1799"]],"ref-J1":["line-55",["X0275"]],"ref-Z1":["line-61",["T2016"]],"ref-M1":["line-53",["X0287"]]}},"2026-10-20-閉上眼睛-是在往裡看嗎-楞嚴經詳解-第3講":{"title":"閉上眼睛，是在往裡看嗎？｜楞嚴經詳解 第3講","notes":{"ref-S1":["line-4",["T0945"]],"ref-S2":["line-13",["T0945"]],"ref-S3":["line-3",["T0945"]],"ref-S4":["line-27",["T0945"]],"ref-S5":["line-36",["T0945"]],"ref-S6":["line-45",["T0945"]],"ref-S7":["line-56",["T0945"]],"ref-S8":["line-58",["T0945"]],"ref-S9":["line-68",["T0945"]],"ref-S10":["line-84",["T0945"]],"ref-Q1":["line-48",["T0670"]],"ref-C1":["line-12",["T1799"]],"ref-J1":["line-80",["X0275"]],"ref-H1":["line-82",["X0279"]],"ref-M1":["line-47",["X0287"]]}},"2026-10-20-心-真的在身體裡嗎-楞嚴經詳解-第2講":{"title":"心，真的在身體裡嗎？｜楞嚴經詳解 第2講","notes":{"ref-S1":["line-4",["T0945"]],"ref-S2":["line-11",["T0945"]],"ref-S3":["line-21",["T0945"]],"ref-S4":["line-29",["T0945"]],"ref-S5":["line-5",["T0945"]],"ref-S6":["line-43",["T0945"]],"ref-S7":["line-46",["T0945"]],"ref-S8":["line-7",["T0945"]],"ref-S9":["line-59",["T0945"]],"ref-Q1":["line-57",["T1666"]],"ref-C1":["line-19",["T1799"]],"ref-C2":["line-18",["T1799"]],"ref-C3":["line-23",["T1799"]],"ref-C4":["line-50",["T1799"]],"ref-J1":["line-4",["X0275"]],"ref-J4":["line-26",["X0275"]],"ref-J6":["line-32",["X0275"]],"ref-J7":["line-33",["X0275"]],"ref-J8":["line-36",["X0275"]],"ref-J10":["line-42",["X0275"]],"ref-J11":["line-48",["X0275"]],"ref-J12":["line-51",["X0275"]],"ref-J13":["line-59",["X0275"]],"ref-H2":["line-55",["X0279"]],"ref-H3":["line-57",["X0279"]]}},"2026-10-19-讀經多年-為何還定不住-楞嚴經詳解-第1講":{"title":"讀經多年，為何還定不住？｜楞嚴經詳解 第1講","notes":{"ref-S1":["line-8",["T0945"]],"ref-S2":["line-10",["T0945"]],"ref-S3":["line-3",["T0945"]],"ref-S4":["line-3",["T0945"]],"ref-S5":["line-24",["T0945"]],"ref-S6":["line-40",["T0945"]],"ref-S7":["line-46",["T0945"]],"ref-S8":["line-48",["T0945"]],"ref-S9":["line-52",["T0945"]],"ref-S10":["line-69",["T0945"]],"ref-F1":["line-17",["T0262"]],"ref-F2":["line-30",["T0262"]],"ref-J1":["line-43",["X0275"]],"ref-J2":["line-13",["X0275"]],"ref-J3":["line-27",["X0275"]],"ref-J4":["line-37",["X0275"]],"ref-J5":["line-62",["X0275"]],"ref-C1":["line-58",["T1799"]],"ref-C2":["line-56",["T1799"]],"ref-C4":["line-47",["T1799"]],"ref-C5":["line-20",["T1799"]],"ref-H2":["line-6",["X0279"]],"ref-H3":["line-60",["X0279"]],"ref-H4":["line-64",["X0279"]]}},"2026-10-18-忍辱-是把氣吞下去嗎":{"title":"忍辱，是把氣吞下去嗎？","notes":{"ref-D2":["line-27",["T1509"]],"ref-D3":["line-29",["T1509"],"《大智度論》（T1509）"],"ref-Y1":["line-49",["T0389"]]}},"2026-10-16-六根是賊嗎":{"title":"六根是賊嗎？","notes":{"ref-C1":["line-10",["T1799"]],"ref-C5":["line-27",["T1799"],"《首楞嚴義疏注經》（T1799） （釋 S4 前半）"],"ref-C6":["line-31",["T1799"],"《首楞嚴義疏注經》（T1799） （釋 S4 後半）"],"ref-C8":["line-3",["T1799"],"《首楞嚴義疏注經》（T1799） （釋 S6）"]}},"2026-10-15-繞一圈回到-無同無異-是回家了嗎":{"title":"繞一圈回到「無同無異」，是回家了嗎？","notes":{"ref-C1":["line-8",["T1799"]],"ref-C2":["line-11",["T1799"],"《首楞嚴義疏注經》（T1799）"],"ref-C3":["line-13",["T1799"],"《首楞嚴義疏注經》（T1799）"],"ref-C4":["line-3",["T1799"],"《首楞嚴義疏注經》（T1799） （釋「彼無同異真有為法」）"],"ref-C5":["line-19",["T1799"],"《首楞嚴義疏注經》（T1799）"]}},"2026-10-15-同與異-是怎麼立起來的":{"title":"同與異，是怎麼立起來的？","notes":{"ref-C1":["line-8",["T1799"]],"ref-C2":["line-40",["T1799"],"《首楞嚴義疏注經》（T1799）"],"ref-C3":["line-3",["T1799"],"《首楞嚴義疏注經》（T1799）"],"ref-C4":["line-13",["T1799"],"《首楞嚴義疏注經》（T1799） （釋「彼無同異真有為法」）"],"ref-C5":["line-60",["T1799"],"《首楞嚴義疏注經》（T1799）"],"ref-C6":["line-45",["T1799"],"《首楞嚴義疏注經》（T1799） （釋 S4）"]}},"2026-10-14-精進要調的-到底是什麼":{"title":"精進要調的，到底是什麼？","notes":{"ref-S1":["line-4",["T0099"]],"ref-S1b":["line-9",["T0099"],"《雜阿含經》（T0099）"],"ref-S1c":["line-26",["T0099"],"《雜阿含經》（T0099）"],"ref-S2":["line-1",["T0026"]],"ref-S2b":["line-21",["T0026"],"《中阿含經》（T0026）"],"ref-S2c":["line-24",["T0026"],"《中阿含經》（T0026）"]}},"2026-10-09-開悟的人-還會痛嗎":{"title":"開悟的人，還會痛嗎？","notes":{"ref-S1":["line-7",["T0099"]],"ref-S1a":["line-6",["T0099"],"《雜阿含經》（T0099）"],"ref-S2":["line-16",["T0099"],"《雜阿含經》（T0099）"],"ref-S4":["line-3",["T0099"]],"ref-S6":["line-20",["T0099"]],"ref-S7":["line-28",["T0099"]],"ref-C2":["line-18",["T1509"]],"ref-C3":["line-15",["T1509"]]}},"2026-10-09-經-怎麼走到中國":{"title":"經，怎麼走到中國","notes":{"ref-Q1":["line-86",["T0279"]],"ref-Q2":["line-44",["T2059"]],"ref-Q3":["line-85",["T2085"]],"ref-W1":["line-6",["T2092"]],"ref-K6":["line-90",["T0235","T0366"]],"ref-X1":["line-54",["T2085"]],"ref-X2":["line-59",["T2085"],"《高僧法顯傳》（T2085）"],"ref-X3":["line-60",["T2085"],"《高僧法顯傳》（T2085） 度小雪山"],"ref-X4":["line-64",["T2085"],"《高僧法顯傳》（T2085） 摩竭提國巴連弗邑"],"ref-X5":["line-68",["T2085"],"《高僧法顯傳》（T2085）"],"ref-X6":["line-1",["T2085"],"《高僧法顯傳》（T2085） 師子國無畏山精舍"],"ref-X7":["line-72",["T2085"],"《高僧法顯傳》（T2085） 海路"],"ref-X8":["line-79",["T2085"],"《高僧法顯傳》（T2085）"],"ref-X9":["line-83",["T2085"],"《高僧法顯傳》（T2085） 跋語"],"ref-H1":["line-89",["T2016"]]}},"2026-10-09-念藥師佛-還去西方嗎":{"title":"念藥師佛，還去西方嗎？","notes":{"ref-S1":["line-4",["T0450"]],"ref-S2":["line-15",["T0450"],"《藥師琉璃光如來本願功德經》（T0450）"],"ref-S3":["line-8",["T1331"]],"ref-C1":["line-11",["T1770"]],"ref-C3":["line-13",["X0381"]],"ref-C5":["line-19",["Y0004"]]}},"2026-10-09-造了罪-念佛去得了西方吗":{"title":"造了罪，念佛去得了西方嗎？","notes":{"ref-T1":["line-1",["T2008"]],"ref-G1":["line-2",["T0365"]],"ref-G2":["line-22",["T0365"],"《佛說觀無量壽佛經》（T0365） 序分"],"ref-G3":["line-28",["T0365"],"《佛說觀無量壽佛經》（T0365） 日想觀（初觀）"],"ref-G4":["line-20",["T0365"],"《佛說觀無量壽佛經》（T0365） 第九觀（真身觀）"],"ref-L1":["line-10",["X0424"]],"ref-M1":["line-27",["T1974"]]}},"2026-10-09-剝到最後-心在哪兒":{"title":"剝到最後，心在哪兒？","notes":{"ref-S1":["line-4",["T0475"]]}},"2026-10-07-迷没有起点-悟了为何不再迷":{"title":"迷沒有起點，悟了為何不再迷？","notes":{"ref-S1":["line-7",["T0945"]],"ref-S4":["line-30",["T0945"]]}},"2026-10-06-一念不生-就是本来面目吗":{"title":"一念不生，就是本來面目嗎？","notes":{"ref-S1":["line-1",["T2008"]],"ref-S2":["line-27",["T2008"]],"ref-S3":["line-22",["T0945"]],"ref-S4":["line-33",["X1565"]]}},"2026-10-05-认出了亲儿子-为何先雇他扫粪":{"title":"認出了親兒子，為何先僱他掃糞？","notes":{"ref-S5":["line-25",["T0262"]],"ref-S6":["line-25",["T0235"]]}},"2026-10-04-烧了经注-还读不读经":{"title":"燒了經注，還讀不讀經？","notes":{"ref-S1":["line-18",["T0235"]],"ref-S2":["line-2",["T2008"]],"ref-G1":["line-25",["T2005"]],"ref-G2":["line-7",["T2003"]],"ref-G3":["line-1",["X1565"]],"ref-G4":["line-1",["T2076"]]}}});
