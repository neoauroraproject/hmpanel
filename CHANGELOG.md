# Changelog

All notable changes to this project will be documented in this file.

## Workflow for Future Versions
1. After making significant changes, commit and push them to GitHub.
2. Set the new version in the root `VERSION` file (single source of truth), then run `node scripts/sync-version.js` to sync all `package.json` files.
3. Update this `CHANGELOG.md` file by adding a new section at the top for the new version.
4. Create a GitHub Release with the new version tag (e.g., `v1.5.3`). This triggers the CI/CD pipeline to build and publish the new Docker image to GHCR.

## [3.1.1] - 2026-12-21

> با پرمیوم ۳.۱.۱ منتشر شده است؛ هر دو را با هم به‌روزرسانی کنید.

- پنجره «چه چیزی جدید است» به سبک قبلی برگشت؛ مشکل اسکرول خوردن هدر و بیرون‌زدگی رفع شد.
- **پرمیوم — دکمه زیر پیام همگانی:** تا ۶ دکمه با اسم دلخواه؛ هر دکمه یا لینک است یا یکی از بخش‌های ربات (خرید، تمدید، کیف پول، پشتیبانی، دکمه‌های سفارشی و …). پیش‌نمایش شبیه تلگرام و ارسال آزمایشی هم دکمه‌ها را دارد.
- **پرمیوم — خرید کوتاه‌تر در ربات:** مرحله جدای «کد تخفیف دارید؟» حذف شد؛ بهترین کد تخفیف و «کد تخفیف دارم» حالا در صفحه پرداخت است. اگر فقط VPN فروخته شود منوی انتخاب نوع رد می‌شود و اگر فقط یک دسته باشد مستقیم پلن‌ها نمایش داده می‌شوند.
- **پرمیوم — هدیه در مراحل خرید:** هدیه‌های فعال در صفحه پرداخت ربات، مینی‌اپ و سایت نمایش داده می‌شوند و در پیام ثبت سفارش مشتری و پیام سفارش جدید مدیر توضیح داده می‌شوند.
- **پرمیوم — هدیه به‌جای تخفیف:** گزینه «کد تخفیف روی این سرویس‌ها فعال بماند» در هر هدیه. اگر خاموش باشد، تا وقتی هدیه فعال است روی سرویس‌های آن نمی‌شود کد تخفیف زد (ربات، مینی‌اپ و سایت؛ در سرور هم بررسی می‌شود).

## [3.1.0] - 2026-12-21

> با پرمیوم ۳.۱.۰ منتشر شده است؛ هر دو را با هم به‌روزرسانی کنید.

### آپدیت
- **پنجره «آپدیت جدید»:** وقتی نسخه تازه‌ای منتشر شود، به مدیر اصلی یک پنجره نمایش داده می‌شود؛ «آپدیت می‌کنم» مستقیم به تنظیمات ← درباره می‌رود. «بعداً» آن را برای ۲۴ ساعت پنهان می‌کند.
- پنجره «چه چیزی جدید است» حالا همه تغییرات از نسخه ۳.۰ تا امروز را نسخه به نسخه نشان می‌دهد.

### کلاینت‌ها
- **موبایل:** دکمه‌های بزرگ ویرایش و QR؛ حذف کوچک در گوشه؛ روشن/خاموش کوچک و دور از حذف.
- **هدر جمع‌وجور موبایل:** جستجو با آیکون و باز شدن انیمیشنی، فیلترهای «همه / آنلاین / رو به اتمام» و انتخاب پنل بهتر.
- **یک نشان حضور:** آیکون کاربر + تعداد + چراغ چشمک‌زن به‌جای دو نشان IP و HWID؛ با لمس، IPها و دستگاه‌ها باز می‌شوند.
- **فرم ویرایش ساده‌تر:** حالت پیش‌فرض «افزودن حجم» (ترتیب: افزودن، کاهش، تنظیم)، دکمه‌های ۱۰/۳۰/۵۰/۱۰۰ گیگ، نمایش «باقیمانده X از Y» و یادداشت، اینباندها و کاربران مجاز زیر «گزینه‌های بیشتر».
- **حذف با بازگشت حجم با تایید مدیر اصلی:** اگر نماینده کلاینتی را حذف کند که منقضی است، چند روز تا انقضا مانده یا حجم کمی دارد (شرط‌ها قابل تنظیم)، بازگشت حجم منتظر تایید می‌ماند. بخش «درخواست‌های حذف» در مدیریت ترافیک؛ نماینده پیام «در انتظار تایید» می‌بیند.
- **پاکسازی خودکار:** حذف خودکار کلاینت‌هایی که X روز از انقضایشان گذشته، با هشدار جدی و تایپ DELETE برای فعال‌سازی.
- لاگ حذف حالا وضعیت کامل کلاینت قبل از حذف را نگه می‌دارد (UUID، لینک ساب، اینباندها، flow و گروه).

### نماینده‌ها
- کارت شارژ داشبورد فقط موجودی و دکمه شارژ را نشان می‌دهد.
- هشدار قرمز وقتی ظرفیت کمتر از ۱۰ کاربر یا حجم کمتر از ۲۰۰ گیگ باشد.
- آیکون کیف پول آبی کنار منوی همبرگری در موبایل.

### ادمین‌ها
- شارژ سریع با چند پنل: اول پنل را انتخاب کنید.
- ترجمه کامل ماژول‌های پرمیوم در ویرایش ادمین و رفع بیرون‌زدگی در موبایل.
- راهنمای ⓘ به‌جای توضیحات طولانی زیر گزینه‌ها.

### پرمیوم ۳.۱.۰
- **فروشگاه:** داشبورد با کارت‌های کوچک و سفارش‌های اخیر (با اسکلتون)، صفحه‌بندی و مرتب‌سازی کدهای تخفیف، سیستم هدیه، مخاطبان بازاریابی در پیام همگانی ربات، پیشنهاد تمدید خودکار بعد از خرید در ربات و مینی‌اپ.
- **صفحه شارژ نماینده:** پلن‌های سرویس فعلی/آخرین خرید مستقیم باز می‌شود، کارت‌های پلن خواناتر، بخش پرداخت به‌ازای مصرف با دکمه‌های +/− و گیگ آماده، اسکرول به بالا در هر مرحله و رفع بیرون‌زدگی کارت به کارت در موبایل.
- **اشتراک‌های PAYG:** دکمه‌های واضح با هاور، کارت مرتب در موبایل و صفحه‌بندی.
- **بازاریابی:** جدول نتایج در موبایل به‌صورت کارت؛ نظرسنجی با نمودار میله‌ای و میانگین رضایت.
- **برندینگ:** دکمه ذخیره ثابت پایین صفحه.
- **دامنه اختصاصی:** آمار واضح بالای صفحه (کل، فعال با SSL، در حال راه‌اندازی، نیاز به بررسی).
- **هشدار قطعی سرویس (Neo Uptime):** اتصال به Neo Uptime در تنظیمات پرمیوم؛ ربات فروشگاه به مشتری‌های مرتبط قطعی طولانی و برگشت سرویس را اطلاع می‌دهد.

### Updates
- **"Update available" dialog:** the owner sees a dialog when a new version is out; "Update" opens Settings → About, "Later" hides it for 24 hours.
- The "What's new" dialog now lists every change since 3.0, version by version.

### Clients
- **Mobile:** big Edit and QR buttons; a small delete in the corner; a small on/off away from delete.
- **Compact mobile header:** a search icon that slides open, All / Online / Expiring soon chips and a better panel picker.
- **One presence badge:** user icon + count + blinking dot instead of separate IP and HWID badges; tap for IPs and devices.
- **Simpler edit form:** "Add traffic" by default (order: Add, Reduce, Set), 10/30/50/100 GB chips, "X left of Y", and note, inbounds and allowed users under "More options".
- **Refund on delete needs owner approval:** when a reseller deletes a client that is expired, close to expiry or low on traffic (configurable), the refund waits for approval. A "Delete requests" section in Traffic; the reseller is told it is pending.
- **Automatic cleanup:** deletes clients X days after expiry, behind a serious warning and typing DELETE to enable.
- The deletion log keeps the client's full pre-delete state (UUID, sub link, inbounds, flow and group).

### Resellers
- The dashboard top-up card shows just the balance and the button.
- Red alerts under 10 free clients or 200 GB left.
- A blue wallet icon next to the mobile menu button.

### Admins
- Quick top-up with several panels: pick the panel first.
- Premium modules fully translated in admin edit; no more overflow on mobile.
- ⓘ tips instead of long descriptions under options.

### Premium 3.1.0
- **Store:** dashboard with compact cards and recent orders (with skeletons), coupon pagination and sorting, gifts, marketing audiences in bot broadcasts, auto-renew offer after purchase in the bot and mini app.
- **Reseller top-up page:** the current/last-bought service's plans open directly, clearer plan cards, a pay-per-GB block with +/− and GB chips, scroll to top on each step, and the card-to-card section no longer overflows on phones.
- **PAYG subscriptions:** clear buttons with hover, tidy mobile cards and pagination.
- **Marketing:** results as cards on mobile; surveys with bars and average satisfaction.
- **Branding:** a sticky save bar at the bottom.
- **Custom domains:** clear stats at the top (total, live with SSL, in progress, need attention).
- **Outage notices (Neo Uptime):** connect Neo Uptime in Premium settings; the store bot tells affected customers about long outages and when service is back.

## [3.0.9] - 2026-12-19

### کلاینت‌ها
- **نمایش جداگانه HWID:** عدد «IP متصل» فقط IPهای زنده را نشان می‌دهد و ربطی به محدودیت HWID ندارد. حالا کنار آن، نشان جداگانه‌ای تعداد دستگاه‌های ثبت‌شده را در برابر «کاربر مجاز» نشان می‌دهد (مثلاً ۲/۳) و وقتی ظرفیت پر شود نارنجی می‌شود. فقط برای پنل‌های ۳x-ui نسخه ۳.۷ به بالا که HWID دارند؛ برای کلاینت‌های همان صفحه گرفته می‌شود و هر دقیقه به‌روز می‌شود.
- پنجره اتصال‌ها حالا دو بخش جدا دارد: IPهای متصل، و دستگاه‌های ثبت‌شده با مدل، سیستم‌عامل، آخرین اتصال و اثر انگشت کوتاه.
- **رفع:** اطلاعات دستگاه HWID هیچ‌وقت بارگذاری نمی‌شد، چون درخواست با GET فرستاده می‌شد و ۳x-ui فقط POST قبول می‌کند.

### Clients
- **HWID shown separately:** the "IP connected" count only covers live IPs and never reflected the HWID limit. A separate badge next to it now shows registered devices against "allowed users" (e.g. 2/3), amber when full. Only on 3x-ui 3.7+ panels with HWID; fetched for the clients on the current page and refreshed every minute.
- The connections dialog now has two sections: connected IPs, and registered devices with model, OS, last seen and a short fingerprint.
- **Fix:** HWID device info never loaded because the request used GET; 3x-ui only accepts POST.

## [3.0.8] - 2026-12-18

