"""
Extract 21 normalized 3D hand landmarks from the BDSL49 Recognition dataset
using MediaPipe Hands, skipping digits (0-9) and special characters so the
resulting CSV covers the 37 Bangla alphabet letters.

Supports both:
  - BDSL49's split archive layout: Recognition_1/Recognition_1/{train,test}/<id>
    and Recognition_2/Recognition_2/{train,test}/<id>
  - Flat/unified layout: Recognition/<id> or Recognition/{train,test}/<id>

Supports both MediaPipe Python APIs:
  - Legacy `mp.solutions.hands.Hands` (MediaPipe <= 0.10.14)
  - Modern `mp.tasks.vision.HandLandmarker` (MediaPipe >= 0.10.15 / 1.x)
"""

from __future__ import annotations

import argparse
import math
import os
import urllib.request
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import cv2
import mediapipe as mp
import numpy as np
import pandas as pd

try:
    from tqdm import tqdm
except ImportError:  # pragma: no cover
    def tqdm(iterable, **_kwargs):
        return iterable

# Exact 49-class mapping from BDSL49 `class_meaning.md`
# Note: class_meaning.md line 28 had a typo (`28 = য়` followed by `28 = র`);
# folder `27` corresponds to `য়` (U+09DF) and folder `28` corresponds to `র`.
BDSL49_CLASSES: Dict[int, str] = {
    0: "অ",
    1: "আ",
    2: "ই",
    3: "উ",
    4: "এ",
    5: "ও",
    6: "ক",
    7: "খ",
    8: "গ",
    9: "ঘ",
    10: "চ",
    11: "ছ",
    12: "জ",
    13: "ঝ",
    14: "ট",
    15: "ঠ",
    16: "ড",
    17: "ঢ",
    18: "ত",
    19: "থ",
    20: "দ",
    21: "ধ",
    22: "প",
    23: "ফ",
    24: "ব",
    25: "ভ",
    26: "ম",
    27: "য়",
    28: "র",
    29: "ল",
    30: "ন",
    31: "স",
    32: "হ",
    33: "ড়",
    34: "ং",
    35: "ঃ",
    36: "০",
    37: "১",
    38: "২",
    39: "৩",
    40: "৪",
    41: "৫",
    42: "৬",
    43: "৭",
    44: "৮",
    45: "৯",
    46: "_্",
    47: "space",
    48: "ঞ",
}

# Skip 10 digits (36..45) and 2 special characters (46..47) -> 37 Bangla letters remain.
DIGIT_CLASS_IDS = set(range(36, 46))
SPECIAL_CLASS_IDS = {46, 47}

DEFAULT_DATASET_ROOT = (
    r"E:\bdsl49\BDSL 49 A Comprehensive Dataset of Bengali Sign Language"
    r"\BDSL 49 A Comprehensive Dataset of Bengali Sign Language"
)
HAND_LANDMARKER_URL = (
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
    "hand_landmarker/float16/1/hand_landmarker.task"
)
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def normalize_landmarks(landmarks: Sequence[Tuple[float, float, float]]) -> List[float]:
    """
    Wrist-relative and scale-invariant 3D landmark normalization.
    MUST remain mathematically identical to `src/utils/landmarkNormalizer.ts`:
      1. Translate so landmark 0 (wrist) is at the origin (0, 0, 0).
      2. Scale by the maximum 3D Euclidean distance from the wrist (min 1e-6).
      3. Return flattened 63-element list [x0, y0, z0, ..., x20, y20, z20].
    """
    wx, wy, wz = landmarks[0]
    shifted: List[Tuple[float, float, float]] = []
    max_dist = 1e-6

    for x, y, z in landmarks:
        dx = x - wx
        dy = y - wy
        dz = z - wz
        dist = math.sqrt(dx * dx + dy * dy + dz * dz)
        if dist > max_dist:
            max_dist = dist
        shifted.append((dx, dy, dz))

    features: List[float] = []
    for dx, dy, dz in shifted:
        features.extend([dx / max_dist, dy / max_dist, dz / max_dist])
    return features


