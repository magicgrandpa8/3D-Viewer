import { Raycaster, Vector2, Vector3 } from 'three';

export function setupMeasurement(viewport, camera, model, getDrawing, getUnit, getScale) {
  const id = (name) => document.getElementById(name);
  const button = id('measure');
  const panel = id('measure-tools');
  const output = id('measure-value');
  const clear = id('measure-clear');
  const overlay = id('measure-overlay');
  const ctx = overlay.getContext('2d');
  const ray = new Raycaster();
  const pointers = new Set();
  const format = new Intl.NumberFormat('zh-TW', { maximumSignificantDigits: 5 });
  let active = false;
  let start;
  let points = [];

  function world({ object, local }) {
    return object.localToWorld(local.clone());
  }

  function shown({ object }) {
    while (object) {
      if (!object.visible) return false;
      object = object.parent;
    }
    return true;
  }

  function project(point, drawing, width, height) {
    if (drawing) return drawing.projectPoint(point);
    if (!shown(point)) return null;
    const ndc = world(point).project(camera);
    if (ndc.z < -1 || ndc.z > 1) return null;
    return { x: (ndc.x + 1) * width / 2, y: (1 - ndc.y) * height / 2 };
  }

  function render() {
    if (!active || !ctx) return;
    const drawing = getDrawing();
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio, 2);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (overlay.width !== pixelWidth) overlay.width = pixelWidth;
    if (overlay.height !== pixelHeight) overlay.height = pixelHeight;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    camera.updateMatrixWorld();
    const pixels = points.map((point) => project(point, drawing, width, height));
    if (pixels.length === 2 && pixels.every(Boolean)) {
      ctx.beginPath();
      ctx.moveTo(pixels[0].x, pixels[0].y);
      ctx.lineTo(pixels[1].x, pixels[1].y);
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#0066d4';
      ctx.stroke();
    }
    for (const point of pixels.filter(Boolean)) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#0066d4';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
    let message = '點選第一點';
    if (points.length === 1) message = '點選第二點';
    if (points.length === 2) {
      const length = drawing
        ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)
        : world(points[0]).distanceTo(world(points[1])) * getScale();
      message = format.format(length) + ' ' + ((drawing ? drawing.unit : getUnit()) ?? '模型單位');
    }
    if (output.textContent !== message) output.textContent = message;
    clear.disabled = points.length === 0;
  }

  function setActive(value) {
    active = value;
    start = undefined;
    pointers.clear();
    points = [];
    button.setAttribute('aria-pressed', String(value));
    panel.hidden = overlay.hidden = !value;
    viewport.classList.toggle('measuring', value);
    render();
  }

  function pointAt(x, y) {
    const drawing = getDrawing();
    if (drawing) return drawing.measurePoint(x, y);
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    camera.updateMatrixWorld();
    model.updateWorldMatrix(true, true);
    ray.setFromCamera(new Vector2(2 * x / width - 1, 1 - 2 * y / height), camera);
    const objects = [];
    model.traverseVisible((object) => {
      if (object.geometry && !object.userData.viewerEdges) objects.push(object);
    });
    const proximity = .003 * camera.position.distanceTo(model.getWorldPosition(new Vector3()));
    ray.params.Line.threshold = ray.params.Points.threshold = proximity;
    const hit = ray.intersectObjects(objects, false)[0];
    if (hit) return { object: hit.object, local: hit.object.worldToLocal(hit.point.clone()) };
  }

  viewport.addEventListener('pointerdown', (event) => {
    if (!active || event.target.tagName !== 'CANVAS' || event.button !== 0) return;
    pointers.add(event.pointerId);
    start = pointers.size === 1 ? event : undefined;
  }, true);
  viewport.addEventListener('pointermove', (event) => {
    if (start?.pointerId === event.pointerId &&
        Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 7) start = undefined;
  }, true);
  viewport.addEventListener('pointerup', (event) => {
    pointers.delete(event.pointerId);
    if (start?.pointerId !== event.pointerId) return;
    start = undefined;
    const rect = viewport.getBoundingClientRect();
    const point = pointAt(event.clientX - rect.left, event.clientY - rect.top);
    if (!point) { output.textContent = '請點選可見的模型表面'; return; }
    if (points.length === 2) points = [];
    points.push(point);
    render();
  }, true);
  for (const event of ['pointercancel', 'lostpointercapture']) viewport.addEventListener(event, (e) => {
    pointers.delete(e.pointerId);
    if (start?.pointerId === e.pointerId) start = undefined;
  }, true);
  button.onclick = () => setActive(!active);
  clear.onclick = () => { points = []; render(); };
  id('measure-close').onclick = () => setActive(false);
  return { render, reset: () => setActive(false), active: () => active };
}
