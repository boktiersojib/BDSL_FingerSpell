from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import tensorflow as tf


def main() -> None:
    ml_dir = Path(__file__).resolve().parent.parent
    export_dir = ml_dir.parent / "public" / "models" / "bdsl"
    keras_path = ml_dir / "models" / "bdsl_mlp_model.keras"

    if not keras_path.is_file():
        raise FileNotFoundError(f"Keras model not found at: {keras_path}")

    model = tf.keras.models.load_model(keras_path)
    num_classes = int(model.output_shape[-1])

    # Collect all weights in exact layer & weight order
    bin_chunks: list[bytes] = []
    manifest_weights: list[dict] = []

    for layer in model.layers:
        for w in layer.weights:
            arr = np.asarray(w.numpy(), dtype=np.float32)
            bin_chunks.append(arr.tobytes(order="C"))
            manifest_weights.append(
                {
                    "name": f"{layer.name}/{w.name.split('/')[-1].split(':')[0]}",
                    "shape": list(arr.shape),
                    "dtype": "float32",
                }
            )

    shard_filename = "group1-shard1of1.bin"
    shard_path = export_dir / shard_filename
    combined_bytes = b"".join(bin_chunks)
    shard_path.write_bytes(combined_bytes)

    # Build TF.js 4.x compatible Sequential modelTopology
    tfjs_layers = [
        {
            "class_name": "InputLayer",
            "config": {
                "batch_input_shape": [None, 63],
                "dtype": "float32",
                "sparse": False,
                "name": "landmark_input",
            },
        },
        {
            "class_name": "Dense",
            "config": {
                "name": "dense",
                "trainable": True,
                "dtype": "float32",
                "units": 256,
                "activation": "relu",
                "use_bias": True,
            },
        },
        {
            "class_name": "BatchNormalization",
            "config": {
                "name": "batch_normalization",
                "trainable": True,
                "dtype": "float32",
                "axis": [-1],
                "momentum": 0.99,
                "epsilon": 0.001,
                "center": True,
                "scale": True,
            },
        },
        {
            "class_name": "Dropout",
            "config": {
                "name": "dropout",
                "trainable": True,
                "dtype": "float32",
                "rate": 0.3,
            },
        },
        {
            "class_name": "Dense",
            "config": {
                "name": "dense_1",
                "trainable": True,
                "dtype": "float32",
                "units": 128,
                "activation": "relu",
                "use_bias": True,
            },
        },
        {
            "class_name": "BatchNormalization",
            "config": {
                "name": "batch_normalization_1",
                "trainable": True,
                "dtype": "float32",
                "axis": [-1],
                "momentum": 0.99,
                "epsilon": 0.001,
                "center": True,
                "scale": True,
            },
        },
        {
            "class_name": "Dropout",
            "config": {
                "name": "dropout_1",
                "trainable": True,
                "dtype": "float32",
                "rate": 0.25,
            },
        },
        {
            "class_name": "Dense",
            "config": {
                "name": "dense_2",
                "trainable": True,
                "dtype": "float32",
                "units": 64,
                "activation": "relu",
                "use_bias": True,
            },
        },
        {
            "class_name": "Dropout",
            "config": {
                "name": "dropout_2",
                "trainable": True,
                "dtype": "float32",
                "rate": 0.15,
            },
        },
        {
            "class_name": "Dense",
            "config": {
                "name": "bdsl_probs",
                "trainable": True,
                "dtype": "float32",
                "units": num_classes,
                "activation": "softmax",
                "use_bias": True,
            },
        },
    ]

    model_json = {
        "format": "layers-model",
        "generatedBy": "custom-keras-to-tfjs-exporter",
        "convertedBy": "TensorFlow.js Converter v4.x compatible exporter",
        "modelTopology": {
            "keras_version": "3.x",
            "backend": "tensorflow",
            "model_config": {
                "class_name": "Sequential",
                "config": {
                    "name": "bdsl49_mlp",
                    "layers": tfjs_layers,
                },
            },
        },
        "weightsManifest": [
            {
                "paths": [shard_filename],
                "weights": manifest_weights,
            }
        ],
    }

    model_json_path = export_dir / "model.json"
    with model_json_path.open("w", encoding="utf-8") as fh:
        json.dump(model_json, fh, indent=2)

    print(f"Exported {model_json_path}")
    print(f"Exported {shard_path} ({len(combined_bytes)} bytes)")


if __name__ == "__main__":
    main()