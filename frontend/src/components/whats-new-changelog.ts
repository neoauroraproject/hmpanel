/**
 * Release notes shown in the "What's new" dialog: every release since 3.0, newest first.
 * Keep each version short — the full text lives in CHANGELOG.md.
 */
export type ReleaseNote = {
  version: string;
  date: string;
  fa: string[];
  en: string[];
};

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "3.1.1",
    date: "2026-12-21",
    fa: [
      "پنجره «چه چیزی جدید است» به سبک قبلی برگشت و مشکل اسکرول و بیرون‌زدگی آن رفع شد.",
      "پرمیوم: دکمه زیر پیام همگانی — اسم دکمه و لینک یا یکی از بخش‌های ربات (خرید، کیف پول، پشتیبانی، دکمه‌های سفارشی و …).",
      "پرمیوم: خرید در ربات کوتاه‌تر — مرحله جدای «کد تخفیف دارید؟» حذف شد (کد تخفیف حالا در صفحه پرداخت است) و اگر فقط یک نوع محصول یا یک دسته باشد، آن مرحله رد می‌شود.",
      "پرمیوم: هدیه‌های فعال در مراحل خرید ربات، مینی‌اپ و سایت نشان داده می‌شوند و در متن سفارش (مشتری و مدیر) توضیح داده می‌شوند.",
      "پرمیوم: گزینه جدید در هدیه — «کد تخفیف روی این سرویس‌ها فعال بماند»؛ اگر خاموش باشد تا وقتی هدیه فعال است نمی‌شود کد تخفیف زد.",
    ],
    en: [
      "The What's New dialog is back to its original look, with the scrolling and overflow bugs fixed.",
      "Premium: buttons under broadcast messages — a label plus a link or a bot section (buy, wallet, support, custom buttons…).",
      "Premium: shorter bot checkout — no separate \"Do you have a coupon?\" step (coupons are on the payment screen), and single-choice steps (one product kind, one category) are skipped.",
      "Premium: active gifts are shown while buying in the bot, mini app and website, and described in the order messages (customer and admin).",
      "Premium: new gift option \"Discount codes still work on these plans\" — turn it off and coupons can't be used while the gift runs.",
    ],
  },
  {
    version: "3.1.0",
    date: "2026-12-21",
    fa: [
      "پنجره «آپدیت جدید»: وقتی نسخه تازه منتشر شود، به مدیر اصلی اطلاع داده می‌شود و با یک کلیک به تنظیمات ← درباره برای آپدیت می‌رود.",
      "کلاینت‌ها در موبایل: دکمه‌های بزرگ ویرایش و QR، حذف کوچک در گوشه و روشن/خاموش جدا از حذف؛ هدر جمع‌وجور با جستجوی بازشونده و فیلترهای «همه / آنلاین / رو به اتمام».",
      "یک نشان حضور به‌جای دو نشان: آیکون کاربر + تعداد + چراغ چشمک‌زن؛ با لمس آن IPها و دستگاه‌های HWID باز می‌شود.",
      "فرم ویرایش کلاینت ساده‌تر: حالت پیش‌فرض «افزودن حجم» با دکمه‌های ۱۰/۳۰/۵۰/۱۰۰ گیگ، نمایش «باقیمانده X از Y» و گزینه‌های کم‌کاربرد (یادداشت، اینباندها) در «گزینه‌های بیشتر».",
      "حذف با بازگشت حجم برای نماینده‌ها با تایید مدیر اصلی (شرط‌های قابل تنظیم) و بخش «درخواست‌های حذف» در مدیریت ترافیک.",
      "داشبورد نماینده: کارت شارژ فقط موجودی و دکمه شارژ، هشدار قرمز وقتی ظرفیت کمتر از ۱۰ کاربر یا حجم کمتر از ۲۰۰ گیگ باشد، و آیکون کیف پول آبی کنار منوی موبایل.",
      "صفحه شارژ نماینده: پلن‌های سرویس فعلی مستقیم باز می‌شود، کارت‌های پلن خواناتر، بخش پرداخت به‌ازای مصرف جذاب‌تر و رفع بیرون‌زدگی کارت به کارت در موبایل.",
      "شارژ سریع با انتخاب پنل، ترجمه کامل ماژول‌های پرمیوم در ویرایش ادمین و راهنمای ⓘ به‌جای متن‌های طولانی.",
      "پاکسازی خودکار کلاینت‌های منقضی (با هشدار جدی و تایید) و ثبت کامل وضعیت کلاینت قبل از حذف در لاگ.",
      "پرمیوم: داشبورد فروشگاه با کارت‌های کوچک و سفارش‌های اخیر، صفحه‌بندی کدهای تخفیف، سیستم هدیه، مخاطبان بازاریابی در پیام همگانی، پیشنهاد تمدید خودکار بعد از خرید، اشتراک‌های PAYG مرتب‌تر، بازاریابی و نظرسنجی موبایل‌پسند، دکمه ذخیره ثابت در برندینگ، آمار دامنه‌ها و هشدار قطعی سرویس به مشتری‌ها (Neo Uptime).",
    ],
    en: [
      "\"Update available\" dialog: the owner is told when a new version is out and one click opens Settings → About to update.",
      "Clients on mobile: big Edit and QR buttons, a small delete in the corner and on/off away from delete; a compact header with a sliding search and All / Online / Expiring soon chips.",
      "One presence badge instead of two: user icon + count + blinking dot; tap it for IPs and HWID devices.",
      "Simpler client edit: \"Add traffic\" by default with 10/30/50/100 GB chips, \"X left of Y\", and rarely used fields (note, inbounds) under \"More options\".",
      "Reseller deletes that refund traffic can require owner approval (configurable rules), with a \"Delete requests\" section in Traffic.",
      "Reseller dashboard: the top-up card shows just the balance and the button, red alerts under 10 free clients or 200 GB, and a blue wallet icon next to the mobile menu.",
      "Reseller top-up: the current service's plans open directly, clearer plan cards, a nicer pay-per-GB block, and the card-to-card section no longer overflows on phones.",
      "Quick top-up picks the panel, Premium modules are translated in admin edit, and ⓘ tips replace long descriptions.",
      "Automatic cleanup of expired clients (with a serious warning and confirmation), and the delete log keeps the client's full state.",
      "Premium: store dashboard with compact cards and recent orders, coupon pagination, gifts, marketing audiences in broadcasts, auto-renew offer after purchase, tidier PAYG subscriptions, mobile-friendly marketing and surveys, sticky branding save, domain stats, and outage notices to customers (Neo Uptime).",
    ],
  },
  {
    version: "3.0.9",
    date: "2026-12-19",
    fa: [
      "نمایش جداگانه دستگاه‌های HWID در برابر «کاربر مجاز» (مثلاً ۲/۳) کنار IPهای متصل.",
      "پنجره اتصال‌ها: IPهای متصل و دستگاه‌های ثبت‌شده در دو بخش جدا.",
      "رفع: اطلاعات دستگاه HWID به‌خاطر درخواست GET هیچ‌وقت بارگذاری نمی‌شد.",
    ],
    en: [
      "HWID devices shown separately against \"allowed users\" (e.g. 2/3) next to connected IPs.",
      "Connections dialog: connected IPs and registered devices in two sections.",
      "Fix: HWID device info never loaded because the request used GET.",
    ],
  },
  {
    version: "3.0.8",
    date: "2026-12-18",
    fa: [
      "رفع قطعی پنل: در پنل‌های پرکلاینت باز کردن داشبورد یا کلاینت‌ها حافظه بک‌اند را پر می‌کرد و خطای ۵۰۲ می‌داد.",
      "پنجره «نسخه جدید» تغییرات همان نسخه را نشان می‌دهد.",
    ],
    en: [
      "Outages fixed: on large panels the dashboard or clients page exhausted backend memory and returned 502s.",
      "The \"New version\" dialog shows that version's changes.",
    ],
  },
  {
    version: "3.0.7",
    date: "2026-12-11",
    fa: [
      "PAYG: رفع کسر دوباره مصرفی که قبلاً حساب شده بود.",
      "دکمه «خرید پرمیوم» در منو برای پنل‌های بدون لایسنس.",
      "تمدید خودکار از کیف پول، بازاریابی خودکار با شرط‌های متعدد، نظرسنجی سفارشی و آمار دقیق‌تر بازاریابی.",
      "عکس‌های پشتیبانی در پنل و تلگرام ادمین؛ ادمین‌های غیرفعال از لیست‌های شارژ حذف شدند.",
    ],
    en: [
      "PAYG: already-billed usage is no longer charged twice.",
      "A \"Get Premium\" button in the menu on unlicensed panels.",
      "Wallet auto-renew, multi-condition automated marketing, custom surveys and more accurate marketing stats.",
      "Support photos in the panel and admin Telegram; disabled admins left out of top-up lists.",
    ],
  },
  {
    version: "3.0.6",
    date: "2026-12-06",
    fa: [
      "حذف ادمین دارای کلاینت (کلاینت‌ها فعال می‌مانند) و حذف گروهی ادمین‌ها.",
      "لینک اشتراک واقعی کلاینت‌های Eylan/Pasarguard و کانفیگ‌های WireGuard/OpenVPN/sing-box روی لینک خودمان.",
      "هر لینک اشتراک فقط به یک سرویس وصل می‌شود.",
    ],
    en: [
      "Delete admins that have clients (clients stay active) and bulk-delete admins.",
      "Real subscription links for Eylan/Pasarguard clients, with WireGuard/OpenVPN/sing-box configs on our own link.",
      "Each subscription link maps to exactly one service.",
    ],
  },
  {
    version: "3.0.5",
    date: "2026-11-22",
    fa: [
      "دکمه جدا و مشخص «شارژ حساب» برای نماینده‌ها در منو و موبایل.",
      "کارت شارژ حساب در داشبورد نماینده.",
      "رفع: دکمه «شارژ حساب» صفحه شارژ مراحل را شروع نمی‌کرد.",
    ],
    en: [
      "A distinct \"Top up\" button for resellers in the menu and on mobile.",
      "A top-up card on the reseller dashboard.",
      "Fix: the \"Top up\" button on the recharge page did nothing.",
    ],
  },
  {
    version: "3.0.4",
    date: "2026-11-21",
    fa: [
      "اتصال محلی به 3x-ui روی همان سرور.",
      "رفع کسر دوباره حجم در ریست مصرف کلاینت.",
      "تحویل‌های دیجیتال کامل‌تر، دکمه «ارسال تست برای من» و ذخیره خودکار وفاداری مشتری.",
    ],
    en: [
      "Local connection to 3x-ui on the same server.",
      "Fix: resetting a client's usage deducted traffic twice.",
      "Better digital deliveries, a \"Send test to me\" button and auto-saved customer loyalty.",
    ],
  },
  {
    version: "3.0.3",
    date: "2026-11-19",
    fa: [
      "عملیات گروهی ادمین‌ها با انتخاب محدوده پنل.",
      "تب «نماینده‌ها» برای مدیر کل، تایید خودکار شارژ و پرداخت به‌ازای مصرف برای ادمین‌ها.",
      "منوی نمایندگی ربات مرتب‌تر.",
    ],
    en: [
      "Bulk admin actions scoped to a panel.",
      "A \"Resellers\" tab for the owner, auto-approved top-ups and pay-per-GB for admins.",
      "A tidier reseller menu in the bot.",
    ],
  },
  {
    version: "3.0.2",
    date: "2026-11-19",
    fa: [
      "تاریخچه ترافیک دیگر از صفحه بیرون نمی‌زند.",
      "لاگ حذف سرویس با حجم، مصرف، انقضا و پنل.",
      "عملیات گروهی روی ادمین‌ها.",
    ],
    en: [
      "Traffic history no longer overflows the page.",
      "A deletion log with traffic, usage, expiry and panel.",
      "Bulk actions on admins.",
    ],
  },
  {
    version: "3.0.1",
    date: "2026-11-19",
    fa: [
      "ظاهر جدید پیش‌فرض شد و پنجره «چه چیزی جدید است» بعد از هر آپدیت.",
      "جزئیات کلاینت بازطراحی شد؛ اتصال به پنل‌ها از طریق پروکسی؛ ظرفیت هر پنل.",
      "گروه‌ها در خود پنل ذخیره می‌شوند؛ پیام روی لینک ساب؛ آپدیت خودکار پرمیوم.",
      "شارژ اضطراری، قوانین سرویس، لیست قیمت و پروکسی ربات تلگرام.",
    ],
    en: [
      "The new look became the default, with a \"What's new\" dialog after each update.",
      "Redesigned client details; connecting to panels through a proxy; per-panel capacity.",
      "Groups stored on the panel; a message on the sub link; automatic Premium updates.",
      "Emergency top-up, service rules, price list and a Telegram bot proxy.",
    ],
  },
  {
    version: "3.0.0",
    date: "2026-11-18",
    fa: [
      "ظاهر مدرن برای کل پنل و ماژول‌های پرمیوم، با منوی پرمیوم و منوی بالای قابل شخصی‌سازی.",
      "ساخت مرحله‌ای ادمین و شارژ سریع حجم، کاربر و روز.",
      "رفع ارسال تکراری سفارش در ربات؛ کد تخفیف، محصولات دیجیتال و داشبورد PAYG بازطراحی شدند.",
      "حذف کامل پنل از سرور.",
    ],
    en: [
      "A modern look across the panel and Premium modules, with a Premium menu and a customizable top bar.",
      "Step-by-step admin creation and quick top-up of traffic, clients and days.",
      "Duplicate order messages in the bot fixed; coupons, digital products and the PAYG dashboard redesigned.",
      "Full uninstall from the server.",
    ],
  },
];

