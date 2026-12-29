"""
Export `ml-pipeline/models/bdslw60_model.keras` (1D-CNN + BiGRU) to a
TensorFlow.js 4.x `layers-model` bundle under `public/models/bdslw60/`.

Exports:
  - `model.json`
  - `group1-shard1of1.bin`
  - `class_labels.json`
  - `feature_config.json`

Also outputs reference test predictions from Keras to `ml-pipeline/datasets/_tfjs_ref.json`
(optional via `--verify-out`) so you can verify exact numerical equivalence
directly inside Node.js using the frontend's installed `@tensorflow/tfjs` package.
"""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path
from typing import Dict, List

import numpy as np
import tensorflow as tf


def _clean_weight_suffix(raw_name: str) -> str:
    # Keras 3 weight names look like "kernel", "bias", "gamma", "moving_mean", etc.
    # Older Keras 2 names look like "layer/kernel:0". Handle both cleanly.
    return raw_name.split("/")[-1].split(":")[0]


def _serialize_bidirectional_gru_weights(
    layer: tf.keras.layers.Bidirectional,
    bin_chunks: List[bytes],
    manifest_weights: List[Dict[str, object]],
) -> None:
    fwd = layer.forward_layer
    bwd = layer.backward_layer
    for branch_prefix, branch in (("forward", fwd), ("backward", bwd)):
        for w in branch.weights:
            arr = np.asarray(w.numpy(), dtype=np.float32)
            suffix = _clean_weight_suffix(w.name)
            # TF.js Bidirectional derives both branch names from the inner layer config's name:
            # "<bidir_name>/<forward|backward>_<fwd.name>/<weight>"
            tfjs_w_name = f"{layer.name}/{branch_prefix}_{fwd.name}/{suffix}"
            bin_chunks.append(arr.tobytes(order="C"))
            manifest_weights.append(
                {
                    "name": tfjs_w_name,
                    "shape": list(arr.shape),
                    "dtype": "float32",
                }
            )


def _layer_to_tfjs_config(layer: tf.keras.layers.Layer, is_first: bool, input_shape: List[int]) -> List[Dict[str, object]]:
    out: List[Dict[str, object]] = []
    if is_first:
        out.append(
            {
                "class_name": "InputLayer",
                "config": {
                    "batch_input_shape": [None, *input_shape],
                    "dtype": "float32",
                    "sparse": False,
                    "name": "seq_input",
                },
            }
        )

    if isinstance(layer, tf.keras.layers.InputLayer):
        return out

    if isinstance(layer, tf.keras.layers.Conv1D):
        out.append(
            {
                "class_name": "Conv1D",
                "config": {
                    "name": layer.name,
                    "trainable": True,
                    "dtype": "float32",
                    "filters": int(layer.filters),
                    "kernel_size": [int(layer.kernel_size[0])],
                    "strides": [int(layer.strides[0])],
                    "padding": str(layer.padding),
                    "data_format": "channels_last",
                    "dilation_rate": [int(layer.dilation_rate[0])],
                    "groups": int(layer.groups),
                    "activation": tf.keras.activations.serialize(layer.activation),
                    "use_bias": bool(layer.use_bias),
                    "kernel_initializer": {"class_name": "GlorotUniform", "config": {"seed": None}},
                    "bias_initializer": {"class_name": "Zeros", "config": {}},
                },
            }
        )
    elif isinstance(layer, tf.keras.layers.BatchNormalization):
        # @tensorflow/tfjs@4.x expects `axis` as an integer (e.g. -1), NOT a list
        # (`[-1] + inputShape.length` evaluates to string "-13" in JavaScript!).
        axis_val = int(layer.axis[0]) if isinstance(layer.axis, (list, tuple)) else int(layer.axis)
        out.append(
            {
                "class_name": "BatchNormalization",
                "config": {
                    "name": layer.name,
                    "trainable": True,
                    "dtype": "float32",
                    "axis": axis_val,
                    "momentum": float(layer.momentum),
                    "epsilon": float(layer.epsilon),
                    "center": bool(layer.center),
                    "scale": bool(layer.scale),
                },
            }
        )
    elif isinstance(layer, tf.keras.layers.MaxPooling1D):
        out.append(
            {
                "class_name": "MaxPooling1D",
                "config": {
                    "name": layer.name,
                    "trainable": True,
                    "dtype": "float32",
                    "strides": [int(layer.strides[0])],
                    "pool_size": [int(layer.pool_size[0])],
                    "padding": str(layer.padding),
                    "data_format": "channels_last",
                },
            }
        )
    elif isinstance(layer, tf.keras.layers.Dropout):
        out.append(
            {
                "class_name": "Dropout",
                "config": {
                    "name": layer.name,
                    "trainable": True,
                    "dtype": "float32",
                    "rate": float(layer.rate),
                },
            }
        )
    elif isinstance(layer, tf.keras.layers.Bidirectional):
        fwd = layer.forward_layer
        if not isinstance(fwd, tf.keras.layers.GRU):
            raise TypeError(f"Unsupported Bidirectional inner layer: {type(fwd)}")
        if getattr(fwd, "reset_after", False):
            raise ValueError(
                "GRU layer has reset_after=True, which @tensorflow/tfjs@4.22.0 does not support. "
                "Retrain with reset_after=False."
            )
        out.append(
            {
                "class_name": "Bidirectional",
                "config": {
                    "name": layer.name,
                    "trainable": True,
                    "dtype": "float32",
                    "merge_mode": str(layer.merge_mode),
                    "layer": {
                        "class_name": "GRU",
                        "config": {
                            "name": fwd.name,
                            "trainable": True,
                            "dtype": "float32",
                            "return_sequences": bool(fwd.return_sequences),
                            "return_state": False,
                            "go_backwards": False,
                            "stateful": False,
                            "unroll": False,
                            "units": int(fwd.units),
                            "activation": tf.keras.activations.serialize(fwd.activation),
                            "recurrent_activation": tf.keras.activations.serialize(
                                fwd.recurrent_activation
                            ),
                            "use_bias": bool(fwd.use_bias),
                            "kernel_initializer": {"class_name": "GlorotUniform", "config": {"seed": None}},
                            "recurrent_initializer": {"class_name": "Orthogonal", "config": {"gain": 1.0, "seed": None}},
                            "bias_initializer": {"class_name": "Zeros", "config": {}},
                            "dropout": float(fwd.dropout),
                            "recurrent_dropout": float(fwd.recurrent_dropout),
                            "implementation": int(getattr(fwd, "implementation", 1)),
                            "reset_after": False,
                        },
                    },
                },
            }
        )
    elif isinstance(layer, tf.keras.layers.Dense):
        out.append(
            {
                "class_name": "Dense",
                "config": {
                    "name": layer.name,
                    "trainable": True,
                    "dtype": "float32",
                    "units": int(layer.units),
                    "activation": tf.keras.activations.serialize(layer.activation),
                    "use_bias": bool(layer.use_bias),
                    "kernel_initializer": {"class_name": "GlorotUniform", "config": {"seed": None}},
                    "bias_initializer": {"class_name": "Zeros", "config": {}},
                },
            }
        )
    else:
        raise TypeError(f"Unsupported layer type for TF.js export: {type(layer)} ({layer.name})")

    return out


