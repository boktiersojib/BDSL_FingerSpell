"""
Train a compact 1D-CNN + BiGRU classifier on `ml-pipeline/datasets/bdslw60_landmarks.npz`
for real-time Bangla Sign Language whole-word recognition (60 dynamic words).

Key design choices:
  - Signer-independent split holding out 3 full 60/60-class signers:
      * Validation signer: U4  (591 trials, 60/60 classes)
      * Test signers:      U8 + U15 (1,290 trials, 60/60 classes)
      * Training signers:  remaining 15 signers (7,205 trials, 60/60 classes)
  - Input features (shape: [32, 254]):
      * [0:126]   Normalized two-hand 3D landmark positions [Left(63), Right(63)]
      * [126:252] Masked frame-to-frame velocity deltas, scaled by train-set `vel_scale`
                  (zeroed whenever either adjacent frame lacks that hand to avoid spikes)
      * [252:254] Binary hand_mask flags [left_present, right_present]
  - TF.js 4.x compatible Sequential architecture:
      * GRU uses `reset_after=False` because @tensorflow/tfjs@4.22.0 GRUCell does not
        support `reset_after=True`.
  - Saves:
      * `ml-pipeline/models/bdslw60_model.keras`
      * `ml-pipeline/models/bdslw60_feature_config.json`
      * `ml-pipeline/models/bdslw60_eval_summary.json`

Usage:
  python ml-pipeline/scripts/train_bdslw60_model.py
"""

from __future__ import annotations

import argparse
import json
import os
import time
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
import tensorflow as tf
from sklearn.metrics import classification_report
from sklearn.utils.class_weight import compute_class_weight

DEFAULT_VAL_SIGNERS = ("U4",)
DEFAULT_TEST_SIGNERS = ("U8", "U15")


def compute_velocity_features(positions: np.ndarray, hand_mask: np.ndarray) -> np.ndarray:
    """
    Compute masked frame-to-frame velocity deltas for `(N, T, 126)` positions
    given `(N, T, 2)` boolean hand presence mask.

    Velocity for hand slot `h` at time `t` is:
      - 0 when t == 0
      - 0 when hand `h` is missing at frame `t` OR frame `t-1`
      - positions[t] - positions[t-1] otherwise
    """
    vel = np.zeros_like(positions, dtype=np.float32)
    diff = positions[:, 1:, :] - positions[:, :-1, :]
    pair_valid = hand_mask[:, 1:, :] & hand_mask[:, :-1, :]  # (N, T-1, 2)

    vel[:, 1:, :63] = np.where(pair_valid[:, :, 0:1], diff[:, :, :63], 0.0)
    vel[:, 1:, 63:] = np.where(pair_valid[:, :, 1:2], diff[:, :, 63:], 0.0)
    return vel


def compute_velocity_scale(train_positions: np.ndarray, train_mask: np.ndarray) -> float:
    """Compute scalar velocity scale factor from valid training-set deltas only."""
    vel = compute_velocity_features(train_positions, train_mask)
    pair_valid = train_mask[:, 1:, :] & train_mask[:, :-1, :]
    valid_vals: List[np.ndarray] = []

    if np.any(pair_valid[:, :, 0]):
        valid_vals.append(vel[:, 1:, :63][pair_valid[:, :, 0]].reshape(-1))
    if np.any(pair_valid[:, :, 1]):
        valid_vals.append(vel[:, 1:, 63:][pair_valid[:, :, 1]].reshape(-1))

    if not valid_vals:
        return 1.0

    all_deltas = np.concatenate(valid_vals, axis=0)
    std = float(np.std(all_deltas))
    if std < 1e-6:
        return 1.0
    # Scale velocity std to ~0.20 (matching position coordinate std ~0.21)
    return float(np.clip(0.20 / std, 0.5, 20.0))


