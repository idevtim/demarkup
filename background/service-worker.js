importScripts('../lib/logger.js');

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'copy-page-markdown',
    title: 'Copy page as Markdown',
    contexts: ['page']
  });
  chrome.contextMenus.create({
    id: 'copy-selection-markdown',
    title: 'Copy selection as Markdown',
    contexts: ['selection']
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'copy-page-markdown') {
    return executeConversion(tab, { mode: 'main', copy: true });
  }
  if (info.menuItemId === 'copy-selection-markdown') {
    return executeConversion(tab, { mode: 'selection', copy: true }, info.frameId);
  }
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'convert-page') {
    return executeConversion(tab, { mode: 'main', copy: true });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'convert' || message.action === 'pickElement') {
    chrome.tabs.query({ active: true, currentWindow: true })
      .then(([tab]) => message.action === 'pickElement'
        ? activatePicker(tab)
        : executeConversion(tab, message.options))
      .then(sendResponse, () => sendResponse({ error: 'Could not access the active tab.' }));
    return true;
  }

  if (message.action === 'exportLogs') {
    DeMarkupLogger.export().then(sendResponse);
    return true;
  }

  if (message.action === 'clearLogs') {
    DeMarkupLogger.clear().then(sendResponse);
    return true;
  }
});

function executeConversion(tab, options, frameId) {
  return runOnPage(tab, runConversion, options, frameId);
}

function activatePicker(tab) {
  return runOnPage(tab, runPicker, { mode: 'picker' });
}

async function runOnPage(tab, func, options, frameId) {
  if (tab?.id == null) return { error: 'No active tab found.' };
  const target = { tabId: tab.id };
  if (frameId != null) target.frameIds = [frameId];

  let result;
  try {
    await chrome.scripting.executeScript({
      target,
      files: ['lib/turndown.js', 'lib/turndown-plugin-gfm.js', 'content/content.js']
    });
    const settings = await chrome.storage.sync.get({
      includeMetadata: false,
      bulletStyle: '-',
      headingStyle: 'atx',
      linkStyle: 'inlined',
      includeLlmContext: true
    });
    const results = await chrome.scripting.executeScript({
      target, func, args: [{ ...options, ...settings }]
    });
    result = results[0]?.result || { error: 'No result returned. Please try again.' };
  } catch {
    result = { error: 'Chrome could not access this page. Try a regular web page or reload the tab.' };
  }

  // Browser error strings and tab URLs can contain private data.
  if (result.error) {
    DeMarkupLogger.error('service-worker', 'Page action failed', { mode: options.mode });
  } else {
    DeMarkupLogger.info('service-worker', 'Page action succeeded', {
      mode: options.mode, words: result.stats?.words, chars: result.stats?.chars
    });
  }
  return result;
}

// Injected functions run in the tab. Shortcut and menu actions have no popup to copy for them.
function runConversion(options) {
  const result = window.__demarkupConvert(options);
  return options.copy ? window.__demarkupCopy(result) : result;
}

function runPicker(options) {
  return window.__demarkupPick(options);
}
