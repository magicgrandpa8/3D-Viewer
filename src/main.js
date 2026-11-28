import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cadMethod, isModel, readModel } from './formats.js';
import { setupParts } from './parts.js';
import { setupMeasurement } from './measure.js';
import { setupUpdates } from './updates.js';
import './style.css';

const byId = (id) => document.getElementById(id);
const viewport = byId('viewport');
const status = byId('status');
const input = byId('file');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 100);
const model = new THREE.Group();
const views = { iso: [1, .8, 1], front: [0, 0, 1], top: [0, 1, 0], right: [1, 0, 0] };
let direction = new THREE.Vector3(...views.iso).normalize();
let worker;
let loadId = 0;
let releaseResources;
let renderer;
let controls;
let parts;
let drawing;
let drawingRequest;
let resetLayers;
let edges = false;
let installPrompt;
let modelUnit;
let modelScale = 1;
const measure = setupMeasurement(viewport, camera, model, () => drawing, () => modelUnit, () => modelScale);
scene.add(model, new THREE.HemisphereLight(0xe2f3ff, 0x647387, 2.4));
const light = new THREE.DirectionalLight(0xffffff, 2.5);
light.position.set(3, 5, 4);
scene.add(light);

try {
  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  byId('canvas').append(renderer.domElement);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
  camera.position.copy(direction).multiplyScalar(5);
  const render = () => {
    renderer.render(scene, camera);
    measure.render();
  };
  controls.addEventListener('change', render);
  parts = setupParts({
    scene, camera, model, canvas: renderer.domElement, controls, render, fit: fitCurrentView,
    isMeasuring: measure.active,
    announce: (message) => { status.textContent = message; },
  });
  new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    render();
  }).observe(viewport);
} catch {
  status.textContent = '此瀏覽器無法啟用 WebGL 2。';
}

function fit() {
  if (drawing) { drawing.fit(); return; }
  if (!controls || !model.children.length) return;
  const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
  const radius = sphere.radius || 1;
  const vertical = THREE.MathUtils.degToRad(camera.fov / 2);
  const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
  const distance = radius / Math.sin(Math.min(vertical, horizontal)) * 1.15;
  camera.near = radius / 1000;
  camera.far = distance + radius * 100;
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(direction, distance);
  camera.updateProjectionMatrix();
  controls.update();
  renderer.render(scene, camera);
  measure.render();
}

function createMesh(data) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.attributes.position.array, 3));
  geometry.setIndex(data.index.array);
  if (data.attributes.normal) {
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.attributes.normal.array, 3));
  } else {
    geometry.computeVertexNormals();
  }
  const material = new THREE.MeshStandardMaterial({ color: 0x93c7e8, roughness: .52, side: THREE.DoubleSide });
  if (data.color) material.color.setRGB(...data.color, THREE.SRGBColorSpace);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = data.name;
  return mesh;
}

function updateEdges() {
  const meshes = [];
  model.traverse((object) => { if (object.isMesh) meshes.push(object); });
  for (const mesh of meshes) {
    const existing = mesh.children.find((child) => child.userData.viewerEdges);
    if (existing) existing.visible = edges;
    if (!existing && edges) {
      const overlay = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 25),
        new THREE.LineBasicMaterial({ color: 0x172b40, transparent: true, opacity: .75 }));
      overlay.userData.viewerEdges = true;
      mesh.add(overlay);
    }
  }
  renderer?.render(scene, camera);
}

function treeNode(node, meshes, parent) {
  for (const index of node.meshes ?? []) {
    const mesh = meshes[index];
    if (!mesh) continue;
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    parts.bindVisibility(mesh, checkbox);
    label.append(checkbox, mesh.name || `零件 ${index + 1}`);
    parent.append(label);
  }
  for (const child of node.children ?? []) {
    const group = document.createElement('details');
    group.open = true;
    const summary = document.createElement('summary');
    summary.textContent = child.name || '組件';
    group.append(summary);
    treeNode(child, meshes, group);
    parent.append(group);
  }
}

function dispose(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    for (const material of [object.material].flat()) {
      if (material) materials.add(material);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value?.isTexture) textures.add(value);
    }
    material.dispose();
  }
  const imageBitmaps = new Set();
  for (const texture of textures) {
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) {
      imageBitmaps.add(texture.image);
    }
    texture.dispose();
  }
  for (const image of imageBitmaps) image.close();
}

