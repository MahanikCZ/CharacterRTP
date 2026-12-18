# GNM Head experiments

Scripts that drive Google's GNM Head model (Apache 2.0, https://github.com/google/GNM).
Setup: clone GNM to /tmp/gnm, `python3 -m venv /tmp/gvenv && /tmp/gvenv/bin/pip install -e /tmp/gnm`.
Weights download from huggingface.co on first run (~53 MB).

- generate.py: identities per gender/ethnicity and semantic expressions, exported to the parts.json viewer format (mm).
- attributes_pool.py: samples 2000 identities and measures cheek width, ear, nose, lips, chin.
- body_types.py: fat/thin and age-like directions regressed from the pool.
- feature_edit.py: regularised least-squares edit of identity params to hit local targets (nose, eye bags, lids, lips). Same solver will fit the head to skull tissue pegs.
- export_skull.mjs: skull mesh + tissue pegs + feature targets (eyes, nose tip, mouth) to JSON.
- fit_skull.py: alternates similarity alignment and regularised identity solve so GNM skin hits peg depths along their rays, eyeballs sit in orbits, nose tip and mouth corners follow the forensic rules. Typical result: 45 pegs hit, mean residual ~1.5 mm.
- render_fit.py: viewer JSONs (face alone, skull with see-through skin).
