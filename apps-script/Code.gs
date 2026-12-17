/**
 * ระบบบันทึกเลขไมล์รถบริษัท — หลังบ้าน (Google Apps Script)
 * วิธีติดตั้งดูใน README.md
 *
 * ⚠️ ใส่ค่าจริง (PIN, LINE token) ในหน้า Apps Script เท่านั้น
 *    อย่า commit ไฟล์ที่มีค่าจริงกลับขึ้น GitHub
 */
const CONFIG = {
  // รถบริษัท (id ห้ามซ้ำ และห้ามเปลี่ยนหลังเริ่มใช้งาน)
  // fuel = ชนิดน้ำมัน: diesel, b20, g95, g91, e20, e85, premium_diesel, premium_95
  // kmPerLiter = อัตราสิ้นเปลืองโดยประมาณ (กม./ลิตร) ใช้ประมาณค่าน้ำมันต่อเที่ยว
  CARS: [
    { id: 'car1', name: 'Toyota Hilux Revo', plate: 'กข 1234 กรุงเทพมหานคร', fuel: 'diesel', kmPerLiter: 12 },
    { id: 'car2', name: 'Toyota Yaris Ativ', plate: '1กค 5678 กรุงเทพมหานคร', fuel: 'g95', kmPerLiter: 17 },
  ],
  // รายชื่อพนักงานที่ใช้รถได้
  // PIN ของแต่ละคนต้องไม่ซ้ำกัน แนะนำ 6 หลัก (ระบบรู้ว่าใครใช้รถจาก PIN นี้)
  DRIVERS: [
    { name: 'สมชาย',   pin: '111111' },
    { name: 'สมหญิง',  pin: '222222' },
    { name: 'สมศักดิ์', pin: '333333' },
  ],

  ADMIN_PIN: '9999',  // PIN สำหรับดูรายงาน

  // ที่ตั้งบริษัท ใช้คำนวณระยะทางไป-กลับ และตรวจว่าคืนรถที่บริษัทหรือไม่
  // เปิด Google Maps > คลิกขวาที่บริษัท > คัดลอกพิกัด
  // ตั้งจากหน้าเว็บได้ (หน้ารายงาน → ที่ตั้งบริษัท) หรือใส่ตัวเลขตรงนี้ก็ได้ ถ้าใส่ตรงนี้จะใช้ค่านี้ก่อน
  COMPANY_LAT: null,   // เช่น 13.7563
  COMPANY_LNG: null,   // เช่น 100.5018
  RETURN_RADIUS_KM: 1, // คืนรถห่างจากบริษัทเกินนี้ = แจ้งเตือน

  // เวลางาน (วัน 1=จันทร์ ... 7=อาทิตย์)
  WORK_START: 7,
  WORK_END: 19,
  WORK_DAYS: [1, 2, 3, 4, 5],

  ODO_GAP_TOLERANCE_KM: 2,   // เลขไมล์ไม่ต่อกันเกินนี้ = แจ้งเตือน
  EXTRA_DISTANCE_PCT: 30,    // วิ่งเกินระยะ Google Maps เกินกี่ %
  EXTRA_DISTANCE_MIN_KM: 10, // และต้องเกินอย่างน้อยกี่ กม. ถึงจะแจ้งเตือน
  MAX_TRIP_HOURS: 10,        // ใช้รถนานเกินนี้ = แจ้งเตือน
  PHOTO_MAX_AGE_MIN: 15,     // รูปเลขไมล์เก่ากว่านี้ (ไม่ได้ถ่ายสด) = แจ้งเตือน
  FUEL_PRICE_TOLERANCE_PCT: 5,
  REQUIRE_RECEIPT: true,
  // GPS จากมือถือ (โหมดกำลังขับ)
  GPS_REQUIRED: true,        // ไม่มีข้อมูล GPS เลย = แจ้งเตือน
  GPS_GAP_MIN: 10,           // GPS ขาดช่วงนานกว่านี้ (นาที) = แจ้งเตือน
  GPS_OFFROUTE_KM: 5,        // ออกห่างจากเส้นทางที่วางไว้เกินนี้ (กม.) = แจ้งเตือน     // เติมน้ำมันแล้วต้องถ่ายรูปใบเสร็จ (อ่านตัวเลขอัตโนมัติ ต้องเปิด Drive API ดู README) // ยอดเงินเติมน้ำมันต่างจาก ลิตร × ราคาวันนี้ เกินกี่ % = แจ้งเตือน

  // LINE Official Account (Messaging API) — เว้นว่างถ้ายังไม่ใช้
  LINE_CHANNEL_TOKEN: '',
  LINE_NOTIFY_ALL: false, // true = แจ้งทุกครั้งที่รับ/คืนรถ, false = ไม่แจ้ง (แจ้งเฉพาะ ลืมคืนรถ และส่งเข้าชีตไม่สำเร็จ)
  REMIND_AFTER_MIN: 45,  // ส่งบิลครบทุกจุดแล้วเกินกี่นาทียังไม่คืนรถ จึงเตือน

  TIMEZONE: 'Asia/Bangkok',
};

const HEADERS = ['id', 'status', 'car', 'driver', 'purpose', 'destination',
  'startTime', 'startOdo', 'startPhoto', 'startLat', 'startLng', 'expectedKm',
  'endTime', 'endOdo', 'endPhoto', 'endLat', 'endLng', 'distance',
  'fuelLiters', 'fuelBaht', 'note', 'flags', 'stopsJson', 'fuelType', 'fuelPrice', 'fuelCostEst',
  'receiptPhoto', 'receiptLiters', 'receiptBaht', 'receiptDate',
  'gpsKm', 'gpsPoints', 'gpsMaxGapMin', 'gpsOffrouteKm',
  'returnedBy', 'reviewStatus', 'reviewNote', 'reviewAt', 'routePoly',
  'fromName', 'fromLat', 'fromLng', 'endMode', 'toName', 'toLat', 'toLng', 'offline',
  'crew', 'fromCode', 'deliveriesJson', 'exported'];  // คอลัมน์ใหม่ต่อท้ายเสมอ
const CUSTOMER_HEADERS = ['name', 'address', 'lat', 'lng', 'addedAt'];
const TRACK_HEADERS = ['tripId', 'time', 'lat', 'lng', 'acc'];

// ชนิดน้ำมัน → คำที่ใช้จับชื่อในประกาศราคาของบางจาก
const FUEL_TYPES = {
  diesel:         { label: 'ดีเซล',                has: ['ดีเซล'], not: ['B20', 'พรีเมียม'] },
  b20:            { label: 'ดีเซล B20',            has: ['B20'] },
  premium_diesel: { label: 'ดีเซลพรีเมียม',         has: ['พรีเมียม', 'ดีเซล'] },
  g95:            { label: 'แก๊สโซฮอล์ 95',        has: ['แก๊สโซฮอล์ 95'] },
  g91:            { label: 'แก๊สโซฮอล์ 91',        has: ['แก๊สโซฮอล์ 91'] },
  e20:            { label: 'แก๊สโซฮอล์ E20',       has: ['E20'] },
  e85:            { label: 'แก๊สโซฮอล์ E85',       has: ['E85'] },
  premium_95:     { label: 'เบนซินพรีเมียม 98',     has: ['98'] },
};

// ---------- Web App entry ----------
function doGet() {
  return json_({ ok: true, msg: 'Fleet mileage API is running' });
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad request' }); }
  if (body.events) return lineWebhook_(body); // ข้อความจาก LINE

  try {
    let who;
    switch (body.action) {
      case 'login':      return ok_(login_(body.pin));
      case 'init':       who = auth_(body.pin, 'any'); return ok_(init_(who));
      case 'checkout':   who = auth_(body.pin, false); return ok_(withLock_(() => checkout_(body, who)));
      case 'checkin':    who = auth_(body.pin, false); return ok_(withLock_(() => checkin_(body, who)));
      case 'myTrips':    who = auth_(body.pin, false); return ok_(myTrips_(who));
      case 'review':     auth_(body.pin, true);  return ok_(withLock_(() => review_(body)));
      case 'route':      auth_(body.pin, false); return ok_(route_(body.stops, { from: body.from, end: body.end }));
      case 'nav':        auth_(body.pin, false); return ok_(nav_(body.from, body.to));
      case 'track': {     auth_(body.pin, false);
        const r = withLock_(() => saveTrack_(body)); // หาเส้นตามถนนนอกล็อก ไม่ให้คนอื่นรอ
        if (r._pts) { try { r.snap = snapPath_(r._pts.map(p => ({ lat: p[1], lng: p[2] })), 2); } catch (e) {} delete r._pts; }
        return ok_(r); }
      case 'live':       auth_(body.pin, 'view');  return ok_(live_());
      case 'trackGet':   auth_(body.pin, 'view');  return ok_(getTrack_(body.tripId));
      case 'receipt':    auth_(body.pin, false); return ok_(readReceipt_(body.photo));
      case 'fuel':       auth_(body.pin, false); return ok_(fuelPrices_());
      case 'place':      auth_(body.pin, false); return ok_(findPlace_(body.q));
      case 'suggest':    auth_(body.pin, false); return ok_(suggest_(body.q, body.lat, body.lng, body.session));
      case 'placeDetail': auth_(body.pin, false); return ok_(placeDetail_(body.id, body.session));
      case 'placesKey':  auth_(body.pin, true);  return ok_(savePlacesKey_(body.key));
      case 'settingsGet':  auth_(body.pin, true); return ok_(settingsForAdmin_());
      case 'settingsSave': auth_(body.pin, true); return ok_(withLock_(() => saveSettings_(body)));
      case 'setCompany': auth_(body.pin, true);  return ok_(setCompany_(body));
      case 'placesSave': auth_(body.pin, true);  return ok_(withLock_(() => savePlaces_(body.places)));
      case 'customersSave': auth_(body.pin, true); return ok_(withLock_(() => saveCustomers_(body.customers)));
      case 'deliver':    auth_(body.pin, false); return ok_(withLock_(() => saveDeliveries_(body.tripId, body.items)));
      case 'exportSave': auth_(body.pin, true);  return ok_(saveExportSheet_(body.url, body.sheet));
      case 'exportTrip': auth_(body.pin, true);  return ok_(exportTrip_(body.tripId, true));
      case 'odoRead':    auth_(body.pin, false); return ok_(readOdo_(body.photo, body.car));
      case 'adminCheck': auth_(body.pin, 'view'); return ok_(true);
      case 'trips':      auth_(body.pin, 'view');  return ok_(readTrips_().map(pub_).reverse());
      case 'clearHistory': auth_(body.pin, true); return ok_(withLock_(() => clearHistory_(body)));
      default: throw new Error('unknown action');
    }
  } catch (err) {
    return json_({ ok: false, error: err.message });
  }
}

// ---------- Actions ----------
function init_(who) {
  const trips = readTrips_();
  return {
    places: places_(),
    customers: customers_(),
    recent: who && !who.admin && !who.viewer ? recentPlaces_(trips, who.name) : [],
    drivers: driverNames_(),
    recentBills: recentBills_(trips),
    carsAll: settings_().cars.map(c => ({ id: c.id, name: c.name, plate: c.plate })),
    adminDefault: adminPin_() === '9999',
    fuel: fuelPrices_(),
    rules: {
      workStart: CONFIG.WORK_START, workEnd: CONFIG.WORK_END, workDays: CONFIG.WORK_DAYS,
      gapKm: CONFIG.ODO_GAP_TOLERANCE_KM, extraPct: CONFIG.EXTRA_DISTANCE_PCT,
      extraMinKm: CONFIG.EXTRA_DISTANCE_MIN_KM, requireReceipt: CONFIG.REQUIRE_RECEIPT,
      gpsRequired: CONFIG.GPS_REQUIRED, gpsGapMin: CONFIG.GPS_GAP_MIN, offrouteKm: CONFIG.GPS_OFFROUTE_KM,
      company: company_(),
    },
    cars: settings_().cars.filter(c => c.active !== false).map(c => {
      const ct = trips.filter(t => t.car === c.id);
      const open = ct.find(t => t.status === 'open');
      // ตำแหน่งล่าสุดที่คืนรถ ใช้เป็นจุดออกรถครั้งถัดไป (เช่น เซลค้างต่างจังหวัด)
      const lastClosed = ct.filter(t => t.status === 'closed' && t.endLat !== '').pop();
      const lastLoc = lastClosed ? { lat: Number(lastClosed.endLat), lng: Number(lastClosed.endLng), at: lastClosed.endTime } : null;
      return Object.assign({}, c, { open: open ? pub_(open) : null, lastOdo: lastOdo_(ct, c.id), lastLoc });
    }),
  };
}

