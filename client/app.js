(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const svg = $('artboard'), stage = $('stage'), art = $('art'), overlay = $('overlay'), NS = 'http://www.w3.org/2000/svg';
  const geometry = window.VectorForgeGeometry;
  const state = { width: 1080, height: 1080, fps: 30, comp: 'No active composition', compId: null, items: [], selected: [], tool: 'select',
    drawing: null, pan: null, space: false, zoom: 1, fitWidth: 0, fitHeight: 0, creatingComp: false, undo: [], redo: [], swatches: [], shapeBuilder: false, aeLayers: [], activeLayerIndex: null };
  const cs = window.CSInterface && window.__adobe_cep__ ? new CSInterface() : null;
  const RECENT_KEY = 'vectorforge-recent-comps-v1';

  function snapState() {
    state.undo.push(JSON.stringify({ items: state.items, width: state.width, height: state.height }));
    if (state.undo.length > 60) state.undo.shift();
    state.redo.length = 0;
  }
  function restore(json) {
    const data = JSON.parse(json); state.items = data.items; state.width = data.width; state.height = data.height;
    state.selected = []; render();
  }
  function undo() {
    if (!state.undo.length) return;
    state.redo.push(JSON.stringify({ items: state.items, width: state.width, height: state.height }));
    restore(state.undo.pop());
  }
  function redo() {
    if (!state.redo.length) return;
    state.undo.push(JSON.stringify({ items: state.items, width: state.width, height: state.height }));
    restore(state.redo.pop());
  }
  function svgEl(tag, attrs) {
    const el = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(key => el.setAttribute(key, attrs[key]));
    return el;
  }
  function point(event) {
    const p = svg.createSVGPoint(); p.x = event.clientX; p.y = event.clientY;
    const result = p.matrixTransform(svg.getScreenCTM().inverse());
    if ($('snap').checked) { result.x = Math.round(result.x / 20) * 20; result.y = Math.round(result.y / 20) * 20; }
    return result;
  }
  function pathString(points, closed) {
    if (!points.length) return '';
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1], cur = points[i];
      d += ` C ${prev.x + prev.outX} ${prev.y + prev.outY} ${cur.x + cur.inX} ${cur.y + cur.inY} ${cur.x} ${cur.y}`;
    }
    if (closed && points.length > 2) {
      const a = points[points.length - 1], b = points[0];
      d += ` C ${a.x + a.outX} ${a.y + a.outY} ${b.x + b.inX} ${b.y + b.inY} ${b.x} ${b.y} Z`;
    }
    return d;
  }
  function regularPolygon(cx, cy, rx, ry, count, star) {
    return geometry.regularPolygon(cx, cy, rx, ry, count, star);
  }
  function roundedRect(x, y, w, h, r) {
    return geometry.roundedRect(x, y, w, h, r);
  }
  function primitiveFromDrag(tool, start, end) {
    return geometry.primitiveFromDrag(tool, start, end, Number($('radius').value) || 0);
  }
  function makeItem(kind, points, closed, name) {
    return { id: `vf-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`, name, kind, points, closed,
      fill: $('fill').value, stroke: $('stroke').value, strokeWidth: Number($('strokeWidth').value) || 0,
      opacity: Number($('opacity').value) / 100, fillType: $('fillType').value, gradientEnd: $('gradientEnd').value,
      rotation: 0, parent: null, group: null };
  }
  function render() {
    art.innerHTML = ''; overlay.innerHTML = '';
    svg.setAttribute('viewBox', `0 0 ${state.width} ${state.height}`);
    ['paper', 'gridOverlay'].forEach(id => { $(id).setAttribute('width', state.width); $(id).setAttribute('height', state.height); });
    $('docSize').textContent = `${state.width} × ${state.height} · ${state.fps} fps`;
    $('compName').textContent = state.comp || 'No active composition';
    $('rulerCenter').textContent = Math.round(state.width / 2); $('rulerEnd').textContent = `${state.width} px`;
    $('rulerYCenter').textContent = Math.round(state.height / 2); $('rulerYEnd').textContent = state.height;
    state.items.forEach(item => {
      const shape = svgEl('path', { d: pathString(item.points, item.closed), fill: item.fillType === 'solid' ? item.fill : `url(#${gradientId(item)})`,
        stroke: item.stroke, 'stroke-width': item.strokeWidth, opacity: item.opacity, 'data-id': item.id,
        transform: item.rotation ? `rotate(${item.rotation} ${center(item).x} ${center(item).y})` : '' });
      shape.addEventListener('pointerdown', onItemPointer);
      shape.addEventListener('click', onItemClick);
      art.appendChild(shape);
    });
    renderGradients(); renderSelection(); renderLayers(); updateSelectionSummary();
  }
  function gradientId(item) { return `gradient-${item.id}`; }
  function center(item) {
    const xs = item.points.map(p => p.x), ys = item.points.map(p => p.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }
  function renderGradients() {
    let defs = svg.querySelector('defs');
    defs.querySelectorAll('linearGradient, radialGradient').forEach(el => el.remove());
    state.items.filter(i => i.fillType !== 'solid').forEach(item => {
      const g = svgEl(item.fillType === 'radial' ? 'radialGradient' : 'linearGradient',
        item.fillType === 'radial'
          ? { id: gradientId(item), cx: '50%', cy: '50%', r: '50%' }
          : { id: gradientId(item), x1: '0%', y1: '100%', x2: '0%', y2: '0%' });
      const stops = item.gradientStops && item.gradientStops.length ? item.gradientStops : [
        { offset: 0, color: item.fill },
        { offset: 1, color: item.gradientEnd }
      ];
      stops.forEach(stop => g.appendChild(svgEl('stop', { offset: `${Math.round(stop.offset * 100)}%`, 'stop-color': stop.color })));
      defs.appendChild(g);
    });
  }
  function renderSelection() {
    state.selected.forEach(id => {
      const item = state.items.find(i => i.id === id); if (!item) return;
      const d = svgEl('path', { d: pathString(item.points, item.closed), fill: 'none', stroke: '#8075ff', 'stroke-width': 1,
        'stroke-dasharray': '4 3', 'pointer-events': 'none', transform: item.rotation ? `rotate(${item.rotation} ${center(item).x} ${center(item).y})` : '' });
      overlay.appendChild(d);
      if (state.tool === 'node') item.points.forEach((p, index) => {
        const n = svgEl('circle', { cx: p.x, cy: p.y, r: 4, fill: '#fff', stroke: '#685cff', 'stroke-width': 1.5, 'data-node': index });
        n.addEventListener('pointerdown', event => { event.stopPropagation(); snapState(); state.drawing = { mode: 'node', id, index }; svg.setPointerCapture(event.pointerId); });
        overlay.appendChild(n);
        [[p.inX, p.inY], [p.outX, p.outY]].forEach((t, handle) => {
          if (!t[0] && !t[1]) return;
          overlay.appendChild(svgEl('line', { x1: p.x, y1: p.y, x2: p.x + t[0], y2: p.y + t[1], stroke: '#a39aff', 'stroke-width': 1 }));
          const h = svgEl('circle', { cx: p.x + t[0], cy: p.y + t[1], r: 3, fill: '#a39aff', 'data-handle': `${index}-${handle}` });
          h.addEventListener('pointerdown', event => { event.stopPropagation(); snapState(); state.drawing = { mode: 'handle', id, index, handle }; svg.setPointerCapture(event.pointerId); });
          overlay.appendChild(h);
        });
      });
    });
  }
  function renderLayers() {
    const list = $('layers'); list.innerHTML = '';
    if (!state.items.length) { list.innerHTML = '<div class="empty">No artwork yet.</div>'; return; }
    state.items.slice().reverse().forEach(item => {
      const row = document.createElement('button'); row.className = `layer${state.selected.includes(item.id) ? ' selected' : ''}`;
      row.textContent = `${item.parent ? '↳ ' : ''}${item.name}`; row.title = item.parent ? 'Child of parent layer' : 'Click to select';
      row.onclick = event => { if (event.ctrlKey || event.metaKey) toggleSelect(item.id); else state.selected = [item.id]; render(); };
      list.appendChild(row);
    });
  }
  function updateSelectionSummary() {
    const chosen = state.items.filter(item => state.selected.includes(item.id));
    const label = chosen.length === 1 ? chosen[0].name : chosen.length ? `${chosen.length} artwork items` : 'No selection';
    const count = `${chosen.length} selected`;
    $('selectionCount').textContent = count;
    $('selectionSummary').textContent = chosen.length ? label : state.comp || 'No selection';
    $('selectedName').textContent = chosen.length ? label : 'No selection';
    $('selectedType').textContent = chosen.length === 1 ? `${chosen[0].kind || 'Vector'} · ${chosen[0].points.length} points` :
      chosen.length ? 'Multiple canvas items' : 'Select an artwork item to inspect it';
    $('statusMessage').textContent = chosen.length ? `${count} in canvas` : state.comp && state.comp !== 'No active composition' ? state.comp : 'Ready';
    $('selectionSummary').setAttribute('title', label);
    $('snapStatus').textContent = $('snap').checked ? 'Snap on · 20 px' : 'Snap off';
  }
  function setView(view) {
    const views = { home: $('homeView'), editor: $('editorView'), learn: $('learnView') };
    if (!views[view]) return;
    Object.keys(views).forEach(key => { views[key].hidden = key !== view; });
    $('workspaceSwitch').value = view;
    if (view === 'editor') window.requestAnimationFrame(sizeArtboard);
    if (view === 'home') renderRecent();
  }
  function setHostStatus(connected, message) {
    const text = connected ? 'After Effects connected' : 'After Effects unavailable';
    $('hostState').textContent = text;
    $('homeHostState').textContent = text;
    $('hostDot').classList.toggle('connected', connected);
    $('hostDot').classList.toggle('disconnected', !connected);
    $('hostDot').title = message || text;
    const badge = document.querySelector('.ae-badge');
    badge.classList.toggle('connected', connected);
    badge.classList.toggle('disconnected', !connected);
  }
  function setStatus(message, kind) {
    $('statusMessage').textContent = message;
    $('syncStatus').textContent = message;
    $('syncStatus').classList.toggle('error', kind === 'error');
    $('syncStatus').classList.toggle('success', kind === 'success');
  }
  function callHost(method, payload, callback) {
    if (!cs) {
      callback({ error: 'Open this panel inside After Effects to use project actions.' });
      return;
    }
    const args = payload === undefined ? '' : JSON.stringify(JSON.stringify(payload));
    let completed = false;
    const finish = result => {
      if (completed) return;
      completed = true;
      callback(result);
    };
    try {
      cs.evalScript(`${method}(${args})`, response => {
        if (!response || response === 'EvalScript error.') {
          finish({ error: response || 'After Effects returned no response.' });
          return;
        }
        try { finish(JSON.parse(response)); }
        catch (error) { finish({ error: `Invalid host response: ${String(response)}` }); }
      });
    } catch (error) {
      finish({ error: `Could not call After Effects: ${error.message}` });
    }
  }
  function applyCompInfo(info) {
    const comp = info && (info.comp || info);
    if (!comp || comp.error) {
      setHostStatus(!!cs, comp && comp.error ? comp.error : 'Select an active composition.');
      if (comp && comp.error) setStatus(comp.error, 'error');
      return false;
    }
    if (state.comp !== comp.name || state.compId !== (comp.id || null)) state.activeLayerIndex = null;
    state.width = Number(comp.width) || state.width;
    state.height = Number(comp.height) || state.height;
    state.fps = Number(comp.frameRate) || state.fps;
    state.comp = comp.name || 'Untitled composition';
    state.compId = comp.id || null;
    $('paper').setAttribute('fill', comp.background || '#ffffff');
    render();
    saveRecent();
    return true;
  }
  function loadRecent() {
    try {
      const recent = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(recent) ? recent.filter(item => item && typeof item.name === 'string').slice(0, 8) : [];
    } catch (error) {
      setStatus(`Could not load recent compositions: ${error.message}`, 'error');
      return [];
    }
  }
  function saveRecent() {
    if (!state.comp || state.comp === 'No active composition') return;
    try {
      const recent = loadRecent().filter(item => item.name !== state.comp || item.id !== state.compId);
      recent.unshift({ id: state.compId, name: state.comp, width: state.width, height: state.height, fps: state.fps, openedAt: Date.now() });
      localStorage.setItem(RECENT_KEY, JSON.stringify(recent.slice(0, 8)));
      renderRecent();
    } catch (error) {
      setStatus(`Could not save recent composition: ${error.message}`, 'error');
    }
  }
  function renderRecent() {
    const list = $('recentItems'); list.innerHTML = '';
    const recent = loadRecent();
    if (!recent.length) {
      const empty = document.createElement('p'); empty.className = 'empty-note';
      empty.textContent = 'No recent compositions yet. Open a project or create a composition to get started.';
      list.appendChild(empty); return;
    }
    recent.forEach(item => {
      const button = document.createElement('button'); button.className = 'recent-item'; button.type = 'button';
      const icon = document.createElement('span'); icon.className = 'recent-icon'; icon.textContent = 'AE';
      const copy = document.createElement('span');
      const name = document.createElement('strong'); name.textContent = item.name;
      const meta = document.createElement('small'); meta.textContent = `${item.width} × ${item.height} · ${item.fps} fps`;
      copy.appendChild(name); copy.appendChild(meta);
      const opened = document.createElement('span'); opened.className = 'recent-meta';
      opened.textContent = item.openedAt ? new Date(item.openedAt).toLocaleDateString() : '';
      button.appendChild(icon); button.appendChild(copy); button.appendChild(opened);
      button.addEventListener('click', () => {
        if (!cs) {
          state.comp = item.name; state.width = item.width; state.height = item.height; state.fps = item.fps;
          setView('editor'); render(); setStatus('Local preview only; open this panel in After Effects to activate the composition.');
          return;
        }
        callHost('VF_activateComp', item, result => {
          if (result.error) { setStatus(result.error, 'error'); return; }
          applyCompInfo(result); setView('editor'); refreshLayers();
        });
      });
      list.appendChild(button);
    });
  }
  function renderAeLayers() {
    const list = $('aeLayers'); list.innerHTML = '';
    if (!state.aeLayers.length) {
      const empty = document.createElement('div'); empty.className = 'empty-note';
      empty.textContent = state.comp === 'No active composition' ? 'No active composition.' : 'No layers in the active composition.';
      list.appendChild(empty); populateAeTransform(null); return;
    }
    state.aeLayers.forEach(layer => {
      const row = document.createElement('button'); row.type = 'button';
      row.className = `layer${Number(layer.index) === Number(state.activeLayerIndex) ? ' selected' : ''}`;
      const name = document.createElement('span'); name.className = 'layer-name'; name.textContent = layer.name || `Layer ${layer.index}`;
      const details = document.createElement('span'); details.className = 'layer-meta';
      details.textContent = `${layer.locked ? 'Locked · ' : ''}${layer.enabled ? 'Visible' : 'Hidden'}`;
      row.appendChild(name); row.appendChild(details);
      row.addEventListener('click', () => {
        state.activeLayerIndex = Number(layer.index);
        callHost('VF_selectLayer', { index: state.activeLayerIndex }, result => {
          if (result.error) { setStatus(result.error, 'error'); return; }
          if (result.layer) state.aeLayers = state.aeLayers.map(item => Number(item.index) === Number(result.layer.index) ? result.layer : item);
          renderAeLayers(); $('tabProperties').click(); setStatus(`Selected ${layer.name}.`, 'success');
        });
      });
      list.appendChild(row);
    });
    populateAeTransform(state.aeLayers.find(item => Number(item.index) === Number(state.activeLayerIndex)) || null);
  }
  function populateAeTransform(layer) {
    const formIds = ['layerPositionX', 'layerPositionY', 'layerScaleX', 'layerScaleY', 'layerRotation', 'layerOpacity'];
    const transform = layer && layer.transform;
    const usable = !!(transform && Array.isArray(transform.position) && Array.isArray(transform.scale) &&
      !layer.threeD && !layer.parent && transform.position.length >= 2 && transform.scale.length >= 2);
    if (!usable) {
      formIds.forEach(id => { $(id).value = ''; });
      $('applyAeTransform').disabled = true;
      $('applyAeTransform').title = layer ? 'Transform editing supports unparented 2D layers.' : 'Select an AE layer first.';
      return;
    }
    $('layerPositionX').value = transform.position[0];
    $('layerPositionY').value = transform.position[1];
    $('layerScaleX').value = transform.scale[0];
    $('layerScaleY').value = transform.scale[1];
    $('layerRotation').value = transform.rotation;
    $('layerOpacity').value = transform.opacity;
    $('applyAeTransform').disabled = false;
    $('applyAeTransform').title = 'Apply static transform values to the selected AE layer.';
  }
  function refreshLayers() {
    if (!cs) { state.aeLayers = []; renderAeLayers(); return; }
    callHost('VF_listLayers', undefined, result => {
      if (result.error) { setStatus(result.error, 'error'); return; }
      state.aeLayers = result.layers || [];
      if (!state.aeLayers.some(layer => Number(layer.index) === Number(state.activeLayerIndex))) state.activeLayerIndex = null;
      renderAeLayers();
    });
  }
  function toggleSelect(id) { state.selected = state.selected.includes(id) ? state.selected.filter(x => x !== id) : state.selected.concat(id); }
  function onItemClick(event) {
    const id = event.currentTarget.getAttribute('data-id');
    if (state.shapeBuilder || event.ctrlKey || event.metaKey) toggleSelect(id);
    else if (!state.selected.includes(id)) state.selected = [id];
    render();
    if (state.shapeBuilder) {
      $('hint').textContent = state.selected.length >= 2
        ? 'Builder selection ready. Group the selected source paths; true curve-region merging is not implemented.'
        : 'Builder selection: click overlapping source paths, then group them in the Inspector.';
    }
  }
  function onItemPointer(event) {
    if (state.space) return;
    if (state.shapeBuilder) { event.stopPropagation(); return; }
    if (state.tool !== 'select' && state.tool !== 'rotate') return;
    event.stopPropagation();
    const id = event.currentTarget.getAttribute('data-id');
    if (!state.selected.includes(id)) state.selected = [id];
    snapState();
    state.drawing = { mode: state.tool === 'rotate' ? 'rotate' : 'move', id, start: point(event), before: JSON.stringify(state.items) };
    svg.setPointerCapture(event.pointerId); render();
  }
  function addItem(item) { snapState(); state.items.push(item); state.selected = [item.id]; render(); }
  function drawingStart(event) {
    if (event.button !== 0) return;
    if (state.space) {
      event.preventDefault();
      state.pan = { x: event.clientX, y: event.clientY, scrollLeft: $('stage').scrollLeft, scrollTop: $('stage').scrollTop };
      stage.classList.add('panning');
      stage.setPointerCapture(event.pointerId);
      return;
    }
    if (!svg.contains(event.target)) return;
    const p = point(event);
    if (state.tool === 'select' || state.tool === 'rotate' || state.tool === 'inspect') { state.selected = []; render(); return; }
    if (state.tool === 'pen') {
      if (event.detail > 1 && state.drawing && state.drawing.mode === 'pen') {
        finishPen(p);
        return;
      }
      if (!state.drawing || state.drawing.mode !== 'pen') state.drawing = { mode: 'pen', points: [], cursor: p };
      if (state.drawing.points.length > 2) {
        const first = state.drawing.points[0];
        const scale = svg.getBoundingClientRect().width / state.width || 1;
        if (Math.hypot(p.x - first.x, p.y - first.y) < 10 / scale) {
          finishPen(null, true);
          return;
        }
      }
      const prev = state.drawing.points[state.drawing.points.length - 1];
      const tangent = prev ? {x:p.x-prev.x,y:p.y-prev.y} : {x:0,y:0};
      state.drawing.points.push({x:p.x,y:p.y,inX:-tangent.x*.25,inY:-tangent.y*.25,outX:tangent.x*.25,outY:tangent.y*.25});
      state.drawing.cursor = p;
      stage.setPointerCapture(event.pointerId);
      renderPenPreview(); return;
    }
    if (state.tool === 'rect' || state.tool === 'ellipse' || state.tool === 'polygon') {
      state.drawing = { mode: 'primitive', tool: state.tool, start: p, end: p };
      stage.setPointerCapture(event.pointerId);
      renderPrimitivePreview();
    }
  }
  function drawingMove(event) {
    if (state.pan) {
      $('stage').scrollLeft = state.pan.scrollLeft - (event.clientX - state.pan.x);
      $('stage').scrollTop = state.pan.scrollTop - (event.clientY - state.pan.y);
      return;
    }
    if (!state.drawing) return;
    const p = point(event);
    if (state.drawing.mode === 'pen') {
      state.drawing.cursor = p;
      renderPenPreview();
      return;
    }
    if (state.drawing.mode === 'node' || state.drawing.mode === 'handle') {
      const item = state.items.find(i => i.id === state.drawing.id), node = item.points[state.drawing.index];
      if (state.drawing.mode === 'node') { node.x = p.x; node.y = p.y; }
      else if (state.drawing.handle === 0) { node.inX = p.x - node.x; node.inY = p.y - node.y; }
      else { node.outX = p.x - node.x; node.outY = p.y - node.y; }
      render(); return;
    }
    if (state.drawing.mode === 'move') {
      const dx = p.x - state.drawing.start.x, dy = p.y - state.drawing.start.y;
      const base = JSON.parse(state.drawing.before);
      state.items.forEach(item => { if (state.selected.includes(item.id)) {
        const original = base.find(b => b.id === item.id);
        item.points = original.points.map(n => Object.assign({}, n, { x: n.x + dx, y: n.y + dy }));
      }});
      render();
    } else if (state.drawing.mode === 'rotate') {
      const item = state.items.find(i => i.id === state.drawing.id), c = center(item);
      const a = Math.atan2(state.drawing.start.y - c.y, state.drawing.start.x - c.x);
      const b = Math.atan2(p.y - c.y, p.x - c.x);
      item.rotation = Math.round((b - a) * 180 / Math.PI);
      render();
    } else if (state.drawing.mode === 'primitive') {
      state.drawing.end = p;
      $('hint').textContent = `${Math.round(Math.abs(p.x-state.drawing.start.x))} × ${Math.round(Math.abs(p.y-state.drawing.start.y))} px`;
      renderPrimitivePreview();
    }
  }
  function drawingEnd(event) {
    if (state.pan) { state.pan = null; stage.classList.remove('panning'); return; }
    if (!state.drawing) return;
    if (event && event.type === 'pointercancel') {
      state.drawing = null;
      overlay.innerHTML = '';
      render();
      return;
    }
    if (state.drawing.mode === 'pen') return;
    const d = state.drawing;
    if (d.mode === 'primitive' && event) d.end = point(event);
    state.drawing = null;
    overlay.innerHTML = '';
    if (d.mode === 'primitive' && d.end && (Math.abs(d.end.x-d.start.x) > .5 || Math.abs(d.end.y-d.start.y) > .5)) {
      const shape = primitiveFromDrag(d.tool, d.start, d.end);
      addItem(makeItem(d.tool, shape.points, true, shape.name));
    } else if (d.mode === 'move' || d.mode === 'rotate' || d.mode === 'node' || d.mode === 'handle') {
      render();
    }
  }
  function renderPrimitivePreview() {
    overlay.innerHTML = '';
    if (!state.drawing || state.drawing.mode !== 'primitive') return;
    const shape = primitiveFromDrag(state.drawing.tool, state.drawing.start, state.drawing.end);
    const preview = svgEl('path', {
      d: pathString(shape.points, true),
      fill: $('fill').value,
      'fill-opacity': '.28',
      stroke: '#a69fff',
      'stroke-width': Math.max(2, Number($('strokeWidth').value) || 0),
      'stroke-dasharray': '5 3',
      'pointer-events': 'none'
    });
    overlay.appendChild(preview);
    shape.points.forEach(point => overlay.appendChild(svgEl('circle', {
      cx: point.x, cy: point.y, r: 3, fill: '#fff', stroke: '#685cff', 'stroke-width': 1.25, 'pointer-events': 'none'
    })));
  }
  function renderPenPreview() {
    overlay.innerHTML = '';
    if (state.drawing && state.drawing.mode === 'pen') {
      const previewPoints = state.drawing.points.slice();
      if (state.drawing.cursor && previewPoints.length) {
        const last = previewPoints[previewPoints.length - 1];
        previewPoints[previewPoints.length - 1] = Object.assign({}, last, {
          outX: state.drawing.cursor.x - last.x,
          outY: state.drawing.cursor.y - last.y
        });
      }
      overlay.appendChild(svgEl('path',{d:pathString(previewPoints,false),fill:'none',stroke:'#857aff','stroke-width':2,'stroke-dasharray':'4 3','pointer-events':'none'}));
      if (previewPoints.length > 1 && state.drawing.cursor) {
        overlay.appendChild(svgEl('line',{x1:previewPoints[previewPoints.length-1].x,y1:previewPoints[previewPoints.length-1].y,
          x2:state.drawing.cursor.x,y2:state.drawing.cursor.y,stroke:'#a69fff','stroke-width':1.5,'stroke-dasharray':'3 3','pointer-events':'none'}));
      }
      state.drawing.points.forEach(p=>overlay.appendChild(svgEl('circle',{cx:p.x,cy:p.y,r:3,fill:'#fff',stroke:'#685cff','pointer-events':'none'})));
    }
  }
  function finishPen(cursor, closePath) {
    if (!state.drawing || state.drawing.mode !== 'pen' || state.drawing.points.length < 2) return;
    const points = state.drawing.points;
    const closed = !!closePath && points.length > 2;
    state.drawing = null; overlay.innerHTML = '';
    addItem(makeItem('path', points, closed, closed ? 'Closed Pen Path' : 'Pen Path'));
  }
  function setTool(tool) {
    if (state.drawing && state.drawing.mode === 'pen') {
      if (state.drawing.points.length >= 2) finishPen();
      else { state.drawing = null; overlay.innerHTML = ''; }
    }
    state.shapeBuilder = false;
    $('shapeBuilder').classList.remove('active');
    $('shapeBuilder').setAttribute('aria-pressed', 'false');
    state.tool = tool;
    document.querySelectorAll('[data-tool]').forEach(b => {
      const active = b.dataset.tool === tool;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    setView('editor');
    $('hint').textContent = tool === 'pen' ? 'Click to add points; press Enter or double-click to finish.' : `${tool} tool active.`;
  }
  function sizeArtboard() {
    const availableWidth = Math.max(1, stage.clientWidth - 37);
    const availableHeight = Math.max(1, stage.clientHeight - 27);
    if (availableWidth <= 1 || availableHeight <= 1) return;
    const size = geometry.fitSize(state.width, state.height, availableWidth, availableHeight, state.zoom);
    state.fitWidth = size.fitWidth;
    state.fitHeight = size.fitHeight;
    svg.style.width = `${Math.max(1, size.width)}px`;
    svg.style.height = `${Math.max(1, size.height)}px`;
    $('zoomLabel').textContent = `${Math.round(state.zoom * 100)}%`;
  }
  function zoomBy(factor) {
    state.zoom = Math.max(.2, Math.min(4, state.zoom * factor));
    sizeArtboard();
  }
  function fitArtboard() {
    state.zoom = 1;
    sizeArtboard();
    stage.scrollLeft = 0;
    stage.scrollTop = 0;
  }
  function syncCompInfo() {
    if (!cs) {
      setHostStatus(false, 'Open this panel inside After Effects to connect the host bridge.');
      return;
    }
    callHost('VF_getCompInfo', undefined, result => {
      if (result.error) {
        if (result.error.indexOf('Select an active composition') !== -1) {
          state.comp = 'No active composition'; state.compId = null; state.aeLayers = [];
          render(); renderAeLayers();
        }
        setHostStatus(true, result.error);
        setStatus(result.error, 'error');
        return;
      }
      setHostStatus(true);
      applyCompInfo(result);
      addSwatch(result.background || '#ffffff');
      refreshLayers();
    });
  }
  function syncAE() {
    if (!state.items.length) { $('syncStatus').textContent = 'Add artwork before syncing.'; return; }
    if (!cs) { $('syncStatus').textContent = 'Open this panel inside After Effects to sync.'; return; }
    const payload = JSON.stringify({ width: state.width, height: state.height, mode: $('syncMode').value,
      flatten: $('flatten').checked, preserveHierarchy: $('preserveHierarchy').checked, items: state.items });
    $('sendAE').disabled = true; $('syncStatus').textContent = 'Sending vector data to After Effects…';
    try {
      cs.evalScript(`VF_sync(${JSON.stringify(payload)})`, result => {
        $('sendAE').disabled = false;
        const invalidResponse = !result || result === 'EvalScript error.';
        const message = invalidResponse ? (result || 'After Effects returned no response.') : result;
        $('syncStatus').textContent = message;
        const failed = invalidResponse || /error|select an active|no vector artwork|not enabled/i.test(message);
        $('syncStatus').classList.toggle('error', failed);
        $('syncStatus').classList.toggle('success', !failed);
        if (!failed) refreshLayers();
      });
    } catch (error) {
      $('sendAE').disabled = false;
      $('syncStatus').textContent = `Could not call After Effects: ${error.message}`;
      $('syncStatus').classList.add('error');
      $('syncStatus').classList.remove('success');
    }
  }
  function importAE() {
    $('importAE').disabled = true;
    setStatus('Reading selected shape layers…');
    callHost('VF_importSelected', undefined, data => {
      $('importAE').disabled = false;
      if (data.error) { setStatus(data.error, 'error'); return; }
      if (!Array.isArray(data.items) || !data.items.length) {
        setStatus((data.warnings || []).join(' · ') || 'No supported shape paths found.', 'error');
        return;
      }
      snapState(); state.items = state.items.concat(data.items); state.selected = data.items.map(item => item.id); render();
      setStatus(`Imported ${data.items.length} path(s). ${(data.warnings || []).join(' · ')}`, data.warnings && data.warnings.length ? 'error' : 'success');
    });
  }
  function addSwatch(color) {
    if (!state.swatches.includes(color)) state.swatches.push(color);
    persistSwatches();
    renderSwatches();
  }
  function persistSwatches() {
    try { localStorage.setItem('vectorforge-swatches-v1', JSON.stringify(state.swatches)); }
    catch (e) { $('syncStatus').textContent = `Could not persist swatches: ${e.message}`; }
  }
  function loadSwatches() {
    try {
      const saved = JSON.parse(localStorage.getItem('vectorforge-swatches-v1') || '[]');
      if (Array.isArray(saved)) state.swatches = saved.filter(color => /^#[0-9a-f]{6}$/i.test(color));
    } catch (e) { $('syncStatus').textContent = `Could not load saved swatches: ${e.message}`; }
  }
  function renderSwatches() {
    const box = $('swatches'); box.innerHTML = '';
    state.swatches.forEach((color, index) => {
      const b = document.createElement('button'); b.className = 'swatch'; b.style.background = color; b.title = color;
      b.onclick = () => { $('fill').value = color; applyAppearance(); };
      b.oncontextmenu = event => { event.preventDefault(); state.swatches.splice(index,1); persistSwatches(); renderSwatches(); };
      box.appendChild(b);
    });
  }
  function applyAppearance() {
    if (!state.selected.length) return;
    snapState();
    state.items.filter(i=>state.selected.includes(i.id)).forEach(item => {
      item.fill=$('fill').value; item.stroke=$('stroke').value; item.strokeWidth=Number($('strokeWidth').value)||0;
      item.opacity=(Number($('opacity').value)||0)/100; item.fillType=$('fillType').value; item.gradientEnd=$('gradientEnd').value;
    }); render();
  }
  function pathfinder(operation) {
    const chosen = state.items.filter(i=>state.selected.includes(i.id));
    if (chosen.length < 2) { $('syncStatus').textContent = 'Select two or more objects for Pathfinder.'; return; }
    if (operation === 'unite' || operation === 'merge') {
      snapState();
      chosen.slice(1).forEach(item=>{item.parent=chosen[0].id;item.group=chosen[0].name;});
      $('hint').textContent = 'Grouped as a compound-operation source; exact path union is deferred to the geometry-kernel adapter.';
      render(); return;
    }
    $('hint').textContent = `${operation} queued for geometry kernel; source shapes are preserved in this starter.`;
  }
  function createComposition(data) {
    if (state.creatingComp) return;
    const name = String(data.name || '').trim();
    const width = Number(data.width), height = Number(data.height), frameRate = Number(data.frameRate), duration = Number(data.duration);
    if (!name || name.length > 64 || !Number.isInteger(width) || !Number.isInteger(height) ||
        width < 16 || height < 16 || width > 30000 || height > 30000 ||
        !Number.isFinite(frameRate) || frameRate < 1 || frameRate > 120 ||
        !Number.isFinite(duration) || duration < 0.1 || duration > 10800) {
      setStatus('Check the composition name, dimensions, frame rate, and duration.', 'error');
      return;
    }
    if (!cs) {
      state.width = width; state.height = height; state.fps = frameRate; state.comp = name; state.compId = null;
      state.items = []; state.selected = []; state.undo = []; state.redo = [];
      render(); saveRecent(); setView('editor');
      setStatus('Local preview only. Open this panel in After Effects to create the composition.', 'error');
      return;
    }
    state.creatingComp = true;
    document.querySelectorAll('[data-preset]').forEach(button => { button.disabled = true; });
    $('createCompSubmit').disabled = true;
    callHost('VF_createComp', { name, width, height, frameRate, duration }, result => {
      state.creatingComp = false;
      document.querySelectorAll('[data-preset]').forEach(button => { button.disabled = false; });
      $('createCompSubmit').disabled = false;
      if (result.error || result.success !== true) {
        setStatus(result.error || 'After Effects did not confirm composition creation.', 'error');
        return;
      }
      const comp = result.comp || result;
      if (!applyCompInfo(comp)) return;
      state.items = []; state.selected = []; state.undo = []; state.redo = [];
      render(); setView('editor'); refreshLayers();
      $('customCompForm').hidden = true; $('customCompToggle').setAttribute('aria-expanded', 'false');
      setStatus(result.warning || result.message || `Created ${comp.name}.`, result.warning || !result.viewerOpened ? 'error' : 'success');
    });
  }
  function createPreset(name) {
    const presets = {
      square: { name: 'VectorForge Square', width: 1080, height: 1080, frameRate: 30, duration: 10 },
      landscape: { name: 'VectorForge Landscape', width: 1920, height: 1080, frameRate: 30, duration: 10 },
      portrait: { name: 'VectorForge Portrait', width: 1080, height: 1920, frameRate: 30, duration: 10 },
      uhd: { name: 'VectorForge UHD', width: 3840, height: 2160, frameRate: 30, duration: 10 }
    };
    const preset = presets[name];
    if (!preset) { setStatus('Unknown composition preset.', 'error'); return; }
    createComposition(preset);
  }
  function finishLayerAction(result, fallback) {
    if (result && result.cancelled) return;
    if (!result || result.error || result.success !== true) {
      setStatus(result && result.error ? result.error : 'After Effects did not confirm the requested action.', 'error');
      return;
    }
    if (result.layer && result.layer.index) state.activeLayerIndex = Number(result.layer.index);
    setStatus(result.message || fallback || 'After Effects action completed.', 'success');
    syncCompInfo();
  }
  function createShapeLayer() {
    callHost('VF_createShapeLayer', {
      kind: 'rectangle', width: 320, height: 180, fill: $('fill').value, name: 'VectorForge Rectangle'
    }, result => finishLayerAction(result, 'Created an AE shape layer.'));
  }
  function createTextLayer() {
    const text = $('textContent').value.trim();
    const fontSize = Number($('textSize').value);
    if (!text || text.length > 500 || !Number.isFinite(fontSize) || fontSize < 1 || fontSize > 1296) {
      setStatus('Enter text (up to 500 characters) and a font size from 1 to 1296.', 'error');
      return;
    }
    callHost('VF_createTextLayer', { text, fontSize, fill: $('fill').value }, result => {
      if (result.error) { setStatus(result.error, 'error'); return; }
      $('textContent').value = '';
      finishLayerAction(result, 'Created an AE text layer.');
    });
  }
  function selectedAeLayer() {
    const layer = state.aeLayers.find(item => Number(item.index) === Number(state.activeLayerIndex));
    if (!layer) setStatus('Select a layer in the Layers tab first.', 'error');
    return layer;
  }
  function renameAeLayer() {
    const layer = selectedAeLayer(); if (!layer) return;
    const name = window.prompt('New layer name', layer.name || '');
    if (name === null) return;
    if (!name.trim() || name.trim().length > 128) { setStatus('Layer name must be between 1 and 128 characters.', 'error'); return; }
    callHost('VF_renameLayer', { index: layer.index, name: name.trim() }, result => finishLayerAction(result));
  }
  function deleteAeLayer() {
    const layer = selectedAeLayer(); if (!layer) return;
    if (!window.confirm(`Delete "${layer.name}" from the active composition? This can be undone in After Effects.`)) return;
    callHost('VF_deleteLayer', { index: layer.index }, result => {
      if (!result.error) state.activeLayerIndex = null;
      finishLayerAction(result);
    });
  }
  function toggleAeLayer(action) {
    const layer = selectedAeLayer(); if (!layer) return;
    callHost('VF_toggleLayer', { index: layer.index, action }, result => finishLayerAction(result));
  }
  function applyAeTransform() {
    const layer = selectedAeLayer(); if (!layer) return;
    const ids = ['layerPositionX', 'layerPositionY', 'layerScaleX', 'layerScaleY', 'layerRotation', 'layerOpacity'];
    const values = ids.map(id => Number($(id).value));
    if (ids.some((id, index) => !$(id).value.trim() || !Number.isFinite(values[index]))) {
      setStatus('Select a static 2D layer so its transform values can be read first.', 'error');
      return;
    }
    callHost('VF_setLayerTransform', {
      index: layer.index,
      position: [values[0], values[1]],
      scale: [values[2], values[3]],
      rotation: values[4],
      opacity: values[5]
    }, result => finishLayerAction(result));
  }
  function runSearch() {
    const query = $('searchInput').value.trim().toLowerCase();
    const candidates = Array.prototype.slice.call(document.querySelectorAll('.start-action, .preset-tile, .guide-link'));
    const guides = Array.prototype.slice.call(document.querySelectorAll('.learn-guide'));
    candidates.concat(guides).forEach(item => { item.hidden = false; });
    if (!query) { setView('home'); return; }
    const tools = Array.prototype.slice.call(document.querySelectorAll('.rail-tool[data-tool], #textTool, #shapeBuilder'));
    const tool = tools.find(button => button.textContent.toLowerCase().indexOf(query) !== -1);
    if (tool) {
      if (tool.id === 'textTool') $('textTool').click();
      else if (tool.id === 'shapeBuilder') $('shapeBuilder').click();
      else setTool(tool.dataset.tool);
      return;
    }
    const matchingGuides = guides.filter(guide => guide.textContent.toLowerCase().indexOf(query) !== -1);
    if (matchingGuides.length) {
      setView('learn');
      guides.forEach(guide => { guide.hidden = matchingGuides.indexOf(guide) === -1; });
      return;
    }
    setView('home');
    const matches = candidates.filter(item => item.textContent.toLowerCase().indexOf(query) !== -1);
    candidates.forEach(item => { item.hidden = matches.length > 0 && matches.indexOf(item) === -1; });
    setStatus(matches.length ? `${matches.length} matching action${matches.length === 1 ? '' : 's'}.` : `No tools or guides match "${query}".`, matches.length ? 'success' : 'error');
  }
  document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
  stage.addEventListener('pointerdown',drawingStart); stage.addEventListener('pointermove',drawingMove);
  stage.addEventListener('pointerup',drawingEnd); stage.addEventListener('pointercancel',drawingEnd);
  svg.addEventListener('dblclick',finishPen);
  document.querySelectorAll('[data-op]').forEach(b=>b.onclick=()=>pathfinder(b.dataset.op));
  $('shapeBuilder').onclick=()=>{
    state.shapeBuilder=!state.shapeBuilder;
    if(state.shapeBuilder){state.tool='select';document.querySelectorAll('[data-tool]').forEach(button=>{const active=button.dataset.tool==='select';button.classList.toggle('active',active);button.setAttribute('aria-pressed',active?'true':'false');});}
    $('shapeBuilder').classList.toggle('active',state.shapeBuilder);
    $('shapeBuilder').setAttribute('aria-pressed',state.shapeBuilder?'true':'false');
    $('hint').textContent=state.shapeBuilder?'Builder selection: click source paths, then group them in the Inspector.':'Shape Builder selection off.';
    render();
  };
  document.querySelectorAll('[data-action="groupSelected"]').forEach(button=>button.addEventListener('click',()=>{
    if(state.selected.length<2){setStatus('Select at least two canvas items to group them.', 'error');return;}
    snapState(); const parent=state.items.find(i=>i.id===state.selected[0]);
    state.items.filter(i=>state.selected.includes(i.id)&&i.id!==parent.id).forEach(i=>{i.parent=parent.id;i.group=parent.name;});
    setStatus(`Grouped ${state.selected.length} canvas items under "${parent.name}".`, 'success');
    render();
  }));
  $('undo').onclick=undo; $('redo').onclick=redo; $('sendAE').onclick=syncAE; $('importAE').onclick=importAE; $('refreshComp').onclick=syncCompInfo;
  $('fit').onclick=fitArtboard;
  $('workspaceSwitch').addEventListener('change',event=>setView(event.target.value));
  document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',event=>{event.preventDefault();setView(button.dataset.view);}));
  $('goLearn').onclick=()=>setView('learn');
  $('createCompositionBtn').onclick=()=>{ $('customCompForm').hidden=false; $('customCompToggle').setAttribute('aria-expanded','true'); $('compNameInput').focus(); };
  $('customCompToggle').onclick=()=>{
    const form=$('customCompForm');form.hidden=!form.hidden;
    $('customCompToggle').setAttribute('aria-expanded',form.hidden?'false':'true');
    if(!form.hidden)$('compNameInput').focus();
  };
  $('cancelCompForm').onclick=()=>{$('customCompForm').hidden=true;$('customCompToggle').setAttribute('aria-expanded','false');};
  $('customCompForm').addEventListener('submit',event=>{
    event.preventDefault();
    createComposition({name:$('compNameInput').value,width:$('compWidthInput').value,height:$('compHeightInput').value,
      frameRate:$('compFpsInput').value,duration:$('compDurationInput').value});
  });
  document.querySelectorAll('[data-preset]').forEach(button=>button.addEventListener('click',()=>createPreset(button.dataset.preset)));
  $('openProjectBtn').onclick=()=>callHost('VF_openProject',undefined,result=>{
    if(result.cancelled)return;
    if(result.error){setStatus(result.error,'error');return;}
    syncCompInfo();setView('editor');setStatus(result.message||'Project opened.','success');
  });
  $('importMediaBtn').onclick=()=>callHost('VF_importAsset',undefined,result=>finishLayerAction(result,'Imported footage into the project.'));
  $('refreshHome').onclick=syncCompInfo;
  $('refreshLayers').onclick=refreshLayers;
  $('centerLayers').onclick=()=>callHost('VF_alignSelected',{alignment:'center'},result=>finishLayerAction(result,'Centered selected layer anchors.'));
  $('duplicateLayer').onclick=()=>{const layer=selectedAeLayer();if(layer)callHost('VF_duplicateLayer',{index:layer.index},result=>finishLayerAction(result));};
  $('applyAeTransform').onclick=applyAeTransform;
  $('addAeShape').onclick=createShapeLayer;
  $('textTool').onclick=()=>{$('tabProperties').click();setView('editor');$('textContent').focus();$('hint').textContent='Enter text in Properties, then choose Add text to create an AE text layer.';};
  $('addTextLayer').onclick=createTextLayer;
  $('renameLayer').onclick=renameAeLayer;
  $('deleteLayer').onclick=deleteAeLayer;
  $('toggleLayer').onclick=()=>toggleAeLayer('visibility');
  $('lockLayer').onclick=()=>toggleAeLayer('lock');
  $('searchInput').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();runSearch();}});
  $('searchInput').addEventListener('input',event=>{if(!event.target.value.trim())runSearch();});
  document.addEventListener('keydown',event=>{
    if(event.key==='/'&&!event.ctrlKey&&!event.metaKey&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){
      event.preventDefault();$('searchInput').focus();
    }
  });
  document.querySelectorAll('[data-guide]').forEach(button=>button.addEventListener('click',()=>{
    const guide=$(`guide-${button.dataset.guide}`);
    document.querySelectorAll('.learn-guide').forEach(item=>{item.hidden=false;});
    setView('learn');
    if(guide)guide.scrollIntoView({block:'start',behavior:'smooth'});
  }));
  document.querySelectorAll('[data-inspector]').forEach(button=>button.addEventListener('click',()=>{
    document.querySelectorAll('[data-inspector]').forEach(tab=>{
      const active=tab===button;tab.classList.toggle('selected',active);tab.setAttribute('aria-selected',active?'true':'false');
    });
    document.querySelectorAll('.inspector-panel').forEach(panel=>{panel.hidden=panel.id!==button.getAttribute('aria-controls');});
  }));
  ['fill','stroke','strokeWidth','opacity','fillType','gradientEnd'].forEach(id=>$(id).addEventListener('change',applyAppearance));
  $('rotation').addEventListener('change',()=>{if(!state.selected.length)return;snapState();state.items.filter(i=>state.selected.includes(i.id)).forEach(i=>i.rotation=Number($('rotation').value)||0);render();});
  $('addSwatch').onclick=()=>addSwatch($('fill').value);
  $('exportSwatches').onclick=()=>{const blob=new Blob([JSON.stringify({swatches:state.swatches},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='vectorforge-swatches.json';a.click();URL.revokeObjectURL(a.href);};
  $('importSwatches').onclick=()=>$('swatchFile').click();
  $('swatchFile').onchange=event=>{const file=event.target.files[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const data=JSON.parse(reader.result);(data.swatches||[]).forEach(addSwatch);}catch(e){$('syncStatus').textContent=`Invalid swatch file: ${e.message}`;}};reader.readAsText(file);};
  $('importVectorCraft').onclick=()=>$('vectorCraftFile').click();
  $('vectorCraftFile').onchange=event=>{
    const file=event.target.files[0];if(!file)return;
    const reader=new FileReader();
    reader.onload=()=>{
      try {
        if (/\.svg$/i.test(file.name)) importSvg(reader.result);
        else importVectorCraftJson(JSON.parse(reader.result));
      } catch (e) { $('syncStatus').textContent=`Could not import ${file.name}: ${e.message}`; }
    };
    reader.readAsText(file);
  };
  function rgbHex(color) {
    if (!color || typeof color.r !== 'number') return '#6c63ff';
    const channel=value=>Math.round(Math.max(0,Math.min(1,value))*255).toString(16).padStart(2,'0');
    return `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
  }
  function importVectorCraftJson(data) {
    const artboard=data.document&&data.document.artboards&&data.document.artboards[0];
    if (artboard) {
      state.width=Number(artboard.rect.x1-artboard.rect.x0)||1080;
      state.height=Number(artboard.rect.y1-artboard.rect.y0)||1080;
      state.comp=artboard.name||data.document.title||'VectorCraft';
    }
    const items=[];
    function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (node.kind && node.kind.type==='path' && node.kind.path) {
        const sub=node.kind.path.subpaths&&node.kind.path.subpaths[0];
        if (sub&&Array.isArray(sub.anchors)&&sub.anchors.length) {
          const points=sub.anchors.map(anchor=>{
            const p=anchor.p||[0,0], inValue=anchor.in||[0,0], outValue=anchor.out||[0,0];
            return {x:Number(p[0]),y:Number(p[1]),inX:Number(inValue[0])||0,inY:Number(inValue[1])||0,outX:Number(outValue[0])||0,outY:Number(outValue[1])||0};
          });
          let fill='#6c63ff', gradientEnd='#44278f', fillType='solid', gradientStops=[];
          let stroke='#20202a', strokeWidth=0, opacity=1;
          const appearance=node.appearance&&node.appearance.items||[];
          appearance.forEach(entry=>{
            if (entry.kind==='fill'&&entry.paint) {
              if (entry.paint.type==='solid') fill=rgbHex(entry.paint.color);
              if (entry.paint.type==='gradient'&&entry.paint.gradient) {
                fillType=entry.paint.gradient.kind==='Radial'?'radial':'linear';
                gradientStops=(entry.paint.gradient.stops||[]).map(stop=>({offset:Number(stop.offset)||0,color:rgbHex(stop.color)}));
                fill=gradientStops[0]?gradientStops[0].color:'#6c63ff';
                gradientEnd=gradientStops.length>1?gradientStops[gradientStops.length-1].color:fill;
              }
            }
            if (entry.kind==='stroke'&&entry.paint) {
              stroke=entry.paint.type==='solid'?rgbHex(entry.paint.color):'#20202a';
              strokeWidth=Number(entry.width)||0;
            }
          });
          items.push({id:`vc-import-${items.length}-${Date.now()}`,name:node.name||'VectorCraft Path',kind:'path',points,closed:!!sub.closed,
            fill,stroke,strokeWidth,opacity,fillType,gradientEnd,gradientStops,rotation:0,parent:null,group:null});
        }
      }
      Object.keys(node).forEach(key=>{
        const value=node[key];
        if (Array.isArray(value)) value.forEach(walk);
        else if (value&&typeof value==='object') walk(value);
      });
    }
    if (data.document&&data.document.layers) data.document.layers.forEach(walk);
    if (!items.length) throw new Error('No supported VectorCraft paths found.');
    snapState(); state.items=items; state.selected=items.map(item=>item.id); render();
    $('syncStatus').textContent=`Imported ${items.length} VectorCraft path(s).`;
  }
  function importSvg(source) {
    const doc=new DOMParser().parseFromString(source,'image/svg+xml');
    if (doc.querySelector('parsererror')) throw new Error('Invalid SVG markup.');
    const view=doc.documentElement.getAttribute('viewBox');
    if (view) {
      const parts=view.trim().split(/\s+/).map(Number);
      state.width=parts[2]||state.width; state.height=parts[3]||state.height;
    }
    const items=[];
    let skippedPaths=0;
    doc.querySelectorAll('polygon,polyline,path,rect,ellipse,circle').forEach((shape,index)=>{
      if (shape.tagName==='path') { skippedPaths++; return; }
      let points=[];
      if (shape.tagName==='polygon'||shape.tagName==='polyline') {
        const coords=(shape.getAttribute('points')||'').trim().split(/[\s,]+/).map(Number);
        for(let i=0;i+1<coords.length;i+=2)points.push({x:coords[i],y:coords[i+1],inX:0,inY:0,outX:0,outY:0});
      } else if (shape.tagName==='rect') {
        const x=Number(shape.getAttribute('x'))||0,y=Number(shape.getAttribute('y'))||0,w=Number(shape.getAttribute('width'))||0,h=Number(shape.getAttribute('height'))||0;
        points=roundedRect(x,y,w,h,Number(shape.getAttribute('rx'))||0);
      } else if (shape.tagName==='circle'||shape.tagName==='ellipse') {
        const cx=Number(shape.getAttribute('cx'))||0,cy=Number(shape.getAttribute('cy'))||0;
        const rx=Number(shape.getAttribute('rx')||shape.getAttribute('r'))||0,ry=Number(shape.getAttribute('ry')||shape.getAttribute('r'))||rx;
        for(let i=0;i<32;i++){const angle=i*Math.PI*2/32;points.push({x:cx+Math.cos(angle)*rx,y:cy+Math.sin(angle)*ry,inX:0,inY:0,outX:0,outY:0});}
      }
      if (!points.length) return;
      const fill=shape.getAttribute('fill')||'#6c63ff';
      let gradientStops=[];
      if (/^url\(#/.test(fill)) {
        const id=fill.match(/url\(#([^)]+)\)/)[1];
        const gradient=doc.getElementById(id);
        if (gradient) gradientStops=Array.from(gradient.querySelectorAll('stop')).map(stop=>({
          offset:(parseFloat(stop.getAttribute('offset'))||0)/((stop.getAttribute('offset')||'').includes('%')?100:1),
          color:stop.getAttribute('stop-color')||'#6c63ff'
        }));
      }
      const rawOpacity=shape.getAttribute('opacity');
      const parsedOpacity=rawOpacity!==null&&rawOpacity.trim()!==''?Number(rawOpacity):NaN;
      const opacity=Number.isFinite(parsedOpacity)?parsedOpacity:1;
      items.push({id:`svg-import-${index}-${Date.now()}`,name:shape.getAttribute('data-name')||shape.getAttribute('id')||`SVG Shape ${index+1}`,
        kind:'path',points,closed:shape.tagName!=='polyline',fill:gradientStops[0]?gradientStops[0].color:fill,
        stroke:shape.getAttribute('stroke')||'none',strokeWidth:Number(shape.getAttribute('stroke-width'))||0,
        opacity,fillType:gradientStops.length?'linear':'solid',
        gradientEnd:gradientStops.length?gradientStops[gradientStops.length-1].color:fill,gradientStops,rotation:0,parent:null,group:null});
    });
    const skippedNote=skippedPaths>0?` Skipped ${skippedPaths} <path> element(s) (not supported yet).`:'';
    if (!items.length) throw new Error(`No supported SVG shapes found.${skippedNote}`);
    const titleElement=doc.querySelector('title');
    snapState(); state.items=items; state.selected=items.map(item=>item.id); state.comp=titleElement?titleElement.textContent:'Imported SVG'; render();
    $('syncStatus').textContent=`Imported ${items.length} SVG shape(s).${skippedNote}`;
  }
  svg.addEventListener('wheel',event=>{if(event.ctrlKey||event.metaKey||event.altKey){event.preventDefault();zoomBy(event.deltaY<0?1.1:.9);}}, {passive:false});
  window.addEventListener('keydown',event=>{
    const editing=/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if(event.code==='Space'&&!editing){state.space=true;stage.classList.add('space-ready');event.preventDefault();}
    if(!editing&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){event.preventDefault();event.shiftKey?redo():undo();}
    else if(!editing&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='y'){event.preventDefault();redo();}
    else if(event.key==='Enter'&&state.drawing&&state.drawing.mode==='pen')finishPen();
    else if(event.key==='Escape'){
      state.drawing=null;overlay.innerHTML='';
      if(!$('customCompForm').hidden){$('customCompForm').hidden=true;$('customCompToggle').setAttribute('aria-expanded','false');}
    }
    else if(!editing&&!event.ctrlKey&&!event.metaKey&&['v','a','p','m','l','r','t'].includes(event.key.toLowerCase())){
      const map={v:'select',a:'node',p:'pen',m:'rect',l:'ellipse',r:'rotate'};
      if(event.key.toLowerCase()==='t'){$('textTool').click();return;}
      setTool(map[event.key.toLowerCase()]);
    }
  });
  window.addEventListener('keyup',event=>{if(event.code==='Space'){state.space=false;stage.classList.remove('panning','space-ready');}});
  window.addEventListener('blur',()=>{state.space=false;stage.classList.remove('panning','space-ready');});
  window.addEventListener('resize',()=>window.requestAnimationFrame(sizeArtboard));
  loadSwatches(); renderSwatches(); renderRecent(); renderAeLayers(); render(); setHostStatus(!!cs); syncCompInfo();
})();
