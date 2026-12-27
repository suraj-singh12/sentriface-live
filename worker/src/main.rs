//! SentriFace Live per-camera ingest worker (prototype).
//!
//! The host starts one worker per camera and writes a single JSON line to stdin.
//! The worker connects to one RTSP source, forwards encoded access units to stdout
//! and never decodes, stores or records video. End of stdin means the host has
//! gone: the worker exits at once. Any failure exits non-zero after a status
//! message; the host decides when to restart.

mod h26x;
mod limits;
mod mem;
mod policy;
mod proto;
mod ts;

use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

use serde::Deserialize;
use serde_json::json;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt};
use tokio::sync::mpsc;

// Counts the worker's live heap so leaks can be told apart from allocator retention.
#[global_allocator]
static GLOBAL: mem::Counting = mem::Counting;

const STALL: Duration = Duration::from_secs(5);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Config {
    engine: String,
    url: String,
    #[serde(default)]
    username: Option<String>,
    #[serde(default)]
    password: Option<String>,
    #[serde(default)]
    ffmpeg_path: Option<String>,
    #[serde(default = "default_scope")]
    scope: String,
    #[serde(default = "default_queue")]
    max_queue_bytes: usize,
}

fn default_scope() -> String { "loopback".into() }
fn default_queue() -> usize { 4 << 20 }

struct Failure {
    reason: &'static str,
    detail: String,
}

impl Failure {
    fn new(reason: &'static str, detail: impl Into<String>) -> Self {
        let mut detail = detail.into();
        detail.truncate(200);
        Failure { reason, detail }
    }
}

/// Bounded output path. Frames are dropped, never queued without limit.
struct Out {
    tx: mpsc::Sender<Vec<u8>>,
    queued: Arc<AtomicUsize>,
    max_bytes: usize,
    need_key: bool,
    stats: Arc<Stats>,
}

#[derive(Default)]
struct Stats {
    frames_in: AtomicU64,
    dropped: AtomicU64,
    bytes_in: AtomicU64,
    peak_queue: AtomicUsize,
}

impl Out {
    async fn control(&self, message: Vec<u8>) {
        self.queued.fetch_add(message.len(), Ordering::SeqCst);
        let _ = self.tx.send(message).await;
    }

