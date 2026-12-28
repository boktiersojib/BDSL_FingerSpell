import classLabelsJson from "../../public/models/bdsl/class_labels.json";
import { BdslLetterMeta, BdslSentence, BdslWord, Level } from "@/types/game";

/**
 * Normalize decomposed Bangla nukta sequences (e.g. ড + ় -> ড়, য + ় -> য়)
 * so every letter matches the exact canonical BDSL49 class character.
 */
export function normalizeBanglaLetter(char: string): string {
  return char
    .normalize("NFC")
    .replace(/\u09A1\u09BC/g, "\u09DC") // ড়
    .replace(/\u09AF\u09BC/g, "\u09DF") // য়
    .replace(/\u09A2\u09BC/g, "\u09DD"); // ঢ়
}

export function splitBanglaWord(word: string): string[] {
  const normalized = normalizeBanglaLetter(word.trim());
  const chars: string[] = [];
  for (const ch of normalized) {
    if (ch === "\u09BC") {
      // Combine trailing nukta if NFC did not precompose
      if (chars.length > 0) {
        const last = chars[chars.length - 1];
        if (last === "ড") chars[chars.length - 1] = "\u09DC";
        else if (last === "য") chars[chars.length - 1] = "\u09DF";
        else if (last === "ঢ") chars[chars.length - 1] = "\u09DD";
        continue;
      }
    }
    chars.push(ch);
  }
  return chars;
}

/**
 * Complete catalog of the 37 Bangla alphabet classes in BDSL49
 * (classes 0..35 and 48; digits 36..45 and specials 46..47 are excluded).
 */
