import puppeteer from 'puppeteer';

export async function launch(browser) {
  const options = { headless: true };
  const executablePath = browser || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (executablePath) options.executablePath = executablePath;
  try { return await puppeteer.launch(options); }
  catch (error) { throw new Error(`Browser unavailable; configure PUPPETEER_EXECUTABLE_PATH or prepare the pinned browser: ${error.message}`, { cause: error }); }
}
export async function offlinePage(browser, externalRequests, origin) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = new URL(request.url());
    const allowed = ['file:', 'data:', 'blob:', 'about:'].includes(url.protocol) || url.origin === origin || url.origin === 'https://mermaid-cli-intercept.invalid';
    if (!allowed) { externalRequests.push(url.href); void request.abort('blockedbyclient', 100); }
    else void request.continue({}, -1);
  });
  return page;
}
