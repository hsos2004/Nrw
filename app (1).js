import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import logger from 'morgan';
import scrape from 'website-scraper';
import PuppeteerPlugin from 'website-scraper-puppeteer';
import archiver from 'archiver';
import fs from 'fs';
import TelegramBot from 'node-telegram-bot-api';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 5000;
const BOT_TOKEN = "8671028838:AAGFEoNGBoJByZtbgNuo7yPJk6B1S4qsacw";

// سجل السكربات لمشاركته مع البوت ولوحة التحكم
const scrapeLogs = [];
app.locals.scrapeLogs = scrapeLogs;

// view engine setup
app.set('views', path.join(__dirname, 'templates'));
app.set('view engine', 'pug');

app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// صفحة السكرب (تعمل عبر ?url=)
app.get('/', async (req, res) => {
  const url = req.query.url;
  if (!url) return res.send('📌 الرجاء إرسال رابط الموقع: ?url=https://example.com');

  const folder = `site_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const tempFolder = path.join('/tmp', folder);
  const zipFile = path.join('/tmp', folder + '.zip');

  scrapeLogs.push({ url, status: "started", time: new Date() });

  try {
    // سكرب الموقع باستخدام الإصدارات القديمة لتفادي مشاكل Chrome
    await scrape({
      urls: [url],
      directory: tempFolder,
      plugins: [
        new PuppeteerPlugin({
          launchOptions: { headless: true, args: ['--no-sandbox'] },
          scrollToBottom: { viewportN: 10 }
        })
      ]
    });

    // ضغط الملفات
    const output = fs.createWriteStream(zipFile);
    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.pipe(output);
    archive.directory(tempFolder, false);
    await archive.finalize();

    scrapeLogs.push({ url, status: "completed", time: new Date() });

    res.download(zipFile, err => {
      fs.rmSync(tempFolder, { recursive: true, force: true });
      fs.unlinkSync(zipFile);
      if (err) console.error(err);
    });

  } catch (err) {
    scrapeLogs.push({ url, status: "error", time: new Date() });
    console.error(err);
    res.status(500).send('❌ حدث خطأ أثناء السكرب');
  }
});

// لوحة تحكم للمشرف
app.get('/dashboard', (req, res) => {
  res.render('dashboard', { logs: scrapeLogs });
});

// catch 404
app.use((req, res, next) => {
  res.status(404).send('صفحة غير موجودة');
});

// error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).send('حدث خطأ في السيرفر');
});

// تشغيل السيرفر
app.listen(port, () => console.log(`Server running at http://localhost:${port}`));

// ---------------- Telegram Bot ----------------
if (BOT_TOKEN) {
  const bot = new TelegramBot(BOT_TOKEN, { polling: true });

  bot.onText(/\/start/, msg => {
    bot.sendMessage(msg.chat.id, `👋 مرحبا بك!
أنا بوت فخم للسكرب وتحويل المواقع إلى ZIP.
أرسل الرابط مباشرة أو اضغط /scrap`, {
      reply_markup: { keyboard: [["/scrap"]], resize_keyboard: true }
    });
  });

  bot.onText(/\/scrap/, msg => {
    bot.sendMessage(msg.chat.id, "📌 أرسل رابط الموقع:");
  });

  bot.on("message", async msg => {
    const url = msg.text;
    const chatId = msg.chat.id;
    if (!url.startsWith("http")) return;

    const folder = `site_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const tempFolder = path.join('/tmp', folder);
    const zipFile = path.join('/tmp', folder + '.zip');

    bot.sendMessage(chatId, "⏳ جاري تحميل الموقع...");
    scrapeLogs.push({ url, status: "started", time: new Date() });

    try {
      await scrape({
        urls: [url],
        directory: tempFolder,
        plugins: [
          new PuppeteerPlugin({
            launchOptions: { headless: true, args: ['--no-sandbox'] },
            scrollToBottom: { viewportN: 10 }
          })
        ]
      });

      bot.sendMessage(chatId, "📦 ضغط الملفات...");
      const output = fs.createWriteStream(zipFile);
      const archive = archiver('zip', { zlib: { level: 9 } });
      archive.pipe(output);
      archive.directory(tempFolder, false);
      await archive.finalize();

      scrapeLogs.push({ url, status: "completed", time: new Date() });

      bot.sendMessage(chatId, "📤 جاري إرسال الملف...");
      await bot.sendDocument(chatId, zipFile);

      fs.rmSync(tempFolder, { recursive: true, force: true });
      fs.unlinkSync(zipFile);

      bot.sendMessage(chatId, "✅ تم الانتهاء بنجاح!");

    } catch (err) {
      scrapeLogs.push({ url, status: "error", time: new Date() });
      bot.sendMessage(chatId, "❌ حدث خطأ أثناء السكرب أو الضغط");
      console.error(err);
    }
  });

} else {
  console.warn("⚠️ BOT_TOKEN غير موجود في Environment Variables");
    }
