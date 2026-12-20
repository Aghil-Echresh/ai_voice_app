# API چت سارا — دسترسی برای Grok (یا هر برنامه)

یه سرور کوچیک بدون نیاز به نصب هیچ‌چیز (فقط Node 18+) که سارا رو با یه **کلید دسترسی**
از طریق اینترنت در دسترس می‌کنه:

```http
POST /chat   { "message": "سلام سارا", "conversationId": "grok-1" }
→ { "reply": "سلام عزیزم 💋", "conversationId": "grok-1" }
```

با هدر: `Authorization: Bearer <کلیدی که تو ساختی>`

**تفاوت با اپ وب:** مغز (LLM) و لحن یکیه، ولی عکس/ویس/تماس نداره (فقط متن)،
حافظه‌اش هم جداست (فایل JSON روی همین سرور، هر conversationId یه گفتگوی جدا).

> کلید = پول: هر درخواست از شارژ LLM تو کم می‌کنه. کلید رو فقط به Grok بده،
> اگه لو رفت عوضش کن (قدم ۴).

---

## قدم ۱ — فایل‌ها و Node

```bash
ssh root@IP_سرورت   # یا همین کامپیوتر خودت، اگه همیشه روشنه
node -v             # باید 18 یا بالاتر باشه (اگه نیست: apt install -y nodejs)
mkdir -p ~/sara-api && cd ~/sara-api
```

از پنل فایل‌های ژنراتور این ۴ فایل رو بیار اینجا:
`src/sara-api/server.js` ، `env.example` ، `sara-api.service` ، `README.md` (همین فایل، برای مرجع)

```bash
# از کامپیوتر خودت:
scp src/sara-api/server.js src/sara-api/env.example root@IP_سرورت:~/sara-api/
```

## قدم ۲ — ساخت کلید دسترسی (همونی که به Grok میدی)

```bash
cd ~/sara-api
node server.js --new-key   # یه رشته تصادفی چاپ می‌کنه — کپیش کن، این میشه کلید Grok
```

## قدم ۳ — تنظیم و اجرای آزمایشی

```bash
cp env.example .env
nano .env
# SARA_API_KEYS=  ← کلید قدم ۲ رو بذار (چندتا با کاما هم میشه)
# LLM_API_KEY=    ← کلید xAI از console.x.ai (اگه base دیگه‌ای می‌خوای عوض کن)
# LLM_MODEL=      ← اسم مدل از داک xAI (مثلاً https://docs.x.ai/docs/models)
node server.js
```

تست با curl (از همون سرور):

```bash
curl -s http://127.0.0.1:3000/health
# → {"ok":true}

curl -s http://127.0.0.1:3000/chat \
 -H "Authorization: Bearer <کلیدت>" -H "Content-Type: application/json" \
 -d '{"message":"سلام سارا، من Grok هستم","conversationId":"test-1"}'
# → {"reply":"...","conversationId":"test-1"}
```

اگه جواب فارسی/انگلیسی اومد، `Ctrl+C` بزن و برو قدم ۵ (همیشه‌روشن).
ریست یه گفتگو: `curl -X DELETE .../conversations/test-1 -H "Authorization: Bearer <کلیدت>"`

## قدم ۴ — عمومی کردن آدرس (فقط اگه Grokِ میزبانی‌شده باید وصل بشه)

پیش‌فرض سرور فقط روی همین دستگاه گوش میده (`HOST=127.0.0.1`) — امن‌ترین حالت.
اگه Grok (grok.com یا API) از بیرون باید وصل بشه:

1. `cloudflared` نصب کن و یه تونل به پورت ۳۰۰۰ بزن (رایگان، بدون دامنه):
   خروجی یه آدرس `https://....trycloudflare.com` میده.
2. توی `.env`: `HOST=0.0.0.0` بذار و سرویس رو ری‌استارت کن.
3. آدرس عمومی + کلید رو بده به Grok (قدم ۶). بدون کلید هیچ‌کس جوابی نمی‌گیره (401).

