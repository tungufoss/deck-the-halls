(() => {
  const preview = document.getElementById('gallery-preview');
  const caption = document.getElementById('gallery-caption');
  const prev = document.getElementById('gallery-prev');
  const next = document.getElementById('gallery-next');
  const zoom = document.getElementById('gallery-zoom');
  const dialog = document.getElementById('gallery-lightbox');
  const largePreview = document.getElementById('gallery-large-preview');
  const largeCaption = document.getElementById('gallery-large-caption');
  const largePrev = document.getElementById('gallery-lightbox-prev');
  const largeNext = document.getElementById('gallery-lightbox-next');
  if (!preview || !dialog) return;

  const colors = ['#007f91', '#527f00', '#bd176e', '#f28e2b', '#6353ae', '#b73f2e'];
  const data = window.communityGallerySubmissions || [];
  const titleCase = (text) => text.replace(/(^|-)([a-z])/g, (_, sep, letter) => (sep ? ' ' : '') + letter.toUpperCase());

  function layoutMetrics(submission, layout) {
    const byId = new Map(submission.segments.map((segment) => [segment.id, segment]));
    const intervals = new Map();
    const requiredIntervals = new Map();
    for (const pass of layout.passes || []) {
      const segment = byId.get(pass.segment);
      if (!segment || segment.target === 'connection') continue;
      if (!intervals.has(segment.id)) intervals.set(segment.id, []);
      intervals.get(segment.id).push([Math.min(pass.start, pass.end), Math.max(pass.start, pass.end)]);
      if (segment.target === 'required') {
        if (!requiredIntervals.has(segment.id)) requiredIntervals.set(segment.id, []);
        requiredIntervals.get(segment.id).push([Math.min(pass.start, pass.end), Math.max(pass.start, pass.end)]);
      }
    }
    let target = 0;
    let covered = 0;
    let requiredCovered = 0;
    let repeated = 0;
    for (const segment of submission.segments) {
      if (segment.target === 'connection') continue;
      target += segment.length;
      const spans = (intervals.get(segment.id) || []).sort((a, b) => a[0] - b[0]);
      let union = 0;
      let total = 0;
      let end = 0;
      for (const [start, stop] of spans) {
        total += stop - start;
        union += Math.max(0, stop - Math.max(start, end));
        end = Math.max(end, stop);
      }
      covered += union * segment.length;
      if (segment.target === 'required') {
        let requiredEnd = 0;
        for (const [start,stop] of (requiredIntervals.get(segment.id)||[]).sort((a,b)=>a[0]-b[0])) {
          requiredCovered += Math.max(0,stop-Math.max(start,requiredEnd))*segment.length;
          requiredEnd = Math.max(requiredEnd,stop);
        }
      }
      repeated += (total - union) * segment.length;
    }
    return {target, covered, requiredCovered, unlit: Math.max(0, target - covered), overlit: repeated};
  }

  function preferredLayout(submission) {
    const options = [
      ...(submission.baseline ? [{id: 'baseline', layout: submission.baseline}] : []),
      ...(submission.proposed ? [{id: 'proposed', layout: submission.proposed}] : []),
      ...(submission.alternatives || []),
    ];
    const preferredId = submission.preference?.choice || submission.preference?.layoutId || submission.preferredLayout;
    if (preferredId) {
      const preferred = options.find((option) => option.id === preferredId);
      if (preferred) return preferred;
    }
    return options.reduce((best, option) => {
      if (!best) return option;
      return layoutMetrics(submission, option.layout).requiredCovered > layoutMetrics(submission, best.layout).requiredCovered ? option : best;
    }, null);
  }

  function equipmentLabel(id) {
    return ({
      'one-dots200': '1 × Dots 200',
      'one-dots400': '1 × Dots 400',
      'two-dots200': '2 × Dots 200',
      'dots400-plus-dots200': '1 × Dots 400 + 1 × Dots 200',
      'two-dots400': '2 × Dots 400',
      'three-dots400': '3 × Dots 400',
    })[id] || titleCase(id || 'Recorded layout');
  }

  const entries = data.map(({file, data: submission}) => {
    const stem = file.replace(/\.json$/i, '');
    const separator = stem.indexOf('-');
    const username = separator < 0 ? stem : stem.slice(0, separator);
    const title = titleCase(separator < 0 ? stem : stem.slice(separator + 1));
    const choice = preferredLayout(submission);
    const entry = {file,username: '@' + username, title, status: submission.status, submission, choice};
    if (file === 'tungufoss-living-room.json' && window.twinklyPlan && window.frameCoverage && window.renderWindowMapSVG) {
      const nativeScenario = window.twinklyPlan.scenarios.find(s => Number(s.sets) === Number(window.twinklyPlan.defaultSets));
      if (nativeScenario) entry.native = {scenario:nativeScenario,metrics:window.frameCoverage(window.twinklyPlan,nativeScenario),equipment:'3 × Dots 400'};
    }
    return entry;
  }).filter((entry) => entry.choice);

  let index = 0;

  function pointMap(submission) {
    const vertices = new Map(submission.vertices.map((vertex) => [vertex.id, vertex]));
    const xs = [...vertices.values()].map((vertex) => vertex.x);
    const ys = [...vertices.values()].map((vertex) => vertex.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const width = 760, height = 180, pad = 18;
    const scale = Math.min((width - pad * 2) / Math.max(maxX - minX, 1), (height - pad * 2) / Math.max(maxY - minY, 1));
    const offsetX = (width - (maxX - minX) * scale) / 2;
    const offsetY = (height - (maxY - minY) * scale) / 2;
    return {
      vertices,
      map: (vertex) => ({x: offsetX + (vertex.x - minX) * scale, y: offsetY + (vertex.y - minY) * scale}),
    };
  }

  function svgElement(tag, attributes) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
    return element;
  }

  function draw(svg, entry) {
    if (!svg || !entry) return;
    if (entry.native) {
      const nativeSvg = window.renderWindowMapSVG(entry.native.scenario,760,{showCornerLabel:true,showRoomFeatures:true,showWindowNames:false});
      svg.setAttribute('viewBox',nativeSvg.viewBox);
      svg.replaceChildren();
      svg.innerHTML = nativeSvg.body;
      svg.setAttribute('aria-label',`${entry.title} preferred layout, drawn from the installation guide plan`);
      return;
    }
    const {submission, choice} = entry;
    const {vertices, map} = pointMap(submission);
    const segments = new Map(submission.segments.map((segment) => [segment.id, segment]));
    const ys = [...vertices.values()].map(v => v.y);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const passes = choice.layout.passes || [];
    const roomAnnotations = window.getRoomAnnotations?.(submission,{showWindowNames:false}) || [];
    const slidingDoors = (submission.labels || []).filter(item => /^(sliding door|sliding glass door)$/i.test(item.text));
    svg.setAttribute('viewBox', '0 0 760 180');
    svg.replaceChildren();
    for (const [left,right] of submission.paneFaces || []) {
      const p1 = map({x:left,y:minY}), p2 = map({x:right,y:maxY});
      svg.append(svgElement('rect', {x:p1.x,y:p1.y,width:p2.x-p1.x,height:p2.y-p1.y,fill:'#eaf6f5',stroke:'#8c8d9a','stroke-width':4.5}));
    }
    for (const segment of submission.segments) {
      if (segment.target === 'connection') continue;
      const a = vertices.get(segment.from), b = vertices.get(segment.to);
      if (!a || !b) continue;
      const p1 = map(a), p2 = map(b);
      svg.append(svgElement('line', {x1:p1.x,y1:p1.y,x2:p2.x,y2:p2.y,stroke:'#8c8d9a','stroke-width':4,'stroke-linecap':'square'}));
    }
    for (const annotation of roomAnnotations.filter(item => item.type==='corner')) {
      const top = map({x:annotation.x,y:minY});
      const bottom = map({x:annotation.x,y:maxY});
      svg.append(svgElement('line', {x1:top.x,y1:top.y,x2:bottom.x,y2:bottom.y,stroke:'#6d6475','stroke-width':1.5,'stroke-dasharray':'4 4'}));
      const label = svgElement('text', {x:top.x-5,y:(top.y+bottom.y)/2,'fill':'#55545f','font-size':10,'font-family':'system-ui,sans-serif','text-anchor':'middle',transform:`rotate(-90 ${top.x-5} ${(top.y+bottom.y)/2})`});
      label.textContent = annotation.text;
      svg.append(label);
    }
    const strandColors = new Map();
    const strandLeadsDrawn = new Set();
    for (const pass of passes) {
      const segment = segments.get(pass.segment);
      if (!segment || segment.target === 'connection') continue;
      const a = vertices.get(segment.from), b = vertices.get(segment.to);
      if (!a || !b) continue;
      if (!strandColors.has(pass.strand)) strandColors.set(pass.strand, colors[strandColors.size % colors.length]);
      const splitter = vertices.get(choice.layout.strandSplitters?.[pass.strand]);
      const socketName = choice.layout.strandSockets?.[pass.strand];
      const socketIndex = Number.parseInt(String(socketName || '').replace(/^S/i, ''), 10) - 1;
      const outlet = submission.outlets?.[socketIndex];
      const socket = outlet && vertices.get(outlet.vertex);
      const leadKey = `${socketName}:${choice.layout.strandSplitters?.[pass.strand]}`;
      if (splitter && socket && !strandLeadsDrawn.has(leadKey)) {
        svg.append(svgElement('line', {x1:map(socket).x,y1:map(socket).y,x2:map(splitter).x,y2:map(splitter).y,stroke:'#6d6475','stroke-width':2.4,'stroke-dasharray':'5 4','stroke-linecap':'round'}));
        strandLeadsDrawn.add(leadKey);
      }
      if (splitter && pass === passes.find(candidate => candidate.strand === pass.strand)) {
        const start = {x:a.x+(b.x-a.x)*pass.start,y:a.y+(b.y-a.y)*pass.start};
        if (Math.hypot(start.x-splitter.x,start.y-splitter.y) > .01) {
          const from = map(splitter), to = map(start);
          svg.append(svgElement('line', {x1:from.x,y1:from.y,x2:to.x,y2:to.y,stroke:'#6d6475','stroke-width':2.4,'stroke-dasharray':'5 4','stroke-linecap':'round'}));
        }
      }
      const doorBottom = Math.abs(a.y-maxY)<0.01 && Math.abs(b.y-maxY)<0.01 && slidingDoors.some(door => {
        const face = (submission.paneFaces || []).find(([left,right]) => door.x >= left && door.x <= right);
        return face && Math.max(Math.min(a.x,b.x),face[0]) < Math.min(Math.max(a.x,b.x),face[1]);
      });
      if (doorBottom) continue;
      const p1 = map({x:a.x+(b.x-a.x)*pass.start,y:a.y+(b.y-a.y)*pass.start});
      const p2 = map({x:a.x+(b.x-a.x)*pass.end,y:a.y+(b.y-a.y)*pass.end});
      const internalVertical = Math.abs(a.x-b.x)<.001 && (submission.paneFaces || []).some(([left,right]) => a.x>left+.001 && a.x<right-.001);
      const internalHorizontal = Math.abs(a.y-b.y)<.001 && a.y>minY+.001 && a.y<maxY-.001;
      const offsets = internalVertical ? [-3,3].map(dx=>[dx,0]) : internalHorizontal ? [[0,-3],[0,3]] : [[0,0]];
      for (const [dx,dy] of offsets) svg.append(svgElement('line', {x1:p1.x+dx,y1:p1.y+dy,x2:p2.x+dx,y2:p2.y+dy,stroke:strandColors.get(pass.strand),'stroke-width':2.5,'stroke-linecap':'round'}));
    }
    for (const annotation of roomAnnotations.filter(item=>item.type==='door')) {
      const point=map(annotation);
      const label=svgElement('text',{x:point.x,y:point.y,fill:'#55545f','font-size':10,'font-family':'system-ui,sans-serif','text-anchor':'middle'});
      label.textContent=annotation.text;
      svg.append(label);
    }
    for (const annotation of roomAnnotations.filter(item=>item.type==='opening-sash')) {
      const topLeft=map({x:annotation.left,y:annotation.top}),bottomRight=map({x:annotation.right,y:annotation.bottom});
      const marker=svgElement('rect',{x:topLeft.x,y:topLeft.y,width:bottomRight.x-topLeft.x,height:bottomRight.y-topLeft.y,fill:'none',stroke:'#d61f69','stroke-width':1.6});
      svg.append(marker);
      const center=map(annotation);
      svg.append(svgElement('path',{d:`M${center.x-3} ${center.y-3}l6 6m0-6l-6 6`,fill:'none',stroke:'#d61f69','stroke-width':1.5}));
      const label=svgElement('text',{x:center.x,y:center.y+13,fill:'#d61f69','font-size':8,'font-family':'system-ui,sans-serif','text-anchor':'middle'});
      label.textContent='Opening sash';
      svg.append(label);
    }
    for (const outlet of submission.outlets || []) {
      const vertex = vertices.get(outlet.vertex);
      if (!vertex) continue;
      const point = map(vertex);
      svg.append(svgElement('circle', {cx:point.x,cy:point.y,r:5,fill:'#10099f',stroke:'#fff','stroke-width':2}));
    }
    svg.setAttribute('aria-label', `${entry.title} preferred lighting layout with room outlines and socket locations`);
  }

  function captionText(entry) {
    const metrics = entry.native?.metrics || layoutMetrics(entry.submission, entry.choice.layout);
    const equipment = entry.native?.equipment || equipmentLabel(entry.choice.id);
    const coverage = metrics.covered;
    const unlit = metrics.unlit ?? metrics.dark;
    const overlit = metrics.overlit ?? metrics.multiple;
    return {
      identity: `${entry.username} · ${entry.title} · ${equipment}`,
      metrics: `${coverage.toFixed(2)} m coverage · ${unlit.toFixed(2)} m unlit · ${overlit.toFixed(2)} m overlit`
    };
  }

  function setCaption(node, content) {
    if (!node) return;
    node.replaceChildren();
    const identity = document.createElement('span');
    identity.className = 'gallery-caption-identity';
    identity.textContent = content.identity;
    const metrics = document.createElement('span');
    metrics.className = 'gallery-caption-metrics';
    metrics.textContent = content.metrics;
    node.append(identity, metrics);
  }

  function render() {
    const entry = entries[index];
    if (!entry) return;
    const content = captionText(entry);
    draw(preview, entry);
    draw(largePreview, entry);
    setCaption(caption, content);
    setCaption(largeCaption, content);
    prev.disabled = next.disabled = entries.length < 2;
    if (largePrev && largeNext) largePrev.disabled = largeNext.disabled = entries.length < 2;
  }

  const moveBy = (amount) => {
    index = (index + amount + entries.length) % entries.length;
    render();
  };
  prev.addEventListener('click', () => moveBy(-1));
  next.addEventListener('click', () => moveBy(1));
  largePrev?.addEventListener('click', () => moveBy(-1));
  largeNext?.addEventListener('click', () => moveBy(1));
  zoom?.addEventListener('click', () => dialog.showModal());
  document.getElementById('gallery-lightbox-close')?.addEventListener('click', () => dialog.close());
  render();
})();
