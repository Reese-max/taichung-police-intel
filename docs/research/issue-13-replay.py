"""Run the owned recording fixture and contrast relative live and VOD clocks."""
from contextlib import nullcontext
import json
from pathlib import Path
import sys
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from intel_v2.live_asr import replay_recording
from intel_v2.live_meeting import _word_timestamps, formal_candidates

out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=False)
fixture = json.loads((ROOT / "tests/fixtures/live-meeting/recorded-stream.json").read_text(encoding="utf-8"))

def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")

# Use the caller's scratch directory on Windows sandboxes where the Python-created
# temporary directory's ACL prevents opening its children. Sidecars stay in scratch.
with (
    patch("intel_v2.live_asr.tempfile.TemporaryDirectory", return_value=nullcontext(out)),
    patch("intel_v2.live_asr._groq_transcribe", side_effect=AssertionError("unexpected network transport")),
):
    receipt = replay_recording(fixture, out, save=save)

state = json.loads((out / "session-reconciled.json").read_text(encoding="utf-8"))
end_state = json.loads((out / "session-ended.json").read_text(encoding="utf-8"))
candidates = formal_candidates(state)
gaps = [[g["start_seconds"], g["end_seconds"], g["reason"]] for g in state["gap_intervals"]]
outcomes = [r["outcome"] for r in state["reconciliation_receipts"]]
assert receipt["network_calls"] == receipt["after_deadline_calls"] == 0
assert receipt["audio_duration_seconds"] == receipt["timeline_coverage_seconds"] == 1800
assert receipt["gap_seconds"] == 150 and receipt["interim_final_revision"] and receipt["crash_recovered"]
assert len(state["segments"]) == 55 and all(s["provisional"] for s in state["segments"])
assert outcomes == ["SOURCE_NOT_YET_AVAILABLE", "CONFIRMED_BY_OFFICIAL_MEDIA", "SUPERSEDED_TRANSCRIPT", "UNRESOLVED"]
assert not end_state["reconciliation_receipts"] and candidates == []

# Synthetic case: VOD trims 20 seconds of pre-roll and a 90-second recess.
live_marks = [30, 180]
vod_marks = [live_marks[0] - 20, live_marks[1] - 20 - 90]
offset = live_marks[0] - vod_marks[0]
error = live_marks[1] - offset - vod_marks[1]
assert error == 90
canary = json.loads((ROOT / "groq-asr-canary-2026-08-14.json").read_text(encoding="utf-8"))
asr = canary["asr"]
words = asr["words"]
duration = canary["source"]["clip_duration_seconds"]
nonblank = [w for w in words if w["word"].strip()]
whole_clip = _word_timestamps(words, 0, duration, text=asr["text"])
without_blanks = _word_timestamps(nonblank, 0, duration, text=asr["text"])
assert whole_clip["word_timestamps_reason"] == "INVALID_WORD_TEXT"
assert without_blanks["word_timestamps_reason"] == "NON_MONOTONIC_WORDS"
historical_words = {
    "input_words": len(words),
    "blank_words": len(words) - len(nonblank),
    "backtracks_after_blank_filter": sum(
        b["start"] < a["start"] or b["end"] < a["end"] for a, b in zip(nonblank, nonblank[1:])
    ),
    "out_of_clip_after_blank_filter": sum(w["start"] < 0 or w["end"] > duration for w in nonblank),
    "whole_clip_status": whole_clip["word_timestamps_status"],
    "whole_clip_reason": whole_clip["word_timestamps_reason"],
    "blank_filtered_reason": without_blanks["word_timestamps_reason"],
}
print(json.dumps({
    "historical_canary_word_timestamps": historical_words,
    "recording_receipt": receipt,
    "provisional_segments": len(state["segments"]),
    "gaps": gaps,
    "reconciliation_outcomes": outcomes,
    "formal_candidates": candidates,
    "synthetic_clock_case": {"live_seconds": live_marks, "vod_seconds": vod_marks,
                             "single_offset_second_mark_error_seconds": error},
}, indent=2))
