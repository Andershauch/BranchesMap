import type { AppLocale } from "@/lib/i18n/config";

type FollowsCopy = {
  eyebrow: string;
  title: string;
  intro: string;
  storageNote: string;
  emptyTitle: string;
  emptyBody: string;
  goToMap: string;
  openMunicipality: string;
  remove: string;
  markSeen: string;
  newUpdate: string;
  followedSince: string;
  clearAll: string;
  cleared: string;
  unavailable: string;
};

/**
 * Text for the page where visitors manage the municipalities they follow. The list lives
 * in the visitor's own browser, so the text says so plainly.
 */
const followsCopy = {
  da: {
    eyebrow: "På denne enhed",
    title: "Følger",
    intro: "Her er de kommuner, du følger på denne enhed. Ændrer tallene sig, markeres kommunen med Ny opdatering.",
    storageNote: "Listen gemmes kun i din browser. Vi gemmer den ikke på vores servere og ved ikke, hvem du er. Rydder du browserens data eller skifter enhed, starter listen forfra.",
    emptyTitle: "Du følger ikke noget endnu",
    emptyBody: "Vælg en kommune og tryk Følg, hvis du vil holde øje med udviklingen der.",
    goToMap: "Gå til kortet",
    openMunicipality: "Åbn kommune",
    remove: "Stop med at følge",
    markSeen: "Markér som set",
    newUpdate: "Ny opdatering",
    followedSince: "Fulgt siden",
    clearAll: "Ryd alle mine data på denne enhed",
    cleared: "Dine data er ryddet.",
    unavailable: "Din browser tillader ikke, at kommuner gemmes på enheden. Skift ud af privat tilstand, hvis du vil følge kommuner.",
  },
  en: {
    eyebrow: "On this device",
    title: "Following",
    intro: "These are the municipalities you follow on this device. If the figures change, the municipality is marked New update.",
    storageNote: "The list is stored only in your browser. We do not store it on our servers and do not know who you are. If you clear your browser data or switch device, the list starts over.",
    emptyTitle: "You are not following anything yet",
    emptyBody: "Choose a municipality and press Follow to keep an eye on how it develops.",
    goToMap: "Go to the map",
    openMunicipality: "Open municipality",
    remove: "Stop following",
    markSeen: "Mark as seen",
    newUpdate: "New update",
    followedSince: "Following since",
    clearAll: "Clear all my data on this device",
    cleared: "Your data has been cleared.",
    unavailable: "Your browser does not allow municipalities to be saved on the device. Leave private mode if you want to follow municipalities.",
  },
  uk: {
    eyebrow: "На цьому пристрої",
    title: "Підписки",
    intro: "Тут муніципалітети, на які ви підписані на цьому пристрої. Якщо дані змінюються, муніципалітет позначається як «Нове оновлення».",
    storageNote: "Список зберігається лише у вашому браузері. Ми не зберігаємо його на наших серверах і не знаємо, хто ви. Якщо очистити дані браузера або змінити пристрій, список почнеться заново.",
    emptyTitle: "Ви ще ні на що не підписані",
    emptyBody: "Виберіть муніципалітет і натисніть «Стежити», щоб слідкувати за змінами.",
    goToMap: "До карти",
    openMunicipality: "Відкрити муніципалітет",
    remove: "Не стежити",
    markSeen: "Позначити як переглянуте",
    newUpdate: "Нове оновлення",
    followedSince: "Стежите з",
    clearAll: "Очистити всі мої дані на цьому пристрої",
    cleared: "Ваші дані очищено.",
    unavailable: "Ваш браузер не дозволяє зберігати муніципалітети на пристрої. Вийдіть із приватного режиму, щоб стежити за муніципалітетами.",
  },
  ar: {
    eyebrow: "على هذا الجهاز",
    title: "المتابعات",
    intro: "هنا البلديات التي تتابعها على هذا الجهاز. إذا تغيّرت الأرقام تُوسم البلدية بـ «تحديث جديد».",
    storageNote: "تُحفظ القائمة في متصفحك فقط. لا نحفظها على خوادمنا ولا نعرف من أنت. إذا مسحت بيانات المتصفح أو غيّرت الجهاز تبدأ القائمة من جديد.",
    emptyTitle: "أنت لا تتابع شيئًا بعد",
    emptyBody: "اختر بلدية واضغط «متابعة» إذا أردت مراقبة التطورات فيها.",
    goToMap: "إلى الخريطة",
    openMunicipality: "فتح البلدية",
    remove: "إيقاف المتابعة",
    markSeen: "وضع علامة كمقروء",
    newUpdate: "تحديث جديد",
    followedSince: "تتابع منذ",
    clearAll: "مسح كل بياناتي على هذا الجهاز",
    cleared: "تم مسح بياناتك.",
    unavailable: "متصفحك لا يسمح بحفظ البلديات على الجهاز. اخرج من وضع التصفح الخاص إذا أردت متابعة البلديات.",
  },
  fa: {
    eyebrow: "روی این دستگاه",
    title: "دنبال‌شده‌ها",
    intro: "اینجا شهرداری‌هایی هستند که روی این دستگاه دنبال می‌کنید. اگر ارقام تغییر کنند، شهرداری با «به‌روزرسانی جدید» علامت می‌خورد.",
    storageNote: "این فهرست فقط در مرورگر شما ذخیره می‌شود. ما آن را روی سرورهای خود نگه نمی‌داریم و نمی‌دانیم شما کیستید. اگر داده‌های مرورگر را پاک کنید یا دستگاه را عوض کنید، فهرست از نو شروع می‌شود.",
    emptyTitle: "هنوز چیزی را دنبال نمی‌کنید",
    emptyBody: "شهرداری را انتخاب کنید و «دنبال کردن» را بزنید تا تحولات آن را زیر نظر بگیرید.",
    goToMap: "رفتن به نقشه",
    openMunicipality: "باز کردن شهرداری",
    remove: "توقف دنبال کردن",
    markSeen: "علامت‌گذاری به‌عنوان دیده‌شده",
    newUpdate: "به‌روزرسانی جدید",
    followedSince: "دنبال‌شده از",
    clearAll: "پاک کردن همه داده‌های من روی این دستگاه",
    cleared: "داده‌های شما پاک شد.",
    unavailable: "مرورگر شما اجازه ذخیره شهرداری‌ها روی دستگاه را نمی‌دهد. اگر می‌خواهید شهرداری‌ها را دنبال کنید، از حالت خصوصی خارج شوید.",
  },
  ur: {
    eyebrow: "اس آلے پر",
    title: "فالو کردہ",
    intro: "یہاں وہ بلدیات ہیں جنہیں آپ اس آلے پر فالو کرتے ہیں۔ اگر اعداد و شمار بدلیں تو بلدیہ پر «نئی اپ ڈیٹ» کا نشان لگتا ہے۔",
    storageNote: "یہ فہرست صرف آپ کے براؤزر میں محفوظ ہوتی ہے۔ ہم اسے اپنے سرورز پر محفوظ نہیں کرتے اور نہیں جانتے کہ آپ کون ہیں۔ براؤزر کا ڈیٹا صاف کرنے یا آلہ بدلنے پر فہرست نئے سرے سے شروع ہوتی ہے۔",
    emptyTitle: "آپ ابھی کچھ فالو نہیں کر رہے",
    emptyBody: "کوئی بلدیہ منتخب کریں اور «فالو» دبائیں تاکہ وہاں کی پیش رفت پر نظر رکھ سکیں۔",
    goToMap: "نقشے پر جائیں",
    openMunicipality: "بلدیہ کھولیں",
    remove: "فالو کرنا بند کریں",
    markSeen: "دیکھا ہوا نشان زد کریں",
    newUpdate: "نئی اپ ڈیٹ",
    followedSince: "فالو کرنے کی تاریخ",
    clearAll: "اس آلے پر میرا تمام ڈیٹا صاف کریں",
    cleared: "آپ کا ڈیٹا صاف کر دیا گیا۔",
    unavailable: "آپ کا براؤزر بلدیات کو آلے پر محفوظ کرنے کی اجازت نہیں دیتا۔ بلدیات فالو کرنے کے لیے نجی موڈ سے باہر آئیں۔",
  },
  pl: {
    eyebrow: "Na tym urządzeniu",
    title: "Obserwowane",
    intro: "Tu są gminy, które obserwujesz na tym urządzeniu. Gdy dane się zmienią, gmina dostaje oznaczenie „Nowa aktualizacja”.",
    storageNote: "Lista jest zapisana tylko w Twojej przeglądarce. Nie przechowujemy jej na naszych serwerach i nie wiemy, kim jesteś. Jeśli wyczyścisz dane przeglądarki lub zmienisz urządzenie, lista zacznie się od nowa.",
    emptyTitle: "Nic jeszcze nie obserwujesz",
    emptyBody: "Wybierz gminę i naciśnij „Obserwuj”, jeśli chcesz śledzić zmiany.",
    goToMap: "Przejdź do mapy",
    openMunicipality: "Otwórz gminę",
    remove: "Przestań obserwować",
    markSeen: "Oznacz jako zobaczone",
    newUpdate: "Nowa aktualizacja",
    followedSince: "Obserwujesz od",
    clearAll: "Wyczyść wszystkie moje dane na tym urządzeniu",
    cleared: "Twoje dane zostały wyczyszczone.",
    unavailable: "Twoja przeglądarka nie pozwala zapisywać gmin na urządzeniu. Wyjdź z trybu prywatnego, jeśli chcesz obserwować gminy.",
  },
  de: {
    eyebrow: "Auf diesem Gerät",
    title: "Gefolgt",
    intro: "Hier stehen die Kommunen, denen Sie auf diesem Gerät folgen. Ändern sich die Zahlen, wird die Kommune mit „Neue Aktualisierung“ markiert.",
    storageNote: "Die Liste wird nur in Ihrem Browser gespeichert. Wir speichern sie nicht auf unseren Servern und wissen nicht, wer Sie sind. Wenn Sie die Browserdaten löschen oder das Gerät wechseln, beginnt die Liste von vorn.",
    emptyTitle: "Sie folgen noch nichts",
    emptyBody: "Wählen Sie eine Kommune und tippen Sie auf „Folgen“, um die Entwicklung dort zu verfolgen.",
    goToMap: "Zur Karte",
    openMunicipality: "Kommune öffnen",
    remove: "Nicht mehr folgen",
    markSeen: "Als gesehen markieren",
    newUpdate: "Neue Aktualisierung",
    followedSince: "Gefolgt seit",
    clearAll: "Alle meine Daten auf diesem Gerät löschen",
    cleared: "Ihre Daten wurden gelöscht.",
    unavailable: "Ihr Browser erlaubt es nicht, Kommunen auf dem Gerät zu speichern. Verlassen Sie den privaten Modus, wenn Sie Kommunen folgen möchten.",
  },
} satisfies Record<AppLocale, FollowsCopy>;

export function getFollowsCopy(locale: AppLocale): FollowsCopy {
  return followsCopy[locale];
}