function checkout_(b, who) {
  const car = carById_(b.car);
  // ชื่อคนใช้รถมาจาก PIN เสมอ (ผู้ดูแลเท่านั้นที่ระบุชื่อแทนคนอื่นได้)
  b.driver = who && !who.admin ? who.name : b.driver;
  if (driverNames_().indexOf(b.driver) < 0) throw new Error('ไม่พบชื่อผู้ใช้รถ');
  const odo = Number(b.odo);
  if (!(odo > 0)) throw new Error('กรุณากรอกเลขไมล์');
  if (!b.photo) throw new Error('กรุณาถ่ายรูปหน้าปัดเลขไมล์');
  if (!String(b.purpose || '').trim()) throw new Error('กรุณาระบุวัตถุประสงค์');

  const all = readTrips_();
  // ส่งซ้ำจากโหมดออฟไลน์: ถ้ารายการนี้บันทึกไปแล้ว ตอบผลเดิม
  const cid = /^[a-z0-9]{8,12}$/.test(String(b.clientId || '')) ? String(b.clientId) : '';
  if (cid) { const dup = all.find(t => t.id === cid); if (dup) return { id: dup.id, flags: dup.flags ? String(dup.flags).split(' | ') : [], expectedKm: dup.expectedKm, dup: true }; }
  const carTrips = all.filter(t => t.car === car.id);
  if (carTrips.some(t => t.status === 'open')) throw new Error('รถคันนี้ยังไม่ได้คืน');

  const flags = [];
  const last = lastOdo_(carTrips, car.id);
  if (last !== null) {
    if (odo < last) flags.push(`เลขไมล์ต่ำกว่าตอนคืนรถครั้งก่อน (${fmt_(last)})`);
    else if (odo - last > CONFIG.ODO_GAP_TOLERANCE_KM) flags.push(`มี ${fmt_(odo - last)} กม. ที่ไม่ได้บันทึก (คืนรถครั้งก่อนที่ ${fmt_(last)})`);
  }
  const real = new Date(), now = clientTime_(b.clientTime) || real;
  if (outsideHours_(now)) flags.push('นำรถออกนอกเวลางาน');
  photoAgeFlag_(b.photoAgeMin, 'รับรถ', flags);

  const id = cid || Utilities.getUuid().slice(0, 8);
  const stops = normStops_(b.stops && b.stops.length ? b.stops : b.destination);
  const from = point_(b.from) || company_();
  const end = endOf_(b.end, from);
  let rt = null; try { rt = route_(stops, { from, end }); } catch (e) { console.warn('route', e); }
  const expectedKm = rt ? rt.totalKm : '';
  // รับรถไกลจากจุดออกรถที่เลือก (เลือกสาขาผิด หรือไม่ได้อยู่ที่รถจริง)
  if (from && b.from && b.from.base && num_(b.lat) !== '') {
    const d = haversine_(Number(b.lat), Number(b.lng), from.lat, from.lng);
    if (d > CONFIG.RETURN_RADIUS_KM) flags.push(`รับรถห่างจาก${from.name || 'จุดออกรถ'} ${d.toFixed(1)} กม.`);
  }
  const trip = {
    id, status: 'open', car: car.id, driver: b.driver,
    purpose: String(b.purpose).trim(), destination: stops.map(x => x.name).join('\n'),
    stopsJson: JSON.stringify(stops), routePoly: rt && rt.poly ? rt.poly : '',
    startTime: now, startOdo: odo, startPhoto: savePhoto_(b.photo, `${car.id}_${id}_start`),
    startLat: num_(b.lat), startLng: num_(b.lng), expectedKm,
    fromName: from ? from.name || '' : '', fromLat: from ? from.lat : '', fromLng: from ? from.lng : '',
    endMode: end.mode, toName: end.to ? end.to.name || '' : '', toLat: end.to ? end.to.lat : '', toLng: end.to ? end.to.lng : '',
    crew: JSON.stringify((Array.isArray(b.crew) ? b.crew : []).map(x => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 2)),
    fromCode: (() => { const pl = b.from && b.from.base ? places_().find(x => x.id === b.from.id) : null; return pl && pl.code ? pl.code : ''; })(),
    offline: b.clientTime ? 'รับรถตอนไม่มีสัญญาณ ส่งเข้าระบบ ' + Utilities.formatDate(real, CONFIG.TIMEZONE, 'd/M HH:mm') : '',
    flags: flags.join(' | '),
  };
  sheet_().appendRow(HEADERS.map(h => trip[h] === undefined || trip[h] === null ? '' : trip[h]));

  if (CONFIG.LINE_NOTIFY_ALL) {
    notify_(['🚗 นำรถออก',
      `รถ: ${car.name} (${car.plate})`,
      `ผู้ใช้: ${b.driver}`,
      `งาน: ${trip.purpose}`,
      trip.destination ? 'ไป:\n' + trip.destination.split('\n').map((x, i) => `  ${i + 1}. ${x}`).join('\n') : '',
      `เลขไมล์ตอนออก: ${fmt_(odo)}`,
      from ? `ออกจาก: ${from.name || 'ตำแหน่งปัจจุบัน'}` : '',
      `จบที่: ${end.mode === 'free' ? 'จุดสุดท้าย (ไม่กลับ)' : (end.to && end.to.name) || 'จุดเดิม'}`,
      expectedKm ? `ระยะทาง (Google Maps): ~${expectedKm} กม.\nจบงานเลขไมล์ควรประมาณ: ${fmt_(odo + expectedKm)}` : '',
    ].concat(flags.map(f => '⚠️ ' + f)).filter(String).join('\n'));
  }
  return { id, flags, expectedKm };
}

function checkin_(b, who) {
  const t0 = readTrips_().find(x => x.id === String(b.tripId));
  // ส่งซ้ำจากโหมดออฟไลน์: คืนไปแล้วด้วยเลขไมล์เดียวกัน ตอบผลเดิม
  if (t0 && t0.status === 'closed' && Number(t0.endOdo) === Number(b.odo)) return { id: t0.id, distance: t0.distance, flags: t0.flags ? String(t0.flags).split(' | ') : [], fuelCostEst: t0.fuelCostEst, dup: true };
  const t = t0 && t0.status === 'open' ? t0 : null;
  if (!t) throw new Error('ไม่พบรายการที่ยังไม่คืน (อาจถูกคืนไปแล้ว)');
  const car = carById_(t.car);
  const odo = Number(b.odo);
  if (!(odo > 0)) throw new Error('กรุณากรอกเลขไมล์');
  if (odo < Number(t.startOdo)) throw new Error(`เลขไมล์ต้องไม่น้อยกว่าตอนรับรถ (${fmt_(t.startOdo)})`);
  if (!b.photo) throw new Error('กรุณาถ่ายรูปหน้าปัดเลขไมล์');

  const real = new Date(), now = clientTime_(b.clientTime, new Date(t.startTime)) || real;
  const start = new Date(t.startTime);
  const dist = odo - Number(t.startOdo);
  const flags = t.flags ? String(t.flags).split(' | ') : [];
  const exp = Number(t.expectedKm);
  if (exp > 0 && dist > exp * (1 + CONFIG.EXTRA_DISTANCE_PCT / 100) && dist - exp >= CONFIG.EXTRA_DISTANCE_MIN_KM) {
    flags.push(`วิ่งจริง ${fmt_(dist)} กม. แต่ Google Maps คำนวณไว้ ~${exp} กม. (เกิน ${fmt_(dist - exp)} กม.) · เลขไมล์ควรจบที่ ~${fmt_(Number(t.startOdo) + exp)}`);
  }
  const hours = (now - start) / 36e5;
  if (dayKey_(now) !== dayKey_(start)) flags.push('ไม่คืนรถภายในวันเดียวกัน');
  else if (hours > CONFIG.MAX_TRIP_HOURS) flags.push(`ใช้รถนาน ${hours.toFixed(1)} ชม.`);
  if (outsideHours_(now)) flags.push('คืนรถนอกเวลางาน');
  // จุดคืนรถ: กลับจุดเดิม / สาขาอื่น ต้องอยู่ใกล้จุดนั้น ส่วนแบบ "จบที่ไหนก็ได้" ไม่ตรวจ แต่บันทึกตำแหน่งไว้
  const E = tripEnds_(t);
  const lat = num_(b.lat), lng = num_(b.lng);
  if (lat === '') flags.push('ไม่ได้รับพิกัดตอนคืนรถ');
  else if (E.to) {
    const d = haversine_(lat, lng, E.to.lat, E.to.lng);
    if (d > CONFIG.RETURN_RADIUS_KM) flags.push(`คืนรถห่างจาก${E.to.name || 'จุดคืนรถ'} ${d.toFixed(1)} กม.`);
  }
  photoAgeFlag_(b.photoAgeMin, 'คืนรถ', flags);

  // น้ำมัน: ใช้ราคาจริงวันนี้ตรวจยอดเงิน และประมาณค่าน้ำมันของเที่ยวนี้
  const fp = fuelPrices_();
  const fuelType = FUEL_TYPES[b.fuelType] ? b.fuelType : (car.fuel || '');
  const price = fp && fp.prices[fuelType] ? fp.prices[fuelType] : '';
  const L = Number(b.fuelLiters) || 0, baht = Number(b.fuelBaht) || 0;
  if (price && L > 0 && baht > 0) {
    const should = L * price, diff = (baht - should) / should * 100;
    if (Math.abs(diff) > CONFIG.FUEL_PRICE_TOLERANCE_PCT) {
      flags.push(`ยอดเติมน้ำมัน ${fmt_(baht)} บาท ไม่ตรงกับ ${L} ลิตร × ${price} บาท = ${fmt_(Math.round(should))} บาท (ต่าง ${diff > 0 ? '+' : ''}${diff.toFixed(0)}%)`);
    }
  }
  const fuelCostEst = price && car.kmPerLiter ? Math.round(dist / car.kmPerLiter * price) : '';

  // ใบเสร็จ: เก็บรูป แล้วอ่านตัวเลขเองอีกรอบ เทียบกับที่กรอก และเช็กวันที่ในใบเสร็จ
  let receiptPhoto = '', rc = {};
  if (L > 0 && CONFIG.REQUIRE_RECEIPT && !b.receipt) throw new Error('กรุณาถ่ายรูปใบเสร็จน้ำมัน');
  if (b.receipt) {
    receiptPhoto = savePhoto_(b.receipt, `${car.id}_${t.id}_receipt`);
    try { rc = readReceipt_(b.receipt); } catch (e) { console.warn('receipt', e); }
    if (rc.liters && L && Math.abs(rc.liters - L) > 0.1 || rc.baht && baht && Math.abs(rc.baht - baht) > 1) {
      flags.push(`ตัวเลขที่กรอก (${L} ลิตร ${fmt_(baht)} บาท) ไม่ตรงกับใบเสร็จ (${rc.liters || '?'} ลิตร ${rc.baht ? fmt_(rc.baht) : '?'} บาท)`);
    }
    if (rc.date && rc.date !== dayKey_(start) && rc.date !== dayKey_(now)) {
      flags.push(`วันที่ในใบเสร็จ (${rc.date}) ไม่ตรงกับวันที่ใช้รถ`);
    }
  }

  // GPS: เทียบเส้นทางจริงกับแผน
  const g = gpsStats_(t, now);
  if (!g.points) { if (CONFIG.GPS_REQUIRED) flags.push('ไม่ได้เปิดบันทึกเส้นทาง GPS ระหว่างใช้รถ'); }
  else {
    if (g.maxGapMin >= CONFIG.GPS_GAP_MIN) flags.push(`GPS ขาดช่วงนานสุด ${g.maxGapMin} นาที (${g.gapAt}) อาจปิดหน้าจอหรือปิดเว็บระหว่างขับ`);
    if (g.offrouteKm != null && g.offrouteKm > CONFIG.GPS_OFFROUTE_KM) flags.push(`รถออกนอกเส้นทางที่วางไว้ ไกลสุด ${g.offrouteKm} กม. (เวลา ${g.offrouteAt})`);
    if (dist > g.km * 1.3 + 10 && g.maxGapMin < CONFIG.GPS_GAP_MIN) flags.push(`เลขไมล์ ${fmt_(dist)} กม. มากกว่าระยะจาก GPS (${g.km} กม.)`);
  }

  setCells_(t._row, {
    gpsKm: g.points ? g.km : '', gpsPoints: g.points, gpsMaxGapMin: g.points ? g.maxGapMin : '', gpsOffrouteKm: g.offrouteKm != null ? g.offrouteKm : '',
    status: 'closed', endTime: now, endOdo: odo,
    endPhoto: savePhoto_(b.photo, `${car.id}_${t.id}_end`),
    endLat: num_(b.lat), endLng: num_(b.lng), distance: dist,
    fuelLiters: num_(b.fuelLiters), fuelBaht: num_(b.fuelBaht),
    note: String(b.note || '').trim(), flags: flags.join(' | '),
    fuelType: L > 0 ? fuelType : '', fuelPrice: L > 0 ? price : '', fuelCostEst,
    returnedBy: who ? (who.admin ? 'ผู้ดูแล' : who.name) : '',
    receiptPhoto, receiptLiters: rc.liters || '', receiptBaht: rc.baht || '', receiptDate: rc.date || '',
    offline: b.clientTime ? [t.offline, 'คืนรถตอนไม่มีสัญญาณ ส่งเข้าระบบ ' + Utilities.formatDate(real, CONFIG.TIMEZONE, 'd/M HH:mm')].filter(String).join(' | ') : t.offline,
  });
  if (Array.isArray(b.deliveries)) setCells_(t._row, { deliveriesJson: JSON.stringify(cleanDeliveries_(b.deliveries)) });
  // ส่งข้อมูลการส่งของไปที่ Google Sheet ของบริษัท (ถ้าตั้งไว้) ผิดพลาดก็ไม่ทำให้การคืนรถล้ม แต่จะลองใหม่รอบหน้า
  try { exportTrip_(t.id); } catch (e) { console.warn('export', e); }
  try { exportRetry_(t.id); } catch (e) {}

  if (CONFIG.LINE_NOTIFY_ALL) {
    notify_([flags.length ? '⚠️ คืนรถ (มีรายการต้องตรวจสอบ)' : '✅ คืนรถ',
      `รถ: ${car.name} (${car.plate})`,
      `ผู้ใช้: ${t.driver}`,
      `ระยะทางจริง: ${fmt_(dist)} กม.` + (exp > 0 ? ` (Google Maps ~${exp} กม.)` : ''),
      `เลขไมล์: ${fmt_(t.startOdo)} → ${fmt_(odo)}` + (exp > 0 ? ` (ควรประมาณ ${fmt_(Number(t.startOdo) + exp)})` : ''),
      g.points ? `GPS: ${g.km} กม. ขาดช่วงนานสุด ${g.maxGapMin} นาที` : 'GPS: ไม่มีข้อมูล',
      fuelCostEst ? `ค่าน้ำมันเที่ยวนี้ประมาณ: ${fmt_(fuelCostEst)} บาท` : '',
      L ? `เติมน้ำมัน: ${L} ลิตร ${baht ? fmt_(baht) + ' บาท' : ''}${price ? ` (ราคาวันนี้ ${price} บาท/ลิตร)` : ''}` : '',
    ].concat(flags.map(f => '⚠️ ' + f)).filter(String).join('\n'));
  }
  return { id: t.id, distance: dist, flags, fuelCostEst };
}

