import { LoadingManager, Mesh, MeshStandardMaterial, Points, PointsMaterial } from 'three';

const cadMethods = {
  step: 'ReadStepFile', stp: 'ReadStepFile', iges: 'ReadIgesFile',
  igs: 'ReadIgesFile', brep: 'ReadBrepFile',
};
const formats = [...Object.keys(cadMethods), 'glb', 'gltf', 'obj', 'stl', 'ply', '3mf', 'fbx', 'usdz', 'dae'];
const extension = (name) => name.split('.').pop().toLowerCase();
export const isModel = (file) => formats.includes(extension(file.name));
export const cadMethod = (file) => cadMethods[extension(file.name)];

function localResources(files) {
  const manager = new LoadingManager();
  const urls = new Map();
  const missing = new Set();
  const base = 'https://model-files.invalid/';
  manager.setURLModifier((url) => {
    if (/^(blob:|data:)/i.test(url)) return url;
    let path = url;
    try {
      const resolved = new URL(url.replaceAll('\\', '/'), base);
      if (resolved.origin === new URL(base).origin) path = decodeURIComponent(resolved.pathname.slice(1));
    } catch {
      // Keep the original reference for the missing-resource message.
    }
    const name = path.split('/').pop();
    const matches = files.filter((file) => file.name === name);
    const match = files.find((file) => file.webkitRelativePath === path || file.name === path)
      ?? (matches.length === 1 ? matches[0] : undefined);
    if (!match) {
      missing.add(name || url);
      return 'data:application/octet-stream;base64,';
    }
    if (!urls.has(match)) urls.set(match, URL.createObjectURL(match));
    return urls.get(match);
  });
  return {
    manager, missing, base,
    release: () => { for (const url of urls.values()) URL.revokeObjectURL(url); },
  };
}

function surface(geometry) {
  return new Mesh(geometry, new MeshStandardMaterial({
    color: geometry.hasAttribute('color') ? 0xffffff : 0x93c7e8,
    vertexColors: geometry.hasAttribute('color'),
    roughness: .64,
  }));
}

export async function readModel(file, companions, onResourceChange) {
  const { manager, missing, release, base } = localResources(companions);
  manager.onLoad = onResourceChange;
  try {
    const object = await parse(file, companions, manager, base);
    return { object, missing, release, zUp: ['3mf', 'stl'].includes(extension(file.name)) };
  } catch (error) {
    release();
    if (missing.size) throw new Error('請一併選取相關檔案：' + [...missing].join('、'));
    throw error;
  }
}

async function parse(file, companions, manager, base) {
  switch (extension(file.name)) {
    case 'glb':
    case 'gltf': {
      const [{ GLTFLoader }, { MeshoptDecoder }, { DRACOLoader }, decoder, wrapper, wasm] = await Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('three/addons/libs/meshopt_decoder.module.js'),
        import('three/addons/loaders/DRACOLoader.js'),
        import('three/addons/libs/draco/gltf/draco_decoder.js?url'),
        import('three/addons/libs/draco/gltf/draco_wasm_wrapper.js?url'),
        import('three/addons/libs/draco/gltf/draco_decoder.wasm?url'),
      ]);
      const decoderManager = new LoadingManager();
      const decoderAssets = {
        'draco_decoder.js': decoder.default,
        'draco_wasm_wrapper.js': wrapper.default,
        'draco_decoder.wasm': wasm.default,
      };
      decoderManager.setURLModifier((url) => decoderAssets[url] ?? url);
      const draco = new DRACOLoader(decoderManager);
      draco.setWorkerLimit(2);
      try {
        const result = await new GLTFLoader(manager).setDRACOLoader(draco)
          .setMeshoptDecoder(MeshoptDecoder).parseAsync(await file.arrayBuffer(), base);
        return result.scene;
      } finally {
        draco.dispose();
      }
    }
    case 'obj': {
      const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
      const loader = new OBJLoader(manager);
      const source = await file.text();
      const materialName = /^mtllib\s+(.+)$/im.exec(source)?.[1].trim().split(/[\\/]/).pop();
      const materialFile = companions.find((item) => item.name === materialName);
      if (materialFile) {
        const { MTLLoader } = await import('three/addons/loaders/MTLLoader.js');
        loader.setMaterials(new MTLLoader(manager).parse(await materialFile.text(), base));
      } else if (materialName) {
        manager.resolveURL(materialName);
      }
      return loader.parse(source);
    }
    case 'stl': {
      const { STLLoader } = await import('three/addons/loaders/STLLoader.js');
      return surface(new STLLoader().parse(await file.arrayBuffer()));
    }
    case 'ply': {
      const { PLYLoader } = await import('three/addons/loaders/PLYLoader.js');
      const buffer = await file.arrayBuffer();
      const geometry = new PLYLoader().parse(buffer);
      const header = new TextDecoder().decode(buffer.slice(0, 65536)).split('end_header')[0];
      if (!/^element\s+face\s+[1-9]\d*/m.test(header)) {
        return new Points(geometry, new PointsMaterial({
          color: geometry.hasAttribute('color') ? 0xffffff : 0x93c7e8,
          vertexColors: geometry.hasAttribute('color'), size: 2, sizeAttenuation: false,
        }));
      }
      if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
      return surface(geometry);
    }
    case '3mf': {
      const { ThreeMFLoader } = await import('three/addons/loaders/3MFLoader.js');
      return new ThreeMFLoader(manager).parse(await file.arrayBuffer());
    }
    case 'fbx': {
      const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
      return new FBXLoader(manager).parse(await file.arrayBuffer(), base);
    }
    case 'usdz': {
      const { USDLoader } = await import('three/addons/loaders/USDLoader.js');
      return new USDLoader(manager).parse(await file.arrayBuffer());
    }
    case 'dae': {
      const { ColladaLoader } = await import('three/addons/loaders/ColladaLoader.js');
      return new ColladaLoader(manager).parse(await file.text(), base).scene;
    }
  }
}
