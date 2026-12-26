// 流程：點圖示 → 框選 → 開始錄 → 再點圖示停止 → 存檔

const getRecording = async () => (await chrome.storage.session.get('recording')).recording;

async function badge(text, title = '框選區域錄影 (Alt+Shift+R)') {
  await chrome.action.setBadgeBackgroundColor({ color: '#d93025' });
  await chrome.action.setBadgeText({ text });
  await chrome.action.setTitle({ title });
}

async function onAction(tab) {
  if (await getRecording()) return stop();
  try {
    await badge('');
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['select.js'] });
  } catch {
    await badge('✕', '這個頁面不能錄（瀏覽器內建頁面或線上應用程式商店）');
  }
}

async function start(tabId, rect) {
  if (await getRecording()) return;
  try {
    if (!(await chrome.offscreen.hasDocument())) {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: ['USER_MEDIA'],
        justification: '錄製分頁畫面',
      });
    }
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
    const res = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'start', streamId, rect });
    if (!res?.ok) throw new Error(res?.error || '無法開始錄影');
    await chrome.storage.session.set({ recording: { tabId } });
    await badge('REC', '錄影中，點一下停止');
  } catch (e) {
    clearOutline(tabId);
    await badge('✕', `錄影失敗：${e.message}（重新整理頁面後再點一次圖示）`);
  }
}

const clearOutline = (tabId) => chrome.tabs.sendMessage(tabId, { type: 'clear' }).catch(() => {});

async function stop() {
  await chrome.runtime.sendMessage({ target: 'offscreen', type: 'stop' }).catch(() => {});
}

async function save(url) {
  const recording = await getRecording();
  if (recording) clearOutline(recording.tabId);
  await chrome.storage.session.remove('recording');
  await badge('');
  if (!url) return;
  const t = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}_${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}`;
  await chrome.downloads.download({ url: url.href, filename: `錄影_${stamp}.${url.ext}`, saveAs: false });
}

chrome.action.onClicked.addListener(onAction);

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.target !== 'background') return;
  if (msg.type === 'selected' && sender.tab) start(sender.tab.id, msg.rect);
  // 使用者按停止、或分頁被關掉，都會走到這裡
  if (msg.type === 'finished') save(msg.file);
});