### پایداری
- **رفع قطعی پنل:** در پنل‌هایی با تعداد زیاد کلاینت، باز کردن داشبورد یا صفحه کلاینت‌ها حافظه بک‌اند را پر می‌کرد (`JavaScript heap out of memory`) و پنل چند ثانیه قطع می‌شد؛ در این فاصله درخواست‌ها و ورود با خطای ۵۰۲ رد می‌شدند. آمار این صفحه‌ها دیگر تنظیمات inboundها را برای تک‌تک کلاینت‌ها بارگذاری نمی‌کند و مصرف امروز و این ماه مستقیم در دیتابیس جمع زده می‌شود.
- پنجره «نسخه جدید» تغییرات همین نسخه را نشان می‌دهد.

### Stability
- **Panel outages fixed:** on panels with many clients, opening the dashboard or the clients page filled the backend memory (`JavaScript heap out of memory`) and the panel dropped for a few seconds, rejecting requests and logins with 502. These stats no longer load inbound settings for every client, and today's and this month's usage are summed in the database.
- The "New version" dialog now shows this version's changes.

## [3.0.7] - 2026-12-11

> با پرمیوم ۳.۰.۱۴ منتشر شده است؛ هر دو را با هم به‌روزرسانی کنید.

### PAYG
- **جلوگیری از کسر دوباره:** نسخه‌های قبلی هنگام خواندن مصرف ۰، نقطه «تا اینجا حساب شده» را هم صفر می‌کردند و مصرفِ قبلاً کسرشده دوباره کسر می‌شد. پرمیوم ۳.۰.۱۴ این نقطه را از سابقه کسرها بازیابی می‌کند و تا وقتی مصرف واقعی از پنل خوانده نشده، از صفر حساب نمی‌کند. بعد از به‌روزرسانی فقط مصرفِ واقعاً کسرنشده یک‌جا محاسبه می‌شود.

### پرمیوم
- دکمه واضح «خرید پرمیوم» در منو (بالا، کناری و موبایل) برای پنل‌های بدون لایسنس که پنجره فعال‌سازی/خرید لایسنس را باز می‌کند.
- **تمدید خودکار از کیف پول:** ربات ۱ تا ۲ روز بعد از خرید پیشنهاد فعال‌سازی می‌دهد؛ وقتی حدود ۱۰۰ مگ یا ۳۰ دقیقه باقی بماند، آخرین پلن مشتری از کیف پول تمدید می‌شود (قابل تنظیم در تنظیمات فروشگاه ← تلگرام).
- **بازاریابی خودکار:** شرط‌های متعدد برای هر پیام (سرویس فعال، PAYG، تعداد/مبلغ خرید، موجودی کیف پول، روز از آخرین خرید، روز تا انقضا، منبع) و رویدادهای جدید (شارژ کیف پول، شروع/تعلیق PAYG، ۳۰ روز بدون خرید).
- **نظرسنجی‌ها:** افزودن، حذف و ویرایش گزینه‌ها، نظرسنجی سفارشی با پاسخ تشکر.
- **آمار بازاریابی دقیق‌تر:** فقط پرداخت‌های واقعی (بدون تست و سفارش رایگان) و هر سفارش فقط یک‌بار به آخرین پیام ۷ روز قبلش نسبت داده می‌شود؛ «مشتریان پرداخت‌کننده جدید» و نرخ تبدیل ثبت‌نام به خرید.
- عکس‌های ارسالی مشتری در پشتیبانی در پنل و تلگرام ادمین نمایش داده می‌شود.
- حذف دسته‌بندی در محصولات دیجیتال.
- فاصله تب‌های بخش مشتریان فروشگاه با کادرهای آمار.

### ادمین‌ها و کلاینت‌ها
- ادمین‌های غیرفعال دیگر در صفحه شارژ اعتبار و لیست‌های انتخاب ادمین نمایش داده نمی‌شوند.
- حذف فیلتر «گروه‌ها» از صفحه کلاینت‌ها.

### PAYG
- **No double billing:** older builds reset the "billed up to here" mark to 0 whenever they read 0 usage, so already-billed traffic was charged again. Premium 3.0.14 restores the mark from the billing history and never bills from 0 without a real panel read. After updating, only genuinely unbilled usage is charged in one go.

### Premium
- A clear "Get Premium" button in the menu (top bar, sidebar and mobile) on unlicensed panels, opening the license activation / purchase dialog.
- **Wallet auto-renew:** the bot offers it 1–2 days after a purchase; at about 100 MB or 30 minutes left, the customer's last plan is renewed from the wallet (configurable in Store settings → Telegram).
- **Automated marketing:** multiple conditions per message (active service, PAYG, order count/total, wallet balance, days since last purchase, days to expiry, source) and new triggers (wallet top-up, PAYG started/suspended, 30 days without a purchase).
- **Polls:** add, remove and edit answers; custom polls with a thank-you reply.
- **More accurate marketing stats:** only real payments count (no tests or free orders), each order is credited once to the last message in the 7 days before it; new paying customers and signup → paid conversion.
- Photos customers send to support now show in the panel and in the admin's Telegram.
- Delete categories in digital products.
- Spacing between the store customers tabs and the stat boxes.

### Admins and clients
- Disabled admins no longer appear on the credit top-up page or in admin pickers.
- The "Groups" filter is removed from the clients page.

## [3.0.6] - 2026-12-06

### PAYG
- **رفع صفر ماندن مصرف حجمی PAYG:** متر PAYG مصرف کلاینت را از رکورد تنظیمات 3x-ui می‌خواند که شمارنده مصرف ندارد؛ نتیجه ۰ بود و مصرف واقعی ذخیره‌شده را هم صفر می‌کرد، پس هیچ مصرفی ثبت و کسر نمی‌شد. حالا از `/clients/traffic/{email}` خوانده می‌شود. (پرمیوم ۳.۰.۱۳ هم دیگر اجازه نمی‌دهد ۰/۰ مصرف ذخیره‌شده را پاک کند.) مصرف ثبت‌نشده قبلی در اولین دور متر یک‌جا محاسبه و از کیف پول کسر می‌شود.

### ادمین‌ها و کلاینت‌ها
- حذف ادمین دارای کلاینت (کلاینت‌ها فعال می‌مانند و نام ادمین گروهشان می‌شود)، حذف گروهی ادمین‌ها، و نمایش آنلاین‌ها فقط برای کلاینت‌های خود نماینده.
- نماینده‌ها دیگر ادمین‌های دیگر را در فیلتر گروه نمی‌بینند؛ پنل انتخاب‌شده در صفحه کلاینت‌ها برای هر ادمین جدا ذخیره می‌شود.

### اشتراک‌ها (Eylan / Pasarguard)
- لینک اشتراک واقعی کلاینت‌های Eylan/Pasarguard نمایش داده می‌شود.
- کانفیگ‌های WireGuard، OpenVPN و sing-box روی لینک اشتراک خودمان، از لینک اشتراک خود کلاینت خوانده می‌شود؛ دکمه «ورود به برنامه» برای پروفایل‌های OpenVPN.
- هر لینک اشتراک فقط به یک سرویس وصل می‌شود؛ پاکسازی تکراری‌ها فقط داخل یک پنل.

### PAYG
- **PAYG volume usage stuck at zero fixed:** the PAYG meter read usage from 3x-ui's client settings record, which has no usage counters. It got 0 and also wiped the stored usage, so nothing was ever recorded or charged. It now reads `/clients/traffic/{email}`. (Premium 3.0.13 also stops a 0/0 reading from wiping stored usage.) Usage that was never billed is charged in one go on the first meter run.