/**
 * ราคาน้ำมันขายปลีกวันนี้จากประกาศของบางจาก (กรุงเทพฯ ไม่รวมภาษีท้องถิ่น)
 * เก็บแคชไว้ 1 ชั่วโมง ถ้าดึงไม่ได้จะคืน null แล้วให้กรอกเองได้ตามปกติ
 */
function fuelPrices_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('fuel');
  if (hit) return JSON.parse(hit);
  try {
    const res = UrlFetchApp.fetch('https://oil-price.bangchak.co.th/ApiOilPrice2/th', { muteHttpExceptions: true });
    const d = JSON.parse(res.getContentText())[0];
    const list = JSON.parse(d.OilList);
    const prices = {};
    Object.keys(FUEL_TYPES).forEach(k => {
      const ft = FUEL_TYPES[k];
      const m = list.find(o => ft.has.every(w => o.OilName.indexOf(w) >= 0) && !(ft.not || []).some(w => o.OilName.indexOf(w) >= 0));
      if (m) prices[k] = Number(m.PriceToday);
    });
    const out = { prices, labels: Object.keys(FUEL_TYPES).reduce((o, k) => (o[k] = FUEL_TYPES[k].label, o), {}),
      source: 'บางจาก', note: d.OilRemark2 || '' };
    cache.put('fuel', JSON.stringify(out), 3600);
    return out;
  } catch (e) {
    console.warn('fuelPrices_', e);
    return null;
  }
}

// ---------- Helpers ----------
/** ตรวจ PIN แล้วคืนว่าเป็นใคร: { name } สำหรับพนักงาน หรือ { admin: true } */
// level: false = คนขับ/ผู้ดูแลเต็ม, 'view' = ผู้ดูแลทั้ง 2 ระดับ, 'any' = ทุกคน, true = ผู้ดูแลเต็มเท่านั้น
function auth_(pin, level) {
  pin = String(pin || '').trim();
  if (pin && pin === adminPin_()) return { admin: true, name: '' };
  const v = (level === 'view' || level === 'any') ? viewerByPin_(pin) : null;
  if (v) return { admin: false, viewer: true, name: v.name };
  const d = (level === false || level === 'any') ? driverByPin_(pin) : null;
  if (!d) {
    Utilities.sleep(700);
    if (level === true && viewerByPin_(pin)) throw new Error('สิทธิ์ดูอย่างเดียว ทำรายการนี้ไม่ได้');
    throw new Error(level === false || level === 'any' ? 'PIN ไม่ถูกต้อง' : 'PIN ผู้ดูแลไม่ถูกต้อง');
  }
  return { admin: false, name: d.name };
}
function viewerByPin_(pin) {
  return pin ? (settings_().viewers || []).find(d => d.active !== false && String(d.pin) === String(pin)) : null;
}
function driverByPin_(pin) {
  return pin ? settings_().drivers.find(d => d.active !== false && String(d.pin) === String(pin)) : null;
}
const driverNames_ = () => settings_().drivers.filter(d => d.active !== false).map(d => d.name);
function login_(pin) {
  pin = String(pin || '').trim();
  if (pin && pin === adminPin_()) return { name: 'ผู้ดูแล', role: 'admin' };
  const v = viewerByPin_(pin);
  if (v) return { name: v.name, role: 'viewer' };
  const d = driverByPin_(pin);
  if (!d) { Utilities.sleep(1000); throw new Error('PIN ไม่ถูกต้อง'); }  // หน่วงเวลา กันการเดา PIN
  return { name: d.name, role: 'driver' };
}

/** ประวัติการใช้รถของคนขับเอง (ย้อนหลัง 60 วัน) */
function myTrips_(who) {
  if (who.admin) return [];
  const since = Date.now() - 60 * 864e5;
  return readTrips_().filter(t => t.driver === who.name && new Date(t.startTime).getTime() > since).reverse()
    .map(t => ({ id: t.id, car: t.car, status: t.status, purpose: t.purpose, destination: t.destination, startTime: t.startTime, endTime: t.endTime,
      startOdo: t.startOdo, endOdo: t.endOdo, distance: t.distance, expectedKm: t.expectedKm, fuelLiters: t.fuelLiters, fuelBaht: t.fuelBaht }));
}

/** ผู้ดูแลกด "ตรวจแล้ว" พร้อมบันทึก (กดซ้ำเพื่อแก้บันทึก หรือส่ง undo: true เพื่อยกเลิก) */
function review_(b) {
  const t = readTrips_().find(x => x.id === String(b.tripId));
  if (!t) throw new Error('ไม่พบรายการนี้');
  const v = b.undo ? { reviewStatus: '', reviewNote: '', reviewAt: '' }
    : { reviewStatus: 'done', reviewNote: String(b.note || '').trim().slice(0, 500), reviewAt: new Date() };
  setCells_(t._row, v);
  return { id: t.id, reviewStatus: v.reviewStatus, reviewNote: v.reviewNote, reviewAt: v.reviewAt ? v.reviewAt.toISOString() : '' };
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('Trips');
  if (!sh) {
    sh = ss.insertSheet('Trips');
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  } else if (sh.getLastColumn() < HEADERS.length) {
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold'); // เพิ่มคอลัมน์ใหม่ให้ชีตเดิม
  }
  return sh;
}

function readTrips_() {
  const vals = sheet_().getDataRange().getValues();
  const head = vals.shift();
  return vals.filter(r => r[0] !== '').map((r, i) => {
    const o = { _row: i + 2 };
    head.forEach((h, j) => { o[h] = r[j] instanceof Date ? r[j].toISOString() : r[j]; });
    o.id = String(o.id);
    return o;
  });
}

function setCells_(row, obj) {
  const sh = sheet_();
  Object.keys(obj).forEach(k => {
    const col = HEADERS.indexOf(k) + 1;
    if (col > 0) sh.getRange(row, col).setValue(obj[k] === null || obj[k] === undefined ? '' : obj[k]);
  });
}

function pub_(t) { const o = Object.assign({}, t); delete o._row; return o; }

function carById_(id) {
  const c = settings_().cars.find(x => x.id === id);
  if (!c) throw new Error('ไม่พบรถคันนี้');
  return c;
}

// เลขไมล์ล่าสุดของรถ: ถ้าผู้ดูแลตั้งเลขไมล์ตั้งต้นไว้ นับจากค่านั้นและเที่ยวที่เกิดหลังตั้งค่าเท่านั้น
function lastOdo_(carTrips, carId) {
  let m = null;
  const car = carId ? settings_().cars.find(c => c.id === carId) : null;
  if (car && car.odoStart !== '' && car.odoStart != null && isFinite(Number(car.odoStart))) {
    m = Number(car.odoStart);
    const at = car.odoStartAt ? new Date(car.odoStartAt).getTime() : 0;
    carTrips = carTrips.filter(t => new Date(t.endTime || t.startTime).getTime() >= at);
  }
  carTrips.forEach(t => {
    const v = t.endOdo !== '' && t.endOdo !== null ? Number(t.endOdo) : Number(t.startOdo);
    if (!isNaN(v) && (m === null || v > m)) m = v;
  });
  return m;
}

function outsideHours_(d) {
  const h = Number(Utilities.formatDate(d, CONFIG.TIMEZONE, 'H'));
  const dow = Number(Utilities.formatDate(d, CONFIG.TIMEZONE, 'u'));
  return CONFIG.WORK_DAYS.indexOf(dow) < 0 || h < CONFIG.WORK_START || h >= CONFIG.WORK_END;
}

