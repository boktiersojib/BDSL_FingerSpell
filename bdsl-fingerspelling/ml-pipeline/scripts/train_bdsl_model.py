"""
Train a TensorFlow/Keras MLP classifier on `ml-pipeline/datasets/bdsl49_landmarks.csv` and save:
1. Trained Keras model (`bdsl_mlp_model.keras`) to `ml-pipeline/models/`
2. Ordered class metadata (`class_labels.json`) to `public/models/bdsl/`
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
import pandas as pd
import tensorflow as tf
from sklearn.metrics import classification_report
from sklearn.model_selection import train_test_split
from sklearn.utils.class_weight import compute_class_weight

ROMANIZED_MAP: Dict[int, str] = {
    0: "o (Shor-o)",
    1: "aa (Shor-a)",
    2: "i (Hroshwo-i)",
    3: "u (Hroshwo-u)",
    4: "e (E)",
    5: "o (O)",
    6: "ko",
    7: "kho",
    8: "go",
    9: "gho",
    10: "cho",
    11: "chho",
    12: "borgiyo-jo",
    13: "jho",
    14: "to (retroflex)",
    15: "tho (retroflex)",
    16: "do (retroflex)",
    17: "dho (retroflex)",
    18: "to (dental)",
    19: "tho (dental)",
    20: "do (dental)",
    21: "dho (dental)",
    22: "po",
    23: "pho",
    24: "bo",
    25: "bho",
    26: "mo",
    27: "ontostho-yo",
    28: "ro",
    29: "lo",
    30: "no",
    31: "so",
    32: "ho",
    33: "rro",
    34: "onushwar",
    35: "bishorgo",
    48: "niyo",
}


def feature_columns() -> List[str]:
    cols: List[str] = []
    for idx in range(21):
        cols.extend([f"lm_{idx}_x", f"lm_{idx}_y", f"lm_{idx}_z"])
    return cols


def augment_landmarks(
    x: np.ndarray, y: np.ndarray, factor: int = 2, seed: int = 42
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Generate realistic webcam-like perturbations (2D in-plane rotation, mild scale,
    and small Gaussian landmark jitter) to prevent overfitting to static photos.
    """
    if factor <= 0:
        return x, y

    rng = np.random.default_rng(seed)
    xs = [x]
    ys = [y]

    for _ in range(factor):
        pts = x.reshape(-1, 21, 3).copy()
        angles = rng.uniform(-0.18, 0.18, size=(pts.shape[0], 1))
        cos_a = np.cos(angles)
        sin_a = np.sin(angles)

        px = pts[:, :, 0]
        py = pts[:, :, 1]
        pts[:, :, 0] = px * cos_a - py * sin_a
        pts[:, :, 1] = px * sin_a + py * cos_a

        scales = rng.uniform(0.92, 1.08, size=(pts.shape[0], 1, 1))
        pts = pts * scales
        noise = rng.normal(0.0, 0.015, size=pts.shape)
        pts = pts + noise

        # Re-anchor wrist at exact origin (0, 0, 0)
        pts[:, 0, :] = 0.0
        xs.append(pts.reshape(-1, 63).astype(np.float32))
        ys.append(y.copy())

    return np.concatenate(xs, axis=0), np.concatenate(ys, axis=0)


def build_mlp_model(num_classes: int) -> tf.keras.Model:
    model = tf.keras.Sequential(
        [
            tf.keras.layers.InputLayer(input_shape=(63,), name="landmark_input"),
            tf.keras.layers.Dense(256, activation="relu"),
            tf.keras.layers.BatchNormalization(),
            tf.keras.layers.Dropout(0.30),
            tf.keras.layers.Dense(128, activation="relu"),
            tf.keras.layers.BatchNormalization(),
            tf.keras.layers.Dropout(0.25),
            tf.keras.layers.Dense(64, activation="relu"),
            tf.keras.layers.Dropout(0.15),
            tf.keras.layers.Dense(num_classes, activation="softmax", name="bdsl_probs"),
        ],
        name="bdsl49_mlp",
    )
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    return model


