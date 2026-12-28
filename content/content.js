// Guard against multiple injections
if (typeof window.__demarkupConvert === 'undefined') {

window.__demarkupConvert = function(options) {
  try {
    const mode = options.mode || 'main';
    let sourceElement = null;

    if (mode === 'selection') {
      const selection = window.getSelection();
      if (selection.rangeCount > 0) {
        sourceElement = document.createElement('div');
        for (let i = 0; i < selection.rangeCount; i++) {
          sourceElement.appendChild(selection.getRangeAt(i).cloneContents());
        }
      }
    } else if (mode === 'full') {
      sourceElement = document.body.cloneNode(true);
    } else {
      sourceElement = extractMainContent();
    }

    if (!sourceElement || !sourceElement.textContent.trim()) {
      return { error: 'No content found to convert' };
    }

    return convertElementToMarkdown(sourceElement, options, mode !== 'full');
  } catch (err) {
    return { error: err.message };
  }
};

window.__demarkupPick = function(options) {
  if (window.__demarkupPickerActive) {
    return { alreadyActive: true };
  }
  window.__demarkupPickerActive = true;

  const style = document.createElement('style');
  style.id = '__demarkup-picker-style';
  style.textContent = [
    '.__demarkup-picking, .__demarkup-picking * {',
    '  cursor: crosshair !important;',
    '}',
    '#__demarkup-overlay {',
    '  position: fixed;',
    '  pointer-events: none;',
    '  z-index: 2147483646;',
    '  border: 2px solid #3a9a5c;',
    '  background: rgba(58, 154, 92, 0.12);',
    '  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35), 0 2px 12px rgba(58, 154, 92, 0.25);',
    '  transition: top 60ms ease, left 60ms ease, width 60ms ease, height 60ms ease;',
    '  display: none;',
    '  box-sizing: border-box;',
    '}',
    '#__demarkup-hint {',
    '  position: fixed;',
    '  top: 16px;',
    '  left: 50%;',
    '  transform: translateX(-50%);',
    '  background: #111a15;',
    '  color: #eef3ef;',
    '  padding: 10px 16px;',
    '  border-radius: 8px;',
    '  font-family: -apple-system, BlinkMacSystemFont, sans-serif;',
    '  font-size: 13px;',
    '  font-weight: 500;',
    '  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);',
    '  z-index: 2147483647;',
    '  pointer-events: none;',
    '  border: 1px solid #2a3a2f;',
    '}',
    '#__demarkup-hint .kbd {',
    '  display: inline-block;',
    '  padding: 1px 6px;',
    '  margin: 0 4px;',
    '  background: #2a3a2f;',
    '  border-radius: 3px;',
    '  font-size: 11px;',
    '  color: #b8c8bc;',
    '}',
    '#__demarkup-tag {',
    '  position: fixed;',
    '  z-index: 2147483647;',
    '  background: #3a9a5c;',
    '  color: #fff;',
    '  font-family: ui-monospace, Menlo, Monaco, monospace;',
    '  font-size: 11px;',
    '  font-weight: 500;',
    '  padding: 2px 6px;',
    '  border-radius: 3px;',
    '  pointer-events: none;',
    '  white-space: nowrap;',
    '  display: none;',
    '}',
  ].join('\n');
  document.head.appendChild(style);
  document.body.classList.add('__demarkup-picking');

  const overlay = document.createElement('div');
  overlay.id = '__demarkup-overlay';
  document.body.appendChild(overlay);

  const tag = document.createElement('div');
  tag.id = '__demarkup-tag';
  document.body.appendChild(tag);

  const hint = document.createElement('div');
  hint.id = '__demarkup-hint';
  hint.appendChild(document.createTextNode('Click an element to copy as Markdown \u00B7 '));
  const kbd = document.createElement('span');
  kbd.className = 'kbd';
  kbd.textContent = 'Esc';
  hint.appendChild(kbd);
  hint.appendChild(document.createTextNode(' cancel'));
  document.body.appendChild(hint);

  let currentHover = null;

  function describe(el) {
    let label = el.tagName.toLowerCase();
    if (el.id) label += '#' + el.id;
    else if (el.className && typeof el.className === 'string') {
      const cls = el.className.trim().split(/\s+/).slice(0, 2).join('.');
      if (cls) label += '.' + cls;
    }
    return label;
  }

  function positionOverlay(el) {
    if (!el || !el.getBoundingClientRect) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      overlay.style.display = 'none';
      tag.style.display = 'none';
      return;
    }
    overlay.style.display = 'block';
    overlay.style.top = rect.top + 'px';
    overlay.style.left = rect.left + 'px';
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';

    tag.textContent = describe(el);
    tag.style.display = 'block';
    const tagTop = rect.top - 22;
    tag.style.top = (tagTop < 4 ? rect.bottom + 4 : tagTop) + 'px';
    tag.style.left = Math.max(4, rect.left) + 'px';
  }

  function clearHover() {
    currentHover = null;
    overlay.style.display = 'none';
    tag.style.display = 'none';
  }

  function cleanup() {
    window.__demarkupPickerActive = false;
    clearHover();
    document.body.classList.remove('__demarkup-picking');
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onScroll, true);
    if (style.parentNode) style.remove();
    if (hint.parentNode) hint.remove();
    if (overlay.parentNode) overlay.remove();
    if (tag.parentNode) tag.remove();
  }

  function isOwnElement(el) {
    if (!el) return true;
    const id = el.id;
    return id === '__demarkup-hint' || id === '__demarkup-toast' ||
           id === '__demarkup-overlay' || id === '__demarkup-tag' ||
           id === '__demarkup-picker-style';
  }

  function elementUnder(x, y) {
    overlay.style.pointerEvents = 'none';
    const el = document.elementFromPoint(x, y);
    if (!el || isOwnElement(el)) return null;
    return el;
  }

  function onMouseMove(e) {
    const el = elementUnder(e.clientX, e.clientY);
    if (!el || el === currentHover) return;
    currentHover = el;
    positionOverlay(el);
  }

  function onScroll() {
    if (currentHover) positionOverlay(currentHover);
  }

  function onClick(e) {
    const target = elementUnder(e.clientX, e.clientY) || e.target;
    if (isOwnElement(target)) return;
    e.preventDefault();
    e.stopPropagation();
    cleanup();

    try {
      // Turndown processes children only. Preserve the picked root's own Markdown.
      const wrapper = document.createElement('div');
      wrapper.appendChild(target.cloneNode(true));
      window.__demarkupCopy(convertElementToMarkdown(wrapper, options, false));
    } catch (err) {
      showToast('Conversion failed: ' + err.message, true);
    }
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanup();
      showToast('Picker cancelled');
    }
  }

  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onScroll, true);

  return { activated: true };
};

