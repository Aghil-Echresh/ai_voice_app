# AI Voice App 🤖🎤

دستیار صوتی فارسی با رابط GitHub Pages و حافظهٔ ابری Cloudflare KV.

## اتصال هوش مصنوعی: HackRouter

این پروژه از HackRouter به‌عنوان درگاه مدل استفاده می‌کند.

- OpenAI-compatible base URL: `https://api.hackrouter.ai/v1`
- مدل پیش‌فرض: `deepseek-v4.1-flash`
- کلید محرمانه: `HACKROUTER_KEY`
- متغیر اختیاری انتخاب مدل: `AI_MODEL`

### تنظیم Cloudflare Worker

در Cloudflare Dashboard → Workers & Pages → `ai-voice-worker` → Settings → Variables and Secrets:

1. یک Secret با نام `HACKROUTER_KEY` بساز و کلید HackRouter را به‌عنوان مقدار وارد کن.
2. در صورت نیاز، متغیر متنی `AI_MODEL` را برای تغییر مدل تنظیم کن؛ اگر تنظیم نشود، `deepseek-v4.1-flash` استفاده می‌شود.
3. دیگر نیازی به `OPENAI_API_KEY` نیست.

کلید را در GitHub، فایل‌های فرانت‌اند یا گفتگو قرار نده. Worker کلید را فقط از Secret محیطی می‌خواند.

### اجرای Python client

در محیط اجرا، کلید را به‌صورت متغیر محیطی تنظیم کن:

```bash
export HACKROUTER_KEY="کلید-خودت"
export AI_MODEL="deepseek-v4.1-flash"
python app.py
```

کد Python نیز کلید را از محیط می‌خواند و از همان مدل پیش‌فرض استفاده می‌کند.

## استقرار فعال

- Cloudflare Worker: `ai-voice-worker`
- Endpoint: https://ai-voice-worker.aghilechresh83.workers.dev/
- KV namespace: `AI_VOICE_APP_MEMORY` (binding: `MEMORY`)
- مرورگر برای هر دستگاه یک شناسهٔ پایدار می‌سازد و تاریخچهٔ آخرین ۲۰ پیام را در KV نگه می‌دارد.
- هنگام بازشدن برنامه، تاریخچهٔ قبلی از مسیر `/api/memory` بازیابی می‌شود.

## اجرا

GitHub Pages را برای شاخهٔ موردنظر فعال کن و `index.html` را باز کن. آدرس Worker از قبل در فایل قرار دارد.

## API

- `GET /` وضعیت Worker و وضعیت پیکربندی HackRouter
- `POST /` بدنهٔ `{ clientId, message, history }`
- `GET /api/memory?clientId=...` بازیابی تاریخچه

## حریم خصوصی

حافظه به شناسهٔ تصادفی همین مرورگر متصل است. پاک‌کردن داده‌های سایت یا تغییر مرورگر/دستگاه، شناسهٔ جدیدی می‌سازد و حافظهٔ قبلی خودکار منتقل نمی‌شود. اطلاعات حساس یا رمزها را در گفتگو ذخیره نکن.
