//! Worker → host framing on stdout.
//!
//! Every message: `b"SL"` · type (u8) · flags (u8) · payload length (u32 LE) · payload.
//! Types: 1 config (JSON) · 2 frame (16-byte header + access unit) · 3 status (JSON) · 4 stats (JSON).
//! A frame header is the media timestamp in microseconds (i64 LE) and the worker
//! receive time in Unix milliseconds (f64 LE). Flag bit 0 marks a random access point.

pub const MAGIC: [u8; 2] = *b"SL";
pub const T_CONFIG: u8 = 1;
pub const T_FRAME: u8 = 2;
pub const T_STATUS: u8 = 3;
pub const T_STATS: u8 = 4;
pub const FLAG_KEY: u8 = 1;
/// Largest access unit the host accepts. Anything larger is dropped by the worker.
pub const MAX_PAYLOAD: usize = 8 * 1024 * 1024;

pub fn encode(kind: u8, flags: u8, payload: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(8 + payload.len());
    out.extend_from_slice(&MAGIC);
    out.push(kind);
    out.push(flags);
    out.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    out.extend_from_slice(payload);
    out
}

pub fn encode_frame(key: bool, ts_us: i64, recv_ms: f64, data: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(8 + 16 + data.len());
    out.extend_from_slice(&MAGIC);
    out.push(T_FRAME);
    out.push(if key { FLAG_KEY } else { 0 });
    out.extend_from_slice(&((16 + data.len()) as u32).to_le_bytes());
    out.extend_from_slice(&ts_us.to_le_bytes());
    out.extend_from_slice(&recv_ms.to_le_bytes());
    out.extend_from_slice(data);
    out
}

pub fn json(kind: u8, value: &serde_json::Value) -> Vec<u8> {
    encode(kind, 0, value.to_string().as_bytes())
}

pub fn now_ms() -> f64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs_f64() * 1000.0)
        .unwrap_or(0.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frame_layout_is_stable() {
        let m = encode_frame(true, 40_000, 1.5, &[0, 0, 0, 1, 0x65]);
        assert_eq!(&m[0..2], b"SL");
        assert_eq!(m[2], T_FRAME);
        assert_eq!(m[3], FLAG_KEY);
        assert_eq!(u32::from_le_bytes(m[4..8].try_into().unwrap()), 21);
        assert_eq!(i64::from_le_bytes(m[8..16].try_into().unwrap()), 40_000);
        assert_eq!(f64::from_le_bytes(m[16..24].try_into().unwrap()), 1.5);
        assert_eq!(&m[24..], &[0, 0, 0, 1, 0x65]);
    }

    #[test]
    fn json_messages_carry_their_type() {
        let m = json(T_STATUS, &serde_json::json!({"state": "connecting"}));
        assert_eq!(m[2], T_STATUS);
        assert_eq!(&m[8..], br#"{"state":"connecting"}"#);
    }
}
