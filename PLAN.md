# In-flight salah times and qibla: plan

Written 2026-12-26. Nothing is built yet.

## What we are building

A website a passenger prepares before boarding and uses in the air with no internet. It answers three questions:

1. Which salah is due at the place below the plane, and when does it end on this flight?
2. What comes next, and will I have landed by then?
3. Which way is the qibla from my seat?

A 3D globe shows the plane, the route, day and night, and the line to Makkah.

## Decisions already made

| Decision | Source |
|---|---|
| Prayer times are for the **ground point directly below the plane**. Altitude is not used. | Owner, 2026-12-26 |
| Follow Diyanet's method. | Owner |
| 3D world view. | Owner |
| Use real routes from a public source where possible. | Owner |
| Free and non-commercial. | Owner, 2026-12-26 |
| The owner reviews and approves the religious wording. | Owner, 2026-12-26 |
| Diyanet's published tables may be bundled in the site, with credit to Diyanet. | Owner, 2026-12-26 |

The ground rule matches Diyanet. Its 2017 travel booklet (*Seyahatte İbadet*, p. 25) says that on long flights, if the prayer times of the city below are known, you act by them. Its iftar fatwa also uses the place the plane is above, after any information from the crew. Diyanet has even produced Atlantic Ocean prayer times, at Turkish Airlines' request.

Other authorities differ on sunset. Dar al-Ifta Egypt and the Saudi Standing Committee say a fasting passenger who still sees the sun should not break the fast. We keep the ground rule and show one fixed note on Maghrib:

> The sun may still be visible from the plane. Times here are for the ground below, following Diyanet. Some scholars say to wait until you no longer see it.

## The main idea: calculate along the route, not for a place

A timetable for the current position is wrong within minutes, because the plane moves. Two simulated flights:

| Flight | Timetable for the current point says | What the plane meets |
|---|---|---|
| New York → Istanbul, December, when Fajr begins | 122 min left to pray Fajr | about 60 min left |
| Istanbul → New York, February, 3 h after take-off | sunset in 62 min | sunset in 200 min |

So the engine steps along the route minute by minute, works out which prayer is in at the point below, and records each change. It never assumes a fixed order. On London → San Francisco in December, Maghrib begins, Asr comes back as the sun rises in the west, and then Maghrib begins again.

## Where the data comes from

| Need | Choice | Why |
|---|---|---|
| Prayer times | Our own calculation with Diyanet's parameters | Works offline and over any ocean. Diyanet's API looks times up by city, has small quotas and needs an approved account. |
| Flight number → airports | Virtual Radar Server route table (CC0) | Free and reusable. Some entries are out of date or have several stops, so the passenger confirms the airports. |
| Airports | OurAirports (public domain) | About 100 KB for 4,135 airports. |
| Route shape | The same flight's most recent track, from adsb.lol's daily archive (ODbL) | Free. On 53 North America flights the typical position error was 229 km, against 428 km for the shortest path, though it was worse on about a third of them. A daily job reduces the 2.3 GB archive to small files, so the site needs no server. |
| No track available | Shortest path (great circle) | Always works. Shown with a wider margin. |
| Globe images | NASA Blue Marble and Black Marble | About 220 KB at 2048 px. |

Rejected: FlightAware (public use from $100 a month), OpenSky (needs a written agreement), and live tracking in general (no use to a passenger without internet, and the free feeds have almost no ocean coverage).

### Matching Diyanet

Checked against a year of Diyanet's published tables:

- **Below 44° latitude:** within one minute at every place tested, every day of 2027. Fajr 18°, sunrise and sunset 0.833°, Asr shadow factor 1. Fixed minutes: sunrise −7, Dhuhr +5, Asr +4, Maghrib +7.
- **Isha is 17° in some countries and 16° in others** (Turkey 17°, United States 16°). We bundle a small country lookup. This rule is inferred from about 35 places.
- **Above 44° north, mainly spring to autumn:** Diyanet uses estimated Fajr and Isha and has not published the formula. The common open-source library `adhan` is more than two hours off in London in June, so we do not use it. We interpolate between 27 rows taken from Diyanet's own tables, from 45° to 70° N. On cities left out of the table (London, Edinburgh, Helsinki, Anchorage and others) the average error was at most 2 minutes and the worst day 7. Beyond 70° we reuse the last row.
- **Far north:** Diyanet keeps each half of the day between 2.5 and 9.5 hours, measured from Dhuhr. We do the same.
- **Far south:** Diyanet's tables have gaps. We use our own estimate, marked as ours.

