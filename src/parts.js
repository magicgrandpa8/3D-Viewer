import { Box3, Box3Helper, Matrix3, Plane, Raycaster, Vector2, Vector3 } from 'three';

export function setupParts({ scene, camera, model, canvas, controls, render, announce, fit, isMeasuring }) {
  const id = (name) => document.getElementById(name);
  const toolbar = id('part-tools');
  const grab = id('grab');
  const xray = id('xray');
  const explode = id('explode');
  const panel = id('explode-controls');
  const direction = id('explode-direction');
  const levels = id('explode-levels');
  const buttons = [...levels.querySelectorAll('button')];
  const outline = new Box3Helper(new Box3(), 0x079ebc);
  outline.visible = false;
  scene.add(outline);

  const ray = new Raycaster();
  const pointer = new Vector2();
  let entries = new Map();
  let selected;
  let down;
  let lastTap;
  let drag;
  let percent = 0;
  let axis;
  let spread = 0;

  function refresh() {
    outline.visible = Boolean(selected);
    if (selected) outline.box.setFromObject(selected);
    render();
  }

  function stopDrag() {
    if (!drag) return;
    const { pointerId } = drag;
    drag = undefined;
    controls.enabled = true;
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  }

  function select(part) {
    stopDrag();
    selected = part;
    grab.setAttribute('aria-pressed', 'false');
    canvas.classList.remove('grab-part');
    toolbar.hidden = !part;
    if (part) {
      id('selected-name').textContent = part.name || '零件 ' + entries.get(part).number;
      xray.setAttribute('aria-pressed', String(Boolean(entries.get(part).original)));
    }
    refresh();
  }

  function isVisible(part) {
    for (let object = part; object; object = object.parent) {
      if (!object.visible) return false;
    }
    return true;
  }

  function visibility(part, visible) {
    part.visible = visible;
    for (const checkbox of entries.get(part).checkboxes) checkbox.checked = visible;
    if (selected && !isVisible(selected)) select(undefined);
    else render();
  }

  function setExplosion(value) {
    percent = value;
    const worldOffsets = new Map();
    if (axis && percent && entries.size > 1) {
      const ordered = [...entries].sort(([, a], [, b]) => a.center.dot(axis) - b.center.dot(axis));
      ordered.forEach(([part], index) => {
        worldOffsets.set(part, axis.clone().multiplyScalar(spread * 1.4 * (index / (ordered.length - 1) - .5)));
      });
    }
    const zero = new Vector3();
    for (const [part, entry] of entries) {
      const world = axis ? worldOffsets.get(part) ?? zero : entry.radial;
      const parent = axis ? worldOffsets.get(entry.ancestor) ?? zero : entries.get(entry.ancestor)?.radial ?? zero;
      const local = world.clone().sub(parent).applyMatrix3(entry.worldToParent);
      part.position.copy(entry.origin).add(entry.moved).addScaledVector(local, percent / 100);
      part.updateMatrix();
    }
    model.updateMatrixWorld(true);
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.level) === percent));
    }
    explode.textContent = percent ? '爆炸圖 ' + percent + '%' : '爆炸圖';
    refresh();
  }

  function reset() {
    select(undefined);
    lastTap = down = undefined;
    for (const [part, entry] of entries) {
      if (entry.original) restoreMaterial(part, entry);
      part.visible = entry.initiallyVisible;
      for (const checkbox of entry.checkboxes) checkbox.checked = part.visible;
      entry.moved.set(0, 0, 0);
    }
    axis = undefined;
    direction.value = 'radial';
    setExplosion(0);
  }

  function setModel(parts) {
    entries = new Map();
    model.updateWorldMatrix(true, true);
    const bounds = new Box3().setFromObject(model);
    const center = bounds.getCenter(new Vector3());
    spread = bounds.getSize(new Vector3()).length();
    parts.forEach((part, index) => {
      const partCenter = new Box3().setFromObject(part).getCenter(new Vector3());
      const radial = partCenter.clone().sub(center);
      if (parts.length > 1 && radial.length() <= spread * 1e-6 && index > 0) {
        const angle = index * 2.399963;
        radial.set(Math.cos(angle), .35, Math.sin(angle)).normalize().multiplyScalar(spread * .3);
      } else {
        radial.multiplyScalar(parts.length > 1 ? 1.4 : 0);
      }
      let ancestor = part.parent;
      while (ancestor && !entries.has(ancestor)) ancestor = ancestor.parent;
      entries.set(part, {
        number: index + 1, origin: part.position.clone(), moved: new Vector3(),
        initiallyVisible: part.visible, center: partCenter, radial, ancestor,
        worldToParent: new Matrix3().setFromMatrix4(part.parent.matrixWorld.clone().invert()),
        checkboxes: [],
      });
    });
    explode.disabled = parts.length < 2;
    panel.hidden = true;
    explode.setAttribute('aria-expanded', 'false');
    reset();
  }

  function aim(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    camera.updateMatrixWorld();
    ray.setFromCamera(pointer, camera);
    ray.params.Points.threshold = ray.params.Line.threshold = camera.position.distanceTo(controls.target) * .008;
  }

  function hit(event) {
    aim(event);
    return ray.intersectObjects([...entries.keys()].filter(isVisible), false)[0];
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (isMeasuring?.() || !event.isPrimary || event.button !== 0) {
      down = lastTap = undefined;
      return;
    }
    down = event;
    if (!selected || grab.getAttribute('aria-pressed') !== 'true') return;
    const intersection = hit(event);
    if (intersection?.object !== selected) return;
    const parent = selected.parent;
    const plane = new Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new Vector3()), intersection.point);
    drag = {
      pointerId: event.pointerId, plane, parent,
      start: parent.worldToLocal(intersection.point.clone()), position: selected.position.clone(),
      moved: entries.get(selected).moved.clone(),
    };
    controls.enabled = false;
    canvas.setPointerCapture(event.pointerId);
  }, true);

  canvas.addEventListener('pointermove', (event) => {
    if (down?.pointerId === event.pointerId && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > 12) {
      down = lastTap = undefined;
    }
    if (drag?.pointerId !== event.pointerId) return;
    aim(event);
    const point = ray.ray.intersectPlane(drag.plane, new Vector3());
    if (!point) return;
    const delta = drag.parent.worldToLocal(point).sub(drag.start);
    selected.position.copy(drag.position).add(delta);
    selected.updateMatrix();
    entries.get(selected).moved.copy(drag.moved).add(delta);
    refresh();
  });

  canvas.addEventListener('pointerup', (event) => {
    if (drag?.pointerId === event.pointerId) {
      stopDrag();
      down = lastTap = undefined;
      return;
    }
    if (down?.pointerId !== event.pointerId) return;
    const isTap = event.timeStamp - down.timeStamp < 400;
    down = undefined;
    if (!isTap) { lastTap = undefined; return; }
    if (lastTap?.pointerType === event.pointerType && event.timeStamp - lastTap.timeStamp < 375 &&
        Math.hypot(event.clientX - lastTap.clientX, event.clientY - lastTap.clientY) < 25) {
      lastTap = undefined;
      select(hit(event)?.object);
    } else {
      lastTap = event;
    }
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (event) => {
      if (drag?.pointerId === event.pointerId) stopDrag();
      if (type === 'pointercancel') down = lastTap = undefined;
    });
  }

  function restoreMaterial(part, entry) {
    for (const material of [part.material].flat()) material.dispose();
    part.material = entry.original;
    entry.original = undefined;
  }

  xray.onclick = () => {
    const entry = entries.get(selected);
    if (entry.original) {
      restoreMaterial(selected, entry);
    } else {
      entry.original = selected.material;
      const ghost = (material) => {
        const copy = material.clone();
        copy.transparent = true;
        copy.opacity = Math.min(material.opacity, .26);
        copy.depthWrite = false;
        return copy;
      };
      selected.material = Array.isArray(entry.original) ? entry.original.map(ghost) : ghost(entry.original);
    }
    xray.setAttribute('aria-pressed', String(Boolean(entry.original)));
    render();
  };
  id('hide-part').onclick = () => {
    const name = id('selected-name').textContent;
    visibility(selected, false);
    announce('已隱藏 ' + name + '，可在模型結構重新顯示。');
  };
  grab.onclick = () => {
    const enabled = grab.getAttribute('aria-pressed') !== 'true';
    grab.setAttribute('aria-pressed', String(enabled));
    canvas.classList.toggle('grab-part', enabled);
    if (enabled) announce('拖曳所選物件即可移動。');
  };
  id('clear-part').onclick = () => select(undefined);
  function chooseAxis() {
    if (direction.value === 'radial') {
      axis = undefined;
    } else {
      camera.updateMatrixWorld();
      axis = new Vector3().setFromMatrixColumn(camera.matrixWorld, direction.value === 'vertical' ? 1 : 0).normalize();
    }
  }
  direction.onchange = () => {
    stopDrag();
    chooseAxis();
    setExplosion(percent);
    if (percent) fit();
  };
  for (const button of buttons) button.onclick = () => {
    stopDrag();
    if (percent === 0) chooseAxis();
    setExplosion(Number(button.dataset.level));
    fit();
  };

  return {
    setModel,
    reset,
    bindVisibility(part, checkbox) {
      entries.get(part).checkboxes.push(checkbox);
      checkbox.checked = part.visible;
      checkbox.onchange = () => visibility(part, checkbox.checked);
    },
    restoreMaterials() {
      for (const [part, entry] of entries) if (entry.original) restoreMaterial(part, entry);
    },
  };
}
