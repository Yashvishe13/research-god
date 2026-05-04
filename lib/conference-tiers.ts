export type Tier = "A*" | "A" | "B" | "C" | null;

const TIERS: Record<string, Tier> = {
  // A* — top-tier
  "neurips": "A*",
  "nips": "A*",
  "icml": "A*",
  "iclr": "A*",
  "acl": "A*",
  "cvpr": "A*",
  "iccv": "A*",
  "sigmod": "A*",
  "vldb": "A*",
  "sigir": "A*",
  "kdd": "A*",
  "www": "A*",
  "osdi": "A*",
  "sosp": "A*",
  "stoc": "A*",
  "focs": "A*",
  "siggraph": "A*",
  "chi": "A*",
  "usenix security": "A*",
  "ieee s&p": "A*",
  "ccs": "A*",
  "pldi": "A*",
  "popl": "A*",

  // A — excellent
  "emnlp": "A",
  "naacl": "A",
  "eccv": "A",
  "aaai": "A",
  "ijcai": "A",
  "coling": "A",
  "acm mm": "A",
  "wsdm": "A",
  "cikm": "A",
  "uai": "A",
  "aistats": "A",
  "icra": "A",
  "iros": "A",
  "rss": "A",
  "miccai": "A",
  "isca": "A",
  "micro": "A",
  "hpca": "A",
  "sc": "A",
  "asplos": "A",
  "eurocrypt": "A",
  "crypto": "A",
  "nsdi": "A",
  "sigcomm": "A",
  "mobicom": "A",
  "icse": "A",
  "fse": "A",
  "ase": "A",

  // B — good
  "eacl": "B",
  "conll": "B",
  "findings": "B",
  "interspeech": "B",
  "icassp": "B",
  "lrec": "B",
  "bmvc": "B",
  "accv": "B",
  "wacv": "B",
  "pakdd": "B",
  "ecml": "B",
  "icdm": "B",
  "sdm": "B",
  "ecai": "B",
  "aamas": "B",
  "collas": "B",
  "ral": "B",
  "icpr": "B",
  "iconip": "B",
  "ijcnn": "B",
  "gecco": "B",
  "ppsn": "B",
  "middleware": "B",
  "icdcs": "B",
  "infocom": "B",
  "issta": "B",
  "saner": "B",
};

const JOURNAL_TIERS: Record<string, Tier> = {
  "nature": "A*",
  "science": "A*",
  "cell": "A*",
  "jmlr": "A*",
  "tpami": "A*",
  "ijcv": "A*",
  "tacl": "A*",
  "tmlr": "A",
  "tkde": "A",
  "tnnls": "A",
  "tip": "A",
  "taslp": "A",
  "tois": "A",
  "ai journal": "A",
  "jair": "A",
  "machine learning": "A",
  "neurocomputing": "B",
  "pattern recognition": "B",
  "neural networks": "B",
  "knowledge-based systems": "B",
};

export function getConferenceTier(venue: string): Tier {
  if (!venue) return null;

  const lower = venue.toLowerCase().trim();

  for (const [key, tier] of Object.entries(TIERS)) {
    if (lower === key || lower.includes(key)) return tier;
  }

  for (const [key, tier] of Object.entries(JOURNAL_TIERS)) {
    if (lower === key || lower.includes(key)) return tier;
  }

  if (venue.trim().length > 0) return "C";
  return null;
}

export const TIER_COLORS: Record<Tier & string, { bg: string; text: string; border: string }> = {
  "A*": { bg: "bg-red-50", text: "text-red-700", border: "border-red-200" },
  "A":  { bg: "bg-orange-50", text: "text-orange-700", border: "border-orange-200" },
  "B":  { bg: "bg-yellow-50", text: "text-yellow-700", border: "border-yellow-200" },
  "C":  { bg: "bg-gray-50", text: "text-gray-600", border: "border-gray-200" },
};

export const TIER_WEIGHT: Record<Tier & string, number> = {
  "A*": 4,
  "A": 3,
  "B": 2,
  "C": 1,
};
