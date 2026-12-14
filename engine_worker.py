"""Speech engine in its own process.

The app starts this file for every audio job. If the speech engine crashes (not enough memory,
a native crash inside the engine, a broken download ...), only this process dies - the app keeps
running and shows the teacher what happened.

Usage: python engine_worker.py <audio> <model> <result.json> <log.txt> [mock|mock-crash]
Talks to the app with one JSON object per line on stdout.
"""
import faulthandler
import json
import os
import sys
import time

# Safer defaults on Windows (set before the engine is imported):
os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")        # two OpenMP copies must not abort the process
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")              # plain HTTP download for the model files
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")


def say(**k):
    print(json.dumps(k), flush=True)


def main():
    audio, model_name, result_path, log_path = sys.argv[1:5]
    mode = sys.argv[5] if len(sys.argv) > 5 else ""
    logf = open(log_path, "a", encoding="utf-8", buffering=1)
    logf.write(f"\n===== {time.strftime('%Y-%m-%d %H:%M:%S')} engine start: model={model_name} audio={os.path.basename(audio)}\n")
    faulthandler.enable(logf, all_threads=True)  # a native crash still leaves a trace in the log

    def stage(name):
        logf.write(f"{time.strftime('%H:%M:%S')} stage: {name}\n")

    if mode.startswith("mock"):
        stage("mock")
        for p in (20, 55, 90):
            say(state="working", msg=f"TEST MODE: listening… {p}%", pct=p)
            time.sleep(0.4)
        if mode == "mock-crash" or (mode == "mock-crash-heavy" and model_name != "base.en"):
            stage("mock crash")
            os.abort()
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "samples", "track56_reference.json"), encoding="utf-8") as f:
            res = json.load(f)
        res["mode"] = "mock"
        json.dump(res, open(result_path, "w", encoding="utf-8"))
        say(state="done")
        os._exit(0)

    stage("import")
    say(state="loading", msg="Starting the speech engine…", pct=0)
    from faster_whisper import WhisperModel
    from faster_whisper.utils import download_model

    stage("download")
    say(state="loading", msg=f"Getting the speech model ({model_name}). The FIRST time it downloads – this can take several minutes. Keep the black window open.", pct=0)
    path = download_model(model_name)

    stage("load")
    say(state="loading", msg="Loading the speech model into memory…", pct=0)
    threads = max(1, min(4, os.cpu_count() or 2))
    model = WhisperModel(path, device="cpu", compute_type="int8", cpu_threads=threads)

    stage("transcribe")
    say(state="working", msg="Listening and writing the words…", pct=1)
    # temperature=0: no "temperature fallback" retries - a known cause of silent crashes on Windows
    segments, info = model.transcribe(audio, language="en", word_timestamps=True, vad_filter=True,
                                      condition_on_previous_text=False, beam_size=5, temperature=0.0)
    dur = float(getattr(info, "duration", 0) or 0)
    segs = []
    for s in segments:
        words = [{"word": w.word, "start": round(float(w.start), 3), "end": round(float(w.end), 3),
                  "probability": round(float(getattr(w, "probability", 0) or 0), 4)} for w in (s.words or [])]
        segs.append({"start": round(float(s.start), 3), "end": round(float(s.end), 3), "text": s.text, "words": words})
        if dur:
            p = min(99, int(100 * s.end / dur))
            say(state="working", msg=f"Listening and writing the words… {p}%", pct=p)

    stage("save")
    with open(result_path, "w", encoding="utf-8") as f:
        json.dump({"language": "en", "duration": round(dur, 3), "model": model_name, "segments": segs}, f)
    stage("done")
    say(state="done")
    logf.flush()
    # Leave without unloading the model: unloading is another known crash point on Windows.
    os._exit(0)


if __name__ == "__main__":
    try:
        main()
    except MemoryError:
        say(state="error", kind="memory", msg="Not enough memory for this speech model.")
        os._exit(3)
    except Exception as e:  # ordinary errors: no internet, broken file ...
        import traceback
        say(state="error", kind="python", msg=f"{type(e).__name__}: {e}", trace=traceback.format_exc())
        os._exit(2)
