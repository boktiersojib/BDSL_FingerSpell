"""
Extract two-hand 21-point 3D landmark sequences from the BdSLW60 dynamic word
dataset using MediaPipe HandLandmarker (`hand_landmarker.task`).

Features:
  - Reads every `output1.json` under `ml-pipeline/rawdata/`.
  - Groups trials by video path so each `.mp4` is decoded once (automatically
    handles split clips like `U1W357F_{1,2,3}.mp4`, lateral view `FL`, and the
    9 videos where signers switched hands between LeftHand and RightHand).
  - Handles heterogeneous frame rates (15/24/30 fps) and trial durations by
    uniformly sampling/resampling each trial to a fixed sequence length `T`
    (default: 32 frames).
  - Uses MediaPipe `HandLandmarker` (`num_hands=2`) with `hand_landmarker.task`.
  - Preserves inter-hand geometry AND motion trajectory via trial-level
    translation + scale normalization across all detected hand landmarks in
    each trial (never wiping out wrist motion by per-frame wrist centering).
  - Linearly interpolates brief single-hand dropout gaps (<= max_interp_gap
    frames) while keeping genuinely absent hands zeroed.
  - Supports multiprocessing across CPU cores for fast extraction on 774 videos.
  - Outputs:
      1. `ml-pipeline/datasets/bdslw60_landmarks.npz`
      2. `ml-pipeline/datasets/class_labels.json`

Usage:
  python ml-pipeline/scripts/extract_bdslw60_landmarks.py
  python ml-pipeline/scripts/extract_bdslw60_landmarks.py --seq-len 32 --workers 6
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

os.environ.setdefault("MPLCONFIGDIR", str(Path(tempfile.gettempdir()) / "mpl_cache_bdsl"))

import cv2
import mediapipe as mp
import numpy as np

try:
    from tqdm import tqdm
except ImportError:  # pragma: no cover
    def tqdm(iterable, **_kwargs):
        return iterable


# Exact 60-word mapping from `ml-pipeline/rawdata/BdSLW60.pdf`
BDSLW60_CLASSES: List[Dict[str, object]] = [
    {"index": 0, "wordLabel": "W1", "bangla": "বাবা/আব্বা", "romanized": "Baba/Abba", "english": "Father"},
    {"index": 1, "wordLabel": "W2", "bangla": "আত্মীয়", "romanized": "Attio", "english": "Relatives"},
    {"index": 2, "wordLabel": "W3", "bangla": "ভাই", "romanized": "Bhai", "english": "Brother"},
    {"index": 3, "wordLabel": "W4", "bangla": "বোন", "romanized": "Bon", "english": "Sister"},
    {"index": 4, "wordLabel": "W5", "bangla": "বৌ", "romanized": "Bou", "english": "Wife"},
    {"index": 5, "wordLabel": "W6", "bangla": "চাচা", "romanized": "Chacha", "english": "Paternal Uncle"},
    {"index": 6, "wordLabel": "W7", "bangla": "চাচী", "romanized": "Chachi", "english": "Paternal Aunt"},
    {"index": 7, "wordLabel": "W8", "bangla": "দাদা/নানা", "romanized": "Dada/Nana", "english": "Grandfather"},
    {"index": 8, "wordLabel": "W9", "bangla": "দাদী/নানী", "romanized": "Dadi/Nani", "english": "Grandmother"},
    {"index": 9, "wordLabel": "W10", "bangla": "দায়িত্ব", "romanized": "Daeitto", "english": "Responsibility"},
    {"index": 10, "wordLabel": "W11", "bangla": "দেবর", "romanized": "Debor", "english": "Husband's Younger Brother (Brother-in-Law)"},
    {"index": 11, "wordLabel": "W12", "bangla": "দুলাভাই", "romanized": "Dulavai", "english": "Sister's Husband"},
    {"index": 12, "wordLabel": "W19", "bangla": "কন্যা", "romanized": "Konna", "english": "Daughter"},
    {"index": 13, "wordLabel": "W20", "bangla": "মা", "romanized": "Maa", "english": "Mother"},
    {"index": 14, "wordLabel": "W37", "bangla": "আম", "romanized": "Aam", "english": "Mango"},
    {"index": 15, "wordLabel": "W38", "bangla": "আলু", "romanized": "Alu", "english": "Potato"},
    {"index": 16, "wordLabel": "W39", "bangla": "আনারস", "romanized": "Anaros", "english": "Pineapple"},
    {"index": 17, "wordLabel": "W40", "bangla": "আঙ্গুর", "romanized": "Angur", "english": "Grapes"},
    {"index": 18, "wordLabel": "W41", "bangla": "আপেল", "romanized": "Aaple", "english": "Apple"},
    {"index": 19, "wordLabel": "W42", "bangla": "বিস্কুট", "romanized": "Biscuts", "english": "Biscuits"},
    {"index": 20, "wordLabel": "W43", "bangla": "বরই", "romanized": "Boroi", "english": "Jujube/Chinese Date"},
    {"index": 21, "wordLabel": "W44", "bangla": "কেক", "romanized": "Cake", "english": "Cake"},
    {"index": 22, "wordLabel": "W45", "bangla": "চা", "romanized": "Cha", "english": "Tea"},
    {"index": 23, "wordLabel": "W46", "bangla": "চাল", "romanized": "Chal", "english": "Rice"},
    {"index": 24, "wordLabel": "W47", "bangla": "চিনি", "romanized": "Chini", "english": "Sugar"},
    {"index": 25, "wordLabel": "W48", "bangla": "চিপস", "romanized": "Chips", "english": "Chips"},
    {"index": 26, "wordLabel": "W49", "bangla": "চকলেট", "romanized": "Choclate", "english": "Chocolate"},
    {"index": 27, "wordLabel": "W50", "bangla": "ডাল", "romanized": "Dal", "english": "Lentils"},
    {"index": 28, "wordLabel": "W91", "bangla": "বোতাম", "romanized": "Bottam", "english": "Button"},
    {"index": 29, "wordLabel": "W92", "bangla": "টুপি", "romanized": "Tupi", "english": "Cap"},
    {"index": 30, "wordLabel": "W93", "bangla": "চাদর", "romanized": "Chadar", "english": "Shawl"},
    {"index": 31, "wordLabel": "W94", "bangla": "চিরুনি", "romanized": "Chiruni", "english": "Comb"},
    {"index": 32, "wordLabel": "W95", "bangla": "চশমা", "romanized": "Chosma", "english": "Spectacles"},
    {"index": 33, "wordLabel": "W96", "bangla": "চুড়ি", "romanized": "Churi", "english": "Bangles"},
    {"index": 34, "wordLabel": "W97", "bangla": "ক্লিপ", "romanized": "Clip", "english": "Clip"},
    {"index": 35, "wordLabel": "W98", "bangla": "ক্রিম", "romanized": "Cream", "english": "Cream"},
    {"index": 36, "wordLabel": "W99", "bangla": "তথ্য", "romanized": "Tattha", "english": "Data"},
    {"index": 37, "wordLabel": "W100", "bangla": "দেনাদার", "romanized": "Denadar", "english": "Indebted"},
    {"index": 38, "wordLabel": "W111", "bangla": "জমজ", "romanized": "Jomoj", "english": "Twin baby"},
    {"index": 39, "wordLabel": "W112", "bangla": "জুতা", "romanized": "Juta", "english": "Shoe"},
    {"index": 40, "wordLabel": "W211", "bangla": "টুথপেস্ট", "romanized": "Toothpaste", "english": "Toothpaste"},
    {"index": 41, "wordLabel": "W212", "bangla": "টিশার্ট", "romanized": "Tshirt", "english": "T-shirt"},
    {"index": 42, "wordLabel": "W213", "bangla": "টিউবলাইট", "romanized": "Tubelight", "english": "Tubelight"},
    {"index": 43, "wordLabel": "W214", "bangla": "টিভি", "romanized": "TV", "english": "Television"},
    {"index": 44, "wordLabel": "W215", "bangla": "এসি", "romanized": "AC", "english": "Air-conditioner"},
    {"index": 45, "wordLabel": "W216", "bangla": "অ্যাপার্টমেন্ট", "romanized": "Apartment", "english": "Apartment"},
    {"index": 46, "wordLabel": "W217", "bangla": "অডিও ক্যাসেট", "romanized": "Audio Cassette", "english": "Audio Cassette"},
    {"index": 47, "wordLabel": "W218", "bangla": "আয়না", "romanized": "Ayna", "english": "Looking Mirror"},
    {"index": 48, "wordLabel": "W219", "bangla": "বালতি", "romanized": "Balti", "english": "Water Bucket"},
    {"index": 49, "wordLabel": "W220", "bangla": "বালু", "romanized": "Balu", "english": "Sand"},
    {"index": 50, "wordLabel": "W351", "bangla": "এইডস", "romanized": "AIDS", "english": "AIDS"},
    {"index": 51, "wordLabel": "W352", "bangla": "বাত", "romanized": "Baat", "english": "Arthritis"},
    {"index": 52, "wordLabel": "W353", "bangla": "ব্যান্ডেজ", "romanized": "Baandej", "english": "Bandage"},
    {"index": 53, "wordLabel": "W354", "bangla": "ক্যাপসুল", "romanized": "Capsule", "english": "Capsule"},
    {"index": 54, "wordLabel": "W355", "bangla": "চিকিৎসা", "romanized": "Chikissha", "english": "Treatment"},
    {"index": 55, "wordLabel": "W356", "bangla": "চোখ ওঠা", "romanized": "Chokh Utha", "english": "Conjunctivitis"},
    {"index": 56, "wordLabel": "W357", "bangla": "ডেঙ্গু", "romanized": "Dengue", "english": "Dengue"},
    {"index": 57, "wordLabel": "W358", "bangla": "ডক্টর", "romanized": "Doctor", "english": "Doctor"},
    {"index": 58, "wordLabel": "W359", "bangla": "দংশন", "romanized": "Dongson", "english": "Bite"},
    {"index": 59, "wordLabel": "W360", "bangla": "দুর্বল", "romanized": "Durbol", "english": "Weak"},
]

WORD_TO_INDEX: Dict[str, int] = {str(c["wordLabel"]): int(c["index"]) for c in BDSLW60_CLASSES}


@dataclass(frozen=True)
class TrialSpec:
    word_label: str
    class_index: int
    user_id: str
    orientation: str
    view: str
    session: str
    fps: float
    trial_key: str
    start_frame: int
    end_frame: int
    video_name: str


def discover_video_trials(rawdata_dir: Path) -> Tuple[Dict[Path, List[TrialSpec]], int, int]:
    """
    Parse every `output1.json` under `rawdata_dir` and group valid trials by
    their resolved `.mp4` path.

    Returns:
      (video_to_trials, missing_video_count, bad_trial_count)
    """
    # Build quick lookup: (folder_name, stem) -> Path
    mp4_lookup: Dict[Tuple[str, str], Path] = {}
    for mp4_path in sorted(rawdata_dir.rglob("*.mp4")):
        mp4_lookup[(mp4_path.parent.name, mp4_path.stem)] = mp4_path

    video_to_trials: Dict[Path, List[TrialSpec]] = {}
    missing_videos = 0
    bad_trials = 0

    for json_path in sorted(rawdata_dir.rglob("output1.json")):
        folder_name = json_path.parent.name
        data = json.loads(json_path.read_text(encoding="utf-8"))

        for word_label, users_dict in data.items():
            if word_label not in WORD_TO_INDEX:
                continue
            class_index = WORD_TO_INDEX[word_label]

            for user_id, orientations_dict in users_dict.items():
                if not isinstance(orientations_dict, dict):
                    continue
                for orientation, files_dict in orientations_dict.items():
                    if not isinstance(files_dict, dict):
                        continue
                    for file_key, entry in files_dict.items():
                        if not isinstance(entry, dict):
                            continue
                        file_name = str(entry.get("FileName") or file_key).strip()
                        mp4_path = mp4_lookup.get((folder_name, file_name))
                        if mp4_path is None:
                            missing_videos += 1
                            continue

                        raw_fps = entry.get("FrameRate", 30)
                        try:
                            fps = float(raw_fps)
                            if fps <= 0:
                                fps = 30.0
                        except (TypeError, ValueError):
                            fps = 30.0

                        view = str(entry.get("View") or "Front").strip()
                        session = str(entry.get("Session") or "").strip()
                        trials_dict = entry.get("trials")
                        if not isinstance(trials_dict, dict):
                            continue

                        for trial_key, bounds in trials_dict.items():
                            if not isinstance(bounds, dict):
                                bad_trials += 1
                                continue
                            s_val = bounds.get("starting")
                            e_val = bounds.get("ending")
                            try:
                                start_f = int(s_val)
                                end_f = int(e_val)
                            except (TypeError, ValueError):
                                bad_trials += 1
                                continue
                            if end_f <= start_f:
                                bad_trials += 1
                                continue

                            spec = TrialSpec(
                                word_label=word_label,
                                class_index=class_index,
                                user_id=str(user_id),
                                orientation=str(orientation),
                                view=view,
                                session=session,
                                fps=fps,
                                trial_key=str(trial_key),
                                start_frame=start_f,
                                end_frame=end_f,
                                video_name=f"{folder_name}/{mp4_path.name}",
                            )
                            video_to_trials.setdefault(mp4_path, []).append(spec)

    return video_to_trials, missing_videos, bad_trials


def sample_frame_indices(start_frame: int, end_frame: int, seq_len: int) -> np.ndarray:
    """
    Pick up to `seq_len` evenly spaced integer frame indices across
    `[start_frame, end_frame]` inclusive.
    If the trial is longer than `seq_len`, sample `seq_len` frames directly
    to avoid decoding redundant frames. If shorter or equal, return all frames
    and resample smoothly after landmark extraction.
    """
    length = end_frame - start_frame + 1
    if length <= seq_len:
        return np.arange(start_frame, end_frame + 1, dtype=np.int32)
    return np.round(np.linspace(start_frame, end_frame, seq_len)).astype(np.int32)


def interpolate_short_gaps(coords: np.ndarray, present: np.ndarray, max_gap: int) -> Tuple[np.ndarray, np.ndarray]:
    """
    Linearly interpolate brief missing-hand dropouts (length <= max_gap)
    between valid detections for a single hand slot.

    coords:  (L, 63) float32
    present: (L,) bool
    """
    valid_idx = np.flatnonzero(present)
    if valid_idx.size < 2 or max_gap <= 0:
        return coords, present

    out_coords = coords.copy()
    out_present = present.copy()

    for i in range(valid_idx.size - 1):
        a = int(valid_idx[i])
        b = int(valid_idx[i + 1])
        gap = b - a - 1
        if 0 < gap <= max_gap:
            for k in range(1, gap + 1):
                alpha = k / (gap + 1)
                out_coords[a + k] = (1.0 - alpha) * coords[a] + alpha * coords[b]
                out_present[a + k] = True

    return out_coords, out_present


def resample_sequence(
    coords: np.ndarray, mask: np.ndarray, seq_len: int
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Resample a trial sequence `(L, 126)` and hand mask `(L, 2)` to `(seq_len, 126)`
    and `(seq_len, 2)`.
      - When L == seq_len: return as-is.
      - When L == 1: repeat frame.
      - When L != seq_len: linear interpolation for detected hands; nearest-neighbor
        for mask (zeroing frames whose nearest valid hand is absent so absent hands
        never bleed non-zero interpolation artifacts across the sequence).
    """
    L = coords.shape[0]
    if L == seq_len:
        return coords.astype(np.float32, copy=False), mask.astype(np.bool_, copy=False)
    if L == 0:
        return np.zeros((seq_len, 126), dtype=np.float32), np.zeros((seq_len, 2), dtype=np.bool_)
    if L == 1:
        return (
            np.repeat(coords, seq_len, axis=0).astype(np.float32),
            np.repeat(mask, seq_len, axis=0).astype(np.bool_),
        )

    src_x = np.linspace(0.0, 1.0, L)
    dst_x = np.linspace(0.0, 1.0, seq_len)

    out_coords = np.zeros((seq_len, 126), dtype=np.float32)
    out_mask = np.zeros((seq_len, 2), dtype=np.bool_)

    for hand_idx in range(2):
        h_slice = slice(hand_idx * 63, (hand_idx + 1) * 63)
        h_mask = mask[:, hand_idx]
        if not np.any(h_mask):
            continue

        # Nearest-neighbor mask decides whether hand is active at each target step
        nearest_idx = np.clip(np.round(dst_x * (L - 1)).astype(np.int32), 0, L - 1)
        active = h_mask[nearest_idx]
        out_mask[:, hand_idx] = active

        valid_pos = np.flatnonzero(h_mask)
        if valid_pos.size == 1:
            out_coords[active, h_slice] = coords[valid_pos[0], h_slice]
        else:
            vx = src_x[valid_pos]
            vy = coords[valid_pos, h_slice]
            for dim in range(63):
                vals = np.interp(dst_x, vx, vy[:, dim])
                out_coords[active, hand_idx * 63 + dim] = vals[active]

    return out_coords, out_mask


