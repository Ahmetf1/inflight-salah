import data from '../data/airports.json'
import type { LatLon } from '../engine/geo'

export interface Airport {
  iata: string
  icao: string
  city: string
  name: string
  country: string
  at: LatLon
  tz: string
}

type Row = [string, string, string, string, string, number, number, number]
const rows = data.list as unknown as Row[]
const make = (r: Row): Airport => ({
  iata: r[0], icao: r[1], city: r[2] || r[3], name: r[3], country: r[4], at: [r[5], r[6]], tz: data.zones[r[7]],
})

// Cities whose Turkish name differs, by country, for the Turkish version and for searching.
export const TURKISH: Record<string, Record<string, string>> = {
  TR: { Istanbul: 'İstanbul', Izmir: 'İzmir' }, CY: { Nicosia: 'Lefkoşa' },
  SA: { Jeddah: 'Cidde', Medina: 'Medine', Riyadh: 'Riyad' }, EG: { Cairo: 'Kahire', Alexandria: 'İskenderiye' }, IQ: { Baghdad: 'Bağdat', Najaf: 'Necef' },
  SY: { Damascus: 'Şam', Aleppo: 'Halep' }, LB: { Beirut: 'Beyrut' }, IR: { Tehran: 'Tahran' }, LY: { Tripoli: 'Trablus' }, DZ: { Algiers: 'Cezayir' }, TN: { Tunis: 'Tunus' },
  MA: { Casablanca: 'Kazablanka' }, SD: { Khartoum: 'Hartum' }, OM: { Muscat: 'Maskat' }, BH: { Manama: 'Bahreyn' }, KW: { Kuwait: 'Kuveyt' },
  GB: { London: 'Londra' }, GR: { Athens: 'Atina', Thessaloniki: 'Selanik' }, AT: { Vienna: 'Viyana' }, IT: { Rome: 'Roma', Milan: 'Milano', Venice: 'Venedik', Turin: 'Torino', Naples: 'Napoli' },
  RU: { Moscow: 'Moskova' }, DE: { Cologne: 'Köln', Munich: 'Münih' }, CH: { Geneva: 'Cenevre' }, BE: { Brussels: 'Brüksel' }, PL: { Warsaw: 'Varşova', Krakow: 'Krakov' },
  CZ: { Prague: 'Prag' }, HU: { Budapest: 'Budapeşte' }, RO: { Bucharest: 'Bükreş' }, BG: { Sofia: 'Sofya' }, RS: { Belgrade: 'Belgrad' }, BA: { Sarajevo: 'Saraybosna' },
  MK: { Skopje: 'Üsküp' }, XK: { Pristina: 'Priştine' }, AL: { Tirana: 'Tiran' }, DK: { Copenhagen: 'Kopenhag' }, PT: { Lisbon: 'Lizbon' }, ES: { Barcelona: 'Barselona' }, FR: { Marseille: 'Marsilya' },
  GE: { Tbilisi: 'Tiflis' }, AZ: { Baku: 'Bakü' }, UZ: { Tashkent: 'Taşkent' }, CN: { Beijing: 'Pekin', Shanghai: 'Şanghay' }, KR: { Seoul: 'Seul' },
  SG: { Singapore: 'Singapur' }, ID: { Jakarta: 'Cakarta' }, IN: { 'New Delhi': 'Yeni Delhi' }, PA: { 'Panama City': 'Panama' },
}
const short = (city: string) => city.split(/[,(/]/)[0].trim()
const inTurkish = (city: string, country: string) => TURKISH[country]?.[short(city)]
export const cityName = (a: Airport, turkish: boolean) => (turkish && inTurkish(a.city, a.country)) || short(a.city)

const byCode = new Map(rows.flatMap((r) => [[r[0], r], [r[1], r]] as [string, Row][]))
export function airport(code: string): Airport | undefined {
  const r = byCode.get(code.toUpperCase())
  return r && make(r)
}

const fold = (s: string) =>
  s.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
interface Entry { row: Row; code: string; text: string }
let index: Entry[] | undefined
/** How well an airport matches: 0 is best. A match in the middle of a word comes last. */
const MIDDLE = 5
const score = (x: Entry, q: string) =>
  x.code === q ? 0 : x.text.startsWith(` ${q} `) ? 1 : x.text.includes(` ${q} `) ? 2 : x.text.startsWith(` ${q}`) ? 3 : x.text.includes(` ${q}`) ? 4 : x.text.includes(q) ? MIDDLE : 9
const entries = () => (index ??= rows.map((row) => ({ row, code: row[0].toLowerCase(), text: ` ${fold(`${row[2]} ${inTurkish(row[2], row[4]) ?? ''} ${row[3]}`)} ` })))

/** Airports matching a code, city or name. Turkish and other accents may be left out. */
export function findAirports(query: string, limit = 6): Airport[] {
  const q = fold(query.trim())
  if (q.length < 2) return []
  return entries()
    .map((x, i) => [score(x, q), i, x.row] as const)
    .filter(([s]) => s < 9)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, limit)
    .map(([, , r]) => make(r))
}

/** The airport meant by typed text, or null when another one could be meant: "Lar" is a city in Iran and a code in the USA. */
export function sureAirport(query: string): Airport | null {
  const typed = query.trim()
  const q = fold(typed)
  if (q.length < 2) return null
  // "Genf" is only the middle of "Klagenfurt", and "Napoli" of "Indianapolis".
  const found = entries().filter((x) => score(x, q) < MIDDLE)
  if (found.length === 1) return make(found[0].row)
  // A code has no accents, apart from the two kinds of i on a Turkish keyboard: "Kiş" is not the code KIS.
  const code = typed.replace(/[ıİ]/g, 'i').toLowerCase()
  const at = rows.findIndex((r) => r[0].toLowerCase() === code)
  if (at < 0) return null
  const names = (r: Row) => [r[2] || r[3], inTurkish(r[2], r[4]) ?? ''].map((name) => fold(short(name)).replace(/ island$/, ''))
  const other = rows.some((r, i) => i !== at && names(r).some((name) =>
    // A small airport also gives way to a large one whose city begins like this. For a large one, "ESB" is clear
    // enough although Esbjerg starts the same way.
    name === q || (at >= data.large && i < data.large && name.startsWith(q))))
  return other && !names(rows[at]).includes(q) ? null : make(rows[at])
}
