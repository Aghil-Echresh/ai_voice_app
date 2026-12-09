# AI Voice App 🤖🎤

دستیار صوتی فارسی با رابط GitHub Pages و حافظهٔ ابری Cloudflare KV.

## استقرار فعال
- Cloudflare Worker: `ai-voice-worker`
- Endpoint: https://ai-voice-worker.aghilechresh83.workers.dev/
- KV namespace: `AI_VOICE_APP_MEMORY` (binding: `MEMORY`)
- مرورگر برای هر دستگاه یک شناسهٔ پایدار می‌سازد و تاریخچهٔ آخرین ۲۰ پیام را در KV نگه می‌دارد.
- هنگام بازشدن برنامه، تاریخچهٔ قبلی از مسیر `/api/memory` بازیابی می‌شود.

## راه‌اندازی لازم
در Cloudflare Dashboard → Workers & Pages → ai-voice-worker → Settings → Variables and Secrets یک Secret با نام `OPENAI_API_KEY` اضافه کن. مقدار کلید را فقط در Cloudflare وارد کن، نه در GitHub.
متغیر اختیاری `AI_MODEL` برای انتخاب مدل است؛ پیش‌فرض `gpt-5-mini` است.

## اجرا
GitHub Pages را برای شاخهٔ اصلی فعال کن و `index.html` را باز کن. آدرس Worker از قبل در فایل قرار دارد.

## API
- `GET /` وضعیت Worker
- `POST /` بدنهٔ `{ clientId, message, history }`
- `GET /api/memory?clientId=...` بازیابی تاریخچه

## حریم خصوصی
حافظه به شناسهٔ تصادفی همین مرورگر متصل است. پاک‌کردن داده‌های سایت یا تغییر مرورگر/دستگاه، شناسهٔ جدیدی می‌سازد و حافظهٔ قبلی خودکار منتقل نمی‌شود. اطلاعات حساس یا رمزها را در گفتگو ذخیره نکن.