def normalize_trial_sequence(coords: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """
    Trial-level translation + scale normalization across BOTH hands and ALL
    detected frames in the trial.

    Why trial-level instead of per-frame wrist centering?
      - Keeps 100% of wrist motion trajectory across time (essential for dynamic words).
      - Keeps 100% of inter-hand relative position (essential for 2-hand signs).
      - Still makes features translation- and scale-invariant across signers and
        camera distances.
    """
    pts = coords.reshape(-1, 2, 21, 3)
    valid_hands = mask  # (T, 2)
    if not np.any(valid_hands):
        return coords.astype(np.float32)

    valid_pts = pts[valid_hands]  # (K, 21, 3)
    flat_pts = valid_pts.reshape(-1, 3)
    center = flat_pts.mean(axis=0, keepdims=True)  # (1, 3)

    centered_flat = flat_pts - center
    dists = np.linalg.norm(centered_flat, axis=1)
    scale = float(max(np.max(dists), 1e-4))

    out = pts.copy()
    out[valid_hands] = (valid_pts - center) / scale
    # Guarantee absent hand slots stay exact zeros
    out[~valid_hands] = 0.0
    return out.reshape(-1, 126).astype(np.float32)


def assign_two_hands(result) -> Tuple[np.ndarray, np.ndarray]:
    """
    Convert a MediaPipe HandLandmarker result into:
      - frame_coords: (126,) float32 [Left(63), Right(63)]
      - frame_mask:   (2,)   bool    [has_left, has_right]
    """
    frame_coords = np.zeros(126, dtype=np.float32)
    frame_mask = np.zeros(2, dtype=np.bool_)

    if not result.hand_landmarks:
        return frame_coords, frame_mask

    candidates: List[Tuple[int, float, List[float]]] = []
    for idx, lm_list in enumerate(result.hand_landmarks):
        if len(lm_list) != 21:
            continue
        label = "Right"
        score = 0.5
        if result.handedness and idx < len(result.handedness) and result.handedness[idx]:
            cat = result.handedness[idx][0]
            label = str(cat.category_name or "Right")
            score = float(cat.score or 0.5)
        slot = 0 if label.lower().startswith("l") else 1
        flat = [v for lm in lm_list for v in (lm.x, lm.y, lm.z)]
        candidates.append((slot, score, flat))

    # Place highest-confidence detections first; if both get same slot, put
    # the lower-confidence one in the remaining free slot instead of dropping it.
    candidates.sort(key=lambda item: item[1], reverse=True)
    for slot, _score, flat in candidates[:2]:
        target = slot if not frame_mask[slot] else (1 - slot)
        if not frame_mask[target]:
            frame_coords[target * 63 : (target + 1) * 63] = flat
            frame_mask[target] = True

    return frame_coords, frame_mask


# ---------------------------------------------------------------------------
# Multiprocessing worker state
# ---------------------------------------------------------------------------
_WORKER_LANDMARKER = None
_WORKER_CFG: Dict[str, object] = {}


def _init_worker(
    model_path_str: str,
    min_confidence: float,
    seq_len: int,
    max_interp_gap: int,
    min_valid_ratio: float,
    max_frame_dim: int,
    delegate: str,
    cpu_threads: int,
    cache_dir_str: str,
) -> None:
    global _WORKER_LANDMARKER, _WORKER_CFG
    from mediapipe.tasks import python as mp_python
    from mediapipe.tasks.python import vision as mp_vision

    cv2.setNumThreads(1)

    def _build_landmarker(use_delegate: str):
        if use_delegate == "gpu":
            base_options = mp_python.BaseOptions(
                model_asset_path=model_path_str,
                delegate=mp_python.BaseOptions.Delegate.GPU,
            )
        elif use_delegate == "cpu":
            kw = {"delegate": mp_python.BaseOptions.Delegate.CPU}
            if cpu_threads > 0:
                kw["cpu_num_threads"] = cpu_threads
            base_options = mp_python.BaseOptions(model_asset_path=model_path_str, **kw)
        else:
            base_options = mp_python.BaseOptions(model_asset_path=model_path_str)

        options = mp_vision.HandLandmarkerOptions(
            base_options=base_options,
            running_mode=mp_vision.RunningMode.IMAGE,
            num_hands=2,
            min_hand_detection_confidence=min_confidence,
            min_hand_presence_confidence=min_confidence,
        )
        return mp_vision.HandLandmarker.create_from_options(options)

    try:
        _WORKER_LANDMARKER = _build_landmarker(delegate)
    except Exception:
        if delegate == "gpu":
            _WORKER_LANDMARKER = _build_landmarker("cpu")
        else:
            raise

    _WORKER_CFG = {
        "seq_len": seq_len,
        "max_interp_gap": max_interp_gap,
        "min_valid_ratio": min_valid_ratio,
        "max_frame_dim": max_frame_dim,
        "cache_dir": Path(cache_dir_str) if cache_dir_str else None,
    }


def _video_cache_path(cache_dir: Path, mp4_path_str: str) -> Path:
    digest = hashlib.sha1(mp4_path_str.encode("utf-8")).hexdigest()[:16]
    return cache_dir / f"{digest}.npz"


def _save_video_cache(cache_path: Path, samples: List[Dict[str, object]], skipped_no_hands: int, video_error: Optional[str]) -> None:
    tmp_path = cache_path.with_suffix(".tmp.npz")
    if samples:
        np.savez(
            tmp_path,
            X=np.stack([s["X"] for s in samples], axis=0).astype(np.float32),
            hand_mask=np.stack([s["mask"] for s in samples], axis=0).astype(np.bool_),
            y=np.array([s["y"] for s in samples], dtype=np.int32),
            word_labels=np.array([s["word_label"] for s in samples], dtype="U8"),
            user_ids=np.array([s["user_id"] for s in samples], dtype="U8"),
            orientations=np.array([s["orientation"] for s in samples], dtype="U16"),
            views=np.array([s["view"] for s in samples], dtype="U16"),
            sessions=np.array([s["session"] for s in samples], dtype="U16"),
            fps=np.array([s["fps"] for s in samples], dtype=np.float32),
            raw_lengths=np.array([s["raw_length"] for s in samples], dtype=np.int32),
            valid_frame_ratios=np.array([s["valid_frame_ratio"] for s in samples], dtype=np.float32),
            video_files=np.array([s["video_file"] for s in samples], dtype="U48"),
            skipped_no_hands=np.int32(skipped_no_hands),
            video_error=np.array([video_error or ""], dtype="U256"),
        )
    else:
        np.savez(
            tmp_path,
            empty=np.int32(1),
            skipped_no_hands=np.int32(skipped_no_hands),
            video_error=np.array([video_error or ""], dtype="U256"),
        )
    os.replace(tmp_path, cache_path)


def _load_video_cache(cache_path: Path) -> Dict[str, object]:
    with np.load(cache_path, allow_pickle=False) as d:
        skipped = int(d["skipped_no_hands"])
        err_str = str(d["video_error"][0]) if "video_error" in d.files else ""
        if "empty" in d.files:
            return {"samples": [], "skipped_no_hands": skipped, "video_error": err_str or None}
        samples: List[Dict[str, object]] = []
        n = int(d["y"].shape[0])
        for i in range(n):
            samples.append(
                {
                    "X": d["X"][i],
                    "mask": d["hand_mask"][i],
                    "y": int(d["y"][i]),
                    "word_label": str(d["word_labels"][i]),
                    "user_id": str(d["user_ids"][i]),
                    "orientation": str(d["orientations"][i]),
                    "view": str(d["views"][i]),
                    "session": str(d["sessions"][i]),
                    "fps": float(d["fps"][i]),
                    "raw_length": int(d["raw_lengths"][i]),
                    "valid_frame_ratio": float(d["valid_frame_ratios"][i]),
                    "video_file": str(d["video_files"][i]),
                }
            )
        return {"samples": samples, "skipped_no_hands": skipped, "video_error": err_str or None}


def _process_video(task: Tuple[str, List[TrialSpec]]) -> Dict[str, object]:
    """Decode one video sequentially and extract all trials belonging to it."""
    mp4_path_str, trials = task
    cache_dir: Optional[Path] = _WORKER_CFG.get("cache_dir")  # type: ignore[assignment]
    if cache_dir is not None:
        cp = _video_cache_path(cache_dir, mp4_path_str)
        if cp.is_file():
            return _load_video_cache(cp)

    seq_len = int(_WORKER_CFG["seq_len"])
    max_interp_gap = int(_WORKER_CFG["max_interp_gap"])
    min_valid_ratio = float(_WORKER_CFG["min_valid_ratio"])
    max_frame_dim = int(_WORKER_CFG["max_frame_dim"])

    cap = cv2.VideoCapture(mp4_path_str)
    if not cap.isOpened():
        if cache_dir is not None:
            _save_video_cache(_video_cache_path(cache_dir, mp4_path_str), [], len(trials), mp4_path_str)
        return {
            "samples": [],
            "skipped_no_hands": len(trials),
            "video_error": mp4_path_str,
        }

    reported_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    reported_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)

    # Plan exact sampled frame indices for each trial
    trial_frame_lists: List[np.ndarray] = []
    needed_frames: set[int] = set()
    for spec in trials:
        s = max(0, spec.start_frame)
        e = spec.end_frame
        if reported_frames > 0:
            e = min(e, reported_frames - 1)
            s = min(s, e)
        if e <= s:
            trial_frame_lists.append(np.array([], dtype=np.int32))
            continue
        idxs = sample_frame_indices(s, e, seq_len)
        trial_frame_lists.append(idxs)
        needed_frames.update(int(x) for x in idxs)

    frame_cache: Dict[int, Tuple[np.ndarray, np.ndarray]] = {}
    if needed_frames:
        sorted_targets = sorted(needed_frames)
        max_target = sorted_targets[-1]
        target_pos = 0
        next_target = sorted_targets[0]
        frame_idx = 0

        try:
            while frame_idx <= max_target:
                grabbed = cap.grab()
                if not grabbed:
                    break
                if frame_idx == next_target:
                    ok, bgr = cap.retrieve()
                    if ok and bgr is not None:
                        if max_frame_dim > 0:
                            h, w = bgr.shape[:2]
                            longest = max(h, w)
                            if longest > max_frame_dim:
                                scale = max_frame_dim / float(longest)
                                bgr = cv2.resize(
                                    bgr,
                                    (int(round(w * scale)), int(round(h * scale))),
                                    interpolation=cv2.INTER_AREA,
                                )
                        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
                        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
                        result = _WORKER_LANDMARKER.detect(mp_image)
                        frame_cache[frame_idx] = assign_two_hands(result)
                    target_pos += 1
                    if target_pos >= len(sorted_targets):
                        break
                    next_target = sorted_targets[target_pos]
                frame_idx += 1
        finally:
            cap.release()
    else:
        cap.release()

    samples: List[Dict[str, object]] = []
    skipped_no_hands = 0

    for spec, idxs in zip(trials, trial_frame_lists):
        if idxs.size == 0:
            skipped_no_hands += 1
            continue

        raw_len = spec.end_frame - spec.start_frame + 1
        L = idxs.size
        coords = np.zeros((L, 126), dtype=np.float32)
        mask = np.zeros((L, 2), dtype=np.bool_)

        for t, f_idx in enumerate(idxs):
            cached = frame_cache.get(int(f_idx))
            if cached is not None:
                coords[t] = cached[0]
                mask[t] = cached[1]

        any_hand = np.any(mask, axis=1)
        valid_ratio = float(np.mean(any_hand)) if L > 0 else 0.0
        if valid_ratio < min_valid_ratio:
            skipped_no_hands += 1
            continue

        # Smooth tiny single-hand flicker gaps (does NOT fill absent hands)
        for hand_idx in range(2):
            h_slice = slice(hand_idx * 63, (hand_idx + 1) * 63)
            coords[:, h_slice], mask[:, hand_idx] = interpolate_short_gaps(
                coords[:, h_slice], mask[:, hand_idx], max_gap=max_interp_gap
            )

        seq_coords, seq_mask = resample_sequence(coords, mask, seq_len=seq_len)
        norm_coords = normalize_trial_sequence(seq_coords, seq_mask)

        samples.append(
            {
                "X": norm_coords,
                "mask": seq_mask,
                "y": spec.class_index,
                "word_label": spec.word_label,
                "user_id": spec.user_id,
                "orientation": spec.orientation,
                "view": spec.view,
                "session": spec.session,
                "fps": reported_fps if reported_fps > 0 else spec.fps,
                "raw_length": raw_len,
                "valid_frame_ratio": valid_ratio,
                "video_file": spec.video_name,
            }
        )

    if cache_dir is not None:
        _save_video_cache(_video_cache_path(cache_dir, mp4_path_str), samples, skipped_no_hands, None)

    return {
        "samples": samples,
        "skipped_no_hands": skipped_no_hands,
        "video_error": None,
    }