    fn frame(&mut self, key: bool, ts_us: i64, data: &[u8]) {
        self.stats.frames_in.fetch_add(1, Ordering::Relaxed);
        self.stats.bytes_in.fetch_add(data.len() as u64, Ordering::Relaxed);
        if data.len() > proto::MAX_PAYLOAD || (self.need_key && !key) {
            self.stats.dropped.fetch_add(1, Ordering::Relaxed);
            return;
        }
        let message = proto::encode_frame(key, ts_us, proto::now_ms(), data);
        let queued = self.queued.load(Ordering::SeqCst);
        if queued + message.len() > self.max_bytes {
            self.need_key = true;
            self.stats.dropped.fetch_add(1, Ordering::Relaxed);
            return;
        }
        let len = message.len();
        match self.tx.try_send(message) {
            Ok(()) => {
                self.need_key = false;
                let now = self.queued.fetch_add(len, Ordering::SeqCst) + len;
                self.stats.peak_queue.fetch_max(now, Ordering::Relaxed);
            }
            Err(_) => {
                self.need_key = true;
                self.stats.dropped.fetch_add(1, Ordering::Relaxed);
            }
        }
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let applied = limits::apply();
    let mut stdin = tokio::io::BufReader::new(tokio::io::stdin());
    let mut line = String::new();
    // A single bounded configuration line. Secrets arrive only here.
    let read = tokio::time::timeout(Duration::from_secs(10), async {
        let mut limited = (&mut stdin).take(8192);
        limited.read_line(&mut line).await
    })
    .await;
    let config: Config = match read {
        Ok(Ok(n)) if n > 0 => match serde_json::from_str(line.trim()) {
            Ok(c) => c,
            Err(_) => fatal("config_invalid").await,
        },
        _ => fatal("config_missing").await,
    };
    line.clear();

    let (tx, mut rx) = mpsc::channel::<Vec<u8>>(64);
    let queued = Arc::new(AtomicUsize::new(0));
    let stats = Arc::new(Stats::default());
    let writer_queued = queued.clone();
    let writer = tokio::spawn(async move {
        let mut stdout = tokio::io::stdout();
        while let Some(message) = rx.recv().await {
            if stdout.write_all(&message).await.is_err() || stdout.flush().await.is_err() {
                std::process::exit(0);
            }
            writer_queued.fetch_sub(message.len(), Ordering::SeqCst);
        }
    });
    // End of stdin or "stop" ends the worker immediately: nothing is persisted.
    tokio::spawn(async move {
        loop {
            let mut l = String::new();
            match stdin.read_line(&mut l).await {
                Ok(0) | Err(_) => std::process::exit(0),
                Ok(_) if l.trim() == "stop" => std::process::exit(0),
                Ok(_) => {}
            }
        }
    });

    let mut out = Out { tx, queued, max_bytes: config.max_queue_bytes.clamp(256 << 10, 32 << 20), need_key: true, stats: stats.clone() };
    out.control(proto::json(proto::T_STATUS, &json!({"state": "sandbox", "applied": applied, "pid": std::process::id()}))).await;
    let stats_tx = out.tx.clone();
    let stats_queued = out.queued.clone();
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(1));
        tick.tick().await;
        loop {
            tick.tick().await;
            let usage = mem::current();
            let (heap_live, heap_peak, allocs) = mem::heap();
            let m = proto::json(proto::T_STATS, &json!({
                "framesIn": stats.frames_in.load(Ordering::Relaxed),
                "framesOut": stats.frames_in.load(Ordering::Relaxed) - stats.dropped.load(Ordering::Relaxed),
                "dropped": stats.dropped.load(Ordering::Relaxed),
                "bytesIn": stats.bytes_in.load(Ordering::Relaxed),
                "peakQueueBytes": stats.peak_queue.load(Ordering::Relaxed),
                "queueBytes": stats_queued.load(Ordering::SeqCst),
                "memOfficialBytes": usage.official, "memOfficialBasis": mem::OFFICIAL_BASIS,
                "memPrivateBytes": usage.private, "memPrivateBasis": mem::PRIVATE_BASIS,
                "cpuMs": usage.cpu_ms, "heapLiveBytes": heap_live, "heapPeakBytes": heap_peak, "allocations": allocs,
            }));
            stats_queued.fetch_add(m.len(), Ordering::SeqCst);
            if stats_tx.send(m).await.is_err() { break; }
        }
    });

    let scope = policy::Scope::parse(&config.scope).unwrap_or(policy::Scope::Loopback);
    let result = match policy::validate(&config.url, scope) {
        Err(reason) => Err(Failure::new(reason, "")),
        Ok((url, _, _)) => {
            out.control(proto::json(proto::T_STATUS, &json!({"state": "connecting", "engine": config.engine}))).await;
            match config.engine.as_str() {
                "retina" => run_retina(url, &config, &mut out).await,
                "ffmpeg" => run_ffmpeg(url, &config, &mut out).await,
                _ => Err(Failure::new("engine_unknown", "")),
            }
        }
    };
    let code = match result {
        Ok(()) => {
            out.control(proto::json(proto::T_STATUS, &json!({"state": "ended", "reason": "stream_ended"}))).await;
            4
        }
        Err(f) => {
            out.control(proto::json(proto::T_STATUS, &json!({"state": "error", "reason": f.reason, "detail": f.detail}))).await;
            3
        }
    };
    drop(out);
    let _ = tokio::time::timeout(Duration::from_millis(500), writer).await;
    std::process::exit(code);
}

async fn fatal(reason: &str) -> ! {
    let mut stdout = tokio::io::stdout();
    let _ = stdout.write_all(&proto::json(proto::T_STATUS, &json!({"state": "error", "reason": reason}))).await;
    let _ = stdout.flush().await;
    std::process::exit(2)
}

fn classify(text: &str) -> &'static str {
    let t = text.to_ascii_lowercase();
    if t.contains("401") || t.contains("unauthorized") { "auth_failed" }
    else if t.contains("404") || t.contains("not found") { "not_found" }
    else if t.contains("refused") { "connection_refused" }
    else if t.contains("timed out") || t.contains("timeout") { "timeout" }
    else if t.contains("reset") || t.contains("eof") || t.contains("closed") || t.contains("broken pipe") { "connection_lost" }
    else { "stream_error" }
}

