import north from '../engine/data/diyanet-north.json'
import type { Phase } from '../engine/times'
import { cityName, type Airport } from '../flight/airports'
import { read, write } from '../storage'
import { religious } from './religious'

const en = {
  title: 'Salah in flight',
  tagline: 'Prayer times and qibla for the place below your plane. Set it up now, use it without internet.',
  phase: { fajr: 'Fajr', forenoon: 'Morning', dhuhr: 'Dhuhr', asr: 'Asr', sunset: 'Sunset', maghrib: 'Maghrib', isha: 'Isha' } as Record<Phase, string>,
  dhuhrAndAsr: 'Dhuhr and Asr', again: 'again', estimated: 'estimated',
  flightNumber: 'Flight number', find: 'Find', finding: 'Finding…',
  flightHint: 'Optional. Fills in the airports for you.',
  notFound: 'We couldn’t find that flight. Choose the airports below.',
  lookupFailed: 'The flight lookup didn’t answer. Choose the airports below.',
  manyStops: 'This flight makes stops. Which part are you on?',
  from: 'From', to: 'To', airportHint: 'City or code', noAirport: 'No airport matches.', pickAirport: 'Choose an airport from the list.',
  date: 'Departure date', depart: 'Departs (local time)', arrive: 'Arrives (local time)', arriveHint: 'Optional, makes the times more accurate.',
  save: 'Save flight', saving: 'Saving…', chooseBoth: 'Choose both airports.', chooseTime: 'Enter the departure date and time.', sameAirport: 'Choose two different airports.',
  ready: 'Ready offline', preparing: 'Saving for offline use…', notReady: 'Not saved for offline use yet. Stay online for a moment.', unsupported: 'This browser can’t save the site for offline use.',
  endsIn: (t: string) => `Ends in ${t}`, endsEarly: (t: string) => `possibly in ${t}`, mayHaveEnded: 'but may already have ended', mayHaveEndedOr: 'It may already have ended. On the expected route it is still in when you land.', mayEndAfter: (t: string) => `but may end ${t} after take-off`, mayEnd: (t: string) => `but may end in ${t}`, lastsToLanding: 'Still in when you land',
  beginsIn: (t: string, two: boolean) => `${two ? 'begin' : 'begins'} in ${t}`, between: (a: string, b: string) => `between ${a} and ${b}`,
  endsAfter: (t: string) => `Ends ${t} after take-off`, beginsAfter: (t: string, two: boolean) => `${two ? 'begin' : 'begins'} ${t} after take-off`,
  next: 'Next', nothingMore: 'On the expected route, no other prayer time begins before you land.',
  landIn: (t: string) => `You land in ${t}`, landed: 'You should have landed.', nowIn: (c: string) => `now in ${c}`, stillFlying: 'Still in the air? Enter the time to destination below.', mayNot: 'May not happen on this flight', atTakeoff: 'at take-off', beforeTakeoff: (t: string) => `Take-off in ${t}`,
  prayed: 'Prayed', markPrayed: 'I prayed this',
  notConfirmed: 'These times use the planned departure. Tell us when the plane really took off.', leftEarly: 'From your position, the plane seems to have left early. Tell us when it really took off.',
  tookOff: 'When did you take off?', tookOffNow: 'Just now', set: 'Set', localTime: (c: string) => `${c} time`,
  qibla: 'Qibla', qiblaFrom: 'If the nose of the plane is 12 o’clock', oClock: (n: number) => `${n} o’clock`,
  qiblaShort: (a: number, b: number) => (a === b ? `Qibla: ${a} o’clock` : `Qibla: ${a} → ${b} o’clock`), qiblaGone: (near: boolean): string => (near ? 'Qibla: too close to Makkah' : 'Qibla: position too uncertain'), qiblaThenGone: (a: number, near: boolean) => `Qibla: ${a} o’clock, then ${near ? 'too close' : 'uncertain'}`, qiblaGoneThen: (a: number, near: boolean) => `Qibla: ${near ? 'too close' : 'uncertain'}, then ${a} o’clock`, qiblaHours: 'Qibla by time after take-off',
  give: (n: number) => `Could be ${n}° either way`,
  qiblaHidden: 'Makkah is close, so the direction changes quickly. Use the map on the seat screen or ask the crew.',
  qiblaUnsure: 'The position is not known well enough to show the qibla here. Enter a position from the seat screen, or use its map.',
  sunAt: (d: string) => `Check: the sun should be ${d}.`,
  dir: ['straight ahead', 'ahead, to the right', 'to your right', 'behind you, to the right', 'behind you', 'behind you, to the left', 'to your left', 'ahead, to the left'],
  timeline: 'Your flight', scrub: 'Move along the flight', live: 'Back to now', showing: 'Showing', now: 'Now', nose: 'Nose',
  position: 'Where are you?', positionHint: 'Correct the position from the seat screen or your phone.',
  timeLeft: 'Time to destination', hours: 'h', minutes: 'min', latLon: 'Latitude and longitude', lat: 'Latitude', lon: 'Longitude', north: 'North', south: 'South', east: 'East', west: 'West',
  update: 'Update position', undoFix: 'Undo this correction', farOff: (km: string) => `That is ${km} km from where we expect the plane. Check North/South and East/West.`, useAnyway: 'It is correct', fixed: 'Position updated.', badPosition: 'Enter a latitude up to 90 and a longitude up to 180.', badTime: 'Enter the time left to your destination.',
  gps: 'Use phone GPS', gpsStop: 'Stop GPS', gpsWait: 'Looking for a signal. Hold the phone at the window. It can take a few minutes.', gpsDenied: 'Location is blocked. Allow it for this site in your phone’s settings.', gpsNone: 'No GPS signal. The times still work without it.', gpsRough: 'GPS works, but the position is too rough to use. Hold the phone at the window.',
  gpsGround: 'GPS works. It is used once you are in the air.', gpsOk: (a: string, s: string) => (a && s ? `GPS is working: ${a} m up, ${s} km/h.` : 'GPS is working.'),
  diverted: 'Going to a different airport?', divert: 'Change destination',
  source: { none: 'Position estimated from your take-off time', before: 'Position estimated from your last correction', gps: 'Position from phone GPS', seatmap: 'Position from the seat screen', remaining: 'Position from time to destination' }, ago: (t: string) => `${t} ago`,
  routeTrack: (d: string) => `Route: this flight’s track from ${d}`, routeOther: (d: string) => `Route: a flight between the same airports on ${d}`, routeDirect: 'Route: shortest path. No recent track was found.', routeUnchecked: 'Route: shortest path. We couldn’t check for a recent track.',
  savedAgo: (t: string) => `Flight saved ${t} ago.`, refresh: 'Refresh route', refreshed: 'Route is up to date.', refreshFailed: 'Couldn’t refresh. You may be offline.',
  image: 'Save backup image', imageTitle: 'Prayer times after take-off', takeoff: 'Take-off', corrected: (t: string) => `Corrected at ${t}`, onTime: 'On time', late: (n: number) => `${n} min late`, newDestination: (t: string) => `New destination from ${t}.`, beginsRange: (a: string, b: string) => `Begins ${a}–${b}`, endsRange: (a: string, b: string) => `Ends ${a}–${b}`, earliestEnd: (t: string) => `May end from ${t}`,
  remove: 'Remove flight', confirmRemove: 'Remove it?', yes: 'Yes, remove', no: 'Keep',
  viewGlobe: 'Globe', viewBehind: 'Behind the plane', zones: 'Prayer zones', noGlobe: 'The 3D view isn’t available on this device. Everything else works.',
  about: 'About these times', aboutTimes: 'Prayer times follow Diyanet’s method. In our checks against its ' + north.year + ' tables they were within 1 minute below 44° latitude. Further north they were within 2 minutes on average and 7 at worst.',
  credits: `Prayer time tables: Diyanet İşleri Başkanlığı, ${north.year}. Flight routes: Virtual Radar Server (CC0). Airports: OurAirports. Earth images: NASA. Borders: Natural Earth. This site is not affiliated with Diyanet.`, trackCredit: 'Flight tracks:', licences: 'Software licences',
  counted: 'We count visits and a few actions, such as saving a flight, with GoatCounter and without cookies. Your flight, position and prayers are never sent to it.',
  newFlight: 'Set up your flight', h: 'h', m: 'min', d: 'd', lessThan: 'less than 1 min', language: 'Türkçe',
  relig: religious.en,
}