export const BDSL_LETTERS: Record<string, BdslLetterMeta> = {
  অ: {
    classId: 0,
    letter: "অ",
    romanized: "Shor-o",
    category: "vowel",
    poseHint: "Closed fist with thumb resting upright along the side of the index knuckle.",
    svgPath: "/hands-svg/0.svg",
    fingerProfile: [0.65, 0.12, 0.1, 0.1, 0.1],
  },
  আ: {
    classId: 1,
    letter: "আ",
    romanized: "Shor-a",
    category: "vowel",
    poseHint: "Open palm facing forward with thumb tucked slightly across lower palm.",
    svgPath: "/hands-svg/1.svg",
    fingerProfile: [0.35, 0.95, 0.95, 0.95, 0.95],
  },
  ই: {
    classId: 2,
    letter: "ই",
    romanized: "Hroshwo-i",
    category: "vowel",
    poseHint: "Pinky finger extended straight upward while other fingers curl cleanly into the palm.",
    svgPath: "/hands-svg/2.svg",
    fingerProfile: [0.3, 0.12, 0.12, 0.12, 0.95],
  },
  উ: {
    classId: 3,
    letter: "উ",
    romanized: "Hroshwo-u",
    category: "vowel",
    poseHint: "Index and middle fingers raised together, thumb tucked over ring and pinky.",
    svgPath: "/hands-svg/3.svg",
    fingerProfile: [0.35, 0.95, 0.92, 0.15, 0.12],
  },
  এ: {
    classId: 4,
    letter: "এ",
    romanized: "E",
    category: "vowel",
    poseHint: "All four fingers gently curved into an open C-arc facing the thumb.",
    svgPath: "/hands-svg/4.svg",
    fingerProfile: [0.7, 0.58, 0.55, 0.52, 0.5],
    pinch: 0.45,
  },
  ও: {
    classId: 5,
    letter: "ও",
    romanized: "O",
    category: "vowel",
    poseHint: "Thumb and index fingertips meet to form an O-ring with remaining fingers curled.",
    svgPath: "/hands-svg/5.svg",
    fingerProfile: [0.6, 0.55, 0.25, 0.2, 0.2],
    pinch: 0.92,
  },
  ক: {
    classId: 6,
    letter: "ক",
    romanized: "Ko",
    category: "consonant",
    poseHint: "Index finger pointed straight up while thumb touches middle finger tip.",
    svgPath: "/hands-svg/6.svg",
    fingerProfile: [0.55, 0.96, 0.2, 0.12, 0.12],
  },
  খ: {
    classId: 7,
    letter: "খ",
    romanized: "Kho",
    category: "consonant",
    poseHint: "Index finger hooked slightly at the top knuckle with thumb out to the side.",
    svgPath: "/hands-svg/7.svg",
    fingerProfile: [0.85, 0.68, 0.15, 0.12, 0.12],
  },
  গ: {
    classId: 8,
    letter: "গ",
    romanized: "Go",
    category: "consonant",
    poseHint: "Thumb and index finger extended in an L-shape pointing sideways.",
    svgPath: "/hands-svg/8.svg",
    fingerProfile: [0.92, 0.92, 0.14, 0.12, 0.12],
  },
  ঘ: {
    classId: 9,
    letter: "ঘ",
    romanized: "Gho",
    category: "consonant",
    poseHint: "Index and middle fingers extended sideways like parallel blades, thumb tucked.",
    svgPath: "/hands-svg/9.svg",
    fingerProfile: [0.3, 0.88, 0.86, 0.14, 0.14],
  },
  চ: {
    classId: 10,
    letter: "চ",
    romanized: "Cho",
    category: "consonant",
    poseHint: "All five fingers pinched softly together at the tips like a closed bud.",
    svgPath: "/hands-svg/10.svg",
    fingerProfile: [0.58, 0.6, 0.58, 0.54, 0.5],
    pinch: 0.85,
  },
  ছ: {
    classId: 11,
    letter: "ছ",
    romanized: "Chho",
    category: "consonant",
    poseHint: "Thumb and pinky extended wide apart (hang-loose shape), middle three curled.",
    svgPath: "/hands-svg/11.svg",
    fingerProfile: [0.95, 0.14, 0.14, 0.14, 0.95],
  },
  জ: {
    classId: 12,
    letter: "জ",
    romanized: "Borgiyo-Jo",
    category: "consonant",
    poseHint: "Pinky and index extended like horns while middle and ring stay curled.",
    svgPath: "/hands-svg/12.svg",
    fingerProfile: [0.4, 0.92, 0.15, 0.15, 0.92],
  },
  ঝ: {
    classId: 13,
    letter: "ঝ",
    romanized: "Jho",
    category: "consonant",
    poseHint: "Three middle fingers curled and thumb resting across index knuckle.",
    svgPath: "/hands-svg/13.svg",
    fingerProfile: [0.85, 0.9, 0.18, 0.18, 0.9],
  },
  ট: {
    classId: 14,
    letter: "ট",
    romanized: "To (retroflex)",
    category: "consonant",
    poseHint: "Index finger bent cleanly at middle joint with remaining fingers tucked in.",
    svgPath: "/hands-svg/14.svg",
    fingerProfile: [0.45, 0.52, 0.12, 0.12, 0.12],
  },
  ঠ: {
    classId: 15,
    letter: "ঠ",
    romanized: "Tho (retroflex)",
    category: "consonant",
    poseHint: "Thumb tucked between curled index and middle fingers in a compact fist.",
    svgPath: "/hands-svg/15.svg",
    fingerProfile: [0.48, 0.25, 0.2, 0.12, 0.12],
  },
  ড: {
    classId: 16,
    letter: "ড",
    romanized: "Do (retroflex)",
    category: "consonant",
    poseHint: "Index, middle, and ring fingers raised in a W-spread; thumb holds pinky.",
    svgPath: "/hands-svg/16.svg",
    fingerProfile: [0.35, 0.94, 0.94, 0.92, 0.15],
  },
  ঢ: {
    classId: 17,
    letter: "ঢ",
    romanized: "Dho (retroflex)",
    category: "consonant",
    poseHint: "Middle, ring, and pinky fingers extended up; thumb and index form a circle.",
    svgPath: "/hands-svg/17.svg",
    fingerProfile: [0.58, 0.56, 0.94, 0.94, 0.92],
    pinch: 0.9,
  },
  ত: {
    classId: 18,
    letter: "ত",
    romanized: "To (dental)",
    category: "consonant",
    poseHint: "Thumb tucked gently under a single folded index finger.",
    svgPath: "/hands-svg/18.svg",
    fingerProfile: [0.32, 0.42, 0.15, 0.14, 0.14],
  },
  থ: {
    classId: 19,
    letter: "থ",
    romanized: "Tho (dental)",
    category: "consonant",
    poseHint: "Four fingers pressed straight together with thumb folded across the palm.",
    svgPath: "/hands-svg/19.svg",
    fingerProfile: [0.22, 0.94, 0.94, 0.92, 0.9],
  },
  দ: {
    classId: 20,
    letter: "দ",
    romanized: "Do (dental)",
    category: "consonant",
    poseHint: "Index and middle fingers crossed tightly, ring and pinky curled into palm.",
    svgPath: "/hands-svg/20.svg",
    fingerProfile: [0.4, 0.88, 0.84, 0.14, 0.14],
  },
  ধ: {
    classId: 21,
    letter: "ধ",
    romanized: "Dho (dental)",
    category: "consonant",
    poseHint: "Thumb extended upright with index and middle fingers curled softly forward.",
    svgPath: "/hands-svg/21.svg",
    fingerProfile: [0.95, 0.35, 0.3, 0.14, 0.14],
  },
  প: {
    classId: 22,
    letter: "প",
    romanized: "Po",
    category: "consonant",
    poseHint: "Index and middle fingers angled downward with thumb resting between them.",
    svgPath: "/hands-svg/22.svg",
    fingerProfile: [0.6, 0.78, 0.76, 0.14, 0.14],
  },
  ফ: {
    classId: 23,
    letter: "ফ",
    romanized: "Pho",
    category: "consonant",
    poseHint: "Thumb and index pinched together while middle, ring, and pinky fan slightly.",
    svgPath: "/hands-svg/23.svg",
    fingerProfile: [0.62, 0.58, 0.82, 0.82, 0.8],
    pinch: 0.82,
  },
  ব: {
    classId: 24,
    letter: "ব",
    romanized: "Bo",
    category: "consonant",
    poseHint: "Four fingers held straight together upright with thumb tucked neatly in front.",
    svgPath: "/hands-svg/24.svg",
    fingerProfile: [0.3, 0.96, 0.96, 0.95, 0.94],
  },
  ভ: {
    classId: 25,
    letter: "ভ",
    romanized: "Bho",
    category: "consonant",
    poseHint: "Index and middle fingers separated in a clean V-sign, thumb holding ring/pinky.",
    svgPath: "/hands-svg/25.svg",
    fingerProfile: [0.45, 0.95, 0.95, 0.14, 0.14],
  },
  ম: {
    classId: 26,
    letter: "ম",
    romanized: "Mo",
    category: "consonant",
    poseHint: "Thumb tucked beneath index, middle, and ring fingers folded cleanly down.",
    svgPath: "/hands-svg/26.svg",
    fingerProfile: [0.28, 0.34, 0.34, 0.32, 0.12],
  },
  "\u09DF": {
    classId: 27,
    letter: "\u09DF",
    romanized: "Ontostho-Yo",
    category: "consonant",
    poseHint: "All five fingers spread gently open like an open star.",
    svgPath: "/hands-svg/27.svg",
    fingerProfile: [0.92, 0.94, 0.96, 0.94, 0.9],
  },
  র: {
    classId: 28,
    letter: "র",
    romanized: "Ro",
    category: "consonant",
    poseHint: "Index and middle fingers crossed upright with thumb supporting the ring finger.",
    svgPath: "/hands-svg/28.svg",
    fingerProfile: [0.5, 0.9, 0.88, 0.16, 0.14],
  },
  ল: {
    classId: 29,
    letter: "ল",
    romanized: "Lo",
    category: "consonant",
    poseHint: "Thumb and index finger opened wide at 90 degrees forming a crisp L.",
    svgPath: "/hands-svg/29.svg",
    fingerProfile: [0.95, 0.96, 0.12, 0.12, 0.12],
  },
  ন: {
    classId: 30,
    letter: "ন",
    romanized: "No",
    category: "consonant",
    poseHint: "Index and middle fingers draped forward over the thumb inside the palm.",
    svgPath: "/hands-svg/30.svg",
    fingerProfile: [0.42, 0.45, 0.44, 0.14, 0.14],
  },
  স: {
    classId: 31,
    letter: "স",
    romanized: "So",
    category: "consonant",
    poseHint: "Compact closed fist with the thumb crossing horizontally over the curled fingers.",
    svgPath: "/hands-svg/31.svg",
    fingerProfile: [0.55, 0.14, 0.14, 0.14, 0.14],
  },
  হ: {
    classId: 32,
    letter: "হ",
    romanized: "Ho",
    category: "consonant",
    poseHint: "Index and middle fingers extended together horizontally, thumb slightly out.",
    svgPath: "/hands-svg/32.svg",
    fingerProfile: [0.75, 0.92, 0.9, 0.14, 0.14],
  },
  "\u09DC": {
    classId: 33,
    letter: "\u09DC",
    romanized: "Rro",
    category: "consonant",
    poseHint: "Index finger extended upward with thumb pressed gently against middle finger.",
    svgPath: "/hands-svg/33.svg",
    fingerProfile: [0.65, 0.94, 0.25, 0.14, 0.14],
  },
  "ং": {
    classId: 34,
    letter: "ং",
    romanized: "Onushwar",
    category: "consonant",
    poseHint: "Thumb and index form a tight small circle while pinky stays lightly raised.",
    svgPath: "/hands-svg/34.svg",
    fingerProfile: [0.55, 0.55, 0.2, 0.2, 0.85],
    pinch: 0.9,
  },
  "ঃ": {
    classId: 35,
    letter: "ঃ",
    romanized: "Bishorgo",
    category: "consonant",
    poseHint: "Index and middle tips pinch the thumb in a double-dot gesture.",
    svgPath: "/hands-svg/35.svg",
    fingerProfile: [0.6, 0.58, 0.58, 0.15, 0.15],
    pinch: 0.85,
  },
  ঞ: {
    classId: 48,
    letter: "ঞ",
    romanized: "Niyo",
    category: "consonant",
    poseHint: "Thumb tucked across palm while ring and pinky curl and index/middle curve softly.",
    svgPath: "/hands-svg/48.svg",
    fingerProfile: [0.3, 0.7, 0.68, 0.2, 0.2],
  },
};

