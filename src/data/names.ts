export interface Person {
  id: string;
  name: string;
}

/**
 * Normalizes extra spaces/tabs/linebreaks inside a name while preserving
 * original capitalization, initials, dots, and meaningful formatting.
 */
export function normalizeWhitespace(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

/**
 * Deduplicates a combined list of raw names using case-insensitive matching
 * after whitespace normalization, preserving first-seen original spelling.
 */
export function deduplicatePeople(rawNames: readonly string[]): Person[] {
  const seen = new Set<string>();
  const unique: Person[] = [];

  for (const raw of rawNames) {
    const cleaned = normalizeWhitespace(raw);
    if (!cleaned) continue;

    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;

    seen.add(key);
    const num = String(unique.length + 1).padStart(3, '0');
    unique.push({
      id: `person-${num}`,
      name: cleaned,
    });
  }

  return unique;
}

/**
 * Deterministic PRNG (Mulberry32) so particle distribution is balanced
 * and reproducible across sessions.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically assigns people to particle slots:
 * - Every unique person is guaranteed at least one slot.
 * - Additional slots cycle evenly through a deterministically shuffled copy
 *   of the full list so no subset of names dominates the shape.
 */
export function buildParticleNamePool(
  peopleList: readonly Person[],
  requestedSlots: number,
  seed = 20260419,
): Person[] {
  if (peopleList.length === 0) return [];

  const totalSlots = Math.max(requestedSlots, peopleList.length);
  const rng = createSeededRng(seed);

  const shuffledCopy = [...peopleList];
  for (let i = shuffledCopy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffledCopy[i], shuffledCopy[j]] = [shuffledCopy[j], shuffledCopy[i]];
  }

  const pool: Person[] = [...shuffledCopy];

  let cycleIndex = 0;
  while (pool.length < totalSlots) {
    if (cycleIndex % shuffledCopy.length === 0 && cycleIndex > 0) {
      for (let i = shuffledCopy.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [shuffledCopy[i], shuffledCopy[j]] = [shuffledCopy[j], shuffledCopy[i]];
      }
    }
    pool.push(shuffledCopy[cycleIndex % shuffledCopy.length]);
    cycleIndex++;
  }

  return pool;
}

/**
 * Centralized combined list of all B.Tech friends and SRKR Coding Club
 * representatives. Add or remove names here; deduplication and ID assignment
 * happen automatically below.
 */
