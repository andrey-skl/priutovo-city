import * as THREE from 'three';

// Approximate dimensions in metres; the front of the monument faces +Z.
export function createEntranceMonument() {
  const monument = new THREE.Group();
  monument.name = 'Priyutovo entrance monument';

  const brickCanvas = document.createElement('canvas');
  brickCanvas.width = 512;
  brickCanvas.height = 256;
  const brickContext = brickCanvas.getContext('2d');
  brickContext.fillStyle = '#532e29';
  brickContext.fillRect(0, 0, 512, 256);
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 9; col++) {
      const variation = ((row * 19 + col * 31 + 97) % 17 + 17) % 17;
      brickContext.fillStyle = `rgb(${126 + variation},${48 + variation / 2},${34 + variation / 3})`;
      brickContext.fillRect(col * 64 + (row % 2) * 32 + 2, row * 32 + 2, 60, 28);
    }
  }
  const brickTexture = new THREE.CanvasTexture(brickCanvas);
  brickTexture.colorSpace = THREE.SRGBColorSpace;
  brickTexture.wrapS = brickTexture.wrapT = THREE.RepeatWrapping;
  brickTexture.repeat.set(10, 2);

  const materials = {
    brick: new THREE.MeshStandardMaterial({ map: brickTexture, roughness: 0.95 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0xaaa9a1, roughness: 0.94 }),
    darkConcrete: new THREE.MeshStandardMaterial({ color: 0x777a76, roughness: 0.94 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x777f79, metalness: 0.48, roughness: 0.68 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x454d4a, metalness: 0.5, roughness: 0.7 }),
    green: new THREE.MeshStandardMaterial({ color: 0x357365, metalness: 0.42, roughness: 0.65 }),
    red: new THREE.MeshStandardMaterial({ color: 0x954450, metalness: 0.38, roughness: 0.7 }),
    bolt: new THREE.MeshStandardMaterial({ color: 0xc1beb1, metalness: 0.65, roughness: 0.45 }),
  };

  function box(width, height, depth, x, y, z, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    monument.add(mesh);
    return mesh;
  }

  function member(a, b, width, depth, material) {
    const start = new THREE.Vector3(...a);
    const end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start);
    const mesh = box(width, direction.length(), depth, 0, 0, 0, material);
    mesh.position.copy(start.add(end).multiplyScalar(0.5));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    return mesh;
  }

  function axle(x, y, z, radius, depth, material) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, depth, 24), material);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    monument.add(mesh);
    return mesh;
  }

  // The brick sign is raised on short, dark piers, as in the reference.
  box(26, 1.65, 0.64, 0, 1.7, 0, materials.brick);
  box(26.1, 0.08, 0.72, 0, 2.565, 0, materials.darkSteel);
  for (const x of [-11.4, -8.1, -4.8, -1.3, 2.4, 5.5, 8.8, 12]) {
    box(1.05, 0.88, 0.6, x, 0.44, 0, materials.darkConcrete);
  }

  function inscription(width, height, x, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 320;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.textBaseline = 'middle';
    context.fillStyle = '#eee9d9';
    context.shadowColor = 'rgba(24, 20, 17, 0.8)';
    context.shadowOffsetX = 5;
    context.shadowOffsetY = 7;
    context.shadowBlur = 3;
    draw(context);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    plane.position.set(x, 1.75, 0.328);
    plane.renderOrder = 1;
    monument.add(plane);
  }

  inscription(10.65, 1.28, -7.2, (ctx) => {
    ctx.font = 'bold 198px Arial, sans-serif';
    ctx.fillText('ПРИЮТ', 50, 163, 1110);
    ctx.font = 'bold 106px Arial, sans-serif';
    ctx.fillText('ҡасабаһы', 1210, 200, 795);
  });
  inscription(10.3, 1.28, 7.55, (ctx) => {
    ctx.font = 'bold 112px Arial, sans-serif';
    ctx.fillText('п.', 35, 198, 180);
    ctx.font = 'bold 197px Arial, sans-serif';
    ctx.fillText('ПРИЮТОВО', 240, 163, 1760);
  });

  // Concrete plinth projects forward from the middle of the sign.
  box(4.65, 0.68, 1.8, 0, 1.3, 0.92, materials.concrete);
  box(4.8, 0.12, 1.95, 0, 1.7, 0.92, materials.darkConcrete);
  box(0.78, 0.96, 1.25, -1.65, 0.48, 0.95, materials.concrete);
  box(0.78, 0.96, 1.25, 1.65, 0.48, 0.95, materials.concrete);
  box(1.3, 0.12, 1.65, 0, 0.06, 1.02, materials.concrete);

  // Paired A-frame legs and cross-bracing support the walking-beam pivot.
  const pivotX = -0.85;
  const pivotY = 7.33;
  for (const z of [0.48, 1.34]) {
    member([-2.15, 1.77, z], [pivotX, pivotY, z], 0.18, 0.17, materials.steel);
    member([1.62, 1.77, z], [pivotX, pivotY, z], 0.18, 0.17, materials.steel);
    member([-1.65, 3.86, z], [0.58, 3.86, z], 0.12, 0.13, materials.darkSteel);
    member([-1.48, 2.02, z], [0.65, 3.24, z], 0.1, 0.12, materials.steel);
  }
  member([-2.15, 1.8, 0.45], [-2.15, 1.8, 1.37], 0.14, 0.14, materials.darkSteel);
  member([1.62, 1.8, 0.45], [1.62, 1.8, 1.37], 0.14, 0.14, materials.darkSteel);
  box(0.63, 0.28, 1.08, pivotX, 7.12, 0.91, materials.darkSteel);
  axle(pivotX, pivotY, 1.46, 0.22, 1.18, materials.bolt);

  // The long horizontal walking beam has gray and green painted sections.
  box(2.6, 0.48, 0.55, -1.58, 7.62, 0.91, materials.steel);
  box(2.15, 0.48, 0.55, 0.795, 7.62, 0.91, materials.green);
  // Two diagonal red marks on the green/gray beam.
  for (const x of [-0.08, 0.58]) {
    member([x - 0.17, 7.39, 1.195], [x + 0.17, 7.85, 1.195], 0.22, 0.025, materials.red);
  }
  axle(1.77, 7.62, 1.21, 0.075, 0.04, materials.bolt);

  // Open red horsehead silhouette: curved outer rim, inner rim and spokes.
  const outer = [
    [-2.95, 9.18], [-3.28, 8.73], [-3.52, 8.14], [-3.62, 7.56],
    [-3.55, 6.96], [-3.36, 6.4], [-3.04, 5.94],
  ];
  for (let i = 0; i < outer.length - 1; i++) {
    member([outer[i][0], outer[i][1], 0.91], [outer[i + 1][0], outer[i + 1][1], 0.91], 0.105, 0.15, materials.red);
  }
  member([-2.95, 9.18, 0.91], [-2.5, 8.03, 0.91], 0.11, 0.15, materials.red);
  member([-2.5, 8.03, 0.91], [-2.5, 7.27, 0.91], 0.11, 0.15, materials.red);
  member([-2.5, 7.27, 0.91], [-3.04, 5.94, 0.91], 0.11, 0.15, materials.red);
  member([-3.52, 8.14, 0.91], [-2.5, 8.03, 0.91], 0.09, 0.15, materials.red);
  member([-3.62, 7.56, 0.91], [-2.5, 7.56, 0.91], 0.09, 0.15, materials.red);
  member([-3.52, 8.14, 0.91], [-2.5, 7.27, 0.91], 0.08, 0.14, materials.red);
  member([-3.04, 5.94, 0.91], [-3.04, 5.25, 0.91], 0.035, 0.035, materials.darkSteel);
  box(0.16, 0.18, 0.16, -3.04, 5.2, 0.91, materials.red);

  // Rear linkage, crank wheel, counterweight and drive housing.
  member([1.7, 7.38, 1.02], [0.63, 3.83, 1.02], 0.095, 0.1, materials.steel);
  axle(1.7, 7.34, 1.1, 0.18, 0.22, materials.darkSteel);
  box(1.6, 0.58, 1.05, 1.02, 3.03, 0.94, materials.darkSteel);
  box(1.85, 0.14, 1.16, 1.02, 3.4, 0.94, materials.steel);
  box(0.15, 1.12, 0.17, 0.32, 2.37, 1.39, materials.steel);
  box(0.15, 1.12, 0.17, 1.73, 2.37, 1.39, materials.steel);
  box(3.1, 0.52, 0.45, 0.51, 3.89, 1.1, materials.steel);
  axle(1.98, 3.89, 1.39, 0.5, 0.16, materials.red);
  axle(1.98, 3.89, 1.5, 0.14, 0.08, materials.darkSteel);
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    axle(1.98 + Math.cos(angle) * 0.34, 3.89 + Math.sin(angle) * 0.34, 1.49, 0.075, 0.055, materials.bolt);
  }
  member([0.63, 3.83, 1.38], [1.98, 3.89, 1.38], 0.13, 0.12, materials.darkSteel);
  const counterweight = new THREE.Shape();
  counterweight.moveTo(-0.65, 3.25);
  counterweight.bezierCurveTo(-1.05, 3.65, -0.95, 4.85, -0.52, 5.3);
  counterweight.lineTo(-0.42, 3.23);
  counterweight.closePath();
  const weight = new THREE.Mesh(
    new THREE.ExtrudeGeometry(counterweight, { depth: 0.22, bevelEnabled: false }),
    materials.red,
  );
  weight.position.z = 1.21;
  weight.castShadow = true;
  monument.add(weight);
  for (const x of [-0.54, 0.15, 0.9, 1.58]) axle(x, 3.9, 1.36, 0.055, 0.04, materials.bolt);

  return monument;
}
