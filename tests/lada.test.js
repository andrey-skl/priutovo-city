import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { createLadaVehicle, ladaAssetURL } from '../src/lada.js';

function loadModel() {
  const load = THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load = () => new THREE.Texture();
  try {
    const data = readFileSync(new URL('../public/assets/vaz-2106.fbx', import.meta.url));
    return new FBXLoader().parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
  } finally {
    THREE.TextureLoader.prototype.load = load;
  }
}

test('supplied Lada is cleaned, grounded and has four independently animated wheels', () => {
  const vehicle = createLadaVehicle(loadModel());
  vehicle.visual.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(vehicle.visual);
  const size = bounds.getSize(new THREE.Vector3());
  assert.ok(Math.abs(bounds.min.y) < 1e-5);
  assert.ok(size.x > 1.5 && size.x < 1.8);
  assert.ok(size.y > 1.3 && size.y < 1.6);
  assert.ok(size.z > 4 && size.z < 4.3);
  assert.equal(vehicle.wheels.length, 4);
  assert.ok(vehicle.radius > 0.25 && vehicle.radius < 0.4);
  const centres = vehicle.wheels.map(wheel => wheel.getWorldPosition(new THREE.Vector3()));
  const contacts = vehicle.wheels.map(wheel => {
    const box = new THREE.Box3().setFromObject(wheel);
    const point = box.getCenter(new THREE.Vector3());
    point.y = box.min.y;
    return { before: point.clone(), local: wheel.worldToLocal(point) };
  });
  vehicle.update(0.01, 0.01, 0);
  vehicle.visual.updateMatrixWorld(true);
  for (const [index, wheel] of vehicle.wheels.entries()) {
    const travelled = wheel.localToWorld(contacts[index].local).z - contacts[index].before.z;
    assert.ok(travelled > 0.009 && travelled < 0.011);
  }
  vehicle.reset();
  vehicle.visual.updateMatrixWorld(true);
  vehicle.update(0.5, 1, 1);
  vehicle.visual.updateMatrixWorld(true);
  for (const [index, wheel] of vehicle.wheels.entries()) {
    assert.ok(wheel.rotation.x > 0);
    assert.ok(wheel.getWorldPosition(new THREE.Vector3()).distanceTo(centres[index]) < 1e-5);
    assert.equal(index < 2, wheel.rotation.z < 0);
  }
  const previous = vehicle.wheels[0].rotation.x;
  vehicle.update(0.5, 0, 0);
  assert.equal(vehicle.wheels[0].rotation.x, previous);
  assert.ok(Math.abs(vehicle.wheels[0].rotation.z) < 0.02);
  vehicle.update(0.5, -1, -1);
  assert.ok(Math.abs(vehicle.wheels[0].rotation.x) < 1e-8);
  assert.ok(vehicle.wheels[0].rotation.z > 0);
  vehicle.reset();
  assert.ok(vehicle.wheels.every(wheel => wheel.rotation.x === 0 && wheel.rotation.z === 0));
});

test('all FBX texture references resolve to included assets', () => {
  const references = [
    'ChatGPT Image 27 мая 2026 г., 21_24_29.png',
    'ChatGPT Image 27. Mai 2026, 20_54_51.png',
    'ChatGPT Image 27 мая 2026 г., 21_08_14.png',
    'povorotniki.png', 'sidelight.jpg', 'azlisplate.jpg', 'front_light_glass2.jpg',
  ];
  for (const reference of references) {
    const path = ladaAssetURL(`/game/assets/${reference}`, 'public/assets/');
    assert.ok(existsSync(path), `${reference}: ${path}`);
  }
  assert.throws(() => ladaAssetURL('/missing.png', 'public/assets/'), /Unknown Lada texture/);
});
