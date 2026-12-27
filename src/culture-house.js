import * as THREE from 'three';

// Find an inset, axis-aligned rectangle inside the footprint, in facade coordinates.
function fitFootprint(points, front) {
  if (!Array.isArray(points) || !Array.isArray(front) ||
      !Number.isFinite(front[0]) || !Number.isFinite(front[1]) ||
      Math.hypot(front[0], front[1]) < 1e-9) {
    throw new TypeError('Expected a footprint and a nonzero [x, z] front vector');
  }
  const polygon = points.map((p) => {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
      throw new TypeError('Footprint vertices must be finite [x, z] pairs');
    }
    return [p[0], p[1]];
  });
  if (polygon.length > 1 && polygon[0][0] === polygon.at(-1)[0] &&
      polygon[0][1] === polygon.at(-1)[1]) polygon.pop();
  if (polygon.length < 3) throw new Error('Footprint needs at least three vertices');

  const fLength = Math.hypot(...front.slice(0, 2));
  const f = [front[0] / fLength, front[1] / fLength];
  let axis, best = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (!length) continue;
    const score = Math.abs(-dz * f[0] + dx * f[1]);
    if (score > best) { best = score; axis = [dx / length, dz / length]; }
  }
  if (!axis || best < 1e-9) throw new Error('Footprint has no usable facade edge');
  let normal = [-axis[1], axis[0]];
  if (normal[0] * f[0] + normal[1] * f[1] < 0) {
    axis = [-axis[0], -axis[1]];
    normal = [-normal[0], -normal[1]];
  }
  const poly = polygon.map(([x, z]) => [x * axis[0] + z * axis[1], x * normal[0] + z * normal[1]]);
  const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const width = maxX - minX, depth = maxZ - minZ;
  if (width < 1e-6 || depth < 1e-6) throw new Error('Footprint must have nonzero area');

  function inside(x, z) {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > z) !== (b[1] > z) &&
          x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
  }
  function fits(cx, cz, rectWidth, rectDepth) {
    const l = cx - rectWidth / 2, r = cx + rectWidth / 2;
    const b = cz - rectDepth / 2, t = cz + rectDepth / 2;
    if (!inside(l, b) || !inside(l, t) || !inside(r, b) || !inside(r, t)) return false;
    // A concave notch can enter the rectangle even when all corners are inside.
    for (let i = 0; i < poly.length; i++) {
      const [x, z] = poly[i], [nx, nz] = poly[(i + 1) % poly.length];
      if (x > l && x < r && z > b && z < t) return false;
      for (const [px, pz, qx, qz] of [[l, b, r, b], [r, b, r, t], [r, t, l, t], [l, t, l, b]]) {
        const cross = (ax, az, bx, bz, cx, cy) => (bx - ax) * (cy - az) - (bz - az) * (cx - ax);
        if (cross(x, z, nx, nz, px, pz) * cross(x, z, nx, nz, qx, qz) < 0 &&
            cross(px, pz, qx, qz, x, z) * cross(px, pz, qx, qz, nx, nz) < 0) return false;
      }
    }
    return true;
  }
  // Preserve the frontage first, then fit depth independently from its front edge.
  // This avoids letting a rear courtyard notch shrink the entire facade.
  let result = null;
  for (let wi = 0; wi < 49 && !result; wi++) {
    const rectWidth = width * (0.98 - wi * 0.02);
    for (let zi = 0; zi <= 100 && !result; zi++) {
      const top = maxZ - depth * (0.002 + zi * 0.0099);
      let candidate = null;
      for (let xi = 0; xi <= 8; xi++) {
        const cx = minX + rectWidth / 2 + (width - rectWidth) * xi / 8;
        const minimumDepth = depth * 0.02;
        if (top - minimumDepth <= minZ ||
            !fits(cx, top - minimumDepth / 2, rectWidth, minimumDepth)) continue;
        let low = minimumDepth, high = top - minZ;
        for (let k = 0; k < 24; k++) {
          const mid = (low + high) / 2;
          if (fits(cx, top - mid / 2, rectWidth, mid)) low = mid; else high = mid;
        }
        if (!candidate || low > candidate.depth) candidate = { cx, top, width: rectWidth, depth: low };
      }
      result = candidate;
    }
  }
  if (!result) throw new Error('Footprint is degenerate or too narrow');
  const fittedDepth = result.depth * 0.98;
  const cz = result.top - fittedDepth / 2;
  return {
    x: result.cx * axis[0] + cz * normal[0],
    z: result.cx * axis[1] + cz * normal[1],
    rotation: Math.atan2(-axis[1], axis[0]),
    width: result.width,
    depth: fittedDepth,
  };
}