function dayKey_(d) { return Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyy-MM-dd'); }

function photoAgeFlag_(age, when, flags) {
  age = Number(age);
  if (age > CONFIG.PHOTO_MAX_AGE_MIN) flags.push(`รูปเลขไมล์ตอน${when}ไม่ได้ถ่ายตอนนี้ (เป็นรูปที่ถ่ายไว้ ${ageText_(age)}ก่อน อาจเลือกรูปเก่าจากอัลบั้ม)`);
}

function ageText_(min) {
  min = Math.round(Number(min));
  if (min < 60) return min + ' นาที';
  if (min < 48 * 60) return Math.round(min / 60) + ' ชั่วโมง';
  if (min < 60 * 1440) return Math.round(min / 1440) + ' วัน';
  if (min < 365 * 1440) return Math.round(min / 43200) + ' เดือน';
  return (min / 525600).toFixed(1).replace('.0', '') + ' ปี';
}

/** แปลงสถานที่ให้อยู่รูปแบบเดียวกัน: [{ name, address, lat, lng }] */
function normStops_(stops) {
  const arr = Array.isArray(stops) ? stops : String(stops || '').split(/[\n;]+/);
  return arr.map(x => typeof x === 'object' && x
    ? { name: String(x.name || '').trim(), address: String(x.address || ''), lat: num_(x.lat), lng: num_(x.lng) }
    : { name: String(x).trim(), address: '', lat: '', lng: '' })
    .filter(x => x.name || x.lat !== '').slice(0, 8);
}

/**
 * ค้นหาสถานที่จาก Google Maps (ฟรีผ่าน Apps Script)
 * รับได้ทั้งชื่อสถานที่ และลิงก์ที่แชร์จากแอป Google Maps
 */
function findPlace_(q) {
  q = String(q || '').trim();
  if (!q) throw new Error('พิมพ์ชื่อสถานที่ก่อน');
  if (/^https?:\/\//i.test(q)) return [placeFromLink_(q)];

  const g = Maps.newGeocoder().setRegion('th').setLanguage('th');
  const C = company_();
  if (C) {
    const d = 1.5; // ให้น้ำหนักกับสถานที่ใกล้บริษัท
    g.setBounds(C.lat - d, C.lng - d, C.lat + d, C.lng + d);
  }
  const r = g.geocode(q);
  return (r.results || []).slice(0, 5).map(x => {
    const poi = (x.types || []).some(t => ['establishment', 'point_of_interest', 'premise', 'shopping_mall', 'store'].indexOf(t) >= 0);
    const first = x.address_components && x.address_components[0] ? x.address_components[0].long_name : '';
    // Geocoder ไม่คืนชื่อร้าน (ช่องแรกเป็นบ้านเลขที่) ถ้าเป็นร้าน/บริษัท ใช้ชื่อที่พิมพ์ค้นหา
    return {
      name: poi ? q : (first && !/^[\d\s\/-]+$/.test(first) ? first : q), poi,
      address: x.formatted_address,
      lat: x.geometry.location.lat, lng: x.geometry.location.lng,
    };
  });
}

// ---------- ค้นหาสถานที่แบบพิมพ์แล้วขึ้นรายการทันที (แบบ Google Maps) ----------
// มีคีย์ Google Places (ผู้ดูแลใส่ในหน้าตั้งค่า) → ใช้ Google Places Autocomplete ได้ชื่อร้าน/บริษัทครบแบบ Google Maps
// ไม่มีคีย์ → ใช้ OpenStreetMap (Photon) + Google Geocoder ที่มีอยู่ ฟรีแต่ชื่อร้านเล็ก ๆ อาจไม่ครบ
const placesKey_ = () => PropertiesService.getScriptProperties().getProperty('PLACES_KEY') || '';
// Longdo Map (บริษัทไทย ข้อมูลร้าน/สถานที่ในไทยกว่าล้านจุด) ขอคีย์ฟรีไม่ต้องใช้บัตร
const longdoKey_ = () => PropertiesService.getScriptProperties().getProperty('LONGDO_KEY') || '';
function longdoSearch_(q, la, ln, key) {
  let url = 'https://search.longdo.com/mapsearch/json/search?limit=10&locale=th&keyword=' + encodeURIComponent(q) + '&key=' + encodeURIComponent(key);
  if (la && ln) url += '&lat=' + la + '&lon=' + ln;
  let res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  // เซิร์ฟเวอร์ Longdo ขัดข้องชั่วคราว (5xx) ลองใหม่อีก 1 ครั้ง
  if (res.getResponseCode() >= 500) { Utilities.sleep(500); res = UrlFetchApp.fetch(url, { muteHttpExceptions: true }); }
  if (res.getResponseCode() !== 200) throw new Error('Longdo: ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 120));
  const txt = res.getContentText() || '{}';
  if (/^\s*throw/.test(txt)) throw new Error(/key/i.test(txt) ? 'คีย์ Longdo ไม่ถูกต้องหรือหมดโควตา' : txt.slice(0, 120));
  const j = JSON.parse(txt);
  return (j.data || []).filter(x => x && x.name && isFinite(Number(x.lat)) && isFinite(Number(x.lon)))
    .map(x => ({ name: String(x.name), address: String(x.address || x.region || ''), lat: Number(x.lat), lng: Number(x.lon), src: 'ld' }));
}
function suggest_(q, lat, lng, session) {
  q = String(q || '').trim();
  if (q.length < 2) return [];
  if (/^https?:\/\//i.test(q)) return findPlace_(q).map(x => Object.assign({ src: 'link' }, x));
  const C = company_(), la = Number(lat) || (C && C.lat), ln = Number(lng) || (C && C.lng);
  const key = placesKey_(), lkey = longdoKey_();
  const ck = 'sg3:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
    [q, key ? 'g' : lkey ? 'l' : 'o', la ? la.toFixed(1) : '', ln ? ln.toFixed(1) : ''].join('|'), Utilities.Charset.UTF_8));
  const cache = CacheService.getScriptCache(), hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  let out = [], useFree = !key && !lkey, noCache = false;
  if (key) {
    const body = { input: q, languageCode: 'th', regionCode: 'th', includedRegionCodes: ['th'] };
    if (session) body.sessionToken = String(session).slice(0, 36);
    if (la && ln) body.locationBias = { circle: { center: { latitude: la, longitude: ln }, radius: 50000 } };
    const res = UrlFetchApp.fetch('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true,
      headers: { 'X-Goog-Api-Key': key } });
    const j = JSON.parse(res.getContentText() || '{}');
    if (res.getResponseCode() !== 200) throw new Error('Google Places: ' + ((j.error && j.error.message) || res.getResponseCode()));
    out = (j.suggestions || []).filter(x => x.placePrediction).slice(0, 8).map(x => {
      const p = x.placePrediction, f = p.structuredFormat || {};
      return { id: p.placeId, name: (f.mainText && f.mainText.text) || p.text.text, address: (f.secondaryText && f.secondaryText.text) || '', src: 'g' };
    });
  } else if (lkey) {
    try {
      out = longdoSearch_(q, la, ln, lkey).slice(0, 8);
      if (out.length < 3) { try { out = out.concat(findPlace_(q).filter(x => x.poi).map(x => Object.assign({ src: 'geo' }, x))); } catch (e) {} }
    } catch (e) {
      // Longdo ใช้ไม่ได้ชั่วคราว: ค้นแบบฟรีแทน ไม่ให้คนขับเจอข้อความผิดพลาด (และไม่เก็บผลนี้ไว้ในแคช)
      console.warn('longdo', e); useFree = true; noCache = true;
    }
  }
  if (useFree) {
    try {
      let url = 'https://photon.komoot.io/api/?limit=8&q=' + encodeURIComponent(q);
      if (la && ln) url += '&lat=' + la + '&lon=' + ln;
      const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': 'MksGps/1.0 (Apps Script)' } });
      if (res.getResponseCode() === 200) {
        out = (JSON.parse(res.getContentText()).features || []).filter(f => (f.properties.countrycode || '').toUpperCase() === 'TH').map(f => {
          const a = f.properties, c = f.geometry.coordinates;
          const addr = [a.housenumber, a.street, a.district || a.locality, a.city || a.county, a.state].filter(Boolean)
            .filter((v, i, arr) => arr.indexOf(v) === i && v !== a.name).join(' ');
          return { name: a.name || [a.housenumber, a.street].filter(Boolean).join(' ') || q, address: addr, lat: c[1], lng: c[0], src: 'osm' };
        });
      }
    } catch (e) { console.warn('photon', e); }
    // ผลจาก Google (Geocoder) แม่นกว่าสำหรับร้าน/บริษัทในไทย เอาขึ้นก่อน ตามด้วย OpenStreetMap
    try { out = findPlace_(q).map(x => Object.assign({ src: 'geo' }, x)).sort((a, b) => (b.poi ? 1 : 0) - (a.poi ? 1 : 0)).concat(out); } catch (e) {}
    const seen = {};
    out = out.filter(x => { const k = x.name + '|' + Number(x.lat).toFixed(3); if (seen[k]) return false; seen[k] = 1; return true; }).slice(0, 8);
  }
  if (!noCache) { try { cache.put(ck, JSON.stringify(out), 21600); } catch (e) {} }
  return out;
}
/** รายละเอียดของสถานที่ที่เลือกจาก Google (พิกัด + ที่อยู่เต็ม) */
function placeDetail_(id, session) {
  id = String(id || ''); if (!/^[\w-]{10,300}$/.test(id)) throw new Error('สถานที่ไม่ถูกต้อง');
  const key = placesKey_(); if (!key) throw new Error('ยังไม่ได้ใส่คีย์ Google Places');
  const ck = 'pd:' + id, cache = CacheService.getScriptCache(), hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  let url = 'https://places.googleapis.com/v1/places/' + encodeURIComponent(id) + '?languageCode=th&regionCode=th';
  if (session) url += '&sessionToken=' + encodeURIComponent(String(session).slice(0, 36));
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'id,formattedAddress,location' } });
  const j = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() !== 200) throw new Error('Google Places: ' + ((j.error && j.error.message) || res.getResponseCode()));
  const out = { name: (j.displayName && j.displayName.text) || '', address: j.formattedAddress || '', lat: j.location.latitude, lng: j.location.longitude };
  cache.put(ck, JSON.stringify(out), 21600);
  return out;
}
/** ผู้ดูแลใส่/ลบคีย์ Google Places (เก็บใน Script Properties ไม่อยู่ในโค้ดหรือ GitHub) ทดสอบก่อนบันทึก */
function savePlacesKey_(key) {
  key = String(key || '').replace(/[\s\u200b-\u200d\ufeff"'`]/g, ''); // ตัดช่องว่าง/อักษรล่องหนที่ติดมาตอนคัดลอก
  const props = PropertiesService.getScriptProperties();
  if (!key) { props.deleteProperty('PLACES_KEY'); props.deleteProperty('LONGDO_KEY'); return { hasPlacesKey: false }; }
  if (/^[0-9a-f]{32}$/i.test(key)) { // คีย์ Longdo Map
    let r; try { r = longdoSearch_('เซ็นทรัล', 13.75, 100.5, key); } catch (e) { throw new Error('ทดสอบคีย์ Longdo ไม่ผ่าน: ' + e.message); }
    if (!r.length) throw new Error('ทดสอบคีย์ Longdo ไม่ผ่าน: ค้นหาแล้วไม่ได้ผล ตรวจว่าคัดลอกคีย์ครบ');
    props.setProperty('LONGDO_KEY', key);
    return { hasPlacesKey: true, provider: 'longdo' };
  }
  if (!/^[\w-]{20,60}$/.test(key)) throw new Error('รูปแบบคีย์ไม่ถูกต้อง');
  const res = UrlFetchApp.fetch('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ input: 'เซ็นทรัล', languageCode: 'th', includedRegionCodes: ['th'] }),
    muteHttpExceptions: true, headers: { 'X-Goog-Api-Key': key } });
  if (res.getResponseCode() !== 200) {
    let m = ''; try { m = JSON.parse(res.getContentText()).error.message; } catch (e) {}
    throw new Error('ทดสอบคีย์ไม่ผ่าน: ' + (m || res.getResponseCode()) + ' (ตรวจว่าเปิด Places API (New) และผูกบัญชีชำระเงินแล้ว)');
  }
  props.setProperty('PLACES_KEY', key);
  return { hasPlacesKey: true };
}

/** อ่านพิกัดจากลิงก์ Google Maps (รองรับ maps.app.goo.gl และ google.com/maps) */
function placeFromLink_(url) {
  if (!/^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)\//i.test(url)) {
    throw new Error('ลิงก์นี้ไม่ใช่ลิงก์ Google Maps');
  }
  let u = url;
  for (let i = 0; i < 5; i++) { // ตามลิงก์ย่อจนได้ลิงก์เต็ม
    const res = UrlFetchApp.fetch(u, { followRedirects: false, muteHttpExceptions: true });
    const loc = res.getHeaders()['Location'] || res.getHeaders()['location'];
    if (!loc) break;
    u = loc;
  }
  u = decodeURIComponent(u);
  const m = u.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || u.match(/[?&](?:q|query|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  if (!m) throw new Error('อ่านตำแหน่งจากลิงก์ไม่ได้ ลองกดแชร์จากหมุดสถานที่ในแอป Google Maps');
  const lat = Number(m[1]), lng = Number(m[2]);
  const nm = u.match(/\/place\/([^/@]+)/);
  let address = '';
  try { const rg = Maps.newGeocoder().setLanguage('th').reverseGeocode(lat, lng); address = rg.results[0].formatted_address; } catch (e) {}
  return { name: nm ? nm[1].replace(/\+/g, ' ') : 'ตำแหน่งจากลิงก์ Google Maps', address, lat, lng };
}

/**
 * คำนวณเส้นทางด้วย Google Maps: จุดออกรถ → จุดที่ 1 → 2 → … → จุดจบ (กลับจุดเดิม / สาขาอื่น / จบที่จุดสุดท้าย)
 * คืนค่าระยะ/เวลาแยกทีละช่วง และระยะรวม (ใช้บริการ Maps ของ Apps Script ฟรี ไม่ต้องมี API key)
 */
function route_(stops, opt) {
  stops = normStops_(stops);
  if (!stops.length) throw new Error('กรุณาใส่สถานที่อย่างน้อย 1 จุด');
  opt = opt || {};
  const C = point_(opt.from) || company_();
  if (!C) throw new Error('ผู้ดูแลยังไม่ได้ตั้งที่ตั้งบริษัท (ตั้งค่า → ที่ตั้ง) จึงยังคำนวณระยะทางไม่ได้');
  const end = opt.end && opt.end.mode ? (opt.end.to !== undefined ? opt.end : endOf_(opt.end, C)) : { mode: 'back', to: C };
  const key = 'r3:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
    JSON.stringify([C.lat, C.lng, end.mode, end.to ? [end.to.lat, end.to.lng] : 0, stops.map(x => [x.name, x.lat, x.lng])]), Utilities.Charset.UTF_8));
  const cache = CacheService.getScriptCache();
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  const has = s => s.lat !== '' && s.lng !== '';
  const f = Maps.newDirectionFinder().setRegion('th').setLanguage('th').setOrigin(C.lat, C.lng);
  const mids = end.to ? stops : stops.slice(0, -1), last = end.to || stops[stops.length - 1];
  if (end.to) f.setDestination(end.to.lat, end.to.lng); else has(last) ? f.setDestination(last.lat, last.lng) : f.setDestination(last.name);
  mids.forEach(s => has(s) ? f.addWaypoint(s.lat, s.lng) : f.addWaypoint(s.name));
  const r = f.getDirections();
  if (!r.routes || !r.routes.length) throw new Error('Google Maps หาเส้นทางไม่เจอ ลองเลือกสถานที่ใหม่');
  const endName = end.mode === 'back' ? 'กลับ' + (C.name || 'จุดออกรถ') : end.to ? (end.to.name || 'จุดคืนรถ') : '';
  const legs = r.routes[0].legs.map((l, i) => ({
    to: i < stops.length ? stops[i].name : endName,
    address: i < stops.length ? (stops[i].address || l.end_address) : '',
    end: i >= stops.length,
    km: Math.round(l.distance.value / 100) / 10,
    min: Math.round(l.duration.value / 60),
  }));
  const out = {
    legs, mode: end.mode, fromName: C.name || '',
    totalKm: Math.round(legs.reduce((s, l) => s + l.km, 0)),
    totalMin: legs.reduce((s, l) => s + l.min, 0),
    poly: (r.routes[0].overview_polyline && r.routes[0].overview_polyline.points) || '', // เส้นทางตามถนนจริง (encoded polyline)
  };
  cache.put(key, JSON.stringify(out), 21600);
  return out;
}

/** นำทางทีละขั้น จากตำแหน่งปัจจุบันไปจุดหมาย (ภาษาไทย) ใช้ในหน้าคนขับ */
function nav_(from, to) {
  const fl = Number(from && from.lat), fg = Number(from && from.lng), tl = Number(to && to.lat), tg = Number(to && to.lng);
  if (![fl, fg, tl, tg].every(isFinite)) throw new Error('ยังไม่รู้ตำแหน่งปัจจุบัน รอสัญญาณ GPS สักครู่');
  const r4 = x => Math.round(x * 1e4) / 1e4;
  const key = 'nv:' + [r4(fl), r4(fg), r4(tl), r4(tg)].join(',');
  const cache = CacheService.getScriptCache(), hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const r = Maps.newDirectionFinder().setRegion('th').setLanguage('th').setMode(Maps.DirectionFinder.Mode.DRIVING)
    .setOrigin(fl, fg).setDestination(tl, tg).getDirections();
  if (!r.routes || !r.routes.length) throw new Error('หาเส้นทางไม่เจอ');
  const leg = r.routes[0].legs[0], pts = [], steps = [];
  const clean = h => String(h || '').replace(/<div[^>]*>/g, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  leg.steps.forEach(st => {
    const f = Maps.decodePolyline(st.polyline.points);
    for (let i = 0; i + 1 < f.length; i += 2) {
      const q = { lat: Math.round(f[i] * 1e5) / 1e5, lng: Math.round(f[i + 1] * 1e5) / 1e5 }, l = pts[pts.length - 1];
      if (!l || l.lat !== q.lat || l.lng !== q.lng) pts.push(q);
    }
    steps.push({ text: clean(st.html_instructions), man: st.maneuver || '', m: st.distance.value, end: pts.length - 1 });
  });
  const out = { poly: pts.map(p => [p.lat, p.lng]), steps, m: leg.distance.value, s: leg.duration.value };
  try { cache.put(key, JSON.stringify(out), 3600); } catch (e) {}
  return out;
}

function estimateKm_(stops) {
  try { return route_(stops).totalKm; } catch (e) { console.warn('estimateKm_', e); return ''; }
}

function savePhoto_(dataUrl, name) {
  const m = String(dataUrl).match(/^data:(image\/[\w.+-]+);base64,(.+)$/);
  if (!m) throw new Error('ไฟล์รูปไม่ถูกต้อง');
  const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], name + '.jpg');
  return photoFolder_().createFile(blob).getUrl();
}

function photoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PHOTO_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* ถูกลบ สร้างใหม่ */ } }
  const f = DriveApp.createFolder('รูปเลขไมล์รถบริษัท');
  props.setProperty('PHOTO_FOLDER_ID', f.getId());
  return f;
}

function haversine_(a, b, c, d) {
  const R = 6371, r = x => x * Math.PI / 180;
  const s = Math.pow(Math.sin(r(c - a) / 2), 2) + Math.cos(r(a)) * Math.cos(r(c)) * Math.pow(Math.sin(r(d - b) / 2), 2);
  return 2 * R * Math.asin(Math.sqrt(s));
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function num_(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? '' : Number(v); }
function fmt_(n) { return Number(n).toLocaleString('en-US'); }
function ok_(data) { return json_({ ok: true, data }); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// ---------- LINE ----------
function lineToken_() { return CONFIG.LINE_CHANNEL_TOKEN || PropertiesService.getScriptProperties().getProperty('LINE_TOKEN') || ''; }
function notify_(text) {
  const token = lineToken_();
  if (!token) return;
  const to = PropertiesService.getScriptProperties().getProperty('LINE_TO');
  const url = 'https://api.line.me/v2/bot/message/' + (to ? 'push' : 'broadcast');
  const payload = { messages: [{ type: 'text', text: text.slice(0, 4900) }] };
  if (to) payload.to = to;
  try {
    const res = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + token }, payload: JSON.stringify(payload),
    });
    if (res.getResponseCode() !== 200) console.warn('LINE', res.getResponseCode(), res.getContentText());
  } catch (e) {
    console.warn('LINE error', e);
  }
}

/** พิมพ์ "ตั้งค่าแจ้งเตือน <ADMIN_PIN>" ในกลุ่ม LINE ที่มีบอทอยู่ เพื่อให้แจ้งเตือนเข้ากลุ่มนั้น */
function lineWebhook_(body) {
  (body.events || []).forEach(ev => {
    if (ev.type !== 'message' || !ev.message || ev.message.type !== 'text') return;
    const txt = ev.message.text.trim();
    if (txt !== 'ตั้งค่าแจ้งเตือน ' + adminPin_()) return;
    const src = ev.source || {};
    PropertiesService.getScriptProperties().setProperty('LINE_TO', src.groupId || src.roomId || src.userId);
    lineReply_(ev.replyToken, '✅ ตั้งค่าแล้ว ต่อไปแจ้งเตือนการใช้รถจะส่งมาที่แชทนี้');
  });
  return ContentService.createTextOutput('OK');
}

function lineReply_(replyToken, text) {
  if (!lineToken_()) return;
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + lineToken_() },
    payload: JSON.stringify({ replyToken, messages: [{ type: 'text', text }] }),
  });
}

/** กด Run ฟังก์ชันนี้ในหน้า Apps Script เพื่อทดสอบส่ง LINE */
function testLine() {
  notify_('ทดสอบแจ้งเตือนจากระบบบันทึกเลขไมล์รถบริษัท 🚗');
}

// ---------- อ่านใบเสร็จน้ำมัน (OCR ของ Google Drive ฟรี) ----------
// ต้องเปิด Drive API: ในหน้า Apps Script กด "บริการ" (+) → เลือก Drive API → เพิ่ม
function readReceipt_(dataUrl) {
  const text = ocrImage_(dataUrl);
  const fp = fuelPrices_();
  const r = parseFuelReceipt_(text, fp ? Object.keys(fp.prices).map(k => fp.prices[k]) : []);
  r.found = !!(r.liters || r.baht);
  return r;
}

function ocrImage_(dataUrl, lang) {
  const m = String(dataUrl).match(/^data:(image\/[\w.+-]+);base64,(.+)$/);
  if (!m) throw new Error('ไฟล์รูปไม่ถูกต้อง');
  if (typeof Drive === 'undefined') throw new Error('ยังไม่ได้เปิด Drive API ใน Apps Script จึงอ่านรูปอัตโนมัติไม่ได้ กรอกตัวเลขเองได้เลย');
  const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], 'receipt.jpg');
  let id;
  if (Drive.Files.create) { // Drive API v3
    id = Drive.Files.create({ name: 'ocr-temp-receipt', mimeType: 'application/vnd.google-apps.document' }, blob, { ocrLanguage: lang || 'th' }).id;
  } else {                  // Drive API v2
    id = Drive.Files.insert({ title: 'ocr-temp-receipt' }, blob, { ocr: true, ocrLanguage: lang || 'th' }).id;
  }
  try { return DocumentApp.openById(id).getBody().getText(); }
  finally { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} }
}

/**
 * อ่านตัวเลขจากข้อความในใบเสร็จน้ำมัน (ข้อความได้จาก OCR ของ Google Drive)
 * วิธีหลัก: หาชุดตัวเลข ลิตร × ราคาต่อลิตร ≈ ยอดเงิน ที่อยู่ในใบเสร็จ
 * ถ้าหาไม่เจอ ค่อยใช้คำนำหน้า เช่น "ลิตร" "รวม" "TOTAL"
 */
function parseFuelReceipt_(text, knownPrices) {
  const out = parseFuelNumbers_(text, knownPrices);
  out.date = parseReceiptDate_(text);
  return out;
}

/** วันที่ในใบเสร็จ รองรับ 10/11/2026, 10/11/69 (พ.ศ.), 10-11-2569 → 'yyyy-mm-dd' */
function parseReceiptDate_(text) {
  const m = String(text || '').match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/);
  if (!m) return '';
  let d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
  if (y > 2400) y -= 543;
  else if (y < 100) y = y >= 50 ? 2500 + y - 543 : 2000 + y;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

function parseFuelNumbers_(text, knownPrices) {
  const t = String(text || '').replace(/\r/g, '').replace(/(\d),(\d{3})/g, '$1$2');
  const known = (knownPrices || []).filter(Number);
  const toks = [];
  const reNum = /\d+\.\d{1,3}/g; let mm;
  while ((mm = reNum.exec(t))) {
    const before = t.slice(Math.max(0, mm.index - 18), mm.index), after = t.slice(mm.index + mm[0].length, mm.index + mm[0].length + 8);
    toks.push({
      v: Number(mm[0]), dec: mm[0].split('.')[1].length,
      priceHint: /(@|ราคา|PRICE|บาท\s*\/\s*ลิตร|\/\s*L)/i.test(before) || /^\s*(บาท\s*\/\s*ลิตร|\/\s*L)/i.test(after),
      literHint: /^\s*(ลิตร|ล\.|L\b|LTR|LITRE|LITER)/i.test(after) || /(VOLUME|ปริมาณ|LTR|LITRE|LITER|\(L\))[^\d\n]*$/i.test(before),
    });
  }
  // คะแนนว่าตัวเลขนี้น่าจะเป็น "ราคาต่อลิตร" แค่ไหน
  const priceScore = x => (x.v >= 20 && x.v <= 80 ? 1 : -9) + (x.priceHint ? 4 : 0) - (x.literHint ? 4 : 0)
    + (known.some(k => Math.abs(k - x.v) <= 1.5) ? 3 : 0) + (x.dec === 2 ? 0.5 : 0);

  let best = null;
  toks.forEach(a => toks.forEach(b => {
    if (a === b || a.v === b.v) return;
    const prod = a.v * b.v;
    toks.forEach(c => {
      if (c === a || c === b) return;
      const err = Math.abs(prod - c.v);
      if (err > Math.max(1.5, c.v * 0.005)) return;
      // a = ราคา, b = ลิตร
      const score = priceScore(a) - priceScore(b) - err;
      if (b.v < 0.5 || b.v > 300 || a.v < 20 || a.v > 80) return;
      if (!best || score > best.score) best = { price: a.v, liters: b.v, baht: c.v, score };
    });
  }));
  if (best) return { liters: best.liters, baht: best.baht, price: best.price, sure: true };

  const grab = re => { const m = t.match(re); return m ? Number(m[1]) : null; };
  const liters = grab(/(\d+\.\d{2,3})\s*(?:ลิตร|ล\.|L\b|LTR|LITRE|LITER)/i)
    || grab(/(?<!\/\s*)(?<!ต่อ\s*)(?:ลิตร|LTR|LITRE|LITER|VOLUME|ปริมาณ)[^\d\n]{0,20}(\d+\.\d{2,3})/i);
  const price = grab(/(?:บาท\s*\/\s*ลิตร|ราคา\s*\/?\s*ลิตร|ราคาต่อลิตร|UNIT\s*PRICE|PRICE|@)[^\d\n]{0,15}(\d{2}\.\d{2})/i);
  let baht = null;
  const re = /(?:รวมเงิน|ยอดรวม|ยอดเงิน|รวม|จำนวนเงิน|TOTAL|AMOUNT|NET)[^\d\n]{0,25}(\d+\.\d{2})/gi;
  let m; while ((m = re.exec(t))) { const v = Number(m[1]); if (!baht || v > baht) baht = v; }
  const r2 = x => Math.round(x * 100) / 100;
  if (liters && price && !baht) return { liters, baht: r2(liters * price), price, sure: false };
  if (baht && price && !liters) return { liters: r2(baht / price), baht, price, sure: false };
  if (baht && liters && !price) return { liters, baht, price: r2(baht / liters), sure: false };
  return { liters, baht, price, sure: false };
}



// ---------- GPS จากมือถือ ----------
function trackSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('Track');
  if (!sh) { sh = ss.insertSheet('Track'); sh.appendRow(TRACK_HEADERS); sh.setFrozenRows(1); }
  return sh;
}

function saveTrack_(b) {
  const t = readTrips_().find(x => x.id === String(b.tripId));
  if (!t) throw new Error('ไม่พบรายการใช้รถนี้');
  if (t.status !== 'open' && (!t.endTime || new Date() - new Date(t.endTime) > 15 * 60000)) throw new Error('รายการนี้คืนรถไปแล้ว');
  const start = new Date(t.startTime).getTime() - 5 * 60000, now = Date.now() + 5 * 60000;
  const rows = (b.points || []).slice(0, 2000)
    .filter(p => p && isFinite(p.lat) && isFinite(p.lng) && p.t >= start && p.t <= now)
    .map(p => [t.id, new Date(p.t), Number(p.lat), Number(p.lng), Math.round(Number(p.acc) || 0)]);
  if (rows.length) {
    const sh = trackSheet_(); sh.getRange(sh.getLastRow() + 1, 1, rows.length, TRACK_HEADERS.length).setValues(rows);
    // เก็บจุดล่าสุดไว้ในแคช ให้หน้าติดตามสดอ่านได้เร็วโดยไม่ต้องเปิดทั้งชีต
    const cache = CacheService.getScriptCache(), key = 'trk:' + t.id;
    let pts = []; try { pts = JSON.parse(cache.get(key) || '[]'); } catch (e) {}
    rows.forEach(r => pts.push([r[1].getTime(), +r[2].toFixed(5), +r[3].toFixed(5)]));
    pts.sort((a, b) => a[0] - b[0]);
    while (JSON.stringify(pts).length > 90000) pts = pts.filter((p, i) => i % 2 === 0 || i > pts.length - 60);
    cache.put(key, JSON.stringify(pts), 21600);
    return { saved: rows.length, _pts: pts };
  }
  return { saved: rows.length };
}

function readTrack_(tripId) {
  const vals = trackSheet_().getDataRange().getValues(); vals.shift();
  return vals.filter(r => String(r[0]) === String(tripId))
    .map(r => ({ t: new Date(r[1]).getTime(), lat: Number(r[2]), lng: Number(r[3]), acc: Number(r[4]) }))
    .sort((a, b) => a.t - b.t);
}

function getTrack_(tripId) {
  const t = readTrips_().find(x => x.id === String(tripId));
  let pts = readTrack_(tripId);
  const step = Math.ceil(pts.length / 800) || 1;
  pts = pts.filter((p, i) => i % step === 0 || i === pts.length - 1);
  let stops = [];
  try { stops = JSON.parse(t && t.stopsJson || '[]'); } catch (e) {}
  let snap = null; try { snap = snapPath_(pts, 25); } catch (e) {}
  const E = t ? tripEnds_(t) : { from: company_(), to: company_(), mode: 'back' };
  return { points: pts, snap, stops, company: E.from, from: E.from, to: E.to, endMode: E.mode, routePoly: t ? t.routePoly || '' : '' };
}

/**
 * ทำเส้น GPS ให้วิ่งตามถนน: เลือกจุดทุก ~600 ม. แล้วให้ Google หาเส้นทางขับรถผ่านจุดเหล่านั้น
 * (ทีละ 8 ช่วง) ผลเก็บแคชไว้ 6 ชม. ช่วงที่ Google ให้ผลแปลก (อ้อมเกินจริง) จะใช้เส้น GPS เดิม
 * คืนค่า [[lat,lng],...] หรือ null
 */
