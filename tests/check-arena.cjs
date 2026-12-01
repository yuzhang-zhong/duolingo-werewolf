const assert = require('node:assert/strict');

async function checkSeats(page, count = 6) {
  const arena = await page.locator('#roomView .wr-table').evaluate(async table => {
    await new Promise(resolve=>requestAnimationFrame(resolve));
    const room=table.closest('#roomView');
    const center=table.querySelector('.wr-table-center');
    const box=element=>element.getBoundingClientRect().toJSON();
    const seats=[...table.querySelectorAll('.wr-seat')].map(seat=>({
      ...box(seat),id:seat.dataset.seat,name:seat.getAttribute('aria-label')
    }));
    const centerItems=[...center.querySelectorAll('button, .wr-table-art, .wr-deck, h2, .wr-stage-note')].filter(el=>el.getClientRects().length).map(el=>{
      const range=document.createRange();range.selectNodeContents(el);
      const rect=el.matches('h2,.wr-stage-note')?range.getBoundingClientRect().toJSON():box(el);
      return {...rect,name:el.textContent.trim()||el.className,tag:el.tagName,art:el.matches('.wr-table-art,.wr-deck')};
    });
    const step=room.querySelector('.wr-phase-track [aria-current="step"]');
    return {seats,centerItems,table:box(table),room:box(room),step:step && {name:step.innerText,rect:box(step)},
      phase:room.dataset.phase,viewport:{width:document.documentElement.clientWidth,height:window.innerHeight}};
  });
  const { seats,centerItems,table,room,step,viewport,phase }=arena;
  const inside=(r,b)=>r.left>=b.left-1 && r.right<=b.right+1 && r.top>=b.top-1 && r.bottom<=b.bottom+1;
  const overlaps=(a,b)=>a.left<b.right-0.5 && b.left<a.right-0.5 && a.top<b.bottom-0.5 && b.top<a.bottom-0.5;
  assert.equal(seats.length, count, `The room should show ${count} distinguishable seats.`);
  assert.ok(step?.name.trim(), phase+' must identify its current stage.');
  const art=centerItems.find(item=>item.art);
  const heading=centerItems.find(item=>item.tag==='H2');
  assert.ok(art && heading?.name,phase+' must show an illustration and the current action.');
  assert.ok(art.bottom<=heading.top+1,phase+' action should appear below the center illustration.');
  for (const item of centerItems.filter(item=>item.tag==='BUTTON' && !item.art)){
    assert.ok(item.top>=art.bottom-1 && item.bottom<=step.rect.top+1,phase+' central action should sit between the animation and the phase track.');
  }
  assert.ok(table.width >= room.width * .85,`${phase} ${viewport.width}×${viewport.height}: table ${table.width}px in a ${room.width}px room is too narrow to surround the central action.`);
  if(viewport.width<=460 && viewport.height>=viewport.width){
    assert.ok(table.height>=viewport.height*.55,phase+' still uses a small table above the controls.');
    assert.ok(step.rect.bottom<=viewport.height+1,phase+' puts the stage indicator below the fold.');
  }
  for (const [index,seat] of seats.entries()) {
    assert.ok(inside(seat,table) && seat.width >= 43.5 && seat.height >= 43.5, `Seat exceeds the table or has a narrow touch target: ${seat.name}`);
    for (const other of [...seats.slice(index+1),...centerItems]) {
      assert.ok(!overlaps(seat,other), `${phase} ${viewport.width}×${viewport.height}: seat ${seat.id} overlaps ${other.name}`);
    }
  }
  for (const item of centerItems) assert.ok(inside(item,table),phase+' central item overflows the table: '+item.name);
}

module.exports = { checkSeats };
