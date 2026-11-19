# 04 — Working Entirely from an iPhone (Section G)

## G.1 Recommended toolset

| Need | Tool | Works on iPhone? | Notes / limitations |
|---|---|---|---|
| Write, run, test and commit code | **Claude Code on the web / Claude iOS app** | ✅ Best option | Runs in a cloud Linux container: executes Python, runs pytest, pushes to GitHub. You review results and diffs on the phone. Containers are temporary, so everything must be committed. |
| Browse code, review diffs, merge PRs | **GitHub iOS app** + github.com in Safari | ✅ | The app is good for PR review and notifications. Safari "Request Desktop Website" is needed for some settings pages. |
| Interactive editor | **GitHub Codespaces** (VS Code in Safari) | ⚠️ Usable, cramped | Usable for quick edits and terminal commands. A Bluetooth keyboard helps a lot. iPad is much better. |
| Quick edits | github.dev (press `.` on a repo page) | ⚠️ | No terminal. Fine for docs/config edits. |
| CI test runs, APK builds | **GitHub Actions** | ✅ | Check logs in the GitHub app. Every push runs the tests. |
| GPU notebooks | **Google Colab**, **Kaggle Notebooks** | ✅ | Run training/CV notebooks from Safari. Sessions disconnect when Safari is backgrounded for long, so training scripts must checkpoint and resume. |
| Longer GPU/CPU jobs | RunPod / Lambda / Vast.ai web consoles + their web Jupyter/terminal | ✅ | Start, monitor and stop from Safari. Always set auto-stop. |
| SSH (optional) | Termius (free tier) or Blink Shell (paid) | ✅ | Needed only if you use raw VMs. |
| Experiment monitoring | **Weights & Biases** | ✅ Excellent | Mobile-friendly dashboards. Get alerts when a run finishes or diverges. |
| Model & private data storage | Hugging Face Hub (private repos) | ✅ | Keep real-game footage private here, never in the code repo. |
| Image annotation (CV track) | CVAT (app.cvat.ai) / Label Studio / Roboflow | ⚠️ Tiring on a phone | Bounding boxes on a 6" screen are slow. Use our synthetic data first; label real data in short sessions, or use an iPad. |
| Recording real footage (CV research) | iOS built-in Screen Recording | ✅ | Recordings of your own matches, for private offline analysis only. |
| Android build | GitHub Actions (Gradle) | ✅ | No Android Studio needed. The APK is a CI artifact. |
| Android testing without a device | Firebase Test Lab, Appetize.io (browser-streamed emulator) | ✅ / ⚠️ | Both have small free quotas. Appetize runs in Safari. A real Android phone is eventually needed for true latency numbers. |
| Viewing replays | GIF/MP4 renders committed to `reports/` or shown via artifacts | ✅ | The simulator renderer is designed for this. |

## G.2 Day-to-day loop from the phone

1. In the Claude app, open the Claude Code session for the repo and describe
   the next task (or say "do Task N from docs/06").
2. Claude implements it, runs tests in the container, shows results, and
   pushes to the working branch.
3. In the GitHub app, check that CI is green, review the diff, and look at the
   rendered replay GIFs and the report markdown.
4. For training: open the Colab notebook (or a RunPod Jupyter) in Safari, run
   the cell that clones the repo and launches the job with checkpointing, then
   watch W&B on the phone.
5. Merge to `main` and tag a release at each milestone exit.

## G.3 Known limitations

- No local Docker or GPU. All heavy work runs in the cloud, so internet is required.
- Safari kills background tabs. Never rely on a notebook tab staying alive;
  every long job writes resumable checkpoints to persistent storage (Drive / HF Hub).
- Typing long code on a phone is impractical. The workflow relies on Claude
  Code doing the editing, with you reviewing.
- Pixel-precise annotation is slow on a phone. Plan CV work around synthetic
  data and small, high-value real labelling sessions.
