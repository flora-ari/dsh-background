import {expect,test} from '@playwright/test'
import {writeFile} from 'node:fs/promises'
test('both sidebar theme mattes isolate translucent wallpaper including Windows caption', async({page})=>{
 await page.setViewportSize({width:1360,height:900}); await page.goto('/');
  await page.evaluate(() => {
    const frame = document.querySelector('#fullscreen') as HTMLElement
    frame.style.cssText = 'height:100vh;min-height:0;display:grid;grid-template-columns:280px minmax(0,1fr) 612px;grid-template-rows:100%;position:relative;overflow:hidden;--dsw-specific-sidebar-fill:rgb(21,21,23)'
    frame.innerHTML = '<div style="overflow:hidden;min-width:0"><div data-slot="sidebar"><aside id="sidebar" style="height:100%;min-height:0;border:0;padding:0"><button id="caption-control" style="margin-top:120px" onclick="this.dataset.clicked=1">Sidebar control</button></aside></div></div><div style="min-width:0;overflow:hidden"><div data-slot="main"><div data-slot="main.conversation"><main id="chat" style="height:100%;min-height:0;padding:0;border:0">Chat</main></div></div></div><div data-rightbar-col style="min-width:0;overflow:visible"><div data-slot="rightbar"><div data-sidebar-right-session="caption-session"><section data-sidebar-right-panel="push" data-sidebar-right-session="caption-session" data-sidebar-right-open><div data-dockkit-host="dock"><section id="caption-pane" data-dockkit-pane data-dockkit-content></section></div></section></div></div></div><div data-shell-overlay style="position:absolute;inset:0;pointer-events:none"></div>'
    const style = document.createElement('style')
    style.textContent = '#fullscreen{padding:0}#fullscreen [data-slot],#fullscreen [data-sidebar-right-session],#fullscreen [data-sidebar-right-panel],#fullscreen [data-dockkit-host],#caption-pane{height:100%}#fullscreen [data-slot]{display:block}html[data-windows-titlebar] #fullscreen{box-sizing:border-box;padding-top:var(--dsh-windows-titlebar-height);grid-template-rows:minmax(0,1fr)}html[data-windows-titlebar] #fullscreen::before{content:"";position:absolute;inset:0 0 auto;height:var(--dsh-windows-titlebar-height);background:var(--dsw-specific-sidebar-fill);-webkit-app-region:drag}'
    document.head.append(style)
    const gradient = (first: string, last: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="900"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${first}"/><stop offset="1" stop-color="${last}"/></linearGradient></defs><rect width="300" height="900" fill="url(#g)"/></svg>`)
    const solid = (color: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="900"><rect width="300" height="900" fill="${color}"/></svg>`)
    ;(window as any).captionImages = [gradient('#0000ff', '#ff0000'), gradient('#ff0000', '#00ff00')]
    ;(window as any).captionConfig = { fullscreen: { images: [solid('#eeb544')], opacity: 1 }, chat: { images: [solid('#ee66aa')], opacity: 1 }, sidebar: { images: (window as any).captionImages, opacity: 1, interval: 0, transition: 0, position: 'left top' } }
    Math.random = () => 0.99
    document.documentElement.setAttribute('data-platform', 'win32')
    document.documentElement.style.setProperty('--dsh-windows-titlebar-height', '40px')
    document.documentElement.style.setProperty('--dsw-specific-sidebar-fill', 'rgb(21,21,23)')
    document.documentElement.style.setProperty('--dsw-alias-label-primary', 'rgb(240,241,242)')
    const probe = document.createElement('span'); probe.id = 'caption-probe'
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;background-color:var(--dsw-specific-sidebar-fill)!important;color:var(--dsw-alias-label-primary)'
    document.body.append(probe)
    const unrelated = probe.cloneNode() as HTMLElement; unrelated.id = 'unrelated-probe'; unrelated.style.backgroundColor = 'rgb(44,45,46)'; document.body.append(unrelated)
    ;(window as any).captionOverlayUpdates = []
    new MutationObserver(() => (window as any).captionOverlayUpdates.push(getComputedStyle(probe).backgroundColor)).observe(document.head, { childList: true, subtree: true, characterData: true })
  })

 const records:unknown[]=[]
 const apply = async (global:string, opacity:number, options:any={}) => {
 await page.evaluate(({global,opacity,options})=>{
 const solid=(color:string)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="'+color+'"/></svg>')
 const canvas=document.createElement('canvas');canvas.width=canvas.height=100;const ctx=canvas.getContext('2d')!;ctx.fillStyle='#0000ff';ctx.fillRect(0,0,50,100)
 const shaped='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+(options.rightSize==='100% auto'?300:100)+'" height="'+(options.rightSize==='auto 100%'?300:100)+'"><rect width="100%" height="100%" fill="#0000ff"/></svg>');const image=options.png?canvas.toDataURL('image/png'):shaped
 ;(window as any).fixture.apply({enabled:options.enabled!==false,fullscreen:{images:[solid(global)],opacity:1,transition:0},chat:{images:[solid('#ffff00')],opacity:.3,transition:0},sidebar:{enabled:options.sidebarEnabled!==false,images:options.empty?[]:[image],size:options.size||'100% 100%',position:'left top',opacity,blur:0,transition:0,right:{size:options.rightSize||'100% 100%',position:'left top'}}})
 },{global,opacity,options}); await page.waitForTimeout(80)
 }
 const sample=async(label:string)=>{
 const png=await page.screenshot({path:'tests/artifacts/v019-'+label+'.png'})
 const pixels=await page.evaluate(async(base64)=>{const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d')!;ctx.drawImage(image,0,0);const read=(x:number,y:number)=>[...ctx.getImageData(x,y,1,1).data];return {left:read(10,250),gap:read(210,250),caption:read(10,20),captionGap:read(210,20),seam:[read(10,39),read(10,41)],right:read(760,250),rightGap:read(1250,250),rightCaption:read(760,20),rightCaptionGap:read(1250,20),rightSeam:[read(760,39),read(760,41)],rightUncovered:read(1250,750),chat:read(500,250),uncovered:read(10,500)}},png.toString('base64'))
 records.push({label,pixels}); await writeFile('tests/artifacts/v019-left-isolation-pixels.json',JSON.stringify(records,null,2)); return pixels
 }
 const close=(actual:number[],expected:number[])=>expected.forEach((v,i)=>expect(Math.abs(actual[i]-v)).toBeLessThanOrEqual(3))
 const mix=(base:number[],opacity:number)=>[...base.map((v,i)=>Math.round(v*(1-opacity)+(i===2?255:0)*opacity)),255]
 await page.evaluate(()=>document.documentElement.setAttribute('data-windows-titlebar',''))
 const geometry=await page.locator('#sidebar,#chat,#caption-pane').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}))
 for(const [theme,base] of [['dark',[32,36,40]],['light',[240,244,248]]] as const){
 await page.evaluate(base=>{document.documentElement.style.setProperty('--dsw-specific-sidebar-fill','rgb('+base.join(',')+')');(document.querySelector('#fullscreen') as HTMLElement).style.removeProperty('--dsw-specific-sidebar-fill')},base)
 await apply('#ff0000',.3); const red=await sample(theme+'-red'); close(red.left,mix([...base],.3));close(red.caption,red.left);close(red.right,red.left);close(red.rightCaption,red.right);red.rightSeam.forEach(p=>close(p,red.right));red.seam.forEach(p=>close(p,red.left))
 await apply('#00ff00',.3);const green=await sample(theme+'-green');expect(green.left).toEqual(red.left);expect(green.caption).toEqual(red.caption);expect(green.right).toEqual(red.right);expect(green.rightCaption).toEqual(red.rightCaption);expect(green.chat).not.toEqual(red.chat)
 await apply('#ff0000',0);{const zero=await sample(theme+'-zero');close(zero.left,[...base,255]);close(zero.right,[...base,255]);close(zero.rightCaption,[...base,255])}
 await apply('#ff0000',1);{const opaque=await sample(theme+'-opaque');close(opaque.left,[0,0,255,255]);close(opaque.right,[0,0,255,255]);close(opaque.rightCaption,[0,0,255,255])}
 await apply('#ff0000',.3,{png:true});const png=await sample(theme+'-png');close(png.left,mix([...base],.3));close(png.gap,[...base,255]);close(png.captionGap,[...base,255]);close(png.rightGap,[...base,255]);close(png.rightCaptionGap,[...base,255])
 for(const rightSize of ['contain','auto 100%','100% auto']){await apply('#ff0000',.3,{size:'contain',rightSize});const blank=await sample(theme+'-'+rightSize.replaceAll(' ','-').replaceAll('%','pct'));if(rightSize!=='auto 100%')close(blank.uncovered,[...base,255]);close(blank.rightUncovered,[...base,255])}
 await apply('#ff0000',.3,{empty:true});const empty=await sample(theme+'-empty');close(empty.left,[255,0,0,255]);close(empty.caption,[255,0,0,255]);close(empty.right,[255,0,0,255]);close(empty.rightCaption,[255,0,0,255])
 await apply('#00ff00',.3,{sidebarEnabled:false});const off=await sample(theme+'-sidebar-off');close(off.left,[0,255,0,255]);close(off.caption,[0,255,0,255]);close(off.right,[0,255,0,255]);close(off.rightCaption,[0,255,0,255])
 }

 // Newly mounted native dock panes and reopened panels acquire the same matte.
 await apply('#ff0000',.3)
 await page.evaluate(()=>{const dock=document.querySelector('[data-dockkit-host="dock"]') as HTMLElement;dock.style.display='grid';dock.style.gridTemplateColumns='1fr 1fr';const pane=document.createElement('section');pane.id='new-pane';pane.setAttribute('data-dockkit-pane','');pane.setAttribute('data-dockkit-content','');pane.style.height='100%';dock.append(pane)})
 await expect(page.locator('#new-pane > [data-dsh-background-layer]')).toHaveCount(1)
 await expect(page.locator('#new-pane > [data-dsh-background-layer]')).toHaveCSS('background-color','rgb(240, 244, 248)')
 await page.evaluate(()=>document.querySelector('[data-sidebar-right-panel]')!.removeAttribute('data-sidebar-right-open'))
 await expect(page.locator('#caption-pane > [data-dsh-background-layer],#new-pane > [data-dsh-background-layer]')).toHaveCount(0)
 await page.evaluate(()=>document.querySelector('[data-sidebar-right-panel]')!.setAttribute('data-sidebar-right-open',''))
 await expect(page.locator('#caption-pane > [data-dsh-background-layer],#new-pane > [data-dsh-background-layer]')).toHaveCount(2)
 await expect(page.locator('#new-pane > [data-dsh-background-layer]')).toHaveCSS('background-color','rgb(240, 244, 248)')
 await page.locator('#caption-control').click();await expect(page.locator('#caption-control')).toHaveAttribute('data-clicked','1')
 await page.evaluate(()=>{document.querySelector('#new-pane')!.remove();const dock=document.querySelector('[data-dockkit-host="dock"]') as HTMLElement;dock.style.removeProperty('display');dock.style.removeProperty('grid-template-columns')})
 // CSS variable resolves the current theme without config reapplication.
 await apply('#ff0000',.3);await page.evaluate(()=>document.documentElement.style.setProperty('--dsw-specific-sidebar-fill','rgb(32,36,40)'));{const live=await sample('live-theme');close(live.left,mix([32,36,40],.3));close(live.right,live.left);close(live.rightCaption,live.left)}
 await apply('#ff0000',.3,{enabled:false});await expect(page.locator('[data-dsh-background-layer],[data-dsh-background-caption]')).toHaveCount(0)
 await expect(page.locator('#caption-probe')).toHaveCSS('background-color','rgb(32, 36, 40)');expect(await page.locator('#caption-probe').evaluate(e=>(e as HTMLElement).style.getPropertyPriority('background-color'))).toBe('important')
 expect(await page.locator('#fullscreen').evaluate(e=>getComputedStyle(e,'::before').backgroundColor)).toBe('rgb(32, 36, 40)')
 expect(await page.locator('#sidebar,#chat,#caption-pane').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}))).toEqual(geometry)
 await page.evaluate(()=>document.documentElement.removeAttribute('data-windows-titlebar'));await apply('#ff0000',.3);await expect(page.locator('[data-dsh-background-caption]')).toHaveCount(0);close((await sample('web-no-caption')).left,mix([32,36,40],.3));await page.evaluate(()=>(window as any).fixture.dispose());await expect(page.locator('[data-dsh-background-layer],[data-dsh-background-caption]')).toHaveCount(0);await writeFile('tests/artifacts/v019-left-isolation-pixels.json',JSON.stringify(records,null,2))
})
