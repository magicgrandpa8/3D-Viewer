import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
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
let renderer;
let controls;
let edges = false;
let installPrompt;
scene.add(model, new THREE.HemisphereLight(0xe2f3ff, 0x647387, 2.4));
const light = new THREE.DirectionalLight(0xffffff, 2.5);
light.position.set(3, 5, 4);
scene.add(light);

try {
  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  byId('canvas').append(renderer.domElement);
  controls = new OrbitControls(camera, renderer.domElement);
  camera.position.copy(direction).multiplyScalar(5);
  const render = () => renderer.render(scene, camera);
  controls.addEventListener('change', render);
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
  for (const mesh of model.children) {
    const existing = mesh.children[0];
    if (existing) existing.visible = edges;
    if (!existing && edges) {
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 25),
        new THREE.LineBasicMaterial({ color: 0x172b40, transparent: true, opacity: .75 })));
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
    checkbox.checked = true;
    checkbox.onchange = () => {
      mesh.visible = checkbox.checked;
      renderer.render(scene, camera);
    };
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

function display(result, file) {
  const meshes = result.meshes.map(createMesh);
  model.traverse((object) => {
    object.geometry?.dispose();
    object.material?.dispose();
  });
  model.clear();
  // STEP is typically Z-up. Convert to the viewer's Y-up convention.
  model.rotation.x = -Math.PI / 2;
  for (const mesh of meshes) model.add(mesh);
  const tree = byId('tree');
  tree.replaceChildren();
  treeNode(result.root ?? {}, meshes, tree);
  if (!tree.children.length) treeNode({ meshes: meshes.map((_, index) => index) }, meshes, tree);
  byId('empty').hidden = true;
  byId('filename').textContent = file.name;
  status.textContent = `已載入 · ${meshes.length} 個網格`;
  updateEdges();
  fit();
}

async function load(file) {
  if (!file || !renderer) return;
  if (!/\.(step|stp)$/i.test(file.name)) {
    status.textContent = '請選擇 .step 或 .stp 檔案。';
    return;
  }
  worker?.terminate();
  const current = new Worker(new URL('./step.worker.js', import.meta.url), { type: 'module' });
  worker = current;
  status.textContent = `正在讀取 ${file.name}…`;
  const finish = () => {
    current.terminate();
    if (worker === current) worker = undefined;
  };
  current.onmessage = ({ data }) => {
    try {
      if (data.error) throw new Error(data.error);
      display(data.result, file);
    } catch (error) {
      status.textContent = `開啟失敗 · ${error.message}`;
    } finally {
      finish();
    }
  };
  current.onerror = () => {
    status.textContent = 'STEP 解析器載入失敗。';
    finish();
  };
  try {
    const buffer = await file.arrayBuffer();
    if (worker === current) current.postMessage(buffer, [buffer]);
  } catch {
    if (worker === current) status.textContent = '無法讀取檔案。';
    finish();
  }
}

for (const id of ['open', 'choose']) byId(id).onclick = () => input.click();
input.onchange = () => { load(input.files[0]); input.value = ''; };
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
  if (viewport.contains(event.target)) load(event.dataTransfer.files[0]);
});
for (const button of document.querySelectorAll('[data-view]')) {
  button.onclick = () => { direction.set(...views[button.dataset.view]).normalize(); fit(); };
}
byId('fit').onclick = () => {
  if (controls) direction.copy(camera.position).sub(controls.target).normalize();
  fit();
};
byId('edges').onclick = (event) => {
  edges = !edges;
  event.currentTarget.setAttribute('aria-pressed', edges);
  updateEdges();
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
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(console.error);
}
