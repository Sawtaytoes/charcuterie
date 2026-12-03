import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'
const url = process.env.EVALUATION_URL?.replace(/\/+$/, '')
if (!url) throw new Error('Set EVALUATION_URL to the served evaluation base URL')
const browser=await chromium.launch()
const results={static:[],preact:[],touch:[]}
for(const library of ['tanstack','visx','nivo','ours']) {
 const page=await browser.newPage({viewport:{width:680,height:320}})
 const errors=[];page.on('pageerror',error=>errors.push(error.message))
 await page.goto(`${url}/static/${library}.html`);await page.locator('svg').first().waitFor();await page.locator('svg').first().screenshot({path:`dist/static/${library}.png`})
 const standaloneImage = await page.evaluate(async path => { const img = new Image(); img.src = path; await img.decode(); return {width:img.naturalWidth,height:img.naturalHeight} }, `${url}/static/${library}.svg`)
 results.static.push({library,standaloneImage,rects:await page.locator('svg rect').count(),paths:await page.locator('svg path').count(),errors:[...errors]})
 await page.goto(`${url}/${library}-preact.html`);await page.waitForTimeout(900)
 results.preact.push({library,svgCount:await page.locator('svg').count(),rects:await page.locator('svg rect').count(),errors:[...errors]})
 await page.close()
 const mobile=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
 await mobile.goto(`${url}/?library=${library}`);await mobile.locator('svg').first().waitFor();await mobile.waitForTimeout(800)
 const marks=mobile.locator('.chart-wrap').first().locator('svg rect')
 let tooltip=false
 for(const mark of await marks.all()) {
  const box=await mark.boundingBox();if(!box||box.width<2||box.height<4||box.width>100)continue
  const before=await mobile.locator('body').innerText()
  await mark.tap({force:true});await mobile.waitForTimeout(100)
  if(await mobile.locator('body').innerText()!==before){tooltip=true;break}
 }
 results.touch.push({library,hasTouchTooltip:tooltip})
 await mobile.close()
}
await browser.close()
writeFileSync('extra-results.json',JSON.stringify(results,null,2))
console.log(JSON.stringify(results,null,2))
