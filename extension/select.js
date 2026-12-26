(() => {
  if (document.getElementById('rr-overlay') || document.getElementById('rr-outline')) return;

  const make = (id, css) => {
    const el = document.createElement('div');
    el.id = id;
    el.style.cssText = `position:fixed;z-index:2147483647;box-sizing:border-box;${css}`;
    document.documentElement.append(el);
    return el;
  };

  const overlay = make('rr-overlay', 'inset:0;cursor:crosshair;background:rgba(0,0,0,.25);user-select:none;');
  const frame = make('rr-frame', 'display:none;pointer-events:none;border:2px solid #fff;background:rgba(255,255,255,.12);');
  const hint = make('rr-hint', 'top:12px;left:50%;transform:translateX(-50%);pointer-events:none;padding:8px 14px;border-radius:8px;background:#000c;color:#fff;font:14px system-ui,sans-serif;white-space:nowrap;');
  hint.textContent = '拖曳框出要錄的區域，Esc 取消';

  let from = null;
  let rect = null;

  const close = () => {
    overlay.remove();
    frame.remove();
    hint.remove();
    removeEventListener('keydown', onKey, true);
  };
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close();
  };
  addEventListener('keydown', onKey, true);

  const clamp = (v, max) => Math.min(Math.max(v, 0), max);
  overlay.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    overlay.setPointerCapture(e.pointerId);
    from = { x: e.clientX, y: e.clientY };
  });
  overlay.addEventListener('pointermove', (e) => {
    if (!from) return;
    const x = clamp(e.clientX, innerWidth);
    const y = clamp(e.clientY, innerHeight);
    rect = { x: Math.min(x, from.x), y: Math.min(y, from.y), w: Math.abs(x - from.x), h: Math.abs(y - from.y) };
    Object.assign(frame.style, { display: 'block', left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    hint.textContent = `${Math.round(rect.w)} × ${Math.round(rect.h)}，放開就開始錄`;
  });
  overlay.addEventListener('pointerup', () => {
    from = null;
    if (!rect || rect.w < 16 || rect.h < 16) return;
    close();
    // 紅色虛線畫在選取範圍「外面」，不會錄進去
    const outline = make('rr-outline', `pointer-events:none;border:2px dashed #d93025;left:${rect.x - 3}px;top:${rect.y - 3}px;width:${rect.w + 6}px;height:${rect.h + 6}px;`);
    const onMessage = (msg) => {
      if (msg.type !== 'clear') return;
      outline.remove();
      chrome.runtime.onMessage.removeListener(onMessage);
    };
    chrome.runtime.onMessage.addListener(onMessage);
    // 等遮罩從畫面上消失再開始錄
    const message = { target: 'background', type: 'selected', rect: { ...rect, vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio } };
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => chrome.runtime.sendMessage(message), 100)));
  });
})();
