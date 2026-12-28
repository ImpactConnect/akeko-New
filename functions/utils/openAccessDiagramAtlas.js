/**
 * Akeko+ Verified Open-Access Biology & Human Anatomy Textbook Atlas
 *
 * Used strictly as a peer-reviewed educational fallback when commercial raster
 * image APIs (e.g., OpenAI Images) reject legitimate WAEC/JAMB/University
 * Human Biology & Anatomy diagram prompts with false-positive safety blocks
 * (such as `safety_violations=[sexual]` on reproductive biology topics).
 *
 * Every asset below is verified CC-BY / CC0 / Public Domain from OpenStax
 * Anatomy & Physiology, Blausen Medical Gallery, or Wikimedia Commons.
 * Downloaded bytes are cached into Akeko+'s own Firebase Storage `visual_library`.
 */

const USER_AGENT =
  'AkekoEduPlatform/1.0 (https://akekoapp.web.app; Educational Textbook Diagram Cache)';

const OPEN_ACCESS_ATLAS = [
  {
    id: 'spermatozoon_structure',
    title: 'Structure of a Human Spermatozoon (Sperm Cell)',
    attribution: 'Wikimedia Commons (Public Domain)',
    include: /\b(spermatozoon|sperm\s+cell\s+(diagram|structure|anatomy)|structure\s+of\s+(a\s+)?sperm|parts\s+of\s+(a\s+)?sperm)\b/i,
    exclude: /\b(plant|flower|moss|fern|oogenesis|female|ovum\s+only)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/13/Simplified_spermatozoon_diagram.svg/1280px-Simplified_spermatozoon_diagram.svg.png',
    ],
  },
  {
    id: 'spermatogenesis',
    title: 'Spermatogenesis (Male Gamete Formation)',
    attribution: 'OpenStax Anatomy & Physiology (CC BY 3.0)',
    include: /\b(spermatogenesis|seminiferous\s+tubule|formation\s+of\s+sperm)\b/i,
    exclude: /\b(oogenesis|plant|flower)\b/i,
    urls: [
      'https://upload.wikimedia.org/wikipedia/commons/b/b1/Figure_28_01_04.jpg',
    ],
  },
  {
    id: 'oogenesis',
    title: 'Oogenesis (Female Gamete / Ovum Formation)',
    attribution: 'Wikimedia Commons (CC0 Public Domain)',
    include: /\b(oogenesis|formation\s+of\s+(the\s+)?(ovum|egg\s+cell))\b/i,
    exclude: /\b(spermatogenesis|plant|flower)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/31/Oogenesis_-_Meiosis.png/1280px-Oogenesis_-_Meiosis.png',
    ],
  },
  {
    id: 'menstrual_cycle',
    title: 'Human Menstrual & Ovarian Cycle',
    attribution: 'Wikimedia Commons (CC BY-SA 3.0)',
    include: /\b(menstrual\s+cycle|ovarian\s+cycle|luteal\s+phase|follicular\s+phase|ovulation\s+cycle)\b/i,
    exclude: /\b(plant|flower)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/MenstrualCycle2_en.svg/1280px-MenstrualCycle2_en.svg.png',
    ],
  },
  {
    id: 'embryonic_development',
    title: 'Human Pre-Embryonic Development & Implantation',
    attribution: 'OpenStax Anatomy & Physiology (CC BY 3.0)',
    include: /\b(embryonic\s+development|pre[-\s]?embryonic|blastocyst|implantation|cleavage\s+and\s+morula|fetal\s+development)\b/i,
    exclude: /\b(plant|seed|germination|flower)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/2904_Preembryonic_Development-02.jpg/1280px-2904_Preembryonic_Development-02.jpg',
    ],
  },
  {
    id: 'human_fertilization',
    title: 'Human Fertilization & Zygote Formation',
    attribution: 'Blausen Medical Gallery (CC BY 3.0)',
    include: /\b(fertiliz|fertilis|zygote\s+formation|sperm[\s\w]{0,20}(ovum|egg))\b/i,
    exclude: /\b(plant|flower|pollen|angiosperm|double\s+fertiliz|double\s+fertilis)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/79/Blausen_0404_Fertilization.png/1280px-Blausen_0404_Fertilization.png',
    ],
  },
  {
    id: 'female_reproductive_system',
    title: 'Human Female Reproductive System',
    attribution: 'Blausen Medical Gallery (CC BY 3.0)',
    include: /\b(female\s+reproductive|reproductive\s+(system|organ|organs)\s+(of\s+)?(a\s+)?(human\s+)?female|fallopian\s+tube|uterus[\s\w,]{0,30}ovar|oviduct[\s\w,]{0,30}uterus|cervix[\s\w,]{0,30}uterus)\b/i,
    exclude: /\b(male|testes|testis|prostate|epididymis|plant|flower|pistil|carpel|stamen)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8e/Blausen_0400_FemaleReproSystem_02.png/1280px-Blausen_0400_FemaleReproSystem_02.png',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/68/Scheme_female_reproductive_system-en.svg/1280px-Scheme_female_reproductive_system-en.svg.png',
    ],
  },
  {
    id: 'male_reproductive_system',
    title: 'Human Male Reproductive System (Sagittal Cross-Section)',
    attribution: 'Wikimedia Commons Medical Illustration (CC BY-SA 4.0)',
    include: /\b(male\s+reproductive|reproductive\s+(system|organ|organs)\s+(of\s+)?(a\s+)?(human\s+)?male|vas\s+deferens|epididymis|prostate\s+gland|seminal\s+vesicle|testes[\s\w,]{0,30}(scrotum|urethra|penis))\b/i,
    exclude: /\b(female|ovary|ovaries|uterus|fallopian|menstrual|plant|flower|stamen|anther|pollen)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/14/Male_anatomy_1.png/1280px-Male_anatomy_1.png',
      'https://upload.wikimedia.org/wikipedia/commons/4/46/Figure_28_01_01.jpg',
    ],
  },
  {
    id: 'human_heart',
    title: 'Sectional Anatomy of the Human Heart',
    attribution: 'Blausen Medical Gallery (CC BY 3.0)',
    include: /\b((human|mammalian)\s+heart|heart\s+(chambers|valves|sectional|anatomy|blood\s+flow)|aorta[\s\w,]{0,30}ventricle)\b/i,
    exclude: /\b(plant|flower)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/12/Blausen_0457_Heart_SectionalAnatomy.png/1280px-Blausen_0457_Heart_SectionalAnatomy.png',
    ],
  },
  {
    id: 'human_kidney',
    title: 'Internal Structure of the Human Kidney',
    attribution: 'OpenStax Anatomy & Physiology (CC BY 3.0)',
    include: /\b((human|mammalian)\s+kidney|longitudinal\s+section\s+of\s+(the\s+)?kidney|renal\s+cortex[\s\w,]{0,30}medulla)\b/i,
    exclude: /\b(plant|bean)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/87/2610_The_Kidney.jpg/1280px-2610_The_Kidney.jpg',
    ],
  },
  {
    id: 'human_digestive_system',
    title: 'Human Digestive System',
    attribution: 'Blausen Medical Gallery (CC BY 3.0)',
    include: /\b((human|mammalian)\s+digestive\s+system|alimentary\s+canal)\b/i,
    exclude: /\b(ruminant|bird|insect|plant)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/14/Blausen_0316_DigestiveSystem.png/1280px-Blausen_0316_DigestiveSystem.png',
    ],
  },
  {
    id: 'human_eye',
    title: 'Anatomy of the Human Eye',
    attribution: 'Blausen Medical Gallery (CC BY 3.0)',
    include: /\b((human|mammalian)\s+eye|anatomy\s+of\s+(the\s+)?eye|retina[\s\w,]{0,30}cornea)\b/i,
    exclude: /\b(compound\s+eye|insect|hurricane|storm)\b/i,
    urls: [
      'https://upload.wikimedia.org/wikipedia/commons/0/03/Blausen_0388_EyeAnatomy_01.png',
    ],
  },
  {
    id: 'human_ear',
    title: 'Anatomy of the Human Ear',
    attribution: 'Blausen Medical Gallery (CC BY 3.0)',
    include: /\b((human|mammalian)\s+ear|anatomy\s+of\s+(the\s+)?ear|cochlea[\s\w,]{0,30}eardrum|tympanic\s+membrane)\b/i,
    exclude: /\b(corn|wheat|maize)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0d/Blausen_0328_EarAnatomy.png/1280px-Blausen_0328_EarAnatomy.png',
    ],
  },
  {
    id: 'multipolar_neuron',
    title: 'Structure of a Multipolar Neuron (Nerve Cell)',
    attribution: 'Blausen Medical Gallery (CC BY 3.0)',
    include: /\b(multipolar\s+neuron|motor\s+neuron|structure\s+of\s+(a\s+)?(neuron|nerve\s+cell)|axon[\s\w,]{0,30}dendrite)\b/i,
    exclude: /\b(neural\s+network|perceptron|deep\s+learning)\b/i,
    urls: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/Blausen_0657_MultipolarNeuron.png/1280px-Blausen_0657_MultipolarNeuron.png',
    ],
  },
];