## What the passenger sees

**Before boarding (online once)**
- Enter a flight number or two airports, the date and the planned departure.
- Confirm the leg.
- See "Ready offline" after the site has tested itself without the network.
- Save a one-page timetable image as a backup, for on-time, 30, 60 and 90 minute late departures, with the qibla for each prayer and for every hour of the flight.

**On board (no internet)**
- One question: "When did you take off?" A 45-minute error can move a prayer by hours on some routes.
- Optional correction from the seat-back map: time to destination, or latitude and longitude. Phone GPS is used if it works.
- **Now:** "Asr time has begun at the place below you. It ends in 1 h 20 min. You land in 3 h."
- **Next:** shown as a range, because the position is estimated.
- **Qibla:** a wedge on a top-down cabin drawing, such as "behind you, slightly left".
- A "prayed" tick, which stays if the same prayer time comes round again.
- Where the position came from and how old it is.

**Wording.** The site says "time has begun", not "you must pray now". It does not mention seated prayer, combining prayers or crew announcements (owner, 2026-12-26).

## Keeping data current

| What changes | How we handle it |
|---|---|
| Sun times, every day | Calculated for the exact date and minute along the route. |
| Diyanet's method or tables | A scheduled job downloads the tables again, compares them with our calculation and fails loudly if they differ by more than the stated margin. The site shows which year's tables it uses. |
| The route flown | A daily job collects the latest track. The site is published with them every Monday. |
| A flight saved days ago | Refreshed whenever the site is online. Shows its age and asks for a refresh before boarding. |
| Late departure | Everything recalculates from the actual take-off time. |
| Several positions in one flight | Earlier corrections are kept (GPS readings about ten minutes apart), and the path passes through the positions that one plane can have flown through. So the site knows which way the plane has come and counts the days along it. A mistyped position does not fit the others and is left out. The passenger can also undo the last correction, and is asked first when a position is far from the expected one. |
| Passing close to the North Pole | On which side it passes decides whether the next day comes. Where the position error leaves both open, the prayer after it counts as new: one prayed twice does less harm than one missed. A position from after the pole settles it. |
| A position from before the planned take-off | Used only if the plane can have left at most 30 minutes early. Otherwise it belongs to another flight. The take-off question stays at the top. |
| Diversion or reroute in the air | The passenger chooses the new destination. The change is kept as a moment, so a take-off time corrected later moves the turn to the right place. The position error from before the change stays until a new position is entered. |

## Qibla rules

- True bearing to Makkah, minus the plane's direction of travel. Recalculated all the time.
- The phone compass is not used. Its accuracy in a cabin is unproven.
- The wedge is about 15° either side with GPS and about 30° without. The likely position error widens it (square root of the sum of squares), also near the point opposite Makkah.
- Close to Makkah the direction swings quickly (151° at Istanbul, 112° at Jeddah). Where the wedge would be wider than 38° either side, the arrow is hidden. The site then gives the real reason: Makkah is close (within 300 km), or the position is not known well enough.
- On any flat map the qibla is drawn as a curve. A straight line would be 43° wrong at New York.

## Technology

- **Vite, Svelte 5 and TypeScript**, built with Bun. A static site that works offline once opened.
- **three.js** for the globe: about 175 KB, against about 1.1 MB for CesiumJS.
- **One engine for everything.** The text, the timeline and the globe all read from it. Prayer zones on the globe are painted from the engine's own results, so the picture cannot disagree with the text.
- All calculation in UTC. The solar day comes from longitude, never from the phone's clock zone.
- The prayer card works fully without the globe, for weak phones or low battery.
- Must work both in a browser tab and installed on the home screen. Some iPhone users report location being blocked in installed apps, and the two do not share saved data.

```
src/engine/   sun position, Diyanet rules, prayer at a point, timeline along a route, qibla
src/flight/   airports, route lookup, position estimate, corrections
src/ui/       flight setup, prayer card, timeline, cabin qibla
src/globe/    three.js scene
scripts/      daily track job, airport and route table builders
tests/        flights that break simple approaches, Diyanet comparison
```

## Build order

