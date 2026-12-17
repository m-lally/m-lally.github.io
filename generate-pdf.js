/**
 * @fileoverview Server-side CV PDF generation script using Playwright.
 * This script automates the process of rendering the CV HTML (cv/cv.html)
 * and exporting it as a high-quality, three-page A4 PDF (cv/cv.pdf).
 */

const { chromium } = require('@playwright/test');
const path = require('path');

/**
 * Automates the PDF generation process.
 * Launches a headless browser, navigates to the local cv/cv.html,
 * emulates print media, and saves the output to the cv/ directory.
 * @async
 * @function generatePDF
 * @returns {Promise<void>}
 */
async function generatePDF() {
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  });
  const page = await browser.newPage();

  // Render the CV source file, not the portfolio site.
  const filePath = path.join(__dirname, 'cv', 'cv.html');
  const fileUrl = `file://${filePath}`;

  await page.goto(fileUrl, { waitUntil: 'networkidle' });

  // Emulate print media so screen-only shadows and padding are dropped.
  await page.emulateMedia({ media: 'print' });

  // Generate PDF with optimal settings. cv/cv.html declares
  // `@page { size: A4; margin: 0 }`, so preferCSSPageSize wins.
  const outputPath = path.join(__dirname, 'cv', 'cv.pdf');
  await page.pdf({
    path: outputPath,
    format: 'A4',
    margin: {
      top: '0',
      right: '0',
      bottom: '0',
      left: '0'
    },
    printBackground: true,
    preferCSSPageSize: true
  });

  console.log(`✓ PDF generated: ${outputPath}`);
  await browser.close();
}

generatePDF().catch(console.error);
