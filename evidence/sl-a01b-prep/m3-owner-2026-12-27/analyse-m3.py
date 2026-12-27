"""Reproduce analysis-output.txt from records/ (Python 3, standard library only): python3 analyse-m3.py"""
import csv, math, statistics as st
from pathlib import Path
here = Path(__file__).parent / "records"
rows = list(csv.DictReader(open(here / "hour-stability.csv")))
f = lambda r, k: float(r[k])
over = {int(r["minute"]) for r in rows if f(r, "intervalP95Max") > 60}
below = [int(r["minute"]) for r in rows if f(r, "minDeliveredFps") < 23.75]
above = [(int(r["minute"]), f(r, "deliveredFpsMean")) for r in rows if f(r, "deliveredFpsMean") > 25.05]
print("minutes over the interval limit:", len(over), sorted(over))
print("minutes below 95% delivery (lowest camera):", below)
print("minutes above the source rate:", above)
def corr(a, b):
    ma, mb = st.mean(a), st.mean(b)
    return sum((x - ma) * (y - mb) for x, y in zip(a, b)) / math.sqrt(sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b))
iv = [f(r, "intervalP95Max") for r in rows]
for k in ("appTreeCpu", "labCpu", "rendererMemMiB", "appTreeMemMiB"):
    print(f"correlation of interval p95 with {k}: {corr(iv, [f(r, k) for r in rows]):.2f}")
ov = [r for r in rows if int(r["minute"]) in over]; ok = [r for r in rows if int(r["minute"]) not in over]
for k in ("appTreeCpu", "labCpu", "latencyP95Max", "rendererMemMiB", "deliveredFpsMean"):
    print(f"{k:18} interval-over minutes {st.mean(f(r, k) for r in ov):7.1f}   other minutes {st.mean(f(r, k) for r in ok):7.1f}")
for i in range(0, 60, 10):
    seg = rows[i:i + 10]
    m = lambda k: st.mean(f(r, k) for r in seg)
    print(f"min {i+1:2}-{i+10:2}: over-limit {sum(1 for r in seg if int(r['minute']) in over):2}  fps {m('deliveredFpsMean'):5.2f}  renderer {m('rendererMemMiB'):6.1f}  GPU {m('gpuMemMiB'):6.1f}  tree {m('appTreeMemMiB'):6.1f}  appCPU {m('appTreeCpu'):5.1f}  labCPU {m('labCpu'):6.1f}  wPriv {m('workersPrivateMiB'):5.2f}  heap {m('workersHeapLiveMiB'):4.2f}")
print("renderer by minute:", [round(f(r, "rendererMemMiB")) for r in rows])
shown = sum(f(r, "deliveredFpsMean") for r in rows) * 60
print("frames shown over 60 min:", round(shown), "expected", 90000, "ratio", round(shown / 90000, 4))
print("lost source frames (gaps) over 60 min:", sum(f(r, "gaps") for r in rows))
print("\nFull scenarios:")
for r in csv.DictReader(open(here / "full-scenarios.csv")):
    if r["name"].split("-")[0] in ("codec", "hw", "mjpeg", "pacing", "capacity", "substream", "renderer"):
        print(f"{r['name']:42} fps {r['deliveredFps']:>5} drop {r['droppedPct']:>4} int95 {r['intervalP95']:>6} lat95 {r['latencyP95']:>5} mem {r['treeMemMiB']:>6} cpu {r['treeCpu']:>5} lab {r['labCpu']:>6} miss {r['stampMissPct']:>5}")
