import * as THREE from 'three';

const textureFiles = new Map([
  ['ChatGPT Image 27 мая 2026 г., 21_24_29.png', 'lada-headlight.png'],
  ['ChatGPT Image 27. Mai 2026, 20_54_51.png', 'lada-plate.png'],
  ['ChatGPT Image 27 мая 2026 г., 21_08_14.png', 'lada-rear-lights.png'],
  ['povorotniki.png', 'lada-front-indicators.png'],
  ['sidelight.jpg', 'lada-side-indicator.jpg'],
  ['azlisplate.jpg', 'lada-plate.png'],
  ['front_light_glass2.jpg', 'lada-headlight.png'],
]);

export function ladaAssetURL(url, base) {
  const filename = decodeURIComponent(url.split('/').at(-1));
  const file = textureFiles.get(filename);
  if (file) return `${base}${file}`;
  if (/\.(png|jpe?g)$/i.test(filename)) throw new Error(`Unknown Lada texture: ${filename}`);
  return url;
}

function realisticMaterial(original) {
  const name = original.name;
  const chrome = ['Chrome', 'Chrome_2', 'Rim', 'Mirror'].includes(name);
  const paint = name === 'Car_paint_material';
  const window = name === 'window';
  const map = original.map || null;
  if (map) map.colorSpace = THREE.SRGBColorSpace;
  const color = paint ? 0xf3f2eb : window ? 0x303a40 : map ? 0xffffff :
    name === 'Material.001' ? 0x222222 : original.color;
  const material = new THREE.MeshStandardMaterial({
    name, color, map,
    metalness: chrome ? 0.88 : paint ? 0.12 : window ? 0.35 : 0,
    roughness: chrome ? 0.2 : paint ? 0.23 : window ? 0.16 : name === 'Tire_black' ? 0.9 : 0.55,
    transparent: !window && original.transparent,
    opacity: window ? 1 : original.opacity,
    side: original.side,
  });
  return material;
}

export function createLadaVehicle(scene) {
  const model = scene.getObjectByName('Full_car');
  const body = scene.getObjectByName('Car_body');
  const names = ['wheel_front_left', 'wheel_front_right', 'wheel_back_left', 'wheel_back_right'];
  const wheels = names.map(name => scene.getObjectByName(name));
  if (!model || !body || wheels.some(wheel => !wheel)) throw new Error('Lada model is missing its body or wheels');
  scene.updateMatrixWorld(true);
  const bodyBounds = new THREE.Box3().setFromObject(body);
  const bodyCentre = bodyBounds.getCenter(new THREE.Vector3()).x;
  const maxOffset = bodyBounds.getSize(new THREE.Vector3()).x / 2 + 3;
  const stray = [], materials = new Map();
  model.traverse(object => {
    if (!object.isMesh) return;
    const centre = new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
    // The supplied FBX contains displaced duplicate parts from a second export.
    if (Math.abs(centre.x - bodyCentre) > maxOffset) { stray.push(object); return; }
    const convert = original => {
      if (!materials.has(original)) materials.set(original, realisticMaterial(original));
      return materials.get(original);
    };
    object.material = Array.isArray(object.material) ? object.material.map(convert) : convert(object.material);
    object.castShadow = object.receiveShadow = true;
  });
  for (const object of stray) object.parent.remove(object);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  if (!(size.z > 0) || !(size.y > 0)) throw new Error('Lada model has invalid dimensions');
  const scale = 4.166 / size.z;
  const tyre = scene.getObjectByName('rub_tire1');
  if (!tyre) throw new Error('Lada model has no front tyre');
  const radius = new THREE.Box3().setFromObject(tyre).getSize(new THREE.Vector3()).y * scale / 2;
  if (!(radius > 0)) throw new Error('Lada model has an invalid wheel radius');
  const scaled = new THREE.Group();
  scaled.scale.setScalar(scale);
  scaled.position.set(-(bounds.min.x + bounds.max.x) * scale / 2, -bounds.min.y * scale,
    -(bounds.min.z + bounds.max.z) * scale / 2);
  scaled.add(model);
  const visual = new THREE.Group();
  visual.rotation.y = Math.PI;
  visual.add(scaled);
  for (const wheel of wheels) wheel.rotation.order = 'ZXY';
  let roll = 0, steering = 0;
  return {
    visual, wheels, radius,
    update(dt, distance, steer) {
      roll += distance / radius;
      steering = THREE.MathUtils.lerp(steering, -steer * 0.42, 1 - Math.exp(-8 * dt));
      wheels.forEach((wheel, index) => {
        wheel.rotation.x = roll;
        wheel.rotation.z = index < 2 ? steering : 0;
      });
    },
    reset() {
      roll = steering = 0;
      wheels.forEach(wheel => { wheel.rotation.x = 0; wheel.rotation.z = 0; });
    },
  };
}
