/* Shared presentation primitives for the installation and community guides. */
globalThis.routeRender = {
  colors: ['#007f91','#527f00','#bd176e','#a65a00','#6353ae','#b73f2e'],
  arrow(ax,ay,bx,by) {
    if (Math.hypot(bx-ax,by-ay)<16) return null;
    const d=Math.atan2(by-ay,bx-ax), x=(ax+bx)/2,y=(ay+by)/2;
    return [[x+6*Math.cos(d),y+6*Math.sin(d)],...[-2.45,2.45].map(s=>[x+7*Math.cos(d+s),y+7*Math.sin(d+s)])];
  }
};