def main() -> None:
    ml_dir = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Extract two-hand MediaPipe landmark sequences from BdSLW60 videos."
    )
    parser.add_argument(
        "--rawdata-dir",
        type=Path,
        default=ml_dir / "rawdata",
        help="Path to BdSLW60 rawdata folder containing W*-* subfolders.",
    )
    parser.add_argument(
        "--model-path",
        type=Path,
        default=ml_dir / "models" / "hand_landmarker.task",
        help="Path to MediaPipe hand_landmarker.task bundle.",
    )
    parser.add_argument(
        "--output-npz",
        type=Path,
        default=ml_dir / "datasets" / "bdslw60_landmarks.npz",
        help="Output .npz dataset path.",
    )
    parser.add_argument(
        "--output-labels",
        type=Path,
        default=ml_dir / "datasets" / "class_labels.json",
        help="Output class_labels.json mapping path.",
    )
    parser.add_argument(
        "--seq-len",
        type=int,
        default=32,
        help="Uniform number of time steps per trial sequence.",
    )
    parser.add_argument(
        "--min-confidence",
        type=float,
        default=0.35,
        help="Minimum MediaPipe hand detection/presence confidence.",
    )
    parser.add_argument(
        "--max-interp-gap",
        type=int,
        default=3,
        help="Maximum gap (in sampled frames) to linearly interpolate per hand.",
    )
    parser.add_argument(
        "--min-valid-ratio",
        type=float,
        default=0.15,
        help="Drop trials where fewer than this fraction of sampled frames detect a hand.",
    )
    parser.add_argument(
        "--max-frame-dim",
        type=int,
        default=640,
        help="Downscale video frames so max(H, W) <= this value before MediaPipe (0 = original).",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=2,
        help="Number of parallel worker processes (2-3 recommended for GPU, 4-6 with --cpu-threads 2 for CPU).",
    )
    parser.add_argument(
        "--delegate",
        choices=["gpu", "cpu", "default"],
        default="gpu",
        help="MediaPipe LiteRT delegate (gpu uses WebGPU and is ~7x faster than default CPU on Windows).",
    )
    parser.add_argument(
        "--cpu-threads",
        type=int,
        default=2,
        help="XNNPACK CPU threads per worker when --delegate cpu is selected.",
    )
    parser.add_argument(
        "--cache-dir",
        type=Path,
        default=None,
        help="Per-video checkpoint cache directory (defaults to datasets/_bdslw60_cache_<cfg>).",
    )
    parser.add_argument(
        "--no-cache",
        action="store_true",
        help="Disable per-video resumable checkpointing.",
    )
    parser.add_argument(
        "--keep-cache",
        action="store_true",
        help="Keep per-video cache files after final .npz is saved.",
    )
    parser.add_argument(
        "--max-videos",
        type=int,
        default=0,
        help="Optional limit for quick smoke tests (0 = process all videos).",
    )
    args = parser.parse_args()

    if not args.rawdata_dir.is_dir():
        raise FileNotFoundError(f"Rawdata directory not found: {args.rawdata_dir}")
    if not args.model_path.is_file():
        raise FileNotFoundError(f"MediaPipe task model not found: {args.model_path}")

    t0 = time.perf_counter()
    video_to_trials, missing_videos, bad_trials = discover_video_trials(args.rawdata_dir)
    # Process largest videos first to reduce tail stragglers
    tasks = sorted(video_to_trials.items(), key=lambda kv: (-len(kv[1]), str(kv[0])))
    if args.max_videos > 0:
        tasks = tasks[: args.max_videos]

    cache_dir: Optional[Path] = None
    if not args.no_cache:
        cfg_tag = f"T{args.seq_len}_c{args.min_confidence}_g{args.max_interp_gap}_r{args.min_valid_ratio}_d{args.max_frame_dim}"
        cache_dir = args.cache_dir or (args.output_npz.parent / f"_bdslw60_cache_{cfg_tag}")
        cache_dir.mkdir(parents=True, exist_ok=True)
    cache_dir_str = str(cache_dir) if cache_dir is not None else ""

    total_trials = sum(len(v) for _, v in tasks)
    cached_count = (
        sum(1 for p, _ in tasks if _video_cache_path(cache_dir, str(p)).is_file())
        if cache_dir is not None
        else 0
    )
    print(
        f"Discovered {len(tasks)} video files covering {total_trials} annotated trials "
        f"(cached: {cached_count}, missing videos: {missing_videos}, skipped malformed bounds: {bad_trials})."
    )
    print(
        f"Settings: seq_len={args.seq_len}, delegate={args.delegate}, cpu_threads={args.cpu_threads}, "
        f"workers={args.workers}, min_confidence={args.min_confidence}, max_frame_dim={args.max_frame_dim}, "
        f"model={args.model_path}"
    )

    all_samples: List[Dict[str, object]] = []
    skipped_no_hands = 0
    video_errors: List[str] = []

    init_args = (
        str(args.model_path),
        args.min_confidence,
        args.seq_len,
        args.max_interp_gap,
        args.min_valid_ratio,
        args.max_frame_dim,
        args.delegate,
        args.cpu_threads,
        cache_dir_str,
    )

    serial_tasks = [(str(p), trials) for p, trials in tasks]
    if args.workers <= 1:
        _init_worker(*init_args)
        try:
            for item in tqdm(serial_tasks, desc="Extracting BdSLW60 videos", unit="vid"):
                res = _process_video(item)
                all_samples.extend(res["samples"])
                skipped_no_hands += int(res["skipped_no_hands"])
                if res["video_error"]:
                    video_errors.append(str(res["video_error"]))
        finally:
            if _WORKER_LANDMARKER is not None:
                _WORKER_LANDMARKER.close()
    else:
        with ProcessPoolExecutor(
            max_workers=args.workers,
            initializer=_init_worker,
            initargs=init_args,
        ) as executor:
            futures = [executor.submit(_process_video, item) for item in serial_tasks]
            for fut in tqdm(
                as_completed(futures),
                total=len(futures),
                desc="Extracting BdSLW60 videos",
                unit="vid",
            ):
                res = fut.result()
                all_samples.extend(res["samples"])
                skipped_no_hands += int(res["skipped_no_hands"])
                if res["video_error"]:
                    video_errors.append(str(res["video_error"]))

    if not all_samples:
        raise RuntimeError("No valid trials extracted. Check video decoding and confidence threshold.")

    # Sort deterministically by (class_index, user_id, video_file)
    all_samples.sort(key=lambda s: (int(s["y"]), str(s["user_id"]), str(s["video_file"])))

    X = np.stack([s["X"] for s in all_samples], axis=0).astype(np.float32)  # (N, T, 126)
    hand_mask = np.stack([s["mask"] for s in all_samples], axis=0).astype(np.bool_)  # (N, T, 2)
    y = np.array([s["y"] for s in all_samples], dtype=np.int32)
    word_labels = np.array([s["word_label"] for s in all_samples], dtype="U8")
    user_ids = np.array([s["user_id"] for s in all_samples], dtype="U8")
    orientations = np.array([s["orientation"] for s in all_samples], dtype="U16")
    views = np.array([s["view"] for s in all_samples], dtype="U16")
    sessions = np.array([s["session"] for s in all_samples], dtype="U16")
    fps = np.array([s["fps"] for s in all_samples], dtype=np.float32)
    raw_lengths = np.array([s["raw_length"] for s in all_samples], dtype=np.int32)
    valid_frame_ratios = np.array([s["valid_frame_ratio"] for s in all_samples], dtype=np.float32)
    video_files = np.array([s["video_file"] for s in all_samples], dtype="U48")

    args.output_npz.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        args.output_npz,
        X=X,
        hand_mask=hand_mask,
        y=y,
        word_labels=word_labels,
        user_ids=user_ids,
        orientations=orientations,
        views=views,
        sessions=sessions,
        fps=fps,
        raw_lengths=raw_lengths,
        valid_frame_ratios=valid_frame_ratios,
        video_files=video_files,
        seq_len=np.int32(args.seq_len),
        num_classes=np.int32(len(BDSLW60_CLASSES)),
    )

    args.output_labels.parent.mkdir(parents=True, exist_ok=True)
    args.output_labels.write_text(
        json.dumps(BDSLW60_CLASSES, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    elapsed = time.perf_counter() - t0
    unique_classes, class_counts = np.unique(y, return_counts=True)
    two_hand_trials = int(np.sum(np.any(hand_mask[:, :, 0], axis=1) & np.any(hand_mask[:, :, 1], axis=1)))
    size_mb = args.output_npz.stat().st_size / (1024 * 1024)

    print(f"\nDone in {elapsed / 60.0:.2f} min ({elapsed:.1f}s).")
    print(f"Saved NPZ:    {args.output_npz} ({size_mb:.2f} MB)")
    print(f"Saved labels: {args.output_labels} ({len(BDSLW60_CLASSES)} classes)")
    print(f"X shape:      {X.shape} ({X.dtype}) | hand_mask: {hand_mask.shape}")
    print(f"Kept trials:  {len(y)} / {total_trials} (skipped low/no-hand: {skipped_no_hands})")
    print(f"Classes seen: {len(unique_classes)} / {len(BDSLW60_CLASSES)} (min={class_counts.min()}, max={class_counts.max()} trials/class)")
    print(f"Two-hand trials (both slots detected at least once): {two_hand_trials} ({100.0 * two_hand_trials / len(y):.1f}%)")
    print(f"Mean valid-frame ratio: {valid_frame_ratios.mean():.3f}")
    if video_errors:
        print(f"Video decode errors ({len(video_errors)}): {video_errors[:10]}")

    if cache_dir is not None and not args.keep_cache and not video_errors:
        shutil.rmtree(cache_dir, ignore_errors=True)
        print(f"Cleaned up temporary cache: {cache_dir}")


if __name__ == "__main__":
    main()