function snapPath_(pts, budget) {
  if (!pts || pts.length < 2) return null;
  const idx = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[idx[idx.length - 1]];
    if (haversine_(a.lat, a.lng, pts[i].lat, pts[i].lng) >= 0.6) idx.push(i);
  }
  if (idx.length < 2) return null;
  const r5 = x => Math.round(x * 1e5) / 1e5;
  const cache = CacheService.getScriptCache(), out = [];
  const push = arr => arr.forEach(q => { const l = out[out.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) out.push(q); });
  const raw = (i, j) => pts.slice(i, j + 1).map(p => [r5(p.lat), r5(p.lng)]);
  for (let k = 0; k < idx.length - 1; k += 8) {
    const gi = idx.slice(k, Math.min(k + 9, idx.length)), grp = gi.map(i => pts[i]);
    const key = 'sn:' + Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
      grp.map(p => r5(p.lat) + ',' + r5(p.lng)).join(';')));
    let seg, c = cache.get(key);
    if (c) seg = c === 'x' ? null : JSON.parse(c);
    else if (budget > 0) {
      budget--;
      try { seg = roadThrough_(grp, pts.slice(gi[0], gi[gi.length - 1] + 1)); } catch (e) { seg = null; }
      try { cache.put(key, seg ? JSON.stringify(seg) : 'x', 21600); } catch (e) {}
    } else seg = undefined;
    push(seg || raw(gi[0], gi[gi.length - 1]));
  }
  push(raw(idx[idx.length - 1], pts.length - 1)); // ช่วงท้ายล่าสุดที่ยังไม่ครบ 600 ม.
  return out;
}

function roadThrough_(grp, seg) {
  const a = grp[0], b = grp[grp.length - 1];
  const df = Maps.newDirectionFinder().setMode(Maps.DirectionFinder.Mode.DRIVING)
    .setOrigin(a.lat, a.lng).setDestination(b.lat, b.lng);
  grp.slice(1, -1).forEach(p => df.addWaypoint(p.lat, p.lng));
  const r = df.getDirections();
  if (!r || !r.routes || !r.routes.length) return null;
  const route = r.routes[0];
  let m = 0, gps = 0;
  route.legs.forEach(l => m += l.distance.value);
  for (let i = 1; i < seg.length; i++) gps += haversine_(seg[i - 1].lat, seg[i - 1].lng, seg[i].lat, seg[i].lng);
  if (m / 1000 > gps * 1.5 + 0.4) return null; // Google พาอ้อม/กลับรถ แปลว่าจุด GPS คลาดเคลื่อน ใช้เส้นเดิมดีกว่า
  const line = [];
  route.legs.forEach(l => l.steps.forEach(s => {
    const f = Maps.decodePolyline(s.polyline.points);
    for (let i = 0; i + 1 < f.length; i += 2) line.push([Math.round(f[i] * 1e5) / 1e5, Math.round(f[i + 1] * 1e5) / 1e5]);
  }));
  return line.length > 1 ? line : null;
}

/** สรุป GPS ของเที่ยว: ระยะ, ช่วงที่ขาด, ระยะที่ออกนอกเส้นทาง (เทียบเส้นตรงบริษัท→จุดแวะ→บริษัท) */
function gpsStats_(t, endTime) {
  const pts = readTrack_(t.id);
  const out = { points: pts.length, km: 0, maxGapMin: 0, gapAt: '', offrouteKm: null, offrouteAt: '' };
  if (!pts.length) return out;
  const fmtT = ms => Utilities.formatDate(new Date(ms), CONFIG.TIMEZONE, 'HH:mm');
  const edges = [new Date(t.startTime).getTime()].concat(pts.map(p => p.t), [endTime.getTime()]);
  for (let i = 1; i < edges.length; i++) {
    const gap = Math.round((edges[i] - edges[i - 1]) / 60000);
    if (gap > out.maxGapMin) { out.maxGapMin = gap; out.gapAt = `${fmtT(edges[i - 1])}–${fmtT(edges[i])} น.`; }
  }
  for (let i = 1; i < pts.length; i++) {
    const d = haversine_(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
    const h = (pts[i].t - pts[i - 1].t) / 36e5;
    if (d >= 0.02 && (h <= 0 || d / h < 200)) out.km += d;
  }
  out.km = Math.round(out.km * 10) / 10;

  let stops = [];
  try { stops = JSON.parse(t.stopsJson || '[]').filter(s => s.lat !== '' && s.lng !== ''); } catch (e) {}
  const E = tripEnds_(t);
  if (E.from && stops.length) {
    // วัดห่างจากถนนจริงของเส้นทางที่ Google คำนวณไว้ (ถ้าไม่มี ใช้เส้นตรงระหว่างจุดแทน)
    let path = [E.from].concat(stops.map(s => ({ lat: Number(s.lat), lng: Number(s.lng) })), E.to ? [E.to] : []);
    if (t.routePoly) {
      try { const f = Maps.decodePolyline(String(t.routePoly)); const road = []; for (let i = 0; i + 1 < f.length; i += 2) road.push({ lat: f[i], lng: f[i + 1] }); if (road.length > 1) path = road; } catch (e) {}
    }
    let worst = 0, at = 0;
    pts.forEach(p => {
      let best = Infinity;
      for (let i = 1; i < path.length; i++) best = Math.min(best, segDistKm_(p, path[i - 1], path[i]));
      if (best > worst) { worst = best; at = p.t; }
    });
    out.offrouteKm = Math.round(worst * 10) / 10;
    out.offrouteAt = at ? fmtT(at) + ' น.' : '';
  }
  return out;
}

/** ระยะจากจุด p ถึงเส้นตรง a–b (กม.) */
function segDistKm_(p, a, b) {
  const k = Math.cos(p.lat * Math.PI / 180) * 111.32, K = 110.57;
  const ax = (a.lng - p.lng) * k, ay = (a.lat - p.lat) * K, bx = (b.lng - p.lng) * k, by = (b.lat - p.lat) * K;
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const u = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
  return Math.hypot(ax + u * dx, ay + u * dy);
}

/** รถที่กำลังใช้อยู่ทั้งหมด พร้อมตำแหน่งล่าสุดและเส้นทาง (หน้าติดตามสด) */
function live_() {
  const trips = readTrips_().filter(t => t.status === 'open');
  const cache = CacheService.getScriptCache();
  let sheetPts = null;
  const out = trips.map(t => {
    let pts = null;
    try { pts = JSON.parse(cache.get('trk:' + t.id) || 'null'); } catch (e) {}
    if (!pts) { // แคชหาย อ่านจากชีตแทน
      sheetPts = sheetPts || trackSheet_().getDataRange().getValues().slice(1);
      pts = sheetPts.filter(r => String(r[0]) === t.id).map(r => [new Date(r[1]).getTime(), Number(r[2]), Number(r[3])]).sort((a, b) => a[0] - b[0]);
    }
    let stops = []; try { stops = JSON.parse(t.stopsJson || '[]'); } catch (e) {}
    const car = settings_().cars.find(c => c.id === t.car) || {};
    return { id: t.id, car: t.car, carName: car.name, plate: car.plate, driver: t.driver, purpose: t.purpose,
      startTime: t.startTime, startOdo: t.startOdo, expectedKm: t.expectedKm, stops, points: pts, routePoly: t.routePoly || '',
      fromName: t.fromName, fromLat: t.fromLat, fromLng: t.fromLng, endMode: t.endMode, toName: t.toName, toLat: t.toLat, toLng: t.toLng,
      snap: (() => { try { return snapPath_(pts.map(p => ({ lat: p[1], lng: p[2] })), 3); } catch (e) { return null; } })() };
  });
  return { trips: out, company: company_(), places: places_(), now: Date.now() };
}

// ---------- ที่ตั้ง (สำนักงาน/สาขา/โกดัง ได้หลายจุด) ----------
// เก็บใน Script Properties "PLACES" ถ้ายังไม่เคยตั้ง จะใช้ที่ตั้งเดิม (COMPANY) เป็นจุดแรก
function places_() {
  const props = PropertiesService.getScriptProperties();
  const v = props.getProperty('PLACES');
  if (v) { try { const a = JSON.parse(v); if (a.length) return a; } catch (e) {} }
  if (CONFIG.COMPANY_LAT != null && CONFIG.COMPANY_LNG != null) return [{ id: 'hq', lat: Number(CONFIG.COMPANY_LAT), lng: Number(CONFIG.COMPANY_LNG), name: 'บริษัท' }];
  const c = props.getProperty('COMPANY');
  return c ? [Object.assign({ id: 'hq' }, JSON.parse(c))] : [];
}
/** ที่ตั้งหลัก (จุดแรก) ใช้กับรายการเก่าที่ยังไม่มีจุดออกรถ */
function company_() { return places_()[0] || null; }
function okLatLng_(lat, lng) { return lat > 5 && lat < 21 && lng > 97 && lng < 106; }
/** แปลงตำแหน่งที่ส่งมาให้ถูกรูปแบบ ถ้าไม่ถูกต้องคืน null */
function point_(p) {
  if (!p) return null;
  const lat = Number(p.lat), lng = Number(p.lng);
  if (!okLatLng_(lat, lng)) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, name: String(p.name || '').slice(0, 100) };
}
/** จุดจบของงาน: back = กลับจุดออกรถ, place = สาขา/ที่ตั้งอื่น, free = จบที่จุดสุดท้าย (ไม่ต้องกลับ) */
function endOf_(e, from) {
  const mode = e && ['back', 'place', 'free'].indexOf(e.mode) >= 0 ? e.mode : 'back';
  if (mode === 'free') return { mode, to: null };
  if (mode === 'place') { const to = point_(e.place); if (to) return { mode, to }; }
  return { mode: 'back', to: from };
}
/** จุดออกรถ/จุดจบของรายการที่บันทึกไว้ (รายการเก่าใช้ที่ตั้งหลัก) */
function tripEnds_(t) {
  const from = t.fromLat !== '' && t.fromLat != null ? { lat: Number(t.fromLat), lng: Number(t.fromLng), name: t.fromName || '' } : company_();
  const mode = t.endMode || 'back';
  const to = mode === 'free' ? null : mode === 'place' && t.toLat !== '' && t.toLat != null ? { lat: Number(t.toLat), lng: Number(t.toLng), name: t.toName || '' } : from;
  return { from, to, mode };
}
function savePlaces_(list) {
  const out = (list || []).map((p, i) => {
    const q = point_(p);
    if (!q) throw new Error(`ตำแหน่งของ ${p && p.name || 'ที่ตั้งที่ ' + (i + 1)} ไม่ถูกต้อง`);
    if (!q.name) throw new Error('ตั้งชื่อที่ตั้งให้ครบทุกจุด');
    return Object.assign({ id: String(p.id || '').trim() || 'pl' + Date.now().toString(36) + i, code: String(p.code || '').trim().toUpperCase().slice(0, 10) }, q);
  }).slice(0, 30);
  if (!out.length) throw new Error('ต้องมีที่ตั้งอย่างน้อย 1 จุด');
  const props = PropertiesService.getScriptProperties();
  props.setProperty('PLACES', JSON.stringify(out));
  props.setProperty('COMPANY', JSON.stringify(out[0])); // เผื่อโค้ดเก่า
  return out;
}
/** ตั้งที่ตั้งหลัก (จุดแรก) แบบเดิม */
function setCompany_(b) {
  const q = point_({ lat: b.lat, lng: b.lng, name: b.name || 'บริษัท' });
  if (!q) throw new Error('ตำแหน่งนี้ไม่ได้อยู่ในประเทศไทย');
  const list = places_();
  if (list.length) list[0] = Object.assign({}, list[0], q); else list.push(Object.assign({ id: 'hq' }, q));
  return savePlaces_(list)[0];
}

// ---------- สถานที่/ลูกค้าประจำ (ผู้ดูแลเพิ่มไว้ให้คนขับเลือกได้เร็ว) ----------
function customerSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('Customers');
  if (!sh) { sh = ss.insertSheet('Customers'); sh.appendRow(CUSTOMER_HEADERS); sh.setFrozenRows(1); }
  return sh;
}
function customers_() {
  const v = customerSheet_().getDataRange().getValues(); v.shift();
  return v.filter(r => r[0] !== '' && r[2] !== '').map(r => ({ name: String(r[0]), address: String(r[1] || ''), lat: Number(r[2]), lng: Number(r[3]) }));
}
function saveCustomers_(list) {
  const rows = (list || []).map(c => {
    const q = point_(c); if (!q || !String(c.name || '').trim()) return null;
    return [String(c.name).trim().slice(0, 100), String(c.address || '').slice(0, 200), q.lat, q.lng, new Date()];
  }).filter(Boolean).slice(0, 500);
  const sh = customerSheet_();
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, CUSTOMER_HEADERS.length).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, CUSTOMER_HEADERS.length).setValues(rows);
  return customers_();
}
/** สถานที่ที่คนขับไปบ่อย/ล่าสุด 60 วัน (ใช้เป็นปุ่มลัดตอนรับรถ) */
function recentPlaces_(trips, name) {
  const since = Date.now() - 60 * 864e5, seen = {}, out = [];
  trips.filter(t => t.driver === name && new Date(t.startTime).getTime() > since).slice().reverse().forEach(t => {
    let st = []; try { st = JSON.parse(t.stopsJson || '[]'); } catch (e) {}
    st.forEach(x => {
      if (x.lat === '' || x.lat == null || !x.name) return;
      const k = x.name + '|' + Number(x.lat).toFixed(3);
      if (seen[k]) { seen[k].n++; return; }
      seen[k] = { name: x.name, address: x.address || '', lat: Number(x.lat), lng: Number(x.lng), n: 1 };
      out.push(seen[k]);
    });
  });
  return out.slice(0, 12);
}
/** เวลาจากเครื่องคนขับ (ตอนบันทึกแบบไม่มีสัญญาณ) ยอมรับย้อนหลังไม่เกิน 3 วัน และต้องไม่ก่อนเวลารับรถ */
function clientTime_(ms, notBefore) {
  const t = Number(ms); if (!t) return null;
  const now = Date.now();
  if (t > now + 5 * 60000 || t < now - 72 * 36e5) return null;
  if (notBefore && t < notBefore.getTime()) return null;
  return new Date(t);
}

