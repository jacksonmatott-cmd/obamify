/* Forma editor. All image processing happens locally. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const defaults = () => ({ brightness: 0, contrast: 0, saturation: 0, warmth: 0, square: false, cropZoom: 100, cropX: 0, cropY: 0, rotation: 0, flip: false });
  const state = { image: null, name: 'image', settings: defaults(), result: null, undo: [], redo: [], busy: false, view: 'edited', compare: false, timeline: 1, animation: 0, job: 0, worker: null, load: 0, zoom: 'fit', dirty: false };
  let editCache = null, rawCache = null, sliderBefore = null, frameRequest = 0, toastTimer, dragDepth = 0;
  const preview = $('preview'), ctx = preview.getContext('2d');
  function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function toast(message, error = false) {
    clearTimeout(toastTimer); const el = $('toast'); el.textContent = message; el.classList.toggle('error', error); el.hidden = false;
    toastTimer = setTimeout(() => { el.hidden = true; }, error ? 6500 : 4000);
  }
  function snapshot() { return { settings: { ...state.settings }, result: state.result, timeline: state.timeline }; }
  function pushUndo(before = snapshot()) { state.undo.push(before); if (state.undo.length > 25) state.undo.shift(); state.redo = []; }
  function stopAnimation() { cancelAnimationFrame(state.animation); state.animation = 0; }
  function invalidate() {
    stopAnimation(); editCache = null; state.result = null; state.timeline = 1; state.view = 'edited'; state.dirty = true;
  }
  function change(action) { if (!state.image || state.busy) return; pushUndo(); action(); invalidate(); refresh(); }
  function restore(snap) {
    stopAnimation(); state.settings = { ...snap.settings }; state.result = snap.result; state.timeline = snap.timeline;
    state.view = 'edited'; editCache = null; sliderBefore = null; refresh();
  }
  function undo() { if (!state.undo.length || state.busy) return; state.redo.push(snapshot()); restore(state.undo.pop()); }
  function redo() { if (!state.redo.length || state.busy) return; state.undo.push(snapshot()); restore(state.redo.pop()); }

  function makeImage({ original = false, square = state.settings.square, limit = 1536, opaque = false } = {}) {
    const s = original ? defaults() : state.settings;
    if (original) square = false;
    const im = state.image;
    const rotated = s.rotation % 180 !== 0;
    const ow = rotated ? im.naturalHeight : im.naturalWidth, oh = rotated ? im.naturalWidth : im.naturalHeight;
    const scale = Math.min(1, limit / Math.max(ow, oh));
    const w = Math.max(1, Math.round(ow * scale)), h = Math.max(1, Math.round(oh * scale));
    const oriented = canvas(w, h), oc = oriented.getContext('2d');
    oc.translate(w / 2, h / 2); oc.scale(s.flip ? -1 : 1, 1); oc.rotate(s.rotation * Math.PI / 180);
    oc.drawImage(im, -im.naturalWidth * scale / 2, -im.naturalHeight * scale / 2, im.naturalWidth * scale, im.naturalHeight * scale);
    let sx = 0, sy = 0, sw = w, sh = h;
    if (square) {
      sw = sh = Math.max(1, Math.floor(Math.min(w, h) / (s.cropZoom / 100)));
      sx = Math.floor((s.cropX / 100 + 1) * .5 * (w - sw)); sy = Math.floor((s.cropY / 100 + 1) * .5 * (h - sh));
    }
    const out = canvas(sw, sh), c = out.getContext('2d', { willReadFrequently: true });
    if (opaque) { c.fillStyle = '#ffffff'; c.fillRect(0, 0, sw, sh); }
    c.filter = `brightness(${100 + s.brightness}%) contrast(${100 + s.contrast}%) saturate(${100 + s.saturation}%)`;
    c.drawImage(oriented, sx, sy, sw, sh, 0, 0, sw, sh); c.filter = 'none';
    if (s.warmth) {
      const data = c.getImageData(0, 0, sw, sh), p = data.data;
      for (let i = 0; i < p.length; i += 4) { p[i] += s.warmth * .55; p[i + 1] += s.warmth * .08; p[i + 2] -= s.warmth * .55; }
      c.putImageData(data, 0, 0);
    }
    return out;
  }
  function getEdited() { if (!editCache) editCache = makeImage(); return editCache; }
  function getRaw() { if (!rawCache) rawCache = makeImage({ original: true }); return rawCache; }
  function resultCanvas(result, t, width = 768) {
    const out = canvas(width), c = out.getContext('2d');
    drawResult(c, out.width, result, t); return out;
  }
  function drawResult(c, width, result, t) {
    const n = result.size, scale = width / n;
    c.clearRect(0, 0, width, width);
    if (t <= 0 || t >= 1) {
      c.imageSmoothingEnabled = false;
      c.drawImage(t <= 0 ? result.sourceCanvas : result.finalCanvas, 0, 0, width, width); return;
    }
    // Each source cell travels to the target position assigned by the solver.
    c.fillStyle = '#20251e'; c.fillRect(0, 0, width, width);
    for (let dst = 0; dst < result.assignments.length; dst++) {
      const src = result.assignments[dst], x = (src % n) * (1 - t) + (dst % n) * t;
      const y = ((src / n) | 0) * (1 - t) + ((dst / n) | 0) * t;
      c.fillStyle = result.colors[src];
      c.fillRect(x * scale, y * scale, scale + .6, scale + .6);
    }
  }
  function fitPreview() {
    if (!state.image) return;
    const vp = $('drop-zone'), stage = $('image-stage');
    const availableW = Math.max(40, vp.clientWidth - (innerWidth <= 760 ? 28 : 64));
    const availableH = Math.max(40, vp.clientHeight - (innerWidth <= 760 ? 28 : 64));
    let ratio = Math.min(availableW / preview.width, availableH / preview.height);
    if (state.zoom !== 'fit') ratio = Number(state.zoom) / 100;
    stage.style.width = preview.width * ratio + 'px'; stage.style.height = preview.height * ratio + 'px';
    preview.style.width = stage.style.width; preview.style.height = stage.style.height;
    vp.classList.toggle('zoomed', state.zoom !== 'fit');
  }
  function render() {
    frameRequest = 0;
    if (!state.image) return;
    const original = state.view === 'original' || state.compare;
    const image = original ? getRaw() : state.result ? null : getEdited();
    const width = image ? image.width : 768, height = image ? image.height : 768;
    if (preview.width !== width || preview.height !== height) { preview.width = width; preview.height = height; }
    ctx.clearRect(0, 0, width, height);
    if (image) { ctx.imageSmoothingEnabled = true; ctx.drawImage(image, 0, 0); }
    else drawResult(ctx, width, state.result, state.timeline);
    $('preview-badge').textContent = original ? 'Original' : state.result ? 'Transformed' : 'Edited';
    $('timeline').value = Math.round(state.timeline * 100); $('timeline-value').textContent = Math.round(state.timeline * 100) + '%';
    fitPreview();
  }
  function requestRender() { if (!frameRequest) frameRequest = requestAnimationFrame(render); }
  function refresh() {
    const hasImage = !!state.image, locked = !hasImage || state.busy;
    $('empty-state').hidden = hasImage; $('image-stage').hidden = !hasImage;
    $('editing-controls').disabled = locked; $('export-button').disabled = locked;
    $('transform-button').disabled = locked; $('reset-button').disabled = locked;
    $('open-button').disabled = state.busy; $('file-input').disabled = state.busy;
    $('undo-button').disabled = locked || !state.undo.length; $('redo-button').disabled = locked || !state.redo.length;
    for (const b of document.querySelectorAll('.image-control')) b.disabled = locked;
    $('original-view').disabled = locked; $('edited-view').disabled = locked; $('zoom-select').disabled = !hasImage;
    $('busy-overlay').hidden = !state.busy; document.body.classList.toggle('processing', state.busy);
    $('playback').hidden = !state.result || state.busy;
    $('replay-button').disabled = locked; $('timeline').disabled = locked;
    $('document-name').textContent = hasImage ? state.name : 'Untitled image';
    document.title = hasImage ? state.name + ' — Forma' : 'Forma — Image editor';
    $('image-info').textContent = hasImage ? `${state.image.naturalWidth.toLocaleString()} × ${state.image.naturalHeight.toLocaleString()} px${state.result ? ' · ' + state.result.size + ' × ' + state.result.size + ' cells' : ''}` : 'No image selected';
    $('footer-hint').textContent = state.result ? 'Drag the timeline to explore.' : hasImage ? 'Hold Space to compare.' : 'Made for a little experimentation.';
    $('transform-status').textContent = state.busy ? 'Finding a new perspective…' : state.result ? 'A new perspective, ready to export' : hasImage ? 'Ready for a new perspective' : 'Your workspace is ready';
    $('original-view').classList.toggle('selected', state.view === 'original'); $('edited-view').classList.toggle('selected', state.view === 'edited');
    $('original-view').setAttribute('aria-pressed', String(state.view === 'original')); $('edited-view').setAttribute('aria-pressed', String(state.view === 'edited'));
    for (const el of document.querySelectorAll('[data-setting]')) {
      const value = state.settings[el.dataset.setting];
      if (el.type === 'checkbox') el.checked = value; else el.value = value;
      updateRange(el);
    }
    updateRange($('proximity'));
    const s = state.settings;
    for (const b of document.querySelectorAll('[data-look]')) {
      const look = b.dataset.look;
      const selected = look === 'natural' ? s.brightness === 0 && s.contrast === 0 && s.saturation === 0 && s.warmth === 0 : look === 'vivid' ? s.brightness === 5 && s.contrast === 15 && s.saturation === 28 && s.warmth === 5 : s.brightness === 0 && s.contrast === 16 && s.saturation === -100 && s.warmth === 0;
      b.classList.toggle('selected', selected); b.setAttribute('aria-pressed', String(selected));
    }
    requestRender();
  }
  function updateRange(el) {
    if (el.type !== 'range') return;
    const value = Number(el.value), min = Number(el.min), max = Number(el.max);
    el.style.setProperty('--fill', ((value - min) / (max - min) * 100) + '%');
    const output = $(el.id + '-value');
    if (output) output.textContent = el.id === 'cropZoom' ? (value / 100).toFixed(2) + '×' : String(value);
  }
  function setPanel(name) {
    const titles = { adjust: 'Adjust image', crop: 'Crop & frame', transform: 'Transform settings' };
    for (const panel of document.querySelectorAll('.settings-panel')) panel.hidden = panel.id !== 'panel-' + name;
    for (const b of document.querySelectorAll('[data-panel]')) { const active = b.dataset.panel === name; b.classList.toggle('active', active); b.setAttribute('aria-pressed', String(active)); }
    $('panel-title').textContent = titles[name]; $('panel-icon').innerHTML = '<use href="#i-' + (name === 'transform' ? 'spark' : name) + '"/>';
  }

  async function openImage(file, sample = false) {
    if (state.busy) return;
    if (!sample && (!file || file.size === 0 || file.size > 25 * 1024 * 1024)) { toast('Choose an image smaller than 25 MB.', true); return; }
    if (!sample && file.type && !file.type.startsWith('image/')) { toast('Please choose an image file.', true); return; }
    const loadId = ++state.load;
    let url;
    try {
      url = sample ? window.FormaData.sample : URL.createObjectURL(file);
      const im = new Image(); im.decoding = 'async';
      await new Promise((resolve, reject) => { im.onload = resolve; im.onerror = () => reject(new Error('This image could not be opened. Try a PNG, JPG, or WebP file.')); im.src = url; });
      if (loadId !== state.load || state.busy) return;
      if (im.naturalWidth * im.naturalHeight > 40000000) throw new Error('This image is too large to edit comfortably. Resize it below 40 megapixels first.');
      let imported = im;
      if (!sample && file.type === 'image/gif') {
        // Freeze animated imports, including subsequent adjustment redraws.
        // createImageBitmap(Blob) decodes the default (first) image frame.
        let frame = null;
        try { if (typeof createImageBitmap === 'function') frame = await createImageBitmap(file); } catch (_) { /* Decode compatibility fallback. */ }
        const still = canvas(im.naturalWidth, im.naturalHeight);
        still.getContext('2d').drawImage(frame || im, 0, 0);
        if (frame) frame.close();
        imported = new Image();
        await new Promise((resolve, reject) => { imported.onload = resolve; imported.onerror = () => reject(new Error('This GIF could not be opened as a still image.')); imported.src = still.toDataURL('image/png'); });
        if (loadId !== state.load || state.busy) return;
      }
      stopAnimation(); state.image = imported; state.name = sample ? 'portrait-study.png' : file.name;
      state.settings = defaults(); state.result = null; state.undo = []; state.redo = []; state.timeline = 1; state.view = 'edited'; state.zoom = 'fit';
      state.compare = false; state.dirty = false; sliderBefore = null; editCache = null; rawCache = null;
      $('zoom-select').value = 'fit'; $('quality-select').value = '128'; $('proximity').value = '13'; setPanel('adjust'); refresh();
      toast(sample ? 'Sample opened. Make it your own.' : 'Image opened. Your workspace is ready.');
    } catch (e) { if (loadId === state.load) toast(e.message, true); }
    finally { if (!sample && url) URL.revokeObjectURL(url); $('file-input').value = ''; }
  }
  function decode64(data) { return Uint8Array.from(atob(data), c => c.charCodeAt(0)); }
  function makeJob(size) {
    const edited = makeImage({ square: true, limit: 2048, opaque: true });
    const small = canvas(size), c = small.getContext('2d', { willReadFrequently: true });
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(edited, 0, 0, size, size);
    const source = c.getImageData(0, 0, size, size).data;
    const originalData = window.FormaData.targets[size];
    const proximity = Math.trunc(Number($('proximity').value) / (size / 128));
    return { size, source, target: decode64(originalData.target), weights: decode64(originalData.weights), proximity };
  }
  async function runSolver(input, job, report) {
    if (window.Worker) {
      let worker, blobUrl;
      try {
        const code = `const assignPixels = ${window.FormaEngine.assignPixels.toString()}; self.onmessage = async e => { try { const result = await assignPixels(e.data, p => self.postMessage({ type: 'progress', ...p })); self.postMessage({ type: 'done', result }, [result.assignments.buffer]); } catch (error) { self.postMessage({ type: 'error', message: error.message }); } };`;
        blobUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        worker = new Worker(blobUrl); state.worker = worker;
        return await new Promise((resolve, reject) => {
          worker.onmessage = e => { if (e.data.type === 'progress') report(e.data); else if (e.data.type === 'done') resolve(e.data.result); else reject(new Error(e.data.message)); };
          worker.onerror = e => { e.preventDefault(); reject(new Error('Worker unavailable')); };
          state.rejectJob = () => reject(new Error('Cancelled'));
          worker.postMessage(input);
        });
      } catch (e) {
        if (job !== state.job || e.message === 'Cancelled') throw new Error('Cancelled');
        if (e.message !== 'Worker unavailable' && !(e instanceof DOMException)) throw e;
        // Browsers that block blob workers on file:// use cooperative local work.
      } finally {
        if (worker) worker.terminate(); if (blobUrl) URL.revokeObjectURL(blobUrl);
        state.worker = null; state.rejectJob = null;
      }
    }
    return window.FormaEngine.assignPixels(input, report, () => job !== state.job);
  }
  async function transform() {
    if (!state.image || state.busy) return;
    const before = snapshot(), job = ++state.job;
    stopAnimation(); state.busy = true; state.view = 'edited'; state.compare = false;
    $('progress-bar').value = 0; $('progress-label').textContent = 'Preparing image details…'; refresh();
    const started = performance.now();
    try {
      await new Promise(resolve => setTimeout(resolve, 40));
      if (job !== state.job) return;
      const size = Number($('quality-select').value), input = makeJob(size);
      const result = await runSolver(input, job, progress => {
        if (job !== state.job) return;
        const percent = Math.min(98, Math.round(progress.progress * 100));
        $('progress-bar').value = percent;
        $('progress-label').textContent = percent >= 96 ? 'Refining the final details…' : `Arranging image details · ${percent}%`;
      });
      if (job !== state.job) return;
      const sourceCanvas = canvas(size), finalCanvas = canvas(size);
      sourceCanvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(input.source), size, size), 0, 0);
      const output = new Uint8ClampedArray(input.source.length), colors = [];
      for (let dst = 0; dst < size * size; dst++) {
        const si = result.assignments[dst] * 4, di = dst * 4;
        output[di] = input.source[si]; output[di + 1] = input.source[si + 1]; output[di + 2] = input.source[si + 2]; output[di + 3] = 255;
        const i = dst * 4; colors.push(`rgb(${input.source[i]},${input.source[i + 1]},${input.source[i + 2]})`);
      }
      finalCanvas.getContext('2d').putImageData(new ImageData(output, size, size), 0, 0);
      pushUndo(before); state.result = { ...result, size, sourceCanvas, finalCanvas, colors };
      state.dirty = true; state.busy = false; state.timeline = 0; refresh();
      toast(`Transformation ready · ${((performance.now() - started) / 1000).toFixed(1)} seconds`); replay();
    } catch (e) {
      if (job === state.job) toast(e.message === 'Cancelled' ? 'Transformation cancelled. Your edits are safe.' : 'Could not transform this image. ' + e.message, e.message !== 'Cancelled');
    } finally { if (job === state.job) { state.busy = false; refresh(); } }
  }
  function cancelTransform() {
    if (!state.busy) return;
    state.job++; if (state.rejectJob) state.rejectJob(); if (state.worker) state.worker.terminate();
    state.worker = null; state.busy = false; refresh(); toast('Transformation cancelled. Your edits are safe.');
  }
  function replay() {
    if (!state.result || state.busy) return;
    stopAnimation(); state.view = 'edited';
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { state.timeline = 1; refresh(); return; }
    const start = performance.now(); state.timeline = 0; refresh();
    function tick(now) {
      const t = Math.min(1, (now - start) / 2200);
      state.timeline = t * t * (3 - 2 * t); render();
      if (t < 1) state.animation = requestAnimationFrame(tick); else { state.animation = 0; state.timeline = 1; render(); }
    }
    state.animation = requestAnimationFrame(tick);
  }
  function openExport() {
    if (!state.image || state.busy) return;
    stopAnimation(); state.view = 'edited'; render();
    $('export-name').value = state.name.replace(/\.[^.]+$/, '') + (state.result ? '-transformed' : '-edited');
    const edited = state.result ? state.result.finalCanvas : makeImage({ limit: 4096 });
    $('export-description').textContent = `Current size: ${edited.width} × ${edited.height} px.${state.result ? ' Exports the current timeline frame. Larger sizes upscale the cell artwork.' : ' Large images are limited to 4096 px on the longest edge.'}`;
    $('export-dialog').showModal();
  }
  async function download() {
    const b = $('download-button'); if (b.disabled) return;
    b.disabled = true;
    try {
      const format = $('export-format').value, widthValue = $('export-size').value;
      const base = state.result ? resultCanvas(state.result, state.timeline, state.result.size) : makeImage({ limit: 4096 });
      const width = widthValue === 'native' ? base.width : Number(widthValue);
      const height = Math.max(1, Math.round(base.height / base.width * width));
      const out = canvas(width, height), c = out.getContext('2d');
      if (format === 'jpeg') { c.fillStyle = '#fff'; c.fillRect(0, 0, width, height); }
      c.imageSmoothingEnabled = !state.result; c.imageSmoothingQuality = 'high'; c.drawImage(base, 0, 0, width, height);
      const blob = await new Promise(resolve => out.toBlob(resolve, 'image/' + format, .94));
      if (!blob) throw new Error('Could not encode the image. Try PNG.');
      const actual = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
      const name = ($('export-name').value || 'image').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/\.(png|jpe?g|webp)$/i, '').slice(0, 100) || 'image';
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name + '.' + actual; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000); $('export-dialog').close();
      toast('Image exported. A new perspective, saved.');
    } catch (e) { toast(e.message, true); } finally { b.disabled = false; }
  }

  for (const id of ['open-button', 'choose-button']) $(id).addEventListener('click', () => $('file-input').click());
  $('file-input').addEventListener('change', e => { if (e.target.files[0]) openImage(e.target.files[0]); });
  $('sample-button').addEventListener('click', () => openImage(null, true));
  for (const b of document.querySelectorAll('[data-panel]')) b.addEventListener('click', () => { if (!state.busy) setPanel(b.dataset.panel); });
  for (const el of document.querySelectorAll('[data-setting]')) {
    if (el.type === 'checkbox') { el.addEventListener('change', () => { const checked = el.checked; change(() => { state.settings[el.dataset.setting] = checked; }); }); continue; }
    el.addEventListener('input', () => {
      if (!sliderBefore) sliderBefore = snapshot();
      state.settings[el.dataset.setting] = Number(el.value);
      if (['cropZoom', 'cropX', 'cropY'].includes(el.dataset.setting)) state.settings.square = true;
      invalidate(); updateRange(el); $('square-crop').checked = state.settings.square; requestRender();
    });
    el.addEventListener('change', () => { if (sliderBefore) { pushUndo(sliderBefore); sliderBefore = null; } refresh(); });
  }
  $('proximity').addEventListener('input', () => updateRange($('proximity')));
  $('undo-button').addEventListener('click', undo); $('redo-button').addEventListener('click', redo);
  for (const id of ['rotate-button', 'crop-rotate']) $(id).addEventListener('click', () => change(() => { state.settings.rotation = (state.settings.rotation + 90) % 360; }));
  for (const id of ['flip-button', 'crop-flip']) $(id).addEventListener('click', () => change(() => { state.settings.flip = !state.settings.flip; }));
  $('reset-button').addEventListener('click', () => change(() => { state.settings = defaults(); }));
  $('reset-adjustments').addEventListener('click', () => change(() => { Object.assign(state.settings, { brightness: 0, contrast: 0, saturation: 0, warmth: 0 }); }));
  for (const b of document.querySelectorAll('[data-look]')) b.addEventListener('click', () => change(() => {
    const looks = { natural: [0, 0, 0, 0], vivid: [5, 15, 28, 5], mono: [0, 16, -100, 0] };
    const [brightness, contrast, saturation, warmth] = looks[b.dataset.look]; Object.assign(state.settings, { brightness, contrast, saturation, warmth });
  }));
  $('original-view').addEventListener('click', () => { state.view = 'original'; refresh(); });
  $('edited-view').addEventListener('click', () => { state.view = 'edited'; refresh(); });
  $('transform-button').addEventListener('click', transform); $('cancel-button').addEventListener('click', cancelTransform);
  $('replay-button').addEventListener('click', replay);
  $('timeline').addEventListener('input', () => { stopAnimation(); state.timeline = Number($('timeline').value) / 100; state.view = 'edited'; refresh(); });
  $('zoom-select').addEventListener('change', () => { state.zoom = $('zoom-select').value; fitPreview(); });
  $('export-button').addEventListener('click', openExport); $('download-button').addEventListener('click', download);
  $('help-button').addEventListener('click', () => $('help-dialog').showModal()); $('close-help').addEventListener('click', () => $('help-dialog').close());
  for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click', e => { if (e.target === dialog) { const r = dialog.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close(); } });
  document.addEventListener('keydown', e => {
    const target = e.target, textInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable;
    const modal = document.querySelector('dialog[open]');
    if (modal || textInput) return;
    const modifier = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
    if (modifier && key === 'o') { e.preventDefault(); if (!state.busy) $('file-input').click(); }
    else if (modifier && key === 's') { e.preventDefault(); openExport(); }
    else if (modifier && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (modifier && key === 'y') { e.preventDefault(); redo(); }
    else if (!modifier && key === 't') { e.preventDefault(); if (!e.repeat) transform(); }
    else if (e.code === 'Space' && state.image && !state.busy) { e.preventDefault(); state.compare = true; requestRender(); }
    else if (e.key === 'Escape' && state.busy) cancelTransform();
  });
  document.addEventListener('keyup', e => { if (e.code === 'Space') { state.compare = false; requestRender(); } });
  window.addEventListener('blur', () => { state.compare = false; requestRender(); });
  document.addEventListener('paste', e => { if (document.querySelector('dialog[open]')) return; const item = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/')); if (item) { e.preventDefault(); openImage(item.getAsFile()); } });
  document.addEventListener('dragenter', e => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); dragDepth++; if (!state.busy) $('drag-overlay').hidden = false; });
  document.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = state.busy ? 'none' : 'copy'; } });
  document.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('drag-overlay').hidden = true; });
  document.addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; $('drag-overlay').hidden = true; const file = e.dataTransfer?.files[0]; if (file) openImage(file); });
  window.addEventListener('resize', fitPreview);
  if (window.ResizeObserver) new ResizeObserver(fitPreview).observe($('drop-zone'));
  refresh();
})();