export const ALL_BDSL_LETTERS = Object.values(BDSL_LETTERS).map((meta) => ({
  ...meta,
  twoHanded: meta.twoHanded ?? meta.classId !== 21,
})).sort((a, b) => a.classId - b.classId);

export function getLetterMeta(letter: string): BdslLetterMeta | undefined {
  const key = normalizeBanglaLetter(letter);
  const meta = BDSL_LETTERS[key];
  if (!meta) return undefined;
  return {
    ...meta,
    twoHanded: meta.twoHanded ?? meta.classId !== 21,
  };
}

function buildWord(word: string, meaning: string, pronunciation: string) {
  return {
    word: normalizeBanglaLetter(word),
    meaning,
    pronunciation,
    letters: splitBanglaWord(word),
  };
}

const L1_LETTERS = ["অ", "আ", "ই", "ক", "ম", "ব", "র", "ল", "ন"];
const L2_LETTERS = ["উ", "এ", "ও", "গ", "চ", "জ", "প", "স", "হ"];
const L3_LETTERS = ["খ", "ঘ", "ছ", "ঝ", "ট", "ঠ", "ড", "ঢ", "ত", "দ"];
const L4_LETTERS = ["থ", "ধ", "ফ", "ভ", "\u09DF", "\u09DC", "ং", "ঃ", "ঞ"];