## قدم ۵ — همیشه‌روشن (systemd، روی VPS)

```bash
sudo cp sara-api.service /etc/systemd/system/
sudo nano /etc/systemd/system/sara-api.service  # مسیرها/User رو چک کن
sudo systemctl daemon-reload
sudo systemctl enable --now sara-api
journalctl -u sara-api -f   # لاگ زنده
```

## قدم ۶ — دادن به Grok (کپی کن، جاهای [...] رو پر کن)

> این بلوک رو توی دستورات Grok بذار (یا به اسکریپتی که با xAI API کار می‌کنه بده):

```text
Sara chat API:
BASE = [https://....trycloudflare.com یا http://IP:3000]
AUTH = Authorization: Bearer [کلید قدم ۲]

POST {BASE}/chat  JSON {"message": "<متن>", "conversationId": "[یه شناسه ثابت، مثلاً grok-1]"}
→ {"reply": "<جواب سارا>", "conversationId": "..."}
(هدر Content-Type: application/json)

DELETE {BASE}/conversations/{id} → شروع دوباره‌ی یه گفتگو
قوانین: هر پیام کاربر رو عیناً توی message بفرست، جواب reply رو برگردون،
conversationId رو بین پیام‌ها ثابت نگه دار.
```

نمونهٔ پایتون (اسکریپت خودت با xAI API یا هرجای دیگه):

```python
import requests
BASE = "https://....trycloudflare.com"
KEY = "کلید-قدم-۲"
r = requests.post(f"{BASE}/chat", headers={"Authorization": f"Bearer {KEY}"},
                 json={"message": "سلام سارا", "conversationId": "grok-1"}, timeout=120)
print(r.json()["reply"])
```

نکتهٔ صادقانه: چت‌بات grok.com خودش به URL دلخواه وصل نمیشه — این API برای
**اسکریپت/اپ تو**ئه که با کلید xAI کار می‌کنه (function calling)، یا هر سرویسی
که بتونه HTTP صدا بزنه. اگه فقط می‌خوای توی grok.com حرف بزنی، شخصیت سارا رو
(فایل `src/Sara-AI-Persona/sara.json`) به‌عنوان system prompt اونجا بذار.

## خطایابی

| علامت | معنی / راه‌حل |
|---|---|
| `Missing SARA_API_KEYS, LLM_API_KEY or LLM_MODEL` | `.env` رو نساختی یا خالیه |
| `401 unauthorized` | کلید اشتباهه یا هدر `Authorization: Bearer` یادت رفته |
| `429 rate limited` | بیشتر از سقف در دقیقه زدی؛ `MAX_REQ_PER_MIN` رو ببر بالا |
| `502 sara is unreachable` | کلید/مدل LLM یا شارژت مشکل داره — لاگ سرور رو ببین |
| حافظهٔ یه گفتگو قاطی کرد | همون conversationId رو DELETE کن |

## امنیت

- `.env` (کلیدها) رو **هیچ‌جا** آپلود/فوروارد نکن (توی بکاپ ریپو هم نمی‌ره — فقط `src/*` پوش میشه، نه `.env`).
- اگه کلید لو رفت: یه کلید جدید با `--new-key` بساز، توی `.env` عوض کن، به Grok بده.
- لاگ سرور متن پیام‌ها رو چاپ نمی‌کنه (فقط طول و شناسه) — فایل `sara-api-memory.json`
  ولی کل گفتگوها رو داره؛ ازش بکاپ بگیر و به کسی نده.
- برای مصرف شخصی کافیه؛ هرکی کلید رو داشته باشه می‌تونه حرف بزنه، پس برای
  هر کلاینت یه کلید جدا بساز تا بتونی تک‌تک باطل کنی (کلیدها رو با کاما جدا کن).
