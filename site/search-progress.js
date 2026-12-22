'use strict';

// Play the vector chart only when its disclosure is open.
document.querySelectorAll('.search-progress').forEach(details => {
  const visual=details.querySelector('.search-progress-visual');
  if(!visual)return;
  let svg, button, state='still', loading;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  function update(next){
    state=next;
    if(button)button.textContent={playing:'Pause',paused:'Play',still:'Play',finished:'Replay'}[next];
  }
  async function initialise(){
    if(loading)return loading;
    loading=(async()=>{
      const response=await fetch('assets/search-progress.svg');
      if(!response.ok)throw Error('Progress chart unavailable');
      const doc=new DOMParser().parseFromString(await response.text(),'image/svg+xml');
      if(doc.querySelector('parsererror'))throw Error('Invalid progress chart');
      svg=document.importNode(doc.documentElement,true);
      svg.classList.add('search-progress-chart');
      button=document.createElement('button');button.type='button';button.className='search-progress-control';
      button.addEventListener('click',()=>{
        if(state==='playing'){svg.pauseAnimations();update('paused');}
        else if(state==='paused'){svg.unpauseAnimations();update('playing');}
        else {svg.setCurrentTime(0);svg.unpauseAnimations();update('playing');}
      });
      visual.replaceChildren(svg,button);
      svg.querySelector('#progress-animation')?.addEventListener('endEvent',()=>update('finished'));
      if(reduced.matches){svg.pauseAnimations();svg.setCurrentTime(12);update('still');}
      else if(details.open){svg.setCurrentTime(0);svg.unpauseAnimations();update('playing');}
      else{svg.pauseAnimations();update('paused');}
    })().catch(error=>{console.warn(error);});
    return loading;
  }
  details.addEventListener('toggle',async()=>{
    if(details.open){
      await initialise();
      if(svg&&state==='paused'&&!reduced.matches){svg.unpauseAnimations();update('playing');}
    }else if(svg&&state==='playing'){svg.pauseAnimations();update('paused');}
  });
  if(details.open)initialise();
});
