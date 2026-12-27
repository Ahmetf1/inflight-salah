/**
 * Every sentence on the site that says something about religious practice.
 * The owner reviews this file. Nothing of this kind should be written anywhere else.
 */
export const religious = {
  en: {
    begun: 'Its time has begun at the place below you.',
    none: 'No prayer time is in at the place below you.',
    sunHasSet: 'The sun has set at the place below you. Maghrib begins shortly.',
    asrEnded: 'Asr has ended.',
    maghribNote:
      'You may still see the sun from the plane. Times here are for the ground below you, following Diyanet. Some scholars say to wait until you no longer see it.',
    returned: 'This prayer time has come round again because you are flying with the sun. If you have already prayed it, most scholars we found say not to repeat it. Some say to repeat it.',
    estimated: 'Estimated: the usual sign does not occur here today, or Diyanet sets this time by estimate.',
    ownEstimate: 'South of the equator, where twilight does not end, the Fajr and Isha estimate is ours and not Diyanet’s.',
    disclaimer: 'This is information, not a fatwa.',
  },
  tr: {
    begun: 'Altınızdaki yerde vakti girdi.',
    none: 'Altınızdaki yerde şu an bir namaz vakti yok.',
    sunHasSet: 'Altınızdaki yerde güneş battı. Akşam vakti birazdan giriyor.',
    asrEnded: 'İkindi vakti çıktı.',
    maghribNote:
      'Uçaktan güneşi hâlâ görebilirsiniz. Buradaki vakitler, Diyanet’e uygun olarak altınızdaki yer içindir. Bazı âlimler, güneş görünmez olana kadar beklemek gerektiğini söyler.',
    returned: 'Güneşle aynı yönde uçtuğunuz için bu vakit yeniden girdi. Bu namazı kıldıysanız, ulaştığımız görüşlerin çoğu tekrar kılınmayacağını söyler. Tekrar kılınacağını söyleyenler de vardır.',
    estimated: 'Takdirî: Bu vaktin alameti bugün burada oluşmuyor ya da Diyanet bu vakti takdir ederek belirliyor.',
    ownEstimate: 'Ekvatorun güneyinde, alacakaranlığın bitmediği yerlerdeki imsak ve yatsı takdiri Diyanet’e değil bize aittir.',
    disclaimer: 'Bu bir bilgilendirmedir, fetva değildir.',
  },
}

export const sources = [
  { en: 'Diyanet: prayer times on a flight (booklet, p. 25)', tr: 'Diyanet: Seyahatte İbadet, s. 25', url: 'https://dijital.diyanet.gov.tr/File/Download?path=398_1.pdf&id=398' },
  { en: 'Diyanet: iftar on a plane', tr: 'Diyanet: Uçakta iftar', url: 'https://kurul.diyanet.gov.tr/tr/fetva/ucakla-seyahat-eden-oruclu-kisi-iftarini-nereye-gore-yapar/0193c42d-7312-7180-1d53-c20ce22230e7' },
  { en: 'Dar al-Ifta Egypt: waiting until the sun is out of sight', tr: 'Mısır Dârü’l-İftâ: Güneş gözden kaybolana kadar beklemek', url: 'https://www.dar-alifta.org/ar/fatwa/details/12668' },
]
