import { createContext, useContext } from 'react';
import { driverOf, vehicleOf } from '../shared/catalog.ts';
import type { Masters } from '../shared/types.ts';

export type Lang = 'en' | 'ar';

const en = {
  app: 'Najaf Transport',
  tabs: { today: 'Day plan', airport: 'Arrivals & departures', atraf: 'Atraaf', subvenue: 'Najaf ⇄ Karbala', private: 'Private', wajba: 'Wajba', files: 'Maintenance & files', lists: 'Lists', accounts: 'Accounts' },
  short: { today: 'Day', airport: 'Airport', atraf: 'Atraaf', subvenue: 'Karbala', private: 'Private', wajba: 'Wajba', files: 'Files', lists: 'Lists', accounts: 'Accounts' },
  arrivals: 'Arrivals', departures: 'Departures', arrival: 'Arrival', departure: 'Departure',
  atrafH: 'Atraaf Hannana', atrafR: 'Atraaf Rushaid', nk: 'Najaf → Karbala', kn: 'Karbala → Najaf',
  privateBooking: 'Private booking',
  ports: { BA: 'Baghdad airport', NA: 'Najaf airport', SF: 'Safwan', OT: 'Other' } as Record<string, string>,
  pax: 'pax', vehicles: 'vehicles', seats: 'seats', today: 'Today', tomorrow: 'Tomorrow', yesterday: 'Yesterday',
  synced: 'Synced', syncing: 'Syncing…', syncNow: 'Sync now', syncProblem: 'Sync problem',
  justNow: 'just now', ago: (n: number, u: string) => `${n} ${u} ago`, min: 'min', h: 'h',
  addVehicle: 'Add vehicle', addAnother: 'Add another vehicle', save: 'Save', saving: 'Saving…', saved: 'Saved', cancel: 'Cancel', remove: 'Remove',
  edit: 'Edit', booked: 'Booked', open: 'Needs vehicles', needsTime: 'Needs a flight time',
  vehicle: 'Vehicle', qty: 'How many', driver: 'Driver', noDriver: 'Not chosen yet', price: 'Price per vehicle', listPrice: 'From the lists',
  typePrice: 'Type the price', nida: 'Nida', nidaPer: 'Nida per vehicle', carries: 'Carries', note: 'Note',
  notePh: 'Optional, goes on the order', amount: 'Amount', total: 'Total', dayTotal: 'Booked today',
  flight: 'Flight', flightAt: 'Flight', leaves: 'Leaves Najaf', lands: 'Lands', nkerpTimes: 'NKERP has',
  searchGoogle: 'Search Google', setTime: 'Set time', timePh: 'e.g. 6:25 am', clearTime: 'Use NKERP time', typedTime: 'typed',
  needsTimeHelp: 'The tours on this flight have different times in NKERP. Check the flight on Google and type the real time.',
  noFlight: 'No flight', tours: 'Tours', group: 'Group', tourIds: 'Tour IDs', route: 'Route', time: 'Time', notes: 'Notes',
  fromNkerp: 'From NKERP', typed: 'Typed in the app',
  whatsapp: 'WhatsApp', copy: 'Copy', copied: 'Copied', openWhatsApp: 'Open WhatsApp', everyone: 'Everyone',
  orderFor: 'Send to', messageLang: 'Message in', audience: 'Message', audOrder: 'Vehicle order (drivers)', audStaff: 'KGS staff', audZair: 'Zaereen',
  pickJob: 'Which booking', noBooked: 'Book vehicles first; the message is built from the bookings.', zairMsg: 'Message the zaereen', noPhone: 'no phone',
  nothingSection: 'Nothing here on this day.',
  allBooked: 'Everything is booked',
  newPrivate: 'New private booking', privateHelp: 'Car, people, driver and price. Tour ID is optional.', namePh: 'Who or which group',
  tourIdPh: 'Optional', routePh: 'e.g. N-K-N',
  accountsTitle: 'Accounts', accountsHelp: 'Every booked vehicle in the accounts sheet format. Type the voucher numbers, then print or download for Excel.',
  from: 'From', to: 'To', print: 'Print PDF', excel: 'Excel', voucherPh: 'Voucher', voucherAll: 'Voucher for the whole day', apply: 'Apply',
  missingPrices: (n: number) => `${n} line${n === 1 ? '' : 's'} still need a price`, noRows: 'No vehicles booked in these dates.',
  rows: 'lines', grandTotal: 'Total IQD', loading: 'Loading…',
  settings: 'Settings', leadHelp: 'How many hours before the flight a departure leaves Najaf.', leadBA: 'Baghdad airport (hours)', leadNA: 'Najaf airport (hours)', close: 'Close',
  subHelp: 'The daily Najaf ⇄ Karbala runs: every tour going each way that day is on one run at this time.', timeNK: 'To Karbala leaves at', timeKN: 'From Karbala arrives at',
  errorSave: 'Could not save: ', offline: 'Cannot reach the server. Changes are not saved until it answers.',
  log: 'Activity', sheet: 'Accounts sheet', dayView: 'Open day plan',
  section: { airport: 'Airport', atraf: 'Atraaf', subvenue: 'Sub-venue', private: 'Private' } as Record<string, string>,
  stampBooked: 'BOOKED',
  priceMissing: 'price needed',
  splitHelp: 'Untick tours that ride in another vehicle.',
  comingDays: 'Coming days', vehiclesTitle: 'Vehicles', nothingComing: 'Nothing in the coming days.',
  // sign-in
  signIn: 'Sign in', signingIn: 'Signing in…', signInHelp: 'Use your NKERP user name and password.', user: 'NKERP user name', password: 'Password',
  signOut: 'Sign out', locked: 'This site is locked',
  // lists
  listsTitle: 'Lists', listsHelp: 'Everything here is typed by the desk. Paste rows straight from Excel to fill a list.',
  lists: { vehicles: 'Vehicles', drivers: 'Drivers', routes: 'Routes & prices', hotels: 'Hotels', contacts: 'KGS staff', wajba: 'Wajba items' } as Record<string, string>,
  listHelp: {
    vehicles: 'Each kind of vehicle: its size, seats, cost per trip (IQD) and nida if any. Seats are used to see how many vehicles a job needs.',
    drivers: 'Drivers and their phones: the phone opens WhatsApp straight to them.',
    routes: 'Route codes go in the accounts ROUTE column. A price here is used for that route and vehicle; otherwise the vehicle’s cost is used.',
    hotels: 'Hotels for the bags pick-up and drop. Give each tour its hotel on the job.',
    contacts: 'KGS staff who get the day plan on WhatsApp.',
    wajba: 'The kinds of wajba kept in stock.',
  } as Record<string, string>,
  col: { name: 'Name', ar: 'Arabic', size: 'Size / type', seats: 'Seats', cost: 'Cost / trip', nida: 'Nida', phone: 'Phone', car: 'Car / plate', note: 'Note', code: 'Code', area: 'Area', map: 'Map link', role: 'Role', unit: 'Unit' } as Record<string, string>,
  addRow: 'Add a row', pasteExcel: 'Paste from Excel', pasteHelp: 'Copy the rows in Excel (without the header) and paste them here, one row per line, in the order of the columns above.',
  pasteAdd: 'Add these rows', emptyList: 'Nothing in this list yet.', unsaved: 'Unsaved changes', needVehicles: 'Add the vehicles in Lists first.', openLists: 'Open Lists',
  // hotels and bags
  hotel: 'Hotel', noHotel: 'No hotel', hotelsBags: 'Hotels · bags', bags: 'Bags', bagsLine: 'This vehicle carries bags', bagsHelp: 'Pick-up / drop at the hotel',
  bagsPick: 'Bags pick-up', bagsDrop: 'Bags drop', allTo: 'All tours to',
  // atraf
  atrafHelp: 'Type the tours going on this Atraf. Put those not going in the last column: their seats are freed.', notGoing: 'Not going', going: 'Going',
  addTour: 'Add tour', newAtraf: 'Set up', atrafList: 'Tours on this Atraf', editTours: 'Edit tours', deleteAtraf: 'Remove this Atraf', allOnList: 'on the list',
  seatsBooked: 'Seats booked', seatsShort: (n: number) => `${n} more seats needed`, seatsSpare: (n: number) => `${n} seats spare`,
  // wajba
  wajbaGiven: 'Given today', wajbaStock: 'Stock', wajbaReceive: 'Receive stock', wajbaGive: 'Give wajba', item: 'Item', received: 'Received', givenOut: 'Given',
  balance: 'Balance', receivedToday: 'in today', noWajbaItems: 'Add the wajba items in Lists first.', nothingGiven: 'No wajba given on this day.',
  wajbaHelp: 'Not every zaereen gets wajba and not all get the same: type each group and item by hand.',
  // files and maintenance
  filesTitle: 'Maintenance & files', maint: 'Car maintenance', addMaint: 'Add maintenance', work: 'Work done', cost: 'Cost', km: 'KM', nextDue: 'Next due', car: 'Car',
  files: 'Files', upload: 'Upload files', uploading: 'Uploading…', category: 'Kind', cats: { maintenance: 'Maintenance', list: 'List / Excel', other: 'Other' } as Record<string, string>,
  download: 'Download', noFiles: 'No files yet. Maintenance papers, Excel lists and anything else can go here.', noMaint: 'No maintenance typed yet.',
  fileBig: 'Files can be up to 25 MB', confirmDelete: 'Remove this for everyone?', by: 'by',
};

