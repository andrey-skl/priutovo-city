import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getMapLandmarks, footprintPoint, landmarkAtScreenPoint, landmarkBuildings } from '../src/map-landmarks.js';
import { mapPhotos, projectPhotoPoint } from '../src/map-photos.js';
import { createWorldMap } from '../src/world-map.js';

const map = JSON.parse(readFileSync(new URL('../public/map.json', import.meta.url)));

function inside([x, z], points) {
  let result = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, az] = points[i], [bx, bz] = points[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) result = !result;
  }
  return result;
}

test('all individually modeled buildings have markers inside their actual footprints', () => {
  const landmarks = getMapLandmarks(map.features, map.origin);
  assert.equal(landmarks.length, landmarkBuildings.length + 1);
  for (const [id] of landmarkBuildings) {
    const landmark = landmarks.find(item => item.id === id);
    const feature = map.features.find(item => item.type === 'building' && item.id === id);
    assert.ok(landmark && feature, id);
    assert.ok(inside(landmark.worldPoint, feature.points), id);
  }
  assert.deepEqual(landmarks.at(-1).worldPoint, projectPhotoPoint([53.900895, 53.903816], map.origin));
  assert.notDeepEqual(landmarks[0].worldPoint, projectPhotoPoint(mapPhotos[0].point, map.origin));
});

test('concave or missing footprints and overlapping markers are handled', () => {
  const concave = [[0, 0], [8, 0], [8, 2], [2, 2], [2, 8], [0, 8], [0, 0]];
  assert.ok(inside(footprintPoint(concave), concave));
  assert.equal(footprintPoint([[0, 0], [1, 0], [2, 0]]), null);
  assert.deepEqual(getMapLandmarks([], null), []);
  const landmarks = [{ worldPoint: [5, 0] }, { worldPoint: [2, 0] }];
  assert.equal(landmarkAtScreenPoint(landmarks, point => point, 0, 0), landmarks[1]);
  assert.equal(landmarkAtScreenPoint(landmarks, point => point, 30, 0), null);
});

test('map marker, list, ordinary click and photo marker retain their distinct actions', () => {
  const ids = ['world-map', 'world-map-canvas', 'world-map-message', 'world-map-photo',
    'world-map-photo-image', 'world-map-photo-title', 'world-map-photo-credit', 'world-map-photo-source',
    'world-map-photos-toggle', 'world-map-photo-select', 'world-map-photo-select-label',
    'world-map-landmark-select', 'world-map-landmark-go', 'world-map-photo-close',
    'world-map-close', 'world-map-fit', 'world-map-zoom-in', 'world-map-zoom-out'];
  const context = new Proxy({}, { get: (target, key) => target[key] ?? (() => {}) });
  const elements = Object.fromEntries(ids.map(id => [id, {
    hidden: id === 'world-map' || id === 'world-map-photo', value: '', children: [], events: {},
    addEventListener(type, handler) { this.events[type] = handler; },
    append(child) { this.children.push(child); },
    replaceChildren() { this.children = []; this.value = ''; },
    setAttribute() {}, setPointerCapture() {}, focus() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 1000, height: 1000 }; },
    getContext() { return context; },
  }]));
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = { getElementById: id => elements[id], createElement: () => ({}) };
  globalThis.window = { devicePixelRatio: 1 };
  try {
    const choices = [];
    const worldMap = createWorldMap({ onChoose: (...point) => { choices.push(point); }, onClose() {} });
    const station = map.features.find(feature => feature.id === '110178336');
    const bounds = { minX: -500, maxX: 500, minZ: -500, maxZ: 500 };
    worldMap.open([station], bounds, [0, 0], null, map.origin);
    const landmark = getMapLandmarks([station], map.origin)[0];
    const canvas = elements['world-map-canvas'];
    const click = ([x, y]) => {
      const event = { button: 0, clientX: x, clientY: y, pointerId: 1 };
      canvas.events.pointerdown(event);
      canvas.events.pointerup(event);
    };
    const screen = ([x, z]) => [500 + x * 0.92, 500 + z * 0.92];
    click(screen(landmark.worldPoint));
    assert.deepEqual(choices.pop(), landmark.worldPoint);
    elements['world-map-landmark-select'].value = landmark.id;
    elements['world-map-landmark-go'].events.click();
    assert.deepEqual(choices.pop(), landmark.worldPoint);
    let stopped = false;
    elements['world-map-landmark-go'].events.keydown({ code: 'Space', stopPropagation() { stopped = true; } });
    assert.equal(stopped, true);
    click([950, 950]);
    assert.ok(Math.abs(choices[0][0] - 450 / 0.92) < 1e-9);
    choices.length = 0;
    canvas.events.pointerdown({ button: 0, clientX: 500, clientY: 500, pointerId: 1 });
    canvas.events.pointermove({ clientX: 520, clientY: 500 });
    canvas.events.pointerup({ clientX: 520, clientY: 500 });
    assert.equal(choices.length, 0);
    elements['world-map-fit'].events.click();
    elements['world-map-photos-toggle'].events.click();
    click(screen(projectPhotoPoint(mapPhotos[0].point, map.origin)));
    assert.equal(choices.length, 0);
    assert.equal(elements['world-map-photo'].hidden, false);
    assert.equal(elements['world-map-photo-title'].textContent, mapPhotos[0].title);
    const [px, pz] = projectPhotoPoint(mapPhotos[0].point, map.origin);
    const overlapping = { ...station, points: [[px - 1, pz - 1], [px + 1, pz - 1],
      [px + 1, pz + 1], [px - 1, pz + 1], [px - 1, pz - 1]] };
    worldMap.open([overlapping], bounds, [0, 0], null, map.origin);
    click(screen([px, pz]));
    assert.equal(choices.length, 0);
    elements['world-map-landmark-select'].value = station.id;
    elements['world-map-landmark-go'].events.click();
    assert.deepEqual(choices.pop(), [px, pz]);
    worldMap.open([station], bounds, [0, 0], null, map.origin);
    assert.equal(elements['world-map-landmark-select'].children.length, 3);
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
  }
});