function display(object, file, { root, zUp = false, release, missing } = {}) {
  const meshes = [];
  object.traverse((part) => {
    if (part.geometry?.getAttribute('position')?.count) meshes.push(part);
  });
  if (!meshes.length) throw new Error('檔案沒有可顯示的幾何。');
  measure.reset();
  drawing?.dispose();
  drawing = undefined;
  modelScale = /\.(glb|gltf)$/i.test(file.name) ? 1000 : 1;
  modelUnit = /\.(step|stp|igs|iges|glb|gltf)$/i.test(file.name) ? 'mm' : undefined;
  resetLayers = undefined;
  viewport.classList.remove('is-drawing');
  byId('canvas').hidden = false;
  byId('structure-title').textContent = '圖形結構';
  setFileControls(true);
  parts.restoreMaterials();
  dispose(model);
  releaseResources?.();
  releaseResources = release;
  model.clear();
  model.rotation.x = zUp ? -Math.PI / 2 : 0;
  model.add(object);
  parts.setModel(meshes);
  const tree = byId('tree');
  tree.replaceChildren();
  treeNode(root ?? { meshes: meshes.map((_, index) => index) }, meshes, tree);
  if (!tree.children.length) treeNode({ meshes: meshes.map((_, index) => index) }, meshes, tree);
  byId('empty').hidden = true;
  byId('filename').textContent = file.name;
  status.textContent = missing?.size
    ? `已載入 · 缺少 ${[...missing].join('、')}`
    : `已載入 · ${meshes.length} 個物件`;
  updateEdges();
  fit();
}

async function load(files) {
  if (!renderer) return;
  const file = files.find((item) => isModel(item) || /\.(dxf|dwg)$/i.test(item.name));
  if (!file) {
    status.textContent = '請選擇支援的 3D 模型或 2D 圖面。';
    return;
  }
  const id = ++loadId;
  worker?.terminate();
  worker = undefined;
  drawingRequest?.abort();
  status.textContent = `正在讀取 ${file.name}…`;
  const reportError = (error) => {
    if (id === loadId) status.textContent = `開啟失敗 · ${error.message}`;
  };

  if (/\.(dxf|dwg)$/i.test(file.name)) {
    const request = new AbortController();
    drawingRequest = request;
    let next;
    try {
      const { readDrawing } = await import('./drawing.js');
      next = await readDrawing(file, viewport, request.signal);
      request.signal.throwIfAborted();
      next.attach();
      next.background(viewport.dataset.background);
      measure.reset();
      drawing?.dispose();
      drawing = next;
      drawing.onViewChange(measure.render);
      parts.restoreMaterials();
      dispose(model);
      releaseResources?.();
      releaseResources = undefined;
      model.clear();
      parts.setModel([]);
      viewport.classList.add('is-drawing');
      byId('canvas').hidden = true;
      byId('empty').hidden = true;
      byId('filename').textContent = file.name;
      byId('structure-title').textContent = '圖層';
      closeToolbarPanels();
      setFileControls(true);
      const tree = byId('tree');
      tree.replaceChildren();
      const layerControls = [];
      for (const layer of drawing.layers) {
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = layer.visible;
        checkbox.onchange = () => drawing.showLayer(layer.name, checkbox.checked);
        label.append(checkbox, layer.displayName || layer.name);
        tree.append(label);
        layerControls.push({ layer, checkbox });
      }
      resetLayers = () => {
        for (const { layer, checkbox } of layerControls) {
          if (checkbox.checked === layer.visible) continue;
          checkbox.checked = layer.visible;
          drawing.showLayer(layer.name, layer.visible);
        }
      };
      status.textContent = next.missingCharacters
        ? '已載入 · 部分文字缺少可用字型'
        : `已載入 · ${drawing.layers.length} 個圖層`;
    } catch (error) {
      if (next && next !== drawing) next.dispose();
      reportError(error);
    } finally {
      if (drawingRequest === request) drawingRequest = undefined;
    }
    return;
  }

  const method = cadMethod(file);
  if (!method) {
    let imported;
    try {
      imported = await readModel(file, files.filter((item) => item !== file), () => {
        if (id === loadId) renderer.render(scene, camera);
      });
      if (id === loadId) {
        display(imported.object, file, imported);
        return;
      }
    } catch (error) {
      reportError(error);
    }
    if (imported) {
      dispose(imported.object);
      imported.release();
    }
    return;
  }

  let current;
  const finish = () => {
    current?.terminate();
    if (worker === current) worker = undefined;
  };
  try {
    current = new Worker(new URL('./step.worker.js', import.meta.url), { type: 'module' });
    worker = current;
    current.onmessage = ({ data }) => {
      try {
        if (id !== loadId) return;
        if (data.error) throw new Error(data.error);
        const group = new THREE.Group();
        group.add(...data.result.meshes.map(createMesh));
        display(group, file, { root: data.result.root, zUp: true });
      } catch (error) {
        reportError(error);
      } finally {
        finish();
      }
    };
    current.onerror = () => {
      reportError(new Error('CAD 解析器載入失敗。'));
      finish();
    };
    const buffer = await file.arrayBuffer();
    if (worker === current) current.postMessage({ buffer, method }, [buffer]);
  } catch (error) {
    reportError(error);
    finish();
  }
}

