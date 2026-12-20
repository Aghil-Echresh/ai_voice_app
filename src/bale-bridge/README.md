# سارا روی سرور ۲۴ساعته (VPS) — راهنمای قدم‌به‌قدم

پل داخل اپ وب (دکمه ✈️) فقط وقتی جواب میده که اون صفحه باز باشه. اگه می‌خوای سارا
توی بله **همیشه** جواب بده — حتی وقتی گوشی/لپ‌تاپت خاموشه — این فایل‌ها رو روی
یه سرور همیشه‌روشن (VPS) اجرا کن.

**چی لازم داری (هزینه تقریبی):**
- یه VPS اوبونتو (مثلاً Hetzner/Contabo، ماهی ~۵ دلار) یا هر کامپیوتر همیشه‌روشن.
  حالت polling به دامنه و IP ثابت نیاز **نداره**.
- توکن بازوی بله (از BotFather بله، رایگان).
- کلید OpenRouter (سایت openrouter.ai — با چند دلار شارژ، ماه‌ها جواب میده؛ مدل
  پیشنهادی ارزون: `openai/gpt-4o-mini`). هر API سازگار با OpenAI هم میشه.

**تفاوت با اپ وب:** شخصیت کوتاه‌شده‌ست (ولی همون لحن)، حافظه توی یه فایل JSON
روی سروره، عکس‌ها از سرویس رایگان pollinations میان (چهره‌قفل‌شده فقط توی اپ
وبه؛ اگه prompt حساسی بلاک شد، سارا فقط متن می‌فرسته).

---

## قدم ۱ — ساخت بازو و گرفتن توکن
۱. توی بله به `@botfather` پیام بده → `/newbot` → اسم و یوزرنیم بده.
۲. توکن رو نگه دار (شکلش: `123456:ABC...`). **به هیچ‌کس نده.**

## قدم ۲ — کلید هوش مصنوعی
۱. برو openrouter.ai → ثبت‌نام → Keys → یه کلید بساز (`sk-or-...`).
۲. کمی شارژ کن (Credit). مدل پیش‌فرض ارزون انتخاب شده.

## قدم ۳ — سرور
```bash
ssh root@IP_سرورت
apt update && apt install -y nodejs npm   # بهتر: Node 20 از nodesource
node -v   # باید 18 یا بالاتر باشه
mkdir -p ~/bale-bridge && cd ~/bale-bridge
```

## قدم ۴ — کپی فایل‌ها
از پنل فایل‌های همین ژنراتور، این سه فایل رو دانلود کن و بفرست روی سرور:
`src/bale-bridge/server.js` ، `env.example` ، `sara-bridge.service`
```bash
# از کامپیوتر خودت:
scp server.js env.example root@IP_سرورت:~/bale-bridge/
```

## قدم ۵ — تنظیم و تست (حالت polling، بدون دامنه)
```bash
cd ~/bale-bridge
cp env.example .env
nano .env   # BALE_TOKEN و LLM_API_KEY رو بذار؛ بقیه پیش‌فرض خوبن
node server.js
```
حالا توی بله به بازوت `/start` بده و حرف بزن. اگه جواب داد، `Ctrl+C` بزن و
برو قدم ۶ (روشن موندن دائمی). اگه نه، جدول خطایابی پایین رو ببین.

## قدم ۶ — همیشه‌روشن (systemd)
```bash
sudo cp sara-bridge.service /etc/systemd/system/
sudo nano /etc/systemd/system/sara-bridge.service  # مسیرها/User رو چک کن
sudo systemctl daemon-reload
sudo systemctl enable --now sara-bridge
sudo systemctl status sara-bridge   # باید active باشه
journalctl -u sara-bridge -f       # دیدن لاگ زنده
```

## قدم ۷ (اختیاری) — حالت وبهوک، سریع‌تر
polling برای مصرف شخصی کافیه. اگه خواستی سریع‌تر بشه:
۱. روی سرور `cloudflared` نصب کن و یه تونل به پورت ۳۰۰۰ بزن (خروجی‌ش یه آدرس
   `https://....trycloudflare.com` میده — رایگان، بدون دامنه).
۲. توی `.env` بذار: `USE_WEBHOOK=true` ، `PUBLIC_URL=<همون آدرس>` ،
   `WEBHOOK_SECRET=<یه رشته طولانی تصادفی>`.
۳. اجرا: `node server.js --set-webhook` (یه بار) بعد سرویس رو ری‌استارت کن.
۴. برگشت به polling: `node server.js --delete-webhook` و `USE_WEBHOOK=false`.

## خطایابی
| علامت | معنی / راه‌حل |
|---|---|
| `Missing BALE_TOKEN or LLM_API_KEY` | `.env` رو نساختی یا خالیه |
| `401 Unauthorized` در لاگ | توکن بله اشتباهه؛ از BotFather دوباره بگیر |
| `LLM empty / 401` | کلید OpenRouter اشتباهه یا شارژ نداره |
| جواب میده ولی عکس نمیاد | pollinations اون prompt رو بلاک کرده؛ نگران نباش، متن میاد |
| بعد از ری‌استارت حافظه پاک شد | `HISTORY_FILE` رو یه مسیر دائمی بذار |

## امنیت
- فایل `.env` (توکن + کلید) رو **هیچ‌جا** آپلود/فوروارد نکن.
- اگه توکن لو رفت: BotFather → `/revoke` → توکن جدید بگیر و `.env` رو عوض کن.
- می‌تونی با `ALLOWED_CHAT_ID=<آیدی عددی چت خودت>` بازو رو فقط به خودت جواب بده
  (آیدی رو از بات `@userinfobot` بگیر).