def main() -> None:
    ml_dir = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Export trained BdSLW60 1D-CNN + BiGRU Keras model to TF.js format."
    )
    parser.add_argument(
        "--keras-path",
        type=Path,
        default=ml_dir / "models" / "bdslw60_model.keras",
    )
    parser.add_argument(
        "--labels-path",
        type=Path,
        default=ml_dir / "datasets" / "class_labels.json",
    )
    parser.add_argument(
        "--config-path",
        type=Path,
        default=ml_dir / "models" / "bdslw60_feature_config.json",
    )
    parser.add_argument(
        "--export-dir",
        type=Path,
        default=ml_dir.parent / "public" / "models" / "bdslw60",
    )
    parser.add_argument(
        "--verify-out",
        type=Path,
        default=None,
        help="Optional JSON path to write 2 random input/output samples for Node TF.js verification.",
    )
    args = parser.parse_args()

    for req in (args.keras_path, args.labels_path, args.config_path):
        if not req.is_file():
            raise FileNotFoundError(f"Required file not found: {req}")

    model = tf.keras.models.load_model(args.keras_path)
    seq_len = int(model.input_shape[1])
    num_features = int(model.input_shape[2])

    bin_chunks: List[bytes] = []
    manifest_weights: List[Dict[str, object]] = []
    tfjs_layers: List[Dict[str, object]] = []

    for idx, layer in enumerate(model.layers):
        tfjs_layers.extend(
            _layer_to_tfjs_config(
                layer,
                is_first=(idx == 0),
                input_shape=[seq_len, num_features],
            )
        )
        if isinstance(layer, tf.keras.layers.Bidirectional):
            _serialize_bidirectional_gru_weights(layer, bin_chunks, manifest_weights)
        else:
            for w in layer.weights:
                arr = np.asarray(w.numpy(), dtype=np.float32)
                suffix = _clean_weight_suffix(w.name)
                bin_chunks.append(arr.tobytes(order="C"))
                manifest_weights.append(
                    {
                        "name": f"{layer.name}/{suffix}",
                        "shape": list(arr.shape),
                        "dtype": "float32",
                    }
                )

    args.export_dir.mkdir(parents=True, exist_ok=True)
    shard_filename = "group1-shard1of1.bin"
    shard_path = args.export_dir / shard_filename
    combined_bytes = b"".join(bin_chunks)
    shard_path.write_bytes(combined_bytes)

    model_json = {
        "format": "layers-model",
        "generatedBy": "bdslw60-keras-to-tfjs-exporter",
        "convertedBy": "TensorFlow.js Converter v4.x compatible exporter",
        "modelTopology": {
            "keras_version": "3.x",
            "backend": "tensorflow",
            "model_config": {
                "class_name": "Sequential",
                "config": {
                    "name": model.name,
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

    model_json_path = args.export_dir / "model.json"
    model_json_path.write_text(json.dumps(model_json, indent=2) + "\n", encoding="utf-8")

    # Copy class_labels.json and feature_config.json into public/models/bdslw60/
    dst_labels = args.export_dir / "class_labels.json"
    dst_config = args.export_dir / "feature_config.json"
    shutil.copy2(args.labels_path, dst_labels)
    shutil.copy2(args.config_path, dst_config)

    print(f"Exported model.json:          {model_json_path}")
    print(f"Exported weights shard:       {shard_path} ({len(combined_bytes) / (1024 * 1024):.2f} MB)")
    print(f"Exported class_labels.json:   {dst_labels}")
    print(f"Exported feature_config.json: {dst_config}")
    print(f"Total weight tensors:         {len(manifest_weights)}")

    if args.verify_out is not None:
        rng = np.random.default_rng(123)
        sample_x = rng.normal(0.0, 0.2, size=(2, seq_len, num_features)).astype(np.float32)
        sample_y = model.predict(sample_x, verbose=0).astype(np.float32)
        args.verify_out.write_text(
            json.dumps({"x": sample_x.tolist(), "y": sample_y.tolist()}),
            encoding="utf-8",
        )
        print(f"Wrote verification reference: {args.verify_out}")


if __name__ == "__main__":
    main()
