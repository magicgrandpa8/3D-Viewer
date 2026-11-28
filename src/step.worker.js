import init from 'occt-import-js';
import wasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url';

let importer;

self.onmessage = async ({ data }) => {
  try {
    importer ??= init({ locateFile: () => wasmUrl });
    const occt = await importer;
    const result = occt.ReadStepFile(new Uint8Array(data), null);
    if (!result.success || !result.meshes.length) {
      throw new Error('無法讀取 STEP 檔案，或檔案沒有可顯示的幾何。');
    }
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
