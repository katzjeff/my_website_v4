/* Jeffrey Aligula. This file needs no build system or third-party scripts. */
(() => {
  'use strict';
  const root = document.documentElement;
  const theme = document.querySelector('#theme');
  const preference = window.matchMedia('(prefers-color-scheme: dark)');
  function setAppearance(value) {
    root.dataset.theme = value;
    const dark = value === 'dark';
    theme.setAttribute('aria-label', 'Switch to ' + (dark ? 'light' : 'dark') + ' mode');
    document.querySelector('meta[name="theme-color"]').content = dark ? '#131c26' : '#faf9f5';
  }
  let useSystemTheme = !root.dataset.theme;
  setAppearance(root.dataset.theme || (preference.matches ? 'dark' : 'light'));
  theme.hidden = false;
  theme.addEventListener('click', () => {
    useSystemTheme = false;
    setAppearance(root.dataset.theme === 'light' ? 'dark' : 'light');
  });
  preference.addEventListener?.('change', event => {
    if (useSystemTheme) setAppearance(event.matches ? 'dark' : 'light');
  });
  document.querySelector('#year').textContent = String(Math.max(2026, new Date().getFullYear()));

  // A paper's data-sdgs attribute is the only place to assign its goals.
  const goals = [
    '', 'No Poverty', 'Zero Hunger', 'Good Health and Well-being', 'Quality Education',
    'Gender Equality', 'Clean Water and Sanitation', 'Affordable and Clean Energy',
    'Decent Work and Economic Growth', 'Industry, Innovation and Infrastructure',
    'Reduced Inequalities', 'Sustainable Cities and Communities',
    'Responsible Consumption and Production', 'Climate Action', 'Life Below Water',
    'Life on Land', 'Peace, Justice and Strong Institutions', 'Partnerships for the Goals'
  ];
  const papers = [...document.querySelectorAll('#publications .entry')];
  const filters = document.querySelector('#goal-filter');
  const available = new Set();
  const assignments = papers.map(paper => {
    const numbers = [...new Set((paper.dataset.sdgs || '').split(/\s+/)
      .filter(n => /^(?:[1-9]|1[0-7])$/.test(n)).map(Number))];
    if (numbers.length) {
      const list = node('ul', '', 'goals');
      list.setAttribute('aria-label', 'Related UN Sustainable Development Goals');
      for (const n of numbers) {
        available.add(n);
        const item = node('li');
        const link = node('a');
        link.href = 'https://sdgs.un.org/goals/goal' + n;
        link.rel = 'noopener noreferrer';
        link.dataset.goal = String(n);
        link.append(node('strong', 'SDG ' + n), node('span', goals[n]));
        item.append(link);
        list.append(item);
      }
      const more = paper.querySelector('.underlined');
      paper.insertBefore(list, more || null);
    }
    return numbers;
  });
  function filterPapers(n) {
    let count = 0;
    papers.forEach((paper,i) => {
      paper.hidden = n !== 0 && !assignments[i].includes(n);
      if (!paper.hidden) count++;
    });
    for (const button of filters.children) {
      button.setAttribute('aria-pressed', String(button.value === String(n)));
    }
    document.querySelector('#paper-count').textContent = count + (count === 1 ? ' paper' : ' papers') +
      (n ? ' related to SDG ' + n + ', ' + goals[n] : ' shown');
  }
  if (available.size) {
    document.querySelector('#publications .goal-note').hidden = false;
    for (const n of [0, ...[...available].sort((a,b) => a-b)]) {
      const button = node('button', n ? 'SDG ' + n : 'All');
      button.type = 'button';
      button.value = String(n);
      button.setAttribute('aria-label', n ? 'SDG ' + n + ', ' + goals[n] : 'All publications');
      button.addEventListener('click', () => filterPapers(n));
      filters.append(button);
    }
    filterPapers(0);
    filters.hidden = false;
  }

  const tablist = document.querySelector('.tabs');
  const tabs = Array.from(tablist.querySelectorAll('button'));
  const panels = tabs.map(item => document.getElementById(item.getAttribute('aria-controls')));
  function select(index, moveFocus = false) {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(index === i));
      tab.tabIndex = index === i ? 0 : -1;
      panels[i].hidden = index !== i;
    });
    if (moveFocus) tabs[index].focus({ preventScroll: true });
  }
  tabs.forEach((tab, i) => {
    panels[i].setAttribute('role', 'tabpanel');
    panels[i].setAttribute('aria-labelledby', tab.id);
    panels[i].tabIndex = 0;
    tab.addEventListener('click', () => select(i));
    tab.addEventListener('keydown', event => {
      const target = {
        ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length,
        Home: 0, End: tabs.length - 1
      }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      select(target, true);
    });
  });
  tablist.hidden = false;
  select(0);
  function showLinkedPanel() {
    const index = panels.findIndex(panel => '#' + panel.id === location.hash);
    if (index < 0) return;
    select(index);
    document.querySelector('#work').scrollIntoView({ block: 'start', behavior: 'instant' });
  }
  showLinkedPanel();
  window.addEventListener('hashchange', showLinkedPanel);
  const nav = [...document.querySelectorAll('nav a')];
  const sections = nav.map(a => document.querySelector(a.hash));
  const header = document.querySelector('.masthead');
  function highlightSection() {
    const cutoff = header.offsetHeight + 0.22 * innerHeight;
    const end = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 3;
    let index = -1;
    sections.forEach((section, i) => {
      if (section.getBoundingClientRect().top <= cutoff) index = i;
    });
    if (end) index = sections.length - 1;
    nav.forEach((a, i) => {
      if (i === index) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  }
  let pending = false;
  function scheduleHighlight() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; highlightSection(); });
  }
  window.addEventListener('scroll', scheduleHighlight, { passive: true });
  window.addEventListener('resize', scheduleHighlight);
  if ('ResizeObserver' in window) new ResizeObserver(scheduleHighlight).observe(document.body);
  highlightSection();

  const copy = document.querySelector('#copy');
  const status = document.querySelector('#copy-status');
  const address = document.querySelector('#address');
  let timer;
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(address.textContent);
      status.textContent = 'Copied';
    } catch {
      const selection = getSelection();
      const range = document.createRange();
      range.selectNodeContents(address);
      selection.removeAllRanges();
      selection.addRange(range);
      let didCopy = false;
      try { didCopy = document.execCommand('copy'); } catch {}
      if (didCopy) selection.removeAllRanges();
      status.textContent = didCopy ? 'Copied' : 'Email selected. Use Copy.';
    }
    timer = setTimeout(() => { status.textContent = ''; }, 3500);
  });

  // The server returns plain text and slugs only. Never render feed markup or remote image URLs.
  const feed = new URL(document.querySelector('link[type="application/rss+xml"]').href);
  function readPosts(entries) {
    if (!Array.isArray(entries)) return [];
    const posts = [];
    for (const item of entries.slice(0,3)) {
      if (typeof item?.slug !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,199}$/i.test(item.slug) ||
          typeof item.title !== 'string' || !item.title.trim() || typeof item.date !== 'string') continue;
      const date = new Date(item.date);
      if (!Number.isFinite(date.getTime())) continue;
      posts.push({
        date, title:item.title.slice(0,240), href:feed.origin + '/p/' + item.slug,
        excerpt:typeof item.excerpt === 'string' ? item.excerpt.slice(0,166) : '',
        image:item.cover === true ? './api/covers/' + item.slug : ''
      });
    }
    return posts;
  }
  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  const dateFormat = new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'long', year:'numeric', timeZone:'Asia/Kuala_Lumpur' });
  function renderPost(post) {
    const article = node('article', '', 'story');
    const body = node('div');
    const time = node('time', dateFormat.format(post.date), 'meta');
    time.dateTime = post.date.toISOString();
    body.append(time, node('h4', post.title));
    if (post.excerpt && post.excerpt !== post.title) body.append(node('p', post.excerpt));
    const link = node('a', 'Read more', 'underlined');
    link.href = post.href;
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', 'Read more about ' + post.title + ' on Substack');
    body.append(link);
    article.append(body);
    if (post.image) {
      const image = new Image();
      image.alt = '';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.addEventListener('error', () => { image.remove(); article.classList.remove('has-cover'); });
      image.src = post.image;
      article.classList.add('has-cover');
      article.append(image);
    }
    return article;
  }
  const showStories = document.querySelector('#load-stories');
  const journal = document.querySelector('#journal');
  const storyStatus = document.querySelector('#story-status');
  function toggleStories() {
    journal.hidden = !journal.hidden;
    showStories.setAttribute('aria-expanded', String(!journal.hidden));
    showStories.textContent = journal.hidden ? 'Show latest stories' : 'Hide stories';
  }
  async function loadStories() {
    if (showStories.disabled) return;
    if (document.querySelector('#stories').childElementCount) return toggleStories();
    showStories.disabled = true;
    storyStatus.textContent = 'Loading stories…';
    const timeout = new AbortController();
    const deadline = setTimeout(() => timeout.abort(), 6500);
    try {
      const response = await fetch('./api/stories', { signal: timeout.signal, credentials:'omit', mode:'same-origin', redirect:'error', referrerPolicy:'no-referrer' });
      if (!response.ok || response.status === 204 || !/^application\/json\b/i.test(response.headers.get('content-type') || '')) throw Error();
      const posts = readPosts(await response.json());
      if (!posts.length) throw Error();
      document.querySelector('#stories').replaceChildren(...posts.map(renderPost));
      toggleStories();
      storyStatus.textContent = '';
    } catch {
      storyStatus.textContent = 'Previews are unavailable. You can still view all stories on Substack below.';
    } finally {
      clearTimeout(deadline);
      showStories.disabled = false;
    }
  }
  if (/^https?:$/.test(location.protocol) && document.querySelector('script[src="site.js"]')) {
    document.querySelector('#story-control').hidden = false;
    showStories.addEventListener('click',loadStories);
  }
  let closed = [];
  window.addEventListener('beforeprint', () => {
    closed = [...document.querySelectorAll('details:not([open])')];
    closed.forEach(item => { item.open = true; });
  });
  window.addEventListener('afterprint', () => closed.forEach(item => { item.open = false; }));
})();