export type HighlightIcon = "bell" | "phone" | "users" | "shield" | "broom" | "wallet" | "zap" | "store" | "gift" | "activity";

/** The headline changes of the newest release, as short cards (title + one line). */
export const LATEST_HIGHLIGHTS: { icon: HighlightIcon; premium?: boolean; fa: [string, string]; en: [string, string] }[] = [
  { icon: "bell", fa: ["اطلاع از آپدیت جدید", "با انتشار هر نسخه خبردار می‌شوید و با یک کلیک آپدیت می‌کنید."], en: ["Update alerts", "Get told about each new version and update in one click."] },
  { icon: "phone", fa: ["کلاینت‌ها در موبایل", "دکمه‌های بزرگ، جستجوی سریع و افزودن حجم با یک لمس."], en: ["Clients on mobile", "Big buttons, quick search and one-tap traffic top-ups."] },
  { icon: "users", fa: ["یک نشان برای اتصال‌ها", "تعداد IP و دستگاه‌های HWID در یک نشان؛ با لمس، جزئیات."], en: ["One presence badge", "IPs and HWID devices in one badge; tap for details."] },
  { icon: "shield", fa: ["تایید بازگشت حجم", "بازگشت حجم کلاینت‌های حذف‌شده نماینده با تایید مدیر اصلی."], en: ["Refund approval", "Traffic refunds on reseller deletes wait for owner approval."] },
  { icon: "broom", fa: ["پاکسازی خودکار", "حذف خودکار کلاینت‌های منقضی، با هشدار و تایید."], en: ["Automatic cleanup", "Expired clients removed automatically, behind a warning."] },
  { icon: "wallet", fa: ["داشبورد نماینده", "هشدار کمبود حجم و ظرفیت و دکمه سریع شارژ حساب."], en: ["Reseller dashboard", "Low traffic/capacity alerts and a quick top-up button."] },
  { icon: "store", premium: true, fa: ["فروشگاه و شارژ نماینده", "داشبورد جدید فروشگاه و صفحه شارژ ساده‌تر برای نماینده‌ها."], en: ["Store and reseller top-up", "A new store dashboard and a simpler reseller top-up page."] },
  { icon: "gift", premium: true, fa: ["هدیه و تمدید خودکار", "هدیه به مشتری‌ها و پیشنهاد تمدید خودکار بعد از خرید."], en: ["Gifts and auto-renew", "Customer gifts and an auto-renew offer after purchase."] },
  { icon: "activity", premium: true, fa: ["هشدار قطعی سرویس", "ربات به مشتری‌ها قطعی و وصل شدن سرویس را خبر می‌دهد."], en: ["Outage notices", "The bot tells customers about outages and recovery."] },
];
