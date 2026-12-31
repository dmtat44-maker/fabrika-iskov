(function () {
  'use strict';
  const content = window.FABRIKA_CONTENT || { stories: [], news: [], laws: [], faq: [] };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dateRu = (str) => { const d = new Date(str + 'T12:00:00'); return Number.isNaN(d.getTime()) ? str : d.toLocaleDateString('ru-RU', {day:'numeric', month:'long', year:'numeric'}); };
  const safeHttpUrl = (u) => { try { const x = new URL(u); if (x.protocol !== 'https:') return null; return x.href; } catch { return null; } };
  const illustrations = {
    keys: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 170" fill="none"><rect x="44" y="23" width="146" height="114" rx="8" fill="#FAF7ED" stroke="#B39875" stroke-width="2" transform="rotate(-8 44 23)"/><path d="M72 55l94-13M76 71l69-10M80 86l77-11" stroke="#BCA38A" stroke-width="3" stroke-linecap="round"/><circle cx="111" cy="97" r="26" fill="#D9A36B" stroke="#8B6449" stroke-width="4"/><circle cx="111" cy="97" r="10" fill="#E7D7BD" stroke="#8B6449" stroke-width="3"/><path d="M132 108l40 31-10 12-10-9-9 10-13-10 7-11-16-13" fill="#D9A36B" stroke="#8B6449" stroke-width="4" stroke-linejoin="round"/></svg>`,
    water: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 170" fill="none"><path d="M110 21C98 46 63 81 63 112a47 47 0 0094 0c0-31-35-66-47-91Z" fill="#E4F6F4" stroke="#4A7C80" stroke-width="4"/><path d="M94 133c-14-10-18-22-12-36" stroke="#7BACB0" stroke-width="8" stroke-linecap="round"/><path d="M44 145c15-5 25-5 40 0m53 7c23-7 32-7 49 0M79 160c28-8 39-8 61 0" stroke="#82AAA7" stroke-width="4" stroke-linecap="round"/><path d="M154 24l12-15M181 44l17-7M41 56l-14-11" stroke="#66938E" stroke-width="4" stroke-linecap="round"/></svg>`
  };
  function storyHtml(story) {
    const ill = illustrations[story.art] || illustrations.keys;
    return `<article class="story-card"><div class="story-art story-art--${esc(story.theme)}"><span class="case-badge">${esc(story.tag)}</span><div class="story-illustration" aria-hidden="true">${ill}</div><span class="story-number">${esc(story.id)}</span></div><div class="story-body"><span class="story-meta">ИСТОРИЯ № ${esc(story.id)} / ${esc(story.categoryLabel)}</span><h3>${esc(story.title)}</h3><p>${esc(story.subtitle)}</p><div class="story-footer"><small>${esc(story.readTime)} на чтение</small><button type="button" data-story-id="${esc(story.id)}">Читать разбор ↗</button></div></div></article>`;
  }
  function renderStories(filter='all') {
    const items = (content.stories || []).filter(it => filter === 'all' || it.category === filter);
    $('stories-grid').innerHTML = items.map(storyHtml).join('');
    $('stories-empty').hidden = items.length > 0;
  }
  function renderNews() {
    const news = (content.news || []).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,6);
    $('news-grid').innerHTML = news.length ? news.map(item => {
      const url = typeof item.path === 'string' && /^news\/[a-z0-9-]+\.html$/.test(item.path) ? item.path : null;
      return `<article class="news-card"><span class="news-card__meta">${esc(item.category)} · ${esc(dateRu(item.date))}</span><h3>${url ? `<a href="${esc(url)}" style="font-size:inherit;color:inherit;font-weight:inherit">${esc(item.title)}</a>` : esc(item.title)}</h3><p>${esc(item.text)}</p>${url ? `<a href="${esc(url)}">Читать подробнее ↗</a>` : ''}</article>`;
    }).join('') : '<p>Пока нет опубликованных новостей.</p>';
  }
  function renderLaws() {
    const laws = [...(content.laws || [])].sort((a,b) => String(b.date || '').localeCompare(String(a.date || '')));
    const target = $('laws-list');
    if (!laws.length) { target.innerHTML = `<article class="law-entry"><h3>Готовим подборку изменений</h3><p>Проверенные поправки и ссылки на тексты законов появятся здесь.</p></article>`; return; }
    const groups = new Map();
    for (const item of laws) {
      const year = /^\d{4}-/.test(item.date || '') ? item.date.slice(0,4) : 'Без даты';
      if (!groups.has(year)) groups.set(year, []);
      groups.get(year).push(item);
    }
    const card = item => {
      const url = safeHttpUrl(item.url);
      return `<article class="law-entry"><div class="law-meta"><span>${esc(item.type)}</span><time datetime="${esc(item.date)}">С ${esc(dateRu(item.date))}</time></div><h3>${esc(item.title)}</h3><p>${esc(item.description)}</p>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(item.source)} ↗</a>` : ''}</article>`;
    };
    target.innerHTML = [...groups.entries()].map(([year,items]) => `<details class="law-year faq-item"><summary><strong>${esc(year)}${year === 'Без даты' ? '' : ' год'}</strong> <span class="law-year-count">(${items.length})</span></summary><div class="laws-list">${items.map(card).join('')}</div></details>`).join('');
  }
  function renderFaq() {
    $('faq-list').innerHTML = (content.faq || []).map((item, index) => `<details class="faq-item" ${index===0?'open':''}><summary>${esc(item.question)}</summary><p>${esc(item.answer)}</p></details>`).join('');
  }
  function linkStoryNote(note) {
    return String(note ?? '').split(/(https:\/\/[^\s<>]+)/g).map((part, i) => {
      const url = i % 2 ? safeHttpUrl(part) : null;
      return url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;overflow-wrap:anywhere">${esc(part)}</a>` : esc(part);
    }).join('');
  }
  function openStory(id) {
    const story = (content.stories || []).find(x => x.id === id); if (!story) return;
    $('story-dialog-content').innerHTML = `<span class="story-meta">ИСТОРИЯ № ${esc(story.id)} · ${esc(story.categoryLabel)}</span><h2 id="story-dialog-title">${esc(story.title)}</h2><p class="dialog-story-text">${esc(story.scenario)}</p><span class="dialog-section-label">НА ЧТО ОБРАТИТЬ ВНИМАНИЕ</span><ol class="dialog-checklist">${story.checklist.map(item=>`<li>${esc(item)}</li>`).join('')}</ol><div class="dialog-footnote">${linkStoryNote(story.note)}</div><p class="dialog-footnote">Приём новых обращений временно приостановлен.</p>`;
    $('story-dialog').showModal();
  }
  // DEC-036: temporary intake stop. Old cached pages and configured form URLs
  // must not open a client channel or transmit a new application.
  function openForm() {
    $('form-dialog-title').textContent = 'Приём новых обращений временно приостановлен';
    $('form-dialog-subtitle').textContent = 'На сайте доступны правовая информация и публикации.';
    $('form-container').innerHTML = '<div class="form-status"><p>До открытия безопасного канала не направляйте описания ситуаций, персональные данные и документы.</p><p><a href="https://t.me/fabrikaiskov" target="_blank" rel="noopener noreferrer">Telegram-канал с публикациями ↗</a></p></div>';
    $('form-dialog').showModal();
  }

  function initCollapsibles() {
    const button = $('laws-toggle');
    const panel = $('laws-content');
    if (!button || !panel) return;
    const text = button.querySelector('.section-toggle__text');
    const icon = button.querySelector('.section-toggle__icon');
    const sync = () => {
      const expanded = button.getAttribute('aria-expanded') === 'true';
      panel.hidden = !expanded;
      if (text) text.textContent = expanded ? 'Свернуть изменения законодательства' : 'Показать изменения законодательства';
      if (icon) icon.textContent = expanded ? '−' : '+';
    };
    sync();
    button.addEventListener('click', () => {
      button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'));
      sync();
    });
  }

  document.addEventListener('click', (e) => {
    const filter = e.target.closest('[data-filter]');
    if (filter) {
      document.querySelectorAll('[data-filter]').forEach(x=>{x.classList.toggle('is-active', x===filter);x.setAttribute('aria-pressed',String(x===filter));});
      renderStories(filter.dataset.filter);return;
    }
    const story = e.target.closest('[data-story-id]'); if (story) {openStory(story.dataset.storyId);return;}
    const form = e.target.closest('[data-open-form]'); if (form) {
      if ($('story-dialog').open) $('story-dialog').close();
      e.preventDefault();
      openForm();return;
    }
    const close = e.target.closest('[data-close-dialog]'); if (close) { close.closest('dialog').close();return; }
    if (e.target.closest('#main-nav a')) { $('main-nav').classList.remove('is-open');$('menu-toggle').setAttribute('aria-expanded','false'); }
  });
  document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', (e) => {if (e.target === d) d.close();}));
  $('menu-toggle').addEventListener('click', () => { const isOpen = $('main-nav').classList.toggle('is-open'); $('menu-toggle').setAttribute('aria-expanded', String(isOpen)); });
  $('current-year').textContent = new Date().getFullYear();
  renderStories();renderNews();renderLaws();renderFaq();initCollapsibles();
})();