window.__demarkupCopy = async function(result) {
  if (result.error) {
    showToast(result.error, true);
    return result;
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(result.markdown);
    } else {
      // Non-secure pages don't expose the async Clipboard API.
      let written = false;
      const copy = event => {
        event.preventDefault();
        event.clipboardData.setData('text/plain', result.markdown);
        written = true;
      };
      document.addEventListener('copy', copy, true);
      try {
        if (!document.execCommand('copy') || !written) throw new Error('Copy unavailable');
      } finally {
        document.removeEventListener('copy', copy, true);
      }
    }
    const { words } = result.stats;
    showToast('Copied ' + words + (words === 1 ? ' word' : ' words'));
    return { stats: result.stats };
  } catch {
    const error = 'Copy failed. Try copying from the DeMarkup popup.';
    showToast(error, true);
    return { error };
  }
};

function showToast(message, isError) {
  const existing = document.getElementById('__demarkup-toast');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.id = '__demarkup-toast';
  toast.textContent = message;
  toast.setAttribute('role', 'status');
  // Feedback also appears after picker cleanup and on shortcut/menu copies.
  toast.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);' +
    'z-index:2147483647;padding:10px 18px;border-radius:8px;color:#fff;' +
    'font:500 13px system-ui,sans-serif;box-shadow:0 4px 16px #0004;pointer-events:none';
  toast.style.background = isError ? '#a53e30' : '#1e5a34';
  document.body.appendChild(toast);
  setTimeout(function() {
    if (toast.parentNode) toast.remove();
  }, 2000);
}

