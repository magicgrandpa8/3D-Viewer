import { Box3, Box3Helper, Plane, Raycaster, Vector2, Vector3 } from 'three';

export function setupParts({ scene, camera, model, canvas, controls, render, announce, fit }) {
  const id = (name) => document.getElementById(name);
  const toolbar = id('part-tools');
  const grab = id('grab');
  const xray = id('xray');
  const explode = id('explode');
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

  function setExplosion(percent) {
    for (const [part, entry] of entries) {
      part.position.copy(entry.origin).add(entry.moved).addScaledVector(entry.offset, percent / 100);
      part.updateMatrix();
    }
    model.updateMatrixWorld(true);
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.level) === percent));
    }
    refresh();
  }

  function setModel(parts) {
    select(undefined);
    lastTap = down = undefined;
    entries = new Map();
    model.updateWorldMatrix(true, true);
    const bounds = new Box3().setFromObject(model);
    const center = bounds.getCenter(new Vector3());
    const spread = bounds.getSize(new Vector3()).length();
    const worldOffsets = new Map();
    parts.forEach((part, index) => {
      const offset = new Box3().setFromObject(part).getCenter(new Vector3()).sub(center);
      if (parts.length > 1 && offset.length() <= spread * 1e-6 && index > 0) {
        const angle = index * 2.399963;
        offset.set(Math.cos(angle), .35, Math.sin(angle)).normalize().multiplyScalar(spread * .3);
      } else {
        offset.multiplyScalar(parts.length > 1 ? 1.4 : 0);
      }
      worldOffsets.set(part, offset);
      // Account for movement already inherited from a renderable parent.
      let ancestor = part.parent;
      while (ancestor && !worldOffsets.has(ancestor)) ancestor = ancestor.parent;
      const relative = offset.clone().sub(worldOffsets.get(ancestor) ?? new Vector3());
      const parentOrigin = part.parent.getWorldPosition(new Vector3());
      entries.set(part, {
        number: index + 1, origin: part.position.clone(), moved: new Vector3(),
        offset: part.parent.worldToLocal(parentOrigin.add(relative)), checkboxes: [],
      });
    });
    explode.disabled = parts.length < 2;
    levels.hidden = true;
    explode.textContent = '爆炸圖';
    explode.setAttribute('aria-expanded', 'false');
    setExplosion(0);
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
    if (!event.isPrimary || event.button !== 0) {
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
  explode.onclick = () => {
    levels.hidden = !levels.hidden;
    explode.setAttribute('aria-expanded', String(!levels.hidden));
  };
  for (const button of buttons) button.onclick = () => {
    stopDrag();
    setExplosion(Number(button.dataset.level));
    explode.textContent = button.dataset.level === '0' ? '爆炸圖' : '爆炸圖 ' + button.textContent;
    fit();
  };

  return {
    setModel,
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
