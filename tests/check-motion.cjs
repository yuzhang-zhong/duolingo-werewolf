const assert = require('node:assert/strict');

// Check the browser-selected resource in <picture>, including after an explicit replay.
async function checkMotion(control, animated, poster, autoplay = true) {
  const image = control.locator('img');
  const handle = await image.elementHandle();
  const page = control.page();
  async function waitForImage(path, previous = '') {
    await page.waitForFunction(([img, path, previous]) => img.complete && img.naturalWidth > 0 &&
      img.currentSrc !== previous && decodeURIComponent(new URL(img.currentSrc).pathname).endsWith('/' + path),
      [handle, path, previous], { timeout: 8000 }).catch(async error => {
        const actual=await handle.evaluate(img=>({url:img.currentSrc,connected:img.isConnected,width:img.naturalWidth}));
        throw new Error('Expected '+path+' after '+previous+', got '+JSON.stringify(actual),{cause:error});
      });
    return image.evaluate(img => img.currentSrc);
  }
  const reduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const first = await waitForImage(autoplay && !reduced ? animated : poster);
  const request = await control.locator('picture').evaluate(picture=>picture.querySelector('source')?.srcset);
  assert.match(await control.getAttribute('aria-label'), /重播/);
  await control.click();
  // Edge may report the original fragment when several plays share one decoded WebP.
  await waitForImage(animated, animated.endsWith('.webp') ? '' : first);
  assert.notEqual(await control.locator('source').getAttribute('srcset'), request);
}

module.exports = { checkMotion };
