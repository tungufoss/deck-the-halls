(() => {
  const plan = window.twinklyPlan;
  const chart = document.getElementById('living-room-pareto');
  const table = document.getElementById('living-room-pareto-table');
  if (!plan || !chart || !table || !window.purchaseTradeoffs) return;

  const products = {dots200:'Dots 200', dots400:'Dots 400', curtain400:'Curtain 400'};
  const colors = {'Dots 200':'#10099f', 'Dots 400':'#d61f69', 'Curtain 400':'#f28e2b', 'Mixed products':'#2dd2c0', 'Existing lights':'#8c8d9a'};
  const rows = purchaseTradeoffs(plan).map(option => {
    const kinds = Object.entries(option.packageCounts).filter(([,count]) => count > 0);
    const label = kinds.map(([id,count]) => `${count} × ${products[id] || id}`).join(' + ') || 'Existing lights';
    const family = kinds.length > 1 ? 'Mixed products' : kinds.length ? products[kinds[0][0]] : 'Existing lights';
    const status = option.conditional ? 'Conditional' : !option.eligible ? 'Outer frame incomplete' : option.dominated ? 'Dominated' : 'Non-dominated';
    return {...option, label, family, status, symbol:kinds.length > 1 ? 'square' : 'circle'};
  });

  table.replaceChildren();
  for (const row of rows) {
    const tr = document.createElement('tr');
    for (const value of [row.label, Math.round(row.cost).toLocaleString('en-US'), `${row.covered.toFixed(2)} m`, row.status]) {
      const td = document.createElement('td'); td.textContent = value; tr.append(td);
    }
    table.append(tr);
  }

  if (!window.Plotly) {
    chart.textContent = 'The interactive plot could not be loaded. The complete values are listed in the table below.';
    return;
  }

  const families = [...new Set(rows.map(row => row.family))];
  const traces = families.map(family => {
    const group = rows.filter(row => row.family === family);
    return {
      type:'scatter', mode:'markers', name:family,
      x:group.map(row => row.cost), y:group.map(row => row.covered),
      customdata:group.map(row => [row.label, row.status]),
      marker:{color:colors[family] || '#8c8d9a', symbol:group.map(row => row.symbol), size:group.map(row => row.packageCounts ? 11 + 3*Object.values(row.packageCounts).reduce((a,b)=>a+b,0) : 11), line:{color:'#fff',width:1.5}},
      hovertemplate:'<b>%{customdata[0]}</b><br>Price: %{x:,.0f}<br>Frame lit: %{y:.2f} m<br>%{customdata[1]}<extra></extra>'
    };
  });
  // Keep the legend outside Plotly so it wraps by item, rather than covering the plot.
  const legend = document.createElement('div');
  legend.className = 'pareto-legend';
  legend.setAttribute('aria-label', 'Lighting product legend');
  for (const family of families) {
    const entry = document.createElement('span');
    const marker = document.createElement('i');
    marker.style.backgroundColor = colors[family] || '#8c8d9a';
    if (family === 'Mixed products') marker.classList.add('mixed');
    entry.append(marker, document.createTextNode(family));
    legend.append(entry);
  }
  chart.after(legend);

  Plotly.newPlot(chart, traces, {
    margin:{l:54,r:18,t:14,b:55}, height:320, dragmode:false, showlegend:false, hovermode:'closest', paper_bgcolor:'rgba(0,0,0,0)', plot_bgcolor:'rgba(0,0,0,0)',
    font:{family:'system-ui, sans-serif',color:'#262626'},
    xaxis:{title:'Price (ISK)',fixedrange:true,automargin:true,rangemode:'tozero',tickformat:',.0f',gridcolor:'#dedee3',zerolinecolor:'#8c8d9a'},
    yaxis:{title:'Unique frame coverage (m)',fixedrange:true,automargin:true,rangemode:'tozero',gridcolor:'#dedee3',zerolinecolor:'#8c8d9a'},
    annotations:[]
  }, {responsive:true,displaylogo:false,displayModeBar:false,scrollZoom:false,doubleClick:false});
})();