async fn run_retina(url: url::Url, config: &Config, out: &mut Out) -> Result<(), Failure> {
    use futures::StreamExt;
    use retina::client::{Credentials, PlayOptions, Session, SessionOptions, SetupOptions, TcpTransportOptions, Transport};
    use retina::codec::{CodecItem, FrameFormat, ParametersRef};

    let creds = config.username.clone().map(|username| Credentials { username, password: config.password.clone().unwrap_or_default() });
    let options = SessionOptions::default().creds(creds).user_agent("SentriFace-Live-prototype".into());
    let mut session = tokio::time::timeout(CONNECT_TIMEOUT, Session::describe(url, options))
        .await
        .map_err(|_| Failure::new("timeout", "describe"))?
        .map_err(|e| { let s = e.to_string(); Failure::new(classify(&s), s) })?;
    let index = session.streams().iter().position(|s| s.media() == "video").ok_or_else(|| Failure::new("no_video_stream", ""))?;
    let encoding = session.streams()[index].encoding_name().to_ascii_lowercase();
    let kind = match encoding.as_str() {
        "h264" => "h264",
        "h265" => "h265",
        "jpeg" => "jpeg",
        _ => return Err(Failure::new("unsupported_codec", encoding)),
    };
    session
        .setup(index, SetupOptions::default().transport(Transport::Tcp(TcpTransportOptions::default())).frame_format(FrameFormat::SIMPLE))
        .await
        .map_err(|e| { let s = e.to_string(); Failure::new(classify(&s), s) })?;
    let mut demuxed = session
        .play(PlayOptions::default())
        .await
        .map_err(|e| { let s = e.to_string(); Failure::new(classify(&s), s) })?
        .demuxed()
        .map_err(|e| Failure::new("stream_error", e.to_string()))?;
    let mut configured = false;
    loop {
        let item = match tokio::time::timeout(STALL, demuxed.next()).await {
            Err(_) => return Err(Failure::new("stalled", "no frames for 5 s")),
            Ok(None) => return Ok(()),
            Ok(Some(Err(e))) => { let s = e.to_string(); return Err(Failure::new(classify(&s), s)); }
            Ok(Some(Ok(item))) => item,
        };
        if let CodecItem::VideoFrame(frame) = item {
            if frame.stream_id() != index {
                continue;
            }
            if !configured || frame.has_new_parameters() {
                if let Some(ParametersRef::Video(p)) = demuxed.streams()[index].parameters() {
                    let (w, h) = p.pixel_dimensions();
                    out.control(proto::json(proto::T_CONFIG, &json!({
                        "kind": kind, "codec": p.rfc6381_codec(), "codedWidth": w, "codedHeight": h,
                        "engine": "retina", "frameRate": p.frame_rate().map(|(n, d)| d as f64 / n as f64),
                    }))).await;
                    if !configured {
                        out.control(proto::json(proto::T_STATUS, &json!({"state": "streaming"}))).await;
                    }
                    configured = true;
                } else if kind == "jpeg" && !configured {
                    out.control(proto::json(proto::T_CONFIG, &json!({"kind": "jpeg", "codec": "jpeg", "engine": "retina"}))).await;
                    out.control(proto::json(proto::T_STATUS, &json!({"state": "streaming"}))).await;
                    configured = true;
                }
            }
            let ts = frame.timestamp();
            let ts_us = (ts.elapsed() as i128 * 1_000_000 / ts.clock_rate().get() as i128) as i64;
            if kind == "jpeg" {
                out.frame(true, ts_us, frame.data());
                continue;
            }
            // CRA and BLA pictures are random access points too; check the NAL types as well.
            let h = if kind == "h264" { h26x::Kind::H264 } else { h26x::Kind::H265 };
            let nals = h26x::nal_units(frame.data());
            let key = frame.is_random_access_point() || h26x::is_key(h, &nals);
            // retina strips in-band parameter sets and re-inserts them only on frames it
            // flags as random access points. A key frame without them cannot start a decoder.
            if key && !h26x::has_parameter_sets(h, &nals) {
                if let Some(ParametersRef::Video(p)) = demuxed.streams()[index].parameters() {
                    let mut joined = Vec::with_capacity(p.extra_data().len() + frame.data().len());
                    joined.extend_from_slice(p.extra_data());
                    joined.extend_from_slice(frame.data());
                    out.frame(true, ts_us, &joined);
                    continue;
                }
            }
            out.frame(key, ts_us, frame.data());
        }
    }
}

