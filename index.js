const express = require('express');
const router = express.Router();
const scrape = require('website-scraper');
const PuppeteerPlugin = require('website-scraper-puppeteer');
const archiver = require('archiver');
const fs = require('fs');
const path = require('path');

let counter = 0;

router.get('/', async (req, res) => {
    const url = req.query.url;
    if(!url) return res.send('📌 الرجاء إرسال رابط الموقع: ?url=https://example.com');

    const folder = `site_${Date.now()}_${counter++}`;
    const zipFile = `${folder}.zip`;

    // إضافة سجل السكرب
    req.app.locals.scrapeLogs.push({ url, status: "started", time: new Date() });

    try {
        await scrape({
            urls: [url],
            directory: path.join(__dirname, folder),
            plugins: [new PuppeteerPlugin({ launchOptions: { headless: true, args: ['--no-sandbox'] } })]
        });

        const output = fs.createWriteStream(zipFile);
        const archive = archiver('zip', { zlib: { level: 9 } });
        archive.pipe(output);
        archive.directory(path.join(__dirname, folder), false);
        await archive.finalize();

        // تحديث سجل السكرب
        req.app.locals.scrapeLogs.push({ url, status: "completed", time: new Date() });

        res.download(path.join(__dirname, zipFile), zipFile, (err) => {
            fs.rmSync(path.join(__dirname, folder), { recursive: true, force: true });
            fs.unlinkSync(zipFile);
            if(err) console.error(err);
        });

    } catch(err) {
        req.app.locals.scrapeLogs.push({ url, status: "error", time: new Date() });
        console.error(err);
        res.status(500).send('❌ حدث خطأ أثناء السكرب');
    }
});

module.exports = router;