function matchOpenAccessAtlasEntry(promptText) {
  const clean = String(promptText || '').trim();
  if (!clean) return null;
  for (const entry of OPEN_ACCESS_ATLAS) {
    if (entry.include.test(clean) && !(entry.exclude && entry.exclude.test(clean))) {
      return entry;
    }
  }
  return null;
}

async function fetchOpenAccessAtlasImage(promptText, fetchFn) {
  const entry = matchOpenAccessAtlasEntry(promptText);
  if (!entry) return null;

  const fetch = fetchFn || require('node-fetch');
  for (const url of entry.urls) {
    try {
      const resp = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
      });
      if (!resp.ok) continue;
      const contentType = String(
        (resp.headers && typeof resp.headers.get === 'function'
          ? resp.headers.get('content-type')
          : '') || ''
      ).toLowerCase();
      const buffer =
        typeof resp.buffer === 'function'
          ? await resp.buffer()
          : Buffer.from(await resp.arrayBuffer());
      if (!buffer || buffer.length < 4096) continue;
      const mimeType = contentType.includes('jpeg') || url.endsWith('.jpg')
        ? 'image/jpeg'
        : 'image/png';
      return {
        buffer,
        mimeType,
        providerUsed: `open_access_atlas:${entry.id}`,
        attribution: entry.attribution,
        atlasTitle: entry.title,
      };
    } catch (err) {
      console.warn(`[OpenAccessAtlas] Failed to fetch ${url}:`, err.message);
    }
  }
  return null;
}

module.exports = {
  OPEN_ACCESS_ATLAS,
  matchOpenAccessAtlasEntry,
  fetchOpenAccessAtlasImage,
};
