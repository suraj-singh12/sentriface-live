//! Minimal MPEG transport stream demultiplexer for the FFmpeg engine.
//! FFmpeg remuxes (never decodes) the camera stream into MPEG-TS on its stdout.
//! This module finds the first H.264 or H.265 elementary stream and returns one
//! access unit per PES packet with its 90 kHz presentation timestamp.

use crate::h26x::Kind;

pub const PACKET: usize = 188;
const MAX_PES: usize = crate::proto::MAX_PAYLOAD;

pub struct AccessUnit {
    pub kind: Kind,
    pub pts: Option<i64>,
    pub data: Vec<u8>,
}

#[derive(Default)]
pub struct Demuxer {
    carry: Vec<u8>,
    pmt_pid: Option<u16>,
    video: Option<(u16, Kind)>,
    unsupported_stream_type: Option<u8>,
    pes: Vec<u8>,
    pes_started: bool,
    overflowed: bool,
}

impl Demuxer {
    pub fn unsupported(&self) -> Option<u8> {
        if self.video.is_none() { self.unsupported_stream_type } else { None }
    }

    pub fn push(&mut self, chunk: &[u8], out: &mut Vec<AccessUnit>) {
        self.carry.extend_from_slice(chunk);
        let mut offset = 0;
        while self.carry.len() - offset >= PACKET {
            if self.carry[offset] != 0x47 {
                // Resynchronise on the next sync byte.
                offset += 1;
                continue;
            }
            let packet: [u8; PACKET] = self.carry[offset..offset + PACKET].try_into().unwrap();
            self.packet(&packet, out);
            offset += PACKET;
        }
        self.carry.drain(..offset);
    }

    /// Emit the access unit still being collected, for end of stream.
    pub fn flush(&mut self, out: &mut Vec<AccessUnit>) {
        self.finish_pes(out);
    }

    fn packet(&mut self, p: &[u8; PACKET], out: &mut Vec<AccessUnit>) {
        let start = p[1] & 0x40 != 0;
        let pid = (((p[1] & 0x1f) as u16) << 8) | p[2] as u16;
        let afc = (p[3] >> 4) & 3;
        let mut i = 4;
        if afc == 2 {
            return;
        }
        if afc == 3 {
            i += 1 + p[4] as usize;
        }
        if i >= PACKET {
            return;
        }
        let payload = &p[i..];
        if pid == 0 && start {
            self.pat(payload);
        } else if Some(pid) == self.pmt_pid && start {
            self.pmt(payload);
        } else if let Some((vpid, _)) = self.video {
            if pid == vpid {
                if start {
                    self.finish_pes(out);
                    self.pes_started = true;
                }
                if self.pes_started {
                    if self.pes.len() + payload.len() > MAX_PES {
                        self.overflowed = true;
                    } else {
                        self.pes.extend_from_slice(payload);
                    }
                }
            }
        }
    }

    fn section(payload: &[u8]) -> Option<&[u8]> {
        let pointer = *payload.first()? as usize;
        let s = payload.get(1 + pointer..)?;
        if s.len() < 3 {
            return None;
        }
        let len = (((s[1] & 0x0f) as usize) << 8) | s[2] as usize;
        s.get(..3 + len)
    }

    fn pat(&mut self, payload: &[u8]) {
        let Some(s) = Self::section(payload) else { return };
        let mut i = 8;
        while i + 4 <= s.len().saturating_sub(4) {
            let program = u16::from_be_bytes([s[i], s[i + 1]]);
            let pid = (((s[i + 2] & 0x1f) as u16) << 8) | s[i + 3] as u16;
            if program != 0 {
                self.pmt_pid = Some(pid);
                return;
            }
            i += 4;
        }
    }

    fn pmt(&mut self, payload: &[u8]) {
        let Some(s) = Self::section(payload) else { return };
        if s.len() < 12 {
            return;
        }
        let info = (((s[10] & 0x0f) as usize) << 8) | s[11] as usize;
        let mut i = 12 + info;
        let end = s.len().saturating_sub(4);
        while i + 5 <= end {
            let stype = s[i];
            let pid = (((s[i + 1] & 0x1f) as u16) << 8) | s[i + 2] as u16;
            let es_info = (((s[i + 3] & 0x0f) as usize) << 8) | s[i + 4] as usize;
            match stype {
                0x1b => { self.video = Some((pid, Kind::H264)); return; }
                0x24 => { self.video = Some((pid, Kind::H265)); return; }
                0x01 | 0x02 | 0x10 | 0x80..=0xff => self.unsupported_stream_type = Some(stype),
                _ => {}
            }
            i += 5 + es_info;
        }
    }

