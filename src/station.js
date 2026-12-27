import * as THREE from 'three';

// The railway lies on the increasing-world-x side of the station.
function footprintFrame(points) {
  const polygon = points.filter((p, i) => Array.isArray(p) && Number.isFinite(p[0]) &&
    Number.isFinite(p[1]) && (i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]))
    .map(([x, z]) => [x, z]);
  if (polygon.length > 1 && polygon[0][0] === polygon.at(-1)[0] && polygon[0][1] === polygon.at(-1)[1]) polygon.pop();
  if (polygon.length < 3) throw new Error('Station footprint needs at least three distinct points');

  // A convex hull makes the axis independent of winding, starting vertex and
  // intermediate vertices on an otherwise straight OSM edge.
  const sorted = [...polygon].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const half = (list) => {
    const result = [];
    for (const p of list) {
      while (result.length > 1 && cross(result.at(-2), result.at(-1), p) <= 0) result.pop();
      result.push(p);
    }
    return result;
  };
  const hull = [...half(sorted).slice(0, -1), ...half([...sorted].reverse()).slice(0, -1)];
  if (hull.length < 3) throw new Error('Station footprint must have nonzero area');
  let axis = null, longest = 0;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length > longest) { longest = length; axis = [dx / length, dz / length]; }
  }
  // Local +z is the platform side, regardless of polygon winding.
  if (-axis[1] < 0 || (Math.abs(axis[1]) < 1e-10 && axis[0] < 0)) axis = [-axis[0], -axis[1]];
  const normal = [-axis[1], axis[0]];
  const projected = polygon.map(([x, z]) => [x * axis[0] + z * axis[1], x * normal[0] + z * normal[1]]);
  const xs = projected.map(p => p[0]), zs = projected.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  let cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const inside = (x, z) => {
    let hit = false;
    for (let i = 0, j = projected.length - 1; i < projected.length; j = i++) {
      const a = projected[i], b = projected[j];
      if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
  };
  if (!inside(cx, cz)) {
    let found = false;
    for (let j = 1; j < 20 && !found; j++) for (let i = 1; i < 20 && !found; i++) {
      const x = minX + (maxX - minX) * i / 20, z = minZ + (maxZ - minZ) * j / 20;
      if (inside(x, z)) { cx = x; cz = z; found = true; }
    }
    if (!found) throw new Error('Station footprint is too narrow or invalid');
  }
  let width = maxX - minX, depth = maxZ - minZ;
  // Fit a rectangle to irregular outlines. The usual OSM outline is rectangular.
  for (let attempt = 0; attempt < 100; attempt++) {
    let fits = true;
    for (let i = 0; i <= 10 && fits; i++) for (let j = 0; j <= 10; j++) {
      if (!inside(cx + width * (i / 10 - 0.5), cz + depth * (j / 10 - 0.5))) { fits = false; break; }
    }
    if (fits) break;
    width *= 0.96;
    depth *= 0.96;
  }
  return {
    x: cx * axis[0] + cz * normal[0],
    z: cx * axis[1] + cz * normal[1],
    rotation: Math.atan2(-axis[1], axis[0]),
    width: width * 0.98,
    depth: depth * 0.98,
  };
}

function archShape(width, height) {
  const r = width / 2, spring = height - r;
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, spring);
  shape.absarc(0, spring, r, 0, Math.PI, false);
  shape.closePath();
  return shape;
}

