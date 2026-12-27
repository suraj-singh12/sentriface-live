//! Annex B helpers and RFC 6381 codec strings derived from parameter sets.
//! Used by the FFmpeg engine, which receives raw elementary streams.

/// Split an Annex B buffer into NAL unit payloads (without start codes).
pub fn nal_units(data: &[u8]) -> Vec<&[u8]> {
    let mut starts = Vec::new();
    let mut i = 0;
    while i + 3 <= data.len() {
        if data[i] == 0 && data[i + 1] == 0 && data[i + 2] == 1 {
            starts.push(i + 3);
            i += 3;
        } else {
            i += 1;
        }
    }
    let mut out = Vec::with_capacity(starts.len());
    for (n, &s) in starts.iter().enumerate() {
        let mut end = if n + 1 < starts.len() { starts[n + 1] - 3 } else { data.len() };
        while end > s && data[end - 1] == 0 {
            end -= 1;
        }
        if end > s {
            out.push(&data[s..end]);
        }
    }
    out
}

fn rbsp(nal: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(nal.len());
    let mut zeros = 0;
    for &b in nal {
        if zeros >= 2 && b == 3 {
            zeros = 0;
            continue;
        }
        zeros = if b == 0 { zeros + 1 } else { 0 };
        out.push(b);
    }
    out
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    H264,
    H265,
}

pub fn is_key(kind: Kind, nals: &[&[u8]]) -> bool {
    nals.iter().any(|n| match kind {
        Kind::H264 => n[0] & 0x1f == 5,
        Kind::H265 => (16..=21).contains(&((n[0] >> 1) & 0x3f)),
    })
}

/// True when the access unit carries its own parameter sets (SPS for H.264; VPS and SPS for H.265).
pub fn has_parameter_sets(kind: Kind, nals: &[&[u8]]) -> bool {
    match kind {
        Kind::H264 => nals.iter().any(|n| n[0] & 0x1f == 7),
        Kind::H265 => nals.iter().any(|n| (n[0] >> 1) & 0x3f == 32) && nals.iter().any(|n| (n[0] >> 1) & 0x3f == 33),
    }
}

pub fn codec_string(kind: Kind, nals: &[&[u8]]) -> Option<String> {
    match kind {
        Kind::H264 => nals.iter().find(|n| n.len() >= 4 && n[0] & 0x1f == 7).map(|sps| {
            format!("avc1.{:02x}{:02x}{:02x}", sps[1], sps[2], sps[3])
        }),
        Kind::H265 => nals
            .iter()
            .find(|n| n.len() >= 15 && (n[0] >> 1) & 0x3f == 33)
            .and_then(|sps| hevc_codec(&rbsp(&sps[2..]))),
    }
}

fn hevc_codec(sps: &[u8]) -> Option<String> {
    // sps_video_parameter_set_id(4) max_sub_layers_minus1(3) temporal_id_nesting(1), then profile_tier_level.
    if sps.len() < 13 {
        return None;
    }
    let ptl = &sps[1..];
    let space = ptl[0] >> 6;
    let tier = (ptl[0] >> 5) & 1;
    let profile = ptl[0] & 0x1f;
    let compat = u32::from_be_bytes([ptl[1], ptl[2], ptl[3], ptl[4]]).reverse_bits();
    let constraints = &ptl[5..11];
    let level = ptl[11];
    let prefix = ["", "A", "B", "C"][space as usize];
    let mut cons: Vec<String> = constraints.iter().map(|b| format!("{:X}", b)).collect();
    while cons.len() > 1 && cons.last().map(|s| s == "0").unwrap_or(false) {
        cons.pop();
    }
    Some(format!(
        "hvc1.{}{}.{:x}.{}{}.{}",
        prefix,
        profile,
        compat,
        if tier == 1 { "H" } else { "L" },
        level,
        cons.join(".")
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_three_and_four_byte_start_codes() {
        let data = [0, 0, 0, 1, 0x67, 1, 2, 0, 0, 1, 0x68, 3, 0, 0, 0, 1, 0x65, 9];
        let nals = nal_units(&data);
        assert_eq!(nals, vec![&[0x67, 1, 2][..], &[0x68, 3][..], &[0x65, 9][..]]);
        assert!(is_key(Kind::H264, &nals));
    }

    #[test]
    fn h264_codec_string_comes_from_the_sps() {
        let data = [0, 0, 0, 1, 0x67, 0x64, 0x00, 0x1f, 0xac];
        assert_eq!(codec_string(Kind::H264, &nal_units(&data)).unwrap(), "avc1.64001f");
    }

    #[test]
    fn hevc_main_codec_string_matches_rfc6381_form() {
        // x265 Main, level 3.1 (93), progressive and frame-only constraints (0xb0).
        let sps = [0x42, 0x01, 0x01, 0x01, 0x60, 0x00, 0x00, 0x03, 0x00, 0xb0, 0x00, 0x00, 0x03, 0x00, 0x00, 0x03, 0x00, 0x5d, 0xa0];
        let mut data = vec![0, 0, 0, 1];
        data.extend_from_slice(&sps);
        assert_eq!(codec_string(Kind::H265, &nal_units(&data)).unwrap(), "hvc1.1.6.L93.B0");
        let idr = [0, 0, 1, 0x26, 0x01, 0xaf];
        assert!(is_key(Kind::H265, &nal_units(&idr)));
    }

    #[test]
    fn hevc_cra_pictures_are_random_access_points() {
        // Regression (SL-A01a): x265 open-GOP streams start with CRA (type 21), not IDR.
        // retina did not flag them, so every H.265 frame was dropped waiting for a key frame.
        let cra = [0, 0, 0, 1, 0x2a, 0x01, 0xaf];
        assert!(is_key(Kind::H265, &nal_units(&cra)));
        let trail = [0, 0, 0, 1, 0x02, 0x01, 0xaf];
        assert!(!is_key(Kind::H265, &nal_units(&trail)));
    }

    #[test]
    fn detects_missing_parameter_sets() {
        // Regression (SL-A01a hosted macOS run): retina strips in-band VPS/SPS/PPS and
        // re-inserts them only on frames it flags as random access points, so CRA frames
        // reached the decoder without parameter sets and nothing decoded.
        let cra = [0, 0, 0, 1, 0x2a, 0x01, 0xaf];
        assert!(!has_parameter_sets(Kind::H265, &nal_units(&cra)));
        let with = [0, 0, 0, 1, 0x40, 0x01, 1, 0, 0, 0, 1, 0x42, 0x01, 1, 0, 0, 0, 1, 0x44, 0x01, 1, 0, 0, 0, 1, 0x2a, 0x01, 0xaf];
        assert!(has_parameter_sets(Kind::H265, &nal_units(&with)));
        let idr = [0, 0, 0, 1, 0x65, 0x88];
        assert!(!has_parameter_sets(Kind::H264, &nal_units(&idr)));
    }
}
