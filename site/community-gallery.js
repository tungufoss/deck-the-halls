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
      const nativeSvg = window.renderWindowMapSVG(entry.native.scenario,760,{showCornerLabel:true});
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
    const slidingDoors = (submission.labels || []).filter(item => /^sliding door$/i.test(item.text));
    svg.setAttribute('viewBox', '0 0 760 180');
    svg.replaceChildren();
    for (const [left,right] of submission.paneFaces || []) {
      const p1 = map({x:left,y:minY}), p2 = map({x:right,y:maxY});
      svg.append(svgElement('rect', {x:p1.x,y:p1.y,width:p2.x-p1.x,height:p2.y-p1.y,fill:'#eaf6f5',stroke:'#8c8d9a','stroke-width':3.5}));
    }
    for (const segment of submission.segments) {
      if (segment.target === 'connection') continue;
      const a = vertices.get(segment.from), b = vertices.get(segment.to);
      if (!a || !b) continue;
      const p1 = map(a), p2 = map(b);
      svg.append(svgElement('line', {x1:p1.x,y1:p1.y,x2:p2.x,y2:p2.y,stroke:'#8c8d9a','stroke-width':2,'stroke-linecap':'round'}));
    }
    for (const cornerX of submission.corners || []) {
      const top = map({x:cornerX,y:minY});
      const bottom = map({x:cornerX,y:maxY});
      svg.append(svgElement('line', {x1:top.x,y1:top.y,x2:bottom.x,y2:bottom.y,stroke:'#6d6475','stroke-width':1.5,'stroke-dasharray':'4 4'}));
      const label = svgElement('text', {x:top.x-5,y:(top.y+bottom.y)/2,'fill':'#55545f','font-size':10,'font-family':'system-ui,sans-serif','text-anchor':'middle',transform:`rotate(-90 ${top.x-5} ${(top.y+bottom.y)/2})`});
      label.textContent = 'Corner';
      svg.append(label);
    }
    for (const item of submission.labels || []) {
      if (!/^(door|sliding door|sliding glass door)$/i.test(item.text)) continue;
      const point = map(item);
      const label = svgElement('text', {x:point.x,y:point.y,fill:'#55545f','font-size':10,'font-family':'system-ui,sans-serif','text-anchor':'middle'});
      label.textContent = /^sliding door$/i.test(item.text) ? 'Sliding glass door' : item.text;
      svg.append(label);
    }
    const strandColors = new Map();
    for (const pass of choice.layout.passes || []) {
      const segment = segments.get(pass.segment);
      if (!segment || segment.target === 'connection') continue;
      const a = vertices.get(segment.from), b = vertices.get(segment.to);
      if (!a || !b) continue;
      const doorBottom = Math.abs(a.y-maxY)<0.01 && Math.abs(b.y-maxY)<0.01 && slidingDoors.some(door => {
        const face = (submission.paneFaces || []).find(([left,right]) => door.x >= left && door.x <= right);
        return face && Math.max(Math.min(a.x,b.x),face[0]) < Math.min(Math.max(a.x,b.x),face[1]);
      });
      if (doorBottom) continue;
      const p1 = map({x:a.x+(b.x-a.x)*pass.start,y:a.y+(b.y-a.y)*pass.start});
      const p2 = map({x:a.x+(b.x-a.x)*pass.end,y:a.y+(b.y-a.y)*pass.end});
      if (!strandColors.has(pass.strand)) strandColors.set(pass.strand, colors[strandColors.size % colors.length]);
      svg.append(svgElement('line', {x1:p1.x,y1:p1.y,x2:p2.x,y2:p2.y,stroke:strandColors.get(pass.strand),'stroke-width':3,'stroke-linecap':'round'}));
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
    return `${entry.username} · ${entry.title} · ${equipment} · ${coverage.toFixed(2)} m coverage · ${unlit.toFixed(2)} m unlit · ${overlit.toFixed(2)} m overlit`;
  }

  function render() {
    const entry = entries[index];
    if (!entry) return;
    const text = captionText(entry);
    draw(preview, entry);
    draw(largePreview, entry);
    caption.textContent = text;
    if (largeCaption) largeCaption.textContent = text;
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
