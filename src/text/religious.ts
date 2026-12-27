/**
 * Every sentence on the site that says something about religious practice.
 * The owner reviews this file. Nothing of this kind should be written anywhere else.
 */
export const religious = {
  en: {
    begun: 'Its time has begun at the place below you.',
    begunBoth: 'Their time has begun at the place below you.',
    mayHaveBegun: (two: boolean, latest: string) =>
      `${two ? 'Their' : 'Its'} time has probably begun at the place below you${latest ? `. It may begin as late as ${latest}.` : ', but this is not certain.'}`,
    none: 'No prayer time is in at the place below you.',
    sunHasSet: 'The sun has set at the place below you.',
    noSunToday: 'The sun does not rise today at the place below you.',
    sunMayBeUp: 'Diyanet sets Maghrib here by estimate, because the day is so long. The sun may still be up.',
    maghribSoon: 'Maghrib begins shortly.',
    maghribNotYet: 'Maghrib has not begun.',
    asrEnded: 'Asr has ended.',
    asrMayHaveEnded: (latest: string) => `Asr has probably ended. It may last until ${latest}.`,
    fajrMayHaveEnded: (latest: string) => `Fajr has probably ended. It may last until ${latest}.`,
    maghribNote:
      'You may still see the sun from the plane. Times here are for the ground below you, following Diyanet. Some scholars say a fasting passenger should not break the fast until they no longer see it.',
    returned: 'This is the same prayer as before. Its time has come round again because of your route. If you have already prayed it, scholars differ on whether to repeat it.',
    estimated: 'Estimated: the usual sign does not occur here today, or Diyanet sets this time by estimate.',
    endEstimated: (name: string) => `The end of ${name} is estimated.`,
    whyEstimated: 'Near the poles the sun may not rise, or may not set, for days or even months. At the poles themselves, night and day last about 6 months each. In places like London, too, the sky does not get fully dark on some summer nights.',
    ownEstimate: 'In the far south, the Fajr and Isha estimate is ours and not Diyanet’s.',
    ownAsr: 'So is the Asr estimate near the North Pole in summer.',
    disclaimer: 'This is information, not a fatwa.',
  },
  tr: {
    begun: 'İz düşümü konumda vakti girdi.',
    begunBoth: 'İz düşümü konumda vakitleri girdi.',
    mayHaveBegun: (two: boolean, latest: string) =>
      `İz düşümü konumda ${two ? 'vakitleri' : 'vakti'} büyük ihtimalle girdi${latest ? `. Vaktin girişi ${latest} saatine kadar gecikebilir.` : ', ama bu kesin değil.'}`,
    none: 'İz düşümü konumda şu an bir namaz vakti yok.',
    sunHasSet: 'İz düşümü konumda güneş battı.',
    noSunToday: 'İz düşümü konumda bugün güneş doğmuyor.',
    sunMayBeUp: 'Gündüz çok uzun olduğu için Diyanet burada akşam vaktini takdir ederek belirliyor. Güneş hâlâ batmamış olabilir.',
    maghribSoon: 'Akşam vakti birazdan giriyor.',
    maghribNotYet: 'Akşam vakti henüz girmedi.',
    asrEnded: 'İkindi vakti çıktı.',
    asrMayHaveEnded: (latest: string) => `İkindi vakti büyük ihtimalle çıktı. ${latest} saatine kadar sürebilir.`,
    fajrMayHaveEnded: (latest: string) => `Sabah vakti büyük ihtimalle çıktı. ${latest} saatine kadar sürebilir.`,
    maghribNote:
      'Uçaktan güneşi hâlâ görebilirsiniz. Buradaki vakitler, Diyanet’e uygun olarak iz düşümü konum içindir. Bazı âlimler, oruçlu yolcunun güneşi gördüğü sürece iftar etmemesi gerektiğini söyler.',
    returned: 'Bu, daha önceki namazın aynısı. Rotanız nedeniyle vakti yeniden girdi. Bu namazı kıldıysanız, tekrar kılınıp kılınmayacağı konusunda âlimler farklı görüştedir.',
    estimated: 'Takdirî: Bu vaktin alameti bugün burada oluşmuyor ya da Diyanet bu vakti takdir ederek, yani hesapla belirliyor.',
    endEstimated: (name: string) => `${name} vaktinin çıkışı takdirîdir, yani hesapla belirlenir.`,
    whyEstimated: 'Kutuplara yakın yerlerde güneş günlerce, hatta aylarca doğmayabilir ya da batmayabilir. Kutup noktalarında yaklaşık 6 ay gece, 6 ay gündüz olur. Londra gibi yerlerde de yazın bazı geceler gökyüzü tam kararmaz.',
    ownEstimate: 'Çok güneydeki yerlerde imsak ve yatsı takdiri Diyanet’e değil bize aittir.',
    ownAsr: 'Yazın Kuzey Kutbu yakınındaki ikindi takdiri de bize aittir.',
    disclaimer: 'Bu bir bilgilendirmedir, fetva değildir.',
  },
}

export const sources = [
  { en: 'Diyanet: prayer times on a flight (booklet, p. 25)', tr: 'Diyanet: Seyahatte İbadet, s. 25', url: 'https://dijital.diyanet.gov.tr/File/Download?path=398_1.pdf&id=398' },
  { en: 'Diyanet: iftar on a plane', tr: 'Diyanet: Uçakta iftar', url: 'https://kurul.diyanet.gov.tr/tr/fetva/ucakla-seyahat-eden-oruclu-kisi-iftarini-nereye-gore-yapar/0193c42d-7312-7180-1d53-c20ce22230e7' },
  { en: 'Dar al-Ifta Egypt: iftar on a plane, waiting until the sun is out of sight (Arabic)', tr: 'Mısır Dârü’l-İftâ: Uçakta iftar, güneş gözden kaybolana kadar beklemek (Arapça)', url: 'https://www.dar-alifta.org/ar/fatwa/details/12668' },
  { en: 'IslamQA: a prayer already performed is not repeated when its time returns (Arabic)', tr: 'IslamQA: Kılınmış namaz, vakti yeniden girince tekrarlanmaz (Arapça)', url: 'https://islamqa.info/ar/answers/338860' },
]