def parse_class_id(folder_name: str) -> Optional[int]:
    """Resolve a folder name (numeric ID or Bangla character) to a BDSL49 class ID."""
    cleaned = folder_name.strip()
    if cleaned.isdigit():
        cid = int(cleaned)
        return cid if cid in BDSL49_CLASSES else None

    for cid, char in BDSL49_CLASSES.items():
        if cleaned == char:
            return cid
    return None


def discover_image_records(
    dataset_root: Path, include_special: bool = False
) -> List[Tuple[int, str, str, Path]]:
    """
    Discover (class_id, bangla_char, split, image_path) across all Recognition
    folders under `dataset_root`.
    """
    skip_ids = set(DIGIT_CLASS_IDS)
    if not include_special:
        skip_ids.update(SPECIAL_CLASS_IDS)

    candidate_roots: List[Tuple[str, Path]] = []

    # Layout A: BDSL49 official extracted structure
    for sub in ("Recognition_1", "Recognition_2", "Recognition"):
        base = dataset_root / sub
        nested = base / sub
        target = nested if nested.is_dir() else base
        if not target.is_dir():
            continue

        has_splits = False
        for split in ("train", "test", "val", "valid"):
            split_dir = target / split
            if split_dir.is_dir():
                candidate_roots.append((split, split_dir))
                has_splits = True

        if not has_splits:
            candidate_roots.append(("all", target))

    # Fallback: user passed the Recognition folder directly
    if not candidate_roots and dataset_root.is_dir():
        has_splits = False
        for split in ("train", "test", "val", "valid"):
            split_dir = dataset_root / split
            if split_dir.is_dir():
                candidate_roots.append((split, split_dir))
                has_splits = True
        if not has_splits:
            candidate_roots.append(("all", dataset_root))

    records: List[Tuple[int, str, str, Path]] = []
    for split, root_dir in candidate_roots:
        for class_dir in sorted(root_dir.iterdir()):
            if not class_dir.is_dir():
                continue
            class_id = parse_class_id(class_dir.name)
            if class_id is None or class_id in skip_ids:
                continue
            bangla_char = BDSL49_CLASSES[class_id]

            for img_path in sorted(class_dir.iterdir()):
                if img_path.is_file() and img_path.suffix.lower() in IMAGE_EXTENSIONS:
                    records.append((class_id, bangla_char, split, img_path))

    return records


def ensure_task_model(model_path: Path) -> Path:
    """Download the official MediaPipe HandLandmarker task bundle if missing."""
    if model_path.is_file():
        return model_path
    model_path.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading MediaPipe HandLandmarker model to {model_path} ...")
    urllib.request.urlretrieve(HAND_LANDMARKER_URL, str(model_path))
    return model_path


class LandmarkExtractor:
    """Unified wrapper supporting both Legacy Solutions and Tasks HandLandmarker."""

    def __init__(self, min_confidence: float, model_path: Path) -> None:
        self._use_solutions = hasattr(mp, "solutions") and hasattr(mp.solutions, "hands")
        if self._use_solutions:
            self._hands = mp.solutions.hands.Hands(
                static_image_mode=True,
                max_num_hands=1,
                min_detection_confidence=min_confidence,
            )
            self._landmarker = None
        else:
            from mediapipe.tasks import python as mp_python
            from mediapipe.tasks.python import vision as mp_vision

            resolved_model = ensure_task_model(model_path)
            base_options = mp_python.BaseOptions(model_asset_path=str(resolved_model))
            options = mp_vision.HandLandmarkerOptions(
                base_options=base_options,
                running_mode=mp_vision.RunningMode.IMAGE,
                num_hands=1,
                min_hand_detection_confidence=min_confidence,
                min_hand_presence_confidence=min_confidence,
            )
            self._landmarker = mp_vision.HandLandmarker.create_from_options(options)
            self._hands = None

    def extract(self, rgb_image: np.ndarray) -> Optional[List[Tuple[float, float, float]]]:
        if self._use_solutions:
            results = self._hands.process(rgb_image)
            if not results.multi_hand_landmarks:
                return None
            lm_list = results.multi_hand_landmarks[0].landmark
            return [(lm.x, lm.y, lm.z) for lm in lm_list]

        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_image)
        result = self._landmarker.detect(mp_image)
        if not result.hand_landmarks:
            return None
        lm_list = result.hand_landmarks[0]
        return [(lm.x, lm.y, lm.z) for lm in lm_list]

    def close(self) -> None:
        if self._hands is not None:
            self._hands.close()
        if self._landmarker is not None:
            self._landmarker.close()


