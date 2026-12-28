import type { NativeLanguageInfo } from "./schemas.js";

interface LanguageEntry {
  code: string;
  name: string;
}

const REGION_LANGUAGE_MAP: Record<string, Record<string, LanguageEntry>> = {
  IN: {
    "tamil nadu": { code: "ta", name: "Tamil" },
    puducherry: { code: "ta", name: "Tamil" },
    kerala: { code: "ml", name: "Malayalam" },
    karnataka: { code: "kn", name: "Kannada" },
    telangana: { code: "te", name: "Telugu" },
    "andhra pradesh": { code: "te", name: "Telugu" },
    maharashtra: { code: "mr", name: "Marathi" },
    "west bengal": { code: "bn", name: "Bengali" },
    punjab: { code: "pa", name: "Punjabi" },
    gujarat: { code: "gu", name: "Gujarati" },
    assam: { code: "as", name: "Assamese" },
    odisha: { code: "or", name: "Odia" },
    delhi: { code: "hi", name: "Hindi" },
    "national capital territory of delhi": { code: "hi", name: "Hindi" },
    "uttar pradesh": { code: "hi", name: "Hindi" },
    "madhya pradesh": { code: "hi", name: "Hindi" },
    rajasthan: { code: "hi", name: "Hindi" },
    bihar: { code: "hi", name: "Hindi" },
    haryana: { code: "hi", name: "Hindi" },
    uttarakhand: { code: "hi", name: "Hindi" },
    "himachal pradesh": { code: "hi", name: "Hindi" },
    jharkhand: { code: "hi", name: "Hindi" },
    chhattisgarh: { code: "hi", name: "Hindi" },
    goa: { code: "hi", name: "Hindi" },
  },
  CA: {
    quebec: { code: "fr", name: "French" },
    "québec": { code: "fr", name: "French" },
  },
  ES: {
    catalonia: { code: "ca", name: "Catalan" },
    catalunya: { code: "ca", name: "Catalan" },
    "basque country": { code: "eu", name: "Basque" },
    galicia: { code: "gl", name: "Galician" },
  },
  CH: {
    geneva: { code: "fr", name: "French" },
    vaud: { code: "fr", name: "French" },
    ticino: { code: "it", name: "Italian" },
    zurich: { code: "de", name: "German" },
    "zürich": { code: "de", name: "German" },
  },
  BE: {
    flanders: { code: "nl", name: "Dutch" },
    wallonia: { code: "fr", name: "French" },
  },
};

const COUNTRY_LANGUAGE_MAP: Record<string, LanguageEntry> = {
  // English-speaking countries
  US: { code: "en", name: "English" },
  GB: { code: "en", name: "English" },
  AU: { code: "en", name: "English" },
  NZ: { code: "en", name: "English" },
  IE: { code: "en", name: "English" },
  CA: { code: "en", name: "English" },
  SG: { code: "en", name: "English" },
  ZA: { code: "en", name: "English" },
  NG: { code: "en", name: "English" },
  JM: { code: "en", name: "English" },

  // Asia
  IN: { code: "hi", name: "Hindi" },
  JP: { code: "ja", name: "Japanese" },
  KR: { code: "ko", name: "Korean" },
  CN: { code: "zh", name: "Mandarin Chinese" },
  TW: { code: "zh", name: "Mandarin Chinese" },
  HK: { code: "zh", name: "Cantonese" },
  TH: { code: "th", name: "Thai" },
  VN: { code: "vi", name: "Vietnamese" },
  ID: { code: "id", name: "Indonesian" },
  MY: { code: "ms", name: "Malay" },
  PH: { code: "tl", name: "Filipino" },
  PK: { code: "ur", name: "Urdu" },
  BD: { code: "bn", name: "Bengali" },
  NP: { code: "ne", name: "Nepali" },
  LK: { code: "si", name: "Sinhala" },

  // Europe
  FR: { code: "fr", name: "French" },
  DE: { code: "de", name: "German" },
  AT: { code: "de", name: "German" },
  CH: { code: "de", name: "German" },
  ES: { code: "es", name: "Spanish" },
  IT: { code: "it", name: "Italian" },
  PT: { code: "pt", name: "Portuguese" },
  NL: { code: "nl", name: "Dutch" },
  BE: { code: "nl", name: "Dutch" },
  SE: { code: "sv", name: "Swedish" },
  NO: { code: "no", name: "Norwegian" },
  DK: { code: "da", name: "Danish" },
  FI: { code: "fi", name: "Finnish" },
  IS: { code: "is", name: "Icelandic" },
  PL: { code: "pl", name: "Polish" },
  CZ: { code: "cs", name: "Czech" },
  GR: { code: "el", name: "Greek" },
  RO: { code: "ro", name: "Romanian" },
  HU: { code: "hu", name: "Hungarian" },
  UA: { code: "uk", name: "Ukrainian" },
  RU: { code: "ru", name: "Russian" },
  TR: { code: "tr", name: "Turkish" },

  // Americas
  BR: { code: "pt", name: "Portuguese" },
  MX: { code: "es", name: "Spanish" },
  AR: { code: "es", name: "Spanish" },
  CO: { code: "es", name: "Spanish" },
  CL: { code: "es", name: "Spanish" },
  PE: { code: "es", name: "Spanish" },
  VE: { code: "es", name: "Spanish" },
  EC: { code: "es", name: "Spanish" },
  PR: { code: "es", name: "Spanish" },
  CU: { code: "es", name: "Spanish" },
  DO: { code: "es", name: "Spanish" },

  // Middle East & Africa
  AE: { code: "ar", name: "Arabic" },
  SA: { code: "ar", name: "Arabic" },
  EG: { code: "ar", name: "Arabic" },
  MA: { code: "ar", name: "Arabic" },
  QA: { code: "ar", name: "Arabic" },
  JO: { code: "ar", name: "Arabic" },
  LB: { code: "ar", name: "Arabic" },
  IL: { code: "he", name: "Hebrew" },
  IR: { code: "fa", name: "Persian" },
  KE: { code: "sw", name: "Swahili" },
  TZ: { code: "sw", name: "Swahili" },
};

/**
 * Resolves the native language for a location based on country code and state/region.
 * Defaults gracefully to English when the native language cannot be identified.
 */
export function resolveNativeLanguage(
  countryCode?: string,
  region?: string
): NativeLanguageInfo {
  const cc = (countryCode ?? "").trim().toUpperCase();
  const normalizedRegion = (region ?? "").trim().toLowerCase();

  if (cc && normalizedRegion && REGION_LANGUAGE_MAP[cc]?.[normalizedRegion]) {
    const match = REGION_LANGUAGE_MAP[cc][normalizedRegion];
    return {
      code: match.code,
      name: match.name,
      source: "region_map",
      fallbackToEnglish: false,
    };
  }

  if (cc && COUNTRY_LANGUAGE_MAP[cc]) {
    const match = COUNTRY_LANGUAGE_MAP[cc];
    return {
      code: match.code,
      name: match.name,
      source: "country_map",
      fallbackToEnglish: false,
    };
  }

  return {
    code: "en",
    name: "English",
    source: "default_english",
    fallbackToEnglish: true,
  };
}