function convertElementToMarkdown(sourceElement, options, aggressiveClean) {
  const pageTitle = document.title;
  const pageUrl = document.location.href;

  revealHiddenTabs(sourceElement);
  cleanContent(sourceElement, aggressiveClean);
  resolveUrls(sourceElement);

  const turndownService = new TurndownService({
    headingStyle: options.headingStyle === 'setext' ? 'setext' : 'atx',
    bulletListMarker: options.bulletStyle || '-',
    linkStyle: options.linkStyle === 'referenced' ? 'referenced' : 'inlined',
    preformattedCode: true,
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
    strongDelimiter: '**',
    hr: '---'
  });

  if (typeof turndownPluginGfm !== 'undefined') {
    turndownService.use(turndownPluginGfm.gfm);
  }

  const CODE_CONTAINER_CLASS = /(?:^|\s)(?:code-block|code-editor|prism-code|prism-token|shiki|hljs|highlight|token-line|language-[a-z0-9+_-]+|sl-code-highlight|sl-code-block|sl-code-editor|CodeMirror)(?:\s|$)/i;

  turndownService.addRule('fencedCodeBlock', {
    filter: function(node) {
      if (node.nodeName === 'PRE') return true;
      if (node.nodeName === 'DIV' || node.nodeName === 'SECTION') {
        const cls = node.getAttribute('class') || '';
        if (CODE_CONTAINER_CLASS.test(cls)) {
          // Skip nested matches — only fence the outermost wrapper
          let p = node.parentNode;
          while (p && p.nodeType === 1) {
            if ((p.nodeName === 'DIV' || p.nodeName === 'SECTION') &&
                CODE_CONTAINER_CLASS.test(p.getAttribute('class') || '')) {
              return false;
            }
            if (p.nodeName === 'PRE') return false;
            p = p.parentNode;
          }
          return true;
        }
      }
      if (node.nodeName === 'CODE') {
        const parent = node.parentNode;
        if (!parent) return false;
        if (parent.nodeName === 'PRE') return false;
        if (/^(P|SPAN|LI|H[1-6]|TD|TH|A|EM|STRONG|BUTTON|DT|DD|LABEL)$/.test(parent.nodeName)) return false;
        return node.textContent.indexOf('\n') >= 0;
      }
      return false;
    },
    replacement: function(content, node) {
      const inner = node.nodeName === 'PRE' ? (node.querySelector('code') || node) : node;
      const classes = (node.getAttribute('class') || '') + ' ' + (inner.getAttribute('class') || '');
      const langMatch = classes.match(/(?:language-|lang-|highlight-)([a-z0-9+_-]+)/i);
      const lang = langMatch ? langMatch[1] : '';
      const text = extractCodeText(inner)
        .replace(/^\n+/, '')
        .replace(/\n+$/, '')
        .replace(/[ \t]+$/gm, '');
      if (!text.trim()) return '';
      // A Markdown example can itself contain fenced code.
      let fence = '```';
      for (const run of text.match(/`{3,}/g) || []) {
        if (run.length >= fence.length) fence = run + '`';
      }
      return '\n\n' + fence + lang + '\n' + text + '\n' + fence + '\n\n';
    }
  });

  let markdown = turndownService.turndown(sourceElement);
  markdown = cleanMarkdown(markdown, options.includeLlmContext);
  if (!markdown) return { error: 'No content found to convert' };

  if (options.includeMetadata) {
    const date = new Date().toISOString().split('T')[0];
    const frontMatter = [
      '---',
      'title: ' + JSON.stringify(pageTitle),
      'url: ' + JSON.stringify(pageUrl),
      'date: "' + date + '"',
      '---',
      '',
      ''
    ].join('\n');
    markdown = frontMatter + markdown;
  }

  if (options.includeLlmContext && !options.includeMetadata) {
    const contentType = detectContentType(sourceElement, pageUrl);
    const header = '# ' + pageTitle + '\n\n'
      + '> **Source:** ' + pageUrl + '\n'
      + '> **Type:** ' + contentType + '\n'
      + '> **Extracted:** ' + new Date().toISOString().split('T')[0] + '\n\n'
      + '---\n\n';
    markdown = header + markdown;
  }

  const words = markdown.split(/\s+/).filter(function(w) { return w.length > 0; }).length;
  const chars = markdown.length;
  const tokens = Math.ceil(chars / 4);

  return {
    markdown: markdown,
    title: pageTitle,
    url: pageUrl,
    stats: { words: words, chars: chars, tokens: tokens }
  };
}

function extractMainContent() {
  const excluded = 'nav, aside, footer, [hidden], [aria-hidden="true"], [role="navigation"], [role="complementary"], #__demarkup-toast, #__demarkup-hint, #__demarkup-tag';
  // Short articles still outrank a long sidebar. Check beyond hidden mobile duplicates.
  const selectors = [
    'article[role="main"]', 'main', '[role="main"]', 'article',
    '.post-content', '.article-content', '.entry-content', '.content', '#content', '.post', '.article'
  ];
  for (const selector of selectors) {
    for (const el of document.querySelectorAll(selector)) {
      if (el.closest(excluded) || !el.getClientRects().length) continue;
      const length = el.textContent.trim().length;
      if (length > 100 || (length && el.matches('article, main, [role="main"]'))) {
        return el.cloneNode(true);
      }
    }
  }

  // A small standalone widget is rarely a better choice than the whole page.
  let best = document.body;
  let bestLength = 100;
  for (const candidate of document.querySelectorAll('div, section')) {
    if (candidate.children.length > 50 || candidate.closest(excluded) || !candidate.getClientRects().length) continue;
    const length = candidate.textContent.trim().length;
    if (length > bestLength) {
      bestLength = length;
      best = candidate;
    }
  }
  return best.cloneNode(true);
}

function extractCodeText(node) {
  var BLOCK = /^(DIV|P|SECTION|ARTICLE|LI|UL|OL|TR|BLOCKQUOTE|PRE|HEADER|FOOTER|NAV|ASIDE|FIGURE|TABLE|TBODY|THEAD|TFOOT|DL|DT|DD|H[1-6])$/;
  var GUTTER = /(?:^|[\s_-])(line-?number|line-?numbers|lineno|gutter|token-line-number|sl-line-?number|margin-view-overlays|margin-line-numbers|CodeMirror-linenumbers|CodeMirror-gutter)(?:[\s_-]|$)/i;
  var out = '';
  var children = node.childNodes;
  for (var i = 0; i < children.length; i++) {
    var child = children[i];
    if (child.nodeType === 3) {
      out += child.nodeValue;
    } else if (child.nodeType === 1) {
      var cls = child.getAttribute && (child.getAttribute('class') || '');
      // A numbered row may contain the actual source. Only discard gutter elements.
      if (GUTTER.test(cls)) {
        continue;
      }
      if (child.nodeName === 'BR') {
        out += '\n';
      } else if (BLOCK.test(child.nodeName) || child.hasAttribute('data-line-number')) {
        var inner = extractCodeText(child);
        if (!inner.trim()) continue;
        if (out && !/\n$/.test(out)) out += '\n';
        out += inner;
        if (!/\n$/.test(out)) out += '\n';
      } else {
        out += extractCodeText(child);
      }
    }
  }
  return out;
}

function revealHiddenTabs(container) {
  var panels = container.querySelectorAll('[role="tabpanel"]');
  for (var i = 0; i < panels.length; i++) {
    var panel = panels[i];
    panel.removeAttribute('hidden');
    panel.removeAttribute('aria-hidden');

    var styleAttr = panel.getAttribute('style') || '';
    var cleanStyle = styleAttr
      .replace(/display\s*:\s*none\s*;?/gi, '')
      .replace(/visibility\s*:\s*hidden\s*;?/gi, '')
      .replace(/^\s*;+|;+\s*$/g, '')
      .trim();
    if (cleanStyle) panel.setAttribute('style', cleanStyle);
    else panel.removeAttribute('style');

    var labelText = '';
    var labelledBy = panel.getAttribute('aria-labelledby');
    if (labelledBy) {
      var selector = '[id="' + labelledBy.replace(/"/g, '\\"') + '"]';
      var labelEl = container.querySelector(selector);
      if (!labelEl) {
        try { labelEl = document.getElementById(labelledBy); } catch (e) {}
      }
      if (labelEl) labelText = labelEl.textContent.trim();
    }

    if (labelText && labelText.length < 80) {
      var heading = document.createElement('p');
      var strong = document.createElement('strong');
      strong.textContent = labelText;
      heading.appendChild(strong);
      panel.insertBefore(heading, panel.firstChild);
    }
  }
}

function cleanContent(container, aggressive) {
  // Always remove: non-content elements
  var removeSelectors = [
    'script', 'style', 'noscript', 'iframe', 'svg',
    'input', 'button', 'form', 'select', 'textarea',
    '#__demarkup-toast', '#__demarkup-hint', '#__demarkup-tag', '#__demarkup-overlay'
  ];

  // Always remove: page chrome (nav/sidebar/footer/try-it panels)
  removeSelectors = removeSelectors.concat([
    'nav', 'aside', 'header:not(:has(h1, h2, h3, h4, h5, h6))', 'footer',
    '[role="navigation"]', '[role="complementary"]',
    '[role="banner"]', '[role="contentinfo"]',
    '[aria-hidden="true"]', '[hidden]',
    '.sidebar', '.nav', '.menu', '.toc', '.table-of-contents',
    '.header:not(:has(h1, h2, h3, h4, h5, h6))', '.footer',
    '.cookie-banner', '.cookie-notice', '.cookie-consent',
    // Stoplight Elements nav/TOC (class names vary, often hash-suffixed)
    '.sl-elements-table-of-contents',
    '[class*="TableOfContents" i]',
    '[class*="Sidebar" i]',
    '[class*="ElementsTOC" i]',
    '[data-testid*="table-of-contents" i]',
    '[data-testid*="sidebar" i]',
    // Stoplight schema viewer — property tree gets dumped as label-per-line noise
    '[class*="JsonSchemaViewer" i]',
    '[data-testid="schema-viewer"]',
    // API docs "try it out" / request-maker panels
    '[data-testid^="try-it" i]',
    '[data-testid*="request-maker" i]',
    '[class*="TryIt" i]', '[class*="RequestMaker" i]',
    '.try-it', '.try-out', '.execute-wrapper',
    '.swagger-ui .opblock-section-request-body',
    '.sl-elements-try-it', '.sl-request-maker',
    // "powered by" branding links
    'a[href*="stoplight.io/?utm"]'
  ]);

  if (aggressive) {
    removeSelectors = removeSelectors.concat([
      '.social-share', '.share-buttons', '.social-links',
      '.ad', '.ads', '.advertisement', '.ad-container',
      '.popup', '.modal', '.overlay',
      '.comments', '.comment-section',
      '.related-posts', '.recommended',
      '.newsletter', '.subscribe',
      '.reactions-count', '.social-actions',
      '[data-test-id="video-player"]', 'video', 'audio'
    ]);
  }

  for (var i = 0; i < removeSelectors.length; i++) {
    var els = container.querySelectorAll(removeSelectors[i]);
    for (var j = 0; j < els.length; j++) {
      els[j].remove();
    }
  }

  for (const el of container.querySelectorAll('[style]')) {
    if (el.style.display === 'none' || el.style.visibility === 'hidden') el.remove();
  }
  for (const table of container.querySelectorAll('table')) {
    if (!table.rows.length) table.remove();
  }

  // Unwrap javascript: / unsafe:javascript: links (UI-only actions, not real navigation)
  var jsLinks = container.querySelectorAll('a[href^="javascript:"], a[href^="unsafe:javascript:"]');
  for (var ji = 0; ji < jsLinks.length; ji++) {
    var jsText = jsLinks[ji].textContent.trim();
    if (jsText) {
      var textNode = document.createTextNode(jsText);
      jsLinks[ji].parentNode.replaceChild(textNode, jsLinks[ji]);
    } else {
      jsLinks[ji].remove();
    }
  }

  if (aggressive) {
    // Remove empty links (image-only or whitespace-only)
    var links = container.querySelectorAll('a');
    for (var li = 0; li < links.length; li++) {
      var linkText = links[li].textContent.trim();
      if (!linkText || linkText.length === 0) {
        links[li].remove();
      }
    }

    // Remove short action-button links (Comment, Send, Like, Share, etc.)
    var actionPattern = /^(comment|send|like|share|repost|follow|show all|add section|create a post|view job|contact info|posts|comments)$/i;
    var remainingLinks = container.querySelectorAll('a');
    for (var ai = 0; ai < remainingLinks.length; ai++) {
      var text = remainingLinks[ai].textContent.trim();
      if (actionPattern.test(text)) {
        remainingLinks[ai].remove();
      }
    }

    // Remove social engagement links (reactions, comments, reposts, follower counts)
    var engagementPattern = /^(\d+\s+(reactions?|comments?|reposts?|likes?)|.*reacted|.*followers?\s*$|\d+\s+others?\s+reacted)/i;
    var engagementLinks = container.querySelectorAll('a');
    for (var ei = 0; ei < engagementLinks.length; ei++) {
      var engText = engagementLinks[ei].textContent.trim();
      if (engagementPattern.test(engText)) {
        engagementLinks[ei].remove();
      }
    }

    // Convert hashtag links to plain text (e.g., LinkedIn search hashtag URLs)
    var hashLinks = container.querySelectorAll('a[href]');
    for (var hi = 0; hi < hashLinks.length; hi++) {
      var hashHref = hashLinks[hi].getAttribute('href') || '';
      var hashText = hashLinks[hi].textContent.trim();
      if (hashText.match(/^#\w/) && hashHref.indexOf('search/results') !== -1) {
        var span = document.createElement('span');
        span.textContent = hashText;
        hashLinks[hi].parentNode.replaceChild(span, hashLinks[hi]);
      }
    }

    // Only unwrap known redirects. A normal link can have its own url parameter.
    for (const link of container.querySelectorAll('a[href*="url="]')) {
      try {
        const redirect = new URL(link.getAttribute('href'), document.baseURI);
        if (!/^(www\.)?linkedin\.com$/.test(redirect.hostname) || redirect.pathname !== '/safety/go/') continue;
        const destination = new URL(redirect.searchParams.get('url'));
        if (destination.protocol === 'http:' || destination.protocol === 'https:') {
          link.setAttribute('href', destination.href);
        }
      } catch {
        // Keep malformed links as written.
      }
    }

    // Remove video player chrome text
    var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null, false);
    var videoPatterns = /^(Video Player is loading|Current Time|Duration|Loaded:|Stream Type|Remaining Time|chapters|descriptions off|captions off|captions settings)/i;
    var textNodes = [];
    while (walker.nextNode()) {
      if (walker.currentNode.parentElement.closest('pre, code')) continue;
      if (videoPatterns.test(walker.currentNode.textContent.trim())) {
        textNodes.push(walker.currentNode);
      }
    }
    for (var ti = 0; ti < textNodes.length; ti++) {
      var parent = textNodes[ti].parentNode;
      if (parent) parent.remove();
    }
  }
}

function resolveUrls(container) {
  var base = document.baseURI;

  var links = container.querySelectorAll('a[href]');
  for (var i = 0; i < links.length; i++) {
    try {
      links[i].setAttribute('href', new URL(links[i].getAttribute('href'), base).href);
    } catch(e) {}
  }

  var images = container.querySelectorAll('img[src]');
  for (var j = 0; j < images.length; j++) {
    try {
      images[j].setAttribute('src', new URL(images[j].getAttribute('src'), base).href);
    } catch(e) {}
  }
}

function optimizeForLlm(markdown) {
  // Remove all images (LLMs can't see them, and CDN URLs waste tokens)
  markdown = markdown.replace(/!\[[^\]]*\]\([^)]*\)\s*/g, '');

  // Remove empty links [](url) before collapsing multi-line ones
  markdown = markdown.replace(/\[\s*\]\([^)]*\)\s*/g, '');

  // Collapse multi-line links: [\n\ntext\n\n](url) → [text](url)
  markdown = markdown.replace(/\[\s*\n+([\s\S]*?)\n+\s*\]\(/g, function(match, text) {
    var collapsed = text.replace(/\s*\n\s*/g, ' ').trim();
    if (!collapsed) return ''; // Remove if text collapsed to nothing
    return '[' + collapsed + '](';
  });

  // Remove empty links again (may have been created by collapse)
  markdown = markdown.replace(/\[\s*\]\([^)]*\)\s*/g, '');

  // Remove links that wrap entire paragraphs (keep just the text)
  markdown = markdown.replace(/\[([^\]]{80,})\]\([^)]*\)/g, '$1');

  // Remove bold/italic from hashtags: **#Tag** or *#Tag* → #Tag
  markdown = markdown.replace(/\*{1,2}(#\w+)\*{1,2}/g, '$1');

  // Remove javascript: / unsafe:javascript: links entirely (UI-only buttons)
  markdown = markdown.replace(/\[([^\]]*)\]\((?:unsafe:)?javascript:[^)]*\)/g, '$1');

  // Remove all LinkedIn internal links (keep text only)
  markdown = markdown.replace(/\[([^\]]*)\]\(https?:\/\/(?:www\.)?linkedin\.com\/(?:search|feed|company|in\/|mynetwork|analytics|dashboard|jobs|overlay)[^)]*\)/g, '$1');

  // Collapse sequences of hashtags into a single line
  markdown = markdown.replace(/(#\w+\s*){3,}/g, function(match) {
    return match.replace(/\s+/g, ' ').trim() + '\n';
  });

  // Remove lines that are just a URL (no context)
  markdown = markdown.replace(/^\s*https?:\/\/\S+\s*$/gm, '');

  // Remove follower/connection count lines
  markdown = markdown.replace(/^\s*[\d,]+\s+followers?\s*$/gm, '');
  markdown = markdown.replace(/^\s*\d+\+?\s+connections?\s*$/gm, '');

  // Remove timestamp lines (1mo •, 2yr •, etc.)
  markdown = markdown.replace(/^\s*\d+\s*(mo|yr|wk|hr|d)\s*•?\s*$/gm, '');

  // Remove orphan characters (lone ·, +N, bullet noise)
  markdown = markdown.replace(/^\s*·\s*$/gm, '');
  markdown = markdown.replace(/^\s*\+\d+\s*$/gm, '');

  // Remove endorsement lines
  markdown = markdown.replace(/^\s*Endorsed by.*$/gm, '');
  markdown = markdown.replace(/^\s*\d+\s*endorsements?.*$/gm, '');

  // Remove site-name-only lines (e.g., "lunodb.app" on its own)
  markdown = markdown.replace(/^\s*[a-z0-9.-]+\.(com|app|io|org|net|dev)\s*$/gm, '');

  // Remove skill association noise ("and +1 skill", "and +3 skills")
  markdown = markdown.replace(/,?\s*and \+\d+ skills?\s*/g, '');

  // Remove list items that are just captions metadata
  markdown = markdown.replace(/^-\s*,\s*(selected|opens\s.*)\s*$/gm, '');

  // Remove empty list items and nested empty bullets (- followed by only whitespace or sub-bullets)
  markdown = markdown.replace(/^-\s*\n\s*\n/gm, '');
  markdown = markdown.replace(/^-\s*$/gm, '');
  // Collapse chains of empty nested list markers: -   -   -   -   Text → - Text
  markdown = markdown.replace(/^(-\s+){2,}/gm, '- ');

  // Remove list items that are just --- (horizontal rules inside lists)
  markdown = markdown.replace(/^-\s+---\s*$/gm, '');

  // Remove "There are 0 new alerts." and similar empty-state messages
  markdown = markdown.replace(/^\s*There are 0 .+$/gm, '');

  // Remove sections that are non-content for LLMs
  var removeSections = [
    'Profile language', 'Public profile & URL', 'Who your viewers also viewed',
    'People you may know', 'You might like', 'Interests', 'Skills'
  ];
  for (var i = 0; i < removeSections.length; i++) {
    var sectionRegex = new RegExp(
      '(?:^|\\n)(#{1,3}\\s*' + removeSections[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\n)[\\s\\S]*?(?=\\n#{1,3}\\s|$)',
      'i'
    );
    markdown = markdown.replace(sectionRegex, '');
  }

  // Clean up excessive blank lines and separators
  markdown = markdown.replace(/\n{3,}/g, '\n\n');
  markdown = markdown.replace(/(\n---\s*){2,}/g, '\n\n---\n');
  markdown = markdown.replace(/\n---\s*$/g, '');

  return markdown.trim();
}