export function createCultureHouse(points, front, facadeTexture, photoWindow) {
  const frame = fitFootprint(points, front);
  const group = new THREE.Group();
  group.position.set(frame.x, 0, frame.z);
  group.rotation.y = frame.rotation;
  const w = frame.width, d = frame.depth;
  const h = Math.max(8, Math.min(15, w * 0.235));
  const hw = w / 2, hd = d / 2;
  const recess = d * 0.18, back = hd - recess;
  const porticoW = w * 0.54, porticoHalf = porticoW / 2;
  const wall = new THREE.MeshStandardMaterial({ color: 0xcbbd9e, map: facadeTexture, roughness: 0.95 });
  const shadowWall = new THREE.MeshStandardMaterial({ color: 0xb4a98e, map: facadeTexture, roughness: 0.95 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xe9e5d6, roughness: 0.88 });
  const plinth = new THREE.MeshStandardMaterial({ color: 0xc2bdb0, roughness: 1 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x792f3c, roughness: 0.85, side: THREE.DoubleSide });
  const glass = new THREE.MeshStandardMaterial({ color: 0x7d9a9d, roughness: 0.3, metalness: 0.08 });
  const photoGlass = photoWindow && new THREE.MeshStandardMaterial({ map: photoWindow, roughness: 0.85 });
  const door = new THREE.MeshStandardMaterial({ color: 0x643b30, roughness: 0.8 });

  function box(width, height, depth, material, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  function surface(vertices, material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices.flat(), 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  function quad(a, b, c, e, material) {
    surface([a, b, c, a, c, e], material);
  }
  // Wall volumes leave the central loggia open rather than painting on a recess.
  box(w, h, d - recess, wall, 0, h / 2, -recess / 2);
  const wingW = (w - porticoW) / 2;
  for (const s of [-1, 1]) {
    box(wingW, h, recess, wall, s * (porticoHalf + wingW / 2), h / 2, hd - recess / 2);
  }
  box(porticoW, h * 0.84, d * 0.006, shadowWall, 0, h * 0.42, back + d * 0.003);
  box(w, h * 0.035, d, plinth, 0, h * 0.0175, 0);

  const detail = Math.min(w, d) * 0.009;
  function frontWindow(x, y, z, ww, wh, isDoor = false, windowPhoto = null) {
    const frameWidth = Math.min(ww * 0.09, h * 0.035);
    box(ww, wh, detail, trim, x, y, z);
    box(ww - frameWidth * 2, wh - frameWidth * 2, detail * 0.8, windowPhoto || glass, x, y, z + detail);
    if (windowPhoto) return;
    box(frameWidth * 0.65, wh - frameWidth * 2, detail, isDoor ? door : trim, x, y, z + detail * 1.5);
    box(ww - frameWidth * 2, frameWidth * 0.55, detail, isDoor ? door : trim,
      x, y + wh * 0.18, z + detail * 1.5);
  }
  const floors = [0.19, 0.46, 0.73];
  const windowH = h * 0.16;
  const facadeZ = hd + detail;
  const innerZ = back + d * 0.006 + detail;
  for (const s of [-1, 1]) for (let column = 0; column < 2; column++) {
    const x = s * (porticoHalf + wingW * (0.32 + column * 0.36));
    for (const floor of floors) frontWindow(x, h * floor, facadeZ, wingW * 0.23, windowH, false, photoGlass);
  }
  const bay = porticoW / 5;
  for (let i = 0; i < 5; i++) for (let floor = 0; floor < 3; floor++) {
    const x = (i - 2) * bay;
    if (i === 2 && floor === 0) {
      frontWindow(x, h * 0.135, innerZ, bay * 0.42, h * 0.23, true);
      box(bay * 0.56, h * 0.025, recess * 0.3, trim, x, h * 0.27, back + recess * 0.15);
    } else {
      frontWindow(x, h * floors[floor], innerZ, bay * 0.4, windowH);
    }
  }
  // Square piers and their pale lower sections match the photograph's portico.
  const pierW = Math.min(bay * 0.16, recess * 0.6);
  for (let i = 0; i <= 5; i++) {
    const x = -porticoHalf + i * bay;
    box(pierW, h * 0.88, recess * 0.34, wall, x, h * 0.44, hd - recess * 0.22);
    box(pierW * 1.01, h * 0.32, recess * 0.35, trim, x, h * 0.16, hd - recess * 0.22);
  }
  box(w, h * 0.035, d * 0.025, trim, 0, h * 0.96, hd - d * 0.0125);
  box(porticoW, h * 0.07, recess, wall, 0, h * 0.91, hd - recess / 2);
  box(w, h * 0.012, d * 0.012, trim, 0, h * 0.405, facadeZ);

  // Low hipped red roof and the shallow triangular central pediment.
  const eave = h, ridge = h + h * 0.12, ridgeHalf = Math.max(0, hw - d * 0.28);
  quad([-hw, eave, hd], [hw, eave, hd], [ridgeHalf, ridge, 0], [-ridgeHalf, ridge, 0], roof);
  quad([hw, eave, -hd], [-hw, eave, -hd], [-ridgeHalf, ridge, 0], [ridgeHalf, ridge, 0], roof);
  surface([[-hw, eave, -hd], [-hw, eave, hd], [-ridgeHalf, ridge, 0]], roof);
  surface([[hw, eave, hd], [hw, eave, -hd], [ridgeHalf, ridge, 0]], roof);
  const pedimentY = h * 0.97, peak = h * 1.13, pedimentZ = hd - detail;
  const pedimentMaterial = new THREE.MeshStandardMaterial({ color: 0xd8ccb0, roughness: 0.95, side: THREE.DoubleSide });
  surface([[-porticoHalf, pedimentY, pedimentZ], [porticoHalf, pedimentY, pedimentZ],
    [0, peak, pedimentZ]], pedimentMaterial);
  const roofBack = Math.max(-hd, hd - d * 0.36);
  quad([-porticoHalf, pedimentY, pedimentZ], [0, peak, pedimentZ],
    [0, peak, roofBack], [-porticoHalf, pedimentY, roofBack], roof);
  quad([0, peak, pedimentZ], [porticoHalf, pedimentY, pedimentZ],
    [porticoHalf, pedimentY, roofBack], [0, peak, roofBack], roof);
  box(porticoW, h * 0.018, detail * 2, trim, 0, pedimentY, pedimentZ - detail);
  return group;
}
