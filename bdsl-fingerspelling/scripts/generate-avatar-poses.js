/**
 * Generate `public/models/bdsl/bdsl49_avatar_poses.json` from `ml-pipeline/bdsl49_landmarks.csv`.
 * Extracts the mean 21-point hand landmark set per BDSL49 class.
 * Run: node scripts/generate-avatar-poses.js
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const CSV_PATH = path.join(ROOT, "ml-pipeline", "bdsl49_landmarks.csv");
const LABELS_PATH = path.join(
  ROOT,
  "public",
  "models",
  "bdsl",
  "class_labels.json"
);
const OUT_PATH = path.join(
  ROOT,
  "public",
  "models",
  "bdsl",
  "bdsl49_avatar_poses.json"
);

// Simple CSV parser (no external deps)
function parseCsv(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const header = lines[0].split(",");
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",");
    const row = {};
    for (let j = 0; j < header.length; j++) {
      row[header[j]] = cols[j] ?? "";
    }
    rows.push(row);
  }
  return rows;
}

// Load class_labels.json for letter mapping
const labelsRaw = fs.readFileSync(LABELS_PATH, "utf8");
const labels = JSON.parse(labelsRaw);
const classIdToLetter = {};
for (const entry of labels) {
  classIdToLetter[entry.classId] = entry.letter;
}

const rows = parseCsv(CSV_PATH);

// Group rows by class_id
const groups = {};
for (const row of rows) {
  const classId = parseInt(row.class_id, 10);
  if (isNaN(classId)) continue;
  if (!groups[classId]) groups[classId] = [];
  groups[classId].push(row);
}

// Compute mean landmarks per class
const poses = [];
const classIds = Object.keys(groups).map(Number).sort((a, b) => a - b);

for (const classId of classIds) {
  const classRows = groups[classId];
  const letter = classIdToLetter[classId] || `\u0000${classId}`;
  const numRows = classRows.length;

  // Sum all 21 landmarks × 3 coords
  const sums = new Array(63).fill(0);
  for (const row of classRows) {
    for (let k = 0; k < 63; k++) {
      const col = `lm_${Math.floor(k / 3)}_${"xyz"[k % 3]}`;
      const val = parseFloat(row[col]);
      if (!isNaN(val)) sums[k] += val;
    }
  }

  const landmarks = [];
  for (let i = 0; i < 21; i++) {
    landmarks.push({
      x: sums[i * 3] / numRows,
      y: sums[i * 3 + 1] / numRows,
      z: sums[i * 3 + 2] / numRows,
    });
  }

  poses.push({
    classId,
    letter,
    sampleCount: numRows,
    landmarks,
  });
}

fs.writeFileSync(OUT_PATH, JSON.stringify(poses, null, 2));

console.log(`Generated ${poses.length} poses -> ${OUT_PATH}`);
for (const p of poses) {
  console.log(`  classId=${p.classId} letter="${p.letter}" samples=${p.sampleCount}`);
}
