import { Color } from 'three';
import { DxfViewer } from 'dxf-viewer';

const backgrounds = { candy: '#fae6ef', dark: '#111d2c', light: '#e5edf4', white: '#ffffff' };
const legacyEncodings = { 1252: 'windows-1252', 950: 'big5', 936: 'gbk', 932: 'shift_jis', 949: 'euc-kr' };
const font = new URL('./fonts/DejaVuSans.ttf', document.baseURI);

async function drawingBlob(file, signal) {
  if (!/\.dwg$/i.test(file.name)) return file;
  const buffer = await file.arrayBuffer();
  signal.throwIfAborted();
  const worker = new Worker(new URL('./dwg.worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    const finish = () => {
      worker.terminate();
      signal.removeEventListener('abort', abort);
    };
    const abort = () => { finish(); reject(signal.reason); };
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }) => {
      finish();
      if (data.error) reject(new Error(data.error));
      else resolve(new Blob([data.dxf]));
    };
    worker.onerror = () => { finish(); reject(new Error('DWG 解析器載入失敗。')); };
    worker.postMessage(buffer, [buffer]);
  });
}

function encoding(header) {
  const version = /\$ACADVER\s+1\s+AC(\d+)/i.exec(header);
  if (version && Number(version[1]) >= 1021) return 'utf-8';
  const code = /\$DWGCODEPAGE\s+3\s+ANSI_(\d+)/i.exec(header);
  return legacyEncodings[code?.[1]] ?? 'utf-8';
}

export async function readDrawing(file, viewport, signal) {
  const blob = await drawingBlob(file, signal);
  const header = await blob.slice(0, 65536).text();
  signal.throwIfAborted();
  if (header.startsWith('AutoCAD Binary DXF')) throw new Error('請將二進位 DXF 另存為文字版 DXF。');
  const host = document.createElement('div');
  host.className = 'drawing-canvas';
  const viewer = new DxfViewer(host, {
    canvasWidth: Math.max(1, viewport.clientWidth),
    canvasHeight: Math.max(1, viewport.clientHeight),
    clearColor: new Color(backgrounds[viewport.dataset.background]),
    canvasAlpha: true,
    clearAlpha: 0,
    colorCorrection: true,
    fileEncoding: encoding(header),
  });
  if (!viewer.HasRenderer()) throw new Error('此瀏覽器無法啟用 2D 圖面的 WebGL 檢視。');
  const url = URL.createObjectURL(blob);
  let worker;
  let observer;
  let abort;
  let rejectWorker;
  const interrupted = new Promise((_, reject) => {
    rejectWorker = reject;
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  const dispose = () => {
    observer?.disconnect();
    const renderer = viewer.GetRenderer();
    viewer.Destroy();
    renderer.forceContextLoss();
    host.remove();
  };

  try {
    const loading = viewer.Load({
      url, fonts: [font.href],
      workerFactory: () => {
        worker = new Worker(new URL('./drawing.worker.js', import.meta.url), { type: 'module' });
        worker.addEventListener('error', () => {
          rejectWorker(new Error('DXF 解析器載入失敗。'));
        }, { once: true });
        return worker;
      },
    });
    await Promise.race([loading, interrupted]);
    signal.throwIfAborted();
    if (!viewer.GetBounds()) throw new Error('沒有可顯示的 2D 圖元，請確認檔案含模型空間圖面。');
    return {
      layers: viewer.GetLayers(true),
      unit: ({ 1: 'in', 2: 'ft', 3: 'mi', 4: 'mm', 5: 'cm', 6: 'm', 7: 'km',
        8: 'µin', 9: 'mil', 10: 'yd', 13: 'µm', 14: 'dm' })[/\$INSUNITS\s+70\s+(\d+)/i.exec(header)?.[1]],
      measurePoint: (x, y) => viewer.CanvasToSceneCoord(x, y),
      projectPoint: ({ x, y }) => viewer.SceneToCanvasCoord(x, y),
      onViewChange: (callback) => viewer.Subscribe('viewChanged', callback),
      missingCharacters: viewer.hasMissingChars,
      showLayer: (name, visible) => viewer.ShowLayer(name, visible),
      background: (theme) => viewer.SetClearColor(backgrounds[theme]),
      fit() {
        const { minX, maxX, minY, maxY } = viewer.GetBounds();
        const { x, y } = viewer.GetOrigin();
        viewer.FitView(minX - x, maxX - x, minY - y, maxY - y);
        viewer.Render();
      },
      attach() {
        viewport.querySelector('#canvas').after(host);
        observer = new ResizeObserver(() => viewer.SetSize(viewport.clientWidth, viewport.clientHeight));
        observer.observe(viewport);
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}
