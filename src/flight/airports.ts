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

// Cities whose Turkish name differs, for the Turkish version and for searching.
export const TURKISH: Record<string, string> = {
  Istanbul: 'İstanbul', Izmir: 'İzmir', Jeddah: 'Cidde', Medina: 'Medine', Riyadh: 'Riyad', Cairo: 'Kahire', Alexandria: 'İskenderiye', Baghdad: 'Bağdat',
  Damascus: 'Şam', Aleppo: 'Halep', Beirut: 'Beyrut', Tehran: 'Tahran', Tripoli: 'Trablus', Algiers: 'Cezayir', Tunis: 'Tunus',
  Casablanca: 'Kazablanka', London: 'Londra', Athens: 'Atina', Thessaloniki: 'Selanik', Vienna: 'Viyana', Rome: 'Roma', Milan: 'Milano', Venice: 'Venedik',
  Moscow: 'Moskova', Cologne: 'Köln', Munich: 'Münih', Geneva: 'Cenevre', Brussels: 'Brüksel', Warsaw: 'Varşova', Prague: 'Prag', Budapest: 'Budapeşte',
  Bucharest: 'Bükreş', Sofia: 'Sofya', Belgrade: 'Belgrad', Sarajevo: 'Saraybosna', Skopje: 'Üsküp', Copenhagen: 'Kopenhag', Lisbon: 'Lizbon',
  Barcelona: 'Barselona', Marseille: 'Marsilya', Tbilisi: 'Tiflis', Baku: 'Bakü', Tashkent: 'Taşkent', Beijing: 'Pekin', Shanghai: 'Şanghay', Seoul: 'Seul',
  Pristina: 'Priştine', Khartoum: 'Hartum', Muscat: 'Maskat', Najaf: 'Necef', Manama: 'Bahreyn', Kuwait: 'Kuveyt', Tirana: 'Tiran',
  Singapore: 'Singapur', Jakarta: 'Cakarta', 'New Delhi': 'Yeni Delhi', Nicosia: 'Lefkoşa',
}
const short = (city: string) => city.split(/[,(/]/)[0].trim()
export const cityName = (a: Airport, turkish: boolean) => (turkish && TURKISH[short(a.city)]) || short(a.city)

const byCode = new Map(rows.flatMap((r) => [[r[0], r], [r[1], r]] as [string, Row][]))
export function airport(code: string): Airport | undefined {
  const r = byCode.get(code.toUpperCase())
  return r && make(r)
}

const fold = (s: string) =>
  s.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
let index: { row: Row; code: string; text: string }[] | undefined

/** Airports matching a code, city or name. Turkish and other accents may be left out. */
export function findAirports(query: string, limit = 6): Airport[] {
  const q = fold(query.trim())
  if (q.length < 2) return []
  index ??= rows.map((row) => ({ row, code: row[0].toLowerCase(), text: ` ${fold(`${row[2]} ${TURKISH[short(row[2])] ?? ''} ${row[3]}`)} ` }))
  const score = (x: { code: string; text: string }) =>
    x.code === q ? 0 : x.text.startsWith(` ${q} `) ? 1 : x.text.includes(` ${q} `) ? 2 : x.text.startsWith(` ${q}`) ? 3 : x.text.includes(` ${q}`) ? 4 : x.text.includes(q) ? 5 : 9
  return index
    .map((x, i) => [score(x), i, x.row] as const)
    .filter(([s]) => s < 9)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, limit)
    .map(([, , r]) => make(r))
}