export function createStation(points, facadeTexture, stationSignTexture, stationRoofTexture) {
  if (!Array.isArray(points)) throw new TypeError('Station footprint must be an array of [x, z] points');
  const frame = footprintFrame(points);
  const station = new THREE.Group();
  station.position.set(frame.x, 0, frame.z);
  station.rotation.y = frame.rotation;
  const w = frame.width, d = frame.depth;
  const wall = new THREE.MeshStandardMaterial({ color: 0xd8d2bf, map: facadeTexture, roughness: 0.95 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xeee9da, roughness: 0.83 });
  const base = new THREE.MeshStandardMaterial({ color: 0x414442, roughness: 0.95 });
  const roof = new THREE.MeshStandardMaterial({
    color: stationRoofTexture ? 0xcc9291 : 0x712d3b, map: stationRoofTexture || null,
    roughness: 0.82, side: THREE.DoubleSide,
  });
  const roofSeam = new THREE.MeshStandardMaterial({ color: 0x54232d, roughness: 0.85 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x758a89, roughness: 0.24, metalness: 0.15 });
  const darkGlass = new THREE.MeshStandardMaterial({ color: 0x394b4b, roughness: 0.3, metalness: 0.1 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x59372c, roughness: 0.8 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x716b60, roughness: 0.7, metalness: 0.35 });

  function box(parent, width, height, depth, material, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function line(parent, a, b, thickness, material) {
    const delta = new THREE.Vector3().subVectors(b, a);
    const mesh = box(parent, thickness, delta.length(), thickness, material,
      (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    return mesh;
  }
  function polygon(parent, vertices, material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices.flat(), 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function triangle(parent, a, b, c, material) {
    return polygon(parent, [a, b, c], material);
  }
  function quad(parent, a, b, c, e, material) {
    const mesh = polygon(parent, [a, b, c, a, c, e], material);
    if (material === roof && stationRoofTexture) {
      const u = new THREE.Vector3(...a).distanceTo(new THREE.Vector3(...b)) / 4;
      const v = new THREE.Vector3(...b).distanceTo(new THREE.Vector3(...c)) / 4;
      mesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([
        0, 0, u, 0, u, v, 0, 0, u, v, 0, v,
      ], 2));
    }
    return mesh;
  }

  // All wall and roof projections are inset; decorative relief stays close to the mapped outline.
  const bw = Math.max(0.1, w - 0.22), bd = Math.max(0.1, d - 0.22);
  const halfW = bw / 2, halfD = bd / 2;
  const wingTop = 5.0, hallTop = 6.15, ridge = 8.25;
  const hallW = bw * 0.40, hallHalf = hallW / 2;
  box(station, bw, 0.65, bd, base, 0, 0.325, 0);
  box(station, bw, wingTop - 0.65, bd, wall, 0, (wingTop + 0.65) / 2, 0);
  box(station, hallW, hallTop - wingTop, bd, wall, 0, (hallTop + wingTop) / 2, 0);
  box(station, bw, 0.14, bd, trim, 0, 0.72, 0);
  box(station, bw, 0.18, bd, trim, 0, wingTop - 0.08, 0);

  // The wings have a low longitudinal roof. A taller transverse hall roof
  // and a short longitudinal ridge produce the characteristic cross-gables.
  const wingRidge = 6.8;
  for (const [left, right] of [[-halfW, -hallHalf], [hallHalf, halfW]]) {
    for (const s of [-1, 1]) {
      quad(station, [left, wingTop, s * halfD], [right, wingTop, s * halfD],
        [right, wingRidge, 0], [left, wingRidge, 0], roof);
      for (let x = left + 1; x < right; x += 1.25) {
        line(station, new THREE.Vector3(x, wingTop + 0.025, s * halfD),
          new THREE.Vector3(x, wingRidge + 0.025, 0), 0.025, roofSeam);
      }
    }
  }
  for (const x of [-halfW, halfW]) triangle(station,
    [x, wingTop, -halfD], [x, wingTop, halfD], [x, wingRidge, 0], trim);

  for (const s of [-1, 1]) {
    quad(station, [s * hallHalf, hallTop, -halfD], [s * hallHalf, hallTop, halfD],
      [0, ridge, halfD], [0, ridge, -halfD], roof);
    for (let z = -halfD + 0.8; z < halfD; z += 1.15) {
      line(station, new THREE.Vector3(s * hallHalf, hallTop + 0.025, z),
        new THREE.Vector3(0, ridge + 0.025, z), 0.025, roofSeam);
    }
  }
  for (const z of [-halfD, halfD]) {
    triangle(station, [-hallHalf, hallTop, z], [hallHalf, hallTop, z], [0, ridge, z], wall);
    line(station, new THREE.Vector3(-hallHalf, hallTop, z), new THREE.Vector3(0, ridge, z), 0.18, trim);
    line(station, new THREE.Vector3(0, ridge, z), new THREE.Vector3(hallHalf, hallTop, z), 0.18, trim);
    box(station, hallW, 0.15, 0.13, trim, 0, hallTop, z);
  }
  // A central longitudinal roof rises behind the cross-gable.
  const innerW = hallW * 0.64, innerD = bd * 0.58, high = 8.65;
  for (const s of [-1, 1]) {
    quad(station, [-innerW / 2, hallTop, s * innerD / 2], [innerW / 2, hallTop, s * innerD / 2],
      [innerW / 2, high, 0], [-innerW / 2, high, 0], roof);
  }
  for (const x of [-innerW / 2, innerW / 2]) triangle(station,
    [x, hallTop, -innerD / 2], [x, hallTop, innerD / 2], [x, high, 0], trim);

  function facade(side) {
    const g = new THREE.Group();
    g.position.z = side * (halfD + 0.012);
    if (side < 0) g.rotation.y = Math.PI;
    station.add(g);
    return g;
  }
  function window(parent, x, bottom, width, height, arched = false) {
    const g = new THREE.Group();
    g.position.set(x, bottom, 0);
    parent.add(g);
    if (arched) {
      const backing = new THREE.Mesh(new THREE.ShapeGeometry(archShape(width + 0.20, height + 0.10), 24), trim);
      g.add(backing);
      const pane = new THREE.Mesh(new THREE.ShapeGeometry(archShape(width, height), 24), glass);
      pane.position.set(0, 0.05, 0.012);
      g.add(pane);
      box(g, 0.075, height - 0.1, 0.05, trim, 0, height / 2, 0.035);
      box(g, width, 0.07, 0.05, trim, 0, height - width / 2, 0.035);
      box(g, width, 0.07, 0.05, trim, 0, height * 0.43, 0.035);
    } else {
      box(g, width + 0.18, height + 0.18, 0.05, trim, 0, height / 2, 0.01);
      box(g, width, height, 0.06, glass, 0, height / 2, 0.045);
      box(g, 0.06, height, 0.07, trim, 0, height / 2, 0.08);
      box(g, width, 0.06, 0.07, trim, 0, height * 0.68, 0.08);
    }
    box(g, width + 0.3, 0.10, 0.15, trim, 0, 0, 0.02);
  }
  function door(parent, x, bottom, width, height) {
    box(parent, width + 0.18, height + 0.12, 0.05, trim, x, bottom + height / 2, 0.01);
    box(parent, width, height, 0.07, wood, x, bottom + height / 2, 0.05);
    box(parent, width * 0.76, height * 0.43, 0.02, darkGlass, x, bottom + height * 0.67, 0.10);
    box(parent, 0.05, height, 0.03, trim, x, bottom + height / 2, 0.11);
    box(parent, 0.08, 0.16, 0.03, metal, x + width * 0.32, bottom + height * 0.42, 0.12);
  }
  function sign(parent, x, y, width, text) {
    if (text === 'ВОКЗАЛ' && stationSignTexture) {
      const height = width * 40 / 130;
      box(parent, width, height, 0.08, trim, x, y, 0.04);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map: stationSignTexture }));
      panel.position.set(x, y, 0.085);
      parent.add(panel);
      return;
    }
    box(parent, width, 0.42, 0.08, trim, x, y, 0.04);
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 96;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.fillStyle = '#f1eee3'; context.fillRect(0, 0, 512, 96);
    context.strokeStyle = '#455467'; context.lineWidth = 4; context.strokeRect(4, 4, 504, 88);
    context.fillStyle = '#253b50'; context.font = 'bold 53px sans-serif';
    context.textAlign = 'center'; context.textBaseline = 'middle';
    context.fillText(text, 256, 50, 480);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.04, 0.38),
      new THREE.MeshBasicMaterial({ map: texture }));
    panel.position.set(x, y, 0.085);
    parent.add(panel);
  }

  for (const side of [1, -1]) {
    const face = facade(side);
    const n = Math.max(1, Math.floor((halfW - hallHalf) / 3.2));
    for (const direction of [-1, 1]) for (let i = 0; i < n; i++) {
      const x = direction * (hallHalf + (halfW - hallHalf) * (i + 0.5) / n);
      window(face, x, 1.05, Math.min(1.05, (halfW - hallHalf) / n * 0.55), 2.45);
    }
    const x = hallW * 0.29;
    window(face, -x, 0.95, Math.min(1.45, hallW * 0.2), 3.8, true);
    window(face, x, 0.95, Math.min(1.45, hallW * 0.2), 3.8, true);
    window(face, 0, 0.95, Math.min(1.8, hallW * 0.23), 4.15, true);
    door(face, 0, 0.76, Math.min(1.3, hallW * 0.18), 2.25);
    sign(face, 0, 5.65, Math.min(3.9, hallW * 0.65), side < 0 && stationSignTexture ? 'ВОКЗАЛ' : 'ПРИЮТОВО');
    for (const x of [-halfW + 0.13, -hallHalf + 0.1, hallHalf - 0.1, halfW - 0.13]) {
      box(face, 0.16, wingTop - 0.8, 0.09, trim, x, (wingTop + 0.8) / 2, 0.02);
    }
  }

  // Short-end elevations have their own windows, entrance and station name.
  for (const side of [-1, 1]) {
    const end = new THREE.Group();
    end.position.x = side * (halfW + 0.012);
    end.rotation.y = side * Math.PI / 2;
    station.add(end);
    window(end, -bd * 0.27, 1.0, 1.0, 2.2);
    window(end, 0, 1.0, 1.0, 2.2);
    door(end, bd * 0.28, 0.76, 1.1, 2.35);
    sign(end, bd * 0.20, 4.25, Math.min(3.5, bd * 0.42), 'ПРИЮТОВО');
  }
  return station;
}