// ---------- บิลที่ส่งในแต่ละจุด (คนขับกรอกตอนถึงหน้างาน) ----------
function cleanDeliveries_(items) {
  return (items || []).slice(0, 200).map(x => ({
    stop: Math.max(0, Math.floor(Number(x.stop) || 0)),
    bill: String(x.bill == null ? '' : x.bill).trim().slice(0, 40),
    boxes: x.boxes === '' || x.boxes == null || !isFinite(Number(x.boxes)) ? '' : Number(x.boxes),
    at: x.at && !isNaN(new Date(x.at)) ? new Date(x.at).toISOString() : '',
  })).filter(x => x.bill || x.boxes !== '');
}
function saveDeliveries_(tripId, items) {
  const t = readTrips_().find(x => x.id === String(tripId));
  if (!t) throw new Error('ไม่พบรายการใช้รถนี้');
  if (t.status === 'closed' && String(t.exported).indexOf('ok') === 0) return { saved: 0, exported: true };
  const list = cleanDeliveries_(items);
  setCells_(t._row, { deliveriesJson: JSON.stringify(list) });
  return { saved: list.length };
}

// ---------- ส่งข้อมูลไป Google Sheet อื่น (เช่น ไฟล์งาน operation หน้า "ชีต40") ----------
// ตั้งค่าในหน้าเว็บ (ตั้งค่า → ส่งข้อมูลการส่งของ) เก็บใน Script Properties "EXPORT_SHEET"
// เขียนต่อท้ายเฉพาะชีตที่ตั้งไว้ ไม่แตะชีตอื่น 1 แถว = 1 บิล (จุดที่ไม่มีบิลได้ 1 แถว)
function exportCfg_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('EXPORT_SHEET') || 'null'); } catch (e) { return null; } }
function saveExportSheet_(url, name) {
  const props = PropertiesService.getScriptProperties();
  if (!url) { props.deleteProperty('EXPORT_SHEET'); return { exportSheet: null }; }
  const m = String(url).match(/\/d\/([\w-]{20,})/) || String(url).match(/^([\w-]{20,})$/);
  if (!m) throw new Error('ลิงก์ Google Sheet ไม่ถูกต้อง');
  let ss; try { ss = SpreadsheetApp.openById(m[1]); } catch (e) { throw new Error('เปิดไฟล์นี้ไม่ได้ ต้องแชร์ไฟล์ให้บัญชีที่ติดตั้งระบบแก้ไขได้'); }
  const sh = ss.getSheetByName(String(name || '').trim());
  if (!sh) throw new Error('ไม่พบชีตชื่อ "' + name + '" ในไฟล์ ' + ss.getName());
  const cfg = { id: m[1], sheet: sh.getName(), file: ss.getName() };
  props.setProperty('EXPORT_SHEET', JSON.stringify(cfg));
  return { exportSheet: cfg };
}
/** ทะเบียนแบบสั้นไม่มีเว้นวรรค/จังหวัด เช่น "2ฒง 4985 กรุงเทพมหานคร" → "2ฒง4985" */
function plateShort_(p) { const a = String(p || '').trim().split(/\s+/); return (a.length > 1 && /\d/.test(a[1]) ? a[0] + a[1] : a[0]) || ''; }
// ตัวย่อคลัง: คลังที่ใกล้จุดรับรถที่สุด (ภายใน 3 กม.) — ถ้ารับรถนอกคลัง ใช้คลังหลัก (คลังแรกที่มีตัวย่อ)
function baseCode_(t) {
  const P = places_().filter(p => p.code);
  if (!P.length) return '';
  let E = null; try { E = tripEnds_(t).from; } catch (e) {}
  if (E && isFinite(E.lat) && isFinite(E.lng)) {
    let best = null, bd = 1e9;
    P.forEach(p => { const d = haversine_(p.lat, p.lng, E.lat, E.lng); if (d < bd) { bd = d; best = p; } });
    if (best && bd <= 3) return best.code;
  }
  return P[0].code;
}

/** แปลงรายการใช้รถ 1 เที่ยว เป็นแถวแบบ ชีต40 (คอลัมน์ B–O) 1 แถวต่อ 1 บิล */
function tripRows40_(t, all) {
    const car = (settings_().cars.find(c => c.id === t.car)) || { plate: '' };
    const tz = CONFIG.TIMEZONE, start = new Date(t.startTime), day = Utilities.formatDate(start, tz, 'yyyy-MM-dd');
    // รอบ = รถคันนี้ออกครั้งที่เท่าไหร่ของวันนั้น
    const round = all.filter(x => x.car === t.car && Utilities.formatDate(new Date(x.startTime), tz, 'yyyy-MM-dd') === day && new Date(x.startTime) <= start).length || 1;
    let stops = []; try { stops = JSON.parse(t.stopsJson || '[]'); } catch (e) {}
    if (!stops.length && t.destination) stops = String(t.destination).split('\n').map(n => ({ name: n }));
    let dl = []; try { dl = JSON.parse(t.deliveriesJson || '[]'); } catch (e) {}
    let crew = []; try { crew = JSON.parse(t.crew || '[]'); } catch (e) {}
    const code = t.fromCode || baseCode_(t);
    const dateOnly = new Date(Utilities.formatDate(start, tz, "yyyy-MM-dd'T'00:00:00"));
    const num = v => v === '' || v == null ? '' : (isFinite(Number(v)) && String(v).trim() !== '' && !/^0\d/.test(String(v)) ? Number(v) : String(v));
    const rows = [];
    (stops.length ? stops : [{ name: '' }]).forEach((st, i) => {
      const bills = dl.filter(d => d.stop === i);
      (bills.length ? bills : [{ bill: '', boxes: '' }]).forEach(d => rows.push([
        dateOnly, code, plateShort_(car.plate), round, t.driver, crew[0] || '', crew[1] || '',
        num(d.bill), d.boxes === '' ? '' : Number(d.boxes), st.name || '',
        num(t.startOdo), num(t.endOdo), num(t.fuelBaht), num(t.fuelLiters)]));
    });
    return rows;
}
/** เขียนแถวแบบ ชีต40 เริ่มที่แถว r0: A = สูตรรหัสส่งของ (เลขวันที่-ทะเบียน-รอบ) แก้วันที่/ทะเบียน/รอบแล้วรหัสเปลี่ยนตาม */
function writeRows40_(sh, rows, r0) {
  if (!rows.length) return;
  const fx = rows.map((_, k) => { const r = r0 + k; return [`=IF(OR(B${r}="",D${r}=""),"",TEXT(B${r},"0")&"-"&D${r}&"-"&E${r})`]; });
  sh.getRange(r0, 2, rows.length, 14).setValues(rows);
  sh.getRange(r0, 1, rows.length, 1).setFormulas(fx);
  sh.getRange(r0, 2, rows.length, 1).setNumberFormat('d/M/yyyy');
  sh.getRange(r0, 12, rows.length, 2).setNumberFormat('#,##0');
}
const HEAD40_ = ['รหัสส่งของ', 'วันที่', 'คลัง', 'ทะเบียน', 'รอบ', 'ขนส่ง1', 'ขนส่ง2', 'ขนส่ง3', 'บิล', 'ลัง', 'สถานที่', 'เริ่ม', 'ปลาย', 'น้ำมันบาท', 'น้ำมันลิตร'];
/** สร้างชีตสำรองหน้าตาเหมือน ชีต40 (คัดลอกหัวตาราง ความกว้างคอลัมน์ และรูปแบบจาก ชีต40) แล้วใส่ทุกเที่ยวที่คืนรถแล้ว */
function backup40_(ss, list, all, name) {
  let sh = null;
  const cfg = exportCfg_();
  if (cfg) {
    try {
      const src = SpreadsheetApp.openById(cfg.id).getSheetByName(cfg.sheet);
      if (src) {
        sh = src.copyTo(ss).setName(name);
        const last = sh.getLastRow();
        if (last > 1) sh.getRange(2, 1, last - 1, sh.getMaxColumns()).clearContent();
        if (sh.getMaxRows() > 200) sh.deleteRows(201, sh.getMaxRows() - 200);
      }
    } catch (e) { sh = null; }
  }
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, HEAD40_.length).setValues([HEAD40_]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  const done = list.filter(t => t.status === 'closed').sort((a, b) => new Date(a.startTime) - new Date(b.startTime));
  const rows = [];
  done.forEach(t => { try { tripRows40_(t, all).forEach(r => rows.push(r)); } catch (e) {} });
  writeRows40_(sh, rows, 2);
  return sh;
}
function tripsFromValues_(vals) {
  const head = vals[0];
  return vals.slice(1).filter(r => r[0] !== '').map(r => {
    const o = {}; head.forEach((h, j) => { o[h] = r[j] instanceof Date ? r[j].toISOString() : r[j]; }); o.id = String(o.id); return o;
  });
}

function exportTrip_(tripId, force) {
  const cfg = exportCfg_(); if (!cfg) return { skipped: 'ยังไม่ได้ตั้งไฟล์ปลายทาง' };
  const all = readTrips_(), t = all.find(x => x.id === String(tripId));
  if (!t || t.status !== 'closed') throw new Error('รายการนี้ยังไม่ได้คืนรถ');
  if (!force && String(t.exported).indexOf('ok') === 0) return { skipped: 'ส่งไปแล้ว' };
  try {
    const tz = CONFIG.TIMEZONE;
    const rows = tripRows40_(t, all);
    const sh = SpreadsheetApp.openById(cfg.id).getSheetByName(cfg.sheet);
    if (!sh) throw new Error('ไม่พบชีต ' + cfg.sheet);
    const r0 = sh.getLastRow() + 1;
    writeRows40_(sh, rows, r0);
    setCells_(t._row, { exported: 'ok ' + Utilities.formatDate(new Date(), tz, 'd/M HH:mm') + ' แถว ' + r0 + '-' + (r0 + rows.length - 1) });
    return { rows: rows.length, from: r0 };
  } catch (e) {
    setCells_(t._row, { exported: 'ERR ' + String(e.message || e).slice(0, 150) });
    // แจ้ง LINE ครั้งแรกที่ส่งไม่สำเร็จ (ไม่แจ้งซ้ำตอนระบบลองส่งใหม่)
    if (String(t.exported).indexOf('ERR') !== 0) {
      const car = settings_().cars.find(c => c.id === t.car) || {};
      notify_(['⚠️ ส่งข้อมูลเข้าชีตไม่สำเร็จ', `คนขับ: ${t.driver}`,
        `รถ: ${plateShort_(car.plate)} (${Utilities.formatDate(new Date(t.startTime), CONFIG.TIMEZONE, 'd/M HH:mm')} น.)`,
        'เปิดแอป > รายการใช้รถ > กด "ส่งอีกครั้ง"'].join('\n'));
    }
    throw e;
  }
}
/** ลองส่งรายการที่เคยส่งไม่สำเร็จอีกครั้ง (ครั้งละไม่เกิน 5 รายการ) */
function exportRetry_(skipId) {
  if (!exportCfg_()) return;
  readTrips_().filter(x => x.id !== skipId && x.status === 'closed' && String(x.exported).indexOf('ERR') === 0).slice(0, 5)
    .forEach(x => { try { exportTrip_(x.id); } catch (e) {} });
}

// ---------- อ่านเลขไมล์จากรูปหน้าปัด (OCR ของ Google Drive) ----------
// เลือกตัวเลขที่ใกล้กับเลขไมล์ล่าสุดของรถคันนั้นมากที่สุด เพราะรูปหน้าปัดมักมีตัวเลขอื่นปน (เวลา, ทริป, อุณหภูมิ)
function readOdo_(photo, carId) {
  const text = ocrImage_(photo, 'en');
  const nums = [], re = /\d[\d ,.]{1,10}\d|\d{3,}/g; let m;
  while ((m = re.exec(text))) {
    const raw = m[0];
    [raw.replace(/\D/g, '')].concat(raw.split(/[^\d]+/)).forEach(d => { if (d.length >= 3 && d.length <= 7) nums.push(Number(d)); });
  }
  const uniq = nums.filter((v, i) => nums.indexOf(v) === i);
  const last = carId ? lastOdo_(readTrips_().filter(t => t.car === carId), carId) : null;
  let best = null, sure = false;
  if (last !== null) {
    const ahead = uniq.filter(v => v >= last && v <= last + 3000).sort((a, b) => a - b);
    if (ahead.length) { best = ahead[0]; sure = true; }
    else { const near = uniq.filter(v => Math.abs(v - last) <= 50).sort((a, b) => Math.abs(a - last) - Math.abs(b - last)); if (near.length) best = near[0]; }
  }
  if (best === null) { const big = uniq.filter(v => v >= 1000).sort((a, b) => String(b).length - String(a).length || b - a); if (big.length) best = big[0]; }
  return { odo: best, sure, last };
}

