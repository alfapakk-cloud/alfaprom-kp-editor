const {chromium}=require('playwright');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'));
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html)});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1500,height:660}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(process.env.TEST_URL||'http://127.0.0.1:'+server.address().port);
    const editor=page.locator('#editor');
    const scrollTop=()=>editor.evaluate(el=>el.scrollTop);
    async function fixture(){
      await page.evaluate(async()=>{
        const p=createProduct();
        p.productName='Проверка прокрутки';
        const canvas=document.createElement('canvas');canvas.width=canvas.height=120;
        const ctx=canvas.getContext('2d');ctx.fillStyle='#ff8000';ctx.fillRect(0,0,120,120);
        const id=await savePhoto(await new Promise(resolve=>canvas.toBlob(resolve)));
        p.photoIds=[id];p.photoSizes[id]=58;p.photoPositions[id]={x:0,y:0};
        p.description=Array.from({length:35},(_,i)=>'<p>Строка описания '+i+' для переноса фотографии.</p>').join('');
        state.products=[p];saveState();renderProductsEditor();await renderPreviewNow();
        document.getElementById('editor').scrollTop=0;
      });
      await page.locator('[data-photo-grid] .photo-drop img').first().waitFor();
      await page.locator('[data-photo-grid] .inline-photo-move').first().waitFor();
    }
    await fixture();
    const area=await editor.boundingBox();
    const x=area.x+Math.min(area.width/2,170),top=area.y+6,bottom=Math.min(660,area.y+area.height)-6;
    async function stopCheck(){
      await page.waitForFunction(()=>!document.getElementById('editor').classList.contains('photo-auto-scrolling'));
      const stopped=await scrollTop();
      await page.waitForTimeout(300);
      assert.equal(await scrollTop(),stopped,'scroll stops after releasing photo');
    }
    const photo=page.locator('[data-photo-grid] .photo-drop img').first();
    const box=await photo.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();
    await page.mouse.move(x,bottom,{steps:10});
    await page.waitForFunction(()=>document.getElementById('editor').scrollTop>100);
    const first=await scrollTop();
    await page.waitForTimeout(260);
    assert.ok(await scrollTop()>first+30,'pointer drag keeps scrolling without moving mouse');
    await page.mouse.move(x,top,{steps:10});
    const beforeUp=await scrollTop();
    await page.waitForFunction(before=>document.getElementById('editor').scrollTop<before-40,beforeUp);
    await page.mouse.up();
    await stopCheck();
    assert.equal(await page.locator('[data-photo-grid] .photo-editor-item').count(),1);
    console.log('Pointer drag: continuous scrolling down/up and cleanup passed');
    await fixture();
    const handle=page.locator('[data-photo-grid] .inline-photo-move').first();
    const start=await handle.boundingBox();
    await page.mouse.move(start.x+start.width/2,start.y+start.height/2);
    await page.mouse.down();
    await page.mouse.move(x,bottom,{steps:15});
    await page.waitForFunction(()=>document.getElementById('editor').classList.contains('photo-auto-scrolling'));
    await page.waitForFunction(()=>document.getElementById('editor').scrollTop>100);
    const nativeDown=await scrollTop();
    await page.waitForTimeout(260);
    assert.ok(await scrollTop()>nativeDown+30,'native transfer continues scrolling down');
    await page.mouse.move(x,top,{steps:15});
    const nativeUp=await scrollTop();
    await page.waitForFunction(before=>document.getElementById('editor').scrollTop<before-40,nativeUp);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await stopCheck();
    assert.equal(await page.locator('[data-photo-grid] .photo-editor-item').count(),1,'cancelled transfer retains source photo');
    assert.deepEqual(errors,[]);
    console.log('Native transfer: continuous scrolling down/up and cancel cleanup passed');
  }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
