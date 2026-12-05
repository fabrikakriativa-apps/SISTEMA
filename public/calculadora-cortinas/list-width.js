(()=>{
  const enrich=()=>document.querySelectorAll('[data-fabric-menu] [data-fabric-id]').forEach(button=>{
    const meta=button.querySelector('b');
    if(!meta||meta.dataset.widthAdded)return;
    const fabric=state.prices.fabrics.find(item=>String(item.id)===button.dataset.fabricId);
    const width=document.createElement('span');
    width.textContent=num(fabric?.width)?`${num(fabric.width).toFixed(2)} m de largura`:'Sem largura';
    meta.prepend(width);meta.dataset.widthAdded='true';
  });
  new MutationObserver(enrich).observe(document.body,{childList:true,subtree:true});
  enrich();
})();