type Text = typeof en

const tr: Text = {
  title: 'Uçakta namaz',
  tagline: 'Uçağınızın altındaki yere göre namaz vakitleri ve kıble. Şimdi hazırlayın, internetsiz kullanın.',
  phase: { fajr: 'Sabah', forenoon: 'Öğleden önce', dhuhr: 'Öğle', asr: 'İkindi', sunset: 'Gün batımı', maghrib: 'Akşam', isha: 'Yatsı' },
  dhuhrAndAsr: 'Öğle ve İkindi', again: 'yeniden', estimated: 'takdirî',
  flightNumber: 'Uçuş numarası', find: 'Bul', finding: 'Aranıyor…',
  flightHint: 'İsteğe bağlı. Havalimanlarını sizin için doldurur.',
  notFound: 'Bu uçuşu bulamadık. Havalimanlarını aşağıdan seçin.',
  lookupFailed: 'Uçuş sorgusu yanıt vermedi. Havalimanlarını aşağıdan seçin.',
  manyStops: 'Bu uçuş ara duraklı. Hangi bölümündesiniz?',
  from: 'Nereden', to: 'Nereye', airportHint: 'Şehir veya kod', noAirport: 'Eşleşen havalimanı yok.', pickAirport: 'Listeden bir havalimanı seçin.',
  date: 'Kalkış tarihi', depart: 'Kalkış (yerel saat)', arrive: 'Varış (yerel saat)', arriveHint: 'İsteğe bağlı, vakitleri daha doğru yapar.',
  save: 'Uçuşu kaydet', saving: 'Kaydediliyor…', chooseBoth: 'İki havalimanını da seçin.', chooseTime: 'Kalkış tarihini ve saatini girin.', sameAirport: 'İki farklı havalimanı seçin.',
  ready: 'İnternetsiz hazır', preparing: 'İnternetsiz kullanım için kaydediliyor…', notReady: 'Henüz internetsiz kullanıma hazır değil. Biraz daha çevrimiçi kalın.', unsupported: 'Bu tarayıcı siteyi internetsiz kullanım için kaydedemiyor.',
  endsIn: (t) => `${t} sonra çıkıyor`, endsEarly: (t) => `${t} sonra da çıkabilir`, mayHaveEnded: 'ama şimdiden çıkmış da olabilir', mayHaveEndedOr: 'Vakit çıkmış olabilir. Beklenen rotada indiğinizde hâlâ devam ediyor.', mayEndAfter: (t) => `ama kalkıştan ${t} sonra da çıkabilir`, mayEnd: (t) => `ama ${t} sonra da çıkabilir`, lastsToLanding: 'İndiğinizde hâlâ devam ediyor',
  beginsIn: (t) => `${t} sonra giriyor`, between: (a, b) => `${a} ile ${b} arasında`,
  endsAfter: (t) => `Kalkıştan ${t} sonra çıkıyor`, beginsAfter: (t) => `kalkıştan ${t} sonra giriyor`,
  next: 'Sıradaki', nothingMore: 'Beklenen rotada inişe kadar başka vakit girmiyor.',
  landIn: (t) => `İnişe ${t}`, landed: 'İnmiş olmalısınız.', nowIn: (c) => `şu an, ${c}`, stillFlying: 'Hâlâ havada mısınız? Aşağıya varışa kalan süreyi girin.', mayNot: 'Bu uçuşta gerçekleşmeyebilir', atTakeoff: 'kalkışta', beforeTakeoff: (t) => `Kalkışa ${t}`,
  prayed: 'Kılındı', markPrayed: 'Kıldım',
  notConfirmed: 'Bu vakitler planlanan kalkışa göre. Uçağın gerçekte ne zaman havalandığını girin.', leftEarly: 'Konumunuza göre uçak erken kalkmış görünüyor. Gerçekte ne zaman havalandığını girin.',
  tookOff: 'Ne zaman havalandınız?', tookOffNow: 'Şimdi', set: 'Kaydet', localTime: (c) => `${c} saati`,
  qibla: 'Kıble', qiblaFrom: 'Uçağın burnu saat 12 ise', oClock: (n) => `saat ${n} yönü`,
  qiblaShort: (a, b) => (a === b ? `Kıble: saat ${a} yönü` : `Kıble: saat ${a} → ${b} yönü`), qiblaGone: (near) => (near ? 'Kıble: Mekke çok yakın' : 'Kıble: konum yeterince kesin değil'), qiblaThenGone: (a, near) => `Kıble: saat ${a}, sonra ${near ? 'çok yakın' : 'belirsiz'}`, qiblaGoneThen: (a, near) => `Kıble: ${near ? 'çok yakın' : 'belirsiz'}, sonra saat ${a}`, qiblaHours: 'Kalkıştan sonraki süreye göre kıble',
  give: (n) => `İki yana ${n}° sapabilir`,
  qiblaHidden: 'Mekke çok yakın, yön hızla değişiyor. Koltuk ekranındaki haritaya bakın veya ekibe sorun.',
  qiblaUnsure: 'Konum, burada kıbleyi gösterecek kadar kesin değil. Koltuk ekranındaki konumu girin veya ekrandaki haritaya bakın.',
  sunAt: (d) => `Kontrol: güneş ${d} olmalı.`,
  dir: ['tam önünüzde', 'önünüzde, sağda', 'sağınızda', 'arkanızda, sağda', 'arkanızda', 'arkanızda, solda', 'solunuzda', 'önünüzde, solda'],
  timeline: 'Uçuşunuz', scrub: 'Uçuş boyunca ilerleyin', live: 'Şimdiye dön', showing: 'Gösterilen', now: 'Şimdi', nose: 'Burun',
  position: 'Neredesiniz?', positionHint: 'Konumu koltuk ekranından veya telefonunuzdan düzeltin.',
  timeLeft: 'Varışa kalan süre', hours: 'sa', minutes: 'dk', latLon: 'Enlem ve boylam', lat: 'Enlem', lon: 'Boylam', north: 'Kuzey', south: 'Güney', east: 'Doğu', west: 'Batı',
  update: 'Konumu güncelle', undoFix: 'Bu düzeltmeyi geri al', farOff: (km) => `Bu, uçağı beklediğimiz yerden ${km} km uzakta. Kuzey/Güney ve Doğu/Batı seçimini kontrol edin.`, useAnyway: 'Konum doğru', fixed: 'Konum güncellendi.', badPosition: 'Enlem en fazla 90, boylam en fazla 180 olabilir.', badTime: 'Varışa kalan süreyi girin.',
  gps: 'Telefon GPS’ini kullan', gpsStop: 'GPS’i durdur', gpsWait: 'Sinyal aranıyor. Telefonu pencereye tutun. Birkaç dakika sürebilir.', gpsDenied: 'Konum izni kapalı. Telefon ayarlarından bu siteye izin verin.', gpsNone: 'GPS sinyali yok. Vakitler onsuz da çalışır.', gpsRough: 'GPS çalışıyor ama konum kullanılamayacak kadar kaba. Telefonu pencereye tutun.',
  gpsGround: 'GPS çalışıyor. Havalandıktan sonra kullanılacak.', gpsOk: (a, s) => (a && s ? `GPS çalışıyor: ${a} m yükseklik, ${s} km/sa.` : 'GPS çalışıyor.'),
  diverted: 'Başka bir havalimanına mı gidiyorsunuz?', divert: 'Varışı değiştir',
  source: { none: 'Konum, kalkış saatinize göre tahmini', before: 'Konum, son düzeltmenize göre tahmini', gps: 'Konum telefon GPS’inden', seatmap: 'Konum koltuk ekranından', remaining: 'Konum varışa kalan süreden' }, ago: (t) => `${t} önce`,
  routeTrack: (d) => `Rota: bu uçuşun ${d} tarihli izi`, routeOther: (d) => `Rota: aynı havalimanları arasındaki bir uçuşun ${d} tarihli izi`, routeDirect: 'Rota: en kısa yol. Yakın tarihli bir iz bulunamadı.', routeUnchecked: 'Rota: en kısa yol. Yakın tarihli bir iz olup olmadığına bakılamadı.',
  savedAgo: (t) => `Uçuş ${t} önce kaydedildi.`, refresh: 'Rotayı yenile', refreshed: 'Rota güncel.', refreshFailed: 'Yenilenemedi. Çevrimdışı olabilirsiniz.',
  image: 'Yedek görsel kaydet', imageTitle: 'Kalkıştan sonra namaz vakitleri', takeoff: 'Kalkış', corrected: (t) => `Düzeltme: ${t}`, onTime: 'Zamanında', late: (n) => `${n} dk geç`, newDestination: (t) => `Varış yeri değişti (${t}).`, beginsRange: (a, b) => `Giriş ${a}–${b} arası`, endsRange: (a, b) => `Çıkış ${a}–${b} arası`, earliestEnd: (t) => `En erken çıkış ${t}`,
  remove: 'Uçuşu sil', confirmRemove: 'Silinsin mi?', yes: 'Evet, sil', no: 'Kalsın',
  viewGlobe: 'Dünya', viewBehind: 'Uçağın arkası', zones: 'Vakit bölgeleri', noGlobe: '3B görünüm bu cihazda açılamıyor. Diğer her şey çalışır.',
  about: 'Bu vakitler hakkında', aboutTimes: 'Vakitler, uçağın iz düşümü konumu, yani tam altındaki yer için Diyanet’in yöntemine göre hesaplanır. ' + north.year + ' cetvelleriyle yaptığımız karşılaştırmada fark, 44° enlemin altında en fazla 1 dakikaydı. Daha kuzeyde ortalama en fazla 2, en kötü günde 7 dakikaydı.',
  credits: `Vakit cetvelleri: Diyanet İşleri Başkanlığı, ${north.year}. Uçuş rotaları: Virtual Radar Server (CC0). Havalimanları: OurAirports. Dünya görselleri: NASA. Sınırlar: Natural Earth. Bu sitenin Diyanet ile bağlantısı yoktur.`, trackCredit: 'Uçuş izleri:', licences: 'Yazılım lisansları',
  counted: 'Ziyaretleri ve uçuş kaydetme gibi birkaç işlemi GoatCounter ile, çerez kullanmadan sayıyoruz. Uçuşunuz, konumunuz ve namazlarınız ona hiçbir zaman gönderilmez.',
  newFlight: 'Uçuşunuzu ekleyin', h: 'sa', m: 'dk', d: 'gün', lessThan: '1 dk’dan az', language: 'English',
  relig: religious.tr,
}

type Lang = 'en' | 'tr'
const stored = read('lang')
const initial: Lang = stored === 'en' || stored === 'tr' ? stored : globalThis.navigator?.language?.startsWith('tr') ? 'tr' : 'en'

export const lang = $state<{ code: Lang }>({ code: initial })
export const t = (): Text => (lang.code === 'tr' ? tr : en)
export function switchLanguage() {
  lang.code = lang.code === 'tr' ? 'en' : 'tr'
  write('lang', lang.code)
}

export const city = (a: Airport): string => cityName(a, lang.code === 'tr')

/** Name of a time on the timeline. Where the sun does not rise, Dhuhr and Asr begin together. */
export const segmentName = (s: { phase: Phase; both: boolean }): string => (s.both ? t().dhuhrAndAsr : t().phase[s.phase])

/** "1 h 20 min" */
export function span(ms: number): string {
  const x = t()
  const total = Math.max(0, Math.round(ms / 60_000))
  if (total < 1) return x.lessThan
  if (total >= 2880) return `${Math.round(total / 1440)} ${x.d}`
  const [h, m] = [Math.floor(total / 60), total % 60]
  return [h && `${h} ${x.h}`, m && `${m} ${x.m}`].filter(Boolean).join(' ')
}
