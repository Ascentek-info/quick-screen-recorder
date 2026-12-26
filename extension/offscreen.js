// 抓整個分頁的畫面，裁出選取區域畫到 canvas，再錄下來
let session = null;
let lastUrl = null;

async function start(streamId, rect) {
  const width = Math.round(rect.vw * rect.dpr);
  const height = Math.round(rect.vh * rect.dpr);
  const source = { chromeMediaSource: 'tab', chromeMediaSourceId: streamId };
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: source },
    video: { mandatory: { ...source, minWidth: width, maxWidth: width, minHeight: height, maxHeight: height, maxFrameRate: 30 } },
  });

  // 擷取分頁時原本的聲音會被攔走，接回喇叭才聽得到
  const audio = new AudioContext();
  audio.createMediaStreamSource(stream).connect(audio.destination);

  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = stream;
  await video.play();

  const sx = video.videoWidth / rect.vw;
  const sy = video.videoHeight / rect.vh;
  const crop = { x: rect.x * sx, y: rect.y * sy, w: rect.w * sx, h: rect.h * sy };
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(crop.w / 2) * 2; // MP4 要偶數
  canvas.height = Math.floor(crop.h / 2) * 2;
  const context = canvas.getContext('2d');
  const draw = () => context.drawImage(video, crop.x, crop.y, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  draw();
  const timer = setInterval(draw, 1000 / 30);

  const output = canvas.captureStream(30);
  stream.getAudioTracks().forEach((t) => output.addTrack(t));

  const mimeType = ['video/mp4;codecs=avc1.640034,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm']
    .find((t) => MediaRecorder.isTypeSupported(t));
  const ext = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
  const recorder = new MediaRecorder(output, { mimeType, videoBitsPerSecond: 8_000_000 });
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    audio.close();
    session = null;
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = chunks.length ? URL.createObjectURL(new Blob(chunks, { type: mimeType })) : null;
    chrome.runtime.sendMessage({ target: 'background', type: 'finished', file: lastUrl && { href: lastUrl, ext } });
  };
  // 分頁關閉時自動停止並存檔
  stream.getVideoTracks()[0].onended = () => recorder.state !== 'inactive' && recorder.stop();
  recorder.start(1000);
  session = recorder;
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.target !== 'offscreen') return false;
  if (msg.type === 'start') {
    start(msg.streamId, msg.rect).then(
      () => reply({ ok: true }),
      (e) => reply({ ok: false, error: e.message }),
    );
    return true;
  }
  if (session) session.stop();
  else chrome.runtime.sendMessage({ target: 'background', type: 'finished', file: null }); // 狀態不同步時復原
  return false;
});
