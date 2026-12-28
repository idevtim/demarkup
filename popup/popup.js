const copyBtn = document.getElementById('copy-btn');
const downloadBtn = document.getElementById('download-btn');
const pickBtn = document.getElementById('pick-btn');
const settingsBtn = document.getElementById('settings-btn');
const modeMain = document.getElementById('mode-main');
const modeFull = document.getElementById('mode-full');
const statsEl = document.getElementById('stats');
const errorEl = document.getElementById('error');
const wordCount = document.getElementById('word-count');
const charCount = document.getElementById('char-count');
const tokenCount = document.getElementById('token-count');

let currentMode = 'main';

function resetFeedback() {
  for (const button of [copyBtn, downloadBtn]) button.classList.remove('success');
  statsEl.classList.add('hidden');
  errorEl.classList.add('hidden');
}

// Display version from manifest
document.getElementById('version-tag').textContent = `v${chrome.runtime.getManifest().version}`;

// Restore last-used mode
chrome.storage.sync.get({ conversionMode: 'main' }, (items) => {
  currentMode = items.conversionMode;
  if (currentMode === 'full') {
    modeFull.classList.add('active');
    modeMain.classList.remove('active');
  }
});

// Mode toggle
modeMain.addEventListener('click', () => {
  resetFeedback();
  currentMode = 'main';
  modeMain.classList.add('active');
  modeFull.classList.remove('active');
  chrome.storage.sync.set({ conversionMode: 'main' });
});

modeFull.addEventListener('click', () => {
  resetFeedback();
  currentMode = 'full';
  modeFull.classList.add('active');
  modeMain.classList.remove('active');
  chrome.storage.sync.set({ conversionMode: 'full' });
});

// Settings
settingsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

// Always convert at the time of the action. The page or mode can change after a copy.
copyBtn.addEventListener('click', () => runAction(copyBtn));
downloadBtn.addEventListener('click', () => runAction(downloadBtn));
pickBtn.addEventListener('click', () => runAction(pickBtn));

async function runAction(button) {
  const controls = [copyBtn, downloadBtn, pickBtn, modeMain, modeFull];
  for (const control of controls) control.disabled = true;
  resetFeedback();
  button.classList.add('loading');

  try {
    const result = await chrome.runtime.sendMessage(button === pickBtn
      ? { action: 'pickElement' }
      : { action: 'convert', options: { mode: currentMode } });
    if (!result || result.error) {
      showError(result?.error || 'No response from DeMarkup. Please try again.');
      return;
    }
    if (button === pickBtn) {
      window.close();
      return;
    }
    if (button === copyBtn) {
      try {
        await navigator.clipboard.writeText(result.markdown);
      } catch {
        showError('Could not copy to the clipboard. Try again or download the Markdown file.');
        return;
      }
    } else {
      downloadMarkdown(result);
    }
    showStats(result.stats);
    showSuccess(button);
  } catch {
    showError('DeMarkup could not finish. Reload the tab and try again.');
  } finally {
    button.classList.remove('loading');
    for (const control of controls) control.disabled = false;
  }
}

function downloadMarkdown(result) {
  const blob = new Blob([result.markdown], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = (sanitizeFilename(result.title || '') || 'page') + '.md';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showStats(stats) {
  wordCount.textContent = `${stats.words.toLocaleString()} words`;
  charCount.textContent = `${stats.chars.toLocaleString()} chars`;
  tokenCount.textContent = `~${stats.tokens.toLocaleString()} tokens`;
  statsEl.classList.remove('hidden');
}

function showError(message) {
  errorEl.textContent = message;
  errorEl.classList.remove('hidden');
}

function showSuccess(btn) {
  btn.classList.add('success');
  setTimeout(() => {
    btn.classList.remove('success');
  }, 1500);
}

function sanitizeFilename(name) {
  return name
    .replace(/[<>:"/\\|?*]/g, '')
    .replace(/\s+/g, '-')
    .toLowerCase()
    .slice(0, 100);
}
