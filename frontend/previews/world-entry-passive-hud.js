(() => {
  const raf=requestAnimationFrame.bind(window),pending=[],timers=[];
  let frozen=false,running=[],saved;
  window.requestAnimationFrame=f=>raf(t=>{if(frozen)pending.push(f);else f(t);});
  for(const name of ['setInterval','setTimeout']){
    const native=window[name].bind(window);
    window[name]=function(callback,delay,...args){
      if(typeof callback!=='function')return native(callback,delay,...args);
      return native((...xs)=>{if(!frozen)callback(...xs);else if(name==='setTimeout')timers.push(()=>callback(...xs));},delay,...args);
    };
  }
  window.hudLayoutProof={
    freeze(){
      frozen=true;running=document.getAnimations().filter(a=>a.playState==='running');running.forEach(a=>a.pause());
      const parent=document.querySelector('.hud-top-left'), group=parent.querySelector('.instrument-hud');
      saved={parent,group,inert:parent.inert,aria:parent.getAttribute('aria-hidden'),css:group.style.cssText};
    },
    choose(mode){
      const {parent,group}=saved;
      const rec=Boolean(parent.closest('.driving-hud[data-recovering="true"]'));
      if(mode==='old'){
        parent.inert=false;parent.removeAttribute('aria-hidden');
        group.style.cssText=saved.css;if(rec)group.style.setProperty('display','none','important');
      }else{parent.inert=saved.inert;if(saved.aria===null)parent.removeAttribute('aria-hidden');else parent.setAttribute('aria-hidden',saved.aria);group.style.cssText=saved.css;}
      const h=(el)=>el?.localName+(el?.id?'#'+el.id:'')+'.'+[...el?.classList||[]].join('.');
      const hits=[];for(let y=10;y<=88;y+=10)for(let x=12;x<=230;x+=15){let node=document.elementFromPoint(x,y);hits.push({x,y,hit:h(node),owns:group.contains(node)});}
      const css=getComputedStyle(group),rect=group.getBoundingClientRect(),children=Array.from(group.querySelectorAll('*'));
      return {rec,inert:parent.inert,aria:parent.getAttribute('aria-hidden'),display:css.display,opacity:css.opacity,visibility:css.visibility,rect:[rect.x,rect.y,rect.width,rect.height],layoutChildren:children.filter(el=>el.getClientRects().length).length,children:children.length,hits,focusable:group.querySelectorAll('button,input,a,select,textarea,[tabindex]').length,control:window.audit.state().canDrive};
    },
    resume(){this.choose('active');frozen=false;running.forEach(a=>a.play());pending.splice(0).forEach(f=>raf(f));timers.splice(0).forEach(f=>setTimeout(f,0));},
  };
  window.readHarborDrawTimings=()=>({});
})();