    fn finish_pes(&mut self, out: &mut Vec<AccessUnit>) {
        let pes = std::mem::take(&mut self.pes);
        let overflowed = std::mem::replace(&mut self.overflowed, false);
        if !self.pes_started || overflowed || pes.len() < 9 || pes[0..3] != [0, 0, 1] {
            return;
        }
        let Some((_, kind)) = self.video else { return };
        let flags = pes[7];
        let header = pes[8] as usize;
        let pts = if flags & 0x80 != 0 && pes.len() >= 14 {
            let b = &pes[9..14];
            Some((((b[0] as i64 >> 1) & 7) << 30) | ((b[1] as i64) << 22) | (((b[2] as i64) >> 1) << 15) | ((b[3] as i64) << 7) | ((b[4] as i64) >> 1))
        } else {
            None
        };
        if 9 + header <= pes.len() {
            out.push(AccessUnit { kind, pts, data: pes[9 + header..].to_vec() });
        }
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;

    fn packet(pid: u16, start: bool, payload: &[u8]) -> Vec<u8> {
        let mut p = vec![0x47, ((pid >> 8) as u8 & 0x1f) | if start { 0x40 } else { 0 }, pid as u8, 0x10];
        p.extend_from_slice(payload);
        p.resize(PACKET, 0xff);
        p
    }

    fn section(table: &[u8]) -> Vec<u8> {
        let mut s = vec![0u8];
        s.extend_from_slice(table);
        s
    }

    pub fn sample_stream(stream_type: u8, frames: &[&[u8]]) -> Vec<u8> {
        let pat = section(&[0x00, 0xb0, 0x0d, 0, 1, 0xc1, 0, 0, 0, 1, 0xf0, 0x00, 0, 0, 0, 0]);
        let pmt = section(&[0x02, 0xb0, 0x12, 0, 1, 0xc1, 0, 0, 0xe1, 0x00, 0xf0, 0x00, stream_type, 0xe1, 0x00, 0xf0, 0x00, 0, 0, 0, 0]);
        let mut out = packet(0, true, &pat);
        out.extend(packet(0x1000, true, &pmt));
        for (n, f) in frames.iter().enumerate() {
            let pts = 90_000i64 * n as i64;
            let mut pes = vec![0, 0, 1, 0xe0, 0, 0, 0x80, 0x80, 5];
            pes.extend_from_slice(&[(0x21 | ((pts >> 29) & 0x0e)) as u8, (pts >> 22) as u8, (((pts >> 14) & 0xfe) | 1) as u8, (pts >> 7) as u8, (((pts << 1) & 0xfe) | 1) as u8]);
            pes.extend_from_slice(f);
            for (i, chunk) in pes.chunks(PACKET - 4).enumerate() {
                let mut p = packet(0x100, i == 0, chunk);
                if chunk.len() < PACKET - 4 {
                    // Use adaptation stuffing rather than trailing bytes, as a real muxer does.
                    let stuffing = PACKET - 4 - chunk.len();
                    p = vec![0x47, 0x01 | if i == 0 { 0x40 } else { 0 }, 0x00, 0x30, (stuffing - 1) as u8];
                    if stuffing > 1 { p.push(0); p.extend(std::iter::repeat(0xff).take(stuffing - 2)); }
                    p.extend_from_slice(chunk);
                }
                out.extend(p);
            }
        }
        out
    }

    #[test]
    fn demuxes_access_units_and_timestamps_across_chunk_boundaries() {
        let a = [0, 0, 0, 1, 0x67, 0x64, 0, 0x1f, 0, 0, 0, 1, 0x65, 1, 2, 3];
        let big = vec![7u8; 1000];
        let stream = sample_stream(0x1b, &[&a, &big, &a]);
        let mut d = Demuxer::default();
        let mut out = Vec::new();
        for chunk in stream.chunks(77) {
            d.push(chunk, &mut out);
        }
        d.flush(&mut out);
        assert_eq!(out.len(), 3);
        assert_eq!(out[0].data, a);
        assert_eq!(out[1].data.len(), 1000);
        assert_eq!(out[1].pts, Some(90_000));
        assert_eq!(out[2].pts, Some(180_000));
        assert_eq!(out[0].kind, Kind::H264);
    }

    #[test]
    fn reports_unsupported_video_types() {
        let stream = sample_stream(0x02, &[&[1, 2, 3]]);
        let mut d = Demuxer::default();
        let mut out = Vec::new();
        d.push(&stream, &mut out);
        assert!(out.is_empty());
        assert_eq!(d.unsupported(), Some(0x02));
    }
}