def main() -> None:
    ml_dir = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Train BDSL49 MLP classifier and save model + class labels."
    )
    parser.add_argument(
        "--csv-path",
        type=Path,
        default=ml_dir / "datasets" / "bdsl49_landmarks.csv",
        help="Path to landmark CSV created by extract_bdsl49_landmarks.py.",
    )
    parser.add_argument(
        "--model-dir",
        type=Path,
        default=ml_dir / "models",
        help="Target directory for saved Keras model.",
    )
    parser.add_argument(
        "--export-dir",
        type=Path,
        default=ml_dir.parent / "public" / "models" / "bdsl",
        help="Target directory for saved class_labels.json.",
    )
    parser.add_argument("--epochs", type=int, default=80)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--augment-factor", type=int, default=2)
    args = parser.parse_args()

    if not args.csv_path.is_file():
        raise FileNotFoundError(
            f"Landmark CSV not found: {args.csv_path}\n"
            "Run extract_bdsl49_landmarks.py first."
        )

    df = pd.read_csv(args.csv_path)
    feat_cols = feature_columns()

    # Sort classes by canonical BDSL49 class_id so output indices are deterministic
    unique_classes = (
        df[["class_id", "bangla_char"]]
        .drop_duplicates()
        .sort_values("class_id")
        .reset_index(drop=True)
    )
    class_id_to_index = {
        int(row.class_id): idx for idx, row in unique_classes.iterrows()
    }
    df["label_index"] = df["class_id"].map(class_id_to_index)

    has_official_split = (
        "split" in df.columns
        and (df["split"] == "train").any()
        and (df["split"] == "test").any()
    )

    if has_official_split:
        train_df = df[df["split"] == "train"]
        test_df = df[df["split"] == "test"]
        x_train = train_df[feat_cols].to_numpy(dtype=np.float32)
        y_train = train_df["label_index"].to_numpy(dtype=np.int32)
        x_test = test_df[feat_cols].to_numpy(dtype=np.float32)
        y_test = test_df["label_index"].to_numpy(dtype=np.int32)
    else:
        x_all = df[feat_cols].to_numpy(dtype=np.float32)
        y_all = df["label_index"].to_numpy(dtype=np.int32)
        x_train, x_test, y_train, y_test = train_test_split(
            x_all, y_all, test_size=0.18, random_state=42, stratify=y_all
        )

    x_train_aug, y_train_aug = augment_landmarks(
        x_train, y_train, factor=args.augment_factor
    )

    num_classes = len(unique_classes)
    class_weights_arr = compute_class_weight(
        class_weight="balanced", classes=np.arange(num_classes), y=y_train
    )
    class_weights = {i: float(w) for i, w in enumerate(class_weights_arr)}

    print(
        f"Training MLP on {len(x_train_aug)} samples ({len(x_train)} base) | "
        f"Testing on {len(x_test)} samples | Classes: {num_classes}"
    )

    model = build_mlp_model(num_classes)
    callbacks = [
        tf.keras.callbacks.EarlyStopping(
            monitor="val_accuracy", patience=12, restore_best_weights=True
        ),
        tf.keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss", factor=0.5, patience=5, min_lr=1e-5
        ),
    ]

    model.fit(
        x_train_aug,
        y_train_aug,
        validation_data=(x_test, y_test),
        epochs=args.epochs,
        batch_size=args.batch_size,
        class_weight=class_weights,
        callbacks=callbacks,
        verbose=2,
    )

    test_loss, test_acc = model.evaluate(x_test, y_test, verbose=0)
    print(f"\nTest Accuracy: {test_acc * 100:.2f}% | Test Loss: {test_loss:.4f}")

    y_pred = np.argmax(model.predict(x_test, verbose=0), axis=1)
    target_names = [
        f"{int(r.class_id)}:{r.bangla_char}" for _, r in unique_classes.iterrows()
    ]
    print(classification_report(y_test, y_pred, target_names=target_names, zero_division=0))

    args.model_dir.mkdir(parents=True, exist_ok=True)
    keras_model_path = args.model_dir / "bdsl_mlp_model.keras"
    model.save(keras_model_path)
    print(f"Saved trained Keras model to: {keras_model_path}")

    args.export_dir.mkdir(parents=True, exist_ok=True)

    labels_payload = [
        {
            "index": idx,
            "classId": int(row.class_id),
            "letter": str(row.bangla_char),
            "romanized": ROMANIZED_MAP.get(int(row.class_id), str(row.bangla_char)),
        }
        for idx, row in unique_classes.iterrows()
    ]
    labels_path = args.export_dir / "class_labels.json"
    with labels_path.open("w", encoding="utf-8") as fh:
        json.dump(labels_payload, fh, ensure_ascii=False, indent=2)

    print(f"Saved class_labels.json to: {labels_path}")


if __name__ == "__main__":
    main()