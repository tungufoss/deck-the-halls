/* Shared structural annotations for the installation map and community gallery. */
(() => {
  window.getRoomAnnotations = (room, {showWindowNames = false} = {}) => {
    const annotations = [];
    const config = room.nativeConfig || room;
    const cornerValues = room.corners || config.corners || (Number.isFinite(config.cornerX) ? [config.cornerX] : []);
    for (const x of cornerValues) annotations.push({type:'corner',x,text:'Corner'});

    for (const label of room.labels || []) {
      if (!/^(door|sliding door|sliding glass door)$/i.test(label.text)) continue;
      annotations.push({
        type:'door', x:label.x, y:label.y,
        text:/^door$/i.test(label.text) ? 'Door' : 'Sliding glass door'
      });
    }

    const windows = config.windows || room.windows || [];
    if (showWindowNames) {
      for (const item of windows) annotations.push({type:'window-name',name:item.name,text:item.name,x:item.x+item.width/2,y:0});
    }

    if (config.opening) {
      const eligible = windows.filter(item => item.opening || item.openingSide || /^G8/i.test(item.name || ''));
      for (const item of eligible) {
        const opening = config.opening;
        const side = item.openingSide || opening.side || 'left';
        const left = side === 'right' ? item.x+item.width-opening.width : item.x;
        const right = left+opening.width;
        const top = opening.top;
        const bottom = top+opening.height;
        annotations.push({type:'opening-sash',name:item.name,left,right,top,bottom,x:(left+right)/2,y:(top+bottom)/2,text:'Opening sash'});
      }
    }
    for (const item of (config.openingSashes || room.openingSashes || [])) {
      annotations.push({type:'opening-sash',...item,text:item.text || 'Opening sash'});
    }

    const doorName = config.slidingGlassDoorWindow || room.slidingGlassDoorWindow;
    const door = doorName && windows.find(item => item.name === doorName);
    if (door && !annotations.some(item => item.type==='door')) {
      annotations.push({type:'door',x:door.x+door.width/2,y:door.height*.62,text:'Sliding glass door'});
    }
    return annotations;
  };
})();