type Strings = typeof en;

const ar: Strings = {
  app: 'نقل النجف',
  tabs: { today: 'برنامج اليوم', airport: 'الوصول والمغادرة', atraf: 'الاطراف', subvenue: 'النجف ⇄ كربلاء', private: 'حجز خاص', wajba: 'الوجبات', files: 'الصيانة والملفات', lists: 'القوائم', accounts: 'الحسابات' },
  short: { today: 'اليوم', airport: 'المطار', atraf: 'الاطراف', subvenue: 'كربلاء', private: 'خاص', wajba: 'الوجبات', files: 'الملفات', lists: 'القوائم', accounts: 'الحسابات' },
  arrivals: 'الوصول', departures: 'المغادرة', arrival: 'وصول', departure: 'مغادرة',
  atrafH: 'اطراف الحنانة', atrafR: 'اطراف الرشيد', nk: 'النجف ← كربلاء', kn: 'كربلاء ← النجف',
  privateBooking: 'حجز خاص',
  ports: { BA: 'مطار بغداد', NA: 'مطار النجف', SF: 'سفوان', OT: 'أخرى' },
  pax: 'زائر', vehicles: 'مركبات', seats: 'مقعد', today: 'اليوم', tomorrow: 'غداً', yesterday: 'أمس',
  synced: 'متزامن', syncing: 'جارٍ التحديث…', syncNow: 'تحديث الآن', syncProblem: 'مشكلة في التحديث',
  justNow: 'الآن', ago: (n, u) => `قبل ${n} ${u}`, min: 'د', h: 'س',
  addVehicle: 'إضافة مركبة', addAnother: 'إضافة مركبة أخرى', save: 'حفظ', saving: 'جارٍ الحفظ…', saved: 'تم الحفظ', cancel: 'إلغاء', remove: 'حذف',
  edit: 'تعديل', booked: 'محجوز', open: 'بحاجة إلى مركبات', needsTime: 'بحاجة إلى وقت الرحلة',
  vehicle: 'المركبة', qty: 'العدد', driver: 'السائق', noDriver: 'لم يُحدد بعد', price: 'السعر للمركبة', listPrice: 'من القوائم',
  typePrice: 'اكتب السعر', nida: 'نداء', nidaPer: 'نداء للمركبة', carries: 'الركاب', note: 'ملاحظة',
  notePh: 'اختياري، يظهر في الطلب', amount: 'المبلغ', total: 'المجموع', dayTotal: 'محجوز اليوم',
  flight: 'الرحلة', flightAt: 'الرحلة', leaves: 'الخروج من النجف', lands: 'الهبوط', nkerpTimes: 'في NKERP',
  searchGoogle: 'بحث في Google', setTime: 'تثبيت الوقت', timePh: 'مثال 6:25 am', clearTime: 'وقت NKERP', typedTime: 'مكتوب',
  needsTimeHelp: 'أوقات المجموعات على هذه الرحلة مختلفة في NKERP. ابحث عن الرحلة في Google واكتب الوقت الصحيح.',
  noFlight: 'بدون رحلة', tours: 'المجموعات', group: 'المجموعة', tourIds: 'أرقام الجولات', route: 'المسار', time: 'الوقت', notes: 'ملاحظات',
  fromNkerp: 'من NKERP', typed: 'مكتوب في التطبيق',
  whatsapp: 'واتساب', copy: 'نسخ', copied: 'تم النسخ', openWhatsApp: 'فتح واتساب', everyone: 'الكل',
  orderFor: 'إرسال إلى', messageLang: 'لغة الرسالة', audience: 'الرسالة', audOrder: 'طلب المركبات (السائقون)', audStaff: 'كادر KGS', audZair: 'الزوار',
  pickJob: 'أي حجز', noBooked: 'احجز المركبات أولاً؛ الرسالة تُبنى من الحجوزات.', zairMsg: 'رسالة للزوار', noPhone: 'بدون رقم',
  nothingSection: 'لا يوجد شيء هنا في هذا اليوم.',
  allBooked: 'كل شيء محجوز',
  newPrivate: 'حجز خاص جديد', privateHelp: 'المركبة والعدد والسائق والسعر. رقم الجولة اختياري.', namePh: 'الاسم أو المجموعة',
  tourIdPh: 'اختياري', routePh: 'مثال N-K-N',
  accountsTitle: 'الحسابات', accountsHelp: 'كل المركبات المحجوزة بصيغة ورقة الحسابات. اكتب أرقام الوصولات ثم اطبع أو نزّل ملف Excel.',
  from: 'من', to: 'إلى', print: 'طباعة PDF', excel: 'Excel', voucherPh: 'الوصل', voucherAll: 'وصل لكل اليوم', apply: 'تطبيق',
  missingPrices: (n) => `${n} بحاجة إلى سعر`, noRows: 'لا توجد مركبات محجوزة في هذه التواريخ.',
  rows: 'سطر', grandTotal: 'المجموع بالدينار', loading: 'جارٍ التحميل…',
  settings: 'الإعدادات', leadHelp: 'كم ساعة قبل الرحلة تخرج المغادرة من النجف.', leadBA: 'مطار بغداد (ساعات)', leadNA: 'مطار النجف (ساعات)', close: 'إغلاق',
  subHelp: 'رحلات النجف ⇄ كربلاء اليومية: كل المجموعات في كل اتجاه في ذلك اليوم على رحلة واحدة بهذا الوقت.', timeNK: 'الذهاب إلى كربلاء الساعة', timeKN: 'الوصول من كربلاء الساعة',
  errorSave: 'تعذّر الحفظ: ', offline: 'لا يمكن الوصول إلى الخادم. لن تُحفظ التغييرات حتى يعود.',
  log: 'النشاط', sheet: 'ورقة الحسابات', dayView: 'برنامج اليوم',
  section: { airport: 'المطار', atraf: 'الاطراف', subvenue: 'النجف ⇄ كربلاء', private: 'خاص' },
  stampBooked: 'محجوز',
  priceMissing: 'بحاجة إلى سعر',
  splitHelp: 'أزل العلامة عن المجموعات التي تركب مركبة أخرى.',
  comingDays: 'الأيام القادمة', vehiclesTitle: 'المركبات', nothingComing: 'لا يوجد شيء في الأيام القادمة.',
  signIn: 'دخول', signingIn: 'جارٍ الدخول…', signInHelp: 'استخدم اسم المستخدم وكلمة المرور في NKERP.', user: 'اسم المستخدم في NKERP', password: 'كلمة المرور',
  signOut: 'خروج', locked: 'هذا الموقع مقفل',
  listsTitle: 'القوائم', listsHelp: 'كل ما هنا يكتبه المكتب. يمكن لصق الصفوف مباشرة من Excel.',
  lists: { vehicles: 'المركبات', drivers: 'السائقون', routes: 'المسارات والأسعار', hotels: 'الفنادق', contacts: 'كادر KGS', wajba: 'أصناف الوجبات' },
  listHelp: {
    vehicles: 'كل نوع مركبة: الحجم والمقاعد وكلفة الرحلة (دينار) والنداء إن وجد. المقاعد تُستخدم لمعرفة عدد المركبات اللازمة.',
    drivers: 'السائقون وأرقامهم: الرقم يفتح واتساب مباشرة.',
    routes: 'رمز المسار يظهر في عمود ROUTE. السعر هنا يُستخدم لهذا المسار والمركبة، وإلا فكلفة المركبة.',
    hotels: 'الفنادق لاستلام وتسليم الحقائب. حدد فندق كل مجموعة في الحجز.',
    contacts: 'كادر KGS الذين يستلمون برنامج اليوم على واتساب.',
    wajba: 'أصناف الوجبات في المخزن.',
  },
  col: { name: 'الاسم', ar: 'بالعربي', size: 'الحجم / النوع', seats: 'المقاعد', cost: 'الكلفة / رحلة', nida: 'النداء', phone: 'الهاتف', car: 'السيارة / الرقم', note: 'ملاحظة', code: 'الرمز', area: 'المنطقة', map: 'رابط الخريطة', role: 'العمل', unit: 'الوحدة' },
  addRow: 'إضافة صف', pasteExcel: 'لصق من Excel', pasteHelp: 'انسخ الصفوف من Excel (بدون العناوين) والصقها هنا، صف في كل سطر، بترتيب الأعمدة أعلاه.',
  pasteAdd: 'إضافة هذه الصفوف', emptyList: 'لا يوجد شيء في هذه القائمة بعد.', unsaved: 'تغييرات غير محفوظة', needVehicles: 'أضف المركبات في القوائم أولاً.', openLists: 'فتح القوائم',
  hotel: 'الفندق', noHotel: 'بدون فندق', hotelsBags: 'الفنادق · الحقائب', bags: 'الحقائب', bagsLine: 'هذه المركبة للحقائب', bagsHelp: 'استلام / تسليم في الفندق',
  bagsPick: 'استلام الحقائب', bagsDrop: 'تسليم الحقائب', allTo: 'كل المجموعات إلى',
  atrafHelp: 'اكتب المجموعات الذاهبة إلى هذه الاطراف. ضع عدد من لا يذهب في العمود الأخير: تُحرَّر مقاعدهم.', notGoing: 'لا يذهبون', going: 'يذهبون',
  addTour: 'إضافة مجموعة', newAtraf: 'إعداد', atrafList: 'المجموعات في هذه الاطراف', editTours: 'تعديل المجموعات', deleteAtraf: 'حذف هذه الاطراف', allOnList: 'في القائمة',
  seatsBooked: 'المقاعد المحجوزة', seatsShort: (n) => `بحاجة إلى ${n} مقعد إضافي`, seatsSpare: (n) => `${n} مقعد فارغ`,
  wajbaGiven: 'الموزع اليوم', wajbaStock: 'المخزن', wajbaReceive: 'استلام مخزون', wajbaGive: 'توزيع وجبات', item: 'الصنف', received: 'المستلم', givenOut: 'الموزع',
  balance: 'الرصيد', receivedToday: 'استلام اليوم', noWajbaItems: 'أضف أصناف الوجبات في القوائم أولاً.', nothingGiven: 'لم تُوزع وجبات في هذا اليوم.',
  wajbaHelp: 'ليس كل الزوار يستلمون وجبة وليست كلها متشابهة: اكتب كل مجموعة وصنف يدوياً.',
  filesTitle: 'الصيانة والملفات', maint: 'صيانة السيارات', addMaint: 'إضافة صيانة', work: 'العمل', cost: 'الكلفة', km: 'كم', nextDue: 'الموعد القادم', car: 'السيارة',
  files: 'الملفات', upload: 'رفع ملفات', uploading: 'جارٍ الرفع…', category: 'النوع', cats: { maintenance: 'صيانة', list: 'قائمة / Excel', other: 'أخرى' },
  download: 'تنزيل', noFiles: 'لا توجد ملفات بعد. أوراق الصيانة وقوائم Excel وغيرها توضع هنا.', noMaint: 'لا توجد صيانة مكتوبة بعد.',
  fileBig: 'حجم الملف حتى 25 ميغابايت', confirmDelete: 'حذف هذا للجميع؟', by: 'بواسطة',
};

export const STRINGS = { en, ar };
export type T = Strings;

export const LangCtx = createContext<{ lang: Lang; t: T }>({ lang: 'en', t: en });
export const useT = () => useContext(LangCtx);

const pick = (x: { name: string; ar?: string } | undefined, lang: Lang) => (x ? (lang === 'ar' && x.ar ? x.ar : x.name) : '');
export const vName = (m: Masters, id: string, lang: Lang) => pick(vehicleOf(m, id), lang);
export const dName = (m: Masters, id: string, lang: Lang) => pick(driverOf(m, id), lang);
export const nameOf = pick;
