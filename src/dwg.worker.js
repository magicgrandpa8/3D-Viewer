// SPDX-License-Identifier: GPL-3.0-only
import createModule from '../node_modules/@mlightcad/libredwg-web/wasm/libredwg-web.js';

const wasm = new URL('../node_modules/@mlightcad/libredwg-web/wasm/libredwg-web.wasm', import.meta.url);

self.onmessage = async ({ data }) => {
  try {
    const converter = await createModule({ locateFile: () => wasm.href });
    converter.FS.writeFile('input.dwg', new Uint8Array(data));
    const error = converter.dwg_write_dxf('input.dwg', 'output.dxf');
    if (error !== 0) throw new Error('無法轉換 DWG，請確認檔案版本，或另存為 DXF。');
    const dxf = converter.FS.readFile('output.dxf');
    self.postMessage({ dxf }, [dxf.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