export const BDSL_LEVELS: Level[] = [
  {
    id: 1,
    title: "Foundations & Core Vowels",
    banglaTitle: "ধাপ ১: মূল স্বর ও ব্যঞ্জন",
    subtitle: "9 essential BDSL49 letters",
    description:
      "Start with core Bangla vowels and high-frequency consonants to spell your first words.",
    accentColor: "teal",
    letters: L1_LETTERS,
    unlockedLetters: [...L1_LETTERS],
    words: [
      buildWord("আম", "Mango", "Aam"),
      buildWord("বই", "Book", "Boi"),
      buildWord("কলম", "Pen", "Kolom"),
      buildWord("নরম", "Soft", "Norom"),
      buildWord("অমল", "Pure / Stainless", "Omol"),
    ],
  },
  {
    id: 2,
    title: "Everyday Words & Flow",
    banglaTitle: "ধাপ ২: দৈনন্দিন শব্দ",
    subtitle: "9 new letters (18 unlocked)",
    description:
      "Unlock the remaining vowels and smooth everyday consonants for richer Bangla vocabulary.",
    accentColor: "terracotta",
    letters: L2_LETTERS,
    unlockedLetters: [...L1_LETTERS, ...L2_LETTERS],
    words: [
      buildWord("জল", "Water", "Jol"),
      buildWord("এক", "One", "Ek"),
      buildWord("জগ", "Jug", "Jog"),
      buildWord("সহজ", "Easy", "Sohoj"),
      buildWord("ওজন", "Weight", "Ojon"),
      buildWord("উপবন", "Garden / Park", "Upobon"),
      buildWord("চপল", "Playful", "Chopol"),
    ],
  },
  {
    id: 3,
    title: "Aspirated & Retroflex Signs",
    banglaTitle: "ধাপ ৩: মহাপ্রাণ ও মূর্ধন্য বর্ণ",
    subtitle: "10 new letters (28 unlocked)",
    description:
      "Master crisp distinctions between aspirated and retroflex handshapes.",
    accentColor: "teal",
    letters: L3_LETTERS,
    unlockedLetters: [...L1_LETTERS, ...L2_LETTERS, ...L3_LETTERS],
    words: [
      buildWord("ঘর", "Home / Room", "Ghor"),
      buildWord("খবর", "News", "Khobor"),
      buildWord("ছল", "Trick / Pretense", "Chhol"),
      buildWord("ঝলক", "Glimpse / Spark", "Jholok"),
      buildWord("অটল", "Unwavering", "Otol"),
      buildWord("ঠক", "Knock / Cheat", "Thok"),
      buildWord("ডর", "Fear", "Dor"),
      buildWord("ঢল", "Slope / Wave", "Dhol"),
      buildWord("মতন", "Similar / Like", "Moton"),
      buildWord("দল", "Team / Group", "Dol"),
    ],
  },
  {
    id: 4,
    title: "Full BDSL49 Mastery",
    banglaTitle: "ধাপ ৪: সম্পূর্ণ বর্ণমালা",
    subtitle: "Final 9 letters (all 37 unlocked)",
    description:
      "Complete all 37 Bangla alphabet classes from the BDSL49 dataset.",
    accentColor: "terracotta",
    letters: L4_LETTERS,
    unlockedLetters: [
      ...L1_LETTERS,
      ...L2_LETTERS,
      ...L3_LETTERS,
      ...L4_LETTERS,
    ],
    words: [
      buildWord("ফল", "Fruit", "Phol"),
      buildWord("পথ", "Path / Road", "Poth"),
      buildWord("ধন", "Wealth", "Dhon"),
      buildWord("ভ\u09DF", "Fear / Awe", "Bhoy"),
      buildWord("ব\u09DC", "Big / Great", "Boro"),
      buildWord("রং", "Color", "Rong"),
      buildWord("অতঃপর", "Thereafter", "Otoppor"),
      buildWord("ঞ", "Letter Niyo (Practice)", "Niyo"),
    ],
  },
];