async fn run_ffmpeg(url: url::Url, config: &Config, out: &mut Out) -> Result<(), Failure> {
    // The CLI variant would expose credentials in its command line, so it refuses them.
    if config.username.is_some() || config.password.is_some() {
        return Err(Failure::new("credentials_unsupported_by_engine", "use the retina engine for authenticated cameras"));
    }
    let ffmpeg = config.ffmpeg_path.clone().ok_or_else(|| Failure::new("ffmpeg_missing", ""))?;
    let mut child = tokio::process::Command::new(ffmpeg)
        .args(["-hide_banner", "-loglevel", "error", "-nostdin", "-rtsp_transport", "tcp", "-timeout", "5000000",
            "-fflags", "nobuffer", "-flags", "low_delay", "-probesize", "500000", "-analyzeduration", "1000000",
            "-i", url.as_str(), "-map", "0:v:0", "-c:v", "copy", "-bsf:v", "dump_extra=freq=keyframe",
            "-f", "mpegts", "-muxdelay", "0", "-muxpreload", "0", "-flush_packets", "1", "pipe:1"])
        .env_clear()
        .envs(std::env::var_os("SystemRoot").map(|v| ("SystemRoot", v)))
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| Failure::new("ffmpeg_spawn_failed", e.to_string()))?;
    let mut stdout = child.stdout.take().unwrap();
    let mut stderr = child.stderr.take().unwrap();
    let tail = Arc::new(tokio::sync::Mutex::new(String::new()));
    let tail_writer = tail.clone();
    tokio::spawn(async move {
        let mut buf = [0u8; 1024];
        while let Ok(n) = stderr.read(&mut buf).await {
            if n == 0 { break; }
            let mut t = tail_writer.lock().await;
            t.push_str(&String::from_utf8_lossy(&buf[..n]));
            let len = t.len();
            if len > 400 { t.drain(..len - 400); }
        }
    });
    let mut demux = ts::Demuxer::default();
    let mut aus = Vec::new();
    let mut buf = vec![0u8; 64 * 1024];
    let mut configured = false;
    let mut first_pts: Option<i64> = None;
    let mut last_frame = tokio::time::Instant::now();
    let mut connected = false;
    loop {
        let wait = if connected { STALL } else { CONNECT_TIMEOUT };
        let n = match tokio::time::timeout(wait.saturating_sub(last_frame.elapsed()).max(Duration::from_millis(50)), stdout.read(&mut buf)).await {
            Err(_) => {
                if last_frame.elapsed() >= wait {
                    let _ = child.kill().await;
                    return Err(Failure::new(if connected { "stalled" } else { "timeout" }, "no frames"));
                }
                continue;
            }
            Ok(Err(e)) => return Err(Failure::new("stream_error", e.to_string())),
            Ok(Ok(0)) => {
                demux.flush(&mut aus);
                let _ = tokio::time::timeout(Duration::from_secs(2), child.wait()).await;
                let detail = tail.lock().await.trim().to_string();
                if !connected && detail.is_empty() { return Err(Failure::new("connection_lost", "")); }
                return Err(Failure::new(classify(&detail), detail));
            }
            Ok(Ok(n)) => n,
        };
        demux.push(&buf[..n], &mut aus);
        if let Some(stype) = demux.unsupported() {
            let _ = child.kill().await;
            return Err(Failure::new("unsupported_codec", format!("transport stream type 0x{stype:02x}")));
        }
        for au in aus.drain(..) {
            let nals = h26x::nal_units(&au.data);
            let key = h26x::is_key(au.kind, &nals);
            if !configured {
                let Some(codec) = (if key { h26x::codec_string(au.kind, &nals) } else { None }) else { continue };
                let kind = if au.kind == h26x::Kind::H264 { "h264" } else { "h265" };
                out.control(proto::json(proto::T_CONFIG, &json!({"kind": kind, "codec": codec, "engine": "ffmpeg"}))).await;
                out.control(proto::json(proto::T_STATUS, &json!({"state": "streaming"}))).await;
                configured = true;
                connected = true;
            }
            let pts = au.pts.unwrap_or(0);
            let base = *first_pts.get_or_insert(pts);
            out.frame(key, (pts - base) * 100 / 9, &au.data);
            last_frame = tokio::time::Instant::now();
        }
    }
}