for (const id of ['open', 'choose']) byId(id).onclick = () => input.click();
input.onchange = () => { load(Array.from(input.files)); input.value = ''; };
window.addEventListener('dragover', (event) => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  viewport.classList.toggle('over', viewport.contains(event.target));
});
window.addEventListener('dragleave', (event) => {
  if (!viewport.contains(event.relatedTarget)) viewport.classList.remove('over');
});
window.addEventListener('drop', (event) => {
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  viewport.classList.remove('over');
  if (viewport.contains(event.target)) load(Array.from(event.dataTransfer.files));
});
const panelButtons = ['view-toggle', 'explode', 'tools-toggle'].map(byId);
function setPanel(button, expanded) {
  button.setAttribute('aria-expanded', String(expanded));
  byId(button.getAttribute('aria-controls')).hidden = !expanded;
}
function closeToolbarPanels() {
  for (const button of panelButtons) setPanel(button, false);
}
for (const button of panelButtons) button.onclick = () => {
  const open = button.getAttribute('aria-expanded') !== 'true';
  closeToolbarPanels();
  setPanel(button, open);
};
viewport.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.viewer-tools')) closeToolbarPanels();
});

for (const button of document.querySelectorAll('[data-view]')) {
  button.onclick = () => {
    direction.set(...views[button.dataset.view]).normalize();
    closeToolbarPanels();
    fit();
  };
}
function setFileControls(loaded) {
  for (const id of ['fit', 'reset', 'view-toggle', 'measure']) byId(id).disabled = !loaded;
}
function fitCurrentView() {
  if (!drawing && controls) direction.copy(camera.position).sub(controls.target).normalize();
  fit();
}
byId('fit').onclick = () => {
  closeToolbarPanels();
  fitCurrentView();
};
byId('measure').addEventListener('click', closeToolbarPanels);
byId('reset').onclick = () => {
  closeToolbarPanels();
  measure.reset();
  if (drawing) {
    resetLayers?.();
  } else {
    parts.reset();
    direction.set(...views.iso).normalize();
    edges = false;
    byId('edges').setAttribute('aria-pressed', 'false');
    updateEdges();
  }
  fit();
  status.textContent = '已恢復圖檔的初始檢視。';
};
byId('edges').onclick = (event) => {
  edges = !edges;
  event.currentTarget.setAttribute('aria-pressed', edges);
  updateEdges();
};

function preference(name, value) {
  try {
    const key = 'step-studio-' + name;
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    // Browsing settings may disable storage.
  }
}
for (const checkbox of document.querySelectorAll('[data-tool-setting]')) {
  const category = checkbox.dataset.toolSetting;
  const apply = () => viewport.classList.toggle('hide-' + category, !checkbox.checked);
  checkbox.checked = preference('show-' + category) !== 'false';
  checkbox.onchange = () => {
    apply();
    preference('show-' + category, String(checkbox.checked));
  };
  apply();
}

const structureToggle = byId('structure-toggle');
function setStructure(expanded) {
  structureToggle.setAttribute('aria-expanded', String(expanded));
  structureToggle.textContent = expanded ? '隱藏' : '展開';
  const content = byId('structure-content');
  content.hidden = !expanded;
  content.closest('main').classList.toggle('structure-collapsed', !expanded);
}
const structurePreference = preference('show-structure');
setStructure(structurePreference === null ? !matchMedia('(max-width: 680px)').matches : structurePreference !== 'false');
structureToggle.onclick = () => {
  const expanded = structureToggle.getAttribute('aria-expanded') !== 'true';
  setStructure(expanded);
  preference('show-structure', String(expanded));
};

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  byId('install').hidden = false;
});
byId('install').onclick = async () => {
  byId('install').hidden = true;
  await installPrompt?.prompt();
  installPrompt = undefined;
};
const background = byId('background');
try {
  const saved = localStorage.getItem('step-studio-background');
  if ([...background.options].some((option) => option.value === saved)) background.value = saved;
} catch {
  // Browsing settings may disable storage.
}
viewport.dataset.background = background.value;
background.onchange = () => {
  viewport.dataset.background = background.value;
  drawing?.background(background.value);
  measure.render();
  try { localStorage.setItem('step-studio-background', background.value); } catch {}
};

setupUpdates(byId('update'), (message) => { status.textContent = message; });
