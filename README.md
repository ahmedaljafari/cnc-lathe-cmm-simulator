# CNC lathe and CMM simulator

A 3D simulator that runs in a web browser. A CNC lathe cuts a part, then a coordinate measuring machine (CMM) measures that same part.

![The lathe and the measuring machine](images/machines.jpg)

**[Open the simulator in your browser](https://ahmedaljafari.github.io/cnc-lathe-cmm-simulator/)**

**Video (50 seconds):** [wide](film/lathe-and-cmm-50s.mp4) · [tall, for phones](film/lathe-and-cmm-50s-vertical.mp4)

## What it shows

1. The lathe cuts a threaded hub with a worn finishing tool.
2. The CMM measures the part. It fails: 36.154 mm, but the drawing says 36 ± 0.05.
3. The tool offset is corrected by −0.153 mm, and the lathe cuts a new part.
4. The new part passes: 36.001 mm.

| Cutting | Measuring | Result |
| --- | --- | --- |
| ![Cutting](images/cutting.jpg) | ![Measuring](images/measuring.jpg) | ![Result](images/result.jpg) |

There are three sample parts: a threaded hub, a chess pawn and a shaft. The G-code can be edited.

## Run it on your computer

You need Python (for a small local web server) and an internet connection (three.js and the fonts load from the web).

```
git clone https://github.com/ahmedaljafari/cnc-lathe-cmm-simulator.git
cd cnc-lathe-cmm-simulator
python -m http.server 8000 --directory simulator
```

Then open http://localhost:8000. Opening `index.html` directly does not work, because the browser blocks loading the 3D model file.

## Files

| File | What it does |
| --- | --- |
| `simulator/index.html`, `app.js` | Page, controls and screens |
| `simulator/core.js` | Lathe: G-code, motion, cutting, tool wear and offsets |
| `simulator/machine.js` | Lathe 3D model |
| `simulator/cmm-core.js` | CMM: touch points, circle fitting, pass or fail |
| `simulator/cmm.js`, `cmm-geo.json` | CMM 3D model |
| `simulator/samples.js` | Sample parts, programs and drawing sizes |

## Limits

This is a simulation. The measured values are not from a real machine, and the programs are not tested on one. Do not use them to run a real lathe.

Built with the help of Claude. Uses [three.js](https://threejs.org) (MIT licence).
