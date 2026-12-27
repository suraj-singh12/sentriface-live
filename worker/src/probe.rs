//! `sentriface-live-probe memory PID...` prints one JSON object with the memory
//! and CPU figures of each listed process (same user only; others are omitted).
//! Bench and qualification use only. Reads no camera data and writes no files.

#[allow(dead_code)]
mod mem;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().map(String::as_str) != Some("memory") || args.len() > 257 {
        eprintln!("usage: sentriface-live-probe memory PID...");
        std::process::exit(2);
    }
    let mut out = serde_json::Map::new();
    for pid in args[1..].iter().filter_map(|a| a.parse::<u32>().ok()) {
        let u = mem::of(pid, pid == std::process::id());
        if u.official.is_none() && u.private.is_none() {
            continue;
        }
        out.insert(pid.to_string(), serde_json::json!({
            "official": u.official, "officialBasis": mem::OFFICIAL_BASIS,
            "private": u.private, "privateBasis": mem::PRIVATE_BASIS, "cpuMs": u.cpu_ms,
        }));
    }
    println!("{}", serde_json::Value::Object(out));
}