def build_column_names() -> List[str]:
    cols = ["class_id", "bangla_char", "split", "image_path"]
    for idx in range(21):
        cols.extend([f"lm_{idx}_x", f"lm_{idx}_y", f"lm_{idx}_z"])
    return cols


def main() -> None:
    ml_dir = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Extract MediaPipe 21-point landmarks from BDSL49 Recognition images."
    )
    parser.add_argument(
        "--dataset-dir",
        type=Path,
        default=Path(DEFAULT_DATASET_ROOT),
        help="Path to extracted BDSL49 dataset directory containing Recognition folders.",
    )
    parser.add_argument(
        "--output-csv",
        type=Path,
        default=ml_dir / "datasets" / "bdsl49_landmarks.csv",
        help="Output CSV file path.",
    )
    parser.add_argument(
        "--model-path",
        type=Path,
        default=ml_dir / "models" / "hand_landmarker.task",
        help="Path to MediaPipe hand_landmarker.task (used when mp.solutions is unavailable).",
    )
    parser.add_argument(
        "--min-confidence",
        type=float,
        default=0.45,
        help="Minimum MediaPipe hand detection confidence.",
    )
    parser.add_argument(
        "--include-special",
        action="store_true",
        help="Include BDSL49 special classes 46 (_্) and 47 (space). Digits (0-9) are always skipped.",
    )
    parser.add_argument(
        "--mirror-augment",
        action="store_true",
        help="Also extract horizontally flipped images for extra robustness.",
    )
    args = parser.parse_args()

    if not args.dataset_dir.exists():
        raise FileNotFoundError(
            f"Dataset directory not found: {args.dataset_dir}\n"
            "Pass --dataset-dir pointing to your BDSL49 root folder."
        )

    records = discover_image_records(args.dataset_dir, include_special=args.include_special)
    if not records:
        raise RuntimeError(
            f"No BDSL49 Recognition letter images found under {args.dataset_dir}."
        )

    print(
        f"Discovered {len(records)} images across "
        f"{len({r[0] for r in records})} BDSL49 letter classes (digits skipped)."
    )

    extractor = LandmarkExtractor(
        min_confidence=args.min_confidence,
        model_path=args.model_path,
    )

    rows: List[List[object]] = []
    skipped_no_hand = 0

    try:
        for class_id, bangla_char, split, img_path in tqdm(
            records, desc="Extracting MediaPipe landmarks", unit="img"
        ):
            # cv2.imdecode handles Unicode file paths reliably on Windows
            raw_bytes = np.fromfile(str(img_path), dtype=np.uint8)
            bgr = cv2.imdecode(raw_bytes, cv2.IMREAD_COLOR)
            if bgr is None:
                skipped_no_hand += 1
                continue

            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            landmarks = extractor.extract(rgb)
            if landmarks is None or len(landmarks) != 21:
                skipped_no_hand += 1
                continue

            norm = normalize_landmarks(landmarks)
            rows.append([class_id, bangla_char, split, str(img_path), *norm])

            if args.mirror_augment and split == "train":
                flipped_rgb = cv2.flip(rgb, 1)
                flipped_lm = extractor.extract(flipped_rgb)
                if flipped_lm is not None and len(flipped_lm) == 21:
                    flipped_norm = normalize_landmarks(flipped_lm)
                    rows.append(
                        [class_id, bangla_char, split, f"{img_path}#mirror", *flipped_norm]
                    )
    finally:
        extractor.close()

    args.output_csv.parent.mkdir(parents=True, exist_ok=True)
    df = pd.DataFrame(rows, columns=build_column_names())
    df.to_csv(args.output_csv, index=False, encoding="utf-8")

    print(f"\nSaved {len(df)} landmark samples to: {args.output_csv}")
    print(f"Skipped {skipped_no_hand} images where no hand was detected.")
    print("Samples per split:")
    print(df["split"].value_counts().to_string())


if __name__ == "__main__":
    main()