def build_features(
    positions: np.ndarray, hand_mask: np.ndarray, vel_scale: float
) -> np.ndarray:
    """Assemble final `(N, T, 254)` tensor: [pos(126), vel*vel_scale(126), mask(2)]."""
    pos_clean = positions.astype(np.float32, copy=True)
    pos_clean[:, :, :63] = np.where(hand_mask[:, :, 0:1], pos_clean[:, :, :63], 0.0)
    pos_clean[:, :, 63:] = np.where(hand_mask[:, :, 1:2], pos_clean[:, :, 63:], 0.0)

    vel = compute_velocity_features(pos_clean, hand_mask) * np.float32(vel_scale)
    mask_f = hand_mask.astype(np.float32)
    return np.concatenate([pos_clean, vel, mask_f], axis=-1).astype(np.float32)


def temporal_crop_resample(
    seq_pos: np.ndarray, seq_mask: np.ndarray, rng: np.random.Generator
) -> Tuple[np.ndarray, np.ndarray]:
    """Mildly trim 0-3 frames from start/end and linearly resample back to T."""
    T = seq_pos.shape[0]
    trim_start = int(rng.integers(0, 3))
    trim_end = int(rng.integers(0, 3))
    s = trim_start
    e = T - trim_end
    if e - s < max(8, T // 2):
        return seq_pos, seq_mask

    src_x = np.linspace(0.0, 1.0, e - s)
    dst_x = np.linspace(0.0, 1.0, T)
    nearest = np.clip(np.round(dst_x * (e - s - 1)).astype(np.int32), 0, e - s - 1) + s

    out_pos = np.zeros_like(seq_pos, dtype=np.float32)
    out_mask = np.zeros_like(seq_mask, dtype=np.bool_)

    for h in range(2):
        sl = slice(h * 63, (h + 1) * 63)
        sub_mask = seq_mask[s:e, h]
        if not np.any(sub_mask):
            continue
        active = seq_mask[nearest, h]
        out_mask[:, h] = active
        vp = np.flatnonzero(sub_mask)
        if vp.size == 1:
            out_pos[active, sl] = seq_pos[s + vp[0], sl]
        else:
            vx = src_x[vp]
            vy = seq_pos[s + vp, sl]
            for d in range(63):
                vals = np.interp(dst_x, vx, vy[:, d])
                out_pos[active, h * 63 + d] = vals[active]
    return out_pos, out_mask


def augment_training_sequences(
    X_pos: np.ndarray,
    hand_mask: np.ndarray,
    y: np.ndarray,
    factor: int = 2,
    seed: int = 42,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Generate realistic sequence augmentations on the training set only:
      - Mild 2D in-plane rotation (±12 deg)
      - Scale jitter (0.90..1.10) + tiny translation shift (±0.04)
      - Small Gaussian landmark jitter (std=0.012 on valid hands only)
      - Mild random start/end temporal crop+resample
    """
    if factor <= 0:
        return X_pos, hand_mask, y

    rng = np.random.default_rng(seed)
    N, T, _ = X_pos.shape

    pos_list = [X_pos.astype(np.float32)]
    mask_list = [hand_mask.astype(np.bool_)]
    y_list = [y.astype(np.int32)]

    for _ in range(factor):
        aug_pos = X_pos.astype(np.float32, copy=True)
        aug_mask = hand_mask.astype(np.bool_, copy=True)

        # Spatial transforms vectorized across all samples
        pts = aug_pos.reshape(N, T, 2, 21, 3)
        angles = rng.uniform(-0.21, 0.21, size=(N, 1, 1, 1)).astype(np.float32)
        cos_a = np.cos(angles)
        sin_a = np.sin(angles)

        px = pts[:, :, :, :, 0]
        py = pts[:, :, :, :, 1]
        pts[:, :, :, :, 0] = px * cos_a - py * sin_a
        pts[:, :, :, :, 1] = px * sin_a + py * cos_a

        scales = rng.uniform(0.90, 1.10, size=(N, 1, 1, 1, 1)).astype(np.float32)
        shifts = rng.uniform(-0.04, 0.04, size=(N, 1, 1, 1, 2)).astype(np.float32)
        pts = pts * scales
        pts[:, :, :, :, :2] = pts[:, :, :, :, :2] + shifts

        noise = rng.normal(0.0, 0.012, size=pts.shape).astype(np.float32)
        pts = pts + noise

        # Re-zero absent hand slots strictly
        pts[~aug_mask] = 0.0
        aug_pos = pts.reshape(N, T, 126)

        # Apply mild temporal crop+resample to ~50% of augmented samples
        crop_flags = rng.random(N) < 0.5
        for i in np.flatnonzero(crop_flags):
            aug_pos[i], aug_mask[i] = temporal_crop_resample(aug_pos[i], aug_mask[i], rng)

        pos_list.append(aug_pos)
        mask_list.append(aug_mask)
        y_list.append(y.astype(np.int32))

    return (
        np.concatenate(pos_list, axis=0),
        np.concatenate(mask_list, axis=0),
        np.concatenate(y_list, axis=0),
    )


def build_cnn_bigru_model(
    seq_len: int, num_features: int, num_classes: int, learning_rate: float = 1e-3
) -> tf.keras.Model:
    """
    Compact 1D-CNN + BiGRU Sequential classifier tailored for real-time
    @tensorflow/tfjs@4.22.0 inference (`reset_after=False` on GRU!).
    """
    model = tf.keras.Sequential(
        [
            tf.keras.layers.InputLayer(shape=(seq_len, num_features), name="seq_input"),
            tf.keras.layers.Conv1D(
                filters=96,
                kernel_size=3,
                padding="same",
                activation="relu",
                name="conv1d_1",
            ),
            tf.keras.layers.BatchNormalization(name="bn_1"),
            tf.keras.layers.MaxPooling1D(pool_size=2, name="pool_1"),
            tf.keras.layers.Dropout(0.25, name="drop_1"),
            tf.keras.layers.Conv1D(
                filters=128,
                kernel_size=3,
                padding="same",
                activation="relu",
                name="conv1d_2",
            ),
            tf.keras.layers.BatchNormalization(name="bn_2"),
            tf.keras.layers.Dropout(0.25, name="drop_2"),
            tf.keras.layers.Bidirectional(
                tf.keras.layers.GRU(
                    units=96,
                    activation="tanh",
                    recurrent_activation="sigmoid",
                    use_bias=True,
                    return_sequences=False,
                    reset_after=False,
                    name="gru_1",
                ),
                merge_mode="concat",
                name="bigru_1",
            ),
            tf.keras.layers.Dense(128, activation="relu", name="dense_1"),
            tf.keras.layers.BatchNormalization(name="bn_3"),
            tf.keras.layers.Dropout(0.35, name="drop_3"),
            tf.keras.layers.Dense(
                num_classes, activation="softmax", name="bdslw60_probs"
            ),
        ],
        name="bdslw60_cnn_bigru",
    )

    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=learning_rate),
        loss=tf.keras.losses.CategoricalCrossentropy(label_smoothing=0.05),
        metrics=[
            "accuracy",
            tf.keras.metrics.TopKCategoricalAccuracy(k=5, name="top5_acc"),
        ],
    )
    return model


def topk_accuracy(probs: np.ndarray, y_true: np.ndarray, k: int = 5) -> float:
    topk = np.argpartition(probs, -k, axis=1)[:, -k:]
    hits = np.any(topk == y_true[:, None], axis=1)
    return float(np.mean(hits))


def main() -> None:
    ml_dir = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Train compact 1D-CNN + BiGRU model on BdSLW60 landmark sequences."
    )
    parser.add_argument(
        "--npz-path",
        type=Path,
        default=ml_dir / "datasets" / "bdslw60_landmarks.npz",
        help="Path to extracted BdSLW60 .npz dataset.",
    )
    parser.add_argument(
        "--labels-path",
        type=Path,
        default=ml_dir / "datasets" / "class_labels.json",
        help="Path to class_labels.json.",
    )
    parser.add_argument(
        "--model-path",
        type=Path,
        default=ml_dir / "models" / "bdslw60_model.keras",
        help="Output path for trained Keras model.",
    )
    parser.add_argument(
        "--config-path",
        type=Path,
        default=ml_dir / "models" / "bdslw60_feature_config.json",
        help="Output path for feature/normalization config JSON.",
    )
    parser.add_argument(
        "--eval-path",
        type=Path,
        default=ml_dir / "models" / "bdslw60_eval_summary.json",
        help="Output path for evaluation summary JSON.",
    )
    parser.add_argument("--val-signers", nargs="+", default=list(DEFAULT_VAL_SIGNERS))
    parser.add_argument("--test-signers", nargs="+", default=list(DEFAULT_TEST_SIGNERS))
    parser.add_argument("--epochs", type=int, default=65)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--augment-factor", type=int, default=2)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    os.environ["PYTHONHASHSEED"] = str(args.seed)
    np.random.seed(args.seed)
    tf.keras.utils.set_random_seed(args.seed)

    if not args.npz_path.is_file():
        raise FileNotFoundError(f"NPZ dataset not found: {args.npz_path}")
    if not args.labels_path.is_file():
        raise FileNotFoundError(f"Labels JSON not found: {args.labels_path}")

    t0 = time.perf_counter()
    data = np.load(args.npz_path, allow_pickle=False)
    X_pos = data["X"].astype(np.float32)  # (N, 32, 126)
    hand_mask = data["hand_mask"].astype(np.bool_)  # (N, 32, 2)
    y = data["y"].astype(np.int32)
    user_ids = data["user_ids"]
    seq_len = int(X_pos.shape[1])
    num_classes = int(data["num_classes"])

    labels_meta = json.loads(args.labels_path.read_text(encoding="utf-8"))
    target_names = [f"{item['wordLabel']}:{item['english']}" for item in labels_meta]

    val_set = set(args.val_signers)
    test_set = set(args.test_signers)
    overlap = val_set & test_set
    if overlap:
        raise ValueError(f"Val and test signers overlap: {overlap}")

    is_val = np.isin(user_ids, list(val_set))
    is_test = np.isin(user_ids, list(test_set))
    is_train = ~(is_val | is_test)

    train_pos, train_mask, y_train = X_pos[is_train], hand_mask[is_train], y[is_train]
    val_pos, val_mask, y_val = X_pos[is_val], hand_mask[is_val], y[is_val]
    test_pos, test_mask, y_test = X_pos[is_test], hand_mask[is_test], y[is_test]

    train_signers = sorted(set(user_ids[is_train].tolist()), key=lambda s: int(s[1:]))
    print(f"Signer-independent split (3 signers held out):")
    print(f"  Train ({len(train_signers)} signers {train_signers}): {len(y_train)} trials, {len(np.unique(y_train))}/{num_classes} classes")
    print(f"  Val   ({len(val_set)} signer  {sorted(val_set)}): {len(y_val)} trials, {len(np.unique(y_val))}/{num_classes} classes")
    print(f"  Test  ({len(test_set)} signers {sorted(test_set)}): {len(y_test)} trials, {len(np.unique(y_test))}/{num_classes} classes")

    # Compute velocity scale strictly from training set (zero leakage)
    vel_scale = compute_velocity_scale(train_pos, train_mask)
    print(f"Computed training-set vel_scale = {vel_scale:.4f}")

    # Augment training sequences ONLY, then build [pos, vel*vel_scale, mask]
    train_pos_aug, train_mask_aug, y_train_aug = augment_training_sequences(
        train_pos, train_mask, y_train, factor=args.augment_factor, seed=args.seed
    )
    X_train_feat = build_features(train_pos_aug, train_mask_aug, vel_scale)
    X_val_feat = build_features(val_pos, val_mask, vel_scale)
    X_test_feat = build_features(test_pos, test_mask, vel_scale)

    y_train_oh = tf.keras.utils.to_categorical(y_train_aug, num_classes=num_classes)
    y_val_oh = tf.keras.utils.to_categorical(y_val, num_classes=num_classes)
    y_test_oh = tf.keras.utils.to_categorical(y_test, num_classes=num_classes)

    cw_arr = compute_class_weight(
        class_weight="balanced", classes=np.arange(num_classes), y=y_train
    )
    class_weights = {i: float(w) for i, w in enumerate(cw_arr)}

    num_features = int(X_train_feat.shape[-1])
    print(
        f"Training features: {X_train_feat.shape} (base={len(y_train)}, aug_factor={args.augment_factor}) | "
        f"Val: {X_val_feat.shape} | Test: {X_test_feat.shape}"
    )

    model = build_cnn_bigru_model(
        seq_len=seq_len,
        num_features=num_features,
        num_classes=num_classes,
        learning_rate=args.lr,
    )
    model.summary()

    callbacks = [
        tf.keras.callbacks.EarlyStopping(
            monitor="val_accuracy",
            mode="max",
            patience=14,
            restore_best_weights=True,
            verbose=1,
        ),
        tf.keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss",
            mode="min",
            factor=0.5,
            patience=5,
            min_lr=1e-5,
            verbose=1,
        ),
    ]

    history = model.fit(
        X_train_feat,
        y_train_oh,
        validation_data=(X_val_feat, y_val_oh),
        epochs=args.epochs,
        batch_size=args.batch_size,
        class_weight=class_weights,
        callbacks=callbacks,
        verbose=2,
    )

    # Evaluate Val, Test, and Combined 3-Signer Held-Out
    val_loss, val_acc, val_top5 = model.evaluate(X_val_feat, y_val_oh, verbose=0)
    test_loss, test_acc, test_top5 = model.evaluate(X_test_feat, y_test_oh, verbose=0)

    test_probs = model.predict(X_test_feat, verbose=0)
    test_preds = np.argmax(test_probs, axis=1)

    val_probs = model.predict(X_val_feat, verbose=0)
    heldout_probs = np.concatenate([val_probs, test_probs], axis=0)
    heldout_y = np.concatenate([y_val, y_test], axis=0)
    heldout_acc = float(np.mean(np.argmax(heldout_probs, axis=1) == heldout_y))
    heldout_top5 = topk_accuracy(heldout_probs, heldout_y, k=5)

    per_signer: Dict[str, Dict[str, float]] = {}
    for s in sorted(val_set):
        m = user_ids[is_val] == s
        p = val_probs[m]
        per_signer[s] = {
            "split": "val",
            "trials": int(np.sum(m)),
            "top1_acc": float(np.mean(np.argmax(p, axis=1) == y_val[m])),
            "top5_acc": topk_accuracy(p, y_val[m], k=5),
        }
    for s in sorted(test_set):
        m = user_ids[is_test] == s
        p = test_probs[m]
        per_signer[s] = {
            "split": "test",
            "trials": int(np.sum(m)),
            "top1_acc": float(np.mean(np.argmax(p, axis=1) == y_test[m])),
            "top5_acc": topk_accuracy(p, y_test[m], k=5),
        }

    elapsed = time.perf_counter() - t0
    print("\n================ FINAL SIGNER-INDEPENDENT RESULTS ================")
    print(f"Training time: {elapsed / 60.0:.2f} min | Epochs run: {len(history.history['loss'])}")
    print(f"Val  ({sorted(val_set)}, n={len(y_val)}):  Top-1 = {val_acc * 100:.2f}% | Top-5 = {val_top5 * 100:.2f}% | Loss = {val_loss:.4f}")
    print(f"Test ({sorted(test_set)}, n={len(y_test)}): Top-1 = {test_acc * 100:.2f}% | Top-5 = {test_top5 * 100:.2f}% | Loss = {test_loss:.4f}")
    print(f"All 3 held-out signers (n={len(heldout_y)}): Top-1 = {heldout_acc * 100:.2f}% | Top-5 = {heldout_top5 * 100:.2f}%")
    print("Per-signer breakdown:")
    for s, info in per_signer.items():
        print(
            f"  {s} ({info['split']:4s}, n={info['trials']:3d}): "
            f"Top-1 = {info['top1_acc'] * 100:.2f}% | Top-5 = {info['top5_acc'] * 100:.2f}%"
        )

    report = classification_report(
        y_test, test_preds, target_names=target_names, zero_division=0, output_dict=True
    )
    print("\nMacro Avg F1 (test):", f"{report['macro avg']['f1-score']:.4f}")
    print("Weighted Avg F1 (test):", f"{report['weighted avg']['f1-score']:.4f}")

    # Save Keras model
    args.model_path.parent.mkdir(parents=True, exist_ok=True)
    model.save(args.model_path)
    print(f"\nSaved Keras model to: {args.model_path}")

    # Save frontend feature/normalization config
    feature_config = {
        "modelName": "bdslw60_cnn_bigru",
        "numClasses": num_classes,
        "seqLen": seq_len,
        "numFeatures": num_features,
        "inputShape": [seq_len, num_features],
        "handOrder": ["left", "right"],
        "landmarksPerHand": 21,
        "coordsPerLandmark": 3,
        "featureLayout": {
            "positions": {"start": 0, "end": 126, "left": [0, 63], "right": [63, 126]},
            "velocities": {"start": 126, "end": 252, "left": [126, 189], "right": [189, 252]},
            "handMask": {"start": 252, "end": 254, "left": 252, "right": 253},
        },
        "normalization": {
            "method": "trial_level_centroid_max_dist",
            "minScale": 1e-4,
            "absentHandValue": 0.0,
            "velocityScale": vel_scale,
            "velocityZeroWhenAdjacentMissing": True,
        },
        "split": {
            "type": "signer_independent",
            "trainSigners": train_signers,
            "valSigners": sorted(val_set),
            "testSigners": sorted(test_set),
        },
    }
    args.config_path.parent.mkdir(parents=True, exist_ok=True)
    args.config_path.write_text(
        json.dumps(feature_config, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Saved feature config to: {args.config_path}")

    eval_summary = {
        "trainTrials": int(len(y_train)),
        "trainAugmentedTrials": int(len(y_train_aug)),
        "valTrials": int(len(y_val)),
        "testTrials": int(len(y_test)),
        "epochsRun": int(len(history.history["loss"])),
        "bestValEpoch": int(np.argmax(history.history["val_accuracy"]) + 1),
        "trainTimeMinutes": round(elapsed / 60.0, 2),
        "totalParams": int(model.count_params()),
        "metrics": {
            "val": {"loss": float(val_loss), "top1_acc": float(val_acc), "top5_acc": float(val_top5)},
            "test": {
                "loss": float(test_loss),
                "top1_acc": float(test_acc),
                "top5_acc": float(test_top5),
                "macro_f1": float(report["macro avg"]["f1-score"]),
                "weighted_f1": float(report["weighted avg"]["f1-score"]),
            },
            "heldoutAll3": {"top1_acc": heldout_acc, "top5_acc": heldout_top5},
        },
        "perSigner": per_signer,
        "history": {
            k: [float(v) for v in vals] for k, vals in history.history.items()
        },
    }
    args.eval_path.parent.mkdir(parents=True, exist_ok=True)
    args.eval_path.write_text(
        json.dumps(eval_summary, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Saved eval summary to: {args.eval_path}")


if __name__ == "__main__":
    main()