function detectContentType(sourceElement, url) {
  var host = '';
  try { host = new URL(url).hostname.replace('www.', ''); } catch (e) {}

  // Check URL patterns
  if (/linkedin\.com\/in\//.test(url)) return 'LinkedIn Profile';
  if (/linkedin\.com\/company\//.test(url)) return 'LinkedIn Company Page';
  if (/linkedin\.com\/pulse\//.test(url)) return 'LinkedIn Article';
  if (/github\.com\/[^/]+\/[^/]+\/(issues|pull)\//.test(url)) return 'GitHub Issue/PR';
  if (/github\.com\/[^/]+\/[^/]+$/.test(url)) return 'GitHub Repository';
  if (/stackoverflow\.com\/questions\//.test(url)) return 'Stack Overflow Q&A';
  if (/reddit\.com\/r\//.test(url)) return 'Reddit Thread';
  if (/docs\./.test(url) || /documentation/.test(url) || /\/docs\//.test(url)) return 'Documentation';
  if (/\/api\//.test(url) || /\/reference\//.test(url)) return 'API Reference';
  if (/\/blog\//.test(url) || /\/posts?\//.test(url)) return 'Blog Post';
  if (/\/wiki\//.test(url)) return 'Wiki Page';

  // Check page structure
  if (sourceElement) {
    var hasArticle = sourceElement.querySelector('article');
    var hasTime = sourceElement.querySelector('time');
    var hasByline = sourceElement.querySelector('[class*="author"], [rel="author"], .byline');
    if (hasArticle && (hasTime || hasByline)) return 'Article';
    if (sourceElement.querySelector('pre code')) return 'Technical Page';
  }

  return 'Web Page';
}

// Prose cleanup must never change examples, including blank lines and literal URLs.
function cleanMarkdown(markdown, forLlm) {
  const chunks = [];
  let start = 0;
  function appendProse(text) {
    const cleaned = cleanProse(text);
    if (cleaned) chunks.push(forLlm ? optimizeForLlm(cleaned) : cleaned);
  }
  const blocks = /^([ \t>]*)(`{3,})[^`\n]*\n[\s\S]*?^\1\2[ \t]*$/gm;

  for (const match of markdown.matchAll(blocks)) {
    appendProse(markdown.slice(start, match.index));
    chunks.push(match[0]);
    start = match.index + match[0].length;
  }
  appendProse(markdown.slice(start));
  return chunks.filter(Boolean).join('\n\n');
}

function cleanProse(markdown) {
  var lines = markdown.split('\n');
  var cleaned = [];
  var noisePatterns = [
    /^\s*Private to you\s*$/i,
    /^\s*• You\s*$/,
    /^\s*• \d+(st|nd|rd|th)\s*$/,
    /^\s*\d+\s*(reactions?|comments?|reposts?|likes?)\s*$/i,
    /^\s*.*and \d+ others? reacted\s*$/i,
    /^\s*\d+\s*connections? work here\s*$/i,
    /^\s*\d+\s*benefits?\s*$/i,
    /^\s*Loaded: \d+(\.\d+)?%\s*$/,
    /^\s*LIVE\s*$/,
    /^\s*\d+x\s*$/,
    /^\s*\d+:\d+\s*$/,
    /^\s*, selected\s*$/,
    /^\s*, opens .* dialog\s*$/,
    /^\s*Someone at .+\s*$/i,
    /^\s*Pages for you\s*$/i,
    /^\s*Posts\s*$/,
    /^\s*Comments\s*$/,
    /^\s*·\s*$/,
    /^\s*\+\d+\s*$/,
    /^\s*\d+\s*(mo|yr|wk|hr|d)\s*•?\s*$/,
    /^\s*[\d,]+\s+followers?\s*$/,
    /^\s*\d+\+?\s+connections?\s*$/,
    /^\s*Endorsed by\s/i,
    /^\s*\d+\s*endorsements?\/?/i,
    /^\s*Past \d+ days?\s*$/i
  ];

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    var isNoise = false;
    for (var j = 0; j < noisePatterns.length; j++) {
      if (noisePatterns[j].test(line)) {
        isNoise = true;
        break;
      }
    }
    if (!isNoise) {
      cleaned.push(line);
    }
  }

  var result = cleaned.join('\n');

  // Clean up excessive blank lines and trailing separators
  result = result.replace(/\n{3,}/g, '\n\n');
  result = result.replace(/(\n---\s*){2,}/g, '\n---\n');
  result = result.replace(/\n---\s*\n---/g, '\n---');

  return result.trim();
}

} // end guard