/**
 * Exact 37 Bangla alphabet labels exported in `public/models/bdsl/class_labels.json`.
 */
export const SUPPORTED_CLASS_LABELS: ReadonlySet<string> = new Set(
  (classLabelsJson as Array<{ letter: string }>).map((entry) =>
    normalizeBanglaLetter(entry.letter)
  )
);

export function isSupportedBdslLabel(letter: string): boolean {
  return SUPPORTED_CLASS_LABELS.has(normalizeBanglaLetter(letter));
}

export interface TokenValidationResult {
  validTokens: string[];
  unsupportedTokens: string[];
  note?: string;
}

/**
 * Validates target Bangla letters/tokens against `public/models/bdsl/class_labels.json`,
 * filtering unsupported characters (e.g. ঢ় or vowel-kars) and returning a non-blocking note.
 */
export function validateBdslTokens(tokens: string[]): TokenValidationResult {
  const validTokens: string[] = [];
  const unsupportedTokens: string[] = [];

  for (const raw of tokens) {
    const normalized = normalizeBanglaLetter(raw);
    if (!normalized.trim()) continue;
    if (SUPPORTED_CLASS_LABELS.has(normalized)) {
      validTokens.push(normalized);
    } else if (!unsupportedTokens.includes(normalized)) {
      unsupportedTokens.push(normalized);
    }
  }

  return {
    validTokens,
    unsupportedTokens,
    note:
      unsupportedTokens.length > 0
        ? `Unsupported label filtered (${unsupportedTokens.join(", ")}) — not present in class_labels.json.`
        : undefined,
  };
}

