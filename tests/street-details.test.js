import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createStreetDetails, streetStyle } from '../src/street-details.js';

test('street surfaces respect mapped gravel and distinguish residential and main streets', () => {
  assert.equal(streetStyle({ id: '1', highway: 'residential', surface: 'gravel' }).surface, 'dirt');
  assert.equal(streetStyle({ id: '2', highway: 'track' }).surface, 'dirt');
  const main = streetStyle({ id: '3', name: 'Главная', highway: 'tertiary', surface: 'asphalt' });
  const residential = streetStyle({ id: '4', name: 'Жилая', highway: 'residential', surface: 'paved' });
  assert.ok(main.surface.startsWith('asphalt'));
  assert.ok(residential.wear > main.wear);
  assert.deepEqual(streetStyle({ id: '4', name: 'Жилая', highway: 'residential', surface: 'paved' }), residential);
});

test('potholes remain on the road and vegetation stays outside the road and buildings', () => {
  const road = { type: 'road', id: 's1', name: 'Улица', highway: 'residential', points: [[0, 0], [300, 0]] };
  const buildings = [[[80, 4], [150, 4], [150, 18], [80, 18], [80, 4]]];
  const group = createStreetDetails([road], [{ a: [0, 0], b: [300, 0], width: 6 }], buildings, [], [],
    { leaves: new THREE.Texture(), leavesAlpha: new THREE.Texture(), potholeDecal: new THREE.Texture(),
      barkMaterial: new THREE.MeshStandardMaterial() });
  const holes = group.getObjectByName('street-potholes');
  assert.ok(holes.count > 0);
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3();
  for (let i = 0; i < holes.count; i++) {
    holes.getMatrixAt(i, matrix);
    position.setFromMatrixPosition(matrix);
    assert.ok(position.x >= 0 && position.x <= 300 && Math.abs(position.z) < 3);
  }
  const plants = ['street-bushes', 'street-tree-trunks'].map(name => group.getObjectByName(name)).filter(Boolean);
  assert.ok(plants.length);
  for (const mesh of plants) for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    position.setFromMatrixPosition(matrix);
    assert.ok(Math.abs(position.z) >= 3.5);
    assert.ok(!(position.x >= 80 && position.x <= 150 && position.z >= 4 && position.z <= 18));
  }
});