export const RAW_COMBINED_NAMES: readonly string[] = [
  // B.Tech Friends & Coding Club Family
  'KONDETI NITHISHA',
  'KOPPARTHI ASHOK REDDY',
  'KOPPULA PAVANA VENKATA SURYA MANIKANTA',
  'KORADA.LIKHITHA',
  'KORASIKA JAYAPRASANTHI',
  'KOSIREDDI VEERA GANGA SAI VIVEK',
  'KOTA KISHORE BABU',
  'KOTHAPALLI SAI SRAVANI',
  'KOWURU SANTOSH KUMAR',
  'KUNCHE SUMANJALI',
  'KUPPULA DAIVA KRUPA',
  'LOKESH CHITTURI',
  'MADAPATI KESAVARAO',
  'MADINENI SUNITHA',
  'MADU BHAVAN SAI',
  'MAKIREDDY MADHU SRI',
  'MALLULA RAJESH',
  'MANDAPATI AVINASH',
  'MANDAPATI CHATHURYA',
  'MANDAPATI LOKESWAR',
  'MANDAPATI TANUSRI',
  'MANDE SAMYUKTHA BENARJI',
  'MATHA SAMUEL MANIDEV',
  'MATTA MOHIT KUMAR SWAMY',
  'MEDAKAYALA MURALI KRISHNA',
  'MEDIDI SAILU',
  'MEESALA SAI SANJANA',
  'MIDASALA VINAY KUMAR',
  'MINDHI MADHAVI NAGA MALLESWARI',
  'MOHAMMED SADIYA AMREEN',
  'MOYILA MOHAN KRISHNA',
  'MUDDANA SRI SAI SATYA SAMEER',
  'MUDDE MADHU SRI',
  'MUDDE NAGA BABU',
  'MUDUNURI KEERTHI',
  'MUGGULLA VENKATA KRISHNA CHAITANYA',
  'MURAKONDA PRUDHVI CHARAN',
  'NAMBURI PANDU',
  'NELLI SHARONU',
  'NEMALIDINNE MANOJ KUMAR REDDY',
  'NIMMANA SESHA SAI SRAVANTH',
  'NUNNA YOSHITHA',
  'PASAGADA JASMITHA',
  'PASUMARTHI RUPA THARUN',
  'PASUPULETI DEVI PRASANNA',
  'PASUPULETI SWATHI DATTHA LAKSHMI',
  'PEDAMURTHI BAABI',
  'PENJARLA NAGA ADITHYA SOMADHA SRESTY',
  'PENMETSA HARSHITHA',
  'PENMETSA MUKESH VARMA',
  'PENMETSA SOWMYA',
  'PENMETSA SREEHITHA',
  'PERURI ADITYA VARDHAN',
  'PINIPE BLESSY ROSE',
  'POLUKONDA SIDDHARDHA',
  'POTHALA NARAYANARAO',
  'PRAGADA DEVI',
  'RAMIVALASA SREE RAM',
  'RAVADA AVINASH',
  'RAVURI RAVI SAI SHIVA SEKHAR MAHESH',
  'REDDY DHANUSH',
  'REDDY SIRI SAI',
  'SABBISETTI ESWARA SAI LAKSHMANA SWAMY',
  'SAGARI MEENAKSHI',
  'SHAIK MEERA JASMINE',
  'SHAIK MOHAMMAD HARSHID',
  'SHAIK SUNDARAGIRI JANI BABA',
  'SUSANTH BHATTA',
  'SYED AZEEM',
  'TEEDA PUJITH BABU',
  'TIPPANI MANI KARTHIKEYA',
  'VEMULAMADA VENKATA SIDDHARDHA',
  'VISHWANADULA RENU VIJAY VARA PRASAD',
  'VOLETI NIKHIL SIVA',
  'AMBATI NAGA VAMSI',
  'BODDU MADHU VEERA SATYA VARUN',
  'BOLLIPO SATYAJYOTHI',
  'CHAPALA NOBLE PRUDHVI RAJ',
  'CHITIKALA VINAY KUMAR',
  'DOULURI LOWELL SUSEEL PRAKASH',
  'DWARAMPUDI SYAM SANDEEP REDDY',
  'GOLI SURYA MANIKANTA REDDY',
  'GUDDATI TARUN SAI SATISH',
  'IRMA SAI KIRAN GEDA',
  'KARATAM SATYA SAI NAGA V D L SUJITHA',
  'KARELLA SONALI PHANI SAI',
  'KARIMERAKA ROHITHA',
  'KARRI RAMU',
  'KARUMURI SRI RAMA CHARAN',
  'KASA CHANDRIKA SAI',
  'KATTA BHAGYA LAKSHMI PRASANNA',
  'KAVURI SURYA TEJA',
  'KAYITHA DURGA SRI CHARAN',
  'KOLLI VARA NAGA DURGA SIVA PARVATHI',
  'KOLLURI TEJASWINI',
  'ANDHE LALITH VIGNESH',
  'CH SAKETH',
  'CHIGURUPATI VANYA KISHORE',
  'HARI PURNA PILLADA',
  'MADINENI HANUMANTHA RAO',
  'PEELA YESASWI SUSHMA',
  'REDDI HIMATEJA',
  'POTUPIREDDY ROHITH KUMAR',
  'ABDUL MOHEETH',
  'ADDEPALLI RAJITHA',
  'ALAVALAPATI BHARATH',
  'AREPALLI ASHA',
  'ARUMILLI VIJAY BABU',
  'CHITTURI BALAJI',
  'DURGA SATYA SAATWIK',
  'GOLAKOTI RASYA SRI GANGA',
  'GONTHINA THARUNEE',
  'GRANDHI DIVYA NAGA HARSHITH RAJU',
  'GUBBALA YASWANTH SETTY',
  'KAKUMANU NEERAJ',
  'KOLLI ROHIT KUMAR',
  'LUKALAPU TEJKUMAR',
  'MANEPALLI JAYA DURGA CHAITANYA',
  'MODALAVALASA LOKESH GANDHI',
  'MOGALAPALLI BHARGAV KOUSHIK',
  'PALETI ANITHA',
  'PALLA SIVA GANESH',
  'PENTA VENKATA SUBHASH PRABHU NANDAN',
  'RAJULAPATI MOKSHAGNA',
  'JAKKA VISHNU PRIYA',
  'SRIRAMULA BHUVANESWAR VINAY',

  // Additional Coding Club Representatives (unified into the same family)
  'Vigna Ramtej Telagarapu',
  'Bangaru Sri Lakshmi Sowmya',
  'Challa Likitha Bhavani',
  'Nehasri Geddada',
  'Ankith Pissay',
  'P.Yogendra Shanmukha Sai',
  'V. Prathap Nayak',
  'Sreenija Gulipalli',
  'Sarath Chandra Malisetti',
  'CHEEMAKURTHY K S N S M S PRAVEEN',
  'Majji Udhaya Kumar',
  'Moulya',
  'Pulavarthi Naga Narasimha Krishna Sanjay',
  'RAMISETTI VENKATA SAI CHAKRARAO',
  'RELANGI VEERA SIVA RAMARAJU',
  'Saripalli Harshavardhan',
  'P. Naga Divya',
  'Peddakotla William Keri',
  'SAI GANESH AMBATI',
  'Musuku Keerthana',
  'N. Vaishnavi',
  'Nittala Bhashitha',
  'THOTA BHASHITHA HEMA JYOTHI SRIJA',
  'Beduthuri Tejeswar Reddy',
  'CH RAJESH',
  'Likhitha Naga Sai Deepthi Somisetti',
  'AMBATI SATISH',
  'Bongu Ashok',
  'Hepsiba Devireddy',
  'MERUVA NARENDRA REDDY',
  'NATHA YEMIMA',
  'PULAPARTHI SAI SREEDEVI',
  'Sirigineedi Aarrnave',
  'J.L.V.Pavan Kumar',
  'Lakkireddy Lakshmi',
  'PALAKOLANU SRILAKSHMI PRASANNA',
  'CHINNI NOVAHU',
  'K Bhavana Chowdary',
  'Majji Prathyusha',
  'Nikshitha Naradasu',
  'SONTI BHANU SAI VEERA ASHOK BABU',
  'KOPPADI PURNASAI',
  'MANCHEM LOKESHRAM',
  'Marisetti Manikanta Sai',
  'KONTIPUDI VINOLIYA',
  'MALLA DHILLESWARA RAO',
  'Maruboyina Bala yuva Raj',
  'Malli Kharjuna reddy',
  'Talathoti Keerthi sree',
  'Lal Satya Sai Thota',
  'BORUSU DEVI UMA NAGA PRIYA',
  'BOTTA YAGNA MANI KUMARI',
  'GAJJA DURGA   SHANMUKHA SURAZ',
  'TAMMU RAMA SAI',
  'BALEM SURENDRA',
  'YELURI NIHARIKA',
];

export const people: Person[] = deduplicatePeople(RAW_COMBINED_NAMES);