// ---------- ตั้งค่าจากหน้าเว็บ (รถ พนักงาน PIN) ----------
// เก็บใน Script Properties ถ้ายังไม่เคยตั้งจากเว็บ จะใช้ค่าใน CONFIG ด้านบน
let _settingsCache = null;
function settings_() {
  if (_settingsCache) return _settingsCache;
  const v = PropertiesService.getScriptProperties().getProperty('SETTINGS');
  _settingsCache = v ? JSON.parse(v) : {
    cars: CONFIG.CARS.map(c => Object.assign({ active: true }, c)),
    drivers: CONFIG.DRIVERS.map(d => Object.assign({ active: true }, d)),
    adminPin: String(CONFIG.ADMIN_PIN),
  };
  return _settingsCache;
}
const adminPin_ = () => String(settings_().adminPin);

function settingsForAdmin_() {
  const s = settings_();
  const trips = readTrips_();
  return { cars: s.cars.map(c => Object.assign({}, c, { lastOdo: lastOdo_(trips.filter(t => t.car === c.id), c.id) })), drivers: s.drivers, viewers: s.viewers || [], adminDefault: adminPin_() === '9999', company: company_(), places: places_(), customers: customers_(), hasPlacesKey: !!(placesKey_() || longdoKey_()), placesProvider: placesKey_() ? 'google' : longdoKey_() ? 'longdo' : '', exportSheet: exportCfg_(), fuelTypes: Object.keys(FUEL_TYPES).map(k => ({ id: k, label: FUEL_TYPES[k].label })) };
}

function saveSettings_(b) {
  const cur = settings_();
  const cars = (b.cars || []).map((c, i) => ({
    id: String(c.id || '').trim() || ('car' + Date.now().toString(36) + i),
    name: String(c.name || '').trim(), plate: String(c.plate || '').trim(),
    fuel: FUEL_TYPES[c.fuel] ? c.fuel : 'diesel',
    kmPerLiter: Math.max(1, Math.min(50, Number(c.kmPerLiter) || 12)),
    active: c.active !== false,
  }));
  // เลขไมล์ตั้งต้น: เปลี่ยนค่าเมื่อไหร่ จดเวลาไว้ เที่ยวก่อนหน้านั้นจะไม่ถูกนำมาเทียบอีก
  cars.forEach((c, i) => {
    const raw = String((b.cars[i] || {}).odoStart == null ? '' : b.cars[i].odoStart).replace(/[,\s]/g, '');
    const old = cur.cars.find(x => x.id === c.id) || {};
    if (raw === '') return;
    const v = Number(raw);
    if (!(v >= 0 && v < 10000000)) throw new Error(`เลขไมล์ตั้งต้นของ ${c.name || 'รถ'} ไม่ถูกต้อง`);
    c.odoStart = Math.round(v);
    c.odoStartAt = String(old.odoStart) === String(c.odoStart) && old.odoStartAt ? old.odoStartAt : new Date().toISOString();
  });
  if (!cars.length) throw new Error('ต้องมีรถอย่างน้อย 1 คัน');
  cars.forEach(c => { if (!c.name || !c.plate) throw new Error('กรอกชื่อรุ่นและทะเบียนรถให้ครบทุกคัน'); });
  if (new Set(cars.map(c => c.id)).size !== cars.length) throw new Error('รหัสรถซ้ำกัน');

  const admin = b.adminPin ? String(b.adminPin).trim() : adminPin_();
  if (!/^\d{4,8}$/.test(admin)) throw new Error('PIN ผู้ดูแลต้องเป็นตัวเลข 4–8 หลัก');
  const drivers = (b.drivers || []).map(d => ({ name: String(d.name || '').trim(), pin: String(d.pin || '').trim(), active: d.active !== false }));
  if (!drivers.some(d => d.active)) throw new Error('ต้องมีพนักงานที่ใช้งานอยู่อย่างน้อย 1 คน');
  const seenN = {}, seenP = {};
  drivers.forEach(d => {
    if (!d.name) throw new Error('กรอกชื่อพนักงานให้ครบ');
    if (!/^\d{4,8}$/.test(d.pin)) throw new Error(`PIN ของ ${d.name} ต้องเป็นตัวเลข 4–8 หลัก`);
    if (seenN[d.name]) throw new Error(`ชื่อ ${d.name} ซ้ำกัน`);
    if (seenP[d.pin]) throw new Error(`PIN ของ ${d.name} ซ้ำกับคนอื่น`);
    if (d.pin === admin) throw new Error(`PIN ของ ${d.name} ซ้ำกับ PIN ผู้ดูแล`);
    seenN[d.name] = seenP[d.pin] = true;
  });
  // ผู้ดูแลแบบดูอย่างเดียว
  const viewers = (b.viewers || cur.viewers || []).map(d => ({ name: String(d.name || '').trim(), pin: String(d.pin || '').trim(), active: d.active !== false }));
  const seenV = {};
  viewers.forEach(d => {
    if (!d.name) throw new Error('กรอกชื่อผู้ดูแล (ดูอย่างเดียว) ให้ครบ');
    if (!/^\d{4,8}$/.test(d.pin)) throw new Error(`PIN ของ ${d.name} ต้องเป็นตัวเลข 4–8 หลัก`);
    if (seenV[d.name]) throw new Error(`ชื่อ ${d.name} ซ้ำกัน`);
    if (seenP[d.pin] || d.pin === admin) throw new Error(`PIN ของ ${d.name} ซ้ำกับคนอื่น`);
    seenV[d.name] = seenP[d.pin] = true;
  });
  // ห้ามปิดใช้งานรถที่ยังไม่คืน
  const open = readTrips_().filter(t => t.status === 'open');
  cars.forEach(c => { if (!c.active && open.some(t => t.car === c.id)) throw new Error(`ปิดใช้งาน ${c.name} ไม่ได้ เพราะยังไม่ได้คืนรถ`); });

  const next = { cars, drivers, viewers, adminPin: admin };
  PropertiesService.getScriptProperties().setProperty('SETTINGS', JSON.stringify(next));
  _settingsCache = next;
  return settingsForAdmin_();
}

// ---------- ล้างประวัติ (ผู้ดูแลเต็มเท่านั้น) ----------
// สำรองชีต Trips/Track ไว้ก่อนเสมอ แล้วลบเฉพาะรายการที่คืนรถแล้ว รถที่ยังไม่คืนไม่ถูกลบ
// เลขไมล์ล่าสุดของแต่ละคันถูกจำไว้เป็นเลขไมล์ตั้งต้น ระบบจึงยังเทียบเลขไมล์ได้ต่อ
function clearHistory_(b) {
  if (String(b.confirm || '') !== 'ล้างประวัติ') throw new Error('พิมพ์คำว่า ล้างประวัติ เพื่อยืนยัน');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName('Trips');
  if (!sh || sh.getLastRow() < 2) return { removed: 0, backup: '' };
  const before = b.before ? new Date(b.before) : null; // ล้างเฉพาะก่อนวันที่นี้ (ไม่ใส่ = ทั้งหมด)
  const all = readTrips_();
  const gone = all.filter(t => t.status !== 'open' && (!before || new Date(t.startTime) < before));
  if (!gone.length) return { removed: 0, backup: '' };

  // จำเลขไมล์ล่าสุดของแต่ละคันไว้ก่อนลบ
  const s = settings_();
  s.cars.forEach(c => {
    const ct = all.filter(t => t.car === c.id);
    const last = lastOdo_(ct, c.id);
    if (last !== null && !(c.odoStart != null && c.odoStart !== '' && Number(c.odoStart) >= last)) { c.odoStart = last; c.odoStartAt = new Date().toISOString(); }
  });
  PropertiesService.getScriptProperties().setProperty('SETTINGS', JSON.stringify(s));
  _settingsCache = s;

  const stamp = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HHmm');
  const bk = backup40_(ss, gone, all, 'สำรอง ' + stamp);
  // สำเนาข้อมูลดิบเก็บไว้แบบซ่อน (ใช้กู้คืนได้ครบทุกคอลัมน์)
  sh.copyTo(ss).setName('สำรอง Trips ' + stamp).hideSheet();
  const ids = {}; gone.forEach(t => ids[t.id] = 1);
  const keepRows = (sheet, name) => {
    const v = sheet.getDataRange().getValues();
    const head = v[0], col = Math.max(0, head.indexOf(name)), keep = v.slice(1).filter(r => !ids[String(r[col])]);
    sheet.getRange(2, 1, Math.max(1, sheet.getLastRow() - 1), head.length).clearContent();
    if (keep.length) sheet.getRange(2, 1, keep.length, head.length).setValues(keep);
    if (sheet.getMaxRows() > keep.length + 50) sheet.deleteRows(keep.length + 52, sheet.getMaxRows() - keep.length - 51);
  };
  keepRows(sh, 'id');
  const tk = ss.getSheetByName('Track');
  if (tk && tk.getLastRow() > 1) {
    tk.copyTo(ss).setName('สำรอง Track ' + stamp).hideSheet();
    keepRows(tk, 'tripId');
  }
  return { removed: gone.length, backup: bk.getName() };
}

// ---------- เลขบิลล่าสุด (ให้แอปเตือนเมื่อกรอกบิลซ้ำ) ----------
function recentBills_(trips) {
  const since = Date.now() - 14 * 864e5, out = {};
  trips.forEach(t => {
    if (new Date(t.startTime).getTime() < since) return;
    let dl = []; try { dl = JSON.parse(t.deliveriesJson || '[]'); } catch (e) {}
    dl.forEach(d => String(d.bill || '').split(/[,\s/]+/).filter(Boolean).forEach(b => { out[b] = t.id; }));
  });
  return out; // { เลขบิล: tripId }
}

// ---------- เตือนลืมคืนรถ (ทำงานเองทุก 10 นาที) ----------
// เตือนเมื่อ: บันทึกบิลครบทุกจุดแล้วเกิน REMIND_AFTER_MIN นาที หรือรถกลับถึงจุดคืนรถเกิน 30 นาที
// หรือเลยเวลาเลิกงาน (WORK_END) แล้วยังไม่คืนรถ  — เตือนครั้งเดียวต่อเที่ยวต่อเหตุผล
function remindForgot() {
  const props = PropertiesService.getScriptProperties();
  let sent = {}; try { sent = JSON.parse(props.getProperty('REMINDED') || '{}'); } catch (e) {}
  const open = readTrips_().filter(t => t.status === 'open');
  const now = Date.now(), tz = CONFIG.TIMEZONE, hour = Number(Utilities.formatDate(new Date(), tz, 'H'));
  let track = null;
  open.forEach(t => {
    let stops = []; try { stops = JSON.parse(t.stopsJson || '[]'); } catch (e) {}
    const n = stops.length || String(t.destination || '').split('\n').filter(String).length;
    let dl = []; try { dl = JSON.parse(t.deliveriesJson || '[]'); } catch (e) {}
    const allDone = n > 0 && Array.from({ length: n }, (_, i) => i).every(i => dl.some(d => d.stop === i));
    const lastAt = Math.max(0, ...dl.map(d => d.at ? new Date(d.at).getTime() : 0));
    let why = '', key = '';
    if (allDone && lastAt && now - lastAt > CONFIG.REMIND_AFTER_MIN * 60000) { why = 'ส่งครบทุกจุดแล้ว'; key = 'done'; }
    if (!why && allDone) {
      // ดูจาก GPS ว่ากลับถึงจุดคืนรถแล้วนานเกิน 30 นาทีหรือยัง
      const E = tripEnds_(t);
      if (E.to) {
        if (!track) { const v = trackSheet_().getDataRange().getValues(); v.shift(); track = v; }
        const pts = track.filter(r => String(r[0]) === t.id).map(r => ({ t: new Date(r[1]).getTime(), lat: Number(r[2]), lng: Number(r[3]) })).sort((a, b) => a.t - b.t);
        let i = pts.length - 1; while (i >= 0 && haversine_(pts[i].lat, pts[i].lng, E.to.lat, E.to.lng) < 0.4) i--;
        const arrived = i < pts.length - 1 ? pts[i + 1].t : 0;
        if (arrived && now - arrived > 30 * 60000) { why = 'ส่งครบทุกจุดและรถกลับถึงที่แล้ว'; key = 'done'; }
      }
    }
    if (!why && hour >= CONFIG.WORK_END) { why = 'เลยเวลาเลิกงานแล้ว'; key = 'late'; }
    if (!why || sent[t.id + key]) return;
    const car = settings_().cars.find(c => c.id === t.car) || {};
    notify_(['⏰ ยังไม่คืนรถ', `คนขับ: ${t.driver}`, `รถ: ${plateShort_(car.plate)}`,
      `${why} ออกรถตั้งแต่ ${Utilities.formatDate(new Date(t.startTime), tz, 'HH:mm')} น.`].join('\n'));
    sent[t.id + key] = now;
  });
  // ล้างรายการเก่า (เกิน 3 วัน)
  Object.keys(sent).forEach(k => { if (now - sent[k] > 3 * 864e5) delete sent[k]; });
  props.setProperty('REMINDED', JSON.stringify(sent));
}
/** กด Run ฟังก์ชันนี้ครั้งเดียวในหน้า Apps Script เพื่อเปิดการเตือนลืมคืนรถ (ทำงานเองทุก 10 นาที) */
function setupReminders() {
  ScriptApp.getProjectTriggers().filter(tr => tr.getHandlerFunction() === 'remindForgot').forEach(tr => ScriptApp.deleteTrigger(tr));
  ScriptApp.newTrigger('remindForgot').timeBased().everyMinutes(10).create();
  console.log('เปิดการเตือนลืมคืนรถแล้ว ระบบจะตรวจทุก 10 นาที');
}
