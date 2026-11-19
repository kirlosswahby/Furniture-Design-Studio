import { createRoomRenderer } from './room-renderer.js';
import { roomUnitGeometry, roomBounds, roomObstructionParts } from '../engine/room-geometry.js';
import { displayScene } from './free-scene.js';
import { captureThumbnail } from './thumbnails.js';
/** One isolated GPU context per chooser; never changes a designer or room camera. */
export function createCatalogThumbnails() {
  let canvas = null,
    renderer = null,
    unavailable = false;
  return (data) => {
    try {
      if (unavailable) throw Error('GPU unavailable');
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.style.cssText =
          'position:fixed;left:-10000px;top:0;width:360px;height:300px;pointer-events:none';
        document.body.append(canvas);
        renderer = createRoomRenderer(canvas, { floor: false, edges: true, background: [1, 1, 1] });
      }
      const g = roomUnitGeometry(data),
        parts = roomObstructionParts(displayScene(g.state, (p) => p)),
        pose = { id: 'preview', unitId: 'preview', x: 0, y: 0, z: 0, rotation: 0 },
        b = roomBounds(parts, pose, g.minY);
      Object.assign(pose, { x: 25 - b.minX, y: 25 - b.minY, z: 25 - b.minZ });
      const room = {
        width: b.maxX - b.minX + 50,
        depth: b.maxZ - b.minZ + 50,
        height: b.maxY - b.minY + 50,
        wallThickness: 20,
        openings: [],
        instances: [pose],
        wallColor: '#ffffff',
        floorFinish: 'solid-white',
      };
      renderer.setScene(
        { units: [{ id: 'preview', code: '', name: '', data }] },
        room,
        null,
        new Set(['north', 'south', 'west', 'east']),
      );
      renderer.perspective();
      renderer.fit();
      renderer.draw();
      const out = document.createElement('canvas');
      out.width = 288;
      out.height = 240;
      out.getContext('2d').drawImage(canvas, 0, 0, 288, 240);
      return out.toDataURL('image/png');
    } catch (e) {
      if (!renderer) {
        unavailable = true;
        canvas?.remove();
        canvas = null;
      }
      return captureThumbnail(
        data.documentType === 'free' ? data.state : data,
        data.documentType === 'free' ? 'free' : 'cabinet',
        { yaw: -0.45, pitch: 0.25, zoom: 1 },
      );
    }
  };
}
