# BDSL49 TF.js Model Directory

Run the Python ML pipeline in `ml-pipeline/` to populate this directory with:
- `model.json`
- `group1-shard1of1.bin`
- `class_labels.json`

Until the trained TF.js model files are generated, the frontend `useBdslClassifier` hook automatically falls back to a local landmark-heuristic classifier so you can test the full UI and hand-tracking flow right away.
