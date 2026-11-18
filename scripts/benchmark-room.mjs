import { writeFile } from 'node:fs/promises';
import { buildHtml } from './build.mjs';
import { startServer, launchBrowser } from '../tests/browser/helpers.mjs';
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await page.goto(server.url + '/work/test.html');
  const result = await page.evaluate(async () => {
    const { createRoomRenderer } = await import('/src/rendering/room-renderer.js'),
      { createProjectRoom, addRoomUnit, setRoomPose } = await import(
        '/src/application/room-workspace.js'
      ),
      { createTemplateDesign } = await import('/src/domain/template-design.js'),
      { initialCatalog } = await import('/src/domain/material-catalog.js'),
      { defaultBindCabinet } = await import('/src/engine/material-binding.js');
    const data = defaultBindCabinet(createTemplateDesign('drawer3'), initialCatalog()),
      rows = [];
    for (const { count, profile } of [
      { count: 10, profile: 'identical' },
      { count: 30, profile: 'identical' },
      { count: 60, profile: 'identical' },
      { count: 30, profile: 'mixed-widths' },
    ]) {
      let p = createProjectRoom(
        { id: 'bench', code: 'P001', name: 'Synthetic benchmark', units: [], orders: [] },
        'R',
        'Benchmark',
      );
      p.rooms[0].width = 18000;
      p.rooms[0].depth = 8000;
      for (let n = 0; n < count; n++) {
        let document = data;
        if (profile === 'mixed-widths') {
          const d = createTemplateDesign(['drawer3', 'base2', 'wall2'][n % 3]);
          d.model.W = 400 + n * 10;
          document = defaultBindCabinet(d, initialCatalog());
        }
        p = addRoomUnit(p, 'R', document, 'Cabinet ' + n, {
          unit: 'u' + n,
          instance: 'i' + n,
          date: '2026-11-18T00:00:00Z',
        });
        Object.assign(p.rooms[0].instances.at(-1), {
          x: 50 + (n % 15) * 800,
          y: 0,
          z: 200 + Math.floor(n / 15) * 850,
          rotation: 0,
        });
      }
      const c = document.createElement('canvas');
      c.style.cssText = 'width:1000px;height:700px';
      document.body.prepend(c);
      const renderer = createRoomRenderer(c),
        gl = c.getContext('webgl'),
        start = performance.now();
      renderer.setScene(p, p.rooms[0], null);
      renderer.fit();
      renderer.draw();
      gl.finish();
      const buildMs = performance.now() - start,
        samples = [];
      for (let k = 0; k < 30; k++) {
        const t = performance.now();
        renderer.orbit(1, 0);
        await new Promise(requestAnimationFrame);
        const px = new Uint8Array(4);
        gl.readPixels(500, 350, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL benchmark error');
        samples.push(performance.now() - t);
      }
      const moved = setRoomPose(p, 'R', 'i0', { x: 125.5, z: 250 }),
        moveStart = performance.now();
      renderer.setScene(moved, moved.rooms[0], null);
      renderer.draw();
      gl.finish();
      const moveMs = performance.now() - moveStart;
      samples.sort((a, b) => a - b);
      rows.push({
        count,
        profile,
        triangles: Math.round(renderer.stats().triangles),
        uniqueGeometryBuilds: renderer.stats().builds,
        sceneBuildMs: +buildMs.toFixed(2),
        moveAndDrawMs: +moveMs.toFixed(2),
        animationFrameMedianMs: +samples[15].toFixed(2),
        animationFrameP95Ms: +samples[28].toFixed(2),
      });
      renderer.dispose();
      c.remove();
    }
    return {
      environment: navigator.userAgent,
      viewport:
        '1000x700 CSS px, requestAnimationFrame intervals with pixel readback; synthetic identical 24-part cabinets and mixed-width cupboard/drawer/wall units on 800mm grid; not a guarantee for other machines',
      rows,
    };
  });
  await writeFile(
    process.env.FDS_ROOM_BENCHMARK_OUTPUT || 'docs/room-benchmark.json',
    JSON.stringify(result, null, 2) + '\n',
  );
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
  await server.close();
}
