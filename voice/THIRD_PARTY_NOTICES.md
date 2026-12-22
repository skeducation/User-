# HIM APP Hindi voice engine notices

- Model: Oomni Mithi v1 Edge, Apache License 2.0. Model card and license: https://huggingface.co/Oomni/mithi-v1-edge
- Browser inference engine and phoneme frontend: Oomni Mithi v1 Edge browser demo, https://huggingface.co/spaces/Oomni/mithi-v1-edge-demo
- ONNX Runtime Web: MIT, https://github.com/microsoft/onnxruntime
- Pyodide: Mozilla Public License 2.0, https://github.com/pyodide/pyodide
- eSpeak NG Emscripten runtime: GPL-3.0; source and license: https://github.com/echogarden-project/espeak-ng-emscripten and https://github.com/espeak-ng/espeak-ng
- Model uses Maya Research Maya2-native (Apache-2.0), Kokoro-82M/misaki (Apache-2.0), and AI4Bharat indic-bert (MIT). See the model card for full acknowledgements.

The browser worker loads pinned model/runtime assets from the upstream Hugging Face model and demo repositories. Preserve their notices and source availability when redistributing. The eSpeak NG component is GPL-3.0; keep its corresponding source and license available to users of any distributed executable bundle.