### Admins and clients
- Delete admins that still have clients (clients keep running, grouped under the admin's username), bulk delete admins, resellers only see their own online clients.
- Resellers no longer see other admins in the group filter; the selected panel on the clients page is remembered per admin.

### Subscriptions (Eylan / Pasarguard)
- The real Eylan/Pasarguard subscription link is shown.
- WireGuard, OpenVPN and sing-box configs on our sub link, read from the client's own sub link; "Import into app" button for OpenVPN profiles.
- One service per sub link; duplicate cleanup only within a panel.

## [3.0.5] - 2026-11-22

### نماینده‌ها
- **دکمه جدا و مشخص «شارژ حساب»** برای نماینده‌ها: بالای منوی کناری، بالای منوی موبایل و به‌صورت دکمه جدا در نوار بالای ظاهر مدرن؛ با تعداد رسیدهای در انتظار، و مستقیم وارد مراحل شارژ می‌شود.
- **کارت شارژ حساب در داشبورد نماینده:** باقیمانده حساب با نوار مصرف (قرمز وقتی رو به اتمام است)، دکمه بزرگ شارژ، و سه پلن اول برای شارژ سریع که مستقیم با همان پلن به پرداخت می‌روند.
- (پرمیوم ۳.۰.۶) دکمه «شارژ حساب» در صفحه شارژ حالا واقعاً مراحل شارژ را شروع می‌کند (قبلاً کاری انجام نمی‌داد).

### Resellers
- **A separate "Top up account" button** for resellers: at the top of the sidebar and the mobile menu, and as its own pill in the modern top bar; it shows waiting receipts and opens the top-up flow directly.
- **Top-up card on the reseller dashboard:** what is left with a usage bar (red when running low), a big top-up button, and the first three plans as one-tap shortcuts straight to checkout.
- (Premium 3.0.6) The "Top up account" button on the top-up page now actually starts the flow (it did nothing before).

## [3.0.4] - 2026-11-21

### پنل
- **اتصال محلی به 3x-ui روی همین سرور:** در ویرایش پنل، «پیدا کردن روی همین سرور» آدرس‌های داخلی را امتحان می‌کند (فقط آدرسی که توکن API پنل را بپذیرد) و سرعت را با مسیر دامنه مقایسه می‌کند. با روشن کردن آن، درخواست‌ها از مسیر داخلی سرور می‌روند و دامنه فقط برای لینک‌ها می‌ماند. اگر مسیر محلی قطع شود، ۵ دقیقه خودکار از دامنه استفاده می‌شود.
- **رفع کسر دوباره حجم در ریست مصرف:** ریست مصرف کلاینت فقط حجمی را که دوباره قابل استفاده می‌شود از ادمین کم می‌کند. اگر حجم کلاینت بعد از مصرف کم شده باشد (مثلاً ۱۹۷ گیگ مصرف و حجم ۱۰ گیگ)، ریست فقط ۱۰ گیگ کسر می‌کند، نه کل مصرف قبلی که قبلاً پرداخت شده بود.

### پرمیوم ۳.۰.۵
- **تحویل‌های دیجیتال کامل‌تر:** فیلتر با تعداد (نیاز به اقدام، تحویل‌شده، لغو/رد)، جستجو، وضعیت فارسی، و پنل سفارش با رسید و تاریخچه؛ تحویل کد، **تحویل بدون کد** (خارج از ربات)، تایید یا رد پرداخت، لغو، تغییر دستی وضعیت، **نمایش و ارسال دوباره کد**. سفارش لغو یا ردشده دیگر «منتظر تحویل» نمی‌ماند.
- **دکمه «ارسال تست برای من»** برای پیام همگانی، پیام‌های ربات، پیام‌های مسیر مارکتینگ (وفاداری، بازگشت مشتری و …) و پیام‌های محصول دیجیتال؛ فقط به چت ادمین فروشگاه همان ادمین فرستاده می‌شود.
- **وفاداری مشتری** در جزئیات مشتری حالا با هر تغییر خودکار ذخیره می‌شود.

### Panel
- **Local connection to a 3x-ui on this server:** in the panel edit dialog, "Find it on this server" tries local addresses (only one that accepts the panel's API token counts) and compares speed with the domain. Once on, API calls go over the server's internal path and the domain stays for links. If the local path fails, the domain is used automatically for 5 minutes.
- **Fixed double charge on usage reset:** resetting a client's usage now bills the admin only for the traffic it makes usable again. If the client's volume was lowered after use (e.g. 197 GB used, volume 10 GB), the reset bills 10 GB, not the earlier usage that was already paid for.

### Premium 3.0.5
- **Fuller digital deliveries:** filters with counts (needs action, delivered, cancelled/rejected), search, readable statuses, and an order panel with receipt and history: deliver a code, **deliver without a code** (outside the bot), approve or reject payment, cancel, change status by hand, **show and resend the code**. Cancelled or rejected orders no longer stay "waiting for delivery".
- **"Send test to me" button** for broadcasts, bot messages, marketing journey messages (loyalty, win-back…) and digital product messages; it goes only to that admin's own store admin chat.
- **Customer loyalty** in customer details now saves on every change.

## [3.0.3] - 2026-11-19

### پنل
- **عملیات گروهی ادمین‌ها با انتخاب محدوده:** همه پنل‌ها، فقط یک پنل 3x-ui، یا پنل پلاس (Eylan/Pasarguard). برای پنل پلاس می‌توانید دسترسی را روشن/خاموش کنید و حجم، روز و ظرفیت را تغییر دهید (نیاز به پرمیوم ۳.۰.۲).

### نمایندگی و افزایش اعتبار (پرمیوم ۳.۰.۲)
- **تب جدید «نماینده‌ها» برای مدیر کل:** باقیمانده، روزها، کاربرها، رسیدهای در انتظار و دکمه مشخص **شارژ** برای هر نماینده؛ جستجو و فیلتر «رسید در انتظار»، «تایید خودکار» و «رو به اتمام».
- **تایید خودکار** روی کارت هر نماینده؛ با روشن شدن، به خود نماینده در تلگرام اطلاع داده می‌شود و در صفحه شارژ و ربات هم می‌بیند که رسیدش فوری تایید می‌شود.
- **پرداخت به‌ازای مصرف برای ادمین‌ها:** پلن با قیمت هر گیگ؛ نماینده هر مقدار بخواهد شارژ می‌کند، رسید می‌فرستد و بعد از تایید، حجم به حسابش اضافه می‌شود و با مصرف کم می‌شود.
- **صفحه شارژ نماینده:** کارت حساب با باقیمانده، انقضا، کاربرها و دکمه بزرگ «شارژ حساب».
- **ربات:** منوی نمایندگی مرتب‌تر با موجودی حساب متصل، دکمه‌های پلن با حجم و روز، انتخاب حجم برای پلن‌های به‌ازای مصرف، و پیام تایید فوری.
- رفع خطایی که در صورت شکست تایید خودکار، خود ثبت خطا هم از کار می‌افتاد.

### Panel
- **Bulk admin actions with a scope:** all panels, one 3x-ui panel, or Panel Plus (Eylan/Pasarguard). For Panel Plus you can turn access on or off and change traffic, days and capacity (needs Premium 3.0.2).

### Agency and top-ups (Premium 3.0.2)
- **New Resellers tab for the super admin:** what each reseller has left, days, users, waiting receipts and a clear **Top up** button, with search and filters for waiting receipts, instant approval and running low.
- **Instant approval** on each reseller card; turning it on tells the reseller in Telegram, and their top-up page and the bot say their receipts are approved right away.
- **Pay as you go for admins:** a plan priced per GB; resellers top up any amount, send a receipt, and after approval the traffic is added and goes down as they use it.
- **Reseller top-up page:** an account card with balance, expiry, users and a big Top up button.
- **Bot:** a cleaner agency menu with the linked account's balance, plan buttons with GB and days, GB choices for pay-as-you-go plans, and an instant-approval message.
- Fixed the error handler crashing when an instant approval failed.

## [3.0.2] - 2026-11-19

### پنل
- **تاریخچه ترافیک:** لیست ادمین‌ها دیگر از کنار صفحه بیرون نمی‌زند؛ در چند ردیف می‌شکند و وقتی ادمین‌ها زیاد باشند جستجو دارد. همه ادمین‌ها نمایش داده می‌شوند (نه فقط ۱۰۰ تای اول).
- **لاگ حذف سرویس:** وقتی کلاینتی حذف می‌شود، حجم، مصرف، تاریخ انقضا، تعداد کاربر، پنل و تاریخ ساختش در لاگ عملیات می‌ماند. حذفی که مدیر کل روی کلاینت یک نماینده انجام دهد حالا در لاگ همان نماینده هم دیده می‌شود.
- **عملیات گروهی روی ادمین‌ها:** چند ادمین را تیک بزنید و یک‌جا فعال یا غیرفعال کنید، حجم، روز یا ظرفیت کاربر اضافه یا کم کنید، یا دسترسی اینباندها را بدهید یا بگیرید. ادمین‌های حجم جدا برای هر پنل روی همه پنل‌های محدودشان تغییر می‌کنند.

### Panel
- **Traffic history:** the admin list no longer runs off the page; it wraps onto several rows and gets a search box when there are many admins. All admins are listed, not only the first 100.
- **Deleted services in the log:** when a client is deleted, its volume, usage, expiry, user limit, panel and creation date stay in the action log. Deletions the super admin makes on a reseller's client now also show in that reseller's log.
- **Bulk actions on admins:** tick several admins to enable or disable them, add or remove traffic, days or client capacity, or grant or revoke inbounds in one go. Per-panel admins change on every limited panel.

## [3.0.1] - 2026-11-19

### پنل
- **پیش‌فرض بعد از آپدیت:** ظاهر جدید با منوی کناری. ظاهر کلاسیک همچنان از منوی ظاهر قابل انتخاب است.
- **معرفی نسخه جدید:** بنر صفحه ورود حذف شد. بعد از هر آپدیت، مدیر اصلی یک بار پنجره «چه چیزی جدید است» را بعد از ورود می‌بیند.
- صفحه ورود ساده‌تر و نسخه پنل پایین آن نمایش داده می‌شود.
- **جزئیات کلاینت بازطراحی شد:** مصرف، انقضا با روزهای باقیمانده، پنل، اینباندها و لینک‌های اشتراک با کپی، باز کردن و QR.
- **اتصال به پنل‌های ثنایی از طریق پروکسی:** اگر سرور نتواند مستقیم به 3x-ui وصل شود، درخواست‌ها از پروکسی SOCKS5 یا HTTP عبور می‌کنند. حالت «فقط وقتی مستقیم نشد» یا «همیشه»، با چسباندن لینک و تست با یک پنل (تنظیمات ← عمومی).
- **ظرفیت هر پنل:** حداکثر تعداد کلاینت برای هر پنل. وقتی پر شود کلاینت جدید ساخته نمی‌شود و فروشگاه آن را برای خرید جدید نشان نمی‌دهد؛ تمدید سرویس‌های فعلی کار می‌کند.
- **گروه‌ها:** گروه کلاینت‌ها حالا در خود پنل هم ذخیره می‌شود، روی همه نوع پنل کار می‌کند و فیلتر «گروه» در لیست کلاینت‌ها اضافه شد. گروه ثنایی همچنان در صورت پشتیبانی همگام می‌شود.
- **پیام روی لینک ساب:** متنی که در تنظیمات پورتال می‌نویسید در برنامه‌های کلاینت نمایش داده می‌شود.
- پنجره ظاهر در منوی کناری دیگر بیرون از صفحه باز نمی‌شود.
- **آپدیت خودکار پرمیوم:** بعد از آپدیت پنل، اگر لایسنس فعال باشد باندل پرمیوم هم خودکار به‌روز می‌شود و `update.sh` نتیجه را نشان می‌دهد.

### فروشگاه و ربات (پرمیوم)
- **شارژ اضطراری** در صفحه ساب همه قالب‌ها نمایش داده می‌شود و فقط برای سرویس‌های خریداری‌شده (نه تست). شارژهای اضطراری اخیر حالا یک تب جدا در فروشگاه دارند.
- **قوانین سرویس** (فروشگاه ← تنظیمات ← قوانین سرویس):
  - **نحوه تمدید:** اضافه شدن به باقیمانده، شروع دوره از نو، یا **رزرو** تا وقتی سرویس فعلی تمام شود و بعد خودکار شروع شود.
  - **نام کاربری سرویس‌های جدید:** از نام تلگرام، پیشوند + شماره، یا پیشوند + کد تصادفی؛ تکراری بودن همیشه بررسی می‌شود.
  - **خرید حجم یا زمان اضافه** از صفحه سرویس در ربات، با پرداخت از کیف پول.
  - **پلن دلخواه:** مشتری حجم و مدت را در محدوده‌ای که تعیین می‌کنید انتخاب می‌کند و قیمت خودکار حساب می‌شود.
  - **تیکت پشتیبانی:** مشتری از ربات پیام می‌فرستد و ادمین با Reply در چت ادمین جواب می‌دهد.
- **لیست قیمت** و **آموزش‌ها** به‌عنوان دکمه‌های منوی ربات؛ متن صفحه پشتیبانی (مثلاً آیدی پشتیبان) قابل تنظیم است.
- پنل‌های پر در خرید جدید ربات و فروشگاه وب نمایش داده نمی‌شوند.
- **پروکسی ربات تلگرام:** چسباندن لینک پروکسی و تست هم‌زمان مسیر مستقیم و پروکسی.

### Panel
- **Default after updating:** the new look with the side menu. The classic look is still available from the appearance menu.
- **What's new:** the login banner is gone. After each update, the main admin sees a "What's new" window once after logging in.
- Simpler login page that shows the panel version.
- **Redesigned client details:** usage, expiry with days left, panel, inbounds and subscription links with copy, open and QR.
- **Reach 3x-ui panels through a proxy:** when this server cannot connect to a panel directly, requests go through a SOCKS5 or HTTP proxy, either only when direct fails or always. Paste a link and test it against a panel (Settings → General).
- **Panel capacity:** a maximum number of clients per panel. When full, no new clients are created and the store stops offering it for new purchases; renewals keep working.
- **Groups:** client groups are now also stored in the panel, work on every panel type, and the client list has a group filter. The 3x-ui group still syncs where supported.
- **Subscription message:** text set in the portal settings shows in client apps.
- The appearance window in the side menu no longer opens off screen.
- **Premium auto-update:** after a panel update, an active license also updates the Premium bundle, and `update.sh` reports the result.

### Store and bot (Premium)
- **Emergency recharge** shows on the subscription page in every theme, only for purchased (not test) services. Recent emergency recharges have their own Store tab.
- **Service rules** (Store → Settings → Service rules):
  - **How renewals apply:** add to what is left, start a fresh period, or **reserve** until the current service runs out and then start automatically.
  - **Names for new services:** from the Telegram name, prefix + number, or prefix + random code; uniqueness is always checked.
  - **Buy extra volume or time** from the service page in the bot, paid from the wallet.
  - **Custom plan:** customers pick volume and duration within your limits and the price is calculated.
  - **Support tickets:** customers message support from the bot and admins answer by replying in the admin chat.
- **Price list** and **Tutorials** as bot menu buttons; the support page text (e.g. your support account) is configurable.
- Full panels are left out of new purchases in the bot and the web store.
- **Telegram bot proxy:** paste a proxy link and test the direct and proxy routes side by side.

## [3.0.0] - 2026-11-18

### ظاهر جدید (قابل انتخاب)
- **ظاهر مدرن برای کل پنل و ماژول‌های پرمیوم.** داشبورد، کلاینت‌ها، ادمین‌ها، پنل‌ها، تاریخچه ترافیک و صفحه‌های پرمیوم ساختار، نمودار و چیدمان تازه دارند. منو بالا یا کناری قابل انتخاب است. ظاهر قبلی پیش‌فرض می‌ماند؛ مدیر کل می‌تواند پیش‌فرض کل پنل را عوض کند و هر کاربر هم ظاهر خودش را انتخاب می‌کند.
- همه کلیدهای روشن/خاموش حالا سوییچ واضح با متن «روشن/خاموش» هستند.
- **منوی پرمیوم:** دکمه طلایی جدا در منوی بالا که با رفتن موس روی آن، مگامنوی همه ماژول‌های پرمیوم باز می‌شود. بدون لایسنس، ماژول‌ها قفل‌شده نمایش داده می‌شوند و دکمه خرید از ربات و سایت دارد.
- **شخصی‌سازی منوی بالا:** هر کاربر انتخاب می‌کند کدام صفحه‌ها (تا ۷ تا) و به چه ترتیبی در منوی بالا باشند. با پرمیوم فعال، فروشگاه و افزایش اعتبار به‌طور پیش‌فرض بالا هستند.

### ادمین‌ها
- ساخت ادمین به‌صورت مرحله‌به‌مرحله؛ نوع حجم (کلی یا جدا برای هر پنل) همان اول انتخاب می‌شود.
- **شارژ سریع:** افزایش حجم هر پنل، ظرفیت کاربر و روز از یک پنجره، بدون رفتن به تب دسترسی‌ها.
- دسترسی ماژول‌های پرمیوم هر ادمین از همان صفحه ادمین‌ها تنظیم می‌شود.

### فروشگاه و ربات (پرمیوم)
- **رفع ارسال تکراری سفارش:** هر سفارش جدید فقط یک پیام در ربات ادمین می‌سازد و به‌روزرسانی‌ها همان پیام را ویرایش می‌کنند (قبلاً تا ۳ بار می‌آمد).
- کد تخفیف در سفارش و پیام ربات نمایش داده می‌شود؛ بخش کد تخفیف بازطراحی شد (محدوده واضح، تاریخچه استفاده، فعال/غیرفعال). رفع خطایی که با ذخیره دوباره، کد محدود را برای کل فروشگاه باز می‌کرد.
- ربات: خلاصه قیمت خواناتر، دکمه بازگشت در همه مراحل، خطاهای کد تخفیف به فارسی، جستجوی سفارش و تنظیمات سریع برای ادمین.
- **محصولات دیجیتال:** نمای کلی موجودی و فروش، هشدار کمبود موجودی، کارت محصول با روشن/خاموش، کپی و حذف، و ساخت گروهی پک‌های تلگرام استارز از روی قیمت ۱۰۰ استارز.
- **نرخ استارز:** به‌جای «استار به ازای هر تومان»، قیمت ۱۰۰ استارز را وارد می‌کنید و قیمت هر استار و مثال حساب می‌شود.
- **پرداخت به‌ازای مصرف:** داشبورد جدید (درآمد ۳۰ روز، پردرآمدترین سرویس‌ها، مشتری‌های رو به اتمام موجودی) و فیلتر وضعیت‌ها. مشتری می‌تواند سرویسش را از ربات کامل حذف کند و ادمین هم از پنل؛ کانفیگ از پنل هم پاک می‌شود. با تمام شدن موجودی سرویس فقط غیرفعال می‌شود.
- **نمایندگی:** صفحه راه‌اندازی فروش نمایندگی با چک‌لیست و پیش‌نمایش پیشنهاد. رفع شارژ نمایندگان با حجم جدا برای هر پنل که در بعضی پلن‌ها حجم را اضافه نمی‌کرد، و جلوگیری از دو بار تمدید هنگام تلاش مجدد.
- شارژ اضطراری برای مشتری‌هایی که حجم یا زمانشان تمام شده، و ویجت‌های ربات (نمودار مصرف، پیگیری سفارش).

### نصب و حذف
- **حذف کامل پنل از سرور:** حذف‌کننده دیگر سرویس systemd، کانتینرها، والیوم‌ها، شبکه، ایمیج‌ها و فایل‌های موقت را جا نمی‌گذارد؛ نصب دوباره بدون خطا انجام می‌شود. نصب‌کننده کانتینرهای باقی‌مانده از نصب قبلی را هم پاک می‌کند.
- اطلاعات دستگاه (سیستم‌عامل، نام میزبان) هنگام فعال‌سازی لایسنس ارسال می‌شود تا در پنل لایسنس قابل شناسایی باشد.

### New look (optional)
- **Modern UI for the whole panel and the Premium modules**, with new structure, charts and layouts. Top or side navigation. The classic look stays the default; the super admin sets the panel-wide default and each user can pick their own.
- Every on/off control is now a clear switch with an On/Off label.
- **Premium menu:** a separate gold button in the top bar opens a mega menu of every Premium module on hover. Without a license the modules show locked, with buttons to buy in the Telegram bot or on the website.
- **Customizable top menu:** each user picks which pages (up to 7) sit in the top bar and in what order. With Premium active, Store and Reseller sales are pinned by default.

### Admins
- New admin creation is a step-by-step wizard; shared or per-panel traffic is chosen first.
- **Quick top-up:** add per-panel GB, client capacity and days from one dialog.
- Premium module access per admin is managed on the Admins page.

### Store and bot (Premium)
- **Fixed duplicate order notifications:** a new order now creates one admin message and later updates edit it (it used to arrive up to 3 times).
- Orders and bot messages show the coupon used. The coupon section is redesigned (explicit scope, usage history, enable/disable). Fixed a bug where re-saving a limited coupon opened it to the whole store.
- Bot: clearer price summary, back buttons on every step, Persian coupon errors, order search and quick settings for admins.
- **Digital goods:** stock and sales overview, low-stock warnings, product cards with on/off, duplicate and delete, and bulk creation of Telegram Stars packs from the price of 100 stars.
- **Stars rate:** enter the price of 100 stars instead of "stars per toman"; the per-star price and an example are shown.
- **Pay-as-you-go:** new dashboard (30-day revenue, top services, customers about to run out) and state filters. Customers can delete their service from the bot and admins from the panel; the config is removed from the panel too. An empty wallet only disables the service.
- **Resellers:** setup hub with a checklist and an offer preview. Fixed per-panel reseller top-ups that dropped the plan's traffic in some cases, and retries that extended the expiry twice.
- Emergency recharge for customers who ran out of traffic or time, and bot widgets (usage chart, order tracker).

### Install and uninstall
- **Uninstall now removes everything it should:** the systemd service, containers, volumes, network, images and temp files, so reinstalling works. The installer also clears containers left by an earlier install.
- License activation sends device info (OS, hostname) so the license panel can label each device.

## [2.5.23] - 2026-11-11

### رفع اشکال
- **خطای Internal error در ساخت عمده کلاینت.** با حجم اعشاری مثل ۰.۲ گیگ (۲۰۰ مگ)، ساخت عمده از صفحه کلاینت‌ها خطا می‌داد. حالا حجم و زمان قبل از ذخیره به عدد صحیح گرد می‌شوند؛ همین اصلاح در ساخت تکی، ویرایش و افزایش روز به‌صورت گروهی هم اعمال شد.
- **پشتیبانی از ثنایی (3x-ui) نسخه 3.11.** مرجع API حالا `docs/api311.json` است. قبلاً نام فایل‌های `api310`/`api311` اشتباه به‌صورت 3.1.x خوانده می‌شد و پنل‌های 3.10 و 3.11 با مشخصات 3.9 شناسایی می‌شدند.
- خطای 404 در تست اتصال دیگر «پنل 3x-ui نیست» نمی‌گوید؛ حالا توضیح می‌دهد که مسیر پایه (web base path) یا پورت پنل در آدرس اشتباه است یا جا افتاده.

### Fixed
- **Bulk client creation no longer fails with an internal error** for fractional sizes such as 0.2 GB. Byte and time values are rounded before they are stored; the same fix covers single create, edit and bulk extend by days.
- **3x-ui 3.11 support.** `docs/api311.json` is now the reference spec. Spec files `api310`/`api311` were parsed as 3.1.x, so 3.10/3.11 panels resolved against the 3.9 spec.
- A 404 from the connection test no longer says "not a 3x-ui panel". 3x-ui returns 404 for unknown routes (a bad token gets 401 since 3.11), so the message now points at a missing web base path or wrong port.

## [2.5.22] - 2026-11-09

### بهبود
- جستجوی کلاینت‌ها حالا علاوه بر نام و ایمیل، در یادداشت، نام کاربری پنل مقصد و UUID هم جستجو می‌کند.

### Improved
- Client search now also matches notes, the provider username and the UUID, not only the name/email.

## [2.5.21] - 2026-11-09

### افزوده شد
- **زیرساخت ماژول مارکتینگ.** جدول‌های ورود از لینک‌های ردیابی، رویدادهای چرخه عمر مشتری، سفرهای پیام خودکار، نظرسنجی‌ها، صف محتوا و کمپین‌ها، و تعریف ماژول `marketing` (وابسته به فروشگاه). خود ماژول همراه پریمیوم ۲.۵.۲۴ عرضه می‌شود و به پلن لایسنسی نیاز دارد که آن را شامل شود.
- کتابخانه رسمی Claude (`@anthropic-ai/sdk`) برای پیش‌نویس محتوای هوشمند در ماژول مارکتینگ.
- دسترسی‌های جدید کلید API: `marketing.read` و `marketing.write` برای اپ دسکتاپ.

### Added
- **Marketing module groundwork.** Tables for tracked link arrivals, customer lifecycle events, automated message journeys, surveys, the content queue and campaigns, plus the `marketing` module definition (depends on Store). The module itself ships with Premium 2.5.24 and needs a license plan that includes it.
- The official Claude SDK (`@anthropic-ai/sdk`) for AI content drafts in the marketing module.
- New API key scopes `marketing.read` and `marketing.write` for the desktop app.

## [2.5.20] - 2026-11-03

### رفع مشکل
- در نسخه PWA (موبایل)، نوار عملیات گروهی کلاینت‌ها (حذف/ویرایش دسته‌ای) دیگر زیر منوی پایین نمی‌رود و بالای آن نمایش داده می‌شود.

### افزوده شد
- دستور `sudo hm admin reset-login` (یا گزینه ۱۴ منوی `hm`): نمایش نام کاربری ادمین اصلی و تغییر نام کاربری، رمز یا هر دو.

### Fixed
- **PWA clients bulk-action bar sits above the bottom tab bar.** In the installed app on mobile, the bulk delete/edit bar no longer hides behind the bottom navigation.

### Added
- `sudo hm admin reset-login` (alias `hm reset-login`, menu option 14) shows the owner username and changes the username, the password, or both.

## [2.5.19] - 2026-11-03

### امنیت لایسنس Premium
- لایسنس Premium حالا با امضای دیجیتال سرور لایسنس (Ed25519) چک می‌شود. تغییر تاریخ انقضا یا ماژول‌ها در دیتابیس دیگر Premium را فعال یا تمدید نمی‌کند.
- پنل هنگام روشن شدن و هر روز، لایسنس امضاشده را از سرور لایسنس تازه می‌کند.
- لایسنس جعلی یا دست‌کاری‌شده فقط Premium را خاموش می‌کند و هیچ داده‌ای پاک نمی‌شود. با فعال‌سازی دوبارهٔ یک لایسنس معتبر همه‌چیز برمی‌گردد.
- لایسنس‌های معتبر فعلی بعد از آپدیت خودکار کار می‌کنند و نیازی به فعال‌سازی دوباره ندارند.

### Premium license security
- Premium is unlocked only by an Ed25519 lease signed by the license server. Editing the expiry or modules in the database no longer grants or extends Premium.

## [2.5.18] - 2026-11-01

### Fixed
- **Store and Premium settings survive restarts and updates.** Every boot's schema push dropped columns missing from the Prisma schema, resetting them to defaults: the type and days of store add-ons, a plan's base user limit, the store bot's menu layout, and which resellers an admin recharge plan is limited to. They are now part of the schema.
- **Time add-ons are restored.** Add-ons the reset turned into 0-user IP add-ons get their days back from their label on the next boot. Time add-ons with no number in the label must be edited by hand.
- **An admin can have more than one time add-on.** A leftover unique index blocked a second one.

## [2.5.17] - 2026-11-01

### Fixed
- **A client created while a sync is running is no longer treated as deleted.** The sync removed it as an orphan and refunded its volume, then re-added it from the panel as a client that was never charged. The reseller got a free client, and lowering its volume later returned nothing.

## [2.5.16] - 2026-10-31

### Fixed
- **Clients from a migration import get their unused volume back.** They were paid for on the old panel, so they have no charge in this ledger and lowering or deleting them returned nothing. Clients that arrived at the moment of a "Migration Import" now count as charged for their volume, on edit and on delete.

## [2.5.15] - 2026-10-31

### Fixed
- **Clients marked as charged but with no ledger rows get their refund.** Lowering or deleting them returned nothing because the cap read 0. Raising a client's volume now marks it as charged only when something was actually deducted, so a super-admin increase does not make a client refundable.

### Added
- **The action log says what came back.** Lowering a client's volume adds a "Returned to balance" line with the amount, or the reason nothing was returned.

## [2.5.14] - 2026-10-31

### Added
- **Client notes.** The create and edit client forms have a note field. It is saved on the client, sent to the panel (the 3x-ui comment) and shown under the username in the client list. Notes set directly in 3x-ui are picked up on sync.

### Fixed
- **Renaming a client works on 3x-ui.** The new name never reached the panel, so the edit failed with a "disappeared from the panel" error.
- **A client renamed directly in 3x-ui stays the same client.** Sync used to add it as a new client and delete the old one, losing its ledger link and refunding it.

## [2.5.13] - 2026-10-31

### Fixed
- **Unused volume comes back again when a reseller lowers or deletes a client.** The cap added in 2.5.11 read 0 for clients made in bulk (the charge is recorded on the first client of the batch) and for older ledger rows linked only by UUID, so nothing was refunded. Resellers whose account is marked USAGE because of another panel also got no refund on their ALLOCATION panels: the panel's own mode now decides, including when a client's volume is raised.
- **The dashboard traffic chart shows what the server really moved.** It only summed client counter changes between syncs, so it missed traffic the counters did not catch and everything on Eylan / Pasarguard panels. 3x-ui panels now use the server's network counters, and Eylan / Pasarguard panels record their client usage. Applies to new data only; earlier days keep their old values.

## [2.5.12] - 2026-10-27

### Fixed
- **Links and webhooks follow the panel's custom ports and current domain.** Public URLs (store bot webhook, mini app, storefront, portal and subscription links, admin login links, custom subscription domains) now include the HTTPS port chosen at install or in Settings → SSL → Panel ports, and use the domain from the live `.env`. Previously they kept the default port and could show the install-time server IP after SSL was issued for a domain (the container env is only read at create time). Requires Premium 2.5.21 for the store / bot links.

### Added
- Settings → SSL → Panel ports warns when the HTTPS port is not one Telegram accepts for webhooks (443, 80, 88, 8443).

## [2.5.11] - 2026-10-25

### Fixed
- **Reseller allocation was refunded for traffic the client had already used.** Lowering a client's volume credited the full difference back to the owning admin, and deleting a client refunded based on stale counters. Refunds now cover only the unused part (usage read live from the panel, falling back to the last synced value) and never exceed what was actually charged for that client, so imported/synced clients or repeated edits can no longer add quota to the admin.
- Switching a limited client to unlimited no longer refunds its whole volume.
- External panels (Pasarguard / Eylan): the delete refund is now capped the same way.
- Client edit form: "remove" can no longer take away the whole volume (0 = unlimited in 3x-ui).

## [2.5.10] - 2026-10-22

### Fixed
- **Telegram Stars payments now use the Telegram proxy.** Invoice creation and pre-checkout answers went straight to `api.telegram.org`, so Stars payments failed on servers where Telegram is only reachable through the proxy set in Premium settings. Premium (2.5.18+) now routes these calls through the same SOCKS5 / HTTP proxy; without Premium they stay direct.

## [2.5.9] - 2026-10-14

### Added
- **Reset main admin password from the server:** `sudo hm admin reset-password` (also `sudo hm passwd` and menu option 13). Updates the owner / SUPER_ADMIN hash, bumps `tokenVersion` to invalidate sessions, and syncs `INITIAL_ADMIN_PASSWORD` in `.env`.
- **One-liner for locked-out installs:** `bash <(curl -fsSL https://raw.githubusercontent.com/neoauroraproject/hmpanel/main/scripts/reset-admin-password.sh)` — documented in the README (EN/FA).

## [2.5.8] - 2026-10-13

### Fixed
- **USAGE-billed admins' clients are cut at their own volume even when 3x-ui shows them unlimited.** If a client of a usage-billed admin has a volume recorded in HMPanel (e.g. 10 GB), 3x-ui reads it as unlimited (0) and it has used its whole volume, HMPanel switches it off (reason: volume reached). Nothing is written to its volume, a manual disable is never overridden, and it is not turned back on while it is over its volume. The pool still only gates creating clients and the 24h grace period.

### Added
- Diagnostics: every client update now logs the `totalGB`/`enable` HMPanel sends, and the "volume reverted by 3x-ui" warning lists example clients, so it is visible whether a 0 comes from HMPanel or from 3x-ui.

## [2.5.7] - 2026-10-13

### Fixed
- **Restore loop against 3x-ui:** when 3x-ui flips restored volumes back to unlimited a poll later, the per-client back-off was reset by the brief restore, so HMPanel re-wrote ~30 clients every other minute. The count now survives a brief restore (2 tries, then every 30 min), and the one-time heal only ends after 5 consecutive clean syncs instead of one.

## [2.5.6] - 2026-10-13

### Added
- **3x-ui node health in volume diagnostics:** each sync reads the panel's node list and flags nodes that are offline, report a last error, or run a different 3x-ui version than the master. These are named in the "volume reverted" warning and shown in the Panels → volume conflicts window. A node older than the master (or enrolled with an admin API token before 3x-ui 3.10) accepts master pushes without applying them, and its snapshot then sets volumes back to unlimited (MHSanaei/3x-ui#6786).

## [2.5.5] - 2026-10-13

### Fixed
- **About showed an old version (e.g. 2.5.0) after updating:** Settings → About now reads `/api/public/app-version` (image `VERSION` file) instead of the cached GitHub update check; runtime version prefers `/app/VERSION` over a stale `APP_VERSION` env.
- **Stale frontend after update (missing Panel Ports card):** Docker frontend build now bakes `APP_VERSION` / `NEXT_PUBLIC_APP_VERSION` and writes `public/VERSION.txt`; nginx serves HTML with `Cache-Control: no-store` so browsers pick up new `/_next/static` chunks; `hm update` force-recreates nginx; PWA reloads once when UI build ≠ runtime version.
- **Panel Ports card** remains on Settings → SSL/TLS (below the SSL manager).

## [2.5.4] - 2026-10-13

### Fixed
- **Volume restore no longer hammers 3x-ui every minute.** When 3x-ui sets a restored volume back to unlimited (3x-ui 3.10 merges a node's snapshot over the master, so a node that still carries 0 overwrites it), HMPanel tries twice, logs one clear warning naming the cause, then retries every 30 minutes.
- **Stale UI after updates:** the service worker no longer serves the cached page of the previous build when the network is slower than 3s; cached pages are used only when offline.
- Misleading `re-enabling` wording removed from the panel-side disable diagnostic.

## [2.5.3] - 2026-10-13

### Fixed
- **New clients became unlimited on 3x-ui (2.5.2):** the post-create check read the volume from the wrong place and sent `totalGB=0` right after every create. New and edited clients now keep exactly the volume that was set.
- **Volumes no longer change on their own.** Sync never writes HMPanel's volume over 3x-ui and never lowers HMPanel's volume from 3x-ui (2.5.2 pushed HMPanel's value over volumes changed in 3x-ui).
- **One-time repair of volumes broken by 2.5.1:** right after updating, clients of usage-billed admins that were created with a volume but show unlimited (0) in 3x-ui get HMPanel's volume back, once per panel (ends when none remain or after 24h). Volumes that were simply changed in 3x-ui are left alone, and a later 0 set in 3x-ui is respected.
- One-shot repair claims no longer log unique-constraint errors in Postgres on every boot.

### Added
- **Panels → volume conflicts button:** lists clients whose 3x-ui volume is lower than HMPanel's (unlimited shown in red) and, only for the clients you select and confirm, writes HMPanel's volume to 3x-ui. Nothing else on the client changes; each push is audit-logged.

## [2.5.2] - 2026-10-13

### Fixed
- **USAGE-mode clients became unlimited on 3x-ui (regression in 2.5.1):** creates, edits and the sync "repair" sent `totalGB=0` for clients of usage-billed admins, so nothing enforced each client's own volume. The client's volume is now always the 3x-ui cap; the USAGE pool only decides when a pool-suspended client may come back on.
- **Automatic recovery:** sync now restores the real cap on 3x-ui from the panel database for clients whose cap was zeroed (up to 200 per panel per cycle), and switches off clients that already used their volume (`TRAFFIC_LIMIT`).
- **Per-panel ALLOCATION panels treated as USAGE:** a panel quota set to ALLOCATION is no longer overridden by the account-level USAGE mode; removed the boot-time ALLOCATION→USAGE rewrite of `AdminPanelQuota` and the top-up re-stamping.

### Notes
- Panel quota rows already rewritten to USAGE by 2.5.1 cannot be told apart automatically. Review mixed PER_PANEL admins in **Admins** and set ALLOCATION panels back by hand.

## [2.5.1] - 2026-10-12

### Added
- **Panel HTTP/HTTPS ports:** Settings UI and API to change published ports; nginx/`PUBLIC_HTTPS_PORT` wiring; install/update/`cli.sh` support.
- **Store loyalty / referral schema:** Prisma + critical-schema foundation for loyalty discounts and referral reward `batchIndex` (runtime UI remains Premium).
- **3x-ui api390 reference:** `docs/api390.json` for panel API parity notes.

### Fixed
- **USAGE / 3x-ui sync:** stronger panel sync and usage-mode helpers so clients stay enabled and quotas heal correctly.
- **Subscription feed / browser navigation:** more reliable config sourcing and host/transport handling.
- **PWA / SSL settings:** install-shell and SSL manager polish for production installs.

### Notes
- Full Store loyalty checkout, admin-confirmed referral rewards, and Telegram broadcast dedupe ship in Premium bundle.

## [2.5.0] - 2026-09-27

### Added
- Installable PWA, storefront/portal overhaul, and mobile app chrome for all themes (version bump release).

## [2.4.0] - 2026-09-27

### Added
- **Installable app (PWA) for Android and iOS:** web manifest (`/api/public/manifest.webmanifest`), service worker with app-shell caching and an offline page, iOS home-screen metadata, safe-area aware shell.
- **Auto-update on relaunch:** the app compares panel + premium versions (`/api/public/app-version`) on launch and when resumed, clears cached assets and reloads once when a new version is deployed. Premium runtime assets are now versioned.
- **Installed-app bottom navigation:** minimal tab bar (shown only in the installed app on mobile); the top bar and hamburger menu stay.
- **Install prompt:** one-tap install on Android, guided Add to Home Screen sheet on iOS.
- **Agency brand everywhere:** the Premium reseller-menu logo and name (`/api/public/app-brand`) now brand the login page, sidebar, mobile header, tab title and the app icon.
- **Faster start:** small dashboard/license summaries are persisted for instant first paint; login form works with iOS Keychain / Android password managers.

## [2.3.3] - 2026-09-20

### Added
- **PAYG device tiers schema:** `PaygPlan.deviceTiers`, subscription `limitIp` / `unitPriceExtra`.
- **Digital product messages:** `digitalOrderMessage`, `digitalGuideMessage` columns.

### Notes
- Runtime PAYG bot/UI and Digital Goods admin ship in Premium bundle 2.3.2.

## [2.3.2] - 2026-09-20

### Fixed
- **Docker build:** exclude `premium-modules/store-payg` from `tsconfig.build.json` so Community image compile no longer pulls the incomplete store graph (regression from 2.3.0/2.3.1). Full PAYG runtime remains in Premium bundle.

## [2.3.1] - 2026-09-20

### Added
- **Store bot buy labels:** `botBuyVpnLabel` / `botBuyDigitalLabel` on StoreProfile (migration) for configurable Buy hub button text.
- **Digital delivery message:** schema field for per-product / profile digital delivery text.

### Changed
- **PAYG metering:** clearer insufficient-wallet error payload; low-balance / suspend customer notifications from meter tick.

### Notes
- Full Telegram buy-hub, wallet ledger aggregation, and PAYG top-up UX ship in Premium bundle 2.3.1.

## [2.3.0] - 2026-09-20

### Added
- **Store Digital Goods & PAYG nav:** platform manifests and sidebar entitlements for `store-digital` / `store-payg` (activated via Premium license modules).
- **PAYG schema foundation:** Prisma models and migration for Pay As You Go settings, categories, plans, subscriptions, and usage ledger; community `store-payg` metering stubs.

### Fixed
- **Customer service attach:** search and subscription-link resolve run before category selection so attach-by-link works reliably.

### Notes
- Full Digital Goods / PAYG UI and fulfillment ship in Premium bundle 2.3.0. Service renew updates volume/expiry only and leaves manual inbounds untouched.

## [2.2.24] - 2026-09-19

### Changed
- **Panel sync CPU/RAM:** global sync is non-overlapping; traffic sync ~every minute and full structural sync ~every 5 minutes. Unchanged clients/inbounds are skipped; client updates are batched.
- **Monitoring:** server-status poll/broadcast interval raised from 3s to 5s.
- **Admin client caps:** typing `0` in create/edit sets unlimited (empty still means no change).

### Fixed
- Failed panel client updates enter a 5-minute cooldown so suspension retries do not hammer the panel.
- **Store bot `/admin`:** only the Chat ID saved in store bot settings can open the admin menu.
- **Forced channel gate:** after joining, `/start` and «عضو شدم» re-check membership; View channel + I joined buttons.

## [2.2.23] - 2026-09-16

### Added
- **Store bot forced channel:** stores can require Telegram channel membership before the bot responds. Non-members get a localized join prompt; membership verdicts are cached and the store admin bypasses the gate.
- **Customer block / restrict:** new customer status with `PATCH /premium-modules/store/customers/:id/status`. Blocked customers are ignored by the bot and locked out of storefront/Mini-App login. Restricted customers keep browsing but receipts never auto-approve.

### Fixed
- Provisioning: the 3x-ui driver now sends the client `id` (uuid) on create.
- Client updates no longer send the numeric `ClientRecord.id` to panels that bind `id` as the uuid string.
- Registered the missing `test.created` store bot i18n key.

## [2.2.22] - 2026-09-14

### Added
- **3x-ui 3.8.0:** bundled `docs/api380.json` is used when the connected panel reports 3.8.x. Happ-link / Discord-test / HWID-status flags are detected from that spec.
- **Bulk allowed users:** on 3.8+ panels, selected clients can set HWID/device limit in one `bulkAdjust` call (not per-client). Hidden on older panels.
- **Portal themes:** existing subscription templates show allowed HWID count when the panel is 3.8+.

### Changed
- Live onlines/IPs prefer documented 3.7+ paths (`/clients/onlines`, `GET /server/clientIps`) with the old inbound routes as fallback.
- Panel sync stores 3x-ui `limitHwid` into local `limitIp` so allowed-user counts stay aligned.
- Capability resolver no longer assigns a newer OpenAPI spec to an older unmatched panel version.

## [2.2.21] - 2026-09-14

### Fixed
- **Agency buy/renew:** creating or topping up a reseller no longer fails with `AdminInbound_inboundId_fkey` when the plan still points at inbound UUIDs that panel sync deleted. Live inbounds are resolved (current id, `panelInboundId`, or the panel’s current inbound set) before insert.
- **Unlimited traffic placement:** GLOBAL toggle is on the shared volume card; PER_PANEL is per panel in Permissions.

## [2.2.20] - 2026-09-13

### Fixed
- **Docker / login prerender:** auth persist hydration no longer crashes Next.js `next build` (`hasHydrated` on undefined).
- **Per-panel limits:** unlimited traffic no longer deletes `AdminPanelQuota` rows; client/day/device caps stay per panel.
- **Grace period:** reseller remaining stock is read from panel quotas, not the unused account-wide `balance`.
- **Extra Super Admin:** session admin is synced after login so they get the Super Admin shell; install owner cannot be deleted.
- **Payment owner:** add-balance cards/wallets resolve to the install owner, not an extra Super Admin with empty payment settings.

## [2.2.14] - 2026-09-12

### Fixed
- **Client suspend/reactivate:** traffic-balance scheduler now enables and disables clients on each panel by email via `updateClientOnPanel`, instead of the deprecated UUID `updateClient` path that 404s and logs `Failed to suspend client`.

## [2.2.5] - 2026-09-08

### Fixed
- **Reseller admin grants:** creating or editing a reseller now persists per-panel traffic (e.g. 10 GB on Eylan) and assigned native resources (OpenVPN / instances / Pasarguard groups) so the dashboard and Add Client form match what Super Admin ticked.
- **Inbound assignment:** editing a reseller no longer wipes Eylan/Pasarguard inbounds when only 3x-ui inbound ids are sent.

### Changed
- **Reseller dashboard:** calmer, mobile-first KPI and destination cards; traffic used is shown on the available-traffic card.
- **Add Client:** small Select all / Select none control on the inbound list.

## [2.2.4] - 2026-09-07

### Fixed
- **Storefront UI:** JSX syntax error in `StoreShell` header that broke Next.js / Docker builds.

## [2.2.3] - 2026-09-07

### Added
- **Theme Studio:** storefront starter skins (Atelier / Noir), theme assign/create/import/clone/export, and branding-aware shop skins.

### Fixed
- **Storefront branding:** published theme CSS variables apply on the Community shop page.

## [2.2.2] - 2026-09-07

### Fixed
- **Store order badge:** cancelled / rejected / expired orders no longer keep the “needs review” notification; sticky `pendingReview` rows are cleared on cancel and via schema ensure.
- **Admin traffic mode:** allocation vs usage is configured per panel (not only account-wide).

### Changed
- **Admin nav:** denser shared sidebar / mobile nav composition.

## [2.2.0] - 2026-09-06

### Added
- **Platform architecture baseline:** adapter/capability catalog for 3x-ui, Eylan, and Pasarguard; permission, policy Reserve/Commit, and feature entitlement engines; Core domain nav with Premium remaining a separate menu block.
- **Theme + payment structure:** Theme/ThemeVersion/ThemeAsset tables with import/export, payment gateway registry (`manual_bank`, `wallet`, plus stubs), and Admin Hub slots for provider access.
- **Platform scaffolding:** SchemaMigrationAdapter, Telegram Core, Bot API v1 (`hmp_` keys), Domain Event Bus, Job Center, and unified monitoring hub.
- **Feature flags:** `adapter_xui_v1`, `permission_engine_v1`, and `policy_reserve_v1` default **off** so createClient/traffic stay on the current path until explicitly enabled. `nav_v2`, `theme_marketplace_v1`, and `payment_plugins_v1` default on.

## [2.1.1] - 2026-09-04

### Added
- **Extra Super Admins (Community):** the installation owner can create or promote Super Admins with full panel access and no traffic, client, expiry, or inbound limits. Only that owner can delete or demote them; the owner account cannot be deleted, disabled, or demoted.

## [2.0.0] - 2026-08-31

### Added
- **Native multi-panel:** first-class `Panel` identity (`panelKey`, connection health, capability matrix) so 3x-ui, Eylan, and Pasarguard can coexist. 3x-ui path is unchanged; Eylan/Pasarguard need Premium `external-panels`.
- **Capability-aware UI:** Clients, Panels, monitoring, and backup hide or freeze actions the remote API does not support instead of faking zeros.

### Fixed
- Inbound/client sync metadata for external panels (`remoteUsername`, `remoteResourceId`) and safer freeze when Premium is unavailable.
- Docker image build: native panel orchestrator no longer imports Premium-only incident constants.
- Panels page: choose 3x-ui / Eylan / Pasarguard on add and edit; Eylan/Pasarguard use Panel Plus connection fields. Dashboard no longer reports Xray-stopped for native panels.
- Panels page: Eylan/Pasarguard use Panel Plus connection fields; panel type can be selected on add/edit; dashboard no longer reports Xray stopped for native panels.

## [1.8.32] - 2026-08-29

### Added
- **External panels (Premium):** schema for `StoreAddonGrant` extensions (`maxClients`, `allowedScope`), `ExternalClientRegistry`, and `external-panels` module manifest (Eylan + Pasarguard).
- **Admin branding:** HM Panel logo and favicon on admin routes (`/login`, app shell); store/portal keep user branding.
- **3x-ui API 3.7.0:** OpenAPI docs resolution, capability flags, and Dockerfile `docs/` copy.

### Fixed
- **Admin session security:** JWT `tokenVersion` revocation on disable, password change, and expiry.
- **Panel URL consistency:** `apiBaseUrl` / `webBasePath` sync on panel update and boot backfill.
- **Storefront checkout:** coupon type matching and auto-apply at checkout; Docker build typecheck fixes.
- **Admin update:** BigInt `expiryTime` comparison in reseller update path.

## [1.8.31] - 2026-08-19

### Changed
- **Unified storefront checkout:** guest shop, customer portal, and TMA now share the same buy/renew steps — category → products → name + add-ons → payment with a clear payable total and selectable coupons.

### Added
- **Coupon order type:** `StoreCoupon.checkoutKind` (`both` / `new` / `renewal`) so discount codes can be limited to first purchase or renewals.

## [1.8.30] - 2026-08-17

### Fixed
- **Premium update 502 loop:** Settings no longer auto-calls Reload plugins when the bundle fails to boot. A failed premium bootstrap keeps the panel in Community fallback instead of `process.exit` looping `/api/health`.
- **Unsafe bundle install:** premium bundles that declare `minPanelVersion` are rejected until `hm update` brings the panel image high enough.

### Changed
- Reload plugins is a manual button only. After Update bundle the backend still restarts once to load the new files.

## [1.8.25] - 2026-08-07

### Fixed
- **Cleanup / bulk delete:** expired-client cleanup and bulk delete now call 3x-ui `POST /panel/api/clients/bulkDel` **once per panel** (emails grouped by `Client.panelId`) instead of one HTTP delete per user. Legacy panels without `bulkDel` still fall back to sequential deletes. Cleanup remains no-refund.

### Added
- **Clients panel selector:** a clear chip/tab bar above the clients list for All panels + each accessible panel (super-admin and reseller). Create / bulk-create modals require choosing a panel when more than one is available, then show only that panel’s inbounds.
- **Admin multi-panel access:** create/edit reseller can enable multiple panels and tick inbounds under each panel (stored via existing `AdminInbound`).

## [1.8.24] - 2026-08-07

### Fixed
- **Inbound NODE attribution:** sync now resolves node names by both `nodeId` and node `guid`, correctly attributes transitive sub-nodes (projected with id 0), preserves the last known node name when `/panel/api/nodes/list` fails, and clears node fields when the panel reports zero registered nodes — so local master inbounds stay badge-free and remote nodes show real names (Turkey/Dubai/…) instead of a generic NODE label.

## [1.8.23] - 2026-08-07

### Fixed
- **Every inbound showed a blue "NODE" badge:** the badge now checks `nodeId > 0` only — local master-panel inbounds no longer show a badge, and remote node inbounds show the resolved node name (synced from `/panel/api/nodes/list`) instead of a generic label. `Inbound.nodeId` / `nodeName` / `originNodeGuid` are now persisted from the 3x-ui sync so the frontend can tell local and node-hosted inbounds apart.
- **Storefront categories appeared before "New Order":** the customer portal login page and the store landing page (before the customer even clicks سفارش جدید) both rendered a full category grid. Categories now only appear inside the actual order/renew flow, once the customer has started a new order.

## [1.8.19] - 2026-07-26

### Added
- **Subscription portals:** copy actions now offer both **Panel link** (`/s/…`) and **Native link** (`/sub/…`) across themes and the connection modal.
- **Store schema:** `StoreProfile.subscriptionLinkMode` (`hmpanel` | `native`) for per-store subscription URL delivery (used by Premium store).
- **Backup retention:** after each backup and after a successful update, keep only the newest archives (`HMPANEL_BACKUP_KEEP`, default 5) to avoid filling the disk.

### Fixed
- **Telegram support links:** bare `t.me/…` or `@username` no longer become relative `/p/T.me/…` URLs; branding/portal settings accept `@username` and normalize to `https://t.me/…`.
- **Reseller dashboard (RTL):** attention card icons no longer sit under the large numbers in Persian layout.

## [1.8.18] - 2026-07-25

### Fixed
- **Panel went offline during SSL issuance / domain change:** the workflow stopped Nginx before contacting the CA, so the panel (and the progress stream) died for the whole ACME run. Certificates are now obtained over the webroot Nginx already serves at `/.well-known/acme-challenge/`, and Nginx is only stopped as a last resort if webroot fails.
- **Domain change did not survive a restart:** `.env` was updated but the Nginx container keeps `PANEL_DOMAIN` from when it was created, and its entrypoint regenerates `nginx.conf` on every start — so any restart or reboot silently rebuilt the config with the previous domain. The container is now recreated instead of reloaded.
- **UI reported success while the panel was unreachable:** the post-issue verification in `ssl_transactional` was dead code because `ssl_issue` exited first. Issue, change-domain, enable, self-signed and repair now wait for `/api/health` on the target domain and automatically revert to HTTP if Nginx will not serve the certificate, so the panel is never left dark.
- **"Disable HTTPS" came back by itself** after any Nginx restart, because the config is generated from cert presence alone. A `.ssl_disabled` marker now persists the choice, and certificates are kept on disk instead of deleted (re-enabling no longer needs a new CA order and cannot hit rate limits).
- **`PORT_BUSY` on servers without `lsof`:** our own Nginx holding port 80 is what the webroot challenge needs, so it is no longer treated as a conflict.
- **`server_name localhost` after Enable HTTPS:** `hm ssl enable` never sourced `.env`, so the config was regenerated with an empty domain. The domain is now always resolved from `.env`.
- **Renewals for certificates first issued standalone** failed because Nginx owns port 80; renew now retries over the webroot.
- **Self-signed selected in the Change Domain wizard** silently ran ACME instead; it now adopts the new domain through the self-signed path.
- Failures return a human-readable `reason` (DNS not resolving, port 80 unreachable, invalid domain), and invalid domains are rejected before any change is made.

### Added
- `hm ssl` menu option **8) Change Panel Domain** — moves the domain from the terminal when the UI is unreachable.

---

## [1.8.17] - 2026-07-25

### Fixed
- **Restore never replaced the database (root cause):** `POSTGRES_USER` (`panel_user`) is the cluster **bootstrap superuser**, so `DROP ROLE panel_user` inside a `pg_dumpall --clean` archive can never succeed — not even as another superuser (`cannot drop role panel_user because it is required by the database system`). Every restore therefore aborted right after `DROP DATABASE`, leaving the panel with no `panel_db` and, after rollback, the old data.
- **New restore engine:** the dump's cluster-level statements are no longer executed. HMPanel now extracts only the `panel_db` payload, drops the database with `WITH (FORCE)`, recreates it owned by `POSTGRES_USER`, and loads the payload in a single transaction. Roles and passwords stay owned by `.env`.
- **`--clean` object drops:** `DROP TABLE` / `ALTER TABLE … DROP CONSTRAINT` lines are stripped, since the target database is created empty. `COPY … FROM stdin` blocks are passed through byte-for-byte so row data is never filtered.
- **Foreign roles in `GRANT`:** any non-bootstrap role named in the archive is recreated (login-less) before loading so grants resolve instead of aborting the restore.
- **Legacy `.sql` / `.sql.gz` restores** now go through the same engine, giving them true replace semantics instead of loading on top of existing rows.
- Removed the temporary-superuser workaround (`_hmpanel_restore_su`) — it could not work by design.

---

## [1.8.16] - 2026-07-25

### Fixed
- **Restore `current user cannot be dropped`:** `pg_dumpall -c` includes `DROP ROLE panel_user` while restore connected as `panel_user`. Restore now applies the dump via a temporary superuser (`_hmpanel_restore_su`), then drops it.
- **`panel_db` missing after failed restore:** If DROP DATABASE ran before DROP ROLE failed, heal/restore recreate an empty `panel_db` so the stack can recover and retry.
- **`BLUE: unbound variable`:** Added missing `BLUE` color in CLI.

---

## [1.8.15] - 2026-07-25

### Fixed
- **`hm restore` silent no-op:** CLI restore used `silent=true` and printed nothing on failure (looked like it did nothing). Human `hm restore` is now always verbose; errors always go to stderr.
- **Premium license missing after restore:** Premium/uploads are restored via Docker named volumes directly (no dependency on a healthy panel-app). Instance id is written to the host backups dir.
- **`scripts/restore-backup.sh`:** One-shot verbose restore that refreshes CLI then runs restore with full logs.

---

## [1.8.14] - 2026-07-25

### Fixed
- **Restore `role "postgres" does not exist`:** HMPanel uses `POSTGRES_USER=panel_user` (no DB role named `postgres`). Restore/heal/update now always connect with `-U panel_user` instead of assuming a `postgres` superuser role.

---

## [1.8.13] - 2026-07-25

### Fixed
- **Restore kept old data (critical):** While `panel-app` stayed connected, `pg_dumpall --clean` could not `DROP DATABASE panel_db`. Restore continued and applied **config only** (SSL domain changed) while admins/panels/clients stayed on the old DB. Restore now stops `panel-app`, terminates DB sessions, restores as postgres superuser with `ON_ERROR_STOP`, verifies Admin/Panel/Client counts, and refuses config-only success when a DB dump was present.
- **Headless `hm restore --json`:** Now returns real success/failure JSON and correct exit codes (previously always `exit 0`).
- **Heal:** Refreshes host `hm` CLI from GitHub so restore fixes apply without waiting for a Docker image rebuild.

---

## [1.8.12] - 2026-07-25

### Fixed
- **Update rollback crash:** On migration failure, `update.sh` ran `compose down` then `hm restore`, which failed with `No such container: hmpanel-postgres`. Rollback now keeps/starts postgres+redis first, then restores.
- **Update Redis unhealthy:** Before migrations, recreate Redis so `requirepass` matches `.env` (avoids `dependency redis failed to start` after restore).
- **Emergency heal:** `scripts/heal-panel.sh` and `hm heal` bring the stack back (sync DB password, recreate redis/panel/nginx) without a full update.

---

## [1.8.11] - 2026-07-25

### Fixed
- **Empty panel after restore (critical):** If health check failed after a successful DB restore, auto-rollback re-applied the *pre-restore* snapshot and wiped restored admins/clients/panels. Restore now keeps the restored database, verifies Admin row counts, uses `psql -v ON_ERROR_STOP=1`, and only rolls back when the database was never applied.

---

## [1.8.10] - 2026-07-25

### Fixed
- **502 after restore:** Credential sync recreated `panel-app` before Redis, so Nest could crash-loop while nginx stayed up (`502 Bad Gateway`). Now recreates Redis → panel-app → nginx, waits longer for health, and retries sync once if health is slow.

---

## [1.8.9] - 2026-07-25

### Fixed
- **Backup restore (critical):** After restore, Postgres role password from `pg_dumpall` and panel `DATABASE_URL` (frozen at container create) could diverge from `.env` → `password authentication failed for user "panel_user"` and `ERR_CONNECTION_REFUSED`. Restore now syncs `ALTER ROLE` to final `.env` and `compose up --force-recreate panel-app` (restart alone is not enough). `hm update` / `update.sh` also heals this drift before migrations.
- **In-panel update false success:** UI treated image-prune lines (`Total reclaimed space`) as success even when `/health` never came up. Completion now requires healthy backend; health timeout rolls back to previous image.
- **In-panel updater:** Runs `update.sh` on the host via `nsenter` so Docker Compose / `hm` are available (previously ran inside `docker:latest` without Compose).
- **Super Admin traffic:** Store approve / renew / client edits no longer fail with `Insufficient traffic balance` for Super Admin; clients overview shows unlimited.

---

## [1.8.8] - 2026-07-25

### Fixed
- **Backup analyze 413:** Nginx `client_max_body_size` raised from 50M to 2048M (matches backend upload limit) so full backups can be uploaded for restore analysis; longer proxy timeouts for large uploads.
- **Default sub portal:** Persian UI + FA/EN language toggle; default language Persian.
- **Subscription import:** Stop treating Mozilla-like VPN client User-Agents as browsers (HTML redirect broke some v2ray apps while v2box worked); copy/QR links use `?raw=1`; safer Clash YAML passthrough and `profile-title` headers.

---

## [1.8.7] - 2026-07-24

### Fixed
- **Premium bundle update:** `No active activation for this instance` when updating the bundle after panel recreate / restore — `updateBundle` now re-registers the instance with the license server and retries (same recovery as download path).

---

## [1.8.6] - 2026-07-24

### Fixed
- **Backup analyze (critical):** `Failed to analyze backup` on upload — detect archive type by magic bytes (not only filename), sanitize upload names for shell safety, preserve real Nest error messages, and use `gzip -dc` + Node FS walk instead of fragile `zcat`/`find`.
- **Unified engine:** Community `BackupsService` is the single backup/restore engine (HMPanel archives + 3x-ui `getDb`/`getMigration`/`importDB`) for Settings and Premium Backup Center.
- **Restore UX:** Settings restore toast now shows the server error detail instead of a generic failure.

---

## [1.8.5] - 2026-07-24

### Fixed
- **Backup restore (critical):** Web restore now uses the uploaded archive id (not original filename), resolves host path correctly, and no longer fails health check / forced rollback after a successful restore.
- **Database restore:** `pg_dumpall` archives are restored into the `postgres` database (not `panel_db`) so DROP/CREATE DATABASE works.
- **Backup storage:** Bind-mount `./backups` so UI and `hm` CLI share the same files; update migrates legacy `hmpanel_backups` volume when needed.
- **Large uploads:** Analyze/upload uses disk storage (up to 2 GB) instead of loading the whole archive into RAM.

### Changed
- **Full backup includes premium:** `premium.tar.gz` (plugin bundle) is packed and restored with full backups, alongside DB license rows, uploads, config, and instance id.
- **Restore UX:** Clearer FA/EN messaging; longer wait before reload while the panel restarts.

---

## [1.8.4] - 2026-07-20

### Fixed
- **Connection QR modal:** Platform and Native subscription tabs now show different QR codes and URLs (was stuck on platform `/s/` link).
- **i18n:** Connection details modal, QR tabs, copy/download labels, and method badges translated (FA/EN).
- **Subscription origin:** Correct `https` public URL behind nginx via `X-Forwarded-Proto` for `/s/` links in output API.

---

## [1.8.3] - 2026-07-20

### Fixed
- **Startup crash on 1.8.2:** Circular module dependency (`PanelsModule` ↔ `ClientsModule` ↔ `StatsModule`) prevented NestJS from booting; health check timed out during `hm update`. Added `forwardRef()` on affected module imports.

---

## [1.8.2] - 2026-07-20

### Fixed
- **Traffic refund & accounting:** Verify panel `totalGB`/`enable` after updates before debiting balance; prevent sync from downgrading paid DB totals; auto-enable clients on traffic increase; fix refund policy for `TRAFFIC_LIMIT`/`EXPIRED` clients with remaining quota.
- **Deletion refunds:** Shared refund path for delete and sync orphan cleanup; cap refund to net charged; legacy clients with DEBIT but null `createdWithTrafficMode` now eligible; audit logs include `refundSkippedReason`.
- **Bulk traffic:** Charge owning admin (not caller); compensate panel when local DB fails after bulkAdjust; normalize `targetClientUuid` to Xray uuid in ledger.
- **Concurrency:** Distributed lock on client update to prevent double-debit on parallel edits.

---

## [1.8.1] - 2026-07-19

### Fixed
- **Clients page crash:** Moved `useMemo` above loading early-return (Rules of Hooks) so the page loads again.
- **Premium mobile/sidebar menu labels:** Translate premium module titles via `nav.*` instead of English API names.

### Changed
- **Dashboard:** Full FA/EN i18n for Super Admin and Reseller dashboards.
- **Settings:** Tabbed layout (General, License, SSL, Backup, About).

---

## [1.5.6] - 2026-07-08

### Fixed
- **Light mode hover states:** Corrected Tailwind classes where `dark:bg-*` was used without `dark:hover:*`, causing unreadable white/light hovers in modals, admin forms, clients, panels, and dashboard.

---

## [1.5.5] - 2026-07-08

### Fixed
- **Unlimited Traffic Dashboard:** Reseller dashboard and clients page now show ∞ / Unlimited instead of 0 B when `unlimitedTraffic` is enabled.
- **Grace Period:** Unlimited traffic admins are excluded from balance exhaustion grace period; existing grace flags are cleared on migration.
- **Bulk Assign Inbounds:** Inbound names now fall back to tag when remark is empty.

---

## [1.5.4] - 2026-07-08

### Fixed
- **CI / Docker build:** Fixed TypeScript error in admin edit modal (`admin` possibly undefined) that blocked the Publish Docker Image workflow for v1.5.2 and v1.5.3.

---

## [1.5.3] - 2026-07-08

### Fixed
- **Version Display:** Settings and diagnostics now read the app version from a single `VERSION` file at runtime (`APP_VERSION` env / `/app/VERSION`) instead of fragile relative `package.json` paths. Fixes stale version showing after updates.

### Changed
- **Release Workflow:** `VERSION` is the single source of truth; `node scripts/sync-version.js` syncs all `package.json` files. `update.sh` success message and CLI status read the running container version dynamically.

---

## [1.5.2] - 2026-07-08

### Added
- **Unlimited Traffic Admins:** New `unlimitedTraffic` flag for resellers. When enabled, traffic limits and refunds are disabled, traffic UI is hidden, and only unlimited-traffic clients can be created.
- **Admin Traffic Adjustment:** Edit Admin now supports both setting absolute available traffic and relative +/- GB adjustments.
- **Panel API Version Routing:** Bulk client APIs (`bulkCreate`, `bulkAdjust`, `bulkEnable`, `bulkDisable`) are selected by detected panel version (`>= 3.4.2`) with legacy sequential fallback for older panels.

### Fixed
- **Edit Admin Mobile Layout:** Form fields appear before the stats sidebar on mobile — no more scrolling past stats to reach inputs.
- **Admin Traffic Display:** Sidebar and info box now correctly show available traffic (`balance`), total allocated (`totalAssigned`), and days remaining instead of a misleading calendar date.

### Changed
- **Database Migration:** `update.sh` / `install.sh` apply the `Admin.unlimitedTraffic` schema via `prisma db push` and run the `v1.5.2-admin-unlimited-traffic` system migration on upgrade.

---

## [1.5.1] - 2026-07-07

### Fixed
- **3x-ui 3.4.2 Client Edit:** Fixed client update failures caused by `allowedIPs` type mismatch between GET (`ClientRecord`, string) and UPDATE (`Client`, array). Payload is now normalized before posting to the panel API. Backward compatible with 3.3.1 panels.
- **Deletion Traffic Refund:** Manually disabled clients now correctly refund unused allocation to resellers on delete. System-enforced disables (`TRAFFIC_LIMIT`, `EXPIRED`, `BALANCE_EXHAUSTED`) no longer refund. Legacy clients without `balanceDeducted` are covered via debit transaction lookup.

---

## [1.4.0] - 2026-06-30

### Added
- **Bulk Operations 3.4.2 API Support:** HMPanel now automatically detects and utilizes the new optimized bulk endpoints (`/bulkEnable`, `/bulkDisable`, `/export`) when connected to 3.4.2 panels, significantly improving performance for operations on hundreds of clients at once. Operations seamlessly fall back to sequential execution for 3.3.1 panels.
- **Export Subscription Links:** Added a new "Export Subs" bulk action that generates a downloadable `.txt` file containing email addresses and subscription URLs for all selected clients.

---

## [1.0.4] - 2026-06-12

### Added
- **Auto-Sync on Boot:** The backend now automatically synchronizes all connected 3x-ui panels in the background upon startup to prevent offline panel false positives.
- **System Resources Monitoring:** Added a live Host Node widget to the Super Admin dashboard displaying CPU, RAM, and Disk usage of the server hosting the panel.
- **Docker Auto-Cleanup:** The `update.sh` script now automatically runs `docker image prune` to delete dangling images and prevent disk space exhaustion across multiple updates.
- **Auto-Enable Clients:** Editing a disabled client and providing valid traffic/time limits will now automatically activate (enable) the client in the same action.

### Fixed
- **Sub Link Base URL:** Fixed a bug where subscription link fetching failed because the base URL was not prepended correctly in production.
- **Subscription Assets Proxy:** Migrated `/sub/assets` routing directly to the backend to prevent 404 errors with hashed files in production deployments.
- **Search Input Focus Loss:** Refactored the search box in the Clients list to preserve input focus while typing by implementing React Query data retention.
- **Postgres Healthcheck Crash:** Reverted the Postgres container healthcheck to use native Unix sockets, fixing an issue on low-spec VPS servers where TCP loopback failed.
- **Database Connection Optimization:** Increased Prisma connection timeout limits and optimized configuration for slower VPS environments.

---

## [1.0.1] - 2026-06-11

### Fixed
- **Installer Bug:** Fixed a critical bug in `install.sh` where database password synchronization failed because it targeted the incorrect container name (`postgres` instead of `hmpanel-postgres`). The installer now correctly detects and overrides the PostgreSQL password when a pre-existing volume is present.

---

## [1.0.0] - Community Edition

### Added
- **Multi-panel 3x-ui management:** Seamlessly connect and manage multiple 3x-ui instances from a central dashboard.
- **Admin and reseller system:** Comprehensive role-based access control with Super Admin and Reseller tiers.
- **Client management:** Advanced tooling for creating, updating, and managing user subscriptions.
- **Traffic management:** Flexible traffic allocation, monitoring, and reset capabilities.
- **Subscription support:** Automated tracking of expirations and subscription lifecycles.
- **QR code generation:** Instant QR code and subscription link generation for V2Ray clients.
- **Dashboard analytics:** Real-time metrics and system health overviews.
- **Migration tools:** Utilities to seamlessly migrate from legacy panels or standalone 3x-ui deployments.
- **Backup and restore:** Local database snapshot functionality for disaster recovery.
- **Docker deployment:** Production-ready containerized environment with Nginx and SSL.
- **Interactive installer:** Streamlined setup process with automated dependency resolution.
- **CLI manager:** Dedicated command-line interface for maintenance and administration.

### Changed
- Complete rebranding and architectural refactor to **HMPanel Community Edition**.
- Streamlined mobile-responsive UI for optimal administration on any device.