function buildValidatedWord(
  word: string,
  meaning: string,
  pronunciation: string
): BdslWord | null {
  const split = splitBanglaWord(word);
  const { validTokens } = validateBdslTokens(split);
  if (validTokens.length === 0) return null;
  return {
    word: normalizeBanglaLetter(word),
    meaning,
    pronunciation,
    letters: validTokens,
  };
}

function buildValidatedSentence(sentence: BdslSentence): BdslSentence {
  const { validTokens, unsupportedTokens } = validateBdslTokens(
    sentence.sequence
  );
  const baseNote = sentence.note;
  const filterNote =
    unsupportedTokens.length > 0
      ? `Filtered unsupported token(s): ${unsupportedTokens.join(", ")}`
      : undefined;
  return {
    ...sentence,
    sequence: validTokens,
    note: [baseNote, filterNote].filter(Boolean).join(" • ") || undefined,
  };
}

const ALL_37_UNLOCKED = [
  ...L1_LETTERS,
  ...L2_LETTERS,
  ...L3_LETTERS,
  ...L4_LETTERS,
];

const L5_CANDIDATE_LETTERS = ["ম", "ব", "র", "ল", "ন", "ড়", "ঢ়"];
const L5_VALIDATED = validateBdslTokens(L5_CANDIDATE_LETTERS);

const L6_WORDS = [
  buildValidatedWord("আম", "Mango", "Aam"),
  buildValidatedWord("জল", "Water", "Jol"),
  buildValidatedWord("বই", "Book", "Boi"),
  buildValidatedWord("ঘর", "Home / Room", "Ghor"),
  buildValidatedWord("কলম", "Pen", "Kolom"),
  buildValidatedWord("মন", "Mind / Heart", "Mon"),
  buildValidatedWord("ফল", "Fruit", "Phol"),
  buildValidatedWord("সহজ", "Easy", "Sohoj"),
].filter((w): w is BdslWord => w !== null);

