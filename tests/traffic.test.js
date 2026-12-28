import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { buildTrafficGraph, createTraffic, prepareTrafficModel } from '../src/traffic.js';

test('traffic graph connects mapped roads and excludes private or service roads', () => {
  const graph = buildTrafficGraph([
    { type: 'road', highway: 'residential', points: [[0, 0], [100, 0], [200, 0]] },
    { type: 'road', highway: 'tertiary', points: [[100, 0], [100, 100]] },
    { type: 'road', highway: 'service', points: [[0, 0], [0, 100]] },
    { type: 'road', highway: 'residential', access: 'private', points: [[200, 0], [200, 100]] },
  ]);
  assert.equal(graph.edges.length, 3);
  assert.equal(graph.nodes.get('100,0').edges.length, 3);
});

test('traffic appears near the player, moves, and is recreated after a distant teleport', () => {
  const features = [{ type: 'road', highway: 'residential', points: [[-300, 0], [0, 0], [300, 0], [600, 0]] }];
  const traffic = createTraffic(features, [{ visual: new THREE.Group(), wheelRadii: [] }], () => true);
  const target = new THREE.Vector3(0, 0, 0);
  traffic.update(0.05, target);
  const active = traffic.cars.filter(car => car.object.visible);
  assert.ok(active.length >= 2);
  const initial = new Map(active.map(car => [car, car.object.position.clone()]));
  for (let i = 0; i < 100; i++) traffic.update(0.05, target);
  assert.ok(active.some(car => car.object.position.distanceTo(initial.get(car)) > 5));
  target.set(550, 0, 0);
  for (let i = 0; i < 60; i++) traffic.update(0.05, target);
  assert.ok(traffic.cars.some(car => car.object.visible && car.object.position.distanceTo(target) < 180));
});

test('a vehicle cautiously passes a stopped player vehicle', () => {
  const features = [{ type: 'road', highway: 'residential', points: [[0, 0], [100, 0]] }];
  const traffic = createTraffic(features, [{ visual: new THREE.Group(), wheelRadii: [] }], () => true);
  traffic.cars.splice(1);
  const car = traffic.cars[0], edge = buildTrafficGraph(features).edges[0];
  car.edge = edge;
  car.from = edge.a;
  car.progress = 40;
  car.object.position.set(40, 0, 1.25);
  const obstacle = new THREE.Vector3(46, 0, 1.25);
  let clearance = Infinity;
  for (let i = 0; i < 120; i++) {
    traffic.update(0.05, obstacle, obstacle);
    clearance = Math.min(clearance, car.object.position.distanceTo(obstacle));
  }
  assert.ok(car.object.position.x > 52);
  assert.ok(clearance > 2.3);
});

test('vehicles wait for other traffic rather than driving through it', () => {
  const features = [{ type: 'road', highway: 'residential', points: [[0, 0], [100, 0]] }];
  const traffic = createTraffic(features, [{ visual: new THREE.Group(), wheelRadii: [] }], () => true);
  traffic.cars.splice(2);
  const edge = buildTrafficGraph(features).edges[0];
  for (const [index, car] of traffic.cars.entries()) {
    car.edge = edge;
    car.from = edge.a;
    car.progress = 40 + index * 6;
    car.object.position.set(car.progress, 0, 1.25);
  }
  const obstacle = new THREE.Vector3(52, 0, 1.25);
  for (let i = 0; i < 80; i++) traffic.update(0.05, obstacle, obstacle);
  assert.equal(traffic.cars[0].progress, 40);
});

test('downloaded detailed car keeps its dimensions and separate turning wheels after batching', async () => {
  const oldSelf = globalThis.self, load = THREE.TextureLoader.prototype.load;
  globalThis.self = globalThis;
  THREE.TextureLoader.prototype.load = (_url, callback) => {
    const texture = new THREE.Texture();
    queueMicrotask(() => callback?.(texture));
    return texture;
  };
  try {
    const data = readFileSync(new URL('../public/assets/traffic/lada-2107.glb', import.meta.url));
    const model = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
    const prepared = prepareTrafficModel(model.scene, {
      length: 4.15, wheels: ['Wheel_P_P', 'Wheel_P_Z', 'Wheel_L_P', 'Wheel_L_Z'],
    });
    prepared.visual.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(prepared.visual), size = box.getSize(new THREE.Vector3());
    assert.ok(Math.abs(box.min.y) < 0.01);
    assert.ok(size.x > 1.5 && size.x < 2);
    assert.ok(size.z > 4 && size.z < 4.3);
    assert.equal(prepared.wheelRadii.length, 4);
    assert.ok(prepared.wheelRadii.every(radius => radius > 0.2 && radius < 0.5));
    assert.ok(prepared.visual.getObjectByName('traffic-wheel-0').children.length > 0);
  } finally {
    THREE.TextureLoader.prototype.load = load;
    globalThis.self = oldSelf;
  }
});
