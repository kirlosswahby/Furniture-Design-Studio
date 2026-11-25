import { applianceGeometry } from './room-appliances.js';
import {
  roomUnitGeometry,
  roomPoint,
  roomBounds,
  wallBoxes,
  roomObstructionParts,
} from '../engine/room-geometry.js';
import { displayScene, displayPartMesh } from './free-scene.js';
import { edgeAxes } from '../engine/free-edges.js';
import { finishTexture } from './wood-texture.js';
import { finishById } from '../domain/appearance.js';
import {
  sub,
  dot,
  cross,
  norm,
  multiply,
  perspective,
  orthographic,
  lookAt,
  rayBox,
  rayTriangle,
} from './room-math.js';
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255),
  zero = { x: 0, y: 0, z: 0, rotation: 0 };
export function createRoomRenderer(canvas, options = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
  if (!gl)
    throw Error('عرض المساحة يحتاج WebGL في Chrome. فعّل تسريع الرسوم أو جرّب متصفحًا حديثًا.');
  const vs =
      'attribute vec3 aPos;attribute vec3 aNormal;attribute vec2 aUv;attribute vec3 aColor;uniform mat4 uMatrix;varying vec3 vNormal;varying vec2 vUv;varying vec3 vColor;void main(){gl_Position=uMatrix*vec4(aPos,1.0);vNormal=aNormal;vUv=aUv;vColor=aColor;}',
    fs =
      'precision mediump float;varying vec3 vNormal;varying vec2 vUv;varying vec3 vColor;uniform sampler2D uTexture;uniform float uTextured;void main(){vec3 tex=mix(vec3(1.0),texture2D(uTexture,vUv).rgb,uTextured);float light=0.60+0.32*max(0.0,dot(normalize(vNormal),normalize(vec3(-0.4,0.85,-0.55))));gl_FragColor=vec4(tex*vColor*light,1.0);}';
  const shader = (type, text) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('تعذر تجهيز عارض الغرفة.');
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  // Room front views use the furniture X-right / Z-in convention.
  gl.frontFace(gl.CW);
  const attrs = ['aPos', 'aNormal', 'aUv', 'aColor'].map((n) => gl.getAttribLocation(program, n)),
    matrix = gl.getUniformLocation(program, 'uMatrix'),
    textured = gl.getUniformLocation(program, 'uTextured');
  gl.uniform1i(gl.getUniformLocation(program, 'uTexture'), 0);
  const textures = new Map(),
    cache = new Map(),
    geometryCache = new Map();
  let groups = [],
    room = null,
    entries = [],
    selected = null,
    camera = { yaw: 0.2, pitch: 0.53, distance: 6500, mode: 'perspective' },
    eye = [0, 0, 0],
    target = [0, 0, 0],
    panOffset = [0, 0, 0],
    frame = null,
    builds = 0,
    triangles = 0;
  function texture(id) {
    if (textures.has(id)) return textures.get(id);
    const source = finishTexture(id),
      c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    c.getContext('2d').drawImage(source, 0, 0, 256, 512);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.generateMipmap(gl.TEXTURE_2D);
    textures.set(id, t);
    return t;
  }
  function unit(u) {
    const old = cache.get(u.id);
    if (old?.data === u.data) return old;
    const sig = JSON.stringify(u.data);
    if (old?.sig === sig) {
      old.data = u.data;
      return old;
    }
    let g = geometryCache.get(sig);
    if (!g) {
      const physical = roomUnitGeometry(u.data);
      g = { ...physical, visual: displayScene(physical.state, (p) => p) };
      geometryCache.set(sig, g);
      builds++;
    }
    const value = { ...g, sig, data: u.data };
    cache.set(u.id, value);
    return value;
  }
  function schedule() {
    if (frame === null)
      frame = requestAnimationFrame(() => {
        frame = null;
        draw();
      });
  }
  let sceneArgs = null,
    collisionSurfaces = [];
  function setScene(project, r, id, hidden = new Set(['south']), views = new Map()) {
    sceneArgs = [project, r, id, hidden, views];
    room = r;
    selected = id;
    const batches = new Map();
    entries = [];
    const emit = (p, pose, minY, finish, color, state = {}, view = {}) => {
      const mesh = displayPartMesh(p, state, view).mesh,
        points = mesh.points.map((q) => roomPoint(q, pose, minY)),
        axes = edgeAxes(p),
        scale = 700 * (p.grainScale ?? 1);
      const key = finish || 'plain',
        out = batches.get(key) || [];
      batches.set(key, out);
      for (const face of mesh.faces) {
        const a = points[face[0]],
          b = points[face[1]],
          c = points[face[2]],
          normal = norm(cross(sub(b, a), sub(c, a)));
        if (options.edges && p.wood) {
          const lines = batches.get('edges') || [];
          batches.set('edges', lines);
          for (let i = 0; i < face.length; i++)
            for (const at of [face[i], face[(i + 1) % face.length]])
              lines.push(
                ...points[at].map((v, k) => v + normal[k] * 0.8),
                ...normal,
                0,
                0,
                0.35,
                0.35,
                0.35,
              );
        }
        for (let i = 1; i < face.length - 1; i++)
          for (const at of [face[0], face[i], face[i + 1]]) {
            const q = points[at],
              local = mesh.localPoints[at],
              uv = axes.map(
                (axis) =>
                  (local[{ x: 0, y: 1, z: 2 }[axis]] +
                    (p.grainOffset ? -p[axis] + (p.grainOffset[axis] || 0) : 0)) /
                  scale,
              );
            if (p.grain === 'W') uv.reverse();
            const c = p.selected
              ? [
                  Math.min(1, color[0] * 1.1 + 0.09),
                  Math.min(1, color[1] * 1.05 + 0.05),
                  color[2] * 0.85,
                ]
              : color;
            out.push(...q, ...normal, uv[1], uv[0], ...c);
          }
      }
      return { points, faces: mesh.faces };
    };
    if (options.floor !== false)
      emit(
        {
          x: 0,
          y: -40,
          z: 0,
          w: r.width,
          h: 40,
          d: r.depth,
          role: 'horizontal',
          meta: { role: 'bottom' },
        },
        zero,
        0,
        r.floorFinish,
        [1, 1, 1],
      );
    for (const wall of ['north', 'south', 'west', 'east'])
      if (!hidden.has(wall))
        for (const p of wallBoxes(r, wall))
          emit({ ...p, role: 'vertical', meta: {} }, zero, 0, null, rgb(r.wallColor));
    const objects = [
      ...r.instances
        .map((pose) => {
          const u = project.units.find((u) => u.id === pose.unitId);
          return u ? { pose, g: unit(u), name: u.code + ' · ' + u.name, appliance: false } : null;
        })
        .filter(Boolean),
      ...(r.appliances || []).map((a) => ({
        pose: a,
        g: applianceGeometry(a),
        name: a.name,
        appliance: true,
      })),
    ];
    for (const { pose, g, name, appliance } of objects) {
      const view = views.get(pose.id) || {},
        pickMeshes = [],
        footprint = appliance ? g.parts : roomObstructionParts(g.visual),
        entry = {
          pose,
          name,
          appliance,
          parts: g.parts,
          minY: g.minY,
          visual: g.visual,
          footprint,
          bounds: roomBounds(footprint, pose, g.minY),
          pickMeshes,
        };
      entries.push(entry);
      for (const p of g.visual) {
        const isFace = p.layoutKind === 'face' || p.meta?.role === 'face';
        if (view.hideFaces && isFace) continue;
        const finish = p.wood ? p.woodRef?.finishId || 'solid-white' : null,
          color = finish ? [1, 1, 1] : rgb(p.color || '#8d969b');
        pickMeshes.push(
          emit(
            { ...p, selected: pose.id === id, grainScale: g.state.appearance?.grainScale ?? 1 },
            pose,
            g.minY,
            finish,
            color,
            g.state,
            view,
          ),
        );
      }
      const points = pickMeshes.flatMap((m) => m.points);
      entry.displayBounds = points.length
        ? Object.fromEntries(
            ['X', 'Y', 'Z'].flatMap((k, i) => [
              ['min' + k, Math.min(...points.map((p) => p[i]))],
              ['max' + k, Math.max(...points.map((p) => p[i]))],
            ]),
          )
        : entry.bounds;
    }
    // Warning patches are on involved physical box sides; presentation motion does not change them.
    const warning = [];
    for (const surface of collisionSurfaces) {
      if (!entries.some((e) => e.pose.id === surface.id)) continue;
      const ps = surface.points.map((p) => p.map((v, i) => v + surface.normal[i] * 0.5));
      for (const at of [0, 1, 2, 0, 2, 3])
        warning.push(...ps[at], ...surface.normal, 0, 0, 1, 0.06, 0.03);
    }
    if (warning.length) batches.set('collision', warning);
    const chosen = entries.find((e) => e.pose.id === selected);
    if (chosen) {
      const b = chosen.bounds,
        ps = [
          [b.minX, b.minY, b.minZ],
          [b.maxX, b.minY, b.minZ],
          [b.maxX, b.maxY, b.minZ],
          [b.minX, b.maxY, b.minZ],
          [b.minX, b.minY, b.maxZ],
          [b.maxX, b.minY, b.maxZ],
          [b.maxX, b.maxY, b.maxZ],
          [b.minX, b.maxY, b.maxZ],
        ],
        lines = [];
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 0],
        [4, 5],
        [5, 6],
        [6, 7],
        [7, 4],
        [0, 4],
        [1, 5],
        [2, 6],
        [3, 7],
      ])
        for (const n of [a, b]) lines.push(...ps[n], 0, 1, 0, 0, 0, 1, 0.58, 0.08);
      // Green contact guide on the room's inner wall plane; independent of wall visibility.
      for (const [distance, a, c] of [
        [r.depth - b.maxZ, [b.minX, b.minY + 20, r.depth], [b.maxX, b.minY + 20, r.depth]],
        [b.minZ, [b.minX, b.minY + 20, 0], [b.maxX, b.minY + 20, 0]],
        [b.minX, [0, b.minY + 20, b.minZ], [0, b.minY + 20, b.maxZ]],
        [r.width - b.maxX, [r.width, b.minY + 20, b.minZ], [r.width, b.minY + 20, b.maxZ]],
      ])
        if (Math.abs(distance) < 0.1)
          for (const point of [a, c]) lines.push(...point, 0, 1, 0, 0, 0, 0.05, 0.8, 0.2);
      batches.set('outline', lines);
    }
    for (const [key, v] of cache) if (!r.instances.some((i) => i.unitId === key)) cache.delete(key);
    const used = new Set([...cache.values()].map((v) => v.sig));
    for (const sig of geometryCache.keys()) if (!used.has(sig)) geometryCache.delete(sig);
    for (const g of groups) gl.deleteBuffer(g.buffer);
    groups = [];
    triangles = 0;
    for (const [key, values] of batches) {
      const data = new Float32Array(values),
        buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      groups.push({ key, buffer, count: data.length / 11 });
      triangles += data.length / 33;
    }
    schedule();
  }
  function draw() {
    if (!room) return;
    const rect = canvas.getBoundingClientRect(),
      ratio = Math.min(devicePixelRatio || 1, 1.5),
      width = Math.max(1, Math.round(rect.width * ratio)),
      height = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(...(options.background || [0.91, 0.93, 0.95]), 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    target = [
      room.width / 2 + panOffset[0],
      room.height * 0.32 + panOffset[1],
      room.depth / 2 + panOffset[2],
    ];
    const ortho = camera.mode === 'orthographic',
      half = camera.distance * Math.tan(Math.PI / 6),
      upRef = ortho ? [0, 0, 1] : [0, 1, 0];
    eye = ortho
      ? [target[0], target[1] + Math.max(room.height * 2 + 1000, camera.distance), target[2]]
      : [
          target[0] + Math.sin(camera.yaw) * Math.cos(camera.pitch) * camera.distance,
          target[1] + Math.sin(camera.pitch) * camera.distance,
          target[2] - Math.cos(camera.yaw) * Math.cos(camera.pitch) * camera.distance,
        ];
    const projection = ortho
      ? orthographic((-half * width) / height, (half * width) / height, -half, half, 10, 200000)
      : perspective(Math.PI / 3, width / height, 10, 200000);
    gl.uniformMatrix4fv(matrix, false, multiply(projection, lookAt(eye, target, upRef)));
    for (const g of groups) {
      gl.bindBuffer(gl.ARRAY_BUFFER, g.buffer);
      let offset = 0;
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(attrs[i]);
        const size = [3, 3, 2, 3][i];
        gl.vertexAttribPointer(attrs[i], size, gl.FLOAT, false, 44, offset);
        offset += size * 4;
      }
      gl.uniform1f(textured, ['plain', 'outline', 'collision', 'edges'].includes(g.key) ? 0 : 1);
      if (!['plain', 'outline', 'collision', 'edges'].includes(g.key))
        gl.bindTexture(gl.TEXTURE_2D, texture(g.key));
      if (g.key === 'outline') gl.disable(gl.DEPTH_TEST);
      if (g.key === 'collision') {
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(-2, -2);
      }
      gl.drawArrays(['outline', 'edges'].includes(g.key) ? gl.LINES : gl.TRIANGLES, 0, g.count);
      gl.enable(gl.DEPTH_TEST);
      if (g.key === 'collision') {
        gl.enable(gl.CULL_FACE);
        gl.disable(gl.POLYGON_OFFSET_FILL);
      }
    }
  }
  function basis() {
    const f = norm(sub(target, eye)),
      ref = camera.mode === 'orthographic' ? [0, 0, 1] : [0, 1, 0],
      right = norm(cross(ref, f));
    return { f, right, up: cross(f, right) };
  }
  function ray(clientX, clientY) {
    const r = canvas.getBoundingClientRect(),
      nx = ((clientX - r.left) / r.width) * 2 - 1,
      ny = 1 - ((clientY - r.top) / r.height) * 2,
      { f, right, up } = basis(),
      t = Math.tan(Math.PI / 6);
    if (camera.mode === 'orthographic')
      return {
        origin: eye.map(
          (v, i) =>
            v +
            (right[i] * nx * t * camera.distance * r.width) / r.height +
            up[i] * ny * t * camera.distance,
        ),
        dir: f,
      };
    return {
      origin: eye,
      dir: norm(f.map((v, i) => v + (right[i] * nx * t * r.width) / r.height + up[i] * ny * t)),
    };
  }
  function floorPoint(x, y, height = 0) {
    const { origin, dir } = ray(x, y);
    if (Math.abs(dir[1]) < 1e-8) return null;
    const t = (height - origin[1]) / dir[1];
    return t > 0 ? origin.map((v, i) => v + dir[i] * t) : null;
  }
  function pick(x, y) {
    const { origin, dir } = ray(x, y);
    let nearest = Infinity,
      found = null;
    for (const e of entries) {
      if (rayBox(origin, dir, e.displayBounds) === null) continue;
      for (const mesh of e.pickMeshes)
        for (const face of mesh.faces)
          for (let i = 1; i < face.length - 1; i++) {
            const hit = rayTriangle(
              origin,
              dir,
              mesh.points[face[0]],
              mesh.points[face[i]],
              mesh.points[face[i + 1]],
            );
            if (hit !== null && hit < nearest) {
              nearest = hit;
              found = e.pose.id;
            }
          }
    }
    if (found && sceneArgs) {
      for (const wall of ['north', 'south', 'west', 'east'])
        if (!sceneArgs[3].has(wall))
          for (const p of wallBoxes(room, wall)) {
            const hit = rayBox(origin, dir, {
              minX: p.x,
              maxX: p.x + p.w,
              minY: p.y,
              maxY: p.y + p.h,
              minZ: p.z,
              maxZ: p.z + p.d,
            });
            if (hit !== null && hit < nearest - 0.1) return null;
          }
    }
    return found;
  }
  function fit() {
    panOffset = [0, 0, 0];
    if (room)
      camera.distance =
        camera.mode === 'orthographic'
          ? (Math.max(
              room.depth / 2,
              room.width /
                (2 * Math.max(0.1, canvas.clientWidth / Math.max(1, canvas.clientHeight))),
            ) *
              1.15) /
            Math.tan(Math.PI / 6)
          : Math.max(room.width, room.depth, room.height) * 1.8;
    schedule();
  }
  return {
    setScene,
    highlight: (issues) => {
      const next = issues.flatMap((i) => i.surfaces || []);
      if (JSON.stringify(next) !== JSON.stringify(collisionSurfaces)) {
        collisionSurfaces = next;
        if (sceneArgs) setScene(...sceneArgs);
      }
    },
    draw,
    schedule,
    pick,
    floorPoint,
    entries: () => entries,
    orbit: (dx, dy) => {
      camera.mode = 'perspective';
      camera.yaw += dx * 0.008;
      camera.pitch = Math.max(0.08, Math.min(1.55, camera.pitch + dy * 0.006));
      schedule();
    },
    pan: (dx, dy) => {
      const { right, up } = basis(),
        scale = (camera.distance * Math.tan(Math.PI / 6) * 2) / Math.max(1, canvas.clientHeight);
      panOffset = panOffset.map((v, i) => v - right[i] * dx * scale + up[i] * dy * scale);
      schedule();
    },
    zoom: (delta) => {
      camera.distance = Math.max(500, Math.min(80000, camera.distance * Math.exp(delta * 0.001)));
      schedule();
    },
    fit,
    top: () => {
      camera.mode = 'orthographic';
      camera.pitch = 1.54;
      camera.yaw = 0;
      fit();
    },
    perspective: () => {
      camera.mode = 'perspective';
      camera.pitch = 0.53;
      camera.yaw = 0.2;
      schedule();
    },
    stats: () => ({
      builds,
      triangles,
      units: entries.length,
      collisionSurfaces: collisionSurfaces.length,
      fixtures: entries.reduce((n, e) => n + e.visual.filter((p) => p.fixture).length, 0),
    }),
    dispose: () => {
      if (frame !== null) cancelAnimationFrame(frame);
      for (const g of groups) gl.deleteBuffer(g.buffer);
      for (const t of textures.values()) gl.deleteTexture(t);
      gl.deleteProgram(program);
    },
  };
}