const L7_SPRINT_WORDS = [
  buildValidatedWord("আম", "Mango", "Aam"),
  buildValidatedWord("বই", "Book", "Boi"),
  buildValidatedWord("জল", "Water", "Jol"),
  buildValidatedWord("এক", "One", "Ek"),
  buildValidatedWord("ঘর", "Home", "Ghor"),
  buildValidatedWord("ফল", "Fruit", "Phol"),
  buildValidatedWord("মন", "Mind", "Mon"),
  buildValidatedWord("কলম", "Pen", "Kolom"),
].filter((w): w is BdslWord => w !== null);

const L8_MIXED_LETTERS = validateBdslTokens([
  "অ",
  "আ",
  "ক",
  "গ",
  "চ",
  "জ",
  "ত",
  "দ",
  "প",
  "ব",
  "ম",
  "র",
  "ল",
  "ন",
  "স",
  "হ",
]).validTokens;

const L8_WORDS = [
  buildValidatedWord("অমল", "Pure", "Omol"),
  buildValidatedWord("গমন", "Journey", "Gomon"),
  buildValidatedWord("চপল", "Playful", "Chopol"),
  buildValidatedWord("মতন", "Similar", "Moton"),
  buildValidatedWord("নরম", "Soft", "Norom"),
  buildValidatedWord("সহজ", "Easy", "Sohoj"),
  buildValidatedWord("জগ", "Jug", "Jog"),
  buildValidatedWord("দল", "Team", "Dol"),
].filter((w): w is BdslWord => w !== null);

const L9_SENTENCES: BdslSentence[] = [
  buildValidatedSentence({
    id: "demo-ghor-chol",
    bangla: "ঘর চল",
    transliteration: "Ghor chol",
    english: "Let's go home",
    sequence: ["ঘ", "র", "চ", "ল"],
    demoFast: true,
    note: "Guided Sequence (4 steps) — fast live defense phrase.",
  }),
  buildValidatedSentence({
    id: "demo-jol-dao",
    bangla: "জল দাও",
    transliteration: "Jol dao",
    english: "Please give water",
    sequence: ["জ", "ল", "দ", "আ", "ও"],
    demoFast: true,
    note: "Guided Sequence (5 steps) — base vowel fingerspelling (া→আ, ও).",
  }),
  buildValidatedSentence({
    id: "greet-tumi-kemon-acho",
    bangla: "তুমি কেমন আছো",
    transliteration: "Tumi kemon acho",
    english: "How are you?",
    sequence: ["ত", "উ", "ম", "ই", "ক", "এ", "ম", "ন", "আ", "ছ", "ও"],
    demoFast: false,
    note: "Guided Sequence (11 steps) — maps vowel-kars (ু→উ, ি→ই, ে→এ, ো→ও) to supported BDSL49 letters.",
  }),
];

const L9_LETTERS = validateBdslTokens([
  "ঘ",
  "র",
  "চ",
  "ল",
  "জ",
  "দ",
  "আ",
  "ও",
  "ত",
  "উ",
  "ম",
  "ই",
  "ক",
  "এ",
  "ন",
  "ছ",
]).validTokens;

const L9_WORDS = [
  buildValidatedWord("ঘর", "Home", "Ghor"),
  buildValidatedWord("জল", "Water", "Jol"),
  buildValidatedWord("কলম", "Pen", "Kolom"),
  buildValidatedWord("মন", "Mind", "Mon"),
].filter((w): w is BdslWord => w !== null);

