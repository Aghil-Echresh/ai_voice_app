# حافظه ابری AI Voice App

- Worker: `ai-voice-worker`
- Endpoint: `https://ai-voice-worker.aghilechresh83.workers.dev/`
- KV namespace: `AI_VOICE_APP_MEMORY`
- Binding: `MEMORY`

شناسهٔ تصادفی پایدار مرورگر با کلید `ai_voice_client_id` ساخته می‌شود. Worker آخرین ۲۰ پیام را برای هر شناسه در KV نگه می‌دارد.

## راه‌اندازی لازم
در Cloudflare Worker > Settings > Variables and Secrets، یک Secret با نام `OPENAI_API_KEY` اضافه کن. بدون این Secret، حافظهٔ KV فعال است اما پاسخ‌گویی هوش مصنوعی این Worker با خطای تنظیم‌نشدن کلید متوقف می‌شود.

متغیر اختیاری: `AI_MODEL` (پیش‌فرض `gpt-5-mini`).

## API
- `GET /` وضعیت Worker
- `POST /` پیام: `{ clientId, message, history }`
- `GET /api/memory?clientId=...` خواندن تاریخچهٔ ذخیره‌شده
