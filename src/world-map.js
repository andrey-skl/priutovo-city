import { mapPhotos, photoAtScreenPoint, projectPhotoPoint } from './map-photos.js';
import { getMapLandmarks, landmarkAtScreenPoint } from './map-landmarks.js';

export function createWorldMap({ onChoose, onClose }) {
  const panel = document.getElementById('world-map');
  const canvas = document.getElementById('world-map-canvas');
  const context = canvas.getContext('2d');
  const message = document.getElementById('world-map-message');
  const photoPanel = document.getElementById('world-map-photo');
  const photoImage = document.getElementById('world-map-photo-image');
  const photoTitle = document.getElementById('world-map-photo-title');
  const photoCredit = document.getElementById('world-map-photo-credit');
  const photoSource = document.getElementById('world-map-photo-source');
  const photoToggle = document.getElementById('world-map-photos-toggle');
  const photoSelect = document.getElementById('world-map-photo-select');
  const photoSelectLabel = document.getElementById('world-map-photo-select-label');
  const landmarkSelect = document.getElementById('world-map-landmark-select');
  const landmarkGo = document.getElementById('world-map-landmark-go');
  const view = { x: 0, z: 0, scale: 1, fitScale: 1, width: 0, height: 0 };
  let features = [], photos = [], landmarks = [], bounds, position, parkedCar, drag = null, photosVisible = false;

  for (const photo of mapPhotos) {
    const option = document.createElement('option');
    option.value = photo.file;
    option.textContent = photo.title;
    photoSelect.append(option);
  }

  function closePhoto() {
    photoPanel.hidden = true;
    photoSelect.value = '';
  }

  function showPhoto(photo) {
    message.textContent = 'Нажмите на цветную метку, чтобы открыть фотографию.';
    photoTitle.textContent = photo.title;
    photoCredit.textContent = `Автор: ${photo.author}`;
    photoSource.href = photo.source;
    photoImage.alt = photo.title;
    photoImage.src = `${import.meta.env?.BASE_URL ?? './'}photos/${photo.file}`;
    photoSelect.value = photo.file;
    photoPanel.hidden = false;
  }

  photoImage.addEventListener('error', () => {
    message.textContent = 'Не удалось загрузить фотографию.';
  });
  document.getElementById('world-map-photo-close').addEventListener('click', closePhoto);
  photoToggle.addEventListener('click', () => {
    photosVisible = !photosVisible;
    photoToggle.setAttribute('aria-pressed', String(photosVisible));
    photoSelectLabel.hidden = !photosVisible;
    if (!photosVisible) closePhoto();
    message.textContent = photosVisible ? 'Нажмите на цветную метку, чтобы открыть фотографию.' : '';
    draw();
  });
  photoSelect.addEventListener('change', () => {
    const photo = photos.find(item => item.file === photoSelect.value);
    if (photo) showPhoto(photo); else closePhoto();
  });
  function chooseLandmark(landmark) {
    if (!landmark) return;
    const error = onChoose(...landmark.worldPoint);
    if (error) message.textContent = error;
  }
  landmarkGo.addEventListener('click', () => {
    chooseLandmark(landmarks.find(item => item.id === landmarkSelect.value));
  });
  landmarkGo.addEventListener('keydown', event => {
    if (event.code === 'Space') event.stopPropagation();
  });

  function resize() {
    if (panel.hidden) return;
    const rect = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    view.width = rect.width;
    view.height = rect.height;
    canvas.width = Math.round(rect.width * pixelRatio);
    canvas.height = Math.round(rect.height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    draw();
  }

  function project([x, z]) {
    return [view.width / 2 + (x - view.x) * view.scale, view.height / 2 + (z - view.z) * view.scale];
  }

  function unproject(x, y) {
    return [view.x + (x - view.width / 2) / view.scale, view.z + (y - view.height / 2) / view.scale];
  }

  function drawFeatures(type, color, width, fill = false) {
    context.beginPath();
    for (const feature of features) {
      if (feature.type !== type || !feature.points.length) continue;
      feature.points.forEach((point, index) => {
        const [x, y] = project(point);
        if (index) context.lineTo(x, y); else context.moveTo(x, y);
      });
      if (fill) context.closePath();
    }
    if (fill) {
      context.fillStyle = color;
      context.fill();
    } else {
      context.strokeStyle = color;
      context.lineWidth = width;
      context.stroke();
    }
  }

  function marker(point, color, radius) {
    const [x, y] = project(point);
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
    context.strokeStyle = '#28342d';
    context.lineWidth = 2;
    context.stroke();
  }

  function draw() {
    if (panel.hidden || !bounds) return;
    context.clearRect(0, 0, view.width, view.height);
    context.fillStyle = '#a4b09b';
    context.fillRect(0, 0, view.width, view.height);
    drawFeatures('building', '#7b8977', 0, true);
    drawFeatures('road', '#ebe6d3', Math.max(1.5, Math.min(7, view.scale * 6)));
    drawFeatures('rail', '#69716b', Math.max(1, Math.min(3, view.scale)));
    if (view.scale > 0.3) {
      const named = new Set();
      context.fillStyle = '#445046';
      context.font = '11px Arial, sans-serif';
      for (const feature of features) {
        if (feature.type !== 'road' || !feature.name || named.has(feature.name)) continue;
        const [x, y] = project(feature.points[Math.floor(feature.points.length / 2)]);
        if (x >= 0 && x <= view.width && y >= 0 && y <= view.height) {
          context.fillText(feature.name, x + 3, y - 4);
          named.add(feature.name);
        }
      }
    }
    if (parkedCar) marker(parkedCar, '#e3b15e', 5);
    marker(position, '#fff8e4', 7);
    for (const landmark of landmarks) {
      const [x, y] = project(landmark.worldPoint);
      marker(landmark.worldPoint, '#276a85', 10);
      context.fillStyle = '#fff';
      context.font = 'bold 10px Arial, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(landmark.number), x, y);
      context.textAlign = 'start';
      context.textBaseline = 'alphabetic';
    }
    if (photosVisible) for (const photo of photos) marker(photo.worldPoint, '#df8d3f', 6);
  }

  function fit() {
    view.x = (bounds.minX + bounds.maxX) / 2;
    view.z = (bounds.minZ + bounds.maxZ) / 2;
    view.fitScale = Math.min(view.width / (bounds.maxX - bounds.minX), view.height / (bounds.maxZ - bounds.minZ)) * 0.92;
    view.scale = view.fitScale;
    draw();
  }

  function zoom(factor, x = view.width / 2, y = view.height / 2) {
    const before = unproject(x, y);
    view.scale = Math.max(view.fitScale, Math.min(view.fitScale * 30, view.scale * factor));
    const after = unproject(x, y);
    view.x += before[0] - after[0];
    view.z += before[1] - after[1];
    draw();
  }

  function localPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const [x, y] = localPoint(event);
    drag = { x, y, centreX: view.x, centreZ: view.z, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const [x, y] = localPoint(event);
    const dx = x - drag.x, dy = y - drag.y;
    if (Math.hypot(dx, dy) > 5) drag.moved = true;
    if (drag.moved) {
      view.x = drag.centreX - dx / view.scale;
      view.z = drag.centreZ - dy / view.scale;
      draw();
    }
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    if (!moved) {
      const [x, y] = localPoint(event);
      const photo = photosVisible && photoAtScreenPoint(photos, project, x, y);
      if (photo) { showPhoto(photo); return; }
      const landmark = landmarkAtScreenPoint(landmarks, project, x, y);
      if (landmark) { chooseLandmark(landmark); return; }
      const error = onChoose(...unproject(x, y));
      if (error) message.textContent = error;
    }
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const [x, y] = localPoint(event);
    zoom(Math.exp(-event.deltaY * 0.0015), x, y);
  }, { passive: false });
  document.getElementById('world-map-close').addEventListener('click', onClose);
  document.getElementById('world-map-fit').addEventListener('click', fit);
  document.getElementById('world-map-zoom-in').addEventListener('click', () => zoom(1.6));
  document.getElementById('world-map-zoom-out').addEventListener('click', () => zoom(1 / 1.6));

  return {
    open(mapFeatures, mapBounds, activePosition, carPosition, origin) {
      features = mapFeatures;
      photos = mapPhotos.map(photo => ({ ...photo, worldPoint: projectPhotoPoint(photo.point, origin) }));
      landmarks = getMapLandmarks(mapFeatures, origin);
      landmarkSelect.replaceChildren();
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = 'Выберите место';
      landmarkSelect.append(placeholder);
      for (const landmark of landmarks) {
        const option = document.createElement('option');
        option.value = landmark.id;
        option.textContent = `${landmark.number}. ${landmark.title}`;
        landmarkSelect.append(option);
      }
      bounds = mapBounds;
      position = activePosition;
      parkedCar = carPosition;
      message.textContent = photosVisible ? 'Нажмите на цветную метку, чтобы открыть фотографию.' : '';
      panel.hidden = false;
      resize();
      fit();
      canvas.focus();
    },
    close() { panel.hidden = true; drag = null; closePhoto(); },
    resize,
  };
}