const EXTRA_LEVELS: Level[] = [
  {
    id: 5,
    title: "Confusion Clinic",
    banglaTitle: "ধাপ ৫: বিভ্রান্তিকর বর্ণ অনুশীলন",
    subtitle: "Weak-letter drill (auto-validated)",
    description:
      "Focused practice on commonly confused Bangla handshapes (ম, ব, র, ল, ন, ড়) validated against class_labels.json.",
    accentColor: "terracotta",
    mode: "letter",
    letters: L5_VALIDATED.validTokens,
    unlockedLetters: [...ALL_37_UNLOCKED],
    validationNote: L5_VALIDATED.note,
    words: L5_VALIDATED.validTokens.map((char) => {
      const meta = getLetterMeta(char);
      return {
        word: char,
        meaning: `Drill: ${meta?.romanized ?? char}`,
        pronunciation: meta?.romanized ?? char,
        letters: [char],
      };
    }),
  },
  {
    id: 6,
    title: "Everyday Bangla Words",
    banglaTitle: "ধাপ ৬: নিত্যপ্রয়োজনীয় বাংলা শব্দ",
    subtitle: "Practical everyday spelling",
    description:
      "Practice practical everyday Bangla words built strictly from supported BDSL49 letter classes.",
    accentColor: "teal",
    mode: "word",
    letters: validateBdslTokens(["আ", "ম", "জ", "ল", "ব", "ই", "ঘ", "র", "ক", "ফ"]).validTokens,
    unlockedLetters: [...ALL_37_UNLOCKED],
    words: L6_WORDS,
  },
  {
    id: 7,
    title: "Speed & Sprint Mode",
    banglaTitle: "ধাপ ৭: দ্রুতগতির অনুশীলন",
    subtitle: "Fast 0.55s Hold-to-Confirm + streak",
    description:
      "Rapid-fire fingerspelling sprint using a shorter 0.55s confirmation hold and live streak bonus points.",
    accentColor: "terracotta",
    mode: "sprint",
    holdDurationMs: 550,
    letters: validateBdslTokens(["আ", "ম", "ব", "ই", "জ", "ল", "ঘ", "র", "ফ", "ক"]).validTokens,
    unlockedLetters: [...ALL_37_UNLOCKED],
    words: L7_SPRINT_WORDS,
  },
  {
    id: 8,
    title: "Mixed & Mirror Recall",
    banglaTitle: "ধাপ ৮: মিশ্র ও মিরর অনুশীলন",
    subtitle: "Shuffled recall + Flip X check",
    description:
      "Randomized word recall across unlocked letters with an interactive Flip X / handedness calibration check.",
    accentColor: "teal",
    mode: "mixed",
    letters: L8_MIXED_LETTERS,
    unlockedLetters: [...ALL_37_UNLOCKED],
    words: L8_WORDS,
  },
  {
    id: 9,
    title: "Guided Sentence Builder",
    banglaTitle: "ধাপ ৯: নির্দেশিত বাক্য গঠন",
    subtitle: "Guided Sequence • Sequential quest",
    description:
      "Guided Sequence fingerspelling of full Bangla phrases step-by-step (includes fast demo phrases & তুমি কেমন আছো).",
    accentColor: "terracotta",
    mode: "sentence",
    letters: L9_LETTERS,
    unlockedLetters: [...ALL_37_UNLOCKED],
    words: L9_WORDS,
    sentences: L9_SENTENCES,
  },
];

BDSL_LEVELS.push(...EXTRA_LEVELS);

/**
 * Return all Bangla words from `BDSL_LEVELS` that contain `letter`.
 * When `levelId` is provided, filters that level's word list first.
 */
export function getWordsForLetter(letter: string, levelId?: number): BdslWord[] {
  const target = normalizeBanglaLetter(letter);
  const pool =
    levelId !== undefined
      ? BDSL_LEVELS.find((lvl) => lvl.id === levelId)?.words ?? []
      : BDSL_LEVELS.flatMap((lvl) => lvl.words);

  const seen = new Set<string>();
  const matches: BdslWord[] = [];

  for (const item of pool) {
    if (item.letters.includes(target) && !seen.has(item.word)) {
      seen.add(item.word);
      matches.push(item);
    }
  }

  return matches;
}