1. **Phone test page.** A bare page that saves itself offline and shows GPS readings. The owner tries it in airplane mode. This is the biggest unknown: no phone has been tested.
2. **Engine and tests.** Done when it matches Diyanet within the margins above and passes the test flights below.
3. **Prayer card, offline.** Airports, take-off time, timeline, cabin qibla, "Ready offline". Useful on a real flight from this point.
4. **3D globe.** Day and night, plane, route, line to Makkah, then prayer zones.
5. **Real routes.** Flight number lookup and the daily track job.
6. **Review and launch.** The owner approves every sentence, then one real flight. adsb.lol needs a paid sponsorship if the site ever becomes commercial.

Ramadan begins on 8 February 2027 in Diyanet's calendar. People will use Maghrib as iftar whether or not we advertise it, so the Maghrib note must be right before then.

### Flights the tests must cover

- New York → Istanbul, December: Fajr is half as long as a fixed timetable says.
- Istanbul → New York, February and December: Maghrib retreats ahead of the plane. Also run 45 minutes late.
- London → San Francisco, December: Maghrib, Asr, Maghrib again.
- Istanbul → Los Angeles and Dubai → San Francisco: near-polar, prayers out of order or missing.
- Tokyo → Los Angeles: date line, with the phone set to three time zones.
- Johannesburg → Sydney, December: far south, no true Fajr sign.
- Istanbul → Jeddah: qibla close to Makkah.
- London in June: estimated Fajr and Isha.

## Defaults unless the owner says otherwise

- Turkish and English.
- Diyanet's method only, so no choice of Asr school in the first version.
- If a prayer time returns after it was prayed, keep the tick and note that scholars differ.
- The daily list of routes starts with Turkish Airlines.

## Needs the owner

1. **Diyanet application (optional, improves accuracy).** The [form](https://awqatsalah.diyanet.gov.tr/files/b8ed95e5-95fc-4635-9c40-406caeeddc1d.pdf) needs a signature, ID number, phone and email, and goes to dinisleriyk@diyanet.gov.tr. Ask for permission to store and republish the 45–55° N times, and for the exact rule above 45°. The times are public to read, but we found no reuse terms on Diyanet's prayer times page, its API page or its home page. Our own calculation copies nothing. Permission only matters for putting Diyanet's tables into the site.
2. **Wording review**, including the hard cases: the Maghrib note, a prayer time that returns, and estimated times in the far north.
3. **A phone and a flight** for testing.

## Known limits

- The track comparison rests on two winter days and mostly on Turkish and Gulf airlines. Re-check it over several weeks.
- Even with a recent track, position can be hundreds of kilometres off, which is why times are ranges.
- Diyanet's booklet handles unknown times by counting hours on the departure clock. Estimating the position and using the times there is our extension of its rule.
- Shia timings were not researched.

## Sources

- Diyanet, *Seyahatte İbadet*: https://dijital.diyanet.gov.tr/File/Download?path=398_1.pdf&id=398
- Diyanet, iftar on a plane: https://kurul.diyanet.gov.tr/tr/fetva/ucakla-seyahat-eden-oruclu-kisi-iftarini-nereye-gore-yapar/0193c42d-7312-7180-1d53-c20ce22230e7
- Diyanet, prayer in vehicles: https://kurul.diyanet.gov.tr/tr/fetva/ulasim-araclarinda-farz-veya-nafile-namazlar-kilinabilir-mi/0193c42d-5ca4-708a-8709-922af9415b85
- Diyanet, Atlantic Ocean times for Turkish Airlines: https://kurul.diyanet.gov.tr/tr/faaliyetler/2020-2025/ibadet-vakitleri-dini-gun-ve-gecelerin-tespiti/namaz-vakitleri-takvim-calismalari
- Diyanet API and application form: https://awqatsalah.diyanet.gov.tr/
- 2021 prayer times congress declaration: https://kurul.diyanet.gov.tr/tr/duyuru/final-declaration-of-the-international-congress-for-prayer/0193c03a-b64f-7d90-fa67-7ea9abc7410d
- Dar al-Ifta Egypt, iftar on a plane: https://www.dar-alifta.org/ar/fatwa/details/12668
- Saudi Standing Committee, quoted by IslamQA: https://islamqa.info/ar/answers/37670
- Route table: https://github.com/vradarserver/standing-data
- Airports: https://ourairports.com/data/
- adsb.lol API and licence: https://www.adsb.lol/docs/open-data/api/
- adsb.lol daily archive: https://github.com/adsblol/globe_history_2026
